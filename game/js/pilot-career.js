// pilot-career.js — the pilot's logbook across sorties: a bronze / silver / gold score bar
// and a par time for every scored mission, best scores, three stars a sortie can earn,
// hours flown and the refits fitted. Saved in localStorage when the browser allows it,
// otherwise kept for the session.

export const MEDAL_BARS = {
  slalom: { bronze: 6500, silver: 8000, gold: 9200, par: 300, unit: 'rings' },
  landing: { bronze: 6000, silver: 8000, gold: 9500, par: 110, unit: 'marks' },
  supply: { bronze: 2500, silver: 3800, gold: 5000, par: 240, unit: 'crates' },
};
export const MEDALS = ['bronze', 'silver', 'gold'];
const KEY = 'alpine-falcon-logbook-v1';

function blankLogbook() {
  return { sorties: 0, seconds: 0, best: {}, medals: {}, stars: {}, refits: [], offers: 0, last: null };
}

/** The saved logbook, or a fresh one. `store` defaults to localStorage (absent in tests). */
export function loadLogbook(store = globalThis.localStorage) {
  try {
    const raw = store?.getItem(KEY);
    if (raw) return { ...blankLogbook(), ...JSON.parse(raw) };
  } catch { /* private mode or blocked storage: a session logbook */ }
  return blankLogbook();
}

export function saveLogbook(book, store = globalThis.localStorage) {
  try { store?.setItem(KEY, JSON.stringify(book)); } catch { /* storage full or blocked */ }
}

/** The best medal a score earns on a mission, or null. */
export function medalFor(kind, score) {
  const bar = MEDAL_BARS[kind];
  if (!bar) return null;
  return score >= bar.gold ? 'gold' : score >= bar.silver ? 'silver' : score >= bar.bronze ? 'bronze' : null;
}

/** Letter grade of a finished sortie: S gold, A silver, B bronze, C completed, F failed. */
export function sortieGrade(m) {
  if (!m.success) return 'F';
  return { gold: 'S', silver: 'A', bronze: 'B' }[medalFor(m.kind, m.score)] ?? 'C';
}

/** The three stars of a sortie: completed, inside par time, hull kept at 90% or better. */
export function sortieStars(m) {
  const bar = MEDAL_BARS[m.kind];
  return [
    { label: 'Mission complete', won: !!m.success },
    { label: bar ? `Under par ${Math.floor(bar.par / 60)}:${String(bar.par % 60).padStart(2, '0')}` : 'Under par', won: !!m.success && !!bar && m.time <= bar.par },
    { label: 'Hull 90%+', won: !!m.success && m.aircraft.hull >= 90 },
  ];
}

/** Writes a finished sortie into the logbook; returns what it earned. */
export function recordSortie(book, m) {
  const grade = sortieGrade(m), stars = sortieStars(m), medal = m.success ? medalFor(m.kind, m.score) : null;
  const prevBest = book.best[m.kind] ?? 0;
  book.sorties += 1;
  book.seconds += Math.round(m.time);
  const newBest = m.success && m.score > prevBest;
  if (newBest) book.best[m.kind] = m.score;
  const rank = (x) => (x ? MEDALS.indexOf(x) : -1);
  if (rank(medal) > rank(book.medals[m.kind])) book.medals[m.kind] = medal;
  book.stars[m.kind] = Math.max(book.stars[m.kind] ?? 0, stars.filter((s) => s.won).length);
  book.last = { kind: m.kind, score: m.score, grade };
  return { grade, stars, medal, newBest, prevBest };
}

/** Totals for the hangar board. */
export function careerTotals(book) {
  // a gold also holds the silver and the bronze under it: 3 medals a mission, 9 in all
  const medals = Object.values(book.medals).reduce((a, x) => a + (x ? MEDALS.indexOf(x) + 1 : 0), 0);
  const stars = Object.values(book.stars).reduce((a, b) => a + b, 0);
  return { sorties: book.sorties, hours: book.seconds / 3600, medals, stars, refits: book.refits.length };
}
