#!/usr/bin/env node
/* RSA Block Lab - tests/ui/ui-check.js
 * Playwright browser check (plan: Testing, UI checks). Not a node:test file: run with `node tests/ui/ui-check.js`.
 *  1. file:///…/index.html at 360, 390, 768 and 1280 px, light and dark, every route (#keys … #quiz):
 *     no pageerror, no console error, scrollWidth == viewport width, every <svg role="img"> has an aria-label,
 *     a visible focus ring on Tab. Missing view files (ERR_FILE_NOT_FOUND) and "not built yet" placeholders are
 *     reported, not failed, while other helpers are still writing them.
 *  2. Serves the repo with `python3 -m http.server 8765 --bind 127.0.0.1`: the service worker registers at the repo
 *     root, and on the built copy (dist/local, rebuilt first with tools/build.js) it installs, the context goes
 *     offline, and a reload still renders the app. The server is killed at the end.
 * Options: --no-build (use the existing dist/local), --no-http (skip part 2). Exits non-zero on failure. */
'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const WIDTHS = [360, 390, 768, 1280];
const SCHEMES = ['light', 'dark'];
const ROUTES = ['keys', 'machine', 'crypto', 'text', 'learn', 'quiz'];
const PORT = 8765;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const args = new Set(process.argv.slice(2));

const rows = [];          // { where, result, detail }
const missingFiles = new Set();
const notBuilt = new Set();
let failures = 0;
function record(where, problems, info) {
  if (problems.length) failures++;
  rows.push({ where, result: problems.length ? 'FAIL' : 'pass', detail: problems.concat(info || []).join('; ') });
}

/* Root-relative path of a URL under the repo (file:///…/rsa-block-lab/x or http://127.0.0.1:8765/[dist/local/]x). */
function relOf(url) {
  const u = (url || '').replace(/[#?].*$/, '');
  if (u.startsWith(ORIGIN + '/')) return u.slice(ORIGIN.length + 1).replace(/^dist\/local\//, '');
  const base = pathToFileURL(ROOT).href + '/';
  return u.startsWith(base) ? decodeURIComponent(u.slice(base.length)) : u;
}
/* A script that index.html lists but that does not exist in the repo yet (a view owned by another helper). */
const isMissingFile = (rel) => /\.js$/.test(rel) && !/^[a-z]+:/.test(rel) && !fs.existsSync(path.join(ROOT, rel));

/* Attach listeners that sort console output and failed requests into problems and reports. */
function watch(page) {
  const log = { errors: [], missing: [] };
  page.on('pageerror', (e) => log.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    const rel = relOf((m.location() || {}).url);
    if (/Failed to load resource/.test(t) && isMissingFile(rel)) return; // reported through requestfailed/response
    if (/ERR_FILE_NOT_FOUND/.test(t) && isMissingFile(rel)) return;
    if (/not built yet/.test(t)) return;
    log.errors.push(`console: ${t}${rel ? ` (${rel})` : ''}`);
  });
  page.on('requestfailed', (r) => {
    const rel = relOf(r.url());
    if (isMissingFile(rel)) log.missing.push(rel);
    else log.errors.push(`request failed: ${rel} (${r.failure() ? r.failure().errorText : ''})`);
  });
  page.on('response', (r) => {
    if (r.status() < 400) return;
    const rel = relOf(r.url());
    if (isMissingFile(rel)) log.missing.push(rel); else log.errors.push(`HTTP ${r.status()}: ${rel}`);
  });
  return log;
}

async function waitForApp(page) {
  await page.waitForFunction(() => document.querySelectorAll('#nav a').length === 6 && document.querySelector('#view') && document.querySelector('#view').childElementCount > 0, null, { timeout: 15000 });
}

async function pageChecks(page, width) {
  const problems = [];
  const res = await page.evaluate(() => {
    const svgs = [...document.querySelectorAll('svg[role="img"]')];
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      unlabeled: svgs.filter((s) => !(s.getAttribute('aria-label') || '').trim()).length,
      svgCount: svgs.length,
      placeholder: (document.querySelector('#view .placeholder') || {}).textContent || '',
    };
  });
  if (res.scrollWidth !== width) problems.push(`scrollWidth ${res.scrollWidth} != ${width}`);
  if (res.unlabeled) problems.push(`${res.unlabeled} of ${res.svgCount} svg[role=img] without aria-label`);
  // Focus ring: the first three Tab stops each show an outline (or a box-shadow ring).
  await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); window.scrollTo(0, 0); });
  for (let k = 0; k < 3; k++) {
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return { ok: false, what: 'nothing focused' };
      const cs = getComputedStyle(a);
      const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      const shadow = cs.boxShadow && cs.boxShadow !== 'none';
      const r = a.getBoundingClientRect();
      const onScreen = r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
      return { ok: (outline || shadow) && onScreen, what: `${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''}${a.className ? '.' + String(a.className).split(' ')[0] : ''}` };
    });
    if (!ring.ok) { problems.push(`no visible focus ring on Tab ${k + 1} (${ring.what})`); break; }
  }
  return { problems, placeholder: res.placeholder, svgCount: res.svgCount };
}

async function fileRuns(browser) {
  const base = pathToFileURL(path.join(ROOT, 'index.html')).href;
  for (const width of WIDTHS) {
    for (const scheme of SCHEMES) {
      const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme });
      const page = await context.newPage();
      for (const route of ROUTES) {
        const log = watch(page);
        const where = `file ${width} ${scheme.padEnd(5)} #${route}`;
        try {
          await page.goto(`${base}#${route}`, { waitUntil: 'load' });
          await waitForApp(page);
          await page.waitForTimeout(150);
          const c = await pageChecks(page, width);
          const info = [];
          if (/not built yet/.test(c.placeholder)) { notBuilt.add(route); info.push('view not built yet'); }
          if (log.missing.length) info.push(`missing ${[...new Set(log.missing)].length} file(s)`);
          log.missing.forEach((m) => missingFiles.add(m));
          record(where, log.errors.concat(c.problems), info);
        } catch (e) {
          record(where, [`exception: ${e.message.split('\n')[0]}`].concat(log.errors), []);
        }
        page.removeAllListeners('pageerror'); page.removeAllListeners('console'); page.removeAllListeners('requestfailed'); page.removeAllListeners('response');
        await page.goto('about:blank');
      }
      await context.close();
    }
  }
}

/* ---------------- HTTP and service worker ---------------- */
function get(url) {
  return new Promise((resolve) => { const r = http.get(url, (res) => { res.resume(); resolve(res.statusCode); }); r.on('error', () => resolve(0)); r.setTimeout(1000, () => { r.destroy(); resolve(0); }); });
}
async function startServer() {
  if (await get(ORIGIN + '/') !== 0) throw new Error(`port ${PORT} is already in use; stop that server first`);
  const child = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    if (await get(ORIGIN + '/index.html') === 200) return child;
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill('SIGTERM');
  throw new Error('python3 http.server did not start');
}

async function swRun(browser, url, label, offline) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const log = watch(page);
  const problems = [], info = [];
  try {
    await page.goto(url, { waitUntil: 'load' });
    await waitForApp(page);
    const sw = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { ok: false, why: 'no navigator.serviceWorker' };
      const t = new Promise((r) => setTimeout(() => r(null), 15000));
      const reg = await Promise.race([navigator.serviceWorker.ready, t]);
      if (!reg) return { ok: false, why: 'service worker not ready within 15 s' };
      const names = await caches.keys();
      const sizes = {};
      for (const n of names) sizes[n] = (await (await caches.open(n)).keys()).length;
      return { ok: true, scope: reg.scope, state: reg.active && reg.active.state, caches: sizes };
    });
    if (!sw.ok) problems.push(sw.why);
    else info.push(`SW ${sw.state}, scope ${sw.scope.replace(ORIGIN, '')}, caches ${JSON.stringify(sw.caches)}`);
    if (sw.ok && offline) {
      const rbl = Object.keys(sw.caches).filter((n) => n.startsWith('rbl-') && n !== 'rbl-dev');
      if (!rbl.length || !sw.caches[rbl[0]]) problems.push('no populated rbl-<version> cache');
      if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload({ waitUntil: 'load' }); await waitForApp(page); }
      if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) problems.push('page not controlled by the service worker');
      await context.setOffline(true);
      await page.reload({ waitUntil: 'load' });
      await waitForApp(page);
      const shown = await page.evaluate(() => ({ nav: document.querySelectorAll('#nav a').length, text: document.querySelector('#view').textContent.trim().slice(0, 40) }));
      info.push(`offline reload rendered (nav ${shown.nav}, view "${shown.text}")`);
      await page.goto(url + '#machine', { waitUntil: 'load' }).catch((e) => problems.push(`offline navigation failed: ${e.message.split('\n')[0]}`));
      await context.setOffline(false);
    }
  } catch (e) {
    problems.push(`exception: ${e.message.split('\n')[0]}`);
  }
  log.missing.forEach((m) => missingFiles.add(m));
  if (log.missing.length) info.push(`missing ${[...new Set(log.missing)].length} file(s)`);
  record(label, log.errors.concat(problems), info);
  await context.close();
}

async function httpRuns(browser) {
  if (!args.has('--no-build')) execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build.js')], { stdio: 'ignore' });
  if (!fs.existsSync(path.join(ROOT, 'dist', 'local', 'index.html'))) { record('http dist/local', ['dist/local missing: run node tools/build.js'], []); return; }
  const server = await startServer();
  const kill = () => { try { server.kill('SIGTERM'); } catch (_) {} };
  process.on('exit', kill);
  try {
    await swRun(browser, ORIGIN + '/', 'http repo root: SW registers', false);
    await swRun(browser, ORIGIN + '/dist/local/', 'http dist/local: SW + offline reload', true);
  } finally {
    kill();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    await fileRuns(browser);
    if (!args.has('--no-http')) await httpRuns(browser);
  } finally {
    await browser.close();
  }
  const w = Math.max(...rows.map((r) => r.where.length));
  console.log(`${'check'.padEnd(w)}  result  detail`);
  console.log(`${'-'.repeat(w)}  ------  ------`);
  for (const r of rows) console.log(`${r.where.padEnd(w)}  ${r.result.padEnd(6)}  ${r.detail}`);
  console.log('');
  console.log(`${rows.length} checks, ${failures} failed.`);
  if (missingFiles.size) console.log(`Missing files (owned by other helpers, not counted as failures): ${[...missingFiles].sort().join(', ')}`);
  if (notBuilt.size) console.log(`Views showing the "not built yet" placeholder: ${[...notBuilt].join(', ')}`);
  process.exitCode = failures ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 2; });
