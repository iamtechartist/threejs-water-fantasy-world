// Sky at dusk: one colour function shared by the dome, the sea's reflection and the shine on the models.
// The ramp was read off the concept picture (concept/01-sea-line.png) as linear values by height above the horizon:
// orange at the horizon where the sun has just set, pink at 5 degrees, violet at 7, indigo from 14 up.
// The ringed planet and the streaks of cloud live in the same function, so the water mirrors them with no extra pass.
import * as THREE from 'three';
import L from './layout.json';

const DEG = Math.PI / 180;
// a direction from a compass bearing (degrees east of north; north is -z) and a height above the horizon
export function dirFrom(azDeg, elDeg, out = new THREE.Vector3()) {
  const a = azDeg * DEG, e = elDeg * DEG; return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

export const SKY_GLSL = /* glsl */ `
  uniform vec3 uSunDir;                         // the key light: the planet's side of the sky
  uniform vec3 uGlowDir;                        // where the sun went down (on the horizon)
  uniform vec3 uPlanetDir, uPlanetX, uPlanetY;  // the planet's middle and its own right and up
  uniform vec4 uPlanetP;                        // tan(radius), ring tilt (rad), ring opening, brightness
  uniform sampler2D uPlanet, uCloudStrip;
  uniform float uSkyDrift;
  vec4 planetAt(vec3 d) {
    float f = dot(d, uPlanetDir); if (f < 0.35) return vec4(0.0);
    vec2 p = vec2(dot(d, uPlanetX), dot(d, uPlanetY)) / (f * uPlanetP.x);            // in planet radii
    if (abs(p.x) > 2.5 || abs(p.y) > 2.5) return vec4(0.0);
    float r = length(p), cs = cos(uPlanetP.y), sn = sin(uPlanetP.y);
    vec2 q = vec2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs);                         // along and across the rings
    float rr = length(vec2(q.x, q.y / uPlanetP.z));
    // the rings: bands and gaps, brighter toward the sunset side
    float band = smoothstep(1.28, 1.34, rr) * (1.0 - smoothstep(2.18, 2.26, rr));
    band *= 0.55 + 0.45 * sin(rr * 31.0) * sin(rr * 7.3 + 1.0);
    band *= 1.0 - 0.85 * smoothstep(0.03, 0.0, abs(rr - 1.62)) - 0.7 * smoothstep(0.02, 0.0, abs(rr - 1.93));
    vec3 ringCol = mix(vec3(0.62, 0.36, 0.52), vec3(1.0, 0.66, 0.50), smoothstep(-1.5, 2.0, q.x)) * (0.75 + 0.25 * sin(rr * 13.0));
    float ringA = clamp(band, 0.0, 1.0) * 0.8;
    vec4 o = vec4(0.0);
    float disc = 1.0 - smoothstep(0.985, 1.0, r);
    bool front = q.y < 0.0;                                                           // the near half of the rings passes in front
    if (!front) o = vec4(ringCol * ringA, ringA);
    if (disc > 0.0) {
      vec3 c = texture2D(uPlanet, vec2(0.4955, 0.512) + vec2(p.x, p.y) * 0.462).rgb;
      c *= c;                                                                         // the picture is sRGB
      c *= mix(0.55, 1.0, smoothstep(1.0, 0.55, r));                                  // a darker limb
      o = vec4(mix(o.rgb, c * uPlanetP.w, disc), max(o.a, disc));
    }
    if (front) o = vec4(mix(o.rgb, ringCol, ringA), max(o.a, ringA));
    return o;
  }
  vec3 skyColor(vec3 d) {
    d = normalize(d);
    float e = degrees(asin(clamp(d.y, 0.0, 1.0)));
    vec2 h = normalize(d.xz + 1e-5);
    float toward = dot(h, uGlowDir.xz), warm = pow(clamp(toward * 0.5 + 0.5, 0.0, 1.0), 1.6);
    // toward the sunset
    vec3 c = mix(vec3(0.914, 0.217, 0.149), vec3(0.728, 0.188, 0.173), smoothstep(0.3, 2.1, e));
    c = mix(c, vec3(0.594, 0.182, 0.250), smoothstep(2.1, 4.7, e));
    c = mix(c, vec3(0.246, 0.114, 0.300), smoothstep(4.7, 6.9, e));
    // away from it the warm band thins to violet
    vec3 k = mix(vec3(0.205, 0.090, 0.235), vec3(0.120, 0.075, 0.230), smoothstep(0.5, 5.0, e));
    c = mix(k, c, warm);
    c = mix(c, vec3(0.065, 0.064, 0.247), smoothstep(mix(3.5, 6.9, warm), 10.3, e));
    c = mix(c, vec3(0.048, 0.082, 0.266), smoothstep(10.3, 14.2, e) * 0.75);
    c = mix(c, vec3(0.009, 0.015, 0.086), smoothstep(13.0, 34.0, e));
    // the glow where the sun went down
    float ang = degrees(acos(clamp(dot(d, uGlowDir), -1.0, 1.0)));
    c += vec3(0.60, 0.30, 0.07) * exp(-pow(ang / 7.0, 1.4)) + vec3(1.6, 0.9, 0.35) * exp(-pow(ang / 1.5, 2.0));
    // streaks of cloud low in the sky, violet above and lit pink from below on the sunset side
    float azu = atan(h.x, -h.y) / 6.2831853 + uSkyDrift;
    vec4 cs = texture2D(uCloudStrip, vec2(azu, e / 16.0));
    float cov = cs.r * step(e, 16.0) * smoothstep(0.4, 1.8, e);
    vec3 ccol = mix(vec3(0.150, 0.075, 0.215), vec3(0.300, 0.120, 0.270), cs.g);
    ccol = mix(ccol, vec3(0.95, 0.36, 0.26), cs.b * (0.25 + 0.75 * warm) * smoothstep(9.0, 2.0, e));
    c = mix(c, ccol, cov * 0.88);
    // the planet, sinking into the haze near the horizon
    vec4 pl = planetAt(d);
    c = mix(c, pl.rgb + c * 0.30, pl.a * smoothstep(0.2, 8.5, e));
    return c;
  }
`;

// streaks of cloud as a strip: bearing across (it wraps), 0 to 16 degrees up. r = cover, g = tone, b = lit underside
function cloudStrip() {
  const W = 1024, H = 96, data = new Uint8Array(W * H * 4);
  let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  const G = (nx, ny) => { const g = new Float32Array(nx * ny); for (let i = 0; i < g.length; i++) g[i] = rnd(); return { g, nx, ny }; };
  const octs = [G(18, 7), G(37, 13), G(75, 24), G(150, 40), G(11, 5)];
  const val = (o, u, v) => { const x = u * o.nx, y = v * (o.ny - 1), i = Math.floor(x), j = Math.min(o.ny - 2, Math.floor(y)); let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = o.g[j * o.nx + (i % o.nx)], b = o.g[j * o.nx + ((i + 1) % o.nx)], c = o.g[(j + 1) * o.nx + (i % o.nx)], d = o.g[(j + 1) * o.nx + ((i + 1) % o.nx)];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
  const cover = (u, v) => { const n = 0.48 * val(octs[0], u, v) + 0.27 * val(octs[1], u, v) + 0.16 * val(octs[2], u, v) + 0.09 * val(octs[3], u, v);
    const band = Math.exp(-Math.pow((v - 0.30) / 0.26, 2)) * 0.9 + 0.25 * Math.exp(-Math.pow((v - 0.62) / 0.2, 2));   // most of it sits 3 to 7 degrees up
    const patch = 0.55 + 0.9 * (val(octs[4], u, v) - 0.5);
    return Math.min(1, Math.max(0, (n * band * patch * 2.0 - 0.36) / 0.20)); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / (H - 1), c = cover(u, v), below = cover(u, Math.max(0, v - 0.05)), o = (j * W + i) * 4;
    data[o] = Math.round(255 * c); data[o + 1] = Math.round(255 * val(octs[1], u, v));
    data[o + 2] = Math.round(255 * Math.min(1, Math.max(0, (c - below) * 2.2 + 0.25 * c))); data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// the uniforms every shader that includes SKY_GLSL needs (one set of objects, shared)
export function makeSkyUniforms(keyDir) {
  const P = L.planet, pd = dirFrom(P.az, P.el), px = new THREE.Vector3().crossVectors(pd, new THREE.Vector3(0, 1, 0)).normalize(), py = new THREE.Vector3().crossVectors(px, pd).normalize();
  const planet = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'textures/planet.webp');
  planet.colorSpace = THREE.NoColorSpace; planet.wrapS = planet.wrapT = THREE.ClampToEdgeWrapping; planet.anisotropy = 4;
  return {
    uSunDir: { value: keyDir }, uGlowDir: { value: dirFrom(L.sunset.az, 0.25) },
    uPlanetDir: { value: pd }, uPlanetX: { value: px }, uPlanetY: { value: py },
    uPlanetP: { value: new THREE.Vector4(Math.tan(P.radius * DEG), P.ringTilt * DEG, P.ringOpen, P.gain ?? 0.6) },
    uPlanet: { value: planet }, uCloudStrip: { value: cloudStrip() }, uSkyDrift: { value: 0 },
  };
}

export function makeSky(skyU) {
  const uniforms = { ...skyU, uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = viewMatrix * vec4(mat3(modelMatrix) * position + cameraPosition, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: `precision highp float; varying vec3 vDir; uniform float uTime; ${SKY_GLSL}
      float sHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      void main(){
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        // stars, more of them higher up, each with its own slow twinkle; none over the planet
        float e = degrees(asin(clamp(d.y, 0.0, 1.0)));
        vec3 g = d * 210.0, id = floor(g), f = fract(g) - 0.5;
        float h = sHash(id), on = step(0.972, h), size = 0.05 + 0.10 * sHash(id + 7.0);
        vec3 off = (vec3(sHash(id + 1.0), sHash(id + 2.0), sHash(id + 3.0)) - 0.5) * 0.6;
        float star = on * smoothstep(size, 0.0, length(f - off)) * (0.55 + 0.45 * sin(uTime * (0.6 + 2.0 * sHash(id + 5.0)) + h * 40.0));
        star *= smoothstep(6.0, 22.0, e) * (1.0 - planetAt(d).a);
        c += vec3(0.80, 0.86, 1.0) * star * 1.6;
        c = mix(vec3(0.16, 0.07, 0.19), c, smoothstep(-0.004, 0.0, d.y)); // below the horizon: the far sea's own dusk, so the sea has no far edge
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  dome.frustumCulled = false; dome.renderOrder = -10;
  return { dome, mat };
}
