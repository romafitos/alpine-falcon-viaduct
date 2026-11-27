// flight-hud.js — the heads-up display: speed and altitude tapes, heading strip, target marker, minimap, banners and the sortie card.
import { mapColorAt, AIRSTRIP } from '../valley-world.js';

const HUD_EM = '#3dffae', HUD_AMBER = '#ffcc33', HUD_RED = '#ff4d4d', INK = 'rgba(4,16,12,0.62)';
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

  function text(str, x, y, size, color = HUD_EM, align = 'left', weight = 'bold') {
    g.font = `${weight} ${Math.round(size * scale)}px "Trebuchet MS", Arial, sans-serif`;
    g.textAlign = align; g.textBaseline = 'middle';
    g.lineWidth = 3 * scale; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(str, x, y);
    g.fillStyle = color; g.fillText(str, x, y);
  }

  /** Trims a line with an ellipsis so it fits maxW at the given size (normal weight). */
  function fitLine(str, maxW, size) {
    g.font = `normal ${Math.round(size * scale)}px "Trebuchet MS", Arial, sans-serif`;
    if (g.measureText(str).width <= maxW) return str;
    let s = str;
    while (s.length > 4 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }

  function box(x, y, w, h, fill = INK, stroke = 'rgba(61,255,174,0.55)') {
    g.fillStyle = fill; g.strokeStyle = stroke; g.lineWidth = 1.5 * scale;
    g.beginPath(); g.roundRect(x, y, w, h, 8 * scale); g.fill(); g.stroke();
  }

  // Glass panels: a faint smoked backdrop so the valley shows through every instrument.
  const GLASS = 'rgba(4,18,14,0.30)', GLASS_EDGE = 'rgba(61,255,174,0.38)';

  function headingTape(hdg) {
    const cx = W / 2, y = 22 * scale, w = 300 * scale, h = 28 * scale;
    box(cx - w / 2, y - h / 2, w, h, GLASS, GLASS_EDGE);
    g.save(); g.beginPath(); g.rect(cx - w / 2, y - h / 2, w, h); g.clip();
    const pxPerDeg = 3.4 * scale;
    for (let d = Math.floor(hdg) - 50; d <= hdg + 50; d++) {
      if (d % 5) continue;
      const x = cx + (d - hdg) * pxPerDeg;
      const dd = ((d % 360) + 360) % 360;
      g.strokeStyle = HUD_EM; g.lineWidth = 1.5 * scale;
      g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x, y + (dd % 10 ? 9 : 5) * scale); g.stroke();
      if (dd % 30 === 0) text({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[dd] ?? String(dd / 10).padStart(2, '0'), x, y - 4 * scale, 12);
    }
    g.restore();
    text(`HDG ${String(Math.round(hdg) % 360).padStart(3, '0')}`, cx, y + h / 2 + 11 * scale, 14, '#ffffff', 'center');
  }

  function verticalTape(x, value, step, label, unit, left) {
    const cy = H / 2, h = 220 * scale, w = 58 * scale;
    box(x, cy - h / 2, w, h, GLASS, GLASS_EDGE);
    g.save(); g.beginPath(); g.rect(x, cy - h / 2, w, h); g.clip();
    const pxPerUnit = (h / 5) / step;
    const base = Math.floor(value / step) * step;
    for (let v = base - step * 3; v <= base + step * 3; v += step) {
      const y = cy - (v - value) * pxPerUnit;
      g.strokeStyle = HUD_EM; g.lineWidth = 1.5 * scale;
      const tx = left ? x + w : x;
      g.beginPath(); g.moveTo(tx, y); g.lineTo(tx + (left ? -8 : 8) * scale, y); g.stroke();
      // keep labels clear of the readout box and of the tape's ends so none is half-cut
      if (Math.abs(y - cy) < 22 * scale || Math.abs(y - (cy - h / 2)) < 9 * scale || Math.abs(y - (cy + h / 2)) < 9 * scale) continue;
      text(String(Math.max(0, v)), left ? x + w - 12 * scale : x + 12 * scale, y, 11, HUD_EM, left ? 'right' : 'left', 'normal');
    }
    g.restore();
    box(x - 3 * scale, cy - 14 * scale, w + 6 * scale, 28 * scale, 'rgba(0,0,0,0.72)', HUD_EM);
    text(String(Math.round(value)), x + w / 2, cy, 17, '#ffffff', 'center');
    text(`${label} ${unit}`, x + w / 2, cy - h / 2 - 10 * scale, 12, HUD_EM, 'center');
  }

  function pitchLadder(pitch, bank, fpm) {
    const cx = W / 2, cy = H / 2, ppd = 6 * scale;
    // the ladder is a whisper, not a frame: thin, faint lines so the scenery ahead reads first
    g.save();
    g.globalAlpha = 0.3;
    g.translate(cx, cy);
    g.rotate(-bank * Math.PI / 180);
    g.beginPath(); g.arc(0, 0, 112 * scale, 0, Math.PI * 2); g.clip();
    for (let p = -30; p <= 30; p += 10) {
      const y = (pitch - p) * ppd;
      if (Math.abs(y) > 112 * scale) continue;
      g.strokeStyle = p === 0 ? '#ffffff' : HUD_EM;
      g.lineWidth = (p === 0 ? 1.4 : 0.9) * scale;
      g.setLineDash(p < 0 ? [8 * scale, 6 * scale] : []);
      const half = (p === 0 ? 120 : 38) * scale, gap = 18 * scale;
      g.beginPath();
      g.moveTo(-half, y); g.lineTo(-gap, y); g.moveTo(gap, y); g.lineTo(half, y);
      if (p !== 0) { g.moveTo(-half, y); g.lineTo(-half, y + (p > 0 ? 8 : -8) * scale); g.moveTo(half, y); g.lineTo(half, y + (p > 0 ? 8 : -8) * scale); }
      g.stroke();
      g.setLineDash([]);
    }
    g.restore();
    // bank scale arc: a hairline at low opacity
    g.save();
    g.globalAlpha = 0.38;
    g.translate(cx, cy);
    g.strokeStyle = HUD_EM; g.lineWidth = 1 * scale;
    g.beginPath(); g.arc(0, 0, 150 * scale, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05); g.stroke();
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const r = a * Math.PI / 180 - Math.PI / 2;
      g.beginPath(); g.moveTo(Math.cos(r) * 150 * scale, Math.sin(r) * 150 * scale); g.lineTo(Math.cos(r) * (a % 30 ? 156 : 162) * scale, Math.sin(r) * (a % 30 ? 156 : 162) * scale); g.stroke();
    }
    g.rotate(-bank * Math.PI / 180);
    g.fillStyle = HUD_AMBER;
    g.beginPath(); g.moveTo(0, -146 * scale); g.lineTo(-7 * scale, -133 * scale); g.lineTo(7 * scale, -133 * scale); g.fill();
    g.restore();
    // flight-path marker + boresight, thin and semi-transparent
    const fy = cy + fpm * ppd;
    g.save();
    g.globalAlpha = 0.55;
    g.strokeStyle = '#ffffff'; g.lineWidth = 1.4 * scale;
    g.beginPath(); g.arc(cx, fy, 8 * scale, 0, Math.PI * 2);
    g.moveTo(cx - 8 * scale, fy); g.lineTo(cx - 20 * scale, fy); g.moveTo(cx + 8 * scale, fy); g.lineTo(cx + 20 * scale, fy);
    g.moveTo(cx, fy - 8 * scale); g.lineTo(cx, fy - 15 * scale); g.stroke();
    g.strokeStyle = HUD_AMBER; g.lineWidth = 1.6 * scale;
    g.beginPath(); g.moveTo(cx - 34 * scale, cy); g.lineTo(cx - 13 * scale, cy); g.lineTo(cx - 7 * scale, cy + 7 * scale);
    g.moveTo(cx + 34 * scale, cy); g.lineTo(cx + 13 * scale, cy); g.lineTo(cx + 7 * scale, cy + 7 * scale); g.stroke();
    g.restore();
  }

  function bar(x, y, w, label, value, max, color, suffix) {
    // one slim row: label, value and a 5 px fill line (no box of its own)
    text(label, x, y + 7 * scale, 12, HUD_EM);
    text(suffix, x + w, y + 7 * scale, 12, '#ffffff', 'right');
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x, y + 16 * scale, w, 5 * scale);
    g.fillStyle = color; g.fillRect(x, y + 16 * scale, w * Math.max(0, Math.min(1, value / max)), 5 * scale);
  }

  function fuelHullPanel(r) {
    const x = 16 * scale, y = H - 66 * scale, w = 176 * scale;
    box(x, y, w, 54 * scale, GLASS, GLASS_EDGE);
    bar(x + 10 * scale, y + 4 * scale, w - 20 * scale, 'FUEL', r.fuelPct, 100, r.fuelPct < 18 ? HUD_RED : HUD_EM, `${r.fuelKg.toFixed(1)} kg`);
    bar(x + 10 * scale, y + 28 * scale, w - 20 * scale, 'HULL', r.hull, 100, r.hull < 35 ? HUD_RED : r.hull < 70 ? HUD_AMBER : HUD_EM, `${Math.round(r.hull)}%`);
  }

  function statusBlock(r, flags) {
    const w = 214 * scale, x = W - w - 16 * scale, y = H - 66 * scale;
    box(x, y, w, 54 * scale, GLASS, GLASS_EDGE);
    bar(x + 10 * scale, y + 4 * scale, w - 20 * scale, 'THR', r.throttle, 1, HUD_AMBER, `${Math.round(r.throttle * 100)}%`);
    const items = [
      ['GEAR', r.gear > 0.95 ? 'DN' : r.gear < 0.05 ? 'UP' : '··', r.gear > 0.95 ? HUD_AMBER : HUD_EM],
      ['FLP', String(r.flaps), r.flaps ? HUD_AMBER : HUD_EM],
      ['SMK', flags.smoke ? 'ON' : '–', flags.smoke ? '#ffffff' : '#7f9a8f'],
      ['LVL', flags.assist ? 'ON' : '–', flags.assist ? HUD_EM : '#7f9a8f'],
    ];
    items.forEach(([k, v, c], i) => {
      const ix = x + 10 * scale + i * 49 * scale, iy = y + 41 * scale;
      text(k, ix, iy, 10, '#9fd8c0', 'left', 'normal');
      text(v, ix + 45 * scale, iy, 11, c, 'right');
    });
  }

  function missionCard(m) {
    const x = 14 * scale, y = 12 * scale, w = 252 * scale;
    box(x, y, w, (m.pips ? 82 : 66) * scale, 'rgba(30,6,10,0.36)', 'rgba(255,204,51,0.55)');
    text(m.title.toUpperCase(), x + 10 * scale, y + 13 * scale, 11, HUD_AMBER);
    text(fitLine(m.objective, w - 20 * scale, 12), x + 10 * scale, y + 31 * scale, 12, '#ffffff', 'left', 'normal');
    const tm = `${Math.floor(m.time / 60)}:${String(Math.floor(m.time % 60)).padStart(2, '0')}`;
    text(m.clock ?? `TIME ${tm}`, x + 10 * scale, y + 52 * scale, 14, HUD_EM);
    // a landing is scored only at touchdown, so until then the card shows the live forecast
    const right = m.kind === 'landing' && !m.done ? `FORECAST ${m.forecast ?? '—'}` : `SCORE ${m.score.toLocaleString('en-US')}`;
    text(right, x + w - 10 * scale, y + 52 * scale, 14, HUD_AMBER, 'right');
    if (m.pips) {
      const { total, done, label } = m.pips, big = total <= 4;
      for (let i = 0; i < total; i++) {
        g.fillStyle = i < done ? (big ? 'rgba(255,255,255,0.3)' : HUD_EM) : i === done ? HUD_AMBER : big ? HUD_AMBER : 'rgba(255,255,255,0.3)';
        if (big) g.fillRect(x + 10 * scale + i * 18 * scale, y + 65 * scale, 12 * scale, 12 * scale);   // crates in the hold
        else { g.beginPath(); g.arc(x + 14 * scale + i * 12 * scale, y + 71 * scale, (i === done ? 5 : 3.5) * scale, 0, Math.PI * 2); g.fill(); }
      }
      text(label, x + w - 10 * scale, y + 71 * scale, 11, HUD_EM, 'right');
    }
  }

  function minimapPanel(s, m, hdg) {
    const size = 104 * scale, x = W - size - 16 * scale, y = 14 * scale;
    box(x - 3 * scale, y - 3 * scale, size + 6 * scale, size + 20 * scale, GLASS, GLASS_EDGE);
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
        g.fillStyle = i === m.course.current ? HUD_AMBER : HUD_EM;
        g.beginPath(); g.arc(px, py, (i === m.course.current ? 5 : 3) * scale, 0, Math.PI * 2); g.fill();
      });
    } else if (m.target) {
      const [px, py] = toMap(m.target.x, m.target.z);
      g.fillStyle = HUD_AMBER; g.beginPath(); g.arc(px, py, 5 * scale, 0, Math.PI * 2); g.fill();
    }
    const [px, py] = toMap(s.pos.x, s.pos.z);
    g.translate(px, py); g.rotate(hdg * Math.PI / 180);
    g.fillStyle = '#ff3355'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5 * scale;
    g.beginPath(); g.moveTo(0, -9 * scale); g.lineTo(6 * scale, 7 * scale); g.lineTo(0, 3 * scale); g.lineTo(-6 * scale, 7 * scale); g.closePath(); g.fill(); g.stroke();
    g.restore();
    text('VAL SERENA', x + size / 2, y + size + 8 * scale, 10, HUD_EM, 'center');
  }

  function targetBox(m, camera, view) {
    const floor = view === 'cockpit' ? H * 0.62 : H - 40;   // never box over the cockpit panel
    if (m.sight && view === 'chase' || m.sight && m.sight.miss < 400) {
      // the drop sight: where a crate released now would land
      const q = m.sight.point.clone().project(camera);
      const qx = (q.x * 0.5 + 0.5) * W, qy = (-q.y * 0.5 + 0.5) * H;
      if (q.z < 1 && qy < floor && qx > 30 && qx < W - 30) {
        g.strokeStyle = '#ffffff'; g.lineWidth = 2 * scale;
        g.beginPath(); g.arc(qx, qy, 9 * scale, 0, Math.PI * 2);
        g.moveTo(qx - 15 * scale, qy); g.lineTo(qx + 15 * scale, qy); g.moveTo(qx, qy - 15 * scale); g.lineTo(qx, qy + 15 * scale); g.stroke();
        text('DROP', qx, qy + 22 * scale, 10, '#ffffff', 'center');
      }
    }
    const aim = m.target;
    if (!aim) return;
    const p = aim.clone().project(camera);
    const behind = p.z > 1;
    let sx = (p.x * 0.5 + 0.5) * W, sy = (-p.y * 0.5 + 0.5) * H;
    const onScreen = !behind && sx > 40 && sx < W - 40 && sy > 40 && sy < floor;
    if (onScreen) {
      const sz = 16 * scale;
      g.strokeStyle = HUD_AMBER; g.lineWidth = 2 * scale;
      g.strokeRect(sx - sz, sy - sz, sz * 2, sz * 2);
      text(`${Math.round(camera.position.distanceTo(aim))} m`, sx, sy + sz + 9 * scale, 11, HUD_AMBER, 'center');
    } else if (view !== 'cockpit') {
      if (behind) { sx = W - sx; sy = H - sy; }
      const ang = Math.atan2(sy - H / 2, sx - W / 2);
      const ex = W / 2 + Math.cos(ang) * 230 * scale, ey = H / 2 + Math.sin(ang) * 230 * scale;
      g.save(); g.translate(ex, ey); g.rotate(ang);
      g.fillStyle = HUD_AMBER; g.beginPath(); g.moveTo(16 * scale, 0); g.lineTo(-8 * scale, -11 * scale); g.lineTo(-8 * scale, 11 * scale); g.fill();
      g.restore();
    }
  }

  function messages(m, t) {
    const recent = m.log.filter((e) => t - e.t < 4).slice(-3);
    recent.forEach((e, i) => text(e.text, W / 2, H - 112 * scale + i * 20 * scale, 15, e.warn ? HUD_RED : HUD_EM, 'center'));
  }

  function warnings(r, s, t) {
    const blink = Math.floor(t * 3) % 2 === 0;
    const list = [];
    if (r.stalled) list.push('STALL');
    if (!s.onGround && r.aglFt < 160 && r.vsFpm < -900) list.push('PULL UP');
    if (r.fuelPct < 18) list.push('LOW FUEL');
    if (r.hull < 35) list.push('HULL CRITICAL');
    if (list.length && blink) text(list.join('  ·  '), W / 2, H / 2 + 120 * scale, 26, HUD_RED, 'center');
  }

  function summaryCard(rows, title, view) {
    // a low glass strip between the fuel/hull and throttle panels (chase), or under the
    // heading readout in the cockpit, where the instrument panel fills the bottom
    const x = W / 2 - 230 * scale, w = 460 * scale, h = 62 * scale, y = view === 'cockpit' ? 40 * scale : H - h - 12 * scale;
    box(x, y, w, h, 'rgba(30,6,10,0.42)', 'rgba(255,204,51,0.7)');
    text(title, x + w / 2, y + 11 * scale, 12, HUD_AMBER, 'center');
    const cols = 3, cw = (w - 16 * scale) / cols;
    rows.forEach(([k, v], i) => {
      const cx = x + 8 * scale + (i % cols) * cw, ry = y + (30 + Math.floor(i / cols) * 19) * scale;
      text(k, cx + 6 * scale, ry, 11, '#ffffff', 'left', 'normal');
      text(v, cx + cw - 8 * scale, ry, 13, i === rows.length - 1 ? HUD_AMBER : HUD_EM, 'right');
    });
  }

  /** Draws one HUD frame. view: 'chase' | 'cockpit'. */
  function draw({ r, s, m, camera, t, view, flags }) {
    g.clearRect(0, 0, W, H);
    if (view === 'chase') {
      if (!flags.flyby) pitchLadder(r.pitch, r.bank, r.pitch - (Math.asin(Math.max(-1, Math.min(1, s.vel.y / Math.max(s.vel.length(), 1)))) * 180 / Math.PI));
      verticalTape(W / 2 - 400 * scale, r.kt, 10, 'SPD', 'KT', true);
      verticalTape(W / 2 + 342 * scale, r.altFt, 100, 'ALT', 'FT', false);
      text(`VS ${r.vsFpm >= 0 ? '+' : ''}${Math.round(r.vsFpm / 10) * 10}`, W / 2 + 371 * scale, H / 2 + 126 * scale, 11, HUD_EM, 'center');
      text(`AGL ${Math.round(r.aglFt)}`, W / 2 + 371 * scale, H / 2 + 141 * scale, 11, HUD_EM, 'center');
      text(`G ${r.g.toFixed(1)}`, W / 2 - 371 * scale, H / 2 + 126 * scale, 11, HUD_EM, 'center');
      text(`AOA ${r.aoaDeg.toFixed(0)}°`, W / 2 - 371 * scale, H / 2 + 141 * scale, 11, HUD_EM, 'center');
    } else {
      // the panel gauges carry speed and altitude; the screen keeps just the heading
      text(`HDG ${String(Math.round(r.heading) % 360).padStart(3, '0')}`, W / 2, 24 * scale, 15, HUD_EM, 'center');
    }
    if (view === 'chase') headingTape(r.heading);
    if (!flags.flyby) targetBox(m, camera, view);   // a fly-by frames the gate itself
    missionCard(m);
    minimapPanel(s, m, r.heading);
    // the cockpit panel already carries fuel, hull and throttle, so these are chase-only
    if (view === 'chase') { fuelHullPanel(r); statusBlock(r, flags); }
    messages(m, t);
    warnings(r, s, t);
    if (m.summary && (m.summaryUntil === undefined || t < m.summaryUntil)) summaryCard(m.summary, m.summaryTitle || 'SPLIT — SERENA VIADUCT', view);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, bakeMinimap, resize };
}
