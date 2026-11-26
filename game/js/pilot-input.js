// pilot-input.js — keyboard and mouse to stick, rudder and switches.
// Keys give smoothed axis values so taps are gentle and holds are firm; with the pointer
// locked the mouse acts as a self-centring stick (move up = nose down, like pushing the
// stick). Toggle keys (gear, flaps, smoke, assist, view) are reported once per press.

const AXIS_RISE = 3.2, AXIS_FALL = 5.0;

export function createPilotInput(target) {
  const held = new Set();
  const pressed = [];
  const mouse = { x: 0, y: 0, active: false };
  const axes = { pitch: 0, roll: 0, yaw: 0 };
  let wheel = 0;

  window.addEventListener('keydown', (e) => {
    if (!held.has(e.code)) pressed.push(e.code);
    held.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());
  target.addEventListener('click', () => { if (target.requestPointerLock) target.requestPointerLock(); });
  document.addEventListener('pointerlockchange', () => {
    mouse.active = document.pointerLockElement === target;
    mouse.x = mouse.y = 0;
  });
  window.addEventListener('mousemove', (e) => {
    if (!mouse.active) return;
    mouse.x = Math.max(-1, Math.min(1, mouse.x + e.movementX / 260));
    mouse.y = Math.max(-1, Math.min(1, mouse.y + e.movementY / 260));
  });
  window.addEventListener('wheel', (e) => { wheel += Math.sign(e.deltaY); }, { passive: true });

  function approach(cur, want, dt) {
    const rate = Math.abs(want) > Math.abs(cur) ? AXIS_RISE : AXIS_FALL;
    const d = want - cur;
    return cur + Math.sign(d) * Math.min(Math.abs(d), rate * dt);
  }

  /** Reads the controls for this frame. */
  function poll(dt) {
    const k = (code) => held.has(code);
    const wantPitch = (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0);
    const wantRoll = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const wantYaw = (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0);
    axes.pitch = approach(axes.pitch, wantPitch, dt);
    axes.roll = approach(axes.roll, wantRoll, dt);
    axes.yaw = approach(axes.yaw, wantYaw, dt);
    // self-centring mouse stick
    if (mouse.active) { mouse.x *= Math.exp(-dt * 1.6); mouse.y *= Math.exp(-dt * 1.6); }
    const throttleDelta = ((k('KeyR') || k('ShiftLeft') ? 1 : 0) - (k('KeyF') || k('ControlLeft') ? 1 : 0)) * 0.45 * dt - wheel * 0.05;
    wheel = 0;
    const out = {
      pitch: clamp1(axes.pitch + (mouse.active ? mouse.y : 0)),
      roll: clamp1(axes.roll + (mouse.active ? mouse.x : 0)),
      yaw: axes.yaw,
      throttleDelta,
      brake: k('KeyB'),
      toggles: pressed.splice(0),
    };
    return out;
  }
  return { poll, mouse };
}

function clamp1(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }
