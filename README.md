# alpine-falcon-viaduct

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/romafitos/alpine-falcon-viaduct/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/romafitos/alpine-falcon-viaduct/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**ALPINE FALCON — Mountain Valley & Viaduct Aerobatics.** Fly a crimson-and-white rescue biplane
through Val Serena, a morning Alpine valley of snow peaks, pine slopes and the turquoise Lago
Turchese, crossed by a nine-arch stone railway viaduct. It is a browser flight game played with
keyboard and mouse, built on three.js and nothing else, with every model, texture and sound made
in code at load time. It runs fully offline from `game/index.html`.

![Chase view over Val Serena](screenshots/01_cover.jpg)

## What you do

- **Mission 1 — Viaduct & Peak Ring Slalom.** Take off from runway 36 and fly twelve glowing
  gates in order: emerald rings low over the lake, gold rings at the peaks, and two passes
  threaded through the viaduct's arches. You are scored on gates, clock, fuel left and hull,
  with a penalty every time you clip a ring rim. A split card pops up at the viaduct.
- **Mission 2 — Valley Airstrip Precision Landing.** You start on a short final with the
  gear still up, in a gusting crosswind. Lower the gear, follow the approach beacons and the
  PAPI lights, and put it down on the bars. A live landing-judge card shows glide path,
  centreline offset, sink rate and a forecast grade; after rollout you get a letter grade
  from sink rate, centreline, touchdown point and rollout.
- **Free Patrol** — the whole valley, no clock.

Fuel burns with throttle (climb power costs about four times cruise), and the hull takes
damage from hard touchdowns, rim clips, gear-up landings and scraping the terrain. Run dry or
break the hull and the sortie is over. The engine drone, wind, gear clunks, ring chimes and
warnings are all synthesised with WebAudio.

## Controls

| Input | Action |
| --- | --- |
| W / S or ↑ / ↓, mouse Y (click to lock) | Pitch |
| A / D or ← / →, mouse X | Roll |
| Q / E | Yaw (rudder) |
| R / F, Shift / Ctrl, mouse wheel | Throttle |
| V | Flaps (0 · 1 · 2) |
| B (hold) | Airbrake in the air, wheel brakes on the ground |
| G | Landing gear |
| X | White smoke trail |
| L | Auto-level assist on / off |
| N | Landing floodlight |
| C | Chase / cockpit view |
| P · Enter · M | Pause · restart · mission menu |

## Code layout

`game/js/` holds one module per job: `flight-physics.js` (lift, drag, thrust, stall, fuel,
ground contact, damage), `pilot-input.js`, `alpine-terrain.js`, `glacial-lake.js`,
`pine-forest.js`, `stone-viaduct.js`, `alpine-village.js`, `valley-airstrip.js`,
`biplane-mesh.js`, `mission-rings.js`, `landing-judge.js`, `mission-director.js`,
`cockpit-gauges.js`, `cockpit-hud.js`, `chase-camera.js`, `smoke-trail.js`,
`procedural-audio.js` and `main.js`, which wires them together. three.js sits in
`game/vendor/three/`; there is no build step.

## Run it

```sh
node serve.ts            # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes the entry output
```

Any static file server pointed at `game/` works as well.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
