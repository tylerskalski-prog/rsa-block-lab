/* RSA Block Lab - js/ui/store.js
 * localStorage wrapper. Every access is in try/catch; the app works with storage blocked.
 * Keys (plan, Storage): rbl.v1.prefs, rbl.v1.quiz, rbl.v1.lessons. Nothing secret is ever stored. */
(function (root) {
  'use strict';
  const PREFIX = 'rbl.v1.';
  let available = null;
  function ok() {
    if (available !== null) return available;
    try { const k = PREFIX + '__probe'; root.localStorage.setItem(k, '1'); root.localStorage.removeItem(k); available = true; }
    catch (_) { available = false; }
    return available;
  }
  function get(name, fallback) {
    try { const s = root.localStorage.getItem(PREFIX + name); if (s === null) return fallback; return JSON.parse(s); }
    catch (_) { try { root.localStorage.removeItem(PREFIX + name); } catch (__) {} return fallback; }
  }
  function set(name, value) {
    try { root.localStorage.setItem(PREFIX + name, JSON.stringify(value)); return true; } catch (_) { return false; }
  }
  function remove(name) { try { root.localStorage.removeItem(PREFIX + name); } catch (_) {} }
  root.RBL = Object.assign(root.RBL || {}, { store: { available: ok, get, set, remove } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
