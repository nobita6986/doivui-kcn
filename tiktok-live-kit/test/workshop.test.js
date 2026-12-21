import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spokenName, readableChat } from '../src/core/voice.js';
import { createSession } from '../src/core/session.js';
import { createEngine } from '../src/core/engine.js';
import { createWorkshop } from '../src/core/workshop.js';
import { sanitizeRules } from '../src/core/rules.js';
import { buildProxyOptions, sanitizeProxyLabel } from '../src/providers/connector.js';

const tmp = (name) => path.join(os.tmpdir(), `tlk-wk-${process.pid}-${name}.json`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const RULES = sanitizeRules({
  joinMode: 'all',
  bigGiftCoins: 100,
  giftTiers: [
    { minCoins: 1, action: 'small-boost', label: 'Trạm vàng x2' },
    { minCoins: 100, action: 'big-break', label: 'Nghỉ giải lao' },
  ],
  chatCommands: [
    { keywords: ['cứu', 'cuu'], match: 'contains', action: 'rescue', cooldownMs: 5000 },
    { keywords: ['nhân phẩm', 'nhan pham'], match: 'contains', action: 'gacha', cooldownMs: 1000 },
    { keywords: ['đổi nhạc', 'doi nhac'], match: 'contains', action: 'music-next', cooldownMs: 1000 },
  ],
}, ['small-boost', 'big-break', 'rescue', 'gacha', 'music-next']);

test('voice: normalizes NFKC Vietnamese names and blocks Cuneiform/Zalgo/toxic spam', () => {
  assert.equal(spokenName('𝒯𝒽𝒾ê𝓃 𝒯â𝓂 [rose]'), 'Thiên Tâm');
  assert.equal(spokenName('An𒐫𒐫𒐫', 'công nhân mới'), 'An');
  assert.equal(spokenName('𒐫𒐫𒐫', 'công nhân mới'), 'công nhân mới');
  assert.equal(spokenName('T\u0300\u0301\u0302\u0303', 'công nhân mới'), 'công nhân mới');
  assert.equal(spokenName('đm vcl', 'công nhân mới'), 'công nhân mới');
  assert.equal(readableChat('aaa𒐫bbb'), 'aa bb');
  assert.equal(readableChat('𒐫𒐫𒐫'), '');
});

test('workshop: productivity, x2 boost from small gift, and 500/2000/5000 promotions', () => {
  const events = [];
  const spoken = [];
  const weeklyFile = tmp('weekly-promo');
  const session = createSession({ file: tmp('sess-promo'), goals: [{ id: 'follows', metric: 'follows', every: 20 }] });
  const workshop = createWorkshop({
    config: { enabled: true, bigGiftWarningMs: 20 },
    weeklyFile,
    emit: (e) => events.push(e),
    speak: (text) => spoken.push(text),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
    bigGiftCoins: 100,
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const u = { id: 'u1', uniqueId: 'minh', name: 'Minh Anh', avatar: 'https://x/a.jpg' };
  engine.ingest({ kind: 'chat', user: u, text: 'hello' });
  engine.ingest({ kind: 'like', user: u, likeCount: 500 });
  assert.equal(session.data.players.u1.rankTier, 'leader');
  assert.ok(events.some((e) => e.kind === 'workshop.promote' && e.rankLabel === 'Tổ trưởng'));

  // Small gift grants x2 boost for 60s
  engine.ingest({ kind: 'gift', user: u, gift: { id: '1', name: 'Rose', unitCoins: 1, streakable: false, repeatCount: 1, repeatEnd: true } });
  engine.ingest({ kind: 'like', user: u, likeCount: 2250 }); // counts as +4500 -> total 5000 -> Sếp!
  assert.equal(session.data.players.u1.productivity, 5000);
  assert.equal(session.data.players.u1.rankTier, 'boss');
  assert.equal(workshop.getState().bossRoom.length, 1);

  workshop.dispose();
  assert.ok(fs.existsSync(weeklyFile), 'weekly leaderboard persisted');
});

test('workshop: weekly persistence restores worker rank on new session restart', () => {
  const weeklyFile = tmp('weekly-persist');
  const s1 = createSession({ file: tmp('s1') });
  const w1 = createWorkshop({ config: { enabled: true }, weeklyFile, getPlayers: () => s1.allPlayers() });
  const { player: p1 } = s1.touch({ id: 'u2', uniqueId: 'lan', name: 'Lan Chi', avatar: '' });
  w1.syncPlayerFromWeekly(p1);
  w1.addProductivity(p1, 2200);
  w1.dispose();

  // New session + new workshop instance
  const s2 = createSession({ file: tmp('s2') });
  const w2 = createWorkshop({ config: { enabled: true }, weeklyFile, getPlayers: () => s2.allPlayers() });
  const { player: p2 } = s2.touch({ id: 'u2', uniqueId: 'lan', name: 'Lan Chi', avatar: '' });
  w2.syncPlayerFromWeekly(p2);
  assert.equal(p2.productivity, 2200);
  assert.equal(p2.rankTier, 'manager');
  assert.equal(p2.rankLabel, 'Quản lý');
  w2.dispose();
});

test('workshop: big gift emits 5s gentle warning before celebration, and pedals work hands-free', async () => {
  const events = [];
  const spoken = [];
  const session = createSession({ file: tmp('sess-big') });
  const workshop = createWorkshop({
    config: { enabled: true, bigGiftWarningMs: 40, minigameTarget: 5, pedalBoostMs: 300000 },
    weeklyFile: tmp('wk-big'),
    emit: (e) => events.push(e),
    speak: (text) => spoken.push(text),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
    bigGiftCoins: 100,
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const u = { id: 'u3', uniqueId: 'hung', name: 'Hùng Cường', avatar: '' };
  engine.ingest({ kind: 'chat', user: u, text: 'vào ca' });
  engine.ingest({ kind: 'share', user: u });
  assert.equal(session.data.players.u3.shareCount, 1);

  engine.ingest({ kind: 'gift', user: u, gift: { id: '99', name: 'Tên Lửa', unitCoins: 100, streakable: false, repeatCount: 1, repeatEnd: true } });
  assert.ok(events.some((e) => e.kind === 'workshop.bigGiftWarning'), 'warning emitted immediately');
  assert.ok(!events.some((e) => e.kind === 'workshop.bigGiftCelebrate'), 'celebration waits for warning delay');

  await wait(80);
  assert.ok(events.some((e) => e.kind === 'workshop.bigGiftCelebrate'), 'celebration emitted after warning delay');

  // Pedals
  assert.equal(workshop.thankLatestGifter().ok, true);
  assert.equal(workshop.boostRandomWorker().ok, true);
  assert.equal(workshop.confirmMinigame().action, 'started');
  engine.ingest({ kind: 'chat', user: u, text: 'cứu kít ơi' });
  assert.equal(workshop.getState().minigame.progress, 1);
  assert.equal(workshop.confirmMinigame().action, 'confirmed');
  assert.equal(workshop.toggleShift().phase, 'summary');
  assert.equal(workshop.toggleShift().number, 2);

  workshop.dispose();
});

test('workshop: appointWorker persists across restarts, music respects 20s chat cooldown, gacha & kitsCompleted work', () => {
  const events = [];
  const weeklyFile = tmp('weekly-features');
  const s1 = createSession({ file: tmp('s-feat-1') });
  const w1 = createWorkshop({
    config: { enabled: true, gachaCooldownMs: 60000 },
    weeklyFile,
    emit: (e) => events.push(e),
    getPlayers: () => s1.allPlayers().filter((p) => p.joined),
  });
  const engine = createEngine({ getRules: () => RULES, session: s1, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop: w1 });

  const u = { id: 'u9', uniqueId: 'tuan', name: 'Tuấn Kiệt', avatar: '' };
  engine.ingest({ kind: 'chat', user: u, text: 'vào ca' });
  engine.ingest({ kind: 'like', user: u, likeCount: 55 }); // >= 50 -> kitsCompleted = 1
  assert.equal(w1.getState().kitsCompleted, 1);

  // Appoint as CEO (+20 productivity & persisted in weeklyFile)
  const ap = w1.appointWorker({ userId: 'u9', roleId: 'ceo' });
  assert.equal(ap.ok, true);
  assert.equal(ap.appointments.ceo.id, 'u9');
  assert.equal(ap.appointments.ceo.roleLabel, 'Quản Lý Xưởng');
  assert.ok(events.some((e) => e.kind === 'workshop.appoint' && e.role.id === 'ceo'));

  // Chat gacha once -> succeeds; second time within 60s -> blocked by cooldown
  engine.ingest({ kind: 'chat', user: u, text: 'nhân phẩm' });
  const gachaEvs = events.filter((e) => e.kind === 'workshop.gacha');
  assert.equal(gachaEvs.length, 1);
  assert.equal(w1.drawFortuneCard(s1.data.players.u9).cooldown, true);

  // Music defaults on (playing=true, volume=55); chat music-next switches track & enforces 20s cooldown
  assert.equal(w1.getState().music.playing, true);
  assert.equal(w1.getState().music.volume, 55);
  engine.ingest({ kind: 'chat', user: u, text: 'đổi nhạc' });
  assert.equal(w1.getState().music.trackIndex, 1);
  assert.equal(w1.controlMusic({ action: 'next', byUser: s1.data.players.u9 }).cooldown, true);
  assert.equal(w1.controlMusic({ action: 'mode', mode: 'upbeat' }).music.mode, 'upbeat');

  w1.dispose();

  // Restart with a fresh session and workshop -> appointment stays intact
  const s2 = createSession({ file: tmp('s-feat-2') });
  const w2 = createWorkshop({ config: { enabled: true }, weeklyFile, getPlayers: () => s2.allPlayers() });
  assert.equal(w2.getState().appointments.ceo.id, 'u9');
  assert.equal(w2.listWorkers().length, 1);
  w2.dispose();
});

test('workshop: social hierarchy (reward, punish, denied, payroll, transfer, standUp, chat appoint)', () => {
  const events = [];
  const session = createSession({ file: tmp('sess-social') });
  const workshop = createWorkshop({
    config: { enabled: true },
    weeklyFile: tmp('wk-social'),
    emit: (e) => events.push(e),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const boss = { id: 'boss1', uniqueId: 'sep_a', name: 'Sếp An', avatar: '' };
  const worker = { id: 'w1', uniqueId: 'binh', name: 'Bình Minh', avatar: '' };
  engine.ingest({ kind: 'chat', user: boss, text: 'vào ca' });
  engine.ingest({ kind: 'chat', user: worker, text: 'vào ca' });

  workshop.appointWorker({ userId: 'boss1', roleId: 'ceo' });
  assert.equal(workshop.authorityLevel(session.data.players.boss1), 3);
  assert.equal(workshop.authorityLevel(session.data.players.w1), 0);

  // Worker tries to punish CEO -> denied
  engine.ingest({ kind: 'chat', user: worker, text: 'phạt Sếp An' });
  assert.ok(events.some((e) => e.kind === 'workshop.denied' && e.user.id === 'w1'));

  // CEO rewards worker (+50) -> worker gets 50, then CEO punishes worker (-15 + vacateDesk)
  engine.ingest({ kind: 'chat', user: boss, text: 'thưởng Bình Minh' });
  assert.equal(session.data.players.w1.productivity, 50);
  assert.ok(events.some((e) => e.kind === 'workshop.reward' && e.user.id === 'w1'));

  engine.ingest({ kind: 'chat', user: boss, text: 'phạt Bình Minh' });
  assert.equal(session.data.players.w1.productivity, 35);
  assert.ok(session.data.players.w1.punishedUntil > Date.now());
  assert.ok(events.some((e) => e.kind === 'workshop.punish' && e.vacateDesk === true));

  // CEO runs payroll (+15 base, x2 boost active on w1 -> +30 -> 65)
  engine.ingest({ kind: 'chat', user: boss, text: 'phát lương' });
  assert.equal(session.data.players.w1.productivity, 65);
  assert.ok(events.some((e) => e.kind === 'workshop.payroll' && e.count === 2));

  // Worker transfers 10 pts to boss
  const bossBefore = session.data.players.boss1.productivity;
  engine.ingest({ kind: 'chat', user: worker, text: 'tặng Sếp An' });
  assert.equal(session.data.players.w1.productivity, 55);
  assert.equal(session.data.players.boss1.productivity, bossBefore + 10);
  assert.ok(events.some((e) => e.kind === 'workshop.transfer'));

  // CEO appoints worker as leader via chat
  engine.ingest({ kind: 'chat', user: boss, text: 'bổ nhiệm Bình Minh leader' });
  assert.equal(workshop.getState().appointments.leader.id, 'w1');

  // Stand up command
  engine.ingest({ kind: 'chat', user: worker, text: 'đứng dậy' });
  assert.ok(events.some((e) => e.kind === 'workshop.standUp' && e.user.id === 'w1'));

  workshop.dispose();
});

test('workshop: circuit breaker trips at 50 likes for blackoutDurationMs and restores power', async () => {
  const events = [];
  const session = createSession({ file: tmp('sess-blackout') });
  const workshop = createWorkshop({
    config: { enabled: true, blackoutLikesThreshold: 50, blackoutDurationMs: 80, blackoutCooldownMs: 0 },
    weeklyFile: tmp('wk-blackout'),
    emit: (e) => events.push(e),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const u = { id: 'u-like', uniqueId: 'u_like', name: 'Thả Tim', avatar: '' };
  engine.ingest({ kind: 'chat', user: u, text: 'vào ca' });

  engine.ingest({ kind: 'like', user: u, likeCount: 40 });
  assert.equal(workshop.getState().blackout.active, false);
  assert.equal(workshop.getState().blackout.likesProgress, 40);

  engine.ingest({ kind: 'like', user: u, likeCount: 10 });
  assert.equal(workshop.getState().blackout.active, true);
  assert.equal(workshop.getState().blackout.count, 1);
  assert.equal(workshop.getState().blackout.likesProgress, 0);
  assert.ok(events.some((e) => e.kind === 'workshop.blackout' && e.reason === 'likes'));

  await new Promise((r) => setTimeout(r, 120));
  assert.equal(workshop.getState().blackout.active, false);
  assert.ok(events.some((e) => e.kind === 'workshop.powerRestore'));

  const manual = workshop.triggerBlackout({ reason: 'admin', durationMs: 60 });
  assert.equal(manual.ok, true);
  assert.equal(workshop.getState().blackout.count, 2);

  workshop.dispose();
});

test('workshop: joinAnnouncementMode defaults to text-only and can toggle to voice with persistence', () => {
  const events = [];
  const weeklyFile = tmp('wk-join-mode');
  const s1 = createSession({ file: tmp('sess-jm-1') });
  const w1 = createWorkshop({
    config: { enabled: true },
    weeklyFile,
    emit: (e) => events.push(e),
    getPlayers: () => s1.allPlayers().filter((p) => p.joined),
  });

  assert.equal(w1.getState().joinAnnouncementMode, 'text');
  assert.equal(w1.shouldSpeakJoin('u1'), false);

  const res = w1.setJoinAnnouncementMode('voice');
  assert.equal(res.joinAnnouncementMode, 'voice');
  assert.equal(w1.shouldSpeakJoin('u1'), true);
  assert.ok(events.some((e) => e.kind === 'workshop.settings' && e.joinAnnouncementMode === 'voice'));
  w1.dispose();

  const s2 = createSession({ file: tmp('sess-jm-2') });
  const w2 = createWorkshop({ config: { enabled: true }, weeklyFile, getPlayers: () => s2.allPlayers() });
  assert.equal(w2.getState().joinAnnouncementMode, 'voice');
  assert.equal(w2.shouldSpeakJoin('u1'), true);
  w2.dispose();
});

test('workshop: auto-promotion (chat/follow/share/gift/tenure/auto-CEO), evict, surprise inspect, and salary strike', () => {
  const events = [];
  const session = createSession({ file: tmp('sess-auto') });
  const workshop = createWorkshop({
    config: {
      enabled: true,
      blackoutLikesThreshold: 50,
      autoPromote: {
        enabled: true,
        chatPoints: 5,
        chatCooldownMs: 1000,
        followPoints: 25,
        sharePoints: 30,
        giftCoinsMultiplier: 5,
        tenureIntervalMs: 5000,
        tenurePoints: 10,
        autoCrownCeo: true,
      },
    },
    weeklyFile: tmp('wk-auto'),
    emit: (e) => events.push(e),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
    bigGiftCoins: 100,
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const u = { id: 'auto1', uniqueId: 'auto1', name: 'Ngọc Mai', avatar: '' };
  const w2 = { id: 'w2', uniqueId: 'w2', name: 'Hoàng Nam', avatar: '' };
  const w3 = { id: 'w3', uniqueId: 'w3', name: 'Minh Thư', avatar: '' };
  const w4 = { id: 'w4', uniqueId: 'w4', name: 'Quốc Bảo', avatar: '' };

  engine.ingest({ kind: 'follow', user: u }); // +25
  engine.ingest({ kind: 'share', user: u }); // +30 -> 55
  engine.ingest({ kind: 'chat', user: u, text: 'hello' }); // +5 -> 60
  engine.ingest({ kind: 'gift', user: u, gift: { id: '10', name: 'Tim Vàng', unitCoins: 50, streakable: false, repeatCount: 1, repeatEnd: true } }); // +250 -> 310
  engine.ingest({ kind: 'like', user: u, likeCount: 100 }); // x2 boost active -> +200 -> 510 (Tổ trưởng!)

  assert.equal(session.data.players.auto1.productivity, 510);
  assert.equal(session.data.players.auto1.rankTier, 'leader');

  // Auto-CEO on reaching 5000+ (note: giftPts caps at 300 per gift, so use likes + big gift)
  engine.ingest({ kind: 'like', user: u, likeCount: 2150 }); // x2 boost active -> +4300 -> 4810
  engine.ingest({ kind: 'gift', user: u, gift: { id: '40', name: 'Vương Miện', unitCoins: 40, streakable: false, repeatCount: 1, repeatEnd: true } }); // +200 -> 5010 (Sếp!)
  assert.equal(session.data.players.auto1.rankTier, 'boss');
  assert.equal(workshop.getState().appointments.ceo.id, 'auto1');

  // Workers join
  engine.ingest({ kind: 'chat', user: w2, text: 'vào ca' }); // +5
  engine.ingest({ kind: 'chat', user: w3, text: 'vào ca' }); // +5
  engine.ingest({ kind: 'chat', user: w4, text: 'vào ca' }); // +5

  // Tenure tick (+10)
  const prodBeforeTick = session.data.players.w2.productivity;
  workshop.tick(Date.now() + 6000);
  assert.equal(session.data.players.w2.productivity, prodBeforeTick + 10);

  // Leader/CEO rewards & evicts worker; worker denied when targeting higher authority
  engine.ingest({ kind: 'chat', user: u, text: 'đuổi Hoàng Nam' });
  assert.ok(events.some((e) => e.kind === 'workshop.evict' && e.user.id === 'w2'));
  engine.ingest({ kind: 'chat', user: w2, text: 'đuổi Ngọc Mai' });
  assert.ok(events.some((e) => e.kind === 'workshop.denied' && e.user.id === 'w2'));

  // Surprise inspection (caught -10 & hardworking +20)
  const rCaught = workshop.executeInspect(session.data.players.auto1, session.data.players.w3, { forceCaught: true });
  assert.equal(rCaught.caught, true);
  assert.ok(events.some((e) => e.kind === 'workshop.inspect' && e.user.id === 'w3' && e.caught === true));

  const w4Before = session.data.players.w4.productivity;
  const rGood = workshop.executeInspect(session.data.players.auto1, session.data.players.w4, { forceCaught: false });
  assert.equal(rGood.caught, false);
  assert.equal(session.data.players.w4.productivity, w4Before + 20);

  // 3 workers chant đòi lương -> triggers workshop.strike
  engine.ingest({ kind: 'chat', user: w2, text: 'đòi lương' });
  engine.ingest({ kind: 'chat', user: w3, text: 'tăng lương' });
  engine.ingest({ kind: 'chat', user: w4, text: 'đòi lương' });
  assert.ok(events.some((e) => e.kind === 'workshop.strike'));

  workshop.dispose();
});

test('workshop: handleAdminCommand executes @mention reward, evict, inspect, appoint, blackout, and music', () => {
  const events = [];
  const session = createSession({ file: tmp('sess-adm-cmd') });
  const workshop = createWorkshop({
    config: { enabled: true, blackoutDurationMs: 60 },
    weeklyFile: tmp('wk-adm-cmd'),
    emit: (e) => events.push(e),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const w = { id: 'adm-w1', uniqueId: 'hoangnam', name: 'Hoàng Nam', avatar: '' };
  engine.ingest({ kind: 'chat', user: w, text: 'vào ca' });

  const rReward = workshop.handleAdminCommand('thưởng @Hoàng Nam');
  assert.equal(rReward.ok, true);
  assert.equal(session.data.players['adm-w1'].productivity, 50);

  const rEvict = workshop.handleAdminCommand('đuổi @Hoàng Nam');
  assert.equal(rEvict.ok, true);
  assert.ok(events.some((e) => e.kind === 'workshop.evict' && e.user.id === 'adm-w1'));

  const rAppoint = workshop.handleAdminCommand('bổ nhiệm @Hoàng Nam qc');
  assert.equal(rAppoint.ok, true);
  assert.equal(workshop.getState().appointments.qc.id, 'adm-w1');

  const rMusic = workshop.handleAdminCommand('đổi nhạc');
  assert.equal(rMusic.ok, true);
  assert.equal(rMusic.music.trackIndex, 1);

  const rBlackout = workshop.handleAdminCommand('sập cầu dao');
  assert.equal(rBlackout.ok, true);
  assert.equal(workshop.getState().blackout.active, true);

  workshop.dispose();
});

test('workshop: strictly 1 Quản Lý Xưởng at a time and appointments expire after durationMs', async () => {
  const events = [];
  const session = createSession({ file: tmp('sess-ceo-limit') });
  const workshop = createWorkshop({
    config: { enabled: true, appointmentDurationMs: 120 },
    weeklyFile: tmp('wk-ceo-limit'),
    emit: (e) => events.push(e),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const u1 = { id: 'ceo-1', uniqueId: 'ceo1', name: 'An Nhất', avatar: '' };
  const u2 = { id: 'ceo-2', uniqueId: 'ceo2', name: 'Bình Nhì', avatar: '' };
  engine.ingest({ kind: 'chat', user: u1, text: 'vào ca' });
  engine.ingest({ kind: 'chat', user: u2, text: 'vào ca' });

  workshop.appointWorker({ userId: 'ceo-1', roleId: 'ceo', durationMs: 120 });
  assert.equal(workshop.getState().appointments.ceo.id, 'ceo-1');
  assert.equal(workshop.authorityLevel(session.data.players['ceo-1']), 3);

  // Appointing a new CEO strictly replaces the previous one -> only 1 CEO at a time
  workshop.appointWorker({ userId: 'ceo-2', roleId: 'ceo', durationMs: 120 });
  assert.equal(workshop.getState().appointments.ceo.id, 'ceo-2');
  assert.equal(workshop.authorityLevel(session.data.players['ceo-1']), 0);
  assert.equal(workshop.authorityLevel(session.data.players['ceo-2']), 3);

  await wait(160);
  workshop.tick();
  assert.ok(events.some((e) => e.kind === 'workshop.appointExpired' && e.roleId === 'ceo'));
  assert.equal(workshop.getState().appointments.ceo, null);
  assert.equal(workshop.authorityLevel(session.data.players['ceo-2']), 0);

  workshop.dispose();
});

test('workshop: heartShop accumulates hearts, emits unlock menu, and redeems skills 1..5', () => {
  const events = [];
  const session = createSession({ file: tmp('sess-heartshop') });
  const workshop = createWorkshop({
    config: { enabled: true, heartShop: { enabled: true }, blackoutDurationMs: 60 },
    weeklyFile: tmp('wk-heartshop'),
    emit: (e) => events.push(e),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const u1 = { id: 'hs-1', uniqueId: 'hs1', name: 'Thảo Vy', avatar: '' };
  const u2 = { id: 'hs-2', uniqueId: 'hs2', name: 'Bình An', avatar: '' };
  engine.ingest({ kind: 'chat', user: u1, text: 'vào ca' });
  engine.ingest({ kind: 'chat', user: u2, text: 'vào ca' });

  // 50 likes -> accumulates 50 hearts, emits unlock menu (explicit: false), does NOT auto-blackout
  engine.ingest({ kind: 'like', user: u1, likeCount: 50 });
  assert.equal(session.data.players['hs-1'].hearts, 50);
  assert.equal(workshop.getState().blackout.active, false);
  assert.ok(events.some((e) => e.kind === 'workshop.heartMenu' && e.hearts === 50 && e.explicit === false));

  // Explicit 'đổi tim' chat emits heartMenu with explicit: true
  engine.ingest({ kind: 'chat', user: u1, text: 'đổi tim' });
  assert.ok(events.some((e) => e.kind === 'workshop.heartMenu' && e.user.id === 'hs-1' && e.explicit === true));

  // Try skill 2 (needs 80 hearts) -> denied without spending & does NOT lock out immediate skill 1
  engine.ingest({ kind: 'chat', user: u1, text: '2' });
  assert.ok(events.some((e) => e.kind === 'workshop.heartDenied' && e.cost === 80));
  assert.equal(session.data.players['hs-1'].hearts, 50);

  // Use skill 1 (50 hearts -> blackout)
  engine.ingest({ kind: 'chat', user: u1, text: '1' });
  assert.equal(workshop.getState().blackout.active, true);
  assert.equal(session.data.players['hs-1'].hearts, 0);

  // u2 accumulates 150 hearts -> uses skill 2 targeting u1 -> remainingHearts = 70
  engine.ingest({ kind: 'like', user: u2, likeCount: 150 });
  engine.ingest({ kind: 'chat', user: u2, text: '2 Thảo' });
  assert.ok(events.some((e) => e.kind === 'workshop.evict' && e.user.id === 'hs-1'));
  assert.ok(events.some((e) => e.kind === 'workshop.heartSkillUsed' && e.user.id === 'hs-2' && e.remainingHearts === 70));
  assert.equal(session.data.players['hs-2'].hearts, 70);

  // Immediate back-to-back skill from u2 emits workshop.heartCooldown
  engine.ingest({ kind: 'chat', user: u2, text: '1' });
  assert.ok(events.some((e) => e.kind === 'workshop.heartCooldown' && e.user.id === 'hs-2' && e.remainingSec >= 1 && e.hearts === 70));

  // u3 accumulates 200 hearts -> bad target emits heartDenied with reason, does not spend, then uses skill 5 party overdrive
  const u3 = { id: 'hs-3', uniqueId: 'hs3', name: 'Quỳnh Anh', avatar: '' };
  engine.ingest({ kind: 'chat', user: u3, text: 'vào ca' });
  engine.ingest({ kind: 'like', user: u3, likeCount: 200 });
  engine.ingest({ kind: 'chat', user: u3, text: '3 khongtontai' });
  assert.ok(events.some((e) => e.kind === 'workshop.heartDenied' && e.user.id === 'hs-3' && typeof e.reason === 'string' && e.reason.includes('khongtontai')));
  assert.equal(session.data.players['hs-3'].hearts, 200);
  engine.ingest({ kind: 'chat', user: u3, text: '5' });
  assert.ok(events.some((e) => e.kind === 'workshop.partyOverdrive' && e.user.id === 'hs-3'));
  assert.ok(events.some((e) => e.kind === 'workshop.heartSkillUsed' && e.user.id === 'hs-3' && e.remainingHearts === 0));
  assert.equal(session.data.players['hs-3'].hearts, 0);

  workshop.dispose();
});

test('workshop: layoutMode, giftFastTrack + fast punish, follow contract, kpiAward, payroll, slapBoss, salaryRaise, resign', () => {
  const events = [];
  const spoken = [];
  const weeklyFile = tmp('weekly-v2');
  const session = createSession({ file: tmp('sess-v2') });
  const workshop = createWorkshop({
    config: {
      enabled: true,
      layoutMode: 'assembly',
      kpiKitsTarget: 2,
      payrollBonus: 30,
      payrollHearts: 30,
      giftFastTrack: { enabled: true },
      heartShop: { enabled: true },
      autoPromote: { enabled: true, followPoints: 50 },
    },
    weeklyFile,
    emit: (e) => events.push(e),
    speak: (text) => spoken.push(text),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
    bigGiftCoins: 100,
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const bossUser = { id: 'b1', uniqueId: 'sep1', name: 'Sếp Hùng', avatar: '' };
  const w1 = { id: 'w1', uniqueId: 'minh1', name: 'Minh Tâm', avatar: '' };
  const w2 = { id: 'w2', uniqueId: 'lan2', name: 'Lan Phương', avatar: '' };
  engine.ingest({ kind: 'chat', user: bossUser, text: 'vào ca' });
  engine.ingest({ kind: 'chat', user: w1, text: 'vào ca' });
  engine.ingest({ kind: 'chat', user: w2, text: 'vào ca' });

  // Layout mode defaults to assembly and toggles/persists to desks
  assert.equal(workshop.getState().layoutMode, 'assembly');
  const setRes = workshop.setSettings({ layoutMode: 'desks' });
  assert.equal(setRes.layoutMode, 'desks');
  assert.ok(events.some((e) => e.kind === 'workshop.settings' && e.layoutMode === 'desks'));

  // Follow = Ký Hợp Đồng Lao Động (+50đ + 30❤️)
  engine.ingest({ kind: 'follow', user: w1 });
  assert.equal(session.data.players.w1.contractSigned, true);
  assert.equal(session.data.players.w1.hearts, 30);
  assert.ok(events.some((e) => e.kind === 'workshop.contractSigned' && e.user.id === 'w1' && e.firstTime === true));

  // GiftFastTrack: 1 xu -> +100đ + 50❤️, 10 xu -> jump rank + fastPunishTokens
  engine.ingest({ kind: 'gift', user: w2, gift: { id: '1', name: 'Hoa Hồng', unitCoins: 1, streakable: false, repeatCount: 1, repeatEnd: true } });
  assert.ok(session.data.players.w2.productivity >= 100);
  assert.equal(session.data.players.w2.hearts, 50);

  engine.ingest({ kind: 'gift', user: w2, gift: { id: '10', name: 'Mũ', unitCoins: 10, streakable: false, repeatCount: 1, repeatEnd: true } });
  assert.ok(session.data.players.w2.rankTier === 'leader' || session.data.players.w2.productivity >= 500);
  assert.equal(session.data.players.w2.fastPunishTokens, 1);
  assert.ok(events.some((e) => e.kind === 'workshop.giftFastTrack' && e.user.id === 'w2' && e.tokensBonus === 1));

  // w2 still has fastPunishTokens -> can run 'phạt nhanh Minh' even though w2 is not >= manager
  engine.ingest({ kind: 'chat', user: w2, text: 'phạt nhanh Minh' });
  assert.ok(events.some((e) => e.kind === 'workshop.punish' && e.user.id === 'w1'));
  assert.equal(session.data.players.w2.fastPunishTokens, 0);

  // Appoint bossUser as CEO & test KPI Award auto-trigger (already crossed >=2 kits) + cooldown blocks immediate auto repeat, while adminKpiAward works without TTS
  workshop.appointWorker({ userId: 'b1', roleId: 'ceo' });
  const autoKpiEvents = events.filter((e) => e.kind === 'workshop.kpiAward' && e.reason === 'auto');
  assert.equal(autoKpiEvents.length, 1);
  const manualKpi = workshop.adminKpiAward();
  assert.equal(manualKpi.ok, true);
  assert.equal(events.filter((e) => e.kind === 'workshop.kpiAward').length, 2);
  assert.equal(spoken.filter((s) => /kpi/i.test(s)).length, 0);

  // Payroll grants +30đ and +30❤️
  const hBeforePay = session.data.players.w1.hearts;
  workshop.adminPayroll();
  assert.equal(session.data.players.w1.hearts, hBeforePay + 30);
  assert.ok(events.some((e) => e.kind === 'workshop.payroll' && e.heartsBonus === 30));

  // Slap boss: w1 spends 100 hearts to slap boss (-20đ boss, +15đ w1)
  session.data.players.w1.hearts = 120;
  const bossBeforeSlap = session.data.players.b1.productivity;
  engine.ingest({ kind: 'chat', user: w1, text: 'đánh sếp Sếp Hùng' });
  assert.equal(session.data.players.b1.productivity, Math.max(0, bossBeforeSlap - 20));
  assert.equal(session.data.players.w1.hearts, 20);
  assert.ok(events.some((e) => e.kind === 'workshop.slapBoss' && e.actor.id === 'w1' && e.boss.id === 'b1'));

  // Tag @Minh Tâm specifically targets w1 instead of top boss; unknown @tag is rejected
  session.data.players.w2.hearts = 120;
  const w1BeforeSlap = session.data.players.w1.productivity;
  engine.ingest({ kind: 'chat', user: w2, text: 'đánh @Minh Tâm' });
  assert.equal(session.data.players.w1.productivity, Math.max(0, w1BeforeSlap - 20));
  assert.equal(session.data.players.w2.hearts, 20);
  assert.ok(events.some((e) => e.kind === 'workshop.slapBoss' && e.actor.id === 'w2' && e.boss.id === 'w1'));
  const missSlap = workshop.executeSlapBoss(session.data.players.b1, '@KhongTonTai');
  assert.equal(missSlap.ok, false);

  // Cleanroom layout toggle via setSettings & admin command persists across restart
  const adminCleanRes = workshop.handleAdminCommand('đổi xưởng phòng sạch');
  assert.equal(adminCleanRes.ok, true);
  assert.equal(adminCleanRes.layoutMode, 'cleanroom');
  assert.equal(workshop.getState().layoutMode, 'cleanroom');

  // Salary raise by CEO -> bumps salaryLevel + productivity
  engine.ingest({ kind: 'chat', user: bossUser, text: 'tăng lương Minh Tâm' });
  assert.equal(session.data.players.w1.salaryLevel, 2);
  assert.ok(events.some((e) => e.kind === 'workshop.salaryRaise' && e.user.id === 'w1' && e.salaryLevel === 2));

  // Resign clears appointment and marks joined = false
  engine.ingest({ kind: 'chat', user: bossUser, text: 'nghỉ việc' });
  assert.equal(session.data.players.b1.joined, false);
  assert.equal(workshop.getState().appointments.ceo, null);
  assert.ok(events.some((e) => e.kind === 'workshop.resign' && e.user.id === 'b1'));

  workshop.dispose();

  // Persistence check across restart
  const s2 = createSession({ file: tmp('sess-v2-re') });
  const w2Inst = createWorkshop({ config: { enabled: true }, weeklyFile, getPlayers: () => s2.allPlayers() });
  assert.equal(w2Inst.getState().layoutMode, 'cleanroom');
  const { player: pW1Re } = s2.touch({ id: 'w1', uniqueId: 'minh1', name: 'Minh Tâm', avatar: '' });
  w2Inst.syncPlayerFromWeekly(pW1Re);
  assert.equal(pW1Re.contractSigned, true);
  assert.equal(pW1Re.salaryLevel, 2);
  w2Inst.dispose();
});

test('workshop: disbandWorkshop clears workers, ranks, appointments while preserving layoutMode', () => {
  const weeklyFile = tmp('weekly-disband');
  const events = [];
  const session = createSession({ file: tmp('sess-disband') });
  const workshop = createWorkshop({
    config: { enabled: true, layoutMode: 'cleanroom', autoPromote: { enabled: true } },
    weeklyFile,
    emit: (e) => events.push(e),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  const u1 = { id: 'd1', uniqueId: 'd1', name: 'An Nguyễn', avatar: '' };
  const u2 = { id: 'd2', uniqueId: 'd2', name: 'Bình Trần', avatar: '' };
  engine.ingest({ kind: 'chat', user: u1, text: 'vào ca' });
  engine.ingest({ kind: 'chat', user: u2, text: 'vào ca' });
  engine.ingest({ kind: 'gift', user: u1, gift: { id: '2', name: 'Tim', unitCoins: 300, streakable: false, repeatCount: 1, repeatEnd: true } });
  workshop.appointWorker({ userId: 'd1', roleId: 'ceo' });
  assert.ok(workshop.listWorkers().length >= 2);
  assert.equal(workshop.getState().appointments.ceo?.id, 'd1');

  const res = workshop.handleAdminCommand('giải tán xưởng');
  assert.equal(res.ok, true);
  assert.equal(res.count, 2);
  assert.ok(events.some((e) => e.kind === 'workshop.disband' && e.count === 2));
  assert.equal(workshop.listWorkers().length, 0);
  assert.equal(workshop.getState().bossRoom.length, 0);
  assert.equal(workshop.getState().appointments.ceo, null);
  assert.equal(workshop.getState().layoutMode, 'cleanroom');
  assert.equal(session.data.players.d1.productivity, 0);
  assert.equal(session.data.players.d1.rankTier, 'worker');
  assert.equal(session.data.players.d1.joined, false);

  // Returning player starts fresh from 0 points as Công nhân
  engine.ingest({ kind: 'chat', user: u1, text: 'làm lại từ đầu' });
  assert.equal(session.data.players.d1.joined, true);
  assert.equal(session.data.players.d1.rankTier, 'worker');
  assert.ok(session.data.players.d1.productivity < 50);

  workshop.dispose();
});

test('workshop: 7 gift-to-heart tiers & worker disband at high heart threshold (5000)', () => {
  const weeklyFile = tmp('weekly-gift-disband');
  const events = [];
  const session = createSession({ file: tmp('sess-gift-disband') });
  const workshop = createWorkshop({
    config: {
      enabled: true,
      layoutMode: 'cleanroom',
      giftFastTrack: { enabled: true },
      heartShop: { enabled: true, disbandCost: 5000 },
    },
    weeklyFile,
    emit: (e) => events.push(e),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
  });
  const engine = createEngine({ getRules: () => RULES, session, catalog: { learn: () => false }, emit: (e) => events.push(e), onChange: () => {}, workshop });

  assert.equal(workshop.getState().giftTiers.length, 7);
  assert.equal(workshop.getState().heartShop.disbandCost, 5000);

  const worker = { id: 'gw1', uniqueId: 'gw1', name: 'Hà Linh', avatar: '' };
  const other = { id: 'gw2', uniqueId: 'gw2', name: 'Quốc Bảo', avatar: '' };
  engine.ingest({ kind: 'chat', user: worker, text: 'vào ca' });
  engine.ingest({ kind: 'chat', user: other, text: 'vào ca' });

  // Kiểm chứng đủ 7 bậc quy đổi quà -> tim
  const expected = [
    [1, 50, 0],
    [5, 275, 0],
    [10, 600, 1],
    [30, 2100, 2],
    [100, 8000, 3],
    [300, 27000, 5],
    [1000, 100000, 10],
  ];
  for (const [coins, expHearts, expTokens] of expected) {
    session.data.players.gw1.hearts = 0;
    session.data.players.gw1.fastPunishTokens = 0;
    engine.ingest({ kind: 'gift', user: worker, gift: { id: String(coins), name: `Gift${coins}`, unitCoins: coins, streakable: false, repeatCount: 1, repeatEnd: true } });
    assert.equal(session.data.players.gw1.hearts, expHearts, `coins=${coins} -> hearts`);
    assert.equal(session.data.players.gw1.fastPunishTokens, expTokens, `coins=${coins} -> tokens`);
  }

  // Khi chưa đủ 5.000 tim -> bị từ chối và xưởng không bị giải tán
  session.data.players.gw1.hearts = 1200;
  engine.ingest({ kind: 'chat', user: worker, text: 'giải tán xưởng' });
  assert.ok(events.some((e) => e.kind === 'workshop.heartDenied' && e.cost === 5000 && e.user.id === 'gw1'));
  assert.equal(workshop.listWorkers().length, 2);

  // Đủ tim (sau quà 100 xu = 8.000 tim) -> người lao động tự giải tán xưởng thành công
  engine.ingest({ kind: 'gift', user: worker, gift: { id: '100', name: 'Vương Miện', unitCoins: 100, streakable: false, repeatCount: 1, repeatEnd: true } });
  assert.equal(session.data.players.gw1.hearts, 9200);
  engine.ingest({ kind: 'chat', user: worker, text: '6' });
  const disbandEv = events.find((e) => e.kind === 'workshop.disband' && e.actor?.id === 'gw1');
  assert.ok(disbandEv);
  assert.equal(disbandEv.cost, 5000);
  assert.equal(workshop.listWorkers().length, 0);
  assert.equal(workshop.getState().layoutMode, 'cleanroom');

  workshop.dispose();
});

test('session.pruneInactive clears 30s idle workers and resetSession clears bossRoom & appointments', () => {
  const session = createSession({ file: tmp('sess-prune'), playerTtlMs: 30000 });
  const workshop = createWorkshop({
    config: { enabled: true },
    weeklyFile: tmp('weekly-prune'),
    getPlayers: () => session.allPlayers().filter((p) => p.joined),
  });
  const base = Date.now();
  const { player: pOld } = session.touch({ id: 'old1', name: 'Cũ 1', avatar: '' });
  pOld.joined = true;
  pOld.lastActive = base - 35000;
  const { player: pNew } = session.touch({ id: 'new1', name: 'Mới 1', avatar: '' });
  pNew.joined = true;
  pNew.lastActive = base - 5000;

  const removed = session.pruneInactive(base);
  assert.deepEqual(removed, ['old1']);
  assert.equal(pOld.joined, false);
  assert.equal(pNew.joined, true);
  assert.deepEqual(session.active(50).map((p) => p.id), ['new1']);

  workshop.addProductivity(pNew, 5200, base);
  workshop.appointWorker({ userId: 'new1', roleId: 'ceo', now: base });
  assert.equal(workshop.getState().bossRoom.length, 1);
  assert.equal(workshop.getState().appointments.ceo.id, 'new1');

  workshop.resetSession();
  assert.equal(workshop.getState().bossRoom.length, 0);
  assert.equal(workshop.getState().appointments.ceo, null);
  workshop.dispose();
});

test('connector buildProxyOptions supports optional residential proxy and redacts credentials', () => {
  assert.deepEqual(buildProxyOptions(''), {});
  assert.deepEqual(buildProxyOptions('   '), {});
  const opts = buildProxyOptions('http://user:secretpass@103.1.2.3:8080');
  assert.ok(opts.webClientOptions?.agent?.http);
  assert.ok(opts.webClientOptions?.agent?.https);
  assert.ok(opts.wsClientOptions?.agent);
  assert.equal(sanitizeProxyLabel('http://user:secretpass@103.1.2.3:8080'), 'http://103.1.2.3:8080');
});
