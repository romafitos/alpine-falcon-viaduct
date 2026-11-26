// landing-judge.js — grades a precision landing on Val Serena strip.
// Four marks: sink rate at touchdown, distance from the centreline, distance from the
// aiming-point bars, and whether the rollout stopped on the asphalt. Each mark is 0–25;
// the sum gives a letter grade the debrief and HUD show.

import { AIRSTRIP } from './valley-layout.js';
import { AIMING_POINT_Z } from './valley-airstrip.js';

function band(value, perfect, zero) {
  if (value <= perfect) return 25;
  if (value >= zero) return 0;
  return Math.round(25 * (1 - (value - perfect) / (zero - perfect)));
}

/** touchdown: {sink m/s, x, z, gear, runway}; stoppedOnRunway: bool. */
export function gradeLanding(touchdown, stoppedOnRunway) {
  const sinkFpm = touchdown.sink * 196.85;
  const centre = Math.abs(touchdown.x - AIRSTRIP.centerX);
  const fromAim = Math.abs(touchdown.z - AIMING_POINT_Z);
  const marks = {
    sink: band(sinkFpm, 180, 650),
    centreline: band(centre, 1.5, 15),
    aimingPoint: band(fromAim, 25, 300),
    rollout: stoppedOnRunway ? 25 : 0,
  };
  if (!touchdown.gear || !touchdown.runway) { marks.centreline = 0; marks.aimingPoint = 0; }
  const total = marks.sink + marks.centreline + marks.aimingPoint + marks.rollout;
  const letter = total >= 92 ? 'S' : total >= 80 ? 'A' : total >= 65 ? 'B' : total >= 45 ? 'C' : 'F';
  return { ...marks, total, letter, sinkFpm, centre, fromAim };
}
