/* RSA Block Lab - js/core/text.js
 * Text encoding for the toy lessons (5.7) and toy random padding (5.8).
 * Depends only on RBL.bigmath (read at call time). Classic script; module.exports under Node.
 */
(function (root) {
  'use strict';

  function B() { return root.RBL.bigmath; }

  /** Printable ASCII (space = 0 ... ~ = 94) when N >= 95; A-Z plus space (space = 0, A = 1 ... Z = 26) when 27 <= N < 95; else null. */
  function alphabetFor(N) {
    if (typeof N !== 'bigint') throw new TypeError('alphabetFor: N must be a BigInt');
    if (N >= 95n) {
      return {
        name: 'ascii95', K: 95,
        encode(ch) {
          if (typeof ch !== 'string' || ch.length !== 1) return null;
          const c = ch.charCodeAt(0);
          return c >= 32 && c <= 126 ? c - 32 : null;
        },
        decode(v) { return String.fromCharCode(Number(v) + 32); },
      };
    }
    if (N >= 27n) {
      return {
        name: 'az27', K: 27,
        encode(ch) {
          if (typeof ch !== 'string' || ch.length !== 1) return null;
          const u = ch.toUpperCase();
          if (u === ' ') return 0;
          const c = u.charCodeAt(0);
          return u.length === 1 && c >= 65 && c <= 90 ? c - 64 : null;
        },
        decode(v) { v = Number(v); return v === 0 ? ' ' : String.fromCharCode(v + 64); },
      };
    }
    return null;
  }

  /** Encrypt every character on its own. key = { N, e, d } (BigInt). Characters outside the alphabet are dropped and counted. */
  function perChar(str, key) {
    const b = B();
    const alphabet = alphabetFor(key.N);
    const rows = [], seen = new Map();
    let dropped = 0;
    if (!alphabet) return { alphabet: null, rows, dropped: 0, repeats: [] };
    const az = alphabet.name === 'az27';
    for (const raw of Array.from(String(str))) {
      const v = alphabet.encode(raw);
      if (v === null) { dropped++; continue; }
      const ch = az ? raw.toUpperCase() : raw;
      const m = BigInt(v);
      const c = b.modPow(m, key.e, key.N);
      const back = b.modPow(c, key.d, key.N);
      rows.push({ ch, m, c, back, fixed: c === m });
      seen.set(ch, (seen.get(ch) || 0) + 1);
    }
    const repeats = [];
    for (const [ch, count] of seen) if (count > 1) repeats.push({ ch, count });
    repeats.sort((x, y) => y.count - x.count);
    return { alphabet, rows, dropped, repeats };
  }

  /** UTF-8 bytes in blocks of k - 1 bytes; each block keeps its byte length so leading 0x00 bytes survive. */
  function toBlocks(str, k) {
    if (!Number.isInteger(k) || k < 2) throw new RangeError('toBlocks: k must be an integer >= 2');
    const bytes = new TextEncoder().encode(String(str));
    const size = k - 1, out = [];
    for (let i = 0; i < bytes.length; i += size) {
      const chunk = bytes.subarray(i, Math.min(bytes.length, i + size));
      out.push({ len: chunk.length, x: B().os2ip(chunk) });
    }
    return out;
  }

  function fromBlocks(blocks) {
    const parts = blocks.map((bl) => B().i2osp(bl.x, bl.len));
    const total = parts.reduce((s, p) => s + p.length, 0);
    const all = new Uint8Array(total);
    let off = 0;
    for (const p of parts) { all.set(p, off); off += p.length; }
    return new TextDecoder().decode(all);
  }

  /** Exact whole-bit bounds on log2(R): bitsLo = floor(log2 R), bitsHi = ceil(log2 R); equal iff R is a power of 2. */
  function log2Bounds(R) {
    const lo = B().bitLength(R) - 1;
    const pow2 = (R & (R - 1n)) === 0n;
    return { bitsLo: lo, bitsHi: pow2 ? lo : lo + 1, exactPow2: pow2 };
  }

  /** Toy random padding: x = m + K*r with r uniform in [0, R-1], R = floor(N/K) >= 2, so x < N. */
  function toyPad(m, K, N) {
    const b = B();
    if (typeof m !== 'bigint' || typeof K !== 'bigint' || typeof N !== 'bigint') throw new TypeError('toyPad: BigInt arguments required');
    if (K < 1n || m < 0n || m >= K) throw new RangeError('toyPad: need 0 <= m < K');
    const R = N / K;
    if (R < 2n) {
      return { ok: false, errors: [{ field: 'N', code: 'pad-too-small',
        message: 'N is too small for random padding: N / K must be at least 2.',
        fix: 'Use a larger N, or a smaller alphabet.' }] };
    }
    const r = b.randomBelow(R);
    return Object.assign({ ok: true, x: m + K * r, r, R }, log2Bounds(R));
  }

  function toyUnpad(x, K) { return x % K; }

  const api = { alphabetFor, perChar, toBlocks, fromBlocks, toyPad, toyUnpad };
  root.RBL = Object.assign(root.RBL || {}, { text: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
