import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createTTS } from '../src/core/tts.js';

const tmpDir = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `tlk-tts-${name}-`));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Fake speech service: waits until released, to hold a line "in progress"
function fakeSynth() {
  const pending = [];
  const synthesize = (text) => new Promise((resolve) => pending.push(() => resolve(Buffer.from(text))));
  return { synthesize, release: () => pending.shift()?.(), get waiting() { return pending.length; } };
}

test('tts: minor lines still play when only background pre-synthesis is running', async () => {
  const fake = fakeSynth();
  const ready = [];
  const tts = createTTS({ dir: tmpDir('out'), cacheDir: tmpDir('cache'), synthesize: fake.synthesize, onReady: (r) => ready.push(r.text) });
  tts.warm(['câu đọc sẵn 1', 'câu đọc sẵn 2']);
  assert.equal(fake.waiting, 1); // pre-synthesizing line 1
  assert.equal(tts.say('Chào An!', { low: true }), true);
  fake.release(); // pre-synthesized line done: the main queue is processed before the warm-up queue
  await wait(400);
  fake.release();
  await wait(50);
  assert.deepEqual(ready, ['Chào An!']);
});

test('tts: minor lines are dropped while a real line is playing', async () => {
  const fake = fakeSynth();
  const tts = createTTS({ dir: tmpDir('out'), synthesize: fake.synthesize });
  assert.equal(tts.say('Cảm ơn An đã tặng hoa hồng', { priority: true }), true);
  assert.equal(tts.say('Chào Bình!', { low: true }), false);
  fake.release();
});

test('tts: request seq is carried to onReady and stale queued lines are dropped at audio.start', async () => {
  const fake = fakeSynth();
  const ready = [];
  let boundary = 0;
  const tts = createTTS({
    dir: tmpDir('out'),
    cacheDir: tmpDir('cache'),
    synthesize: fake.synthesize,
    isStale: (meta) => Number(meta?.seq) > 0 && Number(meta.seq) <= boundary,
    onReady: (r) => ready.push(r),
  });
  assert.equal(tts.say('Cau 1', { meta: { seq: 1 } }), true);
  assert.equal(tts.say('Cau 2', { meta: { seq: 2 } }), true);
  boundary = 2;
  assert.equal(tts.dropBefore(boundary), 1, 'queued seq 2 is removed; seq 1 is already synthesizing');
  fake.release(); // seq 1 finishes late after the boundary
  await wait(30);
  assert.deepEqual(ready, [], 'late response for pre-start speech is discarded');
  assert.equal(tts.say('Cau 3', { meta: { seq: 3 } }), true);
  await wait(360); // pump spaces real lines by 300ms
  fake.release();
  await wait(30);
  assert.deepEqual(ready.map((r) => [r.text, r.seq]), [['Cau 3', 3]]);
});

test('tts: voice cache is separated by engine/voice (old female recording is not reused)', async () => {
  const cache = tmpDir('cache');
  const calls = [];
  const synthesize = async (text, voice) => { calls.push(voice); return Buffer.from(`${voice}:${text}`); };
  const t1 = createTTS({ dir: tmpDir('out1'), cacheDir: cache, synthesize });
  assert.equal(t1.say('Cau chung', { voice: 'vi-VN-HoaiMyNeural', cache: true }), true);
  await wait(30);
  const t2 = createTTS({ dir: tmpDir('out2'), cacheDir: cache, synthesize });
  assert.equal(t2.say('Cau chung', { voice: 'vi-VN-Google', cache: true }), true);
  await wait(30);
  assert.deepEqual(calls, ['vi-VN-HoaiMyNeural', 'vi-VN-Google']);
  assert.equal(fs.readdirSync(cache).length, 2, 'Edge female and Google voices have separate cache files');
  // A legacy cache file keyed only by the old female voice must not satisfy the Google voice.
  const legacy = crypto.createHash('sha1').update('vi-VN-HoaiMyNeural|Cau chung').digest('hex').slice(0, 20) + '.mp3';
  assert.ok(!fs.readdirSync(cache).includes(legacy), 'legacy female cache key is not reused by the new voice key');
});

test('tts: Google voice uses the existing Google Translate Vietnamese integration', async () => {
  const dir = tmpDir('out-google');
  const cache = tmpDir('cache-google');
  const ready = [];
  const urls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return new Response(Buffer.from('GOOGLE_MP3'), { status: 200 });
  };
  try {
    const tts = createTTS({ dir, cacheDir: cache, onReady: (r) => ready.push(r) });
    assert.equal(tts.say('Xin chào, bắt đầu trận!', { voice: 'vi-VN-Google', cache: true, meta: { seq: 1 } }), true);
    await wait(80);
    assert.equal(urls.length, 1);
    assert.match(urls[0], /^https:\/\/translate\.google\.com\/translate_tts\?/);
    assert.match(urls[0], /tl=vi/);
    assert.equal(ready[0].text, 'Xin chào, bắt đầu trận!');
    assert.equal(ready[0].seq, 1);
    assert.equal(fs.readFileSync(path.join(dir, ready[0].file), 'utf8'), 'GOOGLE_MP3');
    assert.equal(tts.say('Xin chào, bắt đầu trận!', { voice: 'vi-VN-Google', cache: true, meta: { seq: 2 } }), true);
    assert.equal(urls.length, 1, 'cached Google line plays without another network call');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('tts: mixed narration sends complete English segments in English and keeps audio in order', async (t) => {
  const dir = tmpDir('out-mixed');
  const cacheDir = tmpDir('cache-mixed');
  const calls = [];
  let publish;
  const audio = new Promise((resolve) => { publish = resolve; });
  const segments = [
    { lang: 'vi', text: 'Câu một.' },
    { lang: 'en', text: 'Which company operates the factory?' },
    { lang: 'vi', text: 'Phương án A.' },
    { lang: 'en', text: 'Optron Tech, Sam Young and Vita Link.' },
  ];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (rawUrl) => {
    const url = new URL(rawUrl);
    const n = calls.length;
    calls.push({ lang: url.searchParams.get('tl'), text: url.searchParams.get('q') });
    if (n === 0) await wait(20);
    const frame = Buffer.alloc(192, n);
    frame.set([0xff, 0xf3, 0x84]);
    return new Response(frame);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const tts = createTTS({ dir, cacheDir, onReady: publish });
  const text = 'Câu một. Which company operates the factory? Phương án A. OPTRONTEC, Samyoung và VITALINK.';
  tts.say(text, { voice: 'vi-VN-Google', segments, cache: true, meta: { narrationKey: '1:question' } });
  const ready = await audio;
  assert.deepEqual(calls, segments);
  assert.equal(ready.text, text);
  assert.equal(ready.durationMs, 96);
  const clip = fs.readFileSync(path.join(dir, ready.file));
  assert.deepEqual([clip[3], clip[195], clip[387], clip[579]], [0, 1, 2, 3]);
  tts.say(text, { voice: 'vi-VN-Google', segments, cache: true });
  assert.equal(calls.length, segments.length);
});
