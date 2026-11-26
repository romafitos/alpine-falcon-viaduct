// smoke-trail.js — the white aerobatic smoke ribbon and the dark crash plume.
// A fixed pool of point particles in one draw call: each puff is born at the tail nozzle
// with a little of the aircraft's velocity, drifts with the wind, swells and fades. The same
// pool spits thick grey-black puffs when the Falcon is wrecked so a crash reads at a glance.

import * as THREE from 'three';

const POOL = 1400;

export function createSmokeTrail(scene) {
  const positions = new Float32Array(POOL * 3);
  const ages = new Float32Array(POOL).fill(999);
  const shades = new Float32Array(POOL);
  const vel = new Float32Array(POOL * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('age', new THREE.BufferAttribute(ages, 1));
  geo.setAttribute('shade', new THREE.BufferAttribute(shades, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { life: { value: 9 }, pxScale: { value: 600 } },
    vertexShader: `attribute float age; attribute float shade; uniform float life; uniform float pxScale; varying float vA; varying float vS;
      void main(){ vA = age/life; vS = shade; vec4 mv = modelViewMatrix*vec4(position,1.0);
        gl_PointSize = (age < life) ? (2.5 + age*2.2) * pxScale / -mv.z : 0.0; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; varying float vS;
      void main(){ vec2 d = gl_PointCoord-0.5; float r = dot(d,d); if (r>0.25) discard;
        float a = (1.0 - smoothstep(0.05,0.25,r)) * (1.0 - vA) * 0.75;
        gl_FragColor = vec4(vec3(mix(0.97, 0.12, vS)), a); }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.name = 'smoke-trail';
  scene.add(points);
  let head = 0, emitClock = 0;

  function emit(p, v, shade) {
    const i = head; head = (head + 1) % POOL;
    positions[i * 3] = p.x; positions[i * 3 + 1] = p.y; positions[i * 3 + 2] = p.z;
    vel[i * 3] = v.x * 0.1; vel[i * 3 + 1] = v.y * 0.1 + (shade ? 3 : 0.3); vel[i * 3 + 2] = v.z * 0.1;
    ages[i] = 0; shades[i] = shade;
  }

  /** Steps the particles; emits from `nozzle` (world) while smoke is on or wrecked. */
  function update(dt, nozzle, aircraftVel, wind, smokeOn, wrecked) {
    emitClock += dt;
    const every = wrecked ? 0.05 : 0.016;
    while (emitClock > every) {
      emitClock -= every;
      if (smokeOn && !wrecked) emit(nozzle, aircraftVel, 0);
      if (wrecked) emit(nozzle.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3)), new THREE.Vector3(), 1);
    }
    for (let i = 0; i < POOL; i++) {
      if (ages[i] > 50) continue;
      ages[i] += dt;
      positions[i * 3] += (vel[i * 3] + wind.x) * dt;
      positions[i * 3 + 1] += vel[i * 3 + 1] * dt;
      positions[i * 3 + 2] += (vel[i * 3 + 2] + wind.z) * dt;
      vel[i * 3] *= 0.98; vel[i * 3 + 2] *= 0.98;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.age.needsUpdate = true;
    geo.attributes.shade.needsUpdate = true;
  }

  /** Pre-fills a trail behind a path (used by the screenshot director). */
  function seedTrail(path) {
    path.forEach(({ p, age }) => { emit(p, new THREE.Vector3(), 0); ages[(head + POOL - 1) % POOL] = age; });
  }

  function clear() { ages.fill(999); }
  function setPixelScale(h) { mat.uniforms.pxScale.value = h * 0.8; }
  return { update, seedTrail, clear, setPixelScale };
}
