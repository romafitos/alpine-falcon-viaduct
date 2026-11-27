// flight-physics.js — the Falcon's flight model, a fixed 120 Hz rigid-body step.
// Thrust that fades with airspeed, lift from angle of attack with a real stall break, drag
// from airframe, flaps, gear and airbrake, side force from sideslip, gravity on the whole
// weight (airframe + fuel + crates), and control authority that grows with dynamic
// pressure: mushy when slow, crisp when fast, sluggish when loaded. Ground roll, touchdown
// and every kind of damage are handed to fuel-and-hull.js. main.js binds the real valley
// into VALLEY, so no gameplay module imports scenery code.

import * as THREE from 'three';
import { burnFuel, crash, judgeTouchdown, roughGround, serviceAtStrip, stressAirframe } from './fuel-and-hull.js';

export const STALL_AOA = 0.27;
export const STEP = 1 / 120;
export const KT = 1.943844, FT = 3.28084;
/** The valley as the sim sees it (filled in by main.js): ground height, viaduct, strip, map. */
export const VALLEY = { heightAt: () => 0, blocks: () => false, map: null, gearContact: 1.92, bellyContact: 0.72, makeGlow: null };

const EMPTY_MASS = 830, GRAVITY = 9.81, WING_AREA = 18, AIR_DENSITY = 1.1;
const MAX_THRUST = 4300;
const CL0 = 0.15, CL_SLOPE = 5.2;
const CD0 = 0.034, INDUCED_K = 0.06;
const MAX_RATE = { pitch: 1.15, roll: 2.5, yaw: 0.5 };
const REF_Q = 0.5 * AIR_DENSITY * 45 * 45;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Creates a fresh aircraft state. payloadKg: supply crates in the hold. */
export function createAircraft({ position, headingDeg = 0, speed = 0, throttle = 0, fuel = 40, gearDown = true, flaps = 0, payloadKg = 0 }) {
  const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -headingDeg * Math.PI / 180);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
  return {
    pos: position.clone(), vel: fwd.multiplyScalar(speed), quat, omega: new THREE.Vector3(),
    throttle, flaps, gearDown, gearPosition: gearDown ? 1 : 0, airbrake: false, smoke: false, assist: true,
    floodlight: true, fuel, fuelCapacity: fuel, hull: 100, onGround: false, crashed: false, crashReason: '',
    simTime: 0, fuelBurned: 0, alpha: 0, gLoad: 1, stalled: false, lastTouchdown: null, events: [],
    wind: new THREE.Vector3(), brake: false, payloadKg,
    // hangar refits scale these (hangar-refits.js); 1 / 0 is the stock airframe
    mods: { roll: 1, lift: 1, thrust: 1, assist: 1, burn: 1, damage: 1, hardSink: 0, rough: 1 },
  };
}

/** An aircraft parked on the runway-36 threshold, engine idle, flaps 1. */
export function parkedOnStrip(fuel, payloadKg = 0) {
  const A = VALLEY.map.AIRSTRIP, z = A.thresholdZ - 20;
  const s = createAircraft({ position: new THREE.Vector3(A.centerX, VALLEY.heightAt(A.centerX, z) + VALLEY.gearContact, z), fuel, flaps: 1, payloadKg });
  s.onGround = true;
  return s;
}

/** All-up weight in kg. */
export function grossMass(s) { return EMPTY_MASS + s.fuel + s.payloadKg; }

const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _right = new THREE.Vector3();
const _air = new THREE.Vector3(), _airN = new THREE.Vector3(), _force = new THREE.Vector3();
const _tmp = new THREE.Vector3(), _invQ = new THREE.Quaternion(), _dq = new THREE.Quaternion();

/** Body axes of the aircraft in world space. */
export function bodyAxes(s) {
  _fwd.set(0, 0, -1).applyQuaternion(s.quat);
  _up.set(0, 1, 0).applyQuaternion(s.quat);
  _right.set(1, 0, 0).applyQuaternion(s.quat);
  return { fwd: _fwd, up: _up, right: _right };
}

/** Pitch, bank and heading in degrees, for the HUD and the assist. */
export function attitude(s) {
  const { fwd, up, right } = bodyAxes(s);
  const pitch = Math.asin(clamp(fwd.y, -1, 1)) * 180 / Math.PI;
  const bank = Math.atan2(-right.y, up.y) * 180 / Math.PI;
  let hdg = Math.atan2(fwd.x, -fwd.z) * 180 / Math.PI;
  if (hdg < 0) hdg += 360;
  return { pitch, bank, heading: hdg };
}

function liftCoefficient(alpha, flaps) {
  const flapBoost = flaps * 0.2;
  if (alpha < STALL_AOA) return CL0 + CL_SLOPE * alpha + flapBoost;
  const peak = CL0 + CL_SLOPE * STALL_AOA + flapBoost;
  return Math.max(0.55, peak - (alpha - STALL_AOA) * 7);   // the stall break
}

/** Height of the wheels (or the belly, gear up) below the aircraft origin. */
export function contactHeight(s) { return s.gearPosition > 0.9 ? VALLEY.gearContact : VALLEY.bellyContact; }

/** True when (x, z) is on the asphalt of runway 36 (with a little overrun). */
export function onRunway(x, z) {
  const A = VALLEY.map.AIRSTRIP;
  return Math.abs(x - A.centerX) < A.width / 2 + 4 && z < A.thresholdZ + 60 && z > A.endZ - 40;
}

/** Advances the aircraft one fixed step with the pilot's control inputs (-1..1). */
export function stepAircraft(s, c, dt = STEP) {
  if (s.crashed) { s.vel.multiplyScalar(0.9); return; }
  s.simTime += dt;
  const mass = grossMass(s);
  const { fwd, up, right } = bodyAxes(s);
  s.gearPosition += clamp((s.gearDown ? 1 : 0) - s.gearPosition, -dt / 1.6, dt / 1.6);

  _air.copy(s.vel).sub(s.wind);
  const airspeed = _air.length();
  _airN.copy(_air).divideScalar(Math.max(airspeed, 0.001));
  _invQ.copy(s.quat).invert();
  const vb = _tmp.copy(_air).applyQuaternion(_invQ);
  const u = -vb.z;
  const alpha = airspeed > 3 ? Math.atan2(-vb.y, Math.max(u, 0.1)) : 0;
  const beta = airspeed > 3 ? Math.atan2(vb.x, Math.max(u, 0.1)) : 0;
  s.alpha = alpha;
  s.stalled = !s.onGround && alpha > STALL_AOA && airspeed > 5;
  const q = 0.5 * AIR_DENSITY * airspeed * airspeed;

  // forces
  _force.set(0, -mass * GRAVITY, 0);
  const engineOk = s.fuel > 0 && s.hull > 0;
  const hullFactor = s.hull < 30 ? 0.7 : 1;
  const thrust = engineOk ? MAX_THRUST * s.mods.thrust * s.throttle * Math.max(0.15, 1 - u / 105) * hullFactor : 0;
  _force.addScaledVector(fwd, thrust);
  if (airspeed > 1) {
    const cl = liftCoefficient(alpha, s.flaps);
    const liftDir = new THREE.Vector3().crossVectors(right, _airN).normalize();
    _force.addScaledVector(liftDir, q * WING_AREA * cl * s.mods.lift);
    const cd = CD0 + INDUCED_K * cl * cl + s.flaps * 0.014 + s.gearPosition * 0.012 + (s.airbrake ? 0.07 : 0) + (s.stalled ? 0.06 : 0);
    _force.addScaledVector(_airN, -q * WING_AREA * cd);
    _force.addScaledVector(right, -q * WING_AREA * 0.55 * beta);
  }

  // rotation: commanded rates scaled by dynamic pressure, slowed by the weight of the load
  const auth = clamp(q / REF_Q, 0.12, 1.35) * (s.hull < 30 ? 0.7 : 1) * Math.sqrt(EMPTY_MASS / (EMPTY_MASS + s.payloadKg));
  const att = attitude(s);
  let pitchCmd = c.pitch, rollCmd = c.roll;
  if (s.assist && !s.onGround) {
    if (Math.abs(c.roll) < 0.05) rollCmd = clamp(-att.bank / 35 * s.mods.assist, -0.7, 0.7);
    if (Math.abs(c.pitch) < 0.05) pitchCmd = clamp(-s.vel.y / 10 - att.pitch / 60, -0.35, 0.35) + Math.abs(Math.sin(att.bank * Math.PI / 180)) * 0.25;
  }
  const target = new THREE.Vector3(
    pitchCmd * MAX_RATE.pitch * auth + (0.06 - alpha) * 2.2 * Math.min(auth, 1),
    -c.yaw * MAX_RATE.yaw * auth - beta * 2.4 * Math.min(auth, 1),
    -rollCmd * MAX_RATE.roll * s.mods.roll * auth,
  );
  if (s.stalled) { target.x -= 0.6; target.z += 0.25 * Math.sin(s.simTime * 1.7); }
  if (s.onGround) {
    target.z = 0; target.x = Math.max(target.x, -0.3);
    target.y = -c.yaw * 0.6 * clamp(airspeed / 8, 0, 1);
  }
  s.omega.lerp(target, 1 - Math.exp(-dt / 0.22));
  const angle = s.omega.length() * dt;
  if (angle > 0) {
    _dq.setFromAxisAngle(_tmp.copy(s.omega).normalize(), angle);
    s.quat.multiply(_dq).normalize();
  }

  // integrate translation
  const acc = _force.divideScalar(mass);
  s.vel.addScaledVector(acc, dt);
  s.gLoad = s.gLoad * 0.9 + 0.1 * (acc.dot(up) / GRAVITY + up.y);

  // ground roll: rolling friction, wheel brakes, wings held level, tail down
  const ground = VALLEY.heightAt(s.pos.x, s.pos.z);
  const contact = contactHeight(s);
  if (s.onGround) {
    const speed = s.vel.length();
    const fwdFlat = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
    let along = s.vel.dot(fwdFlat);
    const decel = (0.025 + (s.brake || s.airbrake ? 0.42 : 0)) * GRAVITY * dt;
    along = along > 0 ? Math.max(0, along - decel) : Math.min(0, along + decel);
    const vy = s.vel.y;
    s.vel.copy(fwdFlat).multiplyScalar(along);
    s.vel.y = Math.max(0, vy);
    if (!onRunway(s.pos.x, s.pos.z) && speed > 8) roughGround(s);
    const flatQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-fwd.x, -fwd.z));
    flatQ.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), clamp(Math.asin(clamp(fwd.y, -1, 1)), 0, 0.22)));
    s.quat.slerp(flatQ, 0.2);
    if (s.vel.y > 0.05 && s.pos.y > ground + contact + 0.05) s.onGround = false;
    serviceAtStrip(s, dt);
  }
  s.pos.addScaledVector(s.vel, dt);
  const g2 = VALLEY.heightAt(s.pos.x, s.pos.z);
  if (s.pos.y - contact <= g2) {
    if (!s.onGround) {
      const steepTerrain = Math.abs(g2 - ground) > 2.5 && !onRunway(s.pos.x, s.pos.z);
      if (steepTerrain && s.vel.length() > 20) crash(s, 'Flew into the mountainside');
      else judgeTouchdown(s, g2);
      if (s.crashed) return;
      s.onGround = true;
    }
    s.pos.y = g2 + contact;
    if (s.vel.y < 0) s.vel.y = 0;
  } else if (s.onGround && s.pos.y - contact > g2 + 0.3) {
    s.onGround = false;
  }
  if (VALLEY.blocks(s.pos.x, s.pos.y, s.pos.z, 1.2)) crash(s, `Struck the Serena viaduct at ${(airspeed * KT).toFixed(0)} kt`);
  stressAirframe(s, airspeed, dt);
  if (engineOk) burnFuel(s, dt);
}

/** Instrument readout for the HUD and the cockpit panel. */
export function readout(s) {
  const att = attitude(s);
  const ground = VALLEY.heightAt(s.pos.x, s.pos.z);
  const air = s.vel.clone().sub(s.wind).length();
  return {
    kt: air * KT, altFt: s.pos.y * FT, aglFt: Math.max(0, (s.pos.y - ground - contactHeight(s)) * FT),
    vsFpm: s.vel.y * 196.85, heading: att.heading, pitch: att.pitch, bank: att.bank,
    fuelPct: (s.fuel / s.fuelCapacity) * 100, fuelKg: s.fuel, hull: s.hull, throttle: s.throttle,
    flaps: s.flaps, gear: s.gearPosition, g: s.gLoad, stalled: s.stalled, aoaDeg: s.alpha * 180 / Math.PI,
    payloadKg: s.payloadKg,
  };
}
