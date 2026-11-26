// procedural-materials.js — surface detail for the Falcon, painted at start-up.
// Every texture here is drawn on an offscreen canvas from a fixed seed, so the game ships no
// image files and two runs paint exactly the same pixels. Two looks:
//   doped fabric  — the fuselage and wing skins: rib tapes, stitched panel seams, a faint
//                   weave and a few rivet rows, used as a colour wash plus a bump map;
//   control seams — a sparser variant for the white wing panels.

import * as THREE from 'three';

/** Park–Miller generator: the same sequence on every machine. */
function seeded(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * Paints a fabric skin. `ribs` vertical rib tapes, `seams` horizontal panel seams.
 * Returns { map, bump } canvas textures that tile `repeat` times along u.
 */
function paintFabric(seed, ribs, seams, repeat) {
  const S = 256;
  const albedo = document.createElement('canvas');
  const height = document.createElement('canvas');
  albedo.width = albedo.height = height.width = height.height = S;
  const a = albedo.getContext('2d'), h = height.getContext('2d');
  const rnd = seeded(seed);
  // base: near-white wash (the material colour tints it) and mid-grey height
  a.fillStyle = '#f4f2ee'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  // faint weave: tiny value specks so the paint is not plastic-flat
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * S, y = rnd() * S, v = 228 + Math.floor(rnd() * 22);
    a.fillStyle = `rgb(${v},${v},${v - 4})`; a.fillRect(x, y, 2, 1);
    const hv = 118 + Math.floor(rnd() * 20);
    h.fillStyle = `rgb(${hv},${hv},${hv})`; h.fillRect(x, y, 1, 1);
  }
  // rib tapes: raised strips with a soft shadow edge, the classic doped-linen look
  for (let k = 0; k < ribs; k++) {
    const x = Math.round((k + 0.5) * S / ribs);
    a.fillStyle = 'rgba(120,110,100,0.16)'; a.fillRect(x - 3, 0, 7, S);
    a.fillStyle = 'rgba(255,255,255,0.35)'; a.fillRect(x - 1, 0, 2, S);
    h.fillStyle = '#c8c8c8'; h.fillRect(x - 2, 0, 5, S);
  }
  // stitched seams across the panels, with rivet dots along them
  for (let k = 0; k < seams; k++) {
    const y = Math.round((k + 0.5) * S / seams);
    a.fillStyle = 'rgba(70,60,55,0.28)'; a.fillRect(0, y, S, 2);
    h.fillStyle = '#5a5a5a'; h.fillRect(0, y, S, 2);
    for (let x = 4; x < S; x += 9) {
      a.fillStyle = 'rgba(255,250,240,0.55)'; a.fillRect(x, y - 3, 2, 2);
      h.fillStyle = '#d8d8d8'; h.fillRect(x, y - 3, 2, 2);
    }
  }
  const wrap = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, 1);
    t.anisotropy = 4;
    return t;
  };
  const map = wrap(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump: wrap(height) };
}

/** Fabric detail for the crimson fuselage (lathe UVs: u around, v along the body). */
export function fuselageFabric() {
  return paintFabric(7, 6, 7, 2);
}

/** Lighter rib pattern for the white wing panels (box UVs: one panel per face). */
export function wingFabric() {
  return paintFabric(11, 9, 2, 1);
}
