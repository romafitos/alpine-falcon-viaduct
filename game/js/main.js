// main.js — boots Alpine Falcon and runs the frame loop.
// Wires the modules together: builds Val Serena (terrain, sky, forest, lake, viaduct,
// village, airstrip), the biplane with its live panel, the HUD, input, audio and smoke;
// runs the fixed-step physics and the mission each frame; handles the switch keys, the
// title/debrief panels, and the ?shot= screenshot poses.

import * as THREE from 'three';
import { bakeTerrain, buildTerrainMesh } from './alpine-terrain.js';
import { buildSkyAndLight, followSun } from './sky-and-light.js';
import { buildPineForest } from './pine-forest.js';
import { buildGlacialLake } from './glacial-lake.js';
import { buildViaduct } from './stone-viaduct.js';
import { buildVillage } from './alpine-village.js';
import { buildAirstrip } from './valley-airstrip.js';
import { buildBiplane } from './biplane-mesh.js';
import { createInstrumentPanel } from './cockpit-gauges.js';
import { createHud } from './cockpit-hud.js';
import { createPilotInput } from './pilot-input.js';
import { createChaseCamera } from './chase-camera.js';
import { createSmokeTrail } from './smoke-trail.js';
import { createAudio } from './procedural-audio.js';
import { stepAircraft, readout, STEP } from './flight-physics.js';
import { startMission, updateMission, endMission, refreshObjective } from './mission-director.js';
import { SHOTS, requestedShot } from './shot-director.js';
import { updateGlowSizes } from './glow-sprites.js';
import { createAircraftShadow } from './aircraft-shadow.js';

const params = new URLSearchParams(location.search);
// ?render=0 runs the full game loop, HUD and panel but skips the 3D draw: a physics-only
// mode for automated play tests on machines without a GPU.
const drawWorld = params.get('render') !== '0';
const worldCanvas = document.getElementById('world-canvas');
const renderer = new THREE.WebGLRenderer({ canvas: worldCanvas, antialias: true, preserveDrawingBuffer: !!params.get('shot') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * Number(params.get('scale') || 1));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;   // PCF with a blur radius (PCFSoft is gone in this three.js)

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 30000);

// --- world
bakeTerrain();
scene.add(buildTerrainMesh());
const sun = buildSkyAndLight(scene);
scene.add(buildPineForest());
const lake = buildGlacialLake();
const viaduct = buildViaduct();
const strip = buildAirstrip();
scene.add(lake, viaduct, buildVillage(), strip);

// --- aircraft and systems
const panel = createInstrumentPanel();
const falcon = buildBiplane(panel.texture);
scene.add(falcon.group);
// height-graded ground shadow: crisp map shadow near touchdown, a soft fading blob above
const groundShadow = createAircraftShadow();
scene.add(groundShadow.mesh);
const hud = createHud(document.getElementById('hud-canvas'));
hud.bakeMinimap();
const input = createPilotInput(worldCanvas);
const chase = createChaseCamera(camera);
const smoke = createSmokeTrail(scene);
const audio = createAudio();

const ui = {
  title: document.getElementById('title-screen'),
  debrief: document.getElementById('debrief'),
  debriefTitle: document.getElementById('debrief-title'),
  debriefLines: document.getElementById('debrief-lines'),
};

let mission = null, missionKind = 'slalom', paused = true, accumulator = 0, clock = 0, crashSounded = false, doneAt = -1;

function launch(kind) {
  if (mission) endMission(mission, scene);
  missionKind = kind;
  mission = startMission(kind, scene);
  smoke.clear();
  chase.reset();
  crashSounded = false; doneAt = -1;
  ui.title.classList.add('hidden');
  ui.debrief.classList.add('hidden');
  paused = false;
  if (!params.get('shot')) audio.start();
}

function showMenu() {
  paused = true;
  ui.debrief.classList.add('hidden');
  ui.title.classList.remove('hidden');
}

document.querySelectorAll('.mission-card').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); launch(b.dataset.mission); }));

function handleToggles(codes) {
  const s = mission.aircraft;
  for (const code of codes) {
    if (!ui.title.classList.contains('hidden')) {
      if (code === 'Digit1') launch('slalom');
      if (code === 'Digit2') launch('landing');
      if (code === 'Digit3') launch('free');
      continue;
    }
    switch (code) {
      case 'KeyG': s.gearDown = !s.gearDown; audio.toggle(); break;
      case 'KeyV': s.flaps = (s.flaps + 1) % 3; audio.toggle(); break;
      case 'KeyX': s.smoke = !s.smoke; audio.toggle(); break;
      case 'KeyL': s.assist = !s.assist; audio.toggle(); break;
      case 'KeyN': s.floodlight = !s.floodlight; audio.toggle(); break;
      case 'KeyC': chase.toggle(); break;
      case 'KeyP': paused = !paused; break;
      case 'Enter': launch(missionKind); break;
      case 'KeyM': showMenu(); break;
      default: break;
    }
  }
}

function showDebrief() {
  ui.debriefTitle.textContent = `${mission.title} — ${mission.success ? 'COMPLETE' : 'FAILED'}`;
  ui.debriefLines.innerHTML = '';
  for (const [k, v] of mission.debrief) {
    const row = document.createElement('div');
    const a = document.createElement('span'); a.textContent = k;
    const b = document.createElement('b'); b.textContent = v;
    row.append(a, b);
    ui.debriefLines.append(row);
  }
  ui.debrief.classList.remove('hidden');
}

const nozzleWorld = new THREE.Vector3();
const prevPos = new THREE.Vector3();

function renderFrame(dt) {
  const s = mission.aircraft;
  falcon.group.position.copy(s.pos);
  falcon.group.quaternion.copy(s.quat);
  const c = lastControls;
  falcon.animate(s, c, clock, dt);
  falcon.setCockpitView(chase.state.mode === 'cockpit');
  chase.update(s, falcon.group, dt);
  followSun(sun, s.pos);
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
  updateGlowSizes(camera.position);
  if (drawWorld) renderer.render(scene, camera);
  hud.draw({ r, s, m: mission, camera, t: clock, view: chase.state.mode, flags });
}

let lastControls = { pitch: 0, roll: 0, yaw: 0 };
let lastTime = performance.now();

let frameCount = 0;
function frame(now) {
  frameCount++;
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  const controls = input.poll(dt);
  handleToggles(controls.toggles);
  const s = mission.aircraft;
  if (!paused && !mission.done) {
    lastControls = controls;
    s.throttle = Math.max(0, Math.min(1, s.throttle + controls.throttleDelta));
    s.brake = controls.brake;
    s.airbrake = controls.brake && !s.onGround;
    accumulator += dt;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      prevPos.copy(s.pos);
      const wasGround = s.onGround;
      const gatesBefore = mission.course ? mission.course.current : 0;
      stepAircraft(s, controls);
      updateMission(mission, prevPos, s.simTime);
      if (!wasGround && s.onGround && s.lastTouchdown) audio.touchdown(s.lastTouchdown.sink > 2.6);
      if (mission.course && mission.course.current > gatesBefore) audio.gateChime();
      if (mission.done) break;
    }
  }
  if (!paused || mission.done) clock += dt;
  if (s.crashed && !crashSounded) { audio.crash(); crashSounded = true; }
  if (mission.done && doneAt < 0) doneAt = clock;
  if (mission.done && doneAt >= 0 && clock - doneAt > 1.6 && ui.debrief.classList.contains('hidden') && ui.title.classList.contains('hidden')) showDebrief();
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
  get mission() { return { kind: mission.kind, done: mission.done, success: mission.success, reason: mission.reason, score: mission.score, gate: mission.course ? mission.course.current : null, grade: mission.grade, objective: mission.objective, view: chase.state.mode }; },
};

// --- start: screenshot pose or the title screen over a parked aircraft
const shot = requestedShot();
if (shot) {
  const def = SHOTS[shot];
  launch(def.mission);
  paused = true;
  const extra = def.setup(mission);
  refreshObjective(mission);
  mission.aircraft.strobeHold = true;
  if (def.camOffset) chase.state.offset.set(...def.camOffset);
  if (def.camLook) { chase.state.lookAhead.set(...def.camLook); chase.state.flyby = true; }
  if (def.view === 'cockpit') chase.toggle();
  if (extra.trail) smoke.seedTrail(extra.trail);
  lastControls = { pitch: 0, roll: shot === 'cover' ? -0.3 : 0, yaw: 0 };
  clock = 12.3;
  let frames = 0;
  const still = () => {
    renderFrame(1 / 60);
    if (++frames < 4) requestAnimationFrame(still);
    else window.__shotReady = true;
  };
  requestAnimationFrame(still);
} else {
  mission = startMission('slalom', scene);
  showMenu();
  requestAnimationFrame(frame);
}
