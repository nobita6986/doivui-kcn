// Workshop mode ("Xưởng Soi Kính Online"):
// - 40-minute work shifts + 10-minute breaks, per-shift & weekly leaderboards (atomic persistence)
// - Individual productivity (likes, x2 boost 60s from small gifts or 5m from pedal), 100/200/300 promotion tiers
// - "Cứu kít hàng" 60s mini-game triggered by chat keyword "cứu" and confirmed via button/pedal
// - 2-phase 5s gentle audio/visual warning before big gifts (no sudden flash/startle)
// - Latest gifter tracking, share badges, and per-user 5s TTS cooldown

import fs from 'node:fs';
import path from 'node:path';
import { plain } from './normalize.js';
import { spokenName } from './voice.js';

export const DEFAULT_RANKS = [
  { min: 0, id: 'worker', label: 'Công nhân', color: '#38bdf8' },
  { min: 500, id: 'leader', label: 'Tổ trưởng', color: '#34d399' },
  { min: 2000, id: 'manager', label: 'Quản lý', color: '#a78bfa' },
  { min: 5000, id: 'boss', label: 'Sếp', color: '#fbbf24' },
];

export const ROLES = {
  ceo: { id: 'ceo', label: 'Quản Lý Xưởng', icon: '👑', color: '#fbbf24' },
  leader: { id: 'leader', label: 'Leader Ca', icon: '🎖️', color: '#34d399' },
  qc: { id: 'qc', label: 'Trưởng Phòng QC', icon: '🔬', color: '#38bdf8' },
  tea: { id: 'tea', label: 'Thủ Quỹ Trà Sữa', icon: '🧋', color: '#f472b6' },
};

export const HEART_SKILLS = [
  { code: '1', id: 'blackout', cost: 50, icon: '⚡', label: 'Sập cầu dao (5s)', aliases: ['1', 'sap at', 'sap cau dao', 'sap dien', 'mat dien'] },
  { code: '2', id: 'evict', cost: 80, icon: '🪑', label: 'Đuổi khỏi bàn', aliases: ['2', 'duoi cho', 'da ghe', 'duoi ban'] },
  { code: '3', id: 'punish', cost: 120, icon: '⚠️', label: 'Phạt góc kiểm điểm', aliases: ['3', 'phat goc', 'phat dung goc'] },
  { code: '4', id: 'treat', cost: 150, icon: '🧋', label: 'Khao trà sữa xưởng', aliases: ['4', 'khao xuong', 'mua tra sua'] },
  { code: '5', id: 'party', cost: 200, icon: '🔥', label: 'Bật quẩy ×3 (20s)', aliases: ['5', 'bat quay', 'tang ca', 'quay xuong'] },
  { code: '6', id: 'disband', cost: 5000, icon: '💥', label: 'Giải tán xưởng', aliases: ['6', 'giai tan xuong', 'giai tan', 'dong cua xuong'] },
];

export const GIFT_HEART_TIERS = [
  { minCoins: 1, maxCoins: 4, heartsPerCoin: 50, pointsPerCoin: 100, tokens: 0, rankTarget: null, examples: '🌹 Hoa Hồng · 🍦 Kem · ☕ Cà Phê', label: 'Quà Nhỏ (1–4 xu)' },
  { minCoins: 5, maxCoins: 9, heartsPerCoin: 55, pointsPerCoin: 120, tokens: 0, rankTarget: null, examples: '👆 Bắn Tim · 🍩 Donut · 🧋 Trà Sữa', label: 'Quà Vừa (5–9 xu)' },
  { minCoins: 10, maxCoins: 29, heartsPerCoin: 60, pointsPerCoin: 0, tokens: 1, rankTarget: 'next', examples: '🧢 Mũ · 🎤 Mic · 🎀 Nơ', label: 'Quà Tăng Cấp (10–29 xu)' },
  { minCoins: 30, maxCoins: 99, heartsPerCoin: 70, pointsPerCoin: 0, tokens: 2, rankTarget: 'manager', examples: '💐 Bó Hoa · 🍰 Bánh Kem · 🕶️ Kính', label: 'Quà Quản Lý (30–99 xu)' },
  { minCoins: 100, maxCoins: 299, heartsPerCoin: 80, pointsPerCoin: 0, tokens: 3, rankTarget: 'boss', examples: '🧸 Gấu · 🎆 Pháo Hoa · 👑 Vương Miện', label: 'Quà Sếp (100–299 xu)' },
  { minCoins: 300, maxCoins: 999, heartsPerCoin: 90, pointsPerCoin: 3000, tokens: 5, rankTarget: 'boss', examples: '💎 Kim Cương · 🏎️ Siêu Xe · 🎸 Guitar', label: 'Quà Sếp VIP (300–999 xu)' },
  { minCoins: 1000, maxCoins: null, heartsPerCoin: 100, pointsPerCoin: 5000, tokens: 10, rankTarget: 'boss', examples: '🚀 Tên Lửa · 🏰 Lâu Đài · 🦁 Sư Tử', label: 'Quà Sếp Tổng (1.000+ xu)' },
];

export const FORTUNE_CARDS = [
  { id: 'vip-boss', title: 'Sếp Tổng Vi Hành', desc: 'Đi làm cho vui, tiền về đầy túi', bonus: 50, rarity: 'epic', emoji: '👑' },
  { id: 'eagle-eye', title: 'Đôi Mắt Đại Bàng', desc: 'Soi đâu trúng đó, 0 lỗi lọt lưới', bonus: 30, rarity: 'epic', emoji: '🦅' },
  { id: 'gold-hand', title: 'Bàn Tay Vàng QC', desc: 'Kít nào qua tay cũng bóng loáng', bonus: 25, rarity: 'rare', emoji: '✨' },
  { id: 'milk-tea', title: 'Trà Sữa Full Topping', desc: 'Trầm trồ năng lượng ngọt ngào cả ca', bonus: 20, rarity: 'rare', emoji: '🧋' },
  { id: 'overtime-fire', title: 'Tăng Ca Bùng Nổ', desc: 'Năng suất chạy nhanh hơn băng chuyền', bonus: 25, rarity: 'rare', emoji: '⚡' },
  { id: 'lucky-ic', title: 'Chip Vàng May Mắn', desc: 'Nhặt được linh kiện hiếm giữa khay', bonus: 15, rarity: 'common', emoji: '💎' },
  { id: 'clean-esd', title: 'Chuẩn Sạch ESD', desc: 'Chống tĩnh điện tuyệt đối, an toàn 100%', bonus: 12, rarity: 'common', emoji: '🛡️' },
  { id: 'chill-lofi', title: 'Nhạc Chill Bắt Nhịp', desc: 'Vừa nghe Lo-fi vừa soi cực mượt', bonus: 10, rarity: 'common', emoji: '🎧' },
  { id: 'coffee-shot', title: 'Cà Phê Sữa Đá', desc: 'Tỉnh táo vượt qua mọi kít khó', bonus: 10, rarity: 'common', emoji: '☕' },
  { id: 'sleepy-cute', title: 'Ngủ Gật Bị Bắt Gặp', desc: 'Thưởng 5đ an ủi vì quá dễ thương', bonus: 5, rarity: 'common', emoji: '😴' },
];

const MUSIC_TRACKS = [
  { id: 'lofi', name: '🎧 Lo-fi Soi Kính' },
  { id: 'chill', name: '☕ Chill Trà Sữa' },
  { id: 'upbeat', name: '⚡ Tăng Ca Sôi Động' },
];

export function getIsoWeekId(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function createWorkshop({
  config = {},
  weeklyFile,
  emit = () => {},
  speak = () => {},
  getPlayers = () => [],
  onChange = () => {},
  bigGiftCoins = 100,
} = {}) {
  const ranks = (Array.isArray(config.ranks) && config.ranks.length ? config.ranks : DEFAULT_RANKS)
    .slice()
    .sort((a, b) => a.min - b.min);
  const shiftDurationMs = Math.max(1, Number(config.shiftMinutes ?? 40)) * 60000;
  const breakDurationMs = Math.max(1, Number(config.breakMinutes ?? 10)) * 60000;
  const minigameDurationMs = Math.max(5, Number(config.minigameSeconds ?? 60)) * 1000;
  const minigameTarget = Math.max(1, Number(config.minigameTarget ?? 20));
  const warningMs = Math.max(0, Number(config.bigGiftWarningMs ?? 5000));
  const ttsCooldownMs = Math.max(0, Number(config.ttsUserCooldownMs ?? 5000));
  const smallGiftBoostMs = Math.max(1000, Number(config.smallGiftBoostMs ?? 60000));
  const pedalBoostMs = Math.max(1000, Number(config.pedalBoostMs ?? 300000));
  const blackoutLikesThreshold = Math.max(1, Number(config.blackoutLikesThreshold ?? 50));
  const blackoutDurationMs = Math.max(50, Number(config.blackoutDurationMs ?? 5000));
  const blackoutCooldownMs = Math.max(0, Number(config.blackoutCooldownMs ?? 3000));
  const appointmentDurationMs = Math.max(100, Number(config.appointmentDurationMs ?? ((config.appointmentDurationMinutes ?? 15) * 60000)));
  const autoPromoteCfg = config.autoPromote && typeof config.autoPromote === 'object' ? config.autoPromote : {};
  const autoPromoteEnabled = Boolean(autoPromoteCfg.enabled);
  const autoChatPoints = Math.max(0, Number(autoPromoteCfg.chatPoints ?? 5));
  const autoChatCooldownMs = Math.max(1000, Number(autoPromoteCfg.chatCooldownMs ?? 10000));
  const autoFollowPoints = Math.max(0, Number(autoPromoteCfg.followPoints ?? 25));
  const autoSharePoints = Math.max(0, Number(autoPromoteCfg.sharePoints ?? 30));
  const autoGiftCoinsMult = Math.max(0, Number(autoPromoteCfg.giftCoinsMultiplier ?? 5));
  const autoTenureIntervalMs = Math.max(5000, Number(autoPromoteCfg.tenureIntervalMs ?? 60000));
  const autoTenurePoints = Math.max(0, Number(autoPromoteCfg.tenurePoints ?? 10));
  const autoCrownCeo = autoPromoteCfg.autoCrownCeo !== false;
  const heartShopCfg = config.heartShop && typeof config.heartShop === 'object' ? config.heartShop : {};
  const heartShopEnabled = Boolean(heartShopCfg.enabled);
  const heartSkillCooldownMs = Math.max(0, Number(heartShopCfg.cooldownMs ?? 3000));
  const disbandHeartCost = Math.max(100, Number(heartShopCfg.disbandCost ?? 5000));
  const heartSkills = HEART_SKILLS.map((s) => (s.id === 'disband' ? { ...s, cost: disbandHeartCost } : s));
  const kpiKitsTarget = Math.max(0, Number(config.kpiKitsTarget ?? 0));
  const kpiAutoCooldownMs = Math.max(0, Number(config.kpiAutoCooldownMs ?? 60000));
  const payrollBonus = Math.max(1, Number(config.payrollBonus ?? 15));
  const payrollHearts = Math.max(0, Number(config.payrollHearts ?? 0));
  const giftFastTrackEnabled = Boolean(config.giftFastTrack?.enabled);

  const now0 = Date.now();
  const shift = {
    number: 1,
    phase: 'working', // 'working' | 'summary' | 'break'
    kitCode: config.initialKitCode || 'Kít #12',
    startedAt: now0,
    endsAt: now0 + shiftDurationMs,
    productivity: {}, // playerId -> shift points
    lastSummaryTop: [],
  };

  const minigame = {
    active: false,
    kitCode: shift.kitCode,
    progress: 0,
    target: minigameTarget,
    startedAt: 0,
    endsAt: 0,
    participants: new Set(),
    goalReached: false,
  };

  const blackout = {
    active: false,
    likesProgress: 0,
    threshold: blackoutLikesThreshold,
    durationMs: blackoutDurationMs,
    startedAt: 0,
    endsAt: 0,
    count: 0,
    cooldownUntil: 0,
    byUser: null,
  };

  let latestGifter = null;
  let kitsCompleted = 0;
  let lastKitProd = 0;
  let kpiAwardsCount = 0;
  let lastAutoKpiAt = 0;
  const ttsUserAt = new Map();
  const gachaUserAt = new Map();
  const socialCooldownAt = new Map();
  const chatActivityAt = new Map();
  const strikeChants = new Map();
  const heartMenuAt = new Map();
  let lastTenureTickAt = now0;
  const VALID_LAYOUTS = new Set(['assembly', 'desks', 'cleanroom']);
  let joinAnnouncementMode = config.joinAnnouncementMode === 'voice' ? 'voice' : 'text';
  let layoutMode = VALID_LAYOUTS.has(config.layoutMode) ? config.layoutMode : 'assembly';
  const pendingTimers = new Set();
  const music = {
    playing: config.musicAutoPlay !== false,
    mode: 'lofi',
    volume: 55,
    trackIndex: 0,
    tracks: MUSIC_TRACKS,
    lastSwitchAt: 0,
  };
  let weekly = loadWeekly();
  if (weekly.settings?.joinAnnouncementMode === 'text' || weekly.settings?.joinAnnouncementMode === 'voice') {
    joinAnnouncementMode = weekly.settings.joinAnnouncementMode;
  }
  if (VALID_LAYOUTS.has(weekly.settings?.layoutMode)) {
    layoutMode = weekly.settings.layoutMode;
  }
  let saveTimer = null;

  function loadWeekly() {
    const weekId = getIsoWeekId();
    try {
      const raw = JSON.parse(fs.readFileSync(weeklyFile, 'utf8'));
      if (raw && raw.weekId === weekId && raw.workers) {
        return { weekId, workers: raw.workers, appointments: raw.appointments || {}, settings: raw.settings || {} };
      }
    } catch { /* no weekly file yet or new week */ }
    return { weekId, workers: {}, appointments: {}, settings: {} };
  }

  function ensureCurrentWeek() {
    const weekId = getIsoWeekId();
    if (weekly.weekId !== weekId) weekly = { weekId, workers: {}, appointments: {}, settings: weekly.settings || {} };
  }

  function saveWeekly(immediate = false) {
    if (!weeklyFile) return;
    if (immediate) {
      clearTimeout(saveTimer);
      saveTimer = null;
      fs.mkdirSync(path.dirname(weeklyFile), { recursive: true });
      fs.writeFileSync(weeklyFile + '.tmp', JSON.stringify(weekly, null, 2));
      fs.renameSync(weeklyFile + '.tmp', weeklyFile);
      return;
    }
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      fs.mkdirSync(path.dirname(weeklyFile), { recursive: true });
      fs.writeFile(weeklyFile + '.tmp', JSON.stringify(weekly), (err) => {
        if (!err) fs.rename(weeklyFile + '.tmp', weeklyFile, () => {});
      });
    }, 1000);
  }

  function rankFor(productivity) {
    let picked = ranks[0];
    for (const r of ranks) if (productivity >= r.min) picked = r;
    return picked;
  }

  function canSpeakUser(userId, now = Date.now()) {
    if (!userId || !ttsCooldownMs) return true;
    const prev = ttsUserAt.get(userId) || 0;
    if (now - prev < ttsCooldownMs) return false;
    ttsUserAt.set(userId, now);
    if (ttsUserAt.size > 2000) ttsUserAt.delete(ttsUserAt.keys().next().value);
    return true;
  }

  function syncPlayerFromWeekly(player) {
    ensureCurrentWeek();
    const saved = weekly.workers[player.id];
    if (saved) {
      player.productivity = Math.max(player.productivity || 0, saved.productivity || 0);
      player.shareCount = Math.max(player.shareCount || 0, saved.shareCount || 0);
      player.hearts = Math.max(player.hearts || 0, saved.hearts || 0);
      player.contractSigned = Boolean(player.contractSigned || saved.contractSigned);
      player.salaryLevel = Math.max(player.salaryLevel || 1, saved.salaryLevel || 1);
      player.fastPunishTokens = Math.max(player.fastPunishTokens || 0, saved.fastPunishTokens || 0);
      if (saved.boostUntil && saved.boostUntil > Date.now()) {
        player.boostUntil = Math.max(player.boostUntil || 0, saved.boostUntil);
      }
    } else {
      player.productivity = player.productivity || 0;
      player.shareCount = player.shareCount || 0;
      player.hearts = player.hearts || 0;
      player.contractSigned = Boolean(player.contractSigned);
      player.salaryLevel = player.salaryLevel || 1;
      player.fastPunishTokens = player.fastPunishTokens || 0;
    }
    const r = rankFor(player.productivity);
    player.rankTier = r.id;
    player.rankLabel = r.label;
    player.rankColor = r.color;
    upsertWeeklyWorker(player);
  }

  function upsertWeeklyWorker(player) {
    ensureCurrentWeek();
    const r = rankFor(player.productivity || 0);
    weekly.workers[player.id] = {
      id: player.id,
      name: player.name,
      avatar: player.avatar || '',
      productivity: player.productivity || 0,
      hearts: player.hearts || 0,
      coins: Math.max(player.coins || 0, weekly.workers[player.id]?.coins || 0),
      shares: player.shareCount || 0,
      contractSigned: Boolean(player.contractSigned),
      salaryLevel: player.salaryLevel || 1,
      fastPunishTokens: player.fastPunishTokens || 0,
      boostUntil: player.boostUntil || 0,
      rankTier: r.id,
      rankLabel: r.label,
      rankColor: r.color,
      updatedAt: Date.now(),
    };
    saveWeekly();
  }

  function blackoutView(now = Date.now()) {
    const active = blackout.active && blackout.endsAt > now;
    return {
      active,
      likesProgress: blackout.likesProgress,
      threshold: blackout.threshold,
      durationMs: blackout.durationMs,
      remainingMs: active ? Math.max(0, blackout.endsAt - now) : 0,
      endsAt: active ? blackout.endsAt : 0,
      count: blackout.count,
      byUser: blackout.byUser,
    };
  }

  function restoreBlackout(now = Date.now()) {
    if (!blackout.active) return false;
    blackout.active = false;
    blackout.endsAt = 0;
    blackout.cooldownUntil = now + blackoutCooldownMs;
    emit({
      kind: 'workshop.powerRestore',
      at: now,
      count: blackout.count,
      blackout: blackoutView(now),
    });
    onChange();
    return true;
  }

  function triggerBlackout({ byUser = null, reason = 'likes', durationMs = blackout.durationMs } = {}, now = Date.now()) {
    if (blackout.active && blackout.endsAt > now) {
      return { ok: false, active: true, blackout: blackoutView(now) };
    }
    const dur = Math.max(50, Number(durationMs) || blackout.durationMs);
    blackout.active = true;
    blackout.startedAt = now;
    blackout.endsAt = now + dur;
    blackout.count += 1;
    blackout.likesProgress = 0;
    blackout.byUser = byUser ? userSnapshot(byUser) : null;
    const snap = blackoutView(now);
    emit({
      kind: 'workshop.blackout',
      at: now,
      reason,
      durationMs: dur,
      count: blackout.count,
      byUser: blackout.byUser,
      blackout: snap,
    });
    const sec = Math.max(1, Math.round(dur / 1000));
    const line = byUser
      ? `Úi giời! ${spokenName(byUser.name, 'Cả xưởng')} thả tim quá tải làm sập cầu dao điện ${sec} giây rồi!`
      : `Cảnh báo! Sập cầu dao điện toàn xưởng trong ${sec} giây!`;
    speak(line, { about: 'goal', priority: true });
    const timer = setTimeout(() => {
      pendingTimers.delete(timer);
      restoreBlackout(Date.now());
    }, dur);
    timer.unref?.();
    pendingTimers.add(timer);
    onChange();
    return { ok: true, blackout: snap };
  }

  function setSettings(patch = {}, now = Date.now()) {
    if (!weekly.settings) weekly.settings = {};
    if (patch.joinAnnouncementMode === 'text' || patch.joinAnnouncementMode === 'voice') {
      joinAnnouncementMode = patch.joinAnnouncementMode;
      weekly.settings.joinAnnouncementMode = joinAnnouncementMode;
    }
    if (VALID_LAYOUTS.has(patch.layoutMode)) {
      layoutMode = patch.layoutMode;
      weekly.settings.layoutMode = layoutMode;
    }
    saveWeekly();
    emit({ kind: 'workshop.settings', at: now, joinAnnouncementMode, layoutMode });
    onChange();
    return { ok: true, joinAnnouncementMode, layoutMode };
  }

  function setJoinAnnouncementMode(mode = 'text', now = Date.now()) {
    return setSettings({ joinAnnouncementMode: mode === 'voice' ? 'voice' : 'text' }, now);
  }

  function shouldSpeakJoin(userId, now = Date.now()) {
    if (joinAnnouncementMode !== 'voice') return false;
    return canSpeakUser(userId, now);
  }

  function triggerKpiAward({ reason = 'admin' } = {}, now = Date.now()) {
    kpiAwardsCount += 1;
    const active = getPlayers().filter((p) => p && !p.leaving);
    const activeMap = new Map(active.map((p) => [p.id, p]));
    let mvps = shiftLeaderboard(3);
    if (!mvps.length && active.length) {
      mvps = active
        .slice()
        .sort((a, b) => (b.productivity || 0) - (a.productivity || 0))
        .slice(0, 3)
        .map((p) => userSnapshot(p));
    }
    const mvpIds = new Set(mvps.map((m) => m.id));
    const mvpBonus = 80;
    const teamBonus = 20;
    for (const p of active) {
      const pts = mvpIds.has(p.id) ? mvpBonus : teamBonus;
      addProductivity(p, pts, now, { countBlackout: false, skipKpiCheck: true });
    }
    const mvpSnaps = mvps.map((m) => {
      const p = activeMap.get(m.id);
      return p ? userSnapshot(p) : m;
    });
    emit({
      kind: 'workshop.kpiAward',
      at: now,
      level: kpiAwardsCount,
      kitsCompleted,
      target: kpiKitsTarget || 10,
      mvps: mvpSnaps,
      mvpBonus,
      teamBonus,
      reason,
    });
    onChange();
    return { ok: true, level: kpiAwardsCount, kitsCompleted, mvps: mvpSnaps, mvpBonus, teamBonus };
  }

  function addProductivity(player, rawLikes = 1, now = Date.now(), { countBlackout = true, skipKpiCheck = false } = {}) {
    const prevTier = player.rankTier || rankFor(player.productivity || 0).id;
    const boosted = (player.boostUntil || 0) > now;
    const mult = boosted ? 2 : 1;
    const raw = Math.max(1, Math.floor(Number(rawLikes) || 1));
    const delta = raw * mult;

    player.productivity = (player.productivity || 0) + delta;
    shift.productivity[player.id] = (shift.productivity[player.id] || 0) + delta;

    // Kiểm tra hoàn thành Kít QC Pass mỗi +50 năng suất ca
    const shiftTotalProd = Object.values(shift.productivity).reduce((a, b) => a + b, 0);
    const prevKitBucket = Math.floor(lastKitProd / 50);
    const nextKitBucket = Math.floor(shiftTotalProd / 50);
    lastKitProd = shiftTotalProd;
    let kpiCrossed = false;
    if (nextKitBucket > prevKitBucket) {
      for (let b = prevKitBucket + 1; b <= nextKitBucket; b++) {
        kitsCompleted += 1;
        emit({ kind: 'workshop.kitPass', at: now, kitsCompleted, byUser: userSnapshot(player) });
        if (!skipKpiCheck && kpiKitsTarget > 0 && kitsCompleted > 0 && kitsCompleted % kpiKitsTarget === 0) {
          kpiCrossed = true;
        }
      }
    }

    let blackoutTriggered = false;
    if (countBlackout) {
      if (heartShopEnabled) {
        const prevHearts = player.hearts || 0;
        const nextHearts = prevHearts + raw;
        player.hearts = nextHearts;
        const crossed = heartSkills.some((s) => prevHearts < s.cost && nextHearts >= s.cost);
        if (crossed && now - (heartMenuAt.get(player.id) || 0) >= 15000) {
          heartMenuAt.set(player.id, now);
          if (heartMenuAt.size > 1500) heartMenuAt.delete(heartMenuAt.keys().next().value);
          emit({
            kind: 'workshop.heartMenu',
            at: now,
            explicit: false,
            user: userSnapshot(player),
            hearts: nextHearts,
            unlocked: heartSkills.filter((s) => nextHearts >= s.cost),
            skills: heartSkills,
            giftTiers: GIFT_HEART_TIERS,
          });
        }
      } else if (!blackout.active && now >= blackout.cooldownUntil) {
        blackout.likesProgress += raw;
        if (blackout.likesProgress >= blackout.threshold) {
          blackoutTriggered = triggerBlackout({ byUser: player, reason: 'likes' }, now).ok;
        }
      }
    }

    const r = rankFor(player.productivity);
    player.rankTier = r.id;
    player.rankLabel = r.label;
    player.rankColor = r.color;
    upsertWeeklyWorker(player);

    const promoted = r.id !== prevTier && r.min > 0;
    if (promoted) {
      const user = userSnapshot(player);
      emit({
        kind: 'workshop.promote',
        at: now,
        user,
        rankTier: r.id,
        rankLabel: r.label,
        rankColor: r.color,
        productivity: player.productivity,
      });
      speak(`Chúc mừng ${spokenName(player.name, 'công nhân')} lên chức ${r.label}!`, {
        for: player.id,
        about: 'title',
        priority: true,
      });
      if (autoPromoteEnabled && autoCrownCeo && r.id === 'boss' && !weekly.appointments?.ceo) {
        appointWorker({ userId: player.id, roleId: 'ceo', now });
      }
    }
    if (kpiCrossed && (kpiAutoCooldownMs === 0 || now - lastAutoKpiAt >= kpiAutoCooldownMs)) {
      lastAutoKpiAt = now;
      triggerKpiAward({ reason: 'auto' }, now);
    }
    return { delta, boosted, promoted, rank: r, blackoutTriggered };
  }

  function recordChatActivity(player, now = Date.now()) {
    if (!autoPromoteEnabled || !player?.id || autoChatPoints <= 0) return null;
    const prev = chatActivityAt.get(player.id) || 0;
    if (now - prev < autoChatCooldownMs) return null;
    chatActivityAt.set(player.id, now);
    if (chatActivityAt.size > 2000) chatActivityAt.delete(chatActivityAt.keys().next().value);
    return addProductivity(player, autoChatPoints, now, { countBlackout: false });
  }

  function recordFollow(player, now = Date.now()) {
    if (!player?.id) return null;
    const firstTime = !player.contractSigned;
    player.contractSigned = true;
    player.contractSignedAt = player.contractSignedAt || now;
    const heartsBonus = heartShopEnabled && firstTime ? 30 : 0;
    if (heartsBonus > 0) player.hearts = (player.hearts || 0) + heartsBonus;
    upsertWeeklyWorker(player);
    const res = autoPromoteEnabled && autoFollowPoints > 0
      ? addProductivity(player, autoFollowPoints, now, { countBlackout: false })
      : null;
    emit({
      kind: 'workshop.contractSigned',
      at: now,
      user: userSnapshot(player),
      firstTime,
      bonus: autoPromoteEnabled ? autoFollowPoints : 0,
      heartsBonus,
    });
    onChange();
    return res;
  }

  function recordShare(player, now = Date.now()) {
    player.shareCount = (player.shareCount || 0) + 1;
    upsertWeeklyWorker(player);
    emit({
      kind: 'workshop.shareBadge',
      at: now,
      user: userSnapshot(player),
      shareCount: player.shareCount,
    });
    if (autoPromoteEnabled && autoSharePoints > 0) {
      addProductivity(player, autoSharePoints, now, { countBlackout: false });
    }
  }

  function startMinigame(now = Date.now()) {
    minigame.active = true;
    minigame.kitCode = shift.kitCode;
    minigame.progress = 0;
    minigame.target = minigameTarget;
    minigame.startedAt = now;
    minigame.endsAt = now + minigameDurationMs;
    minigame.participants.clear();
    minigame.goalReached = false;
    emit({
      kind: 'workshop.minigameStart',
      at: now,
      minigame: minigameView(now),
    });
    speak(`Cảnh báo lỗi trên ${minigame.kitCode}! Cả xưởng bình luận chữ cứu trong 60 giây!`, {
      about: 'goal',
      priority: true,
    });
    onChange();
    return minigameView(now);
  }

  function addRescue(player, text, now = Date.now()) {
    if (!minigame.active || now > minigame.endsAt) return false;
    const normalized = plain(text);
    if (!/\bcuu\b/.test(normalized) && !normalized.includes('cuu kit')) return false;
    if (minigame.participants.has(player.id)) return false;

    minigame.participants.add(player.id);
    minigame.progress += 1;
    if (minigame.progress >= minigame.target) minigame.goalReached = true;

    emit({
      kind: 'workshop.minigameProgress',
      at: now,
      user: userSnapshot(player),
      minigame: minigameView(now),
    });
    onChange();
    return true;
  }

  function confirmMinigame(now = Date.now()) {
    if (!minigame.active) {
      const started = startMinigame(now);
      return { action: 'started', minigame: started };
    }
    minigame.active = false;
    const count = minigame.participants.size;
    const bonus = 25;
    const activePlayers = new Map(getPlayers().map((p) => [p.id, p]));
    for (const id of minigame.participants) {
      const p = activePlayers.get(id);
      if (p) addProductivity(p, bonus, now, { countBlackout: false });
    }
    const result = {
      kitCode: minigame.kitCode,
      progress: minigame.progress,
      target: minigame.target,
      participantsCount: count,
      bonus,
    };
    kitsCompleted += 1;
    emit({ kind: 'workshop.kitPass', at: now, kitsCompleted });
    emit({ kind: 'workshop.minigameDone', at: now, ...result });
    speak(`Đã cứu thành công ${minigame.kitCode}, thưởng năng suất cho ${count} công nhân!`, {
      about: 'goal',
      priority: true,
    });
    onChange();
    return { action: 'confirmed', ...result };
  }

  function handleGift(player, giftInfo, now = Date.now()) {
    latestGifter = {
      id: player.id,
      name: player.name,
      uniqueId: player.uniqueId,
      avatar: player.avatar || '',
      giftName: giftInfo.giftName || 'quà',
      coins: giftInfo.total || 1,
      at: now,
    };

    const giftCoins = Math.max(0, Number(giftInfo.total || 0));
    if (giftFastTrackEnabled && giftCoins > 0) {
      const curProd = player.productivity || 0;
      const tier = [...GIFT_HEART_TIERS].reverse().find((t) => giftCoins >= t.minCoins) || GIFT_HEART_TIERS[0];
      const heartsBonus = Math.round(giftCoins * tier.heartsPerCoin);
      const tokensBonus = tier.tokens || 0;
      const fmtVi = (n) => Number(n || 0).toLocaleString('vi-VN');
      const tokenTxt = tokensBonus > 0 ? ` +${tokensBonus} Phạt nhanh` : '';
      let pts = 0;
      let rankTag = '';

      if (tier.rankTarget === 'boss') {
        const bossMin = ranks[ranks.length - 1]?.min ?? 1500;
        const floorPts = tier.pointsPerCoin || 300;
        pts = Math.max(floorPts, bossMin - curProd);
        rankTag = giftCoins >= 1000 ? 'Sếp Tổng ' : giftCoins >= 300 ? 'Sếp VIP ' : 'Lên SẾP ';
      } else if (tier.rankTarget === 'manager') {
        const mgrMin = ranks[Math.max(0, ranks.length - 2)]?.min ?? 800;
        pts = Math.max(300, mgrMin - curProd);
        rankTag = 'Lên Quản lý ';
      } else if (tier.rankTarget === 'next') {
        const nextRank = ranks.find((r) => r.min > curProd);
        pts = nextRank ? Math.max(300, nextRank.min - curProd) : 300;
        rankTag = `${nextRank ? `Lên ${nextRank.label}` : '+300đ'} `;
      } else {
        pts = Math.max(100, Math.round(giftCoins * tier.pointsPerCoin));
        rankTag = `+${fmtVi(pts)}đ · `;
      }
      const tierText = `${rankTag}+${fmtVi(heartsBonus)}❤️${tokenTxt}`;

      player.hearts = (player.hearts || 0) + heartsBonus;
      if (tokensBonus > 0) player.fastPunishTokens = (player.fastPunishTokens || 0) + tokensBonus;
      addProductivity(player, pts, now, { countBlackout: false });
      upsertWeeklyWorker(player);
      emit({
        kind: 'workshop.giftFastTrack',
        at: now,
        user: userSnapshot(player),
        coins: giftCoins,
        giftName: latestGifter.giftName,
        tierText,
        heartsBonus,
        tokensBonus,
        fastPunishTokens: player.fastPunishTokens || 0,
      });
    } else if (autoPromoteEnabled && autoGiftCoinsMult > 0 && giftCoins > 0) {
      const giftPts = Math.min(300, Math.max(1, Math.round(giftCoins * autoGiftCoinsMult)));
      addProductivity(player, giftPts, now, { countBlackout: false });
    }

    const isBig = (giftInfo.total || 0) >= bigGiftCoins;
    if (!isBig) {
      player.boostUntil = Math.max(player.boostUntil || 0, now) + smallGiftBoostMs;
      if (player.boostUntil - now > smallGiftBoostMs) player.boostUntil = now + smallGiftBoostMs;
      upsertWeeklyWorker(player);
      emit({
        kind: 'workshop.boost',
        at: now,
        user: userSnapshot(player),
        durationMs: smallGiftBoostMs,
        source: 'gift',
      });
      return { big: false };
    }

    // Big gift: 2-phase gentle 5-second warning before workshop-wide celebration (no sudden flash/startle)
    const user = userSnapshot(player);
    emit({
      kind: 'workshop.bigGiftWarning',
      at: now,
      user,
      giftName: latestGifter.giftName,
      coins: latestGifter.coins,
      countdownMs: warningMs,
    });
    speak(`5 giây nữa cả xưởng nghỉ giải lao nhờ ${spokenName(player.name, 'bạn')}!`, {
      for: player.id,
      about: 'gift',
      priority: true,
      urgent: true,
    });

    const fireCelebrate = () => {
      emit({
        kind: 'workshop.bigGiftCelebrate',
        at: Date.now(),
        user,
        giftName: latestGifter.giftName,
        coins: latestGifter.coins,
      });
      onChange();
    };

    if (warningMs === 0) {
      fireCelebrate();
    } else {
      const timer = setTimeout(() => {
        pendingTimers.delete(timer);
        fireCelebrate();
      }, warningMs);
      timer.unref?.();
      pendingTimers.add(timer);
    }
    return { big: true, warningMs };
  }

  function thankLatestGifter(now = Date.now()) {
    if (!latestGifter) {
      speak('Hiện chưa có quà tặng nào trong ca này.', { about: 'gift', priority: true });
      return { ok: false, gifter: null };
    }
    const line = `Cảm ơn ${spokenName(latestGifter.name, 'bạn')} đã tặng ${latestGifter.giftName} cho xưởng soi kính!`;
    speak(line, { for: latestGifter.id, about: 'gift', priority: true });
    emit({ kind: 'workshop.thankLatest', at: now, gifter: latestGifter });
    return { ok: true, gifter: latestGifter };
  }

  function boostRandomWorker(now = Date.now()) {
    const candidates = getPlayers().filter((p) => p && !p.leaving);
    if (!candidates.length) {
      speak('Xưởng hiện chưa có công nhân nào để tặng tăng tốc.', { about: 'gift', priority: true });
      return { ok: false, user: null };
    }
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    picked.boostUntil = now + pedalBoostMs;
    upsertWeeklyWorker(picked);
    const user = userSnapshot(picked);
    emit({
      kind: 'workshop.boost',
      at: now,
      user,
      durationMs: pedalBoostMs,
      source: 'pedal',
    });
    speak(`Quản lý xưởng tặng 5 phút năng suất nhân đôi cho ${spokenName(picked.name, 'công nhân')}!`, {
      for: picked.id,
      about: 'gift',
      priority: true,
    });
    onChange();
    return { ok: true, user, durationMs: pedalBoostMs };
  }

  function toggleShift(now = Date.now()) {
    if (shift.phase === 'working') {
      shift.phase = 'summary';
      shift.startedAt = now;
      shift.endsAt = now + breakDurationMs;
      shift.lastSummaryTop = shiftLeaderboard(5);
      minigame.active = false;
      emit({
        kind: 'workshop.shiftEnd',
        at: now,
        shift: shiftView(now),
        shiftTop: shift.lastSummaryTop,
        weeklyTop: weeklyLeaderboard(5),
      });
      speak(`Kết thúc ca làm việc số ${shift.number}. Mời cả xưởng nghỉ giải lao 10 phút và xem bảng xếp hạng.`, {
        about: 'goal',
        priority: true,
      });
    } else {
      shift.number += 1;
      shift.phase = 'working';
      shift.kitCode = `Kít #${11 + shift.number}`;
      shift.startedAt = now;
      shift.endsAt = now + shiftDurationMs;
      shift.productivity = {};
      shift.lastSummaryTop = [];
      emit({
        kind: 'workshop.shiftStart',
        at: now,
        shift: shiftView(now),
      });
      speak(`Mở ca làm việc số ${shift.number}, lô hàng ${shift.kitCode}!`, {
        about: 'goal',
        priority: true,
        urgent: true,
      });
    }
    onChange();
    return shiftView(now);
  }

  function tick(now = Date.now()) {
    let changed = false;
    if (shift.phase === 'working' && now >= shift.endsAt) {
      shift.phase = 'break';
      shift.startedAt = now;
      shift.endsAt = now + breakDurationMs;
      shift.lastSummaryTop = shiftLeaderboard(5);
      minigame.active = false;
      emit({
        kind: 'workshop.shiftEnd',
        at: now,
        shift: shiftView(now),
        shiftTop: shift.lastSummaryTop,
        weeklyTop: weeklyLeaderboard(5),
      });
      speak(`Đã hết 40 phút ca ${shift.number}. Quản lý xưởng hãy rời mắt khỏi kính để nghỉ giải lao 10 phút.`, {
        about: 'goal',
        priority: true,
        urgent: true,
      });
      changed = true;
    }
    if (minigame.active && now > minigame.endsAt) {
      minigame.active = false;
      emit({ kind: 'workshop.minigameTimeout', at: now, kitCode: minigame.kitCode, progress: minigame.progress, target: minigame.target });
      changed = true;
    }
    if (blackout.active && now >= blackout.endsAt) {
      restoreBlackout(now);
    }
    if (pruneExpiredAppointments(now, { silent: false })) {
      changed = true;
    }
    if (autoPromoteEnabled && shift.phase === 'working' && autoTenurePoints > 0 && now - lastTenureTickAt >= autoTenureIntervalMs) {
      lastTenureTickAt = now;
      for (const p of getPlayers()) {
        if (p && !p.leaving && (p.punishedUntil || 0) <= now) {
          addProductivity(p, autoTenurePoints, now, { countBlackout: false });
        }
      }
      changed = true;
    }
    if (changed) onChange();
  }

  function userSnapshot(p) {
    const r = rankFor(p.productivity || 0);
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar || '',
      productivity: p.productivity || 0,
      hearts: p.hearts || 0,
      boostUntil: p.boostUntil || 0,
      rankTier: r.id,
      rankLabel: r.label,
      rankColor: r.color,
      shareCount: p.shareCount || 0,
      contractSigned: Boolean(p.contractSigned),
      salaryLevel: p.salaryLevel || 1,
      fastPunishTokens: p.fastPunishTokens || 0,
    };
  }

  function shiftLeaderboard(limit = 5) {
    ensureCurrentWeek();
    return Object.entries(shift.productivity)
      .map(([id, pts]) => {
        const w = weekly.workers[id];
        return {
          id,
          name: w?.name || id,
          avatar: w?.avatar || '',
          productivity: pts,
          rankTier: w?.rankTier || 'worker',
          rankLabel: w?.rankLabel || 'Công nhân',
          rankColor: w?.rankColor || '#38bdf8',
          shares: w?.shares || 0,
        };
      })
      .sort((a, b) => b.productivity - a.productivity)
      .slice(0, limit);
  }

  function weeklyLeaderboard(limit = 8) {
    ensureCurrentWeek();
    return Object.values(weekly.workers)
      .sort((a, b) => b.productivity - a.productivity)
      .slice(0, limit);
  }

  function bossRoomList(limit = 10) {
    ensureCurrentWeek();
    return Object.values(weekly.workers)
      .filter((w) => w.rankTier === 'boss' || w.rankTier === 'manager')
      .sort((a, b) => b.productivity - a.productivity)
      .slice(0, limit);
  }

  const shiftView = (now = Date.now()) => ({
    number: shift.number,
    phase: shift.phase,
    kitCode: shift.kitCode,
    startedAt: shift.startedAt,
    endsAt: shift.endsAt,
    remainingMs: Math.max(0, shift.endsAt - now),
  });

  const minigameView = (now = Date.now()) => ({
    active: minigame.active,
    kitCode: minigame.kitCode,
    progress: minigame.progress,
    target: minigame.target,
    startedAt: minigame.startedAt,
    endsAt: minigame.endsAt,
    remainingMs: minigame.active ? Math.max(0, minigame.endsAt - now) : 0,
    participantsCount: minigame.participants.size,
    goalReached: minigame.goalReached,
  });

  function pruneExpiredAppointments(now = Date.now(), { silent = false } = {}) {
    if (!weekly.appointments) return false;
    let changed = false;
    for (const roleId of ['ceo', 'leader', 'qc', 'tea']) {
      const entry = weekly.appointments[roleId];
      if (!entry) continue;
      if (entry.expiresAt && entry.expiresAt <= now) {
        delete weekly.appointments[roleId];
        changed = true;
        if (!silent) {
          const roleLabel = ROLES[roleId]?.label || entry.roleLabel || roleId;
          emit({ kind: 'workshop.appointExpired', at: now, roleId, appointment: { ...entry, roleLabel } });
          speak(`Hết nhiệm kỳ ${roleLabel} của ${spokenName(entry.name, 'bạn')}! Ghế đã mở trống.`, {
            for: entry.id,
            about: 'title',
          });
        }
      }
    }
    if (changed) {
      saveWeekly();
      if (!silent) onChange();
    }
    return changed;
  }

  function getAppointments(now = Date.now()) {
    ensureCurrentWeek();
    pruneExpiredAppointments(now, { silent: true });
    const out = {};
    for (const roleId of ['ceo', 'leader', 'qc', 'tea']) {
      const entry = weekly.appointments?.[roleId];
      if (!entry) { out[roleId] = null; continue; }
      out[roleId] = {
        ...entry,
        roleLabel: ROLES[roleId].label,
        remainingMs: entry.expiresAt ? Math.max(0, entry.expiresAt - now) : 0,
      };
    }
    return out;
  }

  function listWorkers(limit = 40) {
    ensureCurrentWeek();
    const activeMap = new Map(getPlayers().filter((p) => p && !p.leaving).map((p) => [p.id, p]));
    const merged = new Map();
    for (const p of activeMap.values()) {
      merged.set(p.id, { ...userSnapshot(p), active: true });
    }
    for (const w of Object.values(weekly.workers || {})) {
      if (!merged.has(w.id)) {
        merged.set(w.id, {
          id: w.id,
          name: w.name,
          avatar: w.avatar || '',
          productivity: w.productivity || 0,
          rankTier: w.rankTier || 'worker',
          rankLabel: w.rankLabel || 'Công nhân',
          rankColor: w.rankColor || '#38bdf8',
          shareCount: w.shares || 0,
          active: false,
        });
      }
    }
    return [...merged.values()]
      .sort((a, b) => Number(b.active) - Number(a.active) || b.productivity - a.productivity)
      .slice(0, limit);
  }

  function appointWorker({ userId = '', roleId = 'leader', random = false, durationMs, durationMinutes, now = Date.now() } = {}) {
    ensureCurrentWeek();
    pruneExpiredAppointments(now, { silent: true });
    const role = ROLES[roleId] || ROLES.leader;
    const activePlayers = getPlayers().filter((p) => p && !p.leaving);
    let target = null;

    if (!random && userId) {
      target = activePlayers.find((p) => p.id === userId) || weekly.workers[userId] || null;
    }
    if (!target) {
      const pool = activePlayers.length ? activePlayers : Object.values(weekly.workers || {});
      if (!pool.length) return { ok: false, error: 'Chưa có công nhân nào trong xưởng để bổ nhiệm' };
      target = pool[Math.floor(Math.random() * pool.length)];
    }

    // Cộng thưởng +20 năng suất nhận chức
    const livePlayer = activePlayers.find((p) => p.id === target.id);
    if (livePlayer) {
      addProductivity(livePlayer, 20, now, { countBlackout: false });
    } else if (weekly.workers[target.id]) {
      weekly.workers[target.id].productivity = (weekly.workers[target.id].productivity || 0) + 20;
    }

    const durMs = durationMs
      ? Math.max(100, Number(durationMs))
      : durationMinutes
        ? Math.max(60000, Number(durationMinutes) * 60000)
        : appointmentDurationMs;

    if (!weekly.appointments) weekly.appointments = {};
    // Mỗi người chỉ giữ 1 chức, và mỗi chức vụ (đặc biệt là Quản Lý Xưởng) tại 1 thời điểm chỉ có duy nhất 1 người
    for (const k of ['ceo', 'leader', 'qc', 'tea']) {
      if (weekly.appointments[k]?.id === target.id) delete weekly.appointments[k];
    }

    const entry = {
      id: target.id,
      name: target.name,
      avatar: target.avatar || '',
      roleId: role.id,
      roleLabel: role.label,
      icon: role.icon,
      color: role.color,
      appointedAt: now,
      expiresAt: now + durMs,
      durationMs: durMs,
      remainingMs: durMs,
    };
    weekly.appointments[role.id] = entry;
    saveWeekly();

    const userSnap = livePlayer ? userSnapshot(livePlayer) : {
      id: target.id,
      name: target.name,
      avatar: target.avatar || '',
      productivity: target.productivity || 20,
      rankTier: target.rankTier || 'worker',
      rankLabel: target.rankLabel || 'Công nhân',
      rankColor: target.rankColor || '#38bdf8',
    };
    const mins = Math.max(1, Math.round(durMs / 60000));
    emit({ kind: 'workshop.appoint', at: now, user: userSnap, role, appointment: entry });
    speak(`Quyết định bổ nhiệm! Chúc mừng ${spokenName(target.name, 'công nhân')} nhận chức ${role.label} trong ${mins} phút!`, {
      for: target.id,
      about: 'title',
      priority: true,
    });
    onChange();
    return { ok: true, appointment: entry, appointments: getAppointments(now) };
  }

  function controlMusic({ action = 'toggle', mode, volume, byUser = null, now = Date.now() } = {}) {
    if (byUser && now - music.lastSwitchAt < 20000) {
      return { ok: false, cooldown: true, music: musicView() };
    }
    if (action === 'toggle') music.playing = !music.playing;
    else if (action === 'play') music.playing = true;
    else if (action === 'pause') music.playing = false;
    else if (action === 'next') {
      music.playing = true;
      music.trackIndex = (music.trackIndex + 1) % music.tracks.length;
      music.mode = music.tracks[music.trackIndex].id;
    } else if (action === 'mode' && mode) {
      const idx = music.tracks.findIndex((t) => t.id === mode);
      if (idx >= 0) {
        music.trackIndex = idx;
        music.mode = mode;
        music.playing = true;
      }
    } else if (action === 'volume' && volume !== undefined) {
      music.volume = Math.min(100, Math.max(0, Number(volume) || 0));
    }
    if (mode && action !== 'mode') {
      const idx = music.tracks.findIndex((t) => t.id === mode);
      if (idx >= 0) { music.trackIndex = idx; music.mode = mode; }
    }
    if (volume !== undefined && action !== 'volume') {
      music.volume = Math.min(100, Math.max(0, Number(volume) || 0));
    }
    if (byUser || action === 'next' || action === 'mode') music.lastSwitchAt = now;

    const mv = musicView();
    emit({ kind: 'workshop.music', at: now, music: mv, byUser: byUser ? userSnapshot(byUser) : null });
    onChange();
    return { ok: true, music: mv };
  }

  function drawFortuneCard(player, now = Date.now()) {
    if (!player?.id) return { ok: false };
    const prev = gachaUserAt.get(player.id) || 0;
    const cooldownMs = Math.max(1000, Number(config.gachaCooldownMs ?? 60000));
    if (now - prev < cooldownMs) {
      return { ok: false, cooldown: true, remainingMs: cooldownMs - (now - prev) };
    }
    gachaUserAt.set(player.id, now);
    if (gachaUserAt.size > 2000) gachaUserAt.delete(gachaUserAt.keys().next().value);

    const card = FORTUNE_CARDS[Math.floor(Math.random() * FORTUNE_CARDS.length)];
    addProductivity(player, card.bonus, now, { countBlackout: false });
    const user = userSnapshot(player);
    emit({ kind: 'workshop.gacha', at: now, user, card });
    onChange();
    return { ok: true, card, user };
  }

  const musicView = () => ({
    playing: music.playing,
    mode: music.mode,
    volume: music.volume,
    trackIndex: music.trackIndex,
    trackName: music.tracks[music.trackIndex]?.name || '🎧 Lo-fi Soi Kính',
    tracks: music.tracks,
  });

  function authorityLevel(player, now = Date.now()) {
    if (!player) return 0;
    const apps = weekly.appointments || {};
    const hasRole = (k) => apps[k]?.id === player.id && (!apps[k].expiresAt || apps[k].expiresAt > now);
    if (hasRole('ceo')) return 3;
    if (hasRole('leader') || hasRole('qc')) return 2;
    if (hasRole('tea')) return 1;
    const tier = player.rankTier || rankFor(player.productivity || 0).id;
    if (tier === 'boss') return 3;
    if (tier === 'manager') return 2;
    if (tier === 'leader') return 1;
    return 0;
  }

  function findWorkerByQuery(query, excludeId = '') {
    const q = plain(String(query || '').replace(/^@+/, '').trim());
    const active = getPlayers().filter((p) => p && !p.leaving && p.id !== excludeId);
    if (!active.length) return null;
    if (!q) return active[Math.floor(Math.random() * active.length)];
    return (
      active.find((p) => plain(p.uniqueId) === q || plain(p.name) === q) ||
      active.find((p) => plain(p.name).includes(q) || plain(p.uniqueId).includes(q)) ||
      null
    );
  }

  function checkSocialCd(key, ms, now) {
    const prev = socialCooldownAt.get(key) || 0;
    if (now - prev < ms) return false;
    socialCooldownAt.set(key, now);
    if (socialCooldownAt.size > 1500) socialCooldownAt.delete(socialCooldownAt.keys().next().value);
    return true;
  }

  function executeReward(actor, target, { bonus = 25, boostMs = 0, now = Date.now(), isAdmin = false } = {}) {
    addProductivity(target, bonus, now, { countBlackout: false });
    if (boostMs > 0) {
      target.boostUntil = Math.max(target.boostUntil || 0, now) + boostMs;
      upsertWeeklyWorker(target);
    }
    const actorSnap = actor ? userSnapshot(actor) : { id: 'host', name: 'Quản Lý Xưởng', avatar: '' };
    const targetSnap = userSnapshot(target);
    emit({ kind: 'workshop.reward', at: now, actor: actorSnap, user: targetSnap, bonus, boostMs, isAdmin });
    speak(`${spokenName(actorSnap.name, 'Quản lý xưởng')} vừa thưởng nóng ${bonus} điểm cho ${spokenName(target.name, 'công nhân')}!`, {
      for: target.id,
      about: 'title',
      priority: true,
    });
    onChange();
    return { ok: true, user: targetSnap, bonus };
  }

  function executePunish(actor, target, { penalty = 15, durationMs = 25000, now = Date.now(), isAdmin = false } = {}) {
    const cur = target.productivity || 0;
    const actualPenalty = Math.min(cur, penalty);
    target.productivity = Math.max(0, cur - actualPenalty);
    shift.productivity[target.id] = Math.max(0, (shift.productivity[target.id] || 0) - actualPenalty);
    const r = rankFor(target.productivity);
    target.rankTier = r.id;
    target.rankLabel = r.label;
    target.rankColor = r.color;
    target.punishedUntil = now + durationMs;
    upsertWeeklyWorker(target);

    const actorSnap = actor ? userSnapshot(actor) : { id: 'host', name: 'Quản Lý Xưởng', avatar: '' };
    const targetSnap = userSnapshot(target);
    emit({ kind: 'workshop.punish', at: now, actor: actorSnap, user: targetSnap, penalty: actualPenalty, durationMs, vacateDesk: true, isAdmin });
    speak(`${spokenName(actorSnap.name, 'Sếp')} phạt ${spokenName(target.name, 'công nhân')} đứng góc kiểm điểm và nhường bàn làm việc!`, {
      for: target.id,
      about: 'title',
      priority: true,
    });
    onChange();
    return { ok: true, user: targetSnap, penalty: actualPenalty };
  }

  function executePayroll(actor, { bonus = payrollBonus, heartsBonus = payrollHearts, now = Date.now() } = {}) {
    const active = getPlayers().filter((p) => p && !p.leaving);
    for (const p of active) {
      if (heartsBonus > 0) p.hearts = (p.hearts || 0) + heartsBonus;
      addProductivity(p, bonus, now, { countBlackout: false });
    }
    const actorSnap = actor ? userSnapshot(actor) : { id: 'host', name: 'Quản Lý Xưởng', avatar: '' };
    emit({ kind: 'workshop.payroll', at: now, actor: actorSnap, bonus, heartsBonus, count: active.length });
    speak(`${spokenName(actorSnap.name, 'Sếp')} vừa phát lương cộng ${bonus} điểm cho toàn bộ ${active.length} công nhân!`, {
      about: 'goal',
      priority: true,
    });
    onChange();
    return { ok: true, count: active.length, bonus, heartsBonus };
  }

  function executeSalaryRaise(actor, target = null, { all = false, bonus = 40, now = Date.now(), isAdmin = false } = {}) {
    const actorSnap = actor ? userSnapshot(actor) : { id: 'host', name: 'Quản Lý Xưởng', avatar: '' };
    if (all || !target) {
      const active = getPlayers().filter((p) => p && !p.leaving);
      const pts = Math.max(10, Number(bonus) || 25);
      for (const p of active) {
        p.salaryLevel = Math.min(5, (p.salaryLevel || 1) + 1);
        addProductivity(p, pts, now, { countBlackout: false });
      }
      emit({ kind: 'workshop.salaryRaise', at: now, actor: actorSnap, all: true, bonus: pts, count: active.length, isAdmin });
      speak(`${spokenName(actorSnap.name, 'Sếp')} vừa tăng lương bậc mới cho toàn bộ ${active.length} công nhân!`, {
        about: 'goal',
        priority: true,
      });
      onChange();
      return { ok: true, all: true, bonus: pts, count: active.length };
    }
    target.salaryLevel = Math.min(5, (target.salaryLevel || 1) + 1);
    target.boostUntil = Math.max(target.boostUntil || 0, now) + 60000;
    addProductivity(target, bonus, now, { countBlackout: false });
    const targetSnap = userSnapshot(target);
    emit({
      kind: 'workshop.salaryRaise',
      at: now,
      actor: actorSnap,
      user: targetSnap,
      bonus,
      salaryLevel: target.salaryLevel,
      all: false,
      isAdmin,
    });
    speak(`${spokenName(actorSnap.name, 'Sếp')} vừa tăng lương bậc ${target.salaryLevel} cho ${spokenName(target.name, 'công nhân')}!`, {
      for: target.id,
      about: 'title',
      priority: true,
    });
    onChange();
    return { ok: true, user: targetSnap, bonus, salaryLevel: target.salaryLevel };
  }

  function executeSlapBoss(actor, targetQuery = '', { now = Date.now(), isAdmin = false } = {}) {
    const cleanQuery = String(targetQuery || '').replace(/^@+/, '').trim();
    const active = getPlayers().filter((p) => p && !p.leaving && p.id !== actor?.id);
    let boss = cleanQuery ? findWorkerByQuery(cleanQuery, actor?.id || '') : null;
    if (!boss && cleanQuery) {
      const msg = `Không tìm thấy "${cleanQuery}" trong xưởng!`;
      if (actor) {
        emit({ kind: 'workshop.heartDenied', at: now, user: userSnapshot(actor), hearts: actor.hearts || 0, cost: 100, skill: { label: 'Đánh mục tiêu' }, reason: msg });
      }
      return { ok: false, error: msg };
    }
    if (!boss) {
      boss = active
        .slice()
        .sort((a, b) => (authorityLevel(b, now) - authorityLevel(a, now)) || ((b.productivity || 0) - (a.productivity || 0)))[0] || null;
    }
    if (!boss) {
      if (actor) {
        emit({ kind: 'workshop.heartDenied', at: now, user: userSnapshot(actor), hearts: actor.hearts || 0, cost: 100, skill: { label: 'Đánh sếp' }, reason: 'Chưa có Sếp nào trong xưởng để đánh!' });
      }
      return { ok: false, error: 'Chưa có Sếp nào trong xưởng để đánh!' };
    }

    let usedToken = false;
    if (!isAdmin && actor) {
      if ((actor.fastPunishTokens || 0) > 0) {
        actor.fastPunishTokens -= 1;
        usedToken = true;
      } else if ((actor.hearts || 0) >= 100) {
        actor.hearts -= 100;
      } else {
        emit({
          kind: 'workshop.heartDenied',
          at: now,
          user: userSnapshot(actor),
          hearts: actor.hearts || 0,
          cost: 100,
          skill: { id: 'slapBoss', label: 'Đánh sếp' },
        });
        return { ok: false, insufficient: true, hearts: actor.hearts || 0, cost: 100 };
      }
    }

    const cur = boss.productivity || 0;
    const actualPenalty = Math.min(cur, 20);
    boss.productivity = Math.max(0, cur - actualPenalty);
    shift.productivity[boss.id] = Math.max(0, (shift.productivity[boss.id] || 0) - actualPenalty);
    const rB = rankFor(boss.productivity);
    boss.rankTier = rB.id; boss.rankLabel = rB.label; boss.rankColor = rB.color;
    boss.punishedUntil = now + 15000;
    upsertWeeklyWorker(boss);

    if (actor) addProductivity(actor, 15, now, { countBlackout: false });
    const actorSnap = actor ? userSnapshot(actor) : { id: 'host', name: 'Công nhân', avatar: '' };
    const bossSnap = userSnapshot(boss);
    emit({
      kind: 'workshop.slapBoss',
      at: now,
      actor: actorSnap,
      boss: bossSnap,
      penalty: actualPenalty,
      bonus: actor ? 15 : 0,
      durationMs: 15000,
      usedToken,
      remainingHearts: actor?.hearts || 0,
      isAdmin,
    });
    speak(`${spokenName(actorSnap.name, 'Công nhân')} vừa đánh sếp ${spokenName(boss.name, 'Sếp')} trừ ${actualPenalty} điểm!`, {
      for: boss.id,
      about: 'title',
      priority: true,
    });
    onChange();
    return { ok: true, actor: actorSnap, boss: bossSnap, penalty: actualPenalty, usedToken };
  }

  function executeResign(target, { now = Date.now(), isAdmin = false } = {}) {
    if (!target?.id) return { ok: false, error: 'Không tìm thấy công nhân' };
    if (weekly.appointments) {
      for (const k of ['ceo', 'leader', 'qc', 'tea']) {
        if (weekly.appointments[k]?.id === target.id) weekly.appointments[k] = null;
      }
    }
    target.joined = false;
    target.resignedAt = now;
    upsertWeeklyWorker(target);
    const snap = userSnapshot(target);
    emit({ kind: 'workshop.resign', at: now, user: snap, appointments: getAppointments(now), isAdmin });
    speak(`${spokenName(target.name, 'Công nhân')} vừa nộp đơn nghỉ việc rời xưởng!`, {
      for: target.id,
      about: 'title',
      priority: true,
    });
    onChange();
    return { ok: true, user: snap };
  }

  function executeTreat(actor, target = null, { all = false, bonus = 10, now = Date.now() } = {}) {
    const actorSnap = actor ? userSnapshot(actor) : { id: 'host', name: 'Quản Lý Xưởng', avatar: '' };
    if (all) {
      const active = getPlayers().filter((p) => p && !p.leaving);
      for (const p of active) addProductivity(p, bonus, now, { countBlackout: false });
      emit({ kind: 'workshop.treat', at: now, actor: actorSnap, all: true, bonus, count: active.length });
      speak(`${spokenName(actorSnap.name, 'Sếp')} khao trà sữa toàn xưởng!`, { about: 'goal', priority: true });
      onChange();
      return { ok: true, all: true, count: active.length };
    }
    if (!target) return { ok: false, error: 'Không tìm thấy người nhận trà sữa' };
    addProductivity(target, bonus, now, { countBlackout: false });
    const targetSnap = userSnapshot(target);
    emit({ kind: 'workshop.treat', at: now, actor: actorSnap, user: targetSnap, all: false, bonus });
    onChange();
    return { ok: true, user: targetSnap };
  }

  function executeEvict(actor, target, { durationMs = 15000, now = Date.now(), isAdmin = false } = {}) {
    target.evictedUntil = now + durationMs;
    const actorSnap = actor ? userSnapshot(actor) : { id: 'host', name: 'Quản lý', avatar: '' };
    const targetSnap = userSnapshot(target);
    emit({ kind: 'workshop.evict', at: now, actor: actorSnap, user: targetSnap, durationMs, isAdmin });
    speak(`${spokenName(actorSnap.name, 'Quản lý')} vừa mời ${spokenName(target.name, 'công nhân')} đứng dậy rời bàn nhường chỗ cho đồng nghiệp!`, {
      for: target.id,
      about: 'title',
      priority: true,
    });
    onChange();
    return { ok: true, user: targetSnap, durationMs };
  }

  function executeInspect(actor, target = null, { now = Date.now(), isAdmin = false, forceCaught = null } = {}) {
    const lvl = actor ? authorityLevel(actor) : 4;
    let picked = target;
    if (!picked) {
      const pool = getPlayers().filter((p) => p && !p.leaving && p.id !== actor?.id && (actor ? authorityLevel(p) < lvl : true));
      const allPool = pool.length ? pool : getPlayers().filter((p) => p && !p.leaving && p.id !== actor?.id);
      if (allPool.length) picked = allPool[Math.floor(Math.random() * allPool.length)];
    }
    if (!picked) return { ok: false, error: 'Chưa có công nhân để kiểm tra' };

    const actorSnap = actor ? userSnapshot(actor) : { id: 'host', name: 'Quản lý', avatar: '' };
    const caught = typeof forceCaught === 'boolean' ? forceCaught : Math.random() < 0.35;
    if (caught) {
      const cur = picked.productivity || 0;
      const actualPenalty = Math.min(cur, 10);
      picked.productivity = Math.max(0, cur - actualPenalty);
      shift.productivity[picked.id] = Math.max(0, (shift.productivity[picked.id] || 0) - actualPenalty);
      const r = rankFor(picked.productivity);
      picked.rankTier = r.id; picked.rankLabel = r.label; picked.rankColor = r.color;
      picked.evictedUntil = now + 15000;
      upsertWeeklyWorker(picked);
      const targetSnap = userSnapshot(picked);
      emit({ kind: 'workshop.inspect', at: now, actor: actorSnap, user: targetSnap, caught: true, delta: -actualPenalty, durationMs: 15000, isAdmin });
      speak(`Kiểm tra đột xuất! ${spokenName(actorSnap.name, 'Quản lý')} bắt quả tang ${spokenName(picked.name, 'công nhân')} đang lơ là, mời đứng dậy vươn vai!`, {
        for: picked.id,
        about: 'title',
        priority: true,
      });
      onChange();
      return { ok: true, user: targetSnap, caught: true, delta: -actualPenalty };
    }
    addProductivity(picked, 20, now, { countBlackout: false });
    const targetSnap = userSnapshot(picked);
    emit({ kind: 'workshop.inspect', at: now, actor: actorSnap, user: targetSnap, caught: false, delta: 20, isAdmin });
    speak(`Kiểm tra đột xuất! ${spokenName(picked.name, 'Công nhân')} làm việc cực chăm chỉ, được thưởng nóng 20 điểm!`, {
      for: picked.id,
      about: 'title',
      priority: true,
    });
    onChange();
    return { ok: true, user: targetSnap, caught: false, delta: 20 };
  }

  function redeemHeartSkill(actor, skillId, targetQuery = '', now = Date.now()) {
    const skill = heartSkills.find((s) => s.id === skillId || s.code === String(skillId));
    if (!actor?.id || !skill) return { ok: false, error: 'Chiêu thức không hợp lệ' };
    const cdKey = `heartSkill:${actor.id}`;
    const prev = socialCooldownAt.get(cdKey) || 0;
    if (heartSkillCooldownMs > 0 && now - prev < heartSkillCooldownMs) {
      const remainingSec = Math.max(1, Math.ceil((heartSkillCooldownMs - (now - prev)) / 1000));
      emit({
        kind: 'workshop.heartCooldown',
        at: now,
        user: userSnapshot(actor),
        remainingSec,
        hearts: actor.hearts || 0,
        skill,
      });
      return { ok: false, cooldown: true, remainingSec };
    }

    const curHearts = actor.hearts || 0;
    if (curHearts < skill.cost) {
      emit({
        kind: 'workshop.heartDenied',
        at: now,
        user: userSnapshot(actor),
        hearts: curHearts,
        cost: skill.cost,
        skill,
      });
      return { ok: false, insufficient: true, hearts: curHearts, cost: skill.cost };
    }

    let target = null;
    if (skill.id === 'evict' || skill.id === 'punish') {
      target = findWorkerByQuery(targetQuery, actor.id);
      if (!target) {
        const reason = targetQuery ? `Không tìm thấy "${targetQuery}" trong xưởng` : 'Chưa có công nhân khác trong xưởng';
        emit({
          kind: 'workshop.heartDenied',
          at: now,
          user: userSnapshot(actor),
          hearts: curHearts,
          cost: skill.cost,
          skill,
          reason,
        });
        return { ok: false, error: reason };
      }
    }

    if (heartSkillCooldownMs > 0) {
      socialCooldownAt.set(cdKey, now);
      if (socialCooldownAt.size > 1500) socialCooldownAt.delete(socialCooldownAt.keys().next().value);
    }
    actor.hearts = curHearts - skill.cost;
    upsertWeeklyWorker(actor);

    if (skill.id === 'blackout') {
      triggerBlackout({ byUser: actor, reason: 'heartShop' }, now);
    } else if (skill.id === 'evict') {
      executeEvict(actor, target, { durationMs: 15000, now });
    } else if (skill.id === 'punish') {
      executePunish(actor, target, { penalty: 10, durationMs: 20000, now });
    } else if (skill.id === 'treat') {
      executeTreat(actor, null, { all: true, bonus: 10, now });
    } else if (skill.id === 'party') {
      const active = getPlayers().filter((p) => p && !p.leaving);
      for (const p of active) addProductivity(p, 15, now, { countBlackout: false });
      emit({
        kind: 'workshop.partyOverdrive',
        at: now,
        user: userSnapshot(actor),
        durationMs: 20000,
        count: active.length,
      });
      speak(`Quẩy lên nào! ${spokenName(actor.name, 'Bạn')} dùng 200 tim bật cao điểm năng suất gấp 3 toàn xưởng!`, {
        about: 'goal',
        priority: true,
      });
    } else if (skill.id === 'disband') {
      const actorSnap = userSnapshot(actor);
      emit({
        kind: 'workshop.heartSkillUsed',
        at: now,
        user: actorSnap,
        skill,
        remainingHearts: actor.hearts,
      });
      disbandWorkshop({ now, actor, cost: skill.cost });
      speak(`${spokenName(actorSnap.name, 'Người lao động')} đã dùng ${skill.cost} tim để giải tán xưởng và sắp xếp lại nhân sự từ đầu!`, {
        about: 'goal',
        priority: true,
      });
      return { ok: true, skill, remainingHearts: 0, disbanded: true };
    }

    emit({
      kind: 'workshop.heartSkillUsed',
      at: now,
      user: userSnapshot(actor),
      skill,
      remainingHearts: actor.hearts,
    });
    onChange();
    return { ok: true, skill, remainingHearts: actor.hearts };
  }

  function handleSocialCommand(actor, text, now = Date.now()) {
    if (!actor?.id || !text) return null;
    const msg = plain(text);
    if (!msg) return null;
    const lvl = authorityLevel(actor);

    // 0. Đổi tim tích lũy lấy chiêu thức tương tác (gõ 1..6 hoặc tên chiêu / 'đổi tim' / 'bảng quà')
    if (heartShopEnabled) {
      if (/^(doi tim|shop tim|menu tim|chieu tim|tim cua toi|bang qua|doi qua|quy doi qua|gia qua)\b/.test(msg)) {
        if (!checkSocialCd(`heartMenu:${actor.id}`, 8000, now)) return { handled: true, cooldown: true };
        const h = actor.hearts || 0;
        emit({
          kind: 'workshop.heartMenu',
          at: now,
          explicit: true,
          user: userSnapshot(actor),
          hearts: h,
          unlocked: heartSkills.filter((s) => h >= s.cost),
          skills: heartSkills,
          giftTiers: GIFT_HEART_TIERS,
        });
        return { handled: true, type: 'heartMenu' };
      }

      const numMatch = msg.match(/^([1-6])(?:\s+(.*))?$/);
      if (numMatch) {
        const sk = heartSkills.find((s) => s.code === numMatch[1]);
        if (sk) return { handled: true, ...redeemHeartSkill(actor, sk.id, numMatch[2] || '', now) };
      }

      if (/^(sap at|sap cau dao|sap dien|mat dien)\b/.test(msg)) {
        return { handled: true, ...redeemHeartSkill(actor, 'blackout', '', now) };
      }
      if (/^(duoi cho|da ghe)\b/.test(msg)) {
        const q = msg.replace(/^(duoi cho|da ghe)\s*/, '').trim();
        return { handled: true, ...redeemHeartSkill(actor, 'evict', q, now) };
      }
      if (/^(phat goc|phat dung goc)\b/.test(msg)) {
        const q = msg.replace(/^(phat goc|phat dung goc)\s*/, '').trim();
        return { handled: true, ...redeemHeartSkill(actor, 'punish', q, now) };
      }
      if (/^(khao xuong|mua tra sua)\b/.test(msg)) {
        return { handled: true, ...redeemHeartSkill(actor, 'treat', '', now) };
      }
      if (/^(bat quay|tang ca|quay xuong)\b/.test(msg)) {
        return { handled: true, ...redeemHeartSkill(actor, 'party', '', now) };
      }
      if (/^(giai tan xuong|giai tan|dong cua xuong)\b/.test(msg)) {
        return { handled: true, ...redeemHeartSkill(actor, 'disband', '', now) };
      }
    }

    // 1. Đứng dậy / nhường chỗ (mọi người)
    if (/^(dung day|nhuong cho|nghi tay|ra ngoai)\b/.test(msg)) {
      if (!checkSocialCd(`stand:${actor.id}`, 8000, now)) return null;
      emit({ kind: 'workshop.standUp', at: now, user: userSnapshot(actor) });
      return { handled: true, type: 'standUp' };
    }

    // 2. Phát lương cả xưởng (Cấp >= 3: Sếp / Quản Lý Xưởng)
    if (msg === 'phat luong' || msg.startsWith('phat luong ')) {
      if (lvl < 3) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Chỉ Sếp / Quản Lý Xưởng mới được phát lương!' });
        return { handled: true, denied: true };
      }
      if (!checkSocialCd('global:payroll', 90000, now)) return { handled: true, cooldown: true };
      return { handled: true, ...executePayroll(actor, { bonus: 15, now }) };
    }

    // 3. Khao trà sữa (cả xưởng cho Sếp; 1 người cho Tổ trưởng+)
    if (msg.startsWith('khao ca xuong') || msg.startsWith('khao tra sua')) {
      if (msg.startsWith('khao ca xuong')) {
        if (lvl < 3) {
          emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Chỉ Sếp / Quản Lý Xưởng mới khao được cả xưởng!' });
          return { handled: true, denied: true };
        }
        if (!checkSocialCd('global:treatAll', 90000, now)) return { handled: true, cooldown: true };
        return { handled: true, ...executeTreat(actor, null, { all: true, bonus: 10, now }) };
      }
      if (lvl < 1) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Lên Tổ trưởng (300❤️) để khao trà sữa!' });
        return { handled: true, denied: true };
      }
      if (!checkSocialCd(`treat:${actor.id}`, 30000, now)) return { handled: true, cooldown: true };
      const q = msg.replace(/^khao tra sua\s*/, '').trim();
      const target = findWorkerByQuery(q, actor.id);
      if (!target) return null;
      return { handled: true, ...executeTreat(actor, target, { all: false, bonus: 10, now }) };
    }

    // 4. Bổ nhiệm trong chat (Chỉ Sếp / Quản Lý Xưởng >= 3)
    if (msg.startsWith('bo nhiem ')) {
      if (lvl < 3) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Chỉ Quản Lý Xưởng / Sếp mới có quyền bổ nhiệm!' });
        return { handled: true, denied: true };
      }
      if (!checkSocialCd(`appoint:${actor.id}`, 20000, now)) return { handled: true, cooldown: true };
      const rest = msg.slice('bo nhiem '.length).trim();
      let roleId = 'leader';
      let query = rest;
      if (/\b(tra sua|thu quy)\b/.test(rest)) { roleId = 'tea'; query = rest.replace(/\b(tra sua|thu quy)\b/g, '').trim(); }
      else if (/\bqc\b/.test(rest)) { roleId = 'qc'; query = rest.replace(/\bqc\b/g, '').trim(); }
      else if (/\b(leader|to truong)\b/.test(rest)) { roleId = 'leader'; query = rest.replace(/\b(leader|to truong)\b/g, '').trim(); }
      const target = findWorkerByQuery(query, actor.id);
      if (!target) return null;
      return { handled: true, ...appointWorker({ userId: target.id, roleId, now }) };
    }

    // 5. Thưởng nóng cấp dưới (Cấp >= 1: Tổ trưởng+)
    if (msg.startsWith('thuong ') || msg === 'thuong') {
      if (lvl < 1) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Cần chức Tổ trưởng (300❤️) trở lên mới được thưởng!' });
        return { handled: true, denied: true };
      }
      if (!checkSocialCd(`reward:${actor.id}`, 30000, now)) return { handled: true, cooldown: true };
      const q = msg.replace(/^thuong\s*/, '').trim();
      const target = findWorkerByQuery(q, actor.id);
      if (!target) return null;
      const bonus = lvl >= 3 ? 50 : lvl >= 2 ? 25 : 15;
      const boostMs = lvl >= 3 ? 60000 : 0;
      return { handled: true, ...executeReward(actor, target, { bonus, boostMs, now }) };
    }

    // 5b. Bắt nhân viên đứng dậy rời bàn làm việc (Cấp >= 1, cấp dưới)
    if (/^(duoi|moi dung|bat dung|cho nghi|nhuong ban)\b/.test(msg)) {
      if (lvl < 1) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Cần chức Tổ trưởng trở lên mới được điều phối chỗ ngồi!' });
        return { handled: true, denied: true };
      }
      if (!checkSocialCd(`evict:${actor.id}`, 25000, now)) return { handled: true, cooldown: true };
      const q = msg.replace(/^(duoi|moi dung|bat dung|cho nghi|nhuong ban)\s*/, '').trim();
      const target = findWorkerByQuery(q, actor.id);
      if (!target) return null;
      if (authorityLevel(target) >= lvl) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: `Không thể mời cấp ngang/trên (@${target.name}) đứng dậy!` });
        return { handled: true, denied: true };
      }
      return { handled: true, ...executeEvict(actor, target, { durationMs: 15000, now }) };
    }

    // 5c. Quản lý đi tuần tra kiểm tra đột xuất (Cấp >= 2)
    if (/^(kiem tra|dot kich|di tuan)\b/.test(msg)) {
      if (lvl < 2) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Cần chức Quản lý / QC / Leader Ca trở lên mới được kiểm tra đột xuất!' });
        return { handled: true, denied: true };
      }
      if (!checkSocialCd(`inspect:${actor.id}`, 45000, now)) return { handled: true, cooldown: true };
      const q = msg.replace(/^(kiem tra|dot kich|di tuan)\s*/, '').trim();
      const target = q ? findWorkerByQuery(q, actor.id) : null;
      return { handled: true, ...executeInspect(actor, target, { now }) };
    }

    // 5d. Công nhân nghỉ việc / rời ca (mọi người)
    if (/^(nghi viec|xin nghi|bo viec|don xin nghi)\b/.test(msg)) {
      if (!checkSocialCd(`resign:${actor.id}`, 10000, now)) return { handled: true, cooldown: true };
      return { handled: true, ...executeResign(actor, { now }) };
    }

    // 5e. Công nhân đánh sếp #1 hoặc đánh người được @tag (dùng 1 thẻ Phạt Nhanh từ quà hoặc 100 tim)
    if (/^(danh sep|dam sep|tat sep|bat sep|phang sep|go dau sep)\b/.test(msg) || /^(danh|dam|tat|go dau)\s+@\S/.test(msg)) {
      if (!checkSocialCd(`slapBoss:${actor.id}`, 10000, now)) return { handled: true, cooldown: true };
      const q = msg
        .replace(/^(danh sep|dam sep|tat sep|bat sep|phang sep|go dau sep|danh|dam|tat|go dau)\s*/, '')
        .replace(/^@+/, '')
        .trim();
      return { handled: true, ...executeSlapBoss(actor, q, { now }) };
    }

    // 5f. Tăng lương (Sếp >= 2 thực thi tăng lương thật; công nhân < 2 cộng dồn đòi lương!)
    if (msg === 'tang luong' || msg.startsWith('tang luong ')) {
      if (lvl >= 2) {
        if (!checkSocialCd(`raise:${actor.id}`, 30000, now)) return { handled: true, cooldown: true };
        const q = msg.replace(/^tang luong\s*/, '').trim();
        const isAll = !q || q === 'ca xuong' || q === 'all';
        const target = isAll ? null : findWorkerByQuery(q, actor.id);
        if (!isAll && !target) return null;
        return { handled: true, ...executeSalaryRaise(actor, target, { all: isAll, bonus: isAll ? 25 : 40, now }) };
      }
    }

    // 5g. Công nhân hô đòi tăng lương (3 người hô trong 30s -> Biểu tình đòi phát lương!)
    if (/^(doi luong|tang luong|xin luong)\b/.test(msg)) {
      if (!checkSocialCd(`strike:${actor.id}`, 30000, now)) return { handled: true, cooldown: true };
      for (const [uid, ts] of strikeChants.entries()) {
        if (now - ts > 30000) strikeChants.delete(uid);
      }
      strikeChants.set(actor.id, now);
      emit({ kind: 'workshop.strikeChant', at: now, user: userSnapshot(actor), count: strikeChants.size, target: 3 });
      if (strikeChants.size >= 3 && checkSocialCd('global:strike', 60000, now)) {
        strikeChants.clear();
        emit({ kind: 'workshop.strike', at: now, count: 3, byUser: userSnapshot(actor) });
        speak('Báo động! Công nhân đang đồng loạt đòi tăng lương, Sếp ơi gõ phát lương ngay!', { about: 'goal', priority: true });
      }
      return { handled: true, type: 'strike' };
    }

    // 6. Phạt nhanh / Phạt đứng góc & nhường bàn (Cấp >= 2, hoặc có thẻ Phạt Nhanh từ quà tặng)
    if (msg.startsWith('phat nhanh ') || msg === 'phat nhanh' || msg.startsWith('phat ') || msg === 'phat') {
      const hasToken = (actor.fastPunishTokens || 0) > 0;
      const useToken = (msg.startsWith('phat nhanh') && hasToken) || (lvl < 2 && hasToken);
      if (lvl < 2 && !useToken) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Chưa đủ chức vụ (hoặc tặng quà để nhận Phạt Nhanh)!' });
        return { handled: true, denied: true };
      }
      const cdMs = useToken ? 4000 : 45000;
      if (!checkSocialCd(`punish:${actor.id}`, cdMs, now)) return { handled: true, cooldown: true };
      const q = msg.replace(/^phat(?:\s+nhanh)?\s*/, '').trim();
      const target = findWorkerByQuery(q, actor.id);
      if (!target) return null;
      if (!useToken && lvl >= 2 && authorityLevel(target) >= lvl) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: `Không thể phạt cấp ngang/trên (@${target.name})!` });
        return { handled: true, denied: true };
      }
      if (useToken) {
        actor.fastPunishTokens -= 1;
        upsertWeeklyWorker(actor);
      }
      return { handled: true, ...executePunish(actor, target, { penalty: 15, durationMs: 25000, now }) };
    }

    // 7. Tặng điểm cho đồng nghiệp (mọi cấp, trích 10đ của mình)
    if (msg.startsWith('tang ') || msg.startsWith('chuyen diem ')) {
      if (!checkSocialCd(`transfer:${actor.id}`, 30000, now)) return { handled: true, cooldown: true };
      if ((actor.productivity || 0) < 10) {
        emit({ kind: 'workshop.denied', at: now, user: userSnapshot(actor), reason: 'Cần tối thiểu 10 điểm năng suất để tặng đồng nghiệp!' });
        return { handled: true, denied: true };
      }
      const q = msg.replace(/^(tang|chuyen diem)\s*/, '').trim();
      if (!q) return null;
      const target = findWorkerByQuery(q, actor.id);
      if (!target) return null;
      actor.productivity -= 10;
      const rA = rankFor(actor.productivity);
      actor.rankTier = rA.id; actor.rankLabel = rA.label; actor.rankColor = rA.color;
      upsertWeeklyWorker(actor);
      addProductivity(target, 10, now, { countBlackout: false });
      emit({ kind: 'workshop.transfer', at: now, from: userSnapshot(actor), to: userSnapshot(target), amount: 10 });
      onChange();
      return { handled: true, type: 'transfer' };
    }

    return null;
  }

  function adminReward({ userId } = {}, now = Date.now()) {
    const target = findWorkerByQuery('', '') && userId
      ? getPlayers().find((p) => p.id === userId && !p.leaving)
      : findWorkerByQuery('', '');
    if (!target) return { ok: false, error: 'Chưa có công nhân nào trong xưởng' };
    return executeReward(null, target, { bonus: 50, boostMs: 60000, now, isAdmin: true });
  }

  function adminPunish({ userId } = {}, now = Date.now()) {
    const target = userId ? getPlayers().find((p) => p.id === userId && !p.leaving) : findWorkerByQuery('', '');
    if (!target) return { ok: false, error: 'Chưa có công nhân nào trong xưởng' };
    return executePunish(null, target, { penalty: 15, durationMs: 25000, now, isAdmin: true });
  }

  function adminPayroll(now = Date.now()) {
    return executePayroll(null, { bonus: 15, now });
  }

  function adminTreatAll(now = Date.now()) {
    return executeTreat(null, null, { all: true, bonus: 10, now });
  }

  function adminEvict({ userId } = {}, now = Date.now()) {
    const target = userId ? getPlayers().find((p) => p.id === userId && !p.leaving) : findWorkerByQuery('', '');
    if (!target) return { ok: false, error: 'Chưa có công nhân nào đang ngồi bàn' };
    return executeEvict(null, target, { durationMs: 15000, now, isAdmin: true });
  }

  function adminInspect({ userId } = {}, now = Date.now()) {
    const target = userId ? getPlayers().find((p) => p.id === userId && !p.leaving) : null;
    return executeInspect(null, target, { now, isAdmin: true });
  }

  function adminSalaryRaise({ userId } = {}, now = Date.now()) {
    const target = userId ? getPlayers().find((p) => p.id === userId && !p.leaving) : null;
    return executeSalaryRaise(null, target, { all: !target, bonus: target ? 40 : 25, now, isAdmin: true });
  }

  function adminKpiAward(now = Date.now()) {
    return triggerKpiAward({ reason: 'admin' }, now);
  }

  function adminSlapBoss({ userId } = {}, now = Date.now()) {
    const target = userId ? getPlayers().find((p) => p.id === userId && !p.leaving) : null;
    return executeSlapBoss(null, target ? target.name : '', { now, isAdmin: true });
  }

  function adminResign({ userId } = {}, now = Date.now()) {
    const target = userId ? getPlayers().find((p) => p.id === userId && !p.leaving) : findWorkerByQuery('', '');
    if (!target) return { ok: false, error: 'Chưa có công nhân nào đang hoạt động' };
    return executeResign(target, { now, isAdmin: true });
  }

  function disbandWorkshop({ now = Date.now(), actor = null, cost = 0 } = {}) {
    const actorSnap = actor ? userSnapshot(actor) : null;
    const active = getPlayers().filter((p) => p && !p.leaving);
    const count = active.length;
    for (const p of active) {
      p.productivity = 0;
      p.hearts = 0;
      p.rankTier = 'worker';
      p.rankLabel = 'Công nhân';
      p.rankColor = '#38bdf8';
      p.fastPunishTokens = 0;
      p.contractSigned = false;
      p.salaryLevel = 1;
      p.joined = false;
    }
    weekly.workers = {};
    weekly.appointments = {};
    resetSession();
    saveWeekly(true);
    emit({
      kind: 'workshop.disband',
      at: now,
      actor: actorSnap,
      cost,
      count,
    });
    onChange();
    return { ok: true, count, cost };
  }

  function handleAdminCommand(text = '', now = Date.now()) {
    const msg = plain(text);
    if (!msg) return { ok: false, error: 'Chưa nhập nội dung lệnh' };

    if (/^(giai tan xuong|giai tan|dong cua xuong|reset nhan su)\b/.test(msg)) {
      return disbandWorkshop({ now });
    }

    if (msg === 'phat luong' || msg.startsWith('phat luong ')) {
      return executePayroll(null, { bonus: payrollBonus, heartsBonus: payrollHearts, now });
    }
    if (msg === 'tang luong' || msg.startsWith('tang luong ')) {
      const q = msg.replace(/^tang luong\s*/, '').replace(/^@+/, '').trim();
      const target = q && q !== 'ca xuong' ? findWorkerByQuery(q, '') : null;
      if (q && q !== 'ca xuong' && !target) return { ok: false, error: 'Không tìm thấy công nhân để tăng lương' };
      return executeSalaryRaise(null, target, { all: !target, bonus: target ? 40 : 25, now, isAdmin: true });
    }
    if (/^(kpi|trao thuong kpi|thuong kpi)\b/.test(msg)) {
      return triggerKpiAward({ reason: 'admin' }, now);
    }
    if (/^(danh sep|dam sep|tat sep)\b/.test(msg)) {
      const q = msg.replace(/^(danh sep|dam sep|tat sep)\s*/, '').replace(/^@+/, '').trim();
      return executeSlapBoss(null, q, { now, isAdmin: true });
    }
    if (/^(sa thai|cho nghi|nghi viec)\b/.test(msg)) {
      const q = msg.replace(/^(sa thai|cho nghi|nghi viec)\s*/, '').replace(/^@+/, '').trim();
      const target = findWorkerByQuery(q, '');
      if (!target) return { ok: false, error: 'Không tìm thấy công nhân để cho nghỉ việc' };
      return executeResign(target, { now, isAdmin: true });
    }
    if (msg.startsWith('khao ca xuong')) {
      return executeTreat(null, null, { all: true, bonus: 10, now });
    }
    if (msg.startsWith('khao tra sua')) {
      const q = msg.replace(/^khao tra sua\s*/, '').replace(/^@+/, '').trim();
      const target = findWorkerByQuery(q, '');
      if (!target) return { ok: false, error: 'Không tìm thấy người xem phù hợp' };
      return executeTreat(null, target, { all: false, bonus: 10, now });
    }
    if (/^(sap cau dao|sap dien|mat dien)\b/.test(msg)) {
      return triggerBlackout({ reason: 'admin' }, now);
    }
    if (/^(doi nhac|mo nhac|tat nhac|len nhac|dung nhac)\b/.test(msg)) {
      const action = /^(tat|dung)/.test(msg) ? 'pause' : /^mo/.test(msg) ? 'play' : 'next';
      return controlMusic({ action, now });
    }
    if (msg.startsWith('bo nhiem ')) {
      let rest = msg.slice('bo nhiem '.length).trim();
      let roleId = 'leader';
      if (/\b(quan ly xuong|chu xuong|ceo|sep)\b/.test(rest)) {
        roleId = 'ceo';
        rest = rest.replace(/\b(quan ly xuong|chu xuong|ceo|sep)\b/g, '').trim();
      } else if (/\b(tra sua|thu quy)\b/.test(rest)) {
        roleId = 'tea';
        rest = rest.replace(/\b(tra sua|thu quy)\b/g, '').trim();
      } else if (/\bqc\b/.test(rest)) {
        roleId = 'qc';
        rest = rest.replace(/\bqc\b/g, '').trim();
      } else if (/\b(leader|to truong)\b/.test(rest)) {
        roleId = 'leader';
        rest = rest.replace(/\b(leader|to truong)\b/g, '').trim();
      }
      const target = findWorkerByQuery(rest.replace(/@/g, '').trim(), '');
      if (!target) return { ok: false, error: 'Không tìm thấy người để bổ nhiệm' };
      return appointWorker({ userId: target.id, roleId, now });
    }
    if (msg.startsWith('thuong ') || msg === 'thuong') {
      const q = msg.replace(/^thuong\s*/, '').replace(/^@+/, '').trim();
      const target = findWorkerByQuery(q, '');
      if (!target) return { ok: false, error: 'Không tìm thấy công nhân để thưởng' };
      return executeReward(null, target, { bonus: 50, boostMs: 60000, now, isAdmin: true });
    }
    if (msg.startsWith('phat ') || msg === 'phat') {
      const q = msg.replace(/^phat\s*/, '').replace(/^@+/, '').trim();
      const target = findWorkerByQuery(q, '');
      if (!target) return { ok: false, error: 'Không tìm thấy công nhân để phạt' };
      return executePunish(null, target, { penalty: 15, durationMs: 25000, now, isAdmin: true });
    }
    if (/^(duoi|moi dung|bat dung|cho nghi|nhuong ban)\b/.test(msg)) {
      const q = msg.replace(/^(duoi|moi dung|bat dung|cho nghi|nhuong ban)\s*/, '').replace(/^@+/, '').trim();
      const target = findWorkerByQuery(q, '');
      if (!target) return { ok: false, error: 'Không tìm thấy công nhân để mời đứng dậy' };
      return executeEvict(null, target, { durationMs: 15000, now, isAdmin: true });
    }
    if (/^(doi xuong|sang xuong|chuyen xuong)\b/.test(msg)) {
      const next = /phong sach|cach ly|cleanroom/.test(msg)
        ? 'cleanroom'
        : /ban|hoc|desk/.test(msg)
          ? 'desks'
          : 'assembly';
      return setSettings({ layoutMode: next }, now);
    }
    if (/^(kiem tra|dot kich|di tuan)\b/.test(msg)) {
      const q = msg.replace(/^(kiem tra|dot kich|di tuan)\s*/, '').replace(/^@+/, '').trim();
      const target = q ? findWorkerByQuery(q, '') : null;
      if (q && !target) return { ok: false, error: 'Không tìm thấy công nhân để kiểm tra' };
      return executeInspect(null, target, { now, isAdmin: true });
    }

    return { ok: false, error: 'Lệnh chưa khớp. Gõ: thưởng @tên, phạt @tên, đuổi @tên, kiểm tra @tên, bổ nhiệm @tên qc/leader, phát lương, đổi nhạc, sập cầu dao' };
  }

  function getState(now = Date.now()) {
    return {
      enabled: true,
      weekId: weekly.weekId,
      shift: shiftView(now),
      minigame: minigameView(now),
      blackout: blackoutView(now),
      bossRoom: bossRoomList(8),
      shiftTop: shift.phase === 'working' ? shiftLeaderboard(5) : shift.lastSummaryTop,
      weeklyTop: weeklyLeaderboard(6),
      appointments: getAppointments(now),
      music: musicView(),
      kitsCompleted,
      roles: ROLES,
      latestGifter,
      ranks,
      joinAnnouncementMode,
      layoutMode,
      kpi: {
        progress: kitsCompleted % (kpiKitsTarget || 10),
        target: kpiKitsTarget || 10,
        awardsCount: kpiAwardsCount,
      },
      giftFastTrack: giftFastTrackEnabled,
      autoPromote: autoPromoteEnabled,
      giftTiers: GIFT_HEART_TIERS,
      heartShop: {
        enabled: heartShopEnabled,
        disbandCost: disbandHeartCost,
        skills: heartSkills,
        topHolders: getPlayers()
          .filter((p) => p && !p.leaving && (p.hearts || 0) > 0)
          .sort((a, b) => (b.hearts || 0) - (a.hearts || 0))
          .slice(0, 3)
          .map((p) => ({ id: p.id, name: p.name, hearts: p.hearts || 0 })),
      },
    };
  }

  function resetSession() {
    weekly.workers = {};
    weekly.appointments = {};
    saveWeekly(true);
    shift.productivity = {};
    shift.lastSummaryTop = [];
    minigame.active = false;
    minigame.participants.clear();
    chatActivityAt.clear();
    strikeChants.clear();
    heartMenuAt.clear();
    lastTenureTickAt = Date.now();
    latestGifter = null;
    kitsCompleted = 0;
    lastKitProd = 0;
    kpiAwardsCount = 0;
    lastAutoKpiAt = 0;
    blackout.active = false;
    blackout.likesProgress = 0;
    blackout.startedAt = 0;
    blackout.endsAt = 0;
    blackout.count = 0;
    blackout.cooldownUntil = 0;
    blackout.byUser = null;
    for (const t of pendingTimers) clearTimeout(t);
    pendingTimers.clear();
  }

  function dispose() {
    for (const t of pendingTimers) clearTimeout(t);
    pendingTimers.clear();
    saveWeekly(true);
  }

  return {
    syncPlayerFromWeekly,
    addProductivity,
    recordChatActivity,
    recordFollow,
    recordShare,
    handleGift,
    startMinigame,
    addRescue,
    confirmMinigame,
    thankLatestGifter,
    boostRandomWorker,
    toggleShift,
    appointWorker,
    controlMusic,
    drawFortuneCard,
    triggerBlackout,
    handleSocialCommand,
    handleAdminCommand,
    authorityLevel,
    executeEvict,
    executeInspect,
    adminReward,
    adminPunish,
    adminEvict,
    adminInspect,
    adminPayroll,
    adminTreatAll,
    adminSalaryRaise,
    adminKpiAward,
    adminSlapBoss,
    adminResign,
    disbandWorkshop,
    triggerKpiAward,
    executeSalaryRaise,
    executeSlapBoss,
    executeResign,
    redeemHeartSkill,
    setSettings,
    setJoinAnnouncementMode,
    shouldSpeakJoin,
    listWorkers,
    canSpeakUser,
    tick,
    getState,
    saveWeekly,
    resetSession,
    dispose,
    rankFor,
  };
}
