// TikTok Live Kit: shared core. Live source → pipeline → WebSocket → theme (overlay) + control panel.

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createEngine } from './core/engine.js';
import { createChatFeed } from './core/chat-feed.js';
import { createJoinFeed } from './core/join-feed.js';
import { createSession } from './core/session.js';
import { createGiftCatalog } from './core/gift-catalog.js';
import { sanitizeRules } from './core/rules.js';
import { createManager } from './providers/manager.js';
import { createDemo } from './providers/demo.js';
import { listThemes, loadTheme, settingValues } from './themes.js';
import { createVoice, fill } from './core/voice.js';
import { createTTS } from './core/tts.js';
import { createDraws } from './core/draws.js';
import { createWorkshop } from './core/workshop.js';
import { createQuizBank } from './core/quiz-bank.js';
import { createQuiz } from './core/quiz.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Load optional .env next to server root or KIT_CONFIG if variables are not already in process.env
for (const envFile of [path.join(ROOT, '.env'), process.env.KIT_CONFIG ? path.join(path.dirname(path.resolve(process.env.KIT_CONFIG)), '.env') : null].filter(Boolean)) {
  try {
    for (const rawLine of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const k = line.slice(0, eq).trim();
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (process.env[k] === undefined) process.env[k] = v;
    }
  } catch {}
}
// A project repo (e.g. one live channel) can use this kit while keeping its themes + data elsewhere:
//   KIT_THEMES_DIR  the project's theme folder (takes priority over the kit's themes/)
//   KIT_DATA_DIR    data folder (edited rules, live session, voice...)
//   KIT_CONFIG      the project's config file (overrides the kit's config.json)
const DATA = path.resolve(process.env.KIT_DATA_DIR || path.join(ROOT, 'data'));
const THEME_DIRS = [process.env.KIT_THEMES_DIR, path.join(ROOT, 'themes')].filter(Boolean).map((d) => path.resolve(d));
// config.json holds the defaults (in git); choices changed at runtime (channel, source, theme) are saved separately in data/settings.json
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const settings = readJson(SETTINGS_FILE);
const config = { ...readJson(path.join(ROOT, 'config.json')), ...(process.env.KIT_CONFIG ? readJson(path.resolve(process.env.KIT_CONFIG)) : {}), ...settings };
const PORT = Number(process.env.PORT || config.port || 3939);
// host: one address or a list ("127.0.0.1,192.168.78.191" / ["127.0.0.1", "..."]): also listen on exactly those addresses
// (e.g. a USB link to a phone) without opening up the whole network like allowLan
const HOSTS = [].concat(process.env.HOST || config.host || '127.0.0.1').flatMap((h) => String(h).split(',')).map((h) => h.trim()).filter(Boolean);

// ---------- Theme, rules, session ----------
let theme, rules, session, engine, themeSettings, workshop = null, quizBank = null, quiz = null;
let periodicTimer = null;
let workshopTimer = null;
let quizTimer = null;
let pruneTimer = null;
let periodicIdx = 0;
let promptTimer = null; let promptIdx = 0; let lastPromptAt = 0; let lastChatAt = 0;
const catalog = createGiftCatalog(path.join(DATA, 'gifts.json'));
const voice = createVoice();
const draws = createDraws();
const chatFeed = createChatFeed({ limit: Number(config.chatFeedLimit) || 30 });
const joinFeed = createJoinFeed({ limit: Number(config.joinFeedLimit) || 30 });
let chatMode = 'idle';
let joinAutoSeq = 0;
// Operator start boundary: every TTS request gets a monotonic seq. Pressing "Bắt đầu trò chơi"
// (overlay sends audio.start) records the last request seq as the boundary; lines requested at or
// before it are dropped even if their synthesis finishes after the button press.
let ttsRequestSeq = 0;
let audioGate = { startedAt: 0, boundarySeq: 0 };
const isTtsStale = (meta) => {
  const seq = Number(meta?.seq) || 0;
  return (seq > 0 && seq <= audioGate.boundarySeq)
    || Boolean(meta?.narrationKey && meta.narrationKey !== quiz?.narrationKey());
};
const audioGateMsg = () => ({ type: 'audio-state', startedAt: audioGate.startedAt, boundarySeq: audioGate.boundarySeq });
const tts = createTTS({
  dir: path.join(DATA, 'tts'),
  cacheDir: path.join(DATA, 'tts-cache'),
  isStale: isTtsStale,
  onReady: (r) => {
    const readyAt = Date.now();
    if (r.narrationKey && r.urgent) quiz?.allowNarrationToFinish(r.narrationKey, r.durationMs);
    broadcast({
      type: 'event',
      ev: {
        kind: 'tts', at: readyAt, seq: r.seq || 0,
        requestedAt: r.requestedAt || 0,
        synthMs: r.requestedAt ? Math.max(0, readyAt - r.requestedAt) : 0,
        url: `/tts/${r.file}`, text: r.text, for: r.for || '', about: r.about || '',
        ...(r.narrationKey ? { narrationKey: r.narrationKey } : {}),
      },
    });
  },
  onError: (msg) => { console.warn('[giọng đọc]', msg); broadcast({ type: 'error', message: msg }, 'control'); },
});
function audioStart() {
  audioGate = { startedAt: Date.now(), boundarySeq: ttsRequestSeq };
  tts.dropBefore(audioGate.boundarySeq);
  broadcast(audioGateMsg());
  return audioGate;
}

/** Speak a line in the theme's voice (if enabled). */
// Draw readings, gifts, titles and goals jump the queue; greetings for joiners and chat read-outs play only when idle
const PRIORITY = new Set(['draw', 'gift', 'title', 'goal']);
const LOW = new Set(['join', 'chat', 'like', 'member']);
const CACHED = new Set(['draw', 'prompt', 'periodic']); // fixed lines: pre-synthesized, played instantly next time
let lastSpokeAt = 0;
function speak(text, { segments, ...meta } = {}) {
  if (!text || !themeSettings?.voiceEnabled) return;
  const v = theme.voice || {};
  const minGap = Number(v.minGapMs) || 0;
  const now = Date.now();
  if (minGap > 0 && !meta.urgent && now - lastSpokeAt < minGap) return;
  lastSpokeAt = now;
  const seq = ++ttsRequestSeq;
  const metaWithSeq = { ...meta, seq, requestedAt: now };
  const go = () => {
    if (isTtsStale(metaWithSeq)) return;
    tts.say(text, {
      voice: v.voice, meta: metaWithSeq, segments, fallback: v.fallback,
      priority: PRIORITY.has(meta.about) || Boolean(meta.narrationKey && meta.urgent),
      low: LOW.has(meta.about), cache: CACHED.has(meta.about),
    });
  };
  // voice.delay: { "draw": 2300 } waits to sync with the visuals (the fortune card opens after the fortune-stick cup is shaken)
  const wait = Number(v.delay?.[meta.about]) || 0;
  if (wait) setTimeout(go, wait); else go();
}

/** Pre-synthesize fixed lines: readings for every draw item (templates without a viewer name), periodic chants, interaction prompts. */
function warmDraws() {
  const v = theme.voice || {};
  if (!v.enabled) return;
  const text = (x) => (typeof x === 'string' ? x : x?.speak === false ? '' : x?.say || x?.text || '');
  const texts = [...(theme.periodic?.items || []), ...(theme.prompts?.items || [])].map(text).filter(Boolean);
  const personal = ['ten', 'loi', 'chat', 'xu', 'lan', 'qua', 'danh_hieu'];
  for (const t of v.draw || []) {
    const used = [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    for (const d of Object.values(theme.draws || {})) for (const [i, it] of (d.items || []).entries()) {
      // lines that still need a per-viewer name / message (which the draw item doesn't provide) can't be pre-synthesized
      if (used.some((k) => personal.includes(k) && !(k in it))) continue;
      texts.push(fill(t, { n: i + 1, ...Object.fromEntries(Object.entries(it).map(([k, x]) => [k, Array.isArray(x) ? x.join(', ') : x])) }));
    }
  }
  const n = tts.warm(texts, v.voice);
  if (n) console.log(`[giọng đọc] đọc sẵn ${n} câu cố định ở chế độ nền`);
}

/** Every event bound for the overlay passes through here: remember what viewers said, speak lines from the theme's templates. */
function emitEvent(ev) {
  if (ev.kind === 'chat') {
    voice.remember(ev.user?.id, ev.text);
    lastChatAt = Date.now();
    const source = ev.source === 'demo' ? 'demo' : 'live';
    setChatMode(source);
    const item = chatFeed.add(source, { id: ev.eventId, name: ev.user?.name, text: ev.text, at: ev.at });
    if (item) broadcast({ type: 'chat', source, item }, 'control');
  }
  // chat commands with a draw: the server draws so the overlay and the voice share one result
  if (ev.kind === 'command' && typeof ev.draw === 'string') { const d = draws.pick(theme.draws, ev.draw, ev.user?.id || ''); if (d) ev.draw = d; else delete ev.draw; }
  broadcast({ type: 'event', ev });
  if (ev.kind === 'chat') return; // comments are read by the MC from the control feed, never synthesized as game speech
  if (ev.kind === 'workshop.disband') {
    session.reset();
    engine.reset();
  }
  if (!ev.test) {
    if (String(ev.kind || '').startsWith('quiz.')) return;
    if (ev.kind === 'join' && workshop && !workshop.shouldSpeakJoin(ev.user?.id)) return;
    speak(voice.line(theme.voice, ev), { for: ev.user?.id || '', about: ev.draw ? 'draw' : ev.kind });
  }
}
const rulesFile = (id) => path.join(DATA, `rules-${id}.json`);
const settingsFile = (id) => path.join(DATA, `theme-settings-${id}.json`);

function activate(themeId) {
  theme = loadTheme(THEME_DIRS, themeId);
  const actionIds = theme.actions.map((a) => a.id);
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(rulesFile(theme.id), 'utf8')); } catch {}
  rules = sanitizeRules(saved || theme.rules, actionIds);
  themeSettings = settingValues(theme, readJson(settingsFile(theme.id)));
  session?.save();
  clearInterval(workshopTimer);
  clearInterval(quizTimer);
  clearInterval(pruneTimer);
  workshop?.dispose();
  workshop = null;
  quiz?.dispose();
  quiz = null;
  quizBank = null;
  session = createSession({
    file: path.join(DATA, `session-${theme.id}.json`),
    titles: theme.titles || [],
    goals: theme.goals || [],
    playerTtlMs: (config.playerTtlMinutes || 20) * 60000,
  });
  if (theme.workshop?.enabled) {
    workshop = createWorkshop({
      config: theme.workshop,
      weeklyFile: path.join(DATA, `weekly-${theme.id}.json`),
      emit: (ev) => emitEvent(ev),
      speak: (text, meta) => speak(text, meta),
      getPlayers: () => session.allPlayers().filter((p) => p.joined),
      onChange: () => pushState(),
      bigGiftCoins: rules.bigGiftCoins ?? 100,
    });
    workshopTimer = setInterval(() => workshop?.tick(), 1000);
    workshopTimer.unref?.();
  }
  if (theme.quiz?.enabled) {
    quizBank = createQuizBank({
      file: path.join(DATA, `quiz-bank-${theme.id}.json`),
      seedFile: theme.quizSeedFile,
      onUpdate: (snap) => { quiz?.reloadBank(snap); pushState(); },
    });
    quiz = createQuiz({
      config: theme.quiz,
      bank: quizBank,
      weeklyFile: path.join(DATA, `weekly-quiz-${theme.id}.json`),
      rewardFile: path.join(DATA, `reward-session-${theme.id}.json`),
      emit: (ev) => emitEvent(ev),
      speak: (text, meta) => speak(text, meta),
      onChange: () => pushState(),
    });
    quizTimer = setInterval(() => quiz?.tick(), 500);
    quizTimer.unref?.();
  }
  engine = createEngine({
    getRules: () => rules,
    session,
    catalog,
    emit: (ev) => { if (ev.internal) { broadcast({ type: 'gifts', gifts: catalog.list() }, 'control'); return; } emitEvent(ev); },
    onChange: () => pushState(),
    maxJoinsPerSecond: config.maxJoinsPerSecond || 15,
    workshop,
    quiz,
  });
  console.log(`[theme] ${theme.name} (${theme.id})`);
  pruneTimer = setInterval(() => {
    const removed = session?.pruneInactive?.() || [];
    if (removed.length) {
      broadcast({ type: 'event', ev: { kind: 'leave', at: Date.now(), ids: removed } });
      pushState();
    }
  }, 2000);
  pruneTimer.unref?.();
  schedulePeriodic();
  schedulePrompts();
  setTimeout(warmDraws, 3000);
}
activate(process.env.THEME || config.theme || 'starter');

// ---------- Periodic content (chants, prompts, questions...) when chat is quiet ----------
function schedulePeriodic() {
  clearInterval(periodicTimer);
  const p = theme.periodic || {};
  const items = Array.isArray(p.items) ? p.items : [];
  if (!items.length) return;
  const every = Math.max(0.5, Number(p.everyMinutes) || 3) * 60000;
  periodicTimer = setInterval(() => {
    if (!themeSettings.periodicEnabled) return;
    // only runs once the room has been quiet for a while (default: 20 seconds without events)
    const quiet = (Number(p.quietSeconds ?? 20) || 0) * 1000;
    if (engine.lastEventAt && Date.now() - engine.lastEventAt < quiet) return;
    firePeriodic(items[periodicIdx++ % items.length]);
  }, every);
  periodicTimer.unref?.();
}
// ---------- Interaction prompts when chat is quiet ----------
// theme.json "prompts": { "everySeconds": 90, "quietSeconds": 25, "items": ["Gõ xin xăm để xem quẻ...", { "text": "...", "say": "..." }] }
function schedulePrompts() {
  clearInterval(promptTimer);
  const p = theme.prompts || {};
  const items = Array.isArray(p.items) ? p.items : [];
  if (!items.length) return;
  const every = Math.max(20, Number(p.everySeconds) || 90) * 1000;
  const quiet = (Number(p.quietSeconds ?? 25) || 0) * 1000;
  lastPromptAt = Date.now();
  promptTimer = setInterval(() => {
    if (!themeSettings.periodicEnabled || Date.now() - lastPromptAt < every) return;
    if (lastChatAt && Date.now() - lastChatAt < quiet) return;
    lastPromptAt = Date.now();
    const raw = items[promptIdx++ % items.length];
    const it = typeof raw === 'string' ? { text: raw } : raw || {};
    broadcast({ type: 'event', ev: { kind: 'prompt', at: Date.now(), text: it.text || '' } });
    if (it.speak !== false) speak(it.say || it.text, { about: 'prompt' });
  }, 5000);
  promptTimer.unref?.();
}

function firePeriodic(item) {
  const it = typeof item === 'string' ? { text: item } : item || {};
  broadcast({ type: 'event', ev: { kind: 'periodic', at: Date.now(), text: it.text || '', title: it.title || theme.periodic?.title || '', action: it.action || '' } });
  if (it.speak !== false) speak(it.say || it.text, { about: 'periodic' });
}

function saveConfig(patch) {
  Object.assign(config, patch);
  Object.assign(settings, patch);
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

function serveFile(res, base, rel) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep) && file !== base) return res.writeHead(403).end();
  fs.stat(file, (err, st) => {
    if (err) return res.writeHead(404).end('Not found');
    const target = st.isDirectory() ? path.join(file, 'index.html') : file;
    fs.readFile(target, (e, buf) => {
      if (e) return res.writeHead(404).end('Not found');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
}

const ALLOWED_HOSTS = String(process.env.ALLOWED_HOSTS || '').split(',').map((h) => h.trim().replace(/:\d+$/, '').toLowerCase()).filter(Boolean);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1', ...HOSTS.filter((h) => h !== '0.0.0.0' && h !== '::').map((h) => h.toLowerCase()), ...ALLOWED_HOSTS]);
const hostOk = (h) => config.allowLan || LOCAL_HOSTS.has(String(h || '').replace(/:\d+$/, '').toLowerCase());

// Optional admin authentication: active ONLY when process.env.ADMIN_KEY is non-empty.
const ADMIN_KEY = String(process.env.ADMIN_KEY || '');
const ADMIN_COOKIE = 'hrp_admin';
const ADMIN_COOKIE_MAX_AGE = 2592000; // 30 days

function safeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || '')).digest();
  const hb = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signAdminToken(expiresAt) {
  const sig = crypto.createHmac('sha256', ADMIN_KEY).update(`hrp-admin-v1:${expiresAt}`).digest('hex');
  return `${expiresAt}.${sig}`;
}

function verifyAdminToken(token) {
  if (!ADMIN_KEY || !token) return false;
  const parts = String(token).split('.');
  if (parts.length !== 2) return false;
  const [expStr, sigHex] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  const expected = crypto.createHmac('sha256', ADMIN_KEY).update(`hrp-admin-v1:${expStr}`).digest('hex');
  const bufA = Buffer.from(sigHex, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

function isRequestSecure(req) {
  return String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https';
}

function buildAdminCookie(req, clear = false) {
  const secure = isRequestSecure(req) ? '; Secure' : '';
  if (clear) return `${ADMIN_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
  const exp = Date.now() + ADMIN_COOKIE_MAX_AGE * 1000;
  return `${ADMIN_COOKIE}=${encodeURIComponent(signAdminToken(exp))}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ADMIN_COOKIE_MAX_AGE}${secure}`;
}

function isAuthenticated(req) {
  if (!ADMIN_KEY) return true;
  const headerKey = req?.headers?.['x-admin-key'];
  if (headerKey && safeEqualStr(headerKey, ADMIN_KEY)) return true;
  const cookies = parseCookies(req?.headers?.cookie);
  return verifyAdminToken(cookies[ADMIN_COOKIE]);
}

function isProtectedPage(p) {
  return p === '/' || p === '/control' || p.startsWith('/control/')
    || p === '/app' || p.startsWith('/app/')
    || p === '/mobile' || p.startsWith('/mobile/')
    || p === '/quiz-admin' || p.startsWith('/quiz-admin/');
}

function isProtectedApi(p) {
  return p === '/api/quiz' || p.startsWith('/api/quiz/')
    || p === '/api/live' || p.startsWith('/api/live/')
    || p === '/api/workshop' || p.startsWith('/api/workshop/')
    || p.startsWith('/api/pedal/')
    || p === '/api/export.csv';
}

function sanitizeNext(raw) {
  const s = String(raw || '/app/').trim();
  if (!s.startsWith('/') || s.startsWith('//')) return '/app/';
  return s;
}

function renderLoginHtml(nextUrl) {
  const safeNext = sanitizeNext(nextUrl).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Đăng nhập quản trị · HR Partner LIVE</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:radial-gradient(circle at 20% 15%,rgba(56,189,248,.18),transparent 40%),radial-gradient(circle at 80% 85%,rgba(251,191,36,.14),transparent 42%),linear-gradient(160deg,#060d1c,#0b162a 60%,#0f1f3d);color:#e2e8f0}
  .card{width:100%;max-width:400px;background:rgba(15,23,42,.82);backdrop-filter:blur(16px);border:1px solid rgba(56,189,248,.35);border-radius:20px;padding:32px 28px;box-shadow:0 24px 60px rgba(0,0,0,.5)}
  .badge{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;background:rgba(56,189,248,.14);border:1px solid rgba(56,189,248,.35);color:#7dd3fc;font-size:12px;font-weight:600;letter-spacing:.4px;margin-bottom:16px}
  h1{font-size:22px;font-weight:800;letter-spacing:-.2px;margin-bottom:6px;background:linear-gradient(90deg,#f8fafc,#7dd3fc);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
  p{font-size:13px;color:#94a3b8;line-height:1.5;margin-bottom:22px}
  label{display:block;font-size:12px;font-weight:600;color:#cbd5e1;margin-bottom:8px}
  input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(148,163,184,.3);background:rgba(2,6,23,.7);color:#f8fafc;font-size:15px;outline:none;transition:border-color .15s,box-shadow .15s}
  input:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.2)}
  button{width:100%;margin-top:16px;padding:12px 16px;border:0;border-radius:12px;background:linear-gradient(90deg,#0284c7,#38bdf8);color:#04111f;font-size:15px;font-weight:800;cursor:pointer;transition:transform .12s,opacity .15s}
  button:hover{opacity:.95}
  button:active{transform:scale(.985)}
  button:disabled{opacity:.55;cursor:wait}
  .err{margin-top:12px;padding:10px 12px;border-radius:10px;background:rgba(244,63,94,.14);border:1px solid rgba(244,63,94,.4);color:#fda4af;font-size:13px;display:none}
  .foot{margin-top:20px;font-size:12px;color:#64748b;text-align:center}
</style>
</head>
<body>
  <form class="card" id="f">
    <div class="badge">● HR PARTNER LIVE</div>
    <h1>Đăng nhập quản trị</h1>
    <p>Nhập mã truy cập quản trị (<code>ADMIN_KEY</code>) để điều khiển Đố vui KCN và chỉnh sửa ngân hàng câu hỏi.</p>
    <label for="key">Mã quản trị</label>
    <input id="key" name="key" type="password" autocomplete="current-password" placeholder="Nhập mã quản trị..." required autofocus>
    <input id="next" type="hidden" value="${safeNext}">
    <button id="btn" type="submit">Đăng nhập</button>
    <div class="err" id="err"></div>
    <div class="foot">Overlay công khai (/overlay) không cần đăng nhập</div>
  </form>
  <script>
    const f = document.getElementById('f');
    const err = document.getElementById('err');
    const btn = document.getElementById('btn');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.style.display = 'none';
      btn.disabled = true;
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: document.getElementById('key').value, next: document.getElementById('next').value }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          err.textContent = data.error || 'Sai mã quản trị, vui lòng thử lại.';
          err.style.display = 'block';
          return;
        }
        location.href = data.redirect || '/app/';
      } catch {
        err.textContent = 'Không kết nối được máy chủ.';
        err.style.display = 'block';
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}

const readBodyJson = (req, maxBytes = 16384) => new Promise((resolve) => {
  const chunks = [];
  let total = 0;
  let aborted = false;
  req.on('data', (c) => {
    total += c.length;
    if (total > maxBytes) { aborted = true; resolve({}); req.destroy(); return; }
    chunks.push(c);
  });
  req.on('end', () => {
    if (aborted) return;
    try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { resolve({}); }
  });
  req.on('error', () => resolve({}));
});

const server = http.createServer(async (req, res) => {
  if (!hostOk(req.headers.host)) return res.writeHead(403).end('Forbidden host');
  const url = new URL(req.url, 'http://x');
  const p = decodeURIComponent(url.pathname);

  // Auth routes (always available)
  if (p === '/login' && req.method === 'GET') {
    if (!ADMIN_KEY || isAuthenticated(req)) {
      return res.writeHead(302, { Location: sanitizeNext(url.searchParams.get('next')) }).end();
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(renderLoginHtml(url.searchParams.get('next')));
  }
  if (p === '/api/auth/login' && req.method === 'POST') {
    const body = await readBodyJson(req);
    if (!ADMIN_KEY) return json(res, { ok: true, redirect: sanitizeNext(body.next) });
    if (!safeEqualStr(body.key, ADMIN_KEY)) {
      return jsonStatus(res, 401, { ok: false, error: 'Sai mã quản trị' });
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': buildAdminCookie(req, false),
      'Cache-Control': 'no-store',
    });
    return res.end(JSON.stringify({ ok: true, redirect: sanitizeNext(body.next) }));
  }
  if (p === '/api/auth/logout' && req.method === 'POST') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': buildAdminCookie(req, true),
      'Cache-Control': 'no-store',
    });
    return res.end(JSON.stringify({ ok: true }));
  }

  // Optional ADMIN_KEY enforcement on protected pages & APIs
  if (ADMIN_KEY && req.method === 'GET' && url.searchParams.has('key') && isProtectedPage(p)) {
    const qKey = url.searchParams.get('key');
    if (safeEqualStr(qKey, ADMIN_KEY)) {
      url.searchParams.delete('key');
      const clean = `${p}${url.search ? url.search : ''}`;
      res.writeHead(302, { Location: clean, 'Set-Cookie': buildAdminCookie(req, false) });
      return res.end();
    }
  }
  if (ADMIN_KEY && isProtectedApi(p) && !isAuthenticated(req)) {
    return jsonStatus(res, 401, { ok: false, error: 'Unauthorized' });
  }
  if (ADMIN_KEY && isProtectedPage(p) && !isAuthenticated(req)) {
    const next = encodeURIComponent(`${p}${url.search}`);
    return res.writeHead(302, { Location: `/login?next=${next}` }).end();
  }

  if (p === '/') return res.writeHead(302, { Location: '/control/' }).end();
  if (p === '/overlay' || p === '/overlay/') return res.writeHead(302, { Location: `/themes/${theme.id}/${url.search}` }).end();
  if (p === '/api/health') return json(res, { status: 'ok', app: 'tiktok-live-kit', theme: theme.id, live: manager.status.state, authRequired: Boolean(ADMIN_KEY), proxyEnabled: Boolean(config.tiktokProxyUrl || process.env.TIKTOK_PROXY_URL), eulerKeyEnabled: Boolean(config.signApiKey || process.env.EULER_API_KEY) });
  if (p === '/api/live/proxy' && req.method === 'POST') {
    const body = await readBodyJson(req, 8192);
    const patch = {};
    if (body.tiktokProxyUrl !== undefined) {
      const raw = String(body.tiktokProxyUrl || '').trim();
      if (raw && !/^https?:\/\/|^socks5?:\/\//i.test(raw)) {
        return jsonStatus(res, 400, { ok: false, error: 'Proxy URL phải bắt đầu bằng http://, https:// hoặc socks5://' });
      }
      patch.tiktokProxyUrl = raw;
    }
    if (body.signApiKey !== undefined) {
      patch.signApiKey = String(body.signApiKey || '').trim().slice(0, 300);
    }
    saveConfig(patch);
    return json(res, {
      ok: true,
      proxyEnabled: Boolean(config.tiktokProxyUrl || process.env.TIKTOK_PROXY_URL),
      eulerKeyEnabled: Boolean(config.signApiKey || process.env.EULER_API_KEY),
    });
  }

  // ---------- Quiz API ----------
  if (p === '/api/quiz' && req.method === 'GET') {
    return json(res, quiz ? quiz.getState() : { enabled: false });
  }
  if (p === '/api/quiz/action' && req.method === 'POST') {
    if (!quiz) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    const body = await readBodyJson(req);
    const out = quiz.handleAction(body);
    return jsonStatus(res, out.ok ? 200 : 400, out);
  }
  if (p === '/api/quiz/bank' && req.method === 'GET') {
    if (!quizBank) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    return json(res, quizBank.getSnapshot());
  }
  if (p === '/api/quiz/bank/question' && req.method === 'POST') {
    if (!quizBank) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    const body = await readBodyJson(req, 256 * 1024);
    const out = quizBank.addQuestion(body);
    return jsonStatus(res, out.ok ? 200 : 400, out);
  }
  if (p.startsWith('/api/quiz/bank/question/') && (req.method === 'PUT' || req.method === 'DELETE')) {
    if (!quizBank) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    const qId = p.slice('/api/quiz/bank/question/'.length);
    if (!qId || qId.includes('/')) return jsonStatus(res, 400, { ok: false, error: 'Mã câu hỏi không hợp lệ' });
    if (req.method === 'PUT') {
      const body = await readBodyJson(req, 256 * 1024);
      const out = quizBank.updateQuestion(qId, body);
      return jsonStatus(res, out.ok ? 200 : 400, out);
    }
    const out = quizBank.deleteQuestion(qId);
    return jsonStatus(res, out.ok ? 200 : 404, out);
  }
  if (p === '/api/quiz/bank/topics' && req.method === 'POST') {
    if (!quizBank) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    const body = await readBodyJson(req, 256 * 1024);
    const out = quizBank.setTopics(Array.isArray(body) ? body : body.topics);
    return jsonStatus(res, out.ok ? 200 : 400, out);
  }
  if (p === '/api/quiz/bank/import' && req.method === 'POST') {
    if (!quizBank) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    const body = await readBodyJson(req, 2 * 1024 * 1024);
    const out = quizBank.importData({ format: body.format, data: body.data, mode: body.mode || 'merge' });
    return jsonStatus(res, out.ok ? 200 : 400, out);
  }
  if (p === '/api/quiz/bank/sync-url' && req.method === 'POST') {
    if (!quizBank) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    const body = await readBodyJson(req, 64 * 1024);
    const out = await quizBank.syncFromUrl({ url: body.url, mode: body.mode || 'merge', saveUrl: Boolean(body.saveUrl) });
    return jsonStatus(res, out.ok ? 200 : 400, out);
  }
  if (p === '/api/quiz/bank/export' && req.method === 'GET') {
    if (!quizBank) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    const fmt = String(url.searchParams.get('format') || 'csv').toLowerCase();
    const date = new Date().toISOString().slice(0, 10);
    if (fmt === 'json') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="quiz-bank-${theme.id}-${date}.json"`,
        'Cache-Control': 'no-store',
      });
      return res.end(JSON.stringify(quizBank.exportData('json'), null, 2));
    }
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="quiz-bank-${theme.id}-${date}.csv"`,
      'Cache-Control': 'no-store',
    });
    return res.end(quizBank.exportData('csv'));
  }
  if (p === '/api/quiz/bank/reset-seed' && req.method === 'POST') {
    if (!quizBank) return jsonStatus(res, 400, { ok: false, error: 'Theme hiện tại chưa bật chế độ Quiz' });
    const out = quizBank.resetToSeed();
    return jsonStatus(res, out.ok ? 200 : 400, out);
  }
  if (p === '/api/workshop') return json(res, workshop ? workshop.getState() : { enabled: false });
  if (p === '/api/workshop/workers') {
    if (!workshop) return json(res, { enabled: false, workers: [] });
    const st = workshop.getState();
    return json(res, { enabled: true, workers: workshop.listWorkers(), roles: st.roles, appointments: st.appointments, music: st.music, joinAnnouncementMode: st.joinAnnouncementMode, layoutMode: st.layoutMode, kpi: st.kpi, autoPromote: st.autoPromote });
  }
  if (p === '/api/workshop/appoint' && req.method === 'POST') {
    if (!workshop) return res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: false, error: 'Theme hiện tại chưa bật chế độ Xưởng' }));
    const body = await readBodyJson(req);
    return json(res, workshop.appointWorker({
      userId: body.userId,
      roleId: body.roleId || 'leader',
      random: Boolean(body.random),
      durationMinutes: body.durationMinutes,
      durationMs: body.durationMs,
    }));
  }
  if (p === '/api/workshop/music' && req.method === 'POST') {
    if (!workshop) return res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: false, error: 'Theme hiện tại chưa bật chế độ Xưởng' }));
    const body = await readBodyJson(req);
    return json(res, workshop.controlMusic({ action: body.action || 'toggle', mode: body.mode, volume: body.volume }));
  }
  if (p === '/api/workshop/settings' && req.method === 'POST') {
    if (!workshop) return res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: false, error: 'Theme hiện tại chưa bật chế độ Xưởng' }));
    const body = await readBodyJson(req);
    return json(res, workshop.setSettings(body));
  }
  if (p === '/api/workshop/social' && req.method === 'POST') {
    if (!workshop) return res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: false, error: 'Theme hiện tại chưa bật chế độ Xưởng' }));
    const body = await readBodyJson(req);
    if (body.action === 'reward') return json(res, workshop.adminReward({ userId: body.userId }));
    if (body.action === 'punish') return json(res, workshop.adminPunish({ userId: body.userId }));
    if (body.action === 'evict') return json(res, workshop.adminEvict({ userId: body.userId }));
    if (body.action === 'inspect') return json(res, workshop.adminInspect({ userId: body.userId }));
    if (body.action === 'payroll') return json(res, workshop.adminPayroll());
    if (body.action === 'treat') return json(res, workshop.adminTreatAll());
    if (body.action === 'salaryRaise') return json(res, workshop.adminSalaryRaise({ userId: body.userId }));
    if (body.action === 'kpiAward') return json(res, workshop.adminKpiAward());
    if (body.action === 'slapBoss') return json(res, workshop.adminSlapBoss({ userId: body.userId }));
    if (body.action === 'resign') return json(res, workshop.adminResign({ userId: body.userId }));
    if (body.action === 'disband') return json(res, workshop.disbandWorkshop());
    if (body.action === 'blackout') return json(res, workshop.triggerBlackout({ reason: 'admin', durationMs: body.durationMs }));
    return res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: false, error: 'Unknown social action' }));
  }
  if (p === '/api/workshop/command' && req.method === 'POST') {
    if (!workshop) return res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: false, error: 'Theme hiện tại chưa bật chế độ Xưởng' }));
    const body = await readBodyJson(req);
    return json(res, workshop.handleAdminCommand(body.text || ''));
  }
  if (p.startsWith('/api/pedal/') && req.method === 'POST') {
    if (!workshop) return res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ ok: false, error: 'Theme hiện tại chưa bật chế độ Xưởng' }));
    const action = p.slice('/api/pedal/'.length);
    if (action === 'shift') return json(res, { ok: true, shift: workshop.toggleShift() });
    if (action === 'thank-gift') return json(res, workshop.thankLatestGifter());
    if (action === 'boost-random') return json(res, workshop.boostRandomWorker());
    if (action === 'confirm-minigame') return json(res, { ok: true, ...workshop.confirmMinigame() });
    if (action === 'blackout') return json(res, workshop.triggerBlackout({ reason: 'pedal' }));
    return res.writeHead(404).end('Unknown pedal action');
  }
  if (p === '/api/export.csv') {
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="top-${theme.id}-${new Date().toISOString().slice(0, 10)}.csv"` });
    return res.end(session.csv());
  }
  if (p === '/api/theme-files') {
    // list files in themes/<theme>/assets/<dir> (music, images) so the theme can load whatever the user drops in
    const dir = String(url.searchParams.get('dir') || '').replace(/[^a-z0-9_-]/gi, '');
    let files = [];
    try { files = fs.readdirSync(path.join(theme.dir, 'assets', dir)).filter((f) => /\.(mp3|ogg|wav|m4a|png|jpe?g|webp|gif|mp4|webm|json)$/i.test(f)).sort(); } catch {}
    return json(res, { files });
  }
  if (p.startsWith('/tts/')) return serveFile(res, path.join(DATA, 'tts'), p.slice(5));
  if (p === '/vendor/lottie.min.js') return serveFile(res, path.join(ROOT, 'node_modules', 'lottie-web', 'build', 'player'), 'lottie.min.js');
  // Three.js cho theme 3D (scene.json "renderer": "3d"): /vendor/three/three.module.js, /vendor/three/addons/... (examples/jsm)
  if (p.startsWith('/vendor/three/addons/')) return serveFile(res, path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm'), p.slice(21));
  if (p.startsWith('/vendor/three/')) return serveFile(res, path.join(ROOT, 'node_modules', 'three', 'build'), p.slice(14));
  if (p === '/app' || p === '/app/') return serveFile(res, path.join(ROOT, 'public', 'app'), 'index.html');
  if (p.startsWith('/app/')) return serveFile(res, path.join(ROOT, 'public', 'app'), p.slice(5) || 'index.html');
  if (p === '/mobile' || p === '/mobile/') return serveFile(res, path.join(ROOT, 'public', 'mobile'), 'index.html');
  if (p.startsWith('/mobile/')) return serveFile(res, path.join(ROOT, 'public', 'mobile'), p.slice(8) || 'index.html');
  if (p === '/quiz-admin' || p === '/quiz-admin/') return serveFile(res, path.join(ROOT, 'public', 'quiz-admin'), 'index.html');
  if (p.startsWith('/quiz-admin/')) return serveFile(res, path.join(ROOT, 'public', 'quiz-admin'), p.slice(12) || 'index.html');
  if (p.startsWith('/control/')) return serveFile(res, path.join(ROOT, 'public', 'control'), p.slice(9) || 'index.html');
  if (p.startsWith('/sdk/')) return serveFile(res, path.join(ROOT, 'public', 'sdk'), p.slice(5));
  if (p.startsWith('/themes/')) {
    const [id, ...rest] = p.slice(8).split('/');
    const t = listThemes(THEME_DIRS).find((x) => x.id === id);
    return t ? serveFile(res, t.dir, rest.join('/') || 'index.html') : res.writeHead(404).end('Not found');
  }
  res.writeHead(404).end('Not found');
});
const json = (res, obj) => res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(obj));
const jsonStatus = (res, status, obj) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(obj));

// ---------- WebSocket ----------
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 256 * 1024,
  verifyClient: ({ origin, req }) => {
    if (!hostOk(req.headers.host)) return false;
    if (!origin) return true; // native clients (Unity game, scripts) don't send Origin
    try { return config.allowLan || LOCAL_HOSTS.has(new URL(origin).hostname); } catch { return false; }
  },
});

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };
function broadcast(msg, role) {
  const data = JSON.stringify(msg);
  for (const c of wss.clients) if (c.role && (!role || c.role === role)) send(c, data);
}

// ---------- MC chat feed (control WebSocket only) ----------
function chatFeedView() {
  return {
    mode: chatMode,
    limit: chatFeed.limit,
    items: chatMode === 'idle' ? [] : chatFeed.items(chatMode),
  };
}
function broadcastChatFeed() {
  broadcast({ type: 'chat-feed', ...chatFeedView() }, 'control');
}
function joinFeedView() {
  return {
    mode: chatMode,
    limit: joinFeed.limit,
    items: chatMode === 'idle' ? [] : joinFeed.items(chatMode),
  };
}
function broadcastJoinFeed() {
  broadcast({ type: 'join-feed', ...joinFeedView() }, 'control');
}
function setChatMode(mode) {
  const next = mode === 'live' || mode === 'demo' ? mode : 'idle';
  if (next === chatMode) return;
  chatMode = next;
  broadcastChatFeed();
  broadcastJoinFeed();
}
function clearChatFeed(source) {
  chatFeed.clear(source);
  broadcastChatFeed();
}
function clearJoinFeed(source) {
  joinFeed.clear(source);
  broadcastJoinFeed();
}
function captureJoinNotice(ev, source) {
  if (!ev || ev.kind !== 'member') return;
  const src = source === 'demo' ? 'demo' : 'live';
  const rawId = ev.eventId == null ? '' : String(ev.eventId).trim();
  const id = rawId || `${src}-join-auto-${++joinAutoSeq}`;
  const item = joinFeed.add(src, { id, name: ev.user?.name, at: Date.now() });
  if (item) broadcast({ type: 'join-notice', source: src, item }, 'control');
}

let stateTimer = null;
function stateMsg() {
  return {
    type: 'state',
    viewers: session.data.viewers,
    totals: session.data.totals,
    top: session.top(16),
    goals: session.goalsView(),
    live: manager.status,
    demo: demo.running,
    lastEventAgo: engine.lastEventAt ? Date.now() - engine.lastEventAt : null,
    ...(workshop ? { workshop: workshop.getState() } : {}),
    ...(quiz ? { quiz: quiz.getState() } : {}),
  };
}
function pushState() {
  if (stateTimer) return;
  stateTimer = setTimeout(() => { stateTimer = null; broadcast(stateMsg()); }, 250);
}

const publicTheme = () => ({
  id: theme.id, name: theme.name, width: theme.width, height: theme.height, actions: theme.actions, titles: theme.titles,
  text: theme.text || {}, settings: theme.settings, characters: theme.characters, animations: theme.animations, npcs: theme.npcs,
  hud: theme.hud, colors: theme.colors, sounds: theme.sounds, bigGift: theme.bigGift, reactions: theme.reactions, scene: theme.scene, goals: theme.goals,
  workshop: theme.workshop,
  quiz: theme.quiz,
});
// The overlay needs the rules to build its "what each gift does" table; includes names and images of gifts seen so far
const guideData = () => ({ rules, gifts: catalog.list().map((g) => ({ id: g.id, name: g.name, coins: g.coins, image: g.image })) });

function init(ws) {
  const base = { type: 'init', theme: publicTheme(), state: stateMsg(), settings: themeSettings, audioGate: { ...audioGate } };
  if (ws.role === 'control') send(ws, { ...base, rules, chatFeed: chatFeedView(), joinFeed: joinFeedView(), gifts: catalog.list(), presetGifts: demo.gifts.map((g) => ({ id: g.id, name: g.name, coins: g.unitCoins, image: '' })), themes: listThemes(THEME_DIRS).map(({ dir, ...t }) => t), config: { provider: config.provider || 'auto', tiktokUsername: config.tiktokUsername || '', tikfinityUrl: config.tikfinityUrl } });
  else send(ws, { ...base, players: session.active(config.snapshotPlayers || 300), guide: guideData() });
}

const demo = createDemo({
  onEvent: (ev) => {
    captureJoinNotice(ev, 'demo');
    engine.ingest(ev, { simulated: true });
  },
});

const CONTROL = {
  async connect(m) {
    demo.stop();
    clearChatFeed('live');
    clearJoinFeed('live');
    setChatMode('live');
    saveConfig({ tiktokUsername: String(m.username || '').replace(/^@/, '').trim(), provider: ['auto', 'tikfinity', 'connector'].includes(m.provider) ? m.provider : 'auto' });
    manager.connect(config.tiktokUsername, config.provider, { roomId: m.roomId || '' });
  },
  async disconnect() { await manager.stop(); setChatMode('idle'); },
  sim(m) { demo.fire(m.kind, m.arg, m.arg2, m.gift); },
  crowd(m) { demo.crowd(m.n, (config.maxJoinsPerSecond || 15) * 0.8); },
  demo(m) {
    const rate = Number(m.rate) || 0;
    if (rate > 0 && !demo.running) {
      clearChatFeed('demo');
      clearJoinFeed('demo');
      if (manager.status.state === 'idle') setChatMode('demo');
    }
    demo.auto(rate, { gifts: manager.status.state === 'idle' });
    if (!rate && manager.status.state === 'idle' && chatMode === 'demo') setChatMode('idle');
    pushState();
  }, // connected to a real live: the simulator creates no gifts
  test(m) {
    // Fire a theme action directly to preview the effect, without adding points
    const a = theme.actions.find((x) => x.id === m.action);
    if (!a) return;
    const p = session.active(1)[0] || { id: 'test', name: 'Người thử', avatar: '', coins: 0, title: '', rank: 0 };
    const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : '');
    const coins = Math.max(1, Math.min(1e6, Number(m.coins) || (m.big ? 100 : 1)));
    const gift = { id: '', name: text(m.giftName, 60) || 'Thử', image: /^https:\/\//.test(m.giftImage || '') ? text(m.giftImage, 500) : '', coins };
    const ev = { kind: 'gift', at: Date.now(), user: { ...p, isPlayer: true }, gift, count: 1, total: coins, action: a.id, label: text(m.label, 60) || a.label, big: Boolean(m.big), test: true };
    broadcast({ type: 'event', ev });
    speak(voice.line(theme.voice, { ...ev, test: false }), { for: p.id });
  },
  reset() { session.reset(); engine.reset(); clearChatFeed(); clearJoinFeed(); setChatMode('idle'); broadcast({ type: 'reset' }); pushState(); },
  saveRules(m) {
    rules = sanitizeRules(m.rules, theme.actions.map((a) => a.id));
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(rulesFile(theme.id), JSON.stringify(rules, null, 2));
    broadcast({ type: 'rules', rules }, 'control');
    broadcast({ type: 'guide', ...guideData() }, 'overlay');
  },
  saveSettings(m) {
    themeSettings = settingValues(theme, { ...themeSettings, ...(m.values || {}) });
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(settingsFile(theme.id), JSON.stringify(themeSettings, null, 2));
    broadcast({ type: 'settings', values: themeSettings });
  },
  testVoice(m) { const was = themeSettings.voiceEnabled; themeSettings.voiceEnabled = true; speak(String(m.text || 'Xin chào, đây là giọng đọc thử').slice(0, 200)); themeSettings.voiceEnabled = was; },
  periodicNow() { const items = theme.periodic?.items || []; if (items.length) firePeriodic(items[periodicIdx++ % items.length]); },
  resetRules() { try { fs.unlinkSync(rulesFile(theme.id)); } catch {} rules = sanitizeRules(theme.rules, theme.actions.map((a) => a.id)); broadcast({ type: 'rules', rules }, 'control'); },
  setTheme(m) {
    if (!listThemes(THEME_DIRS).some((t) => t.id === m.id)) return;
    saveConfig({ theme: m.id });
    activate(m.id);
    clearChatFeed();
    clearJoinFeed();
    setChatMode('idle');
    broadcast({ type: 'reload' }, 'overlay');
    for (const c of wss.clients) if (c.role === 'control') init(c);
  },
};

wss.on('connection', (ws, req) => {
  ws.role = null;
  ws.alive = true;
  ws.budget = { at: Date.now(), n: 0 };
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', async (raw, isBinary) => {
    if (isBinary) return ws.close(1003, 'text only');
    const now = Date.now();
    if (now - ws.budget.at > 5000) ws.budget = { at: now, n: 0 };
    if (++ws.budget.n > 120) return ws.close(1008, 'rate limit');
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'hello') {
      if (!['control', 'overlay'].includes(m.role)) return send(ws, { type: 'error', message: 'role không hợp lệ' });
      if (m.role === 'control' && ADMIN_KEY && !isAuthenticated(req)) {
        send(ws, { type: 'error', message: 'Unauthorized' });
        return ws.close(1008, 'Unauthorized');
      }
      ws.role = m.role;
      return init(ws);
    }
    if (m.type === 'ping') return send(ws, { type: 'pong', t: m.t });
    if (m.type === 'audio.start') {
      if (ws.role !== 'overlay' && ws.role !== 'control') return;
      return audioStart();
    }
    if (ws.role !== 'control') return send(ws, { type: 'error', message: 'Lệnh chỉ dành cho bảng điều khiển' });
    const fn = CONTROL[m.type];
    if (!fn) return;
    try { await fn(m); } catch (err) { console.error('[control]', m.type, err); send(ws, { type: 'error', message: String(err.message || err) }); }
  });
});

const heartbeat = setInterval(() => {
  for (const c of wss.clients) { if (!c.alive) { c.terminate(); continue; } c.alive = false; c.ping(); }
  if (manager.status.state === 'connected') pushState(); // refresh "time since last event"
}, 15000);

// ---------- Live connection ----------
const manager = createManager({
  config,
  onEvent: (ev) => {
    captureJoinNotice(ev, 'live');
    engine.ingest(ev);
  },
  onStatus: (st) => {
    // once a real live is connected, turn off the simulator: only real viewers from here on
    if (st?.state === 'connected' && demo.running) { demo.stop(); console.log('[live] đã nối, tắt giả lập'); }
    if (st?.state === 'connected' || st?.state === 'connecting' || st?.state === 'reconnecting') setChatMode('live');
    pushState();
  },
  lastEventAt: () => engine.lastEventAt,
});

for (const h of HOSTS.slice(1)) { // extra addresses: same handler, same WebSocket
  const extra = http.createServer(server.listeners('request')[0]);
  extra.on('upgrade', (req, socket, head) => server.emit('upgrade', req, socket, head));
  extra.on('error', (e) => console.warn(`[mạng] không nghe được ${h}:${PORT} (${e.code || e.message})`));
  extra.listen(PORT, h, () => console.log(`  - Mở thêm ở http://${h}:${PORT}/overlay`));
}

server.listen(PORT, HOSTS[0], () => {
  console.log(`\n  TikTok Live Kit · theme: ${theme.name}`);
  console.log(`  - Bảng điều khiển: http://localhost:${PORT}/`);
  console.log(`  - Overlay (OBS Browser source, ${theme.width}x${theme.height}): http://localhost:${PORT}/overlay\n`);
  if (config.autoConnect && (config.tiktokUsername || config.provider === 'tikfinity')) manager.connect(config.tiktokUsername, config.provider);
});

async function shutdown() {
  clearInterval(heartbeat);
  clearInterval(periodicTimer);
  clearInterval(workshopTimer);
  clearInterval(quizTimer);
  demo.stop();
  session.save();
  workshop?.dispose();
  quiz?.dispose();
  await manager.stop();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('uncaughtException', (err) => console.error('[lỗi chưa bắt]', err));
process.on('unhandledRejection', (err) => console.error('[promise lỗi]', err));
