// hangar-screen.js — the mission board: the Alpine Falcon logo, the four missions with their
// medals, best scores and par times from the pilot logbook, the logbook itself (sorties,
// hours, stars, refits fitted) and a strip of what the game holds, every number counted
// from the game's own tables, never typed in.

import { MEDAL_BARS, MEDALS, careerTotals } from './pilot-career.js';
import { REFITS, refitById } from './hangar-refits.js';
import { refitGlyph } from './sortie-debrief.js';

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const clock = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

/** What the strip at the bottom of the board counts. */
export function gameCounts({ missions, rings, crates, hazards, dials }) {
  return [
    [missions, 'MISSIONS'], [rings, 'RINGS'], [crates, 'CRATES'], [REFITS.length, 'REFITS'],
    [Object.keys(MEDAL_BARS).length * MEDALS.length, 'MEDALS'], [hazards, 'HAZARDS'], [dials, 'DIALS'],
  ];
}

/** Fills the #title-screen element from the mission table and the logbook. */
export function renderHangar(root, missionCards, book, counts) {
  const totals = careerTotals(book);
  root.innerHTML = `
    <div class="hg-logo"><h1>ALPINE<br>FALCON</h1><p>Val Serena Aero Club · biplane sorties over the Alps</p></div>
    <section class="hg-board">
      <h3>MISSION BOARD</h3>
      ${missionCards.map((c, i) => {
        const bar = MEDAL_BARS[c.kind], won = book.medals[c.kind];
        const medals = bar ? MEDALS.map((md) => `<i class="md md-${md}${won && MEDALS.indexOf(won) >= MEDALS.indexOf(md) ? ' on' : ''}"></i>`).join('') : '<i class="md md-free on"></i>';
        return `<button class="mission-card" data-mission="${c.kind}">
          <span class="key">${i + 1}</span>
          <span class="mc-text"><strong>${c.title}</strong><em>${c.blurb}</em></span>
          <span class="mc-medals">${medals}</span>
          <span class="mc-best">${bar ? `<b>${book.best[c.kind] ? fmt(book.best[c.kind]) : '—'}</b><small>PAR ${clock(bar.par)}</small>` : '<b>∞</b><small>NO CLOCK</small>'}</span>
        </button>`;
      }).join('')}
    </section>
    <section class="hg-log">
      <h3>PILOT LOGBOOK</h3>
      <div class="hg-log-grid">
        <div><b>${totals.sorties}</b><small>SORTIES</small></div>
        <div><b>${totals.hours.toFixed(1)}</b><small>HOURS</small></div>
        <div><b>${totals.stars}<i>/9</i></b><small>STARS</small></div>
        <div><b>${totals.medals}<i>/9</i></b><small>MEDALS</small></div>
      </div>
      <h4>REFITS FITTED ${totals.refits}/${REFITS.length}</h4>
      <div class="hg-refits">${REFITS.map((r) => `<span class="${book.refits.includes(r.id) ? 'on' : ''}" title="${r.name}">${refitGlyph(r.icon)}</span>`).join('')}</div>
      ${book.refits.length ? `<p class="hg-last">Last fitted: ${refitById(book.refits[book.refits.length - 1])?.name ?? ''}</p>` : ''}
    </section>
    <div class="hg-strip">${counts.map(([n, label]) => `<div><b>${n}</b><small>${label}</small></div>`).join('')}</div>
    <footer class="hg-keys"><span><b>1–4</b> fly</span><span><b>R F</b> throttle</span><span><b>W S A D</b> stick</span><span><b>G</b> gear</span><span><b>V</b> flaps</span><span><b>SPACE</b> drop crate</span><span><b>C</b> cockpit</span><span><b>L</b> auto-level</span></footer>`;
  return root.querySelectorAll('.mission-card');
}
