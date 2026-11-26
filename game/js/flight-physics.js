// flight-physics.js — the Alpine Falcon flight model.
// A fixed-step (120 Hz) rigid-body model: thrust that fades with airspeed, lift from angle
// of attack with a real stall break, drag from the clean airframe plus flaps, gear and the
// airbrake, side force from sideslip, and gravity. Control authority grows with dynamic
// pressure, so the biplane is mushy when slow and crisp when fast. The ground is the baked
// terrain: wheels roll and brake on the strip, a hard sink rate costs hull, and terrain,
// viaduct or belly strikes end the sortie. Fuel burns with throttle and climb.

import * as THREE from 'three';
import { terrainHeightAt } from './alpine-terrain.js';
import { viaductBlocks } from './stone-viaduct.js';
import { AIRSTRIP, WATER_LEVEL } from './valley-layout.js';
import { GEAR_CONTACT, BELLY_CONTACT } from './biplane-mesh.js';
import { clamp } from './seeded-noise.js';

export const STEP = 1 / 120;
const MASS = 850, GRAVITY = 9.81, WING_AREA = 18, AIR_DENSITY = 1.1;
const MAX_THRUST = 4300;
const CL0 = 0.15, CL_SLOPE = 5.2, STALL_ALPHA = 0.27;
const CD0 = 0.034, INDUCED_K = 0.06;
const MAX_RATE = { pitch: 1.15, roll: 2.5, yaw: 0.5 };
const REF_Q = 0.5 * AIR_DENSITY * 45 * 45;
export const KT = 1.943844, FT = 3.28084;

/** Creates a fresh aircraft state. */
export function createAircraft({ position, headingDeg = 0, speed = 0, throttle = 0, fuel = 40, gearDown = true, flaps = 0 }) {
  const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -headingDeg * Math.PI / 180);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
  return {
    pos: position.clone(), vel: fwd.multiplyScalar(speed), quat, omega: new THREE.Vector3(),
    throttle, flaps, gearDown, gearPosition: gearDown ? 1 : 0, airbrake: false, smoke: false, assist: true,
    floodlight: true, fuel, fuelCapacity: fuel, hull: 100, onGround: false, crashed: false, crashReason: '',
    simTime: 0, fuelBurned: 0, alpha: 0, gLoad: 1, stalled: false, lastTouchdown: null, events: [],
    wind: new THREE.Vector3(), brake: false,
  };
}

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
  if (alpha < STALL_ALPHA) return CL0 + CL_SLOPE * alpha + flapBoost;
  const peak = CL0 + CL_SLOPE * STALL_ALPHA + flapBoost;
  return Math.max(0.55, peak - (alpha - STALL_ALPHA) * 7);   // the stall break
}

function contactHeight(s) { return s.gearPosition > 0.9 ? GEAR_CONTACT : BELLY_CONTACT; }

function onRunway(x, z) {
  return Math.abs(x - AIRSTRIP.centerX) < AIRSTRIP.width / 2 + 4 && z < AIRSTRIP.thresholdZ + 60 && z > AIRSTRIP.endZ - 40;
}

function crash(s, reason) {
  if (s.crashed) return;
  s.crashed = true;
  s.crashReason = reason;
  s.hull = 0;
  s.throttle = 0;
  s.events.push({ type: 'crash', reason, at: s.pos.clone() });
}

function damage(s, amount, reason) {
  s.hull = Math.max(0, s.hull - amount);
  s.events.push({ type: 'damage', amount, reason });
  if (s.hull <= 0) crash(s, reason);
}

/** Handles the moment the wheels (or belly) meet the ground. */
function touchdown(s, ground) {
  const sink = Math.max(0, -s.vel.y);
  const { pitch, bank } = attitude(s);
  const runway = onRunway(s.pos.x, s.pos.z);
  const speed = s.vel.length();
  const td = { sink, bank, pitch, speed, x: s.pos.x, z: s.pos.z, runway, gear: s.gearPosition > 0.9, time: s.simTime };
  s.lastTouchdown = td;
  s.events.push({ type: 'touchdown', ...td });
  if (s.pos.y - contactHeight(s) < WATER_LEVEL + 0.2 && ground < WATER_LEVEL) { crash(s, 'Ditched in Lago Turchese'); return; }
  if (!td.gear) {
    if (sink > 4 || speed > 45) crash(s, 'Gear-up landing — belly slid into the meadow');
    else damage(s, 38, 'Gear-up landing');
    return;
  }
  if (Math.abs(bank) > 28) { crash(s, `Wingtip strike at ${Math.abs(bank).toFixed(0)}° of bank`); return; }
  if (pitch < -12) { crash(s, 'Nosed over on touchdown'); return; }
  if (sink > 6.8) { crash(s, `Hard landing at ${(sink * 196.85).toFixed(0)} fpm broke the gear`); return; }
  if (sink > 2.6) damage(s, (sink - 2.6) * 15, `Hard landing ${(sink * 196.85).toFixed(0)} fpm`);
  if (!runway) {
    if (speed > 38) crash(s, 'Rolled into rough ground too fast');
    else damage(s, 10, 'Off-strip landing on rough meadow');
  }
}

/** Advances the aircraft one fixed step with the pilot's control inputs (-1..1). */
export function stepAircraft(s, c, dt = STEP) {
  if (s.crashed) { s.vel.multiplyScalar(0.9); return; }
  s.simTime += dt;
  const { fwd, up, right } = bodyAxes(s);
  // gear motion
  const gearTarget = s.gearDown ? 1 : 0;
  s.gearPosition += clamp(gearTarget - s.gearPosition, -dt / 1.6, dt / 1.6);

  _air.copy(s.vel).sub(s.wind);
  const airspeed = _air.length();
  _airN.copy(_air).divideScalar(Math.max(airspeed, 0.001));
  _invQ.copy(s.quat).invert();
  const vb = _tmp.copy(_air).applyQuaternion(_invQ);
  const u = -vb.z;
  const alpha = airspeed > 3 ? Math.atan2(-vb.y, Math.max(u, 0.1)) : 0;
  const beta = airspeed > 3 ? Math.atan2(vb.x, Math.max(u, 0.1)) : 0;
  s.alpha = alpha;
  s.stalled = !s.onGround && alpha > STALL_ALPHA && airspeed > 5;
  const q = 0.5 * AIR_DENSITY * airspeed * airspeed;

  // forces
  _force.set(0, -MASS * GRAVITY, 0);
  const engineOk = s.fuel > 0 && s.hull > 0;
  const hullFactor = s.hull < 30 ? 0.7 : 1;
  const thrust = engineOk ? MAX_THRUST * s.throttle * Math.max(0.15, 1 - u / 105) * hullFactor : 0;
  _force.addScaledVector(fwd, thrust);
  if (airspeed > 1) {
    const cl = liftCoefficient(alpha, s.flaps);
    const liftDir = new THREE.Vector3().crossVectors(right, _airN).normalize();
    _force.addScaledVector(liftDir, q * WING_AREA * cl);
    const cd = CD0 + INDUCED_K * cl * cl + s.flaps * 0.014 + s.gearPosition * 0.012 + (s.airbrake ? 0.07 : 0) + (s.stalled ? 0.06 : 0);
    _force.addScaledVector(_airN, -q * WING_AREA * cd);
    _force.addScaledVector(right, -q * WING_AREA * 0.55 * beta);
  }

  // rotation: commanded rates scaled by dynamic pressure, plus weathervane stability
  const auth = clamp(q / REF_Q, 0.12, 1.35) * (s.hull < 30 ? 0.7 : 1);
  const att = attitude(s);
  let pitchCmd = c.pitch, rollCmd = c.roll, yawCmd = c.yaw;
  if (s.assist && !s.onGround) {
    if (Math.abs(c.roll) < 0.05) rollCmd = clamp(-att.bank / 35, -0.7, 0.7);
    if (Math.abs(c.pitch) < 0.05) pitchCmd = clamp(-s.vel.y / 10 - att.pitch / 60, -0.35, 0.35) + Math.abs(Math.sin(att.bank * Math.PI / 180)) * 0.25;
  }
  const target = new THREE.Vector3(
    pitchCmd * MAX_RATE.pitch * auth + (0.06 - alpha) * 2.2 * Math.min(auth, 1),
    -yawCmd * MAX_RATE.yaw * auth - beta * 2.4 * Math.min(auth, 1),
    -rollCmd * MAX_RATE.roll * auth,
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
  const acc = _force.divideScalar(MASS);
  s.vel.addScaledVector(acc, dt);
  s.gLoad = s.gLoad * 0.9 + 0.1 * (acc.dot(up) / GRAVITY + up.y);

  // ground and obstacles
  const ground = terrainHeightAt(s.pos.x, s.pos.z);
  const contact = contactHeight(s);
  if (s.onGround) {
    const N = MASS * GRAVITY - Math.max(0, _force.y * MASS);
    const speed = s.vel.length();
    const fwdFlat = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
    let along = s.vel.dot(fwdFlat);
    const decel = (0.025 + (s.brake || s.airbrake ? 0.42 : 0)) * GRAVITY * dt;
    along = along > 0 ? Math.max(0, along - decel) : Math.min(0, along + decel);
    const vy = s.vel.y;
    s.vel.copy(fwdFlat).multiplyScalar(along);
    s.vel.y = Math.max(0, vy);
    if (!onRunway(s.pos.x, s.pos.z) && speed > 8) { s.vel.multiplyScalar(0.995); if (Math.random() < 0.02) damage(s, 2, 'Rough ground'); }
    // keep the wings level and the tail down while rolling
    const flatQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-fwd.x, -fwd.z));
    const pitchNow = clamp(Math.asin(clamp(fwd.y, -1, 1)), 0, 0.22);
    flatQ.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchNow));
    s.quat.slerp(flatQ, 0.2);
    if (s.vel.y > 0.05 && s.pos.y > ground + contact + 0.05) s.onGround = false;
    void N;
  }
  s.pos.addScaledVector(s.vel, dt);
  const g2 = terrainHeightAt(s.pos.x, s.pos.z);
  if (s.pos.y - contact <= g2) {
    if (!s.onGround) {
      const steepTerrain = Math.abs(g2 - ground) > 2.5 && !onRunway(s.pos.x, s.pos.z);
      if (steepTerrain && s.vel.length() > 20) crash(s, 'Flew into the mountainside');
      else touchdown(s, g2);
      if (s.crashed) return;
      s.onGround = true;
    }
    s.pos.y = g2 + contact;
    if (s.vel.y < 0) s.vel.y = 0;
  } else if (s.onGround && s.pos.y - contact > g2 + 0.3) {
    s.onGround = false;
  }
  if (viaductBlocks(s.pos.x, s.pos.y, s.pos.z, 1.2)) crash(s, `Struck the Serena viaduct at ${(airspeed * KT).toFixed(0)} kt`);

  // structural limits
  if (airspeed > 84) damage(s, 5 * dt, 'Overspeed flutter');
  if (s.gLoad > 6 || s.gLoad < -3) damage(s, 7 * dt, 'Over-G stress');

  // fuel: base flow plus throttle, heavier while climbing at power
  if (engineOk) {
    const climb = Math.max(0, s.vel.y);
    const flow = 0.008 + 0.055 * Math.pow(s.throttle, 1.6) * (1 + 0.07 * climb);
    s.fuel = Math.max(0, s.fuel - flow * dt);
    s.fuelBurned += flow * dt;
    if (s.fuel === 0) s.events.push({ type: 'fuel-out' });
  }
}

/** Instrument readout for the HUD and the cockpit panel. */
export function readout(s) {
  const att = attitude(s);
  const ground = terrainHeightAt(s.pos.x, s.pos.z);
  const air = s.vel.clone().sub(s.wind).length();
  return {
    kt: air * KT, altFt: s.pos.y * FT, aglFt: Math.max(0, (s.pos.y - ground - contactHeight(s)) * FT),
    vsFpm: s.vel.y * 196.85, heading: att.heading, pitch: att.pitch, bank: att.bank,
    fuelPct: (s.fuel / s.fuelCapacity) * 100, fuelKg: s.fuel, hull: s.hull, throttle: s.throttle,
    flaps: s.flaps, gear: s.gearPosition, g: s.gLoad, stalled: s.stalled, aoaDeg: s.alpha * 180 / Math.PI,
  };
}
