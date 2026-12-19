// The line itself: two rails and their stone sleepers all the way round, and the viaduct that carries them over the
// deep bay on the north curve. Everything follows world.js (trackAt, railHeight), so the train and the picture agree.
import * as THREE from 'three';
import { LAYOUT as L, LEN, trackAt, railHeight, RAIL, seaDepth } from './world.js';
import { propMaterial, Builder } from './props.js';

const GAUGE = 0.72;                                  // half the distance between the rails
const RUST = [0.105, 0.062, 0.045, 0], SHINE = [0.34, 0.30, 0.27, 0.55];
const STONE = [0.56, 0.50, 0.46, 0], STONE_D = [0.40, 0.355, 0.34, 0], STONE_L = [0.66, 0.60, 0.55, 0];
const IRON = [0.030, 0.075, 0.070, 0.55], LAMP = [1.0, 0.72, 0.36, 0.3];
const T = {}; const at = (s, t, y) => { trackAt(s, T); return [T.x + T.rx * t, y, T.z + T.rz * t]; };

function rails() {
  const b = new Builder(), step = 1.0, n = Math.round(LEN / step);
  for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
    const s0 = (i / n) * LEN, s1 = ((i + 1) / n) * LEN, y0 = railHeight(s0), y1 = railHeight(s1), t = side * GAUGE, w = 0.035, h = 0.15;
    const P = (s, y, dt, dy) => at(s, t + dt, y + dy);
    b.quad(P(s0, y0, -w, 0), P(s0, y0, w, 0), P(s1, y1, w, 0), P(s1, y1, -w, 0), SHINE);                  // the polished head
    b.quad(P(s0, y0, w, -h), P(s1, y1, w, -h), P(s1, y1, w, 0), P(s0, y0, w, 0), RUST);                   // its two sides
    b.quad(P(s0, y0, -w, -h), P(s0, y0, -w, 0), P(s1, y1, -w, 0), P(s1, y1, -w, -h), RUST);
    // the foot the rail stands on
    b.quad(P(s0, y0, -0.07, -h), P(s0, y0, 0.07, -h), P(s1, y1, 0.07, -h), P(s1, y1, -0.07, -h), RUST);
  }
  return b;
}

// one sleeper: a dressed stone block with worn top edges, 2.5 m across the line
function sleeperGeometry() {
  const b = new Builder(), hx = 1.25, hz = 0.15, y1 = 0, y0 = -0.17, c = 0.025, col = [1, 1, 1, 0], dk = [0.78, 0.78, 0.78, 0];
  b.quad([-hx + c, y1, -hz + c], [-hx + c, y1, hz - c], [hx - c, y1, hz - c], [hx - c, y1, -hz + c], col);
  b.quad([-hx, y1 - c, hz], [hx, y1 - c, hz], [hx - c, y1, hz - c], [-hx + c, y1, hz - c], col);
  b.quad([hx, y1 - c, -hz], [-hx, y1 - c, -hz], [-hx + c, y1, -hz + c], [hx - c, y1, -hz + c], col);
  b.quad([hx, y1 - c, hz], [hx, y1 - c, -hz], [hx - c, y1, -hz + c], [hx - c, y1, hz - c], col);
  b.quad([-hx, y1 - c, -hz], [-hx, y1 - c, hz], [-hx + c, y1, hz - c], [-hx + c, y1, -hz + c], col);
  b.quad([-hx, y0, hz], [hx, y0, hz], [hx, y1 - c, hz], [-hx, y1 - c, hz], dk);
  b.quad([hx, y0, -hz], [-hx, y0, -hz], [-hx, y1 - c, -hz], [hx, y1 - c, -hz], dk);
  b.quad([hx, y0, hz], [hx, y0, -hz], [hx, y1 - c, -hz], [hx, y1 - c, hz], dk);
  b.quad([-hx, y0, -hz], [-hx, y0, hz], [-hx, y1 - c, hz], [-hx, y1 - c, -hz], dk);
  return b.geometry();
}

function sleepers(sea) {
  const gap = 0.74, n = Math.round(LEN / gap), geo = sleeperGeometry();
  const mesh = new THREE.InstancedMesh(geo, propMaterial(sea, { instanceColor: true }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), col = new THREE.Color();
  let seed = 5; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  for (let i = 0; i < n; i++) {
    const s = (i / n) * LEN; trackAt(s, T);
    Z.set(-T.dx, -T.slope, -T.dz).normalize(); X.set(T.rx, 0, T.rz); Y.crossVectors(Z, X).normalize();   // x across the line, y up, z back along it
    m.makeBasis(X, Y, Z); m.setPosition(T.x + T.rx * (rnd() - 0.5) * 0.05, T.y - 0.15, T.z + T.rz * (rnd() - 0.5) * 0.05);
    mesh.setMatrixAt(i, m);
    const k = 0.82 + 0.3 * rnd(), w = rnd(); col.setRGB(0.60 * k, (0.55 + 0.03 * w) * k, (0.50 + 0.05 * w) * k); mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.frustumCulled = false; mesh.layers.enable(1); mesh.name = 'sleepers';
  // InstancedMesh keeps its colours in instanceColor; the shader reads that attribute by name
  return mesh;
}

// ---------- the viaduct ----------
// A thick wall under the deck whose lower edge follows a row of arches, on the north curve from where the rails
// leave the water to where they come back to it. Low at the ends (a solid causeway), tall in the middle.
function viaduct(lights) {
  const V = L.viaduct, S1 = 2 * L.loop.half, arc = Math.PI * L.loop.R, sA = S1 + arc * (V.u0 - 0.012), sB = S1 + arc * (1 - V.u0 + 0.012);
  const b = new Builder(), half = V.width / 2;
  const deckTop = (s) => railHeight(s) - 0.33, soffitMax = (s) => deckTop(s) - 0.75;
  const bays = Math.round((sB - sA) / V.span), span = (sB - sA) / bays, a = (span - V.pier) / 2;
  // the wall's lower edge along the line: [s, y]; y = -deep at piers
  const edge = [];
  for (let k = 0; k < bays; k++) {
    const c = sA + (k + 0.5) * span, crown = soffitMax(c), floor = -(seaDepth(at(c, 0, 0)[0], at(c, 0, 0)[2]) + 0.6);
    const rise = Math.min(a, crown - 0.55), open = rise > 1.1;
    edge.push([sA + k * span, floor]); edge.push([c - a - 0.01, floor]);
    if (open) { const N = 16; for (let i = 0; i <= N; i++) { const ph = (Math.PI * i) / N; edge.push([c - a * Math.cos(ph), crown - rise + rise * Math.pow(Math.sin(ph), 0.85)]); } }
    edge.push([c + a + 0.01, floor]);
    if (open && k % 2 === 0 && deckTop(c) > 4.5) { // a lamp on each parapet over every other tall arch
      for (const side of [-1, 1]) {
        const base = at(c - a - V.pier / 2, side * (half + 0.02), deckTop(c - a - V.pier / 2) + 1.02), top = [base[0], base[1] + 1.9, base[2]];
        b.post(base, top, 0.045, IRON, 6); b.ball(top[0], top[1] + 0.2, top[2], 0.2, LAMP, 10);
        b.box(base[0] - 0.12, base[1] - 0.02, base[2] - 0.12, base[0] + 0.12, base[1] + 0.1, base[2] + 0.12, IRON);
        lights.add(top[0], top[1] + 0.2, top[2], 0xffa850, 3.4, 1.7);
      }
    }
  }
  edge.push([sB, -(seaDepth(at(sB, 0, 0)[0], at(sB, 0, 0)[2]) + 0.6)]);
  // sub-divide long flat runs so the curve stays round
  const pts = [];
  for (let i = 0; i < edge.length - 1; i++) { const [s0, y0] = edge[i], [s1, y1] = edge[i + 1], n = Math.max(1, Math.ceil((s1 - s0) / 1.2)); for (let j = 0; j < n; j++) pts.push([s0 + ((s1 - s0) * j) / n, y0 + ((y1 - y0) * j) / n]); }
  pts.push(edge[edge.length - 1]);
  const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k, c[3]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [s0, lo0] = pts[i], [s1, lo1] = pts[i + 1]; if (s1 - s0 < 1e-4) { // a pier's vertical edge
      continue; }
    const t0 = deckTop(s0), t1 = deckTop(s1);
    for (const side of [-1, 1]) { // the two faces
      const A = at(s0, side * half, lo0), B = at(s1, side * half, lo1), C = at(s1, side * half, t1), D = at(s0, side * half, t0), uv = [[s0, lo0], [s1, lo1], [s1, t1], [s0, t0]];
      if (side > 0) b.quad(B, A, D, C, STONE, [uv[1], uv[0], uv[3], uv[2]]); else b.quad(A, B, C, D, STONE, uv);
    }
    // the underside: the barrel of each arch (shaded: little light gets in)
    if (lo0 > -0.5 || lo1 > -0.5) b.quad(at(s0, -half, lo0), at(s0, half, lo0), at(s1, half, lo1), at(s1, -half, lo1), shade(STONE_D, 0.62));
    // the deck
    b.quad(at(s0, -half, t0), at(s1, -half, t1), at(s1, half, t1), at(s0, half, t0), STONE_D);
  }
  // pier sides inside the openings (where the lower edge jumps)
  for (let i = 0; i < edge.length - 1; i++) { const [s0, y0] = edge[i], [s1, y1] = edge[i + 1]; if (Math.abs(s1 - s0) > 0.02 || Math.abs(y1 - y0) < 0.05) continue;
    const lo = Math.min(y0, y1), hi = Math.max(y0, y1), sm = (s0 + s1) / 2, up = y1 > y0;
    const A = at(sm, -half, lo), B = at(sm, half, lo), C = at(sm, half, hi), D = at(sm, -half, hi), uv = [[0, lo], [V.width, lo], [V.width, hi], [0, hi]];
    if (up) b.quad(A, B, C, D, shade(STONE, 0.8), uv); else b.quad(B, A, D, C, shade(STONE, 0.8), [uv[1], uv[0], uv[3], uv[2]]); }
  // the two ends
  for (const [s, flip] of [[sA, false], [sB, true]]) { const lo = edge[flip ? edge.length - 1 : 0][1], t = deckTop(s), A = at(s, -half, lo), B = at(s, half, lo), C = at(s, half, t), D = at(s, -half, t); if (flip) b.quad(A, B, C, D, STONE); else b.quad(B, A, D, C, STONE); }
  // the string course under the parapet, the parapet and its coping, on both sides
  const n = Math.ceil((sB - sA) / 1.2);
  for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
    const s0 = sA + ((sB - sA) * i) / n, s1 = sA + ((sB - sA) * (i + 1)) / n, d0 = deckTop(s0), d1 = deckTop(s1);
    const ring = (o0, o1, lo, hi, col, masonry) => { // a bar between offsets o0 < o1 (from the centre line, on this side), heights relative to the deck
      const a0 = side * o0, a1 = side * o1, f = (s, o, y, d) => at(s, o, d + y);
      const P = [f(s0, a0, lo, d0), f(s1, a0, lo, d1), f(s1, a0, hi, d1), f(s0, a0, hi, d0), f(s0, a1, lo, d0), f(s1, a1, lo, d1), f(s1, a1, hi, d1), f(s0, a1, hi, d0)];
      const uvF = masonry ? [[s0, d0 + lo], [s1, d1 + lo], [s1, d1 + hi], [s0, d0 + hi]] : null;
      const q = (i0, i1, i2, i3, c, uv) => (side > 0 ? b.quad(P[i1], P[i0], P[i3], P[i2], c, uv && [uv[1], uv[0], uv[3], uv[2]]) : b.quad(P[i0], P[i1], P[i2], P[i3], c, uv));
      q(1, 0, 3, 2, col, uvF); q(4, 5, 6, 7, col, uvF); q(3, 7, 6, 2, shade(col, 1.08)); q(0, 1, 5, 4, shade(col, 0.6));
    };
    ring(half - 0.02, half + 0.14, -0.42, -0.2, STONE_L);         // string course
    ring(half - 0.3, half + 0.04, 0, 0.92, STONE, true);          // parapet
    ring(half - 0.36, half + 0.10, 0.92, 1.04, STONE_L);          // coping
  }
  // a pilaster down the face of each pier, wider at the foot, and a keystone over each arch
  for (let k = 0; k <= bays; k++) {
    const s = sA + k * span, top = deckTop(s) - 0.42, x = at(s, 0, 0), floor = -(seaDepth(x[0], x[2]) + 0.6); if (top < 0.8) continue;
    for (const side of [-1, 1]) for (const [w, o, y0, y1] of [[0.62, 0.16, floor, top], [0.9, 0.28, floor, Math.min(1.1, top - 0.3)]]) {
      const f = (i, j, kk) => at(s + (i ? w : -w), side * (half + (kk ? o : -0.05)), j ? y1 : y0);
      b.boxBy(side > 0 ? f : (i, j, kk) => f(1 - i, j, kk), (name) => (name === 'top' ? STONE_L : name === 'bottom' ? STONE_D : STONE), 'b');
    }
  }
  return b;
}

export function makeTrack({ scene, sea, lights }) {
  const group = new THREE.Group(); group.name = 'track';
  const railMesh = rails().mesh(propMaterial(sea), 'rails');
  const stone = propMaterial(sea, { masonry: true });
  const via = viaduct(lights).mesh(stone, 'viaduct');
  group.add(railMesh, sleepers(sea), via); scene.add(group);
  return { group, stone, via };
}
