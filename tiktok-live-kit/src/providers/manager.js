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
  if (Number(retryAfterMs) > 0) delay = Math.max(delay, Math.min(Number(retryAfterMs), 60 * 60 * 1000));
  return {
    delayMs: Math.max(1000, Math.round(delay)),
    nextFailures: prior + 1,
  };
}

function isRateLimitText(text) {
  return /\b429\b|rate[_ -]?limit|too many connections|too many requests/i.test(String(text || ''));
}

function formatWait(ms) {
  const seconds = Math.max(1, Math.ceil(Number(ms) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} phút ${rest}s` : `${minutes} phút`;
}

export function createManager({ config, onEvent, onStatus, lastEventAt, createConnector: makeConnector = createConnector }) {
  let active = null;
  let wanted = null; // { username, provider }
  let failures = 0;
  let retryTimer = null;
  let attempt = 0;
  let connectedAt = 0;
  let rateLimit = null; // { key, until, reason }
  const status = { state: 'idle', provider: null, username: '', message: '', retryAt: 0 };

  const set = (state, message = '', provider = status.provider, retryAt = 0) => {
    Object.assign(status, {
      state,
      message,
      provider,
      username: wanted?.username || '',
      retryAt: Math.max(0, Number(retryAt) || 0),
    });
    console.log(`[live] ${state}${provider ? ' (' + provider + ')' : ''}${message ? ': ' + message : ''}`);
    onStatus({ ...status });
  };

  const order = (p) => (p === 'tikfinity' ? ['tikfinity'] : p === 'connector' ? ['connector'] : ['tikfinity', 'connector']);

  function credentialKey(w) {
    // Euler/TikTok 429 limits are account/IP based, not channel based. Do not include
    // username here so changing channel during cooldown cannot bypass the active wait.
    const signApiKey = String(config.signApiKey || process.env.EULER_API_KEY || '');
    const proxyUrl = String(config.tiktokProxyUrl || process.env.TIKTOK_PROXY_URL || '');
    return [w?.provider || '', signApiKey, proxyUrl].join('\u0000');
  }

  function remainingRateLimitMs() {
    if (!wanted || !rateLimit) return 0;
    if (rateLimit.key !== credentialKey(wanted)) { rateLimit = null; return 0; }
    const remaining = rateLimit.until - Date.now();
    if (remaining <= 0) { rateLimit = null; return 0; }
    return remaining;
  }

  function scheduleCooldown(reason, delayMs, retryAt = 0) {
    clearTimeout(retryTimer);
    const now = Date.now();
    const delay = Math.max(1000, Math.round(Number(delayMs) || 1000));
    const at = Number(retryAt) > now ? Math.round(Number(retryAt)) : now + delay;
    const waitMs = Math.max(1000, Math.round(at - now));
    set('reconnecting', `${reason} · thử lại sau ${formatWait(waitMs)}`, status.provider, at);
    retryTimer = setTimeout(() => { if (wanted) tryConnect(); }, waitMs);
    retryTimer.unref?.();
  }

  function build(name, my) {
    const common = {
      onEvent: (ev) => { if (my === attempt) onEvent(ev); },
      onStatus: (state, msg) => { if (my === attempt && state === 'lost') { active = null; retry(msg); } },
    };
    return name === 'tikfinity'
      ? createTikFinity({ url: config.tikfinityUrl, ...common })
      : makeConnector({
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
    // Repeated taps on "Kết nối LIVE" or changing channel must not bypass an active
    // 429 cooldown and burn more Euler quota. Only a different provider/key/proxy may retry.
    const waitMs = remainingRateLimitMs();
    if (waitMs > 0) {
      failures = Math.max(failures, 1);
      connectedAt = 0;
      scheduleCooldown(rateLimit.reason, waitMs, rateLimit.until);
      return;
    }
    failures = 0;
    connectedAt = 0;
    return tryConnect();
  }

  async function tryConnect() {
    if (!wanted) return;
    const waitMs = remainingRateLimitMs();
    if (waitMs > 0) {
      failures = Math.max(failures, 1);
      scheduleCooldown(rateLimit.reason, waitMs, rateLimit.until);
      return;
    }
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
        rateLimit = null;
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
    const rateLimited = Boolean(meta.rateLimited) || isRateLimitText(reason);
    const plan = planRetry({
      failures,
      connectedForMs,
      rateLimited,
      retryAfterMs: meta.retryAfterMs || 0,
      stableMs: Number(config.stableConnectionMs) || 300000,
      baseMs: Number(config.retryBaseMs) || 2000,
      maxMs: Number(config.retryMaxMs) || 300000,
      rateLimitMs: Number(config.rateLimitRetryMs) || 60000,
    });
    failures = plan.nextFailures;
    let delayMs = plan.delayMs;
    let retryAt = 0;
    if (rateLimited) {
      retryAt = Date.now() + plan.delayMs;
      rateLimit = { key: credentialKey(wanted), until: retryAt, reason };
    } else {
      const waitMs = remainingRateLimitMs();
      if (waitMs > 0) {
        delayMs = waitMs;
        retryAt = rateLimit.until;
      } else {
        rateLimit = null;
      }
    }
    scheduleCooldown(reason, delayMs, retryAt);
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
