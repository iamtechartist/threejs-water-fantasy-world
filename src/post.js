// The picture's last steps, kept cheap: the scene is drawn once into a half-float sheet; the brightest whites are
// blurred at a quarter of the size for a soft glow; one final pass smooths edges, adds the glow, applies the tone
// curve (Khronos PBR Neutral, which keeps saturated colour) and writes sRGB.
import * as THREE from 'three';

const NG = 6;
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function makePost(renderer) {
  const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const sceneRT = new THREE.WebGLRenderTarget(4, 4, { ...opts, depthBuffer: true });
  const b1 = new THREE.WebGLRenderTarget(4, 4, opts), b2 = new THREE.WebGLRenderTarget(4, 4, opts);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad);
  const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });

  const bright = mat(`precision highp float; uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(1.0, -1.0)).rgb
             + texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(1.0, 1.0)).rgb;
      c = clamp(c * 0.25, vec3(0.0), vec3(6.0));
      if (!(c.r >= 0.0 && c.g >= 0.0 && c.b >= 0.0)) c = vec3(0.0);   // one bad number here would be spread over the picture by the blur
      float l = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.5, l), 1.0);
    }`, { tDiffuse: { value: sceneRT.texture }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0.95 } });

  const blur = mat(`precision highp float; uniform sampler2D tDiffuse; uniform vec2 uStep; varying vec2 vUv;
    void main(){ // 13-texel gaussian in 7 fetches (pairs taken between texels)
      vec3 c = texture2D(tDiffuse, vUv).rgb * 0.1964825501511404;
      c += (texture2D(tDiffuse, vUv + uStep * 1.411764705882353).rgb + texture2D(tDiffuse, vUv - uStep * 1.411764705882353).rgb) * 0.2969069646728344;
      c += (texture2D(tDiffuse, vUv + uStep * 3.2941176470588234).rgb + texture2D(tDiffuse, vUv - uStep * 3.2941176470588234).rgb) * 0.09447039785044732;
      c += (texture2D(tDiffuse, vUv + uStep * 5.176470588235294).rgb + texture2D(tDiffuse, vUv - uStep * 5.176470588235294).rgb) * 0.010381362401148057;
      gl_FragColor = vec4(c, 1.0);
    }`, { tDiffuse: { value: null }, uStep: { value: new THREE.Vector2() } });

  const grade = mat(`precision highp float;
    uniform sampler2D tDiffuse, tBloom; uniform float uExposure, uSat, uAA, uBloom; uniform vec2 uTexel; varying vec2 vUv;
    vec3 neutral(vec3 c) {
      float x = min(c.r, min(c.g, c.b));
      float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
      c -= offset;
      float peak = max(c.r, max(c.g, c.b));
      if (peak < 0.76) return c;
      float d = 0.24, newPeak = 1.0 - d * d / (peak + d - 0.76);
      c *= newPeak / peak;
      float g = 1.0 - 1.0 / (0.15 * (peak - newPeak) + 1.0);
      return mix(c, vec3(newPeak), g);
    }
    float L(vec3 c) { float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); } // cheap, bounded brightness for finding edges
    // ----- the buttons and labels are panes of thick glass lying on the picture -----
    uniform vec4 uGlass[NG], uGlassP[NG]; uniform float uPx;      // each: middle and half size (px); corner radius, how present it is. uPx = picture px per CSS px
    float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
    vec3 look(vec2 uv) { vec3 m = texture2D(tDiffuse, uv).rgb + texture2D(tBloom, uv).rgb * uBloom; vec3 c = neutral(max(m, 0.0) * uExposure); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return clamp(mix(vec3(l), c, uSat), 0.0, 1.0); }
    vec3 glass(vec3 c) {
      for (int i = 0; i < NG; i++) { vec4 g = uGlass[i], q = uGlassP[i]; if (q.y < 0.004) continue;
        vec2 p = gl_FragCoord.xy - g.xy; if (abs(p.x) > g.z + 22.0 * uPx || abs(p.y) > g.w + 22.0 * uPx) continue;
        float r = min(q.x, min(g.z, g.w)), d = sdBox(p, g.zw, r);
        if (d < 0.0) {
          vec2 n = vec2(sdBox(p + vec2(1.0, 0.0), g.zw, r) - sdBox(p - vec2(1.0, 0.0), g.zw, r), sdBox(p + vec2(0.0, 1.0), g.zw, r) - sdBox(p - vec2(0.0, 1.0), g.zw, r)); n /= max(length(n), 1e-4);
          float band = min(r, 22.0 * uPx), t = clamp(1.0 + d / band, 0.0, 1.0), bend = t * t * (0.35 + 0.65 * t);
          vec2 off = (-n * bend * band * 2.1 - p * 0.04) * uTexel, uv = vUv + off, bl = uTexel * 1.7 * uPx;      // the rounded rim bends what lies behind it inward, as a thick lens does
          vec3 s = look(uv) * 0.28 + (look(uv + bl * vec2(1.0, 0.6)) + look(uv + bl * vec2(-0.6, 1.0)) + look(uv + bl * vec2(-1.0, -0.6)) + look(uv + bl * vec2(0.6, -1.0))) * 0.18;
          if (bend > 0.02) { s.r = mix(s.r, look(vUv + off * 0.80).r, 0.8); s.b = mix(s.b, look(vUv + off * 1.22).b, 0.8); }   // and parts the colours a little
          float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
          float tint = mix(0.36, 0.88, smoothstep(0.06, 0.50, lum)) * (1.0 - 0.40 * bend);          // smokier over a bright background, so the words on it stay readable
          s = mix(s * 1.06 + 0.010, vec3(0.012, 0.009, 0.045), tint);
          float edge = smoothstep(-1.7 * uPx, -0.25 * uPx, d);                                        // light caught on the rim: strongest top left, a little bottom right
          s += vec3(1.0, 0.97, 0.94) * edge * (0.07 + 0.40 * pow(max(dot(n, vec2(-0.45, 0.89)), 0.0), 2.0) + 0.14 * pow(max(dot(n, vec2(0.45, -0.89)), 0.0), 3.0));
          s += 0.035 * bend;
          c = mix(c, s, q.y * smoothstep(0.0, -1.0 * uPx, d));
        } else { float sh = exp(-max(sdBox(p + vec2(0.0, 4.0 * uPx), g.zw, r), 0.0) / (7.0 * uPx)); c *= 1.0 - 0.30 * q.y * sh; }   // and the soft shadow it lays on the picture
      }
      return c;
    }
    void main(){
      vec3 m = texture2D(tDiffuse, vUv).rgb;
      if (uAA > 0.5) {
        vec3 nw = texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, 1.0)).rgb, ne = texture2D(tDiffuse, vUv + uTexel * vec2(1.0, 1.0)).rgb;
        vec3 sw = texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, -1.0)).rgb, se = texture2D(tDiffuse, vUv + uTexel * vec2(1.0, -1.0)).rgb;
        float lm = L(m), lnw = L(nw), lne = L(ne), lsw = L(sw), lse = L(se);
        float lmin = min(lm, min(min(lnw, lne), min(lsw, lse))), lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
        if (lmax - lmin > max(0.02, lmax * 0.09)) {
          vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
          float red = max((lnw + lne + lsw + lse) * 0.03, 1.0 / 128.0);
          dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -6.0, 6.0) * uTexel;
          vec3 a = 0.5 * (texture2D(tDiffuse, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 b = a * 0.5 + 0.25 * (texture2D(tDiffuse, vUv - dir * 0.5).rgb + texture2D(tDiffuse, vUv + dir * 0.5).rgb);
          float lb = L(b);
          m = (lb < lmin || lb > lmax) ? a : b;
        }
      }
      m += texture2D(tBloom, vUv).rgb * uBloom;
      vec3 c = neutral(max(m, 0.0) * uExposure);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = clamp(mix(vec3(l), c, uSat), 0.0, 1.0);
      c = glass(c);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); // a hair of noise so the sky's ramp never bands
      gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
    }`, { tDiffuse: { value: sceneRT.texture }, tBloom: { value: b1.texture }, uExposure: { value: 1 }, uSat: { value: 1 }, uAA: { value: 1 }, uBloom: { value: 0.5 }, uTexel: { value: new THREE.Vector2() }, uPx: { value: 1 },
      uGlass: { value: Array.from({ length: NG }, () => new THREE.Vector4()) }, uGlassP: { value: Array.from({ length: NG }, () => new THREE.Vector4()) } });
  grade.defines = { NG };
  // pane i: its middle and half size in picture pixels (y up), its corner radius, how present it is (0..1)
  const glass = (i, x, y, hw, hh, r, o) => { if (i >= NG) return; grade.uniforms.uGlass.value[i].set(x, y, hw, hh); grade.uniforms.uGlassP.value[i].set(r, o, 0, 0); };

  let bw = 1, bh = 1, bloomOn = true;
  function setSize(w, h) { // device pixels
    sceneRT.setSize(w, h); bw = Math.max(2, Math.round(w / 4)); bh = Math.max(2, Math.round(h / 4)); b1.setSize(bw, bh); b2.setSize(bw, bh);
    bright.uniforms.uTexel.value.set(1 / w, 1 / h); grade.uniforms.uTexel.value.set(1 / w, 1 / h);
  }
  const pass = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(qs, cam); };
  function render(scene, camera) {
    renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
    if (bloomOn) {
      pass(bright, b1);
      blur.uniforms.tDiffuse.value = b1.texture; blur.uniforms.uStep.value.set(1 / bw, 0); pass(blur, b2);
      blur.uniforms.tDiffuse.value = b2.texture; blur.uniforms.uStep.value.set(0, 1 / bh); pass(blur, b1);
    }
    pass(grade, null);
  }
  return { setSize, render, grade, bright, glass, rt: sceneRT, set bloom(v) { bloomOn = v; if (!v) grade.uniforms.uBloom.value = 0; } };
}
