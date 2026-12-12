// Sound, with WebAudio. The engine is recordings of a P-51 (public/sfx/), crossfaded by power
// setting, with a sputter when damaged; a synthesized Merlin (exhaust note and propeller) stands
// in if they can't load. The rest is synthesized: the wind rising with airspeed, the six Brownings (one
// pre-rendered round played per volley), the enemy's guns, hits on the airframe, explosions,
// flak, the gear and flaps motors, the stall buffet.

let ctx = null, master = null, engine = null, wind = null, buffet = null;
const buffers = {};
let volume = 0.8;

function noiseBuffer(sec = 2) {
  const n = Math.floor(ctx.sampleRate * sec);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = last; }
  return b;
}

/** Render a one-shot sound into a buffer: fn(t, i) → sample. */
function render(sec, fn) {
  const n = Math.floor(ctx.sampleRate * sec);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = fn(i / ctx.sampleRate, i);
  return b;
}

function makeBuffers() {
  // .50 cal: a sharp crack, a thump and a short tail
  let lp = 0, lp2 = 0;
  buffers.gun = render(0.16, (t) => {
    const w = Math.random() * 2 - 1;
    lp = lp * 0.55 + w * 0.45;
    lp2 = lp2 * 0.92 + w * 0.08;
    const crack = lp * Math.exp(-t * 90) * 0.9;
    const thump = Math.sin(2 * Math.PI * 95 * t * (1 - t * 2)) * Math.exp(-t * 35) * 0.8;
    const tail = lp2 * Math.exp(-t * 18) * 1.4;
    return (crack + thump + tail) * 0.9;
  });
  lp = 0;
  buffers.enemyGun = render(0.12, (t) => {
    const w = Math.random() * 2 - 1;
    lp = lp * 0.8 + w * 0.2;
    return (lp * Math.exp(-t * 40) * 1.6 + Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 50) * 0.4);
  });
  lp = 0; lp2 = 0;
  buffers.boom = render(2.6, (t) => {
    const w = Math.random() * 2 - 1;
    lp = lp * 0.97 + w * 0.03;
    lp2 = lp2 * 0.8 + w * 0.2;
    return lp * 9 * Math.exp(-t * 1.6) + lp2 * Math.exp(-t * 8) * 0.8 + Math.sin(2 * Math.PI * 38 * t) * Math.exp(-t * 3) * 0.6;
  });
  lp = 0;
  buffers.flak = render(1.4, (t) => {
    const w = Math.random() * 2 - 1;
    lp = lp * 0.9 + w * 0.1;
    return lp * 4 * Math.exp(-t * 4) + (Math.random() * 2 - 1) * Math.exp(-t * 60) * 0.5;
  });
  buffers.hit = render(0.09, (t) => {
    // a round through sheet metal: a clank with a ring
    return (Math.sin(2 * Math.PI * 1900 * t) * 0.5 + Math.sin(2 * Math.PI * 2650 * t) * 0.35 + (Math.random() * 2 - 1) * 0.6) * Math.exp(-t * 55);
  });
  buffers.tick = render(0.05, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 120) * 0.5);
  lp = 0;
  buffers.thud = render(0.5, (t) => { const w = Math.random() * 2 - 1; lp = lp * 0.95 + w * 0.05; return lp * 6 * Math.exp(-t * 9) + Math.sin(2 * Math.PI * 60 * t) * Math.exp(-t * 14); });
  buffers.motor = render(1.2, (t) => (Math.sin(2 * Math.PI * 180 * t) * 0.3 + Math.sin(2 * Math.PI * 361 * t) * 0.15 + (Math.random() - 0.5) * 0.1) * Math.min(1, t * 20) * Math.min(1, (1.2 - t) * 10));
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  makeBuffers();
  buildEngine();
  loadEngineSample();
  buildWind();
}

// The recorded engine: loops of a P-51 at each power setting (public/sfx/), crossfaded by the
// throttle and nudged in pitch round each one's own rpm, and a sputtering loop for a damaged or
// starving engine. Measured loudness (rms) levels them against each other; louder settings are
// meant to sound louder. In the cockpit the cockpit cruise recording plays, outside the
// external one.
const LAYERS = [
  { name: 'idle', file: 'engine_idle', at: 0, rpm: 1200, rms: 0.268, loud: 0.7 },
  { name: 'taxi', file: 'engine_taxi', at: 0.18, rpm: 1524, rms: 0.179, loud: 0.8 },
  { name: 'cruise', file: 'engine_cruise', at: 0.5, rpm: 2100, rms: 0.286, loud: 1, view: 'cockpit' },
  { name: 'cruiseExt', file: 'engine_cruise_external', at: 0.5, rpm: 2100, rms: 0.086, loud: 1, view: 'outside' },
  { name: 'climb', file: 'engine_climb', at: 0.78, rpm: 2604, rms: 0.185, loud: 1.1 },
  { name: 'wep', file: 'engine_wep', at: 1, rpm: 3000, rms: 0.204, loud: 1.2 },
];
const SPUTTER = { file: 'engine_sputter' };
const STOPS = [0, 0.18, 0.5, 0.78, 1];
let rec = null; // { layers: { name: { src, gain, level } }, sputter, filt }

/** Decode a loop into a mono buffer, its seam crossfaded so it doesn't tick. */
async function loadLoop(file) {
  const res = await fetch(`sfx/${file}.mp3`);
  if (!res.ok) throw new Error(file);
  const buf = await ctx.decodeAudioData(await res.arrayBuffer());
  const fade = Math.floor(buf.sampleRate * 0.12);
  const n = buf.length - fade;
  const loop = ctx.createBuffer(1, n, buf.sampleRate);
  const o = loop.getChannelData(0);
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  for (let i = 0; i < buf.length; i++) {
    let v = 0;
    for (const a of chans) v += a[i];
    v /= chans.length;
    // the loop's start blends in from the recording's tail, so the end runs on into it
    if (i < n) o[i] += i < fade ? v * (i / fade) : v;
    else o[i - n] += v * (1 - (i - n) / fade);
  }
  const src = ctx.createBufferSource();
  src.buffer = loop; src.loop = true;
  src.loopEnd = loop.duration;
  const gain = ctx.createGain(); gain.gain.value = 0;
  src.connect(gain);
  src.start(0, Math.random() * loop.duration * 0.9);
  return { src, gain };
}

async function loadEngineSample() {
  try {
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 7000;
    filt.connect(master);
    const layers = {};
    for (const L of LAYERS) {
      const l = await loadLoop(L.file);
      l.gain.connect(filt);
      l.level = 0.45 * L.loud * (0.2 / L.rms);
      layers[L.name] = l;
    }
    const sputter = await loadLoop(SPUTTER.file);
    sputter.gain.connect(filt);
    rec = { layers, sputter, filt };
  } catch { rec = null; /* the synthesized engine carries on alone */ }
}

function buildEngine() {
  // V-12 four-stroke: six firing pulses a revolution. Two detuned sawtooths for the exhaust
  // note, a sub-harmonic rumble, and a band of noise for the propeller's thrash.
  const out = ctx.createGain(); out.gain.value = 0;
  const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 600; filt.Q.value = 1.2;
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.2); }
  shaper.curve = curve;
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
  const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.detune.value = 18;
  const sub = ctx.createOscillator(); sub.type = 'triangle';
  const g1 = ctx.createGain(); g1.gain.value = 0.35;
  const g2 = ctx.createGain(); g2.gain.value = 0.3;
  const gs = ctx.createGain(); gs.gain.value = 0.6;
  // a slow wobble: the firing isn't perfectly even
  const lfo = ctx.createOscillator(); lfo.frequency.value = 7;
  const lfoG = ctx.createGain(); lfoG.gain.value = 6;
  lfo.connect(lfoG).connect(o1.frequency);
  o1.connect(g1).connect(shaper);
  o2.connect(g2).connect(shaper);
  sub.connect(gs).connect(shaper);
  shaper.connect(filt).connect(out);
  // propeller noise
  const ns = ctx.createBufferSource(); ns.buffer = noiseBuffer(3); ns.loop = true;
  const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 220; nf.Q.value = 0.9;
  const ng = ctx.createGain(); ng.gain.value = 0;
  const am = ctx.createGain(); am.gain.value = 1;
  const amOsc = ctx.createOscillator(); amOsc.frequency.value = 90;
  const amDepth = ctx.createGain(); amDepth.gain.value = 0.5;
  amOsc.connect(amDepth).connect(am.gain);
  ns.connect(nf).connect(am).connect(ng).connect(out);
  out.connect(master);
  for (const o of [o1, o2, sub, lfo, ns, amOsc]) o.start();
  engine = { out, filt, o1, o2, sub, ng, nf, amOsc };
}

function buildWind() {
  const ns = ctx.createBufferSource(); ns.buffer = noiseBuffer(4); ns.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.5;
  const g = ctx.createGain(); g.gain.value = 0;
  ns.connect(f).connect(g).connect(master);
  ns.start();
  wind = { f, g };
  const bs = ctx.createBufferSource(); bs.buffer = noiseBuffer(2); bs.loop = true;
  const bf = ctx.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 90;
  const bg = ctx.createGain(); bg.gain.value = 0;
  bs.connect(bf).connect(bg).connect(master);
  bs.start();
  buffet = { g: bg };
}

/** Per frame: the engine and the wind from the flight state. cockpit: muffles the outside a little. */
export function updateAudio(s, cockpit, paused) {
  if (!ctx || !engine || !Number.isFinite(s.rpm + s.ias + s.throttle)) return;
  const t = ctx.currentTime;
  const on = !paused && s.alive && s.engine > 0 && s.fuel > 0 && s.rpm > 100;
  const fire = (s.rpm / 60) * 6; // firing frequency
  const k = 0.08;
  engine.o1.frequency.setTargetAtTime(Math.max(20, fire / 2), t, k);
  engine.o2.frequency.setTargetAtTime(Math.max(20, fire / 2), t, k);
  engine.sub.frequency.setTargetAtTime(Math.max(15, fire / 4), t, k);
  engine.filt.frequency.setTargetAtTime(250 + s.throttle * 1400 * (cockpit ? 0.7 : 1), t, k);
  engine.amOsc.frequency.setTargetAtTime(Math.max(5, (s.rpm * 0.479 / 60) * 4), t, k);
  engine.nf.frequency.setTargetAtTime(150 + s.rpm * 0.08, t, k);
  if (rec) {
    // the recordings carry the engine: an equal-power crossfade between the two loops either
    // side of the throttle setting, each pitched round its own rpm
    const x = Math.max(0, Math.min(1, s.throttle));
    let i = 0;
    while (i < STOPS.length - 2 && x > STOPS[i + 1]) i++;
    const u = (x - STOPS[i]) / (STOPS[i + 1] - STOPS[i]);
    const wAt = (at) => (at === STOPS[i] ? Math.cos(u * Math.PI / 2) : at === STOPS[i + 1] ? Math.sin(u * Math.PI / 2) : 0);
    for (const L of LAYERS) {
      const l = rec.layers[L.name];
      let w = wAt(L.at);
      if (L.view === 'cockpit' && !cockpit) w = 0;
      if (L.view === 'outside' && cockpit) w = 0;
      const rate = Math.max(0.85, Math.min(1.15, Math.sqrt(Math.max(100, s.rpm) / L.rpm)));
      l.src.playbackRate.setTargetAtTime(on ? rate : Math.max(0.5, rate), t, 0.12);
      l.gain.gain.setTargetAtTime(on ? w * l.level : 0, t, on ? 0.12 : 0.5);
    }
    // a damaged engine sputters, and so does one running out of fuel, or dying
    const hurt = Math.max(0, Math.min(1, (0.75 - s.engine) / 0.45));
    const starving = s.fuel > 0 && s.fuel < 4 ? 0.6 : 0;
    const dying = !on && !paused && s.alive && s.rpm > 250 ? Math.min(1, s.rpm / 1500) : 0;
    const sp = paused ? 0 : Math.max(on ? Math.max(hurt, starving) : 0, dying);
    rec.sputter.gain.gain.setTargetAtTime(sp * 0.9, t, 0.2);
    rec.sputter.src.playbackRate.setTargetAtTime(Math.max(0.6, Math.min(1.2, Math.sqrt(Math.max(300, s.rpm) / 2100))), t, 0.15);
    rec.filt.frequency.setTargetAtTime(cockpit ? 3200 : 7000, t, 0.2);
    // the synthesized engine stays quiet under the recordings
    engine.ng.gain.setTargetAtTime(0, t, k);
    engine.out.gain.setTargetAtTime(0, t, 0.15);
  } else {
    engine.ng.gain.setTargetAtTime(on ? 0.15 + s.throttle * 0.25 : 0, t, k);
    engine.out.gain.setTargetAtTime(on ? 0.16 + s.throttle * 0.22 : 0, t, 0.15);
  }
  const v = s.ias || 0;
  wind.g.gain.setTargetAtTime(paused ? 0 : Math.min(0.5, (v / 200) ** 2 * 0.45) * (cockpit ? 0.8 : 1), t, 0.1);
  wind.f.frequency.setTargetAtTime(300 + v * 6, t, 0.1);
  buffet.g.gain.setTargetAtTime(paused ? 0 : Math.min(1, s.stall * 0.9 + Math.max(0, (s.g - 6) * 0.15)), t, 0.05);
}

function play(name, gain = 1, rate = 1, pan = 0) {
  if (!ctx || !buffers[name]) return;
  const src = ctx.createBufferSource();
  src.buffer = buffers[name];
  src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
  const g = ctx.createGain(); g.gain.value = gain;
  let node = src.connect(g);
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node = node.connect(p); }
  node.connect(master);
  src.start();
}

/** A volley of our own guns. */
export const sfxGun = () => play('gun', 0.55);
export const sfxHit = () => play('hit', 0.7);
export const sfxTick = () => play('tick', 0.4, 1.4);
export const sfxMotor = () => play('motor', 0.25);
export const sfxThud = () => play('thud', 0.8);

/** A sound at a distance d (m): quieter and duller far off. */
export function sfxAt(name, d, pan = 0, base = 1) {
  const g = base * Math.min(1, 120 / Math.max(30, d));
  if (g < 0.02) return;
  play(name, g, d > 1500 ? 0.7 : 1, pan);
}

export function setVolume(v) {
  volume = v;
  if (master) master.gain.value = v;
}

export function suspendAudio() { if (ctx && ctx.state === 'running') ctx.suspend(); }
export function resumeAudio() { if (ctx && ctx.state === 'suspended') ctx.resume(); }
