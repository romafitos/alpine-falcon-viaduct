// alpine-terrain.js — the carved valley floor and ridges, the baked height grid, the height and slope probes and the faceted terrain mesh.
import * as THREE from 'three';
import { clamp, fractalNoise, lerp, ridgedNoise, smoothstep, valueNoise } from './seeded-noise.js';
import { AIRSTRIP, GLACIER_HUT, LAKE, PEAKS, VIADUCT, WATER_LEVEL, WORLD_SIZE, valleyAxisX } from './valley-map.js';

const GRID = 320;                       // quads per side
const CELL = WORLD_SIZE / GRID;
const HALF = WORLD_SIZE / 2;
let heightGrid = null;                  // Float32Array (GRID+1)^2

function valleyHalfWidth(z) {
  const gorge = 1 - 0.55 * Math.exp(-(((z - VIADUCT.z) / 320) ** 2));   // narrows at the viaduct
  return (430 + 170 * Math.sin(z / 900 + 0.7)) * gorge;
}

function floorHeight(z) { return 24 + 0.003 * z; }

/** The analytic height of the valley before baking (metres). */
function carveHeight(x, z) {
  const axis = valleyAxisX(z);
  const d = Math.abs(x - axis);
  const hw = valleyHalfWidth(z);
  const wall = smoothstep(hw * 0.55, hw * 2.8, d);
  const n = fractalNoise(x / 900, z / 900, 5, 11);
  const ridges = ridgedNoise(x / 520, z / 520, 4, 23);
  let h = floorHeight(z) + fractalNoise(x / 260, z / 260, 3, 5) * 3;
  let mountain = Math.pow(wall, 1.35) * (780 + 420 * n) + wall * ridges * 340;
  // named peaks, kept out of the valley floor
  const keepFloorClear = smoothstep(hw * 0.4, hw * 1.5, d);
  for (const p of PEAKS) {
    const r2 = ((x - p.x) ** 2 + (z - p.z) ** 2) / (p.radius * p.radius);
    const cone = p.height * Math.exp(-r2 * 2.4) * (0.85 + 0.15 * ridges);
    mountain = Math.max(mountain, cone * keepFloorClear);
  }
  // skyline rim so the world edge is a wall of summits
  const edge = Math.max(Math.abs(x), Math.abs(z));
  mountain += smoothstep(HALF * 0.62, HALF * 0.98, edge) * (1300 + 500 * ridges);
  h += mountain;

  // glacial lake basin
  const ex = (x - LAKE.centerX) / LAKE.radiusX, ez = (z - LAKE.centerZ) / LAKE.radiusZ;
  const e = ex * ex + ez * ez + 0.18 * (valueNoise(x / 140, z / 140, 3) - 0.5);
  if (e < 1.5) {
    const bed = WATER_LEVEL - 4 - 26 * clamp(1 - e, 0, 1);
    h = lerp(bed, h, smoothstep(0.82, 1.5, e));
  }

  // airstrip: a flat, slightly raised apron along the runway
  const rx = Math.abs(x - AIRSTRIP.centerX);
  const zLo = AIRSTRIP.endZ - 160, zHi = AIRSTRIP.thresholdZ + 260;
  const along = z < zLo ? zLo - z : z > zHi ? z - zHi : 0;
  const flat = 1 - smoothstep(0, 1, Math.max(smoothstep(70, 190, rx), smoothstep(0, 220, along)));
  h = lerp(h, AIRSTRIP.elevation, flat);

  // the glacier shelf: a level terrace for the hut and the drop zone
  const dh = Math.hypot(x - GLACIER_HUT.x, z - GLACIER_HUT.z);
  h = lerp(h, GLACIER_HUT.elevation + fractalNoise(x / 90, z / 90, 2, 9) * 2, 1 - smoothstep(GLACIER_HUT.radius * 0.7, GLACIER_HUT.radius * 1.6, dh));
  return h;
}

/** Bakes the height grid; call once before building meshes. */
export function bakeTerrain() {
  heightGrid = new Float32Array((GRID + 1) * (GRID + 1));
  for (let j = 0; j <= GRID; j++) {
    const z = -HALF + j * CELL;
    for (let i = 0; i <= GRID; i++) heightGrid[j * (GRID + 1) + i] = carveHeight(-HALF + i * CELL, z);
  }
}

/** Ground height at any world (x,z), bilinear over the baked grid (matches the mesh). */
export function terrainHeightAt(x, z) {
  const gx = clamp((x + HALF) / CELL, 0, GRID - 0.001), gz = clamp((z + HALF) / CELL, 0, GRID - 0.001);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  const row = GRID + 1;
  const a = heightGrid[j * row + i], b = heightGrid[j * row + i + 1];
  const c = heightGrid[(j + 1) * row + i], d = heightGrid[(j + 1) * row + i + 1];
  // follow the same diagonal split PlaneGeometry uses so we sit exactly on its triangles
  if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

/** Approximate slope (0 flat .. 1 vertical-ish) from grid differences. */
export function terrainSlopeAt(x, z) {
  const s = 12;
  const dx = terrainHeightAt(x + s, z) - terrainHeightAt(x - s, z);
  const dz = terrainHeightAt(x, z + s) - terrainHeightAt(x, z - s);
  return clamp(Math.hypot(dx, dz) / (2 * s), 0, 1.6) / 1.6;
}

/** Picks the ground colour for a vertex from height, slope and noise. */
function paintGround(x, z, h, slope, out) {
  const n = valueNoise(x / 60, z / 60, 41);
  const n2 = valueNoise(x / 300, z / 300, 43);
  const meadow = [0.40 + 0.08 * n2, 0.58 + 0.06 * n, 0.22];
  const forest = [0.13, 0.27 + 0.05 * n, 0.13];
  // rock: warm limestone and blue-grey schist in broad patches (coarse noise, not thin
  // stripes), so a cliff face reads as chunky stone under faceted light instead of smears
  const patch = valueNoise(x / 170 + h / 400, z / 170, 47);
  const rockWarm = [0.50 + 0.05 * n, 0.44 + 0.05 * n, 0.36 + 0.04 * n];
  const rockDark = [0.22 + 0.04 * n, 0.24 + 0.04 * n, 0.29 + 0.05 * n];
  const rock = mix3(rockDark, rockWarm, smoothstep(0.32, 0.68, patch * 0.8 + 0.25 * n2));
  const snow = [0.96, 0.98, 1.0];
  let c = meadow;
  const forestBand = smoothstep(55, 140, h - floorHeight(z)) * (1 - smoothstep(820, 980, h)) * smoothstep(0.12, 0.3, slope);
  c = mix3(c, forest, clamp(forestBand * (0.75 + 0.5 * n2), 0, 1));
  const rocky = Math.max(smoothstep(0.66, 0.86, slope), smoothstep(1050, 1300, h + 120 * n));
  c = mix3(c, rock, rocky);
  // snow from ~1000 m: every summit and upper ridge wears a white cap, and only the
  // steepest faces stay bare, the way a real Alpine wall looks in early-season sun
  const snowLine = 900 + 150 * n2 - 80 * n;
  const snowy = smoothstep(snowLine, snowLine + 120, h) * (1 - smoothstep(0.66, 0.9, slope) * 0.75);
  c = mix3(c, snow, snowy);
  // the glacier: snow and blue ice over the hut shelf and the slope above it
  const dg = Math.hypot(x - GLACIER_HUT.x - 60, (z - GLACIER_HUT.z) * 1.3);
  const glacier = (1 - smoothstep(170, 300 + 60 * n2, dg)) * smoothstep(GLACIER_HUT.elevation - 30, GLACIER_HUT.elevation - 8, h);
  c = mix3(c, mix3(snow, [0.78, 0.9, 0.98], smoothstep(0.35, 0.8, n)), glacier);
  const shore = (1 - smoothstep(WATER_LEVEL + 0.5, WATER_LEVEL + 5, h)) * (1 - smoothstep(0.4, 0.7, slope));
  c = mix3(c, [0.56, 0.53, 0.45], shore);
  out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
}

function mix3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

// the low morning sun (east-south-east), matching the key light in sky-and-light.js
const FACET_SUN = new THREE.Vector3(0.62, 0.42, 0.66).normalize();

/** Small stable hash of a triangle centre, 0..1, so the facet pattern never flickers. */
function facetHash(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Gives every triangle its own colour: one flat colour per face (the average of its corners),
 * a warm golden lift on faces turned to the sun, a cool blue cast on faces in shade, and a
 * few percent of random value jitter. Rock reads as chiselled stone, not a grey smear.
 */
function tintFacets(geo) {
  const pos = geo.attributes.position, col = geo.attributes.color;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t = 0; t < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t); b.fromBufferAttribute(pos, t + 1); c.fromBufferAttribute(pos, t + 2);
    n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
    if (n.y < 0) n.negate();
    let r = 0, g = 0, bl = 0;
    for (let k = 0; k < 3; k++) { r += col.getX(t + k); g += col.getY(t + k); bl += col.getZ(t + k); }
    r /= 3; g /= 3; bl /= 3;
    const steep = clamp((1 - n.y) * 2.4, 0, 1);             // only slopes get the strong tint
    const lit = n.dot(FACET_SUN);
    const warm = clamp(lit * 1.6, 0, 1) * steep, cool = clamp(-lit * 2.2 + 0.15, 0, 1) * steep;
    const jitter = 0.94 + 0.12 * facetHash((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3);
    r = r * jitter * (1 + 0.16 * warm - 0.10 * cool);
    g = g * jitter * (1 + 0.07 * warm - 0.02 * cool);
    bl = bl * jitter * (1 - 0.10 * warm + 0.14 * cool);
    for (let k = 0; k < 3; k++) col.setXYZ(t + k, Math.min(r, 1), Math.min(g, 1), Math.min(bl, 1));
  }
  col.needsUpdate = true;
  return geo;
}

/** Builds the terrain mesh from the baked grid. */
export function buildTerrainMesh() {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, GRID, GRID);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const i = k % (GRID + 1), j = Math.floor(k / (GRID + 1));
    pos.setY(k, heightGrid[j * (GRID + 1) + i]);
  }
  geo.computeVertexNormals();
  const colors = new Float32Array(pos.count * 3);
  const nrm = geo.attributes.normal;
  const tmp = [0, 0, 0];
  for (let k = 0; k < pos.count; k++) {
    const slope = 1 - nrm.getY(k);
    paintGround(pos.getX(k), pos.getZ(k), pos.getY(k), clamp(slope * 2.2, 0, 1), tmp);
    colors.set(tmp, k * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // faceted shading: each triangle catches the low morning sun on its own, which gives the
  // crisp chiselled look of a low-poly Alpine range instead of a blurred grey slope
  const faceted = tintFacets(geo.toNonIndexed());
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(faceted, mat);
  mesh.name = 'alpine-terrain';
  mesh.receiveShadow = true;
  return mesh;
}

/** Colour used by the minimap for a ground sample. */
export function mapColorAt(x, z) {
  const h = terrainHeightAt(x, z);
  if (h < WATER_LEVEL) return [40, 190, 200];
  const tmp = [0, 0, 0];
  paintGround(x, z, h, terrainSlopeAt(x, z), tmp);
  const shade = 0.55 + 0.45 * clamp(h / 1800, 0, 1);
  return [tmp[0] * 255 * shade, tmp[1] * 255 * shade, tmp[2] * 255 * shade];
}
