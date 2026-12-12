# P-51 Mustang

A low-poly WWII flight simulator for Android: fly a P-51D Mustang off a wartime airfield, over an
island of farmland, forest and mountains, against enemy fighters, bomber formations and convoys.

Built with **Three.js** and **Vite**, packaged for Android with **Capacitor**, on the same setup as
[MachineGunner](https://github.com/Bobs-Dev-Attic/MachineGunner). No image files: the aircraft, the
island and the textures are built from code. The engine and the guns are recordings of
a P-51 (`public/sfx/`, see `CREDITS.txt`): the engine blended by the throttle, the guns a
different recording each burst, enemy aircraft passing with a Doppler shift; the other sounds
are synthesized.

## Flying
- **Stick**: drag on the left half of the screen (a fixed stick, or one that floats to your thumb: Options). Left and right roll; drag down to pull the nose
  up, as with a real stick (swap it in Options). Or choose **Tilt the phone** in Options.
- **Throttle**: the lever on the right edge. **Rudder**: the pedals at the bottom.
- **FIRE**: six .50-calibre Brownings converging 300 yards ahead, 1,880 rounds.
- **BOMB** and **RKT**: two 500 lb bombs (one per tap) and six HVAR rockets (a pair per tap), if
  the loadout on the menu carries them. Pippers on the ground show where they'd land.
- **GEAR**, **FLAPS** (up, take-off, full), **VIEW** (chase, cockpit, far chase), **GAUGES** (altimeter, horizon, compass, fuel over the view). Drag the right of
  the screen to look around.
- Keyboard in a browser: arrows or WASD, Shift/Ctrl throttle, Q/E rudder, Space fire, G gear,
  F flaps, V view, P pause.
- **Flying help** (Options): *Arcade* keeps you out of stalls and over-g, works the rudder and halves
  damage; *Normal* works the rudder; *Simulation* leaves it all to you.

The flight model (`src/flight.js`) is a rigid body: lift and drag from the angle of attack (with a
stall and flaps), thrust from a supercharged Merlin's power curve through a propeller, gravity,
and pitch, roll and yaw moments from stability, the controls and damping. P-51D numbers: 4,350 kg,
21.65 m² of wing, 1,695 hp. On the ground it rolls on its tail wheel until the tail comes up.

## Missions
| Mission | |
| --- | --- |
| Free flight | Take off from the airfield, fly where you like, land again |
| Dogfight | Waves of enemy fighters, each one larger and sharper |
| Bomber intercept | Stop a bomber formation and its escort before it reaches the field |
| Ground attack | Destroy six vehicles of a convoy guarded by flak |
| Landing practice | From 5 km out on final: down and stopped on the runway |

## Building
```bash
npm install
```
```bash
npm run dev
```
opens the game in a browser. `npm test` runs the unit tests (the flight model and the terrain),
`npm run lint` the linter. `dev/viewer.html` (with `npm run dev`) shows the aircraft alone, for
checking the model: `?cam=x,y,z&liv=olive&gear=0&pit=1`.

The Android app is built by CI (`.github/workflows/android.yml`), or locally with Node 24, JDK 21
and the Android SDK:
```bash
npm run android:apk
```

### Versions
The version lives in `package.json` and is listed in [CHANGELOG.md](CHANGELOG.md). To ship a
change: bump the version and add a section at the top of the changelog. CI numbers every build
(`build-N`, which becomes the APK's `versionCode`). The menu shows **vX.Y.Z · build N**.

### Automatic updates
Every push to the default branch builds the APK and publishes it as a GitHub release
(`build-N`, with `p51-mustang-build-N.apk`). The installed game checks for a newer release every
time it starts or comes back to the front (and every half hour on the menu). When there is one, it
**downloads it in the background** and shows **INSTALL UPDATE**; one tap opens Android's installer.
Android never lets an app install itself silently, so that tap and the system's confirmation are
always needed. The first time, Android asks you to allow *Install unknown apps* for P-51 Mustang.
To only download when you ask, set Options → Updates → *Only when I check*.

**Setup (once).** Android only installs an update over the old app if both are signed with the same
key, so CI signs every published build with the key in the repository secret
`ANDROID_DEBUG_KEYSTORE_B64` (Settings → Secrets and variables → Actions → New repository
secret). The game compares the installed app's key with the fingerprint in each release's notes.
You can use the same secret value as MachineGunner, or make a new key:
```bash
keytool -genkeypair -keystore p51.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
```
```bash
base64 -w0 p51.keystore
```
Paste the output as the secret's value and keep `p51.keystore` somewhere safe: a build signed
with another key can't update installed copies. Without the secret, pushes to the default branch
fail rather than publish such a build. Pull requests and manual runs without it are signed with a
throwaway key, for testing only.

The Google Play bundle (`play` flavour, version tags only) has no updater: Play updates it. It is
signed with the upload key in `ANDROID_UPLOAD_KEYSTORE_B64`, `ANDROID_UPLOAD_KEY_PASSWORD` and
`ANDROID_UPLOAD_KEY_ALIAS` (default `upload`).

## Code map
| File | Purpose |
| --- | --- |
| `src/main.js` | Start-up, menus, options, the showcase behind the menu, Android life-cycle, the updater's UI |
| `src/game.js` | One sortie: flight steps, guns, damage, enemies, cameras, mission events |
| `src/flight.js` | The flight model (pure; unit-tested) |
| `src/terrain.js` | The island's height function, the drawn ground's height, the airfield, forests (pure; unit-tested) |
| `src/world.js` | Sky, sun, environment map, terrain mesh and its painted texture, sea, airfield, trees, clouds |
| `src/plane.js` | The P-51D model and its moving parts |
| `src/cockpit.js` | The cockpit and its live instrument panel |
| `src/livery.js` | Paint schemes, painted on canvases; decals |
| `src/geom.js` | Lofting helpers (fuselages, wings, tails) |
| `src/enemies.js` | Enemy fighters and bombers, and their AI |
| `src/ground.js` | Vehicles, heavy flak (88 mm) and light flak (quad 20 mm) |
| `src/weapons.js` | Rounds, tracers, hit tests, lead computation |
| `src/ordnance.js` | Bombs and rockets: loadouts, models on the wings, flight, impact prediction (unit-tested) |
| `src/effects.js` | Low-poly smoke and fire, glows, explosions, flak bursts, debris, aircraft breaking apart |
| `src/scenery.js` | Villages, farms, trees; buildings and trees taking damage |
| `src/scars.js` | Bullet pocks, burn marks and craters on the ground |
| `src/soldiers.js` | Infantry: behaviour, wounds, instanced bodies |
| `src/gauges.js` | The floating instruments |
| `src/hud.js` | The HUD, radar, target boxes and the gunsight's lead reticle |
| `src/controls.js` | Touch stick, tilt, throttle, buttons, free look, keyboard |
| `src/missions.js` | The five missions |
| `src/audio.js` | Synthesized engine, wind, guns, hits, explosions |
| `src/updater.js` | Version, update check, background download, install (`AppUpdaterPlugin.java`) |
| `src/storage.js` | Settings and best scores |
