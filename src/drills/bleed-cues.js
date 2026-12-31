// The cues of a bleed that will not settle (0.36.0, milestone 5 part 4, part 1b-ii): three signs that the wedge has failed or that
// the patient is paying for it, and when each first came. The run watches for them and writes them down; what is done about them
// (the balloon, the team, the scoring) comes in later parts. Pure (no DOM), and nothing here reads a clock, Math.random or any
// global, so that a replay of the run gets the same cues at the same ticks. Only a run whose replay header says `cues` has them.
//
//   refill  (cue 2) after a fair trial of the wedge (held CUES.trialS) it is eased, the suction has been on and stops, and the
//           site delivers CUES.refillMl within CUES.refillS. Never for a bleed that has stopped (or has stopped once)
//   spill   (cue 3) CUES.spillMl of blood or more outside the lobe the site lies in, in the airways and in the distal stores
//   drift   (cue 4) SpO2 CUES.driftBy points under where it began, or a fit of coughing that blood set off. The heart rate alone
//           does not count
// There is no cue for a view that 60 s of suction cannot clear: suction draws 6 mL/s against under 1 mL/s of bleeding, so it
// could never fire. Refill covers a bleed that comes straight back.
//
// Also recorded, for scoring: the first look (the wedge eased, then suction on), how long the wedge had been held and whether
// blood came back, the seconds of suction while wedged, and the most blood outside the lobe and in the other lung.

import { KINDS } from '../scope/fluid.js';

export const CUES = {
  trialS: { value: 180, basis: 'literature', note: 's of one wedge before it is eased that make a fair trial: at least 3 to 5 min (PMC5696556). A look after less is early, and no cue comes of it' },
  refillS: { value: 3, basis: 'estimate', note: 's after the suction stops in which the blood has to come back' },
  refillMl: { value: 0.05, basis: 'estimate', note: 'mL the site delivers in that time: about 1 mL a minute, enough to see it welling up. A bleed held down by drugs to under a quarter of its own rate still gives it' },
  spillMl: { value: 0.5, basis: 'estimate', note: 'mL of blood outside the bleeding lobe at which the spill cue comes' },
  otherMl: { value: 0.1, basis: 'estimate', note: 'mL in the other lung that the results call reached it' },
  driftBy: { value: 3, basis: 'estimate', note: 'points of SpO2 under where it began at which the drift cue comes (the monitor alarm is at 4)' },
};
const C = (k) => CUES[k].value;
const NK = KINDS.length, RED = KINDS.indexOf('blood');
const ON = 0.4, OFF = 0.2; // suction on and off, 0..1 (the same 0.4 as the clot pulled off in brisk-bleed.js)
const EVERY = 6;           // ticks between counts of the blood outside the lobe
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;

/** What the page says when one comes, in practice. by: for the drift, 'spo2' or 'cough'. */
export const CUE_WORDS = {
  refill: () => 'The blood came straight back when the suction stopped. This bleed is not settling: a cue to call for senior help.',
  spill: () => 'Blood has got out of the bleeding lobe: a cue to call for senior help. Keep the other lung clear.',
  drift: (by) => (by === 'cough'
    ? 'Blood in the airway is setting off the coughing: a cue to call for senior help.'
    : `SpO\u2082 has fallen ${C('driftBy')} points or more: a cue to call for senior help.`),
};
/** A short name for each cue, for the results. */
export const CUE_NAMES = { refill: 'The blood came straight back', spill: 'Blood outside the bleeding lobe', drift: 'The patient getting worse' };
/** The cues that have come in o (the live record `at` or the summary), [{ kind, at, ... }], in order of time. */
export const cuesOf = (o) => ['refill', 'spill', 'drift'].filter((k) => o[k]).map((kind) => ({ kind, ...o[kind] })).sort((a, b) => a.at - b.at);
/** What one cue (an entry of cuesOf) was, in words, for the results. clock: s as 1:05. */
export const cueDetail = (c, clock) => (c.kind === 'refill'
  ? `${c.ml} mL back within ${C('refillS')} s of the suction stopping, after a wedge held ${clock(c.heldS)}`
  : c.kind === 'spill' ? `${c.ml} mL outside the lobe`
    : c.by === 'cough' ? 'blood in the airway set off coughing' : `SpO\u2082 down to ${c.spo2}%`);

export class BleedCues {
  /** fluid: the run's AirwayFluid; site: its BriskSite; branches: airway.branches; slip: s a wedge may be lost and still count as held. */
  constructor(fluid, site, branches, slip) {
    this.fluid = fluid; this.site = site; this.slip = slip;
    const { cells, stores } = fluid.grid, home = branches[cells[site.cell].branch];
    this.lobe = home.lobe; this.side = home.side;
    // for each slice and each store: 0 in the bleeding lobe, 1 outside it, 2 in the other lung (the trachea and the throat are outside, not in a lung)
    const where = (cell) => { const b = branches[cells[cell].branch]; return b && b.lobe === this.lobe ? 0 : b && b.side !== 'M' && b.side !== this.side ? 2 : 1; };
    this.where = Uint8Array.from(cells, (c, i) => where(i));
    this.depth = Uint8Array.from(stores, (s) => where(s.cell));
    this.out = 0; this.outAir = 0; this.other = 0; // mL now: outside the lobe, in its airways alone, in the other lung
    this.peakOut = 0; this.peakOther = 0; this.otherAt = null;
    this.at = { refill: null, spill: null, drift: null }; // each: { at: s after the bleed began, ... } once it has come
    this.news = [];
    this.look = null;   // the first look: { at, heldS, early, back }
    this.suckedS = 0;   // s of suction while wedged
    this._n = 0; this._run = 0; this._eased = null; this._armed = false; this._win = null;
    this._was = false;
  }

  take() { const e = this.news; if (e.length) this.news = []; return e; }

  _fire(kind, extra) { this.at[kind] = { at: r1(this.site.t), ...extra }; this.news.push(kind); }

  /** Blood outside the lobe, and in the other lung, from the fluid grid. */
  _count() {
    const F = this.fluid, { mix, clot } = F, w = this.where, d = this.depth;
    let air = 0, other = 0, deep = 0;
    for (let i = 0; i < w.length; i++) if (w[i]) { const ml = mix[i * NK + RED] + clot[i]; air += ml; if (w[i] === 2) other += ml; }
    for (let k = 0; k < d.length; k++) if (d[k]) { const ml = F.stores[k].mix[RED]; deep += ml; if (d[k] === 2) other += ml; }
    this.outAir = air / 1000; this.out = (air + deep) / 1000; this.other = other / 1000;
    if (this.out > this.peakOut) this.peakOut = this.out;
    if (this.other > this.peakOther) this.peakOther = this.other;
    if (this.otherAt === null && this.other >= C('otherMl')) this.otherAt = r1(this.site.t);
    if (!this.at.spill && this.out >= C('spillMl')) this._fire('spill', { ml: r2(this.out) });
  }

  /**
   * One tick, after the site has been stepped. dt: s. o: { wedged: the tip closes the airway, q: suction 0..1, spo2, start: the
   * reading at the start, fits: coughing fits set off by blood so far }.
   */
  update(dt, o) {
    const S = this.site, t = S.t, open = !S.stopped && S.stoppedS === null; // (a bleed that has stopped once is not one that never settles)
    if (this._n++ % EVERY === 0) this._count();
    if (!this.at.drift) {
      if (o.spo2 <= o.start - C('driftBy')) this._fire('drift', { by: 'spo2', spo2: o.spo2 });
      else if (o.fits > 0) this._fire('drift', { by: 'cough' });
    }
    // the wedge: a loss of up to `slip` s counts as held
    if (o.wedged) {
      if (this._eased) { if (t - this._eased.at <= this.slip) this._run += t - this._eased.at; else this._run = 0; this._eased = null; }
      this._run += dt;
      this._armed = false; this._win = null;
      if (o.q > ON && !S.stopped) this.suckedS += dt;
    } else if (this._was && !this._eased) this._eased = { at: t, heldS: this._run };
    this._was = o.wedged;
    // the look: the wedge let go for good and the suction on; and what comes after the suction stops
    const E = this._eased;
    if (E && t - E.at > this.slip && S.here) {
      if (o.q > ON) {
        if (!this.look) this.look = { at: t, heldS: E.heldS, early: E.heldS < C('trialS'), back: null };
        this._armed = true; this._win = null;
      } else if (o.q < OFF && this._armed) { this._armed = false; this._win = { t0: t, ml0: S.lost, fair: E.heldS >= C('trialS') }; }
    }
    const W = this._win;
    if (W) {
      if (o.wedged || !S.here || o.q > ON) this._win = null;
      else if (S.lost - W.ml0 >= C('refillMl')) {
        if (this.look && this.look.back === null) this.look.back = true;
        if (W.fair && open && !this.at.refill) this._fire('refill', { ml: r2(S.lost - W.ml0), heldS: r1(E ? E.heldS : 0) });
        this._win = null;
      } else if (t - W.t0 >= C('refillS')) { if (this.look && this.look.back === null) this.look.back = false; this._win = null; }
    }
  }

  /** The cues that have come, in order of time: [{ kind, at, ...}]. */
  fired() { return cuesOf(this.at); }

  /** For the results (summary.bleed.cues). */
  summary() {
    const L = this.look;
    return {
      look: L ? { at: r1(L.at), heldS: r1(L.heldS), early: L.early, back: L.back } : null, suckedS: r1(this.suckedS),
      refill: this.at.refill, spill: this.at.spill, drift: this.at.drift,
      outMl: r2(this.peakOut), otherMl: r2(this.peakOther), other: this.peakOther >= C('otherMl'), otherAt: this.otherAt,
    };
  }
}
