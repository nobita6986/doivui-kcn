// Vietnamese text-to-speech: Microsoft Edge read-aloud (msedge-tts) for Edge voices, or the
// existing Google Translate Vietnamese TTS integration ("chị Google") when voice = vi-VN-Google.
// On Windows voice.fallback = "local" can also fall back to System.Speech.
// Bounded queue; important lines (priority) jump to the front, minor lines (low) are dropped when backed up.
// Cache files are separated by engine+voice so switching voice never replays a recording in the old voice.
// warm() pre-synthesizes in the background.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export const VOICES = ['vi-VN-HoaiMyNeural', 'vi-VN-NamMinhNeural'];
// Default voice for Đố vui KCN (Google Translate Vietnamese read-aloud; existing integration below).
export const GOOGLE_VOICE = 'vi-VN-Google';
const isGoogleVoice = (v) => /google/i.test(String(v || '').trim());
const cacheKeyVoice = (voice) => `${voice === GOOGLE_VOICE ? 'google' : 'edge'}:${voice}`;
const escXml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;
const PWSH = process.env.KIT_PWSH || 'pwsh';

function googleSpeechDurationMs(audio) {
  // Google currently returns MPEG-2 Layer III, 24 kHz / 64 kbps:
  // each 192-byte frame represents 24 ms, including when multiple clips are joined.
  const frameBytes = 192;
  if (audio.length % frameBytes) return 0;
  for (let offset = 0; offset < audio.length; offset += frameBytes) {
    if (audio[offset] !== 0xff || audio[offset + 1] !== 0xf3 || audio[offset + 2] !== 0x84) return 0;
  }
  return (audio.length / frameBytes) * 24;
}

export function createTTS({ dir, cacheDir, onReady, onError, maxQueue = 12, keepFiles = 40, synthesize, isStale }) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) { try { fs.unlinkSync(path.join(dir, f)); } catch {} }
  if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
  const queue = [];
  const warmQ = []; // lines to pre-synthesize, processed only when idle
  let busy = false;
  let speaking = false; // working on a real line (background pre-synthesis doesn't count)
  let seq = 0;
  let edgeFailStreak = 0;
  let edgeCooldownUntil = 0;
  let lastErrorEmitAt = 0;
  function cacheFile(text, voice, segments) {
    if (!cacheDir) return null;
    const suffix = segments ? `|${JSON.stringify(segments)}` : '';
    const key = crypto.createHash('sha1').update(`${cacheKeyVoice(voice)}|${text}${suffix}`).digest('hex').slice(0, 20);
    return path.join(cacheDir, `${key}.mp3`);
  }
  const pickVoice = (v) => (isGoogleVoice(v) ? GOOGLE_VOICE : (VOICES.includes(v) ? v : VOICES[0]));
  const hasEnglish = (segments) => Boolean(segments?.some(({ lang }) => lang === 'en'));
  const voiceFor = (opts) => hasEnglish(opts.segments) ? GOOGLE_VOICE : pickVoice(opts.voice);
  function publish(audio, ext, text, meta) {
    // A line requested before the operator pressed "Bắt đầu trò chơi" must not play when it arrives late.
    if (meta && isStale?.(meta)) return;
    const file = `tts-${Date.now()}-${++seq}.${ext}`;
    fs.writeFileSync(path.join(dir, file), audio);
    const durationMs = meta?.narrationKey && ext === 'mp3' ? googleSpeechDurationMs(audio) : 0;
    onReady?.({ file, text, ...meta, ...(durationMs ? { durationMs } : {}) });
    const old = fs.readdirSync(dir).sort();
    while (old.length > keepFiles) { try { fs.unlinkSync(path.join(dir, old.shift())); } catch {} }
  }

  /** Drop queued (not yet synthesized) lines whose request sequence is at or before boundary. */
  function dropBefore(boundary) {
    const b = Number(boundary) || 0;
    if (!b) return 0;
    let dropped = 0;
    for (let i = queue.length - 1; i >= 0; i--) {
      const s = Number(queue[i].opts?.meta?.seq) || 0;
      if (s && s <= b) { queue.splice(i, 1); dropped++; }
    }
    return dropped;
  }

  function say(text, opts = {}) {
    const clean = String(text || '').trim();
    const t = opts.segments?.length ? clean : clean.slice(0, 400);
    if (!t) return false;
    const cf = opts.cache && cacheFile(t, voiceFor(opts), opts.segments);
    if (cf && fs.existsSync(cf)) { publish(fs.readFileSync(cf), 'mp3', t, opts.meta); return true; } // already pre-synthesized: play now
    if (opts.low && (speaking || queue.length)) return false; // minor lines (greetings, chat read-outs) don't cut in while lines are waiting; background pre-synthesis doesn't count
    if (queue.length >= maxQueue) { onError?.('Hàng đợi giọng đọc đầy, bỏ qua 1 câu'); return false; }
    if (opts.priority) { const i = queue.findIndex((q) => !q.opts.priority); queue.splice(i < 0 ? queue.length : i, 0, { text: t, opts }); }
    else queue.push({ text: t, opts });
    pump();
    return true;
  }

  async function synth(text, voice, timeoutMs) {
    const tts = new MsEdgeTTS();
    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      // The service currently only accepts the default rate / pitch (changing them closes the connection, tested 11/2026), so keep the defaults.
      const { audioStream } = tts.toStream(escXml(text));
      const chunks = [];
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('quá thời gian')), timeoutMs);
        audioStream.on('data', (c) => chunks.push(c));
        audioStream.on('end', () => { clearTimeout(timer); resolve(); });
        audioStream.on('error', (e) => { clearTimeout(timer); reject(e); });
      });
      if (!chunks.length) throw new Error('không nhận được âm thanh');
      return Buffer.concat(chunks);
    } finally { try { tts.close(); } catch {} }
  }

  // Vietnamese voice built into Windows (System.Speech), output to a WAV file
  function localSynth(text) {
    return new Promise((resolve, reject) => {
      const base = path.join(os.tmpdir(), `kit-tts-${process.pid}-${++seq}`);
      fs.writeFileSync(`${base}.txt`, text, 'utf8');
      const ps = [
        'Add-Type -AssemblyName System.Speech',
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
        "$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'vi-VN' } | Select-Object -First 1",
        'if (-not $v) { exit 3 }',
        '$s.SelectVoice($v.VoiceInfo.Name)',
        '$s.Rate = -1',
        `$s.SetOutputToWaveFile(${psQuote(`${base}.wav`)})`,
        `$s.Speak([IO.File]::ReadAllText(${psQuote(`${base}.txt`)}, [Text.Encoding]::UTF8))`,
        '$s.Dispose()',
      ].join('; ');
      // PowerShell 7 (pwsh) also sees OneCore voices such as Microsoft An; Windows PowerShell 5 only sees the old SAPI voices
      execFile(PWSH, ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 20000, windowsHide: true }, (err) => {
        try { fs.unlinkSync(`${base}.txt`); } catch {}
        if (err) return reject(err.code === 3 ? new Error('máy không có giọng tiếng Việt') : err);
        try { const buf = fs.readFileSync(`${base}.wav`); fs.unlinkSync(`${base}.wav`); resolve(buf); } catch (e) { reject(e); }
      });
    });
  }

  function splitTtsChunks(text, maxLen = 180) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    if (clean.length <= maxLen) return [clean];
    const chunks = [];
    let rest = clean;
    while (rest.length > maxLen) {
      let cut = rest.lastIndexOf('. ', maxLen);
      if (cut < maxLen * 0.4) cut = rest.lastIndexOf(', ', maxLen);
      if (cut < maxLen * 0.4) cut = rest.lastIndexOf(' ', maxLen);
      if (cut < 1) cut = maxLen;
      const part = rest.slice(0, cut + 1).trim();
      if (part) chunks.push(part);
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) chunks.push(rest);
    return chunks;
  }

  async function googleTtsSynth(text, timeoutMs = 10000, segments) {
    const chunks = (segments || [{ text, lang: 'vi' }]).flatMap(({ text, lang }) =>
      splitTtsChunks(text).map((chunk) => ({ chunk, lang: lang === 'en' ? 'en' : 'vi' })));
    if (!chunks.length) throw new Error('văn bản rỗng');
    const bufs = [];
    const signal = segments ? AbortSignal.timeout(timeoutMs) : null;
    const batchSize = segments ? 4 : 1;
    async function fetchChunk({ chunk, lang }) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${lang}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: signal || AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) throw new Error('Google TTS trả về rỗng');
      return buf;
    }
    for (let i = 0; i < chunks.length; i += batchSize) {
      const batch = await Promise.all(chunks.slice(i, i + batchSize).map(fetchChunk));
      bufs.push(...batch);
    }
    return Buffer.concat(bufs);
  }

  // The service temporarily blocks bursts: try Edge (with cooldown on repeated failures), then fall back cleanly to Google Vietnamese TTS
  async function pump() {
    if (busy || (!queue.length && !warmQ.length)) return;
    busy = true;
    const { text, opts } = queue.length ? queue.shift() : warmQ.shift();
    if (!opts.warm && opts.meta && isStale?.(opts.meta)) {
      busy = false;
      speaking = false;
      queueMicrotask(pump);
      return;
    }
    speaking = !opts.warm;
    const voice = voiceFor(opts);
    const speechText = opts.segments ? opts.segments.map((part) => part.text).join(' ') : text;
    let audio = null, ext = 'mp3', lastErr = null;
    if (synthesize) {
      for (let tryNo = 0; tryNo < 3 && !audio; tryNo++) {
        if (tryNo) await new Promise((r) => setTimeout(r, 800 * tryNo));
        try { audio = await synthesize(speechText, voice, 12000, opts.segments); } catch (err) { lastErr = err; }
      }
    } else if (voice === GOOGLE_VOICE) {
      // Dedicated Google Translate voice: do not fall back to Edge, otherwise an Edge/Female
      // recording could be saved/played under the Google cache key.
      for (let tryNo = 0; tryNo < 2 && !audio; tryNo++) {
        if (tryNo) await new Promise((r) => setTimeout(r, 600));
        if (opts.meta?.narrationKey && isStale?.(opts.meta)) break;
        try {
          audio = await googleTtsSynth(speechText, 12000, opts.segments);
        } catch (err) {
          lastErr = err;
        }
      }
    } else {
      if (Date.now() >= edgeCooldownUntil) {
        for (let tryNo = 0; tryNo < 2 && !audio; tryNo++) {
          if (tryNo) await new Promise((r) => setTimeout(r, 500));
          try {
            audio = await synth(speechText, voice, 8000);
            edgeFailStreak = 0;
          } catch (err) {
            lastErr = err;
          }
        }
        if (!audio) {
          edgeFailStreak += 1;
          if (edgeFailStreak >= 2) {
            edgeCooldownUntil = Date.now() + 10 * 60 * 1000;
            console.warn('[giọng đọc] Edge TTS lỗi liên tiếp, tạm chuyển sang Google TTS trong 10 phút');
          }
        }
      }
      if (!audio) {
        try {
          audio = await googleTtsSynth(speechText, 10000, opts.segments);
        } catch (err) {
          lastErr = err;
        }
      }
    }
    if (!audio && !hasEnglish(opts.segments) && opts.fallback === 'local' && process.platform === 'win32') {
      try { audio = await localSynth(speechText); ext = 'wav'; } catch (err) { lastErr = err; }
    }
    if (audio && opts.cache && ext === 'mp3') { try { fs.writeFileSync(cacheFile(text, voice, opts.segments), audio); } catch {} }
    if (audio && !opts.warm) publish(audio, ext, text, opts.meta);
    else if (!audio && !opts.warm && !isStale?.(opts.meta)) {
      const now = Date.now();
      if (now - lastErrorEmitAt >= 60000) {
        lastErrorEmitAt = now;
        onError?.(`Giọng đọc lỗi: ${lastErr?.message || lastErr}`);
      } else {
        console.warn(`[giọng đọc] lỗi (đã giảm thông báo): ${lastErr?.message || lastErr}`);
      }
    }
    busy = false;
    speaking = false;
    setTimeout(pump, opts.warm && !queue.length ? 1200 : 300); // space out pre-synthesis so the service doesn't block; if a real line is waiting, do it now
  }

  /** Pre-synthesize lines (not yet cached) in the background so they play instantly when needed. */
  function warm(texts, voice) {
    if (!cacheDir) return 0;
    const v = pickVoice(voice);
    let n = 0;
    for (const raw of texts) {
      const t = String(raw || '').trim().slice(0, 400);
      if (!t || fs.existsSync(cacheFile(t, v)) || warmQ.some((w) => w.text === t)) continue;
      warmQ.push({ text: t, opts: { voice: v, cache: true, warm: true } });
      n++;
    }
    pump();
    return n;
  }

  return { say, warm, dropBefore, get pending() { return queue.length; } };
}
