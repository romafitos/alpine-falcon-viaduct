// light-sprites.js — the soft glow sprites shared by runway lights, windows and beacons, sized to the eye each frame.
import * as THREE from 'three';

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
