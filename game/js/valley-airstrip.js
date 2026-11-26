// valley-airstrip.js — Val Serena strip, runway 36.
// Asphalt runway with painted threshold bars, numbers, aiming-point blocks and centreline,
// edge lights, green threshold and red end bars, a 500 m approach light line with a
// sequenced "rabbit" flasher, a four-light PAPI that turns red/white with your glide angle,
// an animated windsock that follows the wind, and a small hangar with a control hut.

import * as THREE from 'three';
import { AIRSTRIP } from './valley-layout.js';
import { makeGlow } from './glow-sprites.js';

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
