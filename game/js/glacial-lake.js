// glacial-lake.js — Lago Turchese, the milky-turquoise meltwater lake north of the village.
// A large water plane at WATER_LEVEL (the terrain basin decides its shoreline) with a small
// shader tweak for sun glitter and slow ripples, plus a pale silt fringe near the shore.

import * as THREE from 'three';
import { LAKE, WATER_LEVEL } from './valley-layout.js';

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
