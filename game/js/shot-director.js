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

export const SHOTS = {
  cover: {
    mission: 'slalom', view: 'chase', camOffset: [5, 5.6, 17],
    setup(m) {
      const s = m.aircraft;
      m.course.current = 9;
      m.course.rings.forEach((r, i) => { r.passed = i < 9; });
      const z = LAKE.centerZ + 420;
      place(s, LAKE.centerX + 90, 245, z, 172, -10, -30, 52);
      Object.assign(s, { throttle: 0.78, smoke: true, gearDown: true, gearPosition: 1, fuel: 17.6, hull: 88, simTime: 214 });
      m.time = 214; m.score = 5340;
      m.log.push({ t: 9999, text: 'PEAK RING — FALKENHORN SADDLE ✓ +500', warn: false });
      return { trail: trailBehind(s, 140, 1) };
    },
  },
  cockpit: {
    mission: 'slalom', view: 'cockpit',
    setup(m) {
      const s = m.aircraft;
      m.course.current = 6;
      m.course.rings.forEach((r, i) => { r.passed = i < 6; });
      place(s, AIRSTRIP.centerX - 30, 470, 420, 352, 1, -19, 47);
      Object.assign(s, { throttle: 0.92, gearDown: true, gearPosition: 1, fuel: 21.3, hull: 96, simTime: 151 });
      m.time = 151; m.score = 3960;
      return {};
    },
  },
  approach: {
    mission: 'landing', view: 'chase', camOffset: [3, 3.2, 17],
    setup(m) {
      const s = m.aircraft;
      const z = AIRSTRIP.thresholdZ + 330;
      place(s, AIRSTRIP.centerX + 1.5, AIRSTRIP.elevation + 27, z, 0, -2.5, 4, 31);
      Object.assign(s, { throttle: 0.34, flaps: 2, gearDown: true, gearPosition: 1, floodlight: true, fuel: 5.4, hull: 100, simTime: 74 });
      m.time = 74;
      m.objective = 'Runway 36 · 0.2 nm · on glide path — aim for the bars';
      m.log.push({ t: 9999, text: 'GEAR DOWN — 3 GREEN · FLAPS 2', warn: false });
      return {};
    },
  },
  viaduct: {
    mission: 'slalom', view: 'chase', camOffset: [-6, 0, 31], camLook: [0, 9, -20], summary: true,
    setup(m) {
      const s = m.aircraft;
      m.course.current = 3;
      m.course.rings.forEach((r, i) => { r.passed = i < 3; });
      const x = archCenterX(4);
      place(s, x - 2, ARCH_RING_Y - 3, VIADUCT.z - 1, 354, 2, 30, 55);
      Object.assign(s, { throttle: 0.85, smoke: false, gearDown: true, gearPosition: 1, fuel: 25.1, hull: 97, simTime: 78 });
      m.time = 78; m.score = 2805;
      m.log.push({ t: 9999, text: 'VIADUCT ARCH — CENTRE SPAN ✓ +500', warn: false });
      m.summary = [['Gates flown', '3 / 12'], ['Split time', '1:18'], ['Rim clips', '0'], ['Fuel left', '25.1 kg'], ['Hull', '97%'], ['Score', '2,805']];
      return {};
    },
  },
};

/** The shot name from the URL, or null. */
export function requestedShot() {
  const name = new URLSearchParams(location.search).get('shot');
  return name && SHOTS[name] ? name : null;
}
