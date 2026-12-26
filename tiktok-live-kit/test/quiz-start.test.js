import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuiz } from '../src/core/quiz.js';

const BANK = {
  getSnapshot() {
    return {
      topics: [{ id: 't1', name: 'Chủ đề 1', icon: '🏭', color: '#38bdf8' }],
      questions: [
        { id: 'q1', topic: 't1', question: 'Q1?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 0, eliminateIndices: [1, 2], hint: 'A', funFact: 'F' },
        { id: 'q2', topic: 't1', question: 'Q2?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 1, eliminateIndices: [0, 2], hint: 'B', funFact: 'F2' },
      ],
    };
  },
};

function makeQuiz() {
  let now = 1_700_000_000_000;
  const quiz = createQuiz({
    config: { intermissionMs: 5000, spinningMs: 4500, questionMs: 20000, revealMs: 8000, questionsPerBlock: 5, totalBlocks: 3 },
    bank: BANK,
    nowFn: () => now,
  });
  return {
    quiz,
    advance(ms) { now += ms; quiz.tick(); },
  };
}

test('newMatch always restarts at Trận 1 · Chặng 1 · Câu 1 and clears the per-match board', () => {
  const { quiz, advance } = makeQuiz();
  // Natural match progression reaches match 2.
  quiz.handleAction({ action: 'skip' }); // intermission -> spinning
  quiz.handleAction({ action: 'skip' }); // spinning -> question
  quiz.handleChat({ id: 'u1', name: 'An' }, 'A');
  quiz.handleAction({ action: 'skip' }); // question -> reveal
  assert.equal(quiz.getState().leaderboard.length, 1);
  // Simulate being in a later match then pressing Trận mới / Chơi lại từ đầu.
  quiz.handleAction({ action: 'newMatch' });
  let st = quiz.getState();
  assert.equal(st.matchNumber, 1);
  assert.equal(st.phase, 'intermission');
  assert.equal(st.paused, false);
  assert.equal(st.awaitingStart, false);
  assert.equal(st.blockNumber, 1);
  assert.equal(st.questionInBlock, 0);
  assert.equal(st.question, null);
  assert.equal(st.leaderboard.length, 0, 'match scores cleared');
  // Intermission countdown runs normally after the button.
  advance(5000);
  st = quiz.getState();
  assert.equal(st.phase, 'spinning');
  assert.equal(st.matchNumber, 1);
});

test('resetToStart freezes at Trận 1 until the Start button resumes the game', () => {
  const { quiz, advance } = makeQuiz();
  quiz.handleAction({ action: 'skip' });
  quiz.handleAction({ action: 'skip' });
  quiz.handleChat({ id: 'u1', name: 'An' }, 'A');
  quiz.handleAction({ action: 'skip' });
  // App re-entry (reload): immediately back to Trận 1, frozen at intermission.
  const out = quiz.handleAction({ action: 'resetToStart' });
  assert.equal(out.ok, true);
  let st = quiz.getState();
  assert.equal(st.matchNumber, 1);
  assert.equal(st.phase, 'intermission');
  assert.equal(st.paused, true);
  assert.equal(st.phaseEndsAt, null);
  assert.equal(st.timeLeftMs, 5000);
  assert.equal(st.blockNumber, 1);
  assert.equal(st.questionInBlock, 0);
  assert.equal(st.question, null);
  assert.equal(st.leaderboard.length, 0, 'scores cleared on app re-entry');
  // Game must not advance while the Start gate is open.
  advance(60000);
  st = quiz.getState();
  assert.equal(st.phase, 'intermission');
  assert.equal(st.matchNumber, 1);
  assert.equal(st.paused, true);
  // Plain resume/pause controls must not bypass the operator Start gate.
  quiz.handleAction({ action: 'resume' });
  quiz.handleAction({ action: 'pause' });
  st = quiz.getState();
  assert.equal(st.paused, true);
  assert.equal(st.phase, 'intermission');
  // Pressing Bắt đầu trò chơi sends startGame -> 5s intermission -> spinning from Trận 1.
  const started = quiz.handleAction({ action: 'startGame' });
  assert.equal(started.ok, true);
  st = quiz.getState();
  assert.equal(st.paused, false);
  assert.equal(st.awaitingStart, false);
  assert.equal(st.matchNumber, 1);
  assert.equal(st.phase, 'intermission');
  assert.equal(st.timeLeftMs, 5000);
  advance(5000);
  st = quiz.getState();
  assert.equal(st.phase, 'spinning');
  assert.equal(st.matchNumber, 1);
  assert.equal(st.blockNumber, 1);
  assert.equal(st.questionInBlock, 1);
});

test('newMatch and resetToStart leave a finalized award screen while keeping its snapshot', () => {
  const { quiz } = makeQuiz();
  quiz.handleAction({ action: 'skip' }); // spinning
  quiz.handleAction({ action: 'skip' }); // question
  quiz.handleChat({ id: 'u1', name: 'An' }, 'A');
  quiz.handleAction({ action: 'skip' }); // reveal
  assert.equal(quiz.handleAction({ action: 'finalizeReward' }).ok, true);
  let st = quiz.getState();
  assert.equal(st.rewardSession.finalized, true);
  assert.equal(st.rewardHistory.length, 1);
  const firstFinalId = st.rewardFinal.id;

  quiz.handleAction({ action: 'newMatch' });
  st = quiz.getState();
  assert.equal(st.matchNumber, 1);
  assert.equal(st.rewardSession.finalized, false, 'restart must uncover the live Trận 1 screen');
  assert.equal(st.rewardSession.number, 2);
  assert.equal(st.rewardFinal.id, firstFinalId, 'finalized snapshot kept for review');
  assert.equal(st.rewardHistory.length, 1);

  // Finalize the fresh session, then simulate reopening the APP.
  assert.equal(quiz.handleAction({ action: 'finalizeReward' }).ok, true);
  quiz.handleAction({ action: 'resetToStart' });
  st = quiz.getState();
  assert.equal(st.matchNumber, 1);
  assert.equal(st.phase, 'intermission');
  assert.equal(st.paused, true);
  assert.equal(st.rewardSession.finalized, false);
  assert.equal(st.rewardSession.number, 3);
  assert.equal(st.rewardHistory.length, 2);
});
