// Secretions in the airways when a run begins (23/12/2026), chosen on the start screen. Dilute and thin: mucus mixed with
// fluid, a little of it (almost clear, with debris floating in it) or a third (cloudy), that fills a few segments, most often
// those that lie lowest, and stands in pools in the wide airways. Thick: mucus that sticks, as patches on the back wall of the trachea and main
// bronchi and as plugs in a few segments, most often those that lie lowest with the patient supine. Mixed: a heap in the
// bronchus intermedius and far down the left main bronchus, and plugs and dilute fluid in segments of both lungs, so that
// the fluid gets as cloudy as the saline and the suction make it.
// Blood-stained: fluid with a little blood in it, a different share in each place. Blood: undiluted, standing in a few
// segments and in pools, and partly clotted, with nothing bleeding any more. Bleeding: one segment that oozes from the
// start (bleeding.js), full to the brim, with a stream of blood running down from it. Where it lies differs from run to run and is the same again in a replay: it comes from the run's own seed. The amounts are estimates, set by
// eye: a plug in a segment is a tenth to a third of a millilitre, which is what fits there, and about 10 mL of the runny
// kinds lie in the airways drawn.

import { clamp } from '../math.js';
import { FLUID } from './fluid.js';
import { BleedingSite } from './bleeding.js';

export const SECRETIONS = ['none', 'dilute', 'thin', 'thick', 'mixed', 'stained', 'blood', 'bleeding'];
export const BLOODY = ['stained', 'blood', 'bleeding'];
const NK = 3;                    // kinds of fluid (fluid.js)
export const SHARE = { dilute: 0.035, thin: 0.32, thick: 0.32, mixed: 0.035, stained: 0.012, blood: 1, bleeding: 1 }; // of mucus in the fluid: almost clear, or cloudy; or of blood
const HELD = { dilute: 4, thin: 20, thick: 20, mixed: 4, stained: 1, blood: 40, bleeding: 40 }; // mm3 of mucus (thick, or what became of it) or of blood: less in a segment does not count
const HEAPS = { BI: { at: 0.5, share: 0.5 }, LMB: { at: 0.75, share: 0.4 } }; // how far down, and how much of the airway the middle of a heap fills: about 0.8 mL in each
const POOL_ML = 0.09;            // in each wide airway, for each mm of its radius
const SETTLES = { dilute: 900, thin: 1500, mixed: 900, stained: 900, blood: 1500, bleeding: 1500 }; // steps of a sixtieth of a second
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
 * Put secretions into dry airways. rand: the run's own generator for them, 0..1. Returns { places, site }: the places
 * that count for the results, [{ slot, cells, had }], had in mm3; and the segment that bleeds, if one does.
 */
export function placeSecretions(fluid, kind, rand) {
  if (!SHARE[kind]) return { places: [], site: null };
  const { cells, first, count } = fluid.grid, A = fluid.sdf.airway, from = segments(fluid), of = SHARE[kind], mixed = kind === 'mixed', runny = kind !== 'thick', red = BLOODY.includes(kind);
  const wide = ['TR', 'RMB', 'LMB', 'BI', 'RLL', 'LLL'].map((id) => A.branches.findIndex((b) => b.id === id)).filter((i) => i >= 0);
  if (kind === 'bleeding') return bleeds(fluid, from, rand);
  let share = of;
  const thin = (i, ml) => { fluid.add(i, ml * share, red ? 2 : 1); if (share < 1) fluid.add(i, ml * (1 - share), 0); };
  const flood = (i) => { for (const j of [first[i], ...fluid._beyond(first[i])]) thin(j, (cells[j].full / 1000) * 0.97); }; // the whole segment stands full
  // a plug that closes the airway a little way in, or a lump that leaves a gap above it
  const plugged = (i, plug) => {
    const at = Math.min(count[i] - 1, 1);
    for (let m = 0; m < count[i]; m++) fluid.stick(first[i] + m, (cells[first[i] + m].full / 1000) * (m === at ? (plug ? 1.02 : 0.65) : m < at ? 0.12 + 0.3 * rand() : (plug ? 0.9 : 0.5) * (0.5 + 0.5 * rand())));
  };
  if (mixed) for (const side of ['R', 'L']) {
    const some = from.filter((s) => s.slot[0] === side);
    for (let k = 0; k < 4 && some.length; k++) { const { i } = pick(some, rand); if (k % 2) flood(i); else plugged(i, k === 0 || rand() < 0.55); }
  } else for (let k = 0, n = (runny ? 4 : 3) + Math.floor(3 * rand()); k < n && from.length; k++) {
    const { i } = pick(from, rand);
    if (kind === 'stained') share = of * (0.3 + 1.6 * rand() * rand()); // from barely pink to red
    if (kind === 'blood' && k < 2) { clots(fluid, first[i], count[i], rand); continue; }
    if (runny) flood(i); else plugged(i, k === 0 || rand() < 0.55);
  }
  if (mixed) for (const [id, { at: down, share: fills }] of Object.entries(HEAPS)) {
    const i = A.branches.findIndex((b) => b.id === id), at = Math.round((down - 0.1 + 0.2 * rand()) * (count[i] - 1));
    if (i >= 0) for (let m = 0; m < count[i]; m++) { const d = Math.abs(m - at) / 3; if (d < 1) fluid.stick(first[i] + m, (cells[first[i] + m].full / 1000) * fills * (0.8 + 0.3 * rand()) * Math.sqrt(1 - d * d)); }
  }
  // the wide airways: along their lowest wall
  for (const i of wide) {
    if (mixed && HEAPS[A.branches[i].id]) continue;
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
  if (kind === 'blood') { // and a clot along the floor of one main bronchus
    const i = wide[1 + Math.floor(2 * rand())], at = Math.floor((0.4 + 0.3 * rand()) * count[i]);
    for (let d = -2; d <= 2; d++) { const q = first[i] + at + d; if (q >= first[i] && q < first[i] + count[i]) fluid.stick(q, (cells[q].full / 1000) * 0.22 * (0.8 + 0.4 * rand()) * Math.sqrt(1 - (d / 3) ** 2), 2); }
  }
  // it has lain there for a while: runny secretions have found their level, down into the small airways
  fluid.shut = runny;
  for (let k = 0; k < (runny ? SETTLES[kind] : 480); k++) fluid.step(1 / 60);
  if (runny) { fluid.shut = false; fluid.brim(); }
  fluid.stir.fill(0); fluid.speed.fill(0);
  // each segment with its smaller airways: those that hold mucus now are the ones to clear
  return { places: placesOf(fluid, kind), site: null };
}

function placesOf(fluid, kind) {
  const { first, count } = fluid.grid, at = {}, red = BLOODY.includes(kind);
  fluid.sdf.airway.branches.forEach((b, i) => { if (b.slot) for (let j = first[i]; j < first[i] + count[i]; j++) (at[b.slot] ||= []).push(j); });
  return Object.entries(at).map(([slot, list]) => { const p = { slot, cells: list, red, had: 0 }; p.had = held(fluid, p); return p; }).filter((p) => p.had > HELD[kind]);
}

/** Clot in the first part of a segment, with a gap over it or right across, and liquid blood held up beyond. */
function clots(fluid, i0, n, rand) {
  const { cells } = fluid.grid, shut = rand() < 0.5;
  for (let m = 0; m < n; m++) fluid.stick(i0 + m, (cells[i0 + m].full / 1000) * (shut && m === 1 ? 1.02 : 0.35 + 0.35 * rand()), 2);
  for (const j of fluid._beyond(i0)) { const free = cells[j].full - fluid.gel[j]; if (free > 0) fluid.add(j, (free / 1000) * 0.95, 2); }
}

/** One segment that bleeds, from one of its smallest airways: it has filled the segment, and has been running over for a while. */
function bleeds(fluid, from, rand) {
  const { cells, first } = fluid.grid, { i, slot } = pick(from.map((s) => ({ ...s, w: 1 })), rand), all = [first[i], ...fluid._beyond(first[i])];
  const ends = all.filter((j) => cells[j].store >= 0), site = new BleedingSite(fluid, ends[Math.floor(rand() * ends.length) % ends.length], slot);
  for (const j of all) fluid.add(j, (cells[j].full / 1000) * 0.97, 2);
  fluid.shut = true;
  for (let k = 0; k < 600; k++) fluid.step(1 / 60);
  fluid.shut = false; fluid.brim();
  for (let k = 0; k < 2400; k++) { site.step(5 / 60); fluid.step(1 / 60); } // (some three minutes of it, hurried)
  site.t = 0;
  fluid.stir.fill(0); fluid.speed.fill(0); fluid.aged.fill(0);
  return { places: placesOf(fluid, 'bleeding'), site };
}

/** mm3 of mucus in a place: the thick for as much as saline makes of it, and what is mixed into fluid. Or of blood, with clot. */
function held(fluid, p) {
  if (p.red) return p.cells.reduce((a, j) => a + fluid.clot[j] + fluid.mix[j * NK + 2], 0);
  return p.cells.reduce((a, j) => a + FLUID.swells.value * fluid.gel[j] + fluid.mix[j * NK + 1], 0);
}

/** How many of those places have been cleared, of how many. */
export function clearedOf(fluid, places) { return { of: places.length, cleared: places.filter((p) => held(fluid, p) < CLEARED * p.had).length }; }
