// Sound, all made here: the sea lapping, a slow drone under the dusk, and the tram (motor, wheels on the joints,
// a three-note chime at each halt, and the next stop called over the tram's speakers as it slows for it). Nothing plays
// until the visitor enters with sound.
import voLantern from './audio/next-lantern.mp3?inline';
import voLighthouse from './audio/next-lighthouse.mp3?inline';
const VOICE = [voLantern, voLighthouse];                // "Next stop: ...", in the order of the halts

export function makeSound() {
  let ctx = null, master = null, on = false, nodes = null, lastState = 'stop', nextClack = 0, chord = 0, nextChord = 0, lastLeft = 0;
  const CHORDS = [[146.83, 220.0, 349.23, 523.25, 659.25], [116.54, 174.61, 349.23, 440.0, 587.33], [130.81, 196.0, 329.63, 493.88, 587.33], [110.0, 164.81, 329.63, 392.0, 523.25]];

  function noiseBuffer(seconds, pink) {
    const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0, s = 12345;
    for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; const w = s / 2147483648 - 1; if (pink) { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; } else d[i] = w; }
    const f = Math.floor(ctx.sampleRate * 0.05); for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[n - f + i] * (1 - k); }   // close the loop
    return buf;
  }
  const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration - 0.05; s.playbackRate.value = rate; s.start(); return s; };
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.connect(ctx.destination);
    master = gain(0, comp);
    const pink = noiseBuffer(6, true), white = noiseBuffer(2, false);
    // the sea: a low wash that swells, and a brighter ripple on top
    const seaG = gain(0.5, master), wash = gain(0.55, filter('lowpass', 520, 0.4, seaG)); loop(pink, 0.8).connect(wash);
    const ripple = gain(0.07, filter('bandpass', 2600, 0.7, seaG)); loop(pink, 1.31).connect(ripple);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11; const lg = ctx.createGain(); lg.gain.value = 0.22; lfo.connect(lg); lg.connect(wash.gain); lfo.start();
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.27; const lg2 = ctx.createGain(); lg2.gain.value = 0.035; lfo2.connect(lg2); lg2.connect(ripple.gain); lfo2.start();
    // the drone: five soft voices on a chord, each breathing at its own pace
    const padG = gain(0.16, filter('lowpass', 1100, 0.3, master)), voices = [];
    for (let i = 0; i < 5; i++) { const o = ctx.createOscillator(); o.type = i < 2 ? 'triangle' : 'sine'; o.frequency.value = CHORDS[0][i]; const g = gain(0.16, padG); o.connect(g); o.start();
      const l = ctx.createOscillator(); l.frequency.value = 0.05 + i * 0.017; const d = ctx.createGain(); d.gain.value = 0.09; l.connect(d); d.connect(g.gain); l.start();
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = CHORDS[0][i] * 1.004; o2.connect(g); o2.start(); voices.push([o, o2]); }
    // the tram
    const trainG = gain(0, master), body = filter('lowpass', 2400, 0.3, trainG);
    const rumble = gain(0, filter('lowpass', 150, 0.6, body)); loop(pink, 0.5).connect(rumble);
    const hiss = gain(0, filter('bandpass', 900, 0.5, body)); loop(pink, 1.1).connect(hiss);
    const motorF = filter('lowpass', 520, 1.2, body), motorG = gain(0, motorF), m1 = ctx.createOscillator(), m2 = ctx.createOscillator(); m1.type = 'sawtooth'; m2.type = 'sawtooth'; m1.connect(motorG); m2.connect(motorG); m1.start(); m2.start();
    const clackG = gain(0.5, filter('bandpass', 1500, 1.4, body));
    // the tram's speakers: clear when riding, thin and faint from outside
    const voG = gain(0, master), voF = filter('lowpass', 7000, 0.5, voG), vo = [];
    VOICE.forEach((uri, i) => { try { const bin = atob(uri.slice(uri.indexOf(',') + 1)), bytes = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k); ctx.decodeAudioData(bytes.buffer, (b) => { vo[i] = b; }, () => {}); } catch (e) { /* no voice: the chimes still play */ } });
    nodes = { seaG, padG, voices, trainG, body, rumble, hiss, motorG, m1, m2, clackG, white, voG, voF, vo };
  }

  function tick(t, f, g) { const s = ctx.createBufferSource(); s.buffer = nodes.white; const e = ctx.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.07); s.connect(e); e.connect(nodes.clackG); s.start(t, Math.random(), 0.09); }
  function bell(t, f, g, to = nodes.trainG) { for (const [m, k] of [[1, 1], [2.76, 0.28], [5.4, 0.1]]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * m; const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g * k, t + 0.012); e.gain.exponentialRampToValueAtTime(0.0001, t + 2.6 / Math.sqrt(m)); o.connect(e); e.connect(to); o.start(t); o.stop(t + 3); } }
  const chime = (up) => { const t = ctx.currentTime + 0.05, n = up ? [659.25, 783.99, 987.77] : [987.77, 783.99, 587.33]; n.forEach((f, i) => bell(t + i * 0.34, f, 0.16)); };

  // two soft notes, then the voice names the next stop
  function announce(i) { const b = nodes.vo[i]; if (!b) return; const t = ctx.currentTime + 0.05; bell(t, 783.99, 0.13, nodes.voF); bell(t + 0.42, 587.33, 0.13, nodes.voF);
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(nodes.voF); s.start(t + 1.25); }

  // every frame: s = the train's state, near = how close the listener is to it (0 far .. 1 beside it), inside = riding
  function update(s, near, inside) {
    if (!ctx || !on) return; const t = ctx.currentTime, v = s.v, k = v / 16, set = (p, val, tc = 0.12) => p.setTargetAtTime(val, t, tc);
    const loud = inside ? 1 : near;
    set(nodes.trainG.gain, 0.9 * loud, 0.25); set(nodes.body.frequency, inside ? 900 : 2600, 0.3);
    set(nodes.rumble.gain, (inside ? 0.9 : 0.6) * Math.min(1, k * 1.2)); set(nodes.hiss.gain, 0.16 * k * k * (inside ? 0.5 : 1));
    const f = 46 + 150 * k; set(nodes.m1.frequency, f); set(nodes.m2.frequency, f * 1.503);
    set(nodes.motorG.gain, v > 0.05 ? 0.035 + 0.06 * Math.abs(s.a) / 0.8 * (0.4 + 0.6 * k) : 0, 0.2);
    set(nodes.seaG.gain, inside ? 0.16 : 0.5, 0.4);
    set(nodes.voG.gain, inside ? 0.95 : 0.4 * near, 0.2); set(nodes.voF.frequency, inside ? 7000 : 2300, 0.2);
    const left = s.state === 'run' ? s.left : 99; if (left <= 17 && lastLeft > 17 && lastLeft < 30) announce(s.station); lastLeft = left;   // as it begins to slow for the halt
    if (v > 0.6 && loud > 0.02) { if (nextClack < t) nextClack = t; while (nextClack < t + 0.12) { const g = 0.35 + 0.4 * k; tick(nextClack, 1500, g); tick(nextClack + 1.9 / Math.max(v, 2), 1500, g * 0.8); nextClack += 11.6 / v; } } else nextClack = 0;
    if (s.state !== lastState) { if (loud > 0.05) chime(s.state === 'run'); lastState = s.state; }
    if (t > nextChord) { chord = (chord + 1) % CHORDS.length; nodes.voices.forEach(([a, b], i) => { a.frequency.setTargetAtTime(CHORDS[chord][i], t, 2.5); b.frequency.setTargetAtTime(CHORDS[chord][i] * 1.004, t, 2.5); }); nextChord = t + 17; }
  }
  function setOn(v) { on = v; if (v && !ctx) { build(); nextChord = ctx.currentTime + 17; } if (!ctx) return; if (v) ctx.resume(); master.gain.setTargetAtTime(v ? 0.9 : 0, ctx.currentTime, v ? 0.6 : 0.08); }
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (on) ctx.resume(); });
  return { update, setOn, get on() { return on; }, get voices() { return nodes ? nodes.vo.filter(Boolean).map((b) => +b.duration.toFixed(2)) : []; } };
}
