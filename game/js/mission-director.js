// mission-director.js — the two sorties (and free patrol): setup, objectives, scoring.
// Slalom: take off from runway 36, fly twelve gates in order (under the viaduct, low over
// Lago Turchese, up across the Falkenhorn saddle, back through another arch) against the
// clock, scored on gates, time, fuel left, hull and rim clips. Precision landing: start on a
// 1.3 km final with the gear up in a gusting crosswind and get graded by landing-judge.js.

import * as THREE from 'three';
import { createAircraft } from './flight-physics.js';
import { buildRingCourse, checkRingPass, activeRing, paintCourse } from './mission-rings.js';
import { gradeLanding } from './landing-judge.js';
import { terrainHeightAt } from './alpine-terrain.js';
import { archCenterX, ARCH_RING_Y } from './stone-viaduct.js';
import { AIRSTRIP, VIADUCT, LAKE, SADDLE, valleyAxisX } from './valley-layout.js';
import { AIMING_POINT_Z } from './valley-airstrip.js';
import { GEAR_CONTACT } from './biplane-mesh.js';

export const MISSIONS = {
  slalom: { title: 'Viaduct & Peak Ring Slalom', fuel: 30 },
  landing: { title: 'Valley Airstrip Precision Landing', fuel: 9 },
  free: { title: 'Free Patrol', fuel: 60 },
};

function above(x, z, clearance, minY = 0) { return Math.max(minY, terrainHeightAt(x, z) + clearance); }

/** The slalom gates in flying order. */
export function slalomGates() {
  const ax = (z) => valleyAxisX(z);
  return [
    { x: AIRSTRIP.centerX, y: AIRSTRIP.elevation + 45, z: 430, label: 'Departure gate' },
    { x: ax(140) + 20, y: 68, z: 140, label: 'Village bend' },
    { x: archCenterX(4), y: ARCH_RING_Y, z: VIADUCT.z, r: 14, facing: [0, 0, -1], label: 'Viaduct arch — centre span' },
    { x: ax(-480), y: 70, z: -480, label: 'Gorge exit' },
    { x: LAKE.centerX + 250, y: 34, z: -880, label: 'Lake skim — east shore' },
    { x: LAKE.centerX - 40, y: 30, z: -1420, label: 'Lago Turchese' },
    { x: SADDLE.x + 250, y: above(SADDLE.x + 250, SADDLE.z + 250, 120), z: SADDLE.z + 250, r: 18, label: 'Falkenhorn climb' },
    { x: SADDLE.x, y: above(SADDLE.x, SADDLE.z, 70), z: SADDLE.z, r: 20, label: 'Peak ring — Falkenhorn saddle' },
    { x: LAKE.centerX - 380, y: 160, z: -1000, label: 'West shore descent' },
    { x: ax(-520) - 20, y: 90, z: -520, label: 'Back to the gorge' },
    { x: archCenterX(2), y: ARCH_RING_Y, z: VIADUCT.z, r: 14, facing: [0, 0, 1], label: 'Viaduct arch — west span' },
    { x: AIRSTRIP.centerX + 10, y: AIRSTRIP.elevation + 60, z: 420, label: 'Finish over the strip' },
  ];
}

/** Builds the state for a mission. Returns the mission object. */
export function startMission(kind, scene) {
  const def = MISSIONS[kind];
  const m = { kind, title: def.title, time: 0, score: 0, done: false, success: false, log: [], course: null, grade: null, debrief: [] };
  if (kind === 'landing') {
    const dist = 1300, z = AIRSTRIP.thresholdZ + dist;   // the valley wall rises just south of here
    const y = AIRSTRIP.elevation + dist * Math.tan(3.2 * Math.PI / 180) + 10;
    m.aircraft = createAircraft({ position: new THREE.Vector3(AIRSTRIP.centerX - 40, y, z), headingDeg: 2, speed: 46, throttle: 0.42, fuel: def.fuel, gearDown: false });
    m.windBase = new THREE.Vector3(-5.5, 0, 1.2);        // from the east, slightly from the north
    m.objective = 'Gear down, flaps out — touch down on the aiming bars of runway 36';
  } else {
    const z = AIRSTRIP.thresholdZ - 20;
    const y = terrainHeightAt(AIRSTRIP.centerX, z) + GEAR_CONTACT;
    m.aircraft = createAircraft({ position: new THREE.Vector3(AIRSTRIP.centerX, y, z), headingDeg: 0, speed: 0, throttle: 0, fuel: def.fuel, gearDown: true, flaps: 1 });
    m.aircraft.onGround = true;
    m.windBase = new THREE.Vector3(-1.5, 0, 1);
    if (kind === 'slalom') {
      m.course = buildRingCourse(slalomGates());
      scene.add(m.course.group);
      m.objective = 'Full throttle (R), rotate at 50 kt (S), fly gate 1';
    } else {
      m.objective = 'Free patrol — explore Val Serena';
    }
  }
  m.aircraft.wind.copy(m.windBase);
  return m;
}

/** Removes mission objects from the scene. */
export function endMission(m, scene) { if (m.course) scene.remove(m.course.group); }

function slalomScore(m) {
  const s = m.aircraft;
  const gates = m.course.current;
  const timeBonus = m.success ? Math.max(0, Math.round(4000 - m.time * 12)) : 0;
  return gates * 500 + timeBonus + Math.round(s.fuel * 60) + Math.round(s.hull * 15) - m.course.clips * 150;
}

/** Live landing judge on short final: glide path against the 3.2° PAPI, centreline offset,
 *  sink rate, and the grade this touchdown would earn if the wheels met the bars right now. */
export function updateLandingJudge(m) {
  const s = m.aircraft;
  const fromAim = Math.max(1, s.pos.z - AIMING_POINT_Z);
  const glide = Math.atan2(s.pos.y - AIRSTRIP.elevation, fromAim) * 180 / Math.PI;
  const whites = [2.5, 2.9, 3.5, 3.9].filter((a) => glide > a).length;
  const off = s.pos.x - AIRSTRIP.centerX;
  const forecast = gradeLanding({ sink: Math.max(0, -s.vel.y) * 0.55, x: s.pos.x, z: AIMING_POINT_Z, gear: s.gearPosition > 0.9, runway: true }, true);
  m.summary = [
    ['Glide', `${glide.toFixed(1)}° ${whites}W${4 - whites}R`],
    ['Centreline', `${Math.abs(off).toFixed(1)} m ${off > 0 ? 'R' : 'L'}`],
    ['Sink rate', `${Math.round(-s.vel.y * 196.85)} fpm`],
    ['Gear · flaps', `${s.gearPosition > 0.9 ? 'DOWN' : 'UP'} · ${s.flaps}`],
    ['Forecast', `${forecast.letter} · ${forecast.total}`],
  ];
  m.forecast = `${forecast.letter} · ${forecast.total}`;
  m.summaryTitle = 'LANDING JUDGE — LIVE';
  m.summaryUntil = undefined;
}

/** Re-states the objective line for the current gate. */
export function refreshObjective(m) {
  if (m.kind === 'landing' && !m.aircraft.onGround) updateLandingJudge(m);
  if (!m.course) return;
  paintCourse(m.course, m.time);
  const next = activeRing(m.course);
  if (next) m.objective = `Gate ${m.course.current + 1}/${m.course.rings.length} · ${next.label}`;
}

/** Advances the mission after a physics step (prev = position before the step). */
export function updateMission(m, prev, t) {
  if (m.done) return;
  const s = m.aircraft;
  m.time = s.simTime;
  // gusting wind
  const gust = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 1.9 + 1) * 0.3;
  s.wind.copy(m.windBase).multiplyScalar(1 + gust * (m.kind === 'landing' ? 0.45 : 0.2));

  for (const e of s.events.splice(0)) {
    if (e.type === 'damage' && e.amount >= 1) m.log.push({ t, text: `HULL −${e.amount.toFixed(0)}% ${e.reason}`, warn: true });
    if (e.type === 'touchdown') m.log.push({ t, text: `TOUCHDOWN ${(e.sink * 196.85).toFixed(0)} fpm`, warn: e.sink > 2.6 });
    if (e.type === 'fuel-out') m.log.push({ t, text: 'FUEL EXHAUSTED — engine stopped', warn: true });
    if (e.type === 'crash') finish(m, false, e.reason);
  }
  if (m.done) return;

  if (m.course) {
    const pass = checkRingPass(m.course, prev, s.pos);
    if (pass) {
      m.log.push({ t, text: `${pass.ring.label.toUpperCase()} ✓ +500${pass.clipped ? '  (rim clip −150)' : ''}`, warn: pass.clipped });
      if (pass.clipped) s.hull = Math.max(1, s.hull - 6);
      if (pass.ring.label.startsWith('Viaduct')) {
        const tm = `${Math.floor(m.time / 60)}:${String(Math.floor(m.time % 60)).padStart(2, '0')}`;
        m.summary = [['Gates flown', `${m.course.current} / ${m.course.rings.length}`], ['Split time', tm], ['Rim clips', String(m.course.clips)],
          ['Fuel left', `${s.fuel.toFixed(1)} kg`], ['Hull', `${s.hull.toFixed(0)}%`], ['Score', slalomScore(m).toLocaleString('en-US')]];
        m.summaryUntil = t + 5;
        m.summaryTitle = 'SPLIT — SERENA VIADUCT';
      }
    }
    paintCourse(m.course, t);
    const next = activeRing(m.course);
    m.score = slalomScore(m);
    if (next) m.objective = `Gate ${m.course.current + 1}/${m.course.rings.length} · ${next.label}`;
    else finish(m, true, 'Course complete');
  }
  if (m.kind === 'landing') {
    if (s.onGround && s.lastTouchdown && s.vel.length() < 2.5) {
      const onStrip = Math.abs(s.pos.x - AIRSTRIP.centerX) < AIRSTRIP.width / 2 && s.pos.z > AIRSTRIP.endZ && s.pos.z < AIRSTRIP.thresholdZ;
      m.grade = gradeLanding(s.lastTouchdown, onStrip);
      m.score = m.grade.total * 100 + Math.round(s.hull * 10);
      finish(m, m.grade.letter !== 'F', `Landing grade ${m.grade.letter}`);
    } else if (s.lastTouchdown && !m.grade) {
      m.provisional = gradeLanding(s.lastTouchdown, true);
      m.objective = `Rolling out — brake (B). Touchdown ${m.provisional.sinkFpm.toFixed(0)} fpm`;
    } else if (!s.onGround) {
      const toGo = s.pos.z - AIRSTRIP.thresholdZ;
      m.objective = s.gearPosition < 0.5 ? `Gear UP — press G · ${(toGo / 1852).toFixed(1)} nm to threshold` : `Runway 36 · ${(toGo / 1852).toFixed(1)} nm · aim for the bars`;
      if (toGo < 2400) updateLandingJudge(m);
    }
  }
  if (s.fuel <= 0 && s.onGround && s.vel.length() < 1 && !m.done) finish(m, false, 'Out of fuel');
}

function finish(m, success, reason) {
  m.done = true;
  m.success = success;
  m.reason = reason;
  const s = m.aircraft;
  if (m.course) m.score = slalomScore(m);
  const lines = [['Result', success ? reason : `FAILED — ${reason}`], ['Flight time', `${Math.floor(m.time / 60)}:${String(Math.floor(m.time % 60)).padStart(2, '0')}`]];
  if (m.course) lines.push(['Gates flown', `${m.course.current} / ${m.course.rings.length}`], ['Rim clips', String(m.course.clips)]);
  if (m.grade) lines.push(['Sink rate', `${m.grade.sinkFpm.toFixed(0)} fpm (${m.grade.sink}/25)`], ['Centreline', `${m.grade.centre.toFixed(1)} m (${m.grade.centreline}/25)`],
    ['Aiming point', `${m.grade.fromAim.toFixed(0)} m (${m.grade.aimingPoint}/25)`], ['Rollout', `${m.grade.rollout}/25`], ['Grade', m.grade.letter]);
  lines.push(['Fuel left', `${s.fuel.toFixed(1)} kg`], ['Hull', `${s.hull.toFixed(0)}%`], ['Score', String(m.score)]);
  m.debrief = lines;
}
