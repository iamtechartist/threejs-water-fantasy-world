// The saloon inside the tram, and its window glass.
//  - saloon: its light is still (its own lamps), so it comes from a baked light map; what moves with the eye is added
//    here: the shine of polished mahogany and its grain, the nap of velvet, brass giving the room back, crystal glints.
//    Colour per corner (rgb) with the kind of surface in alpha: 0 paint, 0.1 polished wood, 0.2 velvet, 0.3 a lamp,
//    0.4 carpet, 0.7 crystal, 1 brass. uv = how the grain or the pattern runs (m), uv1 = the light map.
//  - glass: from outside it gives the sky back, more the more it is seen edge on, and lets the lit saloon show
//    through; from inside it is almost not there.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { RIPPLE_GLSL } from './sea.js';

const VERT = /* glsl */ `
  attribute vec4 color; attribute vec2 uv1;
  uniform vec3 uCam; uniform mat4 uCarInv;                 // world to the car's own axes: x across, y up, z along
  varying vec3 vW, vN, vL, vNl, vVl; varying vec2 vUv, vUv1; varying vec4 vCol;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
    vL = (uCarInv * w).xyz; vNl = mat3(uCarInv) * vN; vVl = (uCarInv * vec4(uCam, 1.0)).xyz - vL;
    vUv = uv; vUv1 = uv1; vCol = color;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

export function cabinMaterial(sea, o = {}) {
  const defines = {}; if (o.lightMap) defines.LIGHTMAP = 1;
  return new THREE.ShaderMaterial({
    defines, side: THREE.DoubleSide,
    uniforms: { ...sea.shared, uCarInv: { value: new THREE.Matrix4() }, uLight: { value: o.lightMap || null }, uLightScale: { value: o.lightScale ?? 1 }, uGain: { value: o.gain ?? 1 }, uEmit: { value: o.emit ?? 3.0 }, uShow: { value: o.show ?? 0 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW, vN, vL, vNl, vVl; varying vec2 vUv, vUv1; varying vec4 vCol;
      ${RIPPLE_GLSL}
      ${SKY_GLSL}
      uniform sampler2D uLight, uNoise; uniform float uLightScale, uGain, uEmit, uMirror, uShow;
      float h21(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      // what a shiny thing in the room gives back. R in the car's own axes: x across, y up, z along
      vec3 room(vec3 R, vec3 Rw) {
        vec3 c = mix(vec3(0.050, 0.016, 0.008), vec3(0.62, 0.40, 0.20), smoothstep(-0.35, 0.85, R.y));          // dark floor up to the lit ceiling
        c += vec3(2.4, 1.75, 1.05) * pow(max(R.y, 0.0), 9.0) * (0.55 + 0.45 * cos(R.z * 9.0));                   // the chandeliers down the middle
        float win = smoothstep(0.50, 0.92, abs(R.x)) * (1.0 - smoothstep(0.10, 0.50, abs(R.y - 0.12)));          // the windows: the dusk outside
        return mix(c, skyColor(normalize(vec3(Rw.x, abs(Rw.y) + 0.02, Rw.z))) * 1.2, win * 0.8);
      }
      void main(){
        if (uMirror > 0.5 && vW.y < 0.03) discard;
        vec3 N = normalize(vN), V = normalize(uCam - vW), Nl = normalize(vNl), Vl = normalize(vVl);
        if (dot(N, V) < 0.0) { N = -N; Nl = -Nl; }
        float kind = vCol.a, nv = max(dot(N, V), 0.0); vec3 alb = vCol.rgb, col;
        #ifdef LIGHTMAP
        vec3 l = texture2D(uLight, vUv1).rgb; vec3 light = l * l * l * uLightScale * uGain;
        #else
        vec3 light = vec3(1.0, 0.68, 0.40) * (0.30 + 0.45 * max(Nl.y * -0.5 + 0.5, 0.0)) * uGain;
        #endif
        vec3 R = reflect(-Vl, Nl), Rw = reflect(-V, N);
        if (kind > 0.25 && kind < 0.35) col = alb * uEmit;                                                       // lamps and their shades
        else if (kind > 0.62 && kind < 0.78) {                                                                   // crystal: lit from within, glinting as the eye moves
          float tw = h21(floor(vL.xz * 90.0) + floor(vL.y * 90.0) * 7.0);
          float g = pow(max(dot(Nl, normalize(Vl + vec3(0.0, 0.6, 0.0))), 0.0), 14.0);
          col = alb * uEmit * (0.45 + 3.0 * g + 0.9 * tw * tw);
        }
        else if (kind < 0.05) col = alb * light;                                                                 // paint
        else if (kind < 0.15) {                                                                                  // polished mahogany
          float n1 = texture2D(uNoise, vec2(vUv.x * 0.21, vUv.y * 3.1)).r, n2 = texture2D(uNoise, vec2(vUv.x * 0.9 + 0.37, vUv.y * 17.0)).r;
          float fig = sin(vUv.y * 46.0 + n1 * 11.0 + vUv.x * 0.8) * 0.5 + 0.5;
          alb *= (0.50 + 0.72 * n1 + 0.30 * (fig - 0.5) + 0.26 * (n2 - 0.5)) * vec3(1.0, 0.92 + 0.10 * n1, 0.84 + 0.2 * n1);
          float F = 0.085 + 0.66 * pow(clamp(1.0 - nv, 0.0, 1.0), 3.0);
          col = alb * light + room(R, Rw) * F * (0.35 + 0.65 * smoothstep(0.02, 0.5, dot(light, vec3(0.4))));
        }
        else if (kind < 0.25) {                                                                                  // velvet: bright where it turns from the eye
          float nap = texture2D(uNoise, vL.xz * 5.3 + vL.y * 4.1).r, rim = pow(clamp(1.0 - nv, 0.0, 1.0), 2.4);
          col = alb * light * (0.66 + 0.46 * nap) + (alb * 1.9 + 0.02) * light * rim;
        }
        else if (kind < 0.47) {                                                                                  // carpet: a soft pile, a faint figure in the weave
          float pile = texture2D(uNoise, vUv * 9.0).r; vec2 q = vUv / 0.158;
          float d = smoothstep(0.25, 0.7, sin(q.x * 6.2832) * sin(q.y * 6.2832) * 0.5 + 0.5);
          col = alb * light * (0.74 + 0.40 * pile) * (1.0 + 0.16 * d);
        }
        else if (kind < 0.8) { float F = 0.04 + 0.96 * pow(clamp(1.0 - nv, 0.0, 1.0), 5.0); col = alb * light + room(R, Rw) * F; }
        else col = alb * (room(R, Rw) * 1.15 + light * 0.22);                                                    // brass
        if (uShow > 0.5) col = uShow < 1.5 ? light * 0.3 : uShow < 2.5 ? Nl * 0.5 + 0.5 : vec3(vUv1, 0.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

export function glassMaterial(sea) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, premultipliedAlpha: true,
    uniforms: { ...sea.shared, uCarInv: { value: new THREE.Matrix4() }, uEyeIn: { value: 0 } },
    vertexShader: VERT.replace('attribute vec2 uv1;', '').replace('vUv1 = uv1;', ''),
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW, vN, vL, vNl, vVl;
      ${RIPPLE_GLSL}
      ${SKY_GLSL}
      uniform float uMirror, uEyeIn; uniform vec3 uSunCol;
      void main(){
        if (uMirror > 0.5) { if (vW.y < 0.03) discard; gl_FragColor = vec4(vec3(1.0, 0.52, 0.20) * 0.85, 0.9); return; }   // in the water's mirror: lit windows
        vec3 N = normalize(vN), V = normalize(uCam - vW); if (dot(N, V) < 0.0) N = -N;
        float nv = max(dot(N, V), 0.0), F = 0.045 + 0.955 * pow(clamp(1.0 - nv, 0.0, 1.0), 5.0);
        vec3 Vl = normalize(vVl);
        if (uEyeIn > 0.5) { gl_FragColor = vec4(vec3(1.0, 0.64, 0.34) * (0.012 + 0.30 * F * F), 0.02 + 0.30 * F * F); return; }
        vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.01;
        // a pane seen from outside: the sky lies on it as a thin veil, stronger at a glancing eye. Nothing on it moves
        // by itself: the only change is the slow turn of the sky's picture as the car or the eye turns.
        float G = 0.10 + 0.90 * pow(clamp(1.0 - nv, 0.0, 1.0), 3.0);
        vec3 sky = skyColor(normalize(R));
        float top = smoothstep(1.7, 3.1, vL.y);                                                                // the pane's upper part faces more sky
        vec3 c = sky * G * (0.95 + 0.25 * top) + uSunCol * pow(max(dot(reflect(-V, N), uSunDir), 0.0), 90.0) * 0.5;
        gl_FragColor = vec4(c, clamp(G * 0.90 + 0.07 + 0.03 * top, 0.0, 1.0));
      }`,
  });
}
