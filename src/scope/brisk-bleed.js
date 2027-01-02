// Brisk bleeding from a segment after a biopsy: a BleedingSite subclass with a much higher rate and almost no decay of its own.
// State per site: t (s since it began), seal 0..1, doses[], calm 0..1, pulled (s of suction on the clot), again, stopped,
// stoppedS, lost (mL), stubborn (the clot never sets fully), here (the tip is on the path to the site), pulse (the heartbeat),
// rate (mL/s this tick), spot (where the biopsy was taken, for the drawing), rev (1: as in 0.36.0, 2: see step()), tamponS (s a
// balloon has held it, balloon.js), undone (times a balloon let go before the clot had set). Each step() seeps mL into the fluid
// grid cell it sits on.
//
// Exports: BRISK (tuned values, each with its basis), TREATMENTS (one entry per drug: display name, dose-slider bounds and the
// terms the model reads) and TREATS, the dose helpers fitDose/holdDose/doseMl/doseWords/doseWorks (all pure), and BriskSite.
// What each tuned value and dose means and where it comes from: docs/sources.md.
//
// Replay determinism: the only state is on the instance, every term is driven by dt, and nothing reads a clock, Math.random or
// any global, so the same frames replayed give the same numbers.

import { BleedingSite } from './bleeding.js';
import { smoothstep } from '../math.js';

export const BRISK = {
  mlS: { value: 0.67, basis: 'estimate' },
  slowsS: { value: 900, basis: 'estimate' },
  held: { value: 0.85, basis: 'estimate' },
  fillsMl: { value: 5, basis: 'estimate' },
  sealsS: { value: 180, basis: 'literature' },
  loosensS: { value: 25, basis: 'estimate' },
  drugsSeal: { value: 0.8, basis: 'estimate' },
  suckSlows: { value: 0.5, basis: 'estimate' },
  loose: { value: 0.6, basis: 'estimate' },
  staysS: { value: 30, basis: 'estimate' },
  pullsS: { value: 3, basis: 'estimate' },
  againShare: { value: 0.5, basis: 'estimate' },
  clotS: { value: 150, basis: 'estimate' },
  holdsAtMost: { value: 0.78, basis: 'estimate' },
  pulses: { value: 0.5, basis: 'estimate' },
  calmsAtMost: { value: 0.6, basis: 'estimate' },
  racesBpm: { value: 11, basis: 'estimate' },
  chillsBpm: { value: 25, basis: 'estimate' },
  slowestBpm: { value: -35, basis: 'estimate' },
  plugHolds: { value: 0.9, basis: 'estimate' },
  setsS: { value: 180, basis: 'estimate' },
};
/**
 * What can be given. The dose is chosen in the menu: min to max in steps of step, starting at min, and it works in full from
 * works upwards (none of them does more above that). was: the one dose of 0.32.0, for a replay or a script that names none.
 * most: how many times (then no more is handed over). calms: how much of the bleeding a full dose takes away while it works,
 * clots: how much it helps the clot along, fromS, lastsS: when it works, s after it was given. unit: what the dose is counted in.
 */
export const TREATMENTS = {
  cold: { name: 'Cold saline', unit: 'mL', min: 1, max: 20, step: 1, works: 5, was: 10, most: 9, calms: 0.3, clots: 0.25, fromS: 3, lastsS: 75, basis: 'guideline' },
  txa: { name: 'Tranexamic acid', unit: 'mg', min: 100, max: 1000, step: 100, works: 100, was: 100, most: 3, calms: 0.1, clots: 0.75, fromS: 25, lastsS: 900, basis: 'literature' },
  adr: { name: 'Adrenaline', unit: 'mcg', min: 20, max: 200, step: 20, works: 100, was: 200, most: 3, calms: 0.5, clots: 0.35, fromS: 20, lastsS: 360, basis: 'literature' },
};
export const TREATS = Object.keys(TREATMENTS);
const r1 = (x) => Math.round(x * 10) / 10;
/** A dose held to the range of its menu slider, and to a whole step. */
export const fitDose = (T, d) => Math.min(T.max, Math.max(T.min, Math.round((Number(d) || 0) / T.step) * T.step));
export const holdDose = (id, d) => fitDose(TREATMENTS[id], d);
/** The volume of a dose, mL: saline as it is, tranexamic acid at 100 mg/mL diluted to at least 2 mL, adrenaline as 1:10,000. */
export const doseMl = (id, d) => (id === 'cold' ? d : id === 'txa' ? Math.max(2, d / 100) : d / 100);
/** id, d: a treatment and its dose. Returns display text, e.g. '100 mcg in 1 mL of 1:10,000'. Pure. */
export const doseWords = (id, d) => (id === 'cold' ? `${r1(d)} mL` : id === 'txa' ? `${r1(d)} mg in ${r1(doseMl(id, d))} mL` : `${r1(d)} mcg in ${r1(doseMl(id, d))} mL of 1:10,000`);
/** How much of its full effect a dose has, 0..1. */
export const doseWorks = (id, d) => Math.min(1, d / TREATMENTS[id].works);
const v = (k) => BRISK[k].value, SHUT = 0.5; // from here on the tip closes the airway

export class BriskSite extends BleedingSite {
  /**
   * cell, slot: as in bleeding.js; slotOf(i): the segment slice i lies in, or null; much: this run's rate against the usual one;
   * stubborn: the clot never sets fully, so the wedge and the drugs slow it but never seal it (it needs tamponade).
   * rev: 2 for a run that writes bleedRev 2 in its header: a stubborn site is steady, does not fade by itself and keeps at least
   * 1 - calmsAtMost of its rate whatever is given; the beat no longer changes the rate (drawn as a spurt instead). 1 plays as 0.36.0.
   */
  constructor(fluid, cell, slot, slotOf, much = 1, stubborn = false, rev = 1) {
    super(fluid, cell, slot);
    this.slotOf = slotOf;
    this.stubborn = !!stubborn;
    this.rev = rev >= 2 ? 2 : 1;
    this.rate = 0;        // mL/s seeped in the last step
    this.spot = null;     // where the biopsy was taken (bleed-spot.js), for the drawing
    this.mlS = v('mlS') * much;
    this.doses = [];      // each: { id, at: s after it began, share: of it that is there, left: s it still has to lie there }
    this.again = 0;       // times it began again
    this.stoppedS = null; // s after it began when it last stopped
    this.pulled = 0;      // s that suction has been on the fresh clot
    this.calm = 0;        // how much of it the drugs hold back now, 0..1
    this.here = false;    // the tip lies on the way to the cell (the last step)
    this.tamponS = 0;     // s that a balloon has held it (plug at or over plugHolds)
    this.undone = 0;      // times a stubborn site opened again because the balloon let go before setsS
    this.pulse = null;    // where the heart is in its beat, -0.6 to 1 and 0 on average over a beat (patient.js pulse); rev 1: the rate of a stubborn site follows it; rev 2: only the drawing does; null: without the cues
  }

  /** i: a fluid-grid slice index, or < 0. Returns [i, ...slices beyond it] when the bleeding cell lies in that set, else []. Pure. */
  _on(i) {
    if (i < 0) return [];
    const on = this.fluid._beyond(i);
    return i === this.cell || on.includes(this.cell) ? [i, ...on] : [];
  }

  /** i: slice index. wedged: 0..1. Returns the share of a dose given there that reaches the cell, 0..1. Pure. */
  reaches(i, wedged) {
    const on = this._on(i), { cells } = this.fluid.grid;
    if (!on.length) return 0;
    if (wedged >= SHUT) return 1;
    // loose: it runs into every airway beyond the tip, so from above the segment only its share of it comes here
    const ends = on.filter((j) => cells[j].store >= 0);
    return v('loose') * (ends.filter((j) => this.slotOf(j) === this.slot).length / ends.length);
  }

  /** id, i, wedged, dose: pushes one entry onto doses. Returns the share that reached the cell, 0..1. */
  give(id, i, wedged, dose = TREATMENTS[id].was) {
    const share = this.reaches(i, wedged), d = holdDose(id, dose);
    this.doses.push({ id, dose: d, works: doseWorks(id, d), at: this.t, share, first: share, left: v('staysS') });
    return share;
  }

  /** ml: mL drawn up. here: whether the tip is on the bleeding path. Shrinks the share of each dose still settling. */
  drew(ml, here) {
    if (!here || !(ml > 0)) return;
    for (const d of this.doses) if (d.left > 0) d.share *= Math.exp(-ml / (1.5 * doseMl(d.id, d.dose)));
  }

  /** Returns { calm, clot }, each 0..1, from doses and t. Pure: reads state, mutates none. */
  _drugs() {
    let bleeds = 1, clots = 1;
    for (const d of this.doses) {
      const T = TREATMENTS[d.id], s = this.t - d.at, on = d.works * d.share * smoothstep(0, T.fromS, s) * (1 - smoothstep(T.lastsS, 1.3 * T.lastsS, s));
      bleeds *= 1 - T.calms * on; clots *= 1 - T.clots * on;
    }
    return { calm: 1 - bleeds, clot: 1 - clots };
  }

  /**
   * One tick. dt: s. slice: the slice the lens is in, or -1. tipR: mm. suction: 0..1. plug: 0..1, how well a balloon closes the way
   * out of the bleeding segment (balloon.js; 0 is none, and then every term is as it was without one). Mutates t, doses, here,
   * wedged, calm, seal, pulled, stopped, stoppedS, again, undone, tamponS, lost, rate, and seeps mL into the fluid grid. Reads pulse (rev 1).
   */
  step(dt, slice = -1, tipR = 0, suction = 0, plug = 0) {
    const F = this.fluid, here = this._on(slice).length > 0;
    this.here = here;
    this.rate = 0;
    this.t += dt;
    if (plug >= v('plugHolds')) this.tamponS += dt;
    for (const d of this.doses) if (d.left > 0) d.left -= dt;
    this.wedged = here ? smoothstep(0.62, 0.9, tipR / F.grid.cells[slice].r) : 0;
    const near = here && this.slotOf(slice) === this.slot; // in the segment itself
    if (this.stopped && this.stubborn && this.tamponS > 0 && this.tamponS < v('setsS') && plug < v('plugHolds')) {
      // stopped by a balloon that has let go before the clot has set
      this.stopped = false; this.pulled = 0; this.undone++;
      this.seal = v('holdsAtMost');
    } else if (this.stopped) {
      this.pulled = near && suction > 0.4 ? this.pulled + dt : Math.max(0, this.pulled - dt);
      if (this.pulled < v('pullsS')) return;
      this.stopped = false; this.pulled = 0; this.again++;
      this.seal = 1 - v('againShare');
    }
    const drugs = this._drugs(), clot = drugs.clot, W = Math.max(this.wedged, plug), holds = W + v('drugsSeal') * clot; // (a balloon holds it as the wedge does)
    // rev 2: a site that never settles is one the drugs do not settle either, so stacking doses takes off no more than calmsAtMost of it
    const calm = this.rev >= 2 && this.stubborn ? Math.min(drugs.calm, v('calmsAtMost')) : drugs.calm;
    this.calm = calm;
    const eased = near && suction > 0.2 ? 1 - v('suckSlows') : 1;
    // a stubborn site seals only to holdsAtMost, so it slows and stays: holding on and giving more never finishes it; a balloon lifts that cap by its plug
    const top = this.stubborn ? v('holdsAtMost') + (1 - v('holdsAtMost')) * plug : 1;
    this.seal = Math.min(top, Math.max(0, this.seal + (W >= SHUT || clot > 0.2 ? (holds * eased * dt) / v('sealsS') : -dt / v('loosensS'))));
    if (this.seal >= 1) { this.stopped = true; this.stoppedS = this.t; return; }
    // rev 1: a site that never settles runs with the beat, by up to half again (0 on average over a beat: the mean rate is the same).
    // rev 2: the rate is steady, and a site that never settles does not fade by itself
    const beat = this.rev < 2 && this.stubborn && this.pulse !== null ? 1 + v('pulses') * this.pulse : 1;
    const fades = this.rev >= 2 && this.stubborn ? 1 : Math.exp(-this.t / v('slowsS'));
    const ml = this.mlS * fades * (1 - 0.8 * this.seal) * (1 - calm) * (1 - v('held') * W * Math.min(1, this.lost / v('fillsMl'))) * beat * dt;
    this.lost += ml;
    this.rate = ml / dt;
    F.seep(this.cell, ml);
  }

  /** Returns the change in heart rate from the doses given, beats/min: positive for adrenaline, negative for cold saline, floored at slowestBpm. Pure. */
  get races() {
    let n = 0;
    for (const d of this.doses) {
      const s = this.t - d.at;
      if (d.id === 'adr') n += v('racesBpm') * (d.dose / 100) * smoothstep(10, 45, s) * (1 - smoothstep(180, 420, s));
      if (d.id === 'cold') n -= v('chillsBpm') * (d.dose / 50) * smoothstep(5, 30, s) * (1 - smoothstep(120, 300, s));
    }
    return Math.max(v('slowestBpm'), n);
  }
}
