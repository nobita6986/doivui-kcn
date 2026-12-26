// Live connection manager: picks the source, retries automatically with exponential backoff,
// switches sources in "auto" mode, and watches for "abnormal silence" (connected but no events
// for a long time → reconnect).

import { createTikFinity } from './tikfinity.js';
import { createConnector } from './connector.js';

// Short-lived connections must not reset the failure counter: TikTok/Euler free tiers limit
// new connections per hour (429), so a connect → drop → connect loop quickly burns the quota.
export function planRetry({
  failures = 0,
  connectedForMs = 0,
  rateLimited = false,
  retryAfterMs = 0,
  stableMs = 300000,
  baseMs = 2000,
  maxMs = 300000,
  rateLimitMs = 60000,
} = {}) {
  const stable = Number(connectedForMs) >= Number(stableMs);
  const prior = stable ? 0 : Math.max(0, Number(failures) || 0);
  const effective = prior + (rateLimited ? 5 : 0);
  let delay = Math.min(Number(maxMs) || 300000, (Number(baseMs) || 2000) * 2 ** Math.min(effective, 10));
  if (rateLimited) delay = Math.max(delay, Number(rateLimitMs) || 60000);
  if (Number(retryAfterMs) > 0) delay = Math.max(delay, Math.min(Number(retryAfterMs), 30 * 60 * 1000));
  return {
    delayMs: Math.max(1000, Math.round(delay)),
    nextFailures: prior + 1,
  };
}

function isRateLimitText(text) {
  return /\b429\b|rate[_ -]?limit|too many connections|too many requests/i.test(String(text || ''));
}

export function createManager({ config, onEvent, onStatus, lastEventAt }) {
  let active = null;
  let wanted = null; // { username, provider }
  let failures = 0;
  let retryTimer = null;
  let attempt = 0;
  let connectedAt = 0;
  const status = { state: 'idle', provider: null, username: '', message: '' };

  const set = (state, message = '', provider = status.provider) => {
    Object.assign(status, { state, message, provider, username: wanted?.username || '' });
    console.log(`[live] ${state}${provider ? ' (' + provider + ')' : ''}${message ? ': ' + message : ''}`);
    onStatus({ ...status });
  };

  const order = (p) => (p === 'tikfinity' ? ['tikfinity'] : p === 'connector' ? ['connector'] : ['tikfinity', 'connector']);

  function build(name, my) {
    const common = {
      onEvent: (ev) => { if (my === attempt) onEvent(ev); },
      onStatus: (state, msg) => { if (my === attempt && state === 'lost') { active = null; retry(msg); } },
    };
    return name === 'tikfinity'
      ? createTikFinity({ url: config.tikfinityUrl, ...common })
      : createConnector({
          username: wanted.username,
          roomId: wanted.roomId || '',
          signApiKey: config.signApiKey || process.env.EULER_API_KEY,
          proxyUrl: config.tiktokProxyUrl || process.env.TIKTOK_PROXY_URL || '',
          ...common,
        });
  }

  async function connect(username, provider = config.provider || 'auto', opts = {}) {
    await stop(true);
    wanted = {
      username: String(username || '').replace(/^@/, '').trim(),
      provider,
      roomId: String(opts?.roomId || '').replace(/\D/g, ''),
    };
    failures = 0;
    connectedAt = 0;
    return tryConnect();
  }

  async function tryConnect() {
    clearTimeout(retryTimer);
    const my = ++attempt;
    const errors = [];
    let rateLimited = false;
    let retryAfterMs = 0;
    for (const name of order(wanted.provider)) {
      if (name === 'connector' && !wanted.username) { errors.push('connector: chưa nhập tên kênh'); continue; }
      set(failures ? 'reconnecting' : 'connecting', '', name);
      const p = build(name, my);
      try {
        const info = await p.start();
        if (my !== attempt) { await p.stop(); return; }
        active = p;
        // Keep the failure counter until the connection proves stable (see retry()),
        // otherwise a connect → immediate drop loop resets the 429 backoff every time.
        connectedAt = Date.now();
        set('connected', [wanted.username && '@' + wanted.username, info].filter(Boolean).join(' · '), name);
        return;
      } catch (err) {
        await p.stop();
        if (my !== attempt) return;
        const msg = String(err?.message || err || '');
        if (isRateLimitText(`${msg} ${err?.name || ''}`) || err?.rateLimited) rateLimited = true;
        if (Number(err?.retryAfterMs) > 0) retryAfterMs = Math.max(retryAfterMs, Number(err.retryAfterMs));
        if (/chưa bật live|chưa lên live|offline|ended|room id/i.test(msg) && wanted) {
          wanted.roomId = '';
        }
        errors.push(`${name}: ${msg}`);
      }
    }
    retry(errors.join(' | '), { rateLimited, retryAfterMs });
  }

  function retry(reason, meta = {}) {
    if (!wanted) return;
    const connectedForMs = connectedAt ? Date.now() - connectedAt : 0;
    connectedAt = 0;
    const plan = planRetry({
      failures,
      connectedForMs,
      rateLimited: Boolean(meta.rateLimited) || isRateLimitText(reason),
      retryAfterMs: meta.retryAfterMs || 0,
      stableMs: Number(config.stableConnectionMs) || 300000,
      baseMs: Number(config.retryBaseMs) || 2000,
      maxMs: Number(config.retryMaxMs) || 300000,
      rateLimitMs: Number(config.rateLimitRetryMs) || 60000,
    });
    failures = plan.nextFailures;
    set('reconnecting', `${reason} · thử lại sau ${Math.round(plan.delayMs / 1000)}s`);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { if (wanted) tryConnect(); }, plan.delayMs);
  }

  async function stop(keep = false) {
    clearTimeout(retryTimer);
    attempt++;
    const p = active;
    active = null;
    if (!keep) wanted = null;
    await p?.stop();
    if (!keep) set('idle', '', null);
  }

  // Silence watchdog: the direct source sometimes "hangs" without reporting a disconnect
  const watchdog = setInterval(() => {
    if (!active || status.state !== 'connected' || active.name !== 'connector') return;
    const quietMs = Date.now() - Math.max(lastEventAt(), connectedAt);
    if (quietMs > (config.watchdogSeconds || 180) * 1000) { console.warn('[live] im lặng quá lâu, nối lại'); active.stop(); active = null; retry('Không nhận được sự kiện'); }
  }, 15000);
  watchdog.unref();

  return { connect, stop, get status() { return { ...status }; } };
}
