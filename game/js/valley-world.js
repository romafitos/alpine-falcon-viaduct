// valley-world.js — Val Serena, the whole flying world built in code at load time.
// Seeded noise, the valley map (strip, viaduct, lake, village, peaks, glacier hut), the
// carved terrain mesh and its height probe, sky and sun, pines, the lake, the stone
// viaduct, the village, the airstrip with its lights, and the light sprites they share.

import * as THREE from 'three';

// --- seeded-noise
/** Returns a function that yields floats in [0,1) from a 32-bit seed. */
export function makeRandom(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function latticeValue(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t) => t * t * (3 - 2 * t);

/** Smooth value noise in [0,1] at (x,z). */
export function valueNoise(x, z, seed = 7) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = fade(x - ix), fz = fade(z - iz);
  const a = latticeValue(ix, iz, seed), b = latticeValue(ix + 1, iz, seed);
  const c = latticeValue(ix, iz + 1, seed), d = latticeValue(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Fractal (fBm) noise in roughly [-1,1]. */
export function fractalNoise(x, z, octaves = 5, seed = 7) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += (valueNoise(x * freq, z * freq, seed + o * 31) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/** Ridged noise in [0,1]: sharp crests, good for rocky mountain ribs. */
export function ridgedNoise(x, z, octaves = 4, seed = 19) {
  let sum = 0, amp = 0.6, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(valueNoise(x * freq, z * freq, seed + o * 17) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return sum / norm;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// --- valley-layout
export const WORLD_SIZE = 9000;            // terrain square edge
export const WATER_LEVEL = 14;             // glacial lake surface height

/** The valley floor winds north–south; this is its centre line x at a given z. */
export function valleyAxisX(z) {
  return 260 * Math.sin(z / 1700) + 120 * Math.sin(z / 610 + 1.3);
}

export const AIRSTRIP = {
  name: 'Val Serena strip',
  centerX: 0,              // re-derived below so the strip sits on the valley axis
  thresholdZ: 1550,        // southern threshold (approach comes from the south, flying north)
  endZ: 650,              // northern end
  width: 34,
  elevation: 28,
  headingDeg: 0,           // runway 36: aircraft land heading north
};
AIRSTRIP.centerX = valleyAxisX((AIRSTRIP.thresholdZ + AIRSTRIP.endZ) / 2);

export const LAKE = { name: 'Lago Turchese', centerX: -150, centerZ: -1320, radiusX: 600, radiusZ: 720 };

export const VIADUCT = {
  name: 'Serena viaduct',
  z: -150,                 // the bridge runs east–west across the valley at this z
  deckHeight: 92,          // rail deck above the valley floor
  arches: 9,
  archSpan: 46,            // clear width of one arch opening
  pierWidth: 12,
};
VIADUCT.centerX = valleyAxisX(VIADUCT.z);
VIADUCT.length = VIADUCT.arches * (VIADUCT.archSpan + VIADUCT.pierWidth) + VIADUCT.pierWidth;

export const VILLAGE = { name: 'Serena village', centerX: 430, centerZ: 260, radius: 230 };

/** Named peaks: big hand-placed summits so the skyline is recognisable from every view. */
export const PEAKS = [
  { name: 'Falkenhorn', x: -1500, z: -2600, height: 2350, radius: 1250 },
  { name: 'Weisskamm', x: 1450, z: -1200, height: 1900, radius: 1050 },
  { name: 'Piz Corvo', x: -1350, z: 300, height: 1650, radius: 900 },
  { name: 'Dent Blanche du Val', x: 1500, z: 1500, height: 1750, radius: 1000 },
  { name: 'Grand Serac', x: 200, z: -3900, height: 2550, radius: 1500 },
  { name: 'Cima Ferro', x: -1600, z: 2600, height: 1500, radius: 900 },
];

/** The saddle between Falkenhorn and the valley that the slalom crosses. */
export const SADDLE = { x: -700, z: -2350 };

/** Rifugio Falco: a mountain hut on a glacier shelf cut into the east wall above the gorge,
 *  with the supply-drop target lit on the snow in front of it. */
export const GLACIER_HUT = { name: 'Rifugio Falco', x: 560, z: -700, elevation: 470, radius: 120 };
GLACIER_HUT.hutX = GLACIER_HUT.x + 62; GLACIER_HUT.hutZ = GLACIER_HUT.z - 30;
GLACIER_HUT.targetX = GLACIER_HUT.x - 8; GLACIER_HUT.targetZ = GLACIER_HUT.z + 6;

// --- glow-sprites
let glowTex = null;

export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

const farLights = [];

/** An additive glowing sprite; size in metres. minAngle (radians) keeps it from shrinking
 *  below that apparent size far away, so runway and gate lights read from kilometres out. */
export function makeGlow(color, size, opacity = 1, minAngle = 0) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  s.userData.base = size;
  if (minAngle > 0) { s.userData.minAngle = minAngle; farLights.push(s); }
  return s;
}

/** Re-sizes every far-visible light for the current eye position (call once a frame). */
export function updateGlowSizes(eye) {
  const v = new THREE.Vector3();
  for (const s of farLights) {
    if (!s.visible) continue;
    s.getWorldPosition(v);
    const size = Math.max(s.userData.base, v.distanceTo(eye) * s.userData.minAngle);
    s.scale.set(size, size, 1);
  }
}

// --- alpine-terrain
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

// --- sky-and-light
export const SUN_DIRECTION = new THREE.Vector3(0.62, 0.42, 0.66).normalize();   // east-south-east, low
const HORIZON = new THREE.Color(0xcfe3ee);
const ZENITH = new THREE.Color(0x2d6fc0);

function buildSkyDome() {
  const geo = new THREE.SphereGeometry(15000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: ZENITH },
      horizon: { value: HORIZON },
      sunDir: { value: SUN_DIRECTION },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sunDir; varying vec3 vDir;
      void main(){
        float up = clamp(vDir.y, -0.2, 1.0);
        vec3 col = mix(horizon, zenith, pow(max(up,0.0), 0.55));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0,0.78,0.5) * pow(s, 12.0) * 0.45 + vec3(1.0,0.95,0.85) * pow(s, 600.0) * 2.0;
        col = mix(col, vec3(0.93,0.9,0.86), smoothstep(0.08,-0.05,up) * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'sky-dome';
  dome.renderOrder = -10;
  return dome;
}

function cloudTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const rnd = makeRandom(99);
  for (let i = 0; i < 18; i++) {
    const x = 30 + rnd() * 68, y = 50 + rnd() * 36, r = 18 + rnd() * 26;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildClouds() {
  const group = new THREE.Group();
  group.name = 'cumulus';
  const mat = new THREE.SpriteMaterial({ map: cloudTexture(), transparent: true, depthWrite: false, fog: true });
  const rnd = makeRandom(1234);
  for (let i = 0; i < 46; i++) {
    const s = new THREE.Sprite(mat);
    const ang = rnd() * Math.PI * 2, dist = 1800 + rnd() * 3200;
    s.position.set(Math.cos(ang) * dist, 1500 + rnd() * 900, Math.sin(ang) * dist);
    const size = 700 + rnd() * 900;
    s.scale.set(size, size * 0.5, 1);
    group.add(s);
  }
  return group;
}

/** Adds sky, fog and lights to the scene; returns the sun light (it follows the aircraft). */
export function buildSkyAndLight(scene) {
  scene.add(buildSkyDome());
  scene.fog = new THREE.Fog(HORIZON.clone().multiplyScalar(0.98), 2600, 11000);
  const hemi = new THREE.HemisphereLight(0xcde6ff, 0x4a5a32, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(3000);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  // a tight 90 m box that follows the aircraft: crisp soft-edged shadows on the strip and arch
  cam.left = -45; cam.right = 45; cam.top = 45; cam.bottom = -45; cam.near = 10; cam.far = 6000;
  sun.shadow.bias = -0.0006;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  scene.add(buildClouds());
  return sun;
}

/** Keeps the sun's shadow box centred on the aircraft so its shadow lands on the strip. */
export function followSun(sun, focus) {
  sun.target.position.copy(focus);
  sun.position.copy(focus).addScaledVector(SUN_DIRECTION, 3000);
}

// --- pine-forest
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
  if (Math.hypot(x - GLACIER_HUT.x - 60, z - GLACIER_HUT.z) < 300) return false;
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

// --- glacial-lake
export function buildGlacialLake() {
  const geo = new THREE.PlaneGeometry(LAKE.radiusX * 3.2, LAKE.radiusZ * 3.2, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshPhongMaterial({
    color: 0x1fc2c6, specular: 0xfff4dd, shininess: 90, transparent: true, opacity: 0.9,
  });
  const uniforms = { time: { value: 0 } };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.time = uniforms.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldP = (modelMatrix * vec4(transformed,1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float time; varying vec3 vWorldP;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float rip = sin(vWorldP.x*0.045 + time*0.9) * cos(vWorldP.z*0.05 - time*0.7) + sin((vWorldP.x+vWorldP.z)*0.11 + time*1.7)*0.5;
        normal = normalize(normal + vec3(rip*0.06, 0.0, rip*0.05));`);
  };
  const lake = new THREE.Mesh(geo, mat);
  lake.position.set(LAKE.centerX, WATER_LEVEL, LAKE.centerZ);
  lake.name = 'glacial-lake';
  lake.userData.tick = (t) => { uniforms.time.value = t; };
  return lake;
}

// --- stone-viaduct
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

// --- alpine-village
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

// --- valley-airstrip
export const RUNWAY_LENGTH = AIRSTRIP.thresholdZ - AIRSTRIP.endZ;
export const AIMING_POINT_Z = AIRSTRIP.thresholdZ - 150;
const PAPI_ANGLES = [3.5, 3.17, 2.83, 2.5];

function runwayTexture() {
  const W = 128, H = 2048;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#3b3e42';
  g.fillRect(0, 0, W, H);
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 5000; i++) {
    const v = 50 + rnd() * 30;
    g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`;
    g.fillRect(rnd() * W, rnd() * H, 2, 2);
  }
  const pxPerM = H / RUNWAY_LENGTH, pxPerMx = W / AIRSTRIP.width;
  g.fillStyle = '#f2f2ee';
  g.fillRect(3, 0, 3, H); g.fillRect(W - 6, 0, 3, H);
  // threshold piano keys at both ends
  for (const end of [H - 14 * pxPerM, 2 * pxPerM]) {
    for (let k = 0; k < 8; k++) g.fillRect(12 + k * 13.5, end, 8, 12 * pxPerM);
  }
  // centreline dashes
  for (let y = 40 * pxPerM; y < H - 60 * pxPerM; y += 50 * pxPerM) g.fillRect(W / 2 - 1.5, y, 3, 28 * pxPerM);
  // aiming point blocks 150 m in from each threshold
  for (const yy of [H - 150 * pxPerM, 150 * pxPerM]) {
    g.fillRect(W / 2 - 9 * pxPerMx, yy - 22 * pxPerM, 4 * pxPerMx, 45 * pxPerM);
    g.fillRect(W / 2 + 5 * pxPerMx, yy - 22 * pxPerM, 4 * pxPerMx, 45 * pxPerM);
  }
  // runway numbers
  g.font = 'bold 44px Arial';
  g.textAlign = 'center';
  g.save(); g.translate(W / 2, H - 22 * pxPerM); g.scale(1, 1.9); g.fillText('36', 0, 0); g.restore();
  g.save(); g.translate(W / 2, 22 * pxPerM); g.rotate(Math.PI); g.scale(1, 1.9); g.fillText('18', 0, 0); g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function windsockTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 16;
  const g = c.getContext('2d');
  for (let k = 0; k < 5; k++) { g.fillStyle = k % 2 ? '#ffffff' : '#ff5a12'; g.fillRect(k * 25.6, 0, 25.6, 16); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildWindsock() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 7, 6), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
  pole.position.y = 3.5;
  g.add(pole);
  const pivot = new THREE.Group();
  pivot.position.y = 6.8;
  const sockGeo = new THREE.CylinderGeometry(0.75, 0.38, 4.5, 12, 6, true);
  sockGeo.rotateZ(Math.PI / 2);          // axis along x
  sockGeo.translate(2.25, 0, 0);
  const sock = new THREE.Mesh(sockGeo, new THREE.MeshLambertMaterial({ map: windsockTexture(), side: THREE.DoubleSide }));
  pivot.add(sock);
  g.add(pivot);
  g.userData.pivot = pivot;
  g.userData.sock = sock;
  return g;
}

function buildHangar() {
  const g = new THREE.Group();
  const shellGeo = new THREE.CylinderGeometry(12, 12, 30, 20, 1, false, Math.PI / 2, Math.PI);
  shellGeo.rotateX(Math.PI / 2);          // barrel roof, axis along z, open half facing down
  const shell = new THREE.Mesh(shellGeo, new THREE.MeshLambertMaterial({ color: 0xa8b0b4, side: THREE.DoubleSide }));
  const backWall = new THREE.Mesh(new THREE.CircleGeometry(12, 20, 0, Math.PI), new THREE.MeshLambertMaterial({ color: 0x8d969a, side: THREE.DoubleSide }));
  backWall.position.z = -15;
  const hut = new THREE.Mesh(new THREE.BoxGeometry(6, 9, 6), new THREE.MeshLambertMaterial({ color: 0xe9e4da }));
  hut.position.set(0, 4.5, 26);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(7, 3, 7), new THREE.MeshLambertMaterial({ color: 0x48d7a0, emissive: 0x0d4a33 }));
  cab.position.set(0, 10.5, 26);
  g.add(shell, backWall, hut, cab);
  return g;
}

export function buildAirstrip() {
  const group = new THREE.Group();
  group.name = 'val-serena-strip';
  const cx = AIRSTRIP.centerX, y = AIRSTRIP.elevation + 0.12;
  const midZ = (AIRSTRIP.thresholdZ + AIRSTRIP.endZ) / 2;
  const asphalt = runwayTexture();
  // the same painted canvas doubles as a bump map: the aggregate grain and the raised paint
  // stripes catch the low sun
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(AIRSTRIP.width, RUNWAY_LENGTH), new THREE.MeshLambertMaterial({ map: asphalt, bumpMap: asphalt, bumpScale: 0.6 }));
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(cx, y, midZ);
  runway.receiveShadow = true;
  group.add(runway);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(70, 120), new THREE.MeshLambertMaterial({ color: 0x55585a }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(cx + 62, y - 0.04, AIRSTRIP.endZ + 160);
  group.add(apron);
  const hangar = buildHangar();
  hangar.position.set(cx + 80, y, AIRSTRIP.endZ + 150);
  group.add(hangar);

  // edge lights
  for (let z = AIRSTRIP.endZ; z <= AIRSTRIP.thresholdZ; z += 50) {
    for (const s of [-1, 1]) {
      const l = makeGlow(0xfff3d0, 3.2, 0.9, 0.0035);
      l.position.set(cx + s * (AIRSTRIP.width / 2 + 1), y + 0.6, z);
      group.add(l);
    }
  }
  for (let k = -6; k <= 6; k++) {
    const th = makeGlow(0x30ff80, 3.6, 1, 0.004);
    th.position.set(cx + k * 2.6, y + 0.6, AIRSTRIP.thresholdZ + 2);
    const en = makeGlow(0xff3030, 3.2, 1, 0.0035);
    en.position.set(cx + k * 2.6, y + 0.6, AIRSTRIP.endZ - 2);
    group.add(th, en);
  }
  // approach light line south of the threshold, on short masts
  const approach = [];
  const mastMat = new THREE.MeshLambertMaterial({ color: 0xc9c2b0 });
  for (let d = 30; d <= 510; d += 30) {
    const z = AIRSTRIP.thresholdZ + d;
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 0.3), mastMat);
    mast.position.set(cx, y + 1.5, z);
    group.add(mast);
    const beacon = makeGlow(0xffffff, 2.6, 1, 0.006);
    beacon.position.set(cx, y + 3.3, z);
    group.add(beacon);
    approach.push(beacon);
    if (d === 300 || d === 150) {
      for (let k = -4; k <= 4; k++) {
        if (!k) continue;
        const bar = makeGlow(0xfff0c8, 2.2, 1, 0.0045);
        bar.position.set(cx + k * 3.5, y + 3.0, z);
        group.add(bar);
      }
    }
  }
  // PAPI on the left of the aiming point
  const papi = PAPI_ANGLES.map((a, k) => {
    const l = makeGlow(0xffffff, 2.4, 1, 0.005);
    l.position.set(cx - AIRSTRIP.width / 2 - 12 - k * 9, y + 1, AIMING_POINT_Z);
    group.add(l);
    return l;
  });
  const sock = buildWindsock();
  sock.position.set(cx + AIRSTRIP.width / 2 + 25, y, AIRSTRIP.thresholdZ - 260);
  group.add(sock);

  const white = new THREE.Color(0xffffff), red = new THREE.Color(0xff2a2a);
  group.userData.update = (t, eye, wind) => {
    // sequenced flasher runs toward the threshold twice a second
    const seq = Math.floor(t * 2 * approach.length) % approach.length;
    approach.forEach((b, k) => {
      const lit = (approach.length - 1 - k) === seq;
      b.userData.base = lit ? 5 : 2.6;
      b.material.opacity = lit ? 1 : 0.85;
    });
    // PAPI: white when the eye is above that light's angle
    papi.forEach((l, k) => {
      const dx = eye.z - AIMING_POINT_Z;
      const ang = Math.atan2(eye.y - y, Math.max(dx, 1)) * 180 / Math.PI;
      l.material.color.copy(dx > 0 && ang > PAPI_ANGLES[k] ? white : red);
    });
    // windsock swings to the wind and droops when it is calm
    const speed = Math.hypot(wind.x, wind.z);
    const pivot = sock.userData.pivot;
    pivot.rotation.y = Math.atan2(-wind.z, wind.x);
    pivot.rotation.z = -(1 - Math.min(speed / 9, 1)) * 1.2 + Math.sin(t * 7) * 0.05;
    sock.userData.sock.rotation.x = Math.sin(t * 11) * 0.12;
  };
  return group;
}
