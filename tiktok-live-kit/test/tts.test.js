import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
