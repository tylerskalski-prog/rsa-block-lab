/* RSA Block Lab - js/ui/scene3d.js
 * The 3D block-machine scene (plan: "3D scene and renderer").
 * PURE PART (no DOM): the orthographic camera, projection, the scene model for one machine step (board, tiles, deck,
 * sliver, Slot A and Slot B towers, d block), the 2D overlap test, the overlap-only painter order, visible faces and
 * shading. Exported as RBL.scene3d and, under Node, as module.exports.
 * RENDERER PART (browser only): RBL.scene3d.render(svg, scene, camera, opts) draws a scene into an <svg> through
 * RBL.svg; colours come from the CSS custom properties.
 *
 * Camera (angles in degrees, psi = yaw, theta = pitch):
 *   u = -x cos psi + y sin psi
 *   v = (x sin psi + y cos psi) sin theta - z cos theta        (v points down on screen)
 *   delta = (x sin psi + y cos psi) cos theta + z sin theta    (larger = nearer)
 *   w = (sin psi cos theta, cos psi cos theta, sin theta)      (towards the viewer)
 * World layout (board units, H = 1): the board's length W/H runs along +y, its depth H along x, up is +z.
 * Pixel coordinates are floats; every count shown comes from the machine trace (BigInt). */
(function (root) {
  'use strict';

  const DEG = Math.PI / 180;
  const ISO_PITCH = Math.atan(1 / Math.SQRT2) / DEG;          // 35.2643896...
  const LIMITS = { pitchMin: 10, pitchMax: 90, zoomMin: 0.5, zoomMax: 4 };
  const DEFAULT_CAMERA = { yaw: 45, pitch: ISO_PITCH, zoom: 1 };
  const PRESETS = {
    iso: { yaw: 45, pitch: ISO_PITCH },
    top: { yaw: 90, pitch: 90 },
    front: { yaw: 90, pitch: 10 },
    reset: { yaw: 45, pitch: ISO_PITCH, zoom: 1 },
  };
  const BOX_BUDGET = 63;
  const MAX_TILES = 12;
  const UNIT_CUBES_MAX = 24n;
  const LOG_ABOVE = 1000000n;
  const LIGHT = norm([-0.35, 0.55, 1.0]);                    // fixed world light (towards the light)
  const SEP_EPS = 1e-9;                                      // plan / layer separation tolerance (world units)
  const OVERLAP_EPS = 1e-7;                                  // projected overlap must exceed this (world units)

  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  /* ---------------- camera ---------------- */
  function clampCamera(c) {
    const o = Object.assign({}, DEFAULT_CAMERA, c || {});
    let yaw = Number(o.yaw); if (!isFinite(yaw)) yaw = DEFAULT_CAMERA.yaw;
    yaw = ((yaw % 360) + 360) % 360;
    let pitch = Number(o.pitch); if (!isFinite(pitch)) pitch = DEFAULT_CAMERA.pitch;
    pitch = Math.min(LIMITS.pitchMax, Math.max(LIMITS.pitchMin, pitch));
    let zoom = Number(o.zoom); if (!isFinite(zoom)) zoom = 1;
    zoom = Math.min(LIMITS.zoomMax, Math.max(LIMITS.zoomMin, zoom));
    return { yaw, pitch, zoom };
  }
  function camera(yaw, pitch) {
    const p = yaw * DEG, t = pitch * DEG;
    const cp = Math.cos(p), sp = Math.sin(p), ct = Math.cos(t), st = Math.sin(t);
    return { yaw, pitch, cp, sp, ct, st, w: [sp * ct, cp * ct, st] };
  }
  /** The orthonormal basis (u, -v, delta) as world vectors. */
  function basis(cam) {
    const { cp, sp, ct, st } = cam;
    return { u: [-cp, sp, 0], mv: [-sp * st, -cp * st, ct], d: [sp * ct, cp * ct, st] };
  }
  /** [u, v, delta] of a world point. */
  function project(cam, x, y, z) {
    const h = x * cam.sp + y * cam.cp;
    return [-x * cam.cp + y * cam.sp, h * cam.st - z * cam.ct, h * cam.ct + z * cam.st];
  }

  /* ---------------- exact-to-pixel helpers ---------------- */
  function bitLen(n) { return n === 0n ? 0 : n.toString(16).length * 4; }
  /** a / b as a float, for geometry only (BigInt a >= 0, b > 0). */
  function ratioF(a, b) {
    const sh = Math.max(0, Math.max(bitLen(a), bitLen(b)) - 900);
    const s = BigInt(sh);
    return Number(a >> s) / Number(b >> s);
  }
  /** log10 of a positive BigInt, for geometry only. */
  function log10Big(n) {
    const s = n.toString();
    if (s.length <= 15) return Math.log10(Number(n));
    return (s.length - 15) + Math.log10(Number(s.slice(0, 15)));
  }
  /** Compact exact text for a label: the digits, or "1234…5678 (617 digits)". */
  function fmt(n) {
    const s = n.toString();
    return s.length <= 9 ? s : `${s.slice(0, 4)}…${s.slice(-4)} (${s.length} digits)`;
  }
  const ceilDiv = (a, b) => (a + b - 1n) / b;

  /* ---------------- scene model ---------------- */
  function box(o) { return Object.assign({ x0: 0, x1: 1, y0: 0, y1: 1, z0: 0, z1: 1, opacity: 1 }, o); }

  /** Board, tiles (or 3 tiles + deck), sliver, and the callouts that belong to them, for 0-based step index idx. */
  function boxesForStep(trace, idx) {
    const st = trace.steps[idx];
    const K = trace.K, k = st.k, last = idx === K - 1;
    const { W, H, q, r } = st;
    const trueScale = W <= 40n * H && 20n * r >= H;
    const deck = q > BigInt(MAX_TILES);
    const nT = deck ? 3 : Number(q);
    const rRatio = ratioF(r, H);
    const rw = trueScale ? rRatio : Math.max(rRatio, 0.15);
    const Ld = deck ? (trueScale ? Number(q - 3n) : 1.6) : 0;
    const S = nT + Ld, L = S + rw;
    const tileTok = `--tile-${((k - 1) % 5) + 1}`;
    const nextTok = `--tile-${(k % 5) + 1}`;
    const boxes = [];
    boxes.push(box({ kind: 'board', group: 'board', x0: 0, x1: 1, y0: 0, y1: L, z0: 0, z1: 0.12,
      color: '--wood-top', side: '--wood-side', edge: '--wood-edge' }));
    const tileLabel = `${fmt(H)} × ${fmt(H)}`;
    for (let i = 0; i < nT; i++) {
      boxes.push(box({ kind: 'tile', group: 'board', x0: 0.02, x1: 0.98, y0: i + 0.02, y1: i + 0.98, z0: 0.12, z1: 0.22,
        color: tileTok, label: tileLabel, grooves: H <= 24n ? Number(H) : 0, index: i }));
    }
    if (deck) {
      boxes.push(box({ kind: 'deck', group: 'board', x0: 0.02, x1: 0.98, y0: nT + 0.02, y1: S - 0.02, z0: 0.12, z1: 0.22,
        color: tileTok, count: q - 3n, label: `+ ${fmt(q - 3n)} more` }));
    }
    boxes.push(box({ kind: 'sliver', group: 'board', x0: 0.02, x1: 0.98, y0: S, y1: L, z0: 0.12, z1: 0.22,
      color: last ? '--cut' : nextTok, units: r, label: `${fmt(r)} × ${fmt(H)}` }));
    const callouts = [{ kind: 'board', lines: [`${fmt(W)} × ${fmt(H)} board`], at: [2.1, L / 2, 0], atNeg: [-1.1, L / 2, 0] }];
    if (last) callouts.push({ kind: 'gcd', lines: ['gcd = 1'], at: [0.5, S + rw / 2, 0.95], strong: true });
    return { boxes, callouts, trueScale, deck, tiles: nT, sliverWidth: rw, length: L, S, rw, tileTok, nextTok };
  }

  /** Slot A and Slot B towers (and the gold d block on the last step) for 0-based step idx. */
  function towersForStep(trace, idx, opts) {
    const o = opts || {};
    const st = trace.steps[idx];
    const last = idx === trace.K - 1;
    const { A, B, Aold, Bold, q } = st;
    const green = q * Bold;
    // Each tower is two cube columns wide (cubes fill a layer left to right, then the next layer up).
    const c = 0.42, gap = 0.05, x0 = 0.29;
    const fA = { x0, x1: x0 + c, y0: -2.3, y1: -2.3 + 2 * c + gap };
    const fB = { x0, x1: x0 + c, y0: -1.15, y1: -1.15 + 2 * c + gap };
    const boxes = [];
    let mode, n = 1n, upd = 0, topA = 0, topB = 0;
    if (B <= UNIT_CUBES_MAX || B <= LOG_ABOVE) {
      mode = B <= UNIT_CUBES_MAX ? 'unit' : 'scaled';
      if (mode === 'scaled') {
        const nice = [1n, 2n, 5n];
        for (let p = 1n, i = 0; ; i++) {
          n = nice[i % 3] * p; if (i % 3 === 2) p *= 10n;
          if (ceilDiv(A, n) <= 24n && ceilDiv(Aold, n) + ceilDiv(green, n) <= 24n) break;
        }
      }
      // slot = running cube position in the tower; layer = slot >> 1, column = slot & 1
      const cube = (f, slot, h, o) => {
        const y0 = f.y0 + (slot & 1) * (c + gap), z0 = (slot >> 1) * (c + gap);
        boxes.push(box(Object.assign({ kind: 'cube', x0: f.x0, x1: f.x1, y0, y1: y0 + c, z0, z1: z0 + h }, o)));
        return z0 + h;
      };
      const stack = (f, v, tower, seg, color, slot, top) => {
        const full = Number(v / n), rem = v % n;
        const o = { group: 'tower' + tower, tower, seg, color };
        for (let i = 0; i < full; i++) top = Math.max(top, cube(f, slot++, c, Object.assign({ units: n }, o)));
        if (rem > 0n) top = Math.max(top, cube(f, slot++, c * ratioF(rem, n), Object.assign({ units: rem, partial: true }, o)));
        return { slot, top };
      };
      topA = stack(fA, A, 'A', 'A', '--tower-new', 0, 0).top;
      const g1 = stack(fB, Aold, 'B', 'grey', '--tower-old', 0, 0);
      topB = stack(fB, green, 'B', 'green', '--tower-new', g1.slot, g1.top).top;
      topA = Math.max(topA, 0); topB = Math.max(topB, 0);
    } else {
      mode = 'log';
      const lb = log10Big(B);
      upd = Math.min(0.6, 9 / Math.max(1, lb));
      const hA = Math.max(0.12, log10Big(A) * upd), hB = Math.max(0.12, lb * upd);
      boxes.push(box(Object.assign({ kind: 'column', group: 'towerA', tower: 'A', seg: 'A', color: '--tower-new', units: A, z0: 0, z1: hA,
        ticks: { upd, decades: Math.floor(log10Big(A)) } }, fA)));
      let hg = 0;
      if (Aold > 0n) {
        hg = Math.max(0.02, hB * ratioF(Aold, B));
        boxes.push(box(Object.assign({ kind: 'column', group: 'towerB', tower: 'B', seg: 'grey', color: '--tower-old', units: Aold, z0: 0, z1: hg }, fB)));
      }
      boxes.push(box(Object.assign({ kind: 'column', group: 'towerB', tower: 'B', seg: 'green', color: '--tower-new', units: green, z0: hg, z1: Math.max(hB, hg + 0.02),
        ticks: { upd, decades: Math.floor(lb) } }, fB)));
      topA = hA; topB = Math.max(hB, hg + 0.02);
    }
    const callouts = [];
    const cA = (fA.y0 + fA.y1) / 2, cB = (fB.y0 + fB.y1) / 2;
    callouts.push({ kind: 'towerA', lines: [`A = ${fmt(A)}`], at: [0.5, cA, topA + 0.5] });
    let goldTop = topB;
    if (last) {
      const z0 = topB + gap * 2;
      goldTop = z0 + 0.3;
      boxes.push(box(Object.assign({ kind: 'gold', group: 'towerB', tower: 'B', seg: 'd', color: '--gold', z0, z1: goldTop }, fB)));
    }
    const dText = (trace.K % 2 === 0) ? 'd = B' : (o.mode === 'lambda' ? 'd = λ − B' : 'd = φ − B');
    callouts.push({ kind: 'towerB', lines: last ? [`B = ${fmt(B)}`, dText] : [`B = ${fmt(B)}`], at: [0.5, cB, goldTop + 0.5], strong: last });
    let scaleText;
    if (mode === 'unit') scaleText = '1 cube = 1 unit';
    else if (mode === 'scaled') scaleText = `1 cube = ${n} units`;
    else scaleText = 'Towers: log₁₀ scale, ticks at powers of 10';
    return { boxes, callouts, mode, n, upd, scaleText, dText, last, green };
  }

  /** The full main scene for 0-based step idx: board part + towers. opts: { mode, board, towers }. */
  function sceneForStep(trace, idx, opts) {
    const o = Object.assign({ board: true, towers: true }, opts || {});
    const b = o.board ? boxesForStep(trace, idx) : null;
    const t = o.towers ? towersForStep(trace, idx, o) : null;
    const boxes = [].concat(b ? b.boxes : [], t ? t.boxes : []);
    boxes.forEach((bx, i) => { bx.id = i; });
    const badges = [];
    if (b && !b.trueScale) badges.push('Not to scale');
    if (t) badges.push(t.scaleText);
    return { idx, k: trace.steps[idx].k, boxes, callouts: [].concat(b ? b.callouts : [], t ? t.callouts : []), badges, board: b, towers: t };
  }

  /* ---------------- geometry: faces, hulls, overlap, order ---------------- */
  const FACES = [
    { name: '+x', n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
    { name: '-x', n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { name: '+y', n: [0, 1, 0], c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
    { name: '-y', n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    { name: '+z', n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { name: '-z', n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
  ];
  function corner(b, c) { return [c[0] ? b.x1 : b.x0, c[1] ? b.y1 : b.y0, c[2] ? b.z1 : b.z0]; }
  function corners(b) {
    const out = [];
    for (let i = 0; i < 8; i++) out.push([i & 1 ? b.x1 : b.x0, i & 2 ? b.y1 : b.y0, i & 4 ? b.z1 : b.z0]);
    return out;
  }
  /** Faces whose outward normal n has n·w > 0 (beyond 1e-9, so float noise such as cos 90° is not a face), with world corners. */
  function visibleFaces(b, cam) {
    const out = [];
    for (const f of FACES) if (dot(f.n, cam.w) > 1e-9) out.push({ name: f.name, n: f.n, pts: f.c.map((c) => corner(b, c)) });
    return out;
  }
  /** Fill multiplier 0.55 + 0.45·max(0, n·l); shade(rgb, n) returns the shaded [r, g, b]. */
  function shadeFactor(n, l) { return 0.55 + 0.45 * Math.max(0, dot(n, l || LIGHT)); }
  function shade(rgb, n, l) { const f = shadeFactor(n, l); return [rgb[0] * f, rgb[1] * f, rgb[2] * f]; }

  /** Convex hull (monotone chain) of 2D points; counter-clockwise, no duplicates. */
  function hull(points) {
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    lo.pop(); up.pop();
    return lo.concat(up);
  }
  /** 2D separating-axis test: true when the convex polygons overlap by more than eps. */
  function overlap(h1, h2, eps) {
    const e = eps === undefined ? OVERLAP_EPS : eps;
    for (const h of [h1, h2]) {
      for (let i = 0; i < h.length; i++) {
        const a = h[i], b = h[(i + 1) % h.length];
        let nx = b[1] - a[1], ny = a[0] - b[0];
        const len = Math.hypot(nx, ny); if (len === 0) continue;
        nx /= len; ny /= len;
        let min1 = Infinity, max1 = -Infinity, min2 = Infinity, max2 = -Infinity;
        for (const p of h1) { const d = p[0] * nx + p[1] * ny; if (d < min1) min1 = d; if (d > max1) max1 = d; }
        for (const p of h2) { const d = p[0] * nx + p[1] * ny; if (d < min2) min2 = d; if (d > max2) max2 = d; }
        if (max1 <= min2 + e || max2 <= min1 + e) return false;
      }
    }
    return true;
  }
  /** Projected data per box: hull in (u, v), screen bbox and centroid depth. */
  function projectBox(b, cam) {
    const pts = corners(b).map((c) => project(cam, c[0], c[1], c[2]));
    const h = hull(pts.map((p) => [p[0], p[1]]));
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of h) { if (p[0] < u0) u0 = p[0]; if (p[0] > u1) u1 = p[0]; if (p[1] < v0) v0 = p[1]; if (p[1] > v1) v1 = p[1]; }
    const cd = project(cam, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2)[2];
    return { hull: h, u0, u1, v0, v1, depth: cd };
  }
  /** -1: a is drawn before b; 1: b before a; 0: no rule applies. Plan separation (x, then y) first; the layer (z)
   *  rule only when the x-y footprints overlap. */
  function decide(a, b, w) {
    const TINY = 1e-12;
    if (Math.abs(w[0]) > TINY) {
      if (a.x1 <= b.x0 + SEP_EPS) return w[0] > 0 ? -1 : 1;
      if (b.x1 <= a.x0 + SEP_EPS) return w[0] > 0 ? 1 : -1;
    }
    if (Math.abs(w[1]) > TINY) {
      if (a.y1 <= b.y0 + SEP_EPS) return w[1] > 0 ? -1 : 1;
      if (b.y1 <= a.y0 + SEP_EPS) return w[1] > 0 ? 1 : -1;
    }
    const footOverlap = a.x0 < b.x1 - SEP_EPS && b.x0 < a.x1 - SEP_EPS && a.y0 < b.y1 - SEP_EPS && b.y0 < a.y1 - SEP_EPS;
    if (footOverlap) {
      if (a.z1 <= b.z0 + SEP_EPS) return w[2] > 0 ? -1 : 1;
      if (b.z1 <= a.z0 + SEP_EPS) return w[2] > 0 ? 1 : -1;
    }
    return 0;
  }
  /** Painter order: edges only between boxes whose projected outlines overlap; topological sort; centroid depth only
   *  as a counted fallback. Returns { order: [box indices back to front], fallbacks, pairs, edges, proj }. */
  function order(boxes, cam) {
    const n = boxes.length;
    const proj = boxes.map((b) => projectBox(b, cam));
    const succ = Array.from({ length: n }, () => []);
    const indeg = new Array(n).fill(0);
    let pairs = 0, edges = 0, undecided = 0;
    for (let i = 0; i < n; i++) {
      const pi = proj[i];
      for (let j = i + 1; j < n; j++) {
        const pj = proj[j];
        if (pi.u1 <= pj.u0 + OVERLAP_EPS || pj.u1 <= pi.u0 + OVERLAP_EPS || pi.v1 <= pj.v0 + OVERLAP_EPS || pj.v1 <= pi.v0 + OVERLAP_EPS) continue;
        if (!overlap(pi.hull, pj.hull)) continue;
        pairs++;
        const d = decide(boxes[i], boxes[j], cam.w);
        if (d < 0) { succ[i].push(j); indeg[j]++; edges++; }
        else if (d > 0) { succ[j].push(i); indeg[i]++; edges++; }
        else undecided++;
      }
    }
    const out = [], done = new Array(n).fill(false);
    let fallbacks = 0;
    while (out.length < n) {
      let pick = -1;
      for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (pick < 0 || proj[i].depth < proj[pick].depth)) pick = i;
      if (pick < 0) { // cycle: centroid depth fallback (must never be needed)
        fallbacks++;
        for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || proj[i].depth < proj[pick].depth)) pick = i;
      }
      done[pick] = true; out.push(pick);
      for (const j of succ[pick]) indeg[j]--;
    }
    return { order: out, fallbacks, pairs, edges, undecided, proj };
  }

  const api = {
    DEG, ISO_PITCH, LIMITS, DEFAULT_CAMERA, PRESETS, BOX_BUDGET, LIGHT, FACES,
    clampCamera, camera, basis, project, ratioF, log10Big, fmt,
    boxesForStep, towersForStep, sceneForStep,
    corners, visibleFaces, hull, overlap, projectBox, decide, order, shade, shadeFactor,
  };

  /* ======================= RENDERER (browser only) ======================= */
  const hasDOM = typeof root.document !== 'undefined' && root.document && typeof root.document.createElementNS === 'function';
  if (hasDOM) {
    let colorCache = null;
    const TOKENS = ['--wood-top', '--wood-side', '--wood-edge', '--tile-1', '--tile-2', '--tile-3', '--tile-4', '--tile-5', '--cut',
      '--tower-old', '--tower-new', '--gold', '--shadow', '--bg', '--ink', '--muted', '--accent', '--line', '--surface'];
    function parseColor(s) {
      s = String(s || '').trim();
      let m = /^#([0-9a-f]{3})$/i.exec(s);
      if (m) return [0, 1, 2].map((i) => parseInt(m[1][i] + m[1][i], 16)).concat(1);
      m = /^#([0-9a-f]{6})$/i.exec(s);
      if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
      m = /^rgba?\(([^)]+)\)$/i.exec(s);
      if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
      return [128, 128, 128, 1];
    }
    function colors() {
      if (colorCache) return colorCache;
      const cs = root.getComputedStyle(root.document.documentElement);
      const c = {};
      for (const t of TOKENS) { const str = cs.getPropertyValue(t).trim(); c[t] = { str, rgb: parseColor(str) }; }
      c.font = cs.getPropertyValue('--font-ui').trim() || 'sans-serif';
      colorCache = c;
      return c;
    }
    function invalidateColors() { colorCache = null; }
    const rgbStr = (v) => `rgb(${Math.round(Math.min(255, v[0]))},${Math.round(Math.min(255, v[1]))},${Math.round(Math.min(255, v[2]))})`;

    /** Screen transform that fits the scene's projected bounding box into w x h with a margin. */
    function fitScene(scene, cam, w, h, margin, zoom, top) {
      const tp = top || 0;   // extra room at the top for the badges
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      const add = (p) => { if (p[0] < u0) u0 = p[0]; if (p[0] > u1) u1 = p[0]; if (p[1] < v0) v0 = p[1]; if (p[1] > v1) v1 = p[1]; };
      for (const b of scene.boxes) for (const c of corners(b)) add(project(cam, c[0], c[1], c[2]));
      for (const c of scene.callouts || []) { const a = calloutAt(c, cam); add(project(cam, a[0], a[1], a[2])); }
      const bw = Math.max(u1 - u0, 1e-6), bh = Math.max(v1 - v0, 1e-6);
      const s = Math.min((w - 2 * margin) / bw, (h - 2 * margin - tp) / bh) * (zoom || 1);
      return { s, ox: w / 2 - s * (u0 + u1) / 2, oy: (h + tp) / 2 - s * (v0 + v1) / 2 };
    }
    function calloutAt(c, cam) { return c.atNeg && cam.w[0] < 0 ? c.atNeg : c.at; }
    function toScreen(cam, xf, p) { const q = project(cam, p[0], p[1], p[2]); return [xf.ox + xf.s * q[0], xf.oy + xf.s * q[1]]; }
    function pointInConvex(pt, poly) {
      let sign = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const c = (b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]);
        if (Math.abs(c) < 1e-9) continue;
        const s = c > 0 ? 1 : -1;
        if (sign === 0) sign = s; else if (s !== sign) return false;
      }
      return true;
    }
    function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; }

    function textEl(S, C, x, y, str, size, opts) {
      const o = opts || {};
      return S.text(x, y, str, {
        'font-size': size, 'font-family': C.font, 'font-weight': o.bold ? 650 : 600, 'text-anchor': o.anchor || 'middle',
        'dominant-baseline': 'central', fill: (o.fill || C['--ink']).str || o.fill, stroke: C['--bg'].str, 'stroke-width': 3.5,
        'stroke-linejoin': 'round', 'paint-order': 'stroke',
      });
    }

    /** Paint one axis-aligned box (visible faces, decorations) into group g. */
    function paintBox(S, C, g, b, cam, xf) {
      const base = C[b.color] || C['--muted'];
      const side = C[b.side || b.color] || base;
      const parent = b.opacity < 1 ? g.appendChild(S.s('g', { opacity: Math.max(0, b.opacity) })) : g;
      for (const f of visibleFaces(b, cam)) {
        const col = rgbStr(shade(f.name === '+z' ? base.rgb : side.rgb, f.n));
        const pts = f.pts.map((p) => toScreen(cam, xf, p));
        const top = f.name === '+z';
        parent.appendChild(S.poly(pts, { fill: col, stroke: top && b.edge ? C[b.edge].str : col,
          'stroke-width': top && b.edge ? 1 : 0.6, 'stroke-linejoin': 'round' }));
        if (top && b.grooves > 1) paintGrooves(S, C, parent, b, cam, xf, base);
        if (b.ticks && f.name !== '+z' && f.name !== '-z') paintTicks(S, C, parent, b, f, cam, xf);
      }
    }
    function paintGrooves(S, C, g, b, cam, xf, base) {
      const H = b.grooves, per = H - 1;
      const both = 2 * per <= 24;
      const col = rgbStr(shade(base.rgb, [0, 0, 1]).map((v) => v * 0.78));
      const z = b.z1, dx = (b.x1 - b.x0) / H, dy = (b.y1 - b.y0) / H;
      const spacing = Math.min(dx, dy) * xf.s;
      if (spacing < 3) return;
      const lines = [];
      for (let i = 1; i <= per && lines.length < 24; i++) lines.push([[b.x0, b.y0 + i * dy, z], [b.x1, b.y0 + i * dy, z]]);
      if (both) for (let i = 1; i <= per && lines.length < 24; i++) lines.push([[b.x0 + i * dx, b.y0, z], [b.x0 + i * dx, b.y1, z]]);
      for (const L of lines) g.appendChild(S.line(toScreen(cam, xf, L[0]), toScreen(cam, xf, L[1]), { stroke: col, 'stroke-width': 0.8 }));
    }
    function paintTicks(S, C, g, b, f, cam, xf) {
      const { upd, decades } = b.ticks;
      if (!upd || decades < 1) return;
      const step = Math.max(1, Math.ceil(decades / 20));
      const pts = f.pts, zs = pts.map((p) => p[2]);
      const lo = pts.filter((p, i) => zs[i] === Math.min(...zs));
      for (let j = step; j <= decades; j += step) {
        const z = j * upd; if (z < b.z0 || z > b.z1) continue;
        const a = toScreen(cam, xf, [lo[0][0], lo[0][1], z]), c = toScreen(cam, xf, [lo[1][0], lo[1][1], z]);
        g.appendChild(S.line(a, c, { stroke: C['--ink'].str, 'stroke-width': 1 }));
      }
    }
    /** Paint a prism (4 footprint corners, CCW in plan, z0..z1) - used only by the step animation. */
    function paintPrism(S, C, g, foot, z0, z1, colorTok, cam, xf, opacity) {
      const base = C[colorTok] || C['--muted'];
      const parent = opacity < 1 ? g.appendChild(S.s('g', { opacity })) : g;
      const faces = [{ n: [0, 0, 1], pts: foot.map((p) => [p[0], p[1], z1]) }];
      for (let i = 0; i < 4; i++) {
        const a = foot[i], b = foot[(i + 1) % 4];
        const n = norm([b[1] - a[1], a[0] - b[0], 0]);
        faces.push({ n, pts: [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]] });
      }
      for (const f of faces) {
        if (dot(f.n, cam.w) <= 0) continue;
        const col = rgbStr(shade(base.rgb, f.n));
        parent.appendChild(S.poly(f.pts.map((p) => toScreen(cam, xf, p)), { fill: col, stroke: col, 'stroke-width': 0.6, 'stroke-linejoin': 'round' }));
      }
    }
    function paintShadows(S, C, g, boxes, cam, xf) {
      const groups = {};
      for (const b of boxes) { if (b.opacity <= 0) continue; (groups[b.group] = groups[b.group] || []).push(b); }
      for (const key of Object.keys(groups)) {
        const pts = [];
        for (const b of groups[key]) for (const c of corners(b)) {
          const t = c[2] / LIGHT[2];
          pts.push(toScreen(cam, xf, [c[0] - LIGHT[0] * t, c[1] - LIGHT[1] * t, 0]));
        }
        g.appendChild(S.poly(hull(pts), { fill: C['--shadow'].str }));
      }
    }

    /**
     * Render a scene into svg. opts: { width, height, zoom, margin, labels, badges, anim: { t, fit } }.
     * Returns { ms, fallbacks, boxes, fit }.
     */
    function render(svg, scene, camState, opts) {
      const t0 = root.performance.now();
      const o = Object.assign({ width: 800, height: 480, margin: 24, labels: true, badges: true }, opts || {});
      const S = root.RBL.svg, C = colors();
      const cs = clampCamera(camState);
      const cam = camera(cs.yaw, cs.pitch);
      const w = Math.max(40, Math.round(o.width)), h = Math.max(40, Math.round(o.height));
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      S.clear(svg);
      const top = o.badges && scene.badges ? scene.badges.length * 17 : 0;
      const xf = (o.anim && o.anim.fit) || fitScene(scene, cam, w, h, o.margin, o.zoom === undefined ? cs.zoom : o.zoom, top);
      const anim = o.anim ? animate(scene, o.anim.t) : null;
      const staticBoxes = anim ? anim.staticBoxes : scene.boxes;
      const ord = order(staticBoxes, cam);
      const g = svg.appendChild(S.s('g', {}));
      paintShadows(S, C, g, staticBoxes, cam, xf);
      for (const i of ord.order) paintBox(S, C, g, staticBoxes[i], cam, xf);
      if (anim) {
        const mo = order(anim.moving, cam);
        for (const i of mo.order) paintBox(S, C, g, anim.moving[i], cam, xf);
        if (anim.prism) paintPrism(S, C, g, anim.prism.foot, anim.prism.z0, anim.prism.z1, anim.prism.color, cam, xf, 1);
      }
      if (o.labels && !anim) paintLabels(S, C, svg, scene, staticBoxes, ord, cam, xf);
      if (o.badges && scene.badges && scene.badges.length) {
        let y = 14;
        for (const b of scene.badges) { svg.appendChild(textEl(S, C, 10, y, b, 12, { anchor: 'start', fill: C['--muted'] })); y += 17; }
      }
      return { ms: root.performance.now() - t0, fallbacks: ord.fallbacks, boxes: staticBoxes.length, fit: xf };
    }
    function paintLabels(S, C, svg, scene, boxes, ord, cam, xf) {
      const g = svg.appendChild(S.s('g', { 'aria-hidden': 'true' }));
      const pos = new Array(boxes.length); ord.order.forEach((bi, p) => { pos[bi] = p; });
      for (let bi = 0; bi < boxes.length; bi++) {
        const b = boxes[bi];
        if (!b.label || cam.w[2] <= 0) continue;
        const top = FACES[4];
        const pts = top.c.map((c) => toScreen(cam, xf, corner(b, c)));
        const area = polyArea(pts);
        if (Math.sqrt(area) < 28) continue;
        const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
        const xs = pts.map((p) => p[0]);
        const size = 12;
        if (b.label.length * size * 0.58 > (Math.max(...xs) - Math.min(...xs)) * 0.9) continue;
        let hidden = false;   // hidden when a box painted later covers the face centre
        for (let j = 0; j < boxes.length && !hidden; j++) {
          if (pos[j] <= pos[bi]) continue;
          const hj = ord.proj[j].hull.map((p) => [xf.ox + xf.s * p[0], xf.oy + xf.s * p[1]]);
          if (pointInConvex([cx, cy], hj)) hidden = true;
        }
        if (!hidden) g.appendChild(textEl(S, C, cx, cy, b.label, size));
      }
      for (const c of scene.callouts || []) {
        const p = toScreen(cam, xf, calloutAt(c, cam));
        const lh = 15, y0 = p[1] - (c.lines.length - 1) * lh;
        c.lines.forEach((line, i) => g.appendChild(textEl(S, C, p[0], y0 + i * lh, line, 13,
          { bold: c.strong, fill: c.kind === 'gcd' ? C['--cut'] : C['--ink'] })));
      }
    }
    /** Step animation frame data for progress t in [0, 1] (squares lift and fade; the sliver rises, turns 90 degrees
     *  and lands as the next board). */
    function animate(scene, t) {
      const ease = (x) => x * x * (3 - 2 * x);
      const staticBoxes = [], moving = [];
      let prism = null;
      const b = scene.board;
      for (const bx of scene.boxes) {
        if (bx.kind === 'tile' || bx.kind === 'deck') {
          if (t < 0.5) { const e = ease(t / 0.5); moving.push(Object.assign({}, bx, { z0: bx.z0 + 1.4 * e, z1: bx.z1 + 1.4 * e, opacity: 1 - e })); }
        } else if (bx.kind === 'sliver') {
          if (t < 0.5) { const e = ease(t / 0.5); moving.push(Object.assign({}, bx, { z0: bx.z0 + 0.6 * e, z1: bx.z1 + 0.6 * e })); }
          else {
            const e = ease((t - 0.5) / 0.5), a = (Math.PI / 2) * e;
            const hx = (bx.x1 - bx.x0) / 2, hy = (bx.y1 - bx.y0) / 2;
            const c0 = [(bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2], c1 = [b.rw / 2, 0.5];
            const cx = c0[0] + (c1[0] - c0[0]) * e, cy = c0[1] + (c1[1] - c0[1]) * e;
            const ca = Math.cos(a), sa = Math.sin(a);
            const foot = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map((p) => [cx + p[0] * ca - p[1] * sa, cy + p[0] * sa + p[1] * ca]);
            const z0 = (bx.z0 + 0.6) * (1 - e);
            prism = { foot, z0, z1: z0 + (bx.z1 - bx.z0), color: bx.color };
          }
        } else if (bx.kind === 'board' && t >= 0.5) {
          staticBoxes.push(Object.assign({}, bx, { opacity: 1 - ease((t - 0.5) / 0.5) * 0.7 }));
        } else staticBoxes.push(bx);
      }
      return { staticBoxes, moving, prism };
    }

    api.render = render;
    api.fitScene = fitScene;
    api.invalidateColors = invalidateColors;
    api.colors = colors;
  }

  root.RBL = Object.assign(root.RBL || {}, { scene3d: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
