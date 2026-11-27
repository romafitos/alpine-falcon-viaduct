// sortie-debrief.js — the screen after every sortie: a letter grade stamp, the score line by
// line, the three stars, a bar chart of the mission's own splits (ring times, touchdown
// marks or crate points), then the hangar refit offer — pick 1 of 3 with keys 1–3 — that
// changes the airframe for the next sortie.

import { MEDAL_BARS } from './pilot-career.js';

const HEADLINES = { S: 'FLAWLESS LINE', A: 'SHARP FLYING', B: 'SOLID SORTIE', C: 'MADE IT HOME', F: 'SORTIE LOST' };
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** A small inline-SVG glyph per refit, drawn in currentColor. */
export function refitGlyph(icon) {
  const p = {
    tank: '<rect x="5" y="9" width="22" height="14" rx="7"/><path d="M11 9V6h10v3"/>',
    spar: '<path d="M3 20 29 12M3 24l26-8M8 18.5v4M16 16v4M24 13.5v4"/>',
    aileron: '<path d="M3 16h18l8-5M21 16l6 6"/><circle cx="21" cy="16" r="2"/>',
    strut: '<path d="M16 3v14M11 17h10l-2 6h-6z"/><circle cx="16" cy="27" r="3"/>',
    drop: '<path d="M16 4c5 8 8 12 8 16a8 8 0 0 1-16 0c0-4 3-8 8-16z"/>',
    skid: '<path d="M4 22c8 0 14-4 24-12M6 26h20"/>',
    flap: '<path d="M3 13h20l6 3-6 3H3z"/><path d="M23 19l4 6"/>',
    engine: '<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="3"/><path d="M16 5v8M16 19v8M5 16h8M19 16h8"/>',
    gyro: '<circle cx="16" cy="16" r="11"/><path d="M5 17h22"/><path d="M12 13h8"/>',
  }[icon] ?? '<circle cx="16" cy="16" r="10"/>';
  return `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
}

/** Fills the #debrief element. `earned` comes from recordSortie, `offer` from offerRefits. */
export function renderDebrief(root, m, earned, offer, opts = {}) {
  const ledger = m.ledger ? m.ledger(m) : m.debrief.filter(([k]) => k !== 'Result').map(([k, v]) => [k, v]);
  const bars = m.bars ? m.bars(m) : null;
  const bar = MEDAL_BARS[m.kind];
  const headline = m.success ? HEADLINES[earned.grade] : esc(m.reason).toUpperCase();
  const barMax = bars ? Math.max(1, ...bars.items.map((b) => b.max ?? b.value)) : 1;
  root.innerHTML = `
    <header class="db-head">
      <div class="db-kicker">SORTIE DEBRIEF · ${esc(m.title).toUpperCase()}</div>
      <h2 class="db-headline">${headline}</h2>
    </header>
    <div class="db-grid">
      <section class="db-card db-result">
        <div class="db-stamp grade-${earned.grade}">${earned.grade}</div>
        <div class="db-score"><small>FINAL SCORE</small><b>${fmt(m.score)}</b>
          ${earned.newBest ? '<i class="db-best">NEW BEST!</i>' : earned.prevBest ? `<em>best ${fmt(earned.prevBest)}</em>` : ''}</div>
        <div class="db-medal medal-${earned.medal ?? 'none'}">${earned.medal ? earned.medal.toUpperCase() + ' MEDAL' : 'NO MEDAL'}</div>
        <ul class="db-stars">${earned.stars.map((s) => `<li class="${s.won ? 'won' : ''}"><span>★</span>${esc(s.label)}</li>`).join('')}</ul>
      </section>
      <section class="db-card db-ledger">
        <h3>THE LEDGER</h3>
        ${ledger.map(([k, v]) => `<div class="db-row"><span>${esc(k)}</span><b class="${typeof v === 'number' && v < 0 ? 'neg' : ''}">${typeof v === 'number' ? (v > 0 ? '+' : '') + fmt(v) : esc(v)}</b></div>`).join('')}
        <div class="db-row db-total"><span>SCORE${bar ? ` · gold ${fmt(bar.gold)}` : ''}</span><b>${fmt(m.score)}</b></div>
        ${bars ? `<h3>${esc(bars.title)}</h3><div class="db-bars">${bars.items.map((b) => `<div class="db-bar"><i style="height:${Math.max(4, (b.value / barMax) * 100).toFixed(0)}%"></i><span>${esc(b.label)}</span></div>`).join('')}</div>` : ''}
      </section>
      <section class="db-card db-refits">
        <h3>HANGAR REFIT <em>PICK 1 OF ${offer.length}</em></h3>
        ${offer.length ? offer.map((r, i) => `
          <button class="refit-card tier-${r.tier}" data-refit="${r.id}">
            <span class="refit-key">${i + 1}</span><span class="refit-tier">${r.tier.toUpperCase()}</span>
            <span class="refit-icon">${refitGlyph(r.icon)}</span>
            <strong>${esc(r.name)}</strong><em>${esc(r.text)}</em>
          </button>`).join('') : '<p class="hint">Every refit is fitted — the Falcon is fully kitted.</p>'}
        <div class="db-fitted">FITTED ${opts.fitted ?? 0} / ${opts.total ?? 9}</div>
      </section>
    </div>
    <footer class="db-foot"><span><b>ENTER</b> fly again</span><span><b>1 2 3</b> fit a refit</span><span><b>M</b> mission board</span></footer>`;
  return root.querySelectorAll('.refit-card');
}
