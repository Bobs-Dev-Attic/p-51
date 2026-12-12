// The world: a sky dome and sun, an island of farmland, forest and mountains in the sea, our
// airfield, trees and cumulus clouds. The sky is also rendered into an environment map, so the
// bare metal of the Mustang reflects the sky above and the ground below.
import * as THREE from 'three';
import { WORLD, heightAt, forestAt, fieldWeight, fbm, valueNoise } from './terrain.js';

export const SKY = {
  zenith: new THREE.Color('#3f6fb0'),
  horizon: new THREE.Color('#bcd2e6'),
  ground: new THREE.Color('#6d7a5a'),
  sunDir: new THREE.Vector3(-0.45, 0.62, -0.64).normalize(),
  fog: new THREE.Color('#b4c8db'),
};

const QUALITY = {
  low: { seg: 160, tex: 768, trees: 1500, clouds: 26, puffs: 6 },
  medium: { seg: 220, tex: 1024, trees: 3500, clouds: 40, puffs: 8 },
  high: { seg: 300, tex: 2048, trees: 7000, clouds: 60, puffs: 10 },
};

export function createWorld(renderer, quality = 'medium', { terrain = true } = {}) {
  const Q = QUALITY[quality] || QUALITY.medium;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY.fog, 3500, 26000);
  scene.background = SKY.fog.clone();

  // Sky dome.
  const sky = makeSky();
  scene.add(sky);

  // Light: the sun, and the sky's fill.
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.6);
  sun.position.copy(SKY.sunDir).multiplyScalar(1000);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x5a5a40, 0.9);
  scene.add(hemi);

  // Environment map from a little scene of the sky over the island.
  const envMap = makeEnvMap(renderer);

  const group = new THREE.Group();
  scene.add(group);
  if (terrain) {
    group.add(makeTerrain(Q));
    group.add(makeSea());
    group.add(makeAirfield(envMap));
    group.add(makeTrees(Q));
  }
  const clouds = makeClouds(Q);
  group.add(clouds);

  return {
    scene, sun, envMap, sky, clouds,
    /** Keep the sky and the sea centred on the camera. */
    update(camera) {
      sky.position.copy(camera.position);
    },
  };
}

function makeSky() {
  const g = new THREE.SphereGeometry(60000, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      zenith: { value: SKY.zenith }, horizon: { value: SKY.horizon }, ground: { value: SKY.fog },
      sunDir: { value: SKY.sunDir },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      uniform vec3 zenith, horizon, ground, sunDir; varying vec3 vDir;
      void main(){
        float h = vDir.y;
        vec3 c = h > 0.0 ? mix(horizon, zenith, pow(clamp(h,0.0,1.0), 0.55)) : mix(horizon, ground, clamp(-h*8.0,0.0,1.0));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        c += vec3(1.0,0.92,0.75) * (pow(s, 900.0) * 6.0 + pow(s, 40.0) * 0.25 + pow(s, 6.0) * 0.08);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

function makeEnvMap(renderer) {
  const s = new THREE.Scene();
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { zenith: { value: SKY.zenith }, horizon: { value: SKY.horizon }, ground: { value: SKY.ground }, sunDir: { value: SKY.sunDir } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 zenith, horizon, ground, sunDir; varying vec3 vDir;
      void main(){ float h = vDir.y;
        vec3 c = h > 0.0 ? mix(horizon*1.15, zenith, pow(h, 0.5)) : mix(horizon*0.9, ground*0.8, clamp(-h*3.0,0.0,1.0));
        // a band of distant hills and cloud on the horizon gives the polish something to show
        c *= 1.0 - 0.18 * smoothstep(0.0, 0.04, -h) * (0.5 + 0.5 * sin(atan(vDir.z, vDir.x) * 9.0));
        float s = max(dot(vDir, sunDir), 0.0); c += vec3(1.0,0.95,0.85) * (pow(s, 300.0) * 40.0 + pow(s, 8.0) * 0.6);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), m));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  return rt.texture;
}

// --- terrain ------------------------------------------------------------------------------

const COL = {
  sand: [196, 182, 140], grass: [106, 128, 70], grass2: [128, 140, 78], wheat: [176, 160, 96], plough: [122, 98, 70],
  meadow: [92, 122, 62], forest: [46, 66, 36], rock: [110, 104, 96], snow: [236, 238, 242], deep: [30, 66, 92], shallow: [52, 108, 120],
  field: [96, 118, 66], town: [150, 130, 118],
};

function terrainColor(x, z, h, slope, out) {
  const mix = (a, b, t) => { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; };
  if (h < 0.5) { mix(COL.deep, COL.shallow, Math.max(0, Math.min(1, (h + 40) / 40))); return out; }
  if (h < 5) { mix(COL.sand, COL.sand, 0); return out; }
  // patchwork of fields in the lowlands: jittered cells, each a crop
  const cell = 260;
  const cx = Math.floor(x / cell + valueNoise(x / 700, z / 700, 3) * 0.6), cz = Math.floor(z / (cell * 0.7) + valueNoise(x / 650, z / 650, 4) * 0.6);
  const r = valueNoise(cx * 7.13, cz * 3.71, 11);
  const crops = [COL.grass, COL.grass2, COL.wheat, COL.plough, COL.meadow, COL.field, COL.grass];
  const crop = crops[Math.floor(r * crops.length) % crops.length];
  mix(crop, crop, 0);
  // hedgerows: darken cell edges
  const fx = (x / cell) % 1, fz = (z / (cell * 0.7)) % 1;
  const edge = Math.min(Math.abs(fx < 0 ? fx + 1 : fx), Math.abs(fz < 0 ? fz + 1 : fz));
  if (edge < 0.04) { out[0] *= 0.72; out[1] *= 0.8; out[2] *= 0.7; }
  // forests
  const f = forestAt(x, z, h);
  if (f > 0) { const t = Math.min(1, f * 1.4); out[0] += (COL.forest[0] - out[0]) * t; out[1] += (COL.forest[1] - out[1]) * t; out[2] += (COL.forest[2] - out[2]) * t; }
  // uplands, rock and snow
  if (h > 350) { const t = Math.min(1, (h - 350) / 500); out[0] += (COL.meadow[0] - out[0]) * t * 0.6; out[1] += (COL.meadow[1] - out[1]) * t * 0.6; out[2] += (COL.meadow[2] - out[2]) * t * 0.6; }
  if (h > 600 || slope > 14) { const t = Math.min(1, Math.max((h - 600) / 300, (slope - 14) / 12)); out[0] += (COL.rock[0] - out[0]) * t; out[1] += (COL.rock[1] - out[1]) * t; out[2] += (COL.rock[2] - out[2]) * t; }
  if (h > 1350) { const t = Math.min(1, (h - 1350) / 200 + fbm(x / 300, z / 300, 2, 3) * 0.4 - 0.2); if (t > 0) { out[0] += (COL.snow[0] - out[0]) * t; out[1] += (COL.snow[1] - out[1]) * t; out[2] += (COL.snow[2] - out[2]) * t; } }
  // the airfield's grass
  const fw = fieldWeight(x, z);
  if (fw > 0.5) { const t = (fw - 0.5) * 2; out[0] += (100 - out[0]) * t; out[1] += (126 - out[1]) * t; out[2] += (70 - out[2]) * t; }
  const n = 0.9 + valueNoise(x / 40, z / 40, 5) * 0.2;
  out[0] *= n; out[1] *= n; out[2] *= n;
  return out;
}

function makeTerrain(Q) {
  const size = WORLD.size;
  const g = new THREE.PlaneGeometry(size, size, Q.seg, Q.seg);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals();
  // The colour map, painted per texel.
  const T = Q.tex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = T;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(T, T);
  const out = [0, 0, 0];
  const H = new Float32Array(T * T);
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) H[j * T + i] = heightAt((i / T - 0.5) * size, (j / T - 0.5) * size);
  const cellM = size / T;
  for (let j = 0; j < T; j++) {
    for (let i = 0; i < T; i++) {
      const x = (i / T - 0.5) * size, z = (j / T - 0.5) * size;
      const h = H[j * T + i];
      // slope: height change over 20 m
      const sl = (Math.abs(H[j * T + Math.min(T - 1, i + 1)] - h) + Math.abs(H[Math.min(T - 1, j + 1) * T + i] - h)) * (20 / cellM);
      terrainColor(x, z, h, sl, out);
      const k = (j * T + i) * 4;
      img.data[k] = out[0]; img.data[k + 1] = out[1]; img.data[k + 2] = out[2]; img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Roads between the field and the town.
  ctx.strokeStyle = 'rgba(150,140,120,0.9)'; ctx.lineWidth = Math.max(1, T / 1500);
  const px = (x) => (x / size + 0.5) * T;
  ctx.beginPath(); ctx.moveTo(px(400), px(0)); ctx.bezierCurveTo(px(1500), px(1500), px(3000), px(2500), px(5200), px(4800)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px(-200), px(900)); ctx.bezierCurveTo(px(-1500), px(2500), px(-4000), px(3500), px(-6000), px(6500)); ctx.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.flipY = false;
  // UVs: plane uv has v up; with the plane rotated, uv.y=1 is at -z... remap to our painting
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / size + 0.5, pos.getZ(i) / size + 0.5);
  // A fine noise detail texture multiplied over it, for the sense of speed down low.
  const detail = noiseTexture(256);
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detail = { value: detail };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D detail; varying vec3 vWPos;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float d1 = texture2D(detail, vWPos.xz / 37.0).r;
        float d2 = texture2D(detail, vWPos.xz / 211.0).r;
        diffuseColor.rgb *= 0.78 + 0.22 * d1 + 0.18 * (d2 - 0.5);`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'terrain';
  return mesh;
}

function noiseTexture(n) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const c = cv.getContext('2d');
  const img = c.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    // tileable value noise
    let v = 0, a = 0.5, f = 8;
    for (let o = 0; o < 4; o++) {
      const x = (i / n) * f, y = (j / n) * f;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      const h = (xx, yy) => valueNoise(((xx % f) + f) % f, ((yy % f) + f) % f, 9 + o);
      const tx = x - x0, ty = y - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      v += a * ((h(x0, y0) * (1 - sx) + h(x0 + 1, y0) * sx) * (1 - sy) + (h(x0, y0 + 1) * (1 - sx) + h(x0 + 1, y0 + 1) * sx) * sy);
      a *= 0.5; f *= 2;
    }
    const k = (j * n + i) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = v * 255 / 0.94; img.data[k + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeSea() {
  const g = new THREE.PlaneGeometry(200000, 200000, 1, 1);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: 0x24506e, roughness: 0.35, metalness: 0.2 });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = 0;
  mesh.renderOrder = -1;
  m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 2;
  return mesh;
}

// --- airfield -----------------------------------------------------------------------------

function makeAirfield(envMap) {
  const grp = new THREE.Group();
  const R = WORLD.runway;
  const y = WORLD.fieldHeight;
  // runway: concrete with markings
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 2048;
  const c = cv.getContext('2d');
  c.fillStyle = '#8c8a84'; c.fillRect(0, 0, 128, 2048);
  for (let i = 0; i < 4000; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '60,60,60' : '180,178,170'},0.15)`; c.fillRect(Math.random() * 128, Math.random() * 2048, 2, 2 + Math.random() * 6); }
  for (let yy = 0; yy < 2048; yy += 48) { c.strokeStyle = 'rgba(40,40,40,0.4)'; c.beginPath(); c.moveTo(0, yy); c.lineTo(128, yy); c.stroke(); }
  // tyre marks near the ends
  c.fillStyle = 'rgba(30,30,30,0.35)';
  for (const yy of [140, 1800]) for (let k = 0; k < 30; k++) c.fillRect(40 + Math.random() * 48, yy + Math.random() * 120, 3, 20 + Math.random() * 40);
  // centreline and thresholds
  c.fillStyle = '#ecebe4';
  for (let yy = 120; yy < 1930; yy += 60) c.fillRect(62, yy, 4, 30);
  for (const yy of [30, 1990]) for (let k = 0; k < 8; k++) c.fillRect(8 + k * 15, yy, 8, 28);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const rg = new THREE.PlaneGeometry(R.width, R.length);
  rg.rotateX(-Math.PI / 2);
  const runway = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  runway.position.set(R.x, y + 0.05, R.z);
  grp.add(runway);
  // taxiway and apron to the east
  const tw = new THREE.Mesh(new THREE.PlaneGeometry(18, 700).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7c7a74, roughness: 0.95 }));
  tw.position.set(70, y + 0.04, 100);
  grp.add(tw);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(180, 140).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x84827a, roughness: 0.95 }));
  apron.position.set(170, y + 0.04, 160);
  grp.add(apron);
  // hangars (half-cylinder roofs)
  const shed = new THREE.MeshStandardMaterial({ color: 0x6e7466, roughness: 0.7, metalness: 0.3, envMap });
  for (let i = 0; i < 3; i++) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 40, 16, 1, false, -Math.PI / 2, Math.PI), shed);
    h.rotation.x = Math.PI / 2; h.rotation.z = Math.PI / 2;
    h.position.set(265, y, 60 + i * 55);
    const end = new THREE.Mesh(new THREE.CircleGeometry(14, 16, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x2a2a26, roughness: 1, side: THREE.DoubleSide }));
    end.rotation.y = -Math.PI / 2; end.position.set(245.2, y, 60 + i * 55);
    grp.add(h, end);
  }
  // control tower
  const tower = new THREE.Group();
  const brick = new THREE.MeshStandardMaterial({ color: 0xb9b2a2, roughness: 0.9 });
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(16, 8, 12), brick); b1.position.y = 4;
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 8), brick); b2.position.y = 10;
  const glassT = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2, 8.2), new THREE.MeshStandardMaterial({ color: 0x334455, roughness: 0.1, metalness: 0.6, envMap }));
  glassT.position.y = 11;
  tower.add(b1, b2, glassT);
  tower.position.set(150, y, -120);
  grp.add(tower);
  // fuel bowser, tents and a windsock
  const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 9, 6), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
  sockPole.position.set(-60, y + 4.5, -600);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(0.8, 4, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xe86a1a, side: THREE.DoubleSide }));
  sock.rotation.z = Math.PI / 2; sock.position.set(-62, y + 8.6, -600);
  grp.add(sockPole, sock);
  const tent = new THREE.MeshStandardMaterial({ color: 0x5b5e40, roughness: 1 });
  for (let i = 0; i < 6; i++) {
    const t = new THREE.Mesh(new THREE.ConeGeometry(4, 4, 4), tent);
    t.position.set(230 + (i % 3) * 14, y + 2, 300 + Math.floor(i / 3) * 14);
    t.rotation.y = Math.PI / 4;
    grp.add(t);
  }
  return grp;
}

// --- trees --------------------------------------------------------------------------------

function makeTrees(Q) {
  const cone = new THREE.ConeGeometry(4, 13, 6);
  cone.translate(0, 9, 0);
  const trunk = new THREE.CylinderGeometry(0.5, 0.6, 3, 5);
  trunk.translate(0, 1.5, 0);
  const geom = mergeColored([[cone, [0.3, 0.42, 0.2]], [trunk, [0.36, 0.27, 0.17]]]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  const mesh = new THREE.InstancedMesh(geom, mat, Q.trees);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  let n = 0, tries = 0;
  let seed = 12345;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  while (n < Q.trees && tries < Q.trees * 30) {
    tries++;
    // bias towards the middle of the island, where the flying is
    const r = Math.sqrt(rnd()) * 11000, a = rnd() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const f = forestAt(x, z);
    const hedge = fieldWeight(x, z) < 0.02 && rnd() < 0.04 && heightAt(x, z) > 6;
    if (f < 0.3 && !hedge) continue;
    if (rnd() > f && !hedge) continue;
    const sc = 0.7 + rnd() * 0.8;
    p.set(x, heightAt(x, z) - 0.5, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
    s.set(sc, sc * (0.8 + rnd() * 0.5), sc);
    m.compose(p, q, s);
    mesh.setMatrixAt(n, m);
    col.setRGB(0.75 + rnd() * 0.5, 0.8 + rnd() * 0.4, 0.75 + rnd() * 0.3);
    mesh.setColorAt(n, col);
    n++;
  }
  mesh.count = n;
  mesh.frustumCulled = false;
  return mesh;
}

function mergeColored(parts) {
  const pos = [], nrm = [], col = [];
  for (const [g, c] of parts) {
    const gg = g.index ? g.toNonIndexed() : g;
    gg.computeVertexNormals();
    const p = gg.attributes.position, n = gg.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nrm.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(...c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// --- clouds -------------------------------------------------------------------------------

function puffTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  for (let i = 0; i < 14; i++) {
    const x = 64 + (Math.random() - 0.5) * 50, y = 64 + (Math.random() - 0.5) * 36, r = 20 + Math.random() * 26;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeClouds(Q) {
  const grp = new THREE.Group();
  const tex = puffTexture();
  const mats = [0.98, 0.9, 0.82].map((l) => new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(l, l, l * 1.03), transparent: true, depthWrite: false, fog: true }));
  let seed = 777;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < Q.clouds; i++) {
    const r = 2000 + rnd() * 16000, a = rnd() * Math.PI * 2;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = 1500 + rnd() * 700;
    const big = 0.6 + rnd() * 0.9;
    for (let j = 0; j < Q.puffs; j++) {
      const lower = rnd();
      const sp = new THREE.Sprite(mats[lower < 0.3 ? 2 : lower < 0.6 ? 1 : 0]);
      const s = (220 + rnd() * 260) * big;
      sp.scale.set(s * 1.6, s, 1);
      sp.position.set(cx + (rnd() - 0.5) * 600 * big, cy + rnd() * 160 * big + (lower < 0.3 ? -60 : 40), cz + (rnd() - 0.5) * 400 * big);
      grp.add(sp);
    }
  }
  return grp;
}
