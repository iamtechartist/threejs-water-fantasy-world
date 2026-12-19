// The tram: two cars back to back, running clockwise round the loop to a timetable, stopping at both halts.
// One saloon car, modelled in Blender (art/tram.py -> public/models/car.glb), is drawn twice: its body, the saloon
// inside with its baked lamp light, the window glass and four turning wheelsets. Each car sits on two bogie points
// on the line, so it turns with the curve and tilts with the climb onto the viaduct.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { propMaterial, lods } from './props.js';
import { trackAt, LEN, STATIONS } from './world.js';
import { cabinMaterial, glassMaterial } from './cabin.js';

export const CAR = { len: 11.6, gap: 0.5, bogie: 3.55, axle: 0.90, wheel: 0.36, floor: 1.02, rail: 0, gauge: 0.72, fold: { y: 4.15, z: [2.2, 3.4], x: 0.75, k: 0.25 } };   // m; floor = cabin floor above the rail top; rail = the car's origin above the rail top (the treads stand on it)
// car space: x to the car's right, y up from the rail top, -z the way it faces
export const CABIN = { eye: [0.0, 2.47, 3.9], half: [1.36, 5.75], top: 3.9 };

// ---------- the timetable: where the middle of the train is at time t, and how fast it goes ----------
export const VMAX = 22, ACC = 1.3, BRK = 1.3, DWELL = 7;   // m/s, m/s2, m/s2, s at each halt
const legs = STATIONS.map((S, i) => { const N = STATIONS[(i + 1) % STATIONS.length], d = ((N.s - S.s) % LEN + LEN) % LEN || LEN;
  const ta = VMAX / ACC, da = (VMAX * VMAX) / (2 * ACC), tb = VMAX / BRK, db = (VMAX * VMAX) / (2 * BRK), tc = (d - da - db) / VMAX;
  return { from: S, to: N, d, ta, da, tb, db, tc, T: ta + tc + tb }; });
export const CYCLE = legs.reduce((a, l) => a + l.T + DWELL, 0);
export function timetable(t, out = {}) {
  t = ((t % CYCLE) + CYCLE) % CYCLE;
  for (let i = 0; i < legs.length; i++) { const l = legs[i];
    if (t < DWELL) { out.s = l.from.s; out.v = 0; out.a = 0; out.state = 'stop'; out.station = i; out.k = t / DWELL; out.left = DWELL - t; return out; }
    t -= DWELL;
    if (t < l.T) { let d, v, a;
      if (t < l.ta) { d = 0.5 * ACC * t * t; v = ACC * t; a = ACC; }
      else if (t < l.ta + l.tc) { d = l.da + VMAX * (t - l.ta); v = VMAX; a = 0; }
      else { const r = l.T - t; d = l.d - 0.5 * BRK * r * r; v = BRK * r; a = -BRK; }
      out.s = (l.from.s + d) % LEN; out.v = v; out.a = a; out.state = 'run'; out.station = (i + 1) % legs.length; out.k = t / l.T; out.left = l.T - t; return out; }
    t -= l.T; }
  out.s = legs[0].from.s; out.v = 0; out.a = 0; out.state = 'stop'; out.station = 0; out.k = 0; out.left = DWELL; return out;
}

export async function makeTrain({ scene, sea, lights, gain = 5.5, show = 0 }) {
  const base = import.meta.env.BASE_URL + 'models/'; await lods.ready;
  const [gltf, info] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(base + 'car.glb'), fetch(base + 'car.json').then((r) => r.json()).catch(() => ({}))]);
  let lightMap = null;
  if (info.lightmap) { lightMap = await new THREE.TextureLoader().loadAsync(base + info.lightmap); lightMap.flipY = false; lightMap.colorSpace = THREE.NoColorSpace; lightMap.anisotropy = 4; lightMap.generateMipmaps = true; lightMap.minFilter = THREE.LinearMipmapLinearFilter; }
  // the packed file keeps its points as small whole numbers, with the scale on each part: so keep each part's own matrix
  const part = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh) part[o.name] = o; });
  // There is no wire over the sea, so the pantograph rides folded down on the roof: everything of it above its base is laid flat
  { const o = part.body, p = o.geometry.attributes.position, m = o.matrixWorld, mi = m.clone().invert(), v = new THREE.Vector3(), F = CAR.fold;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); if (v.y > F.y && v.z > F.z[0] && v.z < F.z[1] && Math.abs(v.x) < F.x) { v.y = F.y + (v.y - F.y) * F.k; v.applyMatrix4(mi); p.setXYZ(i, v.x, v.y, v.z); } }
    p.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }
  const make = (name, mat) => { const m = new THREE.Mesh(part[name].geometry, mat); m.matrixAutoUpdate = false; m.matrix.copy(part[name].matrixWorld); return m; };
  const bodyMat = propMaterial(sea, { emit: 2.3, gain: 1.15 });
  const group = new THREE.Group(); group.name = 'train';
  const axles = [-CAR.bogie - CAR.axle, -CAR.bogie + CAR.axle, CAR.bogie - CAR.axle, CAR.bogie + CAR.axle], inv = new THREE.Matrix4(), eye = new THREE.Vector3();
  const cars = [0, 1].map((i) => {
    const g = new THREE.Group(); g.name = 'car' + i; g.matrixAutoUpdate = false; group.add(g);
    const body = make('body', bodyMat); body.layers.enable(1);
    const cabin = make('cabin', cabinMaterial(sea, { lightMap, lightScale: info.lightScale ?? 1, gain, show }));
    const glass = make('glass', glassMaterial(sea)); glass.renderOrder = 9;   // after the water's surface and everything else see-through, always: an order that changes from frame to frame flickers
    // is the eye in this car? Then its glass is seen from the lit side
    glass.onBeforeRender = (r, s, cam) => { eye.copy(cam.position).applyMatrix4(inv.copy(g.matrixWorld).invert()); glass.material.uniforms.uEyeIn.value = Math.abs(eye.x) < CABIN.half[0] && Math.abs(eye.z) < CABIN.half[1] && eye.y > 0.9 && eye.y < CABIN.top ? 1 : 0; };
    const wheels = axles.map((z) => { const w = new THREE.Group(), m = make('wheels', bodyMat); m.layers.enable(1); w.add(m); w.position.set(0, CAR.wheel, z); w.rotation.order = 'YXZ'; w.userData.z = z; g.add(w); return w; });
    g.add(body, cabin, glass); lods.make(body, g, 110, 0.22);
    return { group: g, mesh: g, body, cabin, glass, wheels, off: (i ? -1 : 1) * (CAR.len + CAR.gap) / 2, turn: i ? Math.PI : 0, pos: new THREE.Vector3(), X: new THREE.Vector3(), Y: new THREE.Vector3(), Z: new THREE.Vector3(), matrix: new THREE.Matrix4(),
      glow: lights.add(0, 1.6, 0, 0xffa24a, 6.5, 1.25), head: lights.add(0, 1, 0, 0xffd9a0, 7.0, i ? 0.9 : 1.5) }; });
  scene.add(group);
  function setInside() {}
  // the water's mirror shows the lit windows, not the furniture behind them
  const beforeMirror = () => { for (const c of cars) c.cabin.visible = false; }, afterMirror = () => { for (const c of cars) c.cabin.visible = true; };

  const A = {}, B = {}, W = {}, api = { swivel: true }, state = { s: 0, v: 0, a: 0, state: 'stop', station: 0, k: 0, left: 0 }, turn = new THREE.Matrix4().makeRotationY(Math.PI);
  function place(s) {
    for (const c of cars) {
      trackAt(s + c.off + CAR.bogie, A); trackAt(s + c.off - CAR.bogie, B);
      c.pos.set((A.x + B.x) / 2, (A.y + B.y) / 2 + CAR.rail, (A.z + B.z) / 2);
      c.Z.set(B.x - A.x, B.y - A.y, B.z - A.z).normalize();             // back along the line
      c.X.set(c.Z.z, 0, -c.Z.x).normalize(); c.Y.crossVectors(c.Z, c.X).normalize();
      c.matrix.makeBasis(c.X, c.Y, c.Z).setPosition(c.pos);              // car space to world: -z is the way the train goes
      c.group.matrix.copy(c.matrix); if (c.turn) c.group.matrix.multiply(turn);
      c.group.matrixWorldNeedsUpdate = true; c.cabin.material.uniforms.uCarInv.value.copy(c.group.matrix).invert();
      // Each wheelset stands on the rails where it is, turned the way the line runs there: on a curve or a change of slope the
      // car's body is a straight chord, and wheels fixed to it would ride a few centimetres off the rail heads
      const roll = (c.turn ? 1 : -1) * s / CAR.wheel, f = c.turn ? -1 : 1;
      for (const w of c.wheels) { const zc = f * w.userData.z; w.rotation.x = roll;
        if (!api.swivel) { w.position.set(0, CAR.wheel, w.userData.z); w.rotation.y = 0; continue; }
        trackAt(s + c.off - zc, W); const ox = W.x - c.pos.x, oy = W.y + CAR.rail + CAR.wheel - c.pos.y, oz = W.z - c.pos.z;
        const xc = ox * c.X.x + oy * c.X.y + oz * c.X.z, yc = ox * c.Y.x + oy * c.Y.y + oz * c.Y.z, dxc = W.dx * c.X.x + W.dz * c.X.z;
        w.position.set(f * xc, yc, w.userData.z); w.rotation.y = -Math.asin(Math.max(-1, Math.min(1, dxc))); }
      c.glow.pos.copy(c.pos).addScaledVector(c.Y, 1.9);
      c.head.pos.copy(c.pos).addScaledVector(c.Z, (c.turn ? 1 : -1) * (CAR.len / 2 + 2.0)).addScaledVector(c.Y, 0.9);
    }
  }
  function update(t) { timetable(t, state); place(state.s); return state; }
  update(0);
  return Object.assign(api, { group, cars, setInside, beforeMirror, afterMirror, CABIN, state, update, place, material: bodyMat });
}
