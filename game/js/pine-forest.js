// pine-forest.js — scatters spruce and larch over the valley slopes.
// Trees go where the ground is between the meadow and the tree line and not too steep,
// and never on the airstrip, the lake, the viaduct line or the village square. Drawn as two
// instanced meshes (trunks and layered crowns) so thousands cost a couple of draw calls.

import * as THREE from 'three';
import { makeRandom } from './seeded-noise.js';
import { terrainHeightAt, terrainSlopeAt } from './alpine-terrain.js';
import { AIRSTRIP, LAKE, VIADUCT, VILLAGE, WATER_LEVEL } from './valley-layout.js';

function crownGeometry() {
  const parts = [];
  const tiers = [[0.5, 0.36, 0.42], [0.36, 0.3, 0.62], [0.24, 0.26, 0.8]];  // radius, height, base y
  for (const [r, h, y] of tiers) {
    const cone = new THREE.ConeGeometry(r, h, 7);
    cone.translate(0, y, 0);
    parts.push(cone);
  }
  return mergeSimple(parts);
}

/** Minimal geometry merge (positions + normals) to avoid pulling in addons. */
function mergeSimple(geos) {
  const pos = [], nrm = [];
  for (const g of geos) {
    const ng = g.index ? g.toNonIndexed() : g;
    pos.push(...ng.attributes.position.array);
    nrm.push(...ng.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}

function siteIsClear(x, z, h) {
  if (h < WATER_LEVEL + 3) return false;
  if (Math.abs(x - AIRSTRIP.centerX) < 140 && z > AIRSTRIP.endZ - 350 && z < AIRSTRIP.thresholdZ + 700) return false;
  const ex = (x - LAKE.centerX) / LAKE.radiusX, ez = (z - LAKE.centerZ) / LAKE.radiusZ;
  if (ex * ex + ez * ez < 1.15) return false;
  if (Math.abs(z - VIADUCT.z) < 40 && Math.abs(x - VIADUCT.centerX) < VIADUCT.length * 0.7) return false;
  if (Math.hypot(x - VILLAGE.centerX, z - VILLAGE.centerZ) < VILLAGE.radius * 0.6) return false;
  return true;
}

export function buildPineForest(count = 8500) {
  const rnd = makeRandom(2026);
  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.08, 0.3, 5);
  trunkGeo.translate(0, 0.15, 0);
  const crownGeo = crownGeometry();
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x4a3322 }), count);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  let placed = 0, tries = 0;
  while (placed < count && tries < count * 12) {
    tries++;
    const x = (rnd() - 0.5) * 7600, z = (rnd() - 0.5) * 7600;
    const h = terrainHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);
    // tree line below the snow, and no lone trees on bare cliffs (they read as dark spikes)
    const band = h > 880 + rnd() * 120 ? 0 : 1;
    if (!band || slope > 0.4 || !siteIsClear(x, z, h)) continue;
    // fewer trees on the flat valley meadow, dense on the slopes
    if (slope < 0.06 && rnd() > 0.18) continue;
    const height = 9 + rnd() * 16;
    p.set(x, h - 0.5, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2);
    s.set(height * (0.8 + rnd() * 0.3), height, height * (0.8 + rnd() * 0.3));
    m.compose(p, q, s);
    trunks.setMatrixAt(placed, m);
    crowns.setMatrixAt(placed, m);
    const larch = rnd() < 0.15;
    col.setRGB(larch ? 0.36 : 0.09 + rnd() * 0.05, larch ? 0.42 : 0.24 + rnd() * 0.1, larch ? 0.16 : 0.12 + rnd() * 0.04);
    crowns.setColorAt(placed, col);
    placed++;
  }
  trunks.count = crowns.count = placed;
  crowns.instanceColor.needsUpdate = true;
  const group = new THREE.Group();
  group.name = 'pine-forest';
  group.add(trunks, crowns);
  return group;
}
