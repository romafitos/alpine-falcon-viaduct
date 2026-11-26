// stone-viaduct.js — the Serena railway viaduct, the valley's landmark.
// A curved-free, nine-arch masonry bridge across the gorge, built as one extruded wall with
// round-headed arch openings, a cornice, parapets, a rail track, catenary poles and a little
// crimson mountain train that shuttles across it. viaductBlocks() answers whether a point is
// inside the masonry, so clipping a pier costs hull and threading an arch is clean.

import * as THREE from 'three';
import { VIADUCT } from './valley-layout.js';

const DECK_WIDTH = 9;
const ABUTMENT = 170;            // solid wall run into each hillside
export const VIADUCT_BASE = 23.5;
export const VIADUCT_TOP = VIADUCT_BASE + VIADUCT.deckHeight;
const ARCH_RADIUS = VIADUCT.archSpan / 2;
const SPRING_Y = VIADUCT_TOP - 14 - ARCH_RADIUS;

/** Centre x of arch opening i (0-based, west to east). */
export function archCenterX(i) {
  return VIADUCT.centerX - VIADUCT.length / 2 + VIADUCT.pierWidth + i * (VIADUCT.archSpan + VIADUCT.pierWidth) + VIADUCT.archSpan / 2;
}

/** Height of a comfortable ring centre inside an arch. */
export const ARCH_RING_Y = VIADUCT_BASE + 40;

function stoneTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#7d7468';
  g.fillRect(0, 0, 256, 256);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rows = 8;
  for (let r = 0; r < rows; r++) {
    const y = r * 32, offset = (r % 2) * 24;
    for (let x = -offset; x < 256; x += 48) {
      const v = 120 + rnd() * 50;
      g.fillStyle = `rgb(${v + 22},${v + 12},${v - 4})`;
      g.fillRect(x + 2, y + 2, 44, 28);
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(x + 2, y + 24, 44, 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 9, 1 / 9);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function viaductWallShape() {
  const half = VIADUCT.length / 2 + ABUTMENT;
  const cx = VIADUCT.centerX;
  const shape = new THREE.Shape();
  shape.moveTo(cx - half, VIADUCT_BASE - 40);
  shape.lineTo(cx + half, VIADUCT_BASE - 40);
  shape.lineTo(cx + half, VIADUCT_TOP);
  shape.lineTo(cx - half, VIADUCT_TOP);
  shape.lineTo(cx - half, VIADUCT_BASE - 40);
  for (let i = 0; i < VIADUCT.arches; i++) {
    const ax = archCenterX(i);
    const hole = new THREE.Path();
    hole.moveTo(ax - ARCH_RADIUS, VIADUCT_BASE - 30);
    hole.lineTo(ax + ARCH_RADIUS, VIADUCT_BASE - 30);
    hole.lineTo(ax + ARCH_RADIUS, SPRING_Y);
    hole.absarc(ax, SPRING_Y, ARCH_RADIUS, 0, Math.PI, false);
    hole.lineTo(ax - ARCH_RADIUS, VIADUCT_BASE - 30);
    shape.holes.push(hole);
  }
  return shape;
}

function buildTrain() {
  const train = new THREE.Group();
  train.name = 'mountain-train';
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xb3122a });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x2a2a2e });
  const winMat = new THREE.MeshLambertMaterial({ color: 0xfff1c0, emissive: 0x6b5a2a });
  for (let k = 0; k < 3; k++) {
    const car = new THREE.Mesh(new THREE.BoxGeometry(17, 3.4, 2.9), bodyMat);
    car.position.set(k * 18.2, 2.3, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(17, 0.5, 3.0), roofMat);
    roof.position.set(k * 18.2, 4.2, 0);
    const win = new THREE.Mesh(new THREE.BoxGeometry(14, 1.1, 3.0), winMat);
    win.position.set(k * 18.2, 2.9, 0);
    train.add(car, roof, win);
  }
  return train;
}

export function buildViaduct() {
  const group = new THREE.Group();
  group.name = 'serena-viaduct';
  const stone = new THREE.MeshLambertMaterial({ map: stoneTexture(), color: 0xd8ccb8 });
  const wallGeo = new THREE.ExtrudeGeometry(viaductWallShape(), { depth: DECK_WIDTH, bevelEnabled: false, curveSegments: 14 });
  wallGeo.translate(0, 0, VIADUCT.z - DECK_WIDTH / 2);
  const wall = new THREE.Mesh(wallGeo, stone);
  wall.castShadow = true;
  group.add(wall);

  const span = VIADUCT.length + ABUTMENT * 2;
  const capMat = new THREE.MeshLambertMaterial({ color: 0xbdb2a0 });
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(span, 1.6, DECK_WIDTH + 2.4), capMat);
  cornice.position.set(VIADUCT.centerX, VIADUCT_TOP - 2.2, VIADUCT.z);
  group.add(cornice);
  for (const side of [-1, 1]) {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(span, 1.3, 0.6), capMat);
    parapet.position.set(VIADUCT.centerX, VIADUCT_TOP + 0.65, VIADUCT.z + side * (DECK_WIDTH / 2 + 0.6));
    group.add(parapet);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.25, 0.2), new THREE.MeshLambertMaterial({ color: 0x3c3a38 }));
    rail.position.set(VIADUCT.centerX, VIADUCT_TOP + 0.2, VIADUCT.z + side * 0.75);
    group.add(rail);
  }
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x4d5660 });
  for (let x = -span / 2 + 15; x < span / 2; x += 32) {
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 0.4), poleMat);
    pole.position.set(VIADUCT.centerX + x, VIADUCT_TOP + 3.5, VIADUCT.z - DECK_WIDTH / 2 + 0.4);
    group.add(pole);
  }
  const train = buildTrain();
  train.position.set(VIADUCT.centerX, VIADUCT_TOP, VIADUCT.z);
  group.add(train);
  group.userData.tick = (t) => {
    // the train crosses, waits on the hillside, comes back
    const phase = (Math.sin(t * 0.06) + 1) / 2;
    train.position.x = VIADUCT.centerX - span / 2 + 30 + phase * (span - 100);
  };
  return group;
}

/** True when a point (with a clearance margin) is inside the viaduct masonry. */
export function viaductBlocks(x, y, z, margin = 0) {
  if (Math.abs(z - VIADUCT.z) > DECK_WIDTH / 2 + 1.5 + margin) return false;
  const half = VIADUCT.length / 2 + ABUTMENT;
  if (Math.abs(x - VIADUCT.centerX) > half + margin) return false;
  if (y > VIADUCT_TOP + 1.3 + margin || y < VIADUCT_BASE - 40) return false;
  for (let i = 0; i < VIADUCT.arches; i++) {
    const dx = x - archCenterX(i);
    if (Math.abs(dx) > ARCH_RADIUS - margin) continue;
    if (y < SPRING_Y) return false;
    if (Math.hypot(dx, y - SPRING_Y) < ARCH_RADIUS - margin) return false;
  }
  return true;
}
