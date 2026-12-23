// Secretions in the airways when a run begins (23/12/2026), chosen on the start screen. Dilute and thin: mucus mixed with
// fluid, a little of it (almost clear, with debris floating in it) or a third (cloudy), that fills a few segments, most often
// those that lie lowest, and stands in pools in the wide airways. Thick: mucus that sticks, as patches on the back wall of the trachea and main
// bronchi and as plugs in a few segments, most often those that lie lowest with the patient supine. Where it lies differs
// from run to run and is the same again in a replay: it comes from the run's own seed. The amounts are estimates, set by
// eye: a plug in a segment is a tenth to a third of a millilitre, which is what fits there, and about 10 mL of the runny
// kinds lie in the airways drawn.

import { clamp } from '../math.js';

export const SECRETIONS = ['none', 'dilute', 'thin', 'thick'];
const NK = 3;                    // kinds of fluid (fluid.js)
export const SHARE = { dilute: 0.035, thin: 0.32, thick: 0.32 }; // of mucus in the fluid: almost clear, or cloudy
const HELD = { dilute: 4, thin: 20, thick: 20 }; // mm3 of mucus: less in a segment does not count
const POOL_ML = 0.09;            // in each wide airway, for each mm of its radius
const SETTLES = { dilute: 900, thin: 1500 }; // steps of a sixtieth of a second
const CLEARED = 0.15;            // an airway counts as cleared with less than this share of its mucus left

/** The airways named as segments, first branch of each, with how readily secretions gather there. */
function segments(fluid) {
  const { cells, first, count } = fluid.grid, B = fluid.sdf.airway.branches, seen = new Set(), out = [];
  B.forEach((b, i) => {
    if (!b.slot || seen.has(b.slot)) return;
    seen.add(b.slot);
    const c = cells[first[i]];
    if (c.r < 1.9) return;
    out.push({ i, slot: b.slot, w: (0.25 + Math.max(0, c.fall + 0.25) + 0.03 * Math.max(0, c.c[1])) ** 2 });
  });
  return out;
}
function pick(list, rand) {
  let x = rand() * list.reduce((a, s) => a + s.w, 0), k = 0;
  while (k < list.length - 1 && (x -= list[k].w) > 0) k++;
  return list.splice(k, 1)[0];
}

/**
 * Put secretions into dry airways. rand: the run's own generator for them, 0..1. Returns the places that count for the
 * results: [{ slot, cells, had }], had in mm3.
 */
export function placeSecretions(fluid, kind, rand) {
  if (!SHARE[kind]) return [];
  const { cells, first, count } = fluid.grid, A = fluid.sdf.airway, from = segments(fluid), of = SHARE[kind], runny = kind !== 'thick';
  const wide = ['TR', 'RMB', 'LMB', 'BI', 'RLL', 'LLL'].map((id) => A.branches.findIndex((b) => b.id === id)).filter((i) => i >= 0);
  const thin = (i, ml) => { fluid.add(i, ml * of, 1); fluid.add(i, ml * (1 - of), 0); };
  const n = (runny ? 4 : 3) + Math.floor(3 * rand());
  for (let k = 0; k < n && from.length; k++) {
    const { i } = pick(from, rand);
    if (runny) { for (const j of [first[i], ...fluid._beyond(first[i])]) thin(j, (cells[j].full / 1000) * 0.97); continue; } // the whole segment stands full
    // a plug that closes the airway a little way in, or a lump that leaves a gap above it
    const plug = k === 0 || rand() < 0.55, at = Math.min(count[i] - 1, 1);
    for (let m = 0; m < count[i]; m++) fluid.stick(first[i] + m, (cells[first[i] + m].full / 1000) * (m === at ? (plug ? 1.02 : 0.65) : m < at ? 0.12 + 0.3 * rand() : (plug ? 0.9 : 0.5) * (0.5 + 0.5 * rand())));
  }
  // the wide airways: along their lowest wall
  for (const i of wide) {
    const c = cells[first[i]], some = runny ? 1 : 1 + Math.floor(rand() * (count[i] > 8 ? 3 : 1.6));
    for (let m = 0; m < some; m++) {
      const j = first[i] + clamp(Math.floor((0.25 + 0.7 * rand()) * count[i]), 0, count[i] - 1);
      if (runny) thin(j, POOL_ML * c.r * (0.5 + rand()));
      else for (let d = -1; d <= 1; d++) {
        const q = j + d;
        if (q >= first[i] && q < first[i] + count[i]) fluid.stick(q, (cells[q].full / 1000) * (d ? 0.03 : 0.07) * (0.5 + rand()));
      }
    }
    if (!runny) thin(first[i] + Math.floor(rand() * count[i]), 0.012 * c.r * (0.5 + rand()));
  }
  // it has lain there for a while: runny secretions have found their level, down into the small airways
  fluid.shut = runny;
  for (let k = 0; k < (runny ? SETTLES[kind] : 480); k++) fluid.step(1 / 60);
  if (runny) { fluid.shut = false; fluid.brim(); }
  fluid.stir.fill(0); fluid.speed.fill(0);
  // each segment with its smaller airways: those that hold mucus now are the ones to clear
  const at = {};
  A.branches.forEach((b, i) => { if (b.slot) for (let j = first[i]; j < first[i] + count[i]; j++) (at[b.slot] ||= []).push(j); });
  return Object.entries(at).map(([slot, list]) => { const p = { slot, cells: list, had: 0 }; p.had = held(fluid, p); return p; }).filter((p) => p.had > HELD[kind]);
}

/** mm3 of mucus in a place, thick or mixed into fluid. */
function held(fluid, p) { return p.cells.reduce((a, j) => a + fluid.gel[j] + fluid.mix[j * NK + 1], 0); }

/** How many of those places have been cleared, of how many. */
export function clearedOf(fluid, places) { return { of: places.length, cleared: places.filter((p) => held(fluid, p) < CLEARED * p.had).length }; }
