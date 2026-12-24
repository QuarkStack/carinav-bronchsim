// Laryngospasm (milestone 4 step 1c; an emergency since 24/12/2026): the vocal cords and the false cords shut tight together
// and stay shut, after more touching, squirting or flushing than a larynx that has not been numbed will bear. They take a few
// seconds to shut, with a crowing breath in or two (stridor); then no air gets past them, there is nothing to hear and the
// oxygen falls (oxygen.js). It hardly lets go by itself, and not with the scope in the larynx: it has to be treated, and what
// is done for it adds up (rescue.js). A choice on the start screen, off unless it is asked for: with bronchospasm it is
// reported in 0.26 to 2% of flexible bronchoscopies (Stahl 2015), far less often than here.
//
// Stepped by the patient (patient.js), which moves the cords. Its random numbers are its own, so a run without it goes just
// as it did before there was one, and a run made again from its replay has the same spasms at the same moments.

import { makeRng } from '../rng.js';

/** The numbers behind it, and where each comes from (estimate: set by eye, to be tuned). */
export const SPASM = {
  feels: {
    basis: 'estimate', note: 'the share of what irritates each part that counts towards it',
    value: { cords: 1, subglottis: 1, larynx: 0.6, inlet: 0.6, throat: 1 }, // (throat: a squirt or saline from above, which reaches the larynx halved)
  },
  settlesS: { value: 6, basis: 'estimate', note: 'and it settles again over about this long' },
  limit: { value: [1.6, 2.8], basis: 'estimate', note: 'where between these the cords lock shut changes from one time to the next. A brush against them comes to about 0.9, a second of pressing to 3.4, a 5 mL flush onto the larynx to 0.9; two doses of lignocaine take away about two thirds of each' },
  closesS: { value: 3, basis: 'estimate', note: 'how long the cords take to shut: noisy breathing that gets less and less, then silence. It can also come with no warning (Life in the Fast Lane, laryngospasm), which is not simulated' },
  ajar: { value: 0.35, basis: 'estimate', note: 'and how far they still let air through as it begins' },
  parted: { value: 0.05, basis: 'estimate', note: 'below this share of the air no breath gets past them: nothing moves and nothing is heard' },
  quick: { value: 0.55, basis: 'estimate', note: 'each breath takes this share of the time of a quiet one, for as long as it lasts' },
  grip: { value: [0.8, 1.2], basis: 'estimate', note: 'how hard one has to be worked at, from one to the next' },
  eases: {
    basis: 'estimate', note: 'and how much of that goes each second: with the larynx only left alone (minutes, longer than the oxygen lasts), and what each treatment adds. A jaw thrust with Larson\'s manoeuvre and oxygen under pressure together take 15 to 25 s',
    value: { alone: 0.005, jaw: 0.030, mask: 0.020, deep: 0.050 },
  },
  inTheWay: { value: 0.15, basis: 'estimate', note: 'the share of it left with the scope still in the larynx or through the cords; while it touches the larynx, nothing eases' },
  numb: { value: 0.5, basis: 'estimate', note: 'and how much quicker it goes the more the larynx has been numbed' },
  partS: { value: 0.25, basis: 'estimate', note: 'over the last of it the cords come apart bit by bit: noisy breathing again, after none at all' },
};
const v = (o) => o.value;

export class Laryngospasm {
  /** seed: a number from the run's seed. */
  constructor(seed) {
    this._rand = makeRng((seed ^ 0x510e527f) >>> 0);
    this.load = 0; this.limit = this._draw(SPASM.limit);
    this.due = false;   // it comes as soon as the cough under way is over
    this.left = 0;      // how much of its grip is left, about 1 to 0
    this.closing = 0;   // s until the cords have shut right up
    this.last = null;    // { by, where }: what set it off
    this.count = { times: 0, s: 0, by: { touch: 0, lignocaine: 0, saline: 0 } };
  }

  _draw(o) { const [a, b] = v(o); return a + (b - a) * this._rand(); }

  /** It is on: the cords are shut, or on their way there or back. */
  get shut() { return this.left > 0; }

  /** How far the cords let air through: 0 not at all, 1 freely. */
  get air() { return this.closing > 0 ? (v(SPASM.ajar) * this.closing) / v(SPASM.closesS) : 1 - Math.min(1, this.left / v(SPASM.partS)); }

  /** Something irritates `where`, this strongly for what that part still feels. */
  irritate(k, where, by) {
    const share = v(SPASM.feels)[where];
    if (!share || !(k > 0) || this.shut || this.due) return;
    this.load += k * share; this.last = { by, where };
    this.due = this.load >= this.limit;
  }

  /**
   * One tick. o: { coughing; touched: the scope is touching the larynx; clear: its tip is above the larynx; jaw: a jaw thrust with
   * Larson's manoeuvre; mask: oxygen under pressure; deep: 0..1, how much deeper the sedation is; feel: what the larynx still
   * feels, 0..1 }. Returns { type, by, where } as it starts ('spasm') or ends ('spasm-over'), or null.
   */
  step(dt, o) {
    this.load -= this.load * (dt / v(SPASM.settlesS));
    if (this.shut) {
      this.count.s += dt; this.closing = Math.max(0, this.closing - dt);
      const E = v(SPASM.eases), rate = E.alone + (o.jaw ? E.jaw : 0) + (o.mask ? E.mask : 0) + E.deep * (o.deep || 0);
      if (!o.touched) this.left -= dt * rate * (o.clear ? 1 : v(SPASM.inTheWay)) * (1 + v(SPASM.numb) * (1 - o.feel));
      if (this.shut) return null;
      this.left = 0; this.load = 0; this.limit = this._draw(SPASM.limit);
      return { type: 'spasm-over', ...this.last };
    }
    if (!this.due || o.coughing) return null;
    this.due = false; this.left = this._draw(SPASM.grip); this.closing = v(SPASM.closesS);
    this.count.times++; this.count.by[this.last.by]++;
    return { type: 'spasm', ...this.last };
  }
}
