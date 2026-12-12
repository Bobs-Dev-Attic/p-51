# Changelog

## 0.6.0
- Bombs and rockets. Choose a loadout on the menu: two 500 lb bombs, six 5-inch HVAR rockets, both,
  guns only, or Auto (bombs and rockets on the ground-attack mission, guns only otherwise). They
  hang under the wings, and their weight and drag slow you until they're gone.
- BOMB drops one bomb at a time, from alternate wings; RKT fires a pair of rockets, which streak
  away on smoke trails. On a keyboard: X for a bomb, R for rockets.
- A BOMB pipper on the ground shows where a bomb would land if released now, and an RKT pipper
  shows where rockets would strike.
- Bombs blast a wide area and leave big craters; rockets are smaller but hit where you aim. Drop
  a bomb from too low and its blast will catch you too.

## 0.5.2
- Enemy gunfire is louder, carries further and stays sharper at a distance.
- An engine fire is now solid polygon flames licking back from the cowling, instead of a scatter
  of pixels. (Smoke and fire only dissolve now when the camera is right inside them.)
- Explosion, flak and muzzle flashes are solid polygon bursts too.

## 0.5.1
- The guns are louder than the engine now: they're turned up, and the engine drops back while
  you fire.

## 0.5.0
- The guns are recordings of the Mustang's six .50s: every burst sounds a little different, a long
  burst runs on seamlessly, and they stop when you let go.
- Enemy fighters and light flak are heard as distant, muffled gunfire from where they are.
- Flybys: enemy aircraft can be heard as they come and go: their engines rise in pitch as they
  close and drop as they pass (the Doppler effect), panned to their side, with a rush of air when
  one goes by close. Bombers drone deeper.

## 0.4.2
- The engine is now all recordings of a P-51: idle, taxi, cruise, climb and full power, blending
  from one to the next as you move the throttle. Cruise sounds different from the cockpit and
  from outside.
- A damaged engine sputters, more the worse the damage, and so does one about to run out of fuel
  or dying.

## 0.4.1
- The engine now sounds like a real P-51: a recording of one idling, pitched up as the revs rise,
  with the full-power roar coming in over it as you open the throttle. It's a little duller from
  the cockpit.

## 0.4.0
- The island is lived in: a dozen villages with houses, barns and churches, farms, hedgerows of
  broadleaf trees and bushes alongside the pine forests.
- The enemy holds the east of the island. Its villages are defended in every mission (except
  landing practice):
  - light flak: quadruple 20 mm guns that hose streams of tracer at low aircraft, the rounds
    bursting in small grey puffs;
  - heavy flak: 88s firing salvos of shells that burst in black clouds of differing size, some
    close, some wild; their crews are sharper on the ground-attack mission;
  - soldiers, who stroll about until you come in low, then scatter for cover and throw themselves
    flat, or kneel and fire at you. Strafed or caught in a blast they're wounded (and crawl) or
    killed.
- Everything can be damaged: gunfire chips at buildings until they collapse into burning rubble;
  explosions flatten and scorch trees, wreck buildings and throw soldiers; rounds pock the ground,
  and blasts leave craters and burn marks. You can also fly into a building.
- Crashes throw out far more debris: panels, ribs and pieces of engine that bounce, smoke and stay
  on the ground, and burning wreckage leaves burn marks where it lands.
- Things on the ground now sit exactly on the ground you see, instead of floating or sinking.

## 0.3.0
- Crashes break the aircraft apart: the propeller, engine, cockpit, wings and tail scatter,
  tumble, bounce, burn and smoke, and come to rest as wreckage (or sink, in the sea).
- Enemy aircraft break up too: a third of them are blown apart in the air, the rest go down
  burning and come apart where they hit.
- Smoke and fire are now solid low-poly puffs shaded with gradients: fire runs from white-hot
  through orange and red to sooty smoke, and smoke is lit lighter on top and darker beneath.
  Smoke you fly through dissolves instead of blocking the view.
- The rudder buttons are above the FIRE button.

## 0.2.0
- Floating gauges: an altimeter, an artificial horizon, a compass bubble and a fuel gauge over the
  view. Show or hide them with the GAUGES button (I on a keyboard) or in Options.
- Fuel: the tanks hold 269 gallons, and the engine burns about 50 an hour cruising and 170 at full
  throttle. The engine stops when they run dry, with a LOW FUEL warning first. Stop on the airfield
  to refuel.
- The stick stays in one place now, instead of following your thumb, with a small dead zone in the
  middle. The old floating stick is under Options → Stick position.

## 0.1.1
- The version and build number are always on screen (bottom left), as well as on the menu.
- Landscape only: the Android app was already locked to landscape; in a browser the game now goes
  full screen and locks to landscape on the first touch, and asks you to turn the phone sideways
  where it can't.
- Every change now bumps the version and is listed here (see CLAUDE.md).

## 0.1.0
First version.
- The P-51D Mustang built from code to the three-view: lofted fuselage with the belly scoop, bubble
  canopy, laminar wing with its root extension, moving ailerons, flaps, elevators and rudder,
  retracting gear and a four-blade propeller that blurs into a disc.
- Three paint schemes: natural metal with a checkered nose, olive drab with invasion stripes, and a
  Swedish J 26.
- A full cockpit: live instrument panel, K-14 gunsight, stick and throttle that move with yours.
- A flight model with lift, drag, stalls, compressibility, a supercharged Merlin's power curve,
  take-offs and landings on a tail-wheel undercarriage.
- An island to fly over: farmland, forests, a river valley, mountains, the sea, clouds and an airfield.
- Five missions: free flight, dogfight waves, bomber intercept, ground attack, landing practice.
- Touch stick or tilt steering, throttle lever, rudder pedals, keyboard in a browser.
- Synthesized engine, wind, guns, hits and explosions.
- Updates itself: checks GitHub for a new build at every launch, downloads it in the background and
  installs it with one tap.
