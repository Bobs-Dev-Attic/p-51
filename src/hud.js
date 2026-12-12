// The head-up display: airspeed, altitude, climb, heading tape, throttle, ammunition, damage,
// the radar, boxes round enemies (with arrows to those off screen), the gunsight's lead
// reticle, warnings and messages. Text is DOM (updated a few times a second); the drawn parts
// are one full-screen canvas.
import * as THREE from 'three';
import { headingDeg } from './flight.js';
import { settings } from './storage.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class Hud {
  constructor() {
    this.cv = $('overlay');
    this.ctx = this.cv.getContext('2d');
    this.radar = $('radar');
    this.rctx = this.radar.getContext('2d');
    this.textT = 0;
    this.msgT = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.cv.width = innerWidth * dpr; this.cv.height = innerHeight * dpr;
    const rs = this.radar.clientWidth || 120;
    this.radar.width = rs * dpr; this.radar.height = rs * dpr;
  }
  message(text, secs = 3, cls = '') {
    const b = $('banner');
    b.textContent = text;
    b.className = `show ${cls}`;
    this.msgT = secs;
  }
  objective(text) { $('objective').textContent = text; }
  score(n) { $('score').textContent = n; }
  flashHit() {
    const h = $('hurt');
    h.classList.remove('flash'); void h.offsetWidth; h.classList.add('flash');
  }
  hitMarker() {
    const h = $('hitmark');
    h.classList.remove('show'); void h.offsetWidth; h.classList.add('show');
  }

  /**
   * g: the game (state, plane, camera, enemies, grounds, ammo, health...). Called every frame.
   */
  update(dt, g) {
    const s = g.state;
    const S = settings();
    const metric = S.units === 'metric';
    this.textT -= dt;
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) $('banner').className = ''; }
    if (this.textT <= 0) {
      this.textT = 0.1;
      const spd = metric ? s.ias * 3.6 : s.ias * 2.237;
      const alt = metric ? s.pos.y : s.pos.y * 3.281;
      $('spd').textContent = Math.round(spd);
      $('spd-u').textContent = metric ? 'KM/H' : 'MPH';
      $('alt').textContent = Math.round(alt / 10) * 10;
      $('alt-u').textContent = metric ? 'M' : 'FT';
      const vs = metric ? s.vs : s.vs * 196.85;
      $('vs').textContent = `${vs >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(metric ? vs : vs / 10) * (metric ? 1 : 10))}`;
      $('gload').textContent = `${s.g.toFixed(1)} G`;
      $('ammo').textContent = g.ammo;
      const nb = g.storesLeft('bombs'), nr = g.storesLeft('rockets');
      const lb = g.loadout ? g.loadout.bombs : 0, lr = g.loadout ? g.loadout.rockets : 0;
      $('ord').textContent = [lb ? `BOMBS ${nb}` : '', lr ? `RKT ${nr}` : ''].filter(Boolean).join(' · ');
      $('bomb-btn').classList.toggle('hidden', !lb);
      $('rkt-btn').classList.toggle('hidden', !lr);
      $('bomb-btn').querySelector('small').textContent = nb;
      $('rkt-btn').querySelector('small').textContent = nr;
      $('hp').style.width = `${Math.max(0, g.health)}%`;
      $('hp').className = g.health < 35 ? 'low' : '';
      $('gear-btn').classList.toggle('on', g.ctlGear > 0.5);
      $('gear-btn').querySelector('small').textContent = s.gear > 0.98 ? 'DOWN' : s.gear < 0.02 ? 'UP' : '···';
      $('flaps-btn').querySelector('small').textContent = g.ctlFlaps > 0.75 ? 'FULL' : g.ctlFlaps > 0.25 ? 'TAKE-OFF' : 'UP';
      $('flaps-btn').classList.toggle('on', g.ctlFlaps > 0.1);
      const warn = [];
      if (s.stall > 0.4 && !s.onGround) warn.push('STALL');
      if (!s.onGround && s.agl < 120 && s.vs < -12 && s.alive) warn.push('PULL UP');
      if (s.fuel <= 0 && s.alive) warn.push('OUT OF FUEL');
      else if (s.fuel < 25 && s.alive) warn.push('LOW FUEL');
      if (s.engine <= 0 && s.alive) warn.push('ENGINE OUT');
      else if (s.engine < 0.6 && s.alive) warn.push('ENGINE DAMAGED');
      if (g.outOfBounds) warn.push('RETURN TO THE ISLAND');
      if (s.mach > 0.78) warn.push('OVERSPEED');
      $('warn').textContent = warn.join('  ·  ');
    }
    this.draw(g, dt);
    this.drawRadar(g);
  }

  draw(g) {
    const c = this.ctx, d = this.dpr;
    const W = this.cv.width, H = this.cv.height;
    c.clearRect(0, 0, W, H);
    const s = g.state;
    if (!g.hudOn) return;
    c.save();
    c.scale(d, d);
    const w = W / d, h = H / d;
    // heading tape
    const hd = headingDeg(s.q);
    c.font = 'bold 12px monospace';
    c.textAlign = 'center';
    c.fillStyle = 'rgba(230,240,210,0.9)';
    c.strokeStyle = 'rgba(230,240,210,0.7)';
    c.lineWidth = 1;
    const tx = w / 2, ty = 26, span = 240, ppd = span / 60;
    c.beginPath();
    for (let a = Math.floor((hd - 30) / 5) * 5; a <= hd + 30; a += 5) {
      const x = tx + (a - hd) * ppd;
      const big = a % 30 === 0;
      c.moveTo(x, ty); c.lineTo(x, ty + (big ? 8 : 4));
      if (big) {
        const n = ((a % 360) + 360) % 360;
        const lab = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n] ?? String(n / 10).padStart(2, '0');
        // (every 30°: 03, 06, E, 12...)
        c.fillText(lab, x, ty - 4);
      }
    }
    c.stroke();
    c.beginPath(); c.moveTo(tx, ty + 10); c.lineTo(tx - 5, ty + 17); c.lineTo(tx + 5, ty + 17); c.closePath(); c.fill();

    const cam = g.camera;
    // gunsight reticle: where the guns converge (or the lead point on the nearest enemy)
    if (s.alive) {
      g.plane.root.localToWorld(_v.set(0, 0.25, -300));
      const p = project(_v, cam, w, h);
      if (p) {
        let rx = p.x, ry = p.y, locked = false;
        if (g.lead && S_lead()) {
          const lp = project(g.lead, cam, w, h);
          if (lp) { rx = lp.x; ry = lp.y; locked = true; }
        }
        // K-14 style: a centre dot in a ring of six diamonds
        c.strokeStyle = locked ? 'rgba(255,170,60,0.95)' : 'rgba(255,190,90,0.75)';
        c.fillStyle = c.strokeStyle;
        c.lineWidth = 1.5;
        const R = locked ? 26 : 34;
        c.beginPath(); c.arc(rx, ry, 2.5, 0, Math.PI * 2); c.fill();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
          const x = rx + Math.cos(a) * R, y = ry + Math.sin(a) * R;
          c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x + 3, y); c.lineTo(x, y + 4); c.lineTo(x - 3, y); c.closePath(); c.fill();
        }
        if (!locked) { c.beginPath(); c.moveTo(p.x - 10, p.y); c.lineTo(p.x - 5, p.y); c.moveTo(p.x + 5, p.y); c.lineTo(p.x + 10, p.y); c.stroke(); }
      }
    }
    // target boxes
    for (const e of g.targets()) {
      const sp = project(e.pos, cam, w, h, true);
      if (!sp) continue;
      const dist = e.pos.distanceTo(s.pos);
      const enemyAir = !!e.T;
      const col = e === g.lockTarget ? 'rgba(255,90,60,0.95)' : enemyAir ? 'rgba(255,120,90,0.8)' : 'rgba(255,200,120,0.75)';
      c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1.5;
      if (sp.on) {
        const r = Math.max(9, Math.min(40, (e.r * 900) / Math.max(dist, 1)));
        const k = r * 0.45;
        c.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          c.moveTo(sp.x + sx * r, sp.y + sy * (r - k)); c.lineTo(sp.x + sx * r, sp.y + sy * r); c.lineTo(sp.x + sx * (r - k), sp.y + sy * r);
        }
        c.stroke();
        c.font = '11px monospace';
        c.fillText(fmtDist(dist), sp.x, sp.y + r + 13);
      } else if (enemyAir || dist < 4000) {
        // an arrow at the screen edge
        const ang = Math.atan2(sp.y - h / 2, sp.x - w / 2);
        const ex = w / 2 + Math.cos(ang) * (Math.min(w, h) * 0.42), ey = h / 2 + Math.sin(ang) * (Math.min(w, h) * 0.42);
        c.save(); c.translate(ex, ey); c.rotate(ang);
        c.beginPath(); c.moveTo(12, 0); c.lineTo(-4, -7); c.lineTo(-4, 7); c.closePath(); c.fill();
        c.restore();
      }
    }
    // bomb and rocket pippers: where they'd land if released now
    if (g.bombPip) {
      const sp = project(g.bombPip, cam, w, h);
      if (sp) {
        c.strokeStyle = 'rgba(255,230,120,0.95)'; c.fillStyle = c.strokeStyle; c.lineWidth = 2;
        c.beginPath(); c.arc(sp.x, sp.y, 12, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.moveTo(sp.x - 18, sp.y); c.lineTo(sp.x - 6, sp.y); c.moveTo(sp.x + 6, sp.y); c.lineTo(sp.x + 18, sp.y); c.moveTo(sp.x, sp.y + 6); c.lineTo(sp.x, sp.y + 18); c.stroke();
        c.font = 'bold 11px monospace'; c.fillText('BOMB', sp.x, sp.y - 17);
      }
    }
    if (g.rocketPip) {
      const sp = project(g.rocketPip, cam, w, h);
      if (sp) {
        c.strokeStyle = 'rgba(255,150,90,0.95)'; c.fillStyle = c.strokeStyle; c.lineWidth = 2;
        c.beginPath(); c.moveTo(sp.x, sp.y - 10); c.lineTo(sp.x + 10, sp.y); c.lineTo(sp.x, sp.y + 10); c.lineTo(sp.x - 10, sp.y); c.closePath(); c.stroke();
        c.beginPath(); c.arc(sp.x, sp.y, 2, 0, Math.PI * 2); c.fill();
        c.font = 'bold 11px monospace'; c.fillText('RKT', sp.x, sp.y - 15);
      }
    }
    // waypoint marker (home, or the mission's goal)
    if (g.waypoint) {
      const sp = project(g.waypoint, cam, w, h, true);
      if (sp && sp.on) {
        c.strokeStyle = 'rgba(120,220,255,0.9)'; c.fillStyle = c.strokeStyle; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(sp.x, sp.y - 9); c.lineTo(sp.x + 9, sp.y); c.lineTo(sp.x, sp.y + 9); c.lineTo(sp.x - 9, sp.y); c.closePath(); c.stroke();
        c.font = '11px monospace'; c.fillText(`${g.waypointName || ''} ${fmtDist(g.waypoint.distanceTo(s.pos))}`, sp.x, sp.y + 22);
      }
    }
    c.restore();
  }

  drawRadar(g) {
    const c = this.rctx, d = this.dpr;
    const S = this.radar.width;
    c.clearRect(0, 0, S, S);
    const r = S / 2;
    c.fillStyle = 'rgba(10,20,10,0.45)';
    c.beginPath(); c.arc(r, r, r - 1, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(160,220,140,0.45)'; c.lineWidth = d;
    c.beginPath(); c.arc(r, r, r - 1, 0, Math.PI * 2); c.moveTo(r, 4 * d); c.lineTo(r, S - 4 * d); c.moveTo(4 * d, r); c.lineTo(S - 4 * d, r); c.stroke();
    c.beginPath(); c.arc(r, r, r / 2, 0, Math.PI * 2); c.stroke();
    const s = g.state;
    const fwd = _w.set(0, 0, -1).applyQuaternion(s.q);
    const yaw = Math.atan2(fwd.x, -fwd.z);
    const range = 5000;
    const dot = (p, col, size) => {
      const dx = p.x - s.pos.x, dz = p.z - s.pos.z;
      // rotate so that up is our heading
      const x = dx * Math.cos(yaw) + dz * Math.sin(yaw);
      const y = -dx * Math.sin(yaw) + dz * Math.cos(yaw);
      let px = x / range, py = y / range;
      const l = Math.hypot(px, py);
      if (l > 0.95) { px *= 0.95 / l; py *= 0.95 / l; }
      c.fillStyle = col;
      c.fillRect(r + px * r - size * d / 2, r + py * r - size * d / 2, size * d, size * d);
    };
    for (const e of g.targets()) dot(e.pos, e.T ? (e.type === 'bomber' ? '#ffb347' : '#ff5a4a') : '#e0c070', e.T ? 4 : 3);
    if (g.waypoint) dot(g.waypoint, '#78dcff', 4);
    // home
    dot(_v.set(0, 0, 0), 'rgba(255,255,255,0.7)', 3);
    c.fillStyle = '#cfe8c0';
    c.beginPath(); c.moveTo(r, r - 5 * d); c.lineTo(r + 3.5 * d, r + 4 * d); c.lineTo(r - 3.5 * d, r + 4 * d); c.closePath(); c.fill();
  }
}

const S_lead = () => settings().leadSight;

const _p = new THREE.Vector3();
/** Project a world point to screen pixels. With edge, also returns off-screen points (on=false). */
function project(v, cam, w, h, edge = false) {
  _p.copy(v).project(cam);
  const behind = _p.z > 1;
  const on = !behind && Math.abs(_p.x) <= 1 && Math.abs(_p.y) <= 1;
  if (!on && !edge) return null;
  let x = _p.x, y = _p.y;
  if (behind) { x = -x; y = -y; if (Math.abs(x) < 0.01 && Math.abs(y) < 0.01) y = -1; }
  return { x: (x * 0.5 + 0.5) * w, y: (-y * 0.5 + 0.5) * h, on };
}

function fmtDist(m) {
  if (settings().units === 'metric') return m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`;
  const yd = m * 1.094;
  return yd < 1800 ? `${Math.round(yd / 10) * 10}yd` : `${(m / 1609).toFixed(1)}mi`;
}
