// shot-director.js — reproducible poses for the four screenshots (?shot=...).
// Each pose sets up a real mission, places the Falcon at a chosen point of that mission
// with a chosen attitude, gear, flaps and smoke, picks the view, and freezes the physics so
// the game's own renderer draws the frame. Nothing is painted over the render afterwards:
// the HUD on the shot is the HUD the game draws.

import * as THREE from 'three';
import { terrainHeightAt } from './alpine-terrain.js';
import { archCenterX, ARCH_RING_Y } from './stone-viaduct.js';
import { AIRSTRIP, VIADUCT, LAKE } from './valley-layout.js';

/** Orientation from heading / pitch / bank in degrees (bank right positive). */
export function attitudeQuat(headingDeg, pitchDeg, bankDeg) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -headingDeg * Math.PI / 180);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchDeg * Math.PI / 180));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -bankDeg * Math.PI / 180));
  return q;
}

function place(s, x, y, z, hdg, pitch, bank, speed) {
  s.pos.set(x, y, z);
  s.quat.copy(attitudeQuat(hdg, pitch, bank));
  s.vel.set(0, 0, -speed).applyQuaternion(s.quat);
  s.onGround = false;
}

/** A gently curving smoke path behind the aircraft, for shots with the trail on. */
function trailBehind(s, length, curve) {
  const path = [];
  const back = new THREE.Vector3(0, 0, 1).applyQuaternion(s.quat);
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(s.quat);
  for (let k = 0; k < length; k++) {
    const d = 6 + k * 1.6;
    const p = s.pos.clone().addScaledVector(back, d).addScaledVector(side, curve * d * d * 0.0004);
    p.y -= 0.4 + d * 0.004;
    path.push({ p, age: k * 0.035 });
  }
  return path.reverse();
}

const DEG = Math.PI / 180;

export const SHOTS = {
  cover: {
    // close chase (about 30% nearer than the default) so the Falcon, its prop disc and
    // wingtip strobes are the hero of the frame, with the gold gate and the runway ahead
    mission: 'slalom', view: 'chase', camOffset: [4.8, 2.6, 12.2],
    setup(m) {
      const s = m.aircraft;
      // gate 11 of 12: the next target is the ring hung in the viaduct's west arch, so the
      // gold box sits on the bridge ahead instead of beside the aircraft
      m.course.current = 10;
      m.course.rings.forEach((r, i) => { r.passed = i < 10; });
      const z = LAKE.centerZ + 420;
      place(s, LAKE.centerX + 90, 245, z, 172, -10, -30, 52);
      // a 30° banked turn pulling a little: 1.3 g at 6° angle of attack, gear stowed
      // smoke stays off here: at this close range the trail would pass the lens as a white blur
      Object.assign(s, { throttle: 0.78, smoke: false, gearDown: false, gearPosition: 0, fuel: 17.6, hull: 88, simTime: 214, gLoad: 1.3, alpha: 6 * DEG });
      m.time = 214; m.score = 5340;
      m.log.push({ t: 9999, text: 'BACK TO THE GORGE ✓ +500 · VIADUCT AHEAD', warn: false });
      return {};
    },
  },
  cockpit: {
    mission: 'slalom', view: 'cockpit',
    setup(m) {
      const s = m.aircraft;
      // early in the run (gate 2 of 12): over the village, the village-bend ring ahead, the
      // viaduct beyond it and the lake and the snowfields of Grand Serac on the horizon
      m.course.current = 1;
      m.course.rings.forEach((r, i) => { r.passed = i < 1; });
      place(s, VIADUCT.centerX + 70, 205, 600, 354, -8, -10, 50);
      Object.assign(s, { throttle: 0.82, gearDown: false, gearPosition: 0, fuel: 27.9, hull: 100, simTime: 41, gLoad: 1.1, alpha: 5 * DEG });
      m.time = 41; m.score = 640;
      return {};
    },
  },
  approach: {
    mission: 'landing', view: 'chase', camOffset: [3, 3.2, 17],
    setup(m) {
      const s = m.aircraft;
      const z = AIRSTRIP.thresholdZ + 330;
      place(s, AIRSTRIP.centerX + 1.5, AIRSTRIP.elevation + 27, z, 0, -2.5, 4, 31);
      // the only shot with the gear down: three green on short final
      Object.assign(s, { throttle: 0.34, flaps: 2, gearDown: true, gearPosition: 1, floodlight: true, fuel: 8.6, hull: 100, simTime: 74, gLoad: 1.0, alpha: 5 * DEG });
      m.time = 74;
      m.objective = 'Runway 36 · 0.2 nm · on glide path';
      m.log.push({ t: 9999, text: 'GEAR DOWN — 3 GREEN · FLAPS 2', warn: false });
      return {};
    },
  },
  viaduct: {
    // the Falcon lining up on arch 5 of the Serena viaduct: the chase camera sits high and a
    // little left so the gold ring hangs clear above the biplane instead of behind it, and
    // the arch, its piers and the neighbouring spans frame both from about 60 m out
    mission: 'slalom', view: 'chase', camOffset: [-2.5, 8.5, 17.5], camLook: [0, -8, -60], summary: true,
    setup(m) {
      const s = m.aircraft;
      m.course.current = 2;
      m.course.rings.forEach((r, i) => { r.passed = i < 2; });
      const x = archCenterX(4);
      // dead centre of the span, 61 m out (35 m further back than before), a gentle 14° bank
      place(s, x, ARCH_RING_Y - 3, VIADUCT.z + 61, 356, 3, 14, 55);
      Object.assign(s, { throttle: 0.85, smoke: false, gearDown: false, gearPosition: 0, fuel: 25.1, hull: 97, simTime: 72, gLoad: 1.2, alpha: 5 * DEG });
      m.time = 72; m.score = 2305;
      m.log.push({ t: 9999, text: 'THREAD THE CENTRE SPAN — RING IN THE ARCH', warn: false });
      m.summary = [['Gates flown', '2 / 12'], ['Split time', '1:12'], ['Rim clips', '0'], ['Fuel left', '25.1 kg'], ['Hull', '97%'], ['Score', '2,305']];
      return {};
    },
  },
};

/** The shot name from the URL, or null. */
export function requestedShot() {
  const name = new URLSearchParams(location.search).get('shot');
  return name && SHOTS[name] ? name : null;
}
