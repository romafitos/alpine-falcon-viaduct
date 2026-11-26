// aircraft-shadow.js — the Falcon's shadow on the ground, graded by height above it.
// A real map shadow is only sharp and dark when the aircraft is almost on the surface.
// Higher up the sun's disc blurs it into a big, faint smudge. So below 15 ft AGL the
// biplane casts its crisp shadow-map shadow. Above that the crisp caster is switched off
// and a soft blob takes over: a horizontal decal laid where the sun ray through the
// aircraft meets the ground. The blob grows wider and fades out as the aircraft climbs,
// and is gone entirely above about 300 ft.

import * as THREE from 'three';
import { terrainHeightAt } from './alpine-terrain.js';
import { SUN_DIRECTION } from './sky-and-light.js';

const FT = 3.28084;
const CRISP_BELOW_FT = 15;     // crisp shadow-map shadow only this close to the surface
const GONE_ABOVE_FT = 300;     // no visible shadow at all above this height

/** A soft elongated smudge: dark core, feathered edge, wider across the wings. */
function blobTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.35, 'rgba(0,0,0,0.75)');
  grad.addColorStop(0.7, 'rgba(0,0,0,0.25)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the soft ground blob. Returns { mesh, update(state, casters) }.
 * `state` is the flight state (pos, quat); `casters` are the meshes with the crisp shadow.
 */
export function createAircraftShadow() {
  const mat = new THREE.MeshBasicMaterial({
    map: blobTexture(), transparent: true, opacity: 0, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  const fwd = new THREE.Vector3();

  function update(state, casters) {
    const p = state.pos;
    const groundHere = terrainHeightAt(p.x, p.z);
    const aglFt = Math.max(0, (p.y - groundHere) * FT);
    const crisp = aglFt < CRISP_BELOW_FT || state.onGround;
    for (const m of casters) m.castShadow = crisp;

    if (crisp || aglFt > GONE_ABOVE_FT) { mesh.visible = false; return aglFt; }
    // follow the sun ray down to the ground (two passes settle it on sloping ground)
    const h = p.y - groundHere;
    let gx = p.x - SUN_DIRECTION.x * h / SUN_DIRECTION.y;
    let gz = p.z - SUN_DIRECTION.z * h / SUN_DIRECTION.y;
    const h2 = p.y - terrainHeightAt(gx, gz);
    gx = p.x - SUN_DIRECTION.x * h2 / SUN_DIRECTION.y;
    gz = p.z - SUN_DIRECTION.z * h2 / SUN_DIRECTION.y;
    mesh.position.set(gx, terrainHeightAt(gx, gz) + 0.15, gz);

    // t = 0 just above the crisp band, 1 at the top: bigger and fainter as it rises
    const t = Math.min(1, (aglFt - CRISP_BELOW_FT) / (GONE_ABOVE_FT - CRISP_BELOW_FT));
    const spread = 1 + t * 3.2;                       // the penumbra widens with height
    mesh.scale.set(10.5 * spread, 1, 7.5 * spread);   // span across, fuselage along
    fwd.set(0, 0, -1).applyQuaternion(state.quat);
    mesh.rotation.y = Math.atan2(-fwd.x, -fwd.z);
    mat.opacity = 0.26 * Math.pow(1 - t, 2.2);
    mesh.visible = mat.opacity > 0.01;
    return aglFt;
  }

  return { mesh, update };
}
