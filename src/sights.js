// The sights along the line: moon gates the tram runs through, rock islands hanging in the air with water falling off
// them into the sea, and a drowned city on the floor of the deep bay under the viaduct. The gates and islands are
// modelled pieces (public/models); the falls and the city are built here.
import * as THREE from 'three';
import { propMaterial, Builder, lods } from './props.js';
import { NCITY } from './sea.js';
import { loadProp } from './places.js';
import { trackAt, trackDistance, seaDepth, railHeight, LAYOUT as L } from './world.js';

const DEG = Math.PI / 180;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- water falling off an island ----------
// Not one sheet: it comes over the lip whole and clear, tears into ropes with air between them, the ropes into
// threads, the threads into drops. Everything falls at the pace gravity gives it: slow at the lip, fast at the foot.
function fallMaterial(sea, { seed = 0, thin = 0, rate, face, sunSide }) {
  return new THREE.ShaderMaterial({
    uniforms: { uNoise: sea.shared.uNoise, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uK: { value: new THREE.Vector4(seed, thin, rate, face) }, uSunSide: { value: sunSide } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    vertexShader: /* glsl */ `attribute float aDown; varying vec2 vUv; varying vec3 vW; varying float vDown;
      void main(){ vUv = uv; vDown = aDown; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; varying vec3 vW; varying float vDown; uniform sampler2D uNoise; uniform float uTime, uMirror, uSunSide; uniform vec4 uK;
      float sN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return texture2D(uNoise, (i + 0.5 + f) / 256.0).r; }
      float lN(vec2 p) { return texture2D(uNoise, p / 256.0).g; }
      // how much water hangs at this spot: ropes that stay where the lip puts them, surges coming down them, fine threads
      float field(float u, float fl, float down) {
        float ropes = sN(vec2(u * 7.0 + uK.x * 37.0, down * 1.6 + 3.0)) * 0.65 + sN(vec2(u * 17.0 + 9.0 + uK.x * 11.0, down * 3.0 + fl * 0.02)) * 0.35;
        float surge = sN(vec2(u * 3.0 + 11.0 + uK.x * 5.0, fl * 0.45));
        float threads = lN(vec2(u * 46.0, fl * 1.3)) * 0.6 + lN(vec2(u * 110.0 + 5.0, fl * 3.1)) * 0.4;
        return ropes * 0.60 + surge * 0.40 + (threads - 0.5) * 0.34 * mix(0.45, 1.0, down);
      }
      void main(){
        if (uMirror > 0.5 && vW.y < 0.03) discard;
        float u = vUv.x, down = clamp(vDown, 0.0, 1.0), fl = vUv.y - uTime * uK.z, e = 0.014;
        float h = field(u, fl, down), slope = field(u + e, fl, down) - field(u - e, fl, down);
        float thr = mix(0.36, 0.66, smoothstep(0.02, 0.9, down)) + uK.y;
        float body = smoothstep(thr - 0.09, thr + 0.09, h);
        float glass = (1.0 - smoothstep(0.0, 0.07, down)) * step(uK.y, 0.01);          // over the lip it is still one clear piece
        float ragged = sN(vec2(fl * 0.6, 5.0 + uK.x * 9.0));
        float edge = smoothstep(0.0, 0.05 + 0.24 * ragged * (1.0 - glass), u) * smoothstep(1.0, 0.95 - 0.24 * (1.0 - ragged) * (1.0 - glass), u);
        float alpha = mix(body * (0.70 + 0.30 * smoothstep(thr, thr + 0.25, h)), 0.50 + 0.40 * body, glass) * edge * smoothstep(0.0, 0.05, vUv.y);
        // lit like something round: the side of each rope toward the light is pale, the far side holds the dusk's blue
        float light = clamp(0.50 + (u - 0.5) * 0.5 * uSunSide - slope * 3.5 * uSunSide + (h - thr) * 0.9, 0.0, 1.0);
        vec3 col = mix(vec3(0.10, 0.17, 0.44), vec3(0.80, 0.72, 0.95), light);
        col = mix(col, mix(vec3(0.07, 0.26, 0.36), vec3(0.70, 0.74, 0.92), body * 0.75), glass * 0.85) * uK.w;
        gl_FragColor = vec4(col * alpha, alpha);
      }`,
  });
}

// lip = where it leaves the rock [x, y, z]; dir = the way it is thrown [dx, dz]; inland = the ground it runs over
// before the lip, as [metres back from the lip, height] nearest the lip last; half = half its width at the lip
function makeFall(group, sea, { lip, dir, inland, half = 0.9, seed = 0 }) {
  const d = new THREE.Vector2(dir[0], dir[1]).normalize(), side = new THREE.Vector2(-d.y, d.x), y0 = lip[1], G = 9.81, T = Math.sqrt((2 * y0) / G), THROW = 1.1 + 0.10 * y0;
  const sun = sea.shared.uSunDir.value, sh = Math.hypot(sun.x, sun.z) || 1, sunSide = (sun.x * side.x + sun.z * side.y) / sh, face = 0.62 + 0.26 * Math.max(0, (sun.x * d.x + sun.z * d.y) / sh);
  const spine = inland.map(([back, y]) => [-back, y]); const NL = spine.length; spine.push([0.12, y0 - 0.04]);
  const N = 34; for (let i = 1; i <= N; i++) { const k = i / N; spine.push([0.12 + 0.3 * Math.min(1, k * 4) + THROW * k, y0 * (1 - k * k)]); }   // k is time: thrown out steadily, dropping as its square
  let runLip = 0, runEnd = 0;
  const curtain = (out, scale, W) => {            // one curtain of it: out = how far in front it hangs, scale = how wide
    const pos = [], uv = [], down = [], idx = []; let run = 0;
    spine.forEach(([o, y], i) => {
      if (i) run += Math.hypot(o - spine[i - 1][0], y - spine[i - 1][1]) / Math.max(1, Math.sqrt(Math.max(y0 - y, 0.6)) * 0.9);   // v counts time, so everything stretches as it falls
      if (i === NL) runLip = run; runEnd = run;
      const k = Math.max(0, (i - NL) / (spine.length - 1 - NL)), wide = half * (1 + 0.30 * Math.min(1, i / (NL + 2)) + 1.05 * k) * scale, push = out * Math.min(1, Math.max(0, (i - NL + 1) / 4));
      for (let j = 0; j < W; j++) { const u = j / (W - 1), q = (u - 0.5) * 2 * wide, bow = 0.22 * half * (1 - (2 * u - 1) ** 2) * Math.min(1, Math.max(0, (i - NL + 2) / 3));
        pos.push(lip[0] + d.x * (o + bow + push) + side.x * q, y, lip[2] + d.y * (o + bow + push) + side.y * q); uv.push(u, run); down.push(i <= NL ? 0 : 1 - y / y0); }
      if (i) for (let j = 0; j < W - 1; j++) { const a = (i - 1) * W + j, b = a + W; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aDown', new THREE.Float32BufferAttribute(down, 1)); g.setIndex(idx); return g;
  };
  const gBack = curtain(0, 1, 11), gVeil = curtain(0.4, 0.78, 9), rate = (runEnd - runLip) / T;
  const add = (m, order) => { m.renderOrder = order; m.frustumCulled = false; group.add(m); return m; };
  add(new THREE.Mesh(gBack, fallMaterial(sea, { seed, rate, face, sunSide })), 6);
  add(new THREE.Mesh(gVeil, fallMaterial(sea, { seed: seed + 0.43, thin: 0.10, rate: rate * 1.12, face, sunSide })), 7);

  // the drops: each one leaves the lip, is thrown clear and falls on its own, drawn as a short streak along its path
  const quad = new THREE.PlaneGeometry(1, 1), rnd = rng(7 + Math.round(seed * 100));
  const inst = (n) => { const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    const sd = new Float32Array(n * 4); for (let i = 0; i < sd.length; i++) sd[i] = rnd(); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sd, 4)); g.instanceCount = n; return g; };
  const lipV = new THREE.Vector3(lip[0] + d.x * 0.2, y0, lip[2] + d.y * 0.2);
  add(new THREE.Mesh(inst(520), new THREE.ShaderMaterial({
    uniforms: { uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uLip: { value: lipV }, uDir: { value: d }, uP: { value: new THREE.Vector4(T, THROW / T, G, face) }, uHalf: { value: half } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime, uHalf; uniform vec3 uLip; uniform vec2 uDir; uniform vec4 uP; varying vec2 vQ; varying float vA;
      void main(){
        float T = uP.x * 1.10, tt = fract(aSeed.x + uTime / T) * T;
        float lat = (aSeed.y * 2.0 - 1.0); lat = sign(lat) * pow(abs(lat), 0.7);              // more of them toward the ragged edges
        vec2 sideV = vec2(-uDir.y, uDir.x);
        float vOut = uP.y * (0.55 + 1.1 * aSeed.z), vLat = lat * 0.45 * uHalf, vy0 = aSeed.w * 1.2;
        vec3 vel = vec3(uDir.x * vOut + sideV.x * vLat, -(vy0 + uP.z * tt), uDir.y * vOut + sideV.y * vLat);
        vec3 c = uLip + vec3(sideV.x * lat * uHalf * 1.25, 0.0, sideV.y * lat * uHalf * 1.25) + vec3(vel.x, 0.0, vel.z) * tt + vec3(0.0, -(vy0 * tt + 0.5 * uP.z * tt * tt), 0.0);
        float sp = length(vel), dist = length(cameraPosition - c);
        vec3 axis = vel / sp, right = normalize(cross(axis, cameraPosition - c));
        float len = 0.30 + sp * 0.050, wid = max(0.06 + 0.08 * aSeed.w, dist * 0.0011);
        vec3 w = c + axis * position.y * len + right * position.x * wid;
        vA = smoothstep(0.05, 0.35, tt) * step(0.0, c.y) * (0.40 + 0.5 * aSeed.z) * uP.w * min(1.0, (0.06 + 0.08 * aSeed.w) / wid * 1.6);
        vQ = position.xy * 2.0; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vQ; varying float vA;
      void main(){ float al = exp(-vQ.x * vQ.x * 3.0) * (1.0 - vQ.y * vQ.y) * vA; gl_FragColor = vec4(vec3(0.86, 0.82, 1.0) * al, al); }`,
  })), 7);

  // the boil: white water spreading where the fall lands
  const FR = 3.2 + 1.6 * half, foot = new THREE.Vector3(lip[0] + d.x * (0.42 + THROW), 0.04, lip[2] + d.y * (0.42 + THROW));
  const foam = add(new THREE.Mesh(new THREE.CircleGeometry(FR, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uNoise: sea.shared.uNoise, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror }, transparent: true, depthWrite: false, premultipliedAlpha: true,
    vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vP; uniform sampler2D uNoise; uniform float uTime, uMirror;
      void main(){ if (uMirror > 0.5) discard; float r = length(vP) / ${FR.toFixed(2)}, a = atan(vP.y, vP.x) / 6.2832;
        float n = texture2D(uNoise, vec2(a * 4.0, r * 0.9 - uTime * 0.16)).r * 0.6 + texture2D(uNoise, vP * 0.09 + uTime * 0.02).g * 0.5;
        float al = smoothstep(0.30 + 0.55 * r, 0.62 + 0.45 * r, n + 0.80 * (1.0 - r) * (1.0 - r)) * (1.0 - smoothstep(0.72, 1.0, r));
        gl_FragColor = vec4(vec3(0.70, 0.68, 0.90) * al, al); }`,
  })), 6);
  foam.position.copy(foot);

  // spray: short pale bursts where the water lands, and a little mist climbing off it
  add(new THREE.Mesh(inst(56), new THREE.ShaderMaterial({
    uniforms: { uNoise: sea.shared.uNoise, uTime: sea.shared.uTime, uMirror: sea.shared.uMirror, uFoot: { value: foot }, uDir: { value: d }, uHalf: { value: half } }, transparent: true, depthWrite: false, premultipliedAlpha: true,
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime, uHalf; uniform vec3 uFoot; uniform vec2 uDir; varying vec2 vQ; varying vec3 vK;
      void main(){
        float kind = step(0.62, aSeed.w);                                     // 0: a burst at the foot, 1: mist
        float life = fract(aSeed.x + uTime * mix(0.36, 0.10, kind) * (0.7 + 0.6 * aSeed.y));
        float ang = aSeed.z * 6.2832, rad = mix(0.3 + 2.0 * life, 0.6 + 2.4 * life, kind) * (0.5 + aSeed.y) * (0.6 + 0.5 * uHalf);
        vec3 c = uFoot + vec3(cos(ang) * rad, 0.0, sin(ang) * rad);
        c.y = mix(0.25 + 5.0 * life * (1.0 - life) * (0.4 + aSeed.y), 0.8 + life * (2.5 + 4.0 * aSeed.y), kind);
        c.xz += uDir * life * mix(0.5, 2.2, kind);
        float size = mix(1.0 + 1.8 * life, 1.9 + 3.4 * life, kind) * (0.6 + 0.5 * uHalf);
        vK = vec3(smoothstep(0.0, 0.12, life) * pow(max(1.0 - life, 0.0), 1.4) * mix(0.36, 0.085, kind), c.y + position.y * size, aSeed.z * 7.0);
        vQ = position.xy * 2.0;
        vec4 mv = viewMatrix * vec4(c, 1.0); mv.xy += position.xy * size; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vQ; varying vec3 vK; uniform sampler2D uNoise; uniform float uMirror;
      void main(){ if (uMirror > 0.5 && vK.y < 0.03) discard;
        float al = exp(-dot(vQ, vQ) * 3.4) * vK.x * (0.55 + 0.9 * texture2D(uNoise, vQ * 0.11 + vK.z).r) * smoothstep(-0.3, 0.5, vK.y);
        gl_FragColor = vec4(vec3(0.74, 0.74, 0.98) * al, al); }`,
  })), 8);
  return { foot, lip: lipV, dir: d, T, THROW, half, reach: FR };
}

// ---------- the drowned city ----------
const STONE = [0.66, 0.64, 0.62, 0], STONE_D = [0.46, 0.45, 0.46, 0], STONE_L = [0.80, 0.77, 0.72, 0], WIN = [0.95, 0.90, 0.50, 0.3], WIN_C = [0.45, 0.95, 0.92, 0.3];
function city() {
  const b = new Builder(), rnd = rng(1907), C = L.city, tmp = {}, lots = [], glow = [];   // glow: [x, y, z, reach, colour]
  // a point of a building standing at (x, z), turned by a: [across, up, along] -> world
  const frame = (x, z, a, base) => { const c = Math.cos(a), s = Math.sin(a); return (u, y, w) => [x + u * c + w * s, base + y, z - u * s + w * c]; };
  const floorAt = (x, z) => -(seaDepth(x, z) + 0.35);
  // a wall face between two corners on the ground line, from y0 to y1, with stone courses, and windows set in it
  const wall = (F, p0, p1, y0, y1, col, wins) => { const A = F(p0[0], y0, p0[1]), B = F(p1[0], y0, p1[1]), Cc = F(p1[0], y1, p1[1]), D = F(p0[0], y1, p0[1]), len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    b.quad(A, B, Cc, D, col, [[0, y0], [len, y0], [len, y1], [0, y1]]);
    if (!wins) return; const nx = (p1[1] - p0[1]) / len, nz = -(p1[0] - p0[0]) / len, out = 0.04;             // the face's outward side
    for (const [t, y, w, h, lit] of wins) { const cx = p0[0] + (p1[0] - p0[0]) * t + nx * out, cz = p0[1] + (p1[1] - p0[1]) * t + nz * out, ax = ((p1[0] - p0[0]) / len) * w / 2, az = ((p1[1] - p0[1]) / len) * w / 2, col2 = lit ? (lit > 1 ? WIN_C : WIN) : [0.03, 0.04, 0.07, 0];
      b.quad(F(cx - ax, y, cz - az), F(cx + ax, y, cz + az), F(cx + ax, y + h, cz + az), F(cx - ax, y + h, cz - az), col2);
      b.tri(F(cx - ax, y + h, cz - az), F(cx + ax, y + h, cz + az), F(cx, y + h + w * 0.55, cz), col2); } };   // a pointed head
  const windowsFor = (len, y0, y1, chance) => { const out = [], cols = Math.max(1, Math.floor(len / 2.1)), rows = Math.max(1, Math.floor((y1 - y0 - 1.0) / 2.5));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([(c + 0.5) / cols, y0 + 1.0 + r * 2.5, 0.62, 1.1, rnd() < chance ? (rnd() < 0.22 ? 2 : 1) : 0]); return out; };
  // a square tower: a shaft that narrows a little, a cornice, lit windows, and a roof (0 pyramid, 1 dome, 2 broken off)
  const tower = (x, z, a, w, h, roof) => { const base = floorAt(x, z), F = frame(x, z, a, base), top = w * 0.9, hw = w / 2, ht = top / 2;
    const ring = (y, half) => [[-half, -half], [half, -half], [half, half], [-half, half]].map((q) => [q[0], y, q[1]]);
    const lo = ring(0, hw), hi = ring(h, ht);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, wins = windowsFor(w, 0.6, h, 0.55), len = w;
      const A = F(...lo[j]), B = F(...lo[i]), Cc = F(...hi[i]), D = F(...hi[j]); b.quad(A, B, Cc, D, STONE, [[0, 0], [len, 0], [len, h], [0, h]]);
      const nx = [0, 1, 0, -1][i], nz = [-1, 0, 1, 0][i];                                                    // this face looks along (nx, nz)
      for (const [t, y, ww, hh, lit] of wins) { const u = (t - 0.5) * (w * 0.8), col2 = lit ? (lit > 1 ? WIN_C : WIN) : [0.03, 0.04, 0.07, 0];
        const P = (du, dy) => { const half = hw + (ht - hw) * ((y + dy) / h) + 0.04; return F(nx * half + (nz !== 0 ? (u + du) : 0), y + dy, nz * half + (nx !== 0 ? (u + du) : 0)); };
        b.quad(P(-ww / 2, 0), P(ww / 2, 0), P(ww / 2, hh), P(-ww / 2, hh), col2); b.tri(P(-ww / 2, hh), P(ww / 2, hh), P(0, hh + ww * 0.55), col2); } }
    // the cornice
    b.boxBy((i, j, k) => F((i ? 1 : -1) * (ht + 0.22), h + (j ? 0.34 : -0.16), (k ? 1 : -1) * (ht + 0.22)), (f) => (f === 'top' ? STONE_D : STONE_L));
    if (roof === 0) { const apex = F(0, h + 0.34 + top * 0.95, 0), r = ring(h + 0.34, ht + 0.1).map((q) => F(...q)); for (let i = 0; i < 4; i++) b.tri(r[(i + 1) % 4], r[i], apex, i % 2 ? STONE_D : [0.25, 0.34, 0.40, 0]); }
    else if (roof === 1) { const NR = 12, NS = 5, R = ht * 0.96, P = (i, j) => { const th = (i / NR) * Math.PI * 2, ph = (j / NS) * Math.PI / 2; return F(Math.cos(th) * R * Math.cos(ph), h + 0.34 + R * 1.15 * Math.sin(ph), Math.sin(th) * R * Math.cos(ph)); };
      for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) b.quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), i % 2 ? [0.22, 0.36, 0.40, 0] : [0.26, 0.42, 0.46, 0]); }
    return base + h; };
  // a row of columns with a beam along their heads; a few stand broken, without their beam
  const colonnade = (x, z, a, n, gap, h) => { const c = Math.cos(a), s = Math.sin(a); let run = [];
    const beam = () => { if (run.length < 2) { run = []; return; } const [x0, z0, y0] = run[0], [x1, z1] = run[run.length - 1], F = frame((x0 + x1) / 2, (z0 + z1) / 2, a, y0), half = Math.hypot(x1 - x0, z1 - z0) / 2 + 0.55;
      b.boxBy((i, j, k) => F((i ? 1 : -1) * half, h + (j ? 0.62 : 0), (k ? 1 : -1) * 0.52), (f) => (f === 'top' ? STONE_D : STONE_L)); run = []; };
    for (let i = 0; i < n; i++) { const px = x + c * gap * (i - (n - 1) / 2), pz = z - s * gap * (i - (n - 1) / 2), base = floorAt(px, pz), broken = rnd() < 0.22, hh = broken ? h * (0.3 + 0.4 * rnd()) : h;
      b.post([px, base, pz], [px, base + hh, pz], 0.42, STONE_L, 10); b.post([px, base, pz], [px, base + 0.45, pz], 0.62, STONE, 10); if (!broken) b.post([px, base + hh - 0.3, pz], [px, base + hh, pz], 0.58, STONE, 10);
      if (broken) beam(); else run.push([px, pz, base]); }
    beam(); };
  // a great round hall under a dome, ringed by columns: the heart of the place
  const rotunda = (x, z, R, h) => { const base = floorAt(x, z), F = frame(x, z, 0, base), NS = 20;
    for (let i = 0; i < NS; i++) { const a0 = (i / NS) * Math.PI * 2, a1 = ((i + 1) / NS) * Math.PI * 2, p0 = [Math.cos(a0) * R, Math.sin(a0) * R], p1 = [Math.cos(a1) * R, Math.sin(a1) * R];
      wall(F, p0, p1, 0, h, STONE, [[0.5, 0.8, 0.7, Math.min(1.6, h - 1.6), i % 2 ? 1 : (i % 4 ? 2 : 0)]]); }
    const NR = NS, NP = 7, P = (i, j) => { const th = (i / NR) * Math.PI * 2, ph = (j / NP) * Math.PI / 2; return F(Math.cos(th) * (R + 0.25) * Math.cos(ph), h + R * 0.92 * Math.sin(ph), Math.sin(th) * (R + 0.25) * Math.cos(ph)); };
    for (let i = 0; i < NR; i++) for (let j = 0; j < NP; j++) b.quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), (i + j) % 2 ? [0.20, 0.36, 0.42, 0] : [0.25, 0.42, 0.47, 0]);
    for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * Math.PI * 2, px = x + Math.cos(a) * (R + 2.4), pz = z + Math.sin(a) * (R + 2.4), bs = floorAt(px, pz); b.post([px, bs, pz], [px, base + h * 0.92, pz], 0.4, STONE_L, 10); b.post([px, bs, pz], [px, bs + 0.4, pz], 0.6, STONE, 10); }
    // steps round its foot
    for (let k = 0; k < 3; k++) { const r0 = R + 3.4 + (2 - k) * 0.8, y1 = 0.3 * (k + 1), NQ = 24; for (let i = 0; i < NQ; i++) { const a0 = (i / NQ) * Math.PI * 2, a1 = ((i + 1) / NQ) * Math.PI * 2; b.quad(F(Math.cos(a0) * r0, y1, Math.sin(a0) * r0), F(Math.cos(a1) * r0, y1, Math.sin(a1) * r0), F(Math.cos(a1) * r0, -1.2, Math.sin(a1) * r0), F(Math.cos(a0) * r0, -1.2, Math.sin(a0) * r0), STONE_D);
      b.quad(F(Math.cos(a1) * r0, y1, Math.sin(a1) * r0), F(Math.cos(a0) * r0, y1, Math.sin(a0) * r0), F(Math.cos(a0) * (r0 - 0.9), y1, Math.sin(a0) * (r0 - 0.9)), F(Math.cos(a1) * (r0 - 0.9), y1, Math.sin(a1) * (r0 - 0.9)), STONE_L); } }
    return base + h + R * 0.92; };
  // a free-standing arch across a street
  const arch = (x, z, a, w, h) => { const base = floorAt(x, z), F = frame(x, z, a, base), pw = w * 0.22, rise = (w - 2 * pw) / 2, N = 10;
    for (const sgn of [-1, 1]) b.boxBy((i, j, k) => F(sgn * (w / 2 - (i ? 0 : pw)), j ? h - rise : -0.8, (k ? 1 : -1) * 0.9), STONE);
    for (let i = 0; i < N; i++) { const a0 = (i / N) * Math.PI, a1 = ((i + 1) / N) * Math.PI, r0 = rise, r1 = rise + 1.1, y = h - rise;
      const P = (aa, r, k) => F(-Math.cos(aa) * r, y + Math.sin(aa) * r, k * 0.9);
      b.quad(P(a0, r0, 1), P(a1, r0, 1), P(a1, r1, 1), P(a0, r1, 1), i % 2 ? STONE : STONE_L); b.quad(P(a1, r0, -1), P(a0, r0, -1), P(a0, r1, -1), P(a1, r1, -1), i % 2 ? STONE : STONE_L);
      b.quad(P(a0, r1, 1), P(a1, r1, 1), P(a1, r1, -1), P(a0, r1, -1), STONE_L); b.quad(P(a1, r0, 1), P(a0, r0, 1), P(a0, r0, -1), P(a1, r0, -1), STONE_D); } };

  // ----- the plan: the rotunda in the middle, streets of towers round it, colonnades between, arches on the ways in -----
  // nothing stands under the viaduct's own band (its piers, and the jellies that drift beside it), and every roof
  // stays well below the mantas
  const roofMax = -C.clear, okSpot = (x, z, r) => { const t = trackDistance(x, z, tmp); if (t.d < 13.5 + r) return false; if (seaDepth(x, z) < C.minDepth) return false; return !lots.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + r + 1.2); };
  const tall = (x, z, want, roofH = 0.8) => Math.max(2.0, Math.min(want, roofMax - floorAt(x, z) - roofH));
  const [hx, hz] = C.heart; lots.push([hx, hz, 11.5]);
  const top = rotunda(hx, hz, 5.0, Math.max(2.6, Math.min(4.5, roofMax - floorAt(hx, hz) - 5.0 * 0.92)));
  const TEAL = [0.20, 1.0, 0.86], GOLD = [0.85, 0.95, 0.45];
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; glow.push([hx + Math.cos(a) * 9.5, floorAt(hx, hz) + 3.2, hz + Math.sin(a) * 9.5, 9.5, i === 1 ? GOLD : TEAL, 1.5]); }
  const lit = [];
  for (const blk of C.blocks) { const [cx, cz, spread, count] = blk;
    for (let i = 0, tries = 0; i < count && tries < 240; tries++) { const a = rnd() * 6.283, r = spread * Math.sqrt(rnd()), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, w = 3.4 + 2.6 * rnd();
      if (!okSpot(x, z, w * 0.75)) continue; lots.push([x, z, w * 0.75]);
      let roof = rnd() < 0.45 ? 0 : rnd() < 0.6 ? 1 : 2; const want = 4.0 + 5.5 * rnd() * rnd() + (rnd() < 0.25 ? 2.5 : 0), roofH = (r) => 0.4 + (r === 0 ? w * 0.86 : r === 1 ? w * 0.5 : 0);
      let h = tall(x, z, want, roofH(roof)); if (h < 3) { roof = 2; h = tall(x, z, want, roofH(2)); }
      tower(x, z, Math.atan2(z - hz, x - hx) + (rnd() - 0.5) * 0.5, w, h, roof); if (i % 2 === 0) lit.push([x, z]); i++; } }
  for (const [x, z] of lit) { const a = Math.atan2(hz - z, hx - x) + (rnd() - 0.5) * 1.2; glow.push([x + Math.cos(a) * 4.2, floorAt(x, z) + 2.4, z + Math.sin(a) * 4.2, 6.5, rnd() < 0.6 ? TEAL : GOLD, 1.25]); }
  for (const [x, z, a, n, gap, h] of C.colonnades) { let ok = true; for (let i = 0; i < n && ok; i++) { const px = x + Math.cos(a * DEG) * gap * (i - (n - 1) / 2), pz = z - Math.sin(a * DEG) * gap * (i - (n - 1) / 2); ok = okSpot(px, pz, 0.7); }
    if (!ok) continue; for (let i = 0; i < n; i++) lots.push([x + Math.cos(a * DEG) * gap * (i - (n - 1) / 2), z - Math.sin(a * DEG) * gap * (i - (n - 1) / 2), 0.9]); colonnade(x, z, a * DEG, n, gap, tall(x, z, h, 0.7)); }
  for (const [x, z, a, w, h] of C.arches) { if (!okSpot(x, z, w * 0.55)) continue; lots.push([x, z, w * 0.55]); arch(x, z, a * DEG, w, tall(x, z, h, 1.2)); }
  return { b, lots, top, glow };
}

// the highest ground of a model under each spot (cells of `cell` m), from its up-facing triangles
function topMap(geo, matrix, lo, hi, cell = 0.4) {
  const p = geo.attributes.position, nrm = geo.attributes.normal, map = new Map(), v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(matrix);
  for (let i = 0; i < p.count; i++) { n.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize(); if (n.y < 0.5) continue; v.fromBufferAttribute(p, i).applyMatrix4(matrix); if (v.y < lo || v.y > hi) continue;
    const k = Math.round(v.x / cell) + ',' + Math.round(v.z / cell), o = map.get(k); if (o === undefined || v.y > o) map.set(k, v.y); }
  return (x, z, reach = 1) => { let best = -1e9; const cx = Math.round(x / cell), cz = Math.round(z / cell); for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) { const o = map.get((cx + i) + ',' + (cz + j)); if (o !== undefined && o > best) best = o; } return best; };
}

export async function makeSights({ scene, sea, lights }) {
  const group = new THREE.Group(); group.name = 'sights'; scene.add(group);
  const out = { group, gates: [], islands: [], falls: [], city: null };
  const add = (geo, mat, matrix, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.matrixAutoUpdate = false; m.matrix.copy(matrix); m.layers.enable(1);
    // Left out of the picture when it is off screen. Its parts under the water are drawn where they appear to be, a little
    // off from where they are, so the ball it must fit inside is made that much bigger (14 m, deeper than any water here).
    if (!geo.boundingSphere) { geo.computeBoundingSphere(); geo.userData.r0 = geo.boundingSphere.radius; geo.userData.pad = 0; }
    geo.userData.pad = Math.max(geo.userData.pad, 14 / Math.max(matrix.getMaxScaleOnAxis(), 1e-3)); geo.boundingSphere.radius = geo.userData.r0 + geo.userData.pad; m.matrixWorld.copy(matrix);
    group.add(m); lods.make(m, group, 7 * geo.userData.r0 * matrix.getMaxScaleOnAxis()); return m; };
  await lods.ready;
  const [gate, island] = await Promise.all(['moon-gate', 'island'].map((n) => loadProp(n).catch((e) => { console.warn(n, e); return null; })));
  const T = {};

  // ----- the moon gates: each stands across the line, the rails running through its ring -----
  if (gate) { const G = L.gate, g = gate.geo;
    if (gate.size.x < gate.size.z) { g.rotateY(Math.PI / 2); g.computeBoundingBox(); gate.size = g.boundingBox.getSize(new THREE.Vector3()); }       // its width across the line
    const k = G.width / gate.size.x, mat = propMaterial(sea, { map: gate.map, noVertexColor: true, glowFromMap: [0.50, 0.80, 0.30, 0.55], glowRed: true, glowCool: G.cool, emit: 3.2, emitCool: G.emit, coolWake: G.wake, gain: 1.1 });
    out.gateInfo = { size: gate.size.toArray(), k };
    for (const q of L.gates) { trackAt(q.s, T); const y = T.y - G.sink;
      const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(T.rx, 0, T.rz).multiplyScalar(k), new THREE.Vector3(0, k, 0), new THREE.Vector3(-T.dx, 0, -T.dz).multiplyScalar(k)).setPosition(T.x, y, T.z);
      const mesh = add(g, mat, m, 'gate'); out.gates.push({ s: q.s, x: T.x, z: T.z, y, mesh });
      for (const sgn of [-1, 1]) {
        lights.add(T.x + T.rx * sgn * G.lamp[0], y + G.lamp[1], T.z + T.rz * sgn * G.lamp[0], 0xffa850, 4.2, 1.5);                        // its two lanterns
        lights.add(T.x + T.rx * sgn * G.rune[0], y + G.rune[1], T.z + T.rz * sgn * G.rune[0], 0x58f0e8, 4.6, 1.25); }                     // and the runes' own light on whatever passes
      lights.add(T.x, y + G.rune[2], T.z, 0x58f0e8, 4.6, 1.1); } }

  // ----- the islands in the air, and the water that falls from each -----
  if (island) { const g = island.geo, mat = propMaterial(sea, { map: island.map, noVertexColor: true, glowFromMap: [0.52, 0.82, 0.30, 0.55], glowRed: true, glowCool: [0.10, 0.30, 0.42, 0.70], emit: 3.0, emitCool: 2.6, gain: 1.7 });
    out.islandInfo = { size: island.size.toArray() };
    for (const I of L.islands) { const k = I.size / Math.max(island.size.x, island.size.z);
      const m = new THREE.Matrix4().makeRotationY(I.turn * DEG).scale(new THREE.Vector3(k, k, k)).setPosition(I.x, I.y, I.z);
      const mesh = add(g, mat, m, 'island'), H = island.size.y * k, R = (Math.max(island.size.x, island.size.z) * k) / 2;
      const rec = { ...I, k, H, R, mesh, top: I.y + H }; out.islands.push(rec);
      lights.add(I.x, I.y + H * 0.80, I.z, 0xffb060, R * 0.75, 1.5); lights.add(I.x, I.y + H * 0.28, I.z, 0x48e8d0, R * 0.6, 1.1);
      // the fall: find the rim on the side it leaves by, and the ground it crosses on its way there
      if (I.fall !== undefined) { const a = I.fall * DEG, d = [Math.sin(a), -Math.cos(a)], band = [I.y + H * (I.band?.[0] ?? 0.45), I.y + H * (I.band?.[1] ?? 0.72)], ground = topMap(g, m, band[0], band[1]);
        let rim = 0, yRim = 0; for (let r = R * 1.05; r > R * 0.2; r -= 0.2) { const y = ground(I.x + d[0] * r, I.z + d[1] * r, 1); if (y > band[0] && y < band[1]) { rim = r; yRim = y; break; } }
        if (rim) { const lip = [I.x + d[0] * (rim + 0.15), yRim + 0.05, I.z + d[1] * (rim + 0.15)], inland = [];
          for (const back of [3.4, 2.4, 1.5, 0.7]) { const y = ground(I.x + d[0] * (rim - back), I.z + d[1] * (rim - back), 1); inland.push([back + 0.15, (y > band[0] ? y : yRim) + 0.09]); }
          const f = makeFall(group, sea, { lip, dir: d, inland, half: I.half ?? 0.9, seed: out.falls.length * 0.29 }); rec.fall = f; out.falls.push(f); } } } }

  // ----- the drowned city -----
  if (L.city) { const c = city(); out.city = c; const mesh = c.b.mesh(propMaterial(sea, { masonry: true, city: true, emit: L.city.emit ?? 7, gain: 1.25 }), 'city'); mesh.layers.disable(1); group.add(mesh); out.cityMesh = mesh;
    const U = sea.shared.uCity.value, UC = sea.shared.uCityCol.value; c.glow.slice(0, NCITY).forEach((q, i) => { U[i].set(q[0], q[1], q[2], q[3]); UC[i].set(q[4][0], q[4][1], q[4][2]).multiplyScalar(q[5] * (L.city.glow ?? 1)); }); }

  // rings run out across the water from where each fall lands
  let last = -10, slot = 0, turnOf = 0;
  if (out.falls.length) sea.shared.uRipOn.value = 1;
  function update(t) { if (!out.falls.length || Math.abs(t - last) < 1.3) return; last = t; const f = out.falls[turnOf++ % out.falls.length];
    sea.shared.uRip.value[slot].set(f.foot.x + Math.sin(t * 3.1) * 1.0, f.foot.z + Math.cos(t * 2.3) * 1.0, t, 0.8); slot = (slot + 1) % 4; }
  out.update = update;
  return out;
}
