'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const nodeCrypto = require('node:crypto');
const { sha256: S, bigmath: B } = require('./load');

const nodeHex = (bytes) => nodeCrypto.createHash('sha256').update(bytes).digest('hex');

// Plan "SHA-256 vectors (T6)". Each is also checked against node:crypto, so a copying mistake fails.
const VECTORS = [
  ['"" (empty)', '', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
  ['"abc"', 'abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
  ['448-bit message', 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ['1,000,000 x "a"', 'a'.repeat(1000000), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0']
];

test('T6 the 4 plan vectors match the hard-coded hex and node:crypto', () => {
  for (const [name, str, want] of VECTORS) {
    const bytes = S.utf8(str);
    assert.equal(nodeHex(bytes), want, `node:crypto disagrees with the plan for ${name}`);
    const got = S.sha256(bytes);
    assert.ok(got instanceof Uint8Array); assert.equal(got.length, 32);
    assert.equal(S.hex(got), want, name);
  }
});

test('T6 5,000 random inputs of length 0-300 bytes match createHash("sha256")', () => {
  const seenLens = new Set();
  for (let i = 0; i < 5000; i++) {
    const len = i <= 300 ? i : Number(B.randomBelow(301n)); // every length at least once, then random
    seenLens.add(len);
    const bytes = B.randomBytes(len);
    assert.equal(S.hex(S.sha256(bytes)), nodeHex(bytes), `len=${len}`);
  }
  assert.equal(seenLens.size, 301);
});

test('T6 padding boundaries (lengths 0-200) and input is not modified', () => {
  for (let len = 0; len <= 200; len++) {
    const bytes = new Uint8Array(len).fill(0xff);
    const copy = bytes.slice();
    assert.equal(S.hex(S.sha256(bytes)), nodeHex(bytes), `len=${len}`);
    assert.deepEqual(bytes, copy);
  }
});

test('T6 utf8 and hex helpers', () => {
  assert.deepEqual([...S.utf8('é😀')], [...Buffer.from('é😀', 'utf8')]);
  assert.equal(S.hex(new Uint8Array([0, 1, 15, 16, 255])), '00010f10ff');
  assert.equal(S.hex(new Uint8Array(0)), '');
  assert.throws(() => S.sha256('abc'), TypeError);
});
