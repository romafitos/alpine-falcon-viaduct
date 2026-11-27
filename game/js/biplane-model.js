// biplane-model.js — the Falcon itself: a built-up crimson-and-white rescue biplane with
// fabric skins, wire bracing, a spinning prop, lights, a live instrument panel texture,
// its white smoke trail and its height-graded ground shadow.

import * as THREE from 'three';
import { makeGlow, terrainHeightAt, SUN_DIRECTION } from './valley-world.js';

// --- biplane-mesh
export const GEAR_CONTACT = 1.92;          // wheel bottom below the origin, gear down
export const BELLY_CONTACT = 0.72;         // fuselage belly below the origin
export const EYE_POINT = new THREE.Vector3(0, 1.06, 1.05);
const UPPER_Y = 1.36;

const PAINT = {
  crimson: new THREE.MeshStandardMaterial({ color: 0xc4102c, roughness: 0.42, metalness: 0.12 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.5, metalness: 0.05, emissive: 0x4a4038 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xffc81e, roughness: 0.4 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.6, metalness: 0.3 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.22, metalness: 0.9 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
  leather: new THREE.MeshStandardMaterial({ color: 0x5a3320, roughness: 0.8 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 }),
};

/** The white wing skin with rib tapes; one shared material, painted on first use. */
let wingPaint = null;
function wingSkin() {
  if (!wingPaint) {
    const skin = wingFabric();
    wingPaint = PAINT.white.clone();
    Object.assign(wingPaint, { map: skin.map, bumpMap: skin.bump, bumpScale: 1.0 });
  }
  return wingPaint;
}

function fuselageGeometry() {
  const profile = [
    [0.0, 0.0], [0.5, 0.0], [0.62, 0.25], [0.66, 0.9], [0.64, 1.6], [0.56, 2.6],
    [0.42, 3.8], [0.27, 5.2], [0.14, 6.6], [0.0, 6.8],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(profile, 20);
  g.rotateX(Math.PI / 2);                    // lathe axis y -> z, nose at z=0
  g.translate(0, 0, -2.2);
  g.scale(1, 1.08, 1);
  return g;
}

function wing(span, chord, y, z, withTips = true) {
  const g = new THREE.Group();
  const main = new THREE.Mesh(new THREE.BoxGeometry(span - 1.6, 0.13, chord), wingSkin());
  g.add(main);
  if (withTips) {
    for (const s of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.13, chord), PAINT.crimson);
      tip.position.x = s * (span / 2 - 0.4);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(chord / 2, chord / 2, 0.13, 12, 1, false, 0, Math.PI), PAINT.crimson);
      cap.rotation.y = s > 0 ? 0 : Math.PI;
      cap.position.x = s * span / 2;
      g.add(tip, cap);
    }
  }
  // leading-edge crimson stripe for the aerobatic scheme
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(span - 1.6, 0.135, 0.18), PAINT.crimson);
  stripe.position.z = -chord / 2 + 0.25;
  g.add(stripe);
  g.position.set(0, y, z);
  return g;
}

function aileron(span, chord, side) {
  const pivot = new THREE.Group();
  const flap = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, chord), PAINT.crimson);
  flap.position.z = chord / 2;
  pivot.add(flap);
  pivot.userData.side = side;
  return pivot;
}

function finChevronTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#c4102c'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#f6f4ee';
  g.beginPath(); g.moveTo(20, 40); g.lineTo(64, 84); g.lineTo(108, 40); g.lineTo(108, 62); g.lineTo(64, 106); g.lineTo(20, 62); g.fill();
  g.fillStyle = '#ffc81e';
  g.beginPath(); g.arc(64, 30, 10, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function propDiscTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, 'rgba(40,40,40,0.35)');
  grad.addColorStop(0.78, 'rgba(70,70,70,0.22)');
  grad.addColorStop(0.83, 'rgba(255,205,40,0.85)');
  grad.addColorStop(0.95, 'rgba(255,205,40,0.7)');
  grad.addColorStop(1, 'rgba(255,205,40,0)');
  g.fillStyle = grad;
  g.beginPath(); g.arc(128, 128, 128, 0, Math.PI * 2); g.fill();
  // faint blade streaks so the disc reads as motion, not a solid
  g.strokeStyle = 'rgba(20,20,20,0.18)'; g.lineWidth = 10;
  for (let k = 0; k < 2; k++) {
    g.beginPath(); g.arc(128, 128, 70 + k * 30, 0.3 + k, 1.4 + k); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildPropeller() {
  const hub = new THREE.Group();
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 16), PAINT.crimson);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.25;
  hub.add(spinner);
  const blades = new THREE.Group();
  for (const s of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.05), PAINT.dark);
    blade.position.y = s * 0.62;
    blade.rotation.y = 0.35 * s;
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.18, 0.055), PAINT.yellow);
    tip.position.y = s * 1.1;
    blades.add(blade, tip);
  }
  hub.add(blades);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.22, 40), new THREE.MeshBasicMaterial({
    map: propDiscTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  disc.position.z = -0.02;
  hub.add(disc);
  hub.userData = { blades, disc };
  return hub;
}

function buildGearLeg(side) {
  const pivot = new THREE.Group();
  pivot.position.set(side * 0.75, -0.45, -0.95);
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.2, 0.12), PAINT.dark);
  strut.position.set(side * 0.18, -0.6, 0);
  strut.rotation.z = side * 0.28;
  const spat = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), PAINT.crimson);
  spat.scale.set(0.55, 0.8, 1.5);
  spat.position.set(side * 0.36, -1.18, 0);
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.14, 16), PAINT.rubber);
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(side * 0.36, -1.15, 0);
  pivot.add(strut, wheel, spat);
  return pivot;
}

function buildStrobe(color, pos) {
  const g = new THREE.Group();
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color }));
  const glow = makeGlow(color, 0.9);
  const flash = makeGlow(color, 1.4, 0.8);
  g.add(lens, glow, flash);
  g.position.copy(pos);
  g.userData = { glow, flash };
  return g;
}

/** Builds the aircraft. `panelTexture` is the live instrument canvas texture. */
export function buildBiplane(panelTexture) {
  const plane = new THREE.Group();
  plane.name = 'alpine-falcon-biplane';

  const fuselageSkin = fuselageFabric();
  const bodyPaint = PAINT.crimson.clone();
  Object.assign(bodyPaint, { map: fuselageSkin.map, bumpMap: fuselageSkin.bump, bumpScale: 1.2, roughness: 0.48 });
  const body = new THREE.Mesh(fuselageGeometry(), bodyPaint);
  plane.add(body);
  for (const s of [-1, 1]) {           // white cheat-line along each side
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 4.6), PAINT.white);
    line.position.set(s * 0.6, 0.12, 0.6);
    line.rotation.y = s * 0.07;
    plane.add(line);
  }
  const tailBand = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.36, 0.5, 18, 1, true), PAINT.white);
  tailBand.rotation.x = Math.PI / 2;
  tailBand.position.z = 2.9;
  plane.add(tailBand);

  // radial engine cowling with cylinder heads
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.6, 0.55, 22, 1, true), PAINT.white);
  cowl.rotation.x = Math.PI / 2;
  cowl.position.z = -2.0;
  plane.add(cowl);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.32, 8), PAINT.chrome);
    head.position.set(Math.cos(a) * 0.48, Math.sin(a) * 0.48, -2.18);
    head.rotation.z = a + Math.PI / 2;
    plane.add(head);
  }
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8), PAINT.chrome);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0.5, -0.4, -1.2);
  plane.add(exhaust);

  const prop = buildPropeller();
  prop.position.z = -2.32;
  plane.add(prop);

  // wings: upper staggered forward
  const upper = wing(9.2, 1.45, UPPER_Y, -1.05);
  const lower = wing(8.2, 1.3, -0.42, -0.55);
  plane.add(upper, lower);
  const ailerons = [];
  for (const s of [-1, 1]) {
    const a = aileron(2.4, 0.38, s);
    a.position.set(s * 3.1, UPPER_Y, -1.05 + 0.73 - 0.02);
    plane.add(a);
    ailerons.push(a);
  }
  // interplane N-struts and cabane struts; `overhead` is what the pilot's eye view leaves out
  // (the centre-section and its rigging would otherwise fill the top of the screen)
  const overhead = [upper];
  for (const s of [-1, 1]) {
    for (const dz of [-0.45, 0.4]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.8, 0.14), PAINT.crimson);
      strut.position.set(s * 3.05, (UPPER_Y - 0.42) / 2, -0.8 + dz);
      strut.rotation.x = 0.22;
      plane.add(strut);
    }
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 0.05), PAINT.dark);
    cab.position.set(s * 0.45, 1.0, -1.15);
    cab.rotation.z = -s * 0.3;
    plane.add(cab);
    overhead.push(cab);
  }
  const wirePts = [];
  for (const s of [-1, 1]) {
    wirePts.push(s * 3.05, UPPER_Y - 0.03, -1.2, s * 0.5, -0.4, -0.75, s * 3.05, -0.4, -0.75, s * 0.5, UPPER_Y - 0.08, -1.3);
  }
  const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3)),
    new THREE.LineBasicMaterial({ color: 0x2a2a2a }));
  plane.add(wires);
  overhead.push(wires);

  // tail feathers
  const stab = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.08, 0.75), PAINT.white);
  stab.position.set(0, 0.2, 4.05);
  plane.add(stab);
  const elevator = new THREE.Group();
  elevator.position.set(0, 0.2, 4.42);
  const elev = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.06, 0.42), PAINT.crimson);
  elev.position.z = 0.21;
  elevator.add(elev);
  plane.add(elevator);
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0); finShape.lineTo(1.05, 0); finShape.lineTo(0.85, 1.25); finShape.lineTo(0.35, 1.35); finShape.lineTo(0, 0);
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.07, bevelEnabled: false });
  finGeo.translate(0, 0, -0.035);
  finGeo.rotateY(-Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, new THREE.MeshStandardMaterial({ map: finChevronTexture(), roughness: 0.45 }));
  fin.position.set(0, 0.22, 3.55);
  plane.add(fin);
  const rudder = new THREE.Group();
  rudder.position.set(0, 0.22, 4.62);
  const rud = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.25, 0.5), PAINT.white);
  rud.position.set(0, 0.62, 0.25);
  rudder.add(rud);
  plane.add(rudder);

  // cockpit: coaming, windscreen, pilot, glowing instrument panel
  const coaming = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 20), PAINT.leather);
  coaming.rotation.x = Math.PI / 2;
  coaming.scale.set(1, 1.5, 1);
  coaming.position.set(0, 0.6, 0.85);
  plane.add(coaming);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.32), PAINT.glass);
  screen.position.set(0, 0.78, 0.22);
  screen.rotation.x = -0.5;
  plane.add(screen);
  const pilot = new THREE.Group();
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), PAINT.white);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.1), new THREE.MeshStandardMaterial({ color: 0x1fe08f, emissive: 0x0b5a3a, roughness: 0.2 }));
  visor.position.set(0, 0.0, -0.17);
  pilot.add(helmet, visor);
  pilot.position.set(0, 0.86, 1.02);
  pilot.name = 'pilot';
  plane.add(pilot);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.46), new THREE.MeshBasicMaterial({ map: panelTexture, toneMapped: false }));
  const PANEL_CHASE = { y: 0.5, z: 0.34, tilt: -0.32 };
  // eye view: a smaller panel close to the pilot, tilted to face him, sitting in front of the
  // nose decking; it fills only the bottom third of the frame and the valley owns the rest
  const PANEL_COCKPIT = { y: 0.79, z: 0.5, tilt: -0.47, scale: 0.53 };
  panel.position.set(0, PANEL_CHASE.y, PANEL_CHASE.z);
  panel.rotation.x = PANEL_CHASE.tilt;
  plane.add(panel);
  // cockpit-only interior: crimson coaming frame around the panel and leather side rails
  const interior = new THREE.Group();
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.1), PAINT.crimson);
  frameTop.position.set(0, 0.905, 0.445); frameTop.rotation.x = -0.47;
  const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.06), PAINT.crimson);
  frameL.position.set(-0.3, 0.79, 0.5); frameL.rotation.x = -0.47;
  const frameR = frameL.clone(); frameR.position.x = 0.3;
  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 1.2), PAINT.leather);
  railL.position.set(-0.72, 0.56, 1.1);
  const railR = railL.clone(); railR.position.x = 0.72;
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 8), PAINT.dark);
  stick.position.set(0, 0.36, 0.9);
  const grip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), PAINT.crimson);
  grip.position.set(0, 0.6, 0.9);
  interior.add(frameTop, frameL, frameR, railL, railR, stick, grip);
  interior.visible = false;
  plane.add(interior);
  const panelGlow = makeGlow(0x2dff9a, 1.6, 0.55);
  panelGlow.position.set(0, 0.64, 0.42);
  plane.add(panelGlow);

  // landing gear (folds back into the lower wing roots)
  const gear = new THREE.Group();
  gear.add(buildGearLeg(-1), buildGearLeg(1));
  plane.add(gear);
  const skid = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.3), PAINT.dark);
  skid.position.set(0, -0.32, 4.3);
  plane.add(skid);

  // lights
  const strobes = [
    buildStrobe(0xff2030, new THREE.Vector3(-4.62, UPPER_Y, -1.05)),
    buildStrobe(0x20ff60, new THREE.Vector3(4.62, UPPER_Y, -1.05)),
    buildStrobe(0xffffff, new THREE.Vector3(0, 1.62, 4.75)),
  ];
  strobes.forEach((s) => plane.add(s));
  const lampPos = new THREE.Vector3(-2.2, -0.42, -1.22);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.12, 12), new THREE.MeshBasicMaterial({ color: 0xfffbe8 }));
  lamp.position.copy(lampPos);
  lamp.rotation.y = Math.PI;
  const lampGlow = makeGlow(0xfff4d0, 0.9);
  lampGlow.position.copy(lampPos).add(new THREE.Vector3(0, 0, -0.1));
  const flood = new THREE.SpotLight(0xfff2d8, 0, 600, 0.32, 0.6, 1.2);
  flood.position.copy(lampPos);
  const floodTarget = new THREE.Object3D();
  floodTarget.position.set(-2.2, -14, -60);
  flood.target = floodTarget;
  const beamGeo = new THREE.ConeGeometry(4.5, 40, 16, 1, true);
  beamGeo.translate(0, -20, 0);
  beamGeo.rotateX(Math.PI / 2 - 0.22);   // base forward and a little down, along the spot
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.copy(lampPos);
  plane.add(lamp, lampGlow, flood, floodTarget, beam);

  body.castShadow = upper.children[0].castShadow = lower.children[0].castShadow = true;
  const smokeNozzle = new THREE.Vector3(0, -0.15, 4.7);

  /** Moves the control surfaces, prop, gear and lights to match the flight state. */
  function animate(state, controls, t, dt) {
    const rpm = 0.25 + state.throttle * 0.75;
    prop.rotation.z += rpm * 95 * dt;
    const showDisc = rpm > 0.3;
    prop.userData.disc.visible = showDisc;
    prop.userData.blades.visible = !showDisc || (Math.floor(t * 60) % 3 === 0);
    prop.userData.disc.material.opacity = 0.65 + rpm * 0.35;
    ailerons.forEach((a) => { a.rotation.x = -controls.roll * 0.45 * a.userData.side; });
    elevator.rotation.x = controls.pitch * 0.45;
    rudder.rotation.y = -controls.yaw * 0.5;
    // gear folds back over ~1.5 s
    gear.children.forEach((leg) => { leg.rotation.x = (1 - state.gearPosition) * 1.45; });
    gear.visible = state.gearPosition > 0.02;
    // nav strobes: steady glow plus a double flash every 1.2 s, tail offset
    strobes.forEach((s, k) => {
      const p = (t + k * 0.21) % 1.2;
      const on = state.strobeHold || p < 0.05 || (p > 0.14 && p < 0.19);
      s.userData.flash.visible = on;
      s.userData.glow.material.opacity = 0.9;
    });
    const floodOn = state.floodlight;
    flood.intensity = floodOn ? 160 : 0;
    lampGlow.visible = floodOn;
    beam.visible = floodOn;
  }

  /** Switches the cockpit furniture between the chase view and the pilot's eye view. */
  function setCockpitView(on) {
    const p = on ? PANEL_COCKPIT : PANEL_CHASE;
    panel.position.set(0, p.y, p.z);
    panel.rotation.x = p.tilt;
    panel.scale.setScalar(p.scale ?? 1);
    interior.visible = on;
    for (const o of overhead) o.visible = !on;
    coaming.visible = !on;
    screen.visible = !on;
    pilot.visible = !on;
    panelGlow.visible = !on;
  }

  // the meshes that throw the crisp map shadow; aircraft-shadow.js switches them by height
  const shadowCasters = [body, upper.children[0], lower.children[0]];
  return { group: plane, animate, smokeNozzle, pilot, setCockpitView, shadowCasters };
}

// --- procedural-materials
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

// --- smoke-trail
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

// --- aircraft-shadow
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
