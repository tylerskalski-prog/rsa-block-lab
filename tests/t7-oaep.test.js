'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const nodeCrypto = require('node:crypto');
const { oaep: O, bigmath: B, sha256: S } = require('./load');

const SIZES = [1024, 2048, 4096];
const NODE_OAEP = { padding: nodeCrypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' };

const b64uToBig = (s) => BigInt('0x' + (Buffer.from(s, 'base64url').toString('hex') || '0'));

/** A node:crypto RSA key, exported as JWK, with the BigInt fields our code takes. */
function makeKey(modulusLength) {
  const { privateKey, publicKey } = nodeCrypto.generateKeyPairSync('rsa', { modulusLength, publicExponent: 65537 });
  const jwk = privateKey.export({ format: 'jwk' });
  const key = { N: b64uToBig(jwk.n), e: b64uToBig(jwk.e), d: b64uToBig(jwk.d), p: b64uToBig(jwk.p), q: b64uToBig(jwk.q) };
  assert.equal(key.p * key.q, key.N);
  assert.equal(B.bitLength(key.N), modulusLength);
  return { key, privateKey, publicKey, k: B.byteLength(key.N) };
}

const KEYS = new Map();
function keyFor(bits) { if (!KEYS.has(bits)) KEYS.set(bits, makeKey(bits)); return KEYS.get(bits); }

const bytesEq = (a, b) => assert.equal(Buffer.from(a).toString('hex'), Buffer.from(b).toString('hex'));

test('T7 constants: HLEN = 32, lHash = SHA-256(""), MGF1 = counter-mode SHA-256', () => {
  assert.equal(O.HLEN, 32);
  assert.equal(S.hex(O.lHash()), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  for (const len of [0, 1, 31, 32, 33, 64, 95, 479]) {
    const seed = B.randomBytes(1 + (len % 40));
    let want = Buffer.alloc(0);
    for (let ctr = 0; want.length < len; ctr++) {
      const c = Buffer.alloc(4); c.writeUInt32BE(ctr);
      want = Buffer.concat([want, nodeCrypto.createHash('sha256').update(seed).update(c).digest()]);
    }
    bytesEq(O.mgf1(seed, len), want.subarray(0, len));
  }
});

for (const bits of SIZES) {
  test(`T7 ${bits}-bit: every message length 0..k-66 interoperates with node:crypto both ways`, () => {
    const { key, privateKey, publicKey, k } = keyFor(bits);
    const pub = { N: key.N, e: key.e };
    for (let mLen = 0; mLen <= k - 66; mLen++) {
      const M = B.randomBytes(mLen);
      // ours -> node
      const enc = O.encrypt(M, pub);
      assert.ok(enc.ok, `encrypt mLen=${mLen}`);
      assert.equal(enc.C.length, k);
      assert.equal(B.os2ip(enc.C), enc.c);
      assert.equal(enc.trace.EM[0], 0);
      assert.equal(enc.trace.PS.length, k - mLen - 66);
      assert.equal(enc.trace.DB.length, k - 33);
      bytesEq(nodeCrypto.privateDecrypt({ key: privateKey, ...NODE_OAEP }, enc.C), M);
      // node -> ours (half the lengths go through CRT, half through plain c^d mod N)
      const C = new Uint8Array(nodeCrypto.publicEncrypt({ key: publicKey, ...NODE_OAEP }, M));
      const dk = mLen % 2 ? key : { N: key.N, e: key.e, d: key.d };
      const dec = O.decrypt(C, dk);
      assert.ok(dec.ok, `decrypt mLen=${mLen}: ${dec.detail}`);
      bytesEq(dec.M, M);
    }
  });

  test(`T7 ${bits}-bit: mLen = k-65 is rejected by ours and by node`, () => {
    const { key, publicKey, k } = keyFor(bits);
    const M = B.randomBytes(k - 65);
    const r = O.encrypt(M, key);
    assert.equal(r.ok, false);
    assert.equal(r.errors[0].code, 'message too long');
    assert.equal(r.errors[0].message, `OAEP fits at most ${k - 66} bytes at this key size; the text is ${k - 65}.`);
    assert.equal(O.encode(M, k).errors[0].code, 'message too long');
    assert.throws(() => nodeCrypto.publicEncrypt({ key: publicKey, ...NODE_OAEP }, M));
  });

  test(`T7 ${bits}-bit: flipping any single byte of EM makes decode fail`, () => {
    const { k } = keyFor(bits);
    for (const mLen of [0, 1, k - 66]) {
      const enc = O.encode(B.randomBytes(mLen), k);
      assert.ok(enc.ok);
      assert.ok(O.decode(enc.EM, k).ok);
      for (let i = 0; i < k; i++) {
        for (const mask of [0xff, 1 + Number(B.randomBelow(255n))]) {
          const EM = enc.EM.slice(); EM[i] ^= mask;
          const r = O.decode(EM, k);
          assert.equal(r.ok, false, `mLen=${mLen} byte ${i} ^ ${mask}`);
          assert.equal(r.error, 'decryption error');
          if (i === 0) assert.equal(r.detail, 'Y');
          assert.ok(['Y', 'lHash', 'separator'].includes(r.detail));
        }
      }
    }
  });

  test(`T7 ${bits}-bit: c + N, c = N and a (k+1)-byte input fail before the RSA step`, () => {
    const { key, k } = keyFor(bits);
    const top = 1n << BigInt(8 * k);
    let enc;
    for (let tries = 0; tries < 500; tries++) { enc = O.encrypt(B.randomBytes(5), key); if (enc.c + key.N < top) break; }
    assert.ok(enc.c + key.N < top, 'could not find c with c + N < 256^k');
    for (const bad of [enc.c + key.N, key.N, top - 1n]) {
      const r = O.decrypt(B.i2osp(bad, k), key);
      assert.equal(r.ok, false); assert.equal(r.error, 'decryption error'); assert.equal(r.detail, 'range');
      assert.equal(r.message, 'Check failed: ciphertext value is not below N.');
    }
    const longer = new Uint8Array(k + 1); longer.set(enc.C, 1);   // same value, one leading 0x00
    for (const C of [longer, enc.C.subarray(1), new Uint8Array(0)]) {
      const r = O.decrypt(C, key);
      assert.equal(r.ok, false); assert.equal(r.error, 'decryption error'); assert.equal(r.detail, 'length');
      assert.equal(r.message, `Check failed: ciphertext is ${C.length} bytes; this key needs exactly ${k}.`);
    }
    assert.equal(O.decode(new Uint8Array(k + 1), k).ok, false);
    assert.ok(O.decrypt(enc.C, key).ok);
  });
}

test('T7 encode/decode with a fixed seed: deterministic, trace consistent, separator and lHash details', () => {
  const k = 128, seed = new Uint8Array(32).fill(7), M = S.utf8('hi');
  const a = O.encode(M, k, { seed }), b = O.encode(M, k, { seed });
  bytesEq(a.EM, b.EM);
  const t = a.trace;
  bytesEq(t.maskedDB, t.DB.map((x, i) => x ^ t.dbMask[i]));
  bytesEq(t.maskedSeed, t.seed.map((x, i) => x ^ t.seedMask[i]));
  bytesEq(a.EM.subarray(1, 33), t.maskedSeed); bytesEq(a.EM.subarray(33), t.maskedDB);
  bytesEq(t.DB, Buffer.concat([O.lHash(), Buffer.alloc(k - 2 - 66), Buffer.from([1]), M]));
  bytesEq(O.decode(a.EM, k).M, M);

  // Re-mask a chosen DB to reach each later check.
  const remask = (DB) => {
    const maskedDB = DB.map((x, i) => x ^ O.mgf1(seed, k - 33)[i]);
    const maskedSeed = seed.map((x, i) => x ^ O.mgf1(maskedDB, 32)[i]);
    return Uint8Array.from([0, ...maskedSeed, ...maskedDB]);
  };
  const noSep = t.DB.slice(); noSep[k - 33 - 3] = 0;                       // 0x01 -> 0x00: no separator
  assert.equal(O.decode(remask(noSep), k).detail, 'separator');
  const junkPS = t.DB.slice(); junkPS[40] = 9;                              // non-zero byte inside PS
  assert.equal(O.decode(remask(junkPS), k).detail, 'separator');
  const badHash = t.DB.slice(); badHash[5] ^= 1;
  assert.equal(O.decode(remask(badHash), k).detail, 'lHash');
  const allSep = t.DB.slice(); allSep.fill(0, 32); allSep[32] = 1;          // empty PS, M = zeros
  assert.equal(O.decode(remask(allSep), k).M.length, k - 33 - 33);
});

test('T7 k limits: k < 66 is too small; k = 66 carries only the empty message', () => {
  const r = O.encode(new Uint8Array(0), 65);
  assert.equal(r.ok, false); assert.equal(r.errors[0].code, 'k too small');
  assert.equal(O.encode(new Uint8Array(0), 65, { bitsN: 520 }).errors[0].message,
    'OAEP with SHA-256 needs N of at least 529 bits; this N has 520.');
  const ok = O.encode(new Uint8Array(0), 66);
  assert.ok(ok.ok); assert.equal(O.decode(ok.EM, 66).M.length, 0);
  assert.equal(O.encode(new Uint8Array(1), 66).errors[0].code, 'message too long');
  assert.equal(O.decode(new Uint8Array(65), 65).ok, false);
  // a 512-bit toy key (k = 64) is refused by encrypt and decrypt
  const p = (1n << 255n) - 19n, q = (1n << 256n) - 189n; // both prime
  const N = p * q, e = 65537n, d = B.modInv(e, (p - 1n) * (q - 1n));
  assert.ok(B.byteLength(N) < 66);
  assert.equal(O.encrypt(new Uint8Array(0), { N, e, d }).errors[0].code, 'k too small');
  const dr = O.decrypt(new Uint8Array(B.byteLength(N)), { N, e, d });
  assert.equal(dr.ok, false); assert.equal(dr.error, 'decryption error'); assert.equal(dr.detail, 'k');
});
