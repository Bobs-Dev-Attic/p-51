// Particles: smoke, fire, flashes, sparks, dust and water spray, drawn as soft point sprites
// from two pools (one blended normally for smoke, one added for fire and light). Also falling
// debris. Everything is pooled: nothing is allocated while flying.
import * as THREE from 'three';
import { surfaceAt } from './terrain.js';
import { SKY } from './world.js';

function puffTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

class Pool {
  constructor(n, additive, tex) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.grow = new Float32Array(n);
    this.a0 = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.buoy = new Float32Array(n);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: tex }, scale: { value: 600 }, fogColor: { value: SKY.fog }, fogFar: { value: 26000 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; varying float vFog;
        uniform float scale, fogFar;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = min(512.0, size * scale / max(0.5, -mv.z)); vA = alpha; vC = color; vFog = clamp(-mv.z / fogFar, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogColor; varying float vA; varying vec3 vC; varying float vFog;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); float a = t.a * vA; if (a < 0.003) discard;
          ${additive ? 'gl_FragColor = vec4(vC * a * (1.0 - vFog), 1.0);' : 'gl_FragColor = vec4(mix(vC, fogColor, vFog * vFog), a);'} }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.geom = g;
  }
  spawn(p, v, size, grow, life, r, g, b, a, drag = 0.5, buoy = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const k = i * 3;
    this.pos[k] = p.x; this.pos[k + 1] = p.y; this.pos[k + 2] = p.z;
    this.vel[k] = v ? v.x : 0; this.vel[k + 1] = v ? v.y : 0; this.vel[k + 2] = v ? v.z : 0;
    this.col[k] = r; this.col[k + 1] = g; this.col[k + 2] = b;
    this.size[i] = size; this.grow[i] = grow; this.life[i] = life; this.max[i] = life; this.a0[i] = a; this.alpha[i] = a;
    this.drag[i] = drag; this.buoy[i] = buoy;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d + this.buoy[i] * dt; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.max[i];
      this.alpha[i] = this.a0[i] * Math.min(1, t * 2.5) * Math.min(1, (1 - t) * 12 + 0.2);
    }
    for (const n of ['position', 'color', 'size', 'alpha']) this.geom.attributes[n].needsUpdate = true;
  }
}

const _v = new THREE.Vector3(), _p = new THREE.Vector3();

export class Effects {
  constructor(scene, quality = 'medium') {
    const tex = puffTex();
    const k = quality === 'low' ? 0.5 : quality === 'high' ? 1.4 : 1;
    this.smokeP = new Pool(Math.round(2600 * k), false, tex);
    this.fireP = new Pool(Math.round(1600 * k), true, tex);
    scene.add(this.smokeP.points, this.fireP.points);
    this.debris = [];
    const dm = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.6, metalness: 0.5 });
    const dg = new THREE.BoxGeometry(0.8, 0.12, 0.5);
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(dg, dm);
      m.visible = false;
      scene.add(m);
      this.debris.push({ mesh: m, v: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, smoke: false });
    }
    this.di = 0;
    this.emitters = []; // trails that follow an object: { get: () => Vector3|null, kind, rate, acc }
  }
  setScale(px) { this.smokeP.points.material.uniforms.scale.value = px; this.fireP.points.material.uniforms.scale.value = px; }

  smoke(p, v, size = 3, life = 4, dark = 0.3, alpha = 0.6) {
    const c = dark + Math.random() * 0.06;
    this.smokeP.spawn(p, v, size, size * 0.9, life * (0.7 + Math.random() * 0.6), c, c, c * 1.02, alpha, 0.6, 1.5);
  }
  fire(p, v, size = 2.5, life = 0.5) {
    this.fireP.spawn(p, v, size, size * 1.5, life * (0.6 + Math.random() * 0.8), 1.0, 0.55 + Math.random() * 0.25, 0.18, 0.9, 1.2, 4);
  }
  flash(p, size = 3, life = 0.06) {
    this.fireP.spawn(p, null, size, 0, life, 1.0, 0.85, 0.5, 1, 0);
  }
  spark(p, n = 4) {
    for (let i = 0; i < n; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(30);
      this.fireP.spawn(p, _v, 0.5, 0, 0.25 + Math.random() * 0.2, 1, 0.8, 0.4, 1, 2);
    }
  }
  /** A round hitting the ground or the sea. */
  impact(p) {
    const water = surfaceAt(p.x, p.z) <= 0.01 && p.y < 1;
    if (water) {
      for (let i = 0; i < 2; i++) { _v.set((Math.random() - 0.5) * 2, 8 + Math.random() * 6, (Math.random() - 0.5) * 2); this.smokeP.spawn(p, _v, 1.2, 2.5, 0.9, 0.92, 0.95, 0.98, 0.7, 0.5, -12); }
    } else {
      _v.set((Math.random() - 0.5) * 2, 3 + Math.random() * 3, (Math.random() - 0.5) * 2);
      this.smokeP.spawn(p, _v, 1.5, 3, 1.4, 0.45, 0.38, 0.28, 0.6, 1, -1);
      if (Math.random() < 0.3) this.spark(p, 2);
    }
  }
  explosion(p, size = 1, vel = null) {
    for (let i = 0; i < 14 * size + 6; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar((10 + Math.random() * 25) * size);
      if (vel) _v.addScaledVector(vel, 0.4);
      this.fireP.spawn(p, _v, (4 + Math.random() * 5) * size, 6 * size, 0.5 + Math.random() * 0.6, 1, 0.5 + Math.random() * 0.3, 0.12, 1, 2.5, 3);
    }
    this.flash(p, 22 * size, 0.12);
    for (let i = 0; i < 10 * size + 4; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).normalize().multiplyScalar((5 + Math.random() * 12) * size);
      if (vel) _v.addScaledVector(vel, 0.3);
      this.smokeP.spawn(p, _v, (6 + Math.random() * 6) * size, 5 * size, 3 + Math.random() * 4, 0.16, 0.15, 0.14, 0.75, 1.2, 1.5);
    }
    this.sparkDebris(p, Math.round(4 * size), vel);
  }
  sparkDebris(p, n, vel) {
    for (let i = 0; i < n; i++) {
      const d = this.debris[this.di];
      this.di = (this.di + 1) % this.debris.length;
      d.mesh.position.copy(p);
      d.v.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(15 + Math.random() * 30);
      if (vel) d.v.addScaledVector(vel, 0.6);
      d.spin.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
      d.life = 6; d.smoke = Math.random() < 0.6;
      d.mesh.visible = true;
      d.mesh.scale.setScalar(0.6 + Math.random());
    }
  }
  /** Flak: a black burst with a flash at its heart. */
  flak(p) {
    this.flash(p, 8, 0.08);
    for (let i = 0; i < 8; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14);
      this.smokeP.spawn(p, _v, 6 + Math.random() * 3, 3, 5 + Math.random() * 3, 0.1, 0.1, 0.1, 0.8, 1.5, 0.2);
    }
  }
  /** A splash or a fireball where a wreck hits. */
  groundBlast(p, size = 1.5) {
    const water = surfaceAt(p.x, p.z) <= 0.01;
    if (water) {
      for (let i = 0; i < 30; i++) {
        _v.set((Math.random() - 0.5) * 12, 20 + Math.random() * 30, (Math.random() - 0.5) * 12);
        this.smokeP.spawn(p, _v, 4, 6, 2.5, 0.95, 0.97, 1, 0.8, 0.3, -14);
      }
    } else this.explosion(p, size);
  }

  update(dt) {
    this.smokeP.update(dt);
    this.fireP.update(dt);
    for (const d of this.debris) {
      if (d.life <= 0) continue;
      d.life -= dt;
      d.v.y -= 9.81 * dt;
      d.v.multiplyScalar(1 - 0.3 * dt);
      d.mesh.position.addScaledVector(d.v, dt);
      d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt;
      if (d.smoke && Math.random() < dt * 20) this.smoke(d.mesh.position, null, 1.5, 2, 0.2, 0.5);
      const g = surfaceAt(d.mesh.position.x, d.mesh.position.z);
      if (d.mesh.position.y < g || d.life <= 0) { d.life = 0; d.mesh.visible = false; if (d.mesh.position.y < g + 1) this.impact(_p.copy(d.mesh.position).setY(g + 0.5)); }
    }
  }
}
