import * as THREE from 'three';
import { loader } from './ta-loader.js';
import { makeWaves } from './waves.js';
import { makeSky, makeSkyUniforms, dirFrom } from './sky.js';
import { makeSea } from './sea.js';
import { LAYOUT, makeDepthMap, seaDepth, trackAt, trackDistance, LEN, STATIONS } from './world.js';
import { makePost } from './post.js';
import { makeLights, lods } from './props.js';
import { makeTrack } from './track.js';
import { makeJellies } from './jelly.js';
import { makeLife } from './life.js';
import { makeTrain, CAR, CABIN, timetable, CYCLE, DWELL } from './train.js';
import { makeSights } from './sights.js';
import { makePlaces } from './places.js';
import { makeSound } from './sound.js';
import { makeSpray } from './spray.js';
import { makeBeam } from './beam.js';
import { makeWhale, makeWhalePath, WHALE } from './whale.js';

const Q = new URLSearchParams(location.search);
const num = (k, d) => (Q.has(k) && Q.get(k) !== '' && !Number.isNaN(Number(Q.get(k))) ? Number(Q.get(k)) : d);
const DEG = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (k) => k * k * (3 - 2 * k);

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x1a1030, 1);

const keyDir = dirFrom(num('kaz', LAYOUT.key.az), num('kel', LAYOUT.key.el)).normalize();
const keyColor = new THREE.Color(1.0, 0.72, 0.42).multiplyScalar(num('key', 0.55));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.12, 30000);
const TRAIN_T0 = 2;                                     // the tram stands at Lantern Halt when the page opens, and leaves five seconds later

// ---------- the views ----------
// fixed: a place to stand (pos, the compass bearing and tilt of the look). orbit: round the tram. cabin: a seat inside.
const V = LAYOUT.views;
const TOUCH = matchMedia('(pointer: coarse)').matches;      // a finger, not a mouse: the hints say pinch
const VIEWS = {
  halt: { kind: 'fixed', ...V.halt, hint: `Drag to look around · ${TOUCH ? 'pinch' : 'scroll'} to zoom` },
  viaduct: { kind: 'fixed', ...V.viaduct, hint: `Drag to look around · ${TOUCH ? 'pinch' : 'scroll'} to zoom` },
  lighthouse: { kind: 'fixed', ...V.lighthouse, hint: `Drag to look around · ${TOUCH ? 'pinch' : 'scroll'} to zoom` },
  follow: { kind: 'orbit', ...V.follow, hint: `Drag to circle the tram · ${TOUCH ? 'pinch' : 'scroll'} to move in` },
  inside: { kind: 'cabin', ...V.inside, hint: 'Drag to look out of the windows' },
};

async function start() {
  loader.progress(0.08);
  const waves = makeWaves(renderer, keyDir);
  const skyU = makeSkyUniforms(keyDir);
  const sky = makeSky(skyU); sky.dome.scale.setScalar(9000); scene.add(sky.dome);
  const depthMap = makeDepthMap();
  const sea = makeSea(renderer, { sunDir: keyDir, sunColor: keyColor, waves, depthMap, skyU });
  sea.shared.uDebug.value = num('debug', 0); sea.shared.uCaustGain.value = num('caust', 1.7); sea.shared.uAmbient.value.set(0.07, 0.10, 0.24).multiplyScalar(num('amb', 1));
  if (Q.has('nosurf')) sea.surface.visible = false;
  scene.add(sea.floor, sea.surface);
  const lights = makeLights(sea); sea.shared.uLoop.value.set(LAYOUT.loop.cx, LAYOUT.loop.R, LAYOUT.loop.half);
  const track = makeTrack({ scene, sea, lights });
  loader.progress(0.3);
  const places = await makePlaces({ scene, sea, lights, turn: { station: Q.has('sturn'), lantern: num('lturn', 0), lighthouse: num('hturn', 0) } });
  const sights = await makeSights({ scene, sea, lights });
  // no jelly drifts where a gate's footing stands in the water or a fall comes down
  const keepOut = [...sights.gates.flatMap((g) => { const T = trackAt(g.s); return [-1, 1].map((k) => [T.x + T.rx * k * 6, T.z + T.rz * k * 6, 4.8]); }), ...sights.falls.map((f) => [f.foot.x, f.foot.z, f.reach + 1.5])];
  const whalePath = makeWhalePath();                                        // the whale's round: no jelly drifts in its way
  const jellies = makeJellies({ scene, sea, lights, walks: places.walks, keepOut, gone: (x, z) => whalePath.dist(x, z) < WHALE.room });
  const life = makeLife({ scene, sea, jellies: jellies.items });
  const whale = Q.has('nowhale') ? null : makeWhale({ scene, sea, lights, path: whalePath });
  const spray = makeSpray({ scene, trackAt, gauge: CAR.gauge });
  const beam = places.beacon && !Q.has('nobeam') ? makeBeam({ scene, sea, at: places.beacon.pos.toArray() }) : null;
  loader.progress(0.6);
  const train = await makeTrain({ scene, sea, lights, gain: num('cgain', 5.5), show: num('cshow', 0) });
  loader.progress(0.85);
  const sound = makeSound();

  const post = makePost(renderer), grade = post.grade;
  grade.uniforms.uExposure.value = num('exp', 1.0); grade.uniforms.uSat.value = num('sat', 1.06); grade.uniforms.uBloom.value = num('bloom', 0.5);

  // ----- size and quality -----
  let pr = 1, wide = 1; const quality = { cap: num('cap', 2.3e6), max: 2.6e6, fast: 0, slow: 0, top: 2.6e6, hold: 0 };
  // A change of size is only noted here and carried out at the start of the next frame, just before it is drawn: sizing a
  // canvas empties it, so doing that after the frame was drawn showed one blank frame, a flash, at every change.
  let sizeDue = false; const resize = () => { sizeDue = true; };
  function applySize() {
    sizeDue = false; const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    pr = num('px', Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(quality.cap / (w * h))));
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    const dw = renderer.domElement.width, dh = renderer.domElement.height;
    post.setSize(dw, dh); sea.setSize(dw * 0.8, dh * 0.8);
    camera.aspect = w / h; wide = w / h;
  }
  new ResizeObserver(resize).observe(canvas); applySize();
  // a tall screen keeps the width of view the wide picture has round its middle
  const fovFor = (f) => (wide >= 1.25 ? f : clamp(2 * Math.atan(Math.tan((f * DEG) / 2) * Math.min(1.25 / wide, 1.9)) / DEG, f, 84));

  // ----- which view, and what the visitor has turned -----
  const ui = { views: document.getElementById('views'), angles: document.getElementById('angles'), snap: document.getElementById('snap'), hint: document.getElementById('hint'), where: document.getElementById('where'), snd: document.getElementById('snd'), code: document.getElementById('code') };
  const cur = { name: null, yaw: 0, pitch: 0, zoom: 1, dist: 1 }, blend = { k: 1, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 };
  const pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 }, tgt = new THREE.Vector3(), tmpM = new THREE.Matrix4(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), td = {};
  let hintTimer = 0, first = true;

  // ----- the camera's places: round the tram when following it, and seats when riding it -----
  // Following: one steady place each side of the tram and above it, or the tour (the shots below, one after another).
  // Riding: the aisle seat, a seat at a window on either side, and the driver's place behind the front glass.
  const ANGLES = {
    front: { label: 'Front', kind: 'rail', ds: 34, h: 2.6, look: 1.9, fov: 46 },
    left: { label: 'Left', kind: 'orbit', yaw: 300, pitch: 5, dist: 15, fov: 50 },
    right: { label: 'Right', kind: 'orbit', yaw: 55, pitch: 16, dist: 16.5, fov: 50 },
    behind: { label: 'Behind', kind: 'rail', ds: -36, h: 6.2, ahead: 16, look: 3.2, fov: 50 },
    above: { label: 'Above', kind: 'orbit', yaw: 180, pitch: 72, dist: 42, fov: 46 },
    tour: { label: 'Tour' },
  };
  const SEATS = {
    aisle: { label: 'Aisle', eye: CABIN.eye, hint: 'Drag to look out of the windows' },
    sea: { label: 'Sea window', eye: [-0.6, 2.42, -0.75], yaw: -74, pitch: -3, fov: 62, yawRange: [-70, 70], pitchRange: [-30, 30], hint: 'Drag to look along the sea' },
    lagoon: { label: 'Lagoon window', eye: [0.6, 2.42, -0.75], yaw: 74, pitch: -3, fov: 62, yawRange: [-70, 70], pitchRange: [-30, 30], hint: 'Drag to look across the lagoon' },
    front: { label: 'Driver', eye: [-0.44, 2.5, -4.75], yaw: 4, pitch: -4, fov: 62, yawRange: [-80, 80], pitchRange: [-30, 30], hint: 'Drag to look around from the front' },
  };
  const sub = { follow: ANGLES[Q.get('angle')] ? Q.get('angle') : 'tour', inside: SEATS[Q.get('seat')] ? Q.get('seat') : 'aisle' };
  // the view as it stands: a seat's own settings laid over the riding view's
  const spec = (name = cur.name) => (name === 'inside' ? { ...VIEWS.inside, ...SEATS[sub.inside] } : VIEWS[name]);
  // One picture melts into the next: the frame on screen is kept on a sheet over the canvas and fades away over the new view
  let snapThen = null; const sctx = ui.snap.getContext('2d');
  function dissolve(then) { if (snapThen || !canvas.clientWidth) { then(); return; } snapThen = then; }
  function takeSnap() { const f = snapThen; snapThen = null; const w = Math.min(canvas.width, 1440), h = Math.max(1, Math.round(w * canvas.height / canvas.width));
    if (ui.snap.width !== w || ui.snap.height !== h) { ui.snap.width = w; ui.snap.height = h; }
    try { sctx.drawImage(canvas, 0, 0, w, h); ui.snap.style.transition = 'none'; ui.snap.style.opacity = '1'; } catch (e) { /* no sheet: the view simply changes */ }
    f(); requestAnimationFrame(() => requestAnimationFrame(() => { ui.snap.style.transition = 'opacity 0.75s ease'; ui.snap.style.opacity = '0'; })); }
  // the second row of buttons: the places the camera can take in this view
  function paintSub() { const g = cur.name, on = g === 'follow' && auto.manual ? null : sub[g]; for (const b of ui.angles.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.sub === on)); }
  function showSub(name) { const set = name === 'follow' ? ANGLES : name === 'inside' ? SEATS : null; ui.angles.classList.toggle('has', !!set);
    ui.angles.innerHTML = set ? Object.entries(set).map(([k, v]) => `<button type="button" data-sub="${k}" aria-pressed="false">${v.label}</button>`).join('') : ''; ui.angles.setAttribute('aria-label', name === 'inside' ? 'Seat' : 'Camera'); if (set) paintSub(); }
  function setSub(key) { const g = cur.name; if (!(g === 'follow' ? ANGLES : g === 'inside' ? SEATS : {})[key]) return; if (sub[g] === key && !(g === 'follow' && auto.manual)) return;
    dissolve(() => { sub[g] = key; if (g === 'follow') { auto.manual = false; auto.i = -1; } else { const v = spec(); cur.yaw = v.yaw ?? 0; cur.pitch = v.pitch ?? 0; cur.zoom = 1; ui.hint.textContent = v.hint; } paintSub(); }); }
  ui.angles.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSub(b.dataset.sub); });

  // ----- the tour: the follow view composing its own shots -----
  // Each shot holds from the metre of the line where the middle of the tram reaches `from` until the next shot's. orbit: round the tram
  // (yaw from the way it faces: 0 ahead, 90 its lagoon side, 180 behind, 270 the open sea; then pitch, or alt = the camera's own height
  // above the water; dist). rail: the camera rides the line itself, ds metres ahead of the tram's middle, h above the rail, lat to the
  // lagoon side. ahead and look move the point it looks at (m ahead of the leading car's middle, m above it). Pairs run start to end.
  // creature: the camera leaves the tram for the whale or a manta: back metres behind it as seen from metre `facing` of the line (so
  // the viaduct and the tram are behind it in the picture), up above the water, looking aim of the way from it to that point.
  const SHOTS = [
    { name: 'coming in to Lantern Halt', from: 80, kind: 'orbit', yaw: [203, 222], pitch: [6, 7], dist: [27, 24], fov: 46 },
    { name: 'the saloon, at Lantern Halt', from: 110, after: 2, kind: 'orbit', yaw: [258, 282], pitch: [3, 3.5], dist: [13.5, 12.5], look: 2.1, fov: 50 },
    { name: 'through the gate', from: 110, after: DWELL, kind: 'rail', ds: [-33, -36], h: [6.6, 6.0], ahead: 16, look: 3.2, fov: 50 },
    { name: 'the climb', from: 216, kind: 'orbit', yaw: [120, 84], alt: [2.0, 3.4], dist: [25, 36], fov: 48 },
    { name: 'a manta over the city', from: 300, kind: 'creature', who: 'manta', facing: 346, back: [17, 15], up: [6.6, 6.0], aim: 0.05, look: 0.3, fov: 54 },
    { name: 'the star whale', from: 392, kind: 'creature', who: 'whale', facing: 432, back: [27, 24], up: [13.5, 12], aim: 0.10, look: 0.6, fov: 54 },
    { name: 'the way down', from: 490, kind: 'orbit', yaw: [62, 100], alt: [3.0, 2.0], dist: [36, 34], fov: 48 },
    { name: 'out of the gate', from: 566, kind: 'rail', ds: [38, 34], h: [2.6, 2.4], look: 1.9, fov: 46 },
    { name: 'coming in to Lighthouse Halt', from: 660, kind: 'orbit', yaw: [346, 330], pitch: [5, 7], dist: [27, 24], fov: 46 },
    { name: 'the saloon, at Lighthouse Halt', from: 707, after: 2, kind: 'orbit', yaw: [284, 262], pitch: [3, 3.5], dist: [13.5, 12.5], look: 2.1, fov: 50 },
    { name: 'wheels in the water', from: 707, after: DWELL, kind: 'orbit', yaw: [292, 262], alt: [1.3, 1.5], dist: [15, 16], look: 1.3, fov: 52 },
    { name: 'the island', from: 775, kind: 'orbit', yaw: [58, 108], pitch: [9, 8], dist: [34, 34], fov: 48 },
    { name: 'the third gate', from: 930, kind: 'orbit', yaw: [316, 284], alt: [2.2, 2.2], dist: [30, 30], fov: 46 },
    { name: 'the headlamp', from: 1075, kind: 'rail', ds: [24, 22], lat: [-2.7, -2.7], h: [1.15, 1.2], look: 1.6, fov: 50 },
    { name: 'home', from: 1160, kind: 'rail', ds: [-36, -38], h: [9.0, 6.0], ahead: 18, look: 3.4, fov: 50 },
  ];
  const pinned = Q.has('yaw') || Q.has('pitch') || Q.has('dist') || Q.get('auto') === '0';   // a camera set in the address stays put
  const auto = { i: -1, manual: pinned, until: 0, cutting: false, tc: 0, t0: [], dur: [] }, ta = {}, tb2 = {};
  { // when the middle of the tram reaches each shot's first metre, by the timetable's own clock
    const tb = {}, s0 = STATIONS[0].s, D = []; let prev = 0, turns = 0;
    for (let u = 0; u <= CYCLE; u += 0.05) { timetable(u, tb); let d = ((tb.s - s0) % LEN + LEN) % LEN; if (d < prev - LEN / 2) turns++; prev = d; D.push(d + turns * LEN); }
    for (const S of SHOTS) { const want = ((S.from - s0) % LEN + LEN) % LEN; let i = D.findIndex((d) => d >= want - 0.02 && d < want + LEN / 2); auto.t0.push(((i < 0 ? 0 : i) * 0.05 + (S.after ?? 0)) % CYCLE); }
    SHOTS.forEach((S, i) => auto.dur.push(((auto.t0[(i + 1) % SHOTS.length] - auto.t0[i]) % CYCLE + CYCLE) % CYCLE));
  }
  const since = (i, tc) => ((tc - auto.t0[i]) % CYCLE + CYCLE) % CYCLE, pair = (v, k) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * k : v);
  function shotAt(tc) { for (let i = 0; i < SHOTS.length; i++) if (since(i, tc) < auto.dur[i]) return i; return 0; }
  // a cut: the picture dips to dark for a moment while the camera changes place
  function cut(then) { auto.cutting = true; dissolve(() => { then(); auto.cutting = false; }); }
  function autoPose(out) {
    const tc = auto.tc, w = shotAt(tc);
    if (auto.i < 0) auto.i = w; else if (w !== auto.i && !auto.cutting) cut(() => { auto.i = shotAt(auto.tc); });
    shotPose(SHOTS[auto.i], Math.min(since(auto.i, tc) / auto.dur[auto.i], 1.2), out);
  }
  // where one shot, or one steady place, puts the camera (k = how far through the shot, 0..1)
  function shotPose(S, k, out) {
    if (S.kind === 'creature') { let cx, cz;
      if (S.who === 'whale') { whalePath.at(whalePath.dAt(auto.tc), ta); cx = ta.x; cz = ta.z; } else { const p = life.mantas[0].mesh.position; cx = p.x; cz = p.z; }
      trackAt(S.facing, tb2); const fx = tb2.x - cx, fz = tb2.z - cz, l = Math.hypot(fx, fz) || 1, b = pair(S.back, k), a = S.aim ?? 0.3;
      out.pos.set(cx - (fx / l) * b, pair(S.up, k), cz - (fz / l) * b); tgt.set(cx + fx * a, S.look ?? 1.2, cz + fz * a);
      out.fov = fovFor(S.fov ?? 48); tmpM.lookAt(out.pos, tgt, up); out.quat.setFromRotationMatrix(tmpM); return; }
    const c = train.cars[0], heading = Math.atan2(-c.Z.x, c.Z.z) / DEG;
    tgt.copy(c.pos).addScaledVector(c.Z, S.ahead !== undefined ? -S.ahead : CAR.len * 0.30); tgt.y += S.look ?? 1.7;
    if (S.kind === 'rail') { trackAt(train.state.s + pair(S.ds, k), ta); const la = pair(S.lat ?? 0, k); out.pos.set(ta.x + ta.rx * la, ta.y + pair(S.h, k), ta.z + ta.rz * la); }
    else { const yaw = heading + pair(S.yaw, k), d = pair(S.dist, k);
      if (S.alt) out.pos.set(tgt.x + Math.sin(yaw * DEG) * d, pair(S.alt, k), tgt.z - Math.cos(yaw * DEG) * d);
      else { dirFrom(yaw, pair(S.pitch, k), dir); out.pos.copy(tgt).addScaledVector(dir, d); } }
    out.pos.y = Math.max(out.pos.y, 0.8); out.fov = fovFor(S.fov ?? 46); tmpM.lookAt(out.pos, tgt, up); out.quat.setFromRotationMatrix(tmpM);
  }
  // the visitor takes the camera: it becomes theirs to circle from where the shot had it, and goes back to the shots after a rest
  function takeOver() {
    if (cur.name !== 'follow') return;
    if (!auto.manual) { const c = train.cars[0], heading = Math.atan2(-c.Z.x, c.Z.z) / DEG; tgt.copy(c.pos).addScaledVector(c.Z, CAR.len * 0.30); tgt.y += 1.7; dir.copy(camera.position).sub(tgt); const d = dir.length() || 1;
      cur.dist = clamp(d, 11, 60); cur.pitch = clamp(Math.asin(clamp(dir.y / d, -1, 1)) / DEG, 2.5, 55); cur.yaw = Math.atan2(dir.x, -dir.z) / DEG - heading;
      blend.pos.copy(camera.position); blend.quat.copy(camera.quaternion); blend.fov = camera.fov; blend.k = 0; blend.T = 0.5; auto.manual = true; paintSub(); }
    auto.until = performance.now() + 12000;
  }

  function apply(name) {
    cur.name = name; const v = spec(name); cur.yaw = first ? num('yaw', v.yaw ?? 0) : v.yaw ?? 0; cur.pitch = first ? num('pitch', v.pitch ?? 0) : v.pitch ?? 0; cur.zoom = first ? num('zoom', 1) : 1; cur.dist = first ? num('dist', v.dist ?? 20) : v.dist ?? 20; first = false;
    train.setInside(name === 'inside'); if (!pinned) auto.manual = false; auto.i = -1; showSub(name);
    for (const b of ui.views.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.view === name));
    ui.hint.textContent = v.hint; ui.hint.classList.add('on'); clearTimeout(hintTimer); hintTimer = setTimeout(() => ui.hint.classList.remove('on'), 5200);
  }
  function go(name) {
    if (!VIEWS[name] || name === cur.name) return;
    const cut = name === 'inside' || cur.name === 'inside';
    if (cut && cur.name) dissolve(() => { apply(name); blend.k = 1; });
    else { blend.pos.copy(camera.position); blend.quat.copy(camera.quaternion); blend.fov = camera.fov; blend.k = cur.name ? 0 : 1; blend.T = 1.5; apply(name); }
  }
  ui.views.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.view); });
  addEventListener('keydown', (e) => { const i = '12345'.indexOf(e.key);
    if (i >= 0 && e.key !== '' && !e.metaKey && !e.ctrlKey) { go([...ui.views.querySelectorAll('button')][i]?.dataset.view); return; }
    if (e.key === 'ArrowLeft') turn(24, 0); else if (e.key === 'ArrowRight') turn(-24, 0); else if (e.key === 'ArrowUp') turn(0, 24); else if (e.key === 'ArrowDown') turn(0, -24); else return; e.preventDefault(); });

  // dragging: pixels to degrees. The picture follows the hand, so the look turns the other way
  function turn(dx, dy) {
    const v = spec(); if (!v) return; const k = 0.11 * (camera.fov / 50) * (900 / Math.max(500, canvas.clientHeight)); takeOver();
    if (v.kind === 'orbit') { cur.yaw -= dx * 0.22; cur.pitch = clamp(cur.pitch + dy * 0.16, 2.5, 55); }
    else { const r = v.yawRange ?? [-180, 180], c = v.yaw ?? 0; cur.yaw -= dx * k; if (r[1] - r[0] < 359) cur.yaw = clamp(cur.yaw, c + r[0], c + r[1]); const pr2 = v.pitchRange ?? [-25, 40]; cur.pitch = clamp(cur.pitch + dy * k, pr2[0], pr2[1]); }
    ui.hint.classList.remove('on');
  }
  function zoomBy(f) { const v = VIEWS[cur.name]; if (!v) return; takeOver(); if (v.kind === 'orbit') cur.dist = clamp(cur.dist * f, 11, 60); else cur.zoom = clamp(cur.zoom * f, 0.55, 1.25); ui.hint.classList.remove('on'); }
  const ptr = new Map(); let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); canvas.classList.add('drag'); pinch = 0; });
  canvas.addEventListener('pointermove', (e) => { const p = ptr.get(e.pointerId); if (!p) return;
    if (ptr.size === 1) turn(e.clientX - p[0], e.clientY - p[1]);
    p[0] = e.clientX; p[1] = e.clientY;
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch > 0 && d > 0) zoomBy(pinch / d); pinch = d; } });
  const lift = (e) => { ptr.delete(e.pointerId); pinch = 0; if (!ptr.size) canvas.classList.remove('drag'); };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(clamp(e.deltaY, -120, 120) * 0.0014)); }, { passive: false });

  // where a view puts the camera this frame
  function compute(name, out) {
    const v = spec(name);
    if (v.kind === 'fixed') { out.pos.set(v.pos[0], v.pos[1], v.pos[2]); dirFrom(cur.yaw, cur.pitch, dir); tgt.copy(out.pos).add(dir); out.fov = fovFor(v.fov * cur.zoom); tmpM.lookAt(out.pos, tgt, up); out.quat.setFromRotationMatrix(tmpM); }
    else if (v.kind === 'orbit' && !auto.manual) { if (sub.follow === 'tour') autoPose(out); else shotPose(ANGLES[sub.follow], 0, out); }
    else if (v.kind === 'orbit') { const c = train.cars[0], heading = Math.atan2(-c.Z.x, c.Z.z) / DEG;      // the way the tram faces, as a bearing
      tgt.copy(c.pos).addScaledVector(c.Z, CAR.len * 0.30); tgt.y += 1.7; dirFrom(heading + cur.yaw, cur.pitch, dir); out.pos.copy(tgt).addScaledVector(dir, cur.dist);
      // stay out of the water, and above the halts' roofs when beside them
      out.pos.y = Math.max(out.pos.y, 0.7); trackDistance(out.pos.x, out.pos.z, td);
      for (const S of STATIONS) if (Math.hypot(out.pos.x - S.x, out.pos.z - S.z) < 26 && td.d < 9 && td.inside) out.pos.y = Math.max(out.pos.y, 6.4);
      out.fov = fovFor(v.fov); tmpM.lookAt(out.pos, tgt, up); out.quat.setFromRotationMatrix(tmpM); }
    else { const c = train.cars[0], e = v.eye ?? CABIN.eye; out.pos.copy(c.pos).addScaledVector(c.X, e[0]).addScaledVector(c.Y, e[1]).addScaledVector(c.Z, e[2]);
      const a = cur.yaw * DEG, p = cur.pitch * DEG, lx = Math.sin(a) * Math.cos(p), ly = Math.sin(p), lz = -Math.cos(a) * Math.cos(p);
      dir.set(0, 0, 0).addScaledVector(c.X, lx).addScaledVector(c.Y, ly).addScaledVector(c.Z, lz); tgt.copy(out.pos).add(dir); out.fov = fovFor(v.fov * cur.zoom); tmpM.lookAt(out.pos, tgt, c.Y); out.quat.setFromRotationMatrix(tmpM); }
  }

  // ----- sound button -----
  const setSound = (v) => { sound.setOn(v); ui.snd.setAttribute('aria-pressed', String(v)); ui.snd.title = v ? 'Sound is on' : 'Sound is off'; };
  ui.snd.addEventListener('click', () => setSound(!sound.on));

  // ----- the frame -----
  const timer = new THREE.Timer(); timer.connect(document);
  const fixedT = Q.has('t') ? num('t', 0) : null, hide = [sea.floor, sea.surface, sky.dome];
  const api = { lights, track, train, jellies, life, places, sights, sea, waves, grade, post, renderer, scene, camera, seaDepth, trackAt, trackDistance, LEN, CAR, skyU, VIEWS, cur, go, auto, SHOTS, shotAt, quality, time: 0, frames: 0, entered: false, tt: num('tt', 0), t0: num('t0', 0), TRAIN_T0, CYCLE };   // t0: seconds added to the scene's clock (a take starts where it likes)
  // where the follow view's own camera is at a moment of the timetable (for the checks in tools/)
  const pose2 = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 };
  api.poseAt = (tc, angle = 'tour') => { train.update(tc); auto.tc = ((tc % CYCLE) + CYCLE) % CYCLE; let i = -1; if (angle === 'tour') { auto.i = -1; const c = auto.cutting; auto.cutting = true; autoPose(pose2); auto.cutting = c; i = auto.i; auto.i = -1; } else shotPose(ANGLES[angle], 0, pose2); return { pos: pose2.pos, shot: i, look: tgt }; };
  Object.assign(api, { ANGLES, SEATS, sub, setSub, sound });
  window.__world = api;
  let frames = 0, whereText = '', acc = 0, accN = 0; const glassEls = [ui.views, ui.angles, ui.where, ui.hint, ui.snd, ui.code];
  // what the water's mirror leaves out: the saloon's furniture (the lit panes stand in for it) and the jellies under the water
  const sunk = []; scene.traverse((o) => { if (['city', 'fish', 'manta', 'whale', 'sleepers'].includes(o.name)) sunk.push(o); });   // wholly under the water (or awash): nothing of them can show in the mirror
  const mirrorHooks = { beforeMirror() { train.beforeMirror(); jellies.sea.visible = false; spray.points.visible = false; if (beam) beam.mesh.visible = beam.flare.visible = false; for (const o of sunk) { o.userData.was = o.visible; o.visible = false; } lods.apply(camera.position, 0.4); }, afterMirror() { lods.apply(camera.position); train.afterMirror(); jellies.sea.visible = true; spray.points.visible = true; if (beam) beam.mesh.visible = beam.flare.visible = true; for (const o of sunk) o.visible = o.userData.was; } };   // the beam is light, not a thing: drawn into the mirror it would blot out the sky's reflection
  api.spray = spray; api.whale = whale; api.beam = beam; api.lods = lods;
  // for tools/bench.js: the cost of one whole frame (ms), drawn n times over and waited for
  api.bench = (n = 12, mode = 'all') => { const gl = renderer.getContext(), px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t0 = performance.now(); for (let i = 0; i < n; i++) { if (mode !== 'post') sea.update(scene, camera, api.time, hide, mirrorHooks); if (mode !== 'sea') post.render(scene, camera); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t0) / n; };
  api.benchNoWait = (n = 6, mode = 'all') => { for (let i = 0; i < n; i++) { if (mode !== 'post') sea.update(scene, camera, api.time, hide, mirrorHooks); if (mode !== 'sea') post.render(scene, camera); } };
  if (Q.get('hide')) { const names = Q.get('hide').split(',');          // for timing: leave parts of the scene out
    scene.traverse((o) => { if (names.includes(o.name)) o.visible = false; });
    if (names.includes('surface')) { sea.surface.visible = false; hide.splice(hide.indexOf(sea.surface), 1); } if (names.includes('floor')) { sea.floor.visible = false; hide.splice(hide.indexOf(sea.floor), 1); }
    if (names.includes('sky')) { sky.dome.visible = false; hide.splice(hide.indexOf(sky.dome), 1); } if (names.includes('passes')) sea.update.skip = true; if (names.includes('bloom')) post.bloom = false; }
  if (Q.has('noglow')) { sea.shared.uWakeGlow.value = 0; spray.material.uniforms.uGlowOn.value = 0; }
  apply(VIEWS[Q.get('view')] ? Q.get('view') : 'follow');   // the page opens on the Tour

  function frame(ts) {
    if (sizeDue) applySize();
    timer.update(ts);
    const dt = Math.min(timer.getDelta(), 0.1), t = api.freeze ?? fixedT ?? timer.getElapsed() + api.t0; api.time = t;   // api.freeze: a check holds the clock on one frame to look at it again
    if (!canvas.clientWidth) return;
    const st = train.update(t + TRAIN_T0 + api.tt); if (!Q.has('nowake')) spray.update(t, dt, st.s, st.v, camera, canvas.height); jellies.update(t, train, canvas.height); life.update(t); sights.update(t); beam?.update(t, canvas.height); whale?.update(t, t + TRAIN_T0 + api.tt);
    { const U = sea.shared, c0 = train.cars[0], c1 = train.cars[1]; U.uTram.value.set((c0.pos.x + c1.pos.x) / 2, (c0.pos.y + c1.pos.y) / 2, (c0.pos.z + c1.pos.z) / 2, st.v);
      // what the water needs to know of the tram: where its cars and its headlamp are, and the wake it leaves at sea level
      U.uCar.value[0].set(c0.pos.x, c0.pos.z, c0.Z.x, c0.Z.z); U.uCar.value[1].set(c1.pos.x, c1.pos.z, c1.Z.x, c1.Z.z); U.uCarH.value.set(c0.pos.y, c1.pos.y, 0, 0);
      U.uHead.value.set(c0.pos.x - c0.Z.x * (CAR.len / 2 - 0.1), c0.pos.y + 1.25, c0.pos.z - c0.Z.z * (CAR.len / 2 - 0.1), 1); U.uHeadDir.value.set(-c0.Z.x, -0.13, -c0.Z.z).normalize();
      if (Q.has('nolight')) { U.uCarH.value.set(1e4, 1e4, 0, 0); U.uHead.value.w = 0; }
      const low = 1 - clamp((c1.pos.y - 0.05) / 0.5, 0, 1); U.uWake.value.set(st.s + CAR.len + CAR.gap / 2, st.v, Q.has('nowake') ? 0 : low * clamp((st.v - 0.6) / 6, 0, 1), LEN); }
    auto.tc = ((t + TRAIN_T0 + api.tt) % CYCLE + CYCLE) % CYCLE;
    if (auto.manual && !pinned && cur.name === 'follow' && sub.follow === 'tour' && performance.now() > auto.until && !auto.cutting && !ptr.size) cut(() => { auto.manual = false; auto.i = -1; paintSub(); });   // the tour takes the camera back after a rest
    compute(cur.name, pose);
    if (blend.k < 1) { blend.k = Math.min(1, blend.k + dt / (blend.T || 1.5)); const k = ease(blend.k); camera.position.lerpVectors(blend.pos, pose.pos, k); camera.quaternion.slerpQuaternions(blend.quat, pose.quat, k); camera.fov = blend.fov + (pose.fov - blend.fov) * k; }
    else { camera.position.copy(pose.pos); camera.quaternion.copy(pose.quat); camera.fov = pose.fov; }
    camera.near = cur.name === 'inside' ? 0.06 : 0.25; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    waves.update(t); lights.update(camera); lods.apply(camera.position);
    sky.mat.uniforms.uTime.value = t; skyU.uSkyDrift.value = t * 0.00012;
    sea.update(scene, camera, t, hide, mirrorHooks);
    // the panes of glass under the buttons and labels: where each is on the picture, and how present
    { const k = canvas.width / canvas.clientWidth, H = canvas.clientHeight; post.grade.uniforms.uPx.value = k;
      glassEls.forEach((el, i) => { const r = el.getBoundingClientRect(), o = r.width > 2 ? parseFloat(getComputedStyle(el).opacity) : 0; post.glass(i, (r.left + r.width / 2) * k, (H - r.top - r.height / 2) * k, r.width / 2 * k, r.height / 2 * k, 999, o); }); }
    post.render(scene, camera);
    if (snapThen) takeSnap();
    // the label: where the tram is
    const S = STATIONS[st.station], text = st.state === 'stop' ? `At <b>${S.name}</b>` : `Next halt <b>${S.name}</b>`;
    if (text !== whereText) { whereText = text; ui.where.innerHTML = text; }
    const d = camera.position.distanceTo(train.cars[0].pos); sound.update(st, 1 / (1 + (d / 30) * (d / 30)), cur.name === 'inside');
    // Ease the picture size down when frames run long, and back up when there is room. Judged by how many frames of the last
    // forty missed their turn, so one hitch (a cut, a tab coming back) changes nothing; a size that proved too much is left
    // alone for a while before it is tried again
    if (fixedT === null && !Q.has('px') && frames > 90) { acc += dt; accN++; if (dt > 0.0205) quality.slow++; if (accN >= 40) { const avg = acc / accN, slow = quality.slow / accN; acc = 0; accN = 0; quality.slow = 0;
      if (slow > 0.25 && quality.cap > 1.1e6) { quality.top = quality.cap * 0.95; quality.hold = t + 80; quality.cap = Math.max(1.1e6, quality.cap * (avg > 0.026 ? 0.76 : 0.88)); quality.fast = 0; resize(); }
      else if (slow < 0.05) { if (t > quality.hold) quality.top = quality.max; if (quality.cap < Math.min(quality.max, quality.top) - 1e4 && ++quality.fast > 10) { quality.fast = 0; quality.cap = Math.min(quality.max, quality.top, quality.cap * 1.1); resize(); } }
      else quality.fast = 0; } }
    frames++; api.frames = frames;
    if (frames === 3) loader.ready((withSound) => { api.entered = true; ui.views.classList.add('on'); ui.snd.classList.add('on'); ui.code.classList.add('on'); ui.where.classList.add('on'); setSound(!!withSound); ui.hint.classList.add('on'); clearTimeout(hintTimer); hintTimer = setTimeout(() => ui.hint.classList.remove('on'), 6000); });
  }
  renderer.setAnimationLoop(frame);
}
start().catch((e) => { console.error(e); loader.message?.('Could not start: ' + e.message); });
