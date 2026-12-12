// Start-up, menus, options, the showcase behind the menu, Android life-cycle (pause, back
// button, keeping the screen on) and the automatic updater.
import * as THREE from 'three';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { createWorld } from './world.js';
import { Scenery } from './scenery.js';
import { Game } from './game.js';
import { createControls } from './controls.js';
import { MISSIONS, MISSION_ORDER } from './missions.js';
import { LIVERIES } from './livery.js';
import { LOADOUTS } from './ordnance.js';
import { settings, saveSettings, records, assists } from './storage.js';
import { initAudio, setVolume, suspendAudio, resumeAudio } from './audio.js';
import { WORLD } from './terrain.js';
import { P51 } from './flight.js';
import { currentBuild, latestRelease, downloadOnly, downloadAndInstall, installDownloaded, canSelfUpdate, updatesOffered, appVersion, installedSigner } from './updater.js';

const $ = (id) => document.getElementById(id);
const native = Capacitor.isNativePlatform();
const Screen = native ? registerPlugin('Screen') : null;
const keepOn = (on) => { if (Screen) Screen.keepOn({ on }).catch(() => {}); };

const S = settings();
const loadMsg = (t) => { $('loading-msg').textContent = t; };

// --- renderer and world --------------------------------------------------------------------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: S.quality !== 'low', powerPreference: 'high-performance' });
const pixelRatio = { low: 1, medium: 1.5, high: 2 }[S.quality] || 1.5;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
window.addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight));

loadMsg('BUILDING THE ISLAND…');
// let the loading text paint before the long build
await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
const world = createWorld(renderer, S.quality);
loadMsg('BUILDING THE VILLAGES…');
await new Promise((r) => setTimeout(r, 0));
world.scenery = new Scenery(world.scene, S.quality);
loadMsg('ROLLING OUT THE MUSTANG…');
await new Promise((r) => setTimeout(r, 0));
const controls = createControls();
const game = new Game(renderer, world, controls);
game.ensurePlane(S.livery);
setVolume(S.volume);

// --- screens -------------------------------------------------------------------------------
const screens = ['menu', 'options', 'help', 'pause', 'debrief'];
let optionsFrom = 'menu';
function show(name) {
  for (const s of screens) $(s).classList.toggle('hidden', s !== name);
  $('hud').classList.toggle('hidden', name !== null && name !== 'hud');
  if (name === null) $('hud').classList.remove('hidden');
}

function buildMenu() {
  const rec = records();
  const list = $('missions');
  list.innerHTML = '';
  for (const k of MISSION_ORDER) {
    const m = MISSIONS[k];
    const b = document.createElement('button');
    b.className = 'mission';
    b.innerHTML = `<div><b>${m.name}</b><span>${m.brief}</span></div>${rec[k] ? `<em>BEST ${rec[k]}</em>` : ''}`;
    b.addEventListener('click', () => startMission(k));
    list.appendChild(b);
  }
  const lo = $('loadout');
  lo.innerHTML = Object.entries(LOADOUTS).map(([k, L]) => `<option value="${k}">${L.name}${L.desc ? ` (${L.desc.toLowerCase()})` : L.bombs || L.rockets ? ` (${[L.bombs ? `${L.bombs} × 500 lb` : '', L.rockets ? `${L.rockets} HVAR` : ''].filter(Boolean).join(', ')})` : ''}</option>`).join('');
  lo.value = settings().loadout;
  lo.onchange = () => saveSettings({ loadout: lo.value });
  const lv = $('liveries');
  lv.innerHTML = '';
  const swatch = { silver: 'linear-gradient(90deg,#d8dde2,#9aa1a8 60%,#f2c21a 60% 80%,#111 80%)', olive: 'linear-gradient(90deg,#4d5233 60%,#c42020 60%)', sweden: 'linear-gradient(90deg,#bfc4c2 60%,#1d4f9a 60% 80%,#e8c21c 80%)' };
  for (const [k, L] of Object.entries(LIVERIES)) {
    const b = document.createElement('button');
    b.className = `livery${settings().livery === k ? ' sel' : ''}`;
    b.innerHTML = `<i style="background:${swatch[k]}"></i>${L.name}`;
    b.title = L.desc;
    b.addEventListener('click', () => { saveSettings({ livery: k }); game.ensurePlane(k); buildMenu(); });
    lv.appendChild(b);
  }
}

let mode = 'menu'; // 'menu' | 'fly'
let lastMission = 'free';
function startMission(k) {
  initAudio();
  lastMission = k;
  show(null);
  mode = 'fly';
  game.start(k);
  keepOn(true);
}
function toMenu() {
  game.running = false;
  game.clear();
  mode = 'menu';
  keepOn(false);
  buildMenu();
  show('menu');
  resetShowcase();
}
function pause() {
  if (mode !== 'fly' || game.ended) return;
  game.paused = true;
  keepOn(false);
  show('pause');
}
function resume() {
  game.paused = false;
  keepOn(true);
  show(null);
}
game.onPause = () => (game.paused ? resume() : pause());
game.onEnd = (r) => {
  keepOn(false);
  $('db-title').textContent = r.free ? 'FLIGHT OVER' : r.win ? 'MISSION COMPLETE' : 'MISSION FAILED';
  $('db-title').style.color = r.win || r.free ? '#f2c21a' : '#ff6a50';
  $('db-text').textContent = r.text;
  $('db-stats').innerHTML = `${r.mission}<br>SCORE ${r.score}${r.best && r.score > 0 ? '  ·  NEW BEST!' : ''}<br>KILLS ${r.kills}`;
  show('debrief');
};

$('resume-btn').addEventListener('click', resume);
$('restart-btn').addEventListener('click', () => startMission(lastMission));
$('quit-btn').addEventListener('click', toMenu);
$('db-retry').addEventListener('click', () => startMission(lastMission));
$('db-menu').addEventListener('click', toMenu);
$('help-btn').addEventListener('click', () => show('help'));
$('help-back').addEventListener('click', () => show('menu'));
$('options-btn').addEventListener('click', () => { optionsFrom = 'menu'; openOptions(); });
$('pause-options').addEventListener('click', () => { optionsFrom = 'pause'; openOptions(); });

// --- options -------------------------------------------------------------------------------
const OPT = [
  ['o-tilt', 'tilt', (v) => v === '1', (v) => (v ? '1' : '0')],
  ['o-stickmode', 'stickMode', String, String],
  ['o-gauges', 'gauges', (v) => v === '1', (v) => (v ? '1' : '0')],
  ['o-invert', 'invert', (v) => v === '1', (v) => (v ? '1' : '0')],
  ['o-sens', 'sensitivity', Number, String],
  ['o-assist', 'assist', String, String],
  ['o-lead', 'leadSight', (v) => v === '1', (v) => (v ? '1' : '0')],
  ['o-units', 'units', String, String],
  ['o-quality', 'quality', String, String],
  ['o-vol', 'volume', Number, String],
  ['o-haptics', 'haptics', (v) => v === '1', (v) => (v ? '1' : '0')],
  ['o-auto', 'autoUpdate', (v) => v === '1', (v) => (v ? '1' : '0')],
];
function openOptions() {
  const s = settings();
  for (const [id, key, , to] of OPT) $(id).value = to(s[key]);
  $('o-note').textContent = '';
  show('options');
}
for (const [id, key, from] of OPT) {
  $(id).addEventListener('change', () => {
    const v = from($(id).value);
    saveSettings({ [key]: v });
    if (key === 'volume') setVolume(v);
    if (key === 'gauges') game.gauges.show(v);
    if (key === 'quality') $('o-note').textContent = 'The new graphics setting takes effect next time the game starts.';
    if (key === 'tilt' && v) { controls.calibrate(); $('o-note').textContent = 'Hold the phone as you like to fly level: that is the centre (CALIBRATE TILT resets it).'; }
    if (key === 'assist' && game.running) game.assist = assists(v);
  });
}
$('o-vol').addEventListener('input', () => setVolume(Number($('o-vol').value)));
$('calib-btn').addEventListener('click', () => { controls.calibrate(); $('o-note').textContent = 'Tilt centred.'; });
$('options-back').addEventListener('click', () => show(optionsFrom));

// --- the showcase behind the menu ----------------------------------------------------------
const showcase = { t: 0 };
function resetShowcase() {
  const s = game.state;
  s.pos.set(0, WORLD.fieldHeight + P51.gearHeight, 760);
  s.q.setFromEuler(new THREE.Euler(P51.threePoint, 0.5, 0, 'YXZ'));
  s.gear = 1; s.flaps = 0; s.rpm = 900; s.throttle = 0.1; s.alive = true; s.crashed = false;
  game.plane.root.visible = true;
  game.plane.setCockpitView(false);
}
function drawShowcase(dt) {
  showcase.t += dt;
  const s = game.state;
  game.plane.root.position.copy(s.pos);
  game.plane.root.quaternion.copy(s.q);
  game.plane.update(s, { pitch: 0, roll: 0, yaw: 0 }, dt);
  const a = showcase.t * 0.12 + 2.2;
  const cam = game.camera;
  cam.fov = 45;
  cam.position.set(s.pos.x + Math.cos(a) * 13 - 2.5, s.pos.y + 1.2 + Math.sin(showcase.t * 0.2) * 0.6, s.pos.z + Math.sin(a) * 13);
  cam.up.set(0, 1, 0);
  cam.lookAt(s.pos.x - 2.2, s.pos.y + 0.3, s.pos.z);
  cam.updateProjectionMatrix();
  game.effects.update(dt);
  world.update(cam);
}

// --- Android ---------------------------------------------------------------------------------
if (native) {
  App.addListener('pause', () => { pause(); suspendAudio(); });
  App.addListener('resume', () => { resumeAudio(); if (mode === 'menu') checkUpdates(false); });
  App.addListener('backButton', () => {
    if (mode === 'fly') { if (game.paused) resume(); else pause(); return; }
    if (!$('options').classList.contains('hidden')) { show(optionsFrom); return; }
    if (!$('help').classList.contains('hidden')) { show('menu'); return; }
    if (!$('debrief').classList.contains('hidden')) { toMenu(); return; }
    App.minimizeApp();
  });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); suspendAudio(); } else resumeAudio(); });
// the first touch anywhere unlocks the sound and, in a browser, goes full screen locked to
// landscape (the Android app is locked to landscape by its manifest)
window.addEventListener('pointerdown', () => {
  initAudio();
  if (!native) lockLandscape();
}, { once: true });
async function lockLandscape() {
  try {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement && matchMedia('(pointer: coarse)').matches) await document.documentElement.requestFullscreen();
    if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
  } catch { /* not allowed here (desktop, iOS): the rotate screen asks instead */ }
}

// --- updates -------------------------------------------------------------------------------
// The sideloaded Android build checks GitHub for a newer build on every launch and whenever it
// comes back to the front. With automatic updates on (the default) it downloads the new APK in
// the background straight away; then one tap on INSTALL UPDATE hands it to Android's installer
// (Android always asks the player to confirm an install). In a browser the button links to the
// release page. The Google Play build has no updater: Play updates it.
const upd = { busy: false, rel: null, downloaded: false, keyChanged: false };
let myBuild = 0;
const verText = (v, b) => `v${v || '?'} · build ${b}`;
function showVersion() {
  const t = verText(appVersion, myBuild || 'dev');
  $('version').textContent = t;
  $('ver-tag').textContent = t;
}
function updMsg(t, isNew = false) { $('update-msg').textContent = t; $('update-msg').classList.toggle('new', isNew); }

async function checkUpdates(manual) {
  if (upd.busy) return;
  myBuild = await currentBuild();
  showVersion();
  if (manual) updMsg('Checking…');
  try {
    const rel = await latestRelease();
    if (rel && rel.build > myBuild && (rel.url || !canSelfUpdate)) {
      if (upd.rel && upd.rel.build !== rel.build) upd.downloaded = false; // an even newer one
      upd.rel = rel;
      const signer = canSelfUpdate ? await installedSigner() : '';
      if (signer && rel.signer && signer !== rel.signer) {
        upd.keyChanged = true;
        updMsg(`${verText(rel.version, rel.build)} is signed with a different key: download it, uninstall this copy, then install it.`, true);
        $('update-btn').textContent = 'DOWNLOAD';
        $('update-btn').classList.remove('hidden');
        return;
      }
      if (upd.downloaded) { readyToInstall(); return; }
      if (canSelfUpdate && settings().autoUpdate) { downloadUpdate(true); return; }
      updMsg(`New version: ${verText(rel.version, rel.build)}`, true);
      $('update-btn').textContent = canSelfUpdate ? 'DOWNLOAD & INSTALL' : 'GET IT';
      $('update-btn').classList.remove('hidden');
    } else updMsg(manual ? 'Up to date' : '');
  } catch {
    updMsg(manual ? 'Could not reach the update server' : '');
  }
}

function readyToInstall() {
  updMsg(`Update ready: ${verText(upd.rel.version, upd.rel.build)}`, true);
  $('update-btn').textContent = 'INSTALL UPDATE';
  $('update-btn').classList.remove('hidden');
}

async function downloadUpdate(background) {
  if (upd.busy || !upd.rel) return;
  upd.busy = true;
  $('update-bar').classList.remove('hidden');
  updMsg(`Downloading ${verText(upd.rel.version, upd.rel.build)}…`, true);
  try {
    if (background) {
      // download only; installing needs the player's tap
      const r = await downloadOnly(upd.rel, (f) => { $('update-bar').firstElementChild.style.width = `${Math.round(f * 100)}%`; });
      upd.downloaded = r;
      $('update-bar').classList.add('hidden');
      upd.busy = false;
      if (r) readyToInstall();
      return;
    }
    const r = await downloadAndInstall(upd.rel, (f) => { $('update-bar').firstElementChild.style.width = `${Math.round(f * 100)}%`; });
    if (canSelfUpdate) upd.downloaded = true;
    $('update-bar').classList.add('hidden');
    afterInstall(r);
  } catch {
    $('update-bar').classList.add('hidden');
    updMsg('Download failed: tap to try again', true);
    $('update-btn').textContent = 'DOWNLOAD & INSTALL';
    $('update-btn').classList.remove('hidden');
  }
  upd.busy = false;
}

function afterInstall(r) {
  if (r === 'permission') { updMsg('Allow "Install unknown apps" for P-51 Mustang, then tap INSTALL UPDATE', true); $('update-btn').textContent = 'INSTALL UPDATE'; }
  else if (r === 'installing') { updMsg('Confirm the install: the game restarts updated', true); $('update-btn').textContent = 'INSTALL UPDATE'; }
}

$('update-check').addEventListener('click', () => checkUpdates(true));
$('update-btn').addEventListener('click', async () => {
  if (!upd.rel || upd.busy) return;
  if (upd.keyChanged || !canSelfUpdate) { window.open(upd.rel.url || upd.rel.page, '_blank'); return; }
  if (upd.downloaded) {
    upd.busy = true;
    try { afterInstall(await installDownloaded()); } catch { upd.downloaded = false; updMsg('The download was lost: tap to fetch it again', true); }
    upd.busy = false;
    return;
  }
  downloadUpdate(false);
});
if (updatesOffered) {
  checkUpdates(false);
  // keep looking while the game stays open on the menu
  setInterval(() => { if (mode === 'menu') checkUpdates(false); }, 30 * 60 * 1000);
} else {
  $('update-msg').remove(); $('update-check').remove(); $('update-btn').remove();
  currentBuild().then((b) => { myBuild = b; showVersion(); });
}
showVersion();

// --- main loop -----------------------------------------------------------------------------
buildMenu();
resetShowcase();
show('menu');
$('loading').remove();
window.__p51 = { game, world, startMission, toMenu };

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode === 'fly') game.update(dt);
  else drawShowcase(dt);
  game.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
