/* RSA Block Lab - js/core/oaep.js
 * RSAES-OAEP with SHA-256 and MGF1-SHA-256, empty label (RFC 8017 §7.1, appendix B.2.1).
 * Classic script: attaches to globalThis.RBL.oaep; under Node also sets module.exports.
 * Dependencies are read at call time: RBL.sha256 (sha256) and RBL.bigmath (i2osp, os2ip, modPow, randomBytes, ...).
 */
(function (root) {
  'use strict';

  const HLEN = 32;
  const MIN_K = 2 * HLEN + 2;          // 66: smallest k for which OAEP is defined (mLen = 0)
  const GENERIC = 'decryption error';  // the only failure real code may report (RFC 8017 §7.1.2 note)

  const TEACH = {
    k: 'Check failed: the key is too small for OAEP with SHA-256 (k must be at least 66 bytes).',
    length: null,                      // filled with the live lengths
    range: 'Check failed: ciphertext value is not below N.',
    Y: 'Check failed: first byte is not 0x00.',
    lHash: 'Check failed: label hash does not match.',
    separator: 'Check failed: no 0x01 separator.'
  };

  function B() { return root.RBL.bigmath; }
  function H(bytes) { return root.RBL.sha256.sha256(bytes); }

  function needBytes(x, name) {
    if (!(x instanceof Uint8Array)) throw new TypeError(name + ': expected Uint8Array');
  }
  function needK(k, name) {
    if (!Number.isInteger(k) || k < 0) throw new TypeError(name + ': k must be a non-negative integer');
  }

  /** lHash = SHA-256 of the empty label L. A fresh copy each call. */
  function lHash() { return H(new Uint8Array(0)); }

  /** MGF1 with SHA-256 (RFC 8017 B.2.1): first len bytes of H(seed || I2OSP(0,4)) || H(seed || I2OSP(1,4)) || ... */
  function mgf1(seed, len) {
    needBytes(seed, 'mgf1');
    if (!Number.isInteger(len) || len < 0) throw new TypeError('mgf1: bad length');
    if (len > 0xffffffff * HLEN) throw new RangeError('mask too long');
    const out = new Uint8Array(len);
    const buf = new Uint8Array(seed.length + 4);
    buf.set(seed);
    const n = seed.length;
    for (let counter = 0, off = 0; off < len; counter++, off += HLEN) {
      buf[n] = counter >>> 24; buf[n + 1] = counter >>> 16; buf[n + 2] = counter >>> 8; buf[n + 3] = counter;
      const h = H(buf);
      out.set(len - off >= HLEN ? h : h.subarray(0, len - off), off);
    }
    return out;
  }

  function xor(a, b) {
    const out = new Uint8Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i];
    return out;
  }

  function errTooSmall(k, bitsN) {
    const has = bitsN === undefined ? 'this key has k = ' + k + ' bytes' : 'this N has ' + bitsN;
    return { ok: false, errors: [{ field: 'oaep', code: 'k too small',
      message: 'OAEP with SHA-256 needs N of at least 529 bits; ' + has + '.', fix: 'Generate a 1024-bit key' }] };
  }
  function errTooLong(k, mLen) {
    const max = Math.max(0, k - MIN_K);
    return { ok: false, errors: [{ field: 'oaep', code: 'message too long',
      message: 'OAEP fits at most ' + max + ' bytes at this key size; the text is ' + mLen + '.',
      fix: 'Trim or use Blocks mode' }] };
  }

  /** EME-OAEP encoding (RFC 8017 §7.1.1 step 2). opts.seed (32 bytes) is for tests only; opts.bitsN only shapes the message. */
  function encode(M, k, opts) {
    needBytes(M, 'encode'); needK(k, 'encode');
    const o = opts || {};
    if (k < MIN_K) return errTooSmall(k, o.bitsN);
    const mLen = M.length;
    if (mLen > k - MIN_K) return errTooLong(k, mLen);

    const lh = lHash();
    const PS = new Uint8Array(k - mLen - MIN_K);
    const dbLen = k - HLEN - 1;
    const DB = new Uint8Array(dbLen);
    DB.set(lh, 0);
    DB[HLEN + PS.length] = 0x01;
    DB.set(M, HLEN + PS.length + 1);

    let seed;
    if (o.seed !== undefined) {
      needBytes(o.seed, 'encode seed');
      if (o.seed.length !== HLEN) throw new RangeError('encode: seed must be 32 bytes');
      seed = o.seed.slice();
    } else {
      seed = B().randomBytes(HLEN);
    }
    const dbMask = mgf1(seed, dbLen);
    const maskedDB = xor(DB, dbMask);
    const seedMask = mgf1(maskedDB, HLEN);
    const maskedSeed = xor(seed, seedMask);

    const EM = new Uint8Array(k);
    EM[0] = 0x00;
    EM.set(maskedSeed, 1);
    EM.set(maskedDB, 1 + HLEN);
    return { ok: true, EM, trace: { lHash: lh, PS, DB, seed, dbMask, maskedDB, seedMask, maskedSeed } };
  }

  function fail(detail, extra) {
    return Object.assign({ ok: false, M: null, error: GENERIC, detail, message: TEACH[detail] }, extra || {});
  }

  /** EME-OAEP decoding (RFC 8017 §7.1.2 step 3). Does the same work whichever check fails;
   *  `detail` and `message` are for the teaching view only. */
  function decode(EM, k) {
    needBytes(EM, 'decode'); needK(k, 'decode');
    if (k < MIN_K) return fail('k');
    if (EM.length !== k) return fail('length', { message: lengthMessage(EM.length, k) });

    const dbLen = k - HLEN - 1;
    const Y = EM[0];
    const maskedSeed = EM.subarray(1, 1 + HLEN);
    const maskedDB = EM.subarray(1 + HLEN);
    const seed = xor(maskedSeed, mgf1(maskedDB, HLEN));
    const DB = xor(maskedDB, mgf1(seed, dbLen));

    const lh = lHash();
    let hashDiff = 0;
    for (let i = 0; i < HLEN; i++) hashDiff |= DB[i] ^ lh[i];

    // Scan all of PS || 0x01 || M without an early exit or a data-dependent branch.
    let found = 0, sepIdx = 0, psBad = 0;
    for (let i = HLEN; i < dbLen; i++) {
      const b = DB[i];
      const isOne = ((b ^ 1) - 1) >>> 31;   // 1 iff b === 0x01
      const isZero = (b - 1) >>> 31;        // 1 iff b === 0x00
      const before = found ^ 1;             // 1 while still inside PS
      sepIdx |= i & -(before & isOne);
      psBad |= before & (isZero ^ 1) & (isOne ^ 1);
      found |= isOne;
    }
    const badY = ((Y | -Y) >>> 31) & 1;                  // 1 iff Y !== 0
    const badHash = ((hashDiff | -hashDiff) >>> 31) & 1;
    const badSep = (found ^ 1) | psBad;
    if ((badY | badHash | badSep) !== 0) {
      // Which check failed is chosen only after all the work above is done.
      return fail(badY ? 'Y' : badHash ? 'lHash' : 'separator');
    }
    return { ok: true, M: DB.slice(sepIdx + 1), error: null, detail: null };
  }

  function lengthMessage(len, k) {
    return 'Check failed: ciphertext is ' + len + ' bytes; this key needs exactly ' + k + '.';
  }

  function checkKey(key, name) {
    if (!key || typeof key.N !== 'bigint') throw new TypeError(name + ': key.N must be a BigInt');
  }

  /** RSAES-OAEP-ENCRYPT (RFC 8017 §7.1.1). key needs {N, e}. */
  function encrypt(M, key, opts) {
    needBytes(M, 'encrypt'); checkKey(key, 'encrypt');
    if (typeof key.e !== 'bigint') throw new TypeError('encrypt: key.e must be a BigInt');
    const bm = B();
    const k = bm.byteLength(key.N);
    const enc = encode(M, k, Object.assign({ bitsN: bm.bitLength(key.N) }, opts || {}));
    if (!enc.ok) return enc;
    const m = bm.os2ip(enc.EM);
    const c = bm.modPow(m, key.e, key.N);
    const C = bm.i2osp(c, k);
    return { ok: true, C, c, trace: Object.assign({}, enc.trace, { EM: enc.EM, m }) };
  }

  /** m = c^d mod N; uses CRT when the key carries p and q. */
  function rsadp(c, key) {
    const bm = B();
    if (typeof key.p === 'bigint' && typeof key.q === 'bigint' && key.p * key.q === key.N) {
      const { p, q } = key;
      const dP = typeof key.dP === 'bigint' ? key.dP : key.d % (p - 1n);
      const dQ = typeof key.dQ === 'bigint' ? key.dQ : key.d % (q - 1n);
      const qInv = typeof key.qInv === 'bigint' ? key.qInv : bm.modInv(q, p);
      const m1 = bm.modPow(c, dP, p), m2 = bm.modPow(c, dQ, q);
      const h = bm.mod(qInv * (m1 - m2), p);
      return m2 + q * h;
    }
    return bm.modPow(c, key.d, key.N);
  }

  /** RSAES-OAEP-DECRYPT (RFC 8017 §7.1.2). key needs {N, d}; p, q (and dP, dQ, qInv) speed it up. */
  function decrypt(C, key) {
    needBytes(C, 'decrypt'); checkKey(key, 'decrypt');
    if (typeof key.d !== 'bigint') throw new TypeError('decrypt: key.d must be a BigInt');
    const bm = B();
    const k = bm.byteLength(key.N);
    if (k < MIN_K) return fail('k');                                                     // step 1c
    if (C.length !== k) return fail('length', { message: lengthMessage(C.length, k) }); // step 1b
    const c = bm.os2ip(C);
    if (c >= key.N) return fail('range');                                                // step 2b (§5.1.2)
    const m = rsadp(c, key);
    const EM = bm.i2osp(m, k);
    const res = decode(EM, k);
    res.EM = EM;
    return res;
  }

  const api = { HLEN, lHash, mgf1, encode, decode, encrypt, decrypt };
  root.RBL = Object.assign(root.RBL || {}, { oaep: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
