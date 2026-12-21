// Dynamic Question Bank: JSON persistence, atomic writes, CSV/JSON import/export, SSRF-safe HTTPS sync.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import dns from 'node:dns';
import crypto from 'node:crypto';

const PALETTE = ['#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#fb7185', '#2dd4bf', '#f97316', '#60a5fa'];
const CSV_HEADERS = ['id', 'topic', 'topic_name', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'correct', 'hint', 'fun_fact'];
const LETTER_TO_IDX = { a: 0, b: 1, c: 2, d: 3 };
const IDX_TO_LETTER = ['A', 'B', 'C', 'D'];
const MAX_SYNC_BYTES = 5 * 1024 * 1024;
const SYNC_TIMEOUT_MS = 10000;
const MAX_REDIRECTS = 3;

function atomicWriteJson(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function readJsonSafe(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function slugifyId(raw, fallback = 'topic') {
  const s = String(raw || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return s || fallback;
}

function prettifyId(id) {
  return String(id || 'Khác')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 60);
}

function cleanText(raw, maxLen = 400) {
  return String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function validColor(c, fallback) {
  const s = String(c || '').trim();
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : fallback;
}

function pickEliminateIndices(correctIndex, provided, seedStr = '') {
  const wrong = [0, 1, 2, 3].filter((i) => i !== correctIndex);
  if (Array.isArray(provided)) {
    const uniq = [];
    for (const v of provided) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 0 && n <= 3 && n !== correctIndex && !uniq.includes(n)) uniq.push(n);
      if (uniq.length === 2) return uniq;
    }
  }
  // Deterministic pick from seed string so values remain stable across reloads.
  const h = crypto.createHash('sha1').update(String(seedStr || correctIndex)).digest();
  const pick1 = wrong[h[0] % wrong.length];
  const rest = wrong.filter((i) => i !== pick1);
  const pick2 = rest[h[1] % rest.length];
  return [pick1, pick2].sort((a, b) => a - b);
}

function normalizeTopic(t, idx = 0) {
  if (!t || typeof t !== 'object') return null;
  const id = slugifyId(t.id || t.name, `topic_${idx + 1}`);
  const name = cleanText(t.name || prettifyId(id), 60);
  const icon = cleanText(t.icon || '❓', 16) || '❓';
  const color = validColor(t.color, PALETTE[idx % PALETTE.length]);
  return { id, name, icon, color };
}

function parseCorrectValue(raw, { zeroBased = false, allowIndex = false } = {}) {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    if (allowIndex && raw >= 0 && raw <= 3) return raw;
    if (zeroBased && raw >= 0 && raw <= 3) return raw;
    if (!zeroBased && raw >= 1 && raw <= 4) return raw - 1;
    if (raw === 0) return 0;
    return -1;
  }
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return -1;
  if (s in LETTER_TO_IDX) return LETTER_TO_IDX[s];
  if (/^[0-4]$/.test(s)) {
    const n = Number(s);
    if (allowIndex) return n >= 0 && n <= 3 ? n : -1;
    if (zeroBased) return n >= 0 && n <= 3 ? n : -1;
    if (n === 0) return 0;
    return n - 1;
  }
  return -1;
}

function normalizeQuestion(q, { zeroBased = false, fromJson = false, rowLabel = '', fallbackIdx = 0 } = {}) {
  if (!q || typeof q !== 'object') return { error: `${rowLabel}Dữ liệu câu hỏi không hợp lệ` };
  const question = cleanText(q.question ?? q.text ?? '', 500);
  if (!question) return { error: `${rowLabel}Thiếu nội dung câu hỏi` };

  let rawOpts = null;
  if (Array.isArray(q.options)) rawOpts = q.options;
  else if ('option_a' in q || 'optionA' in q) rawOpts = [q.option_a ?? q.optionA, q.option_b ?? q.optionB, q.option_c ?? q.optionC, q.option_d ?? q.optionD];
  if (!rawOpts || rawOpts.length !== 4) return { error: `${rowLabel}Cần đúng 4 đáp án A, B, C, D` };

  const options = rawOpts.map((o) => cleanText(o, 180));
  if (options.some((o) => !o)) return { error: `${rowLabel}Có đáp án đang để trống` };

  let correctIndex = -1;
  if (fromJson && q.correctIndex !== undefined && q.correctIndex !== null && q.correctIndex !== '') {
    correctIndex = parseCorrectValue(q.correctIndex, { allowIndex: true });
  } else if (q.correct !== undefined && q.correct !== null && q.correct !== '') {
    correctIndex = parseCorrectValue(q.correct, { zeroBased });
  } else if (q.correctIndex !== undefined && q.correctIndex !== null && q.correctIndex !== '') {
    correctIndex = parseCorrectValue(q.correctIndex, { allowIndex: true });
  }
  if (correctIndex < 0 || correctIndex > 3) return { error: `${rowLabel}Đáp án đúng phải là A/B/C/D, 1-4 hoặc 0-3` };

  const topic = slugifyId(q.topic || q.topicId || 'chung', 'chung');
  const topicName = cleanText(q.topic_name || q.topicName || '', 60);
  const idBase = q.id !== undefined && q.id !== null && String(q.id).trim()
    ? slugifyId(q.id, `q_${fallbackIdx + 1}`)
    : `q_${crypto.createHash('sha1').update(`${topic}|${question}`).digest('hex').slice(0, 8)}`;
  const eliminateIndices = pickEliminateIndices(correctIndex, q.eliminateIndices, idBase);
  const hint = cleanText(q.hint ?? '', 300);
  const funFact = cleanText(q.funFact ?? q.fun_fact ?? '', 400);

  return {
    question: { id: idBase, topic, question, options, correctIndex, eliminateIndices, hint, funFact },
    topicName,
    explicitId: Boolean(q.id !== undefined && q.id !== null && String(q.id).trim()),
  };
}

// ---------- RFC-4180 CSV parser & exporter ----------
export function parseCsv(text) {
  const input = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (input[i + 1] === '\n') i++;
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop completely empty trailing lines.
  const nonEmpty = rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
  if (!nonEmpty.length) return [];
  const headers = nonEmpty[0].map((h) => String(h).trim().toLowerCase());
  return nonEmpty.slice(1).map((cells) => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      if (headers[i]) obj[headers[i]] = cells[i] ?? '';
    }
    return obj;
  });
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(snapshot) {
  const topicMap = new Map((snapshot?.topics || []).map((t) => [t.id, t.name]));
  const lines = [CSV_HEADERS.join(',')];
  for (const q of snapshot?.questions || []) {
    const row = [
      q.id,
      q.topic,
      topicMap.get(q.topic) || prettifyId(q.topic),
      q.question,
      q.options?.[0] ?? '',
      q.options?.[1] ?? '',
      q.options?.[2] ?? '',
      q.options?.[3] ?? '',
      IDX_TO_LETTER[q.correctIndex] || 'A',
      q.hint || '',
      q.funFact || '',
    ];
    lines.push(row.map(csvEscape).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// ---------- SSRF protection helpers ----------
function parseIpv4(ip) {
  const parts = String(ip).split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

export function isPrivateIp(rawIp) {
  let ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('[') && ip.endsWith(']')) ip = ip.slice(1, -1);
  // Strip IPv6 zone index (e.g. fe80::1%eth0)
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);

  const family = net.isIP(ip);
  if (family === 4) {
    const [a, b] = parseIpv4(ip);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (family === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (ip.startsWith('::ffff:')) {
      const rest = ip.slice(7);
      if (net.isIP(rest) === 4) return isPrivateIp(rest);
      const m = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
      if (m) {
        const hi = parseInt(m[1], 16);
        const lo = parseInt(m[2], 16);
        return isPrivateIp(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
      }
    }
    const first = parseInt(ip.split(':')[0] || '0', 16);
    if (Number.isNaN(first)) return true;
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 (unique local)
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
    return false;
  }
  return true;
}

export async function resolveAndValidateHttpsUrl(rawUrl, lookupFn = dns.promises.lookup) {
  let parsed;
  try { parsed = new URL(String(rawUrl || '').trim()); } catch { throw new Error('URL không hợp lệ'); }
  if (parsed.protocol !== 'https:') throw new Error('Chỉ cho phép URL HTTPS');
  if (parsed.username || parsed.password) throw new Error('URL không được chứa thông tin đăng nhập');
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!host) throw new Error('Thiếu tên miền URL');
  if (host.toLowerCase() === 'localhost' || host.toLowerCase().endsWith('.local')) {
    throw new Error('Không cho phép truy cập địa chỉ nội bộ (SSRF)');
  }

  let addresses = [];
  if (net.isIP(host)) {
    addresses = [{ address: host, family: net.isIP(host) }];
  } else {
    try {
      addresses = await lookupFn(host, { all: true, verbatim: true });
    } catch {
      throw new Error(`Không thể phân giải tên miền ${host}`);
    }
  }
  if (!addresses.length) throw new Error(`Không tìm thấy địa chỉ IP cho ${host}`);
  for (const addr of addresses) {
    if (isPrivateIp(addr.address)) {
      throw new Error(`Từ chối địa chỉ IP nội bộ/bị cấm: ${addr.address}`);
    }
  }
  return { parsed, pinnedAddress: addresses[0] };
}

function fetchHttpsPinned(urlStr, { timeoutMs = SYNC_TIMEOUT_MS, maxBytes = MAX_SYNC_BYTES, redirects = 0 } = {}) {
  return resolveAndValidateHttpsUrl(urlStr).then(({ parsed, pinnedAddress }) => new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => { if (!settled) { settled = true; reject(err); } };

    const req = https.request({
      protocol: 'https:',
      hostname: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 443,
      path: `${parsed.pathname}${parsed.search}`,
      method: 'GET',
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'HRPartner-QuizSync/1.0',
        Accept: 'application/json, text/csv, text/plain;q=0.9, */*;q=0.5',
      },
      // Pin to validated IP to prevent DNS rebinding between validation and connect.
      lookup: (_h, opts, cb) => {
        if (typeof opts === 'function') { opts(null, pinnedAddress.address, pinnedAddress.family); return; }
        if (opts && opts.all) cb(null, [pinnedAddress]);
        else cb(null, pinnedAddress.address, pinnedAddress.family);
      },
    }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (redirects >= MAX_REDIRECTS) return fail(new Error('Quá nhiều lượt chuyển hướng HTTPS'));
        const nextUrl = new URL(res.headers.location, parsed).toString();
        return fetchHttpsPinned(nextUrl, { timeoutMs, maxBytes, redirects: redirects + 1 }).then((r) => {
          if (!settled) { settled = true; resolve(r); }
        }, fail);
      }
      if (code < 200 || code >= 300) {
        res.resume();
        return fail(new Error(`Máy chủ trả về HTTP ${code}`));
      }
      const cl = Number(res.headers['content-length'] || 0);
      if (cl > maxBytes) {
        res.destroy();
        return fail(new Error(`Dữ liệu vượt giới hạn ${Math.round(maxBytes / 1024 / 1024)}MB`));
      }
      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (total > maxBytes) {
          res.destroy();
          fail(new Error(`Dữ liệu vượt giới hạn ${Math.round(maxBytes / 1024 / 1024)}MB`));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        if (settled) return;
        settled = true;
        resolve({
          body: Buffer.concat(chunks).toString('utf8'),
          contentType: String(res.headers['content-type'] || ''),
        });
      });
      res.on('error', fail);
    });
    req.on('timeout', () => { req.destroy(); fail(new Error('Hết thời gian tải URL (10s)')); });
    req.on('error', fail);
    req.end();
  }));
}

// Unused import suppression not needed; remove http if not used.
void http;

export function createQuizBank({ file, seedFile = null, onUpdate = null, fetchFn = fetchHttpsPinned } = {}) {
  let state = { topics: [], questions: [], syncUrl: '', updatedAt: new Date().toISOString() };

  function buildFromRaw(raw) {
    const rawTopics = Array.isArray(raw?.topics) ? raw.topics : [];
    const rawQuestions = Array.isArray(raw) ? raw : (Array.isArray(raw?.questions) ? raw.questions : []);
    const topics = [];
    const topicIds = new Set();
    rawTopics.forEach((t, i) => {
      const norm = normalizeTopic(t, i);
      if (norm && !topicIds.has(norm.id)) {
        topics.push(norm);
        topicIds.add(norm.id);
      }
    });
    const questions = [];
    const qIds = new Set();
    rawQuestions.forEach((q, i) => {
      const res = normalizeQuestion(q, { fromJson: true, fallbackIdx: i });
      if (res.error) return;
      const item = res.question;
      if (!topicIds.has(item.topic)) {
        topics.push({
          id: item.topic,
          name: res.topicName || prettifyId(item.topic),
          icon: '❓',
          color: PALETTE[topics.length % PALETTE.length],
        });
        topicIds.add(item.topic);
      }
      if (qIds.has(item.id)) item.id = `${item.id}_${i + 1}`;
      qIds.add(item.id);
      questions.push(item);
    });
    return {
      topics,
      questions,
      syncUrl: typeof raw?.syncUrl === 'string' ? raw.syncUrl : '',
      updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    };
  }

  function loadInitial() {
    if (file && fs.existsSync(file)) {
      const saved = readJsonSafe(file, null);
      if (saved && (Array.isArray(saved.questions) || Array.isArray(saved.topics))) {
        state = buildFromRaw(saved);
        return;
      }
    }
    if (seedFile && fs.existsSync(seedFile)) {
      const seed = readJsonSafe(seedFile, null);
      if (seed) {
        state = buildFromRaw(seed);
        if (file) atomicWriteJson(file, state);
      }
    }
  }
  loadInitial();

  function getStats() {
    const byTopic = {};
    for (const t of state.topics) byTopic[t.id] = 0;
    for (const q of state.questions) byTopic[q.topic] = (byTopic[q.topic] || 0) + 1;
    return {
      totalQuestions: state.questions.length,
      totalTopics: state.topics.length,
      byTopic,
    };
  }

  function getSnapshot() {
    return {
      topics: state.topics.map((t) => ({ ...t })),
      questions: state.questions.map((q) => ({ ...q, options: [...q.options], eliminateIndices: [...q.eliminateIndices] })),
      stats: getStats(),
      syncUrl: state.syncUrl || '',
      updatedAt: state.updatedAt,
    };
  }

  function persistAndNotify() {
    state.updatedAt = new Date().toISOString();
    if (file) atomicWriteJson(file, state);
    if (onUpdate) onUpdate(getSnapshot());
  }

  function ensureTopic(id, topicName = '') {
    const slug = slugifyId(id || 'chung', 'chung');
    let existing = state.topics.find((t) => t.id === slug);
    if (!existing) {
      existing = {
        id: slug,
        name: cleanText(topicName || prettifyId(slug), 60),
        icon: '❓',
        color: PALETTE[state.topics.length % PALETTE.length],
      };
      state.topics.push(existing);
    }
    return existing;
  }

  function addQuestion(input) {
    const res = normalizeQuestion(input, { fromJson: true, fallbackIdx: state.questions.length });
    if (res.error) return { ok: false, error: res.error };
    const q = res.question;
    let id = q.id;
    if (state.questions.some((x) => x.id === id)) {
      let n = 2;
      while (state.questions.some((x) => x.id === `${id}_${n}`)) n++;
      id = `${id}_${n}`;
    }
    q.id = id;
    ensureTopic(q.topic, res.topicName);
    state.questions.push(q);
    persistAndNotify();
    return { ok: true, question: { ...q, options: [...q.options], eliminateIndices: [...q.eliminateIndices] }, stats: getStats() };
  }

  function updateQuestion(id, patch) {
    const idx = state.questions.findIndex((x) => x.id === id);
    if (idx === -1) return { ok: false, error: `Không tìm thấy câu hỏi "${id}"` };
    const current = state.questions[idx];
    const merged = {
      ...current,
      ...patch,
      id: current.id,
      options: Array.isArray(patch?.options) ? patch.options : current.options,
      eliminateIndices: patch?.eliminateIndices !== undefined
        ? patch.eliminateIndices
        : (patch?.correctIndex !== undefined && patch.correctIndex !== current.correctIndex ? undefined : current.eliminateIndices),
    };
    const res = normalizeQuestion(merged, { fromJson: true, fallbackIdx: idx });
    if (res.error) return { ok: false, error: res.error };
    res.question.id = current.id;
    ensureTopic(res.question.topic, res.topicName);
    state.questions[idx] = res.question;
    persistAndNotify();
    return { ok: true, question: { ...res.question, options: [...res.question.options], eliminateIndices: [...res.question.eliminateIndices] }, stats: getStats() };
  }

  function deleteQuestion(id) {
    const idx = state.questions.findIndex((x) => x.id === id);
    if (idx === -1) return { ok: false, error: `Không tìm thấy câu hỏi "${id}"` };
    const [removed] = state.questions.splice(idx, 1);
    persistAndNotify();
    return { ok: true, removed: removed.id, stats: getStats() };
  }

  function setTopics(topics) {
    if (!Array.isArray(topics)) return { ok: false, error: 'Danh sách chủ đề phải là mảng' };
    const next = [];
    const seen = new Set();
    topics.forEach((t, i) => {
      const norm = normalizeTopic(t, i);
      if (norm && !seen.has(norm.id)) {
        next.push(norm);
        seen.add(norm.id);
      }
    });
    if (!next.length) return { ok: false, error: 'Cần ít nhất 1 chủ đề hợp lệ' };
    state.topics = next;
    persistAndNotify();
    return { ok: true, topics: state.topics.map((t) => ({ ...t })), stats: getStats() };
  }

  function importData({ format, data, mode = 'merge' } = {}) {
    const importMode = mode === 'replace' ? 'replace' : 'merge';
    let detected = String(format || '').toLowerCase().trim();
    if (!detected) {
      if (typeof data === 'string') {
        const trimmed = data.replace(/^\uFEFF/, '').trim();
        detected = (trimmed.startsWith('{') || trimmed.startsWith('[')) ? 'json' : 'csv';
      } else {
        detected = 'json';
      }
    }

    let rawTopics = [];
    let rawQuestions = [];
    let fromJson = false;

    if (detected === 'json') {
      fromJson = true;
      let parsed = data;
      if (typeof data === 'string') {
        try { parsed = JSON.parse(data.replace(/^\uFEFF/, '')); } catch (e) {
          return { ok: false, added: 0, updated: 0, skipped: 0, errors: [`JSON không hợp lệ: ${e.message}`], stats: getStats() };
        }
      }
      if (Array.isArray(parsed)) rawQuestions = parsed;
      else if (parsed && typeof parsed === 'object') {
        rawTopics = Array.isArray(parsed.topics) ? parsed.topics : [];
        rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
      } else {
        return { ok: false, added: 0, updated: 0, skipped: 0, errors: ['JSON phải là mảng câu hỏi hoặc đối tượng { topics, questions }'], stats: getStats() };
      }
    } else if (detected === 'csv') {
      if (typeof data !== 'string') {
        return { ok: false, added: 0, updated: 0, skipped: 0, errors: ['Dữ liệu CSV phải là chuỗi văn bản'], stats: getStats() };
      }
      rawQuestions = parseCsv(data);
    } else {
      return { ok: false, added: 0, updated: 0, skipped: 0, errors: [`Định dạng không hỗ trợ: ${detected}`], stats: getStats() };
    }

    // Detect whether numeric `correct` values in CSV use 0-based (contains '0') or 1-based ('1'-'4').
    const zeroBased = !fromJson && rawQuestions.some((r) => String(r?.correct ?? '').trim() === '0');

    const errors = [];
    const parsedTopics = [];
    rawTopics.forEach((t, i) => {
      const norm = normalizeTopic(t, i);
      if (norm) parsedTopics.push(norm);
    });

    const validItems = [];
    let skipped = 0;
    rawQuestions.forEach((row, i) => {
      const rowLabel = `Dòng ${fromJson ? i + 1 : i + 2}: `;
      const res = normalizeQuestion(row, { zeroBased, fromJson, rowLabel, fallbackIdx: i });
      if (res.error) {
        errors.push(res.error);
        skipped++;
      } else {
        validItems.push(res);
      }
    });

    if (!validItems.length && (importMode === 'replace' || errors.length > 0)) {
      return { ok: false, added: 0, updated: 0, skipped, errors: errors.length ? errors : ['Không có câu hỏi hợp lệ để nhập'], stats: getStats() };
    }

    let added = 0;
    let updated = 0;

    if (importMode === 'replace') {
      const nextTopics = [];
      const tIds = new Set();
      for (const t of parsedTopics) {
        if (!tIds.has(t.id)) { nextTopics.push(t); tIds.add(t.id); }
      }
      const nextQuestions = [];
      const qMap = new Map();
      for (const item of validItems) {
        const q = item.question;
        if (!tIds.has(q.topic)) {
          nextTopics.push({
            id: q.topic,
            name: item.topicName || prettifyId(q.topic),
            icon: '❓',
            color: PALETTE[nextTopics.length % PALETTE.length],
          });
          tIds.add(q.topic);
        }
        if (qMap.has(q.id)) {
          const prevIdx = qMap.get(q.id);
          nextQuestions[prevIdx] = q;
          updated++;
        } else {
          qMap.set(q.id, nextQuestions.length);
          nextQuestions.push(q);
          added++;
        }
      }
      state.topics = nextTopics;
      state.questions = nextQuestions;
    } else {
      for (const t of parsedTopics) {
        const idx = state.topics.findIndex((x) => x.id === t.id);
        if (idx === -1) state.topics.push(t);
        else state.topics[idx] = t;
      }
      for (const item of validItems) {
        const q = item.question;
        ensureTopic(q.topic, item.topicName);
        const existingIdx = state.questions.findIndex((x) => x.id === q.id);
        if (existingIdx !== -1) {
          state.questions[existingIdx] = q;
          updated++;
        } else {
          state.questions.push(q);
          added++;
        }
      }
    }

    persistAndNotify();
    return { ok: true, added, updated, skipped, errors, stats: getStats() };
  }

  async function syncFromUrl({ url, mode = 'merge', saveUrl = false } = {}) {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) return { ok: false, added: 0, updated: 0, skipped: 0, errors: ['Thiếu URL đồng bộ'], stats: getStats() };
    let fetched;
    try {
      await resolveAndValidateHttpsUrl(cleanUrl);
      fetched = await fetchFn(cleanUrl, { timeoutMs: SYNC_TIMEOUT_MS, maxBytes: MAX_SYNC_BYTES });
    } catch (err) {
      return { ok: false, added: 0, updated: 0, skipped: 0, errors: [err.message || String(err)], stats: getStats() };
    }
    const ct = String(fetched.contentType || '').toLowerCase();
    const body = String(fetched.body || '');
    const trimmed = body.replace(/^\uFEFF/, '').trim();
    const format = (ct.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) ? 'json' : 'csv';
    const result = importData({ format, data: body, mode });
    if (result.ok && saveUrl) {
      state.syncUrl = cleanUrl;
      persistAndNotify();
    }
    return { ...result, format, url: cleanUrl };
  }

  function resetToSeed() {
    if (!seedFile || !fs.existsSync(seedFile)) {
      return { ok: false, error: 'Không tìm thấy tệp câu hỏi gốc (questions.json)' };
    }
    const seed = readJsonSafe(seedFile, null);
    if (!seed) return { ok: false, error: 'Tệp câu hỏi gốc không hợp lệ' };
    state = buildFromRaw(seed);
    persistAndNotify();
    return { ok: true, stats: getStats(), snapshot: getSnapshot() };
  }

  function exportData(format = 'csv') {
    const snap = getSnapshot();
    if (String(format).toLowerCase() === 'json') {
      return { topics: snap.topics, questions: snap.questions };
    }
    return toCsv(snap);
  }

  return {
    getSnapshot,
    getStats,
    addQuestion,
    updateQuestion,
    deleteQuestion,
    setTopics,
    importData,
    syncFromUrl,
    resetToSeed,
    exportData,
  };
}
