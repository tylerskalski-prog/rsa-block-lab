/* RSA Block Lab - js/app.js
 * Application state, router, key bar, navigation, theme, install prompt and service-worker registration.
 * Views register through RBL.ui.registerView(name, view); see docs/ui-api.md. */
(function (root) {
  'use strict';
  const RBL = root.RBL;
  const { el, clear, $, toast } = RBL.dom;

  const ROUTES = [
    { name: 'keys', label: 'Keys', icon: 'M7 14a5 5 0 1 1 4.9-6H22v4h-2v3h-3v-3h-5.1A5 5 0 0 1 7 14zm0-3a2 2 0 1 0 0-4 2 2 0 0 0 0 4z' },
    { name: 'machine', label: 'Machine', icon: 'M3 7l9-4 9 4-9 4-9-4zm0 5l9 4 9-4M3 17l9 4 9-4' },
    { name: 'crypto', label: 'Crypto', icon: 'M6 10V7a6 6 0 1 1 12 0v3h1v11H5V10h1zm2 0h8V7a4 4 0 1 0-8 0v3z' },
    { name: 'text', label: 'Text', icon: 'M4 5h16v3h-2V7h-5v10h2v2H9v-2h2V7H6v1H4z' },
    { name: 'learn', label: 'Learn', icon: 'M12 3L1 9l11 6 9-4.9V17h2V9L12 3zm-6 9.8V17l6 3 6-3v-4.2l-6 3.2-6-3.2z' },
    { name: 'quiz', label: 'Quiz', icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 17h-2v-2h2v2zm2.1-7.8-.9.9c-.7.7-1.2 1.3-1.2 2.9h-2v-.5c0-1.1.4-2.1 1.2-2.8l1.2-1.2a2 2 0 1 0-3.4-1.4H8a4 4 0 1 1 7.1 2.1z' },
  ];

  /* ---------------- state ---------------- */
  const prefs = RBL.store.get('prefs', {}) || {};
  const state = {
    inputs: { p: '5', q: '11', e: '11' },         // decimal strings as typed
    mode: prefs.mode === 'lambda' ? 'lambda' : 'phi',
    key: null,                                    // result of RBL.rsa.deriveKey (ok: true) or null
    errors: [],                                   // deriveKey errors when inputs are invalid
    step: 0,                                      // machine step index (0-based)
    message: '2',                                 // Crypto view message, decimal string
    text: 'HELLO RSA', pad: 'none',               // Text view
    camera: prefs.camera || { yaw: 45, pitch: 35.264, zoom: 1 },
    theme: prefs.theme || 'system',
    route: 'keys',
  };
  const subs = new Set();
  function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
  function setState(patch) {
    const changed = Object.keys(patch);
    Object.assign(state, patch);
    if (changed.some((k) => k === 'inputs' || k === 'mode')) recomputeKey();
    if (changed.some((k) => ['mode', 'camera', 'theme'].includes(k))) RBL.store.set('prefs', { mode: state.mode, camera: state.camera, theme: state.theme });
    for (const fn of subs) { try { fn(state, changed); } catch (e) { console.error(e); } }
  }
  function recomputeKey() {
    const r = RBL.rsa.deriveKey(state.inputs.p, state.inputs.q, state.inputs.e, state.mode);
    state.key = r.ok ? r.key : null;
    state.errors = r.ok ? [] : r.errors;
    state.step = 0;
  }

  /* ---------------- view registry and router ---------------- */
  const views = RBL.ui.views;          // filled by RBL.ui.registerView (defined in js/ui/dom.js)
  let current = null;
  let started = false;
  RBL.ui.onRegister = (name) => { if (started && state.route === name && current === null) route(); };
  function routeFromHash() {
    const h = (root.location.hash || '').replace(/^#/, '');
    return ROUTES.some((r) => r.name === h) ? h : 'keys';
  }
  function route() {
    const name = routeFromHash();
    state.route = name;
    const host = $('#view');
    if (current && current.unmount) { try { current.unmount(); } catch (e) { console.error(e); } }
    clear(host);
    current = views[name] || null;
    if (current) {
      try { current.mount(host, ctx); if (current.update) current.update(state, ['route']); }
      catch (e) { console.error(e); clear(host); host.appendChild(el('div', { class: 'placeholder' }, `The ${name} view failed to load: ${e.message}`)); }
    } else {
      host.appendChild(el('div', { class: 'placeholder' }, `The ${name} view is not built yet.`));
    }
    for (const a of document.querySelectorAll('.nav a')) a.toggleAttribute('aria-current', false);
    const link = document.querySelector(`.nav a[data-route="${name}"]`); if (link) link.setAttribute('aria-current', 'page');
    document.title = `${(ROUTES.find((r) => r.name === name) || {}).label} · RSA Block Lab`;
  }
  subscribe((s, changed) => { if (current && current.update && !changed.includes('route')) current.update(s, changed); });

  /* ---------------- chrome: nav, key bar, theme ---------------- */
  function buildNav() {
    const nav = $('#nav');
    for (const r of ROUTES) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', r.icon); path.setAttribute('fill', 'currentColor'); svg.appendChild(path);
      nav.appendChild(el('a', { href: '#' + r.name, dataset: { route: r.name } }, svg, el('span', {}, r.label)));
    }
  }
  function renderKeyChip() {
    const chip = $('#keychip');
    if (!state.key) { chip.textContent = state.errors.length ? 'Key needs fixing: open Keys' : 'No key yet'; return; }
    const k = state.key;
    const steps = k.machine ? k.machine.K : '?';
    chip.textContent = `N ${k.bitsN}-bit · e ${RBL.bigmath.shorten(k.e)} · ${k.mode === 'phi' ? 'φ' : 'λ'} mode · ${steps} step${steps === 1 ? '' : 's'} · d ready`;
  }
  subscribe(renderKeyChip);
  function applyTheme() {
    const t = state.theme;
    if (t === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    $('#themeBtn').textContent = t === 'system' ? 'Theme: System' : t === 'dark' ? 'Theme: Dark' : 'Theme: Light';
    $('#themeBtn').setAttribute('aria-label', `Theme: ${t}. Press to change.`);
  }
  subscribe((s, changed) => { if (changed.includes('theme')) applyTheme(); });

  /* ---------------- install and service worker ---------------- */
  let deferredPrompt = null;
  root.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); deferredPrompt = ev; $('#installBtn').hidden = false; });
  function registerServiceWorker() {
    const proto = root.location.protocol;
    if ((proto !== 'http:' && proto !== 'https:') || root.top !== root || !('serviceWorker' in root.navigator)) return;
    root.navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered:', e.message));
  }

  /* ---------------- start ---------------- */
  const ctx = { state, setState, subscribe, routes: ROUTES, go: (name) => { root.location.hash = '#' + name; } };
  RBL.ui.ctx = ctx;

  function start() {
    buildNav();
    recomputeKey();
    applyTheme();
    renderKeyChip();
    $('#keychip').addEventListener('click', () => ctx.go('keys'));
    $('#themeBtn').addEventListener('click', () => setState({ theme: { system: 'light', light: 'dark', dark: 'system' }[state.theme] }));
    $('#installBtn').addEventListener('click', async () => {
      if (!deferredPrompt) return; deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (_) {}
      deferredPrompt = null; $('#installBtn').hidden = true;
    });
    root.addEventListener('hashchange', route);
    started = true;
    route();
    registerServiceWorker();
    if (!RBL.store.available()) toast('Storage is blocked: settings and progress will not be saved.');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(typeof globalThis !== 'undefined' ? globalThis : this);
