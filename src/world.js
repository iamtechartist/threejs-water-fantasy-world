// The Sea Line's map: where the track runs, how high it is, and how deep the sand lies under any spot.
// Axes: x east, z south (toward the opening camera), y up, the water's surface at y = 0, metres.
//  - the line is one closed loop, a stadium: two straights joined by two half circles. The train runs it clockwise
//    seen from above: north up the west straight (Lantern Halt), east over the viaduct on the north curve, south
//    down the east straight (Lighthouse Halt), west round the south curve at sea level.
//  - one function gives the depth of the sand (m, positive down); it is drawn once into a picture the water reads.
import * as THREE from 'three';
import L from './layout.json';

export const LAYOUT = L;
const R = L.loop.R, HALF = L.loop.half, CX = L.loop.cx;         // curve radius, half a straight, x of the loop's middle
export const LEN = 4 * HALF + 2 * Math.PI * R;                   // once round, m
const S1 = 2 * HALF, S2 = S1 + Math.PI * R, S3 = S2 + 2 * HALF;  // where each part ends
const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const wrap = (s) => ((s % LEN) + LEN) % LEN;

// rail height above the water along the line: awash at sea level, up and over the viaduct on the north curve
export const RAIL = 0.05;
export function railHeight(s) {
  s = wrap(s); const V = L.viaduct, u = (s - S1) / (S2 - S1); if (u <= V.u0 || u >= 1 - V.u0) return RAIL;   // u0 < 0: the climb starts on the straight
  return RAIL + V.H * sstep(V.u0, V.u1, u) * (1 - sstep(1 - V.u1, 1 - V.u0, u));
}

// the centre line at distance s: position, the unit direction of travel, and the unit vector to the train's right
export function trackAt(s, out = {}) {
  s = wrap(s); let x, z, dx, dz;
  if (s < S1) { x = CX - R; z = HALF - s; dx = 0; dz = -1; }
  else if (s < S2) { const a = (s - S1) / R; x = CX - R * Math.cos(a); z = -HALF - R * Math.sin(a); dx = Math.sin(a); dz = -Math.cos(a); }
  else if (s < S3) { x = CX + R; z = -HALF + (s - S2); dx = 0; dz = 1; }
  else { const a = (s - S3) / R; x = CX + R * Math.cos(a); z = HALF + R * Math.sin(a); dx = -Math.sin(a); dz = Math.cos(a); }
  const e = 0.5, ya = railHeight(s - e), yb = railHeight(s + e);
  out.x = x; out.z = z; out.y = railHeight(s); out.dx = dx; out.dz = dz; out.rx = -dz; out.rz = dx; out.slope = (yb - ya) / (2 * e);
  return out;
}

// distance from a spot to the nearest point of the centre line (m), and that point's distance along the line
export function trackDistance(x, z, out = {}) {
  let d, s;
  if (z < -HALF) { const ex = x - CX, ez = z + HALF, q = Math.hypot(ex, ez); d = Math.abs(q - R); s = S1 + R * Math.atan2(-ez, -ex); }
  else if (z > HALF) { const ex = x - CX, ez = z - HALF, q = Math.hypot(ex, ez); d = Math.abs(q - R); s = S3 + R * Math.atan2(ez, ex); }
  else if (x < CX) { d = Math.abs(x - (CX - R)); s = HALF - z; }
  else { d = Math.abs(x - (CX + R)); s = S2 + z + HALF; }
  out.d = d; out.s = s; out.inside = z < -HALF ? Math.hypot(x - CX, z + HALF) < R : z > HALF ? Math.hypot(x - CX, z - HALF) < R : Math.abs(x - CX) < R;
  return out;
}

export const STATIONS = L.stations.map((q) => { const t = trackAt(q.s); return { ...q, x: t.x, z: t.z, dx: t.dx, dz: t.dz, rx: t.rx, rz: t.rz }; });
export const ISLETS = L.islets;

const tmp = {};
export function seaDepth(x, z) {
  const t = trackDistance(x, z, tmp);
  // the shelf the line stands on: about a metre of water, with long low sand waves that never line up in rows
  let d = 1.15 + 0.22 * Math.sin(x * 0.043 + 0.7) * Math.cos(z * 0.036 - 1.1) + 0.14 * Math.sin(x * 0.097 - z * 0.071 + 2.0) + 0.07 * Math.sin(x * 0.21 + 1.3) * Math.sin(z * 0.17 - 0.4);
  // inside the loop the lagoon is a little deeper, outside it the sand falls slowly away
  if (t.inside) d += 0.9 * sstep(25, 110, t.d);
  else d += 22 * (1 - Math.exp(-Math.max(t.d - 70, 0) / 260));
  // the deep bay the viaduct crosses: the sand drops to cobalt water under the tall arches
  const B = L.bay, bx = (x - B.x) / B.rx, bz = (z - B.z) / B.rz, be = Math.hypot(bx, bz);
  const wob = 1 + 0.08 * Math.sin(Math.atan2(bz, bx) * 3 + 0.5) + 0.05 * Math.sin(Math.atan2(bz, bx) * 5 + 2);
  const bay = 1 - sstep(0.55, 1.0, be / wob);
  d += B.depth * bay;
  // the sand rises to the sleepers along the line where it runs at sea level
  const low = 1 - sstep(0.4, 2.2, railHeight(t.s) - RAIL);
  const bed = (1 - sstep(1.9, 8.5, t.d)) * low;
  d += (L.bed - d) * bed;
  // shallows round each islet: the sand climbs to it
  for (const I of ISLETS) { const q = Math.hypot(x - I.x, z - I.z); if (q > I.R + 26) continue; const k = 1 - sstep(I.R * 0.6, I.R + 24, q), want = 0.45; if (want < d) d += (want - d) * k * k; }
  return Math.max(d, 0.2);
}

// depth (r) and how much of a lagoon pool the spot is (g, 0..1: where the sea life gathers) as a half-float picture
export function makeDepthMap() {
  const M = L.map, n = M.n, data = new Uint16Array(n * n * 2), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = M.x + ((i + 0.5) / n - 0.5) * M.size, z = M.z + ((j + 0.5) / n - 0.5) * M.size, o = (j * n + i) * 2;
    data[o] = half(seaDepth(x, z)); data[o + 1] = half(0);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return { tex: t, box: new THREE.Vector4(M.x - M.size / 2, M.z - M.size / 2, 1 / M.size, 1 / M.size) };
}
