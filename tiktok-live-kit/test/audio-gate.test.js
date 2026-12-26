import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const SDK = fs.readFileSync(path.join(ROOT, 'public/sdk/live-sdk.js'), 'utf8');
const SERVER = fs.readFileSync(path.join(ROOT, 'src/server.js'), 'utf8');
const THEME = fs.readFileSync(path.join(ROOT, '..', 'xuong-soi-kinh/themes/thanh-pho-kcn/theme.js'), 'utf8');
const THEME_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'xuong-soi-kinh/themes/thanh-pho-kcn/theme.json'), 'utf8'));

function makeSdkSandbox({ framed }) {
  const sent = [];
  const sockets = [];
  class FakeWebSocket {
    constructor(url) { this.url = url; this.readyState = 1; sockets.push(this); }
    send(data) { sent.push(JSON.parse(data)); }
  }
  class FakeAudioContext {
    constructor() { this.state = 'suspended'; this.destination = {}; this.resumed = 0; }
    resume() { this.resumed++; this.state = 'running'; return Promise.resolve(); }
  }
  const sandbox = {
    console,
    URLSearchParams,
    setTimeout: () => 0,
    WebSocket: FakeWebSocket,
    AudioContext: FakeAudioContext,
    location: { search: '', protocol: 'http:', host: 'localhost:4086', reload() {} },
    document: {
      readyState: 'complete',
      createElement: () => ({ style: {}, textContent: '', appendChild() {} }),
      addEventListener() {},
      body: { appendChild() {} },
    },
    addEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.parent = framed ? { postMessage() {} } : sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SDK, sandbox, { filename: 'live-sdk.js' });
  const ws = sockets[0];
  assert.ok(ws, 'SDK opens a WebSocket');
  ws.onopen();
  const send = (msg) => ws.onmessage({ data: JSON.stringify(msg) });
  send({ type: 'init', theme: {}, state: {}, settings: {}, audioGate: { startedAt: 0, boundarySeq: 0 } });
  return { Live: sandbox.Live, sent, send, FrameAudioContext: FakeAudioContext };
}

test('sdk audio gate: framed overlay blocks audio and drops TTS until start, then filters late pre-start lines', () => {
  const { Live, sent, send, FrameAudioContext } = makeSdkSandbox({ framed: true });
  const tts = [];
  Live.on('tts', (ev) => tts.push(ev.text));

  // Before "Bắt đầu trò chơi": no AudioContext through Live.audio(), no TTS delivered.
  assert.equal(Live.audio(), null);
  const prewarmed = Live.prewarmAudio();
  assert.ok(prewarmed instanceof FrameAudioContext, 'AudioContext can be prewarmed silently');
  assert.equal(prewarmed.state, 'suspended');
  send({ type: 'event', ev: { kind: 'tts', seq: 1, url: '/tts/a.mp3', text: 'truoc khi bam' } });
  assert.deepEqual(tts, []);

  // Press start: SDK sends audio.start; TTS arriving before boundary reply is held, not played.
  Live.audioStart();
  assert.ok(sent.some((m) => m.type === 'audio.start'), 'audio.start sent to server');
  send({ type: 'event', ev: { kind: 'tts', seq: 2, url: '/tts/b.mp3', text: 'xep hang truoc' } });
  send({ type: 'event', ev: { kind: 'tts', seq: 4, url: '/tts/c.mp3', text: 'sau khi bam' } });
  assert.deepEqual(tts, []);
  send({ type: 'audio-state', startedAt: 123, boundarySeq: 3 });
  assert.deepEqual(tts, ['sau khi bam'], 'only seq > start boundary plays');

  // Late response for a pre-start request (seq <= boundary) is discarded.
  send({ type: 'event', ev: { kind: 'tts', seq: 3, url: '/tts/late.mp3', text: 'den muon' } });
  assert.deepEqual(tts, ['sau khi bam']);
  send({ type: 'event', ev: { kind: 'tts', seq: 5, url: '/tts/d.mp3', text: 'moi' } });
  assert.deepEqual(tts, ['sau khi bam', 'moi']);

  // After start the shared context is returned and resumed.
  const ctx = Live.audio();
  assert.equal(ctx, prewarmed);
  assert.equal(ctx.state, 'running');
});

test('sdk audioStart returns a promise resolving with the server boundary seq', async () => {
  const { Live, send } = makeSdkSandbox({ framed: true });
  const started = Live.audioStart();
  assert.equal(typeof started?.then, 'function');
  send({ type: 'audio-state', startedAt: 456, boundarySeq: 9 });
  assert.equal(await started, 9);
  assert.equal(Live.audioGate.boundarySeq, 9);
});

test('sdk audio gate: top-level OBS overlay plays immediately without a gate', () => {
  const { Live, send } = makeSdkSandbox({ framed: false });
  const tts = [];
  Live.on('tts', (ev) => tts.push(ev.text));
  assert.ok(Live.audio(), 'top-level overlay gets AudioContext immediately');
  send({ type: 'event', ev: { kind: 'tts', seq: 1, url: '/tts/a.mp3', text: 'obs' } });
  assert.deepEqual(tts, ['obs']);
});

test('server and theme wire the TTS start boundary end to end', () => {
  assert.match(SERVER, /let ttsRequestSeq = 0;/);
  assert.match(SERVER, /const seq = \+\+ttsRequestSeq;/);
  assert.match(SERVER, /meta: metaWithSeq/);
  assert.match(SERVER, /seq: r\.seq \|\| 0/);
  assert.match(SERVER, /isStale: isTtsStale/);
  assert.match(SERVER, /tts\.dropBefore\(audioGate\.boundarySeq\)/);
  assert.match(SERVER, /m\.type === 'audio\.start'/);
  assert.match(SERVER, /type: 'audio-state'/);
  assert.match(SERVER, /audioGate: \{ \.\.\.audioGate \}/);
  assert.match(THEME, /Live\?\.audioStart\?\.\(\)/);
  assert.match(THEME, /Live\?\.prewarmAudio/);
  assert.match(THEME, /audioGate\?\.boundarySeq/);
});

test('theme match-start cue fires once per new match and respects operator mute/award silence', () => {
  assert.match(THEME, /if \(matchNo !== cueMatchNumber\)/);
  assert.match(THEME, /if \(startCueMatch !== matchNo\)/);
  assert.match(THEME, /if \(!award && !isMuted\(\)\) playSfx\('matchStart'\)/);
  assert.match(THEME, /return awardSilent \|\| localMuted \|\| Boolean\(window\.Live\?\.muted\)/);
  assert.match(THEME, /function updateMatchCues\(q, phase, finalSnap\)/);
  assert.match(THEME, /updateMatchCues\(q, phase, finalSnap\)/);
});

test('KCN default voice is Google Translate and first-sentence latency is measured', () => {
  assert.equal(THEME_JSON.voice.voice, 'vi-VN-Google');
  assert.match(SERVER, /requestedAt: now/);
  assert.match(SERVER, /requestedAt: r\.requestedAt \|\| 0/);
  assert.match(SERVER, /synthMs:/);
  assert.match(THEME, /window\.__kcnAudioMetrics = audioMetrics/);
  assert.match(THEME, /addEventListener\('playing'/);
  assert.match(THEME, /playStartLatencyMs/);
  assert.match(THEME, /sinceGateMs/);
  assert.match(THEME, /audioMetrics\.firstPlay/);
  assert.match(THEME, /window\.parent\.__kcnAudioMetrics = audioMetrics/);
});
