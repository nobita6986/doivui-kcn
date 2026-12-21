// Live connection manager: picks the source, retries automatically (backoff 2s → 30s), switches sources in "auto" mode,
// and watches for "abnormal silence" (connected but no events for a long time → reconnect).

import { createTikFinity } from './tikfinity.js';
import { createConnector } from './connector.js';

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
    return tryConnect();
  }

  async function tryConnect() {
    clearTimeout(retryTimer);
    const my = ++attempt;
    const errors = [];
    for (const name of order(wanted.provider)) {
      if (name === 'connector' && !wanted.username) { errors.push('connector: chưa nhập tên kênh'); continue; }
      set(failures ? 'reconnecting' : 'connecting', '', name);
      const p = build(name, my);
      try {
        const info = await p.start();
        if (my !== attempt) { await p.stop(); return; }
        active = p;
        failures = 0;
        connectedAt = Date.now();
        set('connected', [wanted.username && '@' + wanted.username, info].filter(Boolean).join(' · '), name);
        return;
      } catch (err) {
        await p.stop();
        if (my !== attempt) return;
        const msg = String(err?.message || err || '');
        if (/chưa bật live|chưa lên live|offline|ended|room id/i.test(msg) && wanted) {
          wanted.roomId = '';
        }
        errors.push(`${name}: ${msg}`);
      }
    }
    retry(errors.join(' | '));
  }

  function retry(reason) {
    if (!wanted) return;
    const delay = Math.min(30000, 2000 * 2 ** Math.min(failures, 4));
    failures += 1;
    set('reconnecting', `${reason} · thử lại sau ${Math.round(delay / 1000)}s`);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { if (wanted) tryConnect(); }, delay);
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
