// mission-glacier-supply-drop.js — Mission 3: Glacier Hut Supply Drop.
// Take off from runway 36 with three 70 kg supply crates in the hold (heavier: slower climb,
// more fuel), climb up to the glacier shelf above the gorge and drop the crates (Space or K)
// onto the lit target by the mountain hut before the clock runs out. Each crate falls
// ballistically, opens its chute after a second and drifts with the wind; the drop sight
// shows where it would land now. Scored on drop accuracy, time left, fuel and hull.

import * as THREE from 'three';
import { VALLEY, STEP, parkedOnStrip, bodyAxes } from './flight-physics.js';
import { createSortie, absorbEvents, finishSortie, clockText } from './fuel-and-hull.js';

export function releaseCrate(m) {
  const s = m.aircraft;
  if (m.done || m.kind !== 'supply' || m.cratesLeft <= 0) return false;
  const agl = s.pos.y - VALLEY.heightAt(s.pos.x, s.pos.z);
  if (s.onGround || agl < MIN_DROP_AGL) { m.log.push({ t: s.simTime, text: `TOO LOW TO DROP — need ${MIN_DROP_AGL} m`, warn: true }); return false; }
  const crate = { pos: s.pos.clone().addScaledVector(bodyAxes(s).up, -1.4), vel: s.vel.clone(), age: 0, landed: false, mesh: buildCrate() };
  crate.mesh.position.copy(crate.pos);
  m.group.add(crate.mesh);
  m.crates.push(crate);
  m.cratesLeft--;
  s.payloadKg = Math.max(0, s.payloadKg - CRATE_KG);
  m.log.push({ t: s.simTime, text: `CRATE ${CRATES - m.cratesLeft} AWAY — ${m.sight ? Math.round(m.sight.miss) + ' m predicted' : ''}`, warn: false });
  return true;
}

export const CRATES = 3;
const CRATE_KG = 70, TIME_LIMIT = 300, START_FUEL = 26, MIN_DROP_AGL = 25;
const CHUTE_DELAY = 1.0, FREE_DRAG = 0.003, CHUTE_DRAG = 0.16, GRAVITY = 9.81;

/** One ballistic step of a crate: gravity, air drag (big once the chute is open), wind drift. */
function stepCrate(c, wind, dt) {
  c.age += dt;
  const k = c.age > CHUTE_DELAY ? CHUTE_DRAG : FREE_DRAG;
  const ax = c.vel.x - wind.x, ay = c.vel.y, az = c.vel.z - wind.z;
  const sp = Math.hypot(ax, ay, az);
  c.vel.x -= k * sp * ax * dt; c.vel.y -= (GRAVITY + k * sp * ay) * dt; c.vel.z -= k * sp * az * dt;
  c.pos.addScaledVector(c.vel, dt);
}

/** Where a crate released now would land (the drop sight), and its miss from the target. */
export function predictImpact(m) {
  const s = m.aircraft, c = { pos: s.pos.clone(), vel: s.vel.clone(), age: 0 };
  for (let i = 0; i < 1800 && c.pos.y > VALLEY.heightAt(c.pos.x, c.pos.z); i++) stepCrate(c, s.wind, 1 / 30);
  const T = m.targetPos, dx = c.pos.x - T.x, dz = c.pos.z - T.z;
  const fwd = new THREE.Vector2(s.vel.x, s.vel.z).normalize();
  return { point: c.pos, miss: Math.hypot(dx, dz), long: dx * fwd.x + dz * fwd.y, time: c.age };
}

/** Points for one crate by its miss distance. */
export function scoreDrop(miss) {
  const points = Math.max(0, Math.round(1000 * Math.pow(Math.max(0, 1 - miss / 120), 1.5)));
  const label = miss < 10 ? 'BULLSEYE' : miss < 30 ? 'ON TARGET' : miss < 70 ? 'CLOSE' : 'MISSED';
  return { points, label };
}

function buildCrate() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 1.3), new THREE.MeshLambertMaterial({ color: 0x8a5a2b }));
  const strap = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.16, 1.34), new THREE.MeshLambertMaterial({ color: 0xd8262f }));
  const chute = new THREE.Mesh(new THREE.SphereGeometry(2.6, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xff6a1a, side: THREE.DoubleSide }));
  chute.position.y = 4.2;
  chute.visible = false;
  box.castShadow = true;
  g.add(box, strap, chute);
  g.userData.chute = chute;
  return g;
}

/** The lit drop zone on the glacier shelf: three glowing rings, a beacon and a flare column. */
function buildDropZone(p) {
  const g = new THREE.Group();
  [[46, 0xff7a1a, 0.6], [28, 0xffc21a, 0.75], [11, 0xff3b2f, 0.95]].forEach(([r, col, op], i) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 3.2, r, 56), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 - i }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.4 + i * 0.05;
    g.add(ring);
  });
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, l = VALLEY.makeGlow(0xffb030, 5, 1, 0.01);
    l.position.set(Math.cos(a) * 46, 1.5, Math.sin(a) * 46);
    g.add(l);
  }
  for (let k = 0; k < 8; k++) {   // the flare column: a stack of fading glows above the bullseye
    const l = VALLEY.makeGlow(0xff5a1f, 11 - k, 0.95 - k * 0.1, 0.012);
    l.position.set(0, 3 + k * 8, 0);
    g.add(l);
  }
  g.position.copy(p);
  return g;
}

function refresh(m) {
  const s = m.aircraft, T = m.targetPos;
  const left = Math.max(0, TIME_LIMIT - m.time);
  m.clock = `LEFT ${clockText(left)}`;
  m.pips = { total: CRATES, done: CRATES - m.cratesLeft, label: `CRATES ${m.cratesLeft}/${CRATES}` };
  m.target = m.cratesLeft > 0 ? T : null;
  const dist = Math.hypot(s.pos.x - T.x, s.pos.z - T.z), over = s.pos.y - T.y;
  if (m.cratesLeft === 0) { m.objective = 'All crates away — watching them land'; return; }
  m.sight = s.onGround ? null : predictImpact(m);
  m.objective = s.onGround ? 'Heavy take-off: full throttle, rotate at 55 kt, climb to the glacier hut'
    : over < 40 ? `Climb — hut shelf ${Math.round(-over + 40)} m above · ${(dist / 1000).toFixed(1)} km`
      : `Drop crate ${CRATES - m.cratesLeft + 1}/${CRATES} (Space) · hut ${(dist / 1000).toFixed(1)} km`;
  if (m.sight && dist < 1500) {
    m.summary = [['Crates left', `${m.cratesLeft} / ${CRATES}`], ['Time left', clockText(left)], ['Over target', `${Math.round(over)} m`],
      ['Drop sight', `${Math.round(m.sight.miss)} m ${m.sight.long > 0 ? 'long' : 'short'}`], ['Load', `${s.payloadKg} kg`], ['Score', m.score.toLocaleString('en-US')]];
    m.summaryTitle = 'DROP SIGHT — LIVE';
    m.summaryUntil = undefined;
  } else m.summary = null;
}

function dropScore(m, success = m.success) {
  const s = m.aircraft;
  const timeBonus = success ? Math.round(Math.max(0, TIME_LIMIT - m.time) * 6) : 0;
  return m.dropPoints + timeBonus + Math.round(s.fuel * 60) + Math.round(s.hull * 15);
}

export const GLACIER_SUPPLY_DROP = {
  kind: 'supply', title: 'Glacier Hut Supply Drop',
  start(scene) {
    const m = createSortie('supply', this.title, parkedOnStrip(START_FUEL, CRATES * CRATE_KG), new THREE.Vector3(-2.5, 0, 1.5));
    const H = VALLEY.map.GLACIER_HUT;
    m.targetPos = new THREE.Vector3(H.targetX, VALLEY.heightAt(H.targetX, H.targetZ), H.targetZ);
    m.group = new THREE.Group();
    m.group.add(buildDropZone(m.targetPos));
    scene.add(m.group);
    Object.assign(m, { crates: [], cratesLeft: CRATES, dropPoints: 0, drops: [], rescore: dropScore });
    m.ledger = (mm) => [...mm.drops.map((d, i) => [`Crate ${i + 1} ${d.label.toLowerCase()} ${Math.round(d.miss)} m`, d.points]),
      [`Time bonus ${clockText(Math.max(0, TIME_LIMIT - mm.time))} left`, mm.success ? Math.round(Math.max(0, TIME_LIMIT - mm.time) * 6) : 0],
      [`Fuel left ${mm.aircraft.fuel.toFixed(1)} kg`, Math.round(mm.aircraft.fuel * 60)], [`Hull ${mm.aircraft.hull.toFixed(0)}%`, Math.round(mm.aircraft.hull * 15)]];
    m.bars = (mm) => ({ title: 'CRATE POINTS /1000', items: Array.from({ length: CRATES }, (_, i) => ({ label: `C${i + 1}`, value: mm.drops[i]?.points ?? 0, max: 1000 })) });
    m.lines = () => [['Crates', m.drops.map((d) => `${d.label} ${Math.round(d.miss)} m`).join(' · ') || 'none dropped'], ['Drop points', String(m.dropPoints)]];
    refresh(m);
    return m;
  },
  refresh,
  release: releaseCrate,
  update(m, prev, t) {
    if (!absorbEvents(m, t)) return;
    const s = m.aircraft;
    for (const c of m.crates) {
      if (c.landed) continue;
      stepCrate(c, s.wind, STEP);
      const ground = VALLEY.heightAt(c.pos.x, c.pos.z);
      if (c.pos.y <= ground + 0.5) {
        c.pos.y = ground + 0.5;
        c.landed = true;
        const miss = Math.hypot(c.pos.x - m.targetPos.x, c.pos.z - m.targetPos.z);
        const d = { miss, ...scoreDrop(miss) };
        m.drops.push(d);
        m.dropPoints += d.points;
        m.log.push({ t, text: `CRATE ${m.drops.length} ${d.label} — ${Math.round(miss)} m · +${d.points}`, warn: d.points === 0 });
      }
      c.mesh.position.copy(c.pos);
      c.mesh.userData.chute.visible = c.age > CHUTE_DELAY && !c.landed;
    }
    m.score = dropScore(m, false);
    refresh(m);
    const falling = m.crates.some((c) => !c.landed);
    if (m.cratesLeft === 0 && !falling) {
      const delivered = m.drops.filter((d) => d.miss < 70).length;
      finishSortie(m, delivered >= 2, delivered >= 2 ? `${delivered} of ${CRATES} crates delivered` : `Only ${delivered} of ${CRATES} crates reached the hut`);
    } else if (m.time > TIME_LIMIT && !falling) finishSortie(m, false, 'Out of time — the hut crew is still waiting');
  },
  end(m, scene) { scene.remove(m.group); },
};
