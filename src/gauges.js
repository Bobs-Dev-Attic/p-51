// The floating instruments: a small cluster of round dials over the view (altimeter, artificial
// horizon, compass bubble, fuel), shown or hidden with the GAUGES button or in Options. The
// dials are the cockpit panel's, drawn a few times a second onto one canvas.
import { gauge } from './cockpit.js';
import { headingDeg } from './flight.js';

const KINDS = ['altimeter', 'horizon', 'compass', 'fuel'];
const CELL = 160; // canvas units per dial

export class Gauges {
  constructor(canvas) {
    this.cv = canvas;
    this.cv.width = CELL * 2;
    this.cv.height = CELL * 2;
    this.ctx = canvas.getContext('2d');
    this.t = 0;
    this.visible = true;
  }
  show(on) {
    this.visible = on;
    this.cv.classList.toggle('hidden', !on);
  }
  update(dt, s) {
    if (!this.visible) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1 / 12;
    const c = this.ctx;
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    KINDS.forEach((kind, i) => {
      const x = (i % 2) * CELL + CELL / 2, y = Math.floor(i / 2) * CELL + CELL / 2;
      const r = CELL * 0.4;
      if (kind === 'compass') compassBubble(c, x, y, r, s);
      else gauge(c, x, y, r, kind, s);
      if (kind === 'fuel' && s.fuel < 25 && Math.floor(performance.now() / 400) % 2) {
        c.strokeStyle = '#ff5a3c'; c.lineWidth = 5;
        c.beginPath(); c.arc(x, y, r + 8, 0, Math.PI * 2); c.stroke();
      }
    });
  }
}

/** A wet compass: the card floats in a bubble and swings past the lubber line. */
function compassBubble(c, x, y, r, s) {
  const h = headingDeg(s.q);
  c.fillStyle = '#0b0b0b';
  c.beginPath(); c.arc(x, y, r + 6, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#3c3c3c'; c.lineWidth = 3;
  c.beginPath(); c.arc(x, y, r + 5, 0, Math.PI * 2); c.stroke();
  c.save();
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.clip();
  // the bubble's liquid
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#3a3a2e'); g.addColorStop(1, '#141410');
  c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  // the card: a band of headings, 90 degrees across the window
  const ppd = (r * 2) / 90;
  c.fillStyle = '#ece6d0'; c.strokeStyle = '#ece6d0'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let a = Math.floor((h - 60) / 5) * 5; a <= h + 60; a += 5) {
    const px = x + (a - h) * ppd;
    const n = ((a % 360) + 360) % 360;
    const big = n % 30 === 0;
    c.lineWidth = big ? 2.5 : 1.2;
    c.beginPath(); c.moveTo(px, y + r * 0.18); c.lineTo(px, y + r * (big ? 0.42 : 0.3)); c.stroke();
    if (big) {
      const lab = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n] ?? String(n / 10);
      c.font = `bold ${Math.round(r * (lab.length === 1 ? 0.36 : 0.26))}px sans-serif`;
      c.fillStyle = lab === 'N' ? '#ff8a5a' : '#ece6d0';
      c.fillText(lab, px, y - r * 0.08);
    }
  }
  // the bubble's glint
  c.fillStyle = 'rgba(255,255,255,0.08)';
  c.beginPath(); c.ellipse(x - r * 0.25, y - r * 0.55, r * 0.55, r * 0.22, -0.3, 0, Math.PI * 2); c.fill();
  c.restore();
  // lubber line
  c.strokeStyle = '#f2c21a'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(x, y - r * 0.95); c.lineTo(x, y + r * 0.95); c.stroke();
  c.fillStyle = '#bdb8a8'; c.font = `${Math.round(r * 0.18)}px sans-serif`;
  c.fillText(`${String(Math.round(h) % 360).padStart(3, '0')}°`, x, y + r * 0.7);
}
