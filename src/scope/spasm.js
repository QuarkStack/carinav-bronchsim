// Laryngospasm (milestone 4 step 1c, 24/12/2026): the vocal cords and the false cords shut tight together and stay shut,
// after more touching, squirting or flushing than a larynx that has not been numbed will bear. A choice on the start
// screen, off unless it is asked for: with bronchospasm it is reported in 0.26 to 2% of flexible bronchoscopies (Stahl
// 2015), far less often than here. It lets go by itself some time after the larynx is left alone, sooner with a jaw
// thrust; oxygen, deeper sedation and suxamethonium are in the learning points, not simulated.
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
  lastsS: { value: [20, 40], basis: 'estimate', note: 'they stay shut this long once nothing touches the larynx. Most in patients are brief, and may come back' },
  between: { value: 0.5, basis: 'estimate', note: 'how fast that time runs with the scope still lying between the cords' },
  jaw: { value: 2.5, basis: 'estimate', note: 'and with a jaw thrust' },
  numb: { value: 1.5, basis: 'estimate', note: 'and by how much more the more the larynx has been numbed' },
  easesS: { value: 3, basis: 'estimate', note: 'then they open over about this long' },
};
const v = (o) => o.value;

export class Laryngospasm {
  /** seed: a number from the run's seed. */
  constructor(seed) {
    this._rand = makeRng((seed ^ 0x510e527f) >>> 0);
    this.load = 0; this.limit = this._draw(SPASM.limit);
    this.due = false;   // it comes as soon as the cough under way is over
    this.left = 0;      // how much of it there is still to run (s, with nothing touching the larynx)
    this.eases = 0;     // 1 to 0 as the cords open again
    this._last = null;
    this.count = { times: 0, s: 0, by: { touch: 0, lignocaine: 0, saline: 0 } };
  }

  _draw(o) { const [a, b] = v(o); return a + (b - a) * this._rand(); }

  /** The cords are shut now. */
  get shut() { return this.left > 0; }

  /** Something irritates `where`, this strongly for what that part still feels. */
  irritate(k, where, by) {
    const share = v(SPASM.feels)[where];
    if (!share || !(k > 0) || this.shut || this.due) return;
    this.load += k * share; this._last = { by, where };
    this.due = this.load >= this.limit;
  }

  /**
   * One tick. o: { coughing; touched: the scope is touching the larynx; between: it lies between the cords; jaw: a jaw thrust;
   * feel: what the larynx still feels, 0..1 }. Returns { type, by, where } as it starts ('spasm') or ends ('spasm-over'), or null.
   */
  step(dt, o) {
    this.eases = Math.max(0, this.eases - dt / v(SPASM.easesS));
    this.load -= this.load * (dt / v(SPASM.settlesS));
    if (this.shut) {
      this.count.s += dt;
      if (!o.touched) this.left -= dt * (o.between ? v(SPASM.between) : 1) * (o.jaw ? v(SPASM.jaw) : 1) * (1 + v(SPASM.numb) * (1 - o.feel));
      if (this.shut) return null;
      this.left = 0; this.eases = 1; this.load = 0; this.limit = this._draw(SPASM.limit);
      return { type: 'spasm-over', ...this._last };
    }
    if (!this.due || o.coughing) return null;
    this.due = false; this.left = this._draw(SPASM.lastsS);
    this.count.times++; this.count.by[this._last.by]++;
    return { type: 'spasm', ...this._last };
  }
}
