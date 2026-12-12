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
  // 32 kHz, the recordings' own rate: they decode without resampling, in two thirds the memory
  try { ctx = new AC({ sampleRate: 32000, latencyHint: 'interactive' }); } catch { ctx = new AC(); }
  master = ctx.createGain();
  master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 3; // gentle, so the guns keep their punch
  master.connect(comp).connect(ctx.destination);
  makeBuffers();
  buildEngine();
  loadEngineSample().then(loadGuns);
  buildFlyby();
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
      // the engine ducks while the guns fire, so they stand out over it
      l.gain.gain.setTargetAtTime(on ? w * l.level * (gunVoice ? GUN_DUCK : 1) : 0, t, gunVoice ? 0.04 : on ? 0.25 : 0.5);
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

/** A pair of rockets leaving their rails: a hard bang and the motors' roar tearing away. */
export function sfxRocket() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const n = Math.floor(ctx.sampleRate * 1.6);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; lp = lp * 0.7 + w * 0.3; d[i] = lp; }
  const src = ctx.createBufferSource(); src.buffer = b;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
  f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(250, t + 1.5);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.1, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 1.55);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  play('thud', 0.7, 1.4);
}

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

// --- recorded guns ----------------------------------------------------------------------------
// Seventeen recordings of the Mustang's six .50s in sustained fire (public/sfx/gun_NN.mp3), each
// about 5 s. Each squeeze of the trigger plays a different one from its start; held, it
// crossfades into another; let go, it stops with a quick fade. The enemy's fire is short snatches
// of the same recordings, duller and quieter with distance.

const GUN_FILES = Array.from({ length: 17 }, (_, i) => `gun_${String(i + 1).padStart(2, '0')}`);
const guns = []; // decoded mono buffers
let gunVoice = null; // { src, gain, until }
const GUN_LEVEL = 1.25; // well over the engine
const GUN_DUCK = 0.5; // the engine's level while the guns fire
let lastGun = -1;
let enemyGunT = 0;

async function decodeMono(file) {
  const res = await fetch(`sfx/${file}.mp3`);
  if (!res.ok) throw new Error(file);
  const buf = await ctx.decodeAudioData(await res.arrayBuffer());
  if (buf.numberOfChannels === 1) return buf;
  const mono = ctx.createBuffer(1, buf.length, buf.sampleRate);
  const o = mono.getChannelData(0);
  for (let c = 0; c < buf.numberOfChannels; c++) { const a = buf.getChannelData(c); for (let i = 0; i < buf.length; i++) o[i] += a[i] / buf.numberOfChannels; }
  return mono;
}

async function loadGuns() {
  for (const f of GUN_FILES) {
    try { guns.push(await decodeMono(f)); } catch { /* skip a file that won't load */ }
  }
}

function pickGun() {
  let i = Math.floor(Math.random() * guns.length);
  if (guns.length > 1 && i === lastGun) i = (i + 1) % guns.length;
  lastGun = i;
  return guns[i];
}

function startGunVoice(at, fadeIn) {
  const buf = pickGun();
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 0.97 + Math.random() * 0.06;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(GUN_LEVEL, at + fadeIn);
  src.connect(g).connect(master);
  src.start(at);
  return { src, gain: g, until: at + buf.duration / src.playbackRate.value };
}

function stopVoice(v, at, fade) {
  v.gain.gain.cancelScheduledValues(at);
  v.gain.gain.setValueAtTime(v.gain.gain.value, at);
  v.gain.gain.linearRampToValueAtTime(0, at + fade);
  try { v.src.stop(at + fade + 0.02); } catch { /* already stopped */ }
}

/** Per frame: whether our guns are firing. Returns false if the recordings aren't ready yet. */
export function gunTrigger(on) {
  if (!ctx || !guns.length) return false;
  const t = ctx.currentTime;
  if (on) {
    if (!gunVoice) gunVoice = startGunVoice(t, 0.012);
    else if (t > gunVoice.until - 0.35) {
      // held: crossfade into another recording before this one runs out
      const next = startGunVoice(t, 0.08);
      stopVoice(gunVoice, t, 0.1);
      gunVoice = next;
    }
  } else if (gunVoice) {
    stopVoice(gunVoice, t, 0.06);
    gunVoice = null;
  }
  return true;
}

/** Enemy guns at distance d (m): a short snatch of a recording, quieter and duller far off. */
export function sfxEnemyGuns(d, pan = 0) {
  if (!ctx) return;
  if (!guns.length) { sfxAt('enemyGun', d, pan, 0.8); return; }
  const t = ctx.currentTime;
  if (t < enemyGunT) return;
  const dur = 0.18 + Math.random() * 0.22;
  enemyGunT = t + dur * 0.8;
  const g0 = 1.15 * Math.min(1, 160 / Math.max(40, d));
  if (g0 < 0.02) return;
  const buf = guns[Math.floor(Math.random() * guns.length)];
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 0.82 + Math.random() * 0.1; // a different gun, a slower, deeper note
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(900, 8000 - d * 5);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0, t + 0.01);
  g.gain.setValueAtTime(g0, t + dur - 0.04); g.gain.linearRampToValueAtTime(0, t + dur);
  let node = src.connect(f).connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node = node.connect(p); }
  node.connect(master);
  src.start(t, Math.random() * (buf.duration - dur - 0.1));
  src.stop(t + dur + 0.02);
}

// --- flybys ---------------------------------------------------------------------------------
// The nearest enemy aircraft has an engine you can hear: the external cruise recording, its pitch
// shifted by the Doppler effect (rising as it closes, falling as it goes), panned to where it is;
// and a rushing whoosh as one passes close.

let flyby = null; // { src, gain, pan, filt, lastDist, lastId }

function buildFlyby() {
  // started once the engine recordings are in (they share the external cruise loop)
  const wait = setInterval(() => {
    if (!rec) return;
    clearInterval(wait);
    const buf = rec.layers.cruiseExt.src.buffer;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 3000;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    let node = src.connect(filt).connect(gain);
    if (pan) node = node.connect(pan);
    node.connect(master);
    src.start(0, Math.random() * buf.duration);
    flyby = { src, gain, pan, filt, lastDist: 1e9, lastId: null };
  }, 500);
}

const _rel = { x: 0, y: 0, z: 0 };
/**
 * Per frame. others: [{ id, pos, vel, type }] (enemy aircraft); me: { pos, vel }; right: the
 * listener's right-hand unit vector (for panning).
 */
export function updateFlyby(others, me, right, paused) {
  if (!ctx || !flyby) return;
  const t = ctx.currentTime;
  let best = null, bd = 1e9;
  for (const o of others) {
    const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.pos.z - me.pos.z);
    if (d < bd) { bd = d; best = o; }
  }
  const R = 1100;
  if (!best || bd > R || paused) { flyby.gain.gain.setTargetAtTime(0, t, 0.3); flyby.lastDist = 1e9; return; }
  _rel.x = (best.pos.x - me.pos.x) / bd; _rel.y = (best.pos.y - me.pos.y) / bd; _rel.z = (best.pos.z - me.pos.z) / bd;
  // closing speed along the line between us (positive: approaching)
  const vr = -((best.vel.x - me.vel.x) * _rel.x + (best.vel.y - me.vel.y) * _rel.y + (best.vel.z - me.vel.z) * _rel.z);
  const c = 340;
  const doppler = Math.max(0.55, Math.min(1.7, c / Math.max(60, c - vr)));
  const base = best.type === 'bomber' ? 0.72 : 0.92;
  flyby.src.playbackRate.setTargetAtTime(doppler * base, t, 0.06);
  const k = 1 - bd / R;
  flyby.gain.gain.setTargetAtTime(k * k * (best.type === 'bomber' ? 1.6 : 1.2), t, 0.08);
  flyby.filt.frequency.setTargetAtTime(1200 + 5000 * k, t, 0.1);
  if (flyby.pan) flyby.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, (_rel.x * right.x + _rel.y * right.y + _rel.z * right.z) * 0.9)), t, 0.05);
  // the whoosh: close, fast, and just past its nearest
  if (best.id === flyby.lastId && bd > flyby.lastDist && flyby.lastDist < 90 && Math.abs(vr) > 40 && !flyby.whooshed) {
    whoosh(Math.min(1, 60 / Math.max(10, flyby.lastDist)));
    flyby.whooshed = true;
  }
  if (bd > 150) flyby.whooshed = false;
  flyby.lastDist = bd; flyby.lastId = best.id;
}

function whoosh(level) {
  const t = ctx.currentTime;
  const n = Math.floor(ctx.sampleRate * 1.2);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = b;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(300, t + 1.1);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.7 * level, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}
