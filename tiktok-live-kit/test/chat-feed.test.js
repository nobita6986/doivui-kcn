import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import WebSocket, { WebSocketServer } from 'ws';
import { createChatFeed } from '../src/core/chat-feed.js';
import { createJoinFeed } from '../src/core/join-feed.js';
import { createEngine } from '../src/core/engine.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const THEMES_DIR = path.resolve(ROOT, '..', 'xuong-soi-kinh', 'themes');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

function connectClient(url, { role, adminKey } = {}) {
  const ws = new WebSocket(url, adminKey ? { headers: { 'x-admin-key': adminKey } } : {});
  const messages = [];
  const waiters = new Set();
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    messages.push(msg);
    for (const waiter of [...waiters]) {
      if (!waiter.predicate(msg)) continue;
      clearTimeout(waiter.timer);
      waiters.delete(waiter);
      waiter.resolve(msg);
    }
  });
  const opened = new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const waitFor = (predicate, timeout = 5000, startIndex = 0) => {
    const existing = messages.slice(startIndex).find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const waiter = {
        predicate,
        resolve,
        timer: setTimeout(() => {
          waiters.delete(waiter);
          reject(new Error(`timed out waiting for WS message; received ${messages.length}`));
        }, timeout),
      };
      waiters.add(waiter);
    });
  };
  const send = (payload) => ws.send(JSON.stringify(payload));
  const close = () => {
    for (const waiter of waiters) clearTimeout(waiter.timer);
    waiters.clear();
    try { ws.terminate(); } catch {}
  };
  const hello = opened.then(async () => {
    send({ type: 'hello', role });
    if (role) return waitFor((m) => m.type === 'init');
    return null;
  });
  return { ws, messages, opened, hello, waitFor, send, close };
}

function chatItem(id, name, text, overrides = {}) {
  return {
    event: 'chat',
    data: {
      msgId: id,
      userId: `user-${id}`,
      uniqueId: `uid-${id}`,
      nickname: name,
      comment: text,
      ...overrides,
    },
  };
}

function memberItem(id, name) {
  return {
    event: 'member',
    data: {
      msgId: id,
      userId: `user-${id}`,
      uniqueId: `uid-${id}`,
      nickname: name,
    },
  };
}

test('chat feed: bounded RAM list, exact handoff fields, per-source dedupe and burst cap', () => {
  const feed = createChatFeed({ limit: 4 });
  const first = feed.add('live', { id: 'm1', name: '  An  ', text: '  A  ', at: 1000 });
  assert.deepEqual(first, { id: 'm1', name: 'An', text: 'A', at: 1000 });
  assert.deepEqual(Object.keys(first).sort(), ['at', 'id', 'name', 'text']);
  assert.equal(feed.add('live', { id: 'm1', name: 'An', text: 'A', at: 1001 }), null, 'duplicate id ignored');

  // Same event id in another source is kept separate.
  const demo = feed.add('demo', { id: 'm1', name: 'Demo', text: 'B', at: 1002 });
  assert.equal(demo.name, 'Demo');
  assert.deepEqual(feed.items('live').map((x) => x.id), ['m1']);
  assert.deepEqual(feed.items('demo').map((x) => x.id), ['m1']);

  // Burst: more than limit keeps only the newest items, in order.
  for (let i = 2; i <= 12; i++) feed.add('live', { id: `m${i}`, name: `User ${i}`, text: `msg ${i}`, at: 1000 + i });
  assert.deepEqual(feed.items('live').map((x) => x.id), ['m9', 'm10', 'm11', 'm12']);
  assert.equal(feed.size('live'), 4);

  // Invalid payloads do not consume a slot; name falls back safely.
  assert.equal(feed.add('live', { id: '', name: 'X', text: 'no id' }), null);
  assert.equal(feed.add('live', { id: 'empty', name: 'X', text: '   ' }), null);
  assert.equal(feed.add('live', { id: 'm1', name: 'dup after burst', text: 'dup', at: 9 }), null);
  assert.equal(feed.items('live').length, 4);

  feed.clear('live');
  assert.deepEqual(feed.items('live'), []);
  assert.equal(feed.items('demo').length, 1, 'clearing live keeps demo isolated');
  feed.clear();
  assert.deepEqual(feed.snapshot(), { live: [], demo: [] });
});

test('join feed: bounded RAM list, exact handoff fields, dedupe and source isolation', () => {
  const feed = createJoinFeed({ limit: 2 });
  const first = feed.add('live', { id: 'j1', name: '  An  ', at: 1000 });
  assert.deepEqual(first, { id: 'j1', name: 'An', at: 1000 });
  assert.deepEqual(Object.keys(first).sort(), ['at', 'id', 'name']);
  assert.equal(feed.add('live', { id: 'j1', name: 'An', at: 1001 }), null, 'duplicate id ignored');
  assert.equal(feed.add('live', { id: '', name: 'No id' }), null);
  assert.equal(feed.add('live', { id: 'j-empty', name: '   ' }), null);

  feed.add('live', { id: 'j2', name: 'Binh', at: 1002 });
  feed.add('live', { id: 'j3', name: 'Chi', at: 1003 });
  assert.deepEqual(feed.items('live').map((x) => x.id), ['j2', 'j3'], 'keeps newest items in order');
  assert.equal(feed.size('live'), 2);

  const demo = feed.add('demo', { id: 'j1', name: 'Demo', at: 1004 });
  assert.equal(demo.name, 'Demo');
  assert.deepEqual(feed.items('live').map((x) => x.id), ['j2', 'j3']);
  assert.deepEqual(feed.items('demo').map((x) => x.id), ['j1']);

  feed.clear('live');
  assert.deepEqual(feed.items('live'), []);
  assert.equal(feed.items('demo').length, 1, 'clearing live keeps demo isolated');
  feed.clear();
  assert.deepEqual(feed.snapshot(), { live: [], demo: [] });
});

test('engine: chat carries event id/source, dedupes per source and sends every A/B/C/D chat to the feed pipeline', () => {
  const emitted = [];
  const votes = [];
  const fakeQuiz = {
    handleChat(user, text, opts) { votes.push({ id: user.id, text, simulated: opts.simulated }); },
  };
  const engine = createEngine({
    getRules: () => ({ joinMode: 'keyword', joinKeywords: [], chatCommands: [], gifts: [] }),
    session: {
      touch: (u) => ({ player: { ...u, joined: true }, isNew: false }),
      bump: () => [],
      addCoins: () => null,
      rankOf: () => 0,
      setViewers: () => {},
    },
    catalog: { learn: () => false },
    emit: (ev) => emitted.push(ev),
    onChange: () => {},
    quiz: fakeQuiz,
  });

  for (const [id, text] of [['e1', 'A'], ['e2', 'B'], ['e3', 'C'], ['e4', 'D']]) {
    engine.ingest({ kind: 'chat', eventId: id, user: { id: `u-${id}`, uniqueId: `u-${id}`, name: `User ${id}` }, text });
  }
  assert.deepEqual(emitted.filter((e) => e.kind === 'chat').map((e) => [e.eventId, e.source, e.text]), [
    ['e1', 'live', 'A'], ['e2', 'live', 'B'], ['e3', 'live', 'C'], ['e4', 'live', 'D'],
  ]);
  assert.equal(votes.length, 4);
  assert.ok(emitted.filter((e) => e.kind === 'chat').every((e) => typeof e.at === 'number' && e.at > 0));

  // Duplicate live send is ignored: no extra chat event, no extra vote.
  engine.ingest({ kind: 'chat', eventId: 'e1', user: { id: 'u-e1', uniqueId: 'u-e1', name: 'User e1' }, text: 'A' });
  assert.equal(emitted.filter((e) => e.kind === 'chat').length, 4);
  assert.equal(votes.length, 4);

  // Demo namespace is separate: same id is accepted for demo (simulated=true) and deduped separately.
  engine.ingest({ kind: 'chat', eventId: 'e1', user: { id: 'demo1', uniqueId: 'demo1', name: 'Demo' }, text: 'A' }, { simulated: true });
  engine.ingest({ kind: 'chat', eventId: 'e1', user: { id: 'demo1', uniqueId: 'demo1', name: 'Demo' }, text: 'A' }, { simulated: true });
  const demos = emitted.filter((e) => e.kind === 'chat' && e.source === 'demo');
  assert.equal(demos.length, 1);
  assert.equal(votes.at(-1).simulated, true);
  assert.equal(votes.length, 5);

  // Events from sources without msgId still get a non-empty handoff event id.
  engine.ingest({ kind: 'chat', user: { id: 'u-auto', uniqueId: 'u-auto', name: 'Auto' }, text: 'no source id' });
  const auto = emitted.filter((e) => e.kind === 'chat' && e.text === 'no source id')[0];
  assert.ok(auto.eventId);
});

test('control WS chat handoff: auth, A/B/C/D votes, duplicate/burst, reconnect snapshot, no chat TTS, live/demo isolation', { timeout: 30000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kcn-chat-feed-'));
  const dataDir = path.join(tmp, 'data');
  const configFile = path.join(tmp, 'config.json');
  const adminKey = 'test-admin-key';
  const port = await freePort();

  const tikServer = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise((resolve) => tikServer.once('listening', resolve));
  const tikPort = tikServer.address().port;
  let tikSocket = null;
  let resolveTik;
  const tikConnected = new Promise((resolve) => { resolveTik = resolve; });
  tikServer.on('connection', (ws) => {
    tikSocket = ws;
    resolveTik(ws);
  });
  const sendTik = (payload) => {
    assert.ok(tikSocket, 'fake TikFinity is connected');
    tikSocket.send(JSON.stringify(payload));
  };

  fs.writeFileSync(configFile, JSON.stringify({
    host: '127.0.0.1',
    port,
    theme: 'thanh-pho-kcn',
    provider: 'tikfinity',
    tiktokUsername: 'test-channel',
    autoConnect: false,
    tikfinityUrl: `ws://127.0.0.1:${tikPort}/`,
    allowLan: false,
    chatFeedLimit: 30,
  }));

  let serverLog = '';
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      THEME: 'thanh-pho-kcn',
      KIT_DATA_DIR: dataDir,
      KIT_THEMES_DIR: THEMES_DIR,
      KIT_CONFIG: configFile,
      ADMIN_KEY: adminKey,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => { serverLog += chunk.toString(); });
  child.stderr.on('data', (chunk) => { serverLog += chunk.toString(); });

  const api = (pathname, opts = {}) => fetch(`http://127.0.0.1:${port}${pathname}`, {
    ...opts,
    headers: { 'x-admin-key': adminKey, ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) },
  });
  const quizAction = async (action) => {
    const res = await api('/api/quiz/action', { method: 'POST', body: JSON.stringify({ action }) });
    return res.json();
  };
  const quizState = async () => (await api('/api/quiz')).json();

  let control = null;
  let overlay = null;
  try {
    // Wait for the isolated server.
    const deadline = Date.now() + 10000;
    let up = false;
    while (Date.now() < deadline) {
      if (child.exitCode != null) throw new Error(`server exited ${child.exitCode}: ${serverLog}`);
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (res.ok) { up = true; break; }
      } catch {}
      await sleep(100);
    }
    assert.ok(up, `server did not start: ${serverLog}`);

    // Control WS requires the authenticated session; unauthenticated control is rejected.
    const bad = connectClient(`ws://127.0.0.1:${port}/ws`, { role: 'control' });
    await bad.opened;
    bad.send({ type: 'hello', role: 'control' });
    const denied = await bad.waitFor((m) => m.type === 'error');
    assert.match(denied.message, /Unauthorized/);
    bad.close();

    // Authenticated control WS gets init.chatFeed.
    control = connectClient(`ws://127.0.0.1:${port}/ws`, { role: 'control', adminKey });
    const init = await control.hello;
    assert.deepEqual(init.chatFeed, { mode: 'idle', limit: 30, items: [] });
    assert.deepEqual(init.joinFeed, { mode: 'idle', limit: 30, items: [] });

    // Overlay WS is used as an independent observer for chat event delivery and absence of chat TTS.
    overlay = connectClient(`ws://127.0.0.1:${port}/ws`, { role: 'overlay' });
    await overlay.hello;

    // Connect live source through the existing control flow to the fake TikFinity stream.
    control.send({ type: 'connect', username: 'test-channel', provider: 'tikfinity' });
    await tikConnected;
    await control.waitFor((m) => m.type === 'state' && m.live?.state === 'connected', 8000);
    await control.waitFor((m) => m.type === 'chat-feed' && m.mode === 'live', 3000);
    await control.waitFor((m) => m.type === 'join-feed' && m.mode === 'live', 3000);

    // Advance quiz to an active question using the existing action API.
    let phase = '';
    for (let i = 0; i < 8 && phase !== 'question'; i++) {
      const st = await quizState();
      phase = st.phase;
      if (phase === 'question') break;
      await quizAction('skip');
    }
    assert.equal(phase, 'question', 'quiz reached question phase');

    const ttsStart = overlay.messages.filter((m) => m.type === 'event' && m.ev?.kind === 'tts').length;

    // A/B/C/D comments are handed to the MC feed and still count as quiz votes.
    const choices = [['live-a', 'Alice', 'A'], ['live-b', 'Binh', 'B'], ['live-c', 'Chi', 'C'], ['live-d', 'Dung', 'D']];
    for (const [id, name, text] of choices) sendTik(chatItem(id, name, text));
    for (const [id, name, text] of choices) {
      const msg = await control.waitFor((m) => m.type === 'chat' && m.item?.id === id, 4000);
      assert.equal(msg.source, 'live');
      assert.deepEqual(Object.keys(msg.item).sort(), ['at', 'id', 'name', 'text']);
      assert.equal(msg.item.name, name);
      assert.equal(msg.item.text, text);
      assert.equal(typeof msg.item.at, 'number');
      assert.ok(msg.item.at > 0);
    }
    let qst = null;
    for (let i = 0; i < 20; i++) {
      qst = await quizState();
      if (qst.responderCount >= 4 && qst.optionCounts.every((n) => n >= 1)) break;
      await sleep(100);
    }
    assert.equal(qst.responderCount, 4);
    assert.deepEqual(qst.optionCounts, [1, 1, 1, 1]);

    // Duplicate send of the same event id: no second chat item, no second vote.
    sendTik(chatItem('live-a', 'Alice', 'A'));
    await sleep(350);
    assert.equal(control.messages.filter((m) => m.type === 'chat' && m.item?.id === 'live-a').length, 1);
    qst = await quizState();
    assert.equal(qst.responderCount, 4);
    assert.deepEqual(qst.optionCounts, [1, 1, 1, 1]);

    // Raw member events become bounded join notices for the MC mobile frame, separate from chat.
    sendTik(memberItem('join-1', 'Nguoi Moi'));
    const joinMsg = await control.waitFor((m) => m.type === 'join-notice' && m.item?.id === 'join-1', 4000);
    assert.equal(joinMsg.source, 'live');
    assert.deepEqual(Object.keys(joinMsg.item).sort(), ['at', 'id', 'name']);
    assert.equal(joinMsg.item.name, 'Nguoi Moi');
    assert.equal(typeof joinMsg.item.at, 'number');
    assert.equal(overlay.messages.filter((m) => m.type === 'join-notice').length, 0, 'join notices are control-only');
    sendTik(memberItem('join-1', 'Nguoi Moi'));
    await sleep(300);
    assert.equal(control.messages.filter((m) => m.type === 'join-notice' && m.item?.id === 'join-1').length, 1);

    // Burst 50 comments: all are processed, RAM feed keeps only the newest 30.
    for (let i = 1; i <= 50; i++) {
      sendTik(chatItem(`burst-${i}`, `Burst ${i}`, `burst comment ${i}`));
    }
    await control.waitFor((m) => m.type === 'chat' && m.item?.id === 'burst-50', 6000);

    // Drop the control connection, then receive one more live comment while it is offline.
    control.close();
    sendTik(chatItem('live-offline', 'Offline', 'comment during drop'));
    await overlay.waitFor((m) => m.type === 'event' && m.ev?.kind === 'chat' && m.ev?.eventId === 'live-offline', 4000);

    // Reconnect: init replays the short RAM list (newest 30), no duplicates, no lost offline comment.
    control = connectClient(`ws://127.0.0.1:${port}/ws`, { role: 'control', adminKey });
    const reinit = await control.hello;
    assert.equal(reinit.chatFeed.mode, 'live');
    assert.equal(reinit.chatFeed.limit, 30);
    assert.equal(reinit.chatFeed.items.length, 30);
    assert.equal(reinit.chatFeed.items.at(-1).id, 'live-offline');
    assert.equal(reinit.chatFeed.items[0].id, 'burst-22');
    assert.equal(new Set(reinit.chatFeed.items.map((x) => x.id)).size, 30);
    assert.ok(reinit.chatFeed.items.every((x) => x.id.startsWith('burst-') || x.id === 'live-offline'));
    assert.equal(reinit.joinFeed.mode, 'live');
    assert.equal(reinit.joinFeed.limit, 30);
    assert.deepEqual(reinit.joinFeed.items.map((x) => x.id), ['join-1']);

    // Demo comment stays in the demo stream and never enters the live feed snapshot.
    control.send({ type: 'sim', kind: 'chat', arg: 'DEMO ONLY' });
    const demoMsg = await control.waitFor((m) => m.type === 'chat' && m.source === 'demo' && m.item?.text === 'DEMO ONLY', 4000);
    assert.equal(demoMsg.item.name.length > 0, true);
    sendTik(chatItem('live-after-demo', 'After', 'live after demo'));
    const liveAgain = await control.waitFor((m) => m.type === 'chat-feed' && m.mode === 'live', 4000);
    assert.ok(liveAgain.items.every((x) => x.id !== demoMsg.item.id && x.text !== 'DEMO ONLY'));
    await control.waitFor((m) => m.type === 'chat' && m.item?.id === 'live-after-demo', 4000);

    // Disconnect live, run demo only, reconnect: demo feed contains only demo comments.
    control.send({ type: 'disconnect' });
    await control.waitFor((m) => m.type === 'chat-feed' && m.mode === 'idle' && m.items.length === 0, 5000);
    control.send({ type: 'sim', kind: 'chat', arg: 'DEMO ONLY 2' });
    await control.waitFor((m) => m.type === 'chat' && m.source === 'demo' && m.item?.text === 'DEMO ONLY 2', 4000);
    control.close();
    control = connectClient(`ws://127.0.0.1:${port}/ws`, { role: 'control', adminKey });
    const demoInit = await control.hello;
    assert.equal(demoInit.chatFeed.mode, 'demo');
    assert.ok(demoInit.chatFeed.items.length >= 1);
    assert.ok(demoInit.chatFeed.items.every((x) => !x.id.startsWith('burst-') && !x.id.startsWith('live-')));
    assert.equal(demoInit.chatFeed.items.at(-1).text, 'DEMO ONLY 2');
    assert.equal(demoInit.joinFeed.mode, 'demo');
    assert.ok(demoInit.joinFeed.items.every((x) => x.id !== 'join-1'), 'demo join feed never leaks live joins');

    // New session resets both RAM buffers.
    control.send({ type: 'reset' });
    await control.waitFor((m) => m.type === 'chat-feed' && m.mode === 'idle' && m.items.length === 0, 4000);
    control.close();
    control = connectClient(`ws://127.0.0.1:${port}/ws`, { role: 'control', adminKey });
    const resetInit = await control.hello;
    assert.deepEqual(resetInit.chatFeed, { mode: 'idle', limit: 30, items: [] });
    assert.deepEqual(resetInit.joinFeed, { mode: 'idle', limit: 30, items: [] });

    // New comments never created extra game speech.
    const ttsAfter = overlay.messages.filter((m) => m.type === 'event' && m.ev?.kind === 'tts').length;
    assert.equal(ttsAfter, ttsStart, 'chat comments did not trigger game TTS');
  } finally {
    control?.close();
    overlay?.close();
    for (const c of tikServer.clients) { try { c.terminate(); } catch {} }
    await new Promise((resolve) => tikServer.close(resolve));
    child.kill();
    await sleep(200);
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
});
