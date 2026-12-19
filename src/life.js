// Sea life besides the jellyfish: schools of small glowing fish circling in the pools, and manta rays gliding in the
// deep bay under the viaduct. Everything moves in the vertex shader or by one matrix each, so it costs next to nothing.
import * as THREE from 'three';
import { BEND } from './props.js';
import { seaDepth, trackDistance, STATIONS, ISLETS, LAYOUT as L } from './world.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- fish: a body and a tail, nose toward -z ----------
function fishGeometry() {
  const p = [0, 0, -0.5, 0, 0.16, -0.1, 0.07, 0, -0.1, 0, -0.14, -0.1, -0.07, 0, -0.1, 0, 0, 0.3, 0, 0.15, 0.52, 0, -0.15, 0.52];
  const i = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4, 5, 6, 7];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return g;
}
function fishMaterial(sea) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    uniforms: { uCam: sea.shared.uCam, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uAbsorb: sea.shared.uAbsorb },
    vertexShader: /* glsl */ `
      attribute vec4 aHome, aOrbit; attribute vec3 aTint;       // home: x, depth, z, size.  orbit: radius a, radius b, turns a second, where it starts
      uniform vec3 uCam; uniform float uTime, uMirror; varying vec3 vW, vCol; varying float vShade;
      ${BEND}
      void main(){
        float th = aOrbit.w + uTime * aOrbit.z, c = cos(th), s = sin(th);
        vec3 pos = vec3(aHome.x + aOrbit.x * c, -aHome.y + 0.05 * sin(th * 3.0 + aOrbit.w), aHome.z + aOrbit.y * s);
        vec2 fw = normalize(vec2(-aOrbit.x * s, aOrbit.y * c) * sign(aOrbit.z));   // the way it swims
        vec3 p = position * aHome.w; p.x += sin(uTime * 9.0 + aOrbit.w * 7.0 + position.z * 5.0) * 0.10 * aHome.w * smoothstep(-0.2, 0.5, position.z);   // the tail beats
        vec3 w = pos + vec3(-fw.y, 0.0, fw.x) * p.x + vec3(0.0, p.y, 0.0) - vec3(fw.x, 0.0, fw.y) * p.z;
        vW = w; vCol = aTint; vShade = 0.65 + 0.35 * normal.y;
        vec3 q = uMirror > 0.5 ? w : seenThroughWater(w, uCam);
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; uniform vec3 uCam, uAbsorb; uniform float uMirror; varying vec3 vW, vCol; varying float vShade;
      void main(){ if (uMirror > 0.5) discard; vec3 c = vCol * vShade * exp(-uAbsorb * max(-vW.y, 0.0) * 0.7); gl_FragColor = vec4(c, 1.0); }`,
  });
}

// ---------- manta: a wide wing that rolls along its span ----------
function mantaGeometry() {
  const NX = 16, NZ = 8, pos = [], info = [], idx = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const u = (i / NX) * 2 - 1, v = j / NZ, span = Math.abs(u);
    const chord = (1 - Math.pow(span, 1.6)) * 0.9 + 0.06, sweep = span * span * 0.55;                 // long in the middle, swept tips
    const z = -0.55 + sweep + v * chord * 1.1, thick = 0.13 * (1 - span) * Math.sin(v * Math.PI);
    pos.push(u, thick, z); info.push(u, v, span > 0.86 || v < 0.06 || v > 0.94 ? 1 : 0);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const base = pos.length / 3; for (let k = 0; k <= 8; k++) { const w = 0.03 * (1 - k / 8) + 0.004, z = 0.5 + k * 0.17; pos.push(-w, 0, z, w, 0, z); info.push(0, 1, 1, 0, 1, 1); }   // the tail
  for (let k = 0; k < 8; k++) { const a = base + k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3)); g.setIndex(idx); return g;
}
function mantaMaterial(sea, glow) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    uniforms: { uCam: sea.shared.uCam, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uAbsorb: sea.shared.uAbsorb, uScatter: sea.shared.uScatter, uGlowC: { value: new THREE.Color(...glow) }, uPhase: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aInfo; uniform vec3 uCam; uniform float uTime, uMirror, uPhase; varying vec3 vW, vInfo;
      ${BEND}
      void main(){
        vec3 p = position; float span = abs(aInfo.x), ph = uTime * 1.25 + uPhase;
        p.y += sin(ph - span * 2.2) * span * span * 0.42 + sin(ph * 0.5) * 0.05;       // the wing beat travels out to the tips
        p.x *= 1.0 - 0.10 * span * (0.5 + 0.5 * sin(ph - 1.2));
        if (position.z > 0.5) p.x += sin(ph * 0.7 - position.z * 2.0) * 0.08 * (position.z - 0.5);
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vInfo = aInfo;
        vec3 q = uMirror > 0.5 ? w.xyz : seenThroughWater(w.xyz, uCam);
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; uniform vec3 uCam, uAbsorb, uScatter, uGlowC; uniform float uMirror; varying vec3 vW, vInfo;
      void main(){ if (uMirror > 0.5) discard;
        float span = abs(vInfo.x), dots = smoothstep(0.75, 0.95, sin(vInfo.x * 26.0) * sin(vInfo.y * 15.0 + 1.0)) * (1.0 - span);
        float edge = max(vInfo.z, smoothstep(0.80, 0.97, span)) ;
        vec3 body = vec3(0.020, 0.030, 0.085) + vec3(0.02, 0.05, 0.10) * (1.0 - span);
        vec3 c = body + uGlowC * (edge * 1.5 + dots * 1.2);
        float d = max(-vW.y, 0.0); c = c * exp(-uAbsorb * d * 0.7) + uScatter * 0.25 * (1.0 - exp(-d * 0.12));
        gl_FragColor = vec4(c, 1.0); }`,
  });
}

export function makeLife({ scene, sea, jellies = [] }) {
  const rnd = rng(77), tmp = {}, ok = (x, z, min) => seaDepth(x, z) > min && trackDistance(x, z, tmp).d > 2.4 && !ISLETS.some((I) => Math.hypot(x - I.x, z - I.z) < I.R + 2.5);
  // ----- schools -----
  const TINTS = [[0.25, 1.5, 1.7], [0.35, 1.7, 1.3], [1.5, 0.55, 1.4], [0.6, 0.9, 1.9]];
  const fish = []; const school = (cx, cz, n) => { const tint = TINTS[Math.floor(rnd() * TINTS.length)], dir = rnd() < 0.5 ? -1 : 1, d0 = seaDepth(cx, cz);
    for (let i = 0, tries = 0; i < n && tries < n * 40; tries++) { const a = 1.2 + rnd() * 3.2, b = a * (0.5 + 0.5 * rnd()), ox = cx + (rnd() - 0.5) * 2.4, oz = cz + (rnd() - 0.5) * 2.4;
      let clear = true; for (let k = 0; k < 8 && clear; k++) clear = ok(ox + a * Math.cos(k * 0.785), oz + b * Math.sin(k * 0.785), 0.62);
      // and its round keeps out of every jelly's bell, sway and threads
      for (let k = 0; k < 24 && clear; k++) { const x = ox + a * Math.cos(k * 0.2618), z = oz + b * Math.sin(k * 0.2618); for (const J of jellies) if (Math.abs(J.x - x) < 3 && Math.abs(J.z - z) < 3 && Math.hypot(J.x - x, J.z - z) < J.R + J.amp + 0.4) { clear = false; break; } }
      if (!clear) continue; const depth = Math.min(d0 * 0.55, 0.26 + rnd() * (d0 - 0.5) * 0.6);
      fish.push({ home: [ox, depth, oz, 0.20 + 0.16 * rnd()], orbit: [a, b, dir * (0.5 + 0.35 * rnd()) / a, rnd() * 6.283], tint: tint.map((v) => v * (0.75 + 0.5 * rnd())) }); i++; } };
  for (const S of STATIONS) { school(S.x + S.rx * 12, S.z + S.rz * 12 - S.dz * 6, 16); school(S.x - S.rx * 8 + S.dx * 8, S.z - S.rz * 8 + S.dz * 8, 14); school(S.x - S.rx * 7 - S.dx * 22, S.z - S.rz * 7 - S.dz * 22, 12); school(S.x + S.rx * 9 + S.dx * 30, S.z + S.rz * 9 + S.dz * 30, 12); }
  for (const [x, z] of [[-6, -58], [7, -80], [246, 58], [234, 80], [15, -120], [226, -120], [120, 30], [72, -30], [168, 15], [120, 234], [40, 196], [205, 190]]) school(x, z, 12);
  const fg = fishGeometry(), n = fish.length, home = new Float32Array(n * 4), orbit = new Float32Array(n * 4), tint = new Float32Array(n * 3);
  fish.forEach((f, i) => { home.set(f.home, i * 4); orbit.set(f.orbit, i * 4); tint.set(f.tint, i * 3); });
  fg.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 4)); fg.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbit, 4)); fg.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  const fishMesh = new THREE.InstancedMesh(fg, fishMaterial(sea), n); fishMesh.frustumCulled = false; fishMesh.name = 'fish'; scene.add(fishMesh);

  // ----- mantas: slow circles in the deep bay (inside the viaduct's curve, clear of its piers and of the whale's round), one out in the lagoon -----
  const mg = mantaGeometry(), B = L.bay;
  const mantas = [{ cx: 96, cz: -176, r: 19, y: -2.6, span: 3.4, w: 0.058, ph: 0, glow: [0.15, 1.3, 1.6] }, { cx: 146, cz: -176, r: 19, y: -2.1, span: 2.7, w: -0.062, ph: 2.1, glow: [1.4, 0.35, 1.3] }, { cx: 120, cz: -34, r: 38, y: -0.86, bob: 0.1, span: 2.0, w: 0.04, ph: 4.0, glow: [0.3, 1.5, 1.2] }]
    .map((m) => { const mat = mantaMaterial(sea, m.glow); mat.uniforms.uPhase.value = m.ph; const mesh = new THREE.Mesh(mg, mat); mesh.frustumCulled = false; mesh.name = 'manta'; mesh.scale.setScalar(m.span); scene.add(mesh); return { ...m, mesh }; });
  function update(t) { for (const m of mantas) { const a = m.ph + t * m.w; m.mesh.position.set(m.cx + Math.cos(a) * m.r, m.y + (m.bob ?? 0.25) * Math.sin(t * 0.21 + m.ph), m.cz + Math.sin(a) * m.r); m.mesh.rotation.set(0, -a + (m.w > 0 ? Math.PI : 0), 0.10 * Math.sign(m.w)); } }
  update(0);
  return { fish: fishMesh, count: n, mantas, update };
}
