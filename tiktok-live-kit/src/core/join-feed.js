// Short in-memory join-notice handoff for the MC control screen.
// Real LIVE join events and Test Lab / demo joins stay in separate bounded buffers so
// simulated viewers never leak into a real live session (and vice versa).

const SOURCES = ['live', 'demo'];
const MAX_ID = 128;
const MAX_NAME = 60;

const clean = (value, max) => String(value ?? '')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, max);

export function createJoinFeed({ limit = 30, seenLimit = 1000 } = {}) {
  const cap = Math.max(1, Math.min(200, Math.round(Number(limit) || 30)));
  const maxSeen = Math.max(cap, Math.min(5000, Math.round(Number(seenLimit) || 1000)));
  const buffers = { live: [], demo: [] };
  const seen = { live: new Map(), demo: new Map() };

  const normalizeSource = (source) => (source === 'demo' ? 'demo' : 'live');

  function remember(source, id, at) {
    const ids = seen[source];
    ids.set(id, at);
    while (ids.size > maxSeen) ids.delete(ids.keys().next().value);
  }

  function add(source, raw = {}) {
    const src = normalizeSource(source);
    const id = clean(raw.id ?? raw.eventId, MAX_ID);
    const name = clean(raw.name, MAX_NAME);
    if (!id || !name) return null;
    if (seen[src].has(id)) return null;

    const rawAt = Number(raw.at);
    const at = Number.isFinite(rawAt) && rawAt > 0 ? Math.round(rawAt) : Date.now();
    const item = { id, name, at };

    remember(src, id, at);
    buffers[src].push(item);
    if (buffers[src].length > cap) buffers[src].shift();
    return { ...item };
  }

  function items(source) {
    return buffers[normalizeSource(source)].map((item) => ({ ...item }));
  }

  function snapshot() {
    return { live: items('live'), demo: items('demo') };
  }

  function clear(source) {
    const list = source ? [normalizeSource(source)] : SOURCES;
    for (const src of list) {
      buffers[src].length = 0;
      seen[src].clear();
    }
  }

  function size(source) {
    return buffers[normalizeSource(source)].length;
  }

  return {
    add,
    items,
    snapshot,
    clear,
    size,
    get limit() { return cap; },
  };
}
