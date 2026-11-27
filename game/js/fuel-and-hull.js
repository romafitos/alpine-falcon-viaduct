// fuel-and-hull.js — what a sortie costs and what it can survive.
// Fuel flow rises steeply with throttle, with climb rate and with the crates in the hold;
// the hull takes damage from hard touchdowns, gear-up landings, rough ground, over-G and
// overspeed flutter, rim clips and terrain strikes, and a wreck or a dry tank ends the
// sortie. Stopped on runway 36 with the engine idle, the ground crew refuels and patches
// the hull. It also keeps the sortie log and writes the debrief every mission shares.

import { VALLEY, attitude, onRunway, contactHeight } from './flight-physics.js';

export const FUEL_BURN_PER_THROTTLE = 0.055;
/** Everything that can hurt the airframe, as the hangar board lists it. */
export const HAZARDS = ['hard landing', 'gear-up landing', 'rough meadow', 'over-G', 'overspeed flutter', 'ring rim clip', 'terrain strike'];
const IDLE_BURN = 0.008, CLIMB_BURN = 0.07, LOAD_BURN = 1.0 / 850;   // per m/s of climb, per kg carried
const HARD_SINK = 2.6, BREAK_SINK = 6.8;                                // m/s at touchdown
const REFUEL_RATE = 1.6, REPAIR_RATE = 4;                               // kg/s, %/s on the strip

/** Fuel flow for one step: base + throttle^1.6, more while climbing and while loaded. */
export function burnFuel(s, dt) {
  const climb = Math.max(0, s.vel.y);
  const flow = (IDLE_BURN + FUEL_BURN_PER_THROTTLE * Math.pow(s.throttle, 1.6) * (1 + CLIMB_BURN * climb)) * (1 + s.payloadKg * LOAD_BURN) * s.mods.burn;
  s.fuel = Math.max(0, s.fuel - flow * dt);
  s.fuelBurned += flow * dt;
  if (s.fuel === 0) s.events.push({ type: 'fuel-out' });
}

export function crash(s, reason) {
  if (s.crashed) return;
  s.crashed = true;
  s.crashReason = reason;
  s.hull = 0;
  s.throttle = 0;
  s.events.push({ type: 'crash', reason, at: s.pos.clone() });
}

export function damage(s, amount, reason) {
  amount *= s.mods.damage;
  s.hull = Math.max(0, s.hull - amount);
  s.events.push({ type: 'damage', amount, reason });
  if (s.hull <= 0) crash(s, reason);
}

/** The moment the wheels (or the belly) meet the ground: sink, bank, pitch and surface decide. */
export function judgeTouchdown(s, ground) {
  const sink = Math.max(0, -s.vel.y);
  const { pitch, bank } = attitude(s);
  const runway = onRunway(s.pos.x, s.pos.z);
  const speed = s.vel.length();
  const td = { sink, bank, pitch, speed, x: s.pos.x, z: s.pos.z, runway, gear: s.gearPosition > 0.9, time: s.simTime };
  s.lastTouchdown = td;
  s.events.push({ type: 'touchdown', ...td });
  const water = VALLEY.map.WATER_LEVEL;
  if (s.pos.y - contactHeight(s) < water + 0.2 && ground < water) { crash(s, 'Ditched in Lago Turchese'); return; }
  if (!td.gear) {
    if (sink > 4 || speed > 45) crash(s, 'Gear-up landing — belly slid into the meadow');
    else damage(s, 38, 'Gear-up landing');
    return;
  }
  if (Math.abs(bank) > 28) { crash(s, `Wingtip strike at ${Math.abs(bank).toFixed(0)}° of bank`); return; }
  if (pitch < -12) { crash(s, 'Nosed over on touchdown'); return; }
  if (sink > BREAK_SINK) { crash(s, `Hard landing at ${(sink * 196.85).toFixed(0)} fpm broke the gear`); return; }
  if (sink > HARD_SINK + s.mods.hardSink) damage(s, (sink - HARD_SINK - s.mods.hardSink) * 15, `Hard landing ${(sink * 196.85).toFixed(0)} fpm`);
  if (!runway) {
    if (speed > 38) crash(s, 'Rolled into rough ground too fast');
    else damage(s, 10 * s.mods.rough, 'Off-strip landing on rough meadow');
  }
}

/** Rolling fast over meadow shakes the airframe. */
export function roughGround(s) {
  s.vel.multiplyScalar(0.995);
  if (Math.random() < 0.02) damage(s, 2 * s.mods.rough, 'Rough ground');
}

/** Overspeed flutter above ~163 kt and over-G past +6 / -3 eat the hull. */
export function stressAirframe(s, airspeed, dt) {
  if (airspeed > 84) damage(s, 5 * dt, 'Overspeed flutter');
  if (s.gLoad > 6 || s.gLoad < -3) damage(s, 7 * dt, 'Over-G stress');
}

/** Stopped on the asphalt at idle: the ground crew tops up the tank and patches the hull. */
export function serviceAtStrip(s, dt) {
  if (s.vel.length() > 1.2 || s.throttle > 0.1 || !onRunway(s.pos.x, s.pos.z)) { s.servicing = false; return; }
  if (s.fuel >= s.fuelCapacity && s.hull >= 100) return;
  if (!s.servicing) s.events.push({ type: 'service' });
  s.servicing = true;
  s.fuel = Math.min(s.fuelCapacity, s.fuel + REFUEL_RATE * dt);
  s.hull = Math.min(100, s.hull + REPAIR_RATE * dt);
}

/** mm:ss */
export function clockText(t) { return `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`; }

/** A new sortie record shared by every mission. */
export function createSortie(kind, title, aircraft, windBase) {
  aircraft.wind.copy(windBase);
  return { kind, title, aircraft, windBase, time: 0, score: 0, done: false, success: false, log: [], grade: null, debrief: [], objective: '', pips: null, target: null };
}

/** Gusting wind, then the aircraft's events turned into log lines; a crash ends the sortie. */
export function absorbEvents(m, t, gustiness = 0.2) {
  const s = m.aircraft;
  m.time = s.simTime;
  const gust = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 1.9 + 1) * 0.3;
  s.wind.copy(m.windBase).multiplyScalar(1 + gust * gustiness);
  for (const e of s.events.splice(0)) {
    if (e.type === 'damage' && e.amount >= 1) m.log.push({ t, text: `HULL −${e.amount.toFixed(0)}% ${e.reason}`, warn: true });
    if (e.type === 'touchdown') m.log.push({ t, text: `TOUCHDOWN ${(e.sink * 196.85).toFixed(0)} fpm`, warn: e.sink > HARD_SINK });
    if (e.type === 'fuel-out') m.log.push({ t, text: 'FUEL EXHAUSTED — engine stopped', warn: true });
    if (e.type === 'service') m.log.push({ t, text: 'GROUND CREW — refuelling and patching the hull', warn: false });
    if (e.type === 'crash') finishSortie(m, false, e.reason);
  }
  if (!m.done && s.fuel <= 0 && s.onGround && s.vel.length() < 1) finishSortie(m, false, 'Out of fuel');
  return !m.done;
}

/** Ends the sortie and writes the debrief: result, time, the mission's own lines, fuel, hull, score. */
export function finishSortie(m, success, reason) {
  if (m.done) return;
  m.done = true;
  if (m.rescore) m.score = m.rescore(m, success);
  const lines = m.lines ? m.lines(m) : [];
  m.success = success;
  m.reason = reason;
  const s = m.aircraft;
  m.debrief = [['Result', success ? reason : `FAILED — ${reason}`], ['Flight time', clockText(m.time)], ...lines,
    ['Fuel left', `${s.fuel.toFixed(1)} kg`], ['Hull', `${s.hull.toFixed(0)}%`], ['Score', m.score.toLocaleString('en-US')]];
}
