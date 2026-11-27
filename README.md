# alpine-falcon-viaduct

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/romafitos/alpine-falcon-viaduct/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/romafitos/alpine-falcon-viaduct/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**ALPINE FALCON — Mountain Valley & Viaduct Aerobatics.** Fly a crimson-and-white rescue biplane
through Val Serena, a morning Alpine valley of snow peaks, pine slopes and the turquoise Lago
Turchese, crossed by a nine-arch stone railway viaduct. It is a browser flight game played with
keyboard and mouse, built on three.js and nothing else, with every model, texture and sound made
in code at load time. It runs fully offline from `game/index.html`.

![Chase view over Val Serena: the last ring over the strip](screenshots/01_cover.jpg)

![The mission board and pilot logbook](screenshots/02_mission_board.jpg)

![Sortie debrief: grade, ledger, ring splits and the refit offer](screenshots/04_sortie_debrief.jpg)

## What you do

- **1 — Viaduct & Peak Ring Slalom.** Take off from runway 36 and fly twelve glowing
  gates in order: emerald rings low over the lake, gold rings at the peaks, two passes
  threaded through the viaduct's arches, and a finish gate over the strip. Scored on gates,
  clock, fuel left and hull, with a penalty for every ring-rim clip. A split card pops up at
  the viaduct.
- **2 — Valley Airstrip Precision Landing.** You start on a short final with the gear still
  up, in a gusting crosswind. Lower the gear, follow the approach beacons and the PAPI lights,
  and put it down on the bars. A live landing-judge card shows glide path, centreline, sink
  rate and a forecast grade; after rollout you get a letter grade from sink rate, centreline,
  touchdown point and rollout.
- **3 — Glacier Hut Supply Drop.** Take off heavy with three 70 kg crates for Rifugio Falco,
  a mountain hut on the glacier shelf above the valley. The load raises fuel burn and slows
  the climb. Drop the crates with Space or K onto the lit target rings before the 5-minute
  clock runs out. Each crate falls on a ballistic arc, opens its chute after a second and
  drifts with the wind; a drop sight predicts the impact point. Scored on accuracy (bullseye
  under 10 m), time left, fuel and hull. You need two crates within 70 m to succeed.
- **4 — Free Patrol.** The whole valley, no clock.

Fuel burns with throttle and weight (climb power costs about four times cruise, and the
crates add more). The hull takes damage from overstress, hard touchdowns, rim clips, gear-up
landings and scraping the terrain. Stop on the runway at idle to refuel and patch the hull.
Run dry or break the hull and the sortie is over; the debrief lists score, fuel and hull. The
engine drone, wind, gear clunks, ring chimes and warnings are all synthesised with WebAudio.

## Hangar, medals and refits

The game opens on the **mission board**: each mission card shows your bronze, silver and gold
medals, your best score and the par time, next to a pilot logbook (sorties flown, hours,
stars, medals and the refits fitted to your Falcon). The logbook is kept in the browser, so
it carries over between evenings.

Every sortie ends on a **debrief**: a letter grade from S to F, the score line by line, three
stars (complete the mission, beat par, bring the hull home above 90%) and a chart of the
mission's own numbers: ring splits for the slalom, the four touchdown marks for the landing,
points per crate for the drop. After a successful sortie the ground crew offers **three
refits, pick one** (keys 1–3). There are nine, six common and three rare: a long-range
tank, ash wing spars, balanced ailerons, oleo struts, lean mixture jets, a steel tail skid,
wide-chord flaps, a cowled radial and a gyro wing-leveller. Each changes the real aircraft
for every later sortie (fuel load, thrust, lift, roll rate, fuel burn, damage taken, how hard
a touchdown the gear forgives), so the order you fit them changes how the next mission flies.

## Controls

| Input | Action |
| --- | --- |
| W / S or ↑ / ↓, mouse Y (click to lock) | Pitch |
| A / D or ← / →, mouse X | Roll |
| Q / E | Yaw (rudder) |
| R / F, Shift / Ctrl, mouse wheel | Throttle |
| V | Flaps (0 · 1 · 2) |
| B (hold) | Airbrake in the air, wheel brakes on the ground |
| Space / K | Drop a supply crate (mission 3) |
| G | Landing gear |
| X | White smoke trail |
| L | Auto-level assist on / off |
| N | Landing floodlight |
| C | Chase / cockpit view |
| 1 · 2 · 3 · 4 | Pick a mission on the mission board |
| 1 · 2 · 3 (debrief) | Fit one of the three offered refits |
| P · Enter · M | Pause · restart · mission menu |

## Code layout

`game/js/` holds 30 modules with one job each, and `main.js` imports the gameplay first:

- `flight-physics.js`: lift, drag, thrust, stall and ground contact, scaled by the fitted refits.
- `fuel-and-hull.js`: fuel burn by throttle and weight, hull damage, the hazard table, and refuel and repair at the strip.
- One file per mission: `mission-viaduct-slalom.js`, `mission-airstrip-landing.js` and `mission-glacier-supply-drop.js`, each with its own score ledger and chart.
- `pilot-career.js`: the logbook, medal bars and par times, grades and stars.
- `hangar-refits.js`: the nine refits, the seeded pick-1-of-3 offer and how each changes the aircraft.
- `hangar-screen.js` and `sortie-debrief.js`: the mission board and the debrief screen.

The scenery and presentation follow, each split into a folder behind one entry file:

- `valley-world.js` → `world/`: seeded noise, the valley map, light sprites, terrain, sky and sun, pine forest, glacial lake, stone viaduct, village and airstrip.
- `biplane-model.js` → `aircraft/`: the biplane mesh, its doped-fabric materials, the smoke trail and the ground shadow.
- `cockpit-instruments.js` → `cockpit/`: the six-dial panel, the HUD and the engine audio.

`main.js` holds the mission table, pilot input, camera, screenshot poses and frame loop.
three.js sits in `game/vendor/three/`; there is no build step.

## Run it

```sh
node serve.ts            # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes the entry output
```

Any static file server pointed at `game/` works as well.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
