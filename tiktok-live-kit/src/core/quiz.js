// Live Quiz Game Show engine: phases, voting, 50/50 likes, share hint, gift X2/VIP, scoring, ISO-week top.

import fs from 'node:fs';
import path from 'node:path';
import { createQuizNarration } from './quiz-narration.js';

const CHOICE_MAP = { a: 0, b: 1, c: 2, d: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
const IDX_LABELS = ['A', 'B', 'C', 'D'];
const CHOICE_PREFIX_RE = /^(?:ch[oọ]n|đáp\s*án|dap\s*an|đ\/a|answer|vote|pick)\s*[:=\-]?\s*/i;

/**
 * Parse a TikTok chat message into answer index 0..3 (A..D / 1..4).
 * Accepts: "A", "b", "3", "chon A", "đáp án B", "a!", "c.", "(D)".
 * Rejects normal words like "anh", "bao", "ca", "12".
 */
export function parseAnswerChoice(text) {
  if (typeof text !== 'string') return null;
  let s = text.trim().replace(/\s+/g, ' ');
  if (!s || s.length > 32) return null;
  s = s.replace(CHOICE_PREFIX_RE, '').trim();
  // Strip wrapping brackets/quotes and trailing punctuation around a single token.
  s = s.replace(/^[(\["']+/, '').replace(/[)\]"'.!?…,:;]+$/, '').trim();
  if (!/^[abcd1234]$/i.test(s)) return null;
  return CHOICE_MAP[s.toLowerCase()] ?? null;
}

function isoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function atomicWriteJson(file, data) {
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function readJsonSafe(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function userLite(user) {
  const username = String(user?.uniqueId ?? user?.username ?? '').replace(/^@+/, '').trim().slice(0, 64);
  return {
    id: String(user?.id || 'anon'),
    name: String(user?.name || 'Khán giả').slice(0, 60),
    username,
    avatar: String(user?.avatar || ''),
  };
}

export function createQuiz({
  config = {},
  bank = null,
  weeklyFile = null,
  rewardFile = null,
  emit = () => {},
  speak = () => {},
  onChange = () => {},
  nowFn = () => Date.now(),
} = {}) {
  const cfg = {
    intermissionMs: Number(config.intermissionMs ?? 5000),
    spinningMs: Number(config.spinningMs ?? 4500),
    questionMs: Number(config.questionMs ?? 20000),
    revealMs: Number(config.revealMs ?? 8000),
    leaderboardMs: Number(config.leaderboardMs ?? 7000),
    podiumMs: Number(config.podiumMs ?? 12000),
    questionsPerBlock: Math.max(1, Number(config.questionsPerBlock ?? 5)),
    totalBlocks: Math.max(1, Number(config.totalBlocks ?? 3)),
    likesTarget: Math.max(1, Number(config.likesTarget ?? 50)),
    sharesTarget: Math.max(1, Number(config.sharesTarget ?? 3)),
    basePoints: Number(config.basePoints ?? 100),
    maxSpeedBonus: Number(config.maxSpeedBonus ?? 80),
    streakStep: Number(config.streakStep ?? 20),
    maxStreakBonus: Number(config.maxStreakBonus ?? 100),
  };
  const narration = config.narration ? createQuizNarration(config.narration) : null;

  let topics = [];
  let questions = [];
  let bankStats = { totalQuestions: 0, totalTopics: 0, byTopic: {} };

  function loadBankSnapshot(snap) {
    if (!snap) return;
    topics = Array.isArray(snap.topics) ? snap.topics.map((t) => ({ ...t })) : [];
    questions = Array.isArray(snap.questions)
      ? snap.questions.map((q) => ({
          ...q,
          options: Array.isArray(q.options) ? [...q.options] : [],
          eliminateIndices: Array.isArray(q.eliminateIndices) ? [...q.eliminateIndices] : [],
        }))
      : [];
    if (snap.stats) {
      bankStats = { ...snap.stats, byTopic: { ...(snap.stats.byTopic || {}) } };
    } else {
      const byTopic = {};
      for (const t of topics) byTopic[t.id] = 0;
      for (const q of questions) byTopic[q.topic] = (byTopic[q.topic] || 0) + 1;
      bankStats = { totalQuestions: questions.length, totalTopics: topics.length, byTopic };
    }
  }
  if (bank?.getSnapshot) loadBankSnapshot(bank.getSnapshot());

  // Weekly persistent leaderboard (ISO week).
  let weeklyData = { week: isoWeekKey(new Date(nowFn())), players: {} };
  if (weeklyFile) {
    const saved = readJsonSafe(weeklyFile, null);
    const currentWeek = isoWeekKey(new Date(nowFn()));
    if (saved && saved.week === currentWeek && saved.players && typeof saved.players === 'object') {
      weeklyData = saved;
    }
  }

  function ensureCurrentWeek() {
    const wk = isoWeekKey(new Date(nowFn()));
    if (weeklyData.week !== wk) weeklyData = { week: wk, players: {} };
  }

  function saveWeekly() {
    if (!weeklyFile) return;
    ensureCurrentWeek();
    atomicWriteJson(weeklyFile, weeklyData);
  }

  // Reward leaderboard for the whole TikTok LIVE session (giveaway data).
  // Kept separate from per-match `players` and `weeklyData`; survives new matches
  // and temporary TikTok disconnects, and persists to disk when rewardFile is set.
  function cleanRewardUsername(value) {
    return String(value ?? '').replace(/^@+/, '').trim().slice(0, 64);
  }

  function normalizeRewardPlayer(raw, fallbackId = 'anon') {
    const p = raw && typeof raw === 'object' ? raw : {};
    return {
      id: String(p.id || fallbackId || 'anon'),
      name: String(p.name || 'Khán giả').slice(0, 60),
      username: cleanRewardUsername(p.username ?? p.uniqueId),
      avatar: String(p.avatar || ''),
      correctCount: Math.max(0, Math.floor(Number(p.correctCount) || 0)),
      firstCorrectAt: p.firstCorrectAt ? Number(p.firstCorrectAt) : null,
      lastCorrectAt: p.lastCorrectAt ? Number(p.lastCorrectAt) : null,
    };
  }

  function makeRewardSession(number = 1) {
    const n = Math.max(1, Math.floor(Number(number) || 1));
    const at = nowFn();
    return {
      id: `rw-${at.toString(36)}-${n}`,
      number: n,
      startedAt: at,
      finalized: false,
      finalizedAt: null,
      players: {},
    };
  }

  let rewardSession = makeRewardSession(1);
  let rewardFinalized = [];
  if (rewardFile) {
    const saved = readJsonSafe(rewardFile, null);
    if (saved && saved.active && saved.active.players && typeof saved.active.players === 'object') {
      rewardFinalized = Array.isArray(saved.finalized) ? saved.finalized.filter((s) => s && typeof s === 'object') : [];
      const active = saved.active;
      const loaded = makeRewardSession(Number(active.number) || 1);
      rewardSession = {
        ...loaded,
        id: String(active.id || loaded.id),
        startedAt: Number(active.startedAt) || loaded.startedAt,
        finalized: Boolean(active.finalized),
        finalizedAt: active.finalizedAt ? Number(active.finalizedAt) : null,
        players: {},
      };
      for (const [id, p] of Object.entries(active.players)) {
        const normalized = normalizeRewardPlayer(p, id);
        if (normalized.correctCount > 0) rewardSession.players[normalized.id] = normalized;
      }
    }
  }

  function saveRewardState() {
    if (!rewardFile) return;
    atomicWriteJson(rewardFile, {
      version: 1,
      active: {
        id: rewardSession.id,
        number: rewardSession.number,
        startedAt: rewardSession.startedAt,
        finalized: rewardSession.finalized,
        finalizedAt: rewardSession.finalizedAt,
        players: rewardSession.players,
      },
      finalized: rewardFinalized,
    });
  }

  function syncRewardPlayerMeta(lite) {
    if (!lite?.id) return false;
    const existing = rewardSession.players[lite.id];
    if (!existing) return false;
    let changed = false;
    const nextName = String(lite.name || '').slice(0, 60);
    if (nextName && nextName !== 'Khán giả' && existing.name !== nextName) { existing.name = nextName; changed = true; }
    const nextUsername = cleanRewardUsername(lite.username);
    if (nextUsername && existing.username !== nextUsername) { existing.username = nextUsername; changed = true; }
    if (lite.avatar && existing.avatar !== lite.avatar) { existing.avatar = lite.avatar; changed = true; }
    return changed;
  }

  function creditRewardCorrect(lite) {
    const id = String(lite?.id || 'anon');
    let rp = rewardSession.players[id];
    if (!rp) {
      rp = {
        id,
        name: String(lite?.name || 'Khán giả').slice(0, 60),
        username: cleanRewardUsername(lite?.username),
        avatar: String(lite?.avatar || ''),
        correctCount: 0,
        firstCorrectAt: null,
        lastCorrectAt: null,
      };
      rewardSession.players[id] = rp;
    } else {
      if (lite?.name) rp.name = String(lite.name).slice(0, 60);
      const nextUsername = cleanRewardUsername(lite?.username);
      if (nextUsername) rp.username = nextUsername;
      if (lite?.avatar) rp.avatar = lite.avatar;
    }
    // One increment per graded round per viewer (caller dedupes by viewer id + round).
    rp.correctCount = Math.max(0, Math.floor(Number(rp.correctCount) || 0)) + 1;
    const at = nowFn();
    if (!rp.firstCorrectAt) rp.firstCorrectAt = at;
    rp.lastCorrectAt = at;
    return rp;
  }

  function rankRewardPlayers(playersObj = rewardSession.players) {
    const sorted = Object.values(playersObj || {})
      .map((p) => normalizeRewardPlayer(p, p?.id))
      .filter((p) => p.correctCount > 0)
      .sort((a, b) => (b.correctCount - a.correctCount) || a.name.localeCompare(b.name, 'vi') || a.id.localeCompare(b.id));
    let prevCount = null;
    let prevRank = 0;
    return sorted.map((p, idx) => {
      const rank = p.correctCount === prevCount ? prevRank : idx + 1;
      prevCount = p.correctCount;
      prevRank = rank;
      return {
        rank,
        id: p.id,
        name: p.name,
        username: p.username,
        handle: p.username ? `@${p.username}` : '',
        avatar: p.avatar,
        correctCount: p.correctCount,
      };
    });
  }

  function cloneReward(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function getRewardEntries() {
    return rankRewardPlayers();
  }

  function getRewardSessionState() {
    return {
      id: rewardSession.id,
      number: rewardSession.number,
      startedAt: rewardSession.startedAt,
      finalized: Boolean(rewardSession.finalized),
      finalizedAt: rewardSession.finalizedAt || null,
    };
  }

  function makeRewardSnapshot() {
    const entries = getRewardEntries();
    const finalizedAt = nowFn();
    return {
      id: `rf-${rewardSession.id}`,
      sessionId: rewardSession.id,
      sessionNumber: rewardSession.number,
      sessionStartedAt: rewardSession.startedAt,
      finalizedAt,
      matchNumber,
      blockNumber,
      questionInBlock,
      questionId: currentQuestion?.id || null,
      entryCount: entries.length,
      entries,
      top5: entries.slice(0, 5).map((e) => ({ ...e })),
    };
  }

  function getRewardFinal() {
    const last = rewardFinalized[rewardFinalized.length - 1];
    return last ? cloneReward(last) : null;
  }

  // Live match state
  let phase = 'intermission';
  let pausedAt = null;
  let awaitingStart = false;
  let phaseStartedAt = nowFn();
  let phaseEndsAt = phaseStartedAt + cfg.intermissionMs;
  let phasePausedMs = 0;
  let pausedNarrationMinMs = 0;
  let questionDurationMs = cfg.questionMs;

  let matchNumber = 1;
  let blockNumber = 1;
  let questionInBlock = 0;
  let questionSeq = 0;
  let lastGradedRewardRoundKey = null;

  let selectedTopic = null;
  let forcedTopicId = null;
  let currentQuestion = null;
  let usedInMatch = new Set();
  let recentIds = [];

  let eliminated = [];
  let questionLikes = 0;
  let fiftyFiftyTriggered = false;
  let questionShares = 0;
  let shareHintTriggered = false;

  let roomX2QuestionsLeft = 0;
  let roomX2Sponsor = '';

  let votes = new Map(); // userId -> { user, choice, at, elapsedMs }
  let optionCounts = [0, 0, 0, 0];
  let optionVoters = [[], [], [], []];

  let players = new Map(); // userId -> { id, name, avatar, score, streak, correctCount, bestTimeMs, shield, lastPoints }
  let correctSolverCount = 0;
  let fastestSolvers = [];

  let vipBanner = null;
  let vipBannerUntil = 0;
  let mcSubtitle = 'Chuẩn bị bước vào trận đấu mới! Thả tim & bình luận A/B/C/D để ghi điểm!';

  function ensurePlayer(u) {
    const lite = userLite(u);
    let p = players.get(lite.id);
    if (!p) {
      p = { ...lite, score: 0, streak: 0, correctCount: 0, bestTimeMs: Infinity, shield: false, lastPoints: 0 };
      players.set(lite.id, p);
    } else {
      if (lite.name) p.name = lite.name;
      if (lite.avatar) p.avatar = lite.avatar;
    }
    return p;
  }

  function resetQuestionState() {
    eliminated = [];
    questionLikes = 0;
    fiftyFiftyTriggered = false;
    questionShares = 0;
    shareHintTriggered = false;
    votes = new Map();
    optionCounts = [0, 0, 0, 0];
    optionVoters = [[], [], [], []];
    correctSolverCount = 0;
    fastestSolvers = [];
  }

  function setPhase(nextPhase, durationMs) {
    phase = nextPhase;
    pausedAt = null;
    phaseStartedAt = nowFn();
    phaseEndsAt = phaseStartedAt + Math.max(0, durationMs);
    phasePausedMs = 0;
    pausedNarrationMinMs = 0;
  }

  function pickNextQuestion() {
    if (!questions.length) {
      currentQuestion = null;
      selectedTopic = forcedTopicId ? (topics.find((t) => t.id === forcedTopicId) || null) : (topics[0] || null);
      forcedTopicId = null;
      return;
    }

    let pool = questions;
    if (forcedTopicId) {
      const topicPool = questions.filter((q) => q.topic === forcedTopicId);
      if (topicPool.length) pool = topicPool;
      forcedTopicId = null;
    }

    const recentLimit = Math.max(1, Math.min(questions.length - 1, 6));
    let candidates = pool.filter((q) => !usedInMatch.has(q.id));
    if (!candidates.length) {
      // Gracefully recycle small banks without immediate back-to-back repeat.
      for (const q of pool) usedInMatch.delete(q.id);
      candidates = pool.filter((q) => !recentIds.slice(-recentLimit).includes(q.id));
      if (!candidates.length) candidates = pool;
    }
    const nonRecent = candidates.filter((q) => !recentIds.slice(-1).includes(q.id));
    const finalPool = nonRecent.length ? nonRecent : candidates;
    const picked = finalPool[Math.floor(Math.random() * finalPool.length)];

    currentQuestion = picked;
    usedInMatch.add(picked.id);
    recentIds.push(picked.id);
    if (recentIds.length > 20) recentIds.shift();

    selectedTopic = topics.find((t) => t.id === picked.topic) || {
      id: picked.topic,
      name: picked.topic,
      icon: '❓',
      color: '#38bdf8',
    };
  }

  function enterSpinning() {
    resetQuestionState();
    pickNextQuestion();
    questionInBlock += 1;
    setPhase('spinning', cfg.spinningMs);
    mcSubtitle = selectedTopic
      ? `Vòng quay đang chọn chủ đề: ${selectedTopic.icon || ''} ${selectedTopic.name}`
      : 'Đang quay chọn câu hỏi tiếp theo...';
    emit({
      kind: 'quiz.spin',
      at: nowFn(),
      topic: selectedTopic,
      blockNumber,
      questionInBlock,
    });
  }

  function narrationKey() {
    if (!narration || rewardSession.finalized || (phase !== 'question' && phase !== 'reveal')) return '';
    return `${phaseStartedAt}:${questionSeq}:${phase}`;
  }

  function speakNarration({ text, segments }, urgent = true) {
    const key = narrationKey();
    if (key) speak(text, { about: 'quiz', urgent, narrationKey: key, segments });
  }

  function allowNarrationToFinish(key, durationMs) {
    if (!key || key !== narrationKey() || !Number.isFinite(durationMs) || durationMs <= 0) return;
    const now = nowFn();
    const remaining = phaseEndsAt - (pausedAt ?? now);
    const needed = durationMs + 1000; // Time to deliver and start playing the audio.
    if (remaining <= 0 || needed <= remaining) return;
    if (pausedAt !== null) {
      // Audio may finish synthesizing during the break. Keep the displayed clock frozen.
      pausedNarrationMinMs = Math.max(pausedNarrationMinMs, needed);
      return;
    }
    phaseEndsAt = now + needed;
    if (phase === 'question') questionDurationMs += needed - remaining;
    onChange();
  }

  function enterQuestion() {
    if (!currentQuestion) {
      pickNextQuestion();
    }
    if (!currentQuestion) {
      mcSubtitle = 'Chưa có câu hỏi trong ngân hàng. Vui lòng thêm câu hỏi tại /quiz-admin/';
      setPhase('intermission', cfg.intermissionMs);
      return;
    }
    resetQuestionState();
    questionSeq += 1;
    questionDurationMs = cfg.questionMs;
    setPhase('question', questionDurationMs);
    mcSubtitle = `Câu ${questionInBlock}/${cfg.questionsPerBlock} (Hiệp ${blockNumber}): Bình luận A, B, C hoặc D để trả lời!`;
    emit({
      kind: 'quiz.question',
      at: nowFn(),
      topic: selectedTopic,
      questionId: currentQuestion.id,
      blockNumber,
      questionInBlock,
    });
    if (narration) speakNarration(narration.question(currentQuestion, IDX_LABELS, questionInBlock));
  }

  function scoreAndEnterReveal() {
    const q = currentQuestion;
    const multiplier = roomX2QuestionsLeft > 0 ? 2 : 1;
    if (roomX2QuestionsLeft > 0) {
      roomX2QuestionsLeft = Math.max(0, roomX2QuestionsLeft - 1);
      if (roomX2QuestionsLeft === 0) roomX2Sponsor = '';
    }

    const solvers = [];
    const durationMs = Math.max(1000, questionDurationMs);
    ensureCurrentWeek();
    const rewardRoundKey = q
      ? `${questionSeq}:${matchNumber}:${blockNumber}:${questionInBlock}:${q.id}`
      : null;
    const rewardRoundOpen = Boolean(rewardRoundKey) && rewardRoundKey !== lastGradedRewardRoundKey && !rewardSession.finalized;
    const rewardCreditedThisRound = new Set();
    let rewardSessionTouched = false;

    if (q) {
      for (const vote of votes.values()) {
        const p = ensurePlayer(vote.user);
        if (!rewardSession.finalized && !vote.simulated) {
          if (syncRewardPlayerMeta(vote.user)) rewardSessionTouched = true;
        }
        if (vote.choice === q.correctIndex) {
          p.streak += 1;
          p.correctCount += 1;
          const ratio = Math.max(0, Math.min(1, 1 - (vote.elapsedMs / durationMs)));
          const speedBonus = Math.round(ratio * cfg.maxSpeedBonus);
          const streakBonus = Math.min(p.streak * cfg.streakStep, cfg.maxStreakBonus);
          const points = (cfg.basePoints + speedBonus + streakBonus) * multiplier;
          p.score += points;
          p.lastPoints = points;
          if (vote.elapsedMs < p.bestTimeMs) p.bestTimeMs = vote.elapsedMs;

          const wp = weeklyData.players[p.id] || { id: p.id, name: p.name, avatar: p.avatar, score: 0, correctCount: 0 };
          wp.name = p.name;
          wp.avatar = p.avatar;
          wp.score += points;
          wp.correctCount += 1;
          weeklyData.players[p.id] = wp;

          // Giveaway board: at most one correct answer per viewer per graded round.
          // Identity is the viewer id, so a display-name change updates the same row.
          // Simulated/demo events stay out of the real giveaway board.
          if (rewardRoundOpen && !vote.simulated && !rewardCreditedThisRound.has(p.id)) {
            rewardCreditedThisRound.add(p.id);
            creditRewardCorrect({
              id: p.id,
              name: p.name,
              username: vote.user?.username || p.username || '',
              avatar: p.avatar,
            });
            rewardSessionTouched = true;
          }

          solvers.push({
            id: p.id,
            name: p.name,
            avatar: p.avatar,
            elapsedMs: vote.elapsedMs,
            timeSec: Number((vote.elapsedMs / 1000).toFixed(2)),
            points,
            streak: p.streak,
          });
        } else {
          p.lastPoints = 0;
          if (p.shield) p.shield = false;
          else p.streak = 0;
        }
      }
    }

    if (rewardRoundKey) {
      lastGradedRewardRoundKey = rewardRoundKey;
    }
    if (rewardSessionTouched && !rewardSession.finalized) {
      saveRewardState();
    }

    solvers.sort((a, b) => a.elapsedMs - b.elapsedMs);
    correctSolverCount = solvers.length;
    fastestSolvers = solvers.slice(0, 3);
    saveWeekly();

    setPhase('reveal', cfg.revealMs);
    const letter = q ? IDX_LABELS[q.correctIndex] : '';
    const answerText = q ? q.options[q.correctIndex] : '';
    mcSubtitle = q
      ? `Đáp án đúng: ${letter}. ${answerText}${multiplier > 1 ? ' (X2 điểm!)' : ''}${correctSolverCount ? ` · ${correctSolverCount} người trả lời đúng` : ''}`
      : 'Hết giờ!';

    emit({
      kind: 'quiz.reveal',
      at: nowFn(),
      correctIndex: q ? q.correctIndex : null,
      funFact: q ? q.funFact : '',
      fastestSolvers,
      correctSolverCount,
      multiplier,
    });
    if (q && narration) {
      speakNarration(narration.answer(q, letter, correctSolverCount));
    } else if (q) {
      const spoken = `Đáp án đúng là ${letter}: ${answerText}.${correctSolverCount ? ` Chúc mừng ${correctSolverCount} bạn trả lời đúng.` : ''}`;
      speak(spoken, { about: 'quiz', urgent: false });
    }
  }

  function enterLeaderboard() {
    setPhase('leaderboard', cfg.leaderboardMs);
    mcSubtitle = `Kết thúc hiệp ${blockNumber}/${cfg.totalBlocks}! Xem bảng xếp hạng tạm thời.`;
    emit({ kind: 'quiz.leaderboard', at: nowFn(), blockNumber, leaderboard: getLeaderboard(8) });
  }

  function enterPodium() {
    setPhase('podium', cfg.podiumMs);
    const top = getLeaderboard(3);
    mcSubtitle = top.length
      ? `Chúc mừng quán quân ${top[0].name} vô địch trận #${matchNumber}!`
      : `Kết thúc trận #${matchNumber}! Chuẩn bị trận đấu mới.`;
    emit({ kind: 'quiz.podium', at: nowFn(), matchNumber, podium: top });
    if (top[0]) speak(`Chúc mừng quán quân ${top[0].name} đã vô địch trận ${matchNumber}!`, { about: 'quiz', urgent: true });
  }

  function startNewMatch({ matchNumber: nextMatchNumber, start = true } = {}) {
    const requested = Number(nextMatchNumber);
    matchNumber = Number.isFinite(requested) && requested >= 1 ? Math.floor(requested) : matchNumber + 1;
    blockNumber = 1;
    questionInBlock = 0;
    players = new Map();
    usedInMatch = new Set();
    currentQuestion = null;
    selectedTopic = null;
    forcedTopicId = null;
    roomX2QuestionsLeft = 0;
    roomX2Sponsor = '';
    vipBanner = null;
    vipBannerUntil = 0;
    resetQuestionState();
    awaitingStart = !start;
    setPhase('intermission', cfg.intermissionMs);
    mcSubtitle = `Trận #${matchNumber} sắp bắt đầu! Gõ A/B/C/D để tranh Top 1!`;
    emit({ kind: 'quiz.newMatch', at: nowFn(), matchNumber, awaitingStart });
  }

  function advancePhase() {
    if (awaitingStart) return;
    if (phase === 'intermission') {
      enterSpinning();
    } else if (phase === 'spinning') {
      enterQuestion();
    } else if (phase === 'question') {
      scoreAndEnterReveal();
    } else if (phase === 'reveal') {
      if (questionInBlock < cfg.questionsPerBlock) {
        enterSpinning();
      } else if (blockNumber < cfg.totalBlocks) {
        enterLeaderboard();
      } else {
        enterPodium();
      }
    } else if (phase === 'leaderboard') {
      blockNumber += 1;
      questionInBlock = 0;
      enterSpinning();
    } else if (phase === 'podium') {
      startNewMatch();
    }
    onChange();
  }

  function triggerFiftyFifty(source = 'likes') {
    if (!currentQuestion || fiftyFiftyTriggered) return false;
    fiftyFiftyTriggered = true;
    const wrong = [0, 1, 2, 3].filter((i) => i !== currentQuestion.correctIndex);
    const elim = Array.isArray(currentQuestion.eliminateIndices) && currentQuestion.eliminateIndices.length === 2
      ? currentQuestion.eliminateIndices.filter((i) => i !== currentQuestion.correctIndex)
      : wrong.slice(0, 2);
    eliminated = elim.slice(0, 2);
    mcSubtitle = 'Đã mở quyền trợ giúp 50/50! 2 đáp án sai đã bị loại.';
    emit({ kind: 'quiz.fiftyFifty', at: nowFn(), eliminated: [...eliminated], source });
    speak('Chúc mừng! Cả phòng đã mở khóa quyền trợ giúp 50 phần trăm, loại bỏ 2 đáp án sai!', { about: 'quiz', urgent: false });
    return true;
  }

  function triggerHint(source = 'shares') {
    if (!currentQuestion || shareHintTriggered) return false;
    shareHintTriggered = true;
    const hintText = currentQuestion.hint || 'Hãy đọc kỹ câu hỏi để tìm từ khóa nhé!';
    mcSubtitle = `💡 Gợi ý: ${hintText}`;
    emit({ kind: 'quiz.hint', at: nowFn(), hint: hintText, source });
    if (narration) speakNarration(narration.hint(hintText, currentQuestion.question), false);
    else speak(`Gợi ý dành cho cả phòng: ${hintText}`, { about: 'quiz', urgent: false });
    return true;
  }

  function activateX2({ sponsor = 'Nhà tài trợ', addQuestions = 3, vip = false, shield = false, user = null, giftName = '', total = 0 } = {}) {
    roomX2QuestionsLeft += addQuestions;
    roomX2Sponsor = sponsor;
    if (shield && user) {
      const p = ensurePlayer(user);
      p.shield = true;
    }
    const duration = vip ? 8000 : 6000;
    vipBanner = {
      vip,
      shield,
      sponsor,
      addQuestions,
      questionsLeft: roomX2QuestionsLeft,
      giftName,
      total,
      text: vip
        ? `👑 VIP ${sponsor} tài trợ X2 (${addQuestions} câu) + Khiên giữ chuỗi!`
        : `⚡ ${sponsor} kích hoạt X2 điểm (${addQuestions} câu)!`,
    };
    vipBannerUntil = nowFn() + duration;
    emit({
      kind: 'quiz.x2',
      at: nowFn(),
      vip,
      shield,
      sponsor,
      addQuestions,
      questionsLeft: roomX2QuestionsLeft,
      giftName,
      total,
      ...(user ? { user: userLite(user) } : {}),
    });
    if (vip) speak(`Cảm ơn VIP ${sponsor} đã kích hoạt nhân đôi điểm ${addQuestions} câu và nhận khiên bảo vệ chuỗi!`, { about: 'gift', urgent: true });
    else speak(`Cảm ơn ${sponsor} đã bật nhân đôi điểm cho ${addQuestions} câu hỏi!`, { about: 'gift', urgent: false });
  }

  function getLeaderboard(limit = 8) {
    return [...players.values()]
      .sort((a, b) => (b.score - a.score) || (b.correctCount - a.correctCount) || (a.bestTimeMs - b.bestTimeMs))
      .slice(0, limit)
      .map((p, i) => ({
        rank: i + 1,
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        streak: p.streak,
        correctCount: p.correctCount,
        shield: Boolean(p.shield),
        lastPoints: p.lastPoints || 0,
      }));
  }

  function getWeeklyTop(limit = 8) {
    ensureCurrentWeek();
    return Object.values(weeklyData.players)
      .sort((a, b) => (b.score - a.score) || (b.correctCount - a.correctCount))
      .slice(0, limit)
      .map((p, i) => ({
        rank: i + 1,
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        correctCount: p.correctCount || 0,
      }));
  }

  function tick() {
    const now = nowFn();
    if (vipBanner && now >= vipBannerUntil) {
      vipBanner = null;
      onChange();
    }
    if (awaitingStart || pausedAt !== null) return;
    if (now >= phaseEndsAt) advancePhase();
  }

  function reloadBank(snapshot) {
    loadBankSnapshot(snapshot);
    onChange();
  }

  function handleChat(user, text, { simulated = false } = {}) {
    if (phase !== 'question' || pausedAt !== null || !currentQuestion) return null;
    const choice = parseAnswerChoice(text);
    if (choice === null) return null;
    if (eliminated.includes(choice)) return null;
    const lite = userLite(user);
    if (votes.has(lite.id)) return null; // First valid vote per question locks in.

    ensurePlayer(lite);
    if (!rewardSession.finalized && !simulated && syncRewardPlayerMeta(lite)) saveRewardState();
    const at = nowFn();
    const elapsedMs = Math.max(0, at - phaseStartedAt - phasePausedMs);
    votes.set(lite.id, { user: lite, choice, at, elapsedMs, simulated: Boolean(simulated) });
    optionCounts[choice] += 1;
    optionVoters[choice].push(lite);
    if (optionVoters[choice].length > 12) optionVoters[choice].shift();

    const payload = {
      kind: 'quiz.vote',
      at,
      user: lite,
      optionIndex: choice,
      optionCounts: [...optionCounts],
      optionVoters: optionVoters.map((arr) => arr.slice(-12)),
      responderCount: votes.size,
    };
    emit(payload);
    onChange();
    return choice;
  }

  function handleLike(user, count = 1) {
    if (phase !== 'question' || fiftyFiftyTriggered) return;
    const inc = Math.max(1, Number(count) || 1);
    questionLikes += inc;
    if (questionLikes >= cfg.likesTarget) triggerFiftyFifty('likes');
    onChange();
  }

  function handleShare(user) {
    if (phase !== 'question' || shareHintTriggered) return;
    questionShares += 1;
    if (questionShares >= cfg.sharesTarget) triggerHint('shares');
    onChange();
  }

  function handleGift(user, { giftName = '', total = 0 } = {}) {
    const coins = Number(total) || 0;
    const sponsor = user?.name || 'Nhà tài trợ';
    if (coins >= 1 && phase === 'question' && !shareHintTriggered) {
      triggerHint('gift');
    }
    if (coins >= 100) {
      activateX2({ sponsor, addQuestions: 5, vip: true, shield: true, user, giftName, total: coins });
    } else if (coins >= 10) {
      activateX2({ sponsor, addQuestions: 3, vip: false, shield: false, user, giftName, total: coins });
    }
    onChange();
  }

  function openNewRewardSession() {
    const previousFinal = getRewardFinal();
    const hadUnfinalized = !rewardSession.finalized && Object.keys(rewardSession.players).length > 0;
    const nextNumber = Math.max(
      Number(rewardSession.number) || 0,
      ...rewardFinalized.map((s) => Number(s.sessionNumber) || 0),
    ) + 1;
    rewardSession = makeRewardSession(nextNumber);
    saveRewardState();
    emit({
      kind: 'quiz.rewardSession',
      at: nowFn(),
      sessionId: rewardSession.id,
      sessionNumber: rewardSession.number,
      previousFinalId: previousFinal?.id || null,
      discardedUnfinalized: hadUnfinalized,
    });
    return { previousFinal, hadUnfinalized };
  }

  // A finalized reward session keeps the overlay on the award screen. Manual restart
  // actions must leave that screen so Trận 1 is actually visible again; the finalized
  // snapshot stays in rewardHistory for review.
  function ensureRestartableRewardSession() {
    if (!rewardSession.finalized) return;
    openNewRewardSession();
  }

  function handleAction({ action, topicId } = {}) {
    switch (action) {
      case 'skip':
        advancePhase();
        return { ok: true, action, state: getState() };
      case 'pause':
        if (!awaitingStart && pausedAt === null) {
          pausedAt = nowFn();
          onChange();
        }
        return { ok: true, action, state: getState() };
      case 'resume':
        if (!awaitingStart && pausedAt !== null) {
          const now = nowFn();
          const remaining = Math.max(0, phaseEndsAt - pausedAt);
          const resumedRemaining = Math.max(remaining, pausedNarrationMinMs);
          if (phase === 'question') questionDurationMs += resumedRemaining - remaining;
          phaseEndsAt = now + resumedRemaining;
          phasePausedMs += now - pausedAt;
          pausedAt = null;
          pausedNarrationMinMs = 0;
          onChange();
        }
        return { ok: true, action, state: getState() };
      case 'startGame':
        if (awaitingStart) {
          awaitingStart = false;
          setPhase('intermission', cfg.intermissionMs);
          onChange();
        }
        return { ok: true, action, state: getState() };
      case 'fiftyFifty':
        if (phase === 'question') triggerFiftyFifty('admin');
        onChange();
        return { ok: true, action, state: getState() };
      case 'hint':
        if (phase === 'question') triggerHint('admin');
        onChange();
        return { ok: true, action, state: getState() };
      case 'x2':
        activateX2({ sponsor: 'Ban tổ chức', addQuestions: 3, vip: false, shield: false });
        onChange();
        return { ok: true, action, state: getState() };
      case 'newMatch':
        // "Trận mới / Chơi lại từ đầu" always restarts from Trận 1 · Chặng 1 · Câu 1.
        ensureRestartableRewardSession();
        startNewMatch({ matchNumber: 1 });
        onChange();
        return { ok: true, action, state: getState() };
      case 'resetToStart':
        // Fresh app entry: back to Trận 1 and frozen at intermission until Start.
        ensureRestartableRewardSession();
        startNewMatch({ matchNumber: 1, start: false });
        onChange();
        return { ok: true, action, state: getState() };
      case 'resetWeekly':
        weeklyData = { week: isoWeekKey(new Date(nowFn())), players: {} };
        saveWeekly();
        onChange();
        return { ok: true, action, state: getState() };
      case 'finalizeReward': {
        // Only after the current question has been graded (not while phase === 'question').
        if (rewardSession.finalized) {
          return { ok: true, action, alreadyFinalized: true, snapshot: getRewardFinal(), state: getState() };
        }
        if (phase === 'question') {
          return { ok: false, error: 'Hãy chờ câu hiện tại chấm đáp án xong rồi mới chốt trao quà' };
        }
        const snapshot = makeRewardSnapshot();
        rewardSession.finalized = true;
        rewardSession.finalizedAt = snapshot.finalizedAt;
        rewardFinalized.push(snapshot);
        saveRewardState();
        emit({
          kind: 'quiz.rewardFinalized',
          at: nowFn(),
          snapshot: cloneReward(snapshot),
          top5: snapshot.top5.map((e) => ({ ...e })),
        });
        onChange();
        return { ok: true, action, snapshot: cloneReward(snapshot), state: getState() };
      }
      case 'newRewardSession': {
        const { previousFinal, hadUnfinalized } = openNewRewardSession();
        onChange();
        return {
          ok: true,
          action,
          session: getRewardSessionState(),
          previousFinal,
          discardedUnfinalized: hadUnfinalized,
          state: getState(),
        };
      }
      case 'setTopic': {
        const target = topics.find((t) => t.id === topicId);
        if (!target) return { ok: false, error: `Không tìm thấy chủ đề "${topicId}"` };
        forcedTopicId = target.id;
        if (phase === 'intermission' || phase === 'leaderboard') {
          selectedTopic = target;
        }
        onChange();
        return { ok: true, action, topicId: target.id, state: getState() };
      }
      default:
        return { ok: false, error: `Lệnh quiz không hợp lệ: ${action}` };
    }
  }

  function resetMatch() {
    startNewMatch({ matchNumber: 1 });
    onChange();
  }

  function getState() {
    const now = nowFn();
    const isReveal = phase === 'reveal';
    const paused = pausedAt !== null;
    const timeLeftMs = awaitingStart
      ? cfg.intermissionMs
      : Math.max(0, phaseEndsAt - (pausedAt ?? now));
    const activeVip = vipBanner && now < vipBannerUntil ? vipBanner : null;
    const pendingTopic = forcedTopicId ? (topics.find((t) => t.id === forcedTopicId) || null) : null;
    const rewardEntries = getRewardEntries();
    const rewardHistory = rewardFinalized.slice().reverse();

    return {
      enabled: true,
      phase,
      ...(narration ? { narrationKey: narrationKey(), questionDurationMs } : {}),
      paused: paused || awaitingStart,
      awaitingStart,
      phaseEndsAt: paused || awaitingStart ? null : phaseEndsAt,
      timeLeftMs,
      matchNumber,
      blockNumber,
      totalBlocks: cfg.totalBlocks,
      questionInBlock,
      questionsPerBlock: cfg.questionsPerBlock,
      topics: topics.map((t) => ({ ...t })),
      selectedTopic: selectedTopic ? { ...selectedTopic } : null,
      pendingTopic: pendingTopic ? { ...pendingTopic } : null,
      question: currentQuestion ? {
        id: currentQuestion.id,
        topic: currentQuestion.topic,
        text: currentQuestion.question,
        options: [...currentQuestion.options],
        eliminated: [...eliminated],
        hint: shareHintTriggered ? (currentQuestion.hint || null) : null,
        correctIndex: isReveal ? currentQuestion.correctIndex : null,
        funFact: isReveal ? (currentQuestion.funFact || null) : null,
      } : null,
      questionLikes,
      likesTarget: cfg.likesTarget,
      fiftyFiftyTriggered,
      questionShares,
      sharesTarget: cfg.sharesTarget,
      shareHintTriggered,
      roomX2QuestionsLeft,
      roomX2Sponsor,
      responderCount: votes.size,
      optionCounts: [...optionCounts],
      optionVoters: optionVoters.map((arr) => arr.slice(-12)),
      correctSolverCount,
      fastestSolvers: fastestSolvers.map((s) => ({ ...s })),
      leaderboard: getLeaderboard(8),
      weeklyTop: getWeeklyTop(8),
      rewardSession: getRewardSessionState(),
      rewardLeaderboard: rewardEntries,
      rewardTop5: rewardEntries.slice(0, 5).map((e) => ({ ...e })),
      rewardFinal: rewardHistory.length ? cloneReward(rewardHistory[0]) : null,
      rewardHistory: cloneReward(rewardHistory),
      bankStats: { ...bankStats, byTopic: { ...(bankStats.byTopic || {}) } },
      vipBanner: activeVip,
      mcSubtitle,
    };
  }

  return {
    tick,
    reloadBank,
    handleChat,
    handleLike,
    handleShare,
    handleGift,
    handleAction,
    resetMatch,
    getState,
    narrationKey,
    allowNarrationToFinish,
    dispose() {},
  };
}
