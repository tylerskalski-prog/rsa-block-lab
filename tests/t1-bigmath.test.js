'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bigmath: B } = require('./load');

test('T1 modPow equals repeated multiplication for every b, x < 64, n < 256 (exhaustive)', () => {
  let checks = 0;
  for (let n = 1n; n < 256n; n++) for (let b = 0n; b < 64n; b++) {
    let acc = 1n % n;
    for (let x = 0n; x < 64n; x++) {
      assert.equal(B.modPow(b, x, n), acc, `b=${b} x=${x} n=${n}`);
      acc = acc * b % n; checks++;
    }
  }
  assert.equal(checks, 255 * 64 * 64);
});

test('T1 egcd identity a*x + b*y = g for 10^5 random pairs up to 4096 bits', () => {
  for (let i = 0; i < 100000; i++) {
    const bits = 1 + (i % 4096);
    const a = B.randomBits(bits), b = B.randomBits(1 + ((i * 7919) % 4096));
    const { g, x, y } = B.egcd(a, b);
    assert.equal(a * x + b * y, g);
    assert.equal(g, B.gcd(a, b));
  }
});

test('T1 modInv: inverse exists iff gcd = 1, for every a < n <= 300', () => {
  for (let n = 2n; n <= 300n; n++) for (let a = 0n; a < n; a++) {
    const inv = B.modInv(a, n);
    if (B.gcd(a, n) === 1n) assert.equal(a * inv % n, 1n % n);
    else assert.equal(inv, null);
  }
});

test('T1 I2OSP/OS2IP round-trip for every length 0-600 bytes, and integer too large', () => {
  for (let len = 0; len <= 600; len++) {
    const x = len === 0 ? 0n : B.randomBits(8 * len);
    const bytes = B.i2osp(x, len);
    assert.equal(bytes.length, len);
    assert.equal(B.os2ip(bytes), x);
    if (len > 0) assert.throws(() => B.i2osp(1n << BigInt(8 * len), len), /integer too large/);
  }
  assert.deepEqual([...B.i2osp(1n, 4)], [0, 0, 0, 1]);
});

test('T1 randomBelow(n) never returns >= n over 10^6 draws, and hits every value for small n', () => {
  const n = 1000n;
  for (let i = 0; i < 1000000; i++) { const r = B.randomBelow(n); assert.ok(r >= 0n && r < n); }
  const seen = new Set(); for (let i = 0; i < 20000; i++) seen.add(B.randomBelow(7n)); assert.equal(seen.size, 7);
});

test('T1 mod is a non-negative residue (JS % truncates)', () => {
  assert.equal(-7n % 5n, -2n);
  assert.equal(B.mod(-7n, 5n), 3n);
  assert.equal(B.mod(12n * (70n - 77n), 97n), 13n);
});

test('T1 bit/byte/digit helpers and parseUInt', () => {
  assert.equal(B.bitLength(0n), 0); assert.equal(B.bitLength(255n), 8); assert.equal(B.bitLength(256n), 9);
  assert.equal(B.byteLength(256n), 2); assert.equal(B.popcount(65537n), 2); assert.equal(B.digits(1234n), 4);
  assert.equal(B.parseUInt(' 12_345 '), 12345n); assert.equal(B.parseUInt('1 000'), 1000n);
  for (const bad of ['', '-1', '1.5', '1e3', 'abc', '1__2', ' _1']) assert.equal(B.parseUInt(bad), null, bad);
});

test('T1 shorten follows the UI rule', () => {
  assert.equal(B.shorten(123456789012345678901234n), '123456789012345678901234');
  const s = B.shorten(10n ** 616n + 7n);
  assert.match(s, /^1000000000…0000000007 \(617 digits\)$/);
});

test('T1 ratio and ratioText are exact (no floating point)', () => {
  assert.deepEqual(B.ratio(40, 15), { num: 8n, den: 3n });
  assert.deepEqual(B.ratio(-6n, -4n), { num: 3n, den: 2n });
  assert.equal(B.ratioText(8n, 3n, 4), '2.6667');
  assert.equal(B.ratioText(1n, 8n, 2), '0.13');            // 0.125 rounds half away from zero
  assert.equal(B.ratioText(-1n, 8n, 2), '-0.13');
  assert.equal(B.ratioText(4223n, 8448n, 5), '0.49988');
  assert.equal(B.ratioText(2n, 3n, 0), '1');
  // agrees with exact long division for 10,000 random fractions
  for (let i = 0; i < 10000; i++) {
    const n = B.randomBelow(10n ** 12n), d = 1n + B.randomBelow(10n ** 9n);
    const scaled = n * 10000n, q = scaled / d, rem = scaled % d;
    const expect = 2n * rem >= d ? q + 1n : q;
    const s = B.ratioText(n, d, 4);
    assert.equal(BigInt(s.replace('.', '')), expect);
  }
});
