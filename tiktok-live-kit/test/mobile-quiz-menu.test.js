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

test('mobile inline script parses', () => {
  assert.ok(inlineScript.length > 1000);
  assert.doesNotThrow(() => new vm.Script(inlineScript, { filename: 'mobile/index.html' }));
});
