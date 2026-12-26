// Direct source via the tiktok-live-connector library (unofficial, signed through Euler Stream).
// Nothing extra to install; supports optional residential proxy via TIKTOK_PROXY_URL / tiktokProxyUrl.

import { TikTokLiveConnection, WebcastEvent, ControlEvent, RoomIdRouteConfig } from 'tiktok-live-connector';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { normalize } from '../core/normalize.js';

const EVENTS = {
  member: WebcastEvent.MEMBER, chat: WebcastEvent.CHAT, like: WebcastEvent.LIKE, gift: WebcastEvent.GIFT,
  follow: WebcastEvent.FOLLOW, share: WebcastEvent.SHARE, roomUser: WebcastEvent.ROOM_USER, streamEnd: WebcastEvent.STREAM_END,
};

export function sanitizeProxyLabel(proxyUrl) {
  try {
    const u = new URL(String(proxyUrl || '').trim());
    return `${u.protocol}//${u.host}`;
  } catch {
    return 'configured-proxy';
  }
}

export function buildProxyOptions(proxyUrl) {
  const raw = String(proxyUrl || '').trim();
  if (!raw) return {};
  const agent = new HttpsProxyAgent(raw);
  return {
    webClientOptions: { agent: { http: agent, https: agent } },
    wsClientOptions: { agent },
  };
}

export function buildConnectorOptions({ roomId = '', signApiKey = '', proxyUrl = '', enableExtendedGiftInfo = false } = {}) {
  const cleanRoomId = String(roomId || '').replace(/\D/g, '');
  const proxyOpts = buildProxyOptions(proxyUrl);
  return {
    // Extended gift info fetches Euler signature route on connect and requires a Business plan;
    // keep it off by default so chat/viewers/events still connect without EULER_API_KEY.
    enableExtendedGiftInfo: Boolean(enableExtendedGiftInfo),
    processInitialData: false,
    fetchRoomInfoOnConnect: !cleanRoomId,
    ...(signApiKey ? { signApiKey } : {}),
    ...proxyOpts,
  };
}

function readHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || '';
  return headers[name] || headers[name.toLowerCase()] || '';
}

function retryAfterMsFromError(err) {
  const headers = err?.response?.headers;
  const retryAfter = readHeader(headers, 'retry-after') || readHeader(headers, 'x-ratelimit-reset');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
    const at = Date.parse(String(retryAfter));
    if (Number.isFinite(at)) return Math.max(0, at - Date.now());
  }
  const match = String(err?.message || '').match(/try again in\s+(\d+)\s*(second|minute)s?/i);
  if (match) return Number(match[1]) * (match[2].toLowerCase() === 'minute' ? 60000 : 1000);
  return 0;
}

export function isRateLimitError(err) {
  const combined = `${err?.message || err || ''} ${err?.name || ''}`;
  return Boolean(err?.rateLimited) || /SignatureRateLimitError|rate[_ -]?limit|too many connections|too many requests|\b429\b/i.test(combined);
}

export function normalizeConnectorError(err, username = '') {
  const msg = String(err?.message || err || '').trim();
  const combined = `${msg} ${err?.name || ''}`;
  if (/offline|not live|isn't online|UserOffline|chưa lên live|chưa bật live/i.test(combined)) {
    return username ? `@${username} chưa bật LIVE` : 'Kênh chưa bật LIVE';
  }
  if (/SIGI_STATE|fetchRoomIdRoute|Invalid response from API|Failed to retrieve Room ID/i.test(combined)) {
    return 'TikTok chặn tra Room ID từ IP máy chủ — hãy bấm Kết nối từ app Android (4G/WiFi) hoặc cấu hình Proxy VN';
  }
  if (/fetchWebcastSignature|SignatureMissingTokens|requires a Business plan|Euler Stream.*Business plan/i.test(combined)) {
    return 'Euler Stream từ chối ký yêu cầu (cần gói Business plan) — kiểm tra EULER_API_KEY hoặc tắt extended gift info';
  }
  if (isRateLimitError(err)) {
    return 'Euler/TikTok giới hạn kết nối (429) — chờ vài phút hoặc thêm EULER_API_KEY miễn phí tại eulerstream.com';
  }
  return msg.split(/\r?\n/)[0].slice(0, 140) || 'Không kết nối được TikTok LIVE';
}

export function createConnector({ username, roomId, signApiKey, proxyUrl, onEvent, onStatus }) {
  let conn = null;

  return {
    name: 'connector',
    async start() {
      if (!username) throw new Error('Chưa nhập tên kênh TikTok');
      if (RoomIdRouteConfig) {
        RoomIdRouteConfig.skipFetchRoomIdFromEulerRoute = !signApiKey;
      }
      const cleanRoomId = String(roomId || '').replace(/\D/g, '');
      if (proxyUrl) {
        console.log(`[connector] using proxy ${sanitizeProxyLabel(proxyUrl)} for @${username}`);
      }
      const c = new TikTokLiveConnection(username, buildConnectorOptions({ roomId, signApiKey, proxyUrl }));
      conn = c;
      for (const [kind, name] of Object.entries(EVENTS)) {
        c.on(name, (data) => { if (conn === c) { const ev = normalize(kind, data); if (ev) onEvent(ev); } });
      }
      c.on(ControlEvent.ERROR, (e) => {
        const detail = String(e?.exception?.message || '').split(/\r?\n/)[0];
        console.warn('[connector]', e?.info || e?.message || e, detail ? `— ${detail}` : '');
      });
      c.on(ControlEvent.DISCONNECTED, (e) => {
        if (conn !== c) return;
        conn = null;
        const parts = [];
        if (e?.code !== undefined) parts.push(`code ${e.code}`);
        const reason = String(e?.reason || '').trim();
        if (reason) parts.push(reason);
        onStatus('lost', `Mất kết nối TikTok${parts.length ? ` (${parts.join(' ')})` : ''}`);
      });
      try {
        const state = await c.connect(cleanRoomId || undefined);
        return `room ${state.roomId || cleanRoomId}`;
      } catch (err) {
        conn = null;
        const out = new Error(normalizeConnectorError(err, username));
        if (isRateLimitError(err)) {
          out.rateLimited = true;
          const waitMs = retryAfterMsFromError(err);
          if (waitMs > 0) out.retryAfterMs = waitMs;
        }
        throw out;
      }
    },
    async stop() { const c = conn; conn = null; try { await c?.disconnect(); } catch {} },
  };
}
