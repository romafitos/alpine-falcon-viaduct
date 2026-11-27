// alpine-village.js — Serena village: chalets, roofs, lit windows and the glacier hut.
import * as THREE from 'three';
import { terrainHeightAt } from './alpine-terrain.js';
import { makeGlow } from './light-sprites.js';
import { makeRandom } from './seeded-noise.js';
import { AIRSTRIP, GLACIER_HUT, LAKE, VILLAGE } from './valley-map.js';

const MATS = {};
function mats() {
  if (MATS.stone) return MATS;
  MATS.stone = new THREE.MeshLambertMaterial({ color: 0xe8e0d0 });
  MATS.wood = new THREE.MeshLambertMaterial({ color: 0x7a4a26 });
  MATS.roof = new THREE.MeshLambertMaterial({ color: 0x4a3a34 });
  MATS.snow = new THREE.MeshLambertMaterial({ color: 0xf4f7fb });
  MATS.window = new THREE.MeshLambertMaterial({ color: 0xffe2a0, emissive: 0x9c6a1e });
  MATS.shutter = new THREE.MeshLambertMaterial({ color: 0xa3152b });
  return MATS;
}

function roofGeometry(w, d, rise) {
  // a triangular prism: ridge along x
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, rise); shape.lineTo(-d / 2, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

export function buildChalet(w = 11, d = 9) {
  const m = mats();
  const c = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, d), m.stone);
  base.position.y = 1.6;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(w, 3.4, d), m.wood);
  upper.position.y = 4.9;
  const roof = new THREE.Mesh(roofGeometry(w + 2.4, d + 2.6, 3.2), m.roof);
  roof.position.y = 6.6;
  const snow = new THREE.Mesh(roofGeometry(w + 2.2, d + 2.2, 2.9), m.snow);
  snow.position.y = 6.95;
  const balcony = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.9, 1.2), m.wood);
  balcony.position.set(0, 3.9, d / 2 + 0.6);
  c.add(base, upper, roof, snow, balcony);
  for (const sx of [-0.28, 0.28]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, 0.2), m.window);
    win.position.set(sx * w, 5.0, d / 2 + 0.05);
    const shL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.15), m.shutter);
    shL.position.set(sx * w - 1.1, 5.0, d / 2 + 0.08);
    const shR = shL.clone();
    shR.position.x = sx * w + 1.1;
    const low = win.clone();
    low.position.y = 1.8;
    c.add(win, shL, shR, low);
  }
  c.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return c;
}

function buildChurch() {
  const m = mats();
  const g = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 22), m.stone);
  nave.position.y = 4.5;
  const roof = new THREE.Mesh(roofGeometry(23, 12, 5), m.roof);
  roof.rotation.y = Math.PI / 2;
  roof.position.y = 9;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 24, 5), m.stone);
  tower.position.set(0, 12, -12);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.8, 12, 4), new THREE.MeshLambertMaterial({ color: 0x3c6e5a }));
  spire.position.set(0, 30, -12);
  spire.rotation.y = Math.PI / 4;
  const clock = new THREE.Mesh(new THREE.CircleGeometry(1.4, 16), m.window);
  clock.position.set(0, 19, -9.45);
  g.add(nave, roof, tower, spire, clock);
  return g;
}

export function buildVillage() {
  const group = new THREE.Group();
  group.name = 'serena-village';
  const rnd = makeRandom(77);
  const church = buildChurch();
  church.position.set(VILLAGE.centerX, terrainHeightAt(VILLAGE.centerX, VILLAGE.centerZ) - 0.3, VILLAGE.centerZ);
  church.rotation.y = 0.3;
  group.add(church);
  const spots = [];
  for (let k = 0; k < 26; k++) {
    const a = rnd() * Math.PI * 2, r = 40 + rnd() * VILLAGE.radius;
    spots.push([VILLAGE.centerX + Math.cos(a) * r, VILLAGE.centerZ + Math.sin(a) * r]);
  }
  for (let k = 0; k < 9; k++) {          // lakeside huts along the southern shore
    const a = Math.PI * (0.15 + rnd() * 0.7);
    spots.push([LAKE.centerX + Math.cos(a) * LAKE.radiusX * 1.12, LAKE.centerZ + Math.sin(a) * LAKE.radiusZ * 1.08]);
  }
  for (const [x, z] of spots) {
    if (Math.abs(x - AIRSTRIP.centerX) < 90 && z > AIRSTRIP.endZ - 200) continue;
    const ch = buildChalet(9 + rnd() * 5, 8 + rnd() * 3);
    ch.position.set(x, terrainHeightAt(x, z) - 0.4, z);
    ch.rotation.y = Math.round(rnd() * 4) * Math.PI / 2 + (rnd() - 0.5) * 0.4;
    group.add(ch);
  }
  return group;
}

/** Rifugio Falco on its glacier shelf: a stone-and-larch hut, a flag mast and warm lamps. */
export function buildGlacierHut() {
  const H = GLACIER_HUT, g = new THREE.Group();
  g.name = 'glacier-hut';
  const hut = buildChalet(13, 10);
  hut.position.set(H.hutX, terrainHeightAt(H.hutX, H.hutZ) - 0.4, H.hutZ);
  hut.rotation.y = Math.PI / 2;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 14, 6), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
  mast.position.set(H.hutX - 12, hut.position.y + 7, H.hutZ + 9);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.6), new THREE.MeshLambertMaterial({ color: 0xd8262f, side: THREE.DoubleSide }));
  flag.position.set(mast.position.x + 2, mast.position.y + 5.6, mast.position.z);
  g.add(hut, mast, flag);
  for (const dz of [-6, 6]) {
    const l = makeGlow(0xffd27a, 4, 0.9, 0.006);
    l.position.set(H.hutX - 7, hut.position.y + 3, H.hutZ + dz);
    g.add(l);
  }
  return g;
}
