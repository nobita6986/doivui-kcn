import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createQuizBank, parseCsv, toCsv, isPrivateIp, resolveAndValidateHttpsUrl } from '../src/core/quiz-bank.js';
import { createQuiz, parseAnswerChoice } from '../src/core/quiz.js';

function tmpDir(prefix = 'quiz-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const SEED_PATH = path.resolve(import.meta.dirname, '../../xuong-soi-kinh/themes/thanh-pho-kcn/questions.json');

test('parseAnswerChoice: accepts valid A-D/1-4 variants and rejects normal Vietnamese words', () => {
  assert.equal(parseAnswerChoice('A'), 0);
  assert.equal(parseAnswerChoice('b'), 1);
  assert.equal(parseAnswerChoice('C.'), 2);
  assert.equal(parseAnswerChoice('d!'), 3);
  assert.equal(parseAnswerChoice('1'), 0);
  assert.equal(parseAnswerChoice('2'), 1);
  assert.equal(parseAnswerChoice('3'), 2);
  assert.equal(parseAnswerChoice('4'), 3);
  assert.equal(parseAnswerChoice('chon A'), 0);
  assert.equal(parseAnswerChoice('chọn b!'), 1);
  assert.equal(parseAnswerChoice('đáp án B'), 1);
  assert.equal(parseAnswerChoice('dap an 4'), 3);
  assert.equal(parseAnswerChoice('(C)'), 2);
  assert.equal(parseAnswerChoice('a!!'), 0);

  // Rejects words & ambiguous phrases
  assert.equal(parseAnswerChoice('anh'), null);
  assert.equal(parseAnswerChoice('bao'), null);
  assert.equal(parseAnswerChoice('cá'), null);
  assert.equal(parseAnswerChoice('đáp án anh'), null);
  assert.equal(parseAnswerChoice('A B'), null);
  assert.equal(parseAnswerChoice('12'), null);
  assert.equal(parseAnswerChoice(''), null);
  assert.equal(parseAnswerChoice(null), null);
});

test('quiz narration reads full English sentences and company names without changing the question bank', () => {
  const q = {
    id: 'english', topic: 't1', question: 'Which company operates the factory?',
    options: ['OPTRONTEC, Samyoung và VITALINK', 'Day shift', 'Night shift', 'Wear protective clothing.'],
    correctIndex: 0,
  };
  const spoken = [];
  let now = 0;
  const quiz = createQuiz({
    config: {
      intermissionMs: 10, spinningMs: 10, questionMs: 10, revealMs: 10,
      narration: { english: { Optrontec: 'Optron Tech', Samyoung: 'Sam Young', Vitalink: 'Vita Link' } },
    },
    bank: { getSnapshot: () => ({ questions: [q] }) },
    nowFn: () => now,
    speak: (text, meta) => spoken.push({ text, ...meta }),
  });
  function advance() {
    now += 10;
    quiz.tick();
  }

  advance();
  assert.equal(spoken.length, 0, 'the wheel does not read the question early');
  advance();
  const state = quiz.getState();
  assert.equal(state.question.text, q.question);
  assert.deepEqual(state.question.options, q.options);
  assert.equal(state.question.correctIndex, null);
  assert.equal(spoken[0].narrationKey, state.narrationKey);
  assert.deepEqual(spoken[0].segments, [
    { lang: 'vi', text: 'Câu 1.' },
    { lang: 'en', text: `${q.question} A: Optron Tech, Sam Young and Vita Link. B: Day shift. C: Night shift. D: Wear protective clothing.` },
  ]);

  advance();
  assert.equal(spoken[1].narrationKey, quiz.narrationKey());
  assert.notEqual(spoken[1].narrationKey, spoken[0].narrationKey);
  assert.deepEqual(spoken[1].segments, [
    { lang: 'vi', text: 'Đáp án đúng là A:' },
    { lang: 'en', text: 'Optron Tech, Sam Young and Vita Link.' },
  ]);
  assert.equal(quiz.getState().question.correctIndex, 0);
});

test('KCN narration stays in one Vietnamese voice and localizes only the spoken text', () => {
  const { quiz: config } = JSON.parse(fs.readFileSync(path.join(path.dirname(SEED_PATH), 'theme.json'), 'utf8'));
  const q = {
    id: 'vi-voice',
    topic: 't1',
    question: 'Nhóm nào gồm ba công ty có môi trường phòng sạch?',
    options: ['LG (Display / Innotek)', 'Day shift', 'Night shift', 'OPTRONTEC, Samyoung và VITALINK'],
    correctIndex: 3,
    hint: 'Dùng để đối chiếu thông tin cá nhân và check-in tại cổng bảo vệ.',
  };
  const spoken = [];
  const quiz = createQuiz({
    config,
    bank: { getSnapshot: () => ({ questions: [q] }) },
    speak: (text, meta) => spoken.push({ text, ...meta }),
  });
  quiz.handleAction({ action: 'skip' });
  quiz.handleAction({ action: 'skip' });
  assert.deepEqual(quiz.getState().question.options, q.options);
  assert.equal(quiz.getState().question.text, q.question);
  assert.equal(quiz.getState().question.correctIndex, null);
  assert.deepEqual(spoken[0].segments, [{
    lang: 'vi',
    text: `Câu 1. ${q.question} A: Eo Gi, mảng màn hình và In Nô Téc. B: ca ngày. C: ca đêm. D: Ốp trôn téc, Sam Yâng và Vi ta linh.`,
  }]);

  quiz.handleAction({ action: 'hint' });
  assert.equal(quiz.getState().question.hint, q.hint);
  assert.deepEqual(spoken[1].segments, [{
    lang: 'vi',
    text: 'Gợi ý dành cho cả phòng: Dùng để đối chiếu thông tin cá nhân và làm thủ tục qua cổng bảo vệ.',
  }]);
  quiz.handleAction({ action: 'skip' });
  assert.equal(quiz.getState().question.correctIndex, 3);
  assert.deepEqual(spoken[2].segments, [{
    lang: 'vi',
    text: 'Đáp án đúng là D: Ốp trôn téc, Sam Yâng và Vi ta linh.',
  }]);
});

test('quiz narration points to displayed letter puzzles instead of spelling the clues', () => {
  let now = 0;
  const spoken = [];
  const q = {
    id: 'puzzle', topic: 't1', question: 'Tên công ty nào khớp mẫu _ _ T _ _ _ T _ _ (9 ký tự)?',
    options: ['Vitalink', 'Dongyang', 'Innovation', 'OPTRONTEC'], correctIndex: 3,
  };
  const quiz = createQuiz({
    config: { intermissionMs: 10, spinningMs: 10, narration: { english: { Optrontec: 'Optron Tech' } } },
    bank: { getSnapshot: () => ({ questions: [q] }) },
    nowFn: () => now,
    speak: (text) => spoken.push(text),
  });
  now = 10;
  quiz.tick();
  now = 20;
  quiz.tick();
  assert.equal(quiz.getState().question.text, q.question);
  assert.match(spoken[0], /khớp mẫu trên màn hình \(9 ký tự\)\?/);
  assert.doesNotMatch(spoken[0], /_/);
});

test('quiz gives long narration time to finish only in the matching phase', () => {
  const bank = { getSnapshot: () => ({
    questions: [{ id: 'q1', topic: 't1', question: 'Which company?', options: ['A1', 'B1', 'C1', 'D1'], correctIndex: 0 }],
  }) };
  let now = 0;
  const quiz = createQuiz({ config: { narration: {} }, bank, nowFn: () => now });
  quiz.handleAction({ action: 'skip' });
  quiz.handleAction({ action: 'skip' });
  assert.equal(quiz.getState().timeLeftMs, 20000);
  const questionKey = quiz.narrationKey();

  now = 500;
  quiz.allowNarrationToFinish(questionKey, 10000);
  assert.equal(quiz.getState().timeLeftMs, 19500, 'short audio keeps the original deadline');
  quiz.allowNarrationToFinish(questionKey, 27000);
  assert.equal(quiz.getState().timeLeftMs, 28000);
  assert.equal(quiz.getState().questionDurationMs, 28500);
  now = 20000;
  quiz.tick();
  assert.equal(quiz.getState().phase, 'question');
  now = 28500;
  quiz.tick();
  assert.equal(quiz.getState().phase, 'reveal');
  quiz.allowNarrationToFinish(questionKey, 27000);
  assert.equal(quiz.getState().timeLeftMs, 8000, 'a late question clip cannot extend the reveal');
  quiz.allowNarrationToFinish(quiz.narrationKey(), 7900);
  assert.equal(quiz.getState().timeLeftMs, 8900);
});

test('a break holds the same round, rejects votes and does not count toward response speed', () => {
  const q = { id: 'break', topic: 't1', question: 'Chọn A?', options: ['A1', 'B1', 'C1', 'D1'], correctIndex: 0 };
  let now = 0;
  const quiz = createQuiz({
    config: { narration: {} },
    bank: { getSnapshot: () => ({ questions: [q] }) },
    nowFn: () => now,
  });
  quiz.handleAction({ action: 'skip' });
  quiz.handleAction({ action: 'skip' });
  const key = quiz.narrationKey();
  now = 1000;
  assert.equal(quiz.handleChat({ id: 'before' }, 'A'), 0);
  now = 4000;
  assert.equal(quiz.handleAction({ action: 'pause' }).state.timeLeftMs, 16000);

  now = 64000;
  quiz.tick();
  quiz.handleAction({ action: 'pause' });
  assert.equal(quiz.handleChat({ id: 'after' }, 'D'), null);
  assert.equal(quiz.getState().phase, 'question');
  assert.deepEqual(quiz.getState().optionCounts, [1, 0, 0, 0]);
  assert.equal(quiz.getState().timeLeftMs, 16000);
  assert.equal(quiz.narrationKey(), key);

  assert.equal(quiz.handleAction({ action: 'resume' }).state.timeLeftMs, 16000);
  now = 65500;
  quiz.handleAction({ action: 'resume' });
  assert.equal(quiz.handleChat({ id: 'after' }, 'A'), 0);
  assert.equal(quiz.narrationKey(), key);
  now = 80000;
  quiz.tick();
  const reveal = quiz.getState();
  assert.equal(reveal.phase, 'reveal');
  assert.equal(reveal.correctSolverCount, 2);
  assert.deepEqual(reveal.fastestSolvers.map(({ id, elapsedMs }) => [id, elapsedMs]), [['before', 1000], ['after', 5500]]);
});

test('narration synthesized during a break extends the clock only after resume', () => {
  const q = { id: 'long', topic: 't1', question: 'Câu hỏi dài?', options: ['A1', 'B1', 'C1', 'D1'], correctIndex: 0 };
  let now = 0;
  const quiz = createQuiz({
    config: { narration: {} },
    bank: { getSnapshot: () => ({ questions: [q] }) },
    nowFn: () => now,
  });
  quiz.handleAction({ action: 'skip' });
  quiz.handleAction({ action: 'skip' });
  const key = quiz.narrationKey();
  now = 2000;
  quiz.handleAction({ action: 'pause' });
  now = 4000;
  quiz.allowNarrationToFinish(key, 24000);
  assert.equal(quiz.getState().timeLeftMs, 18000);
  assert.equal(quiz.getState().questionDurationMs, 20000);
  now = 8000;
  const resumed = quiz.handleAction({ action: 'resume' }).state;
  assert.equal(resumed.narrationKey, key);
  assert.equal(resumed.timeLeftMs, 25000);
  assert.equal(resumed.questionDurationMs, 27000);
});

test('seed questions.json exists with 6 topics and 10 valid KCN questions', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'quiz-bank.json');
  const bank = createQuizBank({ file, seedFile: SEED_PATH });
  const snap = bank.getSnapshot();
  assert.equal(snap.topics.length, 6);
  assert.equal(snap.questions.length, 10);
  assert.ok(fs.existsSync(file), 'persisted bank file from seed');
  for (const q of snap.questions) {
    assert.equal(q.options.length, 4);
    assert.ok(q.correctIndex >= 0 && q.correctIndex <= 3);
    assert.equal(q.eliminateIndices.length, 2);
    assert.ok(!q.eliminateIndices.includes(q.correctIndex));
    assert.notEqual(q.eliminateIndices[0], q.eliminateIndices[1]);
    assert.ok(q.hint.length > 0);
    assert.ok(q.funFact.length > 0);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('createQuizBank: CRUD + onUpdate + resetToSeed + CSV BOM roundtrip', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'bank.json');
  const updates = [];
  const bank = createQuizBank({ file, seedFile: SEED_PATH, onUpdate: (s) => updates.push(s.stats.totalQuestions) });

  // Add
  const added = bank.addQuestion({
    id: 'test_q1',
    topic: 'bac_ninh',
    question: 'KCN nào ở Bắc Ninh có nhà máy Canon?',
    options: ['Quế Võ', 'Tiên Sơn', 'Yên Phong', 'Cả A và B'],
    correctIndex: 3,
    hint: 'Có cả Quế Võ và Tiên Sơn.',
    funFact: 'HR Partner tuyển dụng miễn phí 100%.',
  });
  assert.equal(added.ok, true);
  assert.equal(added.stats.totalQuestions, 11);
  assert.equal(added.question.eliminateIndices.length, 2);
  assert.ok(!added.question.eliminateIndices.includes(3));

  // Update
  const updated = bank.updateQuestion('test_q1', { question: 'Câu hỏi đã cập nhật?', correctIndex: 0 });
  assert.equal(updated.ok, true);
  assert.equal(updated.question.question, 'Câu hỏi đã cập nhật?');
  assert.equal(updated.question.correctIndex, 0);
  assert.ok(!updated.question.eliminateIndices.includes(0));

  // CSV export includes UTF-8 BOM & RFC-4180 escaping
  const csv = bank.exportData('csv');
  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM');
  const parsed = parseCsv(csv);
  assert.equal(parsed.length, 11);
  assert.equal(parsed.find((r) => r.id === 'test_q1').correct, 'A');

  // Re-export helper roundtrip with comma & quotes
  const specialCsv = toCsv({
    topics: [{ id: 't1', name: 'Chủ đề, "đặc biệt"', icon: '⭐', color: '#38bdf8' }],
    questions: [{
      id: 's1', topic: 't1', question: 'Câu hỏi có dấu phẩy, và "ngoặc kép"?',
      options: ['1,000', '2,000', '3,000', '4,000'], correctIndex: 2, hint: 'Gợi ý, A', funFact: 'Sự thật "hay"',
    }],
  });
  const round = parseCsv(specialCsv);
  assert.equal(round[0].question, 'Câu hỏi có dấu phẩy, và "ngoặc kép"?');
  assert.equal(round[0].option_c, '3,000');
  assert.equal(round[0].correct, 'C');

  // Delete
  const deleted = bank.deleteQuestion('test_q1');
  assert.equal(deleted.ok, true);
  assert.equal(deleted.stats.totalQuestions, 10);

  // Set topics
  const st = bank.setTopics([{ id: 'new_t', name: 'Mới', icon: '🔥', color: '#f97316' }]);
  assert.equal(st.ok, true);
  assert.equal(bank.getSnapshot().topics.length, 1);

  // Reset to seed
  const reset = bank.resetToSeed();
  assert.equal(reset.ok, true);
  assert.equal(reset.stats.totalTopics, 6);
  assert.equal(reset.stats.totalQuestions, 10);
  assert.ok(updates.length >= 5);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('createQuizBank: CSV & JSON importData (merge vs replace, auto-create topic, validation)', () => {
  const dir = tmpDir();
  const bank = createQuizBank({ file: path.join(dir, 'bank.json'), seedFile: SEED_PATH });

  // CSV merge with numeric 1-4 and letter A-D, auto-creating missing topic
  const csvInput = [
    'id,topic,topic_name,question,option_a,option_b,option_c,option_d,correct,hint,fun_fact',
    'imp_1,hai_duong,KCN Hải Dương,KCN Đại An nằm ở tỉnh nào?,Bắc Ninh,Hải Dương,Hưng Yên,Hà Nam,2,Tỉnh có bánh đậu xanh,Miễn phí',
    'imp_2,hai_duong,KCN Hải Dương,Hải Dương giáp tỉnh nào?,Quảng Ninh,Cà Mau,Đà Nẵng,Cần Thơ,a,Miền Bắc,HR Partner',
    'bad_row,hai_duong,,Thiếu đáp án,A,B,C,,B,,',
  ].join('\n');

  const resCsv = bank.importData({ format: 'csv', data: csvInput, mode: 'merge' });
  assert.equal(resCsv.ok, true);
  assert.equal(resCsv.added, 2);
  assert.equal(resCsv.skipped, 1);
  assert.equal(resCsv.errors.length, 1);
  assert.equal(resCsv.stats.totalQuestions, 12);
  assert.ok(bank.getSnapshot().topics.some((t) => t.id === 'hai_duong' && t.name === 'KCN Hải Dương'));
  assert.equal(bank.getSnapshot().questions.find((q) => q.id === 'imp_1').correctIndex, 1);
  assert.equal(bank.getSnapshot().questions.find((q) => q.id === 'imp_2').correctIndex, 0);

  // CSV with 0-based indices
  const csvZero = [
    'id,topic,topic_name,question,option_a,option_b,option_c,option_d,correct,hint,fun_fact',
    'z_0,luong_ca,,Zero index check?,A,B,C,D,0,h,f',
    'z_3,luong_ca,,Three index check?,A,B,C,D,3,h,f',
  ].join('\n');
  const resZero = bank.importData({ format: 'csv', data: csvZero, mode: 'merge' });
  assert.equal(resZero.ok, true);
  assert.equal(bank.getSnapshot().questions.find((q) => q.id === 'z_0').correctIndex, 0);
  assert.equal(bank.getSnapshot().questions.find((q) => q.id === 'z_3').correctIndex, 3);

  // Bare JSON array replace
  const resReplace = bank.importData({
    format: 'json',
    mode: 'replace',
    data: [
      { id: 'r1', topic: 'bac_ninh', question: 'Q1?', options: ['a', 'b', 'c', 'd'], correctIndex: 2 },
      { id: 'r2', topic: 'bac_giang', question: 'Q2?', options: ['a', 'b', 'c', 'd'], correctIndex: 1 },
    ],
  });
  assert.equal(resReplace.ok, true);
  assert.equal(resReplace.added, 2);
  assert.equal(resReplace.stats.totalQuestions, 2);
  assert.equal(resReplace.stats.totalTopics, 2);

  // Refuses replace with invalid-only payload (does not wipe bank)
  const badReplace = bank.importData({ format: 'json', mode: 'replace', data: [{ question: 'Missing opts' }] });
  assert.equal(badReplace.ok, false);
  assert.equal(bank.getStats().totalQuestions, 2);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('createQuizBank: SSRF protection rejects HTTP and private/loopback/metadata IPs', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.0.1', '172.31.255.254', '192.168.1.1', '169.254.169.254', '0.0.0.0', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fd12::1', 'fe80::1']) {
    assert.equal(isPrivateIp(ip), true, `expected private: ${ip}`);
  }
  assert.equal(isPrivateIp('8.8.8.8'), false);
  assert.equal(isPrivateIp('1.1.1.1'), false);

  await assert.rejects(() => resolveAndValidateHttpsUrl('http://example.com/q.csv'), /HTTPS/);
  await assert.rejects(() => resolveAndValidateHttpsUrl('https://127.0.0.1/q.csv'), /IP nội bộ/);
  await assert.rejects(() => resolveAndValidateHttpsUrl('https://169.254.169.254/latest/meta-data/'), /IP nội bộ/);
  await assert.rejects(() => resolveAndValidateHttpsUrl('https://localhost/q.csv'), /nội bộ/);
  await assert.rejects(() => resolveAndValidateHttpsUrl('https://evil.test/q.csv', async () => [{ address: '10.1.2.3', family: 4 }]), /IP nội bộ/);

  const dir = tmpDir();
  const bank = createQuizBank({
    file: path.join(dir, 'bank.json'),
    seedFile: SEED_PATH,
    fetchFn: async () => ({
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'sync_1', topic: 'bac_ninh', question: 'Synced Q?', options: ['A', 'B', 'C', 'D'], correctIndex: 1 }]),
    }),
  });
  const blocked = await bank.syncFromUrl({ url: 'http://example.com/x.json' });
  assert.equal(blocked.ok, false);

  const ok = await bank.syncFromUrl({ url: 'https://8.8.8.8/questions.json', mode: 'merge', saveUrl: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.added, 1);
  assert.equal(bank.getSnapshot().syncUrl, 'https://8.8.8.8/questions.json');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('createQuiz: full lifecycle, hidden correctIndex, 50/50, hint, X2/VIP shield, scoring, hot-reload, weekly persistence', () => {
  const dir = tmpDir();
  const bankFile = path.join(dir, 'bank.json');
  const weeklyFile = path.join(dir, 'weekly.json');
  const events = [];
  const spoken = [];
  let now = 1_700_000_000_000;

  const bank = createQuizBank({ file: bankFile, seedFile: SEED_PATH });
  // Set deterministic 2-question bank for predictable tests
  bank.importData({
    format: 'json',
    mode: 'replace',
    data: {
      topics: [
        { id: 't1', name: 'Chủ đề 1', icon: '🏭', color: '#38bdf8' },
      ],
      questions: [
        { id: 'q1', topic: 't1', question: 'Q1?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 2, eliminateIndices: [0, 1], hint: 'Là C2', funFact: 'Fun 1' },
        { id: 'q2', topic: 't1', question: 'Q2?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 0, eliminateIndices: [1, 3], hint: 'Là A0', funFact: 'Fun 2' },
      ],
    },
  });

  const quiz = createQuiz({
    config: {
      intermissionMs: 5000,
      spinningMs: 4500,
      questionMs: 20000,
      revealMs: 8000,
      leaderboardMs: 7000,
      podiumMs: 12000,
      questionsPerBlock: 2,
      totalBlocks: 2,
      likesTarget: 50,
      sharesTarget: 3,
    },
    bank,
    weeklyFile,
    emit: (ev) => events.push(ev),
    speak: (t) => spoken.push(t),
    nowFn: () => now,
  });

  assert.equal(quiz.getState().phase, 'intermission');

  // Advance to spinning
  now += 5000;
  quiz.tick();
  assert.equal(quiz.getState().phase, 'spinning');

  // Pause & resume preserves remaining time
  now += 1500;
  quiz.handleAction({ action: 'pause' });
  assert.equal(quiz.getState().paused, true);
  assert.equal(quiz.getState().timeLeftMs, 3000);
  now += 10000;
  quiz.tick();
  assert.equal(quiz.getState().phase, 'spinning', 'paused quiz does not advance');
  quiz.handleAction({ action: 'resume' });
  now += 3000;
  quiz.tick();
  assert.equal(quiz.getState().phase, 'question');

  // During question phase, correctIndex & funFact & hint must be hidden
  const qState = quiz.getState();
  assert.equal(qState.question.correctIndex, null);
  assert.equal(qState.question.funFact, null);
  assert.equal(qState.question.hint, null);

  const curId = qState.question.id;
  const correctIdx = curId === 'q1' ? 2 : 0;
  const elimIdx = curId === 'q1' ? 0 : 1;

  // Trigger 50/50 via likes
  quiz.handleLike({ id: 'l1', name: 'Fan' }, 49);
  assert.equal(quiz.getState().fiftyFiftyTriggered, false);
  quiz.handleLike({ id: 'l1', name: 'Fan' }, 1);
  assert.equal(quiz.getState().fiftyFiftyTriggered, true);
  assert.equal(quiz.getState().question.eliminated.length, 2);
  assert.ok(events.some((e) => e.kind === 'quiz.fiftyFifty'));

  // Vote on eliminated option is ignored
  const ignoredVote = quiz.handleChat({ id: 'u_bad', name: 'Bad' }, String(elimIdx + 1));
  assert.equal(ignoredVote, null);

  // Trigger hint via 3 shares
  quiz.handleShare({ id: 's1', name: 'S1' });
  quiz.handleShare({ id: 's2', name: 'S2' });
  assert.equal(quiz.getState().shareHintTriggered, false);
  quiz.handleShare({ id: 's3', name: 'S3' });
  assert.equal(quiz.getState().shareHintTriggered, true);
  assert.ok(quiz.getState().question.hint.length > 0);
  assert.ok(events.some((e) => e.kind === 'quiz.hint'));

  // Gift >= 100 activates VIP X2 (+5) + streak shield
  quiz.handleGift({ id: 'vip1', name: 'Đại Gia' }, { giftName: 'Galaxy', total: 100 });
  assert.equal(quiz.getState().roomX2QuestionsLeft, 5);
  assert.equal(quiz.getState().roomX2Sponsor, 'Đại Gia');
  assert.ok(quiz.getState().vipBanner?.vip === true);
  assert.ok(events.some((e) => e.kind === 'quiz.x2' && e.vip === true && e.shield === true));

  // Valid votes (fast vs slower)
  now += 2000;
  quiz.handleChat({ id: 'u1', name: 'Nhanh', avatar: 'a1' }, ['A', 'B', 'C', 'D'][correctIdx]);
  now += 8000;
  quiz.handleChat({ id: 'u2', name: 'Chậm', avatar: 'a2' }, `chon ${['A', 'B', 'C', 'D'][correctIdx]}`);
  quiz.handleChat({ id: 'vip1', name: 'Đại Gia', avatar: 'av' }, ['A', 'B', 'C', 'D'][correctIdx]);
  assert.equal(quiz.getState().responderCount, 3);
  assert.equal(quiz.getState().optionCounts[correctIdx], 3);

  // Reveal exposes correctIndex & funFact, applies X2 scoring, decrements roomX2QuestionsLeft
  quiz.handleAction({ action: 'skip' });
  const rev = quiz.getState();
  assert.equal(rev.phase, 'reveal');
  assert.equal(rev.question.correctIndex, correctIdx);
  assert.ok(rev.question.funFact.length > 0);
  assert.equal(rev.roomX2QuestionsLeft, 4);
  assert.equal(rev.correctSolverCount, 3);
  assert.equal(rev.fastestSolvers[0].id, 'u1');
  assert.equal(rev.fastestSolvers[0].elapsedMs, 2000, 'elapsedMs kept for compatibility');
  assert.equal(rev.fastestSolvers[0].timeSec, 2, 'fastest solver exposes timeSec in seconds');
  for (let i = 1; i < rev.fastestSolvers.length; i += 1) {
    assert.ok(rev.fastestSolvers[i - 1].elapsedMs <= rev.fastestSolvers[i].elapsedMs, 'fastest solvers sorted by elapsed time');
    assert.ok(rev.fastestSolvers[i - 1].timeSec <= rev.fastestSolvers[i].timeSec, 'faster timeSec first');
  }
  assert.equal(rev.fastestSolvers[1].timeSec, 10, 'slower solver timeSec in seconds');
  assert.ok(rev.fastestSolvers.every((s) => typeof s.timeSec === 'number'), 'all fastestSolvers expose numeric timeSec');
  assert.ok(rev.leaderboard[0].score > rev.leaderboard[1].score, 'faster answer gets higher speed bonus');
  assert.equal(rev.leaderboard[0].score % 2, 0, 'X2 applied');
  assert.ok(fs.existsSync(weeklyFile), 'weekly file saved atomically');

  // Hot-reload bank preserves live scores
  const prevScore = rev.leaderboard[0].score;
  bank.addQuestion({ id: 'q3', topic: 't1', question: 'Q3?', options: ['1', '2', '3', '4'], correctIndex: 1 });
  quiz.reloadBank(bank.getSnapshot());
  assert.equal(quiz.getState().bankStats.totalQuestions, 3);
  assert.equal(quiz.getState().leaderboard[0].score, prevScore);

  // Question 2 of block 1 -> VIP answers wrong but keeps streak because of shield!
  quiz.handleAction({ action: 'skip' }); // spinning
  quiz.handleAction({ action: 'skip' }); // question 2
  const q2 = quiz.getState().question;
  const wrongIdx = (q2.id === 'q1' ? 2 : q2.id === 'q2' ? 0 : 1) === 0 ? 3 : 0;
  quiz.handleChat({ id: 'vip1', name: 'Đại Gia' }, ['A', 'B', 'C', 'D'][wrongIdx]);
  quiz.handleChat({ id: 'u2', name: 'Chậm' }, ['A', 'B', 'C', 'D'][wrongIdx]);
  quiz.handleAction({ action: 'skip' }); // reveal 2
  const vipRow = quiz.getState().leaderboard.find((p) => p.id === 'vip1');
  const u2Row = quiz.getState().leaderboard.find((p) => p.id === 'u2');
  assert.equal(vipRow.streak, 1, 'VIP shield protected streak');
  assert.equal(vipRow.shield, false, 'shield consumed after protecting');
  assert.equal(u2Row.streak, 0, 'non-shield player lost streak');

  // End of block 1 -> leaderboard
  quiz.handleAction({ action: 'skip' });
  assert.equal(quiz.getState().phase, 'leaderboard');

  // Reset weekly
  quiz.handleAction({ action: 'resetWeekly' });
  assert.equal(quiz.getState().weeklyTop.length, 0);

  // Advance block 2 -> podium -> auto new match
  quiz.handleAction({ action: 'skip' }); // spinning B2 Q1
  quiz.handleAction({ action: 'skip' }); // question B2 Q1
  quiz.handleAction({ action: 'skip' }); // reveal B2 Q1
  quiz.handleAction({ action: 'skip' }); // spinning B2 Q2
  quiz.handleAction({ action: 'skip' }); // question B2 Q2
  quiz.handleAction({ action: 'skip' }); // reveal B2 Q2
  quiz.handleAction({ action: 'skip' }); // podium
  assert.equal(quiz.getState().phase, 'podium');
  quiz.handleAction({ action: 'skip' }); // auto new match intermission
  assert.equal(quiz.getState().phase, 'intermission');
  assert.equal(quiz.getState().matchNumber, 2);

  // Ensure spoken TTS lines fired
  assert.ok(spoken.length >= 3);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('newMatch ends spinning/question/reveal/paused, clears scores and votes, resets the clock and auto-enters Trận 1 · Chặng 1 · Câu 1', () => {
  for (const scenario of ['spinning', 'question', 'reveal', 'paused']) {
    const dir = tmpDir();
    const bank = createQuizBank({ file: path.join(dir, 'bank.json'), seedFile: SEED_PATH });
    bank.importData({
      format: 'json',
      mode: 'replace',
      data: {
        topics: [{ id: 't1', name: 'Chủ đề 1', icon: '🏭', color: '#38bdf8' }],
        questions: [
          { id: 'q1', topic: 't1', question: 'Q1?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 0, eliminateIndices: [1, 2], hint: 'A', funFact: 'F1' },
          { id: 'q2', topic: 't1', question: 'Q2?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 0, eliminateIndices: [1, 2], hint: 'A', funFact: 'F2' },
        ],
      },
    });
    let now = 1_700_000_000_000;
    const events = [];
    const quiz = createQuiz({
      config: { intermissionMs: 5000, spinningMs: 4500, questionMs: 20000, revealMs: 8000, leaderboardMs: 7000, podiumMs: 12000, questionsPerBlock: 2, totalBlocks: 2 },
      bank,
      weeklyFile: path.join(dir, 'weekly.json'),
      rewardFile: path.join(dir, 'reward.json'),
      emit: (ev) => events.push(ev),
      nowFn: () => now,
    });

    if (scenario === 'spinning') {
      quiz.handleAction({ action: 'skip' }); // intermission → spinning
    } else {
      quiz.handleAction({ action: 'skip' }); // intermission → spinning
      quiz.handleAction({ action: 'skip' }); // spinning → question
      quiz.handleChat({ id: 'u1', name: 'An' }, 'A');
      quiz.handleChat({ id: 'u2', name: 'Bình' }, 'B');
      quiz.handleLike({ id: 'u1', name: 'An' }, 50);
      quiz.handleShare({ id: 'u1', name: 'An' });
      quiz.handleShare({ id: 'u1', name: 'An' });
      quiz.handleShare({ id: 'u1', name: 'An' });
      if (scenario === 'paused') quiz.handleAction({ action: 'pause' });
      if (scenario === 'reveal') quiz.handleAction({ action: 'skip' }); // question → reveal
    }
    const before = quiz.getState();
    assert.equal(before.phase, scenario === 'paused' ? 'question' : scenario === 'reveal' ? 'reveal' : scenario);
    if (scenario === 'paused') assert.equal(before.paused, true);
    if (scenario !== 'spinning') {
      assert.ok(before.responderCount > 0, `${scenario}: has votes before new match`);
      assert.ok(before.leaderboard.length > 0, `${scenario}: has match players before new match`);
    }
    const matchBefore = before.matchNumber;
    const newMatchEvents = events.filter((e) => e.kind === 'quiz.newMatch').length;

    const out = quiz.handleAction({ action: 'newMatch' });
    assert.equal(out.ok, true);
    assert.equal(out.action, 'newMatch');
    const st = quiz.getState();
    assert.equal(st.matchNumber, 1, `${scenario}: exactly one new match, always Trận 1`);
    assert.equal(st.blockNumber, 1);
    assert.equal(st.questionInBlock, 0);
    assert.equal(st.phase, 'intermission');
    assert.equal(st.paused, false, `${scenario}: pause is cleared`);
    assert.equal(st.timeLeftMs, 5000, `${scenario}: clock resets to intermission`);
    assert.equal(st.question, null);
    assert.equal(st.selectedTopic, null);
    assert.equal(st.leaderboard.length, 0, `${scenario}: match points cleared`);
    assert.equal(st.responderCount, 0, `${scenario}: ballots cleared`);
    assert.deepEqual(st.optionCounts, [0, 0, 0, 0]);
    assert.deepEqual(st.optionVoters, [[], [], [], []]);
    assert.equal(st.questionLikes, 0);
    assert.equal(st.questionShares, 0);
    assert.equal(st.fiftyFiftyTriggered, false);
    assert.equal(st.shareHintTriggered, false);
    assert.equal(st.correctSolverCount, 0);
    assert.deepEqual(st.fastestSolvers, []);
    assert.equal(events.filter((e) => e.kind === 'quiz.newMatch').length, newMatchEvents + 1, `${scenario}: one event per action`);

    // The normal clock auto-advances the new match into Chặng 1 · Câu 1 without another action.
    now += 5000;
    quiz.tick();
    const spinning = quiz.getState();
    assert.equal(spinning.phase, 'spinning');
    assert.equal(spinning.blockNumber, 1);
    assert.equal(spinning.questionInBlock, 1);
    now += 4500;
    quiz.tick();
    const q1 = quiz.getState();
    assert.equal(q1.phase, 'question');
    assert.equal(q1.matchNumber, 1);
    assert.equal(q1.blockNumber, 1);
    assert.equal(q1.questionInBlock, 1);
    assert.ok(q1.question?.id, `${scenario}: question 1 is live`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('newMatch keeps question bank, finalized reward history and weekly scores; opens a fresh live reward session', () => {
  const dir = tmpDir();
  const bank = createQuizBank({ file: path.join(dir, 'bank.json'), seedFile: SEED_PATH });
  bank.importData({
    format: 'json',
    mode: 'replace',
    data: {
      topics: [{ id: 't1', name: 'Chủ đề 1', icon: '🏭', color: '#38bdf8' }],
      questions: [
        { id: 'q1', topic: 't1', question: 'Q1?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 0, eliminateIndices: [1, 2], hint: 'A', funFact: 'F1' },
        { id: 'q2', topic: 't1', question: 'Q2?', options: ['A0', 'B1', 'C2', 'D3'], correctIndex: 0, eliminateIndices: [1, 2], hint: 'A', funFact: 'F2' },
      ],
    },
  });
  let now = 1_700_000_000_000;
  const quiz = createQuiz({
    config: { intermissionMs: 5000, spinningMs: 4500, questionMs: 20000, revealMs: 8000, leaderboardMs: 7000, podiumMs: 12000, questionsPerBlock: 2, totalBlocks: 2 },
    bank,
    weeklyFile: path.join(dir, 'weekly.json'),
    rewardFile: path.join(dir, 'reward.json'),
    nowFn: () => now,
  });
  quiz.handleAction({ action: 'skip' });
  quiz.handleAction({ action: 'skip' });
  quiz.handleChat({ id: 'u1', name: 'An', uniqueId: 'an_tk' }, 'A');
  quiz.handleAction({ action: 'skip' }); // reveal → grade
  const graded = quiz.getState();
  assert.equal(graded.rewardLeaderboard.length, 1);
  assert.equal(graded.rewardLeaderboard[0].correctCount, 1);
  assert.equal(graded.weeklyTop.length, 1);
  assert.ok(graded.leaderboard.length > 0);
  const finalOut = quiz.handleAction({ action: 'finalizeReward' });
  assert.equal(finalOut.ok, true);
  const finalSnap = finalOut.snapshot;

  quiz.handleAction({ action: 'newMatch' });
  const after = quiz.getState();
  assert.equal(after.matchNumber, 1);
  assert.equal(after.leaderboard.length, 0, 'per-match scoreboard cleared');
  assert.equal(after.rewardSession.finalized, false, 'newMatch opens a fresh live session and leaves the award screen');
  assert.equal(after.rewardSession.number, 2);
  assert.deepEqual(after.rewardFinal, finalSnap, 'finalized snapshot kept for review');
  assert.equal(after.rewardHistory.length, 1);
  assert.equal(after.rewardHistory[0].id, finalSnap.id, 'finalized history remains viewable');
  assert.equal(after.rewardLeaderboard.length, 0, 'fresh live reward session starts at 0');
  assert.equal(after.weeklyTop.length, 1, 'weekly scores preserved');
  assert.equal(after.bankStats.totalQuestions, 2, 'question bank preserved');

  // Opening another reward session still works and preserves finalized history.
  const sessionOut = quiz.handleAction({ action: 'newRewardSession' });
  assert.equal(sessionOut.ok, true);
  assert.equal(sessionOut.session.number, 3);
  assert.equal(sessionOut.previousFinal.id, finalSnap.id);
  const next = quiz.getState();
  assert.equal(next.rewardSession.finalized, false);
  assert.equal(next.rewardLeaderboard.length, 0);
  assert.equal(next.rewardHistory.length, 1);
  assert.deepEqual(next.rewardFinal, finalSnap);
  assert.equal(next.bankStats.totalQuestions, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('setTopic during spinning keeps the current turn and applies the chosen topic from the next question', () => {
  const dir = tmpDir();
  const bank = createQuizBank({ file: path.join(dir, 'bank.json'), seedFile: SEED_PATH });
  let now = 1_700_000_000_000;
  const quiz = createQuiz({
    config: { intermissionMs: 5000, spinningMs: 4500, questionMs: 20000, revealMs: 8000, questionsPerBlock: 5, totalBlocks: 3 },
    bank,
    nowFn: () => now,
  });
  quiz.handleAction({ action: 'setTopic', topicId: 'bac_ninh' });
  now += 5000;
  quiz.tick();
  let st = quiz.getState();
  assert.equal(st.phase, 'spinning');
  assert.equal(st.selectedTopic.id, 'bac_ninh');
  assert.equal(st.question.topic, 'bac_ninh');
  assert.equal(st.pendingTopic, null);

  const out = quiz.handleAction({ action: 'setTopic', topicId: 'hai_phong' });
  assert.equal(out.ok, true);
  st = quiz.getState();
  assert.equal(st.selectedTopic.id, 'bac_ninh', 'current spinning topic stays unchanged');
  assert.equal(st.question.topic, 'bac_ninh', 'current question stays unchanged');
  assert.equal(st.pendingTopic.id, 'hai_phong', 'pending topic exposed for next question');

  now += 4500;
  quiz.tick();
  st = quiz.getState();
  assert.equal(st.phase, 'question');
  assert.equal(st.selectedTopic.id, 'bac_ninh');
  assert.equal(st.question.topic, 'bac_ninh');
  assert.equal(st.pendingTopic.id, 'hai_phong');

  quiz.handleAction({ action: 'skip' }); // reveal current question
  st = quiz.getState();
  assert.equal(st.phase, 'reveal');
  assert.equal(st.selectedTopic.id, 'bac_ninh');
  assert.equal(st.question.topic, 'bac_ninh');
  assert.equal(st.pendingTopic.id, 'hai_phong');

  quiz.handleAction({ action: 'skip' }); // next spinning picks pending topic
  st = quiz.getState();
  assert.equal(st.phase, 'spinning');
  assert.equal(st.selectedTopic.id, 'hai_phong');
  assert.equal(st.question.topic, 'hai_phong');
  assert.equal(st.pendingTopic, null);

  quiz.handleAction({ action: 'skip' }); // next question
  st = quiz.getState();
  assert.equal(st.phase, 'question');
  assert.equal(st.selectedTopic.id, 'hai_phong');
  assert.equal(st.question.topic, 'hai_phong');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('setTopic during an active question keeps the current turn and applies the chosen topic next', () => {
  const dir = tmpDir();
  const bank = createQuizBank({ file: path.join(dir, 'bank.json'), seedFile: SEED_PATH });
  let now = 1_700_000_000_000;
  const quiz = createQuiz({
    config: { intermissionMs: 5000, spinningMs: 4500, questionMs: 20000, revealMs: 8000, questionsPerBlock: 5, totalBlocks: 3 },
    bank,
    nowFn: () => now,
  });
  quiz.handleAction({ action: 'setTopic', topicId: 'luat_ld' });
  now += 5000;
  quiz.tick();
  now += 4500;
  quiz.tick();
  let st = quiz.getState();
  assert.equal(st.phase, 'question');
  assert.equal(st.selectedTopic.id, 'luat_ld');
  assert.equal(st.question.topic, 'luat_ld');

  quiz.handleAction({ action: 'setTopic', topicId: 'phong_van' });
  st = quiz.getState();
  assert.equal(st.selectedTopic.id, 'luat_ld');
  assert.equal(st.question.topic, 'luat_ld');
  assert.equal(st.pendingTopic.id, 'phong_van');

  quiz.handleAction({ action: 'skip' }); // reveal
  quiz.handleAction({ action: 'skip' }); // next spinning
  st = quiz.getState();
  assert.equal(st.phase, 'spinning');
  assert.equal(st.selectedTopic.id, 'phong_van');
  assert.equal(st.question.topic, 'phong_van');
  assert.equal(st.pendingTopic, null);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('normalizeConnectorError turns verbose TikTok/Euler errors into concise Vietnamese messages', async () => {
  const { normalizeConnectorError } = await import('../src/providers/connector.js');
  assert.equal(normalizeConnectorError(new Error('UserOfflineError: not live'), 'hrponline'), '@hrponline chưa bật LIVE');
  const blocked = normalizeConnectorError(
    new Error('[fetchRoomIdRoute] Failed to retrieve Room ID from all sources.\n1. [fetchRoomInfoHtmlRoute] Failed to extract SIGI_STATE\n3. Euler Stream Business plan'),
    'songdoi.annhien',
  );
  assert.ok(blocked.includes('Room ID'));
  assert.ok(!blocked.includes('Business plan'));
  assert.ok(blocked.length < 160);
  const limited = normalizeConnectorError(new Error('HTTP 429 Too Many Requests'), 'songdoi.annhien');
  assert.ok(limited.includes('429'));
});
