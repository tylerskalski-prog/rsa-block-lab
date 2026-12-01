/* RSA Block Lab - tests/t11-scene3d.test.js
 * T11  camera basis, iso axes, plan/elevation presets; painter order of FULL scenes (board, tiles, sliver, deck, both
 *      towers, d block) at 24 yaws x 4 pitches with 0 centroid fallbacks; a z-buffer rasteriser written here checks the
 *      painter order pixel by pixel on a deterministic subset.
 * T11c scene counts against the ledger for every step of every (p, q, e) with primes p < q < 100, both modes, with the
 *      independent expectations of tests/oracles/brute.js (sceneExpect).
 * Sampling (to stay under 60 s): the T11 order sweep takes every STRIDE-th phi-mode key (all of its steps, all 96
 * cameras) plus a few large hand-picked runs that reach the deck, not-to-scale and log-tower paths; the rasteriser
 * checks every 97th scene of that sweep. T11c is exhaustive. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const RBL = require('./load');
require('../js/ui/scene3d.js');
const S3 = RBL.scene3d;
const brute = require('./oracles/brute.js');

const STRIDE = 409;          // T11 key sampling stride over the 156,219 phi-mode keys
const RASTER_EVERY = 97;     // z-buffer check on every 97th (scene, camera) pair
const YAWS = Array.from({ length: 24 }, (_, i) => i * 15);
const PITCHES = [10, 35.264, 60, 90];
const PRIMES = brute.primesBelow(100);

function* allKeys(mode) {
  for (const p of PRIMES) for (const q of PRIMES) {
    if (p >= q) continue;
    const M = mode === 'phi' ? (p - 1) * (q - 1) : brute.lcmBySearch(p - 1, q - 1);
    for (let e = 2; e < M; e++) if (brute.gcdBinary(e, M) === 1) yield { p, q, e, M };
  }
}
const close = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9);

/* ---------------- T11: camera ---------------- */
test('T11 camera: (u, -v, delta) is orthonormal and right-handed (det +1) at many angles', () => {
  let n = 0;
  for (let yaw = -360; yaw <= 720; yaw += 7.5) for (let pitch = 0; pitch <= 90; pitch += 2.5) {
    const cam = S3.camera(yaw, pitch), B = S3.basis(cam);
    const v = [B.u, B.mv, B.d];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const d = v[i][0] * v[j][0] + v[i][1] * v[j][1] + v[i][2] * v[j][2];
      assert.ok(close(d, i === j ? 1 : 0, 1e-12), `dot ${i}${j} = ${d} at ${yaw},${pitch}`);
    }
    const [a, b, c] = v;
    const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    assert.ok(close(det, 1, 1e-12), `det ${det}`);
    // project() agrees with the basis, and w is the delta axis
    const P = [0.3, -1.7, 2.2], pr = S3.project(cam, ...P);
    assert.ok(close(pr[0], a[0] * P[0] + a[1] * P[1] + a[2] * P[2], 1e-12));
    assert.ok(close(-pr[1], b[0] * P[0] + b[1] * P[1] + b[2] * P[2], 1e-12));
    assert.ok(close(pr[2], c[0] * P[0] + c[1] * P[1] + c[2] * P[2], 1e-12));
    for (let i = 0; i < 3; i++) assert.ok(close(cam.w[i], c[i], 1e-15));
    n++;
  }
  assert.ok(n > 1000);
});

test('T11 camera: at the iso default the x, y, z axes project to equal lengths 120 degrees apart', () => {
  const D = S3.DEFAULT_CAMERA;
  assert.strictEqual(D.yaw, 45);
  assert.ok(close(D.pitch, Math.atan(1 / Math.SQRT2) * 180 / Math.PI, 1e-12));
  const cam = S3.camera(D.yaw, D.pitch);
  const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((p) => { const q = S3.project(cam, ...p); return [q[0], q[1]]; });
  const len = ax.map((a) => Math.hypot(a[0], a[1]));
  assert.ok(close(len[0], len[1]) && close(len[1], len[2]), `lengths ${len}`);
  assert.ok(close(len[0], Math.sqrt(2 / 3)));
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const c = (ax[i][0] * ax[j][0] + ax[i][1] * ax[j][1]) / (len[i] * len[j]);
    assert.ok(close(c, -0.5), `cos angle ${i}${j} = ${c}`);
  }
});

test('T11 camera: Top is a plan view, pitch 0 is an elevation, Front shows the long side', () => {
  const top = S3.PRESETS.top;
  assert.strictEqual(top.pitch, 90);
  const ct = S3.camera(top.yaw, top.pitch);
  for (const p of [[1, 2, 0], [1, 2, 5], [-3, 0.5, -2]]) {
    const a = S3.project(ct, p[0], p[1], 0), b = S3.project(ct, p[0], p[1], p[2]);
    assert.ok(close(a[0], b[0], 1e-12) && close(a[1], b[1], 1e-12), 'plan view ignores z');
  }
  // plan: the projection is a rotation of the x-y plane (distances preserved)
  const p1 = S3.project(ct, 0, 0, 0), p2 = S3.project(ct, 3, 4, 0);
  assert.ok(close(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 5, 1e-12));
  assert.ok(close(ct.w[2], 1, 1e-12));
  // elevation (theta = 0): v = -z, and u ignores the depth direction w
  for (const yaw of [0, 30, 45, 90, 200]) {
    const ce = S3.camera(yaw, 0);
    const q = S3.project(ce, 0.7, -1.1, 2.5);
    assert.ok(close(q[1], -2.5, 1e-12));
    const q2 = S3.project(ce, 0.7 + ce.w[0], -1.1 + ce.w[1], 2.5 + ce.w[2]);
    assert.ok(close(q[0], q2[0], 1e-12) && close(q[1], q2[1], 1e-12));
  }
  const f = S3.PRESETS.front;
  assert.strictEqual(f.pitch, 10);
  const cf = S3.camera(f.yaw, f.pitch);
  const u0 = S3.project(cf, 0, 0, 0)[0], u1 = S3.project(cf, 0, 1, 0)[0];
  assert.ok(close(u1 - u0, 1, 1e-12), 'front: the board length (y) runs left to right at full length');
  const vis = S3.visibleFaces({ x0: 0, x1: 1, y0: 0, y1: 5, z0: 0, z1: 1 }, cf).map((x) => x.name).sort();
  assert.deepStrictEqual(vis, ['+x', '+z']);
  // clamping
  assert.deepStrictEqual(S3.clampCamera({ yaw: -15, pitch: 2, zoom: 9 }), { yaw: 345, pitch: 10, zoom: 4 });
  assert.deepStrictEqual(S3.clampCamera({ yaw: 400, pitch: 95, zoom: 0.1 }), { yaw: 40, pitch: 90, zoom: 0.5 });
});

/* ---------------- T11: painter order vs z-buffer ---------------- */
/** Rasterise visible faces of boxes (already in painter order) and with a depth buffer; count pixels where the
 *  painter's surface is farther than the nearest surface. */
function rasterCheck(boxes, orderIdx, cam, N) {
  const faces = [];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const bi of orderIdx) {
    for (const f of S3.visibleFaces(boxes[bi], cam)) {
      const P = f.pts.map((p) => S3.project(cam, p[0], p[1], p[2]));
      // plane delta = a u + b v + c from three corners
      const [A, B, C] = P;
      const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      if (Math.abs(det) < 1e-12) continue;            // edge-on face, zero area
      const a = ((B[2] - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (B[1] - A[1])) / det;
      const b = ((B[0] - A[0]) * (C[2] - A[2]) - (C[0] - A[0]) * (B[2] - A[2])) / det;
      const c = A[2] - a * A[0] - b * A[1];
      faces.push({ P, a, b, c });
      for (const p of P) { u0 = Math.min(u0, p[0]); u1 = Math.max(u1, p[0]); v0 = Math.min(v0, p[1]); v1 = Math.max(v1, p[1]); }
    }
  }
  const s = N / Math.max(u1 - u0, v1 - v0);
  const paint = new Float64Array(N * N).fill(-Infinity), zbuf = new Float64Array(N * N).fill(-Infinity);
  for (const f of faces) {
    const pts = f.P.map((p) => [(p[0] - u0) * s, (p[1] - v0) * s]);
    let sign = 0;
    for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], c = pts[(i + 2) % 4]; const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (cr) { sign = Math.sign(cr); break; } }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(N - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(N - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      let inside = true;
      for (let i = 0; i < 4 && inside; i++) {
        const a = pts[i], b = pts[(i + 1) % 4];
        if (sign * ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) <= 1e-9) inside = false;
      }
      if (!inside) continue;
      const d = f.a * (px / s + u0) + f.b * (py / s + v0) + f.c;
      const k = y * N + x;
      paint[k] = d;                         // painter: last face drawn wins
      if (d > zbuf[k]) zbuf[k] = d;         // z-buffer: nearest wins
    }
  }
  let bad = 0, covered = 0;
  for (let k = 0; k < N * N; k++) {
    if (zbuf[k] === -Infinity) continue;
    covered++;
    if (paint[k] < zbuf[k] - 1e-7) bad++;
  }
  return { bad, covered };
}

function bigExtras() {
  // Hand-picked runs (not from p, q < 100) that reach decks, not-to-scale boards and log10 towers.
  const out = [];
  const add = (M, e) => { if (RBL.bigmath.gcd(M, e) === 1n) out.push({ M, e, tr: RBL.machine.run(M, e) }); };
  add(10n ** 30n, 7n);
  add(10n ** 30n, 3n * 10n ** 29n + 7n);
  add(8448n, 5n);
  add(2n ** 64n - 59n - 1n, 65537n);
  add(1000003n * 999983n - 1n, 65537n);
  return out;
}

test('T11 painter order: FULL scenes at 24 yaws x 4 pitches, 0 centroid fallbacks; z-buffer agrees on a subset', () => {
  let keys = 0, scenes = 0, orders = 0, fallbacks = 0, undecided = 0, rasters = 0, mismatched = 0, maxBoxes = 0, kinds = new Set();
  let counter = 0;
  const check = (tr, mode) => {
    for (let i = 0; i < tr.K; i++) {
      const sc = S3.sceneForStep(tr, i, { mode });
      scenes++;
      maxBoxes = Math.max(maxBoxes, sc.boxes.length);
      assert.ok(sc.boxes.length <= S3.BOX_BUDGET, `box budget ${sc.boxes.length}`);
      for (const b of sc.boxes) kinds.add(b.kind + (b.partial ? '-partial' : ''));
      for (const yaw of YAWS) for (const pitch of PITCHES) {
        const cam = S3.camera(yaw, pitch);
        const o = S3.order(sc.boxes, cam);
        orders++; fallbacks += o.fallbacks; undecided += o.undecided;
        assert.strictEqual(o.order.length, sc.boxes.length);
        if (counter++ % RASTER_EVERY === 0) {
          const r = rasterCheck(sc.boxes, o.order, cam, 160);
          rasters++; mismatched += r.bad;
          assert.ok(r.covered > 0);
        }
      }
    }
  };
  let idx = 0;
  for (const k of allKeys('phi')) {
    if (idx++ % STRIDE) continue;
    keys++;
    check(RBL.machine.run(BigInt(k.M), BigInt(k.e)), 'phi');
  }
  for (const x of bigExtras()) { keys++; check(x.tr, 'phi'); }
  for (const kind of ['board', 'tile', 'deck', 'sliver', 'cube', 'cube-partial', 'column', 'gold']) assert.ok(kinds.has(kind), `kind ${kind} exercised`);
  console.log(`# T11 order: ${keys} keys (every ${STRIDE}th phi key + ${bigExtras().length} large runs), ${scenes} scenes, ` +
    `${orders} orderings, max ${maxBoxes} boxes, ${fallbacks} centroid fallbacks, ${undecided} undecided overlapping pairs; ` +
    `z-buffer on ${rasters} scenes (160x160): ${mismatched} mismatched pixels`);
  assert.strictEqual(fallbacks, 0, 'centroid fallbacks');
  assert.strictEqual(mismatched, 0, 'painter vs z-buffer pixel mismatches');
});

test('T11 shading and visible faces', () => {
  const cam = S3.camera(45, S3.ISO_PITCH);
  const names = S3.visibleFaces({ x0: 0, x1: 1, y0: 0, y1: 1, z0: 0, z1: 1 }, cam).map((f) => f.name).sort();
  assert.deepStrictEqual(names, ['+x', '+y', '+z']);
  for (const f of S3.FACES) {
    const k = S3.shadeFactor(f.n);
    assert.ok(k >= 0.55 - 1e-12 && k <= 1 + 1e-12);
  }
  assert.ok(close(S3.shadeFactor(S3.LIGHT), 1));
  const dark = S3.shade([100, 50, 0], [0, 0, -1]);
  assert.ok(close(dark[0], 55) && close(dark[1], 27.5) && dark[2] === 0, 'unlit face = 0.55 x base');
});

/* ---------------- T11c: scene counts vs the ledger ---------------- */
test('T11c scene counts match the machine trace and brute.sceneExpect for every step, p < q < 100, both modes', () => {
  let keys = 0, steps = 0;
  for (const mode of ['phi', 'lambda']) {
    for (const k of allKeys(mode)) {
      keys++;
      const tr = RBL.machine.run(BigInt(k.M), BigInt(k.e));
      const ex = brute.sceneExpect(k.M, k.e);
      assert.strictEqual(ex.length, tr.K);
      for (let i = 0; i < tr.K; i++) {
        const st = tr.steps[i], x = ex[i];
        steps++;
        const b = S3.boxesForStep(tr, i), t = S3.towersForStep(tr, i, { mode });
        const where = `${mode} M=${k.M} e=${k.e} step ${i + 1}`;
        // board as in the ledger and the oracle
        if (Number(st.W) !== x.board[0] || Number(st.H) !== x.board[1] || Number(st.q) !== x.squares || Number(st.r) !== x.sliver) assert.fail(`ledger vs oracle ${where}`);
        const tiles = b.boxes.filter((y) => y.kind === 'tile').length;
        const decks = b.boxes.filter((y) => y.kind === 'deck');
        if (x.squares <= 12) {
          if (tiles !== x.squares || decks.length !== 0) assert.fail(`tiles ${where}`);
        } else if (tiles !== 3 || decks.length !== 1 || decks[0].count !== BigInt(x.squares - 3) ||
          decks[0].label !== `+ ${x.squares - 3} more`) assert.fail(`deck ${where}`);
        const sl = b.boxes.filter((y) => y.kind === 'sliver');
        if (sl.length !== 1 || sl[0].units !== BigInt(x.sliver)) assert.fail(`sliver ${where}`);
        if (b.trueScale && !close((sl[0].y1 - sl[0].y0) * x.board[1], x.sliver, 1e-9)) assert.fail(`sliver width to scale ${where}`);
        if (b.trueScale && !close(b.length * x.board[1], x.board[0], 1e-9)) assert.fail(`board length to scale ${where}`);
        if (x.finalSliver !== (i === tr.K - 1) || (x.finalSliver && sl[0].color !== '--cut')) assert.fail(`final sliver ${where}`);
        // towers
        const sum = (f) => t.boxes.filter(f).reduce((a, y) => a + y.units, 0n);
        if (sum((y) => y.tower === 'A') !== BigInt(x.towerA)) assert.fail(`tower A ${where}`);
        if (sum((y) => y.seg === 'grey') !== BigInt(x.grey)) assert.fail(`grey ${where}`);
        if (sum((y) => y.seg === 'green') !== BigInt(x.green)) assert.fail(`green ${where}`);
        if (BigInt(x.grey + x.green) !== st.B || BigInt(x.towerA) !== st.A) assert.fail(`B split ${where}`);
        const cubesA = t.boxes.filter((y) => y.tower === 'A').length, cubesB = t.boxes.filter((y) => y.tower === 'B' && y.seg !== 'd').length;
        if (cubesA > 24 || cubesB > 24) assert.fail(`cube budget ${where}`);
        if (t.mode === 'unit' && (cubesA !== x.towerA || cubesB !== x.towerB)) assert.fail(`one cube per unit ${where}`);
        const gold = t.boxes.filter((y) => y.kind === 'gold').length;
        if (gold !== (x.gold ? 1 : 0)) assert.fail(`gold ${where}`);
        if (x.gold) {
          const want = tr.K % 2 === 0 ? 'd = B' : (mode === 'phi' ? 'd = φ − B' : 'd = λ − B');
          if (t.dText !== want) assert.fail(`d label ${where}`);
        }
      }
    }
  }
  console.log(`# T11c: ${keys} keys, ${steps} steps checked (exhaustive)`);
  assert.ok(keys > 200000);
});
