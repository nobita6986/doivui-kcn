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
  if (/\b429\b|rate[- ]?limit|too many requests/i.test(combined)) {
    return 'TikTok đang giới hạn tốc độ (429), chờ 30–60 giây rồi thử lại';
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
      c.on(ControlEvent.ERROR, (e) => console.warn('[connector]', e?.info || e?.message || e));
      c.on(ControlEvent.DISCONNECTED, () => { if (conn === c) { conn = null; onStatus('lost', 'Mất kết nối TikTok'); } });
      try {
        const state = await c.connect(cleanRoomId || undefined);
        return `room ${state.roomId || cleanRoomId}`;
      } catch (err) {
        conn = null;
        throw new Error(normalizeConnectorError(err, username));
      }
    },
    async stop() { const c = conn; conn = null; try { await c?.disconnect(); } catch {} },
  };
}
