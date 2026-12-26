// Live SDK for themes: connects to the core, reconnects automatically, scales the frame, emits events. A theme only needs Live.on(...).
//
//   Live.on('ready',    ({ theme, players, state }) => {})  // on connect (and reconnect): rebuild the existing crowd
//   Live.on('join',     (e) => {})   e.user = { id, name, avatar, title, coins, rank, isPlayer }
//   Live.on('chat',     (e) => {})   e.text
//   Live.on('like',     (e) => {})   e.count
//   Live.on('gift',     (e) => {})   e.action, e.label, e.gift{name,image,coins}, e.count, e.total, e.big, e.combo
//   Live.on('command',  (e) => {})   chat command that matched a rule: e.action
//   Live.on('follow' | 'share' | 'title' | 'goal' | 'streamEnd', (e) => {})
//   Live.on('state',    (s) => {})   s.viewers, s.totals, s.top, s.goals
//   Live.on('reset',    () => {})    "Phiên mới" (New session) pressed in the control panel
//   Live.on('settings', (v) => {})   the theme's own settings (declared under "settings" in theme.json) changed
//   Live.on('*',        (e) => {})   every event
//
//   Live.stage(el)      scale element el (native size per theme) to fit the window, keeping the aspect ratio
//   Live.sound(url, vol) play a sound (caps the number of simultaneous sounds)
//   Live.img(url)       cached image, sent without a referrer so TikTok images load
//   Live.audio()        shared AudioContext (null when muted or before start gate opens); Live.muted = true in the preview frame (?mute)
//   Live.prewarmAudio() create the shared AudioContext silently (no sources), safe before the start gate opens
//   Live.audioStart()   operator pressed "Bắt đầu trò chơi": open the gate, tell the server the TTS boundary
//   Live.settings       the theme's current settings values

(function () {
  const handlers = {};
  const IS_FRAMED = (() => { try { return window.parent !== window; } catch { return true; } })();
  const audioGate = {
    open: !IS_FRAMED,       // top-level OBS overlay plays normally; embedded mobile iframe waits for start
    startedAt: 0,
    boundarySeq: 0,
    pendingStart: false,
  };
  let pendingTts = [];
  let audioStartPromise = null;
  let resolveAudioStart = null;
  let audioStartTimer = null;
  let conn = null;
  const Live = {
    theme: null,
    state: null,
    settings: {},
    muted: new URLSearchParams(location.search).has('mute'),
    connected: false,
    audioGate,
    on(kind, fn) { (handlers[kind] ||= []).push(fn); return Live; },
    emit(kind, data) {
      for (const fn of handlers[kind] || []) try { fn(data); } catch (e) { console.error(`[Live] lỗi trong handler "${kind}"`, e); }
      if (kind !== 'state' && kind !== 'ready') for (const fn of handlers['*'] || []) try { fn(data); } catch (e) { console.error(e); }
    },
  };

  function finishAudioStart() {
    if (audioStartTimer) {
      clearTimeout(audioStartTimer);
      audioStartTimer = null;
    }
    if (audioGate.pendingStart) {
      audioGate.pendingStart = false;
      const queued = pendingTts;
      pendingTts = [];
      for (const ev of queued) {
        const seq = Number(ev?.seq) || 0;
        if (!seq || seq > audioGate.boundarySeq) Live.emit('tts', ev);
      }
    }
    if (resolveAudioStart) {
      const resolve = resolveAudioStart;
      resolveAudioStart = null;
      audioStartPromise = null;
      resolve(Number(audioGate.boundarySeq) || 0);
    }
  }

  // Operator start: open locally at once (user gesture), ask the server for the boundary seq so all
  // speech requested before the press (including late synthesis) is discarded. Resolves with the
  // server boundary seq so themes can apply the same filter as a second line of defense.
  Live.audioStart = function () {
    if (!IS_FRAMED) {
      audioGate.open = true;
      if (!audioGate.startedAt) audioGate.startedAt = Date.now();
      return Promise.resolve(Number(audioGate.boundarySeq) || 0);
    }
    if (!audioGate.open) {
      audioGate.open = true;
      audioGate.pendingStart = true;
      pendingTts = [];
      Live.emit('audio-start', audioGate);
    }
    if (!audioStartPromise) {
      audioStartPromise = new Promise((resolve) => { resolveAudioStart = resolve; });
      if (audioGate.pendingStart && conn && conn.readyState === 1) {
        try { conn.send(JSON.stringify({ type: 'audio.start' })); } catch {}
      }
      // Older servers never reply audio-state: release buffered speech instead of hanging forever.
      audioStartTimer = setTimeout(() => { finishAudioStart(); }, 2000);
    }
    return audioStartPromise;
  };

  // ---------- Connection ----------
  let retry = 500;
  function connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    conn = ws;
    ws.onopen = () => {
      retry = 500;
      ws.send(JSON.stringify({ type: 'hello', role: 'overlay' }));
      if (audioGate.pendingStart) {
        try { ws.send(JSON.stringify({ type: 'audio.start' })); } catch {}
      }
    };
    ws.onmessage = (m) => {
      let msg;
      try { msg = JSON.parse(m.data); } catch { return; }
      if (msg.type === 'init') {
        Live.theme = msg.theme;
        Live.state = msg.state;
        Live.settings = msg.settings || {};
        if (msg.audioGate) {
          audioGate.startedAt = Number(msg.audioGate.startedAt) || 0;
          audioGate.boundarySeq = Number(msg.audioGate.boundarySeq) || 0;
        }
        Live.connected = true;
        banner(false);
        Live.emit('ready', { theme: msg.theme, players: msg.players || [], state: msg.state, guide: msg.guide });
        Live.emit('state', msg.state);
      } else if (msg.type === 'audio-state') {
        audioGate.startedAt = Number(msg.startedAt) || 0;
        audioGate.boundarySeq = Number(msg.boundarySeq) || 0;
        finishAudioStart();
      } else if (msg.type === 'event') {
        const ev = msg.ev;
        if (ev?.kind === 'tts' && IS_FRAMED) {
          const seq = Number(ev.seq) || 0;
          // Before the operator presses start: block all speech, even if server already has the line ready.
          if (!audioGate.open) return;
          // Between the press and the server boundary reply: hold lines and filter them once boundary is known.
          if (audioGate.pendingStart) {
            pendingTts.push(ev);
            if (pendingTts.length > 30) pendingTts.shift();
            return;
          }
          if (seq && audioGate.boundarySeq && seq <= audioGate.boundarySeq) return;
        }
        Live.emit(ev.kind, ev);
      }
      else if (msg.type === 'state') { Live.state = msg; Live.emit('state', msg); }
      else if (msg.type === 'reset') Live.emit('reset', {});
      else if (msg.type === 'guide') Live.emit('guide', msg);
      else if (msg.type === 'settings') { Live.settings = msg.values || {}; Live.emit('settings', Live.settings); }
      else if (msg.type === 'reload') location.reload();
    };
    ws.onclose = () => {
      if (conn === ws) conn = null;
      Live.connected = false;
      banner(true);
      setTimeout(connect, retry);
      retry = Math.min(5000, retry * 2);
    };
  }

  // Connection-lost notice (hide with ?quiet)
  let bannerEl = null;
  function banner(show) {
    if (new URLSearchParams(location.search).has('quiet')) return;
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.textContent = 'Mất kết nối server, đang nối lại…';
      bannerEl.style.cssText = 'position:fixed;top:8px;left:8px;z-index:99999;padding:4px 10px;border-radius:6px;background:rgba(170,30,30,.9);color:#fff;font:14px system-ui;display:none';
      document.addEventListener('DOMContentLoaded', () => document.body.appendChild(bannerEl));
      if (document.body) document.body.appendChild(bannerEl);
    }
    bannerEl.style.display = show ? 'block' : 'none';
  }

  // ---------- Co khung ----------
  Live.stage = function (el, w, h) {
    const W = w || Live.theme?.width || el.offsetWidth || 1080;
    const H = h || Live.theme?.height || el.offsetHeight || 1920;
    const params = new URLSearchParams(location.search);
    const rotParam = Number(params.get('rotate') || 0);
    const rot = rotParam === 90 ? 90 : (rotParam === -90 || rotParam === 270) ? -90 : 0;
    const showSafe = params.has('safe');
    const fitParam = params.get('fit') || '';
    const scaleMul = Math.min(2, Math.max(0.3, Number(params.get('scale')) || 1));
    const showInfo = params.has('info');
    let infoEl = null;
    const cb = Array.isArray(Live.theme?.scene?.contentBox) && Live.theme.scene.contentBox.length === 2 ? Live.theme.scene.contentBox : null;
    Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: '0 0' });
    const fit = () => {
      let usedScale = 1;
      const activeFit = el.dataset.fit || fitParam;
      const aspect = innerWidth / Math.max(1, innerHeight);
      // Mobile clean-stage mode on tall screens: scale by width and grow the
      // stage height so the theme background fills the whole WebView while
      // the theme keeps its own comment-safe layout.
      const tallFill = rot === 0 && activeFit === 'fill-tall' && aspect < W / H;
      if (!tallFill) {
        el.style.height = H + 'px';
        delete el.dataset.tall;
      }
      if (rot === 90) {
        const s = Math.min(innerWidth / H, innerHeight / W) * scaleMul;
        const tx = (innerWidth + H * s) / 2;
        const ty = (innerHeight - W * s) / 2;
        el.style.left = '0px';
        el.style.top = '0px';
        el.style.transform = `translate(${tx}px, ${ty}px) rotate(90deg) scale(${s})`;
        usedScale = s;
      } else if (rot === -90) {
        const s = Math.min(innerWidth / H, innerHeight / W) * scaleMul;
        const tx = (innerWidth - H * s) / 2;
        const ty = (innerHeight + W * s) / 2;
        el.style.left = '0px';
        el.style.top = '0px';
        el.style.transform = `translate(${tx}px, ${ty}px) rotate(-90deg) scale(${s})`;
        usedScale = s;
      } else {
        if (cb && !showSafe && activeFit !== 'fill-tall' && activeFit !== 'full' && aspect > 0.85) {
          const y0 = Number(cb[0]) || 0;
          const y1 = Number(cb[1]) || H;
          const Hc = Math.max(100, y1 - y0);
          const cy = (y0 + y1) / 2;
          const s = Math.min(innerWidth / W, innerHeight / Hc) * scaleMul;
          el.style.left = (innerWidth - W * s) / 2 + 'px';
          el.style.top = (innerHeight / 2 - cy * s) + 'px';
          el.style.transform = `scale(${s})`;
          usedScale = s;
        } else if (tallFill) {
          const s = (innerWidth / W) * scaleMul;
          const designH = Math.max(H, innerHeight / s);
          el.style.height = designH + 'px';
          el.style.left = '0px';
          el.style.top = '0px';
          el.style.transform = `scale(${s})`;
          el.dataset.tall = '1';
          usedScale = s;
        } else if (activeFit === 'cover') {
          const s = Math.max(innerWidth / W, innerHeight / H) * scaleMul;
          el.style.left = (innerWidth - W * s) / 2 + 'px';
          el.style.top = (innerHeight - H * s) / 2 + 'px';
          el.style.transform = `scale(${s})`;
          usedScale = s;
        } else {
          const s = Math.min(innerWidth / W, innerHeight / H) * scaleMul;
          el.style.left = (innerWidth - W * s) / 2 + 'px';
          el.style.top = (innerHeight - H * s) / 2 + 'px';
          el.style.transform = `scale(${s})`;
          usedScale = s;
        }
      }
      el.style.setProperty('--stage-h', el.style.height || H + 'px');
      el.dispatchEvent(new CustomEvent('live-stage-fit', { detail: { tall: tallFill, scale: usedScale, width: W, height: parseFloat(el.style.height) || H } }));
      if (showInfo) {
        if (!infoEl) {
          infoEl = document.createElement('div');
          infoEl.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:4px 8px;border-radius:6px;background:rgba(0,0,0,.78);color:#5eead4;font:700 13px monospace;pointer-events:none';
          document.body.appendChild(infoEl);
        }
        infoEl.textContent = `${innerWidth}x${innerHeight} dpr=${window.devicePixelRatio || 1} s=${usedScale.toFixed(2)}`;
      }
    };
    addEventListener('resize', fit);
    fit();
    return fit;
  };

  // ---------- Images, sound ----------
  const imgs = new Map();
  Live.img = function (url) {
    if (!url) return null;
    if (imgs.has(url)) return imgs.get(url);
    const im = new Image();
    im.referrerPolicy = 'no-referrer';
    im.crossOrigin = 'anonymous';
    im.onerror = () => { if (im.crossOrigin) { im.crossOrigin = null; im.src = url; } };
    im.src = url;
    imgs.set(url, im);
    if (imgs.size > 800) imgs.delete(imgs.keys().next().value);
    return im;
  };

  let ctx = null;
  function ensureAudioCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // browsers usually block audio until a user interaction; OBS does not
    const unlock = () => ctx.state === 'suspended' && ctx.resume();
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
    return ctx;
  }
  // Create the AudioContext early without any sources/graph so the first operator action does not stutter.
  Live.prewarmAudio = function () {
    if (Live.muted) return null;
    const c = ensureAudioCtx();
    if (!c) return null;
    // OBS browser sources are not gesture-gated; embedded mobile waits for Live.audioStart().
    if (!IS_FRAMED && audioGate.open && c.state === 'suspended') c.resume().catch(() => {});
    return c;
  };
  Live.audio = function () {
    if (Live.muted) return null;
    if (IS_FRAMED && !audioGate.open) return null;
    const c = ensureAudioCtx();
    if (!c) return null;
    if (c.state === 'suspended') c.resume().catch(() => {});
    return c;
  };

  let playing = 0;
  Live.sound = function (url, volume = 0.8) {
    if (!url || playing >= 4 || Live.muted) return;
    if (IS_FRAMED && !audioGate.open) return;
    const a = new Audio(url);
    a.volume = volume;
    playing++;
    a.onended = a.onerror = () => { playing--; };
    a.play().catch(() => { playing--; });
  };

  window.Live = Live;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connect, { once: true });
  else connect();
})();
