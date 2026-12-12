// The P-51D Mustang, built from code to the proportions of the three-view: lofted fuselage
// with the belly radiator scoop, the bubble canopy, the laminar-flow wing with its root
// extension, moving control surfaces, retracting gear, a four-blade propeller and a full
// cockpit (panel, K-14 gunsight, stick, sidewalls). Forward is -z, up +y, right wing +x.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft, ring, station, wingPanel, mirrorX, pivoted } from './geom.js';
import { LIVERIES, paintFuselage, paintWing, decalTexture } from './livery.js';
import { buildCockpit } from './cockpit.js';

// Fuselage stations: z, half-width, top, bottom.
const FUSE = [
  { z: -4.45, w: 0.4, t: 0.38, b: -0.42 },
  { z: -4.25, w: 0.44, t: 0.46, b: -0.52 },
  { z: -3.7, w: 0.46, t: 0.55, b: -0.64 },
  { z: -2.8, w: 0.47, t: 0.6, b: -0.71 },
  { z: -1.8, w: 0.485, t: 0.63, b: -0.77 },
  { z: -0.8, w: 0.49, t: 0.64, b: -0.8 },
  { z: 0.2, w: 0.48, t: 0.64, b: -0.8 },
  { z: 1.2, w: 0.455, t: 0.62, b: -0.77 },
  { z: 2.2, w: 0.38, t: 0.55, b: -0.69 },
  { z: 3.2, w: 0.28, t: 0.47, b: -0.55 },
  { z: 4.0, w: 0.19, t: 0.41, b: -0.41 },
  { z: 4.6, w: 0.12, t: 0.36, b: -0.27 },
  { z: 4.92, w: 0.05, t: 0.31, b: -0.12 },
];
const Z0 = FUSE[0].z, Z1 = FUSE[FUSE.length - 1].z;
const vAt = (z) => (z - Z0) / (Z1 - Z0);

// Wing planform (right wing): x, leading-edge z, chord, thickness ratio.
const WING = [
  { x: 0.35, le: -1.98, chord: 3.04, tk: 0.16 },
  { x: 1.15, le: -1.56, chord: 2.6, tk: 0.155 },
  { x: 2.2, le: -1.32, chord: 2.28, tk: 0.145 },
  { x: 3.35, le: -1.06, chord: 1.93, tk: 0.135 },
  { x: 4.5, le: -0.8, chord: 1.58, tk: 0.125 },
  { x: 5.25, le: -0.62, chord: 1.32, tk: 0.118 },
  { x: 5.52, le: -0.5, chord: 1.1, tk: 0.11 },
  { x: 5.62, le: -0.36, chord: 0.78, tk: 0.09 },
  { x: 5.64, le: -0.2, chord: 0.42, tk: 0.06 },
];
const WING_Y = -0.46;
const DIHEDRAL = Math.tan((5 * Math.PI) / 180);
export const GUN_X = [2.05, 2.3, 2.55];

function wingSec(x) {
  const s = station(WING.map((w) => ({ ...w, z: w.x })), x);
  return { ...s, x };
}
function wingSection(x) {
  const s = wingSec(x);
  return { le: new THREE.Vector3(x, WING_Y + (x - 0.35) * DIHEDRAL, s.le), chord: s.chord, tk: s.tk };
}

const HSTAB = [
  { x: 0.15, le: 3.82, chord: 1.28, tk: 0.11 },
  { x: 1.0, le: 4.02, chord: 1.0, tk: 0.1 },
  { x: 1.75, le: 4.25, chord: 0.72, tk: 0.09 },
  { x: 2.0, le: 4.42, chord: 0.5, tk: 0.08 },
  { x: 2.08, le: 4.6, chord: 0.26, tk: 0.06 },
];
const STAB_Y = 0.12;
const FIN = [
  { y: 0.3, le: 3.45, chord: 1.6, tk: 0.11 },
  { y: 0.9, le: 3.92, chord: 1.1, tk: 0.1 },
  { y: 1.55, le: 4.22, chord: 0.78, tk: 0.09 },
  { y: 1.85, le: 4.42, chord: 0.52, tk: 0.08 },
  { y: 1.97, le: 4.6, chord: 0.26, tk: 0.06 },
];

function interp(list, key, v) {
  return station(list.map((o) => ({ ...o, z: o[key] })), v);
}

/** Build a Mustang. Returns { root, update(state, ctl, dt), muzzles, eye, ... }. */
export function buildP51(liveryKey = 'silver', { envMap = null, cockpit = true } = {}) {
  const L = LIVERIES[liveryKey] || LIVERIES.silver;
  const root = new THREE.Group();
  root.name = 'P51';
  const fTex = paintFuselage(L, vAt);
  const wTex = paintWing(L, { span: 5.3 });
  const tTex = paintWing(L, { span: 2.1, tail: 'stab', stripes: false });
  const finTex = paintWing(L, { span: 1.7, tail: 'fin', stripes: false });
  const skin = (t) => new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.mr, metalnessMap: t.mr, roughness: 1, metalness: 1, envMap, envMapIntensity: 1.1 });
  const fuseMat = skin(fTex), wingMat = skin(wTex), tailMat = skin(tTex), finMat = skin(finTex);
  const plainMat = new THREE.MeshStandardMaterial({ color: L.under || L.base, roughness: L.metal ? 0.22 : 0.6, metalness: L.metal ? 0.9 : 0.05, envMap });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6, metalness: 0.3, envMap });
  const black = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.5, metalness: 0.1, envMap });
  const tire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.9, envMap });
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfd4e6, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.18, envMap, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  const spinMat = new THREE.MeshStandardMaterial({ color: L.spinner, roughness: 0.4, metalness: L.metal && L.nose === 'none' ? 0.9 : 0.15, envMap });

  // --- fuselage -------------------------------------------------------------------------
  const rings = [];
  const NZ = 46;
  for (let i = 0; i <= NZ; i++) {
    const z = Z0 + ((Z1 - Z0) * i) / NZ;
    const s = station(FUSE, z);
    rings.push(ring(z, s.w, s.t, s.b, 32, 2.25));
  }
  let fg = loft(rings, { capStart: true, capEnd: true });
  if (cockpit) fg = cutOpening(fg, (c) => c.z > -0.42 && c.z < 1.3 && c.y > 0.3 && Math.abs(c.x) < 0.36);
  const fuselage = new THREE.Mesh(fg, fuseMat);
  root.add(fuselage);

  // Chin intake (the carburettor air scoop) under the cowling.
  const chin = [];
  for (const [z, w, d] of [[-4.2, 0.12, 0.08], [-4.05, 0.17, 0.16], [-3.4, 0.17, 0.15], [-2.6, 0.13, 0.05]]) chin.push(ring(z, w, -0.5, -0.6 - d, 16, 2.6));
  root.add(new THREE.Mesh(loft(chin), plainMat));
  const chinMouth = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.14), black);
  chinMouth.position.set(0, -0.6, -4.205); chinMouth.rotation.y = Math.PI;
  root.add(chinMouth);

  // Belly radiator scoop.
  const scoop = [];
  for (const [z, w, b] of [[-0.15, 0.3, -0.82], [0.25, 0.36, -1.12], [0.7, 0.38, -1.24], [1.5, 0.38, -1.28], [2.3, 0.35, -1.2], [2.9, 0.28, -1.0], [3.3, 0.2, -0.78]]) scoop.push(ring(z, w, -0.55, b, 24, 2.8));
  root.add(new THREE.Mesh(loft(scoop), plainMat));
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(1, 20), black);
  mouth.scale.set(0.3, 0.17, 1); mouth.position.set(0, -1.02, 0.24); mouth.rotation.y = Math.PI;
  root.add(mouth);

  // Exhaust stacks: six a side.
  const stackG = new THREE.BoxGeometry(0.07, 0.09, 0.16);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -3.55 + i * 0.24;
      const s = station(FUSE, z);
      const st = new THREE.Mesh(stackG, dark);
      st.position.set(side * (s.w - 0.005), 0.14, z);
      st.rotation.y = side * 0.25;
      root.add(st);
    }
  }

  // Dorsal fin fillet.
  const dor = [];
  for (const [z, t] of [[2.3, 0.56], [2.9, 0.6], [3.4, 0.72], [3.75, 0.9]]) {
    const s = station(FUSE, z);
    dor.push(ring(z, 0.035, t, s.t - 0.05, 10, 2));
  }
  root.add(new THREE.Mesh(loft(dor), finMat));

  // --- canopy ---------------------------------------------------------------------------
  const can = [];
  const CAN = [
    { z: -0.82, w: 0.34, t: 0.66 },
    { z: -0.62, w: 0.37, t: 0.94 },
    { z: -0.4, w: 0.39, t: 1.13 },
    { z: -0.1, w: 0.41, t: 1.23 },
    { z: 0.35, w: 0.41, t: 1.26 },
    { z: 0.85, w: 0.38, t: 1.18 },
    { z: 1.3, w: 0.3, t: 0.98 },
    { z: 1.6, w: 0.16, t: 0.76 },
    { z: 1.75, w: 0.04, t: 0.66 },
  ];
  for (const s of CAN) {
    const r = ring(s.z, s.w, s.t, 0.45, 24, 2.1);
    can.push(r.slice(6, 19)); // the upper half, side to side
  }
  // open rings (no fill underneath): loft them as strips
  const canopyG = loftOpen(can);
  const canopy = new THREE.Mesh(canopyG, glass);
  canopy.renderOrder = 5;
  root.add(canopy);
  // Frames: windscreen posts and arch, the canopy's rear edge and the sill rails.
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.5, metalness: 0.6, envMap });
  const tube = (pts, r = 0.018) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 6, false), frameMat);
  const arch = (z, w, t, inset = 0) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (i / 12);
      pts.push(new THREE.Vector3(Math.cos(a) * (w - inset), 0.48 + Math.sin(a) * (t - 0.48 - inset), z));
    }
    return pts;
  };
  root.add(tube(arch(-0.4, 0.39, 1.13), 0.022)); // windscreen arch
  root.add(tube([new THREE.Vector3(0.34, 0.66, -0.82), new THREE.Vector3(0.39, 1.0, -0.42)], 0.02));
  root.add(tube([new THREE.Vector3(-0.34, 0.66, -0.82), new THREE.Vector3(-0.39, 1.0, -0.42)], 0.02));
  root.add(tube([new THREE.Vector3(0.35, 0.5, -0.4), new THREE.Vector3(0.41, 0.5, 0.5), new THREE.Vector3(0.36, 0.5, 1.4)], 0.012));
  root.add(tube([new THREE.Vector3(-0.35, 0.5, -0.4), new THREE.Vector3(-0.41, 0.5, 0.5), new THREE.Vector3(-0.36, 0.5, 1.4)], 0.012));
  // the crash hoop behind the pilot's head (padded, as in the photo)
  const hoop = tube(arch(0.72, 0.37, 1.13, 0.03), 0.03);
  hoop.material = new THREE.MeshStandardMaterial({ color: 0x3a3a38, roughness: 0.9 });
  root.add(hoop);

  // Pilot (seen from outside only).
  const pilot = new THREE.Group();
  const leather = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.85 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), leather);
  head.scale.set(1, 1.1, 1.1); head.position.set(0, 0.98, 0.42);
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.28, 4, 10), new THREE.MeshStandardMaterial({ color: 0x5a4a32, roughness: 0.9 }));
  shoulders.rotation.z = Math.PI / 2; shoulders.position.set(0, 0.7, 0.5);
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.04), new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.1, metalness: 0.6 }));
  goggles.position.set(0, 1.03, 0.31);
  pilot.add(head, shoulders, goggles);
  root.add(pilot);

  // --- wings ----------------------------------------------------------------------------
  const secs = (x0, x1, n) => {
    const out = [];
    const xs = WING.map((w) => w.x).filter((x) => x > x0 + 1e-3 && x < x1 - 1e-3);
    const all = [x0, ...xs, x1].sort((a, b) => a - b);
    // add intermediate stations for smooth shading
    const res = [];
    for (let i = 0; i < all.length - 1; i++) {
      const k = Math.max(1, Math.round(((all[i + 1] - all[i]) / (x1 - x0)) * n));
      for (let j = 0; j < k; j++) res.push(all[i] + ((all[i + 1] - all[i]) * j) / k);
    }
    res.push(x1);
    for (const x of res) out.push(wingSection(x));
    return out;
  };
  const AIL0 = 3.35, AIL1 = 5.22, FLAP0 = 0.42, FLAP1 = 3.33, HINGE = 0.76;
  const wingPieces = [
    wingPanel(secs(0.35, FLAP0, 1), {}),
    wingPanel(secs(FLAP0, AIL0, 6), { c1: HINGE }),
    wingPanel(secs(AIL0 - 0.02, AIL1, 5), { c1: HINGE }),
    wingPanel(secs(AIL1, 5.64, 4), {}),
  ];
  const right = new THREE.Group(), left = new THREE.Group();
  for (const g of wingPieces) {
    spanUV(g, 0.35, 5.64);
    right.add(new THREE.Mesh(g, wingMat));
    left.add(new THREE.Mesh(mirrorX(g), wingMat));
  }
  root.add(right, left);
  // Control surfaces on hinges.
  const hingeAt = (x) => {
    const s = wingSection(x);
    return new THREE.Vector3(x, s.le.y, s.le.z + s.chord * HINGE);
  };
  const ailG = wingPanel(secs(AIL0, AIL1 - 0.02, 4), { c0: HINGE });
  spanUV(ailG, 0.35, 5.64);
  const flapG = wingPanel(secs(FLAP0 + 0.02, FLAP1, 4), { c0: HINGE });
  spanUV(flapG, 0.35, 5.64);
  const hingeAxis = (x0, x1) => hingeAt(x1).sub(hingeAt(x0)).normalize();
  const mk = (g, x0, x1, mirror) => {
    const p = hingeAt(x0);
    if (mirror) p.x = -p.x;
    const grp = pivoted(mirror ? mirrorX(g) : g, wingMat, p);
    const ax = hingeAxis(x0, x1);
    if (mirror) ax.x = -ax.x;
    grp.userData.axis = ax;
    return grp;
  };
  const ailR = mk(ailG, AIL0, AIL1, false), ailL = mk(ailG, AIL0, AIL1, true);
  const flapR = mk(flapG, FLAP0, FLAP1, false), flapL = mk(flapG, FLAP0, FLAP1, true);
  root.add(ailR, ailL, flapR, flapL);

  // Gun ports.
  const portG = new THREE.CylinderGeometry(0.025, 0.025, 0.12, 8);
  portG.rotateX(Math.PI / 2);
  const muzzles = [];
  for (const side of [1, -1]) {
    for (const x of GUN_X) {
      const s = wingSection(x);
      const p = new THREE.Vector3(side * x, s.le.y + 0.01, s.le.z - 0.02);
      const port = new THREE.Mesh(portG, black);
      port.position.copy(p);
      root.add(port);
      muzzles.push(p.clone().add(new THREE.Vector3(0, 0, -0.08)));
    }
  }
  // Landing lights and the pitot mast under the right wing.
  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), steel);
  pitot.rotation.x = Math.PI / 2; pitot.position.set(4.2, WING_Y + 3.85 * DIHEDRAL - 0.12, -0.85);
  root.add(pitot);

  // --- tail -----------------------------------------------------------------------------
  const tsecs = (x0, x1, n) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const s = interp(HSTAB, 'x', x);
      out.push({ le: new THREE.Vector3(x, STAB_Y, s.le), chord: s.chord, tk: s.tk });
    }
    return out;
  };
  const EL = 0.6;
  const stabR = [wingPanel(tsecs(0.15, 0.32, 1), { cm: 0 }), wingPanel(tsecs(0.32, 1.88, 5), { c1: EL, cm: 0 }), wingPanel(tsecs(1.88, 2.08, 3), { cm: 0 })];
  for (const g of stabR) {
    spanUV(g, 0, 2.1);
    root.add(new THREE.Mesh(g, tailMat), new THREE.Mesh(mirrorX(g), tailMat));
  }
  const elG = wingPanel(tsecs(0.32, 1.88, 4), { c0: EL, cm: 0 });
  spanUV(elG, 0, 2.1);
  const elHinge = (x) => { const s = interp(HSTAB, 'x', x); return new THREE.Vector3(x, STAB_Y, s.le + s.chord * EL); };
  const mkEl = (mirror) => {
    const p = elHinge(0.32); if (mirror) p.x = -p.x;
    const grp = pivoted(mirror ? mirrorX(elG) : elG, tailMat, p);
    const ax = elHinge(1.88).sub(elHinge(0.32)).normalize(); if (mirror) ax.x = -ax.x;
    grp.userData.axis = ax;
    return grp;
  };
  const elevR = mkEl(false), elevL = mkEl(true);
  root.add(elevR, elevL);

  const fsecs = (y0, y1, n) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const y = y0 + ((y1 - y0) * i) / n;
      const s = interp(FIN, 'y', y);
      out.push({ le: new THREE.Vector3(0, y, s.le), chord: s.chord, tk: s.tk, up: new THREE.Vector3(1, 0, 0) });
    }
    return out;
  };
  const RUD = 0.58;
  const rudMat = L.rudder ? new THREE.MeshStandardMaterial({ color: L.rudder, roughness: 0.55, metalness: 0.1, envMap }) : finMat;
  let finMesh = null;
  for (const g of [wingPanel(fsecs(0.3, 1.9, 5), { c1: RUD, cm: 0, flip: true }), wingPanel(fsecs(1.9, 1.97, 2), { cm: 0, flip: true })]) {
    spanUV(g, 0.3, 1.97, 'y');
    const fm = new THREE.Mesh(g, finMat);
    finMesh = finMesh || fm;
    root.add(fm);
  }
  const rudG = wingPanel(fsecs(0.3, 1.9, 5), { c0: RUD, cm: 0, flip: true });
  spanUV(rudG, 0.3, 1.97, 'y');
  const rh0 = (() => { const s = interp(FIN, 'y', 0.3); return new THREE.Vector3(0, 0.3, s.le + s.chord * RUD); })();
  const rh1 = (() => { const s = interp(FIN, 'y', 1.9); return new THREE.Vector3(0, 1.9, s.le + s.chord * RUD); })();
  const rudder = pivoted(rudG, rudMat, rh0);
  rudder.userData.axis = rh1.clone().sub(rh0).normalize();
  root.add(rudder);

  // --- propeller ------------------------------------------------------------------------
  const prop = new THREE.Group();
  prop.position.set(0, 0, -4.45);
  const spinPts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    spinPts.push(new THREE.Vector2(Math.max(0.001, 0.41 * Math.pow(t, 0.62)), -0.72 * (1 - t)));
  }
  const spinG = new THREE.LatheGeometry(spinPts, 24);
  spinG.rotateX(Math.PI / 2);
  const spinner = new THREE.Mesh(spinG, spinMat);
  prop.add(spinner);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.55, metalness: 0.2 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0xf2c21a, roughness: 0.5 });
  const blades = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const bg = bladeGeometry();
    const b = new THREE.Mesh(bg, bladeMat);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.035), tipMat);
    t.position.set(0, 1.63, 0);
    const holder = new THREE.Group();
    holder.add(b, t);
    holder.rotation.z = (i * Math.PI) / 2;
    blades.add(holder);
  }
  blades.position.z = -0.15;
  prop.add(blades);
  const discMat = new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.RingGeometry(0.4, 1.72, 40), discMat);
  disc.position.z = -0.15;
  prop.add(disc);
  root.add(prop);

  // --- landing gear ---------------------------------------------------------------------
  const gearMain = [];
  for (const side of [1, -1]) {
    const pivot = new THREE.Group();
    const x = side * 1.68;
    const top = new THREE.Vector3(x, WING_Y + 1.33 * DIHEDRAL - 0.06, -1.05);
    pivot.position.copy(top);
    const legLen = 1.45;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, legLen, 8), steel);
    leg.position.set(0, -legLen / 2, -0.12);
    leg.rotation.x = 0.17;
    const oleo = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.6, 8), steel);
    oleo.position.set(0, -0.35, -0.05);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.2, 20), tire);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.07, -legLen + 0.06, -0.34);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 14), new THREE.MeshStandardMaterial({ color: L.metal ? 0xb0b4b8 : 0x4d5233, roughness: 0.4, metalness: 0.6, envMap }));
    hub.rotation.z = Math.PI / 2; hub.position.copy(wheel.position);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.9, 0.42), wingMat);
    door.position.set(side * 0.16, -0.55, -0.15);
    pivot.add(leg, oleo, wheel, hub, door);
    pivot.userData.side = side;
    root.add(pivot);
    gearMain.push(pivot);
  }
  const tailGear = new THREE.Group();
  tailGear.position.set(0, -0.4, 4.05);
  const tleg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.45, 6), steel);
  tleg.position.set(0, -0.22, 0.08); tleg.rotation.x = -0.3;
  const twheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 14), tire);
  twheel.rotation.z = Math.PI / 2; twheel.position.set(0, -0.56, 0.17);
  tailGear.add(tleg, twheel);
  root.add(tailGear);

  // --- decals ---------------------------------------------------------------------------
  const decal = (mesh, pos, rot, size, tex, mirror = false) => {
    const g = new DecalGeometry(mesh, pos, new THREE.Euler(...rot), size);
    if (mirror) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
    const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.55, metalness: 0.05, envMap });
    const d = new THREE.Mesh(g, m);
    d.renderOrder = 2;
    root.add(d);
    return d;
  };
  fuselage.updateMatrixWorld(true);
  for (const m of [...right.children, ...left.children]) m.updateMatrixWorld(true);
  const insig = decalTexture(L.insignia, L, L.insignia === 'usaaf' ? { w: 512, h: 256 } : {});
  const insigSize = L.insignia === 'usaaf' ? [1.9, 0.95] : [1.05, 1.05];
  // fuselage sides
  for (const side of [1, -1]) {
    const z = L.insignia === 'usaaf' ? 1.95 : 1.6;
    decal(fuselage, new THREE.Vector3(side * 0.5, 0.0, z), [0, side * Math.PI / 2, 0], new THREE.Vector3(insigSize[0], insigSize[1], 0.8), insig);
    // codes: forward and aft of the insignia (the order flips side to side, as painted)
    if (L.code[0]) {
      const [fwd, aft] = L.code;
      const zA = L.insignia === 'usaaf' ? 0.65 : 2.75;
      if (fwd) decal(fuselage, new THREE.Vector3(side * 0.5, 0, zA), [0, side * Math.PI / 2, 0], new THREE.Vector3(0.36 * fwd.length + 0.2, 0.62, 0.8), decalTexture('text', L, { text: fwd, w: 128 * fwd.length + 64, h: 220 }));
      if (aft && L.insignia === 'usaaf') decal(fuselage, new THREE.Vector3(side * 0.42, 0, 3.15), [0, side * Math.PI / 2, 0], new THREE.Vector3(0.36 * aft.length + 0.2, 0.55, 0.8), decalTexture('text', L, { text: aft, w: 128 * aft.length + 64, h: 220 }));
    }
  }
  // wings: US practice is upper left and lower right; the Swedes put one on each, both sides
  const wingDecal = (mesh, x, up) => {
    const s = wingSection(Math.abs(x));
    // a shallow projector centred on the one surface, so it doesn't print through the wing
    const half = s.tk * s.chord * 0.45;
    const y = s.le.y + (up ? half : -half);
    decal(mesh, new THREE.Vector3(x, y, s.le.z + s.chord * 0.42), [up ? -Math.PI / 2 : Math.PI / 2, 0, 0], new THREE.Vector3(insigSize[0] * 0.95, insigSize[1] * 0.95, half * 1.2), insig);
  };
  // (projected onto the whole wing at once, across the joints between its panels and the ailerons)
  const whole = (grp, extra) => new THREE.Mesh(mergeGeometries([...grp.children.map((m) => m.geometry), ...extra]), wingMat);
  const wR = whole(right, [ailG, flapG]), wL = whole(left, [mirrorX(ailG), mirrorX(flapG)]);
  if (L.insignia === 'usaaf') { wingDecal(wL, -3.7, true); wingDecal(wR, 3.7, false); }
  else { for (const [m, x] of [[wL, -3.9], [wR, 3.9]]) { wingDecal(m, x, true); wingDecal(m, x, false); } }
  wR.geometry.dispose(); wL.geometry.dispose();
  // serial on the fin, both sides; the Swedish tail letter
  finMesh.updateMatrixWorld(true);
  for (const side of [1, -1]) {
    decal(finMesh, new THREE.Vector3(side * 0.07, 0.62, 4.15), [0, side * Math.PI / 2, 0], new THREE.Vector3(0.95, 0.22, 0.09), decalTexture('text', L, { text: L.serial, w: 512, h: 128 }));
    if (L.tailLetter) decal(finMesh, new THREE.Vector3(side * 0.05, 1.2, 4.4), [0, side * Math.PI / 2, 0], new THREE.Vector3(0.55, 0.55, 0.07), decalTexture('text', L, { text: L.tailLetter, w: 192, h: 192 }));
  }

  // --- cockpit --------------------------------------------------------------------------
  let pit = null;
  if (cockpit) {
    pit = buildCockpit({ envMap });
    root.add(pit.group);
  }

  root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });

  const eye = new THREE.Vector3(0, 1.02, 0.42);
  let propAngle = 0;
  const _q = new THREE.Quaternion();
  const turn = (grp, angle) => grp.quaternion.setFromAxisAngle(grp.userData.axis, angle);

  return {
    root, muzzles, eye, pilot, canopy, cockpit: pit, prop,
    /** Pose the moving parts from the flight state and the controls. */
    update(state, ctl, dt) {
      const rpm = state.rpm || 0;
      const propRps = (rpm * 0.479) / 60;
      propAngle += propRps * Math.PI * 2 * dt;
      blades.rotation.z = -propAngle;
      // Above a few revolutions a second the blades smear into a disc.
      const blur = Math.min(1, Math.max(0, (propRps - 4) / 10));
      discMat.opacity = blur * 0.22;
      bladeMat.transparent = blur > 0.05;
      bladeMat.opacity = 1 - blur * 0.85;
      tipMat.transparent = bladeMat.transparent; tipMat.opacity = bladeMat.opacity;
      // control surfaces (deflections in radians)
      const p = ctl ? ctl.pitch : 0, r = ctl ? ctl.roll : 0, y = ctl ? ctl.yaw : 0;
      turn(ailR, r * 0.3); turn(ailL, r * 0.3);
      turn(elevR, -p * 0.4); turn(elevL, p * 0.4);
      turn(rudder, -y * 0.45);
      turn(flapR, state.flaps * 0.85); turn(flapL, -state.flaps * 0.85);
      // gear: the mains fold inward, the tail wheel swings back up into the fuselage
      const g = state.gear;
      for (const m of gearMain) {
        m.rotation.z = m.userData.side * (1 - g) * 1.55;
        m.visible = g > 0.02;
      }
      tailGear.rotation.x = (1 - g) * 1.6;
      tailGear.visible = g > 0.05;
      if (pit) pit.update(state, ctl, dt);
      return _q;
    },
    setCockpitView(on) {
      pilot.visible = !on;
      if (pit) pit.group.visible = true;
    },
    dispose() {
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          for (const m of [].concat(o.material)) {
            for (const k of ['map', 'roughnessMap', 'metalnessMap']) if (m[k] && m[k] !== envMap) m[k].dispose();
            m.dispose();
          }
        }
      });
    },
  };
}

/** Remove the triangles whose centroid passes test (an opening in a skin). */
function cutOpening(g, test) {
  const idx = g.index.array, pos = g.attributes.position;
  const keep = [];
  const c = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    c.set(0, 0, 0);
    for (let k = 0; k < 3; k++) c.x += pos.getX(idx[i + k]) / 3, c.y += pos.getY(idx[i + k]) / 3, c.z += pos.getZ(idx[i + k]) / 3;
    if (!test(c)) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  g.setIndex(keep);
  return g;
}

/** Loft open profiles (no wrap-around) into a strip. */
function loftOpen(rows) {
  const n = rows[0].length, m = rows.length;
  const pos = [], idx = [];
  for (const r of rows) for (const p of r) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < m - 1; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Re-map a panel's v to its span position (so the wing texture lines up across pieces). */
function spanUV(g, s0, s1, axis = 'x') {
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const s = axis === 'x' ? Math.abs(pos.getX(i)) : pos.getY(i);
    uv.setY(i, (s - s0) / (s1 - s0));
  }
  uv.needsUpdate = true;
}

/** One propeller blade along +y: a paddle (the Hamilton Standard's wide chord), twisted. */
function bladeGeometry() {
  const rings = [];
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const r = 0.3 + (1.4 * i) / N;
    const t = i / N;
    const chord = 0.15 + 0.16 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.85) - (t > 0.92 ? (t - 0.92) * 1.6 : 0);
    const twist = 1.0 - t * 0.7; // coarse at the root, fine at the tip
    const thick = 0.05 * (1 - t * 0.7);
    const ringPts = [];
    for (let j = 0; j < 10; j++) {
      const a = (j / 10) * Math.PI * 2;
      const cx = Math.cos(a) * chord * 0.5, cz = Math.sin(a) * thick * 0.5;
      ringPts.push(new THREE.Vector3(cx * Math.cos(twist) - cz * Math.sin(twist), r, cx * Math.sin(twist) + cz * Math.cos(twist)));
    }
    rings.push(ringPts);
  }
  return loft(rings);
}
