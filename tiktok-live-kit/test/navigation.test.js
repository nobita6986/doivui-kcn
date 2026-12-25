import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadNav() {
  const code = read('public/sdk/back-nav.js');
  const sandbox = {
    URL,
    URLSearchParams,
    module: { exports: {} },
  };
  vm.runInNewContext(code, sandbox, { filename: 'back-nav.js' });
  return sandbox.module.exports;
}

const nav = loadNav();

test('back-nav: same-origin game paths only, tab state is not a separate page', () => {
  const base = 'https://live.example/control/';
  assert.equal(nav.normalizeGameUrl('/app/?tab=quiz#preview', base), '/app/');
  assert.equal(nav.normalizeGameUrl('/control/?tab=rules#stats', base), '/control/');
  assert.equal(nav.normalizeGameUrl('/quiz-admin/?from=mobile#q1', base), '/quiz-admin/?from=mobile');
  assert.equal(nav.normalizeGameUrl('/mobile/', base), '/mobile/');
  assert.equal(nav.normalizeGameUrl('/themes/xuong-soi-kinh/admin.html', base), '/themes/xuong-soi-kinh/admin.html');
  assert.equal(nav.normalizeGameUrl('https://other.example/app/', base), null);
  assert.equal(nav.normalizeGameUrl('//other.example/app/', base), null);
  assert.equal(nav.normalizeGameUrl('javascript:alert(1)', base), null);
  assert.equal(nav.normalizeGameUrl('/login?next=/app/', base), null);
  assert.equal(nav.normalizeGameUrl('/overlay?obs=1', base), null);
});

test('back-nav: explicit parent wins (mobile -> quiz bank -> mobile)', () => {
  const base = 'https://live.example/quiz-admin/?from=mobile';
  assert.equal(nav.explicitParentFromSearch('?from=mobile', base), '/mobile/');
  assert.equal(nav.explicitParentFromSearch('?from=app', base), '/app/');
  assert.equal(nav.explicitParentFromSearch('?back=%2Fmobile%2F', base), '/mobile/');
  assert.equal(nav.explicitParentFromSearch('?back=//evil.example/app/', base), null);
  assert.equal(nav.resolveBack({
    baseHref: base,
    search: '?from=mobile',
    current: '/quiz-admin/?from=mobile',
    previous: '/app/',
    referrer: 'https://live.example/app/',
    defaultTarget: '/app/',
  }), '/mobile/');
});

test('back-nav: child falls back to previous in-game screen, then referrer, then game control', () => {
  const base = 'https://live.example/quiz-admin/';
  assert.equal(nav.resolveBack({
    baseHref: base,
    search: '',
    current: '/quiz-admin/',
    previous: '/control/',
    referrer: 'https://live.example/app/',
    defaultTarget: '/app/',
  }), '/control/');
  assert.equal(nav.resolveBack({
    baseHref: base,
    search: '',
    current: '/quiz-admin/',
    previous: null,
    referrer: 'https://live.example/mobile/',
    defaultTarget: '/app/',
  }), '/mobile/');
  assert.equal(nav.resolveBack({
    baseHref: base,
    search: '',
    current: '/quiz-admin/',
    previous: '/quiz-admin/',
    referrer: 'https://evil.example/mobile/',
    defaultTarget: '/app/',
  }), '/app/');
});

test('back button is present consistently on app, control, quiz bank and workshop admins', () => {
  const files = [
    'public/app/index.html',
    'public/control/index.html',
    'public/quiz-admin/index.html',
    '../xuong-soi-kinh/themes/xuong-soi-kinh/admin.html',
  ];
  for (const rel of files) {
    const html = read(rel);
    assert.match(html, /id="btnBack"/, `${rel} must have #btnBack`);
    assert.match(html, /← Quay lại/, `${rel} must label the button ← Quay lại`);
    assert.match(html, /\/sdk\/back-nav\.js/, `${rel} must load shared back-nav.js`);
    const pos = html.indexOf('id="btnBack"');
    assert.ok(pos > 0 && pos < html.indexOf('</header>') || rel.includes('xuong-soi-kinh'), `${rel} back button must live in top bar`);
  }
});

test('mobile opens quiz bank with explicit parent marker; control/app track previous tabs', () => {
  assert.match(read('public/mobile/index.html'), /href="\/quiz-admin\/\?from=mobile"/);
  assert.match(read('public/app/index.html'), /tabHistory/);
  assert.match(read('public/app/index.html'), /KitControlBack/);
  assert.match(read('public/control/control.js'), /KitControlBack/);
  assert.match(read('public/control/control.js'), /controlTabHistory/);
  assert.match(read('public/quiz-admin/index.html'), /handleQuizBack/);
  assert.match(read('public/quiz-admin/index.html'), /defaultTarget: '\/app\/'/);
});
