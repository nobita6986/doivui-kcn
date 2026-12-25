/* Shared same-tab back navigation for game control surfaces.
 * Keeps login cookies and the server-side LIVE session intact; never uses
 * window.open or cross-origin targets. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KitNav = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  const STACK_KEY = 'kit.nav.history.v1';
  const DEFAULT_TARGET = '/app/';
  const GAME_PREFIXES = ['/app', '/control', '/quiz-admin', '/mobile', '/themes/xuong-soi-kinh/admin.html'];

  function isGamePath(pathname) {
    if (!pathname || typeof pathname !== 'string') return false;
    return GAME_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix === '/themes/xuong-soi-kinh/admin.html' ? prefix : `${prefix}/`));
  }

  function normalizeGameUrl(raw, baseHref) {
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//')) return null;
    const fallbackBase = (root && root.location && root.location.href) || 'http://local.invalid/';
    const base = baseHref || fallbackBase;
    let url;
    let baseUrl;
    try {
      url = new URL(trimmed, base);
      baseUrl = new URL(base);
    } catch {
      return null;
    }
    if (url.origin !== baseUrl.origin) return null;
    if (!isGamePath(url.pathname)) return null;
    // Tabs are view state (hash / ?tab=), not separate top-level pages.
    const params = new URLSearchParams(url.search);
    params.delete('tab');
    const qs = params.toString();
    return url.pathname + (qs ? `?${qs}` : '');
  }

  function explicitParentFromSearch(search, baseHref) {
    const params = new URLSearchParams(search || '');
    const back = normalizeGameUrl(params.get('back'), baseHref);
    if (back) return back;
    const from = params.get('from');
    if (from === 'mobile') return '/mobile/';
    if (from === 'app') return '/app/';
    return null;
  }

  function resolveBack(opts = {}) {
    const baseHref = opts.baseHref || (root && root.location && root.location.href) || 'http://local.invalid/';
    const current = normalizeGameUrl(opts.current, baseHref) || opts.current || '';
    const explicit = explicitParentFromSearch(opts.search, baseHref);
    if (explicit && explicit !== current) return explicit;
    const previous = normalizeGameUrl(opts.previous, baseHref);
    if (previous && previous !== current) return previous;
    const referrer = normalizeGameUrl(opts.referrer, baseHref);
    if (referrer && referrer !== current) return referrer;
    return normalizeGameUrl(opts.defaultTarget || DEFAULT_TARGET, baseHref) || DEFAULT_TARGET;
  }

  function isEmbedded() {
    try {
      return Boolean(root && root.window && root.window.self !== root.window.top);
    } catch {
      return true;
    }
  }

  function currentPath() {
    if (!root || !root.location) return '';
    return normalizeGameUrl(root.location.pathname + root.location.search, root.location.href) || '';
  }

  function readStack() {
    try {
      const parsed = JSON.parse(root.sessionStorage.getItem(STACK_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && isGamePath(x.split('?')[0])) : [];
    } catch {
      return [];
    }
  }

  function writeStack(stack) {
    try {
      root.sessionStorage.setItem(STACK_KEY, JSON.stringify(stack.slice(-40)));
    } catch {}
  }

  function recordPage() {
    if (isEmbedded()) return null;
    const cur = currentPath();
    if (!cur) return null;
    const stack = readStack();
    if (stack[stack.length - 1] !== cur) stack.push(cur);
    writeStack(stack);
    return stack;
  }

  function previousPath() {
    const cur = currentPath();
    const stack = readStack();
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i] && stack[i] !== cur) return stack[i];
    }
    return null;
  }

  function forgetCurrent() {
    const cur = currentPath();
    const stack = readStack();
    while (stack.length && stack[stack.length - 1] === cur) stack.pop();
    writeStack(stack);
  }

  function navigate(target) {
    const url = normalizeGameUrl(target, root && root.location ? root.location.href : undefined);
    if (!url || !root || !root.location) return false;
    if (url === currentPath()) return false;
    forgetCurrent();
    root.location.assign(url);
    return true;
  }

  function back(opts = {}) {
    if (typeof opts.onBack === 'function' && opts.onBack()) return { handled: true };
    if (isEmbedded() && opts.postToParent !== false) {
      try {
        root.parent.postMessage({ type: 'kit-nav-back', source: opts.source || 'child' }, root.location.origin);
        return { handled: true, posted: true };
      } catch {
        return { handled: true };
      }
    }
    const current = currentPath();
    const target = resolveBack({
      search: root && root.location ? root.location.search : '',
      current,
      previous: previousPath(),
      referrer: root && root.document ? root.document.referrer : '',
      defaultTarget: opts.defaultTarget,
    });
    if (target === current) return { target, same: true };
    return { target, navigated: navigate(target) };
  }

  function bindBack(button, opts = {}) {
    if (!button) return;
    if (isEmbedded() && opts.hideWhenEmbedded !== false) {
      button.hidden = true;
      button.setAttribute('aria-hidden', 'true');
    }
    button.addEventListener('click', (event) => {
      event.preventDefault();
      back(opts);
    });
  }

  return {
    STACK_KEY,
    DEFAULT_TARGET,
    isGamePath,
    normalizeGameUrl,
    explicitParentFromSearch,
    resolveBack,
    isEmbedded,
    currentPath,
    recordPage,
    previousPath,
    forgetCurrent,
    navigate,
    back,
    bindBack,
  };
});
