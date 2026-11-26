// chase-camera.js — the two pilot views.
// Chase: a spring-damped camera behind and above the Falcon that leans into turns but
// never snaps, looking a little ahead of the nose so the target ahead stays in frame.
// Cockpit: the pilot's eye point, rigid with the airframe, panel and upper wing in view.

import * as THREE from 'three';
import { EYE_POINT } from './biplane-mesh.js';
import { terrainHeightAt } from './alpine-terrain.js';

const _want = new THREE.Vector3(), _look = new THREE.Vector3(), _up = new THREE.Vector3();

export function createChaseCamera(camera) {
  const state = { mode: 'chase', pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), primed: false, offset: new THREE.Vector3(0, 4.2, 17), lookAhead: new THREE.Vector3(0, 4, -30) };

  /** Places the camera for this frame. */
  function update(aircraft, mesh, dt) {
    if (state.mode === 'cockpit') {
      camera.position.copy(EYE_POINT).applyQuaternion(aircraft.quat).add(aircraft.pos);
      // eye a touch higher and a wider lens: the panel sits low and the valley fills the canopy
      _look.set(0, 0.045, -1).applyQuaternion(aircraft.quat).add(camera.position);
      _up.set(0, 1, 0).applyQuaternion(aircraft.quat);
      camera.up.copy(_up);
      camera.lookAt(_look);
      camera.fov = 80;
      camera.updateProjectionMatrix();
      return;
    }
    camera.fov = 60;
    camera.updateProjectionMatrix();
    // offset in a frame that yaws with the aircraft but only partly follows its bank
    _want.copy(state.offset).applyQuaternion(aircraft.quat).add(aircraft.pos);
    const ground = terrainHeightAt(_want.x, _want.z) + 3;
    if (_want.y < ground) _want.y = ground;
    _look.copy(state.lookAhead).applyQuaternion(aircraft.quat).add(aircraft.pos);
    _up.set(0, 1, 0).applyQuaternion(aircraft.quat).lerp(new THREE.Vector3(0, 1, 0), 0.55).normalize();
    if (!state.primed) { state.pos.copy(_want); state.look.copy(_look); state.up.copy(_up); state.primed = true; }
    const k = 1 - Math.exp(-dt * 7);
    state.pos.lerp(_want, k);
    state.look.lerp(_look, 1 - Math.exp(-dt * 12));
    state.up.lerp(_up, 1 - Math.exp(-dt * 4)).normalize();
    camera.position.copy(state.pos);
    camera.up.copy(state.up);
    camera.lookAt(state.look);
  }

  function toggle() { state.mode = state.mode === 'chase' ? 'cockpit' : 'chase'; state.primed = false; }
  function reset() { state.primed = false; }
  return { update, toggle, reset, state };
}
