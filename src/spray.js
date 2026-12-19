// Spray: the water the tram's wheels throw up where the rails lie in the sea. Each drop is born at a wheel with a speed of
// its own (carried forward a little by the wheel, flung outward and up) and then flies as a thrown thing does: gravity pulls
// it down, the air slows it, and it is gone when it meets the sea again. A share of them are slow, wide puffs of mist that
// hang in the air behind. Nothing is thrown when the tram is still, and four times as much at full speed as at half.
// The drops are kept in a ring: a new one takes the oldest one's place. Their flight is worked out in the vertex shader from
// where and when each was born, so a frame costs only the few that were born in it.
import * as THREE from 'three';

const N = 4200, G = 9.81, DRAG = 1.5, LIFE = 1.7;
// where the eight axles are, in metres ahead of the middle of the train (two cars, two bogies each, two axles a bogie)
const AXLES = [10.5, 8.7, 3.4, 1.6, -1.6, -3.4, -8.7, -10.5];

export function makeSpray({ scene, trackAt, gauge = 0.72 }) {
  const p0 = new Float32Array(N * 3), v0 = new Float32Array(N * 3), born = new Float32Array(N * 2).fill(-1e3);
  const geo = new THREE.BufferGeometry();
  const aP = new THREE.BufferAttribute(p0, 3), aV = new THREE.BufferAttribute(v0, 3), aB = new THREE.BufferAttribute(born, 2);
  for (const a of [aP, aV, aB]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aP); geo.setAttribute('aVel', aV); geo.setAttribute('aBorn', aB);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 500 }, uCool: { value: new THREE.Color(0.66, 0.64, 0.84) }, uWarm: { value: new THREE.Color(1.0, 0.80, 0.55) }, uGlow: { value: new THREE.Color(0.08, 0.92, 0.86) }, uGlowOn: { value: 1 }, uFade: { value: 1 } },
    vertexShader: `
      attribute vec3 aVel; attribute vec2 aBorn; uniform float uTime, uScale; varying float vA, vMist, vAge; varying vec2 vDir;
      vec3 flight(float t) { float e = (1.0 - exp(-${DRAG.toFixed(2)} * t)) / ${DRAG.toFixed(2)};
        return vec3(position.x + aVel.x * e, position.y + (aVel.y + ${(G / DRAG).toFixed(3)}) * e - ${(G / DRAG).toFixed(3)} * t, position.z + aVel.z * e); }
      void main() {
        float age = uTime - aBorn.x, seed = aBorn.y, mist = step(0.72, seed), life = mix(1.0, ${LIFE.toFixed(2)}, mist);
        vec3 p = flight(age);
        if (age < 0.0 || age > life || p.y < -0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; return; }
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        // a drop is drawn drawn-out along the way it is flying; a puff of mist is round and swells as it thins
        vec4 q = projectionMatrix * modelViewMatrix * vec4(flight(age + 0.03), 1.0); vec2 d = (q.w > 1e-3 && gl_Position.w > 1e-3) ? q.xy / q.w - gl_Position.xy / gl_Position.w : vec2(0.0); float dl = length(d); vDir = (dl > 1e-5 && dl < 1e3) ? d / dl : vec2(0.0, 1.0);   // a drop at the very plane of the eye has no direction on screen
        float size = mix(0.035 + 0.06 * fract(seed * 7.3), (0.5 + 0.7 * fract(seed * 5.1)) * (1.0 + 2.2 * age), mist);
        float px = size * uScale / max(-mv.z, 0.3); gl_PointSize = clamp(max(px, 1.6 * (1.0 - mist)), 0.0, 220.0);   // a far drop is still a glint
        vA = smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.55 * life, life, age)) * mix(0.95 * clamp(px / 1.6, 0.25, 1.0), 0.24, mist) * smoothstep(0.0, 0.12, p.y + 0.04);
        vMist = mist; vAge = age;
      }`,
    fragmentShader: `
      precision highp float; float sq(float x) { return x * x; } uniform vec3 uCool, uWarm, uGlow; uniform float uGlowOn; uniform float uFade; varying float vA, vMist, vAge; varying vec2 vDir;
      void main() {
        if (!(vA > 0.002)) discard;
        vec2 c = gl_PointCoord * 2.0 - 1.0; c.y = -c.y;
        float along = dot(c, vDir), side = dot(c, vec2(-vDir.y, vDir.x));
        float r = mix(length(vec2(along, side * 1.7)), length(c), vMist);            // a streak for a drop, a disc for mist
        float a = mix(1.0 - smoothstep(0.35, 1.0, r), sq(1.0 - min(r, 1.0)), vMist) * vA * uFade;
        if (!(a > 0.003)) discard;
        vec3 col = uCool * mix(2.6, 1.2, vMist) + uWarm * mix(1.2, 0.5, vMist) * exp(-vAge * 2.2);  // lit by the dusk sky, and warmly by the windows while it is still beside them
        col += uGlow * uGlowOn * mix(1.5, 0.6, vMist) * exp(-vAge * 0.9);            // and it carries the sea's own light with it
        gl_FragColor = vec4(col, a);
      }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 6; points.name = 'spray'; scene.add(points);

  let head = 0, dirty = false, seedN = 1; const W = {}, acc = new Float32Array(AXLES.length * 2 + 1);
  const rnd = () => { seedN = (seedN * 1664525 + 1013904223) >>> 0; return seedN / 4294967296; };
  function emit(x, y, z, vx, vy, vz, t, mist) {
    const i = head; head = (head + 1) % N; p0[i * 3] = x; p0[i * 3 + 1] = y; p0[i * 3 + 2] = z; v0[i * 3] = vx; v0[i * 3 + 1] = vy; v0[i * 3 + 2] = vz;
    born[i * 2] = t; born[i * 2 + 1] = mist ? 0.72 + 0.28 * rnd() : 0.72 * rnd(); dirty = true;
  }
  // t = the world's clock, dt = the frame's length, s = where the middle of the train is on the line, v = its speed
  function update(t, dt, s, v, camera, height) {
    mat.uniforms.uTime.value = t; mat.uniforms.uScale.value = height * camera.projectionMatrix.elements[5] * 0.5;
    const k = Math.min(v / 16, 1.2); if (k < 0.06 || dt <= 0) return;
    for (let i = 0; i < AXLES.length; i++) {
      trackAt(s + AXLES[i], W); if (W.y > 0.12) { acc[i * 2] = acc[i * 2 + 1] = 0; continue; }          // this axle is up on the viaduct, clear of the sea
      const lead = i === 0 ? 3.2 : i === AXLES.length - 1 ? 1.6 : 1, wet = 1 - W.y / 0.12;
      for (let side = 0; side < 2; side++) { const sg = side ? 1 : -1, j = i * 2 + side; acc[j] += 75 * k * k * lead * wet * dt;
        while (acc[j] >= 1) { acc[j] -= 1; const mist = rnd() < 0.3, back = (rnd() - 0.5) * 0.7, born = t - rnd() * dt;
          // a wheel throws a fan: outward and up at 18 to 52 degrees, most of it at much the same speed, so the drops fly as a curtain
          const el = (18 + 34 * rnd()) * Math.PI / 180, sp = (mist ? 1.2 + 1.4 * rnd() : 2.6 + 3.2 * rnd() * (0.5 + 0.5 * rnd())) * (0.35 + 0.65 * k) * (i === 0 ? 1.3 : 1);
          const out = sp * Math.cos(el), up = sp * Math.sin(el) * (mist ? 1.5 : 1), fwd = v * (mist ? 0.04 + 0.08 * rnd() : 0.08 + 0.2 * rnd());
          emit(W.x + W.rx * sg * (gauge + 0.06 * rnd()) + W.dx * back, Math.max(W.y, 0) + 0.03, W.z + W.rz * sg * (gauge + 0.06 * rnd()) + W.dz * back,
            W.dx * fwd + W.rx * sg * out, up, W.dz * fwd + W.rz * sg * out, born, mist); } }
    }
    // behind the last axle the water closes in between the rails and stands up in a low plume
    trackAt(s + AXLES[AXLES.length - 1] - 1.4, W);
    if (W.y <= 0.12) { const j = AXLES.length * 2; acc[j] += 90 * k * k * dt;
      while (acc[j] >= 1) { acc[j] -= 1; const mist = rnd() < 0.5, lat = (rnd() - 0.5) * 1.1, sd = (rnd() - 0.5) * 1.3, fwd = v * (0.03 + 0.12 * rnd());
        emit(W.x + W.rx * lat, 0.03, W.z + W.rz * lat, W.dx * fwd + W.rx * sd, (mist ? 1.2 + 1.4 * rnd() : 1.8 + 3.6 * rnd()) * (0.35 + 0.65 * k), W.dz * fwd + W.rz * sd, t - rnd() * dt, mist); } }
    if (dirty) { aP.needsUpdate = aV.needsUpdate = aB.needsUpdate = true; dirty = false; }
  }
  return { points, update, material: mat, get count() { let n = 0; const t = mat.uniforms.uTime.value; for (let i = 0; i < N; i++) if (t - born[i * 2] < LIFE) n++; return n; } };
}
