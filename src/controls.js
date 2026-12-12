// Input: a virtual stick on the left, fixed in place or floating to wherever the thumb lands
// (or tilting the phone), the throttle lever on
// the right edge, FIRE, the rudder pedals, gear, flaps and view buttons, free look by dragging
// the right of the screen; and the keyboard in a browser.
import { settings } from './storage.js';

export function createControls() {
  const $ = (id) => document.getElementById(id);
  const st = {
    stickX: 0, stickY: 0, // -1..1, raw
    throttle: 0.75, fire: false, yaw: 0, flaps: 0, gear: 1, brake: false,
    lookX: 0, lookY: 0, looking: false,
    keys: new Set(),
    tilt: { x: 0, y: 0, cx: null, cy: null, ok: false },
    events: [], // one-shot presses: 'view', 'pause', 'gear', 'flaps'
  };
  const zone = $('stick-zone'), base = $('stick-base'), knob = $('stick-knob');
  const R = 64;
  let stickId = null, sx = 0, sy = 0;
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    if (settings().stickMode === 'floating') {
      // the stick centres itself under the thumb
      const z = zone.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY;
      base.style.left = `${sx - z.left}px`; base.style.top = `${sy - z.top}px`;
    } else {
      // fixed: the stick stays where it is drawn, and the thumb's offset from its centre is the input
      const b = base.getBoundingClientRect();
      sx = b.left + b.width / 2; sy = b.top + b.height / 2;
    }
    base.classList.add('on');
    moveStick(e);
  });
  const moveStick = (e) => {
    if (e.pointerId !== stickId) return;
    let dx = (e.clientX - sx) / R, dy = (e.clientY - sy) / R;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    knob.style.transform = `translate(${dx * R}px, ${dy * R}px)`;
    // a small dead zone round the centre, so a resting thumb holds the stick still
    const dz = 0.08, m = Math.min(1, l);
    const k = m < dz ? 0 : (m - dz) / (1 - dz) / Math.max(m, 1e-6);
    st.stickX = dx * k; st.stickY = dy * k;
  };
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null; st.stickX = 0; st.stickY = 0;
    knob.style.transform = 'translate(0,0)';
    base.classList.remove('on');
    base.style.left = ''; base.style.top = ''; // back home (floating mode)
  };
  zone.addEventListener('pointermove', moveStick);
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  // Throttle lever: drag anywhere on its track.
  const thr = $('throttle'), thumb = $('throttle-thumb'), thrN = $('throttle-n');
  let thrId = null;
  const setThr = (e) => {
    const r = thr.getBoundingClientRect();
    st.throttle = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    showThrottle();
  };
  const showThrottle = () => { thumb.style.bottom = `${st.throttle * 100}%`; thrN.textContent = `${Math.round(st.throttle * 100)}`; };
  thr.addEventListener('pointerdown', (e) => { thrId = e.pointerId; thr.setPointerCapture(e.pointerId); setThr(e); });
  thr.addEventListener('pointermove', (e) => { if (e.pointerId === thrId) setThr(e); });
  thr.addEventListener('pointerup', () => { thrId = null; });
  thr.addEventListener('pointercancel', () => { thrId = null; });

  const hold = (id, on, off) => {
    const el = $(id);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('down'); on(); });
    const up = () => { el.classList.remove('down'); off(); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const tap = (id, ev) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); st.events.push(ev); });
  let rudL = false, rudR = false;
  hold('fire-btn', () => { st.fire = true; }, () => { st.fire = false; });
  hold('rud-l', () => { rudL = true; }, () => { rudL = false; });
  hold('rud-r', () => { rudR = true; }, () => { rudR = false; });
  tap('view-btn', 'view');
  tap('gauges-btn', 'gauges');
  tap('bomb-btn', 'bomb');
  tap('rkt-btn', 'rocket');
  tap('gear-btn', 'gear');
  tap('flaps-btn', 'flaps');
  tap('pause-btn', 'pause');

  // Free look: drag the open space on the right.
  const look = $('look-zone');
  let lookId = null, lx = 0, ly = 0;
  look.addEventListener('pointerdown', (e) => { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; look.setPointerCapture(e.pointerId); st.looking = true; });
  look.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    st.lookX = Math.max(-1, Math.min(1, (e.clientX - lx) / (innerWidth * 0.25)));
    st.lookY = Math.max(-1, Math.min(1, (e.clientY - ly) / (innerHeight * 0.3)));
  });
  const endLook = (e) => { if (e.pointerId === lookId) { lookId = null; st.looking = false; } };
  look.addEventListener('pointerup', endLook);
  look.addEventListener('pointercancel', endLook);

  // Tilt: gravity in the screen's frame.
  window.addEventListener('devicemotion', (e) => {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x === null) return;
    const a = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * Math.PI / 180;
    const sxg = g.x * Math.cos(a) + g.y * Math.sin(a);
    const syg = -g.x * Math.sin(a) + g.y * Math.cos(a);
    st.tilt.x = Math.atan2(sxg, Math.hypot(syg, g.z));
    st.tilt.y = Math.atan2(g.z, Math.abs(syg) + 0.001);
    st.tilt.ok = true;
    if (st.tilt.cx === null) calibrate();
  });
  function calibrate() { st.tilt.cx = st.tilt.x; st.tilt.cy = st.tilt.y; }

  // Keyboard.
  const KEYMAP = { x: 'bomb', r: 'rocket', i: 'gauges', v: 'view', c: 'view', g: 'gear', f: 'flaps', p: 'pause', escape: 'pause' };
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (KEYMAP[k] && !e.repeat) st.events.push(KEYMAP[k]);
    st.keys.add(k);
    if (k === ' ') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => st.keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => st.keys.clear());

  const expo = (v, k) => Math.sign(v) * (Math.abs(v) * (1 - k) + Math.abs(v) ** 3 * k);
  const ctl = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, gear: 1, brake: false, fire: false };

  showThrottle();
  return {
    state: st,
    calibrate,
    setThrottle(v) { st.throttle = v; showThrottle(); },
    setGear(v) { st.gear = v; },
    setFlaps(v) { st.flaps = v; },
    takeEvents() { const e = st.events; st.events = []; return e; },
    /** The controls for this frame. */
    read(dt) {
      const S = settings();
      const K = st.keys;
      let px = st.stickX, py = st.stickY;
      if (S.tilt && st.tilt.ok && stickId === null) {
        const sens = 2.2 * S.sensitivity;
        px = Math.max(-1, Math.min(1, (st.tilt.x - st.tilt.cx) * sens));
        py = Math.max(-1, Math.min(1, -(st.tilt.y - st.tilt.cy) * sens));
      }
      // keyboard: arrows/WASD
      const kx = (K.has('arrowright') || K.has('d') ? 1 : 0) - (K.has('arrowleft') || K.has('a') ? 1 : 0);
      const ky = (K.has('arrowdown') || K.has('s') ? 1 : 0) - (K.has('arrowup') || K.has('w') ? 1 : 0);
      if (kx || ky) { px = kx; py = ky; }
      // stick back (drag down) = nose up, unless inverted
      const inv = S.invert ? -1 : 1;
      ctl.roll = expo(px, 0.45) * S.sensitivity;
      ctl.pitch = expo(py, 0.4) * S.sensitivity * inv;
      ctl.roll = Math.max(-1, Math.min(1, ctl.roll));
      ctl.pitch = Math.max(-1, Math.min(1, ctl.pitch));
      const ky2 = (rudR || K.has('e') ? 1 : 0) - (rudL || K.has('q') ? 1 : 0);
      st.yaw += (ky2 - st.yaw) * Math.min(1, dt * 6);
      ctl.yaw = st.yaw;
      if (K.has('shift') || K.has('=') || K.has('+')) { st.throttle = Math.min(1, st.throttle + dt * 0.5); showThrottle(); }
      if (K.has('control') || K.has('-')) { st.throttle = Math.max(0, st.throttle - dt * 0.5); showThrottle(); }
      ctl.throttle = st.throttle;
      ctl.flaps = st.flaps;
      ctl.gear = st.gear;
      ctl.brake = K.has('b') || (st.throttle < 0.05);
      ctl.fire = st.fire || K.has(' ');
      return ctl;
    },
  };
}
