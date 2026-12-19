// Jellyfish made of light: a pulsing bell, a brighter heart inside it, four frilled arms and a skirt of long threads.
// One shape, drawn many times: small ones in beds under the water all along the line, which light up as the tram goes
// by; a shoal in the air that flies beside the tram all the way round; and enormous ones far off in the sky.
import * as THREE from 'three';
import { BEND } from './props.js';
import { seaDepth, trackDistance, trackAt, LEN, STATIONS, ISLETS, LAYOUT as L } from './world.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// The shape, bell radius 1, hanging parts below. A medusa, part by part:
//   0  the bell: a dome that curls under at its rim, the rim cut into sixteen scallops
//   4  the bell's inner skin, so the dome has a thickness of clear jelly, thickest at the crown
//   1  the stomach: a glowing drop hanging under the crown
//   2  four frilled mouth-arms from under it, each a twisting ribbon with ruffled edges
//   3  a skirt of fine tentacles from the rim, a few of them very long
// info = (part, how far along it, angle round the bell, length); side = which edge of a ribbon (-1, 0, 1)
const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
function jellyGeometry(lite = false) {
  const pos = [], nor = [], info = [], side = [], idx = []; const rnd = rng(3);
  const push = (p, n, part, along, th, len = 1, sd = 0) => { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); info.push(part, along, th, len); side.push(sd); return pos.length / 3 - 1; };
  const H = 0.82, A = Math.PI * 0.58, NL = 16, TAU = Math.PI * 2;
  // a dome: S = how wide, Hk = how tall. The scallops lie between the sixteen canals, each one drooping a little
  const dome = (part, S, Hk, NA, NU) => { const base = pos.length / 3;
    for (let j = 0; j <= NU; j++) { const u = j / NU, a = u * A, sc = sstep(0.74, 1, u);
      for (let i = 0; i <= NA; i++) { const th = (i / NA) * TAU, lobe = Math.cos(NL * th + Math.PI), r = (Math.sin(a) / Math.sin(A)) * S * (1 + 0.05 * sc * lobe), y = Math.cos(a) * H * Hk - 0.07 * sc * (0.5 - 0.5 * lobe) * S;
        push([Math.cos(th) * r, y, Math.sin(th) * r], [Math.cos(th) * Math.sin(a), Math.cos(a), Math.sin(th) * Math.sin(a)], part, u, th); } }
    for (let j = 0; j < NU; j++) for (let i = 0; i < NA; i++) { const a = base + j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1; idx.push(a, c, b, b, c, d); } };
  dome(0, 1, 1, lite ? 20 : 36, lite ? 8 : 14);
  dome(4, 0.90, 0.60, lite ? 14 : 24, lite ? 5 : 8);
  { // the stomach
    const NA = lite ? 8 : 12, NV = lite ? 5 : 8, base = pos.length / 3;
    for (let j = 0; j <= NV; j++) { const v = j / NV, r0 = 0.17 * Math.pow(Math.sin(Math.PI * v), 0.75) * (1 - 0.3 * v) + 0.012, y = 0.44 - 0.66 * v;
      for (let i = 0; i <= NA; i++) { const th = (i / NA) * TAU, r = r0 * (1 + 0.22 * Math.cos(4 * th) * Math.sin(Math.PI * v)); push([Math.cos(th) * r, y, Math.sin(th) * r], [Math.cos(th), 0.9 - 1.8 * v, Math.sin(th)], 1, v, th); } }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) { const a = base + j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1; idx.push(a, c, b, b, c, d); } }
  // the mouth-arms: ribbons three points across, winding as they hang, their two edges ruffled out of step
  for (let k = 0; k < 4; k++) { const th0 = (k / 4) * TAU + 0.4, len = 1.7 + 0.7 * rnd(), N = lite ? 9 : 20, base = pos.length / 3, y0 = -0.18;
    for (let j = 0; j <= N; j++) { const w = j / N, ph = th0 + w * 2.2, rc = 0.10 + 0.14 * w, wd = 0.125 * (1 - 0.6 * w) + 0.02, fr = 0.085 * (1 - 0.5 * w) * Math.min(1, w * 5);
      const cx = Math.cos(ph) * rc, cz = Math.sin(ph) * rc, tx = -Math.sin(ph), tz = Math.cos(ph), y = y0 - w * len;
      for (const e of [-1, 0, 1]) { const f = e * fr * Math.sin(w * 30 + k * 1.7 + (e > 0 ? 1.6 : 0)); push([cx + tx * wd * e + Math.cos(ph) * f, y, cz + tz * wd * e + Math.sin(ph) * f], [Math.cos(ph), 0, Math.sin(ph)], 2, w, th0, len, e); } }
    for (let j = 0; j < N; j++) for (let e = 0; e < 2; e++) { const a = base + j * 3 + e; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); } }
  // the tentacles: only their middle lines are set down here; they are given their width facing the eye when they are drawn
  const NT = lite ? 14 : 30;
  for (let k = 0; k < NT; k++) { const th = ((k + 0.5) / NT) * TAU + (rnd() - 0.5) * 0.12, q = rnd(), len = 1.5 + 2.9 * q * q + (k % 7 === 3 ? 1.4 : 0), N = lite ? 8 : 16, base = pos.length / 3, y0 = -0.225;
    for (let j = 0; j <= N; j++) { const w = j / N, r0 = 0.985 - 0.30 * w, c = [Math.cos(th) * r0, y0 - w * len, Math.sin(th) * r0];
      push(c, [Math.cos(th), 0, Math.sin(th)], 3, w, th, len, -1); push(c, [Math.cos(th), 0, Math.sin(th)], 3, w, th, len, 1); }
    for (let j = 0; j < N; j++) { const a = base + j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(idx);
  return g;
}

function jellyMaterial(sea, space) {
  return new THREE.ShaderMaterial({
    defines: space ? { SPACE: 1 } : {}, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uCam: sea.shared.uCam, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uAbsorb: sea.shared.uAbsorb, uGain: { value: space ? 0.36 : 1.0 }, uRate: { value: space ? 0.45 : 1.5 }, uTram: { value: new THREE.Vector4(0, 0, 0, 0) }, uAim: sea.shared.uTram, uClear: { value: 0 }, uViewH: VIEW_H },
    vertexShader: /* glsl */ `
      attribute vec4 aInfo; attribute vec3 aColor, aCore; attribute float aSeed, aSide;
      uniform vec3 uCam; uniform float uTime, uMirror, uRate, uClear, uViewH; uniform vec4 uTram, uAim;
      varying vec3 vW, vN, vCol, vCore; varying vec4 vInfo; varying float vWake, vFade, vSeed, vEdge, vThin;
      ${BEND}
      void main(){
        float ph = uTime * uRate * (0.75 + 0.5 * fract(aSeed * 7.31)) + aSeed * 6.2831;
        vec3 p = position; float part = aInfo.x, w = aInfo.y, th = aInfo.z, len = aInfo.w;
        float tall = mix(0.78, 1.26, fract(aSeed * 3.71)), trail = mix(0.70, 1.45, fract(aSeed * 5.37));    // no two alike: squat or tall, short-skirted or long
        bool domed = part < 0.5 || part > 3.5;
        float beat = sin(ph - (domed ? 0.9 * w : 0.0)), squeeze = max(beat, 0.0); squeeze *= squeeze * (3.0 - 2.0 * squeeze);   // the stroke runs from the crown down to the rim
        if (domed) {                           // the bell: the rim draws in and under, then opens slowly and the bell rises
          float rim = smoothstep(0.15, 1.0, w);
          p.xz *= 1.0 - 0.22 * rim * squeeze + 0.03 * rim * sin(ph * 2.0 + th * 3.0);
          p.y = p.y * tall + 0.11 * rim * squeeze - 0.05 * (1.0 - rim) * beat;
        } else if (part < 1.5) {               // the stomach rides with the crown
          p.xz *= 1.0 - 0.10 * squeeze; p.y = p.y * tall - 0.05 * beat;
        } else {                               // arms and tentacles trail and sway, more toward their ends, a moment behind the bell
          float k = part < 2.5 ? 0.10 : 0.20, lag = ph - w * 3.4, y0 = p.y + w * len;
          p.y = y0 * tall - w * len * trail;
          p.x += (sin(lag * 0.9 + th * 2.0) * k + sin(uTime * 0.31 + aSeed * 9.0 + w * 2.2) * 0.22) * w * len * trail;
          p.z += (cos(lag * 0.8 + th * 3.0) * k + cos(uTime * 0.27 + aSeed * 5.0 + w * 1.9) * 0.22) * w * len * trail;
          p.y += 0.07 * sin(lag) * w + 0.14 * squeeze * (1.0 - w);
          p.xz *= 1.0 - (part < 2.5 ? 0.08 : 0.21) * squeeze * (1.0 - w);
        }
        mat4 M = modelMatrix * instanceMatrix;
        vec4 wp = M * vec4(p, 1.0); vN = mat3(M) * normal; vThin = 1.0;
        if (part > 2.5 && part < 3.5) {        // a tentacle is a thread: it shows its width to the eye whichever way it is seen, and is never thinner than the picture can draw
          vec3 toC = uCam - wp.xyz; float dist = length(toC), size = length(M[0].xyz);
          vec3 sv = cross(toC / max(dist, 1e-3), normalize(mat3(M) * vec3(0.0, -1.0, 0.0))); float sl = length(sv);
          sv = sl > 0.06 ? sv / sl : normalize(mat3(M) * vec3(-sin(th), 0.0, cos(th)));
          float want = 0.017 * size * (1.0 - 0.55 * w), px = dist * 2.0 / (projectionMatrix[1][1] * uViewH), wd = max(want, 0.75 * px);
          vThin = want / wd; wp.xyz += sv * aSide * wd;
        }
        vW = wp.xyz; vCol = aColor; vCore = aCore; vInfo = aInfo; vSeed = aSeed; vEdge = aSide;
        vec3 c0 = (M * vec4(0.0, 0.0, 0.0, 1.0)).xyz, o = c0 - uTram.xyz; vWake = uTram.w > 0.0 ? exp(-dot(o.xz, o.xz) / (uTram.w * uTram.w)) : 0.0;   // how near the tram is to this one
        vFade = 1.0;
        if (uClear > 0.5) { // one that paces the tram: the part of it that hangs between the camera and the tram dims, and so does all of it when close enough to fill the picture
          vec3 toJ = wp.xyz - uCam, toT = uAim.xyz + vec3(0.0, 1.8, 0.0) - uCam; float dJ = length(toJ), dT = length(toT);
          float between = smoothstep(0.925, 0.985, dot(toJ, toT) / max(dJ * dT, 1e-3)) * (1.0 - smoothstep(dT - 3.0, dT + 1.0, dJ));
          vFade = (1.0 - 0.95 * between) * smoothstep(5.0, 13.0, length(c0 - uCam)); }
        #ifdef SPACE
        vec3 q = wp.xyz;
        #else
        vec3 q = uMirror > 0.5 ? wp.xyz : seenThroughWater(wp.xyz, uCam);
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uCam, uAbsorb; uniform float uMirror, uGain, uTime; uniform vec4 uTram;
      varying vec3 vW, vN, vCol, vCore; varying vec4 vInfo; varying float vWake, vFade, vSeed, vEdge, vThin;
      float jh(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float sq(float x) { return x * x; }
      void main(){
        if (uMirror > 0.5 && vW.y < 0.03) discard;
        vec3 V = normalize(uCam - vW), N = vN / max(length(vN), 1e-5);
        float part = vInfo.x, w = vInfo.y, th = vInfo.z, nv = clamp(abs(dot(N, V)), 0.0, 1.0), rim = pow(1.0 - nv, 1.7);   // clamped: a dot product a hair over 1 would make pow() of a negative number
        vec3 c;
        if (part < 0.5) {
          // The bell is clear jelly: it shows as a bright edge where the eye looks along its skin. In it, sixteen canals run from
          // the crown to the notches of the rim and a light travels down each; round the crown lie the four horseshoes every
          // medusa carries; the skin is freckled; and a bright canal runs round the rim.
          float canal = pow(0.5 + 0.5 * cos(th * 16.0), 14.0) * smoothstep(0.08, 0.34, w);
          float which = floor(th * 2.5465 + 0.5);                                              // 16 / 2 pi: which canal this is
          float run = pow(0.5 + 0.5 * sin(w * 13.0 - uTime * 1.6 + which * 2.4 + vSeed * 40.0), 6.0);
          float ring = exp(-sq((w - 0.93) / 0.045));
          float a4 = cos(th * 4.0 + vSeed * 6.0), shoe = exp(-sq((w - 0.29 - 0.07 * a4) / 0.05)) * smoothstep(-0.25, 0.45, a4);
          vec2 g = vec2(th * 4.4563, w * 10.0), id = floor(g), f = fract(g) - 0.5; float h = jh(id + floor(vSeed * 97.0));
          float spot = step(0.58, h) * smoothstep(0.24, 0.06, length(f - (vec2(jh(id + 3.1), jh(id + 7.7)) - 0.5) * 0.5)) * smoothstep(0.18, 0.42, w) * (1.0 - smoothstep(0.82, 0.95, w));
          c = vCol * (0.07 + 1.10 * rim + 0.55 * ring + 0.46 * canal * (0.35 + w) + 0.10 * spot)
            + vCore * (1.15 * shoe * (0.55 + 0.45 * nv) + 1.35 * canal * run * w + 0.55 * spot * (0.6 + 0.4 * sin(uTime * 1.3 + h * 40.0)));
        } else if (part < 1.5) {
          c = vCore * (0.20 + 0.70 * pow(nv, 1.4)) * (0.88 + 0.12 * sin(w * 26.0 - uTime * 2.0));                                   // the stomach glows from within: brightest seen through its middle
        } else if (part < 2.5) {
          float e = abs(vEdge), lace = 0.55 + 0.45 * sin(w * 48.0 + e * 4.0);                                                     // a frilled arm: lit lace at its edges, clear between
          c = mix(vCore, vCol, smoothstep(0.0, 0.75, w)) * (0.07 + 0.70 * e * e * lace) * (1.0 - smoothstep(0.72, 1.0, w));
        } else if (part < 3.5) {
          float bead = pow(0.5 + 0.5 * sin(w * vInfo.w * 15.0 - uTime * 1.2 + vSeed * 30.0 + th * 5.0), 8.0);                     // a tentacle: beads of light slipping down it, fading out at its end
          c = mix(vCol, vCore, 0.25) * (0.26 + 1.15 * bead) * (1.0 - w) * (1.0 - 0.5 * w) * (1.0 - vEdge * vEdge) * 1.5 * vThin;
        } else {
          c = vCol * (0.04 + 0.50 * rim + 0.05 * (0.5 + 0.5 * cos(w * 64.0)) * w);                                                // the inner skin, ringed with the muscle that closes the bell
        }
        #ifndef SPACE
        c *= exp(-uAbsorb * max(-vW.y, 0.0) * 0.6);
        #endif
        gl_FragColor = vec4(c * uGain * vFade * (uTram.w > 0.0 ? 0.62 + 1.25 * vWake : 1.0), 1.0);   // the gardens idle dim and light up as the tram goes by
      }`,
  });
}
const VIEW_H = { value: 800 };                                  // the picture's height in pixels, for the tentacles' least width

const PAIRS = [ // bell, heart (linear, brighter than white so the glow pass picks them up)
  [[0.10, 1.25, 1.60], [0.55, 1.50, 1.30]], [[1.55, 0.28, 1.30], [1.60, 0.75, 0.40]], [[0.10, 1.25, 1.60], [1.30, 0.40, 1.50]],
  [[1.55, 0.28, 1.30], [0.50, 0.60, 1.80]], [[0.62, 0.42, 1.85], [1.50, 0.50, 1.20]], [[0.20, 1.50, 1.10], [0.30, 1.20, 1.70]],
];

export function makeJellies({ scene, sea, lights, walks = [], keepOut = [], gone = null }) {
  const geo = jellyGeometry(true), rnd = rng(21), tmp = {}, T = {};
  // ----- under the water -----
  // a spot is good if a jelly there, drifting its metre or so, touches nothing: the track bed, an islet, a walk's posts, another jelly
  const spots = [], walkPts = walks.flatMap((w) => Array.from({ length: 48 }, (_, i) => w.P(i / 47)));
  const free = (x, z, room, minDepth = 0.75) => { const d = seaDepth(x, z), t = trackDistance(x, z, tmp);
    if (d < minDepth || t.d < 4.2) return 0; if (ISLETS.some((I) => Math.hypot(x - I.x, z - I.z) < I.R + 3)) return 0;
    if (walkPts.some((q) => Math.hypot(q[0] - x, q[2] - z) < 3.2)) return 0; if (keepOut.some((k) => Math.hypot(k[0] - x, k[1] - z) < k[2])) return 0;
    if (spots.some((q) => Math.hypot(q.x - x, q.z - z) < room)) return 0; return d; };
  // the gardens: beds of them on both sides of the line, all the way round, thick in places and thin in others, never empty
  for (let s = 0; s < LEN; s += 4.6) for (const side of [-1, 1]) {
    const lush = 0.5 + 0.5 * Math.sin(s * 0.0316 + side * 1.3) * Math.cos(s * 0.0117 + 2.0); if (rnd() > 0.34 + 0.58 * lush) continue;
    if (side > 0 && STATIONS.some((S) => { const ds = ((s - S.s + LEN * 1.5) % LEN) - LEN / 2; return ds > -S.len / 2 - 2 && ds < S.len / 2 + 2; })) continue;   // under the platform nobody would see them
    for (let tries = 0; tries < 6; tries++) { trackAt(s + (rnd() - 0.5) * 4, T); const lat = side * (4.8 + 6.4 * rnd() * rnd()), x = T.x + T.rx * lat, z = T.z + T.rz * lat, d = free(x, z, 2.4);
      if (d) { spots.push({ x, z, d, s, garden: true }); break; } } }
  // and pools of them: beside the halts, and in the open lagoon
  const cluster = (cx, cz, spread, count) => { for (let i = 0, tries = 0; i < count && tries < 400; tries++) {
    const a = rnd() * 6.283, r = spread * Math.sqrt(rnd()), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, d = free(x, z, 2.6);
    if (d) { spots.push({ x, z, d }); i++; } } };
  for (const S of STATIONS) { cluster(S.x + S.rx * 13 - S.dx * 4, S.z + S.rz * 13 - S.dz * 4, 9, 10); cluster(S.x - S.rx * 12 + S.dx * 12, S.z - S.rz * 12 + S.dz * 12, 9, 8); }
  cluster(L.loop.cx, -60, 44, 12); cluster(L.loop.cx, 70, 50, 14);
  const n = spots.length, seaMat = jellyMaterial(sea, false), sea_ = new THREE.InstancedMesh(geo, seaMat, n);
  seaMat.uniforms.uTram.value.w = 26;                                      // m: how far ahead of and behind the tram they wake
  const col = new Float32Array(n * 3), core = new Float32Array(n * 3), seed = new Float32Array(n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const items = spots.map((s, i) => {
    const pair = PAIRS[Math.floor(rnd() * PAIRS.length)], deep = s.d > 3, sd = rnd();
    const R = deep ? 0.42 + 0.5 * rnd() : Math.min(0.2 + 0.22 * rnd() * rnd() + (rnd() < 0.18 ? 0.16 : 0), s.d * 0.34);
    col.set(pair[0], i * 3); core.set(pair[1], i * 3); seed[i] = sd;
    const J = { ...s, R, sd, y: deep ? -(0.9 + 1.9 * rnd()) : -Math.min(s.d * 0.42, 0.25 + R * 1.1 + 0.5 * rnd() * (s.d - 0.7)), drift: 0.5 + rnd(), ph: rnd() * 6.283, tilt: rnd() * 6.283, amp: s.garden ? 0.45 : 0.75 };
    if (!s.garden || i % 3 === 0) J.light = lights.add(s.x, J.y, s.z, new THREE.Color(pair[0][0], pair[0][1], pair[0][2]).multiplyScalar(0.55), 0.9 + R * 3.2, 1);
    return J;
  });
  // those that would drift where the whale swims are taken out afterwards, so that every other one stays just where it was
  if (gone) for (const J of items) if (gone(J.x, J.z)) { J.off = true; if (J.light) J.light.on = 0; }
  // Fewer of them than there were, in drifts with open water between, not an even scatter: along the line they come and go in
  // long swells, and of the pools every other one stays. Those that stay are just where they were.
  items.forEach((J, i) => { const h = (i * 0.6180339887) % 1, keep = J.garden ? h < 0.16 + 0.52 * Math.pow(0.5 + 0.5 * Math.sin(J.s * 0.021 + 1.1), 2) : h < 0.6; if (!keep && !J.off) { J.off = true; if (J.light) J.light.on = 0; } });
  const live = items.filter((J) => !J.off);                                  // only these are drawn (the list itself stays whole: the fish were placed round all of them)
  live.forEach((J, k) => { const i = items.indexOf(J); if (i === k) return; col.copyWithin(k * 3, i * 3, i * 3 + 3); core.copyWithin(k * 3, i * 3, i * 3 + 3); seed[k] = seed[i]; }); sea_.count = live.length;
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3)); geo.setAttribute('aCore', new THREE.InstancedBufferAttribute(core, 3)); geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  sea_.frustumCulled = false; sea_.renderOrder = 1; sea_.name = 'jellies'; scene.add(sea_);

  // ----- in the sky: enormous ones far off, all round the horizon -----
  const sgeo = jellyGeometry(false), SP = L.spaceJellies, ns = SP.length, sky_ = new THREE.InstancedMesh(sgeo, jellyMaterial(sea, true), ns);
  const scol = new Float32Array(ns * 3), score = new Float32Array(ns * 3), sseed = new Float32Array(ns);
  const DEG = Math.PI / 180, giants = SP.map((g, i) => {
    const pair = PAIRS[g.pair % PAIRS.length]; scol.set(pair[0], i * 3); score.set(pair[1], i * 3); sseed[i] = g.seed;
    const a = g.az * DEG, el = g.el * DEG; return { ...g, x: Math.sin(a) * Math.cos(el) * g.dist, y: Math.sin(el) * g.dist, z: -Math.cos(a) * Math.cos(el) * g.dist };
  });
  sgeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(scol, 3)); sgeo.setAttribute('aCore', new THREE.InstancedBufferAttribute(score, 3)); sgeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sseed, 1));
  sky_.frustumCulled = false; sky_.renderOrder = -4; sky_.name = 'spaceJellies'; scene.add(sky_);

  // ----- the escort: a shoal of sky jellies that keeps the tram company all the way round -----
  // Each has a place beside the tram (so far ahead or behind, so far out, so high) and wanders a little round it. They
  // fly the line's own curve, outside everything that stands beside it: lower on the open-sea side, above the roofs,
  // walks and lamps on the lagoon side.
  const E = ESCORT, ne = E.length, egeo = jellyGeometry(false), escMat = jellyMaterial(sea, true), esc_ = new THREE.InstancedMesh(egeo, escMat, ne);
  escMat.uniforms.uGain.value = 0.80; escMat.uniforms.uRate.value = 1.15; escMat.uniforms.uClear.value = 1;
  const ecol = new Float32Array(ne * 3), ecore = new Float32Array(ne * 3), eseed = new Float32Array(ne);
  const escort = E.map((g, i) => { const pair = PAIRS[g.pair % PAIRS.length]; ecol.set(pair[0], i * 3); ecore.set(pair[1], i * 3); eseed[i] = (i * 0.618 + 0.21) % 1;
    const J = { ...g, pos: new THREE.Vector3(), ph: i * 2.399 };
    if (g.lit) J.light = lights.add(0, 5, 0, new THREE.Color(pair[0][0], pair[0][1], pair[0][2]).multiplyScalar(0.6), 2.2 + g.R * 2.2, 1);
    return J; });
  egeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(ecol, 3)); egeo.setAttribute('aCore', new THREE.InstancedBufferAttribute(ecore, 3)); egeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(eseed, 1));
  esc_.frustumCulled = false; esc_.renderOrder = 7; esc_.name = 'escort'; scene.add(esc_);
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4(), spin = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  // where one of the escort is at time t, given where the tram is (also used to check that it touches nothing)
  function escortAt(J, t, st, out = J.pos) {
    const s = st.s + J.ds + 3.0 * Math.sin(t * 0.11 + J.ph), lat = J.side * (J.lat + 2.0 * Math.sin(t * 0.071 + J.ph * 1.7)), h = J.h + 0.7 * Math.sin(t * 0.19 + J.ph * 2.3);
    trackAt(s, T); return out.set(T.x + T.rx * lat, T.y + h, T.z + T.rz * lat);
  }

  const wake = seaMat.uniforms.uTram.value;
  function update(t, train, viewH) {
    if (viewH) VIEW_H.value = viewH;
    const st = train ? train.state : null;
    if (st) { trackAt(st.s, T); wake.x = T.x; wake.y = T.y; wake.z = T.z; }
    for (let i = 0; i < live.length; i++) { const J = live[i];
      const x = J.x + (Math.sin(t * 0.07 * J.drift + J.ph) * 0.62 + Math.sin(t * 0.023 + J.ph * 2) * 0.38) * J.amp, z = J.z + Math.cos(t * 0.06 * J.drift + J.ph * 1.7) * J.amp;
      const beat = Math.sin(t * 1.5 * (0.75 + 0.5 * ((J.sd * 7.31) % 1)) + J.sd * 6.2831), y = J.y + 0.07 * Math.sin(t * 0.31 + J.ph) + 0.03 * beat;
      e.set(0.16 * Math.sin(t * 0.2 + J.tilt), J.tilt, 0.16 * Math.cos(t * 0.17 + J.tilt)); q.setFromEuler(e); p.set(x, y, z); sc.setScalar(J.R);
      m.compose(p, q, sc); sea_.setMatrixAt(i, m);
      if (J.light) { const dx = x - wake.x, dz = z - wake.z, near = Math.exp(-(dx * dx + dz * dz) / (wake.w * wake.w)); J.light.pos.set(x, y - J.R * 0.4, z); J.light.power = (0.55 + 0.2 * Math.max(beat, 0)) * (1 + 1.5 * near); }
    }
    sea_.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < ns; i++) { const G = giants[i];
      e.set(G.lean * DEG + 0.05 * Math.sin(t * 0.05 + i), i * 1.3, G.roll * DEG + 0.04 * Math.cos(t * 0.04 + i * 2)); q.setFromEuler(e);
      p.set(G.x + Math.sin(t * 0.011 + i * 2.1) * G.size * 0.5, G.y + Math.sin(t * 0.02 + i) * G.size * 0.25, G.z); sc.setScalar(G.size);
      m.compose(p, q, sc); sky_.setMatrixAt(i, m); }
    sky_.instanceMatrix.needsUpdate = true;
    if (st) { const lean = 0.42 * Math.min(1, st.v / 16);
      for (let i = 0; i < ne; i++) { const J = escort[i]; escortAt(J, t, st);
        // it leans into the way it goes, its threads trailing behind
        Z.set(-T.dx, 0, -T.dz); Y.copy(UP).multiplyScalar(Math.cos(lean)).addScaledVector(Z, -Math.sin(lean)).normalize(); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y);
        basis.makeBasis(X, Y, Z); q.setFromRotationMatrix(basis); spin.setFromAxisAngle(UP, J.ph + t * 0.05); q.multiply(spin);
        sc.setScalar(J.R); m.compose(J.pos, q, sc); esc_.setMatrixAt(i, m);
        if (J.light) { J.light.pos.copy(J.pos); J.light.pos.y -= J.R * 0.5; } }
      esc_.instanceMatrix.needsUpdate = true; }
  }
  update(0, null);
  return { sea: sea_, sky: sky_, escortMesh: esc_, items, giants, escort, escortAt, update };
}

// the escort's places beside the tram: ds = m ahead of (+) or behind (-) the middle of the train, side = -1 the open
// sea (left of the way it goes), +1 the lagoon, lat = m out from the line, h = m above the rails, R = bell radius
const ESCORT = [
  { ds: 30, side: -1, lat: 17.5, h: 8.2, R: 1.05, pair: 0, lit: true }, { ds: 13, side: -1, lat: 19, h: 10.5, R: 1.35, pair: 1 }, { ds: -3, side: -1, lat: 19, h: 8.0, R: 0.8, pair: 4, lit: true },
  { ds: -35, side: -1, lat: 18, h: 8.4, R: 0.9, pair: 2, lit: true },
  { ds: 22, side: 1, lat: 17, h: 12.4, R: 1.0, pair: 2, lit: true }, { ds: -12, side: 1, lat: 20, h: 13.6, R: 1.25, pair: 3, lit: true }, { ds: 38, side: 1, lat: 23, h: 14.8, R: 1.3, pair: 4 },
];
