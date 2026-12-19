// The lagoon's ripples as one tileable field: a sum of travelling sine waves with whole wave numbers on an
// 8 m tile, each moving at the real deep/finite-depth water speed (omega^2 = g k tanh(k d)).
// Two bands are kept apart: long (1.2-6 m, which lens the sun onto the sand) and short (0.25-1.2 m, glitter).
//   waves.tex    RGBA16F, rg = long slopes (dh/dx, dh/dz), ba = short slopes, mipmapped, repeating
//   caust.tex    R16F-ish, sunlight concentration on the sand under the tile (mean 1), mipmapped, repeating
import * as THREE from 'three';

export const TILE = 8;
const G = 9.81, NL = 10, NS = 14, NW = NL + NS;

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function makeWaves(renderer, sunDir) {
  const rnd = rng(11), k0 = (2 * Math.PI) / TILE, used = new Set(), list = [];
  const WIND = 0.55, SPREAD = 1.15; // radians: the breeze blows toward +x and a little toward the camera
  const add = (lo, hi, slope) => {
    for (let tries = 0; tries < 400; tries++) {
      const mag = lo + (hi - lo) * rnd();
      const th = WIND + (rnd() + rnd() + rnd() - 1.5) * SPREAD + (rnd() < 0.18 ? Math.PI : 0);
      const i = Math.round(mag * Math.cos(th)), j = Math.round(mag * Math.sin(th));
      const key = `${i},${j}`;
      if ((i === 0 && j === 0) || used.has(key) || used.has(`${-i},${-j}`)) continue;
      used.add(key);
      const kx = i * k0, kz = j * k0, k = Math.hypot(kx, kz);
      list.push({ kx, kz, amp: (slope * (0.65 + 0.7 * rnd())) / k, omega: Math.sqrt(G * k * Math.tanh(k * 2.2)), phase: rnd() * Math.PI * 2 });
      return;
    }
  };
  for (let n = 0; n < NL; n++) add(1.4, 6.6, 0.034);
  for (let n = 0; n < NS; n++) add(7, 30, 0.04);

  const uW = list.map((w) => new THREE.Vector4(w.kx, w.kz, w.amp, w.omega));
  const uP = list.map((w) => w.phase);

  const rt = (size, opts = {}) => new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, ...opts,
  });

  // --- the wave field ---
  const waveRT = rt(512); waveRT.texture.anisotropy = 4;
  const waveMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uW: { value: uW }, uP: { value: uP }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      precision highp float;
      #define NW ${NW}
      #define NL ${NL}
      uniform vec4 uW[NW]; uniform float uP[NW]; uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 p = vUv * ${TILE.toFixed(1)};
        vec2 gl = vec2(0.0), gs = vec2(0.0);
        for (int i = 0; i < NW; i++) {
          vec4 w = uW[i];
          float c = w.z * cos(dot(w.xy, p) - w.w * uTime + uP[i]);
          if (i < NL) gl += w.xy * c; else gs += w.xy * c;
        }
        gl_FragColor = vec4(gl, gs);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), waveMat); quad.frustumCulled = false;
  const quadScene = new THREE.Scene(); quadScene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // --- sunlight on the sand: push a fine grid of the surface along its refracted sun rays and let the
  //     squeezed cells add up (brightness = area before / area after) ---
  const CS = 512, caustRT = rt(CS);
  const caustMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uWaves: { value: waveRT.texture }, uSun: { value: sunDir }, uDepth: { value: 2.6 }, uGain: { value: 1.0 }, uShort: { value: 0.35 }, uLod: { value: 1.0 } },
    vertexShader: `
      uniform sampler2D uWaves; uniform vec3 uSun; uniform float uDepth, uGain, uShort, uLod;
      varying vec2 vOld;
      void main(){
        vec2 uv = position.xy * 1.3 + 0.5;
        vec4 w = textureLod(uWaves, uv, uLod);
        vec2 slope = (w.xy + w.zw * uShort) * uGain;
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 r = refract(-uSun, n, 0.75), r0 = refract(-uSun, vec3(0.0, 1.0, 0.0), 0.75);
        vec2 pOld = uv * ${TILE.toFixed(1)};
        vec2 pNew = pOld + (r.xz / -r.y - r0.xz / -r0.y) * uDepth;
        vOld = pOld;
        gl_Position = vec4(pNew / ${TILE.toFixed(1)} * 2.0 - 1.0, 0.0, 1.0);
      }`,
    fragmentShader: `
      precision highp float; varying vec2 vOld;
      void main(){
        vec2 dx = dFdx(vOld), dy = dFdy(vOld);
        float texel = ${(TILE / CS).toFixed(6)};
        float I = abs(dx.x * dy.y - dx.y * dy.x) / (texel * texel);
        gl_FragColor = vec4(vec3(min(I, 24.0)), 1.0);
      }`,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 288, 288), caustMat); grid.frustumCulled = false;
  const caustScene = new THREE.Scene(); caustScene.add(grid);

  const black = new THREE.Color(0, 0, 0), keep = new THREE.Color();
  function update(t) {
    waveMat.uniforms.uTime.value = t;
    const prevTarget = renderer.getRenderTarget(), prevAlpha = renderer.getClearAlpha(); renderer.getClearColor(keep);
    renderer.setRenderTarget(waveRT); renderer.render(quadScene, cam);
    renderer.setClearColor(black, 1); renderer.setRenderTarget(caustRT); renderer.clear(); renderer.render(caustScene, cam);
    renderer.setRenderTarget(prevTarget); renderer.setClearColor(keep, prevAlpha);
  }

  // long-wave height and slope on the CPU (the raft and the ball ride these)
  function sample(x, z, t, out) {
    let h = 0, sx = 0, sz = 0;
    for (let i = 0; i < NL; i++) { const w = list[i], ph = w.kx * x + w.kz * z - w.omega * t + w.phase, c = Math.cos(ph); h += w.amp * Math.sin(ph); sx += w.amp * w.kx * c; sz += w.amp * w.kz * c; }
    out.h = h; out.sx = sx; out.sz = sz; return out;
  }

  return { tex: waveRT.texture, caust: caustRT.texture, caustMat, update, sample, list };
}
