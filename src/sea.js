// The Sea Line's water: a sand floor seen through clear water, and the water's surface over it.
// The sand's depth comes from a picture (world.js) so the floor can be shaped.
//  - the floor does its own light: the key light through the water (absorbed by depth, red first), the shadow of
//    whatever stands in or floats on the water (drawn from the light's side into a small sheet that follows the
//    camera), the moving net of focused light, sand ripples, the pools of light under lamps and round the glowing
//    sea life, then the water between the floor and the eye
//  - the surface adds what the water mirrors: the sky by its own colour function (planet and clouds included),
//    objects from a mirrored camera, and the key light's glitter
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { TILE } from './waves.js';
export const NGLOW = 20;
export const NCITY = 14;                                // the drowned city's own lights: they never crowd the lamps above the water out of their list

// a disc of rings that get wider with distance: fine near the raft, reaching the horizon
function ringGeometry(rMax, rings, spokes, r0 = 0.5, heightFn = null) {
  const pos = [], idx = [];
  pos.push(0, heightFn ? heightFn(0, 0) : 0, 0);
  const k = Math.pow(rMax / r0, 1 / (rings - 1));
  for (let i = 0; i < rings; i++) {
    const r = r0 * Math.pow(k, i);
    for (let j = 0; j < spokes; j++) { const a = (j / spokes) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, heightFn ? heightFn(x, z) : 0, z); }
  }
  for (let j = 0; j < spokes; j++) idx.push(0, 1 + ((j + 1) % spokes), 1 + j);
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < spokes; j++) {
    const a = 1 + i * spokes + j, b = 1 + i * spokes + ((j + 1) % spokes), c = a + spokes, d = b + spokes;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

function noiseTexture(size = 256) {
  let s = 12345; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
  const d = new Uint8Array(size * size * 4); for (let i = 0; i < d.length; i++) d[i] = Math.floor(r() * 256);
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export const WATER = { // per metre, linear rgb: clear tropical water, pushed a little toward the concept's cyan
  absorb: new THREE.Vector3(0.52, 0.07, 0.028),
  scatter: new THREE.Vector3(0.004, 0.050, 0.150), // colour of deep water at dusk
  haze: 0.085, // how fast the deep colour builds up along a path (per m)
};

const COMMON = /* glsl */ `
  uniform vec3 uCam; uniform float uTime;
  uniform vec4 uTram;                                   // where the middle of the tram is, and how fast it goes (m/s)
  uniform sampler2D uWaves;
  vec4 waveAt(vec2 p) { return texture2D(uWaves, p / ${TILE.toFixed(1)}); }
  uniform sampler2D uDepth; uniform vec4 uDepthBox;
  vec2 floorAt(vec2 p) { return texture2D(uDepth, (p - uDepthBox.xy) * uDepthBox.zw).rg; } // depth (m), bare-sand mask
  // The lighthouse's beam: two shafts back to back from the lamp, turning slowly and tipped a little down so that they reach
  // the sea far out. uBeam = the lamp (w = how bright, 0 off), uBeamDir = the way one shaft points.
  uniform vec4 uBeam; uniform vec3 uBeamDir;
  const vec3 BEAM_COL = vec3(1.0, 0.84, 0.58);
  // how strongly the beam lights the point P (0 outside it); soft at the sides, weaker far out
  float beamAt(vec3 P) {
    if (uBeam.w <= 0.0) return 0.0;
    vec3 o = P - uBeam.xyz; float sd = dot(o.xz, uBeamDir.xz) < 0.0 ? -1.0 : 1.0; vec3 dir = vec3(uBeamDir.x * sd, uBeamDir.y, uBeamDir.z * sd);   // each shaft dips the way it points
    float al = dot(o, dir); if (al < 0.0 || al > 340.0) return 0.0;
    float r = length(o - dir * al), rad = 0.9 + al * 0.085;                                  // the light spreads wider than the bright core seen in the air
    float x = r / rad; if (x > 2.6) return 0.0;
    return exp(-x * x) * uBeam.w * smoothstep(2.0, 14.0, al) / (1.0 + al * al / 12000.0) * (1.0 - smoothstep(240.0, 340.0, al));
  }
  vec3 beamOn(vec3 P, vec3 N) { float b = beamAt(P); if (b <= 0.0) return vec3(0.0); return BEAM_COL * b * (0.25 + 0.75 * max(dot(N, normalize(uBeam.xyz - P)), 0.0)); }
  // lamps and glowing sea life: where each is (xyz, y < 0 under the water) and how far its light reaches; its colour
  uniform vec4 uGlow[${NGLOW}]; uniform vec3 uGlowCol[${NGLOW}];
  vec3 glowOn(vec3 P, vec3 N) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${NGLOW}; i++) { vec4 g = uGlow[i]; if (g.w <= 0.0) continue;
      vec3 d = g.xyz - P; float q = dot(d, d), r2 = g.w * g.w; if (q > r2 * 30.0) continue;
      sum += uGlowCol[i] * (max(dot(N, d) * inversesqrt(q + 1e-4), 0.0) * 0.75 + 0.25) / (1.0 + q / r2 * 4.0) * (1.0 - smoothstep(r2 * 16.0, r2 * 30.0, q)); }
    return sum;
  }
  // the drowned city glows from within: fixed lights on its streets, felt only deep down
  uniform vec4 uCity[${NCITY}]; uniform vec3 uCityCol[${NCITY}];
  vec3 cityGlow(vec3 P, vec3 N) {
    vec3 sum = vec3(0.0); if (P.y > -3.0) return sum;
    for (int i = 0; i < ${NCITY}; i++) { vec4 g = uCity[i]; if (g.w <= 0.0) continue;
      vec3 d = g.xyz - P; float q = dot(d, d), r2 = g.w * g.w; if (q > r2 * 9.0) continue;
      sum += uCityCol[i] * (max(dot(N, d) * inversesqrt(q + 1e-4), 0.0) * 0.7 + 0.3) / (1.0 + q / r2 * 3.0) * (1.0 - smoothstep(r2 * 5.0, r2 * 9.0, q)); }
    return sum;
  }
  // ----- the tram on the water -----
  uniform vec4 uCar[2];                                 // each car: where its middle is (x, z) and the way it points (x, z)
  uniform vec4 uCarH;                                   // each car's height above the water (x, y)
  uniform vec4 uHead; uniform vec3 uHeadDir;            // the headlamp: where it is (w = lit), and where it points
  uniform vec4 uWake; uniform vec3 uLoop;               // nose of the tram along the line, its speed, how much wake (0..1), length of the line; the loop's shape
  // light from the saloon windows on whatever lies beside the car, and the headlamp's beam ahead of it
  vec3 tramLight(vec3 P) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 2; i++) { vec2 o = P.xz - uCar[i].xy, f = uCar[i].zw; float al = abs(dot(o, f)), la = abs(dot(o, vec2(-f.y, f.x)));
      if (la > 16.0 || al > 22.0) continue;
      float h = (i == 0 ? uCarH.x : uCarH.y) + 2.2 - P.y, da = max(al - 4.9, 0.0), dl = max(la - 1.3, 0.0), d2 = da * da + dl * dl + h * h * 0.35;
      sum += vec3(1.0, 0.60, 0.27) * 1.5 * smoothstep(0.9, 2.1, la) / (1.0 + d2 * 0.34); }
    if (uHead.w > 0.0) { vec3 o = P - uHead.xyz; float d = length(o); if (d < 70.0) { float cone = smoothstep(0.80, 0.975, dot(o / d, uHeadDir));
      sum += vec3(1.0, 0.82, 0.55) * cone * 2.3 / (1.0 + d * d * 0.010) * (1.0 - smoothstep(40.0, 70.0, d)); } }
    return sum;
  }
  // where a spot is in the line's own terms: x = metres along it, y = metres to its lagoon side; across = that side's direction
  vec2 trackCoord(vec2 p, out vec2 across) {
    float cx = uLoop.x, R = uLoop.y, H = uLoop.z, S1 = 2.0 * H, S2 = S1 + 3.14159265 * R, S3 = S2 + 2.0 * H;
    if (p.y < -H) { vec2 e = p - vec2(cx, -H); float l = length(e) + 1e-4; across = -e / l; return vec2(S1 + R * atan(-e.y, -e.x), R - l); }
    if (p.y > H) { vec2 e = p - vec2(cx, H); float l = length(e) + 1e-4; across = -e / l; return vec2(S3 + R * atan(e.y, e.x), R - l); }
    if (p.x < cx) { across = vec2(1.0, 0.0); return vec2(H - p.y, p.x - (cx - R)); }
    across = vec2(-1.0, 0.0); return vec2(S2 + p.y + H, (cx + R) - p.x);
  }
  float wHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float sq(float x) { return x * x; }
  // The wake is three things, none of them a sheet: a strand of broken white along each rail, cut by eight wheels one after
  // another and spreading as it ages; bubbles drawn in between the rails behind the tail, soon gone; and the bow lines, which
  // on water this shallow stand at the angle set by the tram's speed against the speed of a wave (narrow when it runs fast,
  // opening as it slows). The white itself is a web of bubble walls that thins to strands and then to flecks.
  // Returns the slope it gives the water (xy), how much foam (z) and how fresh that foam is (w).
  // The water the tram stirs up lights up, as a warm sea does at night when it is disturbed: not a lit band but thousands of
  // separate points, each flaring as the tram reaches it and dying away in its own time. tramWake leaves their light in
  // gWakeGlow; gWakePx is how many metres of water one pixel covers there (set by the surface before it asks), so that points
  // too small to draw are left out instead of shimmering.
  uniform float uWakeGlow; const vec3 WAKE_GLOW = vec3(0.10, 0.95, 0.88);
  float gWakeGlow = 0.0, gWakePx = 0.05;
  float wkHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec4 tramWake(vec2 p) {
    gWakeGlow = 0.0;
    if (uWake.z <= 0.0) return vec4(0.0);
    vec2 across; vec2 tc = trackCoord(p, across); float la = abs(tc.y); if (la > 13.0) return vec4(0.0);
    float b = mod(uWake.x - tc.x + uWake.w, uWake.w); if (b > 120.0) return vec4(0.0);                 // metres behind the tram's nose
    float k = uWake.z, behind = max(b - 23.0, 0.0), on = smoothstep(0.0, 2.0, b), age = behind / max(uWake.y, 3.0);   // seconds since the tail left this water
    float built = smoothstep(0.0, 23.0, b), spread = sqrt(age);
    float rail = exp(-sq((la - 0.74) / (0.15 + 0.07 * built + 0.26 * spread))) * (0.45 + 0.45 * built) * exp(-age / 1.5);
    float mid = exp(-sq(la / (0.42 + 0.3 * spread))) * smoothstep(21.0, 25.5, b) * exp(-age / 0.55) * 0.6;
    float scraps = exp(-sq(la / (1.3 + 0.9 * spread))) * step(23.0, b) * exp(-age / 4.5) * 0.30;                              // what is left of it drifts for a while as scattered flecks
    float ang = min(3.1 / sqrt(max(sq(uWake.y) - 9.6, 9.6)), 0.75), bow = 1.0 + ang * b, stern = 1.0 + ang * behind;       // a wave here runs at about 3.1 m/s
    float crest = exp(-sq((la - bow) / (0.10 + 0.012 * b))) * exp(-b / 9.0) * 0.9;
    float f = (rail + mid + crest + scraps) * on * k, foam = 0.0, fresh = exp(-age / 1.6);
    vec2 slope = across * sign(tc.y) * (cos((la - bow) * 5.2) * exp(-sq((la - bow) / (0.45 + 0.05 * b))) * exp(-b / 40.0)
                                      + cos((la - stern) * 5.2) * exp(-sq((la - stern) / (0.45 + 0.05 * behind))) * exp(-behind / 40.0) * step(23.0, b) * 0.8) * on * k * 0.55;
    if (uWakeGlow > 0.0) {
      float since = b / max(uWake.y, 3.0), env = exp(-sq(la / (1.25 + 0.75 * spread))) * (0.3 + 0.7 * built) * on * k;       // seconds since the nose reached this water
      if (env > 0.02) for (int o = 0; o < 2; o++) {
        float cell = o == 0 ? 0.17 : 0.46, rad = 0.24; vec2 g = tc / cell, id = floor(g), fr = fract(g);
        float r1 = wkHash(id + float(o) * 7.7), r2 = wkHash(id + 17.3), r3 = wkHash(id + 41.7), seen = smoothstep(0.6, 1.8, 2.0 * rad * cell / gWakePx);
        if (r1 < 0.5 || seen <= 0.0) continue;
        float born = since - r3 * 0.6, life = o == 0 ? 0.35 + 0.9 * r2 : 0.8 + 2.8 * r2 * r2; if (born < 0.0) continue;
        float dot_ = 1.0 - smoothstep(rad * 0.25, rad, length(fr - (0.26 + 0.48 * vec2(r2, r3))));
        gWakeGlow += dot_ * seen * env * smoothstep(0.0, 0.12, born) * exp(-born / life) * (0.7 + 1.5 * r3) * (0.75 + 0.25 * sin(uTime * (3.0 + 6.0 * r2) + r1 * 50.0));
      }
    }
    if (f > 0.015) {
      float warp = wNoise(tc * 0.8 + 7.1) - 0.5, stretch = mix(1.1, 2.3, smoothstep(0.0, 2.5, age));                       // fresh foam is drawn out along the rails
      vec2 q = vec2(tc.x * stretch, tc.y * 4.6) + warp * 1.5;
      float n1 = wNoise(q), n2 = wNoise(q * 2.6 + vec2(3.7, uTime * 0.45)), n3 = wNoise(q * 6.1 - vec2(uTime * 0.3, 1.9));
      float web = (1.0 - abs(2.0 * n1 - 1.0)) * 0.55 + (1.0 - abs(2.0 * n2 - 1.0)) * 0.30 + n3 * 0.15, th = 1.0 - 0.66 * min(f, 1.1);
      foam = smoothstep(th, th + 0.16, web) * min(1.0, f * 3.0) * (0.62 + 0.38 * n3);
      slope += (across * (n1 - 0.5) + vec2(-across.y, across.x) * (n2 - 0.5)) * min(f, 1.0) * 1.5;                          // and the water under it is still boiling
    }
    return vec4(slope, foam, fresh);
  }
  // rings spreading from where something hit the water (x, z, time it happened, strength), at about 1 m/s
  uniform vec4 uRip[4];
  uniform float uRipOn;
  vec2 ringSlope(vec2 p) {
    vec2 s = vec2(0.0);
    if (uRipOn < 0.5) return s;
    for (int i = 0; i < 4; i++) {
      float age = uTime - uRip[i].z;
      if (age < 0.0 || age > 6.0 || uRip[i].w <= 0.0) continue;
      vec2 d = p - uRip[i].xy; float r = length(d) + 1e-4, front = 1.05 * age + 0.2;
      float env = exp(-pow((r - front) / (0.3 + 0.22 * age), 2.0)) * exp(-age * 0.75) * uRip[i].w;
      s += (d / r) * cos((r - front) * 9.0) * env * 0.6;
    }
    return s;
  }
  // white water where it landed: a patch in the middle and a ring just behind the first wave. Foam is bubbles in
  // clumps: full cover while it is thick, then gaps open and it breaks into islands that shrink away.
  float fHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float ringFoam(vec2 p) {
    float f = 0.0;
    if (uRipOn < 0.5) return f;
    for (int i = 0; i < 4; i++) {
      float age = uTime - uRip[i].z;
      if (age < 0.0 || age > 5.0 || uRip[i].w <= 0.0) continue;
      float r = length(p - uRip[i].xy), w = uRip[i].w;
      f += w * (exp(-pow(r / (0.42 + 0.25 * age), 2.0)) * exp(-age * 0.8) * 1.15 + exp(-pow((r - (0.2 + 0.62 * age)) / (0.1 + 0.07 * age), 2.0)) * exp(-age * 1.5) * 0.9);
    }
    if (f < 0.02) return 0.0;
    vec2 q = p + 0.1 * vec2(fNoise(p * 2.7 + 7.3), fNoise(p * 2.7 + 21.1));
    float n = 0.5 * fNoise(q * 6.0) + 0.3 * fNoise(q * 14.0 + 3.7) + 0.2 * fNoise(q * 33.0 + 9.1);
    float th = 1.0 - 1.25 * f;
    return smoothstep(th, th + 0.2, n) * min(1.0, f * 4.0) * 0.94;
  }
`;
export const RIPPLE_GLSL = COMMON;

export function makeSea(renderer, { sunDir, sunColor, waves, depthMap, skyU }) {
  const noise = noiseTexture();

  // sun's-side silhouette of everything floating: the shadow sheet for the sand
  const SH = 1024, shadowRT = new THREE.WebGLRenderTarget(SH, SH, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true });
  const SPAN = 70, shadowCam = new THREE.OrthographicCamera(-SPAN, SPAN, SPAN, -SPAN, 1, 600);
  const shadowTarget = new THREE.Vector3(0, 0, 0);
  shadowCam.position.copy(shadowTarget).addScaledVector(sunDir, 220); shadowCam.lookAt(shadowTarget); shadowCam.updateMatrixWorld(); shadowCam.updateProjectionMatrix();
  shadowCam.layers.set(1);
  const shadowMat = new THREE.Matrix4().multiplyMatrices(shadowCam.projectionMatrix, shadowCam.matrixWorldInverse);
  // whatever is under the water is moved up to where its sunbeam left the surface, so its shadow falls where the bent beam does
  const silhouette = new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: sunDir }, uDepth: { value: depthMap.tex }, uDepthBox: { value: depthMap.box } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `uniform vec3 uSunDir; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
      if (w.y < 0.0) { vec3 Lw = normalize(-refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.75)); w.xz += Lw.xz / Lw.y * (-w.y); w.y = 0.0; }
      gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `uniform sampler2D uDepth; uniform vec4 uDepthBox; varying vec3 vW;
      void main(){ if (-vW.y > texture2D(uDepth, (vW.xz - uDepthBox.xy) * uDepthBox.zw).r - 0.02) discard;   // buried in the sand: casts nothing
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }`,
  });

  // mirrored camera for what the water reflects
  const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  const reflCam = new THREE.PerspectiveCamera();
  const reflMat = new THREE.Matrix4();
  const clipPlane = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.03)];

  const shared = {
    ...skyU,
    uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uWaves: { value: waves.tex }, uCaust: { value: waves.caust },
    uSunCol: { value: sunColor }, uShadow: { value: shadowRT.texture }, uShadowMat: { value: shadowMat },
    uNoise: { value: noise }, uAbsorb: { value: WATER.absorb }, uScatter: { value: WATER.scatter }, uHaze: { value: WATER.haze },
    uRefl: { value: reflRT.texture }, uReflMat: { value: reflMat }, uCaustGain: { value: 1.25 }, uDebug: { value: 0 },
    uDepth: { value: depthMap.tex }, uDepthBox: { value: depthMap.box }, uMirror: { value: 0 }, uRip: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -100, 0)) }, uRipOn: { value: 0 },
    uGlow: { value: Array.from({ length: NGLOW }, () => new THREE.Vector4(0, 0, 0, 0)) }, uGlowCol: { value: Array.from({ length: NGLOW }, () => new THREE.Vector3()) }, uAmbient: { value: new THREE.Vector3(0.10, 0.13, 0.30) },
    uTram: { value: new THREE.Vector4(0, 0, 0, -1) }, uWakeGlow: { value: 1 }, uBeam: { value: new THREE.Vector4(0, 0, 0, 0) }, uBeamDir: { value: new THREE.Vector3(1, 0, 0) },
    uCar: { value: [new THREE.Vector4(0, 0, 0, 1), new THREE.Vector4(0, 0, 0, 1)] }, uCarH: { value: new THREE.Vector4(0, 0, 0, 0) }, uHead: { value: new THREE.Vector4(0, 0, 0, 0) }, uHeadDir: { value: new THREE.Vector3(0, 0, -1) },
    uWake: { value: new THREE.Vector4(0, 0, 0, 1) }, uLoop: { value: new THREE.Vector3(0, 100, 100) },
    uCity: { value: Array.from({ length: NCITY }, () => new THREE.Vector4(0, 0, 0, 0)) }, uCityCol: { value: Array.from({ length: NCITY }, () => new THREE.Vector3()) },
  };

  // ---------- the sand ----------
  const floorSpec = {
    uniforms: shared,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW;
      ${COMMON}
      uniform vec3 uSunDir, uSunCol, uAbsorb, uScatter, uAmbient; uniform float uHaze, uCaustGain, uDebug;
      uniform sampler2D uCaust, uShadow, uNoise; uniform mat4 uShadowMat;
      float n1(vec2 p) { return texture2D(uNoise, p).r; }
      float nS(vec2 p) { vec2 x = p * 256.0 - 0.5, i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return textureLod(uNoise, (i + 0.5 + f) / 256.0, 0.0).r; } // smooth, for big soft shapes
      float seaDepthAt(vec2 p) { return max(floorAt(p).r, 0.02); }
      void main(){
        float bare = 1.0;
        #ifdef ANALYTIC
        // This pixel is a spot E on the water's surface. The line of sight bends down into the water there (Snell,
        // through the ripples at that spot) and meets the sand almost underneath. That bending is why far shallows
        // look like flat patches of colour on the sea, never like shapes standing in it.
        vec3 E = vW, toCam = uCam - E; float dist = length(toCam); vec3 V = toCam / dist;
        vec4 wv = waveAt(E.xz);
        vec2 slope = (wv.xy + wv.zw * 0.6) * (1.0 - smoothstep(60.0, 220.0, dist)) + ringSlope(E.xz);
        vec3 Tw = refract(-V, normalize(vec3(-slope.x, 1.0, -slope.y)), 0.75);
        Tw.y = min(Tw.y, -0.3);
        vec2 run = Tw.xz / -Tw.y;
        float depth = seaDepthAt(E.xz); depth = seaDepthAt(E.xz + run * depth);
        vec2 q = E.xz + run * depth;
        vec2 fl = floorAt(q); depth = max(fl.r, 0.02); bare = fl.g;
        vec3 P = vec3(q.x, -depth, q.y);
        float wet = 1.0, pathView = depth * length(Tw) / -Tw.y;
        #else
        vec3 P = vW;
        float depth = max(-P.y, 0.0);
        vec3 toCam = uCam - P; float dist = length(toCam); vec3 V = toCam / dist;
        vec3 E = P + V * (depth / max(V.y, 0.03));
        vec4 wv = waveAt(E.xz);
        vec2 slope = wv.xy + wv.zw * 0.6;
        float wet = smoothstep(0.0, 0.08, depth);
        vec2 q = P.xz - slope * depth * 0.30 * wet;
        float sinV = length(V.xz) / 1.333, pathView = depth / sqrt(1.0 - sinV * sinV);
        #endif

        // in-water directions (Snell, n = 1.33)
        vec3 Lw = normalize(-refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.75));
        float pathSun = depth / Lw.y;

        // shadow of the floating things: back up the sun's ray to the surface, then look in the sheet
        vec3 S = vec3(q.x, P.y, q.y) + Lw * (depth / Lw.y);
        if (P.y > 0.0) S = P;
        vec4 sc = uShadowMat * vec4(S, 1.0); vec2 suv = sc.xy * 0.5 + 0.5;
        float inS = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
        // a shadow thrown through a metre of moving water has no hard edge: read the sheet well blurred, more so the deeper the sand
        float lit = mix(1.0, texture2D(uShadow, suv, 1.4 + depth * 0.8).r, inS);
        lit = smoothstep(0.0, 1.0, lit);

        // the net of focused sunlight
        vec2 cuv = (q + Lw.xz / Lw.y * depth) / ${TILE.toFixed(1)};
        float focus = abs(log2(max(depth, 0.05) / 2.2));
        float c1 = 1.0, caust = 1.0;
        vec3 sand = vec3(0.86, 0.80, 0.66) * 0.97;
        if (dist < 110.0 && depth < 14.0) { // the fine things are only worked out where they can be seen
          c1 = texture2D(uCaust, cuv, focus * 0.35).r;
          vec2 cuv2 = mat2(0.80, -0.60, 0.60, 0.80) * cuv * 0.43 + 0.31;
          float c2 = texture2D(uCaust, cuv2, 1.8 + focus * 0.5).r;
          caust = c1 * mix(1.0, c2, 0.4);
          caust = mix(1.0, caust, uCaustGain * wet * mix(0.55, 1.0, smoothstep(0.15, 1.0, depth)));
          caust = mix(caust, 1.0, smoothstep(40.0, 110.0, dist));
          // sand: pale, with wind-drawn ripples and a soft mottle
          float mott = n1(q * 0.011) * 0.6 + n1(q * 0.045) * 0.4;
          sand = vec3(0.86, 0.80, 0.66) * (0.90 + 0.14 * mott);
          if (dist < 40.0) {
            float warp = n1(q * 0.021) * 6.0 + n1(q * 0.07) * 1.6;
            float rip = sin(dot(q, vec2(0.55, 0.83)) * 14.0 + warp * 3.0) * 0.5 + sin(dot(q, vec2(0.62, 0.78)) * 23.0 + warp * 4.0) * 0.25;
            sand *= 1.0 + 0.055 * rip * (1.0 - smoothstep(14.0, 40.0, dist));
            sand *= 0.97 + 0.06 * textureLod(uNoise, q * 0.9, 0.0).g * (1.0 - smoothstep(6.0, 18.0, dist));
          }
        }
        vec3 Tsun = exp(-uAbsorb * pathSun), Tview = exp(-uAbsorb * pathView);
        vec3 sunL = uSunCol * 0.86 * max(Lw.y, 0.0) * lit * caust * Tsun;
        // Every light that comes down through the rippled surface is gathered into the same net, not only the sun's: the sky's
        // weakly, a lamp's or the tram windows' clearly. Without that, sand in a shadow or under a lamp was one flat tone, a slab.
        vec3 skyL = uAmbient * exp(-uAbsorb * depth) * mix(0.55, 1.0, lit) * mix(1.0, caust, 0.4);
        vec3 lampL = (glowOn(P, vec3(0.0, 1.0, 0.0)) + tramLight(P)) * exp(-uAbsorb * depth * 0.5) * mix(1.0, caust, 0.6) + cityGlow(P, vec3(0.0, 1.0, 0.0));
        lampL += BEAM_COL * beamAt(vec3(q.x, 0.0, q.y)) * 0.5 * exp(-uAbsorb * depth) * mix(1.0, caust, 0.7);
        if (P.y > 0.0) { sunL = uSunCol * mix(max(uSunDir.y, 0.0), 1.0, 0.42) * lit; skyL = uAmbient * 1.2; sand *= vec3(1.07, 1.0, 0.89) * mix(0.80, 1.0, smoothstep(0.0, 0.10, P.y)); }  // dry sand: warm and bright, a dark wet line at the water
        vec3 col = sand * (sunL + skyL + lampL) * Tview;

        // the water between the sand and the eye
        float column = pathView + pathSun * 0.5;
        vec3 inS2 = uScatter * (1.0 - exp(-uHaze * column * vec3(0.7, 1.0, 1.25))) * mix(0.42, 1.0, lit);
        col += inS2 * wet;

        if (uDebug > 0.5 && uDebug < 1.5) col = vec3(c1 * 0.25);
        if (uDebug > 1.5 && uDebug < 2.5) col = vec3(lit);
        if (uDebug > 2.5 && uDebug < 3.5) col = vec3(fract(depth), depth / 6.0, inS);
        if (uDebug > 3.5) col = sand * (sunL + skyL + lampL);
        gl_FragColor = vec4(col, 1.0);
      }`,
  };
    const floorMat = new THREE.ShaderMaterial({ ...floorSpec, defines: { ANALYTIC: 1 }, depthWrite: false }); // the lagoon's sand, seen through the surface
  const sandMat = new THREE.ShaderMaterial(floorSpec);                                             // the island's own sand, above and just under the water
  const floorGeo = ringGeometry(9000, 120, 144, 0.6, null);
  const floor = new THREE.Mesh(floorGeo, floorMat); floor.frustumCulled = false; floor.renderOrder = -2;

  // ---------- the surface ----------
  const surfMat = new THREE.ShaderMaterial({
    uniforms: shared, transparent: true, depthWrite: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW;
      ${COMMON}
      ${SKY_GLSL}
      uniform vec3 uSunCol; uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uDebug;
      void main(){
        vec3 P = vW; vec3 toCam = uCam - P; float dist = length(toCam); vec3 V = toCam / dist;
        vec4 w1 = waveAt(P.xz);
        vec4 w2 = waveAt(mat2(0.83, -0.56, 0.56, 0.83) * P.xz * 0.29 + 3.7);
        gWakePx = max(length(dFdx(P.xz)), length(dFdy(P.xz))); if (!(gWakePx > 1e-4 && gWakePx < 1e3)) gWakePx = 1e3;     // far off, or where the numbers break down: no points
        vec4 wk = tramWake(P.xz);
        vec2 slope = w1.xy + w1.zw + w2.xy * 0.7 + ringSlope(P.xz) + wk.xy;
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

        // ripples too small to see far away still roughen the mirror: grazing rays meet tilted facets
        float lost = smoothstep(18.0, 160.0, dist);
        float cosV = max(dot(N, V), 0.0);
        cosV = sqrt(cosV * cosV + 0.012 * lost + 0.0009);
        float F = 0.02 + 0.98 * pow(1.0 - min(cosV, 1.0), 5.0);

        vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.04 + 0.05 * lost; R = normalize(R);
        vec3 sky = skyColor(R);
        vec4 rc = uReflMat * vec4(P, 1.0);
        vec2 ruv = rc.xy / rc.w;
        float near = 1.0 / (1.0 + dist * 0.035);
        ruv += vec2(slope.x * 0.022, slope.y * 0.075) * (0.2 + 0.8 * near);
        vec4 rt = texture2D(uRefl, clamp(ruv, 0.001, 0.999));
        vec3 refl = sky * (1.0 - rt.a * 0.9) + rt.rgb * 0.9;

        float spec = pow(max(dot(reflect(-V, N), uSunDir), 0.0), 420.0);
        vec3 glint = uSunCol * spec * 9.0;
        if (uHead.w > 0.0) { // the headlamp's glitter on the ripples ahead of the tram
          vec3 o = P - uHead.xyz; float d = length(o); if (d < 80.0) { vec3 Lh = -o / d, Hh = normalize(Lh + V);
            glint += vec3(1.0, 0.80, 0.52) * pow(max(dot(N, Hh), 0.0), 260.0) * smoothstep(0.55, 0.92, dot(-Lh, uHeadDir)) * 14.0 / (1.0 + d * d * 0.004) * (1.0 - smoothstep(50.0, 80.0, d)); } }

        float bm = beamAt(P);
        if (bm > 0.0) { vec3 Lb = normalize(uBeam.xyz - P), Hb = Lb + V; Hb /= max(length(Hb), 1e-4); glint += BEAM_COL * bm * (pow(max(dot(N, Hb), 0.0), 60.0) * 2.5 + 0.05); }   // the beam's long glitter on the ripples
        float rf = ringFoam(P.xz), foam = max(rf, wk.z);
        vec3 wakeCol = mix(vec3(0.60, 0.59, 0.78), vec3(1.04, 0.98, 1.02), wk.w) * (0.80 + 0.20 * wk.z);                 // fresh foam is lit by the tram's windows; older foam only by the dusk sky
        gl_FragColor = vec4(mix(refl * F + glint, mix(vec3(0.62, 0.60, 0.74), wakeCol, step(rf, wk.z - 0.001)), foam), mix(F, 1.0, foam * mix(0.82, 1.0, step(wk.z - 0.001, rf))));
        { float g = gWakeGlow * uWakeGlow; if (g > 0.001 && g < 50.0) { float a2 = max(gl_FragColor.a, clamp(g, 0.0, 0.9)); gl_FragColor = vec4((gl_FragColor.rgb * gl_FragColor.a + WAKE_GLOW * g * 3.2) / a2, a2); } }
        if (uDebug > 4.5) gl_FragColor = vec4(wk.z, abs(wk.x) * 4.0, abs(wk.y) * 4.0, 1.0);   // foam in full sun is as bright as the raft's white
      }`,
  });
  const surface = new THREE.Mesh(ringGeometry(9000, 70, 96, 0.8, null), surfMat);
  surface.frustumCulled = false; surface.renderOrder = 5;

  const v3a = new THREE.Vector3(), v3b = new THREE.Vector3(), v3c = new THREE.Vector3(), rot = new THREE.Matrix4();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const clear = new THREE.Color(); let sheetAge = 0;

  function setSize(w, h) { reflRT.setSize(Math.max(2, Math.round(w / 2)), Math.max(2, Math.round(h / 2))); }

  // one frame's off-screen work. `scene` holds everything; `hide` are the things the mirror and the sheet must not draw
  function update(scene, camera, t, hide, hooks = {}) {
    shared.uTime.value = t; shared.uCam.value.copy(camera.position);
    if (update.skip) return;
    const prev = renderer.getRenderTarget(), prevA = renderer.getClearAlpha(); renderer.getClearColor(clear);
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    const bg = scene.background; scene.background = null;

    // 1. shadow sheet (layer 1 = whatever stands in or floats on the water). Only the boats move, and slowly, so
    //    the sheet is drawn again every second frame. It is only ever read well blurred, so 1024 across is all it needs
    const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    if (sheetAge++ % 2 === 0) {
      // the sheet covers the sand in front of the camera; it moves in whole texels so the shadows never swim
      camera.getWorldDirection(v3a); v3a.y = 0; if (v3a.lengthSq() > 1e-6) v3a.normalize();
      const tx = camera.position.x + v3a.x * SPAN * 0.55, tz = camera.position.z + v3a.z * SPAN * 0.55, step = (2 * SPAN) / SH * 2;
      shadowTarget.set(Math.round(tx / step) * step, 0, Math.round(tz / step) * step);
      shadowCam.position.copy(shadowTarget).addScaledVector(sunDir, 260); shadowCam.lookAt(shadowTarget); shadowCam.updateMatrixWorld(); shadowCam.matrixWorldInverse.copy(shadowCam.matrixWorld).invert();
      shadowMat.multiplyMatrices(shadowCam.projectionMatrix, shadowCam.matrixWorldInverse);
      scene.overrideMaterial = silhouette;
      renderer.setClearColor(0xffffff, 1); renderer.setRenderTarget(shadowRT); renderer.clear(); renderer.render(scene, shadowCam);
      scene.overrideMaterial = null;
    }

    // 2. mirror image about the water plane
    v3a.copy(camera.position); v3a.y = -v3a.y;
    rot.extractRotation(camera.matrixWorld);
    v3b.set(0, 0, -1).applyMatrix4(rot).add(camera.position); v3b.y = -v3b.y; // mirrored look-at point
    v3c.set(0, 1, 0).applyMatrix4(rot); v3c.y = -v3c.y;                          // mirrored up
    reflCam.position.copy(v3a); reflCam.up.copy(v3c); reflCam.lookAt(v3b);
    reflCam.fov = camera.fov; reflCam.aspect = camera.aspect; reflCam.near = camera.near; reflCam.far = camera.far;
    reflCam.updateProjectionMatrix(); reflCam.updateMatrixWorld(); reflCam.matrixWorldInverse.copy(reflCam.matrixWorld).invert();
    reflMat.copy(bias).multiply(reflCam.projectionMatrix).multiply(reflCam.matrixWorldInverse);
    renderer.clippingPlanes = clipPlane; shared.uMirror.value = 1; if (hooks.beforeMirror) hooks.beforeMirror();
    renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(reflRT); renderer.clear(); renderer.render(scene, reflCam);
    renderer.clippingPlanes = []; shared.uMirror.value = 0; if (hooks.afterMirror) hooks.afterMirror();

    renderer.shadowMap.autoUpdate = sm;
    scene.background = bg; hide.forEach((o, i) => { o.visible = vis[i]; });
    renderer.setRenderTarget(prev); renderer.setClearColor(clear, prevA);
  }

  return { floor, surface, floorMat, sandMat, surfMat, shared, update, setSize, shadowCam, shadowRT, reflRT };
}
