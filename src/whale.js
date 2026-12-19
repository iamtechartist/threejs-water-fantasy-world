// The star whale: a great dark whale with a night sky on its back, which swims one long round in the deep bay each time
// the tram goes round, and dives under the viaduct through an arch just as the tram comes over it.
//
// Its round is laid out beside the line: out on the open-sea side heading east, in under an arch, back west on the lagoon
// side, and out again under another arch. The body is one mesh bent along that path in the vertex shader (the spine is
// sixteen points handed over each frame), so it follows the curves like a living thing and never cuts a corner into a pier.
import * as THREE from 'three';
import { BEND } from './props.js';
import { trackAt, LAYOUT as L } from './world.js';
import { CYCLE } from './train.js';

export const WHALE = { len: 15, r: 1.3, y: -2.9, lane: 20, out: 30, reach: 26, archW: 13, archE: 27, over: 52, room: 5.6 };
const NS = 16;

// ---------- its round ----------
export function makeWhalePath() {
  const V = L.viaduct, arc = Math.PI * L.loop.R, sA = 2 * L.loop.half + arc * (V.u0 - 0.012), sB = 2 * L.loop.half + arc * (1 - V.u0 + 0.012);   // as the viaduct is laid out in track.js
  const span = (sB - sA) / Math.round((sB - sA) / V.span), mid = (k) => sA + (k + 0.5) * span;
  // Out at sea it keeps well off the viaduct (WHALE.out), where it shows best from the deck and the sea-side windows; in the
  // lagoon it keeps closer (WHALE.lane), clear of the mantas' rounds. Each turn meets the line square on, in the middle of an arch.
  const sW = mid(WHALE.archW), sE = mid(WHALE.archE), r = WHALE.lane, A = WHALE.reach, B = WHALE.out, H = Math.PI / 2;
  const runO = sE - sW - 2 * A, runI = sE - sW - 2 * r, qO = H * (A + B) / 2, qI = H * r, P = runO + runI + 2 * qO + 2 * qI, T = {};
  // q in metres along the round as drawn beside the line: [how far along the line, how far to its right]
  const beside = (q) => { q = ((q % P) + P) % P; let a;
    if (q < runO) return [sW + A + q, -B]; q -= runO;                                                        // out at sea, heading east
    if (q < qO) { a = (q / qO - 1) * H; return [sE - A + A * Math.cos(a), B * Math.sin(a)]; } q -= qO;        // a wide turn in toward the east arch
    if (q < qI) { a = (q / qI) * H; return [sE - r + r * Math.cos(a), r * Math.sin(a)]; } q -= qI;            // under it, and round to the west
    if (q < runI) return [sE - r - q, r]; q -= runI;                                                         // back west in the lagoon
    if (q < qI) { a = (1 - q / qI) * H; return [sW + r - r * Math.cos(a), r * Math.sin(a)]; } q -= qI;        // round and out under the west arch
    a = -(q / qO) * H; return [sW + A - A * Math.cos(a), B * Math.sin(a)]; };                                // and a wide turn back to the east
  const N = 2048, px = new Float32Array(N + 1), pz = new Float32Array(N + 1), pd = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) { const [s, lat] = beside((i / N) * P); trackAt(s, T); px[i] = T.x + T.rx * lat; pz[i] = T.z + T.rz * lat; pd[i] = i ? pd[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]) : 0; }
  const total = pd[N];
  // where it is d metres round: x, z and the way it heads
  function at(d, out = {}) { d = ((d % total) + total) % total; let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pd[m] <= d) lo = m; else hi = m; }
    const k = (d - pd[lo]) / (pd[hi] - pd[lo] || 1), dx = px[hi] - px[lo], dz = pz[hi] - pz[lo], l = Math.hypot(dx, dz) || 1;
    out.x = px[lo] + dx * k; out.z = pz[lo] + dz * k; out.dx = dx / l; out.dz = dz / l; return out; }
  const iE = Math.round(((runO + qO) / P) * N), dOver = pd[iE], speed = total / CYCLE;
  // how far round its middle is at timetable time tc: under the east arch at WHALE.over, some seconds after the tram has passed it
  const dAt = (tc) => dOver + speed * (tc - WHALE.over);
  const dist = (x, z) => { let m = 1e9; for (let i = 0; i < N; i += 2) { const q = Math.hypot(px[i] - x, pz[i] - z); if (q < m) m = q; } return m; };
  return { at, dAt, dist, total, speed, sW, sE };
}

// ---------- its body ----------
const PROFILE = [[0, 0], [0.015, 0.30], [0.05, 0.56], [0.10, 0.76], [0.18, 0.92], [0.28, 1.0], [0.40, 0.97], [0.52, 0.84], [0.64, 0.64], [0.76, 0.42], [0.86, 0.25], [0.93, 0.16], [0.955, 0.13]];
const prof = (u) => { for (let i = 1; i < PROFILE.length; i++) if (u <= PROFILE[i][0]) { const [u0, r0] = PROFILE[i - 1], [u1, r1] = PROFILE[i], k = (u - u0) / (u1 - u0), s = i === 1 ? Math.sqrt(k) : k * k * (3 - 2 * k); return r0 + (r1 - r0) * s; } return 0.13; };
const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
// half-width, height above the spine, depth below it (m) at u along the body
const section = (u) => { const r = prof(u) * WHALE.r, tail = sstep(0.68, 0.93, u);
  return [r * (1 - 0.42 * tail), r * (0.80 + 0.15 * sstep(0.04, 0.3, u) + 0.2 * tail), r * (1 - 0.06 * sstep(0.45, 0.6, u) + 0.12 * tail)]; };

function whaleGeometry() {
  const B = [], G = [], Nn = [], idx = [], Lb = WHALE.len;
  const push = (u, x, y, part, g0, g1, g2, n) => { B.push(u, x, y, part); G.push(g0, g1, g2, 0); Nn.push(n[0], n[1], n[2]); return B.length / 4 - 1; };
  // the body: rings from the nose to the notch of the tail
  const NU = 48, NA = 24, U1 = 0.955;
  for (let j = 0; j <= NU; j++) { const u = U1 * Math.pow(j / NU, 1.25), [w, top, bot] = section(u), e = 0.004, grow = (prof(Math.min(u + e, U1)) - prof(Math.max(u - e, 0))) * WHALE.r / (2 * e * Lb);
    for (let i = 0; i <= NA; i++) { const a = (i / NA) * Math.PI * 2 - Math.PI, sn = Math.sin(a), cs = Math.cos(a), h = cs >= 0 ? top : bot;      // a = 0 on the back, ±π under the belly
      const n = [sn / Math.max(w, 0.05), cs / Math.max(h, 0.05), 0], l = Math.hypot(n[0], n[1]) || 1; push(u, w * sn, h * cs, 0, u * Lb, a, Math.max(w, 0.12), [n[0] / l, n[1] / l, grow]); } }
  for (let j = 0; j < NU; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  // a sheet between a leading and a trailing edge: flukes and flippers. P(s, v) -> [u, x, y]
  const sheet = (NSp, NC, P, part) => { const base = B.length / 4;
    for (let i = 0; i <= NSp; i++) for (let j = 0; j <= NC; j++) { const s = i / NSp, v = j / NC, [u, x, y] = P(s, v); push(u, x, y, part, s, v, (v < 0.07 || v > 0.93 || s > 0.94) ? 1 : 0, [0, 1, 0]); }
    for (let i = 0; i < NSp; i++) for (let j = 0; j < NC; j++) { const a = base + i * (NC + 1) + j, b = a + 1, c = a + NC + 1, d = c + 1; idx.push(a, c, b, b, c, d); } };
  for (const side of [-1, 1]) {
    // a fluke: swept back from the tail stock to a fine tip
    sheet(10, 5, (s, v) => { const lead = 0.885 + 0.085 * Math.pow(s, 1.2), trail = 0.955 + 0.032 * Math.sqrt(s), u = lead + (trail - lead) * v;
      return [u, side * (0.08 + 2.25 * s), 0.07 * (1 - s) * Math.sin(v * Math.PI)]; }, 1);
    // a flipper: long, low on the flank, trailing back
    sheet(12, 4, (s, v) => { const lead = 0.245 + 0.20 * Math.pow(s, 0.8), chord = (0.064 * (1 - s) + 0.013) * (1 + 0.10 * Math.sin(s * 19)), u = lead + chord * v, [w, , bot] = section(0.27);
      return [u, side * (w * 0.905 - 0.06 + 1.78 * s), -bot * 0.42 - 0.15 * s + 0.05 * (1 - s) * Math.sin(v * Math.PI)]; }, 2);
  }
  // the small fin far back on the spine
  sheet(4, 3, (s, v) => { const u = 0.625 + 0.05 * s + 0.045 * v * (1 - 0.75 * s), top = section(u)[1]; return [u, 0, top - 0.04 + 0.44 * s * (1 - 0.35 * v)]; }, 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((B.length / 4) * 3), 3));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); g.setAttribute('aG', new THREE.Float32BufferAttribute(G, 4)); g.setAttribute('aN', new THREE.Float32BufferAttribute(Nn, 3)); g.setIndex(idx); return g;
}

// how far the body rises and falls as it swims (m) at u along it, and the flipper's beat at s along the flipper: the shader
// and the clearance check both use these numbers
export const SWIM = { base: 0.05, tail: 0.62, pow: 2.4, wave: 4.6, rate: 1.6, flip: 0.45 };

function whaleMaterial(sea) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    uniforms: { uCam: sea.shared.uCam, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uAbsorb: sea.shared.uAbsorb, uScatter: sea.shared.uScatter,
      uSpine: { value: Array.from({ length: NS }, () => new THREE.Vector3()) }, uGlowA: { value: new THREE.Color(0.12, 1.25, 1.5) }, uGlowB: { value: new THREE.Color(1.25, 0.42, 1.5) }, uGain: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 aB, aG; attribute vec3 aN; uniform vec3 uCam, uSpine[${NS}]; uniform float uTime, uMirror;
      varying vec3 vW, vN; varying vec4 vB, vG;
      ${BEND}
      vec3 spine(float f, out vec3 tn) { f = clamp(f, 0.0, ${(NS - 1).toFixed(1)} - 0.001); int i = int(floor(f)); float t = f - float(i);
        vec3 p0 = uSpine[max(i - 1, 0)], p1 = uSpine[i], p2 = uSpine[min(i + 1, ${NS - 1})], p3 = uSpine[min(i + 2, ${NS - 1})];
        vec3 b = p2 - p0, c = 2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3, d = -p0 + 3.0 * p1 - 3.0 * p2 + p3;
        tn = 0.5 * (b + 2.0 * c * t + 3.0 * d * t * t); return 0.5 * (2.0 * p1 + b * t + c * t * t + d * t * t * t); }
      void main() {
        float u = aB.x, ph = uTime * ${SWIM.rate.toFixed(2)};
        vec3 tn; vec3 P = spine(u * ${(NS - 1).toFixed(1)}, tn); vec3 F = -normalize(tn), R = normalize(cross(F, vec3(0.0, 1.0, 0.0))), Up = cross(R, F);
        float y = aB.z + (${SWIM.base.toFixed(2)} + ${SWIM.tail.toFixed(2)} * pow(u, ${SWIM.pow.toFixed(1)})) * sin(ph - u * ${SWIM.wave.toFixed(1)});      // the beat runs down the body to the flukes
        if (aB.w > 1.5 && aB.w < 2.5) y += sin(ph * 0.5 + 0.6) * ${SWIM.flip.toFixed(2)} * aG.x * aG.x;                      // the flippers row slowly
        vec3 w = P + R * aB.y + Up * y; vW = w; vN = R * aN.x + Up * aN.y + F * aN.z; vB = aB; vG = aG;
        vec3 q = uMirror > 0.5 ? w : seenThroughWater(w, uCam);
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; uniform vec3 uCam, uAbsorb, uScatter, uGlowA, uGlowB; uniform float uMirror, uTime, uGain;
      varying vec3 vW, vN; varying vec4 vB, vG;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main() { if (uMirror > 0.5) discard;
        vec3 N = vN / max(length(vN), 1e-5); if (!gl_FrontFacing) N = -N;
        float u = vB.x, back = max(N.y, 0.0), belly = max(-N.y, 0.0);
        vec3 body = mix(vec3(0.012, 0.020, 0.066), vec3(0.036, 0.075, 0.150), belly * 0.85) + vec3(0.030, 0.045, 0.095) * back;   // pale under, the dusk on its back
        vec3 glow = vec3(0.0);
        if (vB.w < 0.5) {
          float ang = vG.y, r = vG.z;
          // a night sky: stars thick on the back, thinning down the flanks, each with its own size, colour and slow twinkle
          for (int k = 0; k < 2; k++) { float sc = k == 0 ? 1.15 : 2.6; vec2 q = vec2(vG.x, ang * r) * sc + float(k) * 13.7, id = floor(q), f = fract(q);
            float rn = h21(id), rn2 = h21(id + 31.7); vec2 c = vec2(h21(id + 7.3), h21(id + 19.1)) * 0.56 + 0.22;
            float sz = (k == 0 ? 0.13 + 0.15 * rn2 : 0.09 + 0.08 * rn2), s = smoothstep(sz, 0.0, length(f - c)) * step(k == 0 ? 0.45 : 0.30, rn);
            s *= (0.55 + 0.45 * sin(uTime * (0.6 + 1.6 * rn2) + rn * 40.0)) * (k == 0 ? 4.2 : 2.2) * (0.25 + 0.75 * smoothstep(-0.75, 0.25, N.y));
            glow += mix(uGlowA, uGlowB, step(0.72, rn2)) * s + vec3(1.0, 0.95, 0.9) * s * s * 0.5; }
          // the line of lights along each flank: beads of light that run from head to tail
          float side = abs(abs(ang) - 1.72) * r, line = exp(-side * side / 0.02) * smoothstep(0.05, 0.12, u) * (1.0 - smoothstep(0.80, 0.93, u));
          glow += uGlowA * line * (0.9 + 3.2 * pow(0.5 + 0.5 * sin(vG.x * 2.4 - uTime * 2.2), 4.0));
          // the grooves of the throat, lit from within
          float thr = smoothstep(2.0, 2.5, abs(ang)) * smoothstep(0.03, 0.09, u) * (1.0 - smoothstep(0.34, 0.50, u));
          glow += uGlowA * thr * smoothstep(0.55, 0.95, cos(ang * 26.0)) * 1.1;
          // the eye
          vec2 e = vec2(vG.x - 1.55, (abs(ang) - 1.42) * r); glow += vec3(1.3, 1.2, 0.9) * smoothstep(0.11, 0.03, length(e));
        } else {
          float tip = vG.x, edge = max(vG.z, smoothstep(0.86, 1.0, tip));
          glow += uGlowA * (edge * 2.6 + smoothstep(0.80, 0.98, sin(vG.y * 15.0 + 1.0)) * tip * 0.9 + 0.10);                        // lit edges, and rays along the blade
        }
        { float rim = clamp(1.0 - abs(dot(N, normalize(uCam - vW))), 0.0, 1.0); glow += uGlowA * 0.16 * rim * rim; }                                              // a faint light round its outline
        vec3 c = body + glow * uGain;
        float d = max(-vW.y, 0.0); c = c * exp(-uAbsorb * d * 0.7) + uScatter * 0.25 * (1.0 - exp(-d * 0.12));
        gl_FragColor = vec4(c, 1.0); }`,
  });
}

export function makeWhale({ scene, sea, lights, path = makeWhalePath() }) {
  const mat = whaleMaterial(sea), mesh = new THREE.Mesh(whaleGeometry(), mat); mesh.frustumCulled = false; mesh.name = 'whale'; scene.add(mesh);
  // the light it carries: a soft teal pool on the sand, the towers and the piers it passes
  const lamp = lights ? [lights.add(0, WHALE.y, 0, new THREE.Color(0.10, 0.62, 0.72), 5.5, 0.9), lights.add(0, WHALE.y, 0, new THREE.Color(0.10, 0.62, 0.72), 4.0, 0.7)] : [];
  const S = mat.uniforms.uSpine.value, q = {}, state = { d: 0, x: 0, z: 0, dx: 1, dz: 0 };
  function update(t, tc) { const d = path.dAt(tc); state.d = d;
    for (let i = 0; i < NS; i++) { path.at(d + (0.5 - i / (NS - 1)) * WHALE.len, q); S[i].set(q.x, WHALE.y, q.z); }
    path.at(d, state);
    if (lamp[0]) { path.at(d + 3.2, q); lamp[0].pos.set(q.x, WHALE.y - 0.5, q.z); path.at(d - 3.6, q); lamp[1].pos.set(q.x, WHALE.y - 0.3, q.z); }
    return state; }
  return { mesh, material: mat, path, update, state, lamp, WHALE, SWIM, section };
}
