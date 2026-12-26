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
  assert.match(html, /#unlockHotspot\.active\s*~\s*#btnOpenMenu/);
  assert.match(inlineScript, /btnOpenMenu\.addEventListener\('click',\s*\(\)\s*=>\s*\{\s*drawerWrap\.classList\.remove\('hidden'\)/);
  assert.match(inlineScript, /btnCloseMenu\.addEventListener\('click',\s*\(\)\s*=>\s*\{\s*drawerWrap\.classList\.add\('hidden'\)/);
});

test('mobile start gate opens normal game with Menu button; only Lên Sóng Sạch hides Menu', () => {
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
  assert.match(startBlock, /unlockHotspot\.classList\.remove\('active'\)/);
  assert.match(startBlock, /drawerWrap\.classList\.add\('hidden'\)/);
  assert.match(startBlock, /notifyStageFitToFrame\(\)/);
  assert.doesNotMatch(startBlock, /setCleanMode\(true\)/);
  assert.match(inlineScript, /getElementById\('btnCleanStage'\)\.addEventListener\('click', \(\) => setCleanMode\(true\)\)/);
  assert.doesNotMatch(inlineScript, /btnStartGame\.addEventListener\('click',[^\n]*applyStageSrc/);
});

test('clean stage keeps 2 second top-left hold to reopen menu', () => {
  assert.match(inlineScript, /const HOLD_MS = 2000;/);
  assert.match(inlineScript, /unlockHotspot\.addEventListener\('pointerdown'/);
  assert.match(inlineScript, /setCleanMode\(false\)/);
  assert.match(inlineScript, /unlockHotspot\.classList\.toggle\('active', clean\)/);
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

test('mobile inline script parses', () => {
  assert.ok(inlineScript.length > 1000);
  assert.doesNotThrow(() => new vm.Script(inlineScript, { filename: 'mobile/index.html' }));
});
