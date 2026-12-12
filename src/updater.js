import { Capacitor, registerPlugin } from '@capacitor/core';

// Checks the game's GitHub releases for a newer build. On Android it downloads the APK and
// hands it to the system installer (Android asks the player to confirm); in a browser it
// links to the release page.
const REPO = 'Bobs-Dev-Attic/p-51';
const native = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
const AppUpdater = native ? registerPlugin('AppUpdater') : null;

/* global __BUILD__, __VERSION__ */
/** Game version (package.json) this bundle was built from. */
export const appVersion = typeof __VERSION__ === 'string' ? __VERSION__ : '0.0.0';

/** Installed app's signing-certificate SHA-256 (hex) on Android, else ''. */
export async function installedSigner() {
  if (!AppUpdater) return '';
  try { return ((await AppUpdater.info()).signer || '').toUpperCase(); } catch { return ''; }
}

export async function currentBuild() {
  if (AppUpdater) {
    try { const i = await AppUpdater.info(); return Number(i.versionCode) || 0; } catch { /* old build without the plugin */ }
  }
  return typeof __BUILD__ === 'number' ? __BUILD__ : 0;
}

/** Latest published build: { build, version, url (APK), page, notes } or null. */
export async function latestRelease() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (res.status === 404) return null; // nothing published yet
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const r = await res.json();
  const m = /build-(\d+)/.exec(r.tag_name || '');
  if (!m) return null;
  const apk = (r.assets || []).find((a) => a.name.endsWith('.apk'));
  const v = /v(\d+\.\d+\.\d+)/.exec(r.name || '');
  const k = /Signing key SHA-256: ([0-9A-Fa-f:]{64,95})/.exec(r.body || '');
  const signer = k ? k[1].replace(/:/g, '').toUpperCase() : '';
  return { build: Number(m[1]), version: v ? v[1] : null, signer, url: apk && apk.browser_download_url, size: apk && apk.size, page: r.html_url, notes: r.body || '' };
}

/** Download the APK into the app's cache without installing it (for background updates). */
export async function downloadOnly(rel, onProgress) {
  if (!AppUpdater) return false;
  const sub = await AppUpdater.addListener('progress', (p) => onProgress(p.total > 0 ? p.received / p.total : (rel.size ? p.received / rel.size : 0)));
  try { await AppUpdater.download({ url: rel.url }); } finally { sub.remove(); }
  onProgress(1);
  return true;
}

/** Download and launch the installer. onProgress(fraction). Returns 'installing' | 'permission'. */
export async function downloadAndInstall(rel, onProgress) {
  if (!AppUpdater) { window.open(rel.page, '_blank'); return 'opened'; }
  await downloadOnly(rel, onProgress);
  return installDownloaded();
}

export async function installDownloaded() {
  const r = await AppUpdater.install();
  return r.needsPermission ? 'permission' : 'installing';
}

export const canSelfUpdate = native;
/** Whether this copy looks for updates at all: not the Google Play build, which Play updates
 *  (it has no updater plugin), and so makes no request to GitHub. */
export const updatesOffered = !native || Capacitor.isPluginAvailable('AppUpdater');
