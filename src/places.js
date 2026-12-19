// The places along the line: two halts with their canopies, the islet each one belongs to, and the boardwalk between
// them. Halts and islets are modelled pieces (public/models); the boardwalks are built here, plank by plank.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { propMaterial, Builder, lods } from './props.js';
import { STATIONS, ISLETS, seaDepth, LAYOUT as L } from './world.js';

export const PLATFORM = { top: 1.09, edge: 1.62, eave: 1.15 };   // m above the water; m from the middle of the track to the boarding edge, and to the canopy's eave (clear of the pantograph)

// the packed files keep their points as small whole numbers: back to plain numbers, so the pieces can be measured and joined
function plain(src, map) {
  const g = new THREE.BufferGeometry(); if (src.index) g.setIndex(src.index);
  for (const k of ['position', 'normal', 'uv']) { const a = src.attributes[k]; if (!a) continue; const n = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) n[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(n, a.itemSize)); }
  if (map && g.attributes.uv) { map.updateMatrix(); g.attributes.uv.applyMatrix3(map.matrix); map.offset.set(0, 0); map.repeat.set(1, 1); map.rotation = 0; map.updateMatrix(); }   // a packed file may move its picture's corners onto the texture
  g.normalizeNormals(); return g;
}

// a modelled piece as one geometry: middle of its footprint at the origin, standing on y = 0, with its painted texture
export async function loadProp(name) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(import.meta.env.BASE_URL + 'models/' + name + '.glb');
  const parts = []; let map = null; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (!o.isMesh) return; const g = plain(o.geometry, o.material.map); g.applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); parts.push(g); map = map || o.material.map; });
  const geo = parts.length > 1 ? mergeGeometries(parts) : parts[0];
  geo.computeBoundingBox(); const b = geo.boundingBox; geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); geo.computeBoundingBox();
  if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; }
  return { geo, map, size: geo.boundingBox.getSize(new THREE.Vector3()) };
}

// the heights of the large level surfaces of a piece (its floors), biggest first: [{ y, area, x0, x1, z0, z1 }]
export function levels(geo, bins = 80) {
  const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, H = geo.boundingBox.max.y, out = Array.from({ length: bins }, (_, i) => ({ y: ((i + 0.5) / bins) * H, area: 0, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) { const i0 = ix ? ix.getX(i) : i, i1 = ix ? ix.getX(i + 1) : i + 1, i2 = ix ? ix.getX(i + 2) : i + 2;
    a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2); ab.subVectors(b, a); ac.subVectors(c, a); ab.cross(ac);
    const ar = ab.length() / 2; if (ar < 1e-12 || ab.y / (2 * ar) < 0.94) continue;
    const y = (a.y + b.y + c.y) / 3, o = out[Math.min(bins - 1, Math.max(0, Math.floor((y / H) * bins)))]; o.area += ar;
    o.x0 = Math.min(o.x0, a.x, b.x, c.x); o.x1 = Math.max(o.x1, a.x, b.x, c.x); o.z0 = Math.min(o.z0, a.z, b.z, c.z); o.z1 = Math.max(o.z1, a.z, b.z, c.z); }
  return out.filter((o) => o.area > 0).sort((u, v) => v.area - u.area);
}

const WOOD = [0.30, 0.185, 0.105, 0], WOOD_D = [0.20, 0.125, 0.075, 0], WOOD_L = [0.38, 0.25, 0.15, 0], IRON = [0.035, 0.085, 0.075, 0], BRASS = [0.62, 0.44, 0.17, 1], BRASS_D = [0.36, 0.25, 0.10, 1], LAMP = [1.0, 0.72, 0.36, 0.3], ROPE = [0.42, 0.34, 0.22, 0];

// a boardwalk on posts from a to b ([x, z]), bending a little on the way and rising into a low arch in the middle
function boardwalk(b, lights, a, e, o = {}) {
  const W = o.width ?? 1.7, y0 = o.y0 ?? PLATFORM.top, y1 = o.y1 ?? y0, rise = o.rise ?? 0.85;
  const c = o.via || [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2];
  const P = (t) => { const u = 1 - t, h = y0 + (y1 - y0) * (t * t * (3 - 2 * t)) + rise * Math.pow(Math.sin(t * Math.PI), 2); return [u * u * a[0] + 2 * u * t * c[0] + t * t * e[0], h, u * u * a[1] + 2 * u * t * c[1] + t * t * e[1]]; };
  const frame = (t) => { const p = P(t), q = P(Math.min(1, t + 0.002)), r = P(Math.max(0, t - 0.002)); let tx = q[0] - r[0], ty = q[1] - r[1], tz = q[2] - r[2]; const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l; const sl = Math.hypot(tx, tz); return { p, t: [tx, ty, tz], s: [-tz / sl, 0, tx / sl] }; };
  // arc length table, so planks and posts are evenly spaced
  const N = 400, tab = [0]; let prev = P(0); for (let i = 1; i <= N; i++) { const q = P(i / N); tab.push(tab[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2])); prev = q; }
  const total = tab[N], tAt = (d) => { let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] < d) lo = m; else hi = m; } return (lo + (d - tab[lo]) / Math.max(1e-6, tab[hi] - tab[lo])) / N; };
  const at = (F, across, up, along = 0) => [F.p[0] + F.s[0] * across + F.t[0] * along, F.p[1] + up + F.t[1] * along, F.p[2] + F.s[2] * across + F.t[2] * along];
  // planks
  const pitch = 0.27, np = Math.floor(total / pitch); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < np; i++) { const F = frame(tAt((i + 0.5) * (total / np))), k = 0.82 + 0.36 * rnd(), col = [WOOD[0] * k, WOOD[1] * k, WOOD[2] * k, 0], h = 0.115, th = 0.05, over = 0.02 * rnd();
    b.boxBy((u, v, w) => at(F, (u ? 1 : -1) * (W / 2 + over), v ? 0 : -th, (w ? 1 : -1) * h), (f) => (f === 'top' ? col : [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6, 0])); }
  // two beams under the planks
  const nb = Math.ceil(total / 1.0);
  for (const side of [-1, 1]) for (let i = 0; i < nb; i++) { const F0 = frame(tAt((i / nb) * total)), F1 = frame(tAt(((i + 1) / nb) * total)), o0 = side * (W / 2 - 0.22), o1 = o0 + side * 0.12;
    const c = (F, oo, yy) => at(F, oo, yy); const A = [c(F0, o0, -0.05), c(F1, o0, -0.05), c(F1, o0, -0.25), c(F0, o0, -0.25), c(F0, o1, -0.05), c(F1, o1, -0.05), c(F1, o1, -0.25), c(F0, o1, -0.25)];
    b.quad(A[0], A[1], A[2], A[3], WOOD_D); b.quad(A[5], A[4], A[7], A[6], WOOD_D); b.quad(A[3], A[2], A[6], A[7], WOOD_D); }
  // posts every 2.6 m: down to the sand, and up to a rope rail; a lamp on every third pair
  const gap = 2.6, npost = Math.max(2, Math.round(total / gap)), tops = [[], []];
  for (let i = 0; i <= npost; i++) { const F = frame(tAt((i / npost) * total)), lamp = i % 3 === 1;
    for (const side of [-1, 1]) { const foot = at(F, side * (W / 2 + 0.07), 0), sand = -(seaDepth(foot[0], foot[2]) + 0.4), hTop = lamp ? 2.15 : 0.98, top = [foot[0], foot[1] + hTop, foot[2]];
      b.post([foot[0], sand, foot[2]], top, 0.075, WOOD_D, 7); b.post([top[0], top[1], top[2]], [top[0], top[1] + 0.04, top[2]], 0.095, WOOD_L, 7);
      tops[side < 0 ? 0 : 1].push([foot[0], foot[1] + 0.98, foot[2]]);
      if (lamp && side === (i % 2 ? 1 : -1)) { const arm = [top[0] - F.s[0] * side * 0.42, top[1] - 0.05, top[2] - F.s[2] * side * 0.42];
        b.post([top[0], top[1] - 0.08, top[2]], arm, 0.022, IRON, 5); b.post(arm, [arm[0], arm[1] - 0.16, arm[2]], 0.012, IRON, 4); b.ball(arm[0], arm[1] - 0.32, arm[2], 0.17, LAMP, 10);
        b.post([arm[0], arm[1] - 0.17, arm[2]], [arm[0], arm[1] - 0.14, arm[2]], 0.09, BRASS, 8);
        lights.add(arm[0], arm[1] - 0.32, arm[2], 0xffa24a, 3.6, 1.5); } } }
  // the rope between post tops: it sags
  for (const row of tops) for (let i = 0; i < row.length - 1; i++) { const A = row[i], B = row[i + 1], M = 5; let p0 = A;
    for (let k = 1; k <= M; k++) { const u = k / M, sag = 0.16 * 4 * u * (1 - u), p1 = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - sag, A[2] + (B[2] - A[2]) * u]; b.post(p0, p1, 0.022, ROPE, 5); p0 = p1; } }
  return { P, total };
}

export async function makePlaces({ scene, sea, lights, turn = {} }) {
  const group = new THREE.Group(); group.name = 'places'; scene.add(group);
  const out = { group, halts: [], islets: [], walks: [] };
  const add = (geo, mat, matrix, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.matrixAutoUpdate = false; m.matrix.copy(matrix); m.layers.enable(1);
    // Left out of the picture when it is off screen. Its parts under the water are drawn where they appear to be, a little
    // off from where they are, so the ball it must fit inside is made that much bigger (14 m, deeper than any water here).
    if (!geo.boundingSphere) { geo.computeBoundingSphere(); geo.userData.r0 = geo.boundingSphere.radius; geo.userData.pad = 0; }
    geo.userData.pad = Math.max(geo.userData.pad, 14 / Math.max(matrix.getMaxScaleOnAxis(), 1e-3)); geo.boundingSphere.radius = geo.userData.r0 + geo.userData.pad; m.matrixWorld.copy(matrix);
    group.add(m); lods.make(m, group, 7 * geo.userData.r0 * matrix.getMaxScaleOnAxis()); return m; };
  await lods.ready;
  const [halt, lantern, lighthouse] = await Promise.all(['station', 'lantern', 'lighthouse'].map((n) => loadProp(n).catch(() => null)));

  // ----- the halts: three canopy bays in a row beside the line, on the lagoon side -----
  const back = [];
  if (halt) {
    const g = halt.geo; if (halt.size.z > halt.size.x) { g.rotateY(Math.PI / 2); g.computeBoundingBox(); halt.size = g.boundingBox.getSize(new THREE.Vector3()); }   // its length along x
    if (turn.station) { g.rotateY(Math.PI); g.computeBoundingBox(); }
    const lv = levels(g), deck = lv.filter((o) => o.y < halt.size.y * 0.5 && o.y > halt.size.y * 0.1)[0] || lv[0];
    const mat = propMaterial(sea, { map: halt.map, noVertexColor: true, glowFromMap: [0.66, 0.9, 0.10, 0.34], emit: 3.4, gain: 1.15 });
    out.haltInfo = { size: halt.size.toArray(), deck }; const lipMat = propMaterial(sea, {});
    for (const S of STATIONS) {
      const bays = 3, k = S.len / bays / (deck.x1 - deck.x0), depth = halt.size.z * k, y = PLATFORM.top - deck.y * k;
      // model axes: x along the platform, z across it (-z toward the track). In the world: along = the way the train goes
      const ax = new THREE.Vector3(S.dx, 0, S.dz), az = new THREE.Vector3(S.rx, 0, S.rz), ay = new THREE.Vector3(0, 1, 0);
      const edgeModel = -g.boundingBox.min.z * k;                      // from the model's middle to its track-side edge
      const mid = PLATFORM.eave + edgeModel, deck0 = mid + deck.z0 * k, deck1 = mid + deck.z1 * k;   // the stone deck's two edges, from the middle of the track
      for (let i = 0; i < bays; i++) { const along = (i - (bays - 1) / 2) * (S.len / bays);
        const m = new THREE.Matrix4().makeBasis(ax.clone().multiplyScalar(k), ay.clone().multiplyScalar(k), az.clone().multiplyScalar(k)).setPosition(S.x + S.dx * along + S.rx * mid, y, S.z + S.dz * along + S.rz * mid);
        add(g, mat, m, 'halt');
        lights.add(S.x + S.dx * along + S.rx * mid, PLATFORM.top + 2.3, S.z + S.dz * along + S.rz * mid, 0xffa550, 5.5, 1.1); }
      // the walk leaves from the platform's end, the one the train faces
      const e0 = S.len / 2 - 0.05, lat = (deck0 + deck1) / 2;
      back.push({ a: [S.x + S.dx * e0 + S.rx * lat, S.z + S.dz * e0 + S.rz * lat], via: [S.x + S.dx * (e0 + 17) + S.rx * lat, S.z + S.dz * (e0 + 17) + S.rz * lat] });
      out.halts.push({ S, k, depth, deck0, deck1 });
      // a timber boarding edge from the stone to the train's side, on its own posts
      const lip = new Builder(), T = (al, la, y) => [S.x + S.dx * al + S.rx * la, y, S.z + S.dz * al + S.rz * la], L0 = -S.len / 2, L1 = S.len / 2, y1 = PLATFORM.top, y0 = y1 - 0.12, la0 = PLATFORM.edge, la1 = deck0 + 0.03;
      const nl = Math.round(S.len / 0.24); let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < nl; i++) { const a0 = L0 + (i / nl) * (L1 - L0) + 0.012, a1 = L0 + ((i + 1) / nl) * (L1 - L0) - 0.012, q = 0.5 + 0.25 * rnd(), col = [WOOD[0] * q, WOOD[1] * q, WOOD[2] * q, 0];
        lip.boxBy((u, v, w) => T(u ? a1 : a0, w ? la1 : la0, v ? y1 : y0), (f) => (f === 'top' ? col : [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6, 0])); }
      lip.boxBy((u, v, w) => T(u ? L1 : L0, w ? la0 + 0.07 : la0 - 0.02, v ? y1 + 0.012 : y0 - 0.2), WOOD_D);                      // the edge board, with a worn brass strip
      lip.boxBy((u, v, w) => T(u ? L1 : L0, w ? la1 - 0.05 : la1 - 0.17, v ? y0 : y0 - 0.2), WOOD_D);
      for (let i = 0; i <= 9; i++) { const al = L0 + 0.35 + (i / 9) * (L1 - L0 - 0.7), la = la0 + 0.16, foot = T(al, la, 0); lip.post([foot[0], -(seaDepth(foot[0], foot[2]) + 0.4), foot[2]], [foot[0], y0, foot[2]], 0.075, WOOD_D, 7); lip.boxBy((u, v, w) => T(u ? al + 0.06 : al - 0.06, w ? la1 - 0.05 : la0 + 0.05, v ? y0 : y0 - 0.14), WOOD_D); }
      group.add(lip.mesh(lipMat, 'lip'));
    }
  } else for (const S of STATIONS) back.push({ a: [S.x + S.rx * 3.5 + S.dx * 13, S.z + S.rz * 3.5 + S.dz * 13], via: [S.x + S.rx * 3.5 + S.dx * 30, S.z + S.rz * 3.5 + S.dz * 30] });

  // ----- the islets -----
  const place = (prop, I, o) => { if (!prop) return null; const k = (I.R * 2 * (o.fit ?? 1)) / Math.max(prop.size.x, prop.size.z);
    const m = new THREE.Matrix4().makeRotationY((o.turn ?? 0) * Math.PI / 180).scale(new THREE.Vector3(k, k, k)).setPosition(I.x, -(o.sink ?? 0.5), I.z);
    const mat = propMaterial(sea, { map: prop.map, noVertexColor: true, glowFromMap: [0.5, 0.8, 0.30, 0.55], emit: o.emit ?? 3.4, gain: o.gain ?? 1.15 });
    const mesh = add(prop.geo, mat, m, I.name); out.islets.push({ I, k, mesh, size: prop.size.clone().multiplyScalar(k) }); return k; };
  const iL = ISLETS.find((i) => i.name === 'lantern'), iH = ISLETS.find((i) => i.name === 'lighthouse');
  const kL = place(lantern, iL, { turn: turn.lantern || iL.turn || 0, fit: 1.0, sink: 0.55 });
  const kH = place(lighthouse, iH, { turn: turn.lighthouse || iH.turn || 0, fit: 1.0, sink: 0.55, gain: iH.gain });
  if (kL) for (const [dx, dy, dz] of [[-2.6, 5.2, 0.6], [2.4, 5.6, -1.6], [0.4, 4.6, 2.6]]) lights.add(iL.x + dx, dy, iL.z + dz, 0xffa040, 5.0, 1.5);
  if (kH) { out.beacon = lights.add(iH.x, 13.5, iH.z, 0xffc070, 4.5, 0.8); }

  // ----- the boardwalks: from the back of each platform to the foot of its islet -----
  const b = new Builder();
  STATIONS.forEach((S, i) => { const I = i === 0 ? iL : iH, from = back[i], d = Math.hypot(I.x - from.via[0], I.z - from.via[1]), stop = I.R * (I.stop ?? 0.6);
    const to = [I.x - ((I.x - from.via[0]) / d) * stop, I.z - ((I.z - from.via[1]) / d) * stop];
    out.walks.push(boardwalk(b, lights, from.a, to, { via: from.via, y0: PLATFORM.top - 0.02, y1: I.walkEnd ?? 0.9, rise: 0.75 })); });
  const walkMat = propMaterial(sea, {}); out.walkMesh = b.mesh(walkMat, 'boardwalks'); group.add(out.walkMesh);
  return out;
}
