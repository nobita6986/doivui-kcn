import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createQuiz } from '../src/core/quiz.js';
import { createEngine } from '../src/core/engine.js';
import { createSession } from '../src/core/session.js';

function tmpDir(prefix = 'quiz-reward-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const BANK = {
  getSnapshot() {
    return {
      topics: [{ id: 't1', name: 'Chủ đề 1', icon: '🏭', color: '#38bdf8' }],
      questions: [
        { id: 'q1', topic: 't1', question: 'Câu hỏi?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 0, eliminateIndices: [1, 2], hint: 'A', funFact: 'F' },
      ],
    };
  },
};

function makeQuiz(extra = {}) {
  const dir = extra.dir || tmpDir();
  let now = 1_700_000_000_000;
  const events = [];
  const quiz = createQuiz({
    config: { intermissionMs: 5000, spinningMs: 4500, questionMs: 20000, revealMs: 8000, leaderboardMs: 7000, podiumMs: 12000, questionsPerBlock: 10, totalBlocks: 5 },
    bank: BANK,
    weeklyFile: path.join(dir, 'weekly.json'),
    rewardFile: path.join(dir, 'reward.json'),
    emit: (ev) => events.push(ev),
    speak: () => {},
    nowFn: () => { now += 1; return now; },
    ...extra,
  });
  // Move from intermission → spinning → question.
  const toQuestion = () => {
    quiz.handleAction({ action: 'skip' });
    quiz.handleAction({ action: 'skip' });
  };
  return { quiz, dir, events, toQuestion };
}

test('reward board: separate session data, one credit per viewer per graded round, id-based rename, ties share rank, simulated excluded', () => {
  const { quiz, toQuestion } = makeQuiz();
  toQuestion();

  // Round 1 — u1 votes twice (second ignored), u4 wrong, demo simulated.
  quiz.handleChat({ id: 'u1', name: 'An', uniqueId: 'an_tk' }, 'A');
  quiz.handleChat({ id: 'u1', name: 'An', uniqueId: 'an_tk' }, 'A');
  quiz.handleChat({ id: 'u1', name: 'An', uniqueId: 'an_tk' }, 'B');
  quiz.handleChat({ id: 'u2', name: 'Bình', uniqueId: 'binh_tk' }, 'A');
  quiz.handleChat({ id: 'u3', name: 'Chi', uniqueId: 'chi_tk' }, 'A');
  quiz.handleChat({ id: 'u4', name: 'Dũng', uniqueId: 'dung_tk' }, 'B');
  quiz.handleChat({ id: 'demo1', name: 'Demo', uniqueId: 'demo1' }, 'A', { simulated: true });
  quiz.handleAction({ action: 'skip' }); // grade → reveal

  let st = quiz.getState();
  assert.equal(st.phase, 'reveal');
  assert.equal(st.rewardLeaderboard.length, 3, 'only real correct viewers are credited');
  assert.deepEqual(st.rewardLeaderboard.map((p) => p.id), ['u1', 'u2', 'u3']);
  assert.ok(st.rewardLeaderboard.every((p) => p.correctCount === 1 && p.rank === 1), 'ties share rank 1');
  assert.equal(st.rewardLeaderboard[0].username, 'an_tk');
  assert.equal(st.rewardLeaderboard[0].handle, '@an_tk');
  assert.equal(st.rewardLeaderboard.find((p) => p.id === 'demo1'), undefined, 'simulated demo viewer not in giveaway board');
  assert.equal(st.rewardLeaderboard.find((p) => p.id === 'u4'), undefined, 'wrong answer not listed');
  assert.equal(st.rewardTop5.length, 3);
  assert.equal(st.rewardSession.number, 1);
  assert.equal(st.rewardSession.finalized, false);
  // Existing per-match and weekly boards remain in place.
  assert.ok(st.leaderboard.some((p) => p.id === 'u1' && p.correctCount === 1));
  assert.ok(st.weeklyTop.some((p) => p.id === 'u1'));

  // Round 2 — u1 renames (same id → same row, no split), u2 wrong, u3/u4/u5 correct.
  quiz.handleAction({ action: 'skip' }); // reveal → spinning
  quiz.handleAction({ action: 'skip' }); // spinning → question
  quiz.handleChat({ id: 'u1', name: 'An Mới', uniqueId: 'an_tk' }, 'A');
  quiz.handleChat({ id: 'u2', name: 'Bình', uniqueId: 'binh_tk' }, 'B');
  quiz.handleChat({ id: 'u3', name: 'Chi', uniqueId: 'chi_tk' }, 'A');
  quiz.handleChat({ id: 'u4', name: 'Dũng', uniqueId: 'dung_tk' }, 'A');
  quiz.handleChat({ id: 'u5', name: 'Em', uniqueId: 'em_tk' }, 'A');
  quiz.handleAction({ action: 'skip' }); // reveal

  st = quiz.getState();
  assert.equal(st.rewardLeaderboard.length, 5);
  assert.equal(st.rewardLeaderboard.filter((p) => p.id === 'u1').length, 1, 'renamed viewer stays one row by id');
  const byId = Object.fromEntries(st.rewardLeaderboard.map((p) => [p.id, p]));
  assert.equal(byId.u1.name, 'An Mới');
  assert.equal(byId.u1.correctCount, 2);
  assert.equal(byId.u3.correctCount, 2);
  assert.equal(byId.u2.correctCount, 1);
  assert.equal(byId.u4.correctCount, 1);
  assert.equal(byId.u5.correctCount, 1);
  assert.equal(byId.u1.rank, 1);
  assert.equal(byId.u3.rank, 1);
  assert.equal(byId.u2.rank, 3, 'next distinct count takes competition rank 3 after a two-way tie at 1');
  assert.equal(byId.u4.rank, 3);
  assert.equal(byId.u5.rank, 3);

  // New match returns to Trận 1, resets per-match players, but keeps the LIVE reward board.
  quiz.handleAction({ action: 'newMatch' });
  st = quiz.getState();
  assert.equal(st.matchNumber, 1);
  assert.equal(st.leaderboard.length, 0, 'per-match board cleared');
  assert.equal(st.rewardLeaderboard.length, 5, 'reward board survives new match');
  assert.equal(st.rewardLeaderboard.find((p) => p.id === 'u1').correctCount, 2);

  // Round in the restarted Trận 1 still adds to the same LIVE session board.
  quiz.handleAction({ action: 'skip' }); // intermission → spinning
  quiz.handleAction({ action: 'skip' }); // spinning → question
  quiz.handleChat({ id: 'u1', name: 'An Mới', uniqueId: 'an_tk' }, 'A');
  quiz.handleChat({ id: 'u3', name: 'Chi', uniqueId: 'chi_tk' }, 'B');
  quiz.handleChat({ id: 'u6', name: 'Phong', uniqueId: 'phong_tk' }, 'A');
  quiz.handleAction({ action: 'skip' }); // reveal
  st = quiz.getState();
  assert.equal(st.rewardLeaderboard.find((p) => p.id === 'u1').correctCount, 3);
  assert.equal(st.rewardLeaderboard.find((p) => p.id === 'u3').correctCount, 2);
  assert.equal(st.rewardLeaderboard.find((p) => p.id === 'u6').correctCount, 1);

  // Simulated/demo answers never touch the giveaway board.
  quiz.handleAction({ action: 'skip' }); // spinning
  quiz.handleAction({ action: 'skip' }); // question
  quiz.handleChat({ id: 'demo2', name: 'Demo 2', uniqueId: 'demo2' }, 'A', { simulated: true });
  quiz.handleAction({ action: 'skip' }); // reveal
  st = quiz.getState();
  assert.equal(st.rewardLeaderboard.find((p) => p.id === 'demo2'), undefined);
  assert.equal(st.rewardLeaderboard.reduce((sum, p) => sum + p.correctCount, 0), 3 + 1 + 2 + 1 + 1 + 1, 'no demo credit added');
});

test('reward board persists across restart, finalize is gated after grading, snapshots & history survive new session', () => {
  const dir = tmpDir();
  const first = makeQuiz({ dir });
  const { quiz, events, toQuestion } = first;
  toQuestion();
  for (let i = 1; i <= 7; i += 1) {
    quiz.handleChat({ id: `u${i}`, name: `Người ${i}`, uniqueId: `tk${i}` }, 'A');
  }
  quiz.handleChat({ id: 'zero', name: 'Sai', uniqueId: 'zero_tk' }, 'B');
  quiz.handleAction({ action: 'skip' }); // reveal

  let st = quiz.getState();
  assert.equal(st.rewardLeaderboard.length, 7);
  assert.equal(st.rewardTop5.length, 5, 'top 5 capped at 5');
  assert.ok(st.rewardLeaderboard.every((p) => p.rank === 1), 'seven-way tie is all rank 1');

  // Restart/reconnect simulation: new instance loads the same reward file.
  const reloaded = makeQuiz({ dir });
  const stReloaded = reloaded.quiz.getState();
  assert.equal(stReloaded.rewardLeaderboard.length, 7);
  assert.equal(stReloaded.rewardSession.number, 1);
  assert.deepEqual(stReloaded.rewardTop5.map((p) => p.id), st.rewardTop5.map((p) => p.id));

  // Cannot finalize while a question is still being answered.
  quiz.handleAction({ action: 'skip' }); // spinning
  quiz.handleAction({ action: 'skip' }); // question
  let out = quiz.handleAction({ action: 'finalizeReward' });
  assert.equal(out.ok, false);
  assert.match(out.error, /chấm.*xong|câu/i);
  assert.equal(quiz.getState().rewardFinal, null);

  // Grade current question (u1 correct again), then finalize.
  quiz.handleChat({ id: 'u1', name: 'Người 1', uniqueId: 'tk1' }, 'A');
  quiz.handleAction({ action: 'skip' }); // reveal
  out = quiz.handleAction({ action: 'finalizeReward' });
  assert.equal(out.ok, true);
  const snap = out.snapshot;
  assert.equal(snap.entries.length, 7);
  assert.equal(snap.top5.length, 5);
  assert.equal(snap.entries[0].id, 'u1');
  assert.equal(snap.entries[0].correctCount, 2);
  assert.equal(snap.entries[0].rank, 1);
  assert.equal(snap.entries[0].name, 'Người 1');
  assert.equal(snap.entries[0].username, 'tk1');
  assert.equal(snap.entries[0].handle, '@tk1');
  assert.equal(snap.entries.findIndex((p) => p.id === 'u1'), 0);
  assert.ok(snap.entries.every((p) => 'rank' in p && 'name' in p && 'username' in p && 'correctCount' in p));
  assert.equal(snap.entries.find((p) => p.id === 'zero'), undefined);
  st = quiz.getState();
  assert.equal(st.rewardSession.finalized, true);
  assert.deepEqual(st.rewardFinal, snap);
  assert.equal(st.rewardHistory.length, 1);
  assert.ok(events.some((e) => e.kind === 'quiz.rewardFinalized' && e.snapshot.id === snap.id));

  // Repeated finalize is idempotent and does not duplicate history.
  out = quiz.handleAction({ action: 'finalizeReward' });
  assert.equal(out.ok, true);
  assert.equal(out.alreadyFinalized, true);
  assert.equal(quiz.getState().rewardHistory.length, 1);

  // Finalized session is frozen: later correct answers do not mutate the finalized board.
  quiz.handleAction({ action: 'skip' }); // spinning
  quiz.handleAction({ action: 'skip' }); // question
  quiz.handleChat({ id: 'zero', name: 'Sai', uniqueId: 'zero_tk' }, 'A');
  quiz.handleAction({ action: 'skip' }); // reveal
  st = quiz.getState();
  assert.equal(st.rewardLeaderboard.length, 7);
  assert.equal(st.rewardLeaderboard.find((p) => p.id === 'zero'), undefined);
  assert.deepEqual(st.rewardFinal, snap);

  // New reward session starts the live board from 0 and keeps the finalized snapshot.
  out = quiz.handleAction({ action: 'newRewardSession' });
  assert.equal(out.ok, true);
  assert.equal(out.session.number, 2);
  assert.equal(out.previousFinal.id, snap.id);
  st = quiz.getState();
  assert.equal(st.rewardSession.number, 2);
  assert.equal(st.rewardSession.finalized, false);
  assert.equal(st.rewardLeaderboard.length, 0);
  assert.equal(st.rewardTop5.length, 0);
  assert.equal(st.rewardFinal.id, snap.id, 'previous final kept for review');
  assert.equal(st.rewardHistory.length, 1);

  // Score a fresh session and finalize it; both snapshots remain reviewable.
  quiz.handleAction({ action: 'skip' }); // intermission → spinning
  quiz.handleAction({ action: 'skip' }); // spinning → question
  quiz.handleChat({ id: 'u1', name: 'Người 1', uniqueId: 'tk1' }, 'A');
  quiz.handleChat({ id: 'u2', name: 'Người 2', uniqueId: 'tk2' }, 'A');
  quiz.handleAction({ action: 'skip' }); // reveal
  out = quiz.handleAction({ action: 'finalizeReward' });
  assert.equal(out.ok, true);
  assert.equal(out.snapshot.sessionNumber, 2);
  assert.equal(out.snapshot.entries.length, 2);
  assert.equal(out.snapshot.entries[0].correctCount, 1, 'new session starts from 0');
  st = quiz.getState();
  assert.equal(st.rewardHistory.length, 2);
  assert.equal(st.rewardHistory[0].sessionNumber, 2, 'newest final first');
  assert.equal(st.rewardHistory[1].id, snap.id, 'older final retained');
  assert.equal(st.rewardFinal.sessionNumber, 2);

  // Both finalized snapshots + active session survive another restart.
  const again = makeQuiz({ dir });
  const stAgain = again.quiz.getState();
  assert.equal(stAgain.rewardSession.number, 2);
  assert.equal(stAgain.rewardSession.finalized, true);
  assert.equal(stAgain.rewardHistory.length, 2);
  assert.equal(stAgain.rewardHistory[1].id, snap.id);
});

test('reward board ignores simulated events while engine still feeds the game', () => {
  const { quiz, toQuestion } = makeQuiz();
  const calls = [];
  const fakeQuiz = {
    handleChat(p, text, opts) { calls.push({ id: p.id, text, opts }); },
    handleLike() {}, handleShare() {}, handleGift() {}, handleAction() {}, getState() { return {}; }, tick() {}, reloadBank() {}, resetMatch() {},
  };
  const engine = createEngine({
    getRules: () => ({ joinMode: 'all', chatCommands: [], gifts: [] }),
    session: {
      touch: (u) => ({ player: { ...u, joined: false }, isNew: false }),
      bump: () => [],
      addCoins: () => null,
      rankOf: () => 0,
      setViewers: () => {},
    },
    catalog: { learn: () => false },
    emit: () => {},
    onChange: () => {},
    quiz: fakeQuiz,
  });
  engine.ingest({ kind: 'chat', eventId: 'e1', user: { id: 'demo1', uniqueId: 'demo1', name: 'Demo' }, text: 'A' }, { simulated: true });
  engine.ingest({ kind: 'chat', eventId: 'e2', user: { id: 'real1', uniqueId: 'real1', name: 'Real' }, text: 'A' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].opts.simulated, true);
  assert.equal(calls[1].opts.simulated, false);

  // End-to-end through handleChat: simulated vs real.
  toQuestion();
  quiz.handleChat({ id: 'demo1', name: 'Demo', uniqueId: 'demo1' }, 'A', { simulated: true });
  quiz.handleChat({ id: 'real1', name: 'Real', uniqueId: 'real1' }, 'A');
  quiz.handleAction({ action: 'skip' });
  const st = quiz.getState();
  assert.deepEqual(st.rewardLeaderboard.map((p) => p.id), ['real1']);
});

test('engine chat keeps viewer uniqueId in session for reward username/handle', () => {
  const { quiz, dir, toQuestion } = makeQuiz();
  const session = createSession({ file: path.join(dir, 'session.json'), titles: [], goals: [] });
  const engine = createEngine({
    getRules: () => ({ joinMode: 'all', chatCommands: [], gifts: [] }),
    session,
    catalog: { learn: () => false },
    emit: () => {},
    onChange: () => {},
    quiz,
  });
  toQuestion();
  engine.ingest({ kind: 'chat', eventId: 'e1', user: { id: 'real-1', uniqueId: '@real_handle', name: 'Real Name', avatar: '' }, text: 'A' });
  quiz.handleAction({ action: 'skip' });
  const st = quiz.getState();
  const row = st.rewardLeaderboard.find((p) => p.id === 'real-1');
  assert.ok(row);
  assert.equal(row.username, 'real_handle');
  assert.equal(row.handle, '@real_handle');
});

test('admin UI (quiz-admin + mobile menu) exposes Chốt trao quà, new session, full list and final snapshots', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const admin = fs.readFileSync(path.join(root, 'public/quiz-admin/index.html'), 'utf8');
  assert.match(admin, /id="btnFinalizeReward"[^>]*>🏆 Chốt trao quà</);
  assert.match(admin, /id="btnNewRewardSession"/);
  assert.match(admin, /id="rewardCurrentList"/);
  assert.match(admin, /id="rewardFinalList"/);
  assert.match(admin, /id="rewardHistorySelect"/);
  assert.match(admin, /quizAction\('finalizeReward'/);
  assert.match(admin, /quizAction\('newRewardSession'/);
  assert.match(admin, /q\.rewardLeaderboard/);
  assert.match(admin, /q\.rewardHistory/);
  const adminScript = admin.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';
  assert.ok(adminScript.length > 1000);
  assert.doesNotThrow(() => new vm.Script(adminScript, { filename: 'quiz-admin/index.html' }));

  const mobile = fs.readFileSync(path.join(root, 'public/mobile/index.html'), 'utf8');
  const inlineScript = mobile.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';
  assert.match(mobile, /data-qact="finalizeReward"[^>]*id="btnFinalizeReward"[^>]*>🏆 Chốt trao quà</);
  assert.match(mobile, /data-qact="newRewardSession"[^>]*id="btnNewRewardSession"/);
  assert.match(mobile, /id="rewardList"/);
  assert.match(mobile, /id="rewardHistorySelect"/);
  assert.match(mobile, /id="rewardFinalList"/);
  assert.match(inlineScript, /action === 'finalizeReward'/);
  assert.match(inlineScript, /action === 'newRewardSession'/);
  assert.match(inlineScript, /renderQuizReward\(q\)/);
  assert.match(inlineScript, /q\.rewardLeaderboard/);
  assert.doesNotThrow(() => new vm.Script(inlineScript, { filename: 'mobile/index.html' }));
});

test('admin newMatch controls are single-flight so one confirmation creates one match', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const admin = fs.readFileSync(path.join(root, 'public/quiz-admin/index.html'), 'utf8');
  const adminScript = admin.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';
  assert.match(admin, /data-qact="newMatch"/);
  assert.match(admin, /const actionBusy = new Set\(\);/);
  assert.match(adminScript, /if \(actionBusy\.has\(action\)\) return null;/);
  assert.match(adminScript, /if \(actionBusy\.has\(act\)\) return;/);
  assert.match(adminScript, /btn\.setAttribute\('aria-busy', 'true'\)/);
  assert.match(adminScript, /btn\.disabled = true;/);
  assert.doesNotThrow(() => new vm.Script(adminScript, { filename: 'quiz-admin/index.html' }));
});
