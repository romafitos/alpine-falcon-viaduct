// cockpit-gauges.js — the emerald-lit instrument panel inside the Falcon's cockpit.
// Draws six round instruments onto a canvas that becomes the panel's live texture:
// airspeed (SPD), the artificial horizon, altimeter (ALT), heading (HDG), fuel (FUEL) and a
// combined vertical-speed / hull gauge, plus a row of switch lamps. Redrawn ~20 times a
// second from the same readout the HUD uses.

import * as THREE from 'three';

const W = 1024, H = 444;
const EM = '#38ffad', EM_DIM = 'rgba(56,255,173,0.35)', AMBER = '#ffc533', RED = '#ff4a4a';

export function createInstrumentPanel() {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let last = -1;

  function bezel(cx, cy, r, label) {
    g.save();
    g.fillStyle = '#0a0f0c';
    g.beginPath(); g.arc(cx, cy, r + 10, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#7f8a86'; g.lineWidth = 5;
    g.beginPath(); g.arc(cx, cy, r + 8, 0, Math.PI * 2); g.stroke();
    const face = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
    face.addColorStop(0, '#0f2a1f'); face.addColorStop(1, '#04100b');
    g.fillStyle = face;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = EM; g.font = 'bold 22px Arial'; g.textAlign = 'center';
    g.shadowColor = EM; g.shadowBlur = 10;
    g.fillText(label, cx, cy + r + 36);
    g.restore();
  }

  function ticks(cx, cy, r, from, to, count, major) {
    g.save();
    g.strokeStyle = EM; g.shadowColor = EM; g.shadowBlur = 8;
    for (let k = 0; k <= count; k++) {
      const a = from + (to - from) * k / count;
      const big = k % major === 0;
      g.lineWidth = big ? 4 : 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r * (big ? 0.78 : 0.86), cy + Math.sin(a) * r * (big ? 0.78 : 0.86));
      g.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
      g.stroke();
    }
    g.restore();
  }

  function needle(cx, cy, len, a, color = '#ffffff', width = 6) {
    g.save();
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.shadowColor = color; g.shadowBlur = 12;
    g.beginPath(); g.moveTo(cx - Math.cos(a) * len * 0.15, cy - Math.sin(a) * len * 0.15);
    g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); g.stroke();
    g.fillStyle = '#c9d1cd'; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  function digits(text, cx, cy, size = 30, color = EM) {
    g.save();
    g.font = `bold ${size}px "Courier New", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(text).width + 14;
    g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(cx - w / 2, cy - size * 0.62, w, size * 1.24);
    g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 10;
    g.fillText(text, cx, cy + 1);
    g.restore();
  }

  function attitudeBall(cx, cy, r, pitch, bank) {
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.translate(cx, cy);
    g.rotate(-bank * Math.PI / 180);
    const off = pitch * 3.2;
    g.fillStyle = '#0d4a6e'; g.fillRect(-r * 2, -r * 2 + off, r * 4, r * 2);
    g.fillStyle = '#4a2e14'; g.fillRect(-r * 2, off, r * 4, r * 2);
    g.strokeStyle = EM; g.lineWidth = 4; g.shadowColor = EM; g.shadowBlur = 10;
    g.beginPath(); g.moveTo(-r * 2, off); g.lineTo(r * 2, off); g.stroke();
    g.lineWidth = 2; g.font = 'bold 15px Arial'; g.fillStyle = EM; g.textAlign = 'left';
    for (let p = -30; p <= 30; p += 10) {
      if (!p) continue;
      const y = off - p * 3.2, half = Math.abs(p) % 20 === 0 ? 34 : 22;
      g.beginPath(); g.moveTo(-half, y); g.lineTo(half, y); g.stroke();
      g.fillText(String(Math.abs(p)), half + 4, y + 5);
    }
    g.restore();
    // fixed aircraft symbol and bank pointer
    g.save();
    g.strokeStyle = AMBER; g.lineWidth = 6; g.shadowColor = AMBER; g.shadowBlur = 8;
    g.beginPath(); g.moveTo(cx - 58, cy); g.lineTo(cx - 18, cy); g.lineTo(cx - 8, cy + 10);
    g.moveTo(cx + 58, cy); g.lineTo(cx + 18, cy); g.lineTo(cx + 8, cy + 10); g.stroke();
    g.fillStyle = AMBER; g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  function lamp(x, y, label, on, color = EM) {
    g.save();
    g.fillStyle = on ? color : '#1b2420';
    g.shadowColor = color; g.shadowBlur = on ? 16 : 0;
    g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.fill();
    g.shadowBlur = 0;
    g.fillStyle = on ? '#e7fff4' : '#6d7f77'; g.font = 'bold 15px Arial'; g.textAlign = 'left';
    g.fillText(label, x + 16, y + 5);
    g.restore();
  }

  /** Redraws the panel from a flight readout. */
  function draw(r, t, flags) {
    if (t - last < 0.05) return;
    last = t;
    // panel body: dark lacquered wood with a crimson coaming edge
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1f1512'); bg.addColorStop(1, '#0d0907');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = '#9e0e24'; g.fillRect(0, 0, W, 16);
    g.fillStyle = '#5a4a40';
    for (const [x, y] of [[20, 34], [W - 20, 34], [20, H - 20], [W - 20, H - 20]]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); }

    const R = 92, row1 = 132;
    const cols = [128, 360, 640, 896];
    // SPD
    bezel(cols[0], row1, R, 'SPD KT');
    ticks(cols[0], row1, R, Math.PI * 0.75, Math.PI * 2.25, 20, 4);
    const kt = Math.min(200, r.kt);
    needle(cols[0], row1, R * 0.82, Math.PI * 0.75 + (kt / 200) * Math.PI * 1.5);
    digits(r.kt.toFixed(0), cols[0], row1 + 38, 26);
    // ATTITUDE (bigger)
    bezel(cols[1] + 30, row1 + 10, R + 22, 'HORIZON');
    attitudeBall(cols[1] + 30, row1 + 10, R + 22, r.pitch, r.bank);
    // ALT
    bezel(cols[2], row1, R, 'ALT FT');
    ticks(cols[2], row1, R, -Math.PI / 2, Math.PI * 1.5, 50, 5);
    needle(cols[2], row1, R * 0.55, -Math.PI / 2 + ((r.altFt / 10000) % 1) * Math.PI * 2, AMBER, 8);
    needle(cols[2], row1, R * 0.85, -Math.PI / 2 + ((r.altFt / 1000) % 1) * Math.PI * 2);
    digits(Math.round(r.altFt).toLocaleString('en-US'), cols[2], row1 + 40, 24);
    // HDG compass rose
    bezel(cols[3], row1, R, 'HDG');
    g.save();
    g.translate(cols[3], row1); g.rotate(-r.heading * Math.PI / 180);
    g.fillStyle = EM; g.strokeStyle = EM; g.shadowColor = EM; g.shadowBlur = 8; g.font = 'bold 20px Arial'; g.textAlign = 'center';
    for (let d = 0; d < 360; d += 10) {
      const a = d * Math.PI / 180 - Math.PI / 2, big = d % 30 === 0;
      g.lineWidth = big ? 3 : 1.5;
      g.beginPath(); g.moveTo(Math.cos(a) * R * (big ? 0.78 : 0.86), Math.sin(a) * R * (big ? 0.78 : 0.86)); g.lineTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95); g.stroke();
      if (d % 90 === 0) { g.save(); g.rotate(a + Math.PI / 2); g.fillText('NESW'[d / 90], 0, -R * 0.56); g.restore(); }
    }
    g.restore();
    g.save(); g.fillStyle = AMBER; g.beginPath(); g.moveTo(cols[3], row1 - R + 4); g.lineTo(cols[3] - 10, row1 - R + 22); g.lineTo(cols[3] + 10, row1 - R + 22); g.fill(); g.restore();
    digits(String(Math.round(r.heading) % 360).padStart(3, '0') + '°', cols[3], row1 + 12, 26);

    // second row: FUEL, VSI, HULL bars + lamps
    const row2 = 350;
    bezel(112, row2, 58, '');
    ticks(112, row2, 58, Math.PI * 0.8, Math.PI * 2.2, 8, 2);
    needle(112, row2, 50, Math.PI * 0.8 + (r.fuelPct / 100) * Math.PI * 1.4, r.fuelPct < 20 ? RED : '#ffffff', 5);
    digits(`FUEL ${r.fuelKg.toFixed(1)}kg`, 112, row2 + 74, 19, r.fuelPct < 20 ? RED : EM);
    bezel(286, row2, 58, '');
    ticks(286, row2, 58, Math.PI * 0.5, Math.PI * 1.5, 8, 2);
    needle(286, row2, 50, Math.PI + Math.max(-1, Math.min(1, r.vsFpm / 2000)) * Math.PI * 0.5 * -1);
    digits(`VS ${r.vsFpm >= 0 ? '+' : ''}${Math.round(r.vsFpm / 10) * 10}`, 286, row2 + 74, 19);
    // hull and throttle bars
    const bars = [['HULL', r.hull / 100, r.hull < 35 ? RED : EM], ['THR', r.throttle, AMBER]];
    bars.forEach(([label, v, col], k) => {
      const x = 560, y = 300 + k * 52;
      g.fillStyle = '#0a120e'; g.fillRect(x, y, 190, 26);
      g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 10; g.fillRect(x + 3, y + 3, 184 * Math.max(0, Math.min(1, v)), 20); g.shadowBlur = 0;
      g.fillStyle = '#e7fff4'; g.font = 'bold 17px Arial'; g.textAlign = 'right'; g.fillText(label, x - 8, y + 19);
    });
    lamp(800, 300, 'GEAR', r.gear > 0.95, EM);
    lamp(800, 334, 'FLAPS ' + r.flaps, r.flaps > 0, AMBER);
    lamp(800, 368, 'SMOKE', flags.smoke, '#ffffff');
    lamp(910, 300, 'ASSIST', flags.assist, EM);
    lamp(910, 334, 'STALL', r.stalled && Math.floor(t * 4) % 2 === 0, RED);
    lamp(910, 368, 'LAND LT', flags.floodlight, AMBER);
    texture.needsUpdate = true;
  }

  return { texture, draw };
}
