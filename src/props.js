// Everything solid: one material for track, viaduct, stations, train and islets.
//  - colour per corner (rgb) with the kind of surface in alpha: 0 matte (stone, wood, paint), 0.3 a light (the colour
//    is what it gives off), 0.55 glossy (glazed paint, glass), 1 brass. Or a painted texture (the sculpted models).
//  - light: dusk sky from above, the sunset's warmth from its side, the water's bounce from below, the key light
//    (the planet's side), and the lamps and glowing sea life near the camera. A baked light map can replace the sky.
//  - below the waterline it is seen through water: each point is drawn where the bent line of sight shows it (the same
//    Snell bend the sand gets in sea.js), tinted by depth, with the net of focused light on what the light reaches.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { RIPPLE_GLSL, NGLOW } from './sea.js';
import { TILE } from './waves.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

// ---------- lighter stand-ins ----------
// A big model is drawn up to three times a frame: in the picture, in the water's mirror, and as a shape on the shadow sheet.
// Most of those times it is small, upside down in rippled water, or a blurred shadow, and its finest faces cannot be told
// apart. So each gets a lighter twin (the same points, about a sixth of the faces): the twin always throws the shadow, and
// stands in for the model in the picture once it is `far` metres off, and in the mirror from much nearer.
export const lods = { list: [], ready: MeshoptSimplifier.ready, v: new THREE.Vector3(),
  make(full, parent, far, keep = 0.16) {
    const geo = full.geometry; if (!geo.index || geo.index.count < 60000 || !MeshoptSimplifier.supported) return null;
    if (!geo.userData.lod) { const p = geo.attributes.position, pos = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); }
      const [idx] = MeshoptSimplifier.simplify(new Uint32Array(geo.index.array), pos, 3, Math.floor(geo.index.count * keep / 3) * 3, 0.04);
      const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(new THREE.BufferAttribute(idx, 1));
      if (!geo.boundingSphere) geo.computeBoundingSphere(); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox; geo.userData.lod = g; }
    const m = new THREE.Mesh(geo.userData.lod, full.material); m.name = full.name + ' (light)'; m.matrixAutoUpdate = false; m.matrix.copy(full.matrix); m.matrixWorld.copy(full.matrixWorld); m.renderOrder = full.renderOrder; m.frustumCulled = full.frustumCulled;
    full.layers.set(0); m.layers.set(1); parent.add(m); this.list.push({ full, lod: m, far }); return m; },
  // eye = where the camera is; k < 1 brings the change nearer (the mirror)
  apply(eye, k = 1) { for (const L of this.list) { this.v.copy(L.full.geometry.boundingSphere.center).applyMatrix4(L.full.matrixWorld); const light = this.v.distanceTo(eye) > L.far * k;
    L.full.visible = !light; if (light) L.lod.layers.enable(0); else L.lod.layers.disable(0); } },
};

export const BEND = /* glsl */ `
  // where a point under the water appears: same spot on the map, raised to the depth the bent sight line gives it
  vec3 seenThroughWater(vec3 p, vec3 cam) {
    if (p.y >= 0.0 || cam.y <= 0.0) return p;
    float h = max(cam.y, 0.05), d = -p.y, Lh = max(length(p.xz - cam.xz), 1e-3), lo = 0.0, hi = Lh;
    for (int i = 0; i < 12; i++) { float a = 0.5 * (lo + hi), b = Lh - a; if (a / sqrt(a * a + h * h) - 1.333 * b / sqrt(b * b + d * d) > 0.0) hi = a; else lo = a; }
    float a = 0.5 * (lo + hi);
    return vec3(p.x, -h * (Lh - a) / max(a, 1e-4), p.z);
  }`;

// the light on a surface that the sky, the sunset and the water give (no key light, no lamps)
export const AMBIENT_GLSL = /* glsl */ `
  uniform vec3 uAmbient;
  vec3 duskLight(vec3 N) {
    float up = N.y * 0.5 + 0.5;
    vec3 a = mix(vec3(0.030, 0.062, 0.075), uAmbient * 1.25, smoothstep(0.0, 1.0, up));         // the water's bounce below, the sky above
    float side = 1.0 - abs(N.y);
    a += vec3(0.30, 0.105, 0.085) * side * pow(max(dot(normalize(N.xz + 1e-5), uGlowDir.xz), 0.0), 1.5); // the sunset's side
    return a;
  }`;

export function propMaterial(sea, o = {}) {
  const defines = {};
  if (o.map) defines.MAP = 1; if (o.lightMap) defines.LIGHTMAP = 1; if (o.masonry) defines.MASONRY = 1; if (o.instanceColor) defines.ICOLOR = 1; if (o.noVertexColor) defines.NOVCOL = 1;
  if (o.glowFromMap) defines.GLOWMAP = 1; if (o.inside) defines.INSIDE = 1; if (o.glowCool) defines.GLOWCOOL = 1; if (o.glowRed) defines.GLOWRED = 1; if (o.city) defines.CITY = 1;
  return new THREE.ShaderMaterial({
    defines, side: o.side ?? THREE.DoubleSide, transparent: !!o.transparent, depthWrite: o.depthWrite ?? true,
    uniforms: { ...sea.shared, uMap: { value: o.map || null }, uLight: { value: o.lightMap || null }, uLightScale: { value: o.lightScale ?? 1 }, uGain: { value: o.gain ?? 1 },
      uKind: { value: o.kind ?? 0 }, uTint: { value: new THREE.Color(o.tint ?? 0xffffff) }, uEmit: { value: o.emit ?? 5.0 }, uKey: { value: o.key ?? 1 }, uOpacity: { value: o.opacity ?? 1 }, uCarInv: { value: new THREE.Matrix4() }, uGlowMap: { value: new THREE.Vector4(...(Array.isArray(o.glowFromMap) ? o.glowFromMap : [0.42, 0.80, 0.10, 0.34])) }, uLampY: { value: o.lampY ?? 3.1 }, uInside: { value: o.insideLight ?? 1 },
      uGlowCool: { value: new THREE.Vector4(...(Array.isArray(o.glowCool) ? o.glowCool : [0.10, 0.30, 0.35, 0.65])) }, uCool: { value: new THREE.Vector2(o.emitCool ?? 3.0, o.coolWake ?? 0) } },
    vertexShader: /* glsl */ `
      #ifndef NOVCOL
      attribute vec4 color;
      #endif
      uniform vec3 uCam; uniform float uMirror;
      varying vec3 vW, vN; varying vec2 vUv; varying vec4 vCol;
      ${BEND}
      void main(){
        mat4 M = modelMatrix;
        #ifdef USE_INSTANCING
        M = modelMatrix * instanceMatrix;
        #endif
        vec4 w = M * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(M) * normal); vUv = uv;
        #ifdef NOVCOL
        vCol = vec4(1.0, 1.0, 1.0, 0.0);
        #else
        vCol = color;
        #endif
        #ifdef ICOLOR
        vCol.rgb *= instanceColor;
        #endif
        vec3 p = uMirror > 0.5 ? w.xyz : seenThroughWater(w.xyz, uCam);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW, vN; varying vec2 vUv; varying vec4 vCol;
      ${RIPPLE_GLSL}
      ${SKY_GLSL}
      ${AMBIENT_GLSL}
      uniform sampler2D uMap, uLight, uCaust, uNoise; uniform float uLightScale, uGain, uMirror, uHaze, uCaustGain, uKind, uEmit, uKey, uOpacity;
      uniform vec3 uSunCol, uAbsorb, uScatter, uTint; uniform mat4 uCarInv; uniform float uLampY, uInside; uniform vec4 uGlowMap, uGlowCool; uniform vec2 uCool;
      float pHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      void main(){
        if (uMirror > 0.5 && vW.y < 0.03) discard;
        float depth = max(-vW.y, 0.0);
        if (depth > 0.04 && depth > floorAt(vW.xz).r + 0.25) discard;     // deep under the sand
        vec3 N = normalize(vN), V = normalize(uCam - vW);
        if (dot(N, V) < 0.0) N = -N;
        float kind = vCol.a + uKind;
        #ifdef MAP
        vec4 tx = texture2D(uMap, vUv); vec3 alb = tx.rgb * uTint;
        #else
        vec3 alb = vCol.rgb * uTint;
        #endif
        #ifdef MASONRY
        { // dressed stone: courses 0.42 m high, blocks about a metre long, every other course shifted, mortar between
          float row = floor(vUv.y / 0.42), bx = vUv.x / 0.95 + mod(row, 2.0) * 0.5 + pHash(vec2(row, 3.0)) * 0.3, blk = floor(bx);
          vec2 f = vec2(fract(bx), fract(vUv.y / 0.42));
          float mortar = smoothstep(0.0, 0.035, min(f.x, 1.0 - f.x)) * smoothstep(0.0, 0.07, min(f.y, 1.0 - f.y));
          float tone = pHash(vec2(blk, row));
          float up = step(0.6, abs(N.y));                                  // flat tops and soffits carry no courses
          alb *= mix(1.0, (0.84 + 0.30 * tone) * mix(0.62, 1.0, mortar), 1.0 - up);
          alb *= 0.93 + 0.14 * texture2D(uNoise, vUv * 0.31).r;
        }
        #endif
        vec3 col;
        if (kind > 0.2 && kind < 0.4) col = alb * uEmit;                   // a lamp: it shines by itself
        else {
          #ifdef LIGHTMAP
          vec3 l = texture2D(uLight, vUv).rgb; vec3 light = l * l * uLightScale;
          #else
          vec3 light = duskLight(N);
          #endif
          #ifdef INSIDE
          { // inside the car: the row of ceiling lamps, and the dusk through the windows
            vec3 q = (uCarInv * vec4(vW, 1.0)).xyz, Nc = normalize(mat3(uCarInv) * N), toL = vec3(-q.x, uLampY - q.y, 0.0);
            float dl = length(toL); toL /= max(dl, 1e-3);
            float under = 0.72 + 0.28 * cos(q.z * 3.14159);
            light = light * 0.6 + vec3(1.0, 0.60, 0.29) * uInside * (0.20 + 1.55 * max(dot(Nc, toL), 0.0) * under / (0.55 + dl * dl * 0.5));
          }
          #else
          float ndl = max(dot(N, uSunDir), 0.0);
          light += uSunCol * ndl * uKey * 0.9 + glowOn(vW, N) + beamOn(vW, N);
          #ifdef CITY
          light += cityGlow(vW, N);
          #endif
          #endif
          col = alb * light * uGain;
          if (kind > 0.4) {                                                // glossy paint and glass, or brass: they give the sky back
            vec3 R = reflect(-V, N); R.y = abs(R.y);
            float F = 0.04 + 0.96 * pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 5.0), spec = pow(max(dot(reflect(-V, N), uSunDir), 0.0), 120.0);
            #ifdef INSIDE
            if (kind > 0.8) { vec3 q2 = (uCarInv * vec4(vW, 1.0)).xyz; vec3 toL2 = normalize(mat3(inverse(uCarInv)) * vec3(-q2.x, uLampY - q2.y, 0.0));
              col = alb * light * 0.30 + alb * skyColor(R) * 0.75 + alb * vec3(1.0, 0.72, 0.42) * (pow(max(dot(reflect(-V, N), toL2), 0.0), 24.0) * 2.6 + 0.10); }
            #else
            if (kind > 0.8) col = alb * light * 0.45 + alb * (skyColor(R) * 1.3 + glowOn(vW, R) * 0.6) + alb * uSunCol * spec * 5.0;
            #endif
            else col += skyColor(R) * F * 0.85 + uSunCol * spec * 1.5;
          }
          #ifdef GLOWMAP
          { float lum = dot(tx.rgb, vec3(0.3, 0.6, 0.1)), warmth = tx.r - tx.b, lit = smoothstep(uGlowMap.x, uGlowMap.y, lum) * smoothstep(uGlowMap.z, uGlowMap.w, warmth);
            #ifdef GLOWRED
            lit *= smoothstep(-0.03, 0.07, tx.r - tx.g);                     // a lamp is redder than it is green; a sunlit leaf is not
            #endif
            col += tx.rgb * vec3(1.0, 0.82, 0.62) * lit * uEmit; }
          #endif
          #ifdef GLOWCOOL
          { // painted runes and crystals: the cold, bright parts of the picture shine, and more as the tram comes by
            float lum = dot(tx.rgb, vec3(0.3, 0.6, 0.1)), cool = min(tx.g, tx.b) - tx.r, m = smoothstep(uGlowCool.x, uGlowCool.y, cool) * smoothstep(uGlowCool.z, uGlowCool.w, lum);
            vec2 o = vW.xz - uTram.xz; float wake = exp(-dot(o, o) / 900.0) * step(0.0, uTram.w);
            col += tx.rgb * vec3(0.55, 1.0, 1.05) * m * uCool.x * (1.0 + uCool.y * wake); }
          #endif
        }
        if (vW.y > 0.0) col *= mix(0.72, 1.0, smoothstep(0.02, 0.22, vW.y));   // wet just above the waterline
        else if (uCam.y > 0.0) {
          vec3 Lw = normalize(-refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.75));
          float sinV = length(V.xz) / 1.333, pathView = depth / sqrt(1.0 - sinV * sinV), pathSun = depth / Lw.y;
          vec2 cuv = (vW.xz + Lw.xz / Lw.y * depth) / ${TILE.toFixed(1)};
          float focus = abs(log2(max(depth, 0.05) / 2.2));
          float c1 = texture2D(uCaust, cuv, focus * 0.35).r, c2 = texture2D(uCaust, mat2(0.80, -0.60, 0.60, 0.80) * cuv * 0.43 + 0.31, 1.8 + focus * 0.5).r;
          float caust = mix(1.0, c1 * mix(1.0, c2, 0.4), uCaustGain * smoothstep(0.0, 0.35, N.y + 0.25) * mix(0.55, 1.0, smoothstep(0.15, 1.0, depth)));
          caust = mix(caust, 1.0, smoothstep(60.0, 150.0, length(uCam - vW)));
          col *= 0.85 * mix(1.0, caust, 0.8) * exp(-uAbsorb * (pathView + pathSun * 0.5));
          col += uScatter * (1.0 - exp(-uHaze * (pathView + pathSun * 0.5) * vec3(0.7, 1.0, 1.25)));
        }
        gl_FragColor = vec4(col, uOpacity);
      }`,
  });
}

// ---------- a small kit for building things from points and faces, a colour per face ----------
export class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.count = 0; }
  // a flat four-sided face a, b, c, d (anticlockwise seen from outside), one colour [r, g, b, kind], uv per corner optional
  quad(a, b, c, d, col, uvs) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const P = [a, b, c, a, c, d], U = uvs ? [uvs[0], uvs[1], uvs[2], uvs[0], uvs[2], uvs[3]] : null;
    for (let i = 0; i < 6; i++) { this.p.push(P[i][0], P[i][1], P[i][2]); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2], col[3] ?? 0); if (U) this.uv.push(U[i][0], U[i][1]); else this.uv.push(0, 0); }
    this.count += 6;
  }
  tri(a, b, c, col) { this.quad(a, b, c, c, col); }
  // a box from its eight corners given as a function of (i, j, k) in {0, 1}
  boxBy(f, col, skip = '') {
    const q = (i, j, k) => f(i, j, k), C = typeof col === 'function' ? col : () => col;
    if (!skip.includes('b')) this.quad(q(0, 0, 0), q(0, 0, 1), q(1, 0, 1), q(1, 0, 0), C('bottom'));
    if (!skip.includes('t')) this.quad(q(0, 1, 0), q(1, 1, 0), q(1, 1, 1), q(0, 1, 1), C('top'));
    if (!skip.includes('f')) this.quad(q(0, 0, 1), q(0, 1, 1), q(1, 1, 1), q(1, 0, 1), C('front'));
    if (!skip.includes('k')) this.quad(q(0, 0, 0), q(1, 0, 0), q(1, 1, 0), q(0, 1, 0), C('back'));
    if (!skip.includes('l')) this.quad(q(0, 0, 0), q(0, 1, 0), q(0, 1, 1), q(0, 0, 1), C('left'));
    if (!skip.includes('r')) this.quad(q(1, 0, 0), q(1, 0, 1), q(1, 1, 1), q(1, 1, 0), C('right'));
  }
  box(x0, y0, z0, x1, y1, z1, col, skip) { this.boxBy((i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0], col, skip); }
  // a ball (for lamps): smooth normals
  ball(cx, cy, cz, r, col, seg = 12) {
    for (let i = 0; i < seg; i++) for (let j = 0; j < seg / 2; j++) {
      const P = (a, b) => { const th = (a / seg) * Math.PI * 2, ph = (b / (seg / 2)) * Math.PI; return [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)]; };
      const q = [P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i, j), P(i + 1, j + 1), P(i + 1, j)];
      for (const v of q) { this.p.push(cx + v[0] * r, cy + v[1] * r, cz + v[2] * r); this.n.push(v[0], v[1], v[2]); this.c.push(col[0], col[1], col[2], col[3] ?? 0); this.uv.push(0, 0); }
      this.count += 6;
    }
  }
  // a round post between two points
  post(a, b, r, col, seg = 8) {
    const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], L = Math.hypot(ax, ay, az) || 1, t = [ax / L, ay / L, az / L];
    const u0 = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let s = [t[1] * u0[2] - t[2] * u0[1], t[2] * u0[0] - t[0] * u0[2], t[0] * u0[1] - t[1] * u0[0]]; const sl = Math.hypot(...s); s = s.map((v) => v / sl);
    const u = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
    const ring = (c, k) => { const an = (k / seg) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an), d = [s[0] * cs + u[0] * sn, s[1] * cs + u[1] * sn, s[2] * cs + u[2] * sn]; return { p: [c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r], n: d }; };
    for (let k = 0; k < seg; k++) {
      const a0 = ring(a, k), a1 = ring(a, k + 1), b0 = ring(b, k), b1 = ring(b, k + 1);
      for (const v of [a0, a1, b1, a0, b1, b0]) { this.p.push(...v.p); this.n.push(...v.n); this.c.push(col[0], col[1], col[2], col[3] ?? 0); this.uv.push(0, 0); }
      this.count += 6;
    }
  }
  // Cut every face that crosses the height y into pieces that end on it. What is under the water is drawn where the bent
  // sight line shows it (seenThroughWater moves each corner), so a face with one corner on the sea bed and the next up at the
  // deck was stretched as a whole: its "under water" look reached metres above the water on a pier standing in the deep bay.
  cutAt(y) {
    const P = [], N = [], C = [], U = [], E = 1e-4, src = this, n = this.count;
    const push = (v) => { P.push(v.p[0], v.p[1], v.p[2]); N.push(v.n[0], v.n[1], v.n[2]); C.push(v.c[0], v.c[1], v.c[2], v.c[3]); U.push(v.u[0], v.u[1]); };
    const get = (i) => ({ p: src.p.slice(i * 3, i * 3 + 3), n: src.n.slice(i * 3, i * 3 + 3), c: src.c.slice(i * 4, i * 4 + 4), u: src.uv.slice(i * 2, i * 2 + 2) });
    const mid = (a, b) => { const t = (y - a.p[1]) / (b.p[1] - a.p[1]), m = (x, z) => x.map((v, k) => v + (z[k] - v) * t), q = { p: m(a.p, b.p), n: a.n, c: m(a.c, b.c), u: m(a.u, b.u) }; q.p[1] = y; q.c[3] = a.c[3]; return q; };
    for (let i = 0; i < n; i += 3) {
      const v = [get(i), get(i + 1), get(i + 2)], d = v.map((q) => q.p[1] - y), up = d.filter((x) => x > E).length, dn = d.filter((x) => x < -E).length;
      if (!up || !dn) { v.forEach(push); continue; }
      // turn the corners so that v[0] is the one alone on its side (or, with a corner on the line, one that is off it)
      let k = d.findIndex((x, j) => Math.abs(x) > E && Math.sign(x) !== Math.sign(d[(j + 1) % 3] || -x) && Math.sign(x) !== Math.sign(d[(j + 2) % 3] || -x));
      if (k < 0) k = d.findIndex((x) => Math.abs(x) > E);
      const a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], db = d[(k + 1) % 3], dc = d[(k + 2) % 3];
      if (Math.abs(db) <= E) { const m = mid(a, c); [a, b, m, m, b, c].forEach(push); }                      // b lies on the line: two pieces
      else if (Math.abs(dc) <= E) { const m = mid(a, b); [a, m, c, m, b, c].forEach(push); }
      else { const m1 = mid(a, b), m2 = mid(a, c); [a, m1, m2, m1, b, c, m1, c, m2].forEach(push); }          // a alone: its tip, and the four-sided rest as two
    }
    this.p = P; this.n = N; this.c = C; this.uv = U; this.count = P.length / 3; return this;
  }
  geometry() {
    if (!this.cut) { this.cut = true; this.cutAt(0); this.cutAt(-1.5); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
  mesh(material, name = '') { const m = new THREE.Mesh(this.geometry(), material); m.name = name; m.frustumCulled = false; m.layers.enable(1); return m; }
}

// ---------- the lamps and glowing things: the nearest ones light the sand and the models ----------
export function makeLights(sea) {
  const list = [], tmp = [];
  const add = (x, y, z, color, radius, power = 1) => { const L = { pos: new THREE.Vector3(x, y, z), color: new THREE.Color(color), radius, power, on: 1 }; list.push(L); return L; };
  function update(camera, focus) {
    const c = focus || camera.position; tmp.length = 0;
    for (const L of list) { if (L.on <= 0) continue; L.d = L.pos.distanceTo(c) - L.radius * 3; tmp.push(L); }
    tmp.sort((a, b) => a.d - b.d);
    const G = sea.shared.uGlow.value, C = sea.shared.uGlowCol.value;
    for (let i = 0; i < NGLOW; i++) {
      const L = tmp[i];
      if (!L) { G[i].set(0, 0, 0, 0); continue; }
      const fade = i < NGLOW - 4 ? 1 : Math.max(0, 1 - (L.d - (tmp[NGLOW - 5]?.d ?? L.d)) / Math.max(1, (tmp[Math.min(tmp.length - 1, NGLOW)]?.d ?? L.d + 1) - (tmp[NGLOW - 5]?.d ?? L.d)));   // the last few ease in and out
      G[i].set(L.pos.x, L.pos.y, L.pos.z, L.radius); C[i].set(L.color.r, L.color.g, L.color.b).multiplyScalar(L.power * L.on * fade);
    }
  }
  return { list, add, update };
}
