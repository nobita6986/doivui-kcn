import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const MOBILE_HTML = path.join(ROOT, 'public/mobile/index.html');
const html = fs.readFileSync(MOBILE_HTML, 'utf8');
const inlineScript = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';

test('mobile quiz menu exposes Pause/Resume and re-select topic controls', () => {
  assert.match(html, /id="btnQuizPause"[^>]*>⏸ Tạm dừng</);
  assert.match(html, /id="quizTopicBox"/);
  assert.match(html, /id="quizTopicSelect"[^>]*aria-label="Chọn lại chủ đề"/);
  assert.match(html, /id="quizTopicPending"[^>]*role="status"/);
  assert.match(html, /Chọn lại chủ đề/);
  assert.match(html, /chủ đề mới áp dụng từ câu kế tiếp/);
});

test('mobile game screen exposes Menu open and Back close controls', () => {
  assert.match(html, /id="btnCloseMenu"[^>]*>← Quay lại</);
  assert.match(html, /id="btnOpenMenu"[^>]*>☰ Menu</);
  assert.match(html, /#drawerWrap:not\(\.hidden\)\s*~\s*#btnOpenMenu/);
  assert.match(html, /#startGate:not\(\.hidden\)\s*~\s*#btnOpenMenu/);
  assert.doesNotMatch(html, /#unlockHotspot\.active\s*~\s*#btnOpenMenu/);
  assert.match(inlineScript, /btnOpenMenu\.addEventListener\('click',\s*\(\)\s*=>\s*\{\s*drawerWrap\.classList\.remove\('hidden'\)/);
  assert.match(inlineScript, /btnCloseMenu\.addEventListener\('click',\s*\(\)\s*=>\s*\{\s*drawerWrap\.classList\.add\('hidden'\)/);
});

test('mobile start gate opens normal game with Menu; Lên Sóng Sạch keeps compact Menu visible', () => {
  assert.match(html, /id="startGate"[^>]*role="dialog"/);
  assert.match(html, /id="btnStartGame"[^>]*>▶ Bắt đầu trò chơi</);
  assert.match(html, /id="btnStartConfig"/);
  assert.match(inlineScript, /stageFrame\.contentWindow\?\.postMessage\(\{ type: 'kcn-start-game' \}, location\.origin\)/);
  assert.match(inlineScript, /function startGameFromGate\(\)/);
  assert.match(inlineScript, /btnStartGame\.addEventListener\('click', startGameFromGate\)/);
  assert.match(inlineScript, /notifyStartGateToFrame\(\)/);
  const startBlock = inlineScript.match(/function startGameFromGate\(\) \{[\s\S]*?\n  \}/)?.[0] || '';
  assert.ok(startBlock.length > 100);
  assert.match(startBlock, /document\.body\.classList\.remove\('clean-stage', 'start-gate-open'\)/);
  assert.match(startBlock, /drawerWrap\.classList\.add\('hidden'\)/);
  assert.match(startBlock, /notifyStageFitToFrame\(\)/);
  assert.match(startBlock, /await appEntryGameInit/);
  assert.match(startBlock, /postJson\('\/api\/quiz\/action', \{ action: 'startGame' \}, null\)/);
  assert.doesNotMatch(startBlock, /setCleanMode\(true\)/);
  assert.match(inlineScript, /btnCleanStage\.addEventListener\('click', \(\) => setCleanMode\(!isClean\)\)/);
  assert.doesNotMatch(inlineScript, /btnStartGame\.addEventListener\('click',[^\n]*applyStageSrc/);
});

test('reopening the APP resets the quiz to Trận 1 paused until Start is pressed', () => {
  assert.match(inlineScript, /let appEntryGameInit = Promise\.resolve\(null\)/);
  assert.match(inlineScript, /function prepareQuizForStartGate\(\)/);
  assert.match(inlineScript, /fetch\('\/api\/quiz', \{ cache: 'no-store' \}\)/);
  assert.match(inlineScript, /postJson\('\/api\/quiz\/action', \{ action: 'resetToStart' \}, null\)/);
  assert.match(inlineScript, /appEntryGameInit = prepareQuizForStartGate\(\);/);
  assert.match(inlineScript, /if \(prep\?\.quizEnabled\)/);
  assert.match(inlineScript, /action: 'startGame'/);
});

test('the Studio output can open during a paused quiz without resetting or writing to it', async () => {
  const pageMode = inlineScript.match(/  const pageParams =[\s\S]*?\n  const studioOutput =[^\n]+/)?.[0];
  const prepareOnOpen = inlineScript.match(/  [^\n]*appEntryGameInit = prepareQuizForStartGate\(\);\r?\n\r?\n  \/\/ Quiz buttons/)?.[0];
  const send = inlineScript.match(/  function sendWs\(payload\) \{[\s\S]*?\n  \}/)?.[0];
  const post = inlineScript.match(/  async function postJson\([^\n]+\{[\s\S]*?\n  \}/)?.[0];
  assert.ok(pageMode && prepareOnOpen && send && post);

  const writes = [];
  const scope = {
    location: { search: '?studio=1&output=1' },
    URLSearchParams,
    appEntryGameInit: null,
    prepareQuizForStartGate: () => writes.push('resetToStart'),
    ws: { readyState: 1, send: () => writes.push('control command') },
    fetch: async () => { writes.push('POST'); return { json: async () => ({ ok: true }) }; },
  };
  await vm.runInNewContext(`${pageMode}\n${prepareOnOpen}\n${send}\n${post}\n
    sendWs({ type: 'disconnect' });
    postJson('/api/quiz/action', { action: 'resume' });
  `, scope);
  assert.deepEqual(writes, []);

  scope.location.search = '?studio=1';
  vm.runInNewContext(`${pageMode}\n${prepareOnOpen}`, { ...scope });
  assert.deepEqual(writes, ['resetToStart']);
});

test('clean stage keeps compact Menu top-left clear of logo, Camera MC and game content', () => {
  assert.match(html, /body\.template-b \.game-menu-btn \{[^}]*top: max\(calc\(var\(--template-top\) \+ 12 \* var\(--template-px\)\)[^}]*left: calc\(var\(--template-left\) \+ 14 \* var\(--template-px\)\);[^}]*height: calc\(29 \* var\(--template-px\)\);/);
  assert.match(html, /body\.clean-stage:not\(\.template-b\) \.game-menu-btn::before \{\s*content: '☰';/);
  assert.doesNotMatch(html, /id="unlockHotspot"|id="holdHint"/);
  const cleanBlock = inlineScript.match(/function setCleanMode\(clean\) \{[\s\S]*?\n  \}/)?.[0] || '';
  assert.ok(cleanBlock.length > 100);
  assert.match(cleanBlock, /document\.body\.classList\.toggle\('clean-stage', clean\)/);
  assert.match(cleanBlock, /syncCleanStageButton\(\)/);
  // Chưa bấm Start thì không được ẩn cổng Start (nếu không audio bị khóa vĩnh viễn).
  assert.match(cleanBlock, /if \(clean && !gameStarted\)/);
  assert.match(cleanBlock, /startGate\.classList\.remove\('hidden'\)/);
  assert.match(cleanBlock, /document\.body\.classList\.add\('start-gate-open'\)/);
  assert.doesNotMatch(cleanBlock, /unlockHotspot|holdHint|holdCircle/);
  const openBlock = inlineScript.match(/btnOpenMenu\.addEventListener\('click',[\s\S]*?\n  \}\);/)?.[0] || '';
  assert.ok(openBlock.length > 50);
  assert.doesNotMatch(openBlock, /setCleanMode|applyStageSrc|connectWs/);
  const closeBlock = inlineScript.match(/btnCloseMenu\.addEventListener\('click',[\s\S]*?\n  \}\);/)?.[0] || '';
  assert.ok(closeBlock.length > 50);
  assert.doesNotMatch(closeBlock, /setCleanMode|applyStageSrc|connectWs/);
});

test('Studio keeps both game buttons inside the visible part of the operator window', () => {
  const operatorRules = html.match(/body\.studio-mode\.template-b:not\(\.studio-output\) \{([^}]+)\}/)?.[1] || '';
  assert.match(operatorRules, /--studio-controls-top:\s*max\([^;]*var\(--studio-visible-top,\s*0px\)/);
  assert.match(html, /\.studio-mode\.template-b :is\(#btnOpenMenu, #btnStageQuizPause\) \{[^}]*top: var\(--studio-controls-top\)/);
  assert.match(html, /\.studio-mode\.template-b #btnStageQuizPause \{[^}]*left: var\(--studio-pause-left\)/);
  assert.match(html, /body\.studio-output :is\([^)]*#btnOpenMenu, #btnStageQuizPause[^)]*\) \{\s*display: none !important;/);
});

test('restart match uses newMatch, clear confirmation, single POST guard and closes menu after success', () => {
  assert.match(html, /id="btnRestartMatch"[^>]*data-qact="newMatch"[^>]*>↻ Chơi lại từ đầu</);
  assert.doesNotMatch(html, />[^<]*Trận mới</);
  assert.match(inlineScript, /Chơi lại từ đầu\?\\nThao tác này sẽ xóa điểm trận hiện tại và quay về Trận 1 · Chặng 1 · Câu 1\./);
  assert.match(inlineScript, /newMatch: '↻ Đã quay về Trận 1 · Chặng 1 · Câu 1'/);
  assert.match(inlineScript, /const quizActionBusy = new Set\(\)/);
  assert.match(inlineScript, /if \(quizActionBusy\.has\(action\)\) return;/);
  assert.match(inlineScript, /quizActionBusy\.add\(action\)/);
  assert.match(inlineScript, /postJson\('\/api\/quiz\/action', \{ action \}/);
  assert.match(inlineScript, /if \(action === 'newMatch'\) \{\s*closeMenuAfterRestart\(\);\s*showToast\(QUIZ_OK_MSGS\.newMatch\);/);
  assert.match(inlineScript, /function closeMenuAfterRestart\(\) \{\s*drawerWrap\.classList\.add\('hidden'\);/);
  const restartBlock = inlineScript.match(/function closeMenuAfterRestart\(\) \{[\s\S]*?\n  \}/)?.[0] || '';
  assert.ok(restartBlock.length > 50);
  assert.doesNotMatch(restartBlock, /applyStageSrc|connectWs|location\.reload/);
});

test('toast leaves the full Menu button unobstructed in normal mode and both Template B modes', () => {
  assert.match(html, /body:not\(\.clean-stage\):not\(\.start-gate-open\) > #toast,\s*body\.template-b:not\(\.start-gate-open\) > #toast \{[^}]*left: 104px;[^}]*right: 8px;[^}]*white-space: normal;/);
  assert.match(html, /body\.template-b:not\(\.start-gate-open\) > #toast\.show \{ transform: translateY\(0\); \}/);
});

test('mobile quiz menu syncs pause state and posts pause/resume/setTopic actions', () => {
  assert.match(inlineScript, /quizPaused \? '▶️ Tiếp tục' : '⏸ Tạm dừng'/);
  assert.match(inlineScript, /const action = quizPaused \? 'resume' : 'pause'/);
  assert.match(inlineScript, /action: 'setTopic', topicId/);
  assert.match(inlineScript, /pendingTopic/);
  assert.match(inlineScript, /isDeferredTopicPhase/);
  assert.match(inlineScript, /applyQuizState\(st\.quiz\)/);
  assert.match(inlineScript, /áp dụng từ câu kế tiếp/);
});

test('mobile award review screen uses T1B reward session data for the full list and 5th-place ties', () => {
  assert.match(html, /id="btnReviewResults"[^>]*>📋 Xem lại kết quả</);
  assert.match(html, /id="resultsReview"[^>]*role="dialog"/);
  assert.match(html, /id="reviewStatus"/);
  assert.match(html, /id="reviewSummary"/);
  assert.match(html, /id="reviewList"/);
  assert.match(inlineScript, /q\.rewardSession/);
  assert.match(inlineScript, /q\.rewardTop5/);
  assert.match(inlineScript, /q\.rewardLeaderboard/);
  assert.match(inlineScript, /q\.rewardFinal/);
  assert.match(inlineScript, /q\.rewardHistory/);
  assert.match(inlineScript, /snapshot\.entries/);
  assert.match(inlineScript, /snapshot\.top5/);
  assert.match(inlineScript, /cutoffRank/);
  assert.match(inlineScript, /tieAtCutoff/);
  assert.match(inlineScript, /tieExtras/);
  assert.match(inlineScript, /Đồng hạng vị trí/);
  assert.match(inlineScript, /LIVE vẫn đang chạy/);
  assert.match(inlineScript, /LIVE đã ngắt/);
  assert.match(inlineScript, /btnReviewResults\.addEventListener\('click', openResultsReview\)/);
  assert.match(inlineScript, /applyQuizState\(st\.quiz\)/);
});

test('mobile comments feed shows viewer name/text newest last and keeps a short deduped RAM list', () => {
  assert.match(html, /id="commentsSection"/);
  assert.match(html, /id="commentsMenuList"[^>]*role="log"/);
  assert.match(html, /id="commentsReader"[^>]*role="dialog"/);
  assert.match(html, /id="commentsReaderList"[^>]*role="log"/);
  assert.match(html, /id="btnOpenCommentsReader"[^>]*>🔎 Đọc to bình luận gần đây</);
  assert.match(html, /id="btnCommentsReaderBack"[^>]*>← Quay lại</);
  assert.match(inlineScript, /msg\.type === 'chat'/);
  assert.match(inlineScript, /msg\.type === 'chat-feed'/);
  assert.match(inlineScript, /\} else if \(msg\.type === 'chat-feed'\) \{\s*applyChatFeedInit\(msg\);/);
  assert.match(inlineScript, /msg\.chatFeed/);
  assert.match(inlineScript, /function applyChatFeedInit\(feed\)/);
  assert.match(inlineScript, /chatFeedMode = \['live', 'demo', 'idle'\]\.includes\(feed\.mode\) \? feed\.mode : 'idle'/);
  assert.match(inlineScript, /function handleChatMessage\(msg\)/);
  assert.match(inlineScript, /chatFeedMode = \['live', 'demo', 'idle'\]\.includes\(feed\.mode\)/);
  assert.match(inlineScript, /raw\.name \?\? user\.name/);
  assert.match(inlineScript, /raw\.text \?\? raw\.comment/);
  assert.match(inlineScript, /const at = Number\(raw\.at\) \|\| 0;/);
  assert.match(inlineScript, /const id = String\(raw\.id \?\? raw\.msgId/);
  assert.match(inlineScript, /const byId = new Map\(next\.map\(\(it, idx\) => \[it\.id, idx\]\)\)/);
  assert.match(inlineScript, /next\.sort\(\(a, b\) => \(Number\(a\.at\) \|\| 0\) - \(Number\(b\.at\) \|\| 0\)\)/);
  assert.match(inlineScript, /chatItems = next\.slice\(-COMMENTS_MAX\)/);
  assert.match(inlineScript, /comment-name/);
  assert.match(inlineScript, /comment-text/);
  assert.match(inlineScript, /const newest = idx === items\.length - 1 \? ' newest' : ''/);
  assert.match(inlineScript, /scrollTop = menuStick \? commentsMenuList\.scrollHeight : menuScroll/);
  assert.match(inlineScript, /function openCommentsReader\(\)/);
  assert.match(inlineScript, /function closeCommentsReader\(\{ toGame = true \} = \{\}\)/);
  assert.match(inlineScript, /btnCommentsReaderBack\.addEventListener\('click', \(\) => closeCommentsReader\(\{ toGame: true \}\)\)/);
  assert.match(inlineScript, /drawerWrap\.classList\.add\('hidden'\)/);
  assert.doesNotMatch(inlineScript, /applyStageSrc\([^)]*comments/i);
});

test('mobile game comments and LIVE join notices default on, persist and only show when enabled including Clean Stage', () => {
  assert.match(html, /id="chkShowGameComments"[^>]*type="checkbox"|type="checkbox"[^>]*id="chkShowGameComments"/);
  assert.match(html, /Hiện bình luận &amp; người mới tham gia LIVE trên màn game/);
  assert.match(html, /bình luận mới nhất và thông báo người mới tham gia LIVE ở khung dưới trò chơi/);
  assert.match(html, /id="gameComments"[^>]*aria-label="Bình luận mới nhất trên màn game"/);
  assert.match(inlineScript, /const COMMENTS_PREFS_KEY = 'kcn_comments_prefs'/);
  assert.match(inlineScript, /const commentPrefs = \{ showOnGame: true \}/);
  assert.match(inlineScript, /localStorage\.setItem\(COMMENTS_PREFS_KEY, JSON\.stringify\(commentPrefs\)\)/);
  assert.match(inlineScript, /document\.body\.classList\.toggle\('show-game-comments', Boolean\(commentPrefs\.showOnGame\)\)/);
  assert.match(inlineScript, /const JOIN_ALERT_TTL_MS = 12000/);
  assert.match(inlineScript, /msg\.type === 'join-notice'/);
  assert.match(inlineScript, /\} else if \(msg\.type === 'join-feed'\) \{\s*applyJoinFeedInit\(msg\);/);
  assert.match(inlineScript, /msg\.joinFeed/);
  assert.match(inlineScript, /function applyJoinFeedInit\(feed\)/);
  assert.match(inlineScript, /function handleJoinNotice\(msg\)/);
  assert.match(inlineScript, /function normalizeJoinItem\(raw, fallbackSource\)/);
  assert.match(inlineScript, /function activeJoinItems\(now = Date\.now\(\)\)/);
  assert.match(inlineScript, /function scheduleJoinExpiry\(\)/);
  assert.match(html, /\.game-join-row \{/);
  assert.match(inlineScript, /game-join-row/);
  assert.match(inlineScript, /vừa tham gia LIVE/);
  assert.match(inlineScript, /function layoutGameComments\(\)/);
  assert.match(inlineScript, /function layoutTemplateB\(\) \{[\s\S]*?const comments = templateBComments\.getBoundingClientRect\(\)/);
  assert.match(inlineScript, /const limit = layoutGameComments\(\)/);
  assert.match(html, /body\.show-game-comments #gameComments \{ display: flex; \}/);
  assert.match(html, /body\.start-gate-open #gameComments \{ display: none !important; \}/);
  assert.match(inlineScript, /layoutGameComments\(\);\r?\n    if \(clean\)/);
  assert.match(inlineScript, /function startGameFromGate\(\)[\s\S]*?layoutGameComments\(\);/);
  assert.match(inlineScript, /function setCleanMode\(clean\)[\s\S]*?layoutGameComments\(\);/);
});

test('the latest LIVE comment stays visible when join notifications compete for space', () => {
  const render = inlineScript.match(/  function renderGameComments\(\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(render);
  const gameComments = { dataset: {} };
  const scope = vm.createContext({
    gameComments,
    layoutGameComments: () => 1,
    studioMode: false,
    chatItems: [{ id: 'chat-1', name: 'Lan', text: 'Chào MC' }],
    activeJoinItems: () => [{ id: 'join-1', name: 'Minh' }, { id: 'join-2', name: 'An' }],
    escHtml: (value) => value,
  });
  vm.runInContext(`${render}\nrenderGameComments()`, scope);
  assert.match(gameComments.innerHTML, /Chào MC/);
  assert.equal(gameComments.dataset.joinCount, '0');

  scope.studioMode = true;
  scope.layoutGameComments = () => 2;
  scope.chatItems.push({ id: 'chat-2', name: 'Hà', text: 'Đáp án B' });
  vm.runInContext('renderGameComments()', scope);
  assert.match(gameComments.innerHTML, /Chào MC.*Đáp án B/);
  assert.equal(gameComments.dataset.joinCount, '0');
});

test('mobile resumes Camera MC after Android WebView background/freeze and explains Euler 429 limits', () => {
  assert.match(inlineScript, /function resumeCameraOnReturn\(\)/);
  assert.match(inlineScript, /document\.addEventListener\('visibilitychange', handleReturnToForeground\)/);
  assert.match(inlineScript, /window\.addEventListener\('pageshow', handleReturnToForeground\)/);
  assert.match(inlineScript, /window\.addEventListener\('focus', handleReturnToForeground\)/);
  assert.match(inlineScript, /const hasLiveTrack = Boolean\(camStream && camStream\.getVideoTracks\(\)\.some\(\(t\) => t\.readyState === 'live'\)\)/);
  assert.match(inlineScript, /ensureCameraStream\(camPrefs\.facing\)/);
  assert.match(inlineScript, /video\.play\?\.\(\)\.catch\(\(\) => \{\}\)/);
  assert.match(inlineScript, /TikTok\/Euler giới hạn kết nối \(429\)/);
  assert.match(inlineScript, /EULER_API_KEY miễn phí/);
  assert.match(inlineScript, /refreshLiveBadges/);
});

test('Camera MC accepts saved beauty levels and migrates the old on/off preference', () => {
  const picker = html.match(/<select id="camBeautyLevel">([\s\S]+?)<\/select>/)?.[1] || '';
  const beautyLevels = new Set([...picker.matchAll(/value="([^"]+)"/g)].map(([, value]) => value));
  assert.deepEqual([...beautyLevels], ['off', 'light', 'natural', 'strong']);
  const resolveLevel = inlineScript.match(/function getBeautyLevel\(prefs\) \{[\s\S]+?\n  \}/)?.[0];
  assert.ok(resolveLevel);
  const getBeautyLevel = vm.runInNewContext(`${resolveLevel}\ngetBeautyLevel`, { beautyLevels });
  assert.equal(getBeautyLevel({ beauty: true }), 'natural');
  assert.equal(getBeautyLevel({ beauty: false }), 'off');
  assert.equal(getBeautyLevel({ beautyLevel: 'strong', beauty: true }), 'strong');
  assert.equal(getBeautyLevel({ beautyLevel: 'strong', beauty: false }), 'off');
  assert.equal(getBeautyLevel({ beautyLevel: 'light' }), 'light');
  assert.equal(getBeautyLevel({ beautyLevel: 'unknown' }), 'off');
});

test('Camera MC shares a pending camera request and releases it if disabled before permission arrives', async () => {
  const code = inlineScript.match(/async function ensureCameraStream\(facing\) \{[\s\S]+?\n  \}/)?.[0];
  assert.ok(code);
  const pending = [];
  const scope = {
    camStream: null, camStreamFacing: null, pendingCamera: null, studioMode: false,
    stopCameraStream() { scope.camStream = scope.camStreamFacing = scope.pendingCamera = null; },
    navigator: { mediaDevices: { getUserMedia: () => new Promise((resolve) => pending.push(resolve)) } },
  };
  const ensure = vm.runInNewContext(`${code}\nensureCameraStream`, scope);
  const first = ensure('user');
  const second = ensure('user');
  assert.equal(pending.length, 1);
  const stream = {};
  pending[0](stream);
  assert.deepEqual(await Promise.all([first, second]), [stream, stream]);

  const switching = ensure('environment');
  assert.equal(pending.length, 2);
  scope.stopCameraStream();
  let released = false;
  pending[1]({ getTracks: () => [{ stop() { released = true; } }] });
  assert.equal(await switching, null);
  assert.equal(released, true);
  assert.equal(scope.camStream, null);
});

test('mobile LIVE auth settings saves Euler API key and proxy through /api/live/proxy', () => {
  assert.match(html, /id="liveAuthDetails"/);
  assert.match(html, /id="eulerKeyInput"[^>]*type="password"|type="password"[^>]*id="eulerKeyInput"/);
  assert.match(html, /id="proxyInput"/);
  assert.match(html, /id="btnSaveLiveAuth"/);
  assert.match(inlineScript, /btnSaveLiveAuth\.addEventListener\('click'/);
  assert.match(inlineScript, /\/api\/live\/proxy/);
  assert.match(inlineScript, /payload\.signApiKey = signApiKey/);
  assert.match(inlineScript, /payload\.tiktokProxyUrl = tiktokProxyUrl/);
});

test('mobile shows absolute retry clock and locks Connect LIVE during cooldown', () => {
  assert.match(html, /\.btn:disabled\s*\{[^}]*cursor:\s*not-allowed/);
  assert.match(inlineScript, /function formatRetryClock\(ts\)/);
  assert.match(inlineScript, /function updateConnectButton\(\)/);
  assert.match(inlineScript, /function setConnectCooldown\(until\)/);
  assert.match(inlineScript, /if \(connectRetryAt > Date\.now\(\)\)/);
  assert.match(inlineScript, /btnConnect\.disabled = true/);
  assert.match(inlineScript, /btnConnect\.textContent = `⏳ Chờ \$\{clock\}`/);
  assert.match(inlineScript, /Hệ thống sẽ tự thử lại lúc \$\{clock\}/);
  assert.match(inlineScript, /const rawRetryAt = Number\(live\.retryAt\) \|\| 0/);
  assert.match(inlineScript, /setConnectCooldown\(retryAt\)/);
  assert.match(inlineScript, /liveText\.textContent = `⏳ Thử lại lúc \$\{retryClock\}`/);
  assert.match(inlineScript, /startStatusText\.textContent = retryClock\s*\?\s*`LIVE @\$\{live\.username \|\| ''\} sẽ thử lại lúc \$\{retryClock\}`/);
  assert.match(inlineScript, /bypassRetryAt = Number\(lastStateMsg\?\.live\?\.retryAt\) \|\| 0/);
});

test('mobile recovers an open but silent control socket using a read-only quiz snapshot', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const sockets = [];
  class Socket {
    static OPEN = 1;
    static CLOSING = 2;
    readyState = 0;
    sent = [];
    constructor() { sockets.push(this); }
    open() { this.readyState = Socket.OPEN; this.onopen(); }
    send(data) { this.sent.push(JSON.parse(data)); }
    message(msg) { this.onmessage({ data: JSON.stringify(msg) }); }
    close() { this.readyState = 3; this.onclose(); }
  }

  let respondToSnapshot;
  const requests = [];
  const published = [];
  const oldQuiz = { enabled: true, matchNumber: 9, questionInBlock: 1 };
  const currentQuiz = { ...oldQuiz, matchNumber: 10, questionInBlock: 2 };
  const nextQuiz = { ...currentQuiz, questionInBlock: 3 };
  const page = {
    ws: null, wsReplyTimer: null, wsRetryTimer: null, expectedWsReply: '',
    WebSocket: Socket, window: new EventTarget(), document: { visibilityState: 'visible' },
    navigator: { onLine: true }, location: { protocol: 'https:', host: 'localhost' },
    setTimeout, clearTimeout, setInterval, AbortController,
    quizState: oldQuiz, templateBFrame: null, channelInput: {},
    liveDot: {}, liveText: {}, liveStatusBar: { dataset: {} },
    syncLiveStatusBar() {},
    applyQuizState(quiz) { page.quizState = quiz; },
    notifyQuizStateToFrame() { published.push(page.quizState.questionInBlock); },
    renderState({ quiz }, { syncFrame }) {
      page.applyQuizState(quiz);
      if (syncFrame) page.notifyQuizStateToFrame();
    },
    fetch(url, options) {
      requests.push({ url, method: options.method || 'GET', cache: options.cache });
      return new Promise((resolve) => { respondToSnapshot = resolve; });
    },
  };
  const controlScript = inlineScript.slice(
    inlineScript.indexOf('  function expectWsReply('),
    inlineScript.indexOf('  function refreshLiveBadges('),
  );
  vm.runInNewContext(controlScript, page);
  const [stalled] = sockets;
  stalled.open();
  stalled.message({ type: 'init', state: { quiz: oldQuiz } });

  page.document.visibilityState = 'hidden';
  page.refreshControlState();
  assert.equal(stalled.sent.length, 1);
  page.document.visibilityState = 'visible';
  page.refreshControlState();
  page.refreshControlState();
  assert.deepEqual(stalled.sent.map((m) => m.type), ['hello', 'hello']);
  t.mock.timers.tick(3000);
  assert.equal(stalled.readyState, 3);
  assert.deepEqual(requests, [{ url: '/api/quiz', method: 'GET', cache: 'no-store' }]);
  respondToSnapshot({ ok: true, json: async () => currentQuiz });
  await new Promise(setImmediate);

  stalled.message({ type: 'state', quiz: oldQuiz });
  assert.deepEqual(published, [1, 2]);
  t.mock.timers.tick(2000);
  await new Promise(setImmediate);
  assert.equal(sockets.length, 2);
  const fresh = sockets[1];
  fresh.open();
  fresh.message({ type: 'init', state: { quiz: nextQuiz } });
  assert.deepEqual(published, [1, 2, 3]);

  page.navigator.onLine = false;
  page.window.dispatchEvent(new Event('offline'));
  t.mock.timers.tick(2000);
  assert.equal(sockets.length, 2);
  page.navigator.onLine = true;
  page.window.dispatchEvent(new Event('online'));
  assert.equal(sockets.length, 3);
  assert.equal(requests.length, 1);
});

test('embedded KCN renders the parent snapshot and ignores late independent WS quiz frames', () => {
  const theme = fs.readFileSync(path.join(ROOT, '../xuong-soi-kinh/themes/thanh-pho-kcn/theme.js'), 'utf8');
  const messageHandler = theme.slice(theme.indexOf("  window.addEventListener('message',"), theme.indexOf('  // ===== AUDIO & TTS'));
  const liveHooks = theme.slice(theme.indexOf('  // ===== LIVE SDK HOOKS'), theme.lastIndexOf('})();'));
  const parent = {};
  const location = { origin: 'https://localhost' };
  const handlers = {};
  const rendered = [];
  let message;
  const oldQuiz = { enabled: true, matchNumber: 9 };
  const Live = { on(kind, fn) { handlers[kind] = fn; } };
  vm.runInNewContext(`let quizFromMobile = false;\n${messageHandler}\n${liveHooks}`, {
    window: { parent, Live, addEventListener(type, fn) { message = fn; } },
    Live, location, renderQuiz(q) { rendered.push(q.matchNumber); },
    applyThemeMeta() {},
  });
  const update = { type: 'kcn-quiz-state', quiz: { enabled: true, matchNumber: 10 } };
  const event = { origin: location.origin, source: parent, data: update };
  handlers.state({ quiz: oldQuiz });
  message({ ...event, source: {} });
  message({ ...event, origin: 'https://other.example' });
  assert.deepEqual(rendered, [9]);

  message(event);
  handlers.ready({ state: { quiz: oldQuiz } });
  handlers.state({ quiz: oldQuiz });
  // An intentional restart from the server is still valid after changing matches.
  message({ ...event, data: { ...update, quiz: { enabled: true, matchNumber: 1 } } });
  assert.deepEqual(rendered, [9, 10, 1]);
});

test('mobile inline script parses', () => {
  assert.ok(inlineScript.length > 1000);
  assert.doesNotThrow(() => new vm.Script(inlineScript, { filename: 'mobile/index.html' }));
});
