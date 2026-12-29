// Đố vui KCN — 9:16 Game Show Overlay (ESD-safe, zero flash/strobe)
(function () {
  const LETTERS = ['A', 'B', 'C', 'D'];
  const TIMER_CIRC = 2 * Math.PI * 47;
  const SPIN_DURATION_MS = 4100;
  const SPIN_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)';
  const QUIZ_READ_RATE = 1.18;

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');
  const initialOf = (name) => (String(name || '?').trim()[0] || '?').toUpperCase();
  const avatarBg = (name) => {
    let h = 0;
    for (const c of String(name || 'u')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const palette = ['#0284c7', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2'];
    return palette[h % palette.length];
  };

  function avatarMarkup(user, cls, style = '') {
    const bg = avatarBg(user?.name || user?.id);
    const letter = esc(initialOf(user?.name));
    if (user?.avatar) {
      return `<img class="${cls}" src="${esc(user.avatar)}" referrerpolicy="no-referrer" alt="" style="background:${bg};${style}" onerror="this.outerHTML='<div class=&quot;${cls}&quot; style=&quot;background:${bg};${style}&quot;>${letter}</div>'">`;
    }
    return `<div class="${cls}" style="background:${bg};${style}">${letter}</div>`;
  }

  // ===== DOM =====
  const stage = document.getElementById('stage');
  const bgPhoto = document.getElementById('bgPhoto');
  const fxCanvas = document.getElementById('fxCanvas');
  const fxCtx = fxCanvas.getContext('2d');
  const flyLayer = document.getElementById('flyLayer');
  const t0Frame = document.getElementById('t0Frame');
  const muteBtn = document.getElementById('muteBtn');
  const muteLabel = document.getElementById('muteLabel');
  const audioUnlockBtn = document.getElementById('audioUnlockBtn');
  const matchPill = document.getElementById('matchPill');
  const viewerPill = document.getElementById('viewerPill');
  const viewerCount = document.getElementById('viewerCount');
  const tickerTrack = document.getElementById('tickerTrack');
  const vipBanner = document.getElementById('vipBanner');

  const views = {
    intermission: document.getElementById('view-intermission'),
    spinning: document.getElementById('view-spinning'),
    question: document.getElementById('view-question'),
    leaderboard: document.getElementById('view-leaderboard'),
    podium: document.getElementById('view-podium'),
    final: document.getElementById('view-final'),
  };

  const interCountdown = document.getElementById('interCountdown');

  const wheelSvg = document.getElementById('wheelSvg');
  const wheelRotor = document.getElementById('wheelRotor');
  const wheelLabels = document.getElementById('wheelLabels');
  const spinResultPill = document.getElementById('spinResultPill');

  const qTopicBadge = document.getElementById('qTopicBadge');
  const x2Badge = document.getElementById('x2Badge');
  const timerArc = document.getElementById('timerArc');
  const timerNum = document.getElementById('timerNum');
  const qText = document.getElementById('qText');
  const qVoteGuide = document.getElementById('qVoteGuide');
  const likesGoalText = document.getElementById('likesGoalText');
  const sharesGoalText = document.getElementById('sharesGoalText');
  const hintBox = document.getElementById('hintBox');
  const optCards = Array.from(document.querySelectorAll('#optionsList .opt-card'));
  const revealFeature = document.getElementById('revealFeature');
  const revealLetter = document.getElementById('revealLetter');
  const revealAnswer = document.getElementById('revealAnswer');
  const revealShare = document.getElementById('revealShare');
  const revealExtras = document.getElementById('revealExtras');
  const funFactCard = document.getElementById('funFactCard');
  const correctCountText = document.getElementById('correctCountText');
  const fastestRow = document.getElementById('fastestRow');
  const qTop5List = document.getElementById('qTop5List');

  const lbRoundList = document.getElementById('lbRoundList');
  const lbWeeklyList = document.getElementById('lbWeeklyList');
  const lbCountdown = document.getElementById('lbCountdown');
  const mostCorrectList = document.getElementById('mostCorrectList');
  const mostTotal = document.getElementById('mostTotal');
  const finalMeta = document.getElementById('finalMeta');
  const finalList = document.getElementById('finalList');
  const finalFoot = document.getElementById('finalFoot');
  const finalNewBtn = document.getElementById('finalNewSessionBtn');
  const finalNewLabel = document.getElementById('finalNewLabel');
  const podiumStage = document.getElementById('podiumStage');
  const honorRoll = document.getElementById('honorRoll');
  const podiumCountdown = document.getElementById('podiumCountdown');

  const mcStrip = document.getElementById('mcStrip');
  const mcText = document.getElementById('mcText');

  bgPhoto.addEventListener('error', () => { bgPhoto.style.opacity = '0'; });
  document.fonts?.ready?.then(() => {
    fitMatchPill();
    fitFinalCopy();
    if (latestQuiz?.phase === 'question' || latestQuiz?.phase === 'reveal') fitQuestionCopy();
    if (latestQuiz?.phase === 'reveal') fitRevealCopy();
  }).catch(() => {});

  // Khung thiết kế T0 cố định 887×1774: co giãn đồng đều theo MỘT tỷ lệ duy nhất,
  // căn giữa theo chiều ngang; phần màn hình dư (Galaxy A56 19.5:9) để nền sân khấu phủ kín.
  const T0_W = 887;
  const T0_H = 1774;
  function layoutT0Frame() {
    if (!t0Frame) return;
    const sw = stage.offsetWidth || 1080;
    const sh = stage.offsetHeight || 1920;
    const s = Math.min(sw / T0_W, sh / T0_H);
    const ox = (sw - T0_W * s) / 2;
    // Neo mép trên: phần màn hình dư (A56 19.5:9) nằm dưới khung và để nền sân khấu phủ kín.
    const oy = 0;
    t0Frame.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
  }
  let stageFit = null;
  let quizFromMobile = false;
  function syncStageMode() {
    layoutT0Frame();
  }
  if (window.Live) {
    // Links saved with fit=cover should still show the whole portrait stage in wide windows.
    const overlayUrl = new URL(window.location.href);
    if (overlayUrl.searchParams.get('fit') === 'cover') {
      overlayUrl.searchParams.set('fit', 'contain');
      history.replaceState(history.state, '', overlayUrl);
    }
    stageFit = Live.stage(stage, 1080, 1920);
    stage.addEventListener('live-stage-fit', syncStageMode);
    syncStageMode();
  } else {
    layoutT0Frame();
  }
  window.addEventListener('resize', layoutT0Frame);
  // Mobile clean-stage mode asks for a full-bleed tall stage without reloading
  // the iframe (keeps audio, quiz state and camera video alive).
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'kcn-quiz-state') {
      if (window.parent === window || e.source !== window.parent || !e.data.quiz?.enabled) return;
      // Khi nhúng trong app, dùng cùng snapshot với Menu để socket iframe
      // bị treo hoặc có bản tin đến trễ không giữ màn hình ở câu cũ.
      quizFromMobile = true;
      renderQuiz(e.data.quiz);
      return;
    }
    if (e.data.type === 'kcn-start-game') {
      openStartGate();
      return;
    }
    if (e.data.type !== 'kcn-stage-fit') return;
    if (e.data.mode === 'tall') stage.dataset.fit = 'fill-tall';
    else delete stage.dataset.fit;
    if (typeof stageFit === 'function') stageFit();
    syncStageMode();
  });

  // ===== AUDIO & TTS =====
  let localMuted = Boolean(window.Live?.muted);
  // Cổng âm thanh: khi app/WebView mở hoặc reload, toàn bộ tiếng game bị khóa cho tới khi
  // người vận hành bấm "Bắt đầu trò chơi" (mobile gửi message kcn-start-game vào iframe).
  // Overlay mở trực tiếp top-level (OBS) vẫn phát bình thường vì không có nút bấm trong iframe.
  let startGateOpen = window.parent === window;
  // Màn trao quà luôn im tiếng game (TTS/SFX/confetti) nhưng KHÔNG ghi đè thiết lập tiếng của người dùng.
  let awardSilent = false;
  let quizPaused = false;
  let lastTickSec = -1;
  const ttsQueue = [];
  let pendingNarration = null;
  let ttsPlaying = false;
  let ttsSubtitle = '';
  let lastTtsEl = null;
  let playCurrentTts = null;
  const activeTones = new Set();
  let prewarmedCtx = null;
  // T1B server/SDK gắn requestSeq cho TTS và trả mốc audio.start; theme lọc bỏ mọi TTS có seq <= mốc.
  let audioBoundarySeq = null;
  let audioStartPending = false;
  const pendingTts = [];
  // First-sentence playback latency probe for T1C's startup jank capture (read via CDP on the
  // mobile page or the overlay iframe). Measures request -> TTS ready (server) and event
  // received -> HTMLAudio playing (client), plus time since the operator pressed Start.
  const audioMetrics = {
    gateOpenedAt: startGateOpen ? performance.now() : null,
    gateOpenedWall: startGateOpen ? Date.now() : null,
    tts: [],
    firstPlay: null,
  };
  window.__kcnAudioMetrics = audioMetrics;
  function syncAudioMetrics() {
    try {
      if (window.parent && window.parent !== window) window.parent.__kcnAudioMetrics = audioMetrics;
    } catch {}
  }
  syncAudioMetrics();

  function isMuted() {
    return awardSilent || localMuted || Boolean(window.Live?.muted);
  }
  function audioGateOpen() {
    return startGateOpen && !awardSilent && !quizPaused;
  }
  function prewarmAudio() {
    if (prewarmedCtx) return prewarmedCtx;
    try {
      if (window.Live?.muted) return null;
      // Live.prewarmAudio() creates the shared AudioContext silently without opening the gate.
      if (window.Live?.prewarmAudio) prewarmedCtx = window.Live.prewarmAudio() || null;
      else if (window.Live?.audio) prewarmedCtx = window.Live.audio() || null;
      if (!prewarmedCtx && !window.Live) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) prewarmedCtx = new AC();
      }
    } catch {}
    return prewarmedCtx;
  }
  function openStartGate() {
    if (startGateOpen) return;
    startGateOpen = true;
    audioMetrics.gateOpenedAt = performance.now();
    audioMetrics.gateOpenedWall = Date.now();
    // Tell the SDK/server this is the start boundary: any TTS requested before now (even if it
    // finishes synthesizing later) must be dropped instead of played.
    let startResult = null;
    try { startResult = window.Live?.audioStart?.(); } catch {}
    stopTtsPlayback();
    cancelActiveTones();
    const ctx = prewarmAudio();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    updateMuteIcon();
    if (!awardSilent && !isMuted() && latestQuiz?.mcSubtitle && !ttsPlaying) {
      setMcSubtitle(latestQuiz.mcSubtitle, false);
    }
    // T1B SDK API: Live.audioStart() -> Promise<boundarySeq>, server chốt mốc và trả seq.
    // Trong lúc chờ mốc, TTS mới được giữ tạm rồi lọc bỏ seq <= boundary (gồm bản tổng hợp về muộn).
    if (startResult && typeof startResult.then === 'function') {
      audioStartPending = true;
      Promise.resolve(startResult)
        .then((seq) => {
          const n = Number(seq);
          if (Number.isFinite(n)) audioBoundarySeq = n;
          audioStartPending = false;
          for (const item of pendingTts.splice(0)) enqueueTts(item, { fromBuffer: true });
        })
        .catch(() => {
          audioStartPending = false;
          for (const item of pendingTts.splice(0)) enqueueTts(item, { fromBuffer: true });
        });
    }
  }
  function updateMuteIcon() {
    const muted = isMuted();
    muteBtn.classList.toggle('muted', muted);
    muteBtn.classList.toggle('award-silent', awardSilent);
    const label = awardSilent ? 'Đã tắt âm' : muted ? 'Bật âm' : 'Tắt âm';
    if (muteLabel) muteLabel.textContent = label;
    else muteBtn.textContent = label;
    muteBtn.setAttribute('aria-label', label);
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.title = awardSilent ? 'Đang tắt tiếng trong màn trao quà' : 'Bật/Tắt âm thanh';
  }
  updateMuteIcon();

  muteBtn.addEventListener('click', () => {
    // Trong màn trao quà luôn im tiếng: bấm nút không đổi thiết lập đã lưu trước đó.
    if (awardSilent || !startGateOpen) return;
    localMuted = !localMuted;
    if (window.Live) Live.muted = localMuted;
    updateMuteIcon();
    if (localMuted && lastTtsEl) {
      try { lastTtsEl.pause(); } catch {}
    } else if (!localMuted) {
      playSfx('tick');
      drainTts();
    }
  });

  audioUnlockBtn.addEventListener('click', () => {
    if (awardSilent || !startGateOpen) return;
    localMuted = false;
    if (window.Live) Live.muted = false;
    updateMuteIcon();
    const ctx = getAudioCtx();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    audioUnlockBtn.style.display = 'none';
    playSfx('hint');
    drainTts();
  });

  let fallbackCtx = null;
  function getAudioCtx() {
    if (!audioGateOpen() || isMuted()) return null;
    if (window.Live?.audio) {
      const c = Live.audio();
      if (c) return c;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!fallbackCtx) fallbackCtx = prewarmedCtx || new AC();
    if (fallbackCtx.state === 'suspended') {
      fallbackCtx.resume().catch(() => {});
    }
    return fallbackCtx;
  }
  // Khởi tạo AudioContext sớm nhưng trì hoãn tới sau paint/idle để không gây jank lúc mở app;
  // chưa tạo oscillator/graph nào nên hoàn toàn im lặng trước khi bấm Bắt đầu trò chơi.
  function schedulePrewarmAudio() {
    const run = () => { prewarmAudio(); };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 1800 });
    } else {
      setTimeout(run, 300);
    }
  }
  schedulePrewarmAudio();

  function sfxGainMul() {
    const v = Number(window.Live?.settings?.sfxVolume ?? 65);
    return Math.max(0.05, Math.min(1, v / 100));
  }

  function tone(ctx, freq, startOffset, dur, type = 'sine', peak = 0.14, freqEnd = null) {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) osc.frequency.exponentialRampToValueAtTime(freqEnd, now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak * sfxGainMul(), now + Math.min(0.025, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    activeTones.add(osc);
    osc.onended = () => activeTones.delete(osc);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  function playSfx(kind) {
    if (!audioGateOpen()) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      if (kind === 'tick') {
        tone(ctx, 740, 0, 0.075, 'triangle', 0.09);
      } else if (kind === 'spinTick') {
        tone(ctx, 980, 0, 0.045, 'sine', 0.085, 620);
      } else if (kind === 'fiftyFifty') {
        tone(ctx, 523.25, 0, 0.16, 'triangle', 0.11);
        tone(ctx, 392.0, 0.1, 0.18, 'triangle', 0.1);
        tone(ctx, 659.25, 0.22, 0.34, 'sine', 0.13);
      } else if (kind === 'hint') {
        [659.25, 783.99, 987.77, 1318.5].forEach((f, i) => tone(ctx, f, i * 0.075, 0.42, 'sine', 0.1));
      } else if (kind === 'correct') {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(ctx, f, i * 0.09, 0.6, 'sine', 0.13));
      } else if (kind === 'x2') {
        [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => tone(ctx, f, i * 0.065, 0.52, 'triangle', 0.11));
      } else if (kind === 'matchStart') {
        // Âm báo bắt đầu trận: 1 lần/trận, cùng cấp độ với các SFX khác.
        [392, 523.25, 659.25].forEach((f, i) => tone(ctx, f, i * 0.085, 0.34, 'triangle', 0.11));
      } else if (kind === 'podium') {
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => {
          const t = i < 4 ? i * 0.11 : 0.48 + (i - 4) * 0.14;
          tone(ctx, f, t, i === 5 ? 0.95 : 0.45, 'sine', 0.13);
        });
      }
    } catch {}
  }

  function enqueueTts(ev, opts = {}) {
    if (!ev || !ev.url) return;
    // Trước khi bấm Bắt đầu trò chơi: bỏ toàn bộ lời thoại (kể cả TTS đến muộn), không xếp hàng.
    if (!startGateOpen) return;
    // Hold only phase-bound narration that may still be needed when the MC resumes.
    if (quizPaused && !ev.narrationKey) return;
    if (!opts.fromBuffer && audioStartPending) {
      if (pendingTts.length < 12) pendingTts.push(ev);
      return;
    }
    // Lớp bảo vệ thứ hai: bỏ TTS có seq trước mốc bắt đầu (SDK cũng đã lọc).
    const gateSeq = audioBoundarySeq != null ? audioBoundarySeq : Number(window.Live?.audioGate?.boundarySeq || 0);
    if (!opts.fromBuffer && gateSeq && Number(ev.seq || 0) > 0 && Number(ev.seq) <= gateSeq) return;
    if (awardSilent) return; // Màn trao quà không phát và không đổi dải MC
    if (ev.narrationKey && ev.narrationKey !== latestQuiz?.narrationKey) {
      // WebView có thể nhận âm thanh trước snapshot câu hỏi từ trang cha.
      pendingNarration = ev;
      return;
    }
    if (isMuted()) {
      if (ev.text) setMcSubtitle(ev.text, false);
      return;
    }
    if (ttsQueue.length >= 6) {
      const dropped = ttsQueue.shift();
      if (dropped?.metric) dropped.metric.state = 'dropped-queue';
    }
    const metric = {
      seq: Number(ev.seq) || 0,
      text: ev.text || '',
      requestedAt: Number(ev.requestedAt) || 0,
      readyAt: Number(ev.at) || 0,
      synthMs: Number(ev.synthMs) || 0,
      receivedAt: performance.now(),
      receivedWall: Date.now(),
      url: ev.url,
      state: 'queued',
    };
    audioMetrics.tts.push(metric);
    if (audioMetrics.tts.length > 30) audioMetrics.tts.shift();
    ttsQueue.push({ url: ev.url, text: ev.text || '', narrationKey: ev.narrationKey, metric });
    syncAudioMetrics();
    drainTts();
  }

  function drainTts() {
    if (!audioGateOpen() || isMuted()) return;
    if (ttsPlaying) {
      if (lastTtsEl?.paused) playCurrentTts?.();
      return;
    }
    if (!ttsQueue.length) return;
    ttsPlaying = true;
    const item = ttsQueue.shift();
    const metric = item.metric || { state: 'queued' };
    metric.playRequestedAt = performance.now();
    metric.playRequestedWall = Date.now();
    metric.state = 'loading';
    ttsSubtitle = item.text;
    if (ttsSubtitle) setMcSubtitle(ttsSubtitle, true);
    const el = new Audio(item.url);
    // The phase key also covers hints; only question/options and answer clips read faster.
    if (item.narrationKey && /^(?:Câu \d+\.|Đáp án đúng là [A-D]:)/.test(item.text)) {
      el.playbackRate = QUIZ_READ_RATE;
      el.preservesPitch = true;
    }
    lastTtsEl = el;
    const v = Number(window.Live?.settings?.voiceVolume ?? 90);
    el.volume = Math.max(0.05, Math.min(1, v / 100));
    let done = false;
    const finish = () => {
      if (done || lastTtsEl !== el) return;
      done = true;
      lastTtsEl = null;
      playCurrentTts = null;
      ttsPlaying = false;
      ttsSubtitle = '';
      mcStrip.classList.remove('speaking');
      if (latestQuiz?.mcSubtitle) setMcSubtitle(latestQuiz.mcSubtitle, false);
      setTimeout(drainTts, 220);
    };
    el.addEventListener('playing', () => {
      if (lastTtsEl !== el) return;
      if (!audioGateOpen() || isMuted()) {
        el.pause();
        return;
      }
      if (ttsSubtitle) setMcSubtitle(ttsSubtitle, true);
      if (metric.playStartedAt != null) return;
      const now = performance.now();
      const playStartLatencyMs = Math.round(now - metric.playRequestedAt);
      const clientLatencyMs = Math.round(now - metric.receivedAt);
      Object.assign(metric, {
        playStartedAt: now,
        playStartedWall: Date.now(),
        playStartLatencyMs,
        clientLatencyMs,
        sinceGateMs: audioMetrics.gateOpenedAt != null ? Math.round(now - audioMetrics.gateOpenedAt) : null,
        boundarySeq: Number(window.Live?.audioGate?.boundarySeq || 0),
        state: 'playing',
      });
      if (!audioMetrics.firstPlay) {
        audioMetrics.firstPlay = {
          ...metric,
          approxEndToEndMs: (Number(metric.synthMs) || 0) + clientLatencyMs,
        };
      }
      syncAudioMetrics();
    });
    el.onended = el.onerror = finish;
    playCurrentTts = () => {
      el.play()
        .then(() => { if (lastTtsEl === el) audioUnlockBtn.style.display = 'none'; })
        .catch((error) => {
          // Pausing while the browser is loading aborts play(), but the clip is still resumable.
          if (lastTtsEl !== el || error?.name === 'AbortError') return;
          metric.state = 'error';
          metric.errorAt = performance.now();
          syncAudioMetrics();
          if (audioGateOpen() && !isMuted()) audioUnlockBtn.style.display = 'inline-flex';
          finish();
        });
    };
    playCurrentTts();
  }

  function setMcSubtitle(text, speaking = false) {
    if (!text) return;
    mcText.textContent = text;
    mcStrip.classList.toggle('speaking', speaking);
  }

  function cancelActiveTones() {
    for (const osc of activeTones) {
      try { osc.onended = null; osc.stop(); } catch {}
      try { osc.disconnect(); } catch {}
    }
    activeTones.clear();
  }

  function stopTtsPlayback() {
    ttsQueue.length = 0;
    pendingTts.length = 0;
    pendingNarration = null;
    stopCurrentTts();
  }

  function stopCurrentTts() {
    if (lastTtsEl) {
      const el = lastTtsEl;
      lastTtsEl = null;
      try {
        el.onended = null;
        el.onerror = null;
        el.pause();
        el.currentTime = 0;
      } catch {}
    }
    playCurrentTts = null;
    ttsPlaying = false;
    ttsSubtitle = '';
    mcStrip.classList.remove('speaking');
  }

  function stopGameEffects() {
    stopWheelSpin();
    lastSpinKey = '';
    confetti.length = 0;
    if (flyLayer) flyLayer.replaceChildren();
    try { fxCtx.clearRect(0, 0, 1080, 1920); } catch {}
  }

  function enterAwardSilence() {
    if (awardSilent) return;
    awardSilent = true;
    stopTtsPlayback();
    cancelActiveTones();
    stopGameEffects();
    audioUnlockBtn.style.display = 'none';
    resetFinalNewButton();
    updateMuteIcon();
  }

  function exitAwardSilence() {
    if (!awardSilent) return;
    awardSilent = false;
    resetFinalNewButton();
    updateMuteIcon();
    if (latestQuiz?.mcSubtitle && !ttsPlaying) setMcSubtitle(latestQuiz.mcSubtitle, false);
    drainTts();
  }

  // ===== AMBIENT PARTICLES & GENTLE CONFETTI CANVAS (ZERO FLASH/STROBE) =====
  const bokeh = Array.from({ length: 34 }, (_, i) => ({
    x: Math.random() * 1080,
    y: Math.random() * 1920,
    r: 1.8 + Math.random() * 4.2,
    vy: -12 - Math.random() * 20,
    vx: (Math.random() - 0.5) * 14,
    a: 0.14 + Math.random() * 0.28,
    c: i % 3 === 0 ? '#fbbf24' : '#38bdf8',
  }));
  const confetti = [];

  function spawnConfetti(count = 70) {
    if (awardSilent) return;
    const colors = ['#fbbf24', '#38bdf8', '#34d399', '#a78bfa', '#fb7185', '#fef08a'];
    for (let i = 0; i < count; i++) {
      confetti.push({
        x: Math.random() * 1080,
        y: -20 - Math.random() * 240,
        w: 8 + Math.random() * 9,
        h: 5 + Math.random() * 6,
        vx: (Math.random() - 0.5) * 90,
        vy: 110 + Math.random() * 140,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 4.5,
        c: colors[i % colors.length],
        life: 6 + Math.random() * 4,
      });
    }
    if (confetti.length > 220) confetti.splice(0, confetti.length - 220);
  }

  let lastFxT = performance.now();
  function fxLoop(now) {
    requestAnimationFrame(fxLoop);
    // Ambient bokeh/confetti are slow; ~30fps cuts canvas work roughly in half on 60Hz WebViews.
    if (now - lastFxT < 30) return;
    const dt = Math.min(0.05, (now - lastFxT) / 1000);
    lastFxT = now;
    fxCtx.clearRect(0, 0, 1080, 1920);

    for (const p of bokeh) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y < -20) { p.y = 1940; p.x = Math.random() * 1080; }
      if (p.x < -20) p.x = 1100;
      if (p.x > 1100) p.x = -20;
      fxCtx.globalAlpha = p.a;
      fxCtx.fillStyle = p.c;
      fxCtx.beginPath();
      fxCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      fxCtx.fill();
    }

    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;
      c.life -= dt;
      if (c.life <= 0 || c.y > 1960) { confetti.splice(i, 1); continue; }
      fxCtx.save();
      fxCtx.globalAlpha = Math.min(0.9, c.life * 0.45);
      fxCtx.translate(c.x, c.y);
      fxCtx.rotate(c.rot);
      fxCtx.fillStyle = c.c;
      fxCtx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      fxCtx.restore();
    }
    fxCtx.globalAlpha = 1;
  }
  requestAnimationFrame(fxLoop);

  // ===== FLYING VOTER AVATAR BUBBLES =====
  let flyLayoutCache = null;
  addEventListener('resize', () => { flyLayoutCache = null; });
  document.fonts?.ready?.then(() => { flyLayoutCache = null; }).catch(() => {});
  function getFlyLayout() {
    if (flyLayoutCache) return flyLayoutCache;
    const stageRect = stage.getBoundingClientRect();
    const scale = stageRect.width / 1080 || 1;
    flyLayoutCache = {
      scale,
      cards: optCards.map((card) => {
        const r = card.getBoundingClientRect();
        return {
          left: r.left - stageRect.left,
          top: r.top - stageRect.top,
          width: r.width,
          height: r.height,
        };
      }),
    };
    return flyLayoutCache;
  }

  function spawnFlyVoter(user, optIdx) {
    if (awardSilent) return;
    const card = optCards[optIdx];
    if (!card || !flyLayer) return;
    const layout = getFlyLayout();
    const r = layout.cards[optIdx];
    const scale = layout.scale;
    const targetX = (r.left + r.width * (0.28 + Math.random() * 0.42)) / scale;
    const targetY = (r.top + r.height * 0.5) / scale;
    const startX = 180 + Math.random() * 720;
    const startY = 1520;

    const el = document.createElement('div');
    el.innerHTML = avatarMarkup(user, 'fly-bubble');
    const node = el.firstElementChild;
    node.style.left = `${startX - 23}px`;
    node.style.top = `${startY - 23}px`;
    node.style.opacity = '0.95';
    flyLayer.appendChild(node);

    const dx = targetX - startX;
    const dy = targetY - startY;
    const anim = node.animate([
      { transform: 'translate3d(0,0,0) scale(0.72)', opacity: 0.9 },
      { transform: `translate3d(${dx * 0.6}px, ${dy * 0.55 - 40}px, 0) scale(1.12)`, opacity: 1, offset: 0.55 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.55)`, opacity: 0 },
    ], { duration: 760, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
    anim.onfinish = () => node.remove();
    if (flyLayer.children.length > 18) flyLayer.firstElementChild.remove();
  }

  // ===== SVG TOPIC ROULETTE WHEEL (1 - (1-t)^3.85 easing + tick) =====
  let wheelTopicsKey = '';
  let wheelAngle = 0;
  let spinRaf = null;
  let spinAnims = [];
  let spinStep = null;
  let lastSpinKey = '';
  let wheelItems = [];

  // Bảng màu Cổng KCN: [màu múi, màu chữ] — gán theo topic.id nên đổi thứ tự chủ đề vẫn giữ màu
  const GATE_PALETTE = [
    ['#f97316', '#ffffff'],
    ['#f3e3c3', '#3f1d0b'],
    ['#b91c1c', '#ffffff'],
    ['#0f766e', '#f0fdfa'],
    ['#134e4a', '#ecfeff'],
    ['#b45309', '#fff7ed'],
  ];

  function hashTopic(id) {
    let h = 2166136261;
    const s = String(id || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  // Duyệt theo id đã sắp nên kết quả không phụ thuộc thứ tự chủ đề trong ngân hàng câu hỏi
  function assignTopicSlots(topics) {
    const taken = new Set();
    const slots = new Map();
    [...topics].sort((a, b) => String(a.id).localeCompare(String(b.id))).forEach((t) => {
      let slot = hashTopic(t.id) % GATE_PALETTE.length;
      if (taken.size < GATE_PALETTE.length) {
        while (taken.has(slot)) slot = (slot + 1) % GATE_PALETTE.length;
      }
      taken.add(slot);
      slots.set(t.id, slot);
    });
    return slots;
  }

  // Nhãn trên múi được rút gọn (bỏ tiền tố "KCN"); tên đầy đủ vẫn hiện ở ô kết quả
  function shortWheelLabel(raw) {
    const name = String(raw || '').replace(/^KCN\s+/i, '').trim() || String(raw || '');
    const words = name.split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    words.forEach((w) => {
      const next = cur ? `${cur} ${w}` : w;
      if (next.length > 9 && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = next;
      }
    });
    if (cur) lines.push(cur);
    if (lines.length > 2) {
      lines.length = 2;
      lines[1] = `${lines[1].slice(0, 8)}…`;
    }
    return lines;
  }

  // Mỗi múi giữ icon phía trên chữ và xoay ngược cụm này để nhãn luôn nằm ngang.
  const WHEEL_PX = 700 / 600; // #wheelSvg renders the 600-unit viewBox at 700px inside the gate
  function wheelLabelTransform(mid, radius, angle) {
    const r = (radius * WHEEL_PX).toFixed(2);
    const a = (mid + angle).toFixed(2);
    return `rotate(${a}deg) translate(${r}px,0px) rotate(${(-Number(a)).toFixed(2)}deg)`;
  }

  function syncWheelContent() {
    wheelItems.forEach((el) => {
      const mid = Number(el.dataset.mid);
      const radius = Number(el.dataset.r);
      // HTML label layer: transform-only updates avoid SVG attribute/layout invalidation per spin frame.
      el.style.transform = wheelLabelTransform(mid, radius, wheelAngle);
    });
  }

  function stopWheelSpin() {
    if (spinRaf) { cancelAnimationFrame(spinRaf); spinRaf = null; }
    spinAnims.forEach((a) => { try { a.cancel(); } catch {} });
    spinAnims = [];
    spinStep = null;
  }

  function syncWheelPause() {
    if (!spinStep) return;
    if (quizPaused) {
      if (spinRaf !== null) cancelAnimationFrame(spinRaf);
      spinRaf = null;
      spinAnims.forEach((animation) => animation.pause());
    } else {
      spinAnims.forEach((animation) => { if (animation.playState === 'paused') animation.play(); });
      if (spinRaf === null) spinRaf = requestAnimationFrame(spinStep);
    }
  }

  function buildWheel(topics) {
    const key = JSON.stringify(topics.map(({ id, name, icon }) => [id, name, icon]));
    if (key === wheelTopicsKey && wheelSvg.childNodes.length) return;
    wheelTopicsKey = key;
    const n = Math.max(1, topics.length);
    const cx = 300, cy = 300, R = 268;
    const step = (Math.PI * 2) / n;
    const slots = assignTopicSlots(topics);
    const rimKey = Math.max(16, n * 4);
    const showLabels = n <= GATE_PALETTE.length;
    const iconSize = Math.min(42, Math.floor(900 / n));

    let wedges = '';
    let labels = '';
    const iconPx = iconSize * WHEEL_PX;
    const labelPx = 20 * WHEEL_PX;
    topics.forEach((t, i) => {
      const a0 = -Math.PI / 2 + i * step;
      const a1 = a0 + step;
      const x0 = cx + R * Math.cos(a0);
      const y0 = cy + R * Math.sin(a0);
      const x1 = cx + R * Math.cos(a1);
      const y1 = cy + R * Math.sin(a1);
      const large = step > Math.PI ? 1 : 0;
      const [color, ink] = GATE_PALETTE[slots.get(t.id) ?? i % GATE_PALETTE.length];
      const midDeg = ((i + 0.5) * 360) / n - 90;
      const name = String(t.name || t.id || '');
      const icon = t.icon || '🏭';
      wedges += n === 1 ? `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${color}"/>` : `
        <path d="M ${cx} ${cy} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${R} ${R} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z"
              fill="${esc(color)}" stroke="rgba(255,255,255,0.5)" stroke-width="3"/>`;
      const labelLines = showLabels
        ? `<span class="wl-text" style="font-size:${labelPx.toFixed(2)}px;color:${ink}">${shortWheelLabel(name).map((line) => `<span>${esc(line)}</span>`).join('')}</span>`
        : '';
      // Labels live in an HTML layer so counter-rotating them stays compositor-only (no SVG layout).
      labels += `
        <div class="wheel-label" data-mid="${midDeg.toFixed(2)}" data-r="178" title="${esc(name)}">
          <div class="wheel-label-inner${showLabels ? '' : ' icon-only'}">
            <span class="wl-icon" style="font-size:${iconPx.toFixed(2)}px">${esc(icon)}</span>
            ${labelLines}
          </div>
        </div>`;
    });

    let studs = '';
    for (let i = 0; i < rimKey; i++) {
      const a = (i / rimKey) * Math.PI * 2;
      const px = cx + (R + 16) * Math.cos(a);
      const py = cy + (R + 16) * Math.sin(a);
      studs += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5" fill="#ffe8b8" stroke="#7c2d12" stroke-width="1.6"/>`;
    }

    wheelSvg.innerHTML = `
      <defs>
        <linearGradient id="wheelRim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fde68a"/>
          <stop offset="38%" stop-color="#f5b942"/>
          <stop offset="74%" stop-color="#b45309"/>
          <stop offset="100%" stop-color="#6b2f0d"/>
        </linearGradient>
        <radialGradient id="wheelFace" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.20"/>
          <stop offset="58%" stop-color="#000000" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.32"/>
        </radialGradient>
      </defs>
      <circle cx="${cx}" cy="${cy}" r="${R + 30}" fill="#3b1d09"/>
      <circle cx="${cx}" cy="${cy}" r="${R + 22}" fill="none" stroke="url(#wheelRim)" stroke-width="20"/>
      ${wedges}
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#wheelFace)" pointer-events="none"/>
      ${studs}
      <circle cx="${cx}" cy="${cy}" r="${R + 30}" fill="none" stroke="#7c2d12" stroke-width="3"/>`;
    wheelLabels.innerHTML = labels;
    wheelItems = Array.from(wheelLabels.querySelectorAll('.wheel-label'));
    wheelRotor.style.transform = `rotate(${wheelAngle.toFixed(2)}deg)`;
    syncWheelContent();
  }

  function startWheelSpin(topics, selectedTopic, spinKey) {
    if (awardSilent) return;
    if (!topics?.length || spinKey === lastSpinKey) return;
    lastSpinKey = spinKey;
    buildWheel(topics);
    stopWheelSpin();

    const n = topics.length;
    const stepDeg = 360 / n;
    let targetIdx = topics.findIndex((t) => selectedTopic && t.id === selectedTopic.id);
    if (targetIdx < 0) targetIdx = Math.floor(Math.random() * n);

    const targetCenterDeg = (targetIdx + 0.5) * stepDeg;
    const currentMod = ((wheelAngle % 360) + 360) % 360;
    const deltaToTarget = (360 - targetCenterDeg - currentMod + 360) % 360;
    const startAngle = wheelAngle;
    const totalDelta = 360 * 5 + deltaToTarget;
    const endAngle = startAngle + totalDelta;
    let lastWedge = Math.floor(((wheelAngle % 360) + 360) % 360 / stepDeg);

    spinResultPill.textContent = 'Đang quay chọn chủ đề…';

    // Animate transform properties on the wheel and label layers; one rAF only handles tick SFX.
    const timing = { duration: SPIN_DURATION_MS, easing: SPIN_EASING, fill: 'forwards' };
    wheelRotor.style.transform = `rotate(${startAngle.toFixed(2)}deg)`;
    syncWheelContent();
    const outerAnim = wheelRotor.animate([
      { transform: `rotate(${startAngle.toFixed(2)}deg)` },
      { transform: `rotate(${endAngle.toFixed(2)}deg)` },
    ], timing);
    const labelAnims = wheelItems.map((el) => {
      const mid = Number(el.dataset.mid);
      const radius = Number(el.dataset.r);
      return el.animate([
        { transform: wheelLabelTransform(mid, radius, startAngle) },
        { transform: wheelLabelTransform(mid, radius, endAngle) },
      ], timing);
    });
    spinAnims = [outerAnim, ...labelAnims];

    spinStep = () => {
      const t = Math.min(1, Number(outerAnim.currentTime || 0) / SPIN_DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3.85);
      wheelAngle = t < 1 ? startAngle + totalDelta * eased : endAngle;

      const wedge = Math.floor((((360 - (wheelAngle % 360)) % 360) + 360) % 360 / stepDeg);
      if (wedge !== lastWedge) {
        lastWedge = wedge;
        if (t < 0.96) playSfx('spinTick');
      }

      if (t < 1) {
        spinRaf = requestAnimationFrame(spinStep);
      } else {
        stopWheelSpin();
        wheelAngle = endAngle;
        wheelRotor.style.transform = `rotate(${wheelAngle.toFixed(2)}deg)`;
        syncWheelContent();
        const win = topics[targetIdx];
        spinResultPill.textContent = `${win.icon || '🎯'} ${win.name}`;
        playSfx('hint');
      }
    };
    syncWheelPause();
  }

  // ===== RENDER HELPERS =====
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const setStyle = (el, prop, value) => { if (el && el.style[prop] !== value) el.style[prop] = value; };
  const setClass = (el, cls, on) => {
    const next = Boolean(on);
    if (el && el.classList.contains(cls) !== next) el.classList.toggle(cls, next);
  };
  const setHtml = (el, html) => {
    if (!el || el._lastHtml === html) return;
    el._lastHtml = html;
    el.innerHTML = html;
  };
  const optRefs = optCards.map((card) => ({
    card,
    label: card.querySelector('.opt-label'),
    fill: card.querySelector('.opt-fill'),
  }));
  let lastShownView = '';
  let latestQuiz = null;
  let lastPhase = '';
  let lastQuestionId = '';
  let localEndsAt = 0;
  let lastFifty = false;
  let lastHint = false;
  let lastX2 = 0;
  // Dedupe âm báo bắt đầu/kết thúc trận theo số trận
  let cuesReady = false;
  let cueMatchNumber = 0;
  let cuePhase = '';
  let startCueMatch = 0;
  let endCueMatch = 0;

  function applyThemeMeta(theme) {
    if (!theme) return;
    const lines = Array.isArray(theme.hud?.ticker) && theme.hud.ticker.length
      ? theme.hud.ticker
      : Array.isArray(theme.ticker) && theme.ticker.length ? theme.ticker : null;
    if (lines) {
      const doubled = [...lines, ...lines];
      tickerTrack.innerHTML = doubled.map((l) => `<span>${esc(l)}</span>`).join('');
    }
  }

  function showPhase(name) {
    const viewKey = name === 'reveal' ? 'question' : name;
    if (viewKey === lastShownView) return;
    lastShownView = viewKey;
    Object.entries(views).forEach(([k, el]) => el.classList.toggle('active', k === viewKey));
    // Gate frame + big wheel live outside the phase views so switching intermission -> spinning never repaints them
    document.body.classList.toggle('gate-on', viewKey === 'intermission' || viewKey === 'spinning');
    document.body.classList.toggle('view-question', viewKey === 'question');
  }

  // BXH Top 5 trong màn Câu hỏi: lấy đúng rewardTop5 (số câu đúng cả phiên LIVE).
  function renderQuestionTop5(q) {
    if (!qTop5List) return;
    const list = getRewardTop5(q);
    if (!list.length) {
      setHtml(qTop5List, '<div class="qt-empty">Chưa có ai trả lời đúng — cùng trả lời ở câu tiếp theo nhé!</div>');
      return;
    }
    setHtml(qTop5List, list.slice(0, 5).map((u, idx) => {
      const rawRank = Number(u?.rank);
      const rank = Number.isFinite(rawRank) && rawRank > 0 ? rawRank : idx + 1;
      const tier = rank === 1 ? 'top1' : '';
      const correct = Math.max(0, Number(u?.correctCount || 0));
      return `
        <div class="qt-row ${tier}">
          <strong>${esc(rank)}</strong>
          <span class="qt-name">${esc(u?.name || u?.username || 'Người chơi')}</span>
          <em class="qt-count">${fmt(correct)} câu</em>
        </div>`;
    }).join(''));
  }

  // Co chữ vừa khít ô cố định của khung T0 (câu hỏi / đáp án dài) mà không xô lệch bố cục.
  function fitTextInto(el, basePx, minPx, stepPx = 2) {
    if (!el) return;
    let size = basePx;
    el.style.fontSize = size + 'px';
    // Dung sai 2px: scrollHeight/clientHeight được làm tròn về số nguyên nên chữ vừa khít
    // theo tỷ lệ khung vẫn có thể lệch 1px mà không tràn thật.
    while (size > minPx && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)) {
      size = Math.max(minPx, size - stepPx);
      el.style.fontSize = size + 'px';
    }
  }
  function fitQuestionCopy() {
    fitTextInto(qTopicBadge, 26.56, 19, 1);
    fitTextInto(qText, 37, 22, 1);
    optRefs.forEach((ref) => fitTextInto(ref.label, 29.1, 16, 1));
    if (hintBox.clientHeight > 0) fitTextInto(hintBox, 20, 16, 1);
  }
  function fitRevealCopy() {
    if (!revealFeature.hidden) {
      const length = revealAnswer.textContent.length;
      const answerPx = length > 48 ? 28 : length > 24 ? 34 : 44;
      fitTextInto(revealAnswer, answerPx, 20, 1);
    }
    if (funFactCard.style.display === 'block') fitTextInto(funFactCard, 25.4, 20, 1);
  }
  function fitLineToBox(el, basePx, minPx, stepPx = 0.5) {
    if (!el) return;
    let size = basePx;
    el.style.fontSize = size + 'px';
    while (size > minPx && el.scrollWidth > el.clientWidth + 1) {
      size -= stepPx;
      el.style.fontSize = size + 'px';
    }
  }
  function fitMatchPill() {
    fitLineToBox(matchPill, 18.5, 15);
  }

  let finalNewBusy = false;
  let finalNewResetTimer = null;
  function resetFinalNewButton() {
    if (!finalNewBtn) return;
    if (finalNewResetTimer) { clearTimeout(finalNewResetTimer); finalNewResetTimer = null; }
    finalNewBtn.disabled = false;
    finalNewBtn.classList.remove('busy', 'is-error');
    if (finalNewLabel) finalNewLabel.textContent = 'Mở phiên mới';
    finalNewBtn.title = 'Mở phiên trao quà mới; bảng đã chốt vẫn được giữ để xem lại';
  }
  if (finalNewBtn) {
    finalNewBtn.addEventListener('click', async () => {
      if (finalNewBusy) return;
      finalNewBusy = true;
      if (finalNewResetTimer) { clearTimeout(finalNewResetTimer); finalNewResetTimer = null; }
      finalNewBtn.disabled = true;
      finalNewBtn.classList.remove('is-error');
      finalNewBtn.classList.add('busy');
      finalNewBtn.title = '';
      if (finalNewLabel) finalNewLabel.textContent = 'Đang mở phiên mới…';
      try {
        const res = await fetch('/api/quiz/action', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'newRewardSession' }),
        });
        let data = null;
        try { data = await res.json(); } catch {}
        if (!res.ok || !data || data.ok === false) {
          const msg = res.status === 401 ? 'Cần đăng nhập lại để mở phiên mới' : (data?.error || 'Không mở được phiên mới');
          throw new Error(msg);
        }
        finalNewBusy = false;
        resetFinalNewButton();
        if (data.state) renderQuiz(data.state);
      } catch (err) {
        finalNewBusy = false;
        finalNewBtn.disabled = false;
        finalNewBtn.classList.remove('busy');
        finalNewBtn.classList.add('is-error');
        if (finalNewLabel) finalNewLabel.textContent = 'Thử lại';
        finalNewBtn.title = String(err?.message || 'Lỗi kết nối máy chủ');
        finalNewResetTimer = setTimeout(() => {
          finalNewResetTimer = null;
          if (!finalNewBusy) resetFinalNewButton();
        }, 2600);
      }
    });
  }

  function renderLeaderboardRows(target, list, emptyMsg, limit = 8) {
    if (!Array.isArray(list) || !list.length) {
      setHtml(target, `<div class="lb-empty">${esc(emptyMsg)}</div>`);
      return;
    }
    const medals = ['🥇', '🥈', '🥉'];
    setHtml(target, list.slice(0, limit).map((u, idx) => {
      const cls = idx === 0 ? 'top1' : idx === 1 ? 'top2' : idx === 2 ? 'top3' : '';
      const rank = medals[idx] || String(idx + 1);
      const streak = u.streak >= 2 ? `<span class="lb-streak">🔥${u.streak}</span>` : '';
      return `
        <div class="lb-row ${cls}">
          <div class="lb-rank">${rank}</div>
          ${avatarMarkup(u, 'lb-av')}
          <div class="lb-name">${esc(u.name || 'Người chơi')}</div>
          ${streak}
          <div class="lb-score">${fmt(u.score ?? u.points ?? 0)}</div>
        </div>`;
    }).join(''));
  }

  // Bảng "TRẢ LỜI ĐÚNG NHIỀU NHẤT" dùng chung cho màn Xếp hạng và màn kết quả cuối buổi.
  // Hạng là hạng thi đấu (đồng hạng cùng số), không phải thứ tự dòng.
  function renderCorrectRows(target, list, emptyMsg) {
    if (!Array.isArray(list) || !list.length) {
      setHtml(target, `<div class="kq-empty">${esc(emptyMsg)}</div>`);
      return;
    }
    setHtml(target, list.map((u, idx) => {
      const rawRank = Number(u?.rank);
      const rank = Number.isFinite(rawRank) && rawRank > 0 ? rawRank : idx + 1;
      const tier = rank === 1 ? 'top1' : rank === 2 ? 'top2' : rank === 3 ? 'top3' : '';
      const correct = Math.max(0, Number(u?.correctCount || 0));
      return `
        <div class="kq-row ${tier}">
          <div class="kq-rank">
            <span class="kq-rank-cap">HẠNG</span>
            <span class="kq-rank-num">${esc(rank)}</span>
          </div>
          ${avatarMarkup(u, 'kq-av')}
          <div class="kq-name">${esc(u?.name || u?.username || 'Người chơi')}</div>
          <div class="kq-count"><strong>${fmt(correct)}</strong> câu đúng</div>
        </div>`;
    }).join(''));
  }

  // Backend T1B (quiz.js rewardSession): the LIVE reward board only shows Top 5.
  function getRewardTop5(q) {
    if (Array.isArray(q?.rewardTop5)) return q.rewardTop5.slice(0, 5);
    if (Array.isArray(q?.rewardLeaderboard)) return q.rewardLeaderboard.slice(0, 5);
    return [];
  }

  function renderMostCorrect(q) {
    const list = getRewardTop5(q);
    const total = Array.isArray(q?.rewardLeaderboard) ? q.rewardLeaderboard.length : list.length;
    setClass(mostCorrectList, 'dense', list.length > 6);
    renderCorrectRows(mostCorrectList, list, 'Chưa có ai trả lời đúng — cùng trả lời ở câu tiếp theo nhé!');
    if (total > 0) setText(mostTotal, `${fmt(total)} người`);
    else setText(mostTotal, 'Top 5');
  }

  // "Chốt trao quà" only overrides the live view while the CURRENT reward session
  // is finalized (rewardSession.finalized). Starting a new session resets the overlay
  // even though rewardFinal/rewardHistory keep the previous snapshot for review.
  function getFinalRewardSnapshot(q) {
    const sess = q?.rewardSession;
    if (!sess || !sess.finalized) return null;
    const rf = q.rewardFinal && typeof q.rewardFinal === 'object' ? q.rewardFinal : null;
    const matches = rf && (!rf.sessionId || !sess.id || rf.sessionId === sess.id);
    const snap = matches ? rf : null;
    const top5 = Array.isArray(snap?.top5) && snap.top5.length
      ? snap.top5.slice(0, 5)
      : getRewardTop5(q);
    const entries = Array.isArray(snap?.entries) && snap.entries.length
      ? snap.entries
      : (Array.isArray(q.rewardLeaderboard) ? q.rewardLeaderboard : top5);
    return {
      id: snap?.id || `reward-session-${sess.id || sess.number || 1}`,
      sessionId: snap?.sessionId || sess.id || '',
      sessionNumber: Number(snap?.sessionNumber ?? sess.number ?? 1) || 1,
      finalizedAt: snap?.finalizedAt ?? sess.finalizedAt ?? '',
      matchNumber: snap?.matchNumber ?? q.matchNumber ?? 1,
      blockNumber: snap?.blockNumber ?? q.blockNumber ?? 1,
      questionInBlock: snap?.questionInBlock ?? q.questionInBlock ?? 0,
      entryCount: Math.max(0, Number(snap?.entryCount ?? entries.length)),
      entries,
      top5,
    };
  }

  function fitFinalCopy() {
    const empty = finalList?.querySelector('.kq-empty');
    if (empty) fitLineToBox(empty, 34, 22, 0.5);
    const title = document.querySelector('#view-final .final-title');
    if (title) fitLineToBox(title, 53, 36, 0.5);
  }

  function renderFinalResults(snap, q) {
    const top = Array.isArray(snap?.top5) ? snap.top5.slice(0, 5) : [];
    const matchNo = snap?.matchNumber ?? q?.matchNumber ?? 1;
    const blockNo = snap?.blockNumber ?? q?.blockNumber ?? 1;
    const totalBlocks = Math.max(1, Number(q?.totalBlocks || 3));
    const metaParts = [`PHIÊN #${snap?.sessionNumber || 1}`, `TRẬN #${matchNo}`, `CHẶNG ${blockNo}/${totalBlocks}`];
    setText(finalMeta, metaParts.join(' · '));
    renderCorrectRows(finalList, top, 'Chưa có ai trả lời đúng trong phiên này.');
    fitFinalCopy();
    let foot = '';
    if (snap?.finalizedAt) {
      const timeText = new Date(snap.finalizedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      foot = `Đã chốt lúc ${timeText}`;
    }
    setText(finalFoot, foot);
    // Dải MC luôn giữ thông báo đã lưu bảng trao quà trên màn trao quà.
    setMcSubtitle('Đã lưu bảng trao quà của phiên này.', false);
  }

  // Âm báo bắt đầu/kết thúc trận: mỗi trận tối đa 1 lần, chỉ khi tiếng game bật và không ở màn trao quà.
  function updateMatchCues(q, phase, finalSnap) {
    const matchNo = Number(q?.matchNumber || 1) || 1;
    const award = Boolean(finalSnap) || awardSilent;
    if (!cuesReady) {
      cuesReady = true;
      cueMatchNumber = matchNo;
      cuePhase = phase;
      if (phase === 'podium') endCueMatch = matchNo;
      return;
    }
    if (matchNo !== cueMatchNumber) {
      cueMatchNumber = matchNo;
      if (startCueMatch !== matchNo) {
        startCueMatch = matchNo;
        if (!award && !isMuted()) playSfx('matchStart');
      }
    }
    if (phase === 'podium' && cuePhase !== 'podium') {
      if (endCueMatch !== matchNo) {
        endCueMatch = matchNo;
        if (!award && !isMuted()) {
          playSfx('podium');
          spawnConfetti(140);
        }
      }
    }
    cuePhase = phase;
  }

  function renderPodium(list) {
    const top = Array.isArray(list) ? list : [];
    const order = [
      { idx: 1, cls: 'p2', medal: '2', crown: '🥈' },
      { idx: 0, cls: 'p1', medal: '1', crown: '👑' },
      { idx: 2, cls: 'p3', medal: '3', crown: '🥉' },
    ];
    setHtml(podiumStage, order.map((slot) => {
      const u = top[slot.idx];
      if (!u) {
        return `<div class="pod-col ${slot.cls}"><div class="pod-crown">${slot.crown}</div><div class="pod-av">?</div><div class="pod-name">Trống</div><div class="pod-score">0 đ</div><div class="pod-step">${slot.medal}</div></div>`;
      }
      const shield = u.shield ? ' 🛡️' : '';
      return `
        <div class="pod-col ${slot.cls}">
          <div class="pod-crown">${slot.crown}</div>
          ${avatarMarkup(u, 'pod-av')}
          <div class="pod-name">${esc(u.name || 'Người chơi')}${shield}</div>
          <div class="pod-score">${fmt(u.score ?? u.points ?? 0)} đ</div>
          <div class="pod-step">${slot.medal}</div>
        </div>`;
    }).join(''));

    const rest = top.slice(3, 8);
    if (rest.length) {
      setStyle(honorRoll, 'display', 'flex');
      setHtml(honorRoll, rest.map((u, i) => `<span class="honor-chip">#${i + 4} ${esc(u.name)} · ${fmt(u.score ?? u.points ?? 0)} đ</span>`).join(''));
    } else {
      setStyle(honorRoll, 'display', 'none');
    }
  }

  function renderQuiz(q) {
    if (!q || !q.enabled) {
      if (awardSilent) exitAwardSilence();
      showPhase('intermission');
      interCountdown.textContent = 'Đang kết nối dữ liệu câu hỏi…';
      return;
    }

    const narrationChanged = latestQuiz?.narrationKey !== q.narrationKey;
    latestQuiz = q;
    const phase = q.phase || 'intermission';
    // Operator "Chốt trao quà": a finalized reward session wins over the live phase
    // and stays on screen until a new reward session is opened.
    const finalSnap = getFinalRewardSnapshot(q);
    const wasPaused = quizPaused;
    quizPaused = Boolean(q.paused && !q.awaitingStart && !finalSnap);
    setClass(document.body, 'quiz-paused', quizPaused);
    if (quizPaused && !wasPaused) {
      lastTtsEl?.pause();
      mcStrip.classList.remove('speaking');
      cancelActiveTones();
      for (let i = ttsQueue.length - 1; i >= 0; i--) {
        if (!ttsQueue[i].narrationKey) ttsQueue.splice(i, 1);
      }
    }
    if (finalSnap) enterAwardSilence();
    else if (awardSilent) exitAwardSilence();
    if (q.timeLeftMs != null) localEndsAt = Date.now() + Math.max(0, Number(q.timeLeftMs) || 0);
    else if (q.phaseEndsAt) localEndsAt = Number(q.phaseEndsAt);

    setText(matchPill, `TRẬN #${q.matchNumber || 1} · CHẶNG ${q.blockNumber || 1}/${q.totalBlocks || 3}${q.questionInBlock ? ` · CÂU ${q.questionInBlock}/${q.questionsPerBlock || 5}` : ''}`);

    // VIP / X2 Banner (hidden on final award + leaderboard so it never covers their headers)
    if (finalSnap || phase === 'leaderboard') {
      setClass(vipBanner, 'show', false);
    } else if (q.vipBanner) {
      setText(vipBanner, q.vipBanner);
      setClass(vipBanner, 'show', true);
    } else if (q.roomX2QuestionsLeft > 0) {
      setText(vipBanner, `⚡ TOÀN PHÒNG X2 ĐIỂM · Còn ${q.roomX2QuestionsLeft} câu${q.roomX2Sponsor ? ` · Tài trợ: ${q.roomX2Sponsor}` : ''}`);
      setClass(vipBanner, 'show', true);
    } else {
      setClass(vipBanner, 'show', false);
    }

    const phaseChanged = phase !== lastPhase;
    const itemPreview = q.question || {};
    const questionChanged = Boolean(itemPreview.id && itemPreview.id !== lastQuestionId);

    // Clear stale TTS subtitle/audio whenever phase or question changes so MC strip never freezes on old answers
    if (phaseChanged || questionChanged || narrationChanged) {
      flyLayoutCache = null;
      ttsQueue.length = 0;
      stopCurrentTts();
    }

    // MC Subtitle (don't clobber active TTS sentence; màn trao quà giữ câu thông báo riêng)
    if (!finalSnap && !ttsPlaying && q.mcSubtitle) {
      setMcSubtitle(q.mcSubtitle, false);
    }
    if (pendingNarration && pendingNarration.narrationKey === q.narrationKey) {
      const ev = pendingNarration;
      pendingNarration = null;
      enqueueTts(ev);
    }

    // SFX on phase/milestone transitions (suppressed while the final screen overrides the view)
    if (phaseChanged) {
      if (lastPhase === 'spinning') {
        stopWheelSpin();
        lastSpinKey = '';
      }
      if (!finalSnap && !awardSilent) {
        if (phase === 'reveal') { playSfx('correct'); spawnConfetti(42); }
      }
      lastPhase = phase;
      lastTickSec = -1;
    }
    updateMatchCues(q, phase, finalSnap);

    if (q.fiftyFiftyTriggered && !lastFifty) playSfx('fiftyFifty');
    if (q.shareHintTriggered && !lastHint) playSfx('hint');
    if ((q.roomX2QuestionsLeft || 0) > lastX2) playSfx('x2');
    lastFifty = Boolean(q.fiftyFiftyTriggered);
    lastHint = Boolean(q.shareHintTriggered);
    lastX2 = Number(q.roomX2QuestionsLeft || 0);

    showPhase(finalSnap ? 'final' : phase);
    fitMatchPill();

    if (finalSnap) {
      renderFinalResults(finalSnap, q);
    } else if (phase === 'intermission') {
      // The topic chips now live on the wheel itself, so it doubles as the waiting screen
      buildWheel(Array.isArray(q.topics) ? q.topics : []);
    } else if (phase === 'spinning') {
      const topics = Array.isArray(q.topics) ? q.topics : [];
      const spinKey = `${q.matchNumber}-${q.blockNumber}-${q.questionInBlock}-${q.selectedTopic?.id || ''}`;
      startWheelSpin(topics, q.selectedTopic, spinKey);
    } else if (phase === 'question' || phase === 'reveal') {
      const isReveal = phase === 'reveal';
      const item = q.question || {};
      if (item.id && item.id !== lastQuestionId) {
        lastQuestionId = item.id;
        lastTickSec = -1;
        qText.scrollTop = 0;
        hintBox.scrollTop = 0;
        revealAnswer.scrollTop = 0;
        funFactCard.scrollTop = 0;
      }
      const topic = q.selectedTopic || (q.topics || []).find((t) => t.id === item.topic) || { icon: '🏭', name: 'KCN Miền Bắc' };
      setText(qTopicBadge, `${topic.icon || '🏭'} ${topic.name}`);

      if (q.roomX2QuestionsLeft > 0) {
        setText(x2Badge, `⚡ X2 ĐIỂM (${q.roomX2QuestionsLeft} câu)`);
        setClass(x2Badge, 'show', true);
      } else {
        setClass(x2Badge, 'show', false);
      }

      const textStr = item.text || item.question || 'Đang tải câu hỏi…';
      setText(qText, textStr);
      setText(qVoteGuide, quizPaused ? 'MC đang giao lưu · Chờ tiếp tục để trả lời' : 'Bình luận A · B · C · D');

      // Compact likes / shares progress for 50/50 and the text hint.
      const likesTarget = Math.max(1, Number(q.likesTarget || 50));
      const likesNow = Number(q.questionLikes || 0);
      setText(likesGoalText, q.fiftyFiftyTriggered ? '❤️ 50/50 ✓' : `❤️ ${fmt(likesNow)}/${fmt(likesTarget)}`);

      const sharesTarget = Math.max(1, Number(q.sharesTarget || 3));
      const sharesNow = Number(q.questionShares || 0);
      setText(sharesGoalText, q.shareHintTriggered ? 'Gợi ý ✓' : `Gợi ý ${fmt(sharesNow)}/${fmt(sharesTarget)}`);

      const showHint = Boolean(q.shareHintTriggered && item.hint);
      if (showHint) {
        setText(hintBox, `💡 Gợi ý: ${item.hint}`);
        setClass(hintBox, 'show', true);
      } else {
        setClass(hintBox, 'show', false);
      }

      // Options
      const counts = Array.isArray(q.optionCounts) ? q.optionCounts : [0, 0, 0, 0];
      const totalVotes = counts.reduce((a, b) => a + Number(b || 0), 0);
      const elim = new Set(Array.isArray(item.eliminated) ? item.eliminated : []);
      const correctIdx = typeof item.correctIndex === 'number' ? item.correctIndex : -1;
      const featuredAnswer = isReveal && LETTERS[correctIdx] ? String(item.options?.[correctIdx] || '') : '';

      if (revealFeature.hidden !== !featuredAnswer) revealFeature.hidden = !featuredAnswer;
      setClass(revealFeature.parentElement, 'reveal-focused', Boolean(featuredAnswer));
      if (featuredAnswer) {
        setText(revealLetter, LETTERS[correctIdx]);
        setText(revealAnswer, featuredAnswer);
        if (revealShare.hidden !== (totalVotes === 0)) revealShare.hidden = totalVotes === 0;
        if (totalVotes > 0) {
          const pct = Math.round((Number(counts[correctIdx] || 0) / totalVotes) * 100);
          setText(revealShare, `${pct}% chọn ${LETTERS[correctIdx]}`);
        }
      } else {
        if (revealShare.hidden !== true) revealShare.hidden = true;
      }

      optRefs.forEach((ref, i) => {
        const label = item.options?.[i] ?? '—';
        const c = Number(counts[i] || 0);
        const pct = totalVotes > 0 ? Math.round((c / totalVotes) * 100) : 0;
        setText(ref.label, String(label));
        if (questionChanged) ref.label.scrollTop = 0;
        setStyle(ref.fill, 'transform', `scaleX(${(pct / 100).toFixed(4)})`);
        setClass(ref.card, 'eliminated', !isReveal && elim.has(i));
        setClass(ref.card, 'correct', isReveal && i === correctIdx);
        setClass(ref.card, 'wrong-dim', isReveal && i !== correctIdx);
      });

      setClass(revealExtras, 'show', isReveal);
      renderQuestionTop5(q);
      fitQuestionCopy();

      if (isReveal) {
        if (item.funFact) {
          setStyle(funFactCard, 'display', 'block');
          setText(funFactCard, `✨ ${item.funFact}`);
        } else {
          setStyle(funFactCard, 'display', 'none');
        }
        setText(correctCountText, `✅ ${fmt(q.correctSolverCount || 0)} trả lời đúng`);
        const fastest = Array.isArray(q.fastestSolvers) ? q.fastestSolvers.slice(0, 3) : [];
        if (fastest.length) {
          setHtml(fastestRow, fastest.map((u, idx) => `
            <div class="fast-item r${idx + 1}">
              ${avatarMarkup(u, 'fast-av')}
              <div class="fast-info">
                <div class="fast-name">${idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} ${esc(u.name || 'Người chơi')}</div>
                <div class="fast-pts">+${fmt(u.gain ?? u.points ?? u.score ?? 0)} đ${u.timeSec != null ? ` · ${Number(u.timeSec).toFixed(1)}s` : ''}</div>
              </div>
            </div>`).join(''));
        } else {
          setHtml(fastestRow, `<div style="grid-column:1/-1;text-align:center;font-size:20px;color:#94a3b8;padding:10px;">Chưa có ai chọn đúng câu này — thử lại ở câu sau nhé!</div>`);
        }
        fitRevealCopy();
      }
    } else if (phase === 'leaderboard') {
      renderMostCorrect(q);
      renderLeaderboardRows(lbRoundList, q.leaderboard, 'Chưa có điểm trong trận này', 3);
      renderLeaderboardRows(lbWeeklyList, q.weeklyTop, 'Chưa có bảng xếp hạng tuần', 3);
    } else if (phase === 'podium') {
      renderPodium(q.leaderboard);
    }
    if (wasPaused !== quizPaused) syncWheelPause();
    if (wasPaused && !quizPaused) drainTts();
  }

  // Smooth local countdown clock
  setInterval(() => {
    const q = latestQuiz;
    if (!q) return;
    if (q.rewardSession?.finalized) return;
    if (q.phase === 'question') {
      const leftMs = Math.max(0, q.paused ? Number(q.timeLeftMs) || 0 : localEndsAt - Date.now());
      const leftSec = Math.ceil(leftMs / 1000);
      const total = Math.max(1000, Number(q.questionDurationMs || window.Live?.theme?.quiz?.questionMs || 20000));
      const pct = Math.max(0, Math.min(1, leftMs / total));
      setText(timerNum, String(leftSec));
      setStyle(timerArc, 'strokeDashoffset', String(TIMER_CIRC * (1 - pct)));
      setStyle(timerArc, 'stroke', q.paused ? '#f4ce7e' : leftSec <= 5 ? '#fb7185' : leftSec <= 10 ? '#fbbf24' : '#e5a54c');
      if (!q.paused && leftSec > 0 && leftSec <= 5 && leftSec !== lastTickSec) {
        lastTickSec = leftSec;
        playSfx('tick');
      }
      return;
    }
    if (q.phase === 'reveal') {
      setText(timerNum, '✓');
      setStyle(timerArc, 'strokeDashoffset', '0');
      setStyle(timerArc, 'stroke', '#34d399');
      return;
    }
    if (q.paused) {
      setText(interCountdown, '⏸ ĐANG TẠM DỪNG');
      setText(lbCountdown, '⏸ ĐANG TẠM DỪNG');
      setText(podiumCountdown, '⏸ ĐANG TẠM DỪNG');
      return;
    }
    const leftSec = Math.ceil(Math.max(0, localEndsAt - Date.now()) / 1000);
    if (q.phase === 'intermission') {
      setText(interCountdown, leftSec > 0 ? `Bắt đầu vòng quay sau ${leftSec}s…` : 'Đang mở vòng quay…');
    } else if (q.phase === 'leaderboard') {
      setText(lbCountdown, leftSec > 0 ? `Chặng tiếp theo sau ${leftSec}s…` : 'Sắp bắt đầu…');
    } else if (q.phase === 'podium') {
      setText(podiumCountdown, leftSec > 0 ? `Trận mới bắt đầu sau ${leftSec}s…` : 'Đang mở trận mới…');
    }
  }, 150);

  // ===== LIVE SDK HOOKS =====
  if (window.Live) {
    Live.on('ready', ({ theme, state }) => {
      applyThemeMeta(theme);
      if (state?.viewers != null) setText(viewerCount || viewerPill, fmt(state.viewers));
      if (!quizFromMobile && state?.quiz) renderQuiz(state.quiz);
    });
    Live.on('state', (s) => {
      if (s?.viewers != null) setText(viewerCount || viewerPill, fmt(s.viewers));
      if (!quizFromMobile && s?.quiz) renderQuiz(s.quiz);
    });
    Live.on('tts', (ev) => enqueueTts(ev));
    Live.on('quiz.rewardFinalized', () => enterAwardSilence());
    Live.on('quiz.vote', (ev) => {
      const idx = Number(ev?.optionIndex ?? ev?.choice);
      if (ev?.user && idx >= 0 && idx <= 3) spawnFlyVoter(ev.user, idx);
    });
    Live.on('quiz.fiftyFifty', () => playSfx('fiftyFifty'));
    Live.on('quiz.hint', () => playSfx('hint'));
    Live.on('quiz.x2', () => { playSfx('x2'); spawnConfetti(34); });
  }
})();
