// At the bedside (24/12/2026; oxygen by nasal prongs 25/12/2026): the scope taken right out of the patient, and what can be done from there: the lens wiped on
// gauze, and for a laryngospasm (spasm.js) help, oxygen under pressure by a tight mask, deeper sedation, and a jaw thrust with
// Larson's manoeuvre, which has a button of its own (patient.js). Help, the jaw thrust and deeper sedation can be had with the
// scope still in; the mask cannot, as it would not seal round it. Drugs and doses are left to the anaesthetic team: this is not
// a simulator of anaesthesia. It also keeps when each step was taken, and says when the team has to take over, which ends the
// run; so does a fall far enough in any run (26/12/2026; two levels, set in the SpO2 window, since 27/12/2026). What is chosen is kept with its tick (drill-reach.js, act), so a replay does the same at the same moments.
// Oxygen by nasal prongs is the one thing here that can be asked for at any time, scope in or out: each press steps the flow
// 2, 4, 6 L/min and off again (oxygen.js).

import { FLOWS } from './oxygen.js';

/** The numbers behind it, and where each comes from (estimate: set by eye, to be tuned). */
export const RESCUE = {
  outS: { value: 0.7, basis: 'estimate', note: 'with the scope all the way back, holding the handle back this long takes it out of the patient' },
  backS: { value: 1, basis: 'estimate', note: 'from choosing to go back in until the tip is at the mouth again' },
  wipeS: { value: 0.5, basis: 'estimate', note: 'and from choosing the gauze until the lens is clean' },
  helpS: { value: 60, basis: 'estimate', note: 'from the call until the anaesthetic or medical emergency team is there' },
  deepS: { value: [8, 30], basis: 'estimate', note: 'between these, deeper sedation comes on; it then lasts for the rest of the run' },
  calms: { value: 0.5, basis: 'estimate', note: 'and takes away this share of what the airway still feels' },
  worksS: { value: 30, basis: 'estimate', note: 'how long the team leaves the cords shut before it takes over: this long into the spasm, and this long after it got there. Up to 0.31.0 only the first of those counted, so a team called during a spasm took over the moment it arrived, before the saturation could reach the level that ends a run' },
  tooLow: { value: 75, basis: 'estimate', note: 'at this SpO2 (%) the emergency team takes over whether anyone has called it or not (71% since 0.31.1): with a laryngospasm and in every other run alike (since 0.27.0), and it can no longer be switched off. Where most of the fall comes from fluid left in the lung it is 85% instead, as there is no quick way back from a flooded lung. Both are set in the debug panel\'s SpO2 window (oxygen.js OXYGEN_TUNING, 27/12/2026), which holds the first to 71 to 95%: this is only what they start at' },
  stopsAt: { value: 85, basis: 'estimate', note: 'and after a fall below this the procedure stops once the cords are open: only a brief spasm with a quick return to normal allows another try' },
  againS: { value: 4, basis: 'technique', note: 'a second spasm ends the procedure; it is on view for this long first' },
};
/** What can be asked for, by its name in a replay; the jaw thrust is a button. */
export const ACTS = ['prongs', 'help', 'mask', 'sedate', 'wipe', 'in'];
/** What a laryngospasm needs, in the order the practice list and the results give it. */
export const STEPS = ['clear', 'help', 'mask', 'jaw'];
const v = (k) => RESCUE[k].value;

export class Rescue {
  /** patient, care: the run's; wipes: a run recorded before there was a bedside, in which taking the scope right out wiped the lens at once. */
  constructor(patient, care, wipes = false) {
    this.patient = patient; this.care = care; this._plain = wipes;
    this.t = 0;
    this.out = false;       // the scope is out of the patient
    this._heldS = 0; this._was = false; this._backS = 0; this._wipeS = 0;
    this.wipes = 0;         // times the gauze was chosen
    this.mask = false;
    this.prongs = 0;        // L/min of oxygen by nasal prongs now (FLOWS, oxygen.js)
    this.prongsS = null;    // s into the run when they first went on
    this.mostLpm = 0;       // and the most they were ever set to
    this.helpS = null; this.deepS = null; // s since each was asked for
    this.spasms = [];       // each: { at: s into the run, by, where, clear, help, mask, jaw, sedate: s after it began, over, low: lowest SpO2 }
    this.now = null;        // the one that is on
    this.ends = null;       // why the run has to end: 'again', 'hypoxia' (too low with the cords shut), 'desat' (too low otherwise), 'team' or 'low'
  }

  /** On its way back into the mouth. */
  get returning() { return this._backS > 0; }
  /** The team is there. */
  get there() { return this.helpS !== null && this.helpS >= v('helpS'); }
  /** How much deeper the sedation is by now, 0..1. */
  get deep() {
    if (this.deepS === null) return 0;
    const [a, b] = v('deepS'), u = Math.min(1, Math.max(0, (this.deepS - a) / (b - a)));
    return u * u * (3 - 2 * u);
  }

  /** A spasm is on, or was within the last minute. */
  get lately() { const s = this.spasms[this.spasms.length - 1]; return !!s && (s.over === null || this.t - s.at - s.over < 60); }

  /** Whether this can be done now. */
  can(act) {
    if (act === 'prongs') return true; // (they go on, and are turned up, with the scope in as well)
    if (act === 'help') return this.helpS === null;
    if (act === 'sedate') return this.deepS === null;
    return this.out && !this.returning;
  }

  /** Do one of ACTS now; the mask goes on and off. Returns whether it could be done. */
  act(act) {
    if (!ACTS.includes(act) || !this.can(act)) return false;
    if (act === 'prongs') {
      this.prongs = FLOWS[(FLOWS.indexOf(this.prongs) + 1) % FLOWS.length];
      if (this.prongs > this.mostLpm) { this.mostLpm = this.prongs; if (this.prongsS === null) this.prongsS = Math.round(this.t * 10) / 10; }
    }
    if (act === 'help') this.helpS = 0;
    if (act === 'sedate') this.deepS = 0;
    if (act === 'mask') this.mask = !this.mask;
    if (act === 'wipe') { this.wipes++; this._wipeS = v('wipeS'); }
    if (act === 'in') { this.mask = false; this._backS = v('backS'); }
    return true;
  }

  /** One tick, after the scope has moved: insertion (mm), and whether its handle is being drawn back. */
  update(dt, insertion, withdraw) {
    this.t += dt;
    if (this._wipeS > 0 && (this._wipeS -= dt) <= 0) this.care.wipe();
    if (this.out) { if (this._backS > 0 && (this._backS -= dt) <= 0) { this.out = this._was = false; this._heldS = 0; } }
    else if (insertion > 2) { this._heldS = 0; this._was = false; }
    else {
      this._heldS = insertion < 0.5 && withdraw ? this._heldS + dt : 0;
      if (!this._was && this._heldS >= v('outS')) { this._was = true; if (this._plain) this.care.wipe(); else this.out = true; }
    }
    if (this.helpS !== null) this.helpS += dt;
    if (this.deepS !== null) this.deepS += dt;
    if (this.patient.spasm) this._spasm();
    // a fall far enough, whatever brought it about: the anaesthetic team takes over, in every run (the switch that turned
    // this off outside a laryngospasm is gone). Two levels since 0.28.0 (SpO2 window):
    // the one for a laryngospasm and for everything else, and a higher one where most of the fall comes from fluid left in
    // the lung, which no manoeuvre clears quickly. It takes a fall: a patient who begins at or under a level (lung disease
    // of their own, oxygen.js ill) is not ended at the first tick, as they were up to 0.31.0
    const P = this.patient, O = P.oxygen, T = O.set;
    if (O.spo2 < O.start) {
      const shut = !!(P.spasm && P.spasm.shut), byFluid = !shut && O.drop > 0 && O.drop * 2 >= O.start - O.spo2;
      if (O.spo2 <= (byFluid ? T.endsFluidSpo2 : T.endsSpo2)) this.ends = shut ? 'hypoxia' : 'desat';
    }
  }

  _spasm() {
    const P = this.patient, S = P.spasm, spo2 = P.oxygen.spo2, r1 = (x) => Math.round(x * 10) / 10;
    if (S.shut && !this.now) this.spasms.push(this.now = { at: r1(this.t), ...S.last, clear: null, help: null, mask: null, jaw: null, sedate: null, over: null, low: spo2 });
    const one = this.spasms[this.spasms.length - 1];
    if (!one) return;
    if (spo2 < one.low) one.low = spo2;
    if (this.now) {
      const s = r1(this.t - one.at), done = { clear: P.clear, help: this.helpS !== null, mask: this.mask, jaw: P.jaw, sedate: this.deepS !== null };
      for (const k in done) if (done[k] && one[k] === null) one[k] = s;
      if (!S.shut) { one.over = s; this.now = null; }
      else if (this.spasms.length > 1 && s >= v('againS')) this.ends = 'again';
      else if (this.there && S.air === 0 && s >= v('worksS') && this.helpS - v('helpS') >= v('worksS')) this.ends = 'team';
    } else if (one.low < v('stopsAt') && spo2 >= 92) this.ends = 'low';
  }

  /** For the results. */
  summary() { return { each: this.spasms.map((s) => ({ ...s })), ...(this.ends ? { ends: this.ends } : {}) }; }
}
