// main.js — boots Alpine Falcon and runs it: the mission table and title keys, pilot input,
// the chase / cockpit camera, the fixed-step frame loop, the debrief, and the ?shot= poses
// that the four screenshots are rendered from. It binds the valley into VALLEY, so the
// gameplay modules (flight-physics, fuel-and-hull, the three missions) never touch scenery.

import * as THREE from 'three';
import { VALLEY, STEP, stepAircraft, readout, parkedOnStrip } from './flight-physics.js';
import { createSortie, absorbEvents, finishSortie, HAZARDS } from './fuel-and-hull.js';
import { VIADUCT_SLALOM, slalomGates } from './mission-viaduct-slalom.js';
import { AIRSTRIP_LANDING } from './mission-airstrip-landing.js';
import { GLACIER_SUPPLY_DROP, CRATES, predictImpact } from './mission-glacier-supply-drop.js';
import { loadLogbook, saveLogbook, recordSortie } from './pilot-career.js';
import { REFITS, applyRefits, offerRefits, fitRefit } from './hangar-refits.js';
import { renderHangar, gameCounts } from './hangar-screen.js';
import { renderDebrief } from './sortie-debrief.js';
import * as world from './valley-world.js';
import { buildBiplane, createSmokeTrail, createAircraftShadow, GEAR_CONTACT, BELLY_CONTACT, EYE_POINT } from './biplane-model.js';
import { createInstrumentPanel, createHud, createAudio, PANEL_DIALS } from './cockpit-instruments.js';

const MISSIONS = {
  slalom: VIADUCT_SLALOM, landing: AIRSTRIP_LANDING, supply: GLACIER_SUPPLY_DROP,
  free: {
    kind: 'free', title: 'Free Patrol',
    start() { const m = createSortie('free', this.title, parkedOnStrip(60), new THREE.Vector3(-1.5, 0, 1)); m.objective = 'Free patrol — explore Val Serena'; return m; },
    update(m, prev, t) { absorbEvents(m, t); }, refresh() {}, end() {},
  },
};
const TITLE_KEYS = { Digit1: 'slalom', Digit2: 'landing', Digit3: 'supply', Digit4: 'free' };
const MISSION_CARDS = [
  { kind: 'slalom', title: 'Viaduct & Peak Ring Slalom', blurb: '12 rings: under the viaduct arches, over the Falkenhorn saddle, home to the strip' },
  { kind: 'landing', title: 'Valley Airstrip Precision Landing', blurb: '1.3 km final in a gusting crosswind — sink, centreline, aim and rollout graded' },
  { kind: 'supply', title: 'Glacier Hut Supply Drop', blurb: 'Heavy take-off with 3 crates, drop them on the lit target before the clock runs out' },
  { kind: 'free', title: 'Free Patrol', blurb: 'Full tanks, no clock: loops, smoke, refuel on the strip' },
];
const REFIT_KEYS = { Digit1: 0, Digit2: 1, Digit3: 2 };

Object.assign(VALLEY, {
  heightAt: world.terrainHeightAt, blocks: world.viaductBlocks, map: world,
  gearContact: GEAR_CONTACT, bellyContact: BELLY_CONTACT, makeGlow: world.makeGlow,
});

// ---------------------------------------------------------------- pilot input
// Keys give smoothed axes (taps gentle, holds firm); with the pointer locked the mouse is a
// self-centring stick (up = nose down). Switch keys are reported once per press.
function createPilotInput(target) {
  const held = new Set(), pressed = [], mouse = { x: 0, y: 0, active: false }, axes = { pitch: 0, roll: 0, yaw: 0 };
  let wheel = 0;
  window.addEventListener('keydown', (e) => {
    if (!held.has(e.code)) pressed.push(e.code);
    held.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());
  target.addEventListener('click', () => { if (target.requestPointerLock) target.requestPointerLock(); });
  document.addEventListener('pointerlockchange', () => { mouse.active = document.pointerLockElement === target; mouse.x = mouse.y = 0; });
  window.addEventListener('mousemove', (e) => {
    if (!mouse.active) return;
    mouse.x = Math.max(-1, Math.min(1, mouse.x + e.movementX / 260));
    mouse.y = Math.max(-1, Math.min(1, mouse.y + e.movementY / 260));
  });
  window.addEventListener('wheel', (e) => { wheel += Math.sign(e.deltaY); }, { passive: true });
  const approach = (cur, want, dt) => { const d = want - cur; return cur + Math.sign(d) * Math.min(Math.abs(d), (Math.abs(want) > Math.abs(cur) ? 3.2 : 5.0) * dt); };
  const clamp1 = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
  function poll(dt) {
    const k = (code) => held.has(code);
    axes.pitch = approach(axes.pitch, (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0), dt);
    axes.roll = approach(axes.roll, (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0), dt);
    axes.yaw = approach(axes.yaw, (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0), dt);
    if (mouse.active) { mouse.x *= Math.exp(-dt * 1.6); mouse.y *= Math.exp(-dt * 1.6); }
    const throttleDelta = ((k('KeyR') || k('ShiftLeft') ? 1 : 0) - (k('KeyF') || k('ControlLeft') ? 1 : 0)) * 0.45 * dt - wheel * 0.05;
    wheel = 0;
    return {
      pitch: clamp1(axes.pitch + (mouse.active ? mouse.y : 0)), roll: clamp1(axes.roll + (mouse.active ? mouse.x : 0)), yaw: axes.yaw,
      throttleDelta, brake: k('KeyB'), toggles: pressed.splice(0),
    };
  }
  return { poll };
}

// ---------------------------------------------------------------- camera
// Chase: spring-damped behind and above, leaning into turns but never snapping, looking a
// little ahead of the nose. Cockpit: the pilot's eye, rigid with the airframe.
function createChaseCamera(camera) {
  const state = { mode: 'chase', pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), primed: false, offset: new THREE.Vector3(0, 4.2, 17), lookAhead: new THREE.Vector3(0, 4, -30) };
  const want = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3(), worldUp = new THREE.Vector3(0, 1, 0);
  function update(s, dt) {
    if (state.mode === 'cockpit') {
      camera.position.copy(EYE_POINT).applyQuaternion(s.quat).add(s.pos);
      look.set(0, 0.045, -1).applyQuaternion(s.quat).add(camera.position);
      camera.up.copy(up.set(0, 1, 0).applyQuaternion(s.quat));
      camera.lookAt(look);
      camera.fov = 80;
      camera.updateProjectionMatrix();
      return;
    }
    camera.fov = 60;
    camera.updateProjectionMatrix();
    want.copy(state.offset).applyQuaternion(s.quat).add(s.pos);
    want.y = Math.max(want.y, world.terrainHeightAt(want.x, want.z) + 3);
    look.copy(state.lookAhead).applyQuaternion(s.quat).add(s.pos);
    up.set(0, 1, 0).applyQuaternion(s.quat).lerp(worldUp, 0.55).normalize();
    if (!state.primed) { state.pos.copy(want); state.look.copy(look); state.up.copy(up); state.primed = true; }
    state.pos.lerp(want, 1 - Math.exp(-dt * 7));
    state.look.lerp(look, 1 - Math.exp(-dt * 12));
    state.up.lerp(up, 1 - Math.exp(-dt * 4)).normalize();
    camera.position.copy(state.pos);
    camera.up.copy(state.up);
    camera.lookAt(state.look);
  }
  return { update, state, toggle() { state.mode = state.mode === 'chase' ? 'cockpit' : 'chase'; state.primed = false; }, reset() { state.primed = false; } };
}

// ---------------------------------------------------------------- renderer and world
const params = new URLSearchParams(location.search);
const drawWorld = params.get('render') !== '0';   // ?render=0: full game loop without the 3D draw (GPU-less play tests)
const worldCanvas = document.getElementById('world-canvas');
const renderer = new THREE.WebGLRenderer({ canvas: worldCanvas, antialias: true, preserveDrawingBuffer: !!params.get('shot') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * Number(params.get('scale') || 1));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 30000);
world.bakeTerrain();
scene.add(world.buildTerrainMesh());
const sun = world.buildSkyAndLight(scene);
scene.add(world.buildPineForest());
const lake = world.buildGlacialLake(), viaduct = world.buildViaduct(), strip = world.buildAirstrip();
scene.add(lake, viaduct, world.buildVillage(), strip, world.buildGlacierHut());

const panel = createInstrumentPanel();
const falcon = buildBiplane(panel.texture);
scene.add(falcon.group);
const groundShadow = createAircraftShadow();   // crisp map shadow near touchdown, a soft fading blob above
scene.add(groundShadow.mesh);
const hud = createHud(document.getElementById('hud-canvas'));
hud.bakeMinimap();
const input = createPilotInput(worldCanvas);
const chase = createChaseCamera(camera);
const smoke = createSmokeTrail(scene);
const audio = createAudio();
const $ = (id) => document.getElementById(id);
const ui = { title: $('title-screen'), debrief: $('debrief') };
const book = loadLogbook();
let refitOffer = [];

// ---------------------------------------------------------------- mission flow
let mission = null, missionKind = 'slalom', paused = true, accumulator = 0, clock = 0, crashSounded = false, doneAt = -1;

function launch(kind) {
  if (mission) MISSIONS[mission.kind].end(mission, scene);
  missionKind = kind;
  mission = MISSIONS[kind].start(scene);
  applyRefits(mission.aircraft, book.refits);
  smoke.clear();
  chase.reset();
  crashSounded = false; doneAt = -1;
  ui.title.classList.add('hidden');
  ui.debrief.classList.add('hidden');
  document.body.classList.remove('on-screen');
  paused = false;
  if (!params.get('shot')) audio.start();
}

function boardCounts() {
  return gameCounts({ missions: Object.keys(MISSIONS).length, rings: slalomGates().length, crates: CRATES, hazards: HAZARDS.length, dials: PANEL_DIALS.length });
}

function showMenu() {
  paused = true;
  ui.debrief.classList.add('hidden');
  const cards = renderHangar(ui.title, MISSION_CARDS, book, boardCounts());
  cards.forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); launch(b.dataset.mission); }));
  ui.title.classList.remove('hidden');
  document.body.classList.add('on-screen');
}

/** Fits offered refit `i` (0–2) and redraws the debrief so the pick shows. */
function takeRefit(i) {
  const r = refitOffer[i];
  if (!r || !fitRefit(book.refits, r.id)) return;
  book.offers += 1;
  saveLogbook(book);
  refitOffer = [];
  mission.log.push({ t: clock, text: `REFIT FITTED — ${r.name.toUpperCase()}`, warn: false });
  audio.toggle();
  drawDebrief(lastEarned);
}

function handleToggles(codes) {
  const s = mission.aircraft;
  for (const code of codes) {
    if (!ui.title.classList.contains('hidden')) { if (TITLE_KEYS[code]) launch(TITLE_KEYS[code]); continue; }
    if (!ui.debrief.classList.contains('hidden') && code in REFIT_KEYS) { takeRefit(REFIT_KEYS[code]); continue; }
    switch (code) {
      case 'KeyG': s.gearDown = !s.gearDown; audio.toggle(); break;
      case 'KeyV': s.flaps = (s.flaps + 1) % 3; audio.toggle(); break;
      case 'KeyX': s.smoke = !s.smoke; audio.toggle(); break;
      case 'KeyL': s.assist = !s.assist; audio.toggle(); break;
      case 'KeyN': s.floodlight = !s.floodlight; audio.toggle(); break;
      case 'Space': case 'KeyK': if (MISSIONS[mission.kind].release?.(mission)) audio.toggle(); break;
      case 'KeyC': chase.toggle(); break;
      case 'KeyP': paused = !paused; break;
      case 'Enter': launch(missionKind); break;
      case 'KeyM': showMenu(); break;
      default: break;
    }
  }
}

let lastEarned = null;
function drawDebrief(earned) {
  const cards = renderDebrief(ui.debrief, mission, earned, refitOffer, { fitted: book.refits.length, total: REFITS.length });
  cards.forEach((b, i) => b.addEventListener('click', (e) => { e.stopPropagation(); takeRefit(i); }));
  ui.debrief.classList.remove('hidden');
  document.body.classList.add('on-screen');
}

function showDebrief() {
  lastEarned = recordSortie(book, mission);
  // a refit is offered after every completed scored sortie
  refitOffer = mission.success && mission.kind !== 'free' ? offerRefits(book.refits, book.sorties + book.offers * 7) : [];
  saveLogbook(book);
  drawDebrief(lastEarned);
}

const nozzleWorld = new THREE.Vector3(), prevPos = new THREE.Vector3();
let lastControls = { pitch: 0, roll: 0, yaw: 0 }, lastTime = performance.now(), frameCount = 0;

function renderFrame(dt) {
  const s = mission.aircraft;
  falcon.group.position.copy(s.pos);
  falcon.group.quaternion.copy(s.quat);
  falcon.animate(s, lastControls, clock, dt);
  falcon.setCockpitView(chase.state.mode === 'cockpit');
  chase.update(s, dt);
  world.followSun(sun, s.pos);
  groundShadow.update(s, falcon.shadowCasters);
  lake.userData.tick(clock);
  viaduct.userData.tick(clock);
  strip.userData.update(clock, camera.position, s.wind);
  nozzleWorld.copy(falcon.smokeNozzle).applyQuaternion(s.quat).add(s.pos);
  smoke.update(dt, nozzleWorld, s.vel, s.wind, s.smoke, s.crashed);
  smoke.setPixelScale(window.innerHeight);
  const r = readout(s);
  const flags = { smoke: s.smoke, assist: s.assist, floodlight: s.floodlight, flyby: chase.state.flyby === true };
  panel.draw(r, clock, flags);
  world.updateGlowSizes(camera.position);
  if (drawWorld) renderer.render(scene, camera);
  hud.draw({ r, s, m: mission, camera, t: clock, view: chase.state.mode, flags });
}

function frame(now) {
  frameCount++;
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  const controls = input.poll(dt);
  handleToggles(controls.toggles);
  const s = mission.aircraft, def = MISSIONS[mission.kind];
  if (!paused && !mission.done) {
    lastControls = controls;
    s.throttle = Math.max(0, Math.min(1, s.throttle + controls.throttleDelta));
    s.brake = controls.brake;
    s.airbrake = controls.brake && !s.onGround;
    accumulator += dt;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      prevPos.copy(s.pos);
      const wasGround = s.onGround, gatesBefore = mission.course ? mission.course.current : 0;
      stepAircraft(s, controls);
      def.update(mission, prevPos, s.simTime);
      if (!wasGround && s.onGround && s.lastTouchdown) audio.touchdown(s.lastTouchdown.sink > 2.6);
      if (mission.course && mission.course.current > gatesBefore) audio.gateChime();
      if (mission.done) break;
    }
  }
  if (!paused || mission.done) clock += dt;
  if (s.crashed && !crashSounded) { audio.crash(); crashSounded = true; }
  if (mission.done && doneAt < 0) doneAt = clock;
  if (mission.done && clock - doneAt > 1.6 && ui.debrief.classList.contains('hidden') && ui.title.classList.contains('hidden')) showDebrief();
  audio.update(s.throttle, s.vel.length(), s.stalled, s.fuel > 0 && !s.crashed);
  renderFrame(dt);
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

// read-only probe used by the automated play test
window.__falcon = {
  get frames() { return frameCount; },
  get state() { const s = mission.aircraft; return { ...readout(s), x: s.pos.x, y: s.pos.y, z: s.pos.z, onGround: s.onGround, crashed: s.crashed, crashReason: s.crashReason, fuelBurned: s.fuelBurned, simTime: s.simTime, smoke: s.smoke, gearDown: s.gearDown, lastTouchdown: s.lastTouchdown }; },
  get mission() {
    const m = mission;
    return { kind: m.kind, done: m.done, success: m.success, reason: m.reason, score: m.score, gate: m.course ? m.course.current : null, grade: m.grade, objective: m.objective, view: chase.state.mode,
      cratesLeft: m.cratesLeft ?? null, crates: m.crates ? m.crates.map((c) => ({ landed: c.landed, y: c.pos.y, age: c.age })) : null, drops: m.drops ?? null, debrief: m.debrief };
  },
  world: { strip: world.AIRSTRIP, hut: world.GLACIER_HUT, ground: world.terrainHeightAt },
  get dropSight() { return mission.kind === 'supply' && mission.cratesLeft > 0 ? predictImpact(mission) : null; },
  get career() { return { sorties: book.sorties, refits: [...book.refits], offer: refitOffer.map((r) => r.id), mods: { ...mission.aircraft.mods }, best: { ...book.best }, medals: { ...book.medals } }; },
  get screens() { return { board: !ui.title.classList.contains('hidden'), debrief: !ui.debrief.classList.contains('hidden'), stamp: ui.debrief.querySelector('.db-stamp')?.textContent ?? null, missionCards: ui.title.querySelectorAll('.mission-card').length, strip: [...ui.title.querySelectorAll('.hg-strip b')].map((b) => b.textContent) }; },
};

// ---------------------------------------------------------------- screenshot poses (?shot=)
// Each pose starts a real mission, puts the Falcon at a chosen moment of it and freezes the
// physics so the game's own renderer and HUD draw the frame; nothing is painted on later.
const DEG = Math.PI / 180;
function place(s, x, y, z, hdg, pitch, bank, speed) {
  s.pos.set(x, y, z);
  s.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -hdg * DEG)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch * DEG))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -bank * DEG));
  s.vel.set(0, 0, -speed).applyQuaternion(s.quat);
  s.onGround = false;
}
function flyGates(m, n) { m.course.current = n; m.course.rings.forEach((r, i) => { r.passed = i < n; }); }

const SHOTS = {
  cover: {
    // the last gate: the gold finish ring hangs over the north end of runway 36, the lit strip
    // runs on beyond it, and the Falcon banks gently in for the finish
    mission: 'slalom', view: 'chase', camOffset: [4.2, 3.0, 13.5], camLook: [0, 2, -40],
    setup(m) {
      const s = m.aircraft, A = world.AIRSTRIP;
      flyGates(m, 11);
      place(s, A.centerX + 3, A.elevation + 66, 420 - 120, 180, -3, -14, 50);
      Object.assign(s, { throttle: 0.74, gearDown: false, gearPosition: 0, fuel: 19.6, hull: 94, simTime: 238, gLoad: 1.1, alpha: 5 * DEG });
      m.time = 238; m.course.clips = 0; m.score = m.rescore(m, false);
      m.log.push({ t: 9999, text: '11 RINGS CLEAN ✓ · LAST RING: FINISH OVER THE STRIP', warn: false });
    },
  },
  supply: {
    // cockpit, Glacier Hut Supply Drop: one crate already on the target, two in the hold,
    // running in over the glacier shelf with the drop sight closing on the lit rings
    mission: 'supply', view: 'cockpit',
    setup(m) {
      const s = m.aircraft, H = world.GLACIER_HUT;
      place(s, H.targetX + 18, H.elevation + 44, H.targetZ + 240, 356, -3.5, -3, 42);
      Object.assign(s, { throttle: 0.55, gearDown: false, gearPosition: 0, fuel: 13.4, hull: 96, simTime: 138, gLoad: 1.0, alpha: 4 * DEG, payloadKg: 140 });
      m.time = 138;
      m.cratesLeft = 2; m.drops.push({ miss: 18, points: 712, label: 'ON TARGET' }); m.dropPoints = 712;
      m.score = 712 + Math.round(s.fuel * 60) + Math.round(s.hull * 15);
      m.log.push({ t: 9999, text: 'CRATE 1 ON TARGET — 18 m · +712', warn: false });
    },
  },
  approach: {
    // landing mission, short final: gear down, three green, the live judge card running
    mission: 'landing', view: 'chase', camOffset: [2.6, 2.6, 12], camLook: [0, 1, -40],
    setup(m) {
      const s = m.aircraft, A = world.AIRSTRIP;
      place(s, A.centerX + 1.5, A.elevation + 24, A.thresholdZ + 300, 0, -2.5, 4, 31);
      Object.assign(s, { throttle: 0.34, flaps: 2, gearDown: true, gearPosition: 1, floodlight: true, fuel: 6.8, hull: 100, simTime: 74, gLoad: 1.0, alpha: 5 * DEG });
      s.vel.y = -2.1;
      m.time = 74;
      m.log.push({ t: 9999, text: 'GEAR DOWN — 3 GREEN · FLAPS 2', warn: false });
    },
  },
  viaduct: {
    // lining up on arch 5 of the viaduct: camera high and a little left so the gold ring hangs
    // clear above the biplane, the arch and its piers framing both from about 60 m out
    mission: 'slalom', view: 'chase', camOffset: [-2.5, 8.5, 17.5], camLook: [0, -8, -60], flyby: true,
    setup(m) {
      const s = m.aircraft;
      flyGates(m, 2);
      place(s, world.archCenterX(4), world.ARCH_RING_Y - 3, world.VIADUCT.z + 61, 356, 3, 14, 55);
      Object.assign(s, { throttle: 0.85, gearDown: false, gearPosition: 0, fuel: 25.1, hull: 97, simTime: 72, gLoad: 1.2, alpha: 5 * DEG });
      m.time = 72; m.score = 2305;
      m.log.push({ t: 9999, text: 'THREAD THE CENTRE SPAN — RING IN THE ARCH', warn: false });
    },
    after(m) { m.summary = [['Gates flown', '2 / 12'], ['Split time', '1:12'], ['Rim clips', '0'], ['Fuel left', '25.1 kg'], ['Hull', '97%'], ['Score', '2,305']]; m.summaryTitle = 'SPLIT — SERENA VIADUCT'; },
  },
};

// the pilot logbook the board and debrief poses show: a few evenings of flying in Val Serena
function poseLogbook() {
  Object.assign(book, { sorties: 23, seconds: 7740, best: { slalom: 8710, landing: 9340, supply: 4120 }, medals: { slalom: 'silver', landing: 'silver', supply: 'silver' },
    stars: { slalom: 2, landing: 3, supply: 2 }, refits: ['long-range-tank', 'balanced-ailerons', 'ash-spars', 'oleo-struts'], offers: 4 });
}
Object.assign(SHOTS, {
  board: {
    // the mission board over the valley at dawn, the Falcon on the strip behind it
    mission: 'slalom', view: 'chase', camOffset: [-9, 3.2, -14], camLook: [0, 1.5, 0],
    setup(m) { const s = m.aircraft; Object.assign(s, { throttle: 0, simTime: 0 }); poseLogbook(); },
    screen() { showMenu(); },
  },
  debrief: {
    // the end of a clean slalom: 12 rings in 4:11 with one rim clip — a gold, a new best and
    // the ground crew's three refit offers
    mission: 'slalom', view: 'chase', camOffset: [6, 3, 14], camLook: [0, 2, -30],
    setup(m) {
      const s = m.aircraft, A = world.AIRSTRIP;
      poseLogbook();
      place(s, A.centerX, A.elevation + VALLEY.gearContact, A.thresholdZ - 300, 0, 0, 0, 0);
      s.onGround = true;
      flyGates(m, 12);
      const legs = [18, 24, 21, 19, 22, 17, 26, 23, 20, 19, 22, 20];
      m.splits = legs.map((_, i) => legs.slice(0, i + 1).reduce((a, b) => a + b, 0));
      m.course.clips = 1;
      Object.assign(s, { throttle: 0, fuel: 19.6, hull: 94, simTime: 251 });
      m.time = 251;
    },
    screen(m) { finishSortie(m, true, 'Course complete'); showDebrief(); },
  },
});

const shot = SHOTS[params.get('shot')] ? params.get('shot') : null;
if (shot) {
  const def = SHOTS[shot];
  launch(def.mission);
  paused = true;
  def.setup(mission);
  MISSIONS[mission.kind].refresh(mission, 12.3);
  def.after?.(mission);
  def.screen?.(mission);
  mission.aircraft.strobeHold = true;
  chase.state.offset.set(...def.camOffset ?? [0, 4.2, 17]);
  if (def.camLook) chase.state.lookAhead.set(...def.camLook);
  chase.state.flyby = !!def.flyby;
  if (def.view === 'cockpit') chase.toggle();
  lastControls = { pitch: 0, roll: shot === 'cover' ? -0.3 : 0, yaw: 0 };
  clock = 12.3;
  let frames = 0;
  const still = () => {
    renderFrame(1 / 60);
    if (++frames < 4) requestAnimationFrame(still);
    else window.__shotReady = true;
  };
  requestAnimationFrame(still);
} else if (params.get('pose') === 'hut-run') {
  // test pose for the play test: the supply sortie already airborne, 160 m out on a straight
  // run at the lit target, physics live — the pilot still has to time the release
  mission = MISSIONS.slalom.start(scene);
  launch('supply');
  const H = world.GLACIER_HUT;
  // in from the north over the hut shelf (ground ~470–490 m), the valley falls away south of it
  place(mission.aircraft, H.targetX, world.terrainHeightAt(H.targetX, H.targetZ) + 75, H.targetZ - 160, 180, 0, 0, 40);
  Object.assign(mission.aircraft, { throttle: 0.6, gearDown: false, gearPosition: 0 });
  requestAnimationFrame(frame);
} else {
  mission = MISSIONS.slalom.start(scene);
  showMenu();
  requestAnimationFrame(frame);
}
