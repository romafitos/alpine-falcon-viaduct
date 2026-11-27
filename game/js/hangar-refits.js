// hangar-refits.js — between sorties the Val Serena ground crew offers three refits and the
// pilot fits one. Each refit is a real change to the airframe the physics and the fuel and
// hull model read through aircraft.mods: a bigger tank, tougher spars, quicker ailerons,
// softer struts, a leaner mixture... Refits stack, and every sortie flies with the set fitted.

export const REFITS = [
  { id: 'long-range-tank', name: 'Long-Range Tank', tier: 'common', icon: 'tank', text: 'Fuel capacity +25%. Longer patrols, a heavier take-off.', apply(s) { s.fuelCapacity *= 1.25; s.fuel *= 1.25; } },
  { id: 'ash-spars', name: 'Ash Wing Spars', tier: 'common', icon: 'spar', text: 'Every hit to the hull does 30% less damage.', apply(s) { s.mods.damage *= 0.7; } },
  { id: 'balanced-ailerons', name: 'Balanced Ailerons', tier: 'common', icon: 'aileron', text: 'Roll rate +15% at every speed.', apply(s) { s.mods.roll *= 1.15; } },
  { id: 'oleo-struts', name: 'Oleo Struts', tier: 'common', icon: 'strut', text: 'Touchdowns up to 160 fpm firmer land clean.', apply(s) { s.mods.hardSink += 0.8; } },
  { id: 'lean-mixture', name: 'Lean Mixture Jets', tier: 'common', icon: 'drop', text: 'Fuel burn −12% at every throttle.', apply(s) { s.mods.burn *= 0.88; } },
  { id: 'steel-skids', name: 'Steel Tail Skid', tier: 'common', icon: 'skid', text: 'Rough-meadow rollouts do 70% less damage.', apply(s) { s.mods.rough *= 0.3; } },
  { id: 'wide-chord-flaps', name: 'Wide-Chord Flaps', tier: 'rare', icon: 'flap', text: 'Lift +6%: slower approaches, a later stall.', apply(s) { s.mods.lift *= 1.06; } },
  { id: 'cowled-radial', name: 'Cowled Radial', tier: 'rare', icon: 'engine', text: 'Thrust +8% — climbs out loaded with crates.', apply(s) { s.mods.thrust *= 1.08; } },
  { id: 'gyro-leveller', name: 'Gyro Wing-Leveller', tier: 'rare', icon: 'gyro', text: 'Auto-level (L) holds the wings 40% firmer.', apply(s) { s.mods.assist *= 1.4; } },
];

const BY_ID = new Map(REFITS.map((r) => [r.id, r]));

/** Fits every owned refit to a fresh aircraft state, in the order they were bought. */
export function applyRefits(aircraft, owned) {
  for (const id of owned) BY_ID.get(id)?.apply(aircraft);
  return aircraft;
}

/** Three refits not yet owned, one of them rare while any rare is left; seeded, so the
 *  same logbook always sees the same offer. */
export function offerRefits(owned, seed) {
  const free = REFITS.filter((r) => !owned.includes(r.id));
  let x = (seed * 2654435761) >>> 0;
  const rand = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const rares = free.filter((r) => r.tier === 'rare'), commons = free.filter((r) => r.tier !== 'rare');
  const pick = (list) => list.splice(Math.floor(rand() * list.length), 1)[0];
  const offer = [];
  if (rares.length) offer.push(pick(rares));
  while (offer.length < 3 && (commons.length || rares.length)) offer.push(pick(commons.length ? commons : rares));
  return offer;
}

/** Fits refit `id` to the logbook (once only). Returns the refit, or null. */
export function fitRefit(owned, id) {
  if (owned.includes(id) || !BY_ID.has(id)) return null;
  owned.push(id);
  return BY_ID.get(id);
}

export const refitById = (id) => BY_ID.get(id) ?? null;
