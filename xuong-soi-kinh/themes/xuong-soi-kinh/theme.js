// Xưởng Soi Kính Online 3D — 28 Bàn Làm Việc (24 Công Nhân + 4 PHÒNG SẾP) + Khu Chờ Bàn,
// Chỉ Top 3 Sếp cao nhất đi tuần tra, Hệ Thống Chức Vụ Xã Hội & Nhạc Xưởng Hybrid.

(function () {
  const K = window.Kit;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const fmtClock = (ms) => {
    const s = Math.max(0, Math.ceil((ms || 0) / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const hashStr = (s) => {
    let h = 2166136261;
    for (const c of String(s || '')) {
      h ^= c.charCodeAt(0);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  let hudRoot = null;
  let stickerLayer = null;
  let sceneBuilt = false;
  let workshopState = null;
  let latestViewers = 0;
  let latestTotals = {};
  let latestGoals = [];
  let warningTimer = null;
  let bannerTimer = null;
  let decreeTimer = null;
  let gachaTimer = null;
  let heartMenuTimer = null;
  let blackoutTimer = null;
  let blackoutActive = false;
  let workshopLightsRef = null;
  let currentLayoutMode = 'assembly';
  let layoutRefs = null;
  let layoutTransitionSeq = 0;
  let layoutTransitionTimer = null;
  let isLayoutTransitioning = false;
  const tickerQueue = [];
  let tickerShowing = false;
  let lastTickerText = '';
  let lastTickerAt = 0;
  const recentBigNotifyUser = new Map();

  let hypeScore = 15;
  let overdriveUntil = 0;
  let lastFrameT = performance.now();

  const rankMeta = new Map();
  const boostFX = new Map();
  const dizzyFX = new Map();
  const nearPromoCooldown = new Map();
  const teaCupUntil = new Map();
  const punishedUntil = new Map();
  const slappedUntil = new Map();
  const slapImpactAt = new Map();
  const slapPunchUntil = new Map();
  const evictedUntil = new Map();
  const patrolNextAt = new Map();
  const waitWanderNextAt = new Map();

  // ---------- Audio: êm dịu, tuyệt đối không buzzer/giật mình ----------
  function playGentleChime(notes = [523.25, 659.25, 783.99], gainPeak = 0.13) {
    const ctx = Live.audio?.();
    if (!ctx || Live.muted) return;
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.13);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.13);
      gain.gain.linearRampToValueAtTime(gainPeak, now + idx * 0.13 + 0.11);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.13);
      osc.stop(now + idx * 0.13 + 0.95);
    });
  }

  function playBreakerTrip() {
    const ctx = Live.audio?.();
    if (!ctx || Live.muted) return;
    const now = ctx.currentTime;
    // Tiếng "cạch" cầu dao ngắt + tiếng ù hạ nguồn êm
    const clackOsc = ctx.createOscillator();
    const clackGain = ctx.createGain();
    clackOsc.type = 'triangle';
    clackOsc.frequency.setValueAtTime(220, now);
    clackOsc.frequency.exponentialRampToValueAtTime(55, now + 0.08);
    clackGain.gain.setValueAtTime(0.09, now);
    clackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    clackOsc.connect(clackGain);
    clackGain.connect(ctx.destination);
    clackOsc.start(now);
    clackOsc.stop(now + 0.11);

    const humOsc = ctx.createOscillator();
    const humGain = ctx.createGain();
    humOsc.type = 'sine';
    humOsc.frequency.setValueAtTime(320, now + 0.04);
    humOsc.frequency.exponentialRampToValueAtTime(70, now + 0.49);
    humGain.gain.setValueAtTime(0.0001, now + 0.04);
    humGain.gain.linearRampToValueAtTime(0.08, now + 0.09);
    humGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    humOsc.connect(humGain);
    humGain.connect(ctx.destination);
    humOsc.start(now + 0.04);
    humOsc.stop(now + 0.52);
  }

  function playPowerRestore() {
    const ctx = Live.audio?.();
    if (!ctx || Live.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.35);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
    playGentleChime([523.25, 659.25, 783.99], 0.11);
  }

  // ---------- Bộ phát Nhạc Xưởng Hybrid (tự retry khi AudioContext chưa mở khóa) ----------
  const musicPlayer = (() => {
    let state = { playing: true, mode: 'lofi', volume: 55, trackIndex: 0, trackName: '🎧 Lo-fi Soi Kính', mp3Name: '' };
    let audioFiles = [];
    let audioEl = null;
    let synthTimer = null;
    let stepIdx = 0;
    let ducked = false;
    let duckTimer = null;

    async function refreshAudioFiles() {
      try {
        const d = await fetch('/api/theme-files?dir=music').then((r) => r.json());
        audioFiles = (d.files || [])
          .filter((f) => /\.(mp3|ogg|wav|m4a)$/i.test(f))
          .map((f) => ({ url: `assets/music/${encodeURIComponent(f)}`, name: f.replace(/\.[^.]+$/, '') }));
      } catch {}
    }
    refreshAudioFiles();

    const CHORDS = {
      lofi: [[174.61, 220.0, 261.63, 329.63], [164.81, 196.0, 246.94, 293.66], [146.83, 174.61, 220.0, 261.63], [130.81, 164.81, 196.0, 246.94]],
      chill: [[293.66, 369.99, 440.0, 587.33], [246.94, 293.66, 369.99, 493.88], [196.0, 246.94, 293.66, 392.0], [220.0, 277.18, 329.63, 440.0]],
      upbeat: [[261.63, 329.63, 392.0, 523.25], [293.66, 369.99, 440.0, 587.33], [329.63, 392.0, 493.88, 659.25], [392.0, 493.88, 587.33, 783.99]],
    };

    function effectiveVol() {
      const base = Math.min(1, Math.max(0, (state.volume ?? 55) / 100));
      return base * (ducked ? 0.25 : 1);
    }

    function updateAudioUnlockBtn(ctx) {
      const un = hudRoot?.querySelector('.wk-unmute');
      if (!un) return;
      const locked = Boolean(ctx && ctx.state === 'suspended' && !Live.muted);
      un.style.display = locked ? 'block' : 'none';
    }

    function playTone(ctx, { freq, type = 'sine', start = 0, dur = 0.4, peak = 0.06, endFreq = 0 }) {
      const now = ctx.currentTime + start;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq > 0) osc.frequency.exponentialRampToValueAtTime(endFreq, now + Math.min(dur, 0.14));
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), now + Math.min(0.04, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }

    function tickSynth() {
      synthTimer = null;
      if (!state.playing || Live.muted) return;
      const ctx = Live.audio?.();
      updateAudioUnlockBtn(ctx);

      if (!ctx || ctx.state !== 'running') {
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
        synthTimer = setTimeout(tickSynth, 450);
        return;
      }

      const mode = CHORDS[state.mode] ? state.mode : 'lofi';
      const chordSet = CHORDS[mode];
      const chord = chordSet[Math.floor(stepIdx / 4) % chordSet.length];
      const beat = stepIdx % 4;
      const vol = effectiveVol();

      if (mode === 'upbeat') {
        // Nhịp Pop/Tăng Ca sôi động (240ms/bước): trống kick + nốt nhảy vui tươi
        if (beat === 0 || beat === 2) {
          playTone(ctx, { freq: 115, endFreq: 42, type: 'sine', dur: 0.18, peak: 0.19 * vol });
          playTone(ctx, { freq: chord[0] * 0.5, type: 'triangle', dur: 0.32, peak: 0.11 * vol });
        } else {
          playTone(ctx, { freq: 880, endFreq: 420, type: 'triangle', dur: 0.07, peak: 0.045 * vol });
        }
        const arp = [chord[0], chord[2], chord[3], chord[1]];
        playTone(ctx, { freq: arp[beat] * 1.5, type: 'triangle', dur: 0.22, peak: 0.075 * vol });
      } else if (mode === 'chill') {
        // Nhịp Chill hộp nhạc / celesta trong trẻo (340ms/bước)
        if (beat === 0) {
          playTone(ctx, { freq: chord[0] * 0.5, type: 'sine', dur: 1.2, peak: 0.09 * vol });
        }
        const bellNote = chord[beat % chord.length] * (beat === 3 ? 2 : 1.5);
        playTone(ctx, { freq: bellNote, type: 'sine', dur: 0.65, peak: 0.065 * vol });
      } else {
        // Nhịp Lo-fi ấm trầm (500ms/bước): hợp âm jazz 7th + bass dịu
        if (beat === 0) {
          playTone(ctx, { freq: chord[0] * 0.5, type: 'triangle', dur: 1.75, peak: 0.12 * vol });
          chord.forEach((f, i) => playTone(ctx, { freq: f, type: 'sine', start: i * 0.03, dur: 1.65, peak: 0.055 * vol }));
        }
        if (beat === 0 || beat === 2) {
          playTone(ctx, { freq: chord[(stepIdx + 1) % chord.length] * 2, type: 'sine', dur: 0.5, peak: 0.045 * vol });
        }
      }

      stepIdx += 1;
      const interval = mode === 'upbeat' ? 240 : mode === 'chill' ? 340 : 500;
      synthTimer = setTimeout(tickSynth, interval);
    }

    function stopAll() {
      clearTimeout(synthTimer);
      synthTimer = null;
      if (audioEl) audioEl.pause();
    }

    function sync(next) {
      if (!next) return;
      const changedPlay = next.playing !== state.playing || next.trackIndex !== state.trackIndex || next.mode !== state.mode;
      state = { ...state, ...next };
      if (changedPlay) {
        stepIdx = 0;
        refreshAudioFiles();
      }
      if (audioEl) audioEl.volume = Math.min(0.65, 0.65 * effectiveVol());
      if (!state.playing || Live.muted) {
        stopAll();
        return;
      }
      if (changedPlay || (!synthTimer && (!audioEl || audioEl.paused))) {
        stopAll();
        if (audioFiles.length) {
          if (!audioEl) {
            audioEl = new Audio();
            audioEl.loop = true;
          }
          const picked = audioFiles[(state.trackIndex || 0) % audioFiles.length];
          state.mp3Name = picked.name;
          if (!audioEl.src.endsWith(picked.url)) audioEl.src = picked.url;
          audioEl.volume = Math.min(0.65, 0.65 * effectiveVol());
          audioEl.play().catch(() => { state.mp3Name = ''; tickSynth(); });
        } else {
          state.mp3Name = '';
          tickSynth();
        }
      }
    }

    function unlockNow() {
      const ctx = Live.audio?.();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().then(() => {
          updateAudioUnlockBtn(ctx);
          if (state.playing && !synthTimer) tickSynth();
        }).catch(() => {});
      } else {
        updateAudioUnlockBtn(ctx);
        if (state.playing && !synthTimer && (!audioEl || audioEl.paused)) sync(state);
      }
    }

    function duck(ms = 4000) {
      ducked = true;
      if (audioEl) audioEl.volume = Math.min(0.65, 0.65 * effectiveVol());
      clearTimeout(duckTimer);
      duckTimer = setTimeout(() => {
        ducked = false;
        if (audioEl) audioEl.volume = Math.min(0.65, 0.65 * effectiveVol());
      }, ms);
    }

    return { sync, duck, unlockNow, get state() { return state; } };
  })();

  // ---------- Sticker Emoji bay GPU-only (tối đa 18 phần tử) ----------
  function spawnStickers(emojis = ['✨', '❤️'], count = 6) {
    if (!stickerLayer) return;
    const maxNodes = 18;
    while (stickerLayer.children.length >= maxNodes) stickerLayer.firstElementChild?.remove();
    const n = Math.min(count, maxNodes - stickerLayer.children.length);
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      el.className = 'wk-sticker';
      el.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      el.style.left = `${150 + Math.random() * 760}px`;
      el.style.top = `${920 + Math.random() * 280}px`;
      el.style.setProperty('--dur', `${(1.5 + Math.random() * 0.7).toFixed(2)}s`);
      el.style.setProperty('--dx1', `${Math.round((Math.random() - 0.5) * 70)}px`);
      el.style.setProperty('--dx2', `${Math.round((Math.random() - 0.5) * 140)}px`);
      stickerLayer.appendChild(el);
      el.addEventListener('animationend', () => el.remove(), { once: true });
    }
  }

  function addHype(delta) {
    const now = Date.now();
    hypeScore = Math.min(100, Math.max(0, hypeScore + delta));
    if (hypeScore >= 100 && now > overdriveUntil) {
      overdriveUntil = now + 25000;
      playGentleChime([523.25, 659.25, 783.99, 1046.5], 0.12);
      spawnStickers(['⚡', '🔥', '🚀', '✨'], 8);
      K.scene3d?.fx3d?.({ fx3d: 'confetti', count: 140, colors: ['#38bdf8', '#2dd4bf', '#f472b6', '#fbbf24'] });
    }
  }

  function checkNearPromotion() {
    // Đã tắt toast báo gần lên cấp để tránh spam popup trên live
  }

  // ---------- Quản lý Bàn Làm Việc: Mở rộng chiều dọc — Trái (Phòng Sếp #1, Phòng Quản Lý #2-3, Góc Phạt) · Giữa/Phải (24 Công Nhân) · Trước (Khu Chờ) ----------
  const BOSS_THRONE = {
    id: 'boss-throne',
    vip: true,
    throne: true,
    x: -3.95,
    deskZ: -3.60,
    seatZ: -4.30,
    occupant: null,
  };
  const BOSS_DESKS = [
    { id: 'boss-1', vip: true, x: -3.95, deskZ: -0.20, seatZ: -0.90, occupant: null },
    { id: 'boss-2', vip: true, x: -3.95, deskZ: 3.20, seatZ: 2.50, occupant: null },
  ];

  const DESK_SLOTS = [];
  for (const deskZ of [-4.60, -2.20, 0.20, 4.40, 6.80, 9.20]) {
    for (const x of [-1.50, 0.25, 2.00, 3.75]) {
      DESK_SLOTS.push({ x, deskZ, seatZ: deskZ - 0.56, faceAngle: 0 });
    }
  }
  const ASSEMBLY_SLOTS = [];
  for (const z of [-4.60, -2.20, 0.20, 4.40, 6.80, 9.20]) {
    ASSEMBLY_SLOTS.push({ x: -1.55, deskZ: z, seatZ: z, faceAngle: 0.65 });
    ASSEMBLY_SLOTS.push({ x: 0.30, deskZ: z, seatZ: z, faceAngle: -0.65 });
    ASSEMBLY_SLOTS.push({ x: 1.95, deskZ: z, seatZ: z, faceAngle: 0.65 });
    ASSEMBLY_SLOTS.push({ x: 3.80, deskZ: z, seatZ: z, faceAngle: -0.65 });
  }
  const CLEANROOM_SLOTS = [];
  for (const deskZ of [-4.60, -2.20, 0.20, 4.40, 6.80, 9.20]) {
    for (const x of [-1.50, 0.25, 2.00, 3.75]) {
      CLEANROOM_SLOTS.push({ x, deskZ, seatZ: deskZ - 0.56, faceAngle: 0 });
    }
  }
  const WORKER_DESKS = ASSEMBLY_SLOTS.map((s, idx) => ({
    id: `desk-${idx + 1}`,
    vip: false,
    x: s.x,
    deskZ: s.deskZ,
    seatZ: s.seatZ,
    faceAngle: s.faceAngle,
    occupant: null,
  }));

  const WAITING_ZONE = { minX: -2.75, maxX: 2.75, minZ: 10.6, maxZ: 12.1 };
  const WAIT_LINES = [
    'Đang chờ bàn trống ☕',
    'Xưởng mới mái cao thoáng mát quá 🌿',
    'Ai nhường chỗ cho em với!',
  ];
  const PENALTY_CORNER = { x: -3.65, z: 7.40 };
  const TRANSFER_GATE = { x: 5.15, z: 2.30 };
  const PATROL_WAYPOINTS = [
    { x: -2.95, z: -3.2 }, { x: -2.95, z: 2.3 }, { x: -2.95, z: 6.4 },
    { x: -1.50, z: 2.3 }, { x: 1.13, z: 2.3 }, { x: 4.35, z: 2.3 },
    { x: 1.13, z: -3.4 }, { x: 1.13, z: -1.0 }, { x: 1.13, z: 5.6 }, { x: 1.13, z: 8.0 },
    { x: 1.13, z: 10.1 }, { x: -1.00, z: 10.1 }, { x: 3.15, z: 10.1 },
  ];
  const PATROL_LINES = [
    'Soi kỹ vào nhé em! 👑',
    'Kiểm tra độ sạch ESD nào! 🔬',
    'Đừng ngủ gật nha, coi chừng bị phạt! 👀',
    'Cố lên cuối ca phát lương! 💸',
    'Bàn này làm mượt ghê! 👏',
    'Anh em cố gắng đạt KPI! 📋',
  ];
  const WORKER_CHATTER_LINES = [
    'Soi kính muốn lòi con mắt 👀',
    'Sếp ơi cho xin ly trà sữa 🧋',
    'Kít này bóng loáng chuẩn ISO ✨',
    'Sắp tan ca chưa anh em ơi ⏰',
    'Cúi xuống làm bộ chăm chỉ nào 🤫',
    'Thả tim mạnh tay lên Quản lý 💎',
    'Đánh sếp nhớ rủ tui nha 🥊',
    'Mỏi lưng quá vươn vai cái 🙆',
    'Cầu dao đừng sập nữa nha ⚡',
    'Đói bụng kêu ọt ọt rồi 🍜',
    'Lương tháng này mua xe luôn 💸',
    'Hạt bụi nhỏ xíu cũng tóm gọn 🔍',
    'Bàn bên cạnh soi nhanh dữ ⚡',
    'Tỉnh ngủ đi nào đồng nghiệp ☕',
    'Cày cuốc vì nồi lẩu tối nay 🍲',
    'Gõ "lương" xem đủ chỉ tiêu chưa 📈',
  ];
  const CLEANROOM_CHATTER_LINES = [
    'Mặc đồ cách ly ngầu ghê 🧪',
    'Phòng sạch 0 hạt bụi nào 🛡️',
    'Áo trắng bảo hộ hơi bị xịn ✨',
  ];
  const BOSS_THRONE_LINES = [
    'Ngồi ngai Sếp soi cả xưởng 👑',
    'Ai lười là tui ghi sổ nha 📋',
    'Cả xưởng cố lên phát lương! 💸',
  ];

  const deskManager = (() => {
    const deskOfUser = new Map(); // userId -> desk object
    const waitingQueue = []; // FIFO array of userId
    const workerChatterLastAt = new Map();
    let nextGlobalChatterAt = Date.now() + 3500;
    let topThroneBossId = null; // Sếp cao nhất (#1) ngồi ngai riêng
    let topPatrolIds = new Set(); // 2 Sếp tiếp theo (#2 & #3) đi tuần tra xưởng

    function isInsideWaitingZone(x, z) {
      return (
        x >= WAITING_ZONE.minX - 0.1 &&
        x <= WAITING_ZONE.maxX + 0.1 &&
        z >= WAITING_ZONE.minZ - 0.1 &&
        z <= WAITING_ZONE.maxZ + 0.1
      );
    }

    function randomWaitingSpot(curX = 0, curZ = 11.35) {
      const spanX = WAITING_ZONE.maxX - WAITING_ZONE.minX;
      const spanZ = WAITING_ZONE.maxZ - WAITING_ZONE.minZ;
      for (let i = 0; i < 6; i++) {
        const x = +(WAITING_ZONE.minX + Math.random() * spanX).toFixed(2);
        const z = +(WAITING_ZONE.minZ + Math.random() * spanZ).toFixed(2);
        if (Math.hypot(x - curX, z - curZ) >= 0.7 || i === 5) return { x, z };
      }
      return { x: 0, z: 11.35 };
    }

    // ---------- Hệ thống tìm đường A* tránh va chạm bàn, băng chuyền & vách phòng sạch ----------
    const GRID_X0 = -5.5;
    const GRID_Z0 = -5.75;
    const GRID_CELL = 0.25;
    const GRID_COLS = 45;
    const GRID_ROWS = 78;
    const navCache = new Map();

    function getObstacles(mode = currentLayoutMode) {
      const rects = [
        // Bàn Sếp #1 & 2 bàn Quản Lý
        [BOSS_THRONE.x - 0.78, BOSS_THRONE.x + 0.78, BOSS_THRONE.deskZ - 0.45, BOSS_THRONE.deskZ + 0.48],
      ];
      for (const b of BOSS_DESKS) {
        rects.push([b.x - 0.78, b.x + 0.78, b.deskZ - 0.45, b.deskZ + 0.48]);
      }
      // 2 ghế dài hai bên Khu Vực Chờ Bàn
      for (const bx of [-3.32, 3.32]) {
        rects.push([bx - 0.36, bx + 0.36, 10.48, 12.22]);
      }
      if (mode === 'assembly') {
        // 2 dây chuyền băng tải dọc
        for (const bx of [-0.62, 2.88]) {
          rects.push([bx - 0.68, bx + 0.68, -5.22, 9.82]);
        }
      } else {
        // 24 bàn soi kính (chừa khoảng hở 0.12–0.18m tới ghế ngồi phía sau & lối đi ngang/dọc)
        const slots = mode === 'cleanroom' ? CLEANROOM_SLOTS : DESK_SLOTS;
        for (const s of slots) {
          rects.push([s.x - 0.72, s.x + 0.72, s.deskZ - 0.38, s.deskZ + 0.42]);
        }
        if (mode === 'cleanroom') {
          // Vách kính Phòng Sạch chừa cửa rộng 2.0m ở lối đi ngang (z: 1.3..3.3)
          for (const sideX of [-2.55, 4.75]) {
            rects.push([sideX - 0.22, sideX + 0.22, -5.30, 1.30]);
            rects.push([sideX - 0.22, sideX + 0.22, 3.30, 9.85]);
          }
        }
      }
      return rects;
    }

    function pointBlocked(x, z, rects) {
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]) return true;
      }
      return false;
    }

    function segmentClear(ax, az, bx, bz, rects) {
      const dx = bx - ax;
      const dz = bz - az;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const minX = r[0] + 0.02;
        const maxX = r[1] - 0.02;
        const minZ = r[2] + 0.02;
        const maxZ = r[3] - 0.02;
        if (minX >= maxX || minZ >= maxZ) continue;
        let t0 = 0;
        let t1 = 1;
        if (Math.abs(dx) < 1e-8) {
          if (ax < minX || ax > maxX) continue;
        } else {
          let tx0 = (minX - ax) / dx;
          let tx1 = (maxX - ax) / dx;
          if (tx0 > tx1) { const tmp = tx0; tx0 = tx1; tx1 = tmp; }
          t0 = Math.max(t0, tx0);
          t1 = Math.min(t1, tx1);
          if (t0 > t1) continue;
        }
        if (Math.abs(dz) < 1e-8) {
          if (az < minZ || az > maxZ) continue;
        } else {
          let tz0 = (minZ - az) / dz;
          let tz1 = (maxZ - az) / dz;
          if (tz0 > tz1) { const tmp = tz0; tz0 = tz1; tz1 = tmp; }
          t0 = Math.max(t0, tz0);
          t1 = Math.min(t1, tz1);
          if (t0 > t1) continue;
        }
        if (t0 <= t1) return false;
      }
      return true;
    }

    function getNav(mode = currentLayoutMode) {
      let nav = navCache.get(mode);
      if (nav) return nav;
      const rects = getObstacles(mode);
      const blocked = new Uint8Array(GRID_COLS * GRID_ROWS);
      for (let gz = 0; gz < GRID_ROWS; gz++) {
        const z = GRID_Z0 + gz * GRID_CELL;
        for (let gx = 0; gx < GRID_COLS; gx++) {
          const x = GRID_X0 + gx * GRID_CELL;
          if (pointBlocked(x, z, rects)) blocked[gz * GRID_COLS + gx] = 1;
        }
      }
      nav = { rects, blocked };
      navCache.set(mode, nav);
      return nav;
    }

    const toGx = (x) => Math.max(0, Math.min(GRID_COLS - 1, Math.round((x - GRID_X0) / GRID_CELL)));
    const toGz = (z) => Math.max(0, Math.min(GRID_ROWS - 1, Math.round((z - GRID_Z0) / GRID_CELL)));

    function nearestWalkable(gx, gz, blocked) {
      if (!blocked[gz * GRID_COLS + gx]) return [gx, gz];
      let best = null;
      let bestDist = Infinity;
      for (let rad = 1; rad <= 12; rad++) {
        for (let dz = -rad; dz <= rad; dz++) {
          const nz = gz + dz;
          if (nz < 0 || nz >= GRID_ROWS) continue;
          for (let dx = -rad; dx <= rad; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
            const nx = gx + dx;
            if (nx < 0 || nx >= GRID_COLS) continue;
            if (!blocked[nz * GRID_COLS + nx]) {
              const d = dx * dx + dz * dz;
              if (d < bestDist) {
                bestDist = d;
                best = [nx, nz];
              }
            }
          }
        }
        if (best) return best;
      }
      return [gx, gz];
    }

    function buildSafePath(fromX, fromZ, toX, toZ) {
      const nav = getNav(currentLayoutMode);
      const { rects, blocked } = nav;
      const sx = Number.isFinite(fromX) ? fromX : 0;
      const sz = Number.isFinite(fromZ) ? fromZ : 14.5;
      let gxT = Number.isFinite(toX) ? toX : 0;
      let gzT = Number.isFinite(toZ) ? toZ : 11.35;

      if (pointBlocked(gxT, gzT, rects)) {
        const [wx, wz] = nearestWalkable(toGx(gxT), toGz(gzT), blocked);
        gxT = +(GRID_X0 + wx * GRID_CELL).toFixed(2);
        gzT = +(GRID_Z0 + wz * GRID_CELL).toFixed(2);
      }

      if (segmentClear(sx, sz, gxT, gzT, rects)) {
        return [{ x: gxT, z: gzT }];
      }

      const [startX, startZ] = nearestWalkable(toGx(sx), toGz(sz), blocked);
      const [goalX, goalZ] = nearestWalkable(toGx(gxT), toGz(gzT), blocked);
      const total = GRID_COLS * GRID_ROWS;
      const startIdx = startZ * GRID_COLS + startX;
      const goalIdx = goalZ * GRID_COLS + goalX;

      if (startIdx === goalIdx) {
        return [{ x: gxT, z: gzT }];
      }

      const gScore = new Float32Array(total);
      gScore.fill(1e9);
      const parent = new Int32Array(total);
      parent.fill(-1);
      const closed = new Uint8Array(total);

      gScore[startIdx] = 0;
      const heap = [{ idx: startIdx, f: Math.hypot(goalX - startX, goalZ - startZ) }];
      const pushHeap = (node) => {
        heap.push(node);
        let i = heap.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (heap[p].f <= heap[i].f) break;
          const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
          i = p;
        }
      };
      const popHeap = () => {
        const top = heap[0];
        const last = heap.pop();
        if (heap.length) {
          heap[0] = last;
          let i = 0;
          while (true) {
            let best = i;
            const l = i * 2 + 1;
            const r = l + 1;
            if (l < heap.length && heap[l].f < heap[best].f) best = l;
            if (r < heap.length && heap[r].f < heap[best].f) best = r;
            if (best === i) break;
            const tmp = heap[i]; heap[i] = heap[best]; heap[best] = tmp;
            i = best;
          }
        }
        return top;
      };

      const DIRS = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142],
      ];

      let found = false;
      while (heap.length) {
        const cur = popHeap();
        const ci = cur.idx;
        if (closed[ci]) continue;
        closed[ci] = 1;
        if (ci === goalIdx) { found = true; break; }
        const cx = ci % GRID_COLS;
        const cz = (ci / GRID_COLS) | 0;
        const cg = gScore[ci];

        for (let k = 0; k < 8; k++) {
          const dx = DIRS[k][0];
          const dz = DIRS[k][1];
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nx >= GRID_COLS || nz < 0 || nz >= GRID_ROWS) continue;
          const ni = nz * GRID_COLS + nx;
          if (blocked[ni] || closed[ni]) continue;
          if (dx !== 0 && dz !== 0) {
            if (blocked[cz * GRID_COLS + nx] || blocked[nz * GRID_COLS + cx]) continue;
          }
          const ng = cg + DIRS[k][2];
          if (ng < gScore[ni]) {
            gScore[ni] = ng;
            parent[ni] = ci;
            pushHeap({ idx: ni, f: ng + Math.hypot(goalX - nx, goalZ - nz) });
          }
        }
      }

      if (!found) {
        return [{ x: gxT, z: gzT }];
      }

      const raw = [];
      let curIdx = goalIdx;
      while (curIdx !== -1 && curIdx !== startIdx) {
        const cx = curIdx % GRID_COLS;
        const cz = (curIdx / GRID_COLS) | 0;
        raw.push({
          x: +(GRID_X0 + cx * GRID_CELL).toFixed(2),
          z: +(GRID_Z0 + cz * GRID_CELL).toFixed(2),
        });
        curIdx = parent[curIdx];
      }
      raw.reverse();
      if (raw.length) {
        const last = raw[raw.length - 1];
        if (segmentClear(last.x, last.z, gxT, gzT, rects)) {
          raw[raw.length - 1] = { x: gxT, z: gzT };
        }
      } else {
        raw.push({ x: gxT, z: gzT });
      }

      // Làm mượt đường đi theo tầm nhìn thẳng để tránh ziczac
      const full = [{ x: sx, z: sz }, ...raw];
      const smooth = [];
      let anchor = 0;
      while (anchor < full.length - 1) {
        let next = full.length - 1;
        while (next > anchor + 1 && !segmentClear(full[anchor].x, full[anchor].z, full[next].x, full[next].z, rects)) {
          next--;
        }
        smooth.push(full[next]);
        anchor = next;
      }
      return smooth;
    }

    function movePersonTo(person, x, z, vip = false) {
      if (!person) return;
      if (person.slot && !person.slot.custom) person.slot.taken = null;
      const fx = person.wx ?? 0;
      const fz = person.wz ?? 14.5;
      const pts = buildSafePath(fx, fz, x, z);
      const dest = pts[pts.length - 1] || { x, z };
      person.slot = { x: dest.x, z: dest.z, vip, custom: true };
      person.tasks = [];
      person.task = null;
      if (Math.hypot(fx - dest.x, fz - dest.z) > 0.08) {
        person.tasks.push({ type: 'walk', pts }, { type: 'pose', pose: 'idle' });
      }
    }

    function refreshTopPatrolIds(now = Date.now()) {
      const candidates = [];
      for (const p of K.scene3d?.people?.() || []) {
        if (!p || p.npc || p.leaving) continue;
        if ((punishedUntil.get(p.id) || 0) > now) continue;
        const roleId = appointedRoleOf(p.id);
        const meta = rankMeta.get(p.id);
        const tier = meta?.rankTier || p.rankTier || 'worker';
        const prod = Number(meta?.productivity ?? p.productivity ?? 0);

        let prio = -1;
        if (roleId === 'ceo') prio = 4_000_000 + prod;
        else if (roleId === 'leader' || roleId === 'qc') prio = 3_000_000 + prod;
        else if (tier === 'boss') prio = 2_000_000 + prod;
        else if (tier === 'manager') prio = 1_000_000 + prod;

        if (prio >= 0) candidates.push({ id: p.id, prio });
      }
      candidates.sort((a, b) => b.prio - a.prio || a.id.localeCompare(b.id));
      topThroneBossId = candidates[0]?.id || null;
      // Chỉ 2 Sếp hạng #2 và #3 đi tuần tra quanh xưởng; Sếp #1 ngồi ghế riêng
      topPatrolIds = new Set(candidates.slice(1, 3).map((c) => c.id));
      return topPatrolIds;
    }

    function isPatrolManager(userId) {
      return topPatrolIds.has(userId);
    }

    function walkManagerTo(person, toX, toZ) {
      if (!person || person.leaving) return;
      if (person.slot && !person.slot.custom) person.slot.taken = null;
      const fx = person.wx ?? 0;
      const fz = person.wz ?? 14.5;
      const pts = buildSafePath(fx, fz, toX, toZ);
      const dest = pts[pts.length - 1] || { x: toX, z: toZ };
      person.slot = { x: dest.x, z: dest.z, vip: true, custom: true };
      person.tasks = [];
      person.task = null;
      if (Math.hypot(fx - dest.x, fz - dest.z) > 0.12) {
        person.tasks.push({ type: 'walk', pts }, { type: 'pose', pose: 'idle' });
      }
    }

    function walkManagerToTarget(actorId, targetId) {
      const actor = actorId ? K.scene3d?.person?.(actorId) : null;
      const target = targetId ? K.scene3d?.person?.(targetId) : null;
      if (!actor || !target || actor.leaving || actor.id === target.id) return;
      if (!actor.npc && !isPatrolManager(actor.id)) return;
      const destX = Math.max(-4.6, Math.min(4.6, target.wx || 0));
      const destZ = Math.max(-4.8, Math.min(11.0, (target.wz || 0) + 0.85));
      walkManagerTo(actor, destX, destZ);
      patrolNextAt.set(actor.id, Date.now() + 9000);
    }

    function isVipAuthority(userId) {
      const roleId = appointedRoleOf(userId);
      const tier = rankMeta.get(userId)?.rankTier || 'worker';
      return roleId === 'ceo' || roleId === 'leader' || roleId === 'qc' || tier === 'boss' || tier === 'manager';
    }

    function placeInWaitingZone(person) {
      if (!waitingQueue.includes(person.id)) waitingQueue.push(person.id);
      const spot = randomWaitingSpot(person.wx, person.wz);
      movePersonTo(person, spot.x, spot.z, false);
      waitWanderNextAt.set(person.id, Date.now() + 3500 + Math.random() * 4000);
    }

    function assignSeatOrQueue(person, preferVip = false) {
      if (!person || person.npc || person.leaving || isLayoutTransitioning) return;
      const now = Date.now();
      if ((punishedUntil.get(person.id) || 0) > now) return;
      refreshTopPatrolIds(now);

      const curDesk = deskOfUser.get(person.id);

      // Sếp cao nhất (#1) có 1 ghế ngai riêng chính giữa bục Sếp
      if (person.id === topThroneBossId) {
        if (curDesk === BOSS_THRONE) return;
        if (curDesk) {
          curDesk.occupant = null;
          deskOfUser.delete(person.id);
          if (!curDesk.vip) fillDeskFromQueue(curDesk);
        }
        if (BOSS_THRONE.occupant && BOSS_THRONE.occupant !== person.id) {
          const prevId = BOSS_THRONE.occupant;
          BOSS_THRONE.occupant = null;
          deskOfUser.delete(prevId);
        }
        removeFromWait(person.id);
        BOSS_THRONE.occupant = person.id;
        deskOfUser.set(person.id, BOSS_THRONE);
        movePersonTo(person, BOSS_THRONE.x, BOSS_THRONE.seatZ, true);
        return;
      }

      if (curDesk === BOSS_THRONE) {
        BOSS_THRONE.occupant = null;
        deskOfUser.delete(person.id);
      }

      // Chỉ Top #2 & #3 Sếp đi tuần tra xưởng, còn lại ngồi bàn làm việc
      if (isPatrolManager(person.id)) {
        if (curDesk && curDesk !== BOSS_THRONE) {
          curDesk.occupant = null;
          deskOfUser.delete(person.id);
          if (!curDesk.vip) fillDeskFromQueue(curDesk);
        }
        removeFromWait(person.id);
        if (!patrolNextAt.has(person.id)) {
          const wp = PATROL_WAYPOINTS[hashStr(person.id) % PATROL_WAYPOINTS.length];
          walkManagerTo(person, wp.x, wp.z);
          patrolNextAt.set(person.id, now + 2500 + (hashStr(person.id) % 3000));
        }
        return;
      }

      // Người đang bị đuổi khỏi bàn tạm thời dạo ở Khu Chờ, không ngồi lại ngay
      if ((evictedUntil.get(person.id) || 0) > now) {
        if (!deskOfUser.has(person.id) && !waitingQueue.includes(person.id)) {
          placeInWaitingZone(person);
        }
        return;
      }

      const activeDesk = deskOfUser.get(person.id);
      const wantVip = preferVip || isVipAuthority(person.id);

      // Nếu đã ngồi bàn VIP hoặc đang ngồi bàn thường mà không cần chuyển lên VIP -> giữ nguyên
      if (activeDesk && (activeDesk.vip || !wantVip)) return;

      if (wantVip) {
        const freeBoss = BOSS_DESKS.find((d) => !d.occupant);
        if (freeBoss) {
          if (activeDesk) activeDesk.occupant = null;
          removeFromWait(person.id);
          freeBoss.occupant = person.id;
          deskOfUser.set(person.id, freeBoss);
          movePersonTo(person, freeBoss.x, freeBoss.seatZ, true);
          if (activeDesk && !activeDesk.vip) fillDeskFromQueue(activeDesk);
          return;
        }
      }

      if (activeDesk) return;

      const freeDesk = WORKER_DESKS.find((d) => !d.occupant);
      if (freeDesk) {
        removeFromWait(person.id);
        freeDesk.occupant = person.id;
        deskOfUser.set(person.id, freeDesk);
        movePersonTo(person, freeDesk.x, freeDesk.seatZ, true);
        return;
      }

      // Hết 24 bàn công nhân -> dạo chơi trong Khu Chờ Bàn cố định phía trước
      if (!waitingQueue.includes(person.id)) {
        placeInWaitingZone(person);
      }
    }

    function removeFromWait(userId) {
      const idx = waitingQueue.indexOf(userId);
      if (idx >= 0) waitingQueue.splice(idx, 1);
      waitWanderNextAt.delete(userId);
    }

    function fillDeskFromQueue(desk) {
      if (!desk || desk.occupant) return;
      const now = Date.now();
      while (waitingQueue.length) {
        const nextId = waitingQueue.shift();
        waitWanderNextAt.delete(nextId);
        const p = K.scene3d?.person?.(nextId);
        if (p && !p.leaving && nextId !== topThroneBossId && !isPatrolManager(nextId) && (punishedUntil.get(nextId) || 0) <= now && (evictedUntil.get(nextId) || 0) <= now) {
          desk.occupant = nextId;
          deskOfUser.set(nextId, desk);
          movePersonTo(p, desk.x, desk.seatZ, true);
          return;
        }
      }
    }

    function vacateDesk(userId, sendToPenalty = false) {
      const desk = deskOfUser.get(userId);
      const p = K.scene3d?.person?.(userId);
      if (desk) {
        desk.occupant = null;
        deskOfUser.delete(userId);
        if (!desk.vip) fillDeskFromQueue(desk);
      }
      if (sendToPenalty && p) {
        removeFromWait(userId);
        movePersonTo(p, PENALTY_CORNER.x, PENALTY_CORNER.z, true);
      } else if (p && !p.leaving && userId !== topThroneBossId && !isPatrolManager(userId)) {
        placeInWaitingZone(p);
      }
    }

    function patrolTick(now) {
      const occupiedDesks = WORKER_DESKS.filter((d) => d.occupant);
      for (const p of K.scene3d?.people?.() || []) {
        if (!p || p.npc || p.leaving) continue;
        if (!isPatrolManager(p.id) || (punishedUntil.get(p.id) || 0) > now || (slappedUntil.get(p.id) || 0) > now) continue;
        if (deskOfUser.has(p.id)) {
          assignSeatOrQueue(p);
          continue;
        }
        if (p.walking) continue;
        const nextAt = patrolNextAt.get(p.id) || 0;
        if (now < nextAt) continue;

        let dest;
        if (occupiedDesks.length && Math.random() < 0.6) {
          const d = occupiedDesks[Math.floor(Math.random() * occupiedDesks.length)];
          dest = { x: Math.max(-4.6, Math.min(4.6, d.x)), z: Math.max(-4.8, Math.min(10.2, d.deskZ + 0.85)) };
        } else {
          const pool = PATROL_WAYPOINTS.filter((w) => Math.hypot(w.x - (p.wx || 0), w.z - (p.wz || 0)) > 0.6);
          dest = (pool.length ? pool : PATROL_WAYPOINTS)[Math.floor(Math.random() * (pool.length || PATROL_WAYPOINTS.length))];
        }
        walkManagerTo(p, dest.x, dest.z);
        patrolNextAt.set(p.id, now + 5500 + Math.random() * 4000);
        if (Math.random() < 0.45) {
          const line = PATROL_LINES[Math.floor(Math.random() * PATROL_LINES.length)];
          K.scene3d.P.say(p, line, 3200);
        }
      }
    }

    function waitingWanderTick(now) {
      for (const uid of waitingQueue) {
        const p = K.scene3d?.person?.(uid);
        if (!p || p.leaving || p.walking) continue;
        if ((punishedUntil.get(uid) || 0) > now) continue;
        const inside = isInsideWaitingZone(p.wx || 0, p.wz || 0);
        const nextAt = waitWanderNextAt.get(uid) || 0;
        if (inside && now < nextAt) continue;

        const spot = randomWaitingSpot(p.wx || 0, p.wz || 0);
        movePersonTo(p, spot.x, spot.z, false);
        waitWanderNextAt.set(uid, now + 4500 + Math.random() * 4500);
        if (inside && Math.random() < 0.2) {
          K.scene3d.P.say(p, WAIT_LINES[Math.floor(Math.random() * WAIT_LINES.length)], 3000);
        }
      }
    }

    function workerChatterTick(now) {
      if (blackoutActive || isLayoutTransitioning || now < nextGlobalChatterAt) return;
      const candidates = [];
      for (const d of [BOSS_THRONE, ...BOSS_DESKS, ...WORKER_DESKS]) {
        if (!d.occupant) continue;
        const p = K.scene3d?.person?.(d.occupant);
        if (!p || p.leaving || p.walking) continue;
        if ((punishedUntil.get(p.id) || 0) > now || (slappedUntil.get(p.id) || 0) > now) continue;
        if (now - (workerChatterLastAt.get(p.id) || 0) < 22000) continue;
        candidates.push({ desk: d, person: p });
      }
      if (!candidates.length) {
        nextGlobalChatterAt = now + 2000;
        return;
      }
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      let line;
      if (picked.desk === BOSS_THRONE) {
        line = BOSS_THRONE_LINES[Math.floor(Math.random() * BOSS_THRONE_LINES.length)];
      } else if (currentLayoutMode === 'cleanroom' && Math.random() < 0.35) {
        line = CLEANROOM_CHATTER_LINES[Math.floor(Math.random() * CLEANROOM_CHATTER_LINES.length)];
      } else {
        line = WORKER_CHATTER_LINES[Math.floor(Math.random() * WORKER_CHATTER_LINES.length)];
      }
      K.scene3d?.P?.say?.(picked.person, line, 3600);
      workerChatterLastAt.set(picked.person.id, now);
      nextGlobalChatterAt = now + 4200 + Math.random() * 3400;
    }

    function reconcile() {
      if (isLayoutTransitioning) return;
      const now = Date.now();
      refreshTopPatrolIds(now);

      // Dọn bàn của người đã rời xưởng
      for (const d of [BOSS_THRONE, ...BOSS_DESKS, ...WORKER_DESKS]) {
        if (!d.occupant) continue;
        const p = K.scene3d?.person?.(d.occupant);
        if (!p || p.leaving) {
          deskOfUser.delete(d.occupant);
          d.occupant = null;
          if (!d.vip) fillDeskFromQueue(d);
        }
      }
      // Nếu người ngồi Ngai Sếp #1 không còn là topThroneBossId thì nhường ghế
      if (BOSS_THRONE.occupant && BOSS_THRONE.occupant !== topThroneBossId) {
        const prev = K.scene3d?.person?.(BOSS_THRONE.occupant);
        deskOfUser.delete(BOSS_THRONE.occupant);
        BOSS_THRONE.occupant = null;
        if (prev && !prev.leaving) assignSeatOrQueue(prev);
      }
      // Người hết thời gian phạt quay lại xếp chỗ ngồi/tuần tra
      for (const [uid, until] of punishedUntil.entries()) {
        if (now > until) {
          punishedUntil.delete(uid);
          const p = K.scene3d?.person?.(uid);
          if (p && !p.leaving) assignSeatOrQueue(p);
        }
      }
      // Người hết thời gian đứng dậy khỏi bàn được ngồi lại (hoặc người chờ thế chỗ)
      for (const [uid, until] of evictedUntil.entries()) {
        if (now > until) {
          evictedUntil.delete(uid);
          const p = K.scene3d?.person?.(uid);
          if (p && !p.leaving) assignSeatOrQueue(p);
        }
      }
      // Xếp chỗ ngồi cho Sếp #1, đưa Top #2-#3 đi tuần tra và xếp bàn cho công nhân
      for (const p of K.scene3d?.people?.() || []) {
        if ((punishedUntil.get(p.id) || 0) > now || (slappedUntil.get(p.id) || 0) > now) continue;
        if (p.id === topThroneBossId && deskOfUser.get(p.id) !== BOSS_THRONE) {
          assignSeatOrQueue(p);
        } else if (isPatrolManager(p.id) && (deskOfUser.has(p.id) || waitingQueue.includes(p.id) || !patrolNextAt.has(p.id))) {
          assignSeatOrQueue(p);
        } else if (!isPatrolManager(p.id) && !deskOfUser.has(p.id) && !waitingQueue.includes(p.id)) {
          assignSeatOrQueue(p);
        }
      }
      patrolTick(now);
      waitingWanderTick(now);
      workerChatterTick(now);
    }

    function reset() {
      clearTimeout(layoutTransitionTimer);
      isLayoutTransitioning = false;
      layoutTransitionSeq += 1;
      for (const d of [BOSS_THRONE, ...BOSS_DESKS, ...WORKER_DESKS]) d.occupant = null;
      deskOfUser.clear();
      waitingQueue.length = 0;
      workerChatterLastAt.clear();
      topThroneBossId = null;
      topPatrolIds.clear();
      punishedUntil.clear();
      slappedUntil.clear();
      slapImpactAt.clear();
      slapPunchUntil.clear();
      evictedUntil.clear();
      patrolNextAt.clear();
      waitWanderNextAt.clear();
    }

    function chargeToPerson(actorId, targetId, returnAfterMs = 2400) {
      const actor = actorId ? K.scene3d?.person?.(actorId) : null;
      const target = targetId ? K.scene3d?.person?.(targetId) : null;
      if (!actor || !target || actor.leaving || actor.id === target.id) return;
      const side = (actor.wx || 0) < (target.wx || 0) ? -1 : 1;
      const destX = Math.max(-4.8, Math.min(4.8, (target.wx || 0) + side * 0.65));
      const destZ = Math.max(-4.8, Math.min(12.2, (target.wz || 0) + 0.35));
      movePersonTo(actor, destX, destZ, true);
      if (returnAfterMs > 0) {
        setTimeout(() => {
          const p = K.scene3d?.person?.(actorId);
          if (p && !p.leaving && (punishedUntil.get(actorId) || 0) <= Date.now()) {
            const cur = deskOfUser.get(p.id);
            if (cur) movePersonTo(p, cur.x, cur.seatZ, true);
            else assignSeatOrQueue(p);
          }
        }, returnAfterMs);
      }
    }

    function applyLayoutMode(mode = 'assembly') {
      const next = mode === 'desks' ? 'desks' : mode === 'cleanroom' ? 'cleanroom' : 'assembly';
      const changed = currentLayoutMode !== next;
      currentLayoutMode = next;
      if (layoutRefs) {
        layoutRefs.assemblyGroup.visible = next === 'assembly';
        layoutRefs.desksGroup.visible = next === 'desks';
        if (layoutRefs.cleanroomGroup) layoutRefs.cleanroomGroup.visible = next === 'cleanroom';
        if (layoutRefs.grid) layoutRefs.grid.visible = next !== 'cleanroom';
      }
      const slots = next === 'assembly' ? ASSEMBLY_SLOTS : next === 'cleanroom' ? CLEANROOM_SLOTS : DESK_SLOTS;
      for (let i = 0; i < WORKER_DESKS.length; i++) {
        const d = WORKER_DESKS[i];
        const s = slots[i];
        if (!d || !s) continue;
        d.x = s.x;
        d.deskZ = s.deskZ;
        d.seatZ = s.seatZ;
        d.faceAngle = s.faceAngle || 0;
        if (d.occupant && changed) {
          const p = K.scene3d?.person?.(d.occupant);
          if (p && !p.leaving) movePersonTo(p, d.x, d.seatZ, true);
        }
      }
      for (const p of K.scene3d?.people?.() || []) styleWorkerMesh(p, performance.now());
    }

    function setTransitionVeil(show, label = '') {
      const veil = hudRoot?.querySelector('.wk-transition-veil');
      if (!veil) return;
      const span = veil.querySelector('span');
      if (span && label) span.textContent = label;
      veil.classList.toggle('show', Boolean(show));
    }

    function transitionLayoutMode(mode = 'assembly', { animate = true } = {}) {
      const next = mode === 'desks' ? 'desks' : mode === 'cleanroom' ? 'cleanroom' : 'assembly';
      if (!animate || !sceneBuilt || currentLayoutMode === next) {
        clearTimeout(layoutTransitionTimer);
        isLayoutTransitioning = false;
        setTransitionVeil(false);
        applyLayoutMode(next);
        renderHud();
        return;
      }

      layoutTransitionSeq += 1;
      const seq = layoutTransitionSeq;
      clearTimeout(layoutTransitionTimer);
      isLayoutTransitioning = true;

      // Bước 1: Tất cả công nhân đứng dậy, đi bộ thành hàng qua Cửa Chuyển Xưởng
      const people = (K.scene3d?.people?.() || []).filter((p) => p && !p.npc && !p.leaving);
      people.forEach((p, idx) => {
        const gz = +(1.40 + (idx % 6) * 0.34).toFixed(2);
        const gx = +(TRANSFER_GATE.x - (Math.floor(idx / 6) * 0.45)).toFixed(2);
        walkManagerTo(p, gx, gz);
        if (idx < 6) {
          K.scene3d?.P?.say?.(p, next === 'cleanroom' ? '🧪 Đi mặc đồ cách ly thôi!' : '🚶 Di chuyển sang xưởng mới!', 2400);
        }
      });

      const bannerTxt = next === 'cleanroom'
        ? '🧪 ĐANG VÀO PHÒNG SẠCH — MẶC ĐỒ CÁCH LY...'
        : next === 'desks'
          ? '🔬 ĐANG DI CHUYỂN SANG XƯỞNG BÀN SOI KÍNH...'
          : '🏭 ĐANG DI CHUYỂN SANG CHUYỀN LẮP RÁP...';

      layoutTransitionTimer = setTimeout(() => {
        if (seq !== layoutTransitionSeq) return;
        setTransitionVeil(true, bannerTxt);

        layoutTransitionTimer = setTimeout(() => {
          if (seq !== layoutTransitionSeq) return;
          applyLayoutMode(next);

          // Bước 2: Sau khi đổi không gian + thay đồ cách ly, đi từ Cửa Chuyển Xưởng về chỗ mới
          for (const p of (K.scene3d?.people?.() || [])) {
            if (!p || p.npc || p.leaving) continue;
            const d = deskOfUser.get(p.id);
            if (d) {
              movePersonTo(p, d.x, d.seatZ, true);
            } else if (waitingQueue.includes(p.id)) {
              const spot = randomWaitingSpot(p.wx, p.wz);
              movePersonTo(p, spot.x, spot.z, false);
            } else if (isPatrolManager(p.id)) {
              const wp = PATROL_WAYPOINTS[hashStr(p.id) % PATROL_WAYPOINTS.length];
              walkManagerTo(p, wp.x, wp.z);
            }
          }

          renderHud();
          layoutTransitionTimer = setTimeout(() => {
            if (seq !== layoutTransitionSeq) return;
            setTransitionVeil(false);
            isLayoutTransitioning = false;
            reconcile();
            renderHud();
          }, 680);
        }, 560);
      }, 960);
    }

    function moveOutTo(person, x, z) {
      movePersonTo(person, x, z, false);
    }

    return {
      assignSeatOrQueue,
      vacateDesk,
      walkManagerToTarget,
      chargeToPerson,
      moveOutTo,
      buildSafePath,
      applyLayoutMode,
      transitionLayoutMode,
      isPatrolManager,
      isThroneBoss: (id) => id === topThroneBossId,
      reconcile,
      reset,
      isSeated: (id) => deskOfUser.has(id),
      getSeatedDesk: (id) => deskOfUser.get(id) || null,
      stats: () => ({
        workerSeated: WORKER_DESKS.filter((d) => d.occupant).length,
        workerTotal: WORKER_DESKS.length,
        bossSeated: (BOSS_THRONE.occupant ? 1 : 0) + BOSS_DESKS.filter((d) => d.occupant).length,
        waiting: waitingQueue.length,
      }),
    };
  })();

  // ---------- Bộ dựng nhân vật 3D Chibi dễ thương ----------
  let chibiCache = null;

  function drawChibiFaceTexture(T, variant) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);

    for (const cx of [64, 192]) {
      const grad = g.createRadialGradient(cx, 152, 4, cx, 152, 26);
      grad.addColorStop(0, 'rgba(255, 118, 150, 0.72)');
      grad.addColorStop(1, 'rgba(255, 118, 150, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, 152, 26, 0, Math.PI * 2);
      g.fill();
    }

    g.strokeStyle = '#3b2418';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(64, 84);
    g.quadraticCurveTo(84, 74, 102, 84);
    g.moveTo(154, 84);
    g.quadraticCurveTo(172, 74, 192, 84);
    g.stroke();

    const drawBigEye = (cx, cy, star = false) => {
      g.fillStyle = '#1b141a';
      g.beginPath();
      g.ellipse(cx, cy, 22, 27, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(cx - 7, cy - 9, 8.5, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(cx + 7, cy + 7, 4.2, 0, Math.PI * 2);
      g.fill();
      if (star) {
        g.fillStyle = '#fde047';
        g.beginPath();
        g.arc(cx + 6, cy - 10, 4, 0, Math.PI * 2);
        g.fill();
      }
    };

    const drawHappyArcEye = (cx, cy) => {
      g.strokeStyle = '#1b141a';
      g.lineWidth = 8;
      g.beginPath();
      g.arc(cx, cy + 8, 19, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
    };

    if (variant === 1) {
      drawHappyArcEye(84, 116);
      drawHappyArcEye(172, 116);
    } else if (variant === 3) {
      drawBigEye(84, 116);
      drawHappyArcEye(172, 116);
    } else {
      drawBigEye(84, 116, variant === 5);
      drawBigEye(172, 116, variant === 5);
    }

    if (variant === 4) {
      g.strokeStyle = '#334155';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(84, 116, 31, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(172, 116, 31, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(115, 116);
      g.lineTo(141, 116);
      g.stroke();
    }

    g.fillStyle = 'rgba(220, 120, 100, 0.55)';
    g.beginPath();
    g.arc(128, 144, 3.5, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = '#5c2626';
    g.lineWidth = 6;
    if (variant === 2) {
      g.beginPath();
      g.arc(118, 162, 10, 0, Math.PI);
      g.arc(138, 162, 10, 0, Math.PI);
      g.stroke();
    } else if (variant === 5) {
      g.fillStyle = '#e11d48';
      g.beginPath();
      g.arc(128, 160, 18, 0, Math.PI);
      g.closePath();
      g.fill();
      g.stroke();
    } else {
      g.beginPath();
      g.arc(128, 158, 15, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
    }

    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function getChibiCache(T) {
    if (chibiCache) return chibiCache;
    chibiCache = {
      faces: [0, 1, 2, 3, 4, 5].map((i) => new T.MeshBasicMaterial({ map: drawChibiFaceTexture(T, i), transparent: true, depthWrite: false })),
      geo: {
        leg: new T.CapsuleGeometry(0.068, 0.15, 6, 12),
        shoe: new T.BoxGeometry(0.145, 0.085, 0.21),
        sole: new T.BoxGeometry(0.152, 0.025, 0.22),
        body: new T.CapsuleGeometry(0.22, 0.24, 8, 18),
        collar: new T.TorusGeometry(0.14, 0.032, 8, 18),
        badge: new T.BoxGeometry(0.11, 0.075, 0.02),
        head: new T.SphereGeometry(0.32, 24, 20),
        face: new T.SphereGeometry(0.324, 20, 16, Math.PI / 2 - 0.85, 1.7, 0.72, 1.65),
        ear: new T.SphereGeometry(0.068, 12, 10),
        arm: new T.CapsuleGeometry(0.058, 0.19, 6, 12),
        hand: new T.SphereGeometry(0.062, 12, 10),
        hairCap: new T.SphereGeometry(0.336, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.34),
        hairBack: new T.SphereGeometry(0.332, 20, 16, Math.PI, Math.PI, 0.24, Math.PI * 0.68),
        hairBang: new T.BoxGeometry(0.42, 0.08, 0.12),
        hairBun: new T.SphereGeometry(0.135, 14, 12),
        goggleBand: new T.TorusGeometry(0.328, 0.018, 6, 24, Math.PI * 1.15),
        goggleRim: new T.TorusGeometry(0.072, 0.016, 8, 18),
        goggleLens: new T.CylinderGeometry(0.062, 0.062, 0.018, 14),
        catBand: new T.TorusGeometry(0.34, 0.024, 8, 22, Math.PI),
        catEar: new T.ConeGeometry(0.075, 0.13, 4),
        crownBase: new T.CylinderGeometry(0.17, 0.15, 0.08, 16),
        crownSpike: new T.ConeGeometry(0.045, 0.12, 6),
        crownGem: new T.OctahedronGeometry(0.04, 0),
        cup: new T.CylinderGeometry(0.07, 0.052, 0.18, 12),
        cupLid: new T.CylinderGeometry(0.076, 0.076, 0.022, 12),
        straw: new T.CylinderGeometry(0.01, 0.01, 0.12, 6),
      },
      mat: {
        pants: new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
        shoe: new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }),
        sole: new T.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.5 }),
        collar: new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
        badge: new T.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.15 }),
        band: new T.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
        silver: new T.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 }),
        lens: new T.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 0.5, transparent: true, opacity: 0.82 }),
        catNeon: new T.MeshStandardMaterial({ color: 0xc084fc, emissive: 0xa855f7, emissiveIntensity: 0.3 }),
        gold: new T.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.18, metalness: 0.55, roughness: 0.35 }),
        ruby: new T.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.3 }),
        teaCup: new T.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.35, transparent: true, opacity: 0.92 }),
        teaLid: new T.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 }),
      },
    };
    return chibiCache;
  }

  function buildChibiWorker(T, person) {
    const cache = getChibiCache(T);
    const G = cache.geo;
    const M = cache.mat;
    const h = hashStr(person.id);

    const skins = ['#e9bf9a', '#e2b48d', '#ecc5a3'];
    const hairColors = ['#4b3121', '#23293a', '#a47551', '#f472b6', '#60a5fa', '#a78bfa'];
    const skinColor = skins[h % skins.length];
    const hairColor = person.npc ? '#23293a' : hairColors[(h >> 3) % hairColors.length];
    const hairStyle = person.npc ? 2 : (h >> 6) % 4;
    const faceIdx = person.npc ? 4 : (h >> 9) % cache.faces.length;

    for (const child of [...person.torso.children]) {
      person.torso.remove(child);
      if (child.isMesh) { child.geometry?.dispose?.(); child.material?.dispose?.(); }
    }

    // Group gốc bên trong person.torso để chỉnh độ cao khi ngồi mà không bị scene3d ghi đè
    const chibiRoot = new T.Group();
    const coatColor = person.npc ? '#f8fafc' : (person.rankColor || '#38bdf8');
    const coatMat = new T.MeshStandardMaterial({ color: coatColor, roughness: 0.8 });
    const skinMat = new T.MeshStandardMaterial({ color: skinColor, roughness: 0.92 });
    const hairMat = new T.MeshStandardMaterial({ color: hairColor, roughness: 0.65 });

    const makeLeg = (sx) => {
      const pivot = new T.Group();
      pivot.position.set(sx * 0.105, 0.34, 0);
      const leg = new T.Mesh(G.leg, M.pants);
      leg.position.y = -0.11;
      const shoe = new T.Mesh(G.shoe, M.shoe);
      shoe.position.set(0, -0.27, 0.03);
      const sole = new T.Mesh(G.sole, M.sole);
      sole.position.set(0, -0.315, 0.03);
      pivot.add(leg, shoe, sole);
      return pivot;
    };
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);

    const body = new T.Mesh(G.body, coatMat);
    body.position.y = 0.57;
    const collar = new T.Mesh(G.collar, M.collar);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.77, 0.02);
    const badge = new T.Mesh(G.badge, M.badge);
    badge.position.set(0.10, 0.64, 0.215);

    const headGroup = new T.Group();
    headGroup.position.set(0, 1.07, 0);
    const head = new T.Mesh(G.head, skinMat);
    const face = new T.Mesh(G.face, cache.faces[faceIdx]);
    const earL = new T.Mesh(G.ear, skinMat); earL.position.set(-0.31, -0.02, 0);
    const earR = new T.Mesh(G.ear, skinMat); earR.position.set(0.31, -0.02, 0);
    headGroup.add(head, face, earL, earR);

    const hairGroup = new T.Group();
    const hairCap = new T.Mesh(G.hairCap, hairMat); hairCap.position.y = 0.03;
    const hairBack = new T.Mesh(G.hairBack, hairMat); hairBack.rotation.y = 0;
    hairGroup.add(hairCap, hairBack);

    if (hairStyle === 0) {
      const bangs = new T.Mesh(G.hairBang, hairMat); bangs.position.set(0, 0.22, 0.24);
      hairGroup.add(bangs);
    } else if (hairStyle === 1) {
      const bunL = new T.Mesh(G.hairBun, hairMat); bunL.position.set(-0.26, 0.26, -0.02);
      const bunR = new T.Mesh(G.hairBun, hairMat); bunR.position.set(0.26, 0.26, -0.02);
      const bangs = new T.Mesh(G.hairBang, hairMat); bangs.scale.set(0.9, 0.85, 0.85); bangs.position.set(0, 0.22, 0.23);
      hairGroup.add(bunL, bunR, bangs);
    } else if (hairStyle === 2) {
      const tuft = new T.Mesh(G.hairBun, hairMat); tuft.scale.set(1.1, 0.7, 1.2); tuft.position.set(0.05, 0.32, 0.04);
      hairGroup.add(tuft);
    } else {
      const puffL = new T.Mesh(G.hairBun, hairMat); puffL.scale.set(0.85, 1.2, 0.9); puffL.position.set(-0.27, -0.06, -0.10);
      const puffR = new T.Mesh(G.hairBun, hairMat); puffR.scale.set(0.85, 1.2, 0.9); puffR.position.set(0.27, -0.06, -0.10);
      hairGroup.add(puffL, puffR);
    }
    headGroup.add(hairGroup);

    // Bộ đồ bảo hộ cách ly Phòng Sạch (mũ trùm đầu + kính chắn + khẩu trang + găng tay + bọc giày)
    const ppeWhiteMat = new T.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 });
    const ppeMaskMat = new T.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.55 });
    const ppeVisorMat = new T.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42, roughness: 0.15, metalness: 0.1 });
    const ppeGloveMat = new T.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 });

    const ppeHood = new T.Mesh(
      new T.SphereGeometry(0.344, 22, 16, Math.PI * 0.72, Math.PI * 1.56, 0, Math.PI * 0.88),
      ppeWhiteMat
    );
    const ppeHoodTop = new T.Mesh(new T.SphereGeometry(0.344, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.36), ppeWhiteMat);
    const ppeMask = new T.Mesh(new T.BoxGeometry(0.25, 0.135, 0.12), ppeMaskMat);
    ppeMask.position.set(0, -0.11, 0.25);
    const ppeVisor = new T.Mesh(
      new T.CylinderGeometry(0.348, 0.348, 0.145, 18, 1, true, -0.68, 1.36),
      ppeVisorMat
    );
    ppeVisor.position.set(0, 0.04, 0.01);
    headGroup.add(ppeHood, ppeHoodTop, ppeMask, ppeVisor);

    const ppeChestStripe = new T.Mesh(new T.BoxGeometry(0.24, 0.055, 0.03), ppeGloveMat);
    ppeChestStripe.position.set(0, 0.61, 0.22);

    const goggleBand = new T.Mesh(G.goggleBand, M.band);
    goggleBand.rotation.x = Math.PI / 2 - 0.42;
    goggleBand.rotation.z = -0.14;
    goggleBand.position.set(0, 0.23, 0.0);
    headGroup.add(goggleBand);

    for (const gx of [-0.085, 0.085]) {
      const rim = new T.Mesh(G.goggleRim, M.silver); rim.position.set(gx, 0.27, 0.20); rim.rotation.x = -0.45;
      const lens = new T.Mesh(G.goggleLens, M.lens); lens.rotation.x = Math.PI / 2 - 0.45; lens.position.set(gx, 0.27, 0.20);
      headGroup.add(rim, lens);
    }

    const catHeadset = new T.Group();
    const catBand = new T.Mesh(G.catBand, M.catNeon);
    const ceL = new T.Mesh(G.catEar, M.catNeon); ceL.position.set(-0.23, 0.34, 0); ceL.rotation.z = 0.35;
    const ceR = new T.Mesh(G.catEar, M.catNeon); ceR.position.set(0.23, 0.34, 0); ceR.rotation.z = -0.35;
    catHeadset.add(catBand, ceL, ceR);
    catHeadset.visible = false;
    headGroup.add(catHeadset);

    const crownGroup = new T.Group();
    crownGroup.position.set(0, 0.38, 0);
    crownGroup.add(new T.Mesh(G.crownBase, M.gold));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sp = new T.Mesh(G.crownSpike, M.gold);
      sp.position.set(Math.cos(a) * 0.125, 0.085, Math.sin(a) * 0.125);
      crownGroup.add(sp);
    }
    const gem = new T.Mesh(G.crownGem, M.ruby); gem.position.set(0, 0.07, 0.16);
    crownGroup.add(gem);
    crownGroup.visible = false;
    headGroup.add(crownGroup);

    const makeArm = (sx) => {
      const pivot = new T.Group();
      pivot.position.set(sx * 0.275, 0.72, 0);
      const sleeve = new T.Mesh(G.arm, coatMat); sleeve.position.y = -0.12;
      const hand = new T.Mesh(G.hand, skinMat); hand.position.y = -0.26;
      const glove = new T.Mesh(new T.SphereGeometry(0.072, 12, 10), ppeGloveMat); glove.position.y = -0.26;
      glove.visible = false;
      pivot.add(sleeve, hand, glove);
      pivot._glove = glove;
      return pivot;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    const ppeBootL = new T.Mesh(new T.BoxGeometry(0.17, 0.11, 0.24), ppeWhiteMat);
    ppeBootL.position.set(0, -0.27, 0.03);
    ppeBootL.visible = false;
    leftLeg.add(ppeBootL);
    const ppeBootR = new T.Mesh(new T.BoxGeometry(0.17, 0.11, 0.24), ppeWhiteMat);
    ppeBootR.position.set(0, -0.27, 0.03);
    ppeBootR.visible = false;
    rightLeg.add(ppeBootR);

    const ppeParts = [ppeHood, ppeHoodTop, ppeMask, ppeVisor, ppeChestStripe, leftArm._glove, rightArm._glove, ppeBootL, ppeBootR];
    for (const part of ppeParts) part.visible = false;

    const teaGroup = new T.Group();
    const cup = new T.Mesh(G.cup, M.teaCup);
    const lid = new T.Mesh(G.cupLid, M.teaLid); lid.position.y = 0.095;
    const straw = new T.Mesh(G.straw, M.teaLid); straw.position.set(0.02, 0.15, 0); straw.rotation.z = -0.25;
    teaGroup.add(cup, lid, straw);
    teaGroup.position.set(0, -0.26, 0.10);
    teaGroup.visible = false;
    rightArm.add(teaGroup);

    const clipboardGroup = new T.Group();
    const board = new T.Mesh(
      new T.BoxGeometry(0.16, 0.21, 0.025),
      new T.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 })
    );
    const sheet = new T.Mesh(
      new T.BoxGeometry(0.13, 0.17, 0.01),
      new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    sheet.position.z = 0.014;
    const clip = new T.Mesh(new T.BoxGeometry(0.06, 0.025, 0.03), M.silver);
    clip.position.set(0, 0.095, 0.012);
    clipboardGroup.add(board, sheet, clip);
    clipboardGroup.position.set(0.03, -0.24, 0.11);
    clipboardGroup.rotation.x = -0.35;
    clipboardGroup.visible = false;
    rightArm.add(clipboardGroup);

    const shadowDisc = new T.Mesh(
      new T.CircleGeometry(0.28, 18),
      new T.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.22, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.015;

    chibiRoot.add(shadowDisc, leftLeg, rightLeg, body, collar, badge, ppeChestStripe, headGroup, leftArm, rightArm);
    person.torso.add(chibiRoot);
    person._chibi = { chibiRoot, headGroup, coatMat, leftLeg, rightLeg, leftArm, rightArm, hairGroup, ppeParts, catHeadset, crownGroup, teaGroup, clipboardGroup };
  }

  function makeFloorSignCanvas(text, bg, fg) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(10, 10, 492, 76, 38);
    g.fill();
    g.font = '800 36px "Be Vietnam Pro", system-ui, sans-serif';
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 49);
    return c;
  }

  function makeHazardStripeTexture(T) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#eab308';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#1e293b';
    for (let i = -128; i < 256; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 16, 0);
      g.lineTo(i - 48, 128);
      g.lineTo(i - 64, 128);
      g.closePath();
      g.fill();
    }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(1, 2);
    return tex;
  }

  // ---------- 3D Nội thất Xưởng trên nền 2.5D Công Nghiệp: Bục Sếp/Quản Lý/Phạt/Chờ · 24 Vị Trí Trải Dọc Sâu ----------
  function buildEsdWorkshop3D() {
    const threeApi = K.scene3d?.three;
    if (!threeApi || !threeApi.THREE || !threeApi.scene || sceneBuilt) return;
    sceneBuilt = true;
    const { THREE: T, scene } = threeApi;

    const group = new T.Group();
    group.name = 'EsdWorkshop3D';

    // 1. Vạch kẻ lối đi tuần tra mờ hài hòa trên nền sàn epoxy ảnh 2.5D
    const grid = new T.GridHelper(32, 32, 0x94a3b8, 0xcbd5e1);
    grid.position.set(0, 0.01, 2.8);
    if (grid.material) {
      grid.material.transparent = true;
      grid.material.opacity = 0.20;
    }
    grid.visible = currentLayoutMode !== 'cleanroom';
    group.add(grid);

    const laneMat = new T.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7, transparent: true, opacity: 0.34 });
    const crossAisle = new T.Mesh(new T.BoxGeometry(10.6, 0.014, 1.05), laneMat);
    crossAisle.position.set(0.35, 0.008, 2.30);
    const midAisle = new T.Mesh(new T.BoxGeometry(0.72, 0.014, 16.0), laneMat);
    midAisle.position.set(-2.65, 0.008, 2.40);
    group.add(crossAisle, midAisle);

    const stripeMat = new T.MeshStandardMaterial({ map: makeHazardStripeTexture(T), roughness: 0.6 });

    // 2. BÊN TRÁI: Khu PHÒNG SẾP (#1), Khu PHÒNG QUẢN LÝ (#2-3) & GÓC PHẠT
    const makeZoneSign = (text, bg, fg, x, z, width = 2.05) => {
      const tex = new T.CanvasTexture(makeFloorSignCanvas(text, bg, fg));
      tex.colorSpace = T.SRGBColorSpace;
      const m = new T.Mesh(
        new T.PlaneGeometry(width, 0.38),
        new T.MeshBasicMaterial({ map: tex, transparent: true })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.06, z);
      group.add(m);
    };

    // PHÒNG SẾP (Trái trên)
    const vipDeck = new T.Mesh(
      new T.BoxGeometry(2.25, 0.08, 2.65),
      new T.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.65 })
    );
    vipDeck.position.set(-3.95, 0.02, -3.95);
    const throneCarpet = new T.Mesh(
      new T.BoxGeometry(1.75, 0.02, 1.95),
      new T.MeshStandardMaterial({ color: 0xfca5a5, roughness: 0.55 })
    );
    throneCarpet.position.set(-3.95, 0.055, -3.98);
    const vipTrimMat = new T.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.18 });
    const vipTrim = new T.Mesh(new T.BoxGeometry(2.28, 0.04, 0.07), vipTrimMat);
    vipTrim.position.set(-3.95, 0.06, -2.62);
    group.add(vipDeck, throneCarpet, vipTrim);
    makeZoneSign('👑 PHÒNG SẾP', 'rgba(180, 83, 9, 0.92)', '#fef9c3', -3.95, -2.85, 1.95);

    // PHÒNG QUẢN LÝ (Trái giữa)
    const mgrDeck = new T.Mesh(
      new T.BoxGeometry(2.25, 0.06, 6.20),
      new T.MeshStandardMaterial({ color: 0xede9fe, roughness: 0.7 })
    );
    mgrDeck.position.set(-3.95, 0.015, 1.15);
    const mgrTrim = new T.Mesh(
      new T.BoxGeometry(0.06, 0.04, 6.20),
      new T.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.45 })
    );
    mgrTrim.position.set(-2.84, 0.04, 1.15);
    group.add(mgrDeck, mgrTrim);
    makeZoneSign('🎖️ PHÒNG QUẢN LÝ', 'rgba(109, 40, 217, 0.90)', '#f5f3ff', -3.95, 4.00, 2.05);

    // GÓC PHẠT (Trái dưới — giữ nguyên tính năng phạt đứng góc)
    const penaltyPad = new T.Mesh(
      new T.BoxGeometry(1.45, 0.03, 1.35),
      new T.MeshStandardMaterial({ color: 0xfca5a5, roughness: 0.8 })
    );
    penaltyPad.position.set(PENALTY_CORNER.x, 0.02, PENALTY_CORNER.z);
    const penaltyBorder = new T.Mesh(new T.BoxGeometry(1.52, 0.035, 0.08), stripeMat);
    penaltyBorder.position.set(PENALTY_CORNER.x, 0.025, PENALTY_CORNER.z + 0.68);
    group.add(penaltyPad, penaltyBorder);
    makeZoneSign('⚠️ GÓC PHẠT', 'rgba(185, 28, 28, 0.92)', '#fef2f2', PENALTY_CORNER.x, PENALTY_CORNER.z + 0.92, 1.65);

    // 3. KHU VỰC CHỜ BÀN phía trước (trọn trong khung hình dọc mở rộng)
    const loungeFloor = new T.Mesh(
      new T.BoxGeometry(7.2, 0.03, 2.15),
      new T.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.85 })
    );
    loungeFloor.position.set(0, 0.015, 11.35);
    group.add(loungeFloor);

    const loungeBorderMat = new T.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.5 });
    for (const [bx, bz, bw, bd] of [
      [0, 10.28, 7.24, 0.07],
      [0, 12.42, 7.24, 0.07],
      [-3.6, 11.35, 0.07, 2.18],
      [3.6, 11.35, 0.07, 2.18],
    ]) {
      const bar = new T.Mesh(new T.BoxGeometry(bw, 0.04, bd), loungeBorderMat);
      bar.position.set(bx, 0.03, bz);
      group.add(bar);
    }

    const postMat = new T.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.5 });
    const capMat = new T.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.4 });
    for (const [px, pz] of [[-3.55, 10.32], [3.55, 10.32], [-3.55, 12.38], [3.55, 12.38]]) {
      const post = new T.Mesh(new T.CylinderGeometry(0.045, 0.055, 0.46, 10), postMat);
      post.position.set(px, 0.23, pz);
      const cap = new T.Mesh(new T.SphereGeometry(0.065, 10, 10), capMat);
      cap.position.set(px, 0.48, pz);
      group.add(post, cap);
    }

    const waitBenchMat = new T.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 });
    const waitLegMat = new T.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.4 });
    for (const bx of [-3.32, 3.32]) {
      const seat = new T.Mesh(new T.BoxGeometry(0.42, 0.06, 1.45), waitBenchMat);
      seat.position.set(bx, 0.34, 11.35);
      const leg1 = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.34, 8), waitLegMat);
      leg1.position.set(bx, 0.17, 10.85);
      const leg2 = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.34, 8), waitLegMat);
      leg2.position.set(bx, 0.17, 11.85);
      group.add(seat, leg1, leg2);
    }

    const lblTex = new T.CanvasTexture(makeFloorSignCanvas('☕ KHU VỰC CHỜ BÀN', 'rgba(15, 23, 42, 0.88)', '#e0f2fe'));
    lblTex.colorSpace = T.SRGBColorSpace;
    const loungeSign = new T.Mesh(
      new T.PlaneGeometry(2.65, 0.48),
      new T.MeshBasicMaterial({ map: lblTex, transparent: true })
    );
    loungeSign.rotation.x = -Math.PI / 2;
    loungeSign.position.set(0, 0.038, 12.12);
    group.add(loungeSign);

    // 4. Cổng Khử Khuẩn / Chuyển Xưởng bên phải (nối thẳng lối đi ngang giữa xưởng)
    const gatePillarMat = new T.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.3 });
    const gateGlowMat = new T.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.25 });
    for (const gz of [1.20, 3.40]) {
      const p1 = new T.Mesh(new T.BoxGeometry(0.18, 1.75, 0.18), gatePillarMat);
      p1.position.set(TRANSFER_GATE.x + 0.45, 0.88, gz);
      group.add(p1);
    }
    const gateHeader = new T.Mesh(new T.BoxGeometry(0.24, 0.24, 2.45), gateGlowMat);
    gateHeader.position.set(TRANSFER_GATE.x + 0.45, 1.80, TRANSFER_GATE.z);
    const gatePad = new T.Mesh(new T.BoxGeometry(1.3, 0.03, 2.35), new T.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.6 }));
    gatePad.position.set(TRANSFER_GATE.x, 0.02, TRANSFER_GATE.z);
    group.add(gateHeader, gatePad);

    const glassTopRailMat = new T.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.15 });

    const benchMat = new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.1 });
    const esdMat = new T.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.65 });
    const vipEsdMat = new T.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });
    const metalMat = new T.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.6 });
    const ledRingMat = new T.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xbae6fd, emissiveIntensity: 0.25 });
    const stoolMat = new T.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55 });
    const cushionMat = new T.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.55 });
    const vipCushionMat = new T.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.45 });
    const trayMat = new T.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 });
    const icMat = new T.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.6 });

    function makeDeskAndStool(d) {
      const st = new T.Group();
      // Bàn soi kính ESD rộng thoáng
      const top = new T.Mesh(new T.BoxGeometry(1.14, 0.06, 0.62), benchMat);
      top.position.set(d.x, 0.64, d.deskZ);
      const mat = new T.Mesh(new T.BoxGeometry(0.98, 0.02, 0.48), d.vip ? vipEsdMat : esdMat);
      mat.position.set(d.x, 0.68, d.deskZ);
      st.add(top, mat);

      for (const [lx, lz] of [[-0.49, -0.24], [0.49, -0.24], [-0.49, 0.24], [0.49, 0.24]]) {
        const leg = new T.Mesh(new T.CylinderGeometry(0.022, 0.022, 0.64, 8), metalMat);
        leg.position.set(d.x + lx, 0.32, d.deskZ + lz);
        st.add(leg);
      }

      // Kính lúp LED lệch sang trái để không che mặt Chibi
      const post = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.34, 8), metalMat);
      post.position.set(d.x - 0.36, 0.82, d.deskZ - 0.12);
      const arm = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 0.24, 8), metalMat);
      arm.rotation.z = -Math.PI / 2.6;
      arm.position.set(d.x - 0.30, 0.98, d.deskZ - 0.04);
      const ringLamp = new T.Mesh(new T.TorusGeometry(0.10, 0.018, 8, 18), ledRingMat);
      ringLamp.rotation.x = Math.PI / 2.2;
      ringLamp.position.set(d.x - 0.23, 0.96, d.deskZ + 0.04);
      st.add(post, arm, ringLamp);

      // Khay linh kiện IC
      const tray = new T.Mesh(new T.BoxGeometry(0.28, 0.03, 0.20), trayMat);
      tray.position.set(d.x + 0.30, 0.70, d.deskZ + 0.04);
      st.add(tray);
      for (let i = -1; i <= 1; i++) {
        const ic = new T.Mesh(new T.BoxGeometry(0.05, 0.018, 0.05), icMat);
        ic.position.set(d.x + 0.30 + i * 0.075, 0.722, d.deskZ + 0.04);
        st.add(ic);
      }

      // Ghế đẩu phòng sạch 3D ở phía sau bàn (d.x, d.seatZ)
      const stoolStem = new T.Mesh(new T.CylinderGeometry(0.03, 0.035, 0.36, 10), metalMat);
      stoolStem.position.set(d.x, 0.18, d.seatZ);
      const stoolBase = new T.Mesh(new T.CylinderGeometry(0.17, 0.19, 0.035, 14), stoolMat);
      stoolBase.position.set(d.x, 0.02, d.seatZ);
      const cushion = new T.Mesh(new T.CylinderGeometry(0.19, 0.18, 0.06, 16), d.vip ? vipCushionMat : cushionMat);
      cushion.position.set(d.x, 0.38, d.seatZ);
      st.add(stoolStem, stoolBase, cushion);

      return st;
    }

    const desksGroup = new T.Group();
    for (const d of DESK_SLOTS) {
      desksGroup.add(makeDeskAndStool({ x: d.x, deskZ: d.deskZ, seatZ: d.seatZ, vip: false }));
    }
    desksGroup.visible = currentLayoutMode === 'desks';
    group.add(desksGroup);

    group.add(makeDeskAndStool(BOSS_THRONE));
    // Tựa lưng ghế Ngai Sếp #1 nổi bật chính giữa
    const throneBack = new T.Mesh(
      new T.BoxGeometry(0.44, 0.58, 0.08),
      new T.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.2 })
    );
    throneBack.position.set(BOSS_THRONE.x, 0.65, BOSS_THRONE.seatZ - 0.18);
    group.add(throneBack);

    for (const d of BOSS_DESKS) {
      group.add(makeDeskAndStool(d));
    }

    // 2 Dây chuyền băng tải lắp ráp công nghiệp (ở giữa & bên phải, chừa lối tuần tra giữa 2 cụm)
    const assemblyGroup = new T.Group();
    const beltFrameMat = new T.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.5 });
    const beltMat = new T.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
    const beltStripeMat = new T.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });
    const railMat = new T.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.4 });
    const boxMat = new T.MeshStandardMaterial({ color: 0x10b981, roughness: 0.45 });
    const glassBoxMat = new T.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.25, metalness: 0.2 });
    const conveyorItems = [];

    for (const bx of [-0.62, 2.88]) {
      const beltTop = new T.Mesh(new T.BoxGeometry(0.92, 0.08, 14.6), beltFrameMat);
      beltTop.position.set(bx, 0.64, 2.30);
      const track = new T.Mesh(new T.BoxGeometry(0.76, 0.02, 14.45), beltMat);
      track.position.set(bx, 0.69, 2.30);
      assemblyGroup.add(beltTop, track);

      for (const rx of [-0.44, 0.44]) {
        const rail = new T.Mesh(new T.BoxGeometry(0.04, 0.06, 14.56), railMat);
        rail.position.set(bx + rx, 0.70, 2.30);
        assemblyGroup.add(rail);
      }
      for (const lz of [-4.6, -1.2, 2.3, 5.7, 9.2]) {
        for (const lx of [-0.36, 0.36]) {
          const leg = new T.Mesh(new T.CylinderGeometry(0.032, 0.032, 0.62, 8), metalMat);
          leg.position.set(bx + lx, 0.31, lz);
          assemblyGroup.add(leg);
        }
      }
      for (let sz = -4.9; sz <= 9.5; sz += 0.50) {
        const slat = new T.Mesh(new T.BoxGeometry(0.72, 0.012, 0.05), beltStripeMat);
        slat.position.set(bx, 0.702, sz);
        assemblyGroup.add(slat);
      }
      for (let k = 0; k < 10; k++) {
        const z0 = -4.9 + k * 1.44;
        const item = new T.Group();
        const pcb = new T.Mesh(new T.BoxGeometry(0.32, 0.05, 0.24), boxMat);
        const lens = new T.Mesh(new T.BoxGeometry(0.18, 0.04, 0.14), glassBoxMat);
        lens.position.y = 0.045;
        item.add(pcb, lens);
        item.position.set(bx, 0.73, z0);
        assemblyGroup.add(item);
        conveyorItems.push({ mesh: item, bx, z: z0 });
      }
    }

    for (const s of ASSEMBLY_SLOTS) {
      const stoolStem = new T.Mesh(new T.CylinderGeometry(0.03, 0.035, 0.36, 10), metalMat);
      stoolStem.position.set(s.x, 0.18, s.seatZ);
      const stoolBase = new T.Mesh(new T.CylinderGeometry(0.17, 0.19, 0.035, 14), stoolMat);
      stoolBase.position.set(s.x, 0.02, s.seatZ);
      const cushion = new T.Mesh(new T.CylinderGeometry(0.19, 0.18, 0.06, 16), cushionMat);
      cushion.position.set(s.x, 0.38, s.seatZ);
      const miniTray = new T.Mesh(new T.BoxGeometry(0.22, 0.03, 0.26), trayMat);
      const sideSign = s.faceAngle > 0 ? 1 : -1;
      miniTray.position.set(s.x + sideSign * 0.44, 0.72, s.deskZ);
      assemblyGroup.add(stoolStem, stoolBase, cushion, miniTray);
    }

    assemblyGroup.visible = currentLayoutMode === 'assembly';
    group.add(assemblyGroup);

    // Chế độ Phòng Sạch ISO ('cleanroom'): Sàn trắng bạc vô trùng, vách lọc HEPA & 24 bàn soi cách ly trải dọc sâu
    const cleanroomGroup = new T.Group();
    const cleanFloor = new T.Mesh(
      new T.BoxGeometry(7.5, 0.024, 15.6),
      new T.MeshStandardMaterial({ color: 0xecfeff, roughness: 0.7, transparent: true, opacity: 0.78 })
    );
    cleanFloor.position.set(1.12, 0.012, 2.30);
    cleanroomGroup.add(cleanFloor);
    const cleanGrid = new T.GridHelper(18, 18, 0x06b6d4, 0xcffafe);
    cleanGrid.position.set(1.12, 0.026, 2.30);
    if (cleanGrid.material) {
      cleanGrid.material.transparent = true;
      cleanGrid.material.opacity = 0.35;
    }
    cleanroomGroup.add(cleanGrid);

    const cleanBarrierMat = new T.MeshStandardMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.45, roughness: 0.2 });
    const hepaMat = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xa5f3fc, emissiveIntensity: 0.35 });
    for (const sideX of [-2.55, 4.75]) {
      // Chia vách kính 2 đoạn, chừa cửa rộng 2.0m ngay lối đi ngang (z: 1.3..3.3)
      for (const [segZ, segLen] of [[-1.95, 6.5], [6.55, 6.5]]) {
        const rail = new T.Mesh(new T.BoxGeometry(0.08, 0.48, segLen), cleanBarrierMat);
        rail.position.set(sideX, 0.24, segZ);
        cleanroomGroup.add(rail);
      }
      for (const pz of [-5.0, 1.30, 3.30, 9.6]) {
        const post = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1.55, 8), gatePillarMat);
        post.position.set(sideX, 0.78, pz);
        cleanroomGroup.add(post);
      }
      const hepaStrip = new T.Mesh(new T.BoxGeometry(0.18, 0.08, 15.0), hepaMat);
      hepaStrip.position.set(sideX, 1.56, 2.30);
      cleanroomGroup.add(hepaStrip);
    }
    const cleanMat = new T.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.55 });
    for (const c of CLEANROOM_SLOTS) {
      const st = makeDeskAndStool({ x: c.x, deskZ: c.deskZ, seatZ: c.seatZ, vip: false });
      const shield = new T.Mesh(
        new T.BoxGeometry(1.08, 0.32, 0.025),
        cleanBarrierMat
      );
      shield.position.set(c.x, 0.85, c.deskZ + 0.26);
      const stickyPad = new T.Mesh(new T.BoxGeometry(0.84, 0.015, 0.40), cleanMat);
      stickyPad.position.set(c.x, 0.025, c.seatZ);
      st.add(shield, stickyPad);
      cleanroomGroup.add(st);
    }

    const crCanvas = document.createElement('canvas');
    crCanvas.width = 860;
    crCanvas.height = 96;
    const cg = crCanvas.getContext('2d');
    cg.fillStyle = 'rgba(8, 145, 178, 0.90)';
    cg.beginPath();
    cg.roundRect(10, 8, 840, 80, 40);
    cg.fill();
    cg.font = '800 30px "Be Vietnam Pro", system-ui, sans-serif';
    cg.fillStyle = '#ffffff';
    cg.textAlign = 'center';
    cg.textBaseline = 'middle';
    cg.fillText('🧪 PHÒNG SẠCH ISO · BẮT BUỘC ĐỒ CÁCH LY', 430, 49);
    const crTex = new T.CanvasTexture(crCanvas);
    crTex.colorSpace = T.SRGBColorSpace;
    const crSign = new T.Mesh(
      new T.PlaneGeometry(5.1, 0.56),
      new T.MeshBasicMaterial({ map: crTex, transparent: true })
    );
    crSign.rotation.x = -Math.PI / 2;
    crSign.position.set(1.12, 0.06, 2.30);
    cleanroomGroup.add(crSign);

    cleanroomGroup.visible = currentLayoutMode === 'cleanroom';
    group.add(cleanroomGroup);
    layoutRefs = { desksGroup, assemblyGroup, cleanroomGroup, grid, conveyorItems };

    const emergencyLight = new T.PointLight(0xff4d3d, 0, 16);
    emergencyLight.position.set(0, 3.4, 1.5);
    group.add(emergencyLight);

    const sceneLights = [];
    scene.traverse((o) => {
      if (!o.isLight || o === emergencyLight) return;
      if (o.isPointLight) o.intensity = 0;
      else if (o.isHemisphereLight) o.intensity = Math.min(o.intensity, 0.96);
      else if (o.isDirectionalLight) o.intensity = Math.min(o.intensity, 0.78);
      sceneLights.push({ light: o, base: o.intensity });
    });
    workshopLightsRef = { sceneLights, emergencyLight, ledRingMat, vipTrimMat, glassTopRailMat };

    scene.add(group);
  }

  function appointedRoleOf(userId) {
    const apps = workshopState?.appointments;
    if (!apps || !userId) return null;
    for (const roleId of ['ceo', 'leader', 'qc', 'tea']) {
      if (apps[roleId]?.id === userId) return roleId;
    }
    return null;
  }

  function styleWorkerMesh(person, t) {
    const threeApi = K.scene3d?.three;
    if (!threeApi?.THREE || !person?.obj || !person?.torso) return;
    const { THREE: T } = threeApi;

    if (!person._chibi) buildChibiWorker(T, person);
    // Thu nhỏ nhân vật Chibi để không gian xưởng nhìn rộng thoáng hơn
    person.scale = 0.74;
    const ch = person._chibi;
    const meta = rankMeta.get(person.id);
    const roleId = appointedRoleOf(person.id);
    const rankTier = meta?.rankTier || person.rankTier || 'worker';
    const wearCleanroomPpe = currentLayoutMode === 'cleanroom';
    const colorHex = wearCleanroomPpe
      ? '#f1f5f9'
      : (person.npc ? '#f8fafc' : (roleId && workshopState?.roles?.[roleId]?.color) || meta?.rankColor || person.rankColor || '#38bdf8');
    ch.coatMat.color.set(colorHex);
    if (ch.hairGroup) ch.hairGroup.visible = !wearCleanroomPpe;
    if (ch.ppeParts) {
      for (const part of ch.ppeParts) part.visible = wearCleanroomPpe;
    }

    const now = Date.now();
    const isPunished = (punishedUntil.get(person.id) || 0) > now;
    const isSlapped = (slappedUntil.get(person.id) || 0) > now;
    const isPunching = (slapPunchUntil.get(person.id) || 0) > now;
    const seatedDesk = !person.npc && !person.walking && !isPunished && !isSlapped ? deskManager.getSeatedDesk(person.id) : null;
    const seated = Boolean(seatedDesk);
    const phase = (t || 0) * 0.011 + (person.wx || 0);
    ch.chibiRoot.rotation.x = 0;
    ch.chibiRoot.rotation.z = 0;
    ch.chibiRoot.rotation.y = seated && currentLayoutMode === 'assembly' && !seatedDesk.vip ? (seatedDesk.faceAngle || 0) : 0;
    if (ch.headGroup) {
      ch.headGroup.rotation.x = 0;
      ch.headGroup.rotation.y = 0;
      ch.headGroup.rotation.z = 0;
    }

    if (isSlapped) {
      ch.chibiRoot.position.y = 0;
      ch.leftLeg.rotation.x = 0;
      ch.rightLeg.rotation.x = 0;
      const sinceHit = now - (slapImpactAt.get(person.id) || 0);
      if (sinceHit < 1400) {
        ch.chibiRoot.rotation.x = -0.48;
        ch.chibiRoot.rotation.z = Math.sin((t || 0) * 0.045) * 0.34;
        ch.leftArm.rotation.x = -0.3;
        ch.rightArm.rotation.x = -0.3;
        ch.leftArm.rotation.z = -2.1;
        ch.rightArm.rotation.z = 2.1;
      } else {
        ch.chibiRoot.rotation.x = 0.2;
        ch.chibiRoot.rotation.z = Math.sin((t || 0) * 0.011) * 0.22;
        ch.leftArm.rotation.x = -0.5;
        ch.rightArm.rotation.x = -0.5;
        ch.leftArm.rotation.z = 0.45;
        ch.rightArm.rotation.z = -0.45;
      }
    } else if (person.walking) {
      ch.chibiRoot.position.y = 0;
      ch.leftLeg.rotation.x = Math.sin(phase) * 0.55;
      ch.rightLeg.rotation.x = -Math.sin(phase) * 0.55;
      ch.leftArm.rotation.x = -Math.sin(phase) * 0.45;
      ch.rightArm.rotation.x = Math.sin(phase) * 0.45;
      ch.leftArm.rotation.z = 0.15;
      ch.rightArm.rotation.z = -0.15;
    } else if (isPunching) {
      ch.chibiRoot.position.y = 0;
      ch.leftLeg.rotation.x = 0;
      ch.rightLeg.rotation.x = 0;
      ch.leftArm.rotation.x = -0.8;
      ch.rightArm.rotation.x = -1.55 + Math.sin((t || 0) * 0.04) * 0.55;
      ch.leftArm.rotation.z = 0.25;
      ch.rightArm.rotation.z = -0.2;
    } else if (seated) {
      // Tư thế ngồi ghế soi kính sinh động: nhún nhẹ, đảo tay thao tác, ngó qua lại & vươn vai định kỳ
      const seed = hashStr(person.id) * 0.13;
      const wt = (t || 0) * 0.004 + seed;
      const stretchCycle = wt % 18;
      const stretching = stretchCycle > 15.8;
      ch.chibiRoot.position.y = -0.14 + Math.sin(wt * 2.2) * 0.014;
      ch.chibiRoot.rotation.x = 0.06 + Math.sin(wt * 1.1) * 0.04;
      ch.chibiRoot.rotation.z = Math.sin(wt * 0.7) * 0.04;
      ch.leftLeg.rotation.x = -1.15;
      ch.rightLeg.rotation.x = -1.15;
      const cheering = person.anim && /cheer|dance|wave/i.test(person.anim.name || '');
      if (cheering) {
        ch.leftArm.rotation.x = 0;
        ch.rightArm.rotation.x = 0;
        ch.leftArm.rotation.z = -2.3 + Math.sin(phase * 1.4) * 0.3;
        ch.rightArm.rotation.z = 2.3 - Math.sin(phase * 1.4) * 0.3;
      } else if (stretching) {
        ch.leftArm.rotation.x = -0.25;
        ch.rightArm.rotation.x = -0.25;
        ch.leftArm.rotation.z = -1.75;
        ch.rightArm.rotation.z = 1.75;
        if (ch.headGroup) ch.headGroup.rotation.x = -0.14;
      } else {
        ch.leftArm.rotation.x = -0.72 + Math.sin(wt * 3.1) * 0.22;
        ch.rightArm.rotation.x = -0.72 - Math.sin(wt * 3.1 + 0.8) * 0.22;
        ch.leftArm.rotation.z = 0.16 + Math.sin(wt * 1.8) * 0.06;
        ch.rightArm.rotation.z = -0.16 - Math.sin(wt * 1.8) * 0.06;
        if (ch.headGroup) {
          ch.headGroup.rotation.x = 0.10 + Math.sin(wt * 1.9) * 0.08;
          ch.headGroup.rotation.y = Math.sin(wt * 0.65) * 0.28;
          ch.headGroup.rotation.z = Math.sin(wt * 0.9) * 0.06;
        }
      }
    } else {
      // Đứng xếp hàng / Đứng góc kiểm điểm / NPC đứng
      ch.chibiRoot.position.y = 0;
      ch.leftLeg.rotation.x = 0;
      ch.rightLeg.rotation.x = 0;
      const cheering = !isPunished && person.anim && /cheer|dance|wave/i.test(person.anim.name || '');
      if (cheering) {
        ch.leftArm.rotation.x = 0;
        ch.rightArm.rotation.x = 0;
        ch.leftArm.rotation.z = -2.35 + Math.sin(phase * 1.4) * 0.3;
        ch.rightArm.rotation.z = 2.35 - Math.sin(phase * 1.4) * 0.3;
      } else if (isPunished) {
        ch.leftArm.rotation.x = 0.15;
        ch.rightArm.rotation.x = 0.15;
        ch.leftArm.rotation.z = 0.08;
        ch.rightArm.rotation.z = -0.08;
      } else {
        ch.leftArm.rotation.x = -0.2 + Math.sin(phase * 0.4) * 0.06;
        ch.rightArm.rotation.x = deskManager.isPatrolManager(person.id) ? -0.58 : -0.2 - Math.sin(phase * 0.4) * 0.06;
        ch.leftArm.rotation.z = 0.18;
        ch.rightArm.rotation.z = deskManager.isPatrolManager(person.id) ? -0.08 : -0.18;
      }
    }

    const showCrown = person.npc || rankTier === 'boss' || roleId === 'ceo';
    ch.crownGroup.visible = showCrown;
    if (showCrown) ch.crownGroup.rotation.y = (t || 0) * 0.002;

    const showCat = !showCrown && (rankTier === 'manager' || roleId === 'leader' || roleId === 'qc' || roleId === 'tea');
    ch.catHeadset.visible = showCat;

    ch.teaGroup.visible = (teaCupUntil.get(person.id) || 0) > now;
    if (ch.clipboardGroup) ch.clipboardGroup.visible = !person.npc && deskManager.isPatrolManager(person.id);

    const boosted = !person.npc && ((meta?.boostUntil || person.boostUntil || 0) > now);
    let fx = boostFX.get(person.id);
    if (boosted && !fx) {
      const fxGroup = new T.Group();
      const ring = new T.Mesh(
        new T.TorusGeometry(0.46, 0.036, 8, 28),
        new T.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.45 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.05;
      const orbMat = new T.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.5 });
      const orb1 = new T.Mesh(new T.SphereGeometry(0.08, 10, 10), orbMat);
      orb1.position.set(0.46, 0.75, 0);
      const orb2 = new T.Mesh(new T.SphereGeometry(0.08, 10, 10), orbMat);
      orb2.position.set(-0.46, 0.75, 0);
      fxGroup.add(ring, orb1, orb2);
      person.obj.add(fxGroup);
      boostFX.set(person.id, fxGroup);
      fx = fxGroup;
    } else if (!boosted && fx) {
      person.obj.remove(fx);
      fx.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      boostFX.delete(person.id);
    }
    if (fx) fx.rotation.y = (t || 0) * 0.003;

    let dfx = dizzyFX.get(person.id);
    if (isSlapped && !dfx) {
      const dg = new T.Group();
      const haloRing = new T.Mesh(
        new T.TorusGeometry(0.36, 0.018, 6, 24),
        new T.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.78 })
      );
      haloRing.rotation.x = Math.PI / 2;
      dg.add(haloRing);
      const starGeo = new T.OctahedronGeometry(0.08, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const starMat = new T.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfacc15 : 0xef4444 });
        const star = new T.Mesh(starGeo, starMat);
        star.position.set(Math.cos(a) * 0.36, 0.02, Math.sin(a) * 0.36);
        dg.add(star);
      }
      dg.position.y = 1.62;
      person.obj.add(dg);
      dizzyFX.set(person.id, dg);
      dfx = dg;
    } else if (!isSlapped && dfx) {
      person.obj.remove(dfx);
      dfx.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      dizzyFX.delete(person.id);
    }
    if (dfx) {
      dfx.rotation.y = (t || 0) * 0.008;
      dfx.position.y = 1.62 + Math.sin((t || 0) * 0.01) * 0.05;
    }
  }

  // ---------- HUD 9:16 tiếng Việt ----------
  function renderHud() {
    if (!hudRoot) return;
    const ws = workshopState;
    const phase = ws?.shift?.phase || 'working';
    const isBreak = phase !== 'working';
    const shiftEl = hudRoot.querySelector('.wk-shift-text');
    const dotEl = hudRoot.querySelector('.wk-dot');
    const kitEl = hudRoot.querySelector('.wk-kit-tag');
    if (shiftEl) shiftEl.textContent = isBreak ? `GIỜ TRÀ SỮA · ${fmtClock(ws?.shift?.remainingMs)}` : `CA #${ws?.shift?.number || 1} · ${fmtClock(ws?.shift?.remainingMs)}`;
    if (dotEl) dotEl.classList.toggle('break', isBreak);
    if (kitEl) {
      const kpi = ws?.kpi;
      kitEl.textContent = kpi
        ? `${ws?.shift?.kitCode || 'Kít #12'} · 🏆 KPI ${kpi.progress}/${kpi.target}`
        : `${ws?.shift?.kitCode || 'Kít #12'} · ✅ ${fmt(ws?.kitsCompleted || 0)}`;
    }

    const mPill = hudRoot.querySelector('.wk-music-pill');
    if (mPill) {
      const m = ws?.music || musicPlayer.state;
      mPill.classList.toggle('playing', Boolean(m?.playing));
      const mText = mPill.querySelector('.wk-music-name');
      const label = musicPlayer.state.mp3Name ? `🎵 ${musicPlayer.state.mp3Name}` : (m?.trackName || 'Lo-fi Soi Kính');
      if (mText) mText.textContent = m?.playing ? label : 'Nhạc: Tắt';
    }

    const inOverdrive = Date.now() < overdriveUntil;
    const hypeWrap = hudRoot.querySelector('.wk-hype-wrap');
    const hypeTitle = hudRoot.querySelector('.wk-hype-title');
    const hypeSpeed = hudRoot.querySelector('.wk-hype-speed');
    const hypeFill = hudRoot.querySelector('.wk-hype-fill');
    if (hypeWrap && hypeTitle && hypeSpeed && hypeFill) {
      hypeWrap.classList.toggle('overdrive', inOverdrive);
      const pct = inOverdrive ? 100 : Math.round(hypeScore);
      const speedMult = inOverdrive ? '3.0' : (1 + (hypeScore / 100) * 1.4).toFixed(1);
      hypeTitle.textContent = inOverdrive
        ? `⚡ CAO ĐIỂM NĂNG SUẤT · ${Math.ceil((overdriveUntil - Date.now()) / 1000)}s`
        : `🔥 NHIỆT HUYẾT XƯỞNG · ${pct}%`;
      hypeSpeed.textContent = `Nhịp ×${speedMult}`;
      hypeFill.style.width = `${pct}%`;
    }

    const ds = deskManager.stats();
    const pplEl = hudRoot.querySelector('[data-wk="people"]');
    const viewEl = hudRoot.querySelector('[data-wk="viewers"]');
    const likeEl = hudRoot.querySelector('[data-wk="likes"]');
    if (pplEl) {
      const seatWord = currentLayoutMode === 'assembly' ? 'chuyền' : currentLayoutMode === 'cleanroom' ? 'phòng sạch' : 'bàn';
      pplEl.textContent = `💺 ${ds.workerSeated}/${ds.workerTotal} ${seatWord} · 🧍 ${ds.waiting} chờ`;
    }
    if (viewEl) viewEl.textContent = `👀 ${fmt(latestViewers)}`;
    const bo = ws?.blackout;
    if (likeEl) {
      if (bo?.active) {
        likeEl.textContent = `❤️ ${fmt(latestTotals.likes)} · ⚡ MẤT ĐIỆN!`;
      } else if (ws?.heartShop?.enabled) {
        likeEl.textContent = `❤️ ${fmt(latestTotals.likes)} · 🎁 Đổi tim (50–200)`;
      } else if (bo) {
        likeEl.textContent = `❤️ ${fmt(latestTotals.likes)} · ⚡ ${bo.likesProgress}/${bo.threshold}`;
      } else {
        likeEl.textContent = `❤️ ${fmt(latestTotals.likes)}`;
      }
    }

    const goal = (latestGoals || []).find((g) => g.id === 'follows') || latestGoals?.[0];
    const ringEl = hudRoot.querySelector('.wk-goal-ring');
    const goalTextEl = hudRoot.querySelector('[data-wk="goal-text"]');
    if (goal && ringEl && goalTextEl) {
      const pct = Math.min(100, Math.round((goal.progress || 0) * 100));
      ringEl.style.setProperty('--pct', `${pct}%`);
      ringEl.querySelector('span').textContent = `${pct}%`;
      goalTextEl.textContent = `${fmt(goal.value)}/${fmt(goal.target)}`;
    }

    const leadersBox = hudRoot.querySelector('.wk-leaders');
    if (leadersBox) {
      const apps = ws?.appointments || {};
      const nowMs = Date.now();
      const items = [apps.ceo, apps.leader, apps.qc, apps.tea].filter(Boolean);
      leadersBox.style.display = items.length ? 'grid' : 'none';
      leadersBox.innerHTML = items.slice(0, 3).map((a) => {
        const leftMs = a.expiresAt ? Math.max(0, a.expiresAt - nowMs) : (a.remainingMs || 0);
        const timerTxt = leftMs > 0 ? ` (${fmtClock(leftMs)})` : '';
        return `<div class="wk-leader-chip" style="border-color:${esc(a.color)}"><span>${esc(a.icon)} ${esc(a.roleLabel)}${timerTxt}</span><strong style="color:${esc(a.color)};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:120px;">${esc(a.name)}</strong></div>`;
      }).join('');
    }

    const bossUl = hudRoot.querySelector('.wk-boss-list');
    if (bossUl) {
      const bosses = ws?.bossRoom || [];
      if (!bosses.length) {
        bossUl.innerHTML = `<li style="opacity:0.75;font-size:17px;">Đạt 2.000–5.000 ❤️ ngồi bàn PHÒNG SẾP!</li>`;
      } else {
        bossUl.innerHTML = bosses.slice(0, 4).map((b) => {
          const initial = esc((b.name || 'S').slice(0, 1).toUpperCase());
          const av = b.avatar ? `<img class="wk-avatar" src="${esc(b.avatar)}" referrerpolicy="no-referrer" alt="">` : `<div class="wk-avatar">${initial}</div>`;
          const crownIco = b.rankTier === 'boss' ? '👑 ' : '';
          const shareBadge = b.shares > 0 ? ' 🔗' : '';
          return `<li>${av}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${crownIco}${esc(b.name)}${shareBadge}</span><span class="wk-badge-rank" style="background:${esc(b.rankColor || '#fbbf24')}">${esc(b.rankLabel)}</span></li>`;
        }).join('');
      }
    }

    const mgBox = hudRoot.querySelector('.wk-minigame');
    if (mgBox) {
      const mg = ws?.minigame;
      mgBox.classList.toggle('show', Boolean(mg?.active));
      if (mg?.active) {
        hudRoot.querySelector('.wk-mg-title').textContent = `🛠️ CỨU ${mg.kitCode} — gõ "CỨU"`;
        hudRoot.querySelector('.wk-mg-time').textContent = `${fmtClock(mg.remainingMs)} · ${mg.progress}/${mg.target}`;
        const pct = Math.min(100, Math.round((mg.progress / Math.max(1, mg.target)) * 100));
        hudRoot.querySelector('.wk-bar-fill').style.width = `${pct}%`;
      }
    }

    const lobby = hudRoot.querySelector('.wk-break-lobby');
    if (lobby) {
      lobby.classList.toggle('show', isBreak);
      if (isBreak) {
        lobby.querySelector('.wk-break-sub').textContent = `Quản lý xưởng nghỉ mắt 10 phút (${fmtClock(ws?.shift?.remainingMs)}) · Pedal F13 mở ca mới`;
        const renderOl = (list) => (list && list.length)
          ? list.slice(0, 5).map((w) => `<li><strong>${esc(w.name)}</strong> — ${fmt(w.productivity)} đ (${esc(w.rankLabel)})</li>`).join('')
          : '<li style="opacity:0.65">Chưa có dữ liệu</li>';
        lobby.querySelector('[data-wk="shift-top"]').innerHTML = renderOl(ws?.shiftTop);
        lobby.querySelector('[data-wk="weekly-top"]').innerHTML = renderOl(ws?.weeklyTop);
      }
    }
  }

  function clearCenterModals(exceptSelector = '') {
    if (!hudRoot) return;
    for (const sel of ['.wk-decree', '.wk-gacha-card', '.wk-heart-menu']) {
      if (sel !== exceptSelector) hudRoot.querySelector(sel)?.classList.remove('show');
    }
    if (exceptSelector !== '.wk-banner') {
      clearTimeout(bannerTimer);
      tickerQueue.length = 0;
      tickerShowing = false;
      hudRoot.querySelector('.wk-banner')?.classList.remove('show');
    }
  }

  let lastBannerShownAt = 0;

  function renderTickerItem(item) {
    const el = hudRoot?.querySelector('.wk-banner');
    if (!el || !item) {
      tickerShowing = false;
      return;
    }
    tickerShowing = true;
    lastBannerShownAt = Date.now();
    el.style.borderColor = item.color || '#38bdf8';
    const av = item.avatar ? `<img class="wk-avatar" style="width:24px;height:24px;" src="${esc(item.avatar)}" referrerpolicy="no-referrer" alt="">` : '';
    el.innerHTML = `${av}<span style="overflow:hidden;text-overflow:ellipsis;">${esc(item.text)}</span>`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      el.classList.remove('show');
      tickerShowing = false;
    }, Math.max(1200, Math.min(2200, item.ms || 1900)));
  }

  function enqueueTicker(text, { avatar = '', color = '#38bdf8', ms = 1900, priority = false } = {}) {
    if (!hudRoot || !text) return;
    const now = Date.now();
    if (text === lastTickerText && now - lastTickerAt < 4000) return;
    if (now - lastBannerShownAt < (priority ? 1800 : 4000)) return;
    const blockingModal = blackoutActive || hudRoot.querySelector('.wk-warning-overlay.show, .wk-decree.show, .wk-heart-menu.show');
    if (blockingModal && !priority) return;
    if (tickerShowing && !priority) return;

    lastTickerText = text;
    lastTickerAt = now;
    tickerQueue.length = 0;
    renderTickerItem({ text, avatar, color, ms, priority });
  }

  function showBanner(text, avatarUrl = '', color = '#38bdf8', ms = 1900) {
    enqueueTicker(text, { avatar: avatarUrl, color, ms, priority: true });
  }

  function showToast() {
    // Tắt thông báo lặt vặt giữa màn hình — các hành động nhỏ hiển thị qua bóng thoại P.say & hiệu ứng 3D
  }

  function showDecree(ev) {
    if (ev?.source === 'auto') return;
    const role = ev?.role || {};
    const u = ev?.user || {};
    const name = u.name || 'Công nhân';
    const roleLabel = role.label || 'Leader Ca';
    showBanner(pick([
      `${role.icon || '👑'} Tin nóng: @${name} chính thức lên làm ${roleLabel} — anh em nịnh dần đi!`,
      `${role.icon || '👑'} @${name} vừa nhận ghế ${roleLabel} (cấm ngủ gật giờ hành chính nhé)!`,
    ]), u.avatar, role.color || '#fbbf24', 2100);
  }

  function showGachaCard(ev) {
    const c = ev?.card;
    if (!c) return;
    const p = K.scene3d?.person?.(ev.user?.id);
    if (p) {
      K.scene3d.P.say(p, `${c.emoji || '🃏'} ${c.title} (+${c.bonus}đ)`, 3200);
    }
  }

  function showHeartMenu(ev) {
    const el = hudRoot?.querySelector('.wk-heart-menu');
    if (!el) return;
    clearCenterModals('.wk-heart-menu');
    const h = Number(ev.hearts || 0);
    const skills = ev.skills || [];
    const tiers = ev.giftTiers || workshopState?.giftTiers || [];
    el.querySelector('.wk-hm-who').textContent = `❤️ @${ev.user?.name || 'Bạn'} đang có ${fmt(h)} TIM — gõ 1–6 để tung chiêu!`;
    el.querySelector('.wk-heart-skills').innerHTML = skills.map((s) => {
      const ready = h >= s.cost;
      return `<span class="wk-hs-pill ${ready ? 'ready' : ''}">${esc(s.code)}: ${esc(s.icon)} ${esc(s.label)} (${fmt(s.cost)}❤️)</span>`;
    }).join('');
    const gtEl = el.querySelector('.wk-gift-tiers');
    if (gtEl) {
      gtEl.innerHTML = tiers.slice(0, 7).map((t) => {
        const range = t.maxCoins ? `${t.minCoins}–${t.maxCoins}xu` : `${fmt(t.minCoins)}+xu`;
        const tok = t.tokens ? ` +${t.tokens}🎟️` : '';
        return `<span class="wk-gt-pill">${esc(range)}→${t.heartsPerCoin}❤️/xu${tok}</span>`;
      }).join('');
    }
    el.classList.add('show');
    playGentleChime([523.25, 659.25], 0.08);
    clearTimeout(heartMenuTimer);
    heartMenuTimer = setTimeout(() => el.classList.remove('show'), 3600);
  }

  function showBigWarning(ev) {
    const box = hudRoot?.querySelector('.wk-warning-overlay');
    if (!box) return;
    clearCenterModals('.wk-warning-overlay');
    musicPlayer.duck(6500);
    const totalSec = Math.max(1, Math.ceil((ev.countdownMs || 5000) / 1000));
    let left = totalSec;
    box.querySelector('.wk-warn-who').textContent = `☕ ${ev.user?.name || 'Sếp'} vừa khao ${ev.giftName || 'quà lớn'}!`;
    box.querySelector('.wk-warning-count').textContent = String(left);
    box.classList.add('show');
    playGentleChime([440, 554.37, 659.25], 0.13);

    clearInterval(warningTimer);
    warningTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(warningTimer);
        box.classList.remove('show');
      } else {
        box.querySelector('.wk-warning-count').textContent = String(left);
      }
    }, 1000);
  }

  function setBlackoutVisual(active) {
    hudRoot?.querySelector('.wk-blackout-veil')?.classList.toggle('show', active);
    if (!workshopLightsRef) return;
    const { sceneLights, emergencyLight, ledRingMat, vipTrimMat, glassTopRailMat } = workshopLightsRef;
    for (const item of sceneLights) {
      item.light.intensity = active ? item.base * 0.14 : item.base;
    }
    if (ledRingMat) {
      ledRingMat.emissiveIntensity = active ? 0.04 : 0.35;
      ledRingMat.color?.setHex(active ? 0x334155 : 0xf8fafc);
    }
    if (vipTrimMat) vipTrimMat.emissiveIntensity = active ? 0.08 : 0.3;
    if (glassTopRailMat) glassTopRailMat.emissiveIntensity = active ? 0.05 : 0.35;
    if (emergencyLight) emergencyLight.intensity = active ? 1.8 : 0;
  }

  function clearBlackout(announce = false) {
    clearInterval(blackoutTimer);
    blackoutTimer = null;
    const wasActive = blackoutActive;
    blackoutActive = false;
    setBlackoutVisual(false);
    hudRoot?.querySelector('.wk-blackout-card')?.classList.remove('show');
    if (announce && wasActive) {
      playPowerRestore();
      spawnStickers(['💡', '🔌', '✨'], 6);
      const people = (K.scene3d?.people?.() || []).filter((q) => q && !q.leaving).slice(0, 4);
      for (const q of people) {
        K.scene3d.P.say(q, 'Có điện rồi! 💡', 2600);
        K.scene3d.P.play(q, 'cheer', 1);
      }
    }
  }

  function showBlackout(ev = {}) {
    clearCenterModals('.wk-blackout-card');
    blackoutActive = true;
    setBlackoutVisual(true);
    const dur = Math.max(1000, Number(ev.durationMs || ev.blackout?.durationMs || 5000));
    musicPlayer.duck(dur + 600);
    playBreakerTrip();

    const box = hudRoot?.querySelector('.wk-blackout-card');
    if (box) {
      const th = ev.blackout?.threshold || 50;
      const whoText = ev.byUser?.name
        ? (ev.reason === 'heartShop'
          ? pick([
            `⚡ @${ev.byUser.name} tay nhanh hơn não — giật cầu dao cho cả xưởng mò dép 5s!`,
            `🔌 @${ev.byUser.name} bảo "hôm nay nghỉ sớm nha các sếp!" — cúp điện 5s!`,
            `🕯️ @${ev.byUser.name} quên đóng tiền điện — cả xưởng soi kính bằng niềm tin 5s!`,
          ])
          : `⚡ @${ev.byUser.name} thả tim nóng quá mốc ${th}❤️ — nổ luôn cầu dao 5s!`)
        : '🔌 Cầu dao tự dỗi — cả xưởng tạm tắt đèn dưỡng mắt 5s!';
      let left = Math.max(1, Math.ceil(dur / 1000));
      box.querySelector('.wk-blackout-who').textContent = whoText;
      box.querySelector('.wk-blackout-count').textContent = String(left);
      box.classList.add('show');

      clearInterval(blackoutTimer);
      blackoutTimer = setInterval(() => {
        left -= 1;
        if (left <= 0) {
          clearInterval(blackoutTimer);
          box.classList.remove('show');
        } else {
          box.querySelector('.wk-blackout-count').textContent = String(left);
        }
      }, 1000);
    }

    const chatter = [
      'Ai quên đóng tiền điện thế?! 🕯️',
      'Tối om, tranh thủ chợp mắt 5s! 😴',
      'Sếp ơi bật đèn kẻo em soi nhầm tay! 🔦',
      'Cầu dao nhảy như nhảy dây! ⚡',
    ];
    const people = (K.scene3d?.people?.() || []).filter((q) => q && !q.leaving).slice(0, 6);
    people.forEach((q, idx) => {
      K.scene3d.P.say(q, chatter[idx % chatter.length], 3500);
    });
    spawnStickers(['⚡', '🔦', '😱'], 7);
  }

  async function postJson(url, body = {}) {
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      console.warn('[postJson]', url, e);
    }
  }

  // ---------- Đăng ký lệnh chat vui (Kit.action) ----------
  Kit.action('fx-tea', (person, ev) => {
    const uid = ev?.user?.id || person?.id;
    if (uid) teaCupUntil.set(uid, Date.now() + 8000);
    addHype(8);
    spawnStickers(['🧋', '☕', '✨', '🧊'], 9);
    playGentleChime([587.33, 783.99], 0.10);
    showToast(`🧋 @${ev?.user?.name || person?.name || 'Bạn'} vừa nạp trà sữa tại bàn soi!`, 3200);
  });

  Kit.action('fx-salary', (person, ev) => {
    const meta = rankMeta.get(ev?.user?.id || person?.id) || {};
    const prod = Number(ev?.user?.productivity ?? meta.productivity ?? 0);
    const label = ev?.user?.rankLabel || meta.rankLabel || 'Công nhân';
    let nextText = 'Đỉnh nóc PHÒNG SẾP! 👑';
    if (prod < 500) nextText = `Còn ${fmt(500 - prod)} ❤️ lên Tổ trưởng`;
    else if (prod < 2000) nextText = `Còn ${fmt(2000 - prod)} ❤️ lên Quản lý`;
    else if (prod < 5000) nextText = `Còn ${fmt(5000 - prod)} ❤️ lên Sếp`;
    addHype(5);
    spawnStickers(['💸', '🪙', '✨'], 5);
    const p = person || K.scene3d?.person?.(ev?.user?.id);
    if (p) K.scene3d.P.say(p, `💸 ${fmt(prod)}đ (${label}) · ${nextText}`, 3800);
  });

  Kit.action('fx-dance', (person, ev) => {
    addHype(8);
    spawnStickers(['💃', '🎵', '🪩', '✨'], 9);
    playGentleChime([523.25, 659.25, 783.99], 0.10);
    showToast(`💃 @${ev?.user?.name || person?.name || 'Bạn'} đang quẩy cực sung tại bàn soi!`, 3200);
  });

  Kit.action('fx-apply', (person, ev) => {
    addHype(6);
    spawnStickers(['🙋', '👑', '✨'], 7);
    showToast(`🙋 @${ev?.user?.name || person?.name || 'Bạn'} vừa nộp đơn ứng cử chức Quản Lý Xưởng / Leader!`, 3400);
  });

  // ---------- Gắn custom HUD vào Kit.hud ----------
  K.hud = {
    init({ stage }) {
      stage.querySelectorAll('.kit-hud, .wk-hud').forEach((n) => n.remove());
      hudRoot = document.createElement('div');
      hudRoot.className = 'wk-hud';
      const isObs = new URLSearchParams(location.search).has('obs');
      hudRoot.innerHTML = `
        <div class="wk-sticker-layer"></div>
        <div class="wk-blackout-veil"></div>
        <div class="wk-transition-veil"><span></span></div>
        <div class="wk-topbar wk-card">
          <div class="wk-shift-pill"><span class="wk-dot"></span><span class="wk-shift-text">CA #1 · 40:00</span></div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="wk-music-pill" title="Bấm để bật/đổi nhạc"><span class="wk-eq"><i></i><i></i><i></i></span><span class="wk-music-name">🎧 Lo-fi Soi Kính</span></div>
            <div class="wk-kit-tag">Kít #12 · ✅ 0</div>
          </div>
        </div>
        <div class="wk-hype-wrap wk-card">
          <div class="wk-hype-head">
            <span class="wk-hype-title">🔥 NHIỆT HUYẾT XƯỞNG · 15%</span>
            <span class="wk-hype-speed">Nhịp ×1.1</span>
          </div>
          <div class="wk-hype-track"><div class="wk-hype-fill"></div></div>
        </div>
        <div class="wk-count-row">
          <div class="wk-stat-chip" data-wk="people">💺 0/24 chuyền · 🧍 0 chờ</div>
          <div class="wk-stat-chip" data-wk="viewers">👀 0</div>
          <div class="wk-stat-chip" data-wk="likes">❤️ 0</div>
          <div class="wk-goal-ring-wrap">
            <div class="wk-goal-ring" style="--pct:0%"><span>0%</span></div>
            <div><div style="font-size:14px;opacity:0.85">Ký HĐLĐ (FL)</div><div data-wk="goal-text" style="font-size:18px;font-weight:800;color:#b45309">0/20</div></div>
          </div>
        </div>
        <div class="wk-guide-mini wk-card">
          <h3>📋 CÁCH CHƠI &amp; LỆNH CHAT</h3>
          <div class="wk-cmd-grid">
            <span class="wk-pill" title="Gõ 1 để sập điện 5 giây"><span><b>Gõ 1</b> · ⚡ Sập điện</span><span class="cost">50❤️</span></span>
            <span class="wk-pill" title="Gõ 2 để đuổi bàn"><span><b>Gõ 2</b> · 🪑 Đuổi bàn</span><span class="cost">80❤️</span></span>
            <span class="wk-pill" title="Gõ 3 để phạt đứng góc"><span><b>Gõ 3</b> · ⚠️ Phạt góc</span><span class="cost">120❤️</span></span>
            <span class="wk-pill" title="Gõ 4 để mời trà sữa"><span><b>Gõ 4</b> · 🧋 Trà sữa</span><span class="cost">150❤️</span></span>
            <span class="wk-pill" title="Gõ 5 để bật quẩy x3"><span><b>Gõ 5</b> · 🔥 Quẩy ×3</span><span class="cost">200❤️</span></span>
            <span class="wk-pill" title="Gõ 6 hoặc giải tán xưởng"><span><b>Gõ 6</b> · 💥 Giải tán</span><span class="cost">5.000❤️</span></span>
            <span class="wk-pill" title="Gõ đánh sếp hoặc đánh @tên"><span><b>Gõ</b> 🥊 đánh sếp / @tên</span></span>
            <span class="wk-pill" title="Gõ nghỉ việc hoặc tăng lương"><span><b>Gõ</b> 🧳 nghỉ việc · 📈 lương</span></span>
          </div>
          <ul>
            <li>💬 <b>Chat hoặc Thả tim</b>: Tự vào xưởng làm việc &amp; tích tim đổi chiêu</li>
            <li>💙 <b>Follow</b>: Ký hợp đồng (+50đ) · 🏆 <b>Đủ 40 Kít</b>: Trao thưởng KPI</li>
            <li>🎁 <b>Quà → Tim</b>: 1xu=50❤️ · 10xu=600❤️ · 100xu=8k❤️ · gõ <b>"bảng quà"</b> xem đủ</li>
          </ul>
        </div>
        <div class="wk-center-logo"><img src="/themes/xuong-soi-kinh/assets/logo.webp" onerror="this.onerror=null;this.src='assets/logo.webp';" alt="HR Partner"></div>
        <div class="wk-boss-panel wk-card">
          <h3>👑 PHÒNG SẾP</h3>
          <div class="wk-leaders" style="display:none;"></div>
          <ul class="wk-boss-list"></ul>
        </div>
        <div class="wk-banner wk-card"></div>
        <div class="wk-decree">
          <div class="wk-decree-title" style="font-family:'Baloo 2',sans-serif;font-size:26px;font-weight:800;color:#fde047;"></div>
          <div class="wk-decree-name" style="font-family:'Baloo 2',sans-serif;font-size:40px;font-weight:800;color:#ffffff;margin-top:4px;"></div>
          <div class="wk-decree-role" style="font-size:23px;color:#fef3c7;margin-top:2px;"></div>
          <div class="wk-stamp">ĐÃ DUYỆT ✅</div>
        </div>
        <div class="wk-gacha-card">
          <div class="wk-gacha-who" style="font-size:20px;font-weight:800;color:#93c5fd;"></div>
          <div class="wk-gacha-title" style="font-family:'Baloo 2',sans-serif;font-size:32px;font-weight:800;color:#fde047;margin-top:4px;"></div>
          <div class="wk-gacha-desc" style="font-size:20px;color:#e2e8f0;margin-top:4px;"></div>
        </div>
        <div class="wk-minigame wk-card">
          <div class="wk-minigame-hd"><span class="wk-mg-title">🛠️ CỨU KÍT HÀNG</span><span class="wk-mg-time">01:00 · 0/20</span></div>
          <div class="wk-bar"><div class="wk-bar-fill"></div></div>
        </div>
        <div class="wk-warning-overlay wk-card">
          <div class="wk-warn-who" style="font-size:26px;font-weight:800;color:#fde047;"></div>
          <div style="font-size:21px;margin-top:4px;">Nhắc nhẹ: cả xưởng chuẩn bị nghỉ giải lao sau</div>
          <div class="wk-warning-count">5</div>
          <div style="font-size:17px;opacity:0.85;">(Giữ vững tay cầm linh kiện — không chớp sáng)</div>
        </div>
        <div class="wk-blackout-card">
          <div class="wk-blackout-title">⚡ SẬP CẦU DAO ĐIỆN!</div>
          <div class="wk-blackout-who">Quá tải 50 tim — Mất điện toàn xưởng</div>
          <div class="wk-blackout-count">5</div>
          <div style="font-size:17px;opacity:0.88;">Đang đóng lại cầu dao… (giảm sáng êm, không chớp)</div>
        </div>
        <div class="wk-heart-menu wk-card">
          <div class="wk-hm-who" style="font-family:'Baloo 2',sans-serif;font-size:25px;font-weight:800;color:#fbcfe8;">❤️ TÍCH TIM ĐỔI CHIÊU</div>
          <div class="wk-heart-skills"></div>
          <div class="wk-gift-tiers"></div>
        </div>
        <div class="wk-break-lobby wk-card">
          <h2>🧋 GIỜ TRÀ SỮA GIẢI LAO</h2>
          <div class="wk-break-sub">Nghỉ bảo vệ mắt 10 phút</div>
          <div class="wk-cols">
            <div class="wk-lb-box"><h4>🏆 TOP NĂNG SUẤT CA</h4><ol data-wk="shift-top"></ol></div>
            <div class="wk-lb-box"><h4>📅 BXH TUẦN</h4><ol data-wk="weekly-top"></ol></div>
          </div>
        </div>
        <div class="wk-toast"></div>
        <div class="wk-unmute">🔊 Bấm vào đây để bật Nhạc & Giọng đọc</div>
        ${isObs ? '' : `
        <div class="wk-pedal-bar">
          <button class="wk-pedal-btn" data-pedal="shift">F13 · Mở/Kết ca</button>
          <button class="wk-pedal-btn" data-pedal="thank-gift">F14 · Cảm ơn Gift</button>
          <button class="wk-pedal-btn" data-pedal="boost-random">F15 · Tặng x2 (5p)</button>
          <button class="wk-pedal-btn" data-pedal="confirm-minigame">F16 · Cứu kít</button>
          <button class="wk-pedal-btn fun" data-fun="music">🎵 Bật/Đổi Nhạc</button>
          <button class="wk-pedal-btn fun" data-fun="appoint">👑 Bổ nhiệm</button>
          <button class="wk-pedal-btn fun" data-fun="payroll">💸 Phát lương</button>
          <button class="wk-pedal-btn fun" data-fun="punish">⚠️ Phạt test</button>
          <button class="wk-pedal-btn fun" data-fun="evict">🪑 Đuổi bàn</button>
          <button class="wk-pedal-btn fun" data-fun="inspect">🔍 Kiểm tra</button>
          <button class="wk-pedal-btn fun" data-fun="blackout">⚡ Sập cầu dao (5s)</button>
        </div>`}
      `;
      stage.appendChild(hudRoot);
      stickerLayer = hudRoot.querySelector('.wk-sticker-layer');

      hudRoot.querySelectorAll('[data-pedal]').forEach((btn) => {
        btn.onclick = () => { musicPlayer.unlockNow(); postJson(`/api/pedal/${btn.getAttribute('data-pedal')}`); };
      });
      hudRoot.querySelector('.wk-music-pill')?.addEventListener('click', () => {
        musicPlayer.unlockNow();
        postJson('/api/workshop/music', { action: musicPlayer.state.playing ? 'next' : 'play' });
      });
      hudRoot.querySelector('[data-fun="music"]')?.addEventListener('click', () => {
        musicPlayer.unlockNow();
        postJson('/api/workshop/music', { action: musicPlayer.state.playing ? 'next' : 'play' });
      });
      hudRoot.querySelector('[data-fun="appoint"]')?.addEventListener('click', () => {
        const roles = ['ceo', 'leader', 'qc', 'tea'];
        postJson('/api/workshop/appoint', { roleId: roles[Math.floor(Math.random() * roles.length)], random: true });
      });
      hudRoot.querySelector('[data-fun="payroll"]')?.addEventListener('click', () => {
        postJson('/api/workshop/social', { action: 'payroll' });
      });
      hudRoot.querySelector('[data-fun="punish"]')?.addEventListener('click', () => {
        postJson('/api/workshop/social', { action: 'punish' });
      });
      hudRoot.querySelector('[data-fun="evict"]')?.addEventListener('click', () => {
        postJson('/api/workshop/social', { action: 'evict' });
      });
      hudRoot.querySelector('[data-fun="inspect"]')?.addEventListener('click', () => {
        postJson('/api/workshop/social', { action: 'inspect' });
      });
      hudRoot.querySelector('[data-fun="blackout"]')?.addEventListener('click', () => {
        musicPlayer.unlockNow();
        postJson('/api/workshop/social', { action: 'blackout' });
      });

      const unlockHandler = () => { musicPlayer.unlockNow(); K.audio.init?.(); };
      hudRoot.querySelector('.wk-unmute')?.addEventListener('click', unlockHandler);
      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler, { passive: true });

      setTimeout(() => musicPlayer.sync(musicPlayer.state), 600);
      setInterval(renderHud, 1000);
      renderHud();
    },
    giftCard() {},
    ticker() {},
    state(s) {
      latestViewers = s.viewers || 0;
      latestTotals = s.totals || {};
      latestGoals = s.goals || [];
      if (s.workshop) {
        workshopState = s.workshop;
        if (s.workshop.layoutMode && s.workshop.layoutMode !== currentLayoutMode && !isLayoutTransitioning) {
          deskManager.transitionLayoutMode(s.workshop.layoutMode, { animate: sceneBuilt });
        }
        if (s.workshop.music) musicPlayer.sync(s.workshop.music);
        if (s.workshop.blackout?.active && !blackoutActive) {
          showBlackout({ durationMs: s.workshop.blackout.remainingMs, byUser: s.workshop.blackout.byUser, blackout: s.workshop.blackout });
        } else if (s.workshop.blackout && !s.workshop.blackout.active && blackoutActive) {
          clearBlackout(false);
        }
      }
      renderHud();
    },
    guide() {},
    toast() {},
    periodic() {},
    draw() {},
    remember() {},
    reset() {
      workshopState = null;
      hypeScore = 15;
      overdriveUntil = 0;
      rankMeta.clear();
      teaCupUntil.clear();
      for (const dfx of dizzyFX.values()) {
        dfx.parent?.remove(dfx);
        dfx.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      }
      dizzyFX.clear();
      clearCenterModals();
      clearBlackout(false);
      deskManager.reset();
      renderHud();
    },
  };

  // Tự hồi phục nếu HUD mặc định (.kit-hud) kịp dựng trước khi theme.js nạp xong
  const existingStage = document.getElementById('stage');
  if (existingStage && existingStage.querySelector('.kit-hud')) {
    K.hud.init({ stage: existingStage, theme: Live.theme });
    if (Live.state) K.hud.state(Live.state);
    for (const p of K.scene3d?.people?.() || []) deskManager.assignSeatOrQueue(p);
  }

  // ---------- Sự kiện Realtime & Vòng lặp 3D ----------
  Kit.on('speak', () => musicPlayer.duck(4500));

  Kit.on('frame', (t) => {
    const dt = Math.min(0.1, Math.max(0.001, (t - lastFrameT) / 1000));
    lastFrameT = t;
    buildEsdWorkshop3D();

    if (Date.now() > overdriveUntil) {
      hypeScore = Math.max(0, hypeScore - 2.5 * dt);
    }

    if (sceneBuilt) {
      deskManager.reconcile();
      for (const p of K.scene3d?.people?.() || []) styleWorkerMesh(p, t);
      const bossNpc = K.scene3d?.npc?.('boss-live');
      if (bossNpc) styleWorkerMesh(bossNpc, t);
      if (currentLayoutMode === 'assembly' && !blackoutActive && layoutRefs?.conveyorItems) {
        const inOverdrive = Date.now() < overdriveUntil;
        const beltSpeed = inOverdrive ? 2.6 : (0.7 + (hypeScore / 100) * 0.9);
        for (const item of layoutRefs.conveyorItems) {
          item.z += beltSpeed * dt;
          if (item.z > 9.4) item.z = -4.9;
          item.mesh.position.z = item.z;
        }
      }
    }
  });

  K.scene3d?.setRouter?.((fx, fz, tx, tz) => deskManager.buildSafePath(fx, fz, tx, tz));

  Live.on('ready', ({ players, state }) => {
    K.scene3d?.setRouter?.((fx, fz, tx, tz) => deskManager.buildSafePath(fx, fz, tx, tz));
    for (const p of players || []) rankMeta.set(p.id, p);
    if (state?.workshop) {
      workshopState = state.workshop;
      if (state.workshop.layoutMode) deskManager.applyLayoutMode(state.workshop.layoutMode);
      if (state.workshop.music) musicPlayer.sync(state.workshop.music);
    }
    setTimeout(() => {
      for (const p of K.scene3d?.people?.() || []) deskManager.assignSeatOrQueue(p);
      renderHud();
    }, 200);
    renderHud();
  });

  Live.on('join', (ev) => {
    addHype(6);
    if (ev.user) {
      rankMeta.set(ev.user.id, ev.user);
      setTimeout(() => {
        const p = K.scene3d?.person?.(ev.user.id);
        if (p) {
          deskManager.assignSeatOrQueue(p);
          K.scene3d.P.say(p, '👋 Xin chào xưởng!', 2500);
        }
      }, 60);
      spawnStickers(['👋', '✨'], 3);
    }
  });

  Live.on('chat', (ev) => {
    addHype(4);
    if (ev.user) rankMeta.set(ev.user.id, { ...(rankMeta.get(ev.user.id) || {}), ...ev.user });
  });

  Live.on('like', (ev) => {
    addHype(Math.min(10, (ev.count || 1) * 1.5));
    if (ev.user) {
      const updated = { ...(rankMeta.get(ev.user.id) || {}), ...ev.user };
      rankMeta.set(ev.user.id, updated);
      checkNearPromotion(updated);
    }
    if ((ev.count || 1) >= 3) spawnStickers(['❤️', '💖'], 2);
  });

  Live.on('follow', () => {
    addHype(12);
    spawnStickers(['🎉', '⭐', '💚'], 6);
  });

  Live.on('gift', (ev) => {
    addHype(ev.big ? 35 : 15);
    spawnStickers(ev.big ? ['🎁', '☕', '🌟'] : ['⚡', '💛'], ev.big ? 10 : 5);
  });

  Live.on('workshop.promote', (ev) => {
    if (ev.user) rankMeta.set(ev.user.id, ev.user);
    const p = K.scene3d?.person?.(ev.user?.id);
    if (p) {
      deskManager.assignSeatOrQueue(p, ev.rankTier === 'boss' || ev.rankTier === 'manager');
      styleWorkerMesh(p, performance.now());
      K.scene3d.fx3d({ fx3d: 'beam', at: 'person', color: ev.rankColor || '#fbbf24', duration: 2600 }, p);
      K.scene3d.P.say(p, `👑 Lên ${ev.rankLabel}!`, 3000);
    }
    playGentleChime([523.25, 659.25, 783.99], 0.11);
    spawnStickers(['👑', '✨'], 4);
  });

  Live.on('workshop.appoint', (ev) => {
    if (ev.user) rankMeta.set(ev.user.id, ev.user);
    if (ev.appointment && workshopState) {
      workshopState.appointments = { ...(workshopState.appointments || {}), [ev.appointment.roleId]: ev.appointment };
      renderHud();
    }
    const p = K.scene3d?.person?.(ev.user?.id);
    if (p) {
      deskManager.assignSeatOrQueue(p, ev.role?.id !== 'tea');
      styleWorkerMesh(p, performance.now());
      K.scene3d.fx3d({ fx3d: 'beam', at: 'person', color: ev.role?.color || '#fbbf24', duration: 3600 }, p);
      K.scene3d.P.play(p, 'cheer', 2);
    }
    playGentleChime([523.25, 659.25, 783.99, 1046.5], 0.13);
    spawnStickers(['👑', '🎖️', '🎉', '✨'], 12);
    K.scene3d?.fx3d?.({ fx3d: 'confetti', count: 160, colors: ['#fbbf24', '#34d399', '#38bdf8', '#f472b6'] });
    showDecree(ev);
  });

  Live.on('workshop.reward', (ev) => {
    if (ev.user) rankMeta.set(ev.user.id, ev.user);
    deskManager.walkManagerToTarget(ev.actor?.id, ev.user?.id);
    const p = K.scene3d?.person?.(ev.user?.id);
    if (p) {
      K.scene3d.fx3d({ fx3d: 'beam', at: 'person', color: '#34d399', duration: 2400 }, p);
      K.scene3d.P.play(p, 'cheer', 1);
      K.scene3d.P.say(p, `Cảm ơn ${ev.actor?.name || 'Sếp'}! (+${ev.bonus}đ)`);
    }
    addHype(10);
    playGentleChime([523.25, 659.25, 783.99], 0.12);
    spawnStickers(['💰', '👏', '✨'], 6);
  });

  Live.on('workshop.punish', (ev) => {
    if (ev.user) {
      rankMeta.set(ev.user.id, ev.user);
      deskManager.walkManagerToTarget(ev.actor?.id, ev.user.id);
      punishedUntil.set(ev.user.id, Date.now() + (ev.durationMs || 25000));
      deskManager.vacateDesk(ev.user.id, true);
      const p = K.scene3d?.person?.(ev.user.id);
      if (p) {
        K.scene3d.P.say(p, `🧎 Em xin lỗi sếp! (-${ev.penalty}đ)`, 7000);
        K.scene3d.fx3d({ fx3d: 'ring', at: 'person', color: '#ef4444' }, p);
      }
    }
    playGentleChime([440, 392, 349.23], 0.11);
    spawnStickers(['⚠️', '😅', '🧎'], 8);
    const actorName = ev.actor?.name || 'Sếp';
    const targetName = ev.user?.name || 'Công nhân';
    showBanner(pick([
      `⚠️ @${actorName} tặng @${targetName} tour "du lịch góc tường" 25s — đứng im ngắm gạch!`,
      `🧎 Bắt quả tang! @${actorName} phạt @${targetName} úp mặt góc xưởng 25s cho tỉnh ngủ!`,
      `⚠️ @${targetName} bị @${actorName} điều đi "tĩnh tâm" ở góc kiểm điểm 25s!`,
    ]), ev.user?.avatar, '#ef4444', 2100);
    renderHud();
  });

  Live.on('workshop.evict', (ev) => {
    if (ev.user?.id) {
      rankMeta.set(ev.user.id, ev.user);
      deskManager.walkManagerToTarget(ev.actor?.id, ev.user.id);
      evictedUntil.set(ev.user.id, Date.now() + (ev.durationMs || 15000));
      deskManager.vacateDesk(ev.user.id, false);
      const p = K.scene3d?.person?.(ev.user.id);
      if (p) {
        K.scene3d.P.say(p, 'Dạ em đứng dậy nhường bàn ạ! 🧍', 4200);
        K.scene3d.fx3d({ fx3d: 'ring', at: 'person', color: '#fb923c' }, p);
      }
    }
    playGentleChime([440, 349.23], 0.10);
    spawnStickers(['🪑', '🧍', '💨'], 8);
    const actorName = ev.actor?.name || 'Quản lý';
    const targetName = ev.user?.name || 'Công nhân';
    showBanner(pick([
      `🪑 @${actorName} rút ghế @${targetName} cái rụp — mời đứng tập thể dục 15s!`,
      `💨 @${targetName} vừa nhận phiếu "đứng hóng gió 15s" từ @${actorName}!`,
      `🪑 @${actorName} bảo @${targetName} đứng dậy cho đỡ mỏi mông, nhường chỗ 15s!`,
    ]), ev.user?.avatar, '#fb923c', 2100);
    renderHud();
  });

  Live.on('workshop.inspect', (ev) => {
    if (ev.user?.id) {
      rankMeta.set(ev.user.id, ev.user);
      deskManager.walkManagerToTarget(ev.actor?.id, ev.user.id);
      const p = K.scene3d?.person?.(ev.user.id);
      if (ev.caught) {
        evictedUntil.set(ev.user.id, Date.now() + (ev.durationMs || 15000));
        deskManager.vacateDesk(ev.user.id, false);
        if (p) {
          K.scene3d.P.say(p, 'Em lỡ chớp mắt 1 giây thôi sếp! 😅', 4200);
          K.scene3d.fx3d({ fx3d: 'ring', at: 'person', color: '#f97316' }, p);
        }
        playGentleChime([440, 392, 349.23], 0.11);
        spawnStickers(['😴', '🔍', '😅'], 6);
      } else {
        if (p) {
          K.scene3d.fx3d({ fx3d: 'beam', at: 'person', color: '#38bdf8', duration: 2400 }, p);
          K.scene3d.P.play(p, 'cheer', 1);
          K.scene3d.P.say(p, `Em soi cực kỹ luôn sếp! (+${ev.delta || 20}đ)`, 3800);
        }
        addHype(8);
        playGentleChime([523.25, 659.25, 783.99], 0.12);
        spawnStickers(['🔍', '🌟', '👏'], 6);
      }
      renderHud();
    }
  });

  Live.on('workshop.strikeChant', (ev) => {
    showToast(`✊ @${ev.user?.name || 'Công nhân'} hô ĐÒI LƯƠNG! (${ev.count}/${ev.target})`, 3000);
  });

  Live.on('workshop.strike', () => {
    addHype(15);
    playGentleChime([440, 523.25, 440, 523.25], 0.12);
    spawnStickers(['✊', '💸', '📢'], 14);
    for (const q of K.scene3d?.people?.() || []) {
      if (q && !q.npc && !q.leaving && !deskManager.isPatrolManager(q.id)) {
        K.scene3d.P.play(q, 'cheer', 2);
        K.scene3d.P.say(q, 'Đòi tăng lương! ✊', 3500);
      }
    }
    showBanner(pick([
      '📢 CÔNG NHÂN KÉO BĂNG RÔN ĐÒI TĂNG LƯƠNG! Sếp ơi mau gõ "phát lương" cứu nguy!',
      '✊ Cả xưởng đồng thanh "ĐÓI BỤNG QUÁ SẾP ƠI!" — gõ "phát lương" hạ hỏa ngay!',
    ]), '', '#f43f5e', 2200);
  });

  Live.on('workshop.settings', (ev) => {
    if (workshopState && ev.joinAnnouncementMode) {
      workshopState.joinAnnouncementMode = ev.joinAnnouncementMode;
    }
    if (ev.layoutMode) {
      if (workshopState) workshopState.layoutMode = ev.layoutMode;
      deskManager.transitionLayoutMode(ev.layoutMode, { animate: true });
      const msg = ev.layoutMode === 'cleanroom'
        ? '🧪 Cả xưởng đang sang PHÒNG SẠCH mặc đồ cách ly!'
        : ev.layoutMode === 'assembly'
          ? '🏭 Cả xưởng đang di chuyển sang CHẠY CHUYỀN LẮP RÁP!'
          : '🔬 Cả xưởng đang di chuyển sang NGỒI BÀN SOI KÍNH!';
      showToast(msg, 3400);
    }
  });

  Live.on('workshop.contractSigned', (ev) => {
    if (ev.user) rankMeta.set(ev.user.id, ev.user);
    const p = K.scene3d?.person?.(ev.user?.id);
    if (p) {
      K.scene3d.fx3d({ fx3d: 'ring', at: 'person', color: '#10b981' }, p);
      K.scene3d.P.play(p, 'cheer', 1);
      K.scene3d.P.say(p, '📄 Đã ký HĐLĐ!', 3200);
    }
    addHype(10);
    playGentleChime([523.25, 659.25, 783.99], 0.10);
    spawnStickers(['📄', '✅'], 4);
  });

  Live.on('workshop.giftFastTrack', (ev) => {
    if (ev.user?.id) {
      rankMeta.set(ev.user.id, ev.user);
      recentBigNotifyUser.set(ev.user.id, Date.now());
    }
    const p = K.scene3d?.person?.(ev.user?.id);
    if (p) {
      deskManager.assignSeatOrQueue(p, true);
      K.scene3d.fx3d({ fx3d: 'beam', at: 'person', color: '#fbbf24', duration: 2800 }, p);
      K.scene3d.P.play(p, 'cheer', 2);
      K.scene3d.P.say(p, `🎁 ${ev.tierText || 'Thăng cấp nhanh!'}`, 3800);
    }
    addHype(16);
    playGentleChime([523.25, 659.25, 783.99, 1046.5], 0.12);
    spawnStickers(['🎁', '👑', '✨'], 8);
    enqueueTicker(`🎁 @${ev.user?.name} tặng ${ev.giftName || 'quà'} → ${ev.tierText}`, { avatar: ev.user?.avatar, color: '#fbbf24', ms: 2600, priority: true });
  });

  Live.on('workshop.kpiAward', (ev) => {
    if (workshopState?.kpi) {
      workshopState.kpi.awardsCount = ev.level || 1;
      workshopState.kpi.progress = 0;
    }
    addHype(25);
    playGentleChime([523.25, 659.25, 783.99, 1046.5], 0.13);
    spawnStickers(['🏆', '🥇', '🎉'], 10);
    K.scene3d?.fx3d?.({ fx3d: 'confetti', count: 180, colors: ['#fbbf24', '#10b981', '#38bdf8'] });
    for (const q of K.scene3d?.people?.() || []) {
      K.scene3d.P.play(q, 'cheer', 2);
      K.scene3d.P.say(q, '🏆 Đạt KPI nhận thưởng!', 3200);
    }
    showBanner(pick([
      `🏆 ĐẠT KPI ĐỢT #${ev.level || 1} — Nổ pháo ăn mừng, cả xưởng hốt +${ev.teamBonus || 20}đ!`,
      `🥇 VƯỢT CHỈ TIÊU ĐỢT #${ev.level || 1} — Sếp khỏi soi cam, thưởng nóng +${ev.teamBonus || 20}đ!`,
    ]), '', '#fbbf24', 2200);
    renderHud();
  });

  Live.on('workshop.slapBoss', (ev) => {
    const now = Date.now();
    const dur = ev.durationMs || 12000;
    if (ev.actor) {
      rankMeta.set(ev.actor.id, ev.actor);
      slapPunchUntil.set(ev.actor.id, now + 2000);
    }
    if (ev.boss) {
      rankMeta.set(ev.boss.id, ev.boss);
      slappedUntil.set(ev.boss.id, now + dur);
      slapImpactAt.set(ev.boss.id, now);
    }
    if (ev.actor?.id && ev.boss?.id) {
      deskManager.chargeToPerson(ev.actor.id, ev.boss.id, 2400);
    }
    const pActor = K.scene3d?.person?.(ev.actor?.id);
    const pBoss = K.scene3d?.person?.(ev.boss?.id);
    if (pActor) {
      K.scene3d.P.play(pActor, 'cheer', 1);
      K.scene3d.P.say(pActor, '🥊 BỐP! Đòi công bằng!', 3500);
    }
    if (pBoss) {
      pBoss.tasks = [];
      pBoss.task = null;
      K.scene3d.fx3d({ fx3d: 'ring', at: 'person', color: '#ef4444', size: 2.8, duration: 1800 }, pBoss);
      K.scene3d.fx3d({ fx3d: 'beam', at: 'person', color: '#f97316', duration: 1600 }, pBoss);
      const hd = K.scene3d.P.head(pBoss);
      if (hd) K.fx?.text?.(hd.x, hd.y - 24, `💥 BỐP! -${ev.penalty || 20}đ`, { color: '#ef4444', size: 38 });
      K.fx?.shake?.({ intensity: 10, duration: 360 });
      K.scene3d.P.say(pBoss, `😵 Ui da! Bị đánh u đầu rồi! (-${ev.penalty || 20}đ)`, 5500);
      styleWorkerMesh(pBoss, performance.now());
    }
    addHype(14);
    playGentleChime([493.88, 392.0, 293.66], 0.12);
    spawnStickers(['🥊', '💥', '😵', '⭐'], 10);
    const actorN = ev.actor?.name || 'Công nhân';
    const bossN = ev.boss?.name || 'Sếp';
    const pen = ev.penalty || 20;
    showBanner(pick([
      `🥊 @${actorN} tặng @${bossN} cú "gõ đầu yêu thương" — thấy sao bay đầy xưởng (-${pen}đ)!`,
      `💥 Khởi nghĩa thành công! @${actorN} vỗ vai @${bossN} bằng… cả bàn tay (-${pen}đ)!`,
      `🥊 @${actorN} thay mặt anh em gửi @${bossN} 1 vé "nhức nhức cái đầu" (-${pen}đ)!`,
    ]), ev.boss?.avatar, '#f43f5e', 2200);
    renderHud();
  });

  Live.on('workshop.resign', (ev) => {
    if (ev.user?.id) {
      const uid = ev.user.id;
      if (workshopState && ev.appointments) workshopState.appointments = ev.appointments;
      deskManager.vacateDesk(uid, false);
      const p = K.scene3d?.person?.(uid);
      if (p) {
        deskManager.moveOutTo(p, 0, 11.4);
        K.scene3d.P.say(p, '🧳 Em nộp đơn nghỉ việc đây, bái bai!', 3600);
        setTimeout(() => K.scene3d?.leave?.(uid), 3400);
      }
      playGentleChime([392.0, 349.23, 329.63], 0.10);
      spawnStickers(['🧳', '👋', '📄'], 5);
      renderHud();
    }
  });

  Live.on('leave', (ev) => {
    const ids = Array.isArray(ev?.ids) ? ev.ids : (ev?.user?.id ? [ev.user.id] : []);
    for (const uid of ids) {
      deskManager.vacateDesk(uid, false);
      rankMeta.delete(uid);
    }
    if (ids.length) renderHud();
  });

  Live.on('reset', () => {
    deskManager.reset();
    rankMeta.clear();
    if (workshopState) {
      workshopState = { ...workshopState, appointments: {}, bossRoom: [] };
    }
    renderHud();
  });

  Live.on('workshop.disband', (ev) => {
    const disbandedIds = (K.scene3d?.people?.() || []).filter((p) => p && !p.npc).map((p) => p.id);
    deskManager.reset();
    rankMeta.clear();
    teaCupUntil.clear();
    for (const dfx of dizzyFX.values()) {
      dfx.parent?.remove(dfx);
      dfx.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    }
    dizzyFX.clear();
    if (workshopState) {
      workshopState = { ...workshopState, appointments: {}, bossRoom: [] };
    }
    disbandedIds.forEach((uid, idx) => {
      const p = K.scene3d?.person?.(uid);
      if (!p) return;
      const exitX = +(((idx % 5) - 2) * 0.95).toFixed(2);
      deskManager.moveOutTo(p, exitX, 13.0);
      if (idx < 8) K.scene3d.P.say(p, '📢 Giải tán xưởng! Hẹn ca mới!', 2400);
    });
    playGentleChime([440, 392, 349.23], 0.11);
    spawnStickers(['📢', '🧳', '👋'], 8);
    if (ev?.actor?.name) {
      showBanner(pick([
        `💥 @${ev.actor.name} đốt ${fmt(ev.cost || 5000)}❤️ "đóng cửa xưởng đi nhậu" — xếp lại từ đầu!`,
        `📢 CHẤN ĐỘNG! @${ev.actor.name} vung ${fmt(ev.cost || 5000)}❤️ giải tán cả xưởng về ăn cơm!`,
      ]), ev.actor.avatar, '#ef4444', 2200);
    } else {
      showBanner(pick([
        '📢 ĐÓNG CỬA XƯỞNG ĐẾM LẠI BÀN! Mời các đồng chí vào ca xếp chỗ lại từ đầu!',
        '💥 GIẢI TÁN XƯỞNG — Hết giờ làm rồi, ai muốn ghế đẹp mau vào điểm danh lại!',
      ]), '', '#ef4444', 2200);
    }
    renderHud();
    if (disbandedIds.length) {
      setTimeout(() => {
        for (const uid of disbandedIds) K.scene3d?.leave?.(uid);
        renderHud();
      }, 2600);
    }
  });

  Live.on('workshop.salaryRaise', (ev) => {
    addHype(20);
    playGentleChime([523.25, 659.25, 783.99, 1046.5], 0.13);
    spawnStickers(['📈', '💸', '🤑', '✨'], 14);
    K.scene3d?.fx3d?.({ fx3d: 'confetti', count: 180, colors: ['#10b981', '#fbbf24', '#38bdf8'] });
    if (ev.all) {
      for (const q of K.scene3d?.people?.() || []) {
        K.scene3d.P.play(q, 'cheer', 2);
        K.scene3d.P.say(q, '📈 Được tăng lương cả xưởng! 🤑', 3600);
      }
      showBanner(pick([
        `📈 @${ev.actor?.name || 'Sếp'} bỗng dưng hào phóng — TĂNG LƯƠNG cả ${ev.count || 0} anh em (+${ev.bonus || 25}đ)!`,
        `💸 Đổi gió rồi! @${ev.actor?.name || 'Sếp'} ký tăng lương toàn xưởng (+${ev.bonus || 25}đ)!`,
      ]), ev.actor?.avatar, '#10b981', 2100);
    } else if (ev.user) {
      rankMeta.set(ev.user.id, ev.user);
      const p = K.scene3d?.person?.(ev.user.id);
      if (p) {
        K.scene3d.fx3d({ fx3d: 'beam', at: 'person', color: '#10b981', duration: 2800 }, p);
        K.scene3d.P.play(p, 'cheer', 2);
        K.scene3d.P.say(p, `📈 Tăng lương Lv.${ev.salaryLevel || 2} (+${ev.bonus || 40}đ)!`, 4000);
      }
      showBanner(pick([
        `📈 @${ev.user.name} được @${ev.actor?.name || 'Sếp'} nâng lương bậc Lv.${ev.salaryLevel || 2} — tối nay ấm no (+${ev.bonus || 40}đ)!`,
        `🤑 Chúc mừng @${ev.user.name} lên lương Lv.${ev.salaryLevel || 2} (+${ev.bonus || 40}đ) từ @${ev.actor?.name || 'Sếp'}!`,
      ]), ev.user.avatar, '#10b981', 2100);
    }
    renderHud();
  });

  Live.on('workshop.appointExpired', (ev) => {
    if (ev.roleId && workshopState?.appointments) {
      workshopState.appointments = { ...workshopState.appointments, [ev.roleId]: null };
      renderHud();
    }
    const uid = ev.appointment?.id;
    const p = uid ? K.scene3d?.person?.(uid) : null;
    if (p) {
      deskManager.assignSeatOrQueue(p);
      styleWorkerMesh(p, performance.now());
      K.scene3d.P.say(p, '⏳ Hết nhiệm kỳ rồi!', 3200);
    }
  });

  Live.on('workshop.payroll', (ev) => {
    addHype(20);
    playGentleChime([523.25, 659.25, 783.99, 1046.5], 0.13);
    spawnStickers(['💸', '💵', '🪙', '🤑'], 16);
    K.scene3d?.fx3d?.({ fx3d: 'confetti', count: 200, colors: ['#fbbf24', '#34d399', '#38bdf8'] });
    for (const q of K.scene3d?.people?.() || []) {
      K.scene3d.P.play(q, 'cheer', 2);
      K.scene3d.P.say(q, '💸 Ting ting lương về!', 3400);
    }
    const heartTxt = ev.heartsBonus ? ` & +${ev.heartsBonus}❤️` : '';
    showBanner(pick([
      `💸 Ting ting lương về! @${ev.actor?.name || 'Sếp'} chuyển khoản +${ev.bonus}đ${heartTxt} cho ${ev.count} đồng chí!`,
      `🤑 @${ev.actor?.name || 'Sếp'} mở két phát lương +${ev.bonus}đ${heartTxt} — hết cớ đình công nhé!`,
    ]), ev.actor?.avatar, '#fbbf24', 2100);
  });

  Live.on('workshop.treat', (ev) => {
    const now = Date.now();
    if (ev.all) {
      for (const q of K.scene3d?.people?.() || []) teaCupUntil.set(q.id, now + 10000);
      showBanner(pick([
        `🧋 Đại gia @${ev.actor?.name || 'Sếp'} bao trà sữa full topping cả xưởng (+${ev.bonus}đ)!`,
        `🧋 @${ev.actor?.name || 'Sếp'} khao trà sữa toàn xưởng! Anh em hút rột rột quên giờ tan ca (+${ev.bonus}đ)!`,
      ]), ev.actor?.avatar, '#f472b6', 2100);
    } else if (ev.user) {
      teaCupUntil.set(ev.user.id, now + 10000);
      showToast(`🧋 @${ev.actor?.name || 'Tổ trưởng'} mời @${ev.user.name} ly trà sữa (+${ev.bonus}đ)!`, 3400);
    }
    addHype(10);
    spawnStickers(['🧋', '☕', '💖'], 10);
    playGentleChime([587.33, 783.99], 0.11);
  });

  Live.on('workshop.transfer', (ev) => {
    if (ev.from) rankMeta.set(ev.from.id, ev.from);
    if (ev.to) rankMeta.set(ev.to.id, ev.to);
    spawnStickers(['💝', '🤝', '✨'], 6);
    showToast(`💝 @${ev.from?.name} vừa tặng ${ev.amount} điểm cho @${ev.to?.name}!`, 3200);
  });

  Live.on('workshop.denied', (ev) => {
    const p = K.scene3d?.person?.(ev.user?.id);
    if (p) K.scene3d.P.say(p, '😅 Không đủ quyền!', 3500);
    showToast(`😅 @${ev.user?.name}: ${ev.reason || 'Chưa đủ chức vụ!'}`, 3200);
  });

  Live.on('workshop.standUp', (ev) => {
    if (ev.user?.id) {
      deskManager.vacateDesk(ev.user.id, false);
      renderHud();
      showToast(`🧍 @${ev.user.name} đã đứng dậy nhường bàn làm việc!`, 2800);
    }
  });

  Live.on('workshop.music', (ev) => {
    if (ev.music) {
      workshopState = { ...(workshopState || {}), music: ev.music };
      musicPlayer.sync(ev.music);
      renderHud();
      const label = musicPlayer.state.mp3Name ? `🎵 ${musicPlayer.state.mp3Name}` : ev.music.trackName;
      if (ev.byUser) showToast(`🎵 @${ev.byUser.name} đã đổi sang ${label}`, 3000);
      else showToast(ev.music.playing ? `🎵 Đang phát: ${label}` : '⏸️ Đã tạm dừng nhạc xưởng', 2600);
    }
  });

  Live.on('workshop.gacha', (ev) => {
    if (ev.user) rankMeta.set(ev.user.id, ev.user);
    addHype(7);
    playGentleChime([587.33, 783.99, 987.77], 0.11);
    spawnStickers([ev.card?.emoji || '🃏', '✨', '🍀'], 8);
    showGachaCard(ev);
  });

  Live.on('workshop.kitPass', (ev) => {
    if (workshopState) workshopState.kitsCompleted = ev.kitsCompleted;
    addHype(4);
    renderHud();
  });

  Live.on('workshop.boost', (ev) => {
    if (ev.user) {
      const prev = rankMeta.get(ev.user.id) || {};
      rankMeta.set(ev.user.id, { ...prev, ...ev.user, boostUntil: Date.now() + (ev.durationMs || 60000) });
      const p = K.scene3d?.person?.(ev.user.id);
      if (p) styleWorkerMesh(p, performance.now());
      if (ev.source === 'pedal') {
        spawnStickers(['⚡', '🌟'], 5);
      }
    }
  });

  Live.on('workshop.shareBadge', (ev) => {
    addHype(10);
    if (ev.user) rankMeta.set(ev.user.id, ev.user);
    spawnStickers(['🔗', '💜', '✨'], 5);
    showToast(`🔗 ${ev.user?.name || 'Bạn'} nhận huy hiệu "Đã rủ bạn vào xưởng"!`, 3200);
  });

  Live.on('workshop.bigGiftWarning', (ev) => showBigWarning(ev));

  Live.on('workshop.bigGiftCelebrate', (ev) => {
    playGentleChime([587.33, 783.99, 987.77], 0.13);
    spawnStickers(['☕', '🧋', '🎉', '✨'], 14);
    showBanner(pick([
      `☕ Đại gia @${ev.user?.name || 'SẾP'} khao quà khủng — cả xưởng gác kính đứng dậy quẩy giải lao!`,
      `🎉 @${ev.user?.name || 'SẾP'} vung tay tặng quà to — bật mode xả hơi toàn xưởng!`,
    ]), ev.user?.avatar, '#fbbf24', 2200);
    K.scene3d?.fx3d?.({ fx3d: 'confetti', count: 240, colors: ['#fbbf24', '#34d399', '#38bdf8', '#f472b6'] });
    K.scene3d?.fx3d?.({ fx3d: 'ring', at: 'stage', color: '#fbbf24', size: 6.5, duration: 2400 });
    for (const q of K.scene3d?.people?.() || []) K.scene3d.P.play(q, 'cheer', 2);
  });

  Live.on('workshop.heartMenu', (ev) => {
    if (ev.explicit) {
      showHeartMenu(ev);
    }
  });

  Live.on('workshop.heartSkillUsed', (ev) => {
    if (ev.user) rankMeta.set(ev.user.id, ev.user);
    const left = ev.remainingHearts ?? ev.user?.hearts ?? 0;
    const cost = ev.skill?.cost || 0;
    showToast(`❤️ @${ev.user?.name || 'Bạn'} đổi ${ev.skill?.icon || ''} ${ev.skill?.label || ''} (-${cost}❤️) · Còn lại: ${fmt(left)} ❤️`, 4500);
    const p = K.scene3d?.person?.(ev.user?.id);
    if (p) K.scene3d.P.say(p, `-${cost}❤️ · Còn ${fmt(left)}❤️`, 4200);
  });

  Live.on('workshop.heartCooldown', (ev) => {
    showToast(`⏳ @${ev.user?.name || 'Bạn'} chờ ${ev.remainingSec || 3}s để tung chiêu tiếp · Ví: ${fmt(ev.hearts ?? 0)} ❤️`, 2600);
  });

  Live.on('workshop.heartDenied', (ev) => {
    if (ev.reason) {
      showToast(`⚠️ @${ev.user?.name || 'Bạn'}: ${ev.reason} (Ví: ${fmt(ev.hearts ?? 0)} ❤️)`, 3200);
    } else {
      showToast(`❤️ @${ev.user?.name || 'Bạn'}: cần ${ev.cost} tim để dùng chiêu "${ev.skill?.label || ''}" (hiện có ${fmt(ev.hearts)}❤️)`, 3200);
    }
  });

  Live.on('workshop.partyOverdrive', (ev) => {
    overdriveUntil = Date.now() + (ev.durationMs || 20000);
    hypeScore = 100;
    renderHud();
    playGentleChime([523.25, 659.25, 783.99, 1046.5], 0.13);
    spawnStickers(['🔥', '🎉', '💃', '✨'], 14);
    K.scene3d?.fx3d?.({ fx3d: 'confetti', count: 220, colors: ['#fbbf24', '#f472b6', '#38bdf8', '#34d399'] });
    for (const q of K.scene3d?.people?.() || []) {
      K.scene3d.P.play(q, 'cheer', 2);
      K.scene3d.P.say(q, 'Quẩy lên! 🔥', 3500);
    }
    showBanner(pick([
      `🔥 @${ev.user?.name || 'Bạn'} đốt 200❤️ bật "Tăng Ca Bay Nóc ×3" — băng chuyền chạy tóe khói 20s!`,
      `🪩 @${ev.user?.name || 'Bạn'} mở sàn quẩy ×3 cả xưởng — Sếp cũng không kịp cản 20s!`,
    ]), ev.user?.avatar, '#f472b6', 2200);
  });

  Live.on('workshop.minigameStart', (ev) => {
    if (ev.minigame) { workshopState = { ...(workshopState || {}), minigame: ev.minigame }; renderHud(); }
    playGentleChime([440, 523.25], 0.12);
  });

  Live.on('workshop.minigameProgress', (ev) => {
    addHype(6);
    if (ev.minigame) { workshopState = { ...(workshopState || {}), minigame: ev.minigame }; renderHud(); }
  });

  Live.on('workshop.minigameDone', (ev) => {
    if (workshopState?.minigame) workshopState.minigame.active = false;
    renderHud();
    playGentleChime([523.25, 659.25, 783.99], 0.13);
    spawnStickers(['🛠️', '🎉', '💚'], 10);
    K.scene3d?.fx3d?.({ fx3d: 'confetti', count: 160, colors: ['#34d399', '#fbbf24', '#38bdf8'] });
    showBanner(`🛠️ Cả xưởng hò dô ta cứu thành công ${ev.kitCode} (+${ev.bonus}đ chia đều ${ev.participantsCount} anh em)!`, '', '#34d399', 2100);
  });

  Live.on('workshop.minigameTimeout', () => {
    if (workshopState?.minigame) workshopState.minigame.active = false;
    renderHud();
  });

  Live.on('workshop.shiftStart', (ev) => {
    if (ev.shift) workshopState = { ...(workshopState || {}), shift: ev.shift };
    renderHud();
    playGentleChime([523.25, 659.25], 0.12);
    showBanner(`🔔 RENG RENG! Khai trương CA #${ev.shift?.number || 1} (${ev.shift?.kitCode || 'Kít mới'}) — cấm trốn việc!`, '', '#34d399', 2100);
  });

  Live.on('workshop.shiftEnd', (ev) => {
    workshopState = { ...(workshopState || {}), shift: ev.shift, shiftTop: ev.shiftTop, weeklyTop: ev.weeklyTop };
    renderHud();
    playGentleChime([659.25, 523.25, 392.0], 0.12);
  });

  Live.on('workshop.blackout', (ev) => {
    if (ev.blackout && workshopState) workshopState.blackout = ev.blackout;
    renderHud();
    showBlackout(ev);
  });

  Live.on('workshop.powerRestore', (ev) => {
    if (ev.blackout && workshopState) workshopState.blackout = ev.blackout;
    clearBlackout(true);
    renderHud();
  });
})();
