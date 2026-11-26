// mission-rings.js — the glowing aerial gates of the slalom.
// Builds the ring course (gold = the gate to fly now, emerald = gates still to come, faded
// once flown), orients each gate along the course, and detects a pass by crossing its plane
// inside the hoop between two physics positions. Grazing the rim counts but scrapes hull.

import * as THREE from 'three';
import { makeGlow } from './glow-sprites.js';

const GOLD = new THREE.Color(0xffc21a), EMERALD = new THREE.Color(0x1fe58c), SPENT = new THREE.Color(0x7d8c86);

function makeHoop(radius) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: EMERALD, emissiveIntensity: 1.6, roughness: 0.3, toneMapped: false });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.9, 10, 48), mat);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(radius, 2.6, 8, 48), new THREE.MeshBasicMaterial({
    color: EMERALD, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  // four marker lamps on the rim so the hoop reads even when edge-on
  const lamps = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    const l = makeGlow(0xffffff, 3, 1, 0.008);
    l.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    lamps.push(l);
    g.add(l);
  }
  g.add(hoop, halo);
  g.userData = { hoop, halo, lamps, radius };
  return g;
}

/** points: [{x,y,z,r,label}] in flying order. Returns the course object. */
export function buildRingCourse(points) {
  const group = new THREE.Group();
  group.name = 'ring-course';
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
    return { mesh: hoop, center: hoop.position.clone(), normal: dir.clone(), radius: p.r ?? 16, label: p.label ?? `Ring ${i + 1}`, passed: false };
  });
  const course = { group, rings, current: 0, clips: 0 };
  paintCourse(course, 0);
  return course;
}

/** Colours gates by state and pulses the active one. */
export function paintCourse(course, t) {
  course.rings.forEach((r, i) => {
    const { hoop, halo, lamps } = r.mesh.userData;
    const active = i === course.current;
    r.mesh.visible = !r.passed;   // a flown gate folds away so the next one reads clearly
    const col = r.passed ? SPENT : active ? GOLD : EMERALD;
    hoop.material.emissive.copy(col);
    hoop.material.emissiveIntensity = r.passed ? 0.25 : active ? 0.9 + Math.sin(t * 5) * 0.15 : 1.0;
    halo.material.color.copy(col);
    halo.material.opacity = r.passed ? 0.0 : active ? 0.07 + Math.sin(t * 5) * 0.02 : 0.14;
    lamps.forEach((l) => { l.visible = !r.passed; l.material.color.copy(active ? GOLD : EMERALD); });
  });
}

/** Checks the segment a->b against the active gate. Returns null or {ring, clipped}. */
export function checkRingPass(course, a, b) {
  const ring = course.rings[course.current];
  if (!ring) return null;
  const da = a.clone().sub(ring.center).dot(ring.normal);
  const db = b.clone().sub(ring.center).dot(ring.normal);
  if (!(da < 0 && db >= 0) && !(da > 0 && db <= 0)) return null;
  const t = da / (da - db);
  const hit = a.clone().lerp(b, t);
  const off = hit.distanceTo(ring.center);
  if (off > ring.radius + 4) return null;
  ring.passed = true;
  course.current++;
  const clipped = off > ring.radius - 1.5;
  if (clipped) course.clips++;
  return { ring, clipped, offset: off };
}

/** The active gate (or null when the course is flown). */
export function activeRing(course) { return course.rings[course.current] ?? null; }
