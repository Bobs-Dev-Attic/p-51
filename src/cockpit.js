// The cockpit: a black instrument panel whose gauges are drawn live on a canvas, the K-14
// gyro gunsight on the coaming, the stick, throttle quadrant, seat, olive sidewalls with their
// red handles and knobs. Coordinates are the aircraft's (forward -z).
import * as THREE from 'three';
import { headingDeg, attitude } from './flight.js';

const PANEL_W = 0.7, PANEL_H = 0.44;

export function buildCockpit({ envMap = null } = {}) {
  const group = new THREE.Group();
  const olive = new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.8, metalness: 0.1, side: THREE.DoubleSide });
  const black = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.7, metalness: 0.2, envMap });
  const red = new THREE.MeshStandardMaterial({ color: 0xb01818, roughness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a8e92, roughness: 0.35, metalness: 0.85, envMap });
  const pad = new THREE.MeshStandardMaterial({ color: 0x2a2a28, roughness: 0.95 });

  // The tub: walls, floor, rear bulkhead (double-sided so it reads from inside).
  const wall = (w, h, x, y, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), olive);
    m.position.set(x, y, z); m.rotation.y = ry;
    group.add(m);
  };
  wall(1.75, 1.1, 0.37, 0, 0.44, -Math.PI / 2);
  wall(1.75, 1.1, -0.37, 0, 0.44, Math.PI / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 1.75), new THREE.MeshStandardMaterial({ color: 0x222420, roughness: 0.9, side: THREE.DoubleSide }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.52, 0.44);
  group.add(floor);
  wall(0.74, 1.1, 0, 0, 1.3, 0);
  // Under the panel, the dark recess towards the pedals.
  wall(0.74, 0.6, 0, -0.25, -0.42, 0);

  // Instrument panel with live gauges.
  const cv = document.createElement('canvas');
  cv.width = 768; cv.height = 480;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const panelMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0.1, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, PANEL_H), panelMat);
  panel.position.set(0, 0.36, -0.4);
  panel.rotation.x = -0.12;
  group.add(panel);
  // lower panel (switches) and the pedestal
  const lower = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.06), black);
  lower.position.set(0, 0.02, -0.37);
  group.add(lower);
  for (let i = 0; i < 4; i++) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), red);
    k.rotation.x = Math.PI / 2; k.position.set(-0.11 + i * 0.07, 0.09, -0.335);
    group.add(k);
  }
  // Coaming: padded lip along the panel top, under the windscreen.
  const coam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 10, 1, false, 0, Math.PI), pad);
  coam.rotation.z = Math.PI / 2; coam.position.set(0, 0.59, -0.42);
  group.add(coam);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.03, 0.42), black);
  shelf.position.set(0, 0.6, -0.62);
  group.add(shelf);

  // K-14 gyro gunsight: the box on the coaming, its reflector glass and crash pad.
  const sight = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.22), new THREE.MeshStandardMaterial({ color: 0x222426, roughness: 0.55, metalness: 0.5, envMap }));
  body.position.set(0, 0.655, -0.54);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 14), new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.4, metalness: 0.7, envMap }));
  drum.rotation.z = Math.PI / 2; drum.position.set(-0.1, 0.65, -0.48);
  const crashPad = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.06), pad);
  crashPad.position.set(0, 0.65, -0.41);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x99bbcc, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.3, envMap, depthWrite: false, side: THREE.DoubleSide });
  const reflector = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.09), glassMat);
  reflector.position.set(0, 0.74, -0.57); reflector.rotation.x = -0.75;
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8), red);
  knob.rotation.z = Math.PI / 2; knob.position.set(0.085, 0.65, -0.5);
  sight.add(body, drum, crashPad, reflector, knob);
  group.add(sight);

  // Stick.
  const stick = new THREE.Group();
  stick.position.set(0, -0.48, 0.02);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.5, 8), steel);
  shaft.position.y = 0.25;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, 0.15, 10), black);
  grip.position.y = 0.56;
  const trig = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.02), black);
  trig.position.set(0, 0.55, -0.025);
  const boot = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 10), new THREE.MeshStandardMaterial({ color: 0x1e1e1c, roughness: 1 }));
  boot.position.y = 0.06;
  stick.add(shaft, grip, trig, boot);
  group.add(stick);

  // Throttle quadrant on the left wall, its lever moving with the throttle.
  const quad = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.34), olive);
  quad.position.set(-0.32, 0.2, -0.05);
  group.add(quad);
  const lever = new THREE.Group();
  lever.position.set(-0.3, 0.23, -0.05);
  const lshaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), steel);
  lshaft.position.y = 0.07;
  const lknob = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.09, 10), black);
  lknob.rotation.z = Math.PI / 2; lknob.position.set(0.02, 0.14, 0);
  lever.add(lshaft, lknob);
  group.add(lever);
  // Sidewall knobs, dials and handles.
  const bits = [
    [-0.34, 0.05, 0.35, red], [-0.34, -0.05, 0.25, red], [0.34, 0.1, 0.15, red], [0.34, 0.12, 0.3, red],
    [-0.34, 0.12, 0.6, black], [0.34, -0.05, 0.5, black], [0.34, 0.0, 0.62, black],
  ];
  for (const [x, y, z, m] of bits) {
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), m);
    k.position.set(x, y, z);
    group.add(k);
  }
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); group.add(b); return b; };
  box(0.05, 0.16, 0.3, 0.345, 0.0, 0.3, black); // radio control box
  box(0.05, 0.12, 0.22, -0.345, -0.08, 0.45, black); // fuel selector
  const handle = box(0.02, 0.02, 0.16, -0.33, 0.02, 0.1, red); // landing gear handle
  handle.rotation.x = 0.4;
  // Seat.
  box(0.44, 0.08, 0.42, 0, -0.32, 0.62, pad);
  const back = box(0.44, 0.62, 0.08, 0, 0.0, 0.85, pad);
  back.rotation.x = -0.12;
  box(0.06, 0.4, 0.03, -0.12, 0.02, 0.8, new THREE.MeshStandardMaterial({ color: 0x3a3a30, roughness: 1 }));
  box(0.06, 0.4, 0.03, 0.12, 0.02, 0.8, new THREE.MeshStandardMaterial({ color: 0x3a3a30, roughness: 1 }));
  // Rudder pedals.
  for (const s of [-1, 1]) box(0.08, 0.14, 0.02, s * 0.15, -0.38, -0.3, steel);

  // --- live gauges ---
  let acc = 1;
  const GAUGES = [
    // [x, y, r, kind]
    [120, 105, 62, 'clock'], [262, 92, 48, 'suction'], [508, 92, 48, 'oil'], [645, 105, 62, 'manifold'],
    [120, 245, 62, 'airspeed'], [262, 240, 58, 'gyro'], [384, 230, 68, 'horizon'], [508, 240, 58, 'climb'], [645, 245, 62, 'rpm'],
    [120, 385, 62, 'altimeter'], [262, 385, 56, 'turn'], [384, 380, 56, 'gmeter'], [508, 385, 56, 'coolant'], [645, 385, 62, 'fuel'],
  ];
  function draw(s) {
    ctx.fillStyle = '#101010';
    ctx.fillRect(0, 0, cv.width, cv.height);
    // panel shape: sub-panels and rivets
    ctx.fillStyle = '#161616';
    ctx.fillRect(40, 30, 688, 420);
    ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 3;
    ctx.strokeRect(40, 30, 688, 420);
    ctx.strokeRect(190, 160, 388, 290);
    ctx.fillStyle = '#333';
    for (let x = 50; x < 730; x += 34) { ctx.fillRect(x, 36, 3, 3); ctx.fillRect(x, 442, 3, 3); }
    // placard
    ctx.fillStyle = '#d8cfb0'; ctx.fillRect(330, 42, 108, 62);
    ctx.fillStyle = '#a01818'; ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center';
    ctx.fillText('WARNING', 384, 60);
    ctx.fillStyle = '#3a2a1a'; ctx.font = '8px monospace';
    ['BEFORE EMERGENCY', 'RELEASE OF CANOPY', 'IN FLIGHT, DROP SEAT', 'AND LOWER HEAD'].forEach((t, i) => ctx.fillText(t, 384, 74 + i * 9));
    for (const [x, y, r, kind] of GAUGES) gauge(ctx, x, y, r, kind, s);
    tex.needsUpdate = true;
  }

  return {
    group, panel, sight,
    update(state, ctl, dt) {
      if (ctl) {
        stick.rotation.x = -ctl.pitch * 0.28;
        stick.rotation.z = -ctl.roll * 0.3;
      }
      lever.rotation.z = 0; lever.rotation.x = 0.6 - state.throttle * 1.1;
      acc += dt;
      if (acc > 0.1 && group.visible) { acc = 0; draw(state); }
    },
    redraw(state) { draw(state); },
  };
}

// --- dial faces ---------------------------------------------------------------------------

function face(c, x, y, r) {
  c.fillStyle = '#0b0b0b';
  c.beginPath(); c.arc(x, y, r + 6, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#3c3c3c'; c.lineWidth = 3;
  c.beginPath(); c.arc(x, y, r + 5, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#060606';
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

function ticks(c, x, y, r, a0, a1, n, major, labels) {
  c.strokeStyle = '#e8e4d8'; c.fillStyle = '#e8e4d8';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `bold ${Math.round(r * 0.22)}px sans-serif`;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const big = i % major === 0;
    c.lineWidth = big ? 2.5 : 1.2;
    const r0 = big ? r * 0.78 : r * 0.86;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    c.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95);
    c.stroke();
    if (big && labels) {
      const t = labels[i / major];
      if (t !== undefined) c.fillText(t, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6);
    }
  }
}

function needle(c, x, y, r, a, len = 0.82, w = 3, color = '#f4f0e0') {
  c.strokeStyle = color; c.lineWidth = w; c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x - Math.cos(a) * r * 0.15, y - Math.sin(a) * r * 0.15);
  c.lineTo(x + Math.cos(a) * r * len, y + Math.sin(a) * r * len);
  c.stroke();
  c.fillStyle = '#222'; c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fill();
}

function label(c, x, y, r, t) {
  c.fillStyle = '#bdb8a8'; c.font = `${Math.round(r * 0.16)}px sans-serif`; c.textAlign = 'center';
  c.fillText(t, x, y + r * 0.38);
}

const A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5;

/** Draw one instrument dial of `kind` for flight state s, centred at (x, y), radius r. */
export function gauge(c, x, y, r, kind, s) {
  face(c, x, y, r);
  const val = (v, max) => A0 + SWEEP * Math.max(0, Math.min(1, v / max));
  switch (kind) {
    case 'airspeed': {
      const mph = s.ias * 2.237;
      // 0..500 mph in one and a bit turns: the dial reads 0..700 here for clarity
      ticks(c, x, y, r, -Math.PI / 2, Math.PI * 1.5, 35, 5, ['0', '100', '200', '300', '400', '500', '600']);
      label(c, x, y, r, 'MPH');
      needle(c, x, y, r, -Math.PI / 2 + (Math.min(mph, 700) / 700) * Math.PI * 2);
      break;
    }
    case 'altimeter': {
      const ft = Math.max(0, s.pos.y * 3.281);
      ticks(c, x, y, r, -Math.PI / 2, Math.PI * 1.5, 50, 5, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
      label(c, x, y, r, 'ALT');
      needle(c, x, y, r, -Math.PI / 2 + ((ft % 1000) / 1000) * Math.PI * 2, 0.85, 2.5);
      needle(c, x, y, r, -Math.PI / 2 + ((ft % 10000) / 10000) * Math.PI * 2, 0.55, 5);
      break;
    }
    case 'rpm': {
      ticks(c, x, y, r, A0, A0 + SWEEP, 35, 5, ['0', '5', '10', '15', '20', '25', '30', '35']);
      label(c, x, y, r, 'RPM×100');
      needle(c, x, y, r, val(s.rpm, 3500));
      break;
    }
    case 'manifold': {
      const mp = 10 + s.throttle * 51 * Math.min(1, 0.5 + 0.5 * (s.rpm / 3000)) * (s.engine > 0 ? 1 : 0);
      ticks(c, x, y, r, A0, A0 + SWEEP, 30, 5, ['10', '20', '30', '40', '50', '60', '70']);
      label(c, x, y, r, 'MAN. PRESS');
      needle(c, x, y, r, A0 + SWEEP * ((mp - 10) / 65));
      break;
    }
    case 'climb': {
      const fpm = s.vs * 196.85;
      ticks(c, x, y, r, Math.PI, Math.PI * 3, 24, 4, ['0', '1', '2', '3', '4', '5']);
      label(c, x, y, r, 'CLIMB');
      needle(c, x, y, r, Math.PI + Math.max(-1, Math.min(1, fpm / 6000)) * Math.PI * 0.95);
      break;
    }
    case 'horizon': {
      const { pitch, bank } = attitude(s.q);
      c.save();
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.clip();
      c.translate(x, y); c.rotate(-bank);
      const py = Math.max(-r, Math.min(r, pitch * r * 2.2));
      c.fillStyle = '#2d5d8e'; c.fillRect(-r * 2, -r * 2 + py, r * 4, r * 2);
      c.fillStyle = '#3a2a1a'; c.fillRect(-r * 2, py, r * 4, r * 2);
      c.strokeStyle = '#fff'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-r, py); c.lineTo(r, py); c.stroke();
      c.restore();
      c.strokeStyle = '#f2c21a'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(x - r * 0.5, y); c.lineTo(x - r * 0.15, y); c.lineTo(x, y + r * 0.1); c.lineTo(x + r * 0.15, y); c.lineTo(x + r * 0.5, y); c.stroke();
      break;
    }
    case 'gyro': {
      const h = headingDeg(s.q);
      c.save(); c.translate(x, y); c.rotate((-h * Math.PI) / 180);
      ticks(c, 0, 0, r, -Math.PI / 2, Math.PI * 1.5, 36, 9, ['N', 'E', 'S', 'W']);
      c.restore();
      c.strokeStyle = '#f2c21a'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x, y - r * 0.9); c.lineTo(x, y - r * 0.4); c.stroke();
      label(c, x, y, r, 'GYRO');
      break;
    }
    case 'turn': {
      const rate = s.w ? -s.w.y : 0;
      ticks(c, x, y, r, Math.PI * 1.25, Math.PI * 1.75, 2, 1, null);
      needle(c, x, y + r * 0.2, r, -Math.PI / 2 + Math.max(-0.7, Math.min(0.7, rate * 3)), 0.7);
      c.fillStyle = '#111'; c.strokeStyle = '#ddd'; c.lineWidth = 1.5;
      const ball = Math.max(-1, Math.min(1, (s.beta || 0) * 8));
      c.beginPath(); c.arc(x + ball * r * 0.45, y + r * 0.55, r * 0.12, 0, Math.PI * 2); c.fillStyle = '#eee'; c.fill();
      label(c, x, y - r * 0.1, r, 'TURN');
      break;
    }
    case 'gmeter': {
      ticks(c, x, y, r, A0, A0 + SWEEP, 15, 3, ['-5', '-2', '1', '4', '7', '10']);
      label(c, x, y, r, 'G');
      needle(c, x, y, r, A0 + SWEEP * ((Math.max(-5, Math.min(10, s.g)) + 5) / 15));
      break;
    }
    case 'clock': {
      const d = new Date();
      ticks(c, x, y, r, -Math.PI / 2, Math.PI * 1.5, 60, 5, ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
      needle(c, x, y, r, -Math.PI / 2 + ((d.getHours() % 12) + d.getMinutes() / 60) * (Math.PI / 6), 0.5, 4);
      needle(c, x, y, r, -Math.PI / 2 + d.getMinutes() * (Math.PI / 30), 0.8, 2.5);
      break;
    }
    case 'coolant': {
      ticks(c, x, y, r, A0, A0 + SWEEP, 12, 3, ['0', '40', '80', '120', '160']);
      label(c, x, y, r, 'COOLANT');
      needle(c, x, y, r, val(80 + s.throttle * 30 + (1 - s.engine) * 50, 160));
      break;
    }
    case 'oil': {
      ticks(c, x, y, r, A0, A0 + SWEEP, 10, 2, ['0', '40', '80', '120', '160', '200']);
      label(c, x, y, r, 'OIL');
      needle(c, x, y, r, val(s.engine > 0 ? 70 + s.throttle * 20 : 0, 200));
      break;
    }
    case 'fuel': {
      ticks(c, x, y, r, A0, A0 + SWEEP, 9, 3, ['0', '90', '180', '270']);
      label(c, x, y, r, 'FUEL GAL');
      needle(c, x, y, r, val(s.fuel ?? 0, 270));
      break;
    }
    case 'suction': {
      ticks(c, x, y, r, A0, A0 + SWEEP, 10, 2, ['0', '2', '4', '6', '8', '10']);
      label(c, x, y, r, 'SUCTION');
      needle(c, x, y, r, val(s.engine > 0 ? 4 : 0, 10));
      break;
    }
  }
}
