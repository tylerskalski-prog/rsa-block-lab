'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const RBL = require('./load');
const B = RBL.bigmath, T = RBL.text;

function key(p, q, e) {
  p = BigInt(p); q = BigInt(q); e = BigInt(e);
  const d = B.modInv(e, (p - 1n) * (q - 1n));
  assert.ok(d !== null);
  return { N: p * q, e, d };
}

test('T8 alphabetFor thresholds at N = 26, 27, 94, 95', () => {
  assert.equal(T.alphabetFor(2n), null);
  assert.equal(T.alphabetFor(26n), null);
  assert.equal(T.alphabetFor(27n).name, 'az27');
  assert.equal(T.alphabetFor(94n).name, 'az27');
  assert.equal(T.alphabetFor(95n).name, 'ascii95');
  assert.equal(T.alphabetFor(10n ** 30n).name, 'ascii95');
  const a = T.alphabetFor(95n);
  assert.equal(a.encode(' '), 0);
  assert.equal(a.encode('~'), 94);
  assert.equal(a.encode('\n'), null);
  assert.equal(a.encode('é'), null);
  const z = T.alphabetFor(27n);
  assert.equal(z.encode('a'), z.encode('A'));
  assert.equal(z.encode('1'), null);
  assert.equal(new Set(Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ ').map((c) => z.encode(c))).size, 27);
});

test('T8 alphabet encode/decode round trip for every printable ASCII char and A-Z', () => {
  const a = T.alphabetFor(95n);
  for (let c = 32; c <= 126; c++) {
    const ch = String.fromCharCode(c), v = a.encode(ch);
    assert.ok(v >= 0 && v < 95);
    assert.equal(a.decode(v), ch);
  }
  const z = T.alphabetFor(27n);
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ') assert.equal(z.decode(z.encode(ch)), ch);
});

test('T8 perChar round-trips every printable ASCII char and A-Z through RSA', () => {
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
  for (const [p, q, e] of [[11, 13, 7], [7, 17, 5], [61, 53, 17], [101, 103, 7]]) {
    const k = key(p, q, e);
    const r = T.perChar(ascii, k);
    assert.equal(r.alphabet.name, 'ascii95');
    assert.equal(r.rows.length, 95);
    assert.equal(r.dropped, 0);
    for (const row of r.rows) {
      assert.equal(row.back, row.m);
      assert.equal(row.c, B.modPow(row.m, k.e, k.N));
      assert.equal(row.fixed, row.c === row.m);
    }
  }
  const az = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const [p, q, e] of [[3, 11, 3], [5, 7, 5], [7, 11, 7]]) {
    const k = key(p, q, e);
    const r = T.perChar(az.toLowerCase(), k);
    assert.equal(r.alphabet.name, 'az27');
    assert.equal(r.rows.map((x) => x.ch).join(''), az);
    for (const row of r.rows) { assert.equal(row.back, row.m); assert.equal(r.alphabet.decode(row.back), row.ch); }
  }
});

test('T8 perChar drops characters, counts them and reports repeats', () => {
  const r = T.perChar('hello, wörld!', key(61, 53, 17));
  assert.equal(r.dropped, 1); // only the o with umlaut
  assert.equal(r.rows.length, 12);
  const l = r.repeats.find((x) => x.ch === 'l');
  assert.equal(l.count, 3);
  assert.equal(r.repeats[0].ch, 'l');
  const tiny = T.perChar('hi', key(3, 5, 3)); // N = 15 < 27
  assert.equal(tiny.alphabet, null);
});

test('T8 UTF-8 blocks round trip, including emoji (4-byte) at every block size', () => {
  const samples = ['', 'a', 'Hello, world', 'héllo wörld', '日本語のテキスト', 'x😀y', '😀😀😀', '👨‍👩‍👧‍👦 family', '\u0000\u0000abc', 'tab\tnl\n'];
  for (const s of samples) for (let k = 2; k <= 40; k++) {
    const blocks = T.toBlocks(s, k);
    for (const bl of blocks) assert.ok(bl.len >= 1 && bl.len <= k - 1);
    assert.equal(T.fromBlocks(blocks), s, `k=${k} s=${JSON.stringify(s)}`);
  }
  const bytes = new TextEncoder().encode('😀');
  assert.equal(bytes.length, 4);
  const bl = T.toBlocks('😀', 3); // 2 bytes per block, splits the character
  assert.equal(bl.length, 2);
  assert.equal(T.fromBlocks(bl), '😀');
});

test('T8 blocks starting with 0x00 keep their length', () => {
  const s = '\u0000\u0000\u0000A';
  const blocks = T.toBlocks(s, 5); // one block of 4 bytes: 00 00 00 41
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].len, 4);
  assert.equal(blocks[0].x, 0x41n);
  assert.equal(T.fromBlocks(blocks), s);
  const zeros = T.toBlocks('\u0000\u0000', 5);
  assert.equal(zeros[0].x, 0n);
  assert.equal(T.fromBlocks(zeros), '\u0000\u0000');
  // block value always below 256^(k-1)
  for (const bl of T.toBlocks('zzzzzzzzzzzz', 4)) assert.ok(bl.x < 256n ** 3n);
});

test('T8 toy padding: 1,000 draws per key decode correctly and x < N', () => {
  for (const [N, K] of [[10403n, 95n], [143n * 7n * 11n, 95n], [10403n, 27n], [2n * 95n, 95n], [95n * 1000003n, 95n], [(1n << 128n) + 51n, 95n]]) {
    const R = N / K;
    const rs = new Set();
    for (let i = 0; i < 1000; i++) {
      const m = BigInt(i % Number(K));
      const pad = T.toyPad(m, K, N);
      assert.equal(pad.ok, true);
      assert.equal(pad.R, R);
      assert.ok(pad.x < N, `x=${pad.x} N=${N}`);
      assert.ok(pad.r >= 0n && pad.r < R);
      assert.equal(pad.x, m + K * pad.r);
      assert.equal(T.toyUnpad(pad.x, K), m);
      assert.ok((1n << BigInt(pad.bitsLo)) <= R && R <= (1n << BigInt(pad.bitsHi)) && pad.bitsHi - pad.bitsLo <= 1); assert.equal(pad.exactPow2, (R & (R - 1n)) === 0n);
      rs.add(pad.r);
    }
    if (R > 20n) assert.ok(rs.size > 10, 'r should vary');
  }
});

test('T8 toy padding refuses R < 2', () => {
  const r = T.toyPad(5n, 95n, 143n); // R = 1
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].field, 'N');
  assert.equal(T.toyPad(5n, 95n, 189n).ok, false); // R = 1
  assert.equal(T.toyPad(5n, 95n, 190n).ok, true); // R = 2
});
