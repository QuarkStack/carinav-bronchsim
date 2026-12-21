// Checklist steps 1 to 3 from the mouth start (milestone 4 step 1b), in this sim's own words, after the published
// step-by-step inspection checklist (Colt, Bronchoscopy International, 2010): 1 from the mouth to the larynx,
// 2 through the cords, 3 down to the carina without trauma. A step needs every item. Wrong turns into a piriform
// fossa or the oesophageal inlet are kept with the step they happened in. Pure (no DOM), so replays and tests
// score it the same way. Thresholds: data/anatomy/upper-airway.v0.1.json (steps) and data/scoring.json.

import { UPPER_REGIONS } from '../anatomy/upper.js';

const r1 = (x) => (x === null ? null : Math.round(x * 10) / 10);
const r2 = (x) => Math.round(x * 100) / 100;

export class UpperSteps {
  /**
   * @param upper    UpperAirway (sdf.upper)
   * @param scoring  parsed data/scoring.json (tip contact and trauma force thresholds)
   * @param sdf      the AirwaySDF, to tell when the tip is in a main bronchus
   */
  constructor(upper, scoring, sdf) {
    this.upper = upper; this.sdf = sdf;
    this.cfg = upper.data.steps;
    this.traumaN = scoring.trauma_force?.frontal_N ?? 0.8;
    this.touchN = scoring.tip_contact?.frontal_force_N ?? 0.02;
    this.t = 0;
    this.region = null;   // the upper airway region the tip is in now (UPPER_REGIONS), or null
    this.step = 1;        // the step under way (4 once all three are done)
    this.s1 = { doneS: null, peakN: 0 };
    this.s2 = { doneS: null, touches: 0, peakN: 0 };
    this.s3 = { doneS: null, peakN: 0 };
    this.wrong = [];      // { where, atS, step }
    this._wrongNow = null;
    this._touching = false;
  }

  /** One running tick. */
  update(dt, rod) {
    this.t += dt;
    const c = this.cfg, tip = rod.tipPos();
    const r = this.upper.regionAt(tip);
    this.region = r ? r.id : null;
    const frontal = rod.tipFrontal ?? 0, force = rod.tipForce ?? 0;
    // wrong turns: each time the tip goes into one
    let w = null;
    if (r && (r.id === 'piriform-L' || r.id === 'piriform-R') && r.a < c.piriform_wrong_below_a_mm) w = r.id;
    else if (r && r.id === 'oesophagus') w = 'oesophagus';
    if (w && w !== this._wrongNow) this.wrong.push({ where: w, atS: r1(this.t), step: Math.min(this.step, 3) });
    this._wrongNow = w;
    if (this.step === 1) {
      if (frontal > this.s1.peakN) this.s1.peakN = frontal;
      if (r && r.id === 'larynx' && r.a < c.larynx_reached_below_a_mm) { this.s1.doneS = this.t; this.step = 2; }
    } else if (this.step === 2) {
      if (frontal > this.s2.peakN) this.s2.peakN = frontal;
      const z = c.cord_zone_a_mm;
      const inZone = !!r && (r.id === 'larynx' || r.id === 'subglottis') && r.a > z[0] && r.a < z[1];
      const touching = inZone && force > this.touchN && this._onCords(rod);
      if (touching && !this._touching) this.s2.touches++;
      this._touching = touching;
      if (r && r.id === 'subglottis' && r.a < c.cords_passed_below_a_mm) { this.s2.doneS = this.t; this.step = 3; }
    } else if (this.step === 3) {
      if (frontal > this.s3.peakN) this.s3.peakN = frontal;
      const d = Math.sqrt(tip[0] * tip[0] + tip[1] * tip[1] + tip[2] * tip[2]); // the main carina is the origin
      let there = d < c.carina_reached_within_mm;
      if (!there && d < 60) { const loc = this.sdf.locate(tip); there = !!(loc && loc.inside && loc.branch.level === 'main'); }
      if (there) { this.s3.doneS = this.t; this.step = 4; }
    }
  }

  /** A node of the distal 15 mm presses on a vocal fold (not the arytenoids or the subglottic wall). */
  _onCords(rod) {
    const x = rod.x, p = this._p || (this._p = [0, 0, 0]);
    for (let i = rod.n - 1; i >= 0 && rod.s[i] <= 15; i--) {
      if (rod.contact[i] <= this.touchN) continue;
      p[0] = x[3 * i]; p[1] = x[3 * i + 1]; p[2] = x[3 * i + 2];
      if (this.upper.cordDistance(p) < rod.radius[i] + 0.3) return true;
    }
    return false;
  }

  /** The three steps, shaped like naming.js's checklist steps. */
  steps() {
    const N = this.traumaN;
    const wrongIn = (n) => this.wrong.filter((x) => x.step === n);
    const item = (key, label, pass, status) => ({ kind: 'upper', key, label, pass, status: status || label });
    const w1 = wrongIn(1);
    const s1 = [
      item('larynx', 'Reach the larynx', this.s1.doneS !== null, this.s1.doneS !== null ? null : 'Larynx not reached'),
      item('no-wrong', 'No wrong turn', w1.length === 0, w1.length ? `Wrong turn: ${w1.map((x) => UPPER_REGIONS[x.where].toLowerCase()).join(', ')}` : null),
      item('force', `Tip force under ${N} N`, this.s1.peakN <= N, this.s1.peakN > N ? `Tip force up to ${r2(this.s1.peakN)} N` : null),
    ];
    const s2 = [
      item('cords', 'Pass the cords', this.s2.doneS !== null, this.s2.doneS !== null ? null : 'Cords not passed'),
      item('no-touch', 'Without touching them', this.s2.doneS !== null && this.s2.touches === 0,
        this.s2.touches ? `Touched the cords ${this.s2.touches === 1 ? 'once' : `${this.s2.touches} times`}` : (this.s2.doneS === null ? 'Not reached' : null)),
    ];
    const s3 = [
      item('carina', 'Reach the carina', this.s3.doneS !== null, this.s3.doneS !== null ? null : 'Carina not reached'),
      item('force3', `Tip force under ${N} N`, this.s3.doneS !== null && this.s3.peakN <= N,
        this.s3.peakN > N ? `Tip force up to ${r2(this.s3.peakN)} N` : (this.s3.doneS === null ? 'Not reached' : null)),
    ];
    const mk = (n, title, items) => ({ n, title, items, available: true, pass: items.every((i) => i.pass), upper: true });
    return [mk(1, 'Mouth to the larynx', s1), mk(2, 'Through the cords', s2), mk(3, 'Down to the carina', s3)];
  }

  summary() {
    const steps = this.steps();
    return {
      steps,
      passed: steps.every((s) => s.pass),
      toLarynxS: r1(this.s1.doneS),
      toCordsS: r1(this.s2.doneS),
      toCarinaS: r1(this.s3.doneS),
      cordTouches: this.s2.touches,
      wrong: this.wrong.map((x) => ({ ...x })),
      peakN: [r2(this.s1.peakN), r2(this.s2.peakN), r2(this.s3.peakN)],
      traumaN: this.traumaN,
    };
  }
}
