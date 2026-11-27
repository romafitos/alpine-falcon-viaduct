// mission-viaduct-slalom.js — Mission 1: Viaduct & Peak Ring Slalom.
// Take off from runway 36 and fly twelve glowing gates in order: under the viaduct's centre
// arch, low over Lago Turchese, up across the Falkenhorn saddle and back through the west
// arch to finish over the strip. Gold = the gate to fly now, emerald = still to come; a pass
// is a crossing of the gate plane inside the hoop. Scored on gates, clock, fuel and hull,
// minus a penalty (and a hull scrape) for every rim clip. A split card pops at the viaduct.

import * as THREE from 'three';
import { VALLEY, parkedOnStrip } from './flight-physics.js';
import { createSortie, absorbEvents, finishSortie, clockText } from './fuel-and-hull.js';

export const RIM_CLIP_PENALTY = 150;
const GATE_POINTS = 500, START_FUEL = 30;
const GOLD = new THREE.Color(0xffc21a), EMERALD = new THREE.Color(0x1fe58c), SPENT = new THREE.Color(0x7d8c86);

/** The twelve gates in flying order. */
export function slalomGates() {
  const { AIRSTRIP, VIADUCT, LAKE, SADDLE, valleyAxisX: ax, archCenterX, ARCH_RING_Y } = VALLEY.map;
  const above = (x, z, clearance) => VALLEY.heightAt(x, z) + clearance;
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
    { x: AIRSTRIP.centerX + 10, y: AIRSTRIP.elevation + 60, z: 420, r: 18, facing: [0, 0, 1], label: 'Finish over the strip' },
  ];
}

function makeHoop(radius) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: EMERALD, emissiveIntensity: 1.6, roughness: 0.3, toneMapped: false });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.9, 10, 48), mat);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(radius, 2.6, 8, 48), new THREE.MeshBasicMaterial({
    color: EMERALD, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  const lamps = [];   // four rim lamps so the hoop reads even edge-on
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    const l = VALLEY.makeGlow(0xffffff, 3, 1, 0.008);
    l.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    lamps.push(l);
    g.add(l);
  }
  g.add(hoop, halo);
  g.userData = { hoop, halo, lamps };
  return g;
}

/** Builds the ring course for the gate list. */
export function buildRingCourse(points) {
  const group = new THREE.Group();
  const rings = points.map((p, i) => {
    const hoop = makeHoop(p.r ?? 16);
    hoop.position.set(p.x, p.y, p.z);
    const prev = points[i - 1] ?? { x: p.x, y: p.y, z: p.z + 400 };
    const next = points[i + 1] ?? p;
    const dir = new THREE.Vector3(next.x - prev.x, (next.y - prev.y) * 0.3, next.z - prev.z);
    if (p.facing) dir.set(...p.facing);
    dir.normalize();
    hoop.lookAt(hoop.position.clone().add(dir));
    group.add(hoop);
    return { mesh: hoop, center: hoop.position.clone(), normal: dir.clone(), radius: p.r ?? 16, label: p.label, passed: false };
  });
  const course = { group, rings, current: 0, clips: 0 };
  paintCourse(course, 0);
  return course;
}

/** Colours gates by state and pulses the active one; flown gates fold away. */
export function paintCourse(course, t) {
  course.rings.forEach((r, i) => {
    const { hoop, halo, lamps } = r.mesh.userData;
    const active = i === course.current;
    r.mesh.visible = !r.passed;
    const col = r.passed ? SPENT : active ? GOLD : EMERALD;
    hoop.material.emissive.copy(col);
    hoop.material.emissiveIntensity = active ? 0.9 + Math.sin(t * 5) * 0.15 : 1.0;
    halo.material.color.copy(col);
    halo.material.opacity = active ? 0.07 + Math.sin(t * 5) * 0.02 : 0.14;
    lamps.forEach((l) => l.material.color.copy(active ? GOLD : EMERALD));
  });
}

/** Checks the segment a→b against the active gate. Returns null or {ring, clipped}. */
export function checkRingPass(course, a, b) {
  const ring = course.rings[course.current];
  if (!ring) return null;
  const da = a.clone().sub(ring.center).dot(ring.normal);
  const db = b.clone().sub(ring.center).dot(ring.normal);
  if (!(da < 0 && db >= 0) && !(da > 0 && db <= 0)) return null;
  const off = a.clone().lerp(b, da / (da - db)).distanceTo(ring.center);
  if (off > ring.radius + 4) return null;
  ring.passed = true;
  course.current++;
  const clipped = off > ring.radius - 1.5;
  if (clipped) course.clips++;
  return { ring, clipped };
}

function slalomScore(m, success = m.success) {
  const s = m.aircraft, c = m.course;
  const timeBonus = success ? Math.max(0, Math.round(4000 - m.time * 12)) : 0;
  return c.current * GATE_POINTS + timeBonus + Math.round(s.fuel * 60) + Math.round(s.hull * 15) - c.clips * RIM_CLIP_PENALTY;
}

/** The score line by line, as the debrief prints it. */
function slalomLedger(m) {
  const s = m.aircraft, c = m.course;
  return [
    [`Rings ${c.current} × ${GATE_POINTS}`, c.current * GATE_POINTS],
    [`Time bonus ${clockText(m.time)}`, m.success ? Math.max(0, Math.round(4000 - m.time * 12)) : 0],
    [`Fuel left ${s.fuel.toFixed(1)} kg`, Math.round(s.fuel * 60)],
    [`Hull ${s.hull.toFixed(0)}%`, Math.round(s.hull * 15)],
    [`Rim clips ${c.clips}`, -c.clips * RIM_CLIP_PENALTY],
  ];
}

function refresh(m, t) {
  paintCourse(m.course, t);
  const n = m.course.rings.length, next = m.course.rings[m.course.current];
  m.pips = { total: n, done: m.course.current, label: `GATE ${Math.min(m.course.current + 1, n)}/${n}` };
  m.target = next ? next.center : null;
  if (next) m.objective = `Gate ${m.course.current + 1}/${n} · ${next.label}`;
}

export const VIADUCT_SLALOM = {
  kind: 'slalom', title: 'Viaduct & Peak Ring Slalom',
  start(scene) {
    const m = createSortie('slalom', this.title, parkedOnStrip(START_FUEL), new THREE.Vector3(-1.5, 0, 1));
    m.course = buildRingCourse(slalomGates());
    scene.add(m.course.group);
    m.rescore = slalomScore;
    m.lines = () => [['Gates flown', `${m.course.current} / ${m.course.rings.length}`], ['Rim clips', String(m.course.clips)]];
    m.splits = [];
    m.ledger = slalomLedger;
    m.bars = () => ({ title: 'RING SPLITS (s)', items: m.course.rings.map((r, i) => ({ label: String(i + 1), value: m.splits[i] != null ? m.splits[i] - (m.splits[i - 1] ?? 0) : 0 })) });
    refresh(m, 0);
    m.objective = 'Full throttle (R), rotate at 50 kt (S), fly gate 1';
    return m;
  },
  refresh,
  update(m, prev, t) {
    if (!absorbEvents(m, t)) return;
    const s = m.aircraft;
    const pass = checkRingPass(m.course, prev, s.pos);
    if (pass) {
      m.splits.push(m.time);
      m.log.push({ t, text: `${pass.ring.label.toUpperCase()} ✓ +${GATE_POINTS}${pass.clipped ? `  (rim clip −${RIM_CLIP_PENALTY})` : ''}`, warn: pass.clipped });
      if (pass.clipped) s.hull = Math.max(1, s.hull - 6);
      if (pass.ring.label.startsWith('Viaduct')) {
        m.summary = [['Gates flown', `${m.course.current} / ${m.course.rings.length}`], ['Split time', clockText(m.time)], ['Rim clips', String(m.course.clips)],
          ['Fuel left', `${s.fuel.toFixed(1)} kg`], ['Hull', `${s.hull.toFixed(0)}%`], ['Score', slalomScore(m).toLocaleString('en-US')]];
        m.summaryUntil = t + 5;
        m.summaryTitle = 'SPLIT — SERENA VIADUCT';
      }
    }
    m.score = slalomScore(m);
    refresh(m, t);
    if (!m.target) finishSortie(m, true, 'Course complete');
  },
  end(m, scene) { scene.remove(m.course.group); },
};
