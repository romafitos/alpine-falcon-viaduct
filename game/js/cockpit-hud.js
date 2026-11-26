// cockpit-hud.js — the head-up display drawn over the 3D view.
// Heading tape, airspeed and altitude tapes, a pitch ladder and horizon that roll with the
// aircraft, bank scale, flight-path marker, FUEL and HULL bars, throttle/flaps/gear/smoke
// status, the mission card (objective, gates, timer, score), a terrain minimap, the target
// box on the active gate, event messages and STALL / PULL UP / LOW FUEL warnings.

import { mapColorAt } from './alpine-terrain.js';
import { AIRSTRIP } from './valley-layout.js';

const EM = '#3dffae', AMBER = '#ffcc33', RED = '#ff4d4d', INK = 'rgba(4,16,12,0.62)';
const MAP_RANGE = 4400;

export function createHud(canvas) {
  const g = canvas.getContext('2d');
  let W = 0, H = 0, scale = 1;
  const minimap = document.createElement('canvas');
  minimap.width = minimap.height = 160;

  function bakeMinimap() {
    const mg = minimap.getContext('2d');
    const img = mg.createImageData(160, 160);
    for (let j = 0; j < 160; j++) {
      for (let i = 0; i < 160; i++) {
        const [r, gg, b] = mapColorAt((i / 159 - 0.5) * 2 * MAP_RANGE, (j / 159 - 0.5) * 2 * MAP_RANGE);
        const k = (j * 160 + i) * 4;
        img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
      }
    }
    mg.putImageData(img, 0, 0);
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.min(W / 1280, H / 720) * 1.0;
  }

  function text(str, x, y, size, color = EM, align = 'left', weight = 'bold') {
    g.font = `${weight} ${Math.round(size * scale)}px "Trebuchet MS", Arial, sans-serif`;
    g.textAlign = align; g.textBaseline = 'middle';
    g.lineWidth = 4 * scale; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(str, x, y);
    g.fillStyle = color; g.fillText(str, x, y);
  }

  function box(x, y, w, h, fill = INK, stroke = 'rgba(61,255,174,0.55)') {
    g.fillStyle = fill; g.strokeStyle = stroke; g.lineWidth = 1.5 * scale;
    g.beginPath(); g.roundRect(x, y, w, h, 8 * scale); g.fill(); g.stroke();
  }

  function headingTape(hdg) {
    const cx = W / 2, y = 34 * scale, w = 420 * scale;
    box(cx - w / 2, y - 22 * scale, w, 44 * scale);
    g.save(); g.beginPath(); g.rect(cx - w / 2, y - 22 * scale, w, 44 * scale); g.clip();
    const pxPerDeg = 4.2 * scale;
    for (let d = Math.floor(hdg) - 60; d <= hdg + 60; d++) {
      if (d % 5) continue;
      const x = cx + (d - hdg) * pxPerDeg;
      const dd = ((d % 360) + 360) % 360;
      g.strokeStyle = EM; g.lineWidth = 2 * scale;
      g.beginPath(); g.moveTo(x, y + 20 * scale); g.lineTo(x, y + (dd % 10 ? 13 : 8) * scale); g.stroke();
      if (dd % 30 === 0) text({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[dd] ?? String(dd / 10).padStart(2, '0'), x, y - 6 * scale, 15);
    }
    g.restore();
    box(cx - 46 * scale, y + 24 * scale, 92 * scale, 28 * scale, 'rgba(0,0,0,0.8)', EM);
    text(`HDG ${String(Math.round(hdg) % 360).padStart(3, '0')}`, cx, y + 38 * scale, 17, '#ffffff', 'center');
  }

  function verticalTape(x, value, step, label, unit, left) {
    const cy = H / 2, h = 300 * scale, w = 92 * scale;
    box(x, cy - h / 2, w, h);
    g.save(); g.beginPath(); g.rect(x, cy - h / 2, w, h); g.clip();
    const pxPerUnit = (h / 6) / step;
    const base = Math.floor(value / step) * step;
    for (let v = base - step * 4; v <= base + step * 4; v += step) {
      const y = cy - (v - value) * pxPerUnit;
      g.strokeStyle = EM; g.lineWidth = 2 * scale;
      const tx = left ? x + w : x;
      g.beginPath(); g.moveTo(tx, y); g.lineTo(tx + (left ? -12 : 12) * scale, y); g.stroke();
      // keep labels clear of the readout box and of the tape's ends so none is half-cut
      if (Math.abs(y - cy) < 30 * scale || Math.abs(y - (cy - h / 2)) < 12 * scale || Math.abs(y - (cy + h / 2)) < 12 * scale) continue;
      text(String(Math.max(0, v)), left ? x + w - 18 * scale : x + 18 * scale, y, 14, EM, left ? 'right' : 'left', 'normal');
    }
    g.restore();
    box(x - 6 * scale, cy - 19 * scale, w + 12 * scale, 38 * scale, 'rgba(0,0,0,0.85)', EM);
    text(String(Math.round(value)), x + w / 2, cy, 22, '#ffffff', 'center');
    text(`${label} ${unit}`, x + w / 2, cy - h / 2 - 14 * scale, 16, EM, 'center');
  }

  function pitchLadder(pitch, bank, fpm) {
    const cx = W / 2, cy = H / 2, ppd = 6 * scale;
    g.save();
    g.globalAlpha = 0.62;
    g.translate(cx, cy);
    g.rotate(-bank * Math.PI / 180);
    g.beginPath(); g.arc(0, 0, 140 * scale, 0, Math.PI * 2); g.clip();
    for (let p = -30; p <= 30; p += 10) {
      const y = (pitch - p) * ppd;
      if (Math.abs(y) > 140 * scale) continue;
      g.strokeStyle = p === 0 ? '#ffffff' : EM;
      g.lineWidth = (p === 0 ? 3 : 2) * scale;
      g.setLineDash(p < 0 ? [8 * scale, 6 * scale] : []);
      const half = (p === 0 ? 150 : 46) * scale, gap = 22 * scale;
      g.beginPath();
      g.moveTo(-half, y); g.lineTo(-gap, y); g.moveTo(gap, y); g.lineTo(half, y);
      if (p !== 0) { g.moveTo(-half, y); g.lineTo(-half, y + (p > 0 ? 8 : -8) * scale); g.moveTo(half, y); g.lineTo(half, y + (p > 0 ? 8 : -8) * scale); }
      g.stroke();
      g.setLineDash([]);
    }
    g.restore();
    // bank scale arc
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = EM; g.lineWidth = 2 * scale;
    g.beginPath(); g.arc(0, 0, 190 * scale, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05); g.stroke();
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const r = a * Math.PI / 180 - Math.PI / 2;
      g.beginPath(); g.moveTo(Math.cos(r) * 190 * scale, Math.sin(r) * 190 * scale); g.lineTo(Math.cos(r) * (a % 30 ? 198 : 206) * scale, Math.sin(r) * (a % 30 ? 198 : 206) * scale); g.stroke();
    }
    g.rotate(-bank * Math.PI / 180);
    g.fillStyle = AMBER;
    g.beginPath(); g.moveTo(0, -186 * scale); g.lineTo(-9 * scale, -170 * scale); g.lineTo(9 * scale, -170 * scale); g.fill();
    g.restore();
    // flight-path marker + boresight
    const fy = cy + fpm * ppd;
    g.strokeStyle = '#ffffff'; g.lineWidth = 2.5 * scale;
    g.beginPath(); g.arc(cx, fy, 9 * scale, 0, Math.PI * 2);
    g.moveTo(cx - 9 * scale, fy); g.lineTo(cx - 24 * scale, fy); g.moveTo(cx + 9 * scale, fy); g.lineTo(cx + 24 * scale, fy);
    g.moveTo(cx, fy - 9 * scale); g.lineTo(cx, fy - 18 * scale); g.stroke();
    g.strokeStyle = AMBER; g.lineWidth = 3 * scale;
    g.beginPath(); g.moveTo(cx - 40 * scale, cy); g.lineTo(cx - 14 * scale, cy); g.lineTo(cx - 7 * scale, cy + 8 * scale);
    g.moveTo(cx + 40 * scale, cy); g.lineTo(cx + 14 * scale, cy); g.lineTo(cx + 7 * scale, cy + 8 * scale); g.stroke();
  }

  function bar(x, y, w, label, value, max, color, suffix) {
    box(x, y, w, 46 * scale);
    text(label, x + 12 * scale, y + 15 * scale, 15, EM);
    text(suffix, x + w - 12 * scale, y + 15 * scale, 15, '#ffffff', 'right');
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x + 12 * scale, y + 28 * scale, w - 24 * scale, 10 * scale);
    g.fillStyle = color; g.fillRect(x + 12 * scale, y + 28 * scale, (w - 24 * scale) * Math.max(0, Math.min(1, value / max)), 10 * scale);
  }

  function statusBlock(r, flags) {
    const x = W - 300 * scale, y = H - 128 * scale;
    box(x, y, 284 * scale, 112 * scale);
    bar(x + 6 * scale, y + 6 * scale, 272 * scale, 'THR', r.throttle, 1, AMBER, `${Math.round(r.throttle * 100)}%`);
    const items = [
      ['GEAR', r.gear > 0.95 ? 'DOWN' : r.gear < 0.05 ? 'UP' : 'TRANSIT', r.gear > 0.95 ? EM : AMBER],
      ['FLAPS', String(r.flaps), r.flaps ? AMBER : EM],
      ['SMOKE', flags.smoke ? 'ON' : 'OFF', flags.smoke ? '#ffffff' : '#7f9a8f'],
      ['ASSIST', flags.assist ? 'ON' : 'OFF', flags.assist ? EM : '#7f9a8f'],
    ];
    items.forEach(([k, v, c], i) => {
      const ix = x + 14 * scale + (i % 2) * 136 * scale, iy = y + 70 * scale + Math.floor(i / 2) * 24 * scale;
      text(k, ix, iy, 14, EM);
      text(v, ix + 120 * scale, iy, 14, c, 'right');
    });
  }

  function missionCard(m) {
    const x = 16 * scale, y = 16 * scale, w = 360 * scale;
    box(x, y, w, (m.course ? 124 : 104) * scale, 'rgba(30,6,10,0.62)', 'rgba(255,204,51,0.7)');
    text(m.title.toUpperCase(), x + 14 * scale, y + 18 * scale, 15, AMBER);
    text(m.objective, x + 14 * scale, y + 45 * scale, 15, '#ffffff', 'left', 'normal');
    const tm = `${Math.floor(m.time / 60)}:${String(Math.floor(m.time % 60)).padStart(2, '0')}`;
    text(`TIME ${tm}`, x + 14 * scale, y + 76 * scale, 17, EM);
    text(`SCORE ${m.score.toLocaleString('en-US')}`, x + w - 14 * scale, y + 76 * scale, 17, AMBER, 'right');
    if (m.course) {
      const n = m.course.rings.length;
      text('GATES', x + 14 * scale, y + 104 * scale, 13, EM);
      for (let i = 0; i < n; i++) {
        g.fillStyle = i < m.course.current ? EM : i === m.course.current ? AMBER : 'rgba(255,255,255,0.25)';
        g.beginPath(); g.arc(x + 80 * scale + i * 22 * scale, y + 104 * scale, (i === m.course.current ? 7 : 5) * scale, 0, Math.PI * 2); g.fill();
      }
    }
  }

  function minimapPanel(s, m, hdg) {
    const size = 170 * scale, x = W - size - 16 * scale, y = 16 * scale;
    box(x - 4 * scale, y - 4 * scale, size + 8 * scale, size + 30 * scale);
    g.save();
    g.beginPath(); g.rect(x, y, size, size); g.clip();
    g.globalAlpha = 0.9;
    g.drawImage(minimap, x, y, size, size);
    g.globalAlpha = 1;
    const toMap = (wx, wz) => [x + (wx / (2 * MAP_RANGE) + 0.5) * size, y + (wz / (2 * MAP_RANGE) + 0.5) * size];
    // runway
    const [rx1, ry1] = toMap(AIRSTRIP.centerX, AIRSTRIP.endZ), [rx2, ry2] = toMap(AIRSTRIP.centerX, AIRSTRIP.thresholdZ);
    g.strokeStyle = '#ffffff'; g.lineWidth = 3 * scale; g.beginPath(); g.moveTo(rx1, ry1); g.lineTo(rx2, ry2); g.stroke();
    if (m.course) {
      m.course.rings.forEach((r, i) => {
        if (r.passed) return;
        const [px, py] = toMap(r.center.x, r.center.z);
        g.fillStyle = i === m.course.current ? AMBER : EM;
        g.beginPath(); g.arc(px, py, (i === m.course.current ? 5 : 3) * scale, 0, Math.PI * 2); g.fill();
      });
    }
    const [px, py] = toMap(s.pos.x, s.pos.z);
    g.translate(px, py); g.rotate(hdg * Math.PI / 180);
    g.fillStyle = '#ff3355'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5 * scale;
    g.beginPath(); g.moveTo(0, -9 * scale); g.lineTo(6 * scale, 7 * scale); g.lineTo(0, 3 * scale); g.lineTo(-6 * scale, 7 * scale); g.closePath(); g.fill(); g.stroke();
    g.restore();
    text('VAL SERENA', x + size / 2, y + size + 13 * scale, 13, EM, 'center');
  }

  function targetBox(m, camera) {
    if (!m.course) return;
    const ring = m.course.rings[m.course.current];
    if (!ring) return;
    const p = ring.center.clone().project(camera);
    const behind = p.z > 1;
    let sx = (p.x * 0.5 + 0.5) * W, sy = (-p.y * 0.5 + 0.5) * H;
    const onScreen = !behind && sx > 40 && sx < W - 40 && sy > 40 && sy < H - 40;
    if (onScreen) {
      const sz = 22 * scale;
      g.strokeStyle = AMBER; g.lineWidth = 2.5 * scale;
      g.strokeRect(sx - sz, sy - sz, sz * 2, sz * 2);
      text(`${Math.round(camera.position.distanceTo(ring.center))} m`, sx, sy + sz + 12 * scale, 14, AMBER, 'center');
    } else {
      if (behind) { sx = W - sx; sy = H - sy; }
      const ang = Math.atan2(sy - H / 2, sx - W / 2);
      const ex = W / 2 + Math.cos(ang) * 230 * scale, ey = H / 2 + Math.sin(ang) * 230 * scale;
      g.save(); g.translate(ex, ey); g.rotate(ang);
      g.fillStyle = AMBER; g.beginPath(); g.moveTo(16 * scale, 0); g.lineTo(-8 * scale, -11 * scale); g.lineTo(-8 * scale, 11 * scale); g.fill();
      g.restore();
    }
  }

  function messages(m, t) {
    const recent = m.log.filter((e) => t - e.t < 4).slice(-3);
    recent.forEach((e, i) => text(e.text, W / 2, H - 150 * scale + i * 24 * scale, 18, e.warn ? RED : EM, 'center'));
  }

  function warnings(r, s, t) {
    const blink = Math.floor(t * 3) % 2 === 0;
    const list = [];
    if (r.stalled) list.push('STALL');
    if (!s.onGround && r.aglFt < 160 && r.vsFpm < -900) list.push('PULL UP');
    if (r.fuelPct < 18) list.push('LOW FUEL');
    if (r.hull < 35) list.push('HULL CRITICAL');
    if (list.length && blink) text(list.join('  ·  '), W / 2, H / 2 + 120 * scale, 26, RED, 'center');
  }

  function summaryCard(rows, title) {
    // a low strip between the fuel/hull bars and the throttle block: clear of both tapes,
    // the centre of the screen and the aircraft
    const x = W / 2 - 330 * scale, w = 660 * scale, h = 96 * scale, y = H - h - 14 * scale;
    box(x, y, w, h, 'rgba(30,6,10,0.74)', 'rgba(255,204,51,0.85)');
    text(title, x + w / 2, y + 16 * scale, 15, AMBER, 'center');
    const cols = 3, cw = (w - 24 * scale) / cols;
    rows.forEach(([k, v], i) => {
      const cx = x + 12 * scale + (i % cols) * cw, ry = y + (44 + Math.floor(i / cols) * 30) * scale;
      text(k, cx + 8 * scale, ry, 14, '#ffffff', 'left', 'normal');
      text(v, cx + cw - 10 * scale, ry, 16, i === rows.length - 1 ? AMBER : EM, 'right');
    });
  }

  /** Draws one HUD frame. view: 'chase' | 'cockpit'. */
  function draw({ r, s, m, camera, t, view, flags }) {
    g.clearRect(0, 0, W, H);
    if (view === 'chase') {
      if (!flags.flyby) pitchLadder(r.pitch, r.bank, r.pitch - (Math.asin(Math.max(-1, Math.min(1, s.vel.y / Math.max(s.vel.length(), 1)))) * 180 / Math.PI));
      verticalTape(W / 2 - 440 * scale, r.kt, 10, 'SPD', 'KT', true);
      verticalTape(W / 2 + 348 * scale, r.altFt, 100, 'ALT', 'FT', false);
      text(`VS ${r.vsFpm >= 0 ? '+' : ''}${Math.round(r.vsFpm / 10) * 10} FPM`, W / 2 + 394 * scale, H / 2 + 172 * scale, 15, EM, 'center');
      text(`AGL ${Math.round(r.aglFt)} FT`, W / 2 + 394 * scale, H / 2 + 194 * scale, 15, EM, 'center');
      text(`G ${r.g.toFixed(1)}`, W / 2 - 394 * scale, H / 2 + 172 * scale, 15, EM, 'center');
      text(`AOA ${r.aoaDeg.toFixed(0)}°`, W / 2 - 394 * scale, H / 2 + 194 * scale, 15, EM, 'center');
    } else {
      // the panel gauges carry speed and altitude; the screen keeps just the heading
      text(`HDG ${String(Math.round(r.heading) % 360).padStart(3, '0')}`, W / 2, 30 * scale, 18, EM, 'center');
    }
    if (view === 'chase') headingTape(r.heading);
    targetBox(m, camera);
    missionCard(m);
    minimapPanel(s, m, r.heading);
    const bx = 16 * scale, by = H - 112 * scale;
    // the cockpit panel already carries fuel and hull gauges, so the screen bars are chase-only
    if (view === 'chase') bar(bx, by, 250 * scale, 'FUEL', r.fuelPct, 100, r.fuelPct < 18 ? RED : EM, `${r.fuelKg.toFixed(1)} kg`);
    if (view === 'chase') bar(bx, by + 52 * scale, 250 * scale, 'HULL', r.hull, 100, r.hull < 35 ? RED : r.hull < 70 ? AMBER : EM, `${Math.round(r.hull)}%`);
    if (view === 'chase') statusBlock(r, flags);
    messages(m, t);
    warnings(r, s, t);
    if (m.summary && (m.summaryUntil === undefined || t < m.summaryUntil)) summaryCard(m.summary, m.summaryTitle || 'SPLIT — SERENA VIADUCT');
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, bakeMinimap, resize };
}

