// The lighthouse's beam: two pencils of light back to back from the lamp room, turning once in 24 seconds and tipped a little
// down, so that far out they meet the sea. What they light (the water's glitter, the sand, the tram, the halts) is worked
// out in the shaders from the two shared values set here.
//
// A beam is not a thing with a surface. What the eye sees is the dusk haze it passes through, lit, and how bright a line of
// sight looks is how much lit haze lies along it. So nothing here is shaded as a shape: for every pixel the light gathered
// along the eye's own ray is worked out exactly (the pencil is brightest on its axis and fades smoothly to nothing at its
// sides, it spreads and thins with distance, and it stops at the water). That gives the things a real beam has and a cone
// with a texture has not: no edge anywhere, a core that is brighter because the eye looks through more of it, a shaft that
// swells as it swings toward the eye and narrows to a line seen from the side, and a lamp that flares when it points at you.
// The cone drawn below is only the region in which that sum is asked for.
import * as THREE from 'three';

const LEN = 300, TILT = 4.5 * Math.PI / 180, PERIOD = 24;
const SIG0 = 0.34, SPREAD = 0.0125;                      // the pencil's half-width at the lens (m), and how much it widens per metre

export function makeBeam({ scene, sea, at }) {
  // one region along +x, the other along -x, each wide enough to hold the pencil out to where it has faded away, closed at both ends
  const SEG = 20, RINGS = 8, pos = [], side_ = [], idx = [];
  const cT = Math.cos(TILT), sT = Math.sin(TILT), rad = (l) => 2.9 * (SIG0 + l * SPREAD) + 0.3;
  for (const side of [1, -1]) { const base = pos.length / 3, ax = [side * cT, -sT, 0], up = [side * sT, cT, 0];   // each dips the way it points
    for (let j = 0; j <= RINGS; j++) { const l = -1 + (LEN + 3) * Math.pow(j / RINGS, 1.5), r = rad(Math.max(l, 0));
      for (let i = 0; i <= SEG; i++) { const a = (i / SEG) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); pos.push(ax[0] * l + up[0] * c * r, ax[1] * l + up[1] * c * r, sn * r); side_.push(side); } }
    const tri = (a, b, c) => (side < 0 ? idx.push(a, b, c) : idx.push(a, c, b));          // every face looks outward, on both of them
    for (let j = 0; j < RINGS; j++) for (let i = 0; i < SEG; i++) { const a = base + j * (SEG + 1) + i, b = a + 1, c = a + SEG + 1, d = c + 1; tri(a, c, b); tri(b, c, d); }
    for (const [l, ring, flip] of [[-1, 0, false], [LEN + 2, RINGS, true]]) { const c0 = pos.length / 3; pos.push(ax[0] * l, ax[1] * l, 0); side_.push(side);
      for (let i = 0; i < SEG; i++) { const a = base + ring * (SEG + 1) + i; if (flip) tri(c0, a + 1, a); else tri(c0, a, a + 1); } } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side_, 1)); geo.setIndex(idx);
  const U = sea.shared, lamp = new THREE.Vector3(at[0], at[1], at[2]);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,   // the far wall of the region: there is one on every line of sight, whether the eye is outside it or in it
    uniforms: { uCam: U.uCam, uTime: U.uTime, uNoise: U.uNoise, uLamp: { value: lamp }, uDir: U.uBeamDir, uGain: { value: 0.46 } },
    vertexShader: `attribute float aSide; varying vec3 vW; varying float vSide;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vSide = aSide; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `precision highp float; uniform vec3 uCam, uLamp, uDir; uniform float uTime, uGain; uniform sampler2D uNoise; varying vec3 vW; varying float vSide;
      float erf_(float x) { float x2 = x * x; return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + 0.147 * x2) / (1.0 + 0.147 * x2))); }
      void main() {
        float sd = vSide > 0.0 ? 1.0 : -1.0; vec3 B = vec3(uDir.x * sd, uDir.y, uDir.z * sd);
        vec3 D = normalize(vW - uCam), w = uCam - uLamp;
        float b = dot(D, B), d = dot(D, w), e = dot(B, w), den = max(1.0 - b * b, 6e-4);
        float tN = (b * e - d) / den;                                                  // where along the eye's ray it passes nearest the pencil's axis
        // the stretch of that ray that counts: in front of the eye, beside the lit length of the pencil, above the water
        float t0 = 0.0, t1 = 4000.0;
        if (abs(b) > 1e-4) { float ta = -e / b, tb = (${LEN.toFixed(1)} - e) / b; t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb)); }
        else if (e < 0.0 || e > ${LEN.toFixed(1)}) discard;
        if (D.y < -1e-4) t1 = min(t1, uCam.y / -D.y);
        if (!(t1 > t0)) discard;
        float s = clamp(e + b * clamp(tN, t0, t1), 0.0, ${LEN.toFixed(1)});               // how far out along the pencil that is
        vec3 q = w + D * tN - B * (e + b * tN); float r2 = dot(q, q);                  // how far the ray passes from the axis
        float sig = ${SIG0} + s * ${SPREAD}, k = sqrt(den) / sig;
        float path = exp(-r2 / (sig * sig)) * 0.8862 / k * (erf_(k * (t1 - tN)) - erf_(k * (t0 - tN)));   // metres of lit haze along the ray
        path = 16.0 * (1.0 - exp(-path / 16.0));                                       // looked at end on, the eye would be dazzled: it swells, it does not flash
        // the light in the pencil: it thins as it spreads and as the haze takes it, and gives out toward its far end
        float I = pow(${SIG0} / sig, 1.4) * exp(-s / 240.0) * (1.0 - smoothstep(${(LEN * 0.55).toFixed(1)}, ${LEN.toFixed(1)}, s)) * smoothstep(0.0, 1.2, s);
        float toward = 0.5 - 0.5 * b, phase = 0.75 + 1.1 * toward * toward * toward;    // haze throws light on mostly forward: a beam coming at you is brighter than one going away
        float haze = 0.84 + 0.32 * texture2D(uNoise, vec2(s * 0.0007 - uTime * 0.0012, 0.31 + sd * 0.2)).r;   // the air is not even
        float a = I * path * phase * haze * uGain;
        a = 0.5 * (1.0 - exp(-a / 0.5));
        gl_FragColor = vec4(mix(vec3(1.0, 0.78, 0.48), vec3(1.0, 0.93, 0.78), clamp(a * 2.2, 0.0, 1.0)) * a, 1.0);   // warm at its faint edge, near white in the core
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.name = 'beam'; mesh.position.copy(lamp); mesh.rotation.order = 'YZX'; scene.add(mesh);

  // the lens itself: a point of light with a soft halo, which flares as a pencil swings through the eye
  const flare = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uCam: U.uCam, uDir: U.uBeamDir, uScale: { value: 500 }, uGain: { value: 1 } },
    vertexShader: `uniform vec3 uCam, uDir; uniform float uScale; varying float vAim;
      void main() { vec3 L = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, to = uCam - L; float dist = length(to); to /= max(dist, 1e-3);
        vAim = max(dot(to, uDir), dot(to, vec3(-uDir.x, uDir.y, -uDir.z)));              // 1 when a pencil points straight at the eye
        vec4 mv = viewMatrix * vec4(L + to * min(2.2, dist * 0.5), 1.0); gl_Position = projectionMatrix * mv;   // stood just outside the lamp room's glass
        gl_PointSize = clamp(uScale * 7.0 / max(-mv.z, 1.0), 6.0, 260.0); }`,
    fragmentShader: `precision highp float; uniform float uGain; varying float vAim;
      void main() { vec2 c = gl_PointCoord * 2.0 - 1.0; float r = length(c); if (r > 1.0) discard;
        float aim = exp(-(1.0 - vAim) / 0.0035), fade = (1.0 - r) * (1.0 - r);
        float core = exp(-r * r * 220.0) * (0.9 + 3.0 * aim), halo = exp(-r * 5.5) * (0.10 + 0.55 * aim) * fade;
        float streak = exp(-abs(c.y) * 38.0) * exp(-abs(c.x) * 3.2) * 0.30 * aim * fade;   // the lens draws the flare out sideways
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.60) * (core + halo + streak) * uGain, 1.0); }`,
  }));
  flare.frustumCulled = false; flare.renderOrder = 9; flare.name = 'beamLamp'; flare.position.copy(lamp); scene.add(flare);

  U.uBeam.value.set(at[0], at[1], at[2], 3.0);
  function update(t, height = 800) { const a = (t / PERIOD) * Math.PI * 2; mesh.rotation.y = -a; U.uBeamDir.value.set(Math.cos(a) * cT, -sT, Math.sin(a) * cT); flare.material.uniforms.uScale.value = height * 0.5; }
  return { mesh, flare, update, material: mat, PERIOD, TILT };
}
