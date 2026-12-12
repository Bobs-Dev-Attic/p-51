// Effects: low-poly smoke and fire (faceted puffs whose colour runs through a gradient as they
// age and that are shaded light on top and dark below), glowing flashes and sparks, and wrecks
// that break apart into real pieces of the aircraft (wings, tail, engine, propeller) which
// tumble, burn, smoke, bounce and come to rest. Everything is pooled.
import * as THREE from 'three';
import { surfaceAt } from './terrain.js';
import { SKY } from './world.js';

// --- glows: flashes and sparks, as additive point sprites --------------------------------------

function glowTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

class GlowPool {
  constructor(n) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', this.pos, 3], ['color', this.col, 3], ['size', this.size, 1], ['alpha', this.alpha, 1]]) g.setAttribute(k, new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: glowTex() }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; uniform float scale;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = min(512.0, size * scale / max(0.5, -mv.z)); vA = alpha; vC = color; }`,
      fragmentShader: `uniform sampler2D map; varying float vA; varying vec3 vC;
        void main(){ float a = texture2D(map, gl_PointCoord).a * vA; if (a < 0.003) discard; gl_FragColor = vec4(vC * a, 1.0); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.geom = g;
  }
  spawn(p, v, size, life, r, g, b) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const k = i * 3;
    this.pos[k] = p.x; this.pos[k + 1] = p.y; this.pos[k + 2] = p.z;
    this.vel[k] = v ? v.x : 0; this.vel[k + 1] = v ? v.y : 0; this.vel[k + 2] = v ? v.z : 0;
    this.col[k] = r; this.col[k + 1] = g; this.col[k + 2] = b;
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.alpha[i] = 1;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      this.vel[k + 1] -= 9.81 * dt * 0.5;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.alpha[i] = Math.max(0, this.life[i] / this.max[i]);
    }
    for (const n of ['position', 'color', 'size', 'alpha']) this.geom.attributes[n].needsUpdate = true;
  }
}

// --- puffs: faceted smoke and fire ----------------------------------------------------------

// Colour ramps over a puff's life, t from 0 (born) to 1 (gone): [t, r, g, b].
const RAMPS = {
  fire: [[0, 1, 0.97, 0.75], [0.12, 1, 0.78, 0.25], [0.35, 1, 0.42, 0.08], [0.6, 0.62, 0.14, 0.05], [0.8, 0.2, 0.17, 0.16], [1, 0.12, 0.11, 0.11]],
  smoke: [[0, 0.3, 0.3, 0.3], [1, 0.62, 0.62, 0.64]], // scaled by the puff's shade
  dust: [[0, 0.52, 0.44, 0.32], [1, 0.7, 0.64, 0.54]],
  water: [[0, 0.96, 0.98, 1], [1, 0.8, 0.86, 0.9]],
  // a flash: white-hot, through yellow to orange, gone in a blink
  flash: [[0, 1, 1, 0.9], [0.4, 1, 0.85, 0.4], [1, 1, 0.45, 0.1]],
};
const RAMP_IDS = Object.keys(RAMPS);

function rampAt(ramp, t, shade, out) {
  let a = ramp[0], b = ramp[ramp.length - 1];
  for (let i = 1; i < ramp.length; i++) if (t <= ramp[i][0]) { a = ramp[i - 1]; b = ramp[i]; break; }
  const k = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0;
  out[0] = (a[1] + (b[1] - a[1]) * k) * shade;
  out[1] = (a[2] + (b[2] - a[2]) * k) * shade;
  out[2] = (a[3] + (b[3] - a[3]) * k) * shade;
  return out;
}

class PuffPool {
  constructor(n) {
    this.n = n;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.size = new Float32Array(n);
    this.grow = new Float32Array(n);
    this.shade = new Float32Array(n);
    this.ramp = new Uint8Array(n);
    this.buoy = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.glow = new Float32Array(n); // how much a puff lights itself (fire)
    this.rot = new Float32Array(n * 4); // a fixed random orientation per puff
    this.spin = new Float32Array(n);
    this.next = 0;
    // A faceted puff (80 faces), flat-shaded: non-indexed, so every face has its own normal.
    const geo = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
    geo.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(geo, this.material(), n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.colors = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.glowA = new THREE.InstancedBufferAttribute(this.glow, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aColor', this.colors);
    geo.setAttribute('aGlow', this.glowA);
    this.mesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, zero);
    this.active = 0;
  }
  material() {
    return new THREE.ShaderMaterial({
      uniforms: { sunDir: { value: SKY.sunDir }, fogColor: { value: SKY.fog }, fogNear: { value: 3500 }, fogFar: { value: 26000 } },
      vertexShader: `attribute vec3 aColor; attribute float aGlow;
        varying vec3 vC; varying vec3 vN; varying float vG; varying float vDepth; varying float vH; varying float vR;
        void main(){
          vR = length(instanceMatrix[0].xyz); // the puff's radius
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vC = aColor; vG = aGlow; vH = position.y;
          vec4 mv = viewMatrix * wp; vDepth = -mv.z;
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 sunDir, fogColor; uniform float fogNear, fogFar;
        varying vec3 vC; varying vec3 vN; varying float vG; varying float vDepth; varying float vH; varying float vR;
        void main(){
          // dissolve (screen-door dither) only when the camera is in or right against a puff, so
          // flying through smoke doesn't blank the view; smaller puffs further off stay solid
          float near = smoothstep(vR * 0.6, vR * 2.5 + 0.5, vDepth);
          float h = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
          if (near < 1.0 && h > near) discard;
          vec3 n = normalize(vN);
          // a gradient over each puff: light on top, darker underneath, brighter facing the sun
          float sky = 0.55 + 0.45 * n.y;
          float sun = max(dot(n, sunDir), 0.0);
          vec3 lit = vC * (0.45 + 0.4 * sky + 0.45 * sun);
          // fire glows from its own heart: hotter (whiter) low in the puff
          vec3 hot = vC * (1.25 + 0.35 * (1.0 - vH)) + vec3(0.18, 0.1, 0.0) * (1.0 - vH);
          vec3 c = mix(lit, hot, vG);
          float f = smoothstep(fogNear, fogFar, vDepth);
          gl_FragColor = vec4(mix(c, fogColor, f * (1.0 - 0.6 * vG)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
  }
  spawn(p, v, size, grow, life, ramp, shade = 1, buoy = 1.5, drag = 0.6) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const k = i * 3;
    this.p[k] = p.x; this.p[k + 1] = p.y; this.p[k + 2] = p.z;
    this.v[k] = v ? v.x : 0; this.v[k + 1] = v ? v.y : 0; this.v[k + 2] = v ? v.z : 0;
    // sizes are diameters, as the old sprites' were; solid puffs read bigger, so they're kept small
    this.size[i] = size * 0.3; this.grow[i] = grow * 0.2;
    this.life[i] = life; this.max[i] = life;
    this.ramp[i] = RAMP_IDS.indexOf(ramp);
    this.shade[i] = shade;
    this.buoy[i] = buoy; this.drag[i] = drag;
    _q.setFromEuler(_e.set(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
    this.rot[i * 4] = _q.x; this.rot[i * 4 + 1] = _q.y; this.rot[i * 4 + 2] = _q.z; this.rot[i * 4 + 3] = _q.w;
    this.spin[i] = (Math.random() - 0.5) * 1.5;
  }
  update(dt) {
    const col = this.colors.array;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (this.max[i] > 0) { this.max[i] = 0; this.mesh.setMatrixAt(i, _zero); any = true; }
        continue;
      }
      any = true;
      this.life[i] -= dt;
      const k = i * 3;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.v[k] *= d; this.v[k + 1] = this.v[k + 1] * d + this.buoy[i] * dt; this.v[k + 2] *= d;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const t = 1 - Math.max(0, this.life[i]) / this.max[i];
      // swell fast, then shrink away to nothing (no fading: the puffs are solid)
      const s = this.size[i] * Math.min(1, t * 8 + 0.35) * (t > 0.7 ? Math.max(0, 1 - (t - 0.7) / 0.3) : 1);
      const ramp = RAMPS[RAMP_IDS[this.ramp[i]]];
      rampAt(ramp, t, this.shade[i], _c);
      col[k] = _c[0]; col[k + 1] = _c[1]; col[k + 2] = _c[2];
      const rid = RAMP_IDS[this.ramp[i]];
      this.glow[i] = rid === 'flash' ? 1 : rid === 'fire' ? Math.max(0, 1 - t * 1.8) : 0;
      _q.set(this.rot[i * 4], this.rot[i * 4 + 1], this.rot[i * 4 + 2], this.rot[i * 4 + 3]);
      _q2.setFromAxisAngle(_up, this.spin[i] * t * this.max[i]);
      _q.premultiply(_q2);
      _p.set(this.p[k], this.p[k + 1], this.p[k + 2]);
      _s.set(s, s * 0.85, s);
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    if (any) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.colors.needsUpdate = true;
      this.glowA.needsUpdate = true;
    }
  }
}

const _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
const _c = [0, 0, 0];

// --- wreckage -----------------------------------------------------------------------------

/**
 * Split an aircraft's meshes into pieces by where each triangle sits (in the aircraft's own
 * axes). classify(centre) returns a piece name. Returns [{ name, group, centre }], each group
 * holding cloned bits of geometry re-centred on the piece's middle.
 */
function splitModel(root, classify) {
  const pieces = new Map();
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const local = new THREE.Matrix4();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ctr = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !visibleUp(o, root)) return;
    local.multiplyMatrices(inv, o.matrixWorld);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
    const buckets = new Map();
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i).applyMatrix4(local);
      b.fromBufferAttribute(pos, i + 1).applyMatrix4(local);
      c.fromBufferAttribute(pos, i + 2).applyMatrix4(local);
      ctr.copy(a).add(b).add(c).divideScalar(3);
      const name = classify(ctr);
      if (!buckets.has(name)) buckets.set(name, { p: [], n: [], u: [] });
      const bk = buckets.get(name);
      bk.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      if (nrm) {
        const nm = new THREE.Matrix3().getNormalMatrix(local);
        for (let j = 0; j < 3; j++) { _v.fromBufferAttribute(nrm, i + j).applyMatrix3(nm).normalize(); bk.n.push(_v.x, _v.y, _v.z); }
      }
      if (uv) for (let j = 0; j < 3; j++) bk.u.push(uv.getX(i + j), uv.getY(i + j));
    }
    for (const [name, bk] of buckets) {
      if (!pieces.has(name)) pieces.set(name, []);
      const ng = new THREE.BufferGeometry();
      ng.setAttribute('position', new THREE.Float32BufferAttribute(bk.p, 3));
      if (bk.n.length) ng.setAttribute('normal', new THREE.Float32BufferAttribute(bk.n, 3));
      else ng.computeVertexNormals();
      if (bk.u.length) ng.setAttribute('uv', new THREE.Float32BufferAttribute(bk.u, 2));
      const m = new THREE.Mesh(ng, o.material);
      m.renderOrder = o.renderOrder;
      pieces.get(name).push(m);
    }
    if (g !== o.geometry) g.dispose();
  });
  const out = [];
  for (const [name, meshes] of pieces) {
    const box = new THREE.Box3();
    for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const group = new THREE.Group();
    for (const m of meshes) { m.geometry.translate(-centre.x, -centre.y, -centre.z); group.add(m); }
    out.push({ name, group, centre, radius: Math.max(0.3, size.length() * 0.35) });
  }
  return out;
}

function visibleUp(o, root) {
  for (let p = o; p && p !== root.parent; p = p.parent) if (!p.visible) return false;
  return true;
}

/** How a fighter comes apart: outer and inner wings, the tail, the engine and the cockpit. */
export function fighterPieces(span = 5.6, tailZ = 2.7, noseZ = -1.9, propZ = -4.3) {
  return (c) => {
    const ax = Math.abs(c.x);
    if (c.z < propZ) return 'prop';
    if (c.z > tailZ && ax < 2.4) return 'tail';
    if (ax > span * 0.55) return c.x > 0 ? 'wingRo' : 'wingLo';
    if (ax > 1.0) return c.x > 0 ? 'wingRi' : 'wingLi';
    if (c.z < noseZ) return 'nose';
    return 'body';
  };
}

/** A bomber: outer wings, engines and inner wings, the nose, the tail, the fuselage. */
export function bomberPieces() {
  return (c) => {
    const ax = Math.abs(c.x);
    if (c.z > 5.5 && ax < 5) return 'tail';
    if (ax > 6.5) return c.x > 0 ? 'wingRo' : 'wingLo';
    if (ax > 1.2) return c.x > 0 ? 'wingRi' : 'wingLi';
    if (c.z < -5) return 'nose';
    return 'body';
  };
}

export class Effects {
  constructor(scene, quality = 'medium') {
    this.scene = scene;
    const k = quality === 'low' ? 0.5 : quality === 'high' ? 1.4 : 1;
    this.puffs = new PuffPool(Math.round(2200 * k));
    this.glows = new GlowPool(Math.round(900 * k));
    scene.add(this.puffs.mesh, this.glows.points);
    // fragments: torn panels and bits of structure, bright aluminium or dark, flung out by
    // explosions and crashes; they bounce, settle and stay a while
    this.chunks = [];
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0xa9afb4, roughness: 0.35, metalness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x3a3a36, roughness: 0.7, metalness: 0.3 }),
      new THREE.MeshStandardMaterial({ color: 0x55593f, roughness: 0.7, metalness: 0.2 }),
    ];
    const geos = [new THREE.BoxGeometry(0.9, 0.06, 0.55), new THREE.BoxGeometry(0.35, 0.3, 1.1), new THREE.TetrahedronGeometry(0.45), new THREE.BoxGeometry(1.4, 0.05, 0.3)];
    const N = Math.round(160 * k);
    for (let i = 0; i < N; i++) {
      const m = new THREE.Mesh(geos[i % geos.length], mats[i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2]);
      m.visible = false;
      scene.add(m);
      this.chunks.push({ mesh: m, v: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, smoke: 0, rest: false });
    }
    /** Called with (point, kind, size) when something burns or blasts the ground: 'scorch'. */
    this.onScar = null;
    this.ci = 0;
    this.wreck = []; // pieces of broken-up aircraft
  }
  setScale(px) { this.glows.points.material.uniforms.scale.value = px; }

  smoke(p, v, size = 3, life = 4, dark = 0.3, _alpha) {
    // dark (0..1) is the soot: 0.1 is black oily smoke, 0.45 grey
    const shade = 0.25 + dark * 1.6 + Math.random() * 0.08;
    this.puffs.spawn(p, v, size, size * 0.9, life * (0.7 + Math.random() * 0.6), 'smoke', shade, 1.5, 0.6);
  }
  /** drag: how fast a flame loses its speed (low for flames streaming off a moving aircraft). */
  fire(p, v, size = 2.5, life = 0.5, drag = 1.2) {
    _v.set((Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2);
    if (v) _v.add(v);
    this.puffs.spawn(p, _v, size, size * 1.4, life * (0.8 + Math.random() * 0.8) + 0.25, 'fire', 1, 4, drag);
  }
  /** A flash: a solid burst of white-hot polygon, gone in a blink. */
  flash(p, size = 3, life = 0.06) {
    this.puffs.spawn(p, null, size * 0.9, size * 2, life * 1.6 + 0.04, 'flash', 1, 0, 0);
  }
  spark(p, n = 4) {
    for (let i = 0; i < n; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(30);
      this.glows.spawn(p, _v, 0.5, 0.25 + Math.random() * 0.2, 1, 0.8, 0.4);
    }
  }
  /** A round hitting the ground or the sea. */
  impact(p) {
    const water = surfaceAt(p.x, p.z) <= 0.01 && p.y < 1;
    _v.set((Math.random() - 0.5) * 2, water ? 8 + Math.random() * 5 : 3 + Math.random() * 3, (Math.random() - 0.5) * 2);
    this.puffs.spawn(p, _v, water ? 0.9 : 1.2, 1.6, water ? 0.8 : 1.2, water ? 'water' : 'dust', 1, water ? -12 : -1, 1);
    if (!water && Math.random() < 0.3) this.spark(p, 2);
  }
  explosion(p, size = 1, vel = null) {
    // the fireball: hot puffs flung out, then a column of black smoke
    for (let i = 0; i < 12 * size + 6; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar((6 + Math.random() * 16) * size);
      if (vel) _v.addScaledVector(vel, 0.35);
      this.puffs.spawn(p, _v, (3 + Math.random() * 4) * size, 5 * size, 0.8 + Math.random() * 0.9, 'fire', 1, 3, 2.2);
    }
    this.flash(p, 26 * size, 0.14);
    for (let i = 0; i < 9 * size + 4; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).normalize().multiplyScalar((4 + Math.random() * 9) * size);
      if (vel) _v.addScaledVector(vel, 0.25);
      this.puffs.spawn(p, _v, (5 + Math.random() * 5) * size, 4 * size, 3 + Math.random() * 4, 'smoke', 0.35 + Math.random() * 0.15, 2, 1.2);
    }
    for (let i = 0; i < 10; i++) this.spark(p, 1);
    this.throwChunks(p, Math.round(4 * size), vel);
  }
  throwChunks(p, n, vel) {
    for (let i = 0; i < n; i++) {
      const d = this.chunks[this.ci];
      this.ci = (this.ci + 1) % this.chunks.length;
      d.mesh.position.copy(p);
      d.v.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(15 + Math.random() * 30);
      if (vel) d.v.addScaledVector(vel, 0.6);
      d.spin.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
      d.life = 40 + Math.random() * 20; d.smoke = Math.random() < 0.5 ? 2 + Math.random() * 5 : 0; d.rest = false;
      d.mesh.visible = true;
      d.mesh.scale.setScalar(0.5 + Math.random() * 1.1);
    }
  }
  /** Heavy flak: a black burst with a flash at its heart; size scales it (0.7 to 1.5). */
  flak(p, size = 1) {
    this.flash(p, 9 * size, 0.09);
    this.puffs.spawn(p, null, 3 * size, 4 * size, 0.35, 'fire', 1, 0, 2);
    for (let i = 0; i < 4 + 4 * size; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(12 * size);
      this.puffs.spawn(p, _v, (5 + Math.random() * 3) * size, 2.5 * size, 5 + Math.random() * 3, 'smoke', 0.22 + Math.random() * 0.1, 0.2, 1.5);
    }
    // a few hot fragments streaking out
    for (let i = 0; i < 6; i++) { _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(60); this.glows.spawn(p, _v, 0.6, 0.3, 1, 0.7, 0.3); }
  }
  /** Light flak: a small grey puff where a 20 mm round's fuse runs out. */
  flakLight(p) {
    this.flash(p, 2.5, 0.05);
    this.puffs.spawn(p, null, 2.2, 1.5, 2.5 + Math.random() * 1.5, 'smoke', 0.55 + Math.random() * 0.15, 0.1, 2);
  }
  /** A splash or a fireball where a wreck hits. */
  groundBlast(p, size = 1.5) {
    const water = surfaceAt(p.x, p.z) <= 0.01;
    if (water) {
      for (let i = 0; i < 26; i++) {
        _v.set((Math.random() - 0.5) * 12, 18 + Math.random() * 28, (Math.random() - 0.5) * 12);
        this.puffs.spawn(p, _v, 3.5, 4, 2.2, 'water', 1, -14, 0.3);
      }
    } else this.explosion(p, size);
  }

  /**
   * Break an aircraft into tumbling, burning pieces. root: its model (hidden afterwards, left in
   * place); vel: its velocity; classify: how it comes apart (fighterPieces(), bomberPieces()).
   * extra: a group to fling as one more piece (the propeller).
   */
  breakApart(root, vel, classify, { violence = 1, burn = 0.7, life = 40 } = {}) {
    root.updateMatrixWorld(true);
    const parts = splitModel(root, classify);
    const q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    root.matrixWorld.decompose(pos, q, scl);
    // keep the number of pieces in the world bounded
    while (this.wreck.length > 50) this.removePiece(this.wreck[0]);
    for (const part of parts) {
      const g = part.group;
      g.position.copy(part.centre).applyQuaternion(q).add(pos);
      g.quaternion.copy(q);
      this.scene.add(g);
      // flung outwards from the middle, keeping most of the aircraft's speed
      const out = part.centre.clone().applyQuaternion(q).normalize();
      const v = vel.clone().multiplyScalar(0.55 + Math.random() * 0.35)
        .addScaledVector(out, (6 + Math.random() * 12) * violence)
        .add(new THREE.Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 8, (Math.random() - 0.5) * 6).multiplyScalar(violence));
      const w = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(6 * violence);
      const heavy = part.name === 'nose' || part.name === 'body';
      this.wreck.push({
        group: g, v, w, r: part.radius, life, rest: false, bounces: 0, scarred: false,
        burn: heavy || Math.random() < burn ? 6 + Math.random() * 14 : 0,
        smoke: 10 + Math.random() * 20, drag: heavy ? 0.05 : 0.35,
      });
    }
    // and a shower of fragments: panels, ribs, bits of engine
    this.throwChunks(pos, Math.round(22 * violence), vel.clone().multiplyScalar(0.7));
    root.visible = false;
  }
  removePiece(pc) {
    this.scene.remove(pc.group);
    pc.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.wreck.splice(this.wreck.indexOf(pc), 1);
  }
  clearWreckage() { while (this.wreck.length) this.removePiece(this.wreck[0]); }

  update(dt) {
    this.puffs.update(dt);
    this.glows.update(dt);
    for (const d of this.chunks) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { d.mesh.visible = false; continue; }
      if (d.smoke > 0) { d.smoke -= dt; if (Math.random() < dt * 12) this.smoke(d.mesh.position, null, 1, 1.8, 0.15); }
      if (d.rest) continue;
      d.v.y -= 9.81 * dt;
      d.v.multiplyScalar(1 - 0.35 * dt);
      d.mesh.position.addScaledVector(d.v, dt);
      d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt; d.mesh.rotation.z += d.spin.z * dt;
      const g = surfaceAt(d.mesh.position.x, d.mesh.position.z);
      if (d.mesh.position.y < g + 0.1) {
        if (g <= 0.01) { d.life = 0; d.mesh.visible = false; this.impact(_p.copy(d.mesh.position).setY(0.2)); continue; }
        d.mesh.position.y = g + 0.1;
        if (d.v.y < -5) this.impact(_p.copy(d.mesh.position).setY(g + 0.3));
        // bounce and skid, then lie flat
        d.v.y = -d.v.y * 0.3; d.v.x *= 0.5; d.v.z *= 0.5; d.spin.multiplyScalar(0.5);
        if (d.v.length() < 1.5) { d.rest = true; d.mesh.rotation.x = (Math.random() - 0.5) * 0.3; d.mesh.rotation.z = (Math.random() - 0.5) * 0.3; }
      }
    }
    for (let i = this.wreck.length - 1; i >= 0; i--) {
      const pc = this.wreck[i];
      pc.life -= dt;
      if (pc.life <= 0) { this.removePiece(pc); continue; }
      const g = pc.group;
      if (pc.burn > 0) {
        pc.burn -= dt;
        if (Math.random() < dt * 22) this.fire(g.position, pc.rest ? null : _v.copy(pc.v).multiplyScalar(0.1), 1.6 + pc.r * 0.5, 0.45);
      }
      if (pc.smoke > 0) {
        pc.smoke -= dt;
        if (Math.random() < dt * (pc.burn > 0 ? 16 : 7)) this.smoke(g.position, null, 1.4 + pc.r * 0.6, pc.rest ? 6 : 3.5, pc.burn > 0 ? 0.08 : 0.25);
      }
      if (pc.rest) continue;
      pc.v.y -= 9.81 * dt;
      pc.v.multiplyScalar(1 - pc.drag * dt);
      g.position.addScaledVector(pc.v, dt);
      const wl = pc.w.length();
      if (wl > 1e-4) { _q.setFromAxisAngle(_v.copy(pc.w).divideScalar(wl), wl * dt); g.quaternion.premultiply(_q); }
      const ground = surfaceAt(g.position.x, g.position.z);
      if (g.position.y - pc.r * 0.4 < ground) {
        const water = ground <= 0.01 && pc.v.y < 0;
        if (water) {
          // into the sea: a splash, and it sinks
          if (pc.bounces === 0) this.groundBlast(g.position, 0.6);
          pc.bounces++;
          pc.v.multiplyScalar(0.2); pc.v.y = -1.5; pc.w.multiplyScalar(0.3); pc.burn = 0;
          if (g.position.y < -6) this.removePiece(pc);
          continue;
        }
        g.position.y = ground + pc.r * 0.4;
        const hard = -pc.v.y;
        if (hard > 6) {
          // a hard hit: dirt and a burst of fire if it is burning, then a bounce
          for (let k = 0; k < 3; k++) this.impact(_p.copy(g.position).setY(ground + 0.5));
          if (pc.burn > 0 && pc.bounces === 0) this.explosion(g.position, 0.5);
          this.throwChunks(g.position, 2, pc.v);
          if (this.onScar) this.onScar(g.position, 'scorch', 2 + pc.r);
        }
        pc.bounces++;
        pc.v.y = hard * 0.32;
        pc.v.x *= 0.55; pc.v.z *= 0.55;
        pc.w.multiplyScalar(0.55);
        if (pc.v.length() < 2.5 || pc.bounces > 7) {
          pc.rest = true;
          if (this.onScar && pc.burn > 0) this.onScar(g.position, 'scorch', 3 + pc.r * 1.5);
          pc.v.set(0, 0, 0);
          // settle flat-ish on the ground
          _e.setFromQuaternion(g.quaternion, 'YXZ');
          g.quaternion.setFromEuler(_e.set(_e.x * 0.3, _e.y, _e.z * 0.3, 'YXZ'));
        }
      }
    }
  }
}
