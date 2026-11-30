/* RSA Block Lab - js/core/bigmath.js
 * Exact integer helpers on BigInt. No DOM, no Math.random.
 * Classic script: attaches to globalThis.RBL.bigmath; under Node also sets module.exports.
 */
(function (root) {
  'use strict';

  function getCrypto() {
    if (root.crypto && typeof root.crypto.getRandomValues === 'function') return root.crypto;
    if (typeof require === 'function') return require('crypto').webcrypto;
    throw new Error('No crypto.getRandomValues available');
  }

  /** Parse a non-negative decimal integer. Trims; allows single spaces or underscores between digits. */
  function parseUInt(str) {
    if (typeof str !== 'string') return null;
    const t = str.trim();
    if (!/^\d+([ _]\d+)*$/.test(t)) return null;
    return BigInt(t.replace(/[ _]/g, ''));
  }

  function bitLength(n) {
    if (n < 0n) throw new RangeError('bitLength: negative');
    return n === 0n ? 0 : n.toString(2).length;
  }
  function byteLength(n) { return Math.ceil(bitLength(n) / 8); }
  function popcount(n) {
    if (n < 0n) throw new RangeError('popcount: negative');
    let c = 0; for (const ch of n.toString(2)) if (ch === '1') c++; return c;
  }
  function digits(n) { return (n < 0n ? -n : n).toString(10).length; }

  /** Non-negative residue: result in [0, n). JS % truncates toward zero. */
  function mod(a, n) {
    if (n <= 0n) throw new RangeError('mod: modulus must be positive');
    const r = a % n; return r < 0n ? r + n : r;
  }
  function abs(a) { return a < 0n ? -a : a; }
  function gcd(a, b) { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a; }
  function lcm(a, b) { if (a === 0n || b === 0n) return 0n; return abs(a / gcd(a, b) * b); }

  /** Extended Euclid: returns {g, x, y} with a*x + b*y = g = gcd(a, b) >= 0. */
  function egcd(a, b) {
    let [r0, r1, x0, x1, y0, y1] = [a, b, 1n, 0n, 0n, 1n];
    while (r1 !== 0n) {
      const q = r0 / r1;
      [r0, r1] = [r1, r0 - q * r1];
      [x0, x1] = [x1, x0 - q * x1];
      [y0, y1] = [y1, y0 - q * y1];
    }
    if (r0 < 0n) { r0 = -r0; x0 = -x0; y0 = -y0; }
    return { g: r0, x: x0, y: y0 };
  }
  /** Inverse of a mod n in [0, n), or null if gcd(a, n) != 1. */
  function modInv(a, n) {
    if (n <= 0n) throw new RangeError('modInv: modulus must be positive');
    if (n === 1n) return 0n;
    const { g, x } = egcd(mod(a, n), n);
    return g === 1n ? mod(x, n) : null;
  }
  /** b^x mod n, left-to-right binary; x >= 0. Returns 0n when n = 1. */
  function modPow(b, x, n) {
    if (n <= 0n) throw new RangeError('modPow: modulus must be positive');
    if (x < 0n) throw new RangeError('modPow: negative exponent');
    if (n === 1n) return 0n;
    b = mod(b, n);
    let r = 1n;
    for (const bit of x.toString(2)) { r = r * r % n; if (bit === '1') r = r * b % n; }
    return r;
  }

  /** RFC 8017 I2OSP: integer -> big-endian bytes of exactly len octets. */
  function i2osp(x, len) {
    if (x < 0n) throw new RangeError('I2OSP: negative');
    if (len < 0 || !Number.isInteger(len)) throw new RangeError('I2OSP: bad length');
    if (x >= (1n << BigInt(8 * len))) throw new RangeError('integer too large');
    const out = new Uint8Array(len);
    for (let i = len - 1; i >= 0; i--) { out[i] = Number(x & 0xffn); x >>= 8n; }
    return out;
  }
  /** RFC 8017 OS2IP: big-endian bytes -> integer. */
  function os2ip(bytes) {
    let x = 0n; for (const b of bytes) x = (x << 8n) | BigInt(b); return x;
  }

  function randomBytes(len) {
    const out = new Uint8Array(len); const c = getCrypto();
    for (let off = 0; off < len; off += 65536) c.getRandomValues(out.subarray(off, Math.min(len, off + 65536)));
    return out;
  }
  /** Uniform integer with exactly `bits` random bits (value in [0, 2^bits)). */
  function randomBits(bits) {
    if (bits <= 0) return 0n;
    const by = randomBytes(Math.ceil(bits / 8));
    const extra = by.length * 8 - bits; if (extra) by[0] &= (0xff >> extra);
    return os2ip(by);
  }
  /** Uniform integer in [0, n) by rejection sampling (no modulo bias). */
  function randomBelow(n) {
    if (n <= 0n) throw new RangeError('randomBelow: n must be positive');
    const bits = bitLength(n - 1n) || 1;
    for (;;) { const r = randomBits(bits); if (r < n) return r; }
  }
  /** Uniform integer in [lo, hi] inclusive. */
  function randomBetween(lo, hi) {
    if (hi < lo) throw new RangeError('randomBetween: empty range');
    return lo + randomBelow(hi - lo + 1n);
  }

  /** UI shortening rule: up to max digits in full, else head…tail with digit count. */
  function shorten(n, opts) {
    const o = Object.assign({ head: 10, tail: 10, max: 24 }, opts || {});
    const s = n.toString(10); const neg = s[0] === '-'; const d = neg ? s.slice(1) : s;
    if (d.length <= o.max) return s;
    return (neg ? '-' : '') + d.slice(0, o.head) + '…' + d.slice(-o.tail) + ' (' + d.length.toLocaleString('en-US') + ' digits)';
  }

  /** Exact fraction num/den in lowest terms with den > 0 (accepts Number or BigInt integers). */
  function ratio(num, den) {
    num = BigInt(num); den = BigInt(den);
    if (den === 0n) throw new RangeError('ratio: zero denominator');
    if (den < 0n) { num = -num; den = -den; }
    const g = gcd(num, den) || 1n;
    return { num: num / g, den: den / g };
  }
  /** Exact decimal text of num/den with `places` digits, rounded half away from zero (no floating point). */
  function ratioText(num, den, places) {
    const r = ratio(num, den); const p = places === undefined ? 4 : places;
    const neg = r.num < 0n; const n = neg ? -r.num : r.num;
    const scale = 10n ** BigInt(p);
    const q = (2n * n * scale + r.den) / (2n * r.den);   // floor(n*scale/den + 1/2)
    let s = q.toString().padStart(p + 1, '0');
    if (p > 0) s = s.slice(0, -p) + '.' + s.slice(-p);
    return (neg && q !== 0n ? '-' : '') + s;
  }

  const api = { parseUInt, bitLength, byteLength, popcount, digits, mod, abs, gcd, lcm, egcd, modInv, modPow,
    i2osp, os2ip, randomBytes, randomBits, randomBelow, randomBetween, shorten, ratio, ratioText };
  root.RBL = Object.assign(root.RBL || {}, { bigmath: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
