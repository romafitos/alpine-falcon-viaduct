// mission-airstrip-landing.js — Mission 2: Valley Airstrip Precision Landing.
// Start on a 1.3 km final with the gear still up and a gusting crosswind. Lower the gear,
// set flaps, hold the 3.2° PAPI glide path and put the wheels on the aiming bars. A live
// judge card shows glide path, centreline, sink rate and the grade this touchdown would earn
// now; after the rollout scoreTouchdown() gives four 0–25 marks and a letter S/A/B/C/F.

import * as THREE from 'three';
import { VALLEY, createAircraft } from './flight-physics.js';
import { createSortie, absorbEvents, finishSortie } from './fuel-and-hull.js';

export function scoreTouchdown(td, stoppedOnRunway) {
  const { AIRSTRIP, AIMING_POINT_Z } = VALLEY.map;
  const band = (v, perfect, zero) => (v <= perfect ? 25 : v >= zero ? 0 : Math.round(25 * (1 - (v - perfect) / (zero - perfect))));
  const sinkFpm = td.sink * 196.85;
  const centre = Math.abs(td.x - AIRSTRIP.centerX);
  const fromAim = Math.abs(td.z - AIMING_POINT_Z);
  const marks = { sink: band(sinkFpm, 180, 650), centreline: band(centre, 1.5, 15), aimingPoint: band(fromAim, 25, 300), rollout: stoppedOnRunway ? 25 : 0 };
  if (!td.gear || !td.runway) { marks.centreline = 0; marks.aimingPoint = 0; }
  const total = marks.sink + marks.centreline + marks.aimingPoint + marks.rollout;
  const letter = total >= 92 ? 'S' : total >= 80 ? 'A' : total >= 65 ? 'B' : total >= 45 ? 'C' : 'F';
  return { ...marks, total, letter, sinkFpm, centre, fromAim };
}

const GLIDE_DEG = 3.2, START_FUEL = 9;

/** The live judge on short final: glide path vs PAPI, centreline, sink, forecast grade. */
export function updateLandingJudge(m) {
  const s = m.aircraft, { AIRSTRIP, AIMING_POINT_Z } = VALLEY.map;
  const fromAim = Math.max(1, s.pos.z - AIMING_POINT_Z);
  const glide = Math.atan2(s.pos.y - AIRSTRIP.elevation, fromAim) * 180 / Math.PI;
  const whites = [2.5, 2.9, 3.5, 3.9].filter((a) => glide > a).length;
  const off = s.pos.x - AIRSTRIP.centerX;
  const f = scoreTouchdown({ sink: Math.max(0, -s.vel.y) * 0.55, x: s.pos.x, z: AIMING_POINT_Z, gear: s.gearPosition > 0.9, runway: true }, true);
  m.summary = [
    ['Glide', `${glide.toFixed(1)}° ${whites}W${4 - whites}R`],
    ['Centreline', `${Math.abs(off).toFixed(1)} m ${off > 0 ? 'R' : 'L'}`],
    ['Sink rate', `${Math.round(-s.vel.y * 196.85)} fpm`],
    ['Gear · flaps', `${s.gearPosition > 0.9 ? 'DOWN' : 'UP'} · ${s.flaps}`],
    ['Threshold', `${Math.round(s.pos.z - AIRSTRIP.thresholdZ)} m`],
    ['Forecast', `${f.letter} · ${f.total}`],
  ];
  m.forecast = `${f.letter} · ${f.total}`;
  m.summaryTitle = 'LANDING JUDGE — LIVE';
  m.summaryUntil = undefined;
}

function refresh(m) {
  const s = m.aircraft, A = VALLEY.map.AIRSTRIP;
  m.target = new THREE.Vector3(A.centerX, A.elevation + 1, VALLEY.map.AIMING_POINT_Z);
  if (s.onGround) return;
  const toGo = s.pos.z - A.thresholdZ;
  m.objective = s.gearPosition < 0.5 ? `Gear UP — press G · ${(toGo / 1852).toFixed(1)} nm to threshold` : `Runway 36 · ${(toGo / 1852).toFixed(1)} nm · aim for the bars`;
  if (toGo < 2400) updateLandingJudge(m);
}

export const AIRSTRIP_LANDING = {
  kind: 'landing', title: 'Valley Airstrip Precision Landing',
  start() {
    const A = VALLEY.map.AIRSTRIP, dist = 1300, z = A.thresholdZ + dist;   // the valley wall rises just south of here
    const y = A.elevation + dist * Math.tan(GLIDE_DEG * Math.PI / 180) + 10;
    const s = createAircraft({ position: new THREE.Vector3(A.centerX - 40, y, z), headingDeg: 2, speed: 46, throttle: 0.42, fuel: START_FUEL, gearDown: false });
    const m = createSortie('landing', this.title, s, new THREE.Vector3(-5.5, 0, 1.2));   // crosswind from the east
    m.lines = () => (m.grade ? [['Sink rate', `${m.grade.sinkFpm.toFixed(0)} fpm (${m.grade.sink}/25)`], ['Centreline', `${m.grade.centre.toFixed(1)} m (${m.grade.centreline}/25)`],
      ['Aiming point', `${m.grade.fromAim.toFixed(0)} m (${m.grade.aimingPoint}/25)`], ['Rollout', `${m.grade.rollout}/25`], ['Grade', m.grade.letter]] : []);
    m.ledger = () => (m.grade ? [[`Sink ${m.grade.sinkFpm.toFixed(0)} fpm`, m.grade.sink * 100], [`Centreline ${m.grade.centre.toFixed(1)} m`, m.grade.centreline * 100],
      [`Aiming point ${m.grade.fromAim.toFixed(0)} m`, m.grade.aimingPoint * 100], ['Rollout on the strip', m.grade.rollout * 100], [`Hull ${s.hull.toFixed(0)}%`, Math.round(s.hull * 10)]] : []);
    m.bars = () => (m.grade ? { title: 'TOUCHDOWN MARKS /25', items: [['SINK', m.grade.sink], ['LINE', m.grade.centreline], ['AIM', m.grade.aimingPoint], ['ROLL', m.grade.rollout]].map(([label, value]) => ({ label, value, max: 25 })) } : null);
    refresh(m);
    m.objective = 'Gear down, flaps out — touch down on the aiming bars of runway 36';
    return m;
  },
  refresh,
  update(m, prev, t) {
    if (!absorbEvents(m, t, 0.45)) return;
    const s = m.aircraft, A = VALLEY.map.AIRSTRIP;
    if (s.onGround && s.lastTouchdown && s.vel.length() < 2.5) {
      const onStrip = Math.abs(s.pos.x - A.centerX) < A.width / 2 && s.pos.z > A.endZ && s.pos.z < A.thresholdZ;
      m.grade = scoreTouchdown(s.lastTouchdown, onStrip);
      m.score = m.grade.total * 100 + Math.round(s.hull * 10);
      finishSortie(m, m.grade.letter !== 'F', `Landing grade ${m.grade.letter}`);
    } else if (s.lastTouchdown) {
      m.objective = `Rolling out — brake (B). Touchdown ${(s.lastTouchdown.sink * 196.85).toFixed(0)} fpm`;
    } else refresh(m);
  },
  end() {},
};
