// Brisk bleeding from a segment after a biopsy (27/12/2026), and what is done about it down the scope. It is a bleeding.js site
// that runs some eight times faster and hardly slows by itself, so that it has to be stopped: by the scope held wedged in the
// segment, cold saline, tranexamic acid and adrenaline. How fast it bleeds, and how much each of these helps, are estimates set
// so that good technique stops it in some two to four minutes, and so that none of the drugs looks better than another at the
// end: in a randomised trial they were alike. The doses are the published ones (basis: literature, guideline).
//
// Holding the wedge lets clot seal the place. Until that is done, letting go undoes it within half a minute. A drug works only as
// far as it gets to the place, and only what is not sucked straight back up.

import { BleedingSite } from './bleeding.js';
import { smoothstep } from '../math.js';

export const BRISK = {
  mlS: { value: 0.67, basis: 'estimate', note: 'about 40 mL a minute at first, a fifth more or less from one run to the next. Nothing published was found that measured it' },
  slowsS: { value: 900, basis: 'estimate', note: 'left alone, it falls to a third over this long: too slow to wait for' },
  held: { value: 0.85, basis: 'estimate', note: 'the share a wedged scope holds back, once the segment behind it is full' },
  fillsMl: { value: 5, basis: 'estimate', note: 'mL that wells up first, as the segment fills: only then does the wedge hold back anything' },
  sealsS: { value: 180, basis: 'estimate', note: 'of holding the wedge with nothing else given. Teaching runs from 2 to 5 minutes up to 10 to 15 (British Thoracic Society 2013)' },
  loosensS: { value: 25, basis: 'estimate', note: 'and with the wedge let go before that, and no drug working, the clot is gone again after about this long' },
  drugsSeal: { value: 0.8, basis: 'estimate', note: 'drugs working at their best seal it, without a wedge, at this share of the speed of a wedge; with one, on top of it' },
  suckSlows: { value: 0.5, basis: 'estimate', note: 'suction held on in the segment takes this much off the sealing: it draws the new clot away' },
  loose: { value: 0.6, basis: 'estimate', note: 'the share of a dose that gets there with the scope in the segment but not wedged' },
  staysS: { value: 30, basis: 'estimate', note: 'a dose has to lie there this long; suction before that draws it off again' },
  pullsS: { value: 3, basis: 'estimate', note: 'suction held on the fresh clot this long pulls it off, and it bleeds again' },
  againShare: { value: 0.5, basis: 'estimate', note: 'at this share of the first rate' },
  clotS: { value: 150, basis: 'estimate', note: 'fresh blood in this drill clots where it stands still after this long (2 to 8 minutes in a capillary tube)' },
  racesBpm: { value: 11, basis: 'estimate', note: 'each 100 mcg of adrenaline makes the heart this much faster for some minutes, wherever in the airways it went' },
  chillsBpm: { value: 25, basis: 'estimate', note: 'and 50 mL of cold saline in one dose slows it this much: transient sinus bradycardia, and complete heart block, are described after large volumes' },
  slowestBpm: { value: -35, basis: 'estimate', note: 'as far as the heart is let slow for cold saline, however much is given' },
};
/**
 * What can be given. The dose is chosen in the menu: min to max in steps of step, starting at min, and it works in full from
 * works upwards (none of them does more above that). was: the one dose of 0.32.0, for a replay or a script that names none.
 * most: how many times (then no more is handed over). calms: how much of the bleeding a full dose takes away while it works,
 * clots: how much it helps the clot along, fromS, lastsS: when it works, s after it was given. unit: what the dose is counted in.
 */
export const TREATMENTS = {
  cold: { name: 'Cold saline', unit: 'mL', min: 1, max: 20, step: 1, works: 5, was: 10, most: 9, calms: 0.3, clots: 0.25, fromS: 3, lastsS: 75, basis: 'guideline', note: '5 to 10 mL at 4 °C, repeated (British Thoracic Society 2013). No agreed ceiling: published series run from 5 mL to over 500 mL' },
  txa: { name: 'Tranexamic acid', unit: 'mg', min: 100, max: 1000, step: 100, works: 100, was: 100, most: 3, calms: 0.1, clots: 0.75, fromS: 25, lastsS: 900, basis: 'literature', note: '100 mg, up to 3 times (randomised trial, PMID 36273651). Published doses run from 100 to 1500 mg, and nothing found shows more than 100 mg works better' },
  adr: { name: 'Adrenaline', unit: 'mcg', min: 20, max: 200, step: 20, works: 100, was: 200, most: 3, calms: 0.5, clots: 0.35, fromS: 20, lastsS: 360, basis: 'literature', note: '100 to 200 mcg of 1:10,000 an aliquot, never more than 200 mcg at once, and about 600 mcg in all (Society for Advanced Bronchoscopy bleeding tool kit 2024; 0.2 mg three times in the trial)' },
};
export const TREATS = Object.keys(TREATMENTS);
const r1 = (x) => Math.round(x * 10) / 10;
/** A dose held to the range of its menu slider, and to a whole step. */
export const fitDose = (T, d) => Math.min(T.max, Math.max(T.min, Math.round((Number(d) || 0) / T.step) * T.step));
export const holdDose = (id, d) => fitDose(TREATMENTS[id], d);
/** The volume of a dose, mL: saline as it is, tranexamic acid at 100 mg/mL diluted to at least 2 mL, adrenaline as 1:10,000. */
export const doseMl = (id, d) => (id === 'cold' ? d : id === 'txa' ? Math.max(2, d / 100) : d / 100);
/** A dose in words, as it would be said at the bedside. */
export const doseWords = (id, d) => (id === 'cold' ? `${r1(d)} mL` : id === 'txa' ? `${r1(d)} mg in ${r1(doseMl(id, d))} mL` : `${r1(d)} mcg in ${r1(doseMl(id, d))} mL of 1:10,000`);
/** How much of its full effect a dose has, 0..1. */
export const doseWorks = (id, d) => Math.min(1, d / TREATMENTS[id].works);
const v = (k) => BRISK[k].value, SHUT = 0.5; // from here on the tip closes the airway

export class BriskSite extends BleedingSite {
  /** cell, slot: as in bleeding.js; slotOf(i): the segment slice i lies in, or null; much: this run's rate against the usual one. */
  constructor(fluid, cell, slot, slotOf, much = 1) {
    super(fluid, cell, slot);
    this.slotOf = slotOf;
    this.mlS = v('mlS') * much;
    this.doses = [];      // each: { id, at: s after it began, share: of it that is there, left: s it still has to lie there }
    this.again = 0;       // times it began again
    this.stoppedS = null; // s after it began when it last stopped
    this.pulled = 0;      // s that suction has been on the fresh clot
    this.calm = 0;        // how much of it the drugs hold back now, 0..1
  }

  /** The slices from i on, or none where the place that bleeds does not lie beyond it. */
  _on(i) {
    if (i < 0) return [];
    const on = this.fluid._beyond(i);
    return i === this.cell || on.includes(this.cell) ? [i, ...on] : [];
  }

  /** The share of what is given with the tip in slice i that gets to the place, 0..1. */
  reaches(i, wedged) {
    const on = this._on(i), { cells } = this.fluid.grid;
    if (!on.length) return 0;
    if (wedged >= SHUT) return 1;
    // loose: it runs into every airway beyond the tip, so from above the segment only its share of it comes here
    const ends = on.filter((j) => cells[j].store >= 0);
    return v('loose') * (ends.filter((j) => this.slotOf(j) === this.slot).length / ends.length);
  }

  /** A dose went in with the tip in slice i. Returns the share that got there. */
  give(id, i, wedged, dose = TREATMENTS[id].was) {
    const share = this.reaches(i, wedged), d = holdDose(id, dose);
    this.doses.push({ id, dose: d, works: doseWorks(id, d), at: this.t, share, first: share, left: v('staysS') });
    return share;
  }

  /** Suction has taken ml up from the airway beyond the tip: what was given last goes with it. */
  drew(ml, here) {
    if (!here || !(ml > 0)) return;
    for (const d of this.doses) if (d.left > 0) d.share *= Math.exp(-ml / (1.5 * doseMl(d.id, d.dose)));
  }

  /** The drugs' work now: { calm, clot }, each 0..1. */
  _drugs() {
    let bleeds = 1, clots = 1;
    for (const d of this.doses) {
      const T = TREATMENTS[d.id], s = this.t - d.at, on = d.works * d.share * smoothstep(0, T.fromS, s) * (1 - smoothstep(T.lastsS, 1.3 * T.lastsS, s));
      bleeds *= 1 - T.calms * on; clots *= 1 - T.clots * on;
    }
    return { calm: 1 - bleeds, clot: 1 - clots };
  }

  /** slice: the one the lens is in, or -1; tipR: mm; suction: 0..1 in the channel. */
  step(dt, slice = -1, tipR = 0, suction = 0) {
    const F = this.fluid, here = this._on(slice).length > 0;
    this.t += dt;
    for (const d of this.doses) if (d.left > 0) d.left -= dt;
    this.wedged = here ? smoothstep(0.62, 0.9, tipR / F.grid.cells[slice].r) : 0;
    const near = here && this.slotOf(slice) === this.slot; // in the segment itself
    if (this.stopped) {
      this.pulled = near && suction > 0.4 ? this.pulled + dt : Math.max(0, this.pulled - dt);
      if (this.pulled < v('pullsS')) return;
      this.stopped = false; this.pulled = 0; this.again++;
      this.seal = 1 - v('againShare');
    }
    const { calm, clot } = this._drugs(), W = this.wedged, holds = W + v('drugsSeal') * clot;
    this.calm = calm;
    const eased = near && suction > 0.2 ? 1 - v('suckSlows') : 1;
    this.seal = Math.min(1, Math.max(0, this.seal + (W >= SHUT || clot > 0.2 ? (holds * eased * dt) / v('sealsS') : -dt / v('loosensS'))));
    if (this.seal >= 1) { this.stopped = true; this.stoppedS = this.t; return; }
    const ml = this.mlS * Math.exp(-this.t / v('slowsS')) * (1 - 0.8 * this.seal) * (1 - calm) * (1 - v('held') * W * Math.min(1, this.lost / v('fillsMl'))) * dt;
    this.lost += ml;
    F.seep(this.cell, ml);
  }

  /** How much faster the heart goes, beats a minute: the adrenaline drives it up, large cold saline doses slow it. */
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
