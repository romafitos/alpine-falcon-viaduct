// sky-and-light.js — the crisp morning over Val Serena.
// Builds the sky dome (a gradient shader with a warm sun glow low in the east), the
// distance haze, the sun and sky lights, and a scatter of soft cumulus billboards that
// hang around the summits. Everything is generated; there are no image files.

import * as THREE from 'three';
import { makeRandom } from './seeded-noise.js';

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
