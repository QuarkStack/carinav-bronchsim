// The patient (milestone 4 step 1c, 23/12/2026): breathing, which opens and closes the vocal cords; coughing, when the
// scope, a squirt or saline irritates the airway; and lignocaine, which numbs it. Two more are there only if they are asked
// for: laryngospasm (spasm.js), with the oxygen it costs (oxygen.js), and a relaxed throat, which falls back (throat.js). Stepped
// once a tick, before the scope.
//
// Each breath takes the lungs down and back, and each beat of the heart moves what lies next to it (heave.js, 25/12/2026): the
// scope, held from outside, slides against the airways that much. The airways also narrow a little with a quiet breath out.
//
// The cords (folds.js), the front of a relaxed throat and the moving lungs are the only parts of this that the scope can feel. The
// first two never push it: with the scope between them the cords close as far as it lets them. Everything else is for the view
// (endoscope-view.js, setPatient), for the fluid, which a cough throws back up the airway (fluid.js, blow), and for the
// results. A run made again from its replay breathes and coughs just as it did, so what moves them uses only + - * / and sqrt.
//
// One cough, from what set it off: a quick breath in, the cords shut and the false cords squeezed together over them, then
// the burst, in which the airways narrow (squeeze.js) and the view is lost for about a third of a second. It comes back
// dark, the lens spattered and the wall wet. Coughs come in fits, at uneven intervals: each one shakes the picture and leaves
// more drops, takes less of the view than the one before, and empties the lungs a bit further, so that the narrowing reaches
// further out, until the breath in at the end. Read from the lignocaine clip and the clip of the moving cords; the fits as
// asked for on 24/12/2026.

import { makeRng } from '../rng.js';
import { hyp3 } from '../dmath.js';
import { Laryngospasm, SPASM } from './spasm.js';
import { Oxygen, beatsAMinute } from './oxygen.js';
import { still } from '../anatomy/heave.js';
import { RESCUE } from './rescue.js';
import { RelaxedThroat } from './throat.js';

/** The numbers behind it, and where each comes from. clip: read from the reference clips; study: published; estimate: set by eye, to be tuned. */
export const PATIENT = {
  breathS: { value: 3.8, basis: 'estimate', note: 'one quiet breath: about 16 a minute' },
  opensS: { value: [0.7, 0.45, 0.85], basis: 'clip', note: 'cords opening, held wide, closing (s); they stay narrow for the rest of the breath' },
  feels: {
    basis: 'estimate', note: 'how strongly each part answers the scope: at the first touch, and for each second of it; past about 1 the patient coughs',
    value: { cords: [0.7, 1.6], subglottis: [0.6, 1.3], inlet: [0.45, 0.9], larynx: [0.45, 0.9], piriform: [0.25, 0.5], epiglottis: [0.12, 0.2], carina: [0.5, 1.0], trachea: [0.2, 0.45], main: [0.2, 0.4], lobar: [0.12, 0.22], segment: [0.06, 0.1] },
  },
  slides: { value: 0.03, basis: 'estimate', note: 'and for each mm it slides along, as a share of the same second' },
  squirt: { value: 0.75, basis: 'estimate', note: 'a squirt of lignocaine itself; in the clip two of three set off a cough' },
  salineMl: { value: 0.3, basis: 'estimate', note: 'each mL of saline in the larynx, the trachea or at the carina; a third of that further down' },
  settlesS: { value: 1.2, basis: 'estimate', note: 'and it all settles again over about this long' },
  limit: { value: [0.8, 1.4], basis: 'estimate', note: 'where between these the patient coughs changes from one cough to the next' },
  latencyS: { value: 0.22, basis: 'clip', note: 'from what set it off to the cough: 0.2 to 0.25 s in the clip' },
  shutS: { value: 0.18, basis: 'estimate', note: 'the cords stay shut while the pressure builds: about 0.2 s' },
  burstS: { value: 0.55, basis: 'estimate', note: 'the burst itself' },
  fit: { value: [0.15, 6], basis: 'estimate', note: 'coughs come in fits: how often there is only one, and the most in a fit; mostly three to five' },
  againS: { value: [0.45, 1.5], basis: 'estimate', note: 'from one cough of a fit to the next, uneven: short gaps are the more common' },
  fades: { value: 0.72, basis: 'estimate', note: 'each cough of a fit takes this share of the view the one before it took' },
  empties: { value: 0.5, basis: 'study', note: 'of the air that can still be coughed out, each cough of a fit takes this share: measured, the first brings up 40 to 70% of all that a fit does and the second 20 to 30%, with no breath in between (Hegland 2013)' },
  fillsS: { value: 0.8, basis: 'estimate', note: 'the breath in after a fit fills the lungs, and the bronchi are open again, in about this long' },
  restS: { value: [2, 4], basis: 'estimate', note: 'after a fit a rest, in which little sets it off' },
  numbs: { value: 0.55, basis: 'estimate', note: 'of what the airway still feels, each dose takes away this much where it lands' },
  tideS: { value: [1.3, 1.9], basis: 'estimate', note: 'the lungs filling and emptying in a quiet breath (s): in from just before the cords are wide, out quickly at first and then slowly, and a short rest after it' },
  narrows: { value: [0.16, 0.1], basis: 'estimate', note: 'how much of what a cough does to the airways a quiet breath out does: of its squeeze, and of the lungs emptying (squeeze.js; docs/patient.md)' },
  coughLifts: { value: 0.45, basis: 'estimate', note: 'a fit of coughs empties the lungs past the end of a quiet breath out, by up to this share of a breath' },
  lubDub: { value: [[0.02, 0.1, 0.3, 1], [0.33, 0.08, 0.22, 0.6]], basis: 'literature', note: 'the two thumps of a beat, one as the heart squeezes and a smaller one as it lets go: when each starts, how long it takes to rise and to fall (s, at 78 a minute), and how big it is. The time between them is a normal systole, 330 of 799 ms (Bachani 2025); their shapes and sizes are estimates' },
  vesselsLate: { value: 0.04, basis: 'estimate', note: 'the great vessels move this long after the heart (s)' },
  onsetS: { value: 12, basis: 'estimate', note: 'most of that within half a minute, so that a run need not wait. In a patient it takes 3 to 5 minutes (British Thoracic Society 2013, appendix 8)' },
  bloodCough: { value: 2, basis: 'estimate', note: 'blood lying outside the bleeding lobe (bleed-cues.js) irritates the airway as saline does: this much a second for each mL of it, so that about half a mL begins a fit. Only in a run with the cues on' },
};
/** How readily the patient coughs: the choice on the start screen. */
export const COUGHS = ['none', 'usual', 'brisk'];
const READY = { none: 0, usual: 1, brisk: 1.8 };
/** How much breathing and the heartbeat move the airways: the choice on the start screen, and how much of the published sizes each is. */
export const MOVES = ['none', 'small', 'usual'];
const MUCH = { small: 0.5, usual: 1 };
/** The strength of each with "usual": breath, as a share of the published distances (0.75 from 0.23.1 to 0.36.0, 0.5 since 0.36.1; a replay carries its own); heart, of heave.js's BEATS. Two sliders in the debug panel. */
export const MOTION = { breath: 0.5, heart: 1 };
/** The parts lignocaine numbs one by one. */
export const ZONES = ['larynx', 'trachea', 'right', 'left'];

const TOUCH_N = 0.02;     // N: a touch (as in data/scoring.json)
const REACH_MM = 15;      // of the scope's end that is felt
const EVERY = 4;          // ticks between looks at what the tip touches
const GAP = 0.15;         // mm the cords keep off the scope
const SPAN = [-5, 11];    // mm above the glottis that both pairs of cords take up
const CLEAR = 38;         // mm above it, the tip is over the epiglottis: out of the larynx
const SHUT = -0.25, SQUEEZE = 2.3, CLAMP = 1.5; // mm from the midline: the cords shut; the false cords in a cough, and in a spasm
const v = (o) => o.value;
const rise = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** How far a beat has the heart moved, s into it (at 78 a minute): lub-dub, then still. */
const thumps = (s) => { let x = 0; for (const [at, up, down, size] of v(PATIENT.lubDub)) x += size * (rise((s - at) / up) - rise((s - at - up) / down)); return x; };
/** One beat at 78 a minute (s), and the mean of thumps over it: the pulse of a bleed is thumps less that, over what is left of its top (so 0 on average, 1 at the top, -0.6 at the least). */
const BEAT_S = 60 / 78, THUMP_MEAN = v(PATIENT.lubDub).reduce((n, [, up, down, size]) => n + (size * (up + down)) / 2, 0) / BEAT_S;
const LARYNX = v(SPASM.feels); // the parts a touch of which keeps a spasm going

export class Patient {
  /**
   * o.sdf: the airway (with o.sdf.upper the cords move); o.seed: a number from the run's seed; o.coughs: one of COUGHS;
   * o.breathes: a mouth start, in which the cords move; o.spasm: laryngospasm can happen; o.relaxed: the throat falls back
   * (both only with o.breathes); o.moves: one of MOVES;
   * o.motion: how strong those are, { breath, heart } (see MOTION); o.oxygen: any of OXYGEN_TUNING that differ (oxygen.js);
   * o.cues: the bleeding drill's cues are on (replay header `cues`): blood outside the bleeding lobe sets off coughing, and a
   * pulse for the bleed is kept even without moves
   */
  constructor(o) {
    this.sdf = o.sdf; this.upper = o.breathes ? o.sdf.upper : null;
    this.coughs = COUGHS.includes(o.coughs) ? o.coughs : 'none';
    this._rand = makeRng((o.seed ^ 0x3c6ef372) >>> 0);
    this._eye = makeRng((o.seed ^ 0x1b873593) >>> 0); // for the look of a cough only
    this.breath = { t: v(PATIENT.breathS) * this._rand(), len: v(PATIENT.breathS), deep: 1, n: 0 }; // (n: which breath it is)
    this.open = 0;          // 0 the cords as narrow as at the end of a breath out, 1 as wide as in a breath in
    this.level = 0;         // how irritated the airway is, and where the next cough starts
    this.limit = this._limit();
    this.rest = 0;          // s until it can be set off again at full strength
    this.cough = null;      // { t, more, k: how strong, by }: the one under way
    this.feel = { larynx: 1, trachea: 1, right: 1, left: 1 }; // what each part still feels, now and once the last dose has worked
    this._feels = { ...this.feel };
    this.cues = !!o.cues;
    this.count = { coughs: 0, bouts: 0, by: { touch: 0, lignocaine: 0, saline: 0, ...(this.cues ? { blood: 0 } : {}) } };
    this._pulseU = 0;       // how far through a beat when there is no heart to move (moves 'none'), 0..1: with cues only
    this.jaw = false;       // a jaw thrust is held: how often, and for how long (s), goes in the count
    this.count.jaw = 0; this.count.jawS = 0;
    this._events = [];
    this._n = 0; this._on = null; this._was = null; this._last = null;
    this._air = 0;          // how far through a breath in, 0..1 (a little more in a deep one)
    this._line = [];        // the scope where it passes the cords
    this._g = [0, 0, 0];
    this._spent = 0;        // how much of the air that can be coughed out the fit has taken so far, 0..1
    // for the view: how much of it is lost, the airways pressed together, the lungs emptied, the air rushing out, how the picture shakes
    // (rad: across, up, round), how dark it has come back, and for each
    // flash or sweep of the wall across the lens which kind it is (0 white, 1 grey-beige, 2 the airway
    // showing dark beyond a pale fold, 3 the same in smoke) and a number that changes with it
    this.look = { lost: 0, bulge: 0, empty: 0, blast: 0, jolt: [0, 0, 0], dim: 1, kind: 0, seed: 0 };
    this._flip = 0; this._to = [0, 0, 0]; this._how = 1; this._near = 1; this._pullS = 0; this._pulls = false;
    if (o.sdf.upper) o.sdf.upper.fall = 0;
    if (this.upper) { const { cords, falseCords } = this.upper.folds; cords.half = [cords.rest, cords.rest]; falseCords.half = [falseCords.rest, falseCords.rest]; }
    this.clear = false;     // the tip is above the larynx
    this.spasm = this.upper && o.spasm ? new Laryngospasm(o.seed) : null;
    this.oxygen = new Oxygen(o.oxygen, o.ill || 0); // every run: a laryngospasm shuts the airway, fluid down in the lung keeps the blood from the air, and oxygen can be given
    this.throat = this.upper && o.relaxed ? new RelaxedThroat(this.upper) : null;
    this.moves = MOVES.includes(o.moves) ? o.moves : 'none';
    this.races = 0; // beats a minute more, for adrenaline (brisk-bleed.js)
    this.heave = this.moves === 'none' ? null : still(); // where the lungs are in their breath and beat, for the scope (rod.js) and the picture
    this.motion = { ...MOTION, ...(o.motion || {}) }; this._motion = { ...this.motion }; // as set, and as it is now: a change comes on over a moment
    this.chest = 0;         // how full the lungs are: 0 at the end of a quiet breath out, 1 at the end of a quiet breath in
    this.beat = { u: 0, n: 0 }; // how far through a beat, 0..1, and how many there have been
    this.look.tide = 0;     // how far out of a quiet breath, 0..1, for the airways' width
  }

  _limit() { const [a, b] = v(PATIENT.limit); return a + (b - a) * this._rand(); }

  /** Seconds to the next cough of a fit. */
  _gap() { const [a, b] = v(PATIENT.againS), u = this._rand(); return a + (b - a) * u * u; }

  /** Seconds until the air of the cough under way bursts out (less than 0: it has), or null with none under way. */
  burstsIn() { return this.cough ? v(PATIENT.latencyS) + v(PATIENT.shutS) - this.cough.t : null; }

  /** What has happened since the last call: { type: 'cough', 'spasm' or 'spasm-over', by, where }. */
  take() { const e = this._events; if (e.length) this._events = []; return e; }

  /**
   * One tick, before the scope moves: rod, the scope as the last tick left it; lens; care, the run's LensCare (what was squirted
   * in the last tick, and the fluid a cough moves); rescue: what is being done for the patient (rescue.js); jaw: a jaw thrust is held.
   */
  update(dt, { rod, lens, care, rescue = null, bleed = null }, jaw = false) { // (the run itself: drill-reach.js)
    if (jaw) { this.count.jawS += dt; if (!this.jaw) this.count.jaw++; }
    this.jaw = jaw; this._deep = rescue ? rescue.deep : 0;
    this._squirted(dt, lens, care);
    if (this.cues) this._bloody(dt, bleed ? bleed.bloodOut : 0);
    const coughs = READY[this.coughs] > 0;
    if ((coughs || this.spasm) && this._n++ % EVERY === 0) this._touched(EVERY * dt, rod);
    if (this.spasm) this._locks(dt, !!rescue && rescue.mask);
    this._oxygen(dt, care, rescue);
    if (coughs && !(this.spasm && this.spasm.shut)) this._coughs(dt, lens, care, !!rescue && rescue.out);
    this._cords(dt, rod);
    if (this.heave) this._heaves(dt);
    if (this.throat) this.throat.step(dt, rod, Math.min(1, this._air), jaw);
    this._shown(dt, lens);
  }

  // ---------------------------------------------------------------- what sets it off

  /** Which part of the airway p is in: { part, a key of PATIENT.feels; zone }, or null in the mouth and throat. */
  whereIs(p, r = 0) {
    const U = this.sdf.upper;
    if (U && U.inBounds(p)) {
      const at = U.regionAt(p);
      if (at) {
        if (at.id === 'subglottis') return { part: U.cordDistance(p) < r + 0.3 ? 'cords' : 'subglottis', zone: 'larynx' };
        if (at.id === 'larynx') return { part: U.cordDistance(p) < r + 0.3 ? 'cords' : 'larynx', zone: 'larynx' };
        // round the way in: the folds and arytenoids answer like the larynx, the piriform fossae less, the free part of the
        // epiglottis little. The base of the tongue, the valleculae and the throat make one gag, not cough: not simulated
        if (at.id.startsWith('piriform')) return { part: 'piriform', zone: 'larynx' };
        if ((at.id === 'hypopharynx' || at.id === 'oropharynx' || at.id === 'vallecula') && U.phi(p, this._g) > -r - 1) {
          const on = U.lastPiece;
          if (on === 'epiglottis') return { part: 'epiglottis', zone: 'larynx' };
          if (on === 'aryepiglottic fold' || on === 'arytenoid') return { part: 'inlet', zone: 'larynx' };
        }
        return null;
      }
    }
    const loc = this.sdf.locate(p);
    if (!loc) return null;
    const b = loc.branch, zone = b.side === 'R' ? 'right' : b.side === 'L' ? 'left' : 'trachea';
    if (hyp3(p[0], p[1], p[2]) < 9) return { part: 'carina', zone: 'trachea' }; // (it is the origin)
    return { part: b.level === 'trachea' ? 'trachea' : b.level === 'main' || b.level === 'intermediate' ? 'main' : b.level === 'lobar' || b.level === 'trunk' ? 'lobar' : 'segment', zone };
  }

  /** The hardest touch of the scope's end since the last look: at first, for as long as it lasts, and as it slides. */
  _touched(dt, rod) {
    let i = -1, most = TOUCH_N;
    for (let k = rod.n - 1; k >= 0 && rod.s[k] <= REACH_MM; k--) if (rod.contact[k] > most) { most = rod.contact[k]; i = k; }
    if (i < 0) { this._on = null; this._was = null; return; }
    const p = [rod.x[3 * i], rod.x[3 * i + 1], rod.x[3 * i + 2]], at = this.whereIs(p, rod.radius[i]);
    if (!at) { this._on = null; this._was = null; return; }
    const [first, on] = v(PATIENT.feels)[at.part], hard = 0.5 + Math.min(1.5, most / 0.2);
    const w = this._was, mm = w ? hyp3(p[0] - w[0], p[1] - w[1], p[2] - w[2]) : 0;
    this._was = p;
    this._irritate(hard * ((this._on === at.part ? 0 : first) + on * (dt + v(PATIENT.slides) * Math.min(mm, 2))), at.zone, 'touch', at.part);
    this._on = at.part;
  }

  /** A dose of lignocaine numbs where it lands and, less, what lies next to it; it stings first. Saline is felt as well. */
  _squirted(dt, lens, care) {
    const { dosed, gaveMl: ml } = care;
    const U = this.sdf.upper, mouth = (dosed || ml > 0) && U && U.inBounds(lens.pos) && (U.regionAt(lens.pos) || {}).id === 'oral';
    if ((dosed || ml > 0) && !mouth) { // (in the mouth it does not reach the larynx)
      const at = this.whereIs(lens.pos) || { part: 'throat', zone: 'larynx' }, above = at.part === 'throat' ? 1 / 2 : 1; // from the throat some runs down onto the larynx
      if (dosed) {
        const on = (zone, part) => { this._feels[zone] *= 1 - part * v(PATIENT.numbs); };
        on(at.zone, 1);
        if (at.zone === 'larynx') on('trachea', 0.4);          // it runs on down
        else if (at.part === 'trachea') { on('larynx', 0.3); on('right', 0.25); on('left', 0.25); }
        else if (at.part === 'carina') { on('right', 0.4); on('left', 0.4); }
        this._irritate(v(PATIENT.squirt) * above, at.zone, 'lignocaine', at.part);
      }
      const deep = at.part === 'main' || at.part === 'lobar' || at.part === 'segment';
      if (ml > 0) this._irritate(v(PATIENT.salineMl) * ml * (deep ? 1 / 3 : above), at.zone, 'saline', at.part);
    }
    for (const z of ZONES) this.feel[z] += (this._feels[z] - this.feel[z]) * (dt / v(PATIENT.onsetS));
  }

  _irritate(k, zone, by, where) {
    k *= 1 - RESCUE.calms.value * this._deep;
    if (this.spasm && by !== 'blood') this.spasm.irritate(k * this.feel[zone], where, by);
    k *= READY[this.coughs] * this.feel[zone] * (this.rest > 0 || this.cough ? 0.3 : 1);
    this.level += k;
    if (k > 0) this._last = { by, where };
  }

  /**
   * Blood in the airways outside the bleeding lobe (ml, from the bleeding drill's cues) sets off coughing as saline does, felt in
   * the trachea's zone, so that numbing it with lignocaine helps. Also advances the pulse that has no heart to follow.
   */
  _bloody(dt, ml) {
    if (ml > 0) this._irritate(v(PATIENT.bloodCough) * ml * dt, 'trachea', 'blood', 'airway');
    if (!this.heave) { this._pulseU += (dt * beatsAMinute(this.oxygen.spo2, this.races)) / 60; if (this._pulseU >= 1) this._pulseU -= 1; }
  }

  /** Where the heart is in its beat as the bleed has it: 0 on average over a beat, 1 at the top (just after the first thump), -0.6 at the least. 0 without the cues. */
  get pulse() {
    if (!this.cues) return 0;
    const u = this.heave ? this.beat.u : this._pulseU;
    return (thumps(u * BEAT_S - v(PATIENT.vesselsLate)) - THUMP_MEAN) / (1 - THUMP_MEAN);
  }

  // ---------------------------------------------------------------- the cough

  _coughs(dt, lens, care, out) {
    const C = this.cough;
    this.level -= this.level * (dt / v(PATIENT.settlesS));
    if (!C) {
      this.rest = Math.max(0, this.rest - dt);
      if (this.level < this.limit) return;
      // how many, and how strong
      const [once, most] = v(PATIENT.fit), hard = Math.min(1, this.level / this.limit - 1), n = this._rand();
      const more = n < once * (1 - hard) ? 0 : Math.min(most - 1, 1 + Math.floor((most - 1) * (0.25 * hard + 0.5 * (this._rand() + this._rand()))));
      this.cough = { t: 0, more, k: 0.75 + 0.25 * this._rand(), takes: 1, gap: this._gap(), by: this._last.by, first: true, wet: false };
      this.level = 0; this.limit = this._limit();
      this.count.bouts++; this.count.by[this._last.by]++;
      this._events.push({ type: 'cough', ...this._last });
      return;
    }
    const was = C.t; C.t += dt;
    const burst = v(PATIENT.latencyS) + v(PATIENT.shutS);
    if (was < burst && C.t >= burst) { this.count.coughs++; this._spent += (1 - this._spent) * v(PATIENT.empties) * C.k; }
    // the air rushing out: it carries fluid up, and some of it lands on the lens
    const s = C.t - burst;
    this.look.blast = s < 0 ? 0 : C.k * Math.min(1, s / 0.04) * Math.max(0, 1 - Math.max(0, s - 0.15) / (v(PATIENT.burstS) - 0.15));
    if (this.look.blast > 0) {
      care.fluid.blow(this.look.blast, dt);
      if (!C.wet && s > 0.08 && !out) { C.wet = true; care.coughedOn(C.k, this.whereIs(lens.pos) !== null, this._depth(lens)); }
    }
    if (C.t < burst + (C.more ? C.gap - v(PATIENT.shutS) : v(PATIENT.burstS) + 0.3)) return;
    if (C.more) { C.more--; C.t = v(PATIENT.latencyS) - 0.02; C.k *= 0.93; C.takes *= v(PATIENT.fades); C.gap = this._gap(); C.first = false; C.wet = false; return; }
    this.cough = null; this.look.blast = 0; this._spent = 0;
    const [a, b] = v(PATIENT.restS);
    this.rest = a + (b - a) * this._rand();
    this.breath.t = 0; this.breath.deep = 1.15; // a deep breath in
  }

  /** Laryngospasm: it waits for the cough under way, which is then the last of its fit, and there are none while it lasts. */
  _locks(dt, mask) {
    const S = this.spasm, C = this.cough;
    if (S.due && C) C.more = 0;
    const e = S.step(dt, { coughing: !!C, touched: this._on in LARYNX, clear: this.clear, jaw: this.jaw, mask, deep: this._deep, feel: this.feel.larynx });
    if (e) this._events.push(e);
    if (S.shut) {
      const B = this.breath;
      this.level = 0;
      if (e || (!S.closing && S.air < v(SPASM.parted))) { B.t = 0; B.n++; B.deep = 1.15; B.len = v(PATIENT.breathS) * v(SPASM.quick); } // a deep breath in as they start to close, and the first past them again
    }
  }

  /**
   * The oxygen in the lungs and the blood (oxygen.js): what the cords let through, what is given, the fluid down in the lung
   * (what a cough has thrown out at the top of the trachea is not; up to 0.26.0 it counted), and the saline still lying in the
   * airways, for how long a lavage has gone on.
   */
  _oxygen(dt, care, rescue) {
    const down = care.fluid && care.fluid.total ? care.fluid.total() : null;
    const S = care.site, brisk = down && S && S.mlS > 0; // (brisk-bleed.js)
    this.races = brisk ? S.races : 0;
    this.oxygen.step(dt, this.spasm ? this.spasm.air : 1, {
      prongs: rescue ? rescue.prongs : 0, mask: !!rescue && rescue.mask,
      lungMl: down ? down.distal + down.gone - (down.coughed || 0) : 0, suction: Math.min(1, care.q || 0), lying: down ? down.saline || 0 : 0,
      ...(brisk ? { bloodMl: down.airways + down.thick + down.distal + down.gone - (down.coughed || 0) } : {}),
    });
  }

  /** How much of a breath out passes the mouth now, 0..1. */
  get breathOut() { return Math.max(0, 1 - this._air) * (this.spasm ? this.spasm.air : 1); }

  // ---------------------------------------------------------------- the lungs and the heart

  /** The pulse the monitor shows for a saturation it shows, in beats a minute, with the speed-up of adrenaline now. */
  bpmAt(spo2) { return Math.round(beatsAMinute(spo2, this.races)); }
  /** Heart beats so far, or null without a heart. */
  get beats() { return this.heave ? this.beat.n + this.beat.u : null; }

  _heaves(dt) {
    const H = this.heave, B = this.breath, C = this.cough, k = MUCH[this.moves], M = this._motion, ease = Math.min(1, dt / 0.25);
    for (const key in M) M[key] += (this.motion[key] - M[key]) * ease;
    if (!this.upper) this._air = this._breathes(dt); // (with the cords there, they have done it)
    // the breath. A cough holds it: a quick breath in first, then the lungs are emptied by as much as the fit has taken so far
    const [in_, out] = v(PATIENT.tideS), t = B.t * Math.max(1, (in_ + out) / B.len);
    let want;
    if (C) {
      const s = C.t - v(PATIENT.latencyS);
      want = s >= v(PATIENT.shutS) || !C.first ? -v(PATIENT.coughLifts) * this._spent : s < 0 ? 0.6 : this.chest;
    } else if (t < in_) want = B.deep * rise(t / in_);
    else { const w = Math.min(1, (t - in_) / out), a = 1 - w; want = B.deep * a * a * a * (1 + 3 * w); }
    if (this.spasm && this.spasm.shut) want *= this.spasm.air; // no air, no breath
    const by = (want - this.chest) * Math.min(1, dt / 0.06), most = 4 * dt;
    this.chest += by > most ? most : by < -most ? -most : by;
    this.look.tide = k * M.breath * Math.max(0, Math.min(1, 1 - this.chest));
    // the beat, a little quicker while breathing in
    const P = this.beat;
    P.u += (dt * beatsAMinute(this.oxygen.spo2, this.races) * (0.97 + 0.06 * Math.max(0, Math.min(1, this.chest)))) / 60;
    if (P.u >= 1) { P.u -= 1; P.n++; }
    const s = P.u * (60 / 78);
    H.breath = k * M.breath * this.chest;
    H.heart = k * M.heart * thumps(s);
    H.vessels = k * M.heart * thumps(s - v(PATIENT.vesselsLate));
  }

  // ---------------------------------------------------------------- the cords

  /** How wide they stand in this breath: 0 narrow, 1 wide. */
  _breathes(dt) {
    const B = this.breath, [opens, wide, closes] = v(PATIENT.opensS);
    B.t += dt;
    if (B.t >= B.len) {
      B.t -= B.len; B.n++; B.len = v(PATIENT.breathS) * (0.88 + 0.24 * this._rand()); B.deep = 0.9 + 0.2 * this._rand();
      if (this.spasm && this.spasm.shut) B.len *= v(SPASM.quick);
    }
    const u = B.t / opens;
    if (u < 1) return B.deep * u * u;
    const w = (B.t - opens - wide) / closes;
    return w <= 0 ? B.deep : w < 1 ? B.deep * (1 - w * w) : 0;
  }

  _cords(dt, rod) {
    if (!this.upper) return;
    const U = this.upper, { cords, falseCords } = U.folds, out = U.widths.out / 2, wide = U.widths.in / 2, C = this.cough, S = this.spasm;
    this._air = this._breathes(dt);
    let want = out + (wide - out) * this._air, quick = dt / 0.035, squeeze = falseCords.rest, how = dt / 0.08;
    if (S && S.shut) { // closing in, shut tight, then coming apart bit by bit
      const k = 1 - S.air;
      want += (SHUT - want) * k; squeeze += (CLAMP - squeeze) * k; quick = dt / 0.06;
    }
    if (C) {
      const shut = C.t - v(PATIENT.latencyS);
      if (shut < 0) want = C.first ? 1.1 * wide : want;       // a quick breath in
      else if (shut < v(PATIENT.shutS)) { want = SHUT; quick = dt / 0.02; squeeze = SQUEEZE; how = dt / 0.03; }
      else { want = 0.95 * wide; quick = dt / 0.025; }        // burst open
    }
    this._through(rod);
    this._move(cords, want, Math.min(1, quick));
    this._move(falseCords, squeeze, Math.min(1, how));
    this.open = (0.5 * (cords.half[0] + cords.half[1]) - out) / (wide - out);
  }

  /** The scope's middle line where it passes the cords, every millimetre or so: [a, p, x, radius] in the larynx's own frame. */
  _through(rod) {
    const out = this._line, x = rod.x, U = this.upper;
    out.length = 0;
    for (let i = rod.n - 1, q = null; i >= 0; i--) {
      const c = U.local([x[3 * i], x[3 * i + 1], x[3 * i + 2]]);
      if (!q) { this.clear = c[0] > CLEAR; if (c[0] > SPAN[1] + 8) return; if (c[0] > SPAN[0] && c[0] < SPAN[1]) out.push([...c, rod.radius[i]]); } // the tip
      else if (Math.min(c[0], q[0]) < SPAN[1] && Math.max(c[0], q[0]) > SPAN[0]) for (let k = 1; k <= 4; k++) out.push([0, 1, 2].map((j) => q[j] + ((c[j] - q[j]) * k) / 4).concat(rod.radius[i]));
      else if (c[0] > SPAN[1] + 8) return;
      q = c;
    }
  }

  /** Both of a pair a share of the way to where they are going: opening freely, closing no further than the scope lets each. */
  _move(F, want, share) {
    for (const side of [1, -1]) {
      const k = side > 0 ? 0 : 1, was = F.half[k];
      let to = was + (want - was) * share;
      if (to < was && !this._clears(F, side, k, to)) {
        let shut = to, clear = was;
        for (let n = 0; n < 7; n++) { const mid = 0.5 * (shut + clear); if (this._clears(F, side, k, mid)) clear = mid; else shut = mid; }
        to = clear;
      }
      F.half[k] = to;
    }
  }

  _clears(F, side, k, half) {
    F.half[k] = half;
    for (const [a, p, x, r] of this._line) if (F.dist(a, p, x, side, this._g) < r + GAP) return false;
    return true;
  }

  // ---------------------------------------------------------------- what the camera makes of it (nothing depends on it)

  _shown(dt, lens) {
    const L = this.look, C = this.cough, S = this.spasm, fights = S && S.shut && !C ? 1 - S.air : 0; // against shut cords
    if (!C && !fights && L.lost === 0 && L.dim === 1 && L.jolt[0] === 0 && L.bulge === 0 && L.empty === 0) return;
    const s = C ? C.t - v(PATIENT.latencyS) - v(PATIENT.shutS) : 9, blast = C ? L.blast : 0;
    // in the trachea and beyond everything goes; above the cords the view blurs and shakes
    if (C && s < 0) { const near = this._depth(lens); this._how = near * C.takes; this._near = 0.4 + 0.6 * near; }
    const how = this._how, was = L.lost;
    const want = s >= 0 && s < 0.3 ? how : 0;
    L.lost += (want - L.lost) * Math.min(1, dt / (want > L.lost ? 0.025 : 0.05));
    if (L.lost < 0.01 && want === 0) L.lost = 0;
    L.bulge += (blast - L.bulge) * Math.min(1, dt / (blast > L.bulge ? 0.05 : 0.12));
    if (L.bulge < 0.005 && blast === 0) L.bulge = 0;
    // the lungs empty with each cough of a fit, and fill again with the breath in after it
    if (this._spent > 0) L.empty += (this._spent - L.empty) * Math.min(1, dt / 0.12); else L.empty = Math.max(0, L.empty - dt / v(PATIENT.fillsS));
    // a new flash or sweep every one or two frames
    this._flip -= dt;
    if (this._flip <= 0 && (L.lost > 0 || C)) {
      this._flip = 0.035 + 0.04 * this._eye();
      L.seed = (L.seed + 1) % 64;
      L.kind = L.lost < 0.2 ? 0 : (L.kind + 1 + Math.floor(3 * this._eye())) % 4; // white first, and never the same twice
      if (L.kind > 1 && how < 0.9) L.kind = 1; // (above the cords the airway stays in view)
      const shakes = 0.22 * Math.max(blast, s < 0 && s > -0.2 ? 0.25 : 0) * this._near; // every cough shakes the scope, however little of the view it takes
      this._to = [0, 1, 2].map(() => shakes * 2 * (this._eye() - 0.5));
    }
    if (fights) { // pulls for air that does not come, a short rest between them: slight, and never twice the same
      if ((this._pullS -= dt) <= 0) {
        this._pulls = !this._pulls;
        this._pullS = this._pulls ? 0.25 + 0.35 * this._eye() : 0.2 + 0.9 * this._eye();
        const far = fights * (this._pulls ? 0.075 : 0.015);
        this._to = [0, 1, 2].map(() => far * 2 * (this._eye() - 0.5));
      }
    } else if (!C) this._to = [0, 0, 0];
    for (let k = 0; k < 3; k++) { L.jolt[k] += (this._to[k] - L.jolt[k]) * Math.min(1, dt / (fights ? 0.09 : 0.03)); if (!C && !fights && Math.abs(L.jolt[k]) < 1e-4) L.jolt[k] = 0; }
    // the camera had set itself for the white: the view comes back dark
    if (was > 0.5 && L.lost <= 0.5) L.dim = 1 - 0.55 * how;
    else if (L.lost < 0.5 && L.dim < 1) L.dim = Math.min(1, L.dim + dt * 1.6);
  }

  /** How much of the view a cough takes here: all of it below the cords, less above them, little in the mouth. */
  _depth(lens) {
    const at = this.whereIs(lens.pos);
    if (at) return at.zone !== 'larynx' || at.part === 'subglottis' ? 1 : 0.6;
    const U = this.sdf.upper, r = U && U.inBounds(lens.pos) ? U.regionAt(lens.pos) : null;
    return r && (r.id === 'hypopharynx' || r.id === 'vallecula' || r.id.startsWith('piriform')) ? 0.4 : 0.15;
  }
}
