// The patient's oxygen (24/12/2026; nasal prongs and fluid 25/12/2026; the fall with fluid set by two points, and the time a
// lavage goes on, 26/12/2026): what is in the lungs and the blood, used up all the time, made good only as far as the cords let
// air through, and short of what the lungs pass on where fluid has gone down into them. One number, the pressure of oxygen
// (mmHg), and what the finger probe makes of it, which is late: the monitor still reads well when the cords have been shut for
// 20 s, and goes on falling after they have opened. Oxygen can be given by nasal prongs at 2, 4 or 6 L/min, or at the bedside
// by a tight mask. Only + - * /, so that a run made again from its replay has the same numbers.
//
// Fluid left in the lung takes the saturation down by as much as two points say (the debug panel's SpO2 window can move them),
// more the longer saline lies in the airways within reach of suction, and the blood that misses the air is worked out from that.

/** The numbers behind it, and where each comes from. */
export const OXYGEN = {
  usesMlS: { value: 4.2, basis: 'literature', note: 'an adult at rest uses 200 to 250 mL a minute (Life in the Fast Lane, preoxygenation)' },
  strugglesMlS: { value: 5.6, basis: 'estimate', note: 'and pulling hard against shut cords about a third more; 400 mL a minute in place of 250 takes 40% off the time the oxygen lasts (Sirian 2009)' },
  lungsMl: { value: 1800, basis: 'literature', note: 'the gas left in the lungs at the end of a breath out: 30 mL/kg, 2100 mL at 70 kg (Biffen 2013), less the 300 to 500 mL that sedation and lying flat take (Laviola 2020)' },
  bloodMl: { value: 1000, basis: 'calculated', note: 'what 5 L of blood with 140 g/L of haemoglobin carries when full, about' },
  airMlS: { value: 83, basis: 'estimate', note: 'fresh gas reaching the lungs with the cords open: 5 L a minute' },
  hard: { value: 2, basis: 'estimate', note: 'and up to this many times more while the blood is short of oxygen (all of it by 80%): once the cords open, the patient breathes hard. Volunteers brought down to 74% were nine tenths of the way back within about half a minute of breathing air (Healthcare 2025;13(20):2648)' },
  breathes: { value: { air: 0.21, prongs2: 0.24, prongs4: 0.32, prongs6: 0.40, mask: 0.87 }, basis: 'literature',
    note: 'the share of oxygen in what is breathed in: nasal prongs at 2 to 6 L/min give about 0.24 to 0.40, the more of it the less the patient draws in past the prongs (standard teaching; it varies with how hard the patient breathes). A tight mask with pressure is not quite 100% either' },
  wasted: { value: 0.02, basis: 'estimate', note: 'and the share of that which never reaches the air sacs, as the lungs are not perfect: it leaves a well patient at 97 to 98% on room air' },
  curve: { value: [[100, 7], [140, 15]], basis: 'derived',
    note: 'how far the saturation falls on room air (%) with this much fluid left in the lung (mL), once it has settled: two points, joined to 0 mL = 0% by straight lines and carried on past the second at the same slope. 100 mL took up to 7% off and 200 mL up to 15% (Pirozynski 1988); the second point was moved to 140 mL on 27/12/2026, so that a fall of that size comes with less fluid. Counted on what stays in the lung (gone past the reach of suction and not come back), these are the fall when nothing returns; a lavage with half of it returned falls about as far as published ones: 146 mL on 2 L/min, 4.6 to 4.9% down to a mean low of 91.9% (Agarwal 2013, Singh 2014); in 100 consecutive lavages the mean was 90.2% on air against 91.7% on 5 L/min by prongs, from a baseline of 96.4% (JPMA 2013;63:1363)' },
  ceiling: { value: 35, basis: 'estimate', note: 'however much fluid there is, it takes no more than this off on room air (%); never less than the second point, so that what is entered is reached. With the points at 100 mL and 140 mL it is reached by some 240 mL left in the lung, or 165 mL after a long lavage, well past the fall at which the anaesthetic team takes over (rescue.js)' },
  dwell: { value: { extra: 0.75, buildS: 180, easeS: 120, fromMl: 1, fullMl: 5 }, basis: 'estimate',
    note: 'the longer a lavage goes on, the further it falls: while saline lies in the airways within reach of suction below the cords (none of this under 1 mL, all of it from 5 mL), the fall grows by up to this share (three quarters since 27/12/2026), two thirds of the way in 3 minutes, and eases two thirds of the way back in 2 minutes once it is drawn out or has soaked away. No study measures it: after 100 mL of lavage over 5 to 6 minutes PaO2 was lowest an hour later and back by three hours, as airway resistance rose (Klein 1998, Intensive Care Med 24:1289), while hypoxic vasoconstriction works the other way within minutes' },
  answers: { value: 0.6, basis: 'estimate', note: 'the share of that which is lung still getting some air, so that oxygen helps with it; the rest is flooded and oxygen does nothing for it' },
  clearsS: { value: 900, basis: 'literature', note: 'and how long it takes for fluid in the lung to stop counting: 100 mL was over in 10 minutes and 200 mL in 10 to 30 (Pirozynski 1988); the mean time back to the starting saturation was 4.9 minutes on air and 2.4 on prongs, up to half an hour at the longest (JPMA 2013;63:1363); the lung takes the fluid itself up over hours' },
  fillsS: { value: 8, basis: 'estimate', note: 'fluid that has just gone down takes this long to tell on the saturation' },
  sheds: { value: 25, basis: 'estimate', note: 's: in a run with brisk bleeding, blood sucked back out of the airways stops counting over this long, and all of it below the cords counts for as long as it lies there (brisk-bleed.js)' },
  suctionShunt: { value: 0.1, basis: 'estimate', note: 'suction empties the lung beyond the tip as well: this much of the blood misses the air while it is held on, easing over a few seconds afterwards (hence the usual 2 to 3 second bursts)' },
  veinLess: { value: 0.25, basis: 'literature', note: 'blood coming back from the body is about this much less saturated than the blood leaving the lungs, and it follows that down: so where a share Q of the blood misses the air, the saturation falls by 0.25 Q / (1 - Q). A fall of 7% then needs 22% of the blood to miss the air, 15% needs 38%' },
  probeS: { value: 17, basis: 'literature', note: 'how late the number on the monitor is: 17 s (9 to 28) at the finger after holding the breath (Davies 2020); in 90 bronchoscopies it showed a fall 36 s after a probe on the ear (Pertzov 2019), so it can be later still' },
  warnsS: { value: 60, basis: 'literature', note: 'and how long the saturation has to stay more than 4% below where it started, or under 90%, before oxygen is called for (British Thoracic Society 2013, grade D)' },
  warnsBy: { value: 4, basis: 'literature', note: 'that 4%' },
  warnsAt: { value: 90, basis: 'literature', note: 'and that 90%' },
};
const v = (k) => OXYGEN[k].value, DRY = 713; // mmHg of the air in the lungs that is not water vapour

/** Heart beats a minute at this saturation: 78 when well, up to 116 at 80% or less, and more of them for adrenaline (estimates). */
export function beatsAMinute(spo2, more = 0) { const low = (97 - spo2) / 17; return 78 + 38 * (low < 0 ? 0 : low > 1 ? 1 : low) + more; }

/** The flows the prongs can be set to, L/min, and off. */
export const FLOWS = [0, 2, 4, 6];

/**
 * What the debug panel's SpO2 window can change during a run, and what each starts as: the two points (mL of fluid left in
 * the lung, % the saturation falls on room air), the most it can fall, how much more it falls the longer a lavage goes on
 * and how fast that comes and goes, and the saturation at which a run has to end. Two of those, both set here since
 * 0.28.0 (27/12/2026): endsSpo2 for a laryngospasm and for any other cause (71% since 0.31.1, 75% before it:
 * hypoxia from a laryngospasm was asked to run further), endsFluidSpo2, higher, for a fall
 * most of which comes from fluid left in the lung. endsOn switches the ending off for a run without a laryngospasm;
 * with one it always applies.
 */
export const OXYGEN_TUNING = {
  p1Ml: OXYGEN.curve.value[0][0], p1Drop: OXYGEN.curve.value[0][1], p2Ml: OXYGEN.curve.value[1][0], p2Drop: OXYGEN.curve.value[1][1],
  ceiling: OXYGEN.ceiling.value, dwellExtra: OXYGEN.dwell.value.extra, dwellBuildS: OXYGEN.dwell.value.buildS, dwellEaseS: OXYGEN.dwell.value.easeS,
  endsOn: true, endsSpo2: 71, endsFluidSpo2: 85,
};
const between = (x, lo, hi, or) => (Number.isFinite(x) ? (x < lo ? lo : x > hi ? hi : x) : or);
/**
 * The same, put right where it cannot work: the second point beyond the first, no fall that gets less with more fluid, a
 * ceiling no lower than the second point, and a fluid ending no lower than the one for everything else (fluid stops a run
 * sooner, so its number is the higher). ends70, the one switch up to 0.27.0, still works: it is read as endsOn.
 */
export function oxygenTuning(o = {}) {
  const d = OXYGEN_TUNING, t = { ...d, ...(typeof o.ends70 === 'boolean' ? { endsOn: o.ends70 } : {}), ...o };
  const p1Ml = between(t.p1Ml, 1, 2000, d.p1Ml), p2Ml = between(t.p2Ml, p1Ml + 1, 3000, Math.max(d.p2Ml, p1Ml + 1));
  const p1Drop = between(t.p1Drop, 0, 60, d.p1Drop), p2Drop = between(t.p2Drop, p1Drop, 60, Math.max(d.p2Drop, p1Drop));
  const ends = between(t.endsSpo2, 50, 95, d.endsSpo2);
  return {
    p1Ml, p1Drop, p2Ml, p2Drop, ceiling: between(t.ceiling, p2Drop, 60, Math.max(d.ceiling, p2Drop)),
    dwellExtra: between(t.dwellExtra, 0, 2, d.dwellExtra), dwellBuildS: between(t.dwellBuildS, 10, 1800, d.dwellBuildS), dwellEaseS: between(t.dwellEaseS, 10, 1800, d.dwellEaseS),
    endsOn: typeof t.endsOn === 'boolean' ? t.endsOn : d.endsOn,
    endsSpo2: ends, endsFluidSpo2: between(t.endsFluidSpo2, ends, 95, Math.max(d.endsFluidSpo2, ends)),
  };
}

/** How far the saturation falls on room air (%) with ml of fluid left in the lung, by the two points of t (oxygenTuning): 0 for none, never below 0, never above the ceiling. */
export function dropFor(ml, t) {
  if (!(ml > 0)) return 0;
  const { p1Ml: x1, p1Drop: y1, p2Ml: x2, p2Drop: y2 } = t, slope = (y2 - y1) / (x2 - x1);
  const y = ml <= x1 ? (y1 * ml) / x1 : y1 + slope * (ml - x1);
  return Math.min(t.ceiling, Math.max(0, y));
}

/** The share of haemoglobin that carries oxygen at a pressure of p mmHg (Severinghaus 1979), and how fast that changes with it. */
export function saturation(p) {
  const u = p * p * p + 150 * p, w = u + 23400;
  return [u / w, (23400 * (3 * p * p + 150)) / (w * w)];
}

/** What is breathed in with this much oxygen given: prongs, L/min (0 for none); mask, a tight mask at the bedside. */
export function breathes(prongs, mask) {
  const B = v('breathes');
  return mask ? B.mask : prongs ? B[`prongs${prongs}`] ?? B.air : B.air;
}

export class Oxygen {
  /** tuning: any of OXYGEN_TUNING that differ; ill: % SpO2 that lung disease takes off on room air before anything is done. */
  constructor(tuning = {}, ill = 0) {
    this.ill = ill;
    this.set = oxygenTuning(tuning);
    this.p = DRY * (breathes(0, false) - v('wasted') - v('usesMlS') / v('airMlS')); // breathing quietly, as much comes in as is used
    this.wet = 0;          // mL of fluid down in the lung that still counts
    this._most = 0;        // the most there has been down at once: only what goes beyond it is new
    this.dwell = 0;        // how long a lavage has gone on, 0..1 (OXYGEN.dwell)
    this.drop = 0;         // how far the fluid takes the saturation down on room air now, %
    this._suck = 0;        // how much the suction still counts for, 0..1
    const s = saturation(this.p)[0] - ill / 100;
    this._late = [s, s];
    this.start = Math.round(100 * s); // what the monitor read before anything was done
    this.low = this.start;  // and the lowest it has read since
    this.lowS = 0;          // s it has been more than 4% below the start, or under 90%
  }

  /** SpO2 on the monitor, %. */
  get spo2() { return Math.round(100 * this._late[1]); }

  /** Change any of OXYGEN_TUNING now. */
  tune(o) { this.set = oxygenTuning({ ...this.set, ...o }); }

  /** mL of fluid in the lung that counts now: what the fall is read from. */
  get counts() { return this._wetter || 0; }

  /** The saturation is low enough, for long enough, that oxygen is called for (British Thoracic Society). */
  get wants() { return this.lowS >= v('warnsS'); }

  /** What has gone down into the lung, and how long a lavage has gone on. */
  _drains(dt, lungMl, lying) {
    // what has just gone down: only beyond the most there has been, so that fluid drawn back from beyond the tip and run down
    // again is not counted twice (up to 0.26.0 it was)
    if (this._lying0 === undefined) { this._most = lungMl; this._lying0 = lying; } // what lies in the airways from the start (secretions) is the patient's own
    const fresh = Math.max(0, lungMl - this._most);
    if (fresh > 0) this._most = lungMl;
    this.wet += fresh - (this.wet * dt) / v('clearsS');
    this._wetter = (this._wetter || 0) + (this.wet - (this._wetter || 0)) * Math.min(1, dt / v('fillsS'));
    // the lavage going on: it builds while saline lies there, and eases once it is gone
    const T = this.set, D = v('dwell'), want = Math.min(1, Math.max(0, (lying - this._lying0 - D.fromMl) / (D.fullMl - D.fromMl)));
    this.dwell += (want - this.dwell) * Math.min(1, dt / (want > this.dwell ? T.dwellBuildS : T.dwellEaseS));
  }

  /** Blood poured into the airways: it counts wherever it lies, as it shuts the air off from what is beyond it, and no longer once it has been sucked out. */
  _bled(dt, ml) {
    const was = this._wetter || 0;
    this._wetter = was + (ml - was) * Math.min(1, dt / v(ml > was ? 'fillsS' : 'sheds'));
    this.wet = this._most = ml; this.dwell = 0;
  }

  /**
   * One tick. air: how far the cords let it through, 0..1; of the rest: prongs, L/min given by nasal prongs; mask, 100% oxygen
   * by a tight mask; lungMl, how much fluid has gone down into the lung (past the reach of suction, and not come back); suction,
   * how hard it is being sucked, 0..1; lying, mL of saline still in the airways within reach of suction below the cords.
   * bloodMl: in a run with brisk bleeding, all the fluid below the cords now, wherever it lies: it counts instead of lungMl and lying.
   */
  step(dt, air, { prongs = 0, mask = false, lungMl = 0, suction = 0, lying = 0, bloodMl = null } = {}) {
    if (bloodMl !== null) this._bled(dt, bloodMl); else this._drains(dt, lungMl, lying);
    const T = this.set;
    this.drop = Math.min(T.ceiling, dropFor(this._wetter, T) * (1 + T.dwellExtra * this.dwell));
    this._suck += (suction - this._suck) * Math.min(1, dt / (suction > this._suck ? 1 : 4));
    const share = breathes(prongs, mask), [s, slope] = saturation(this.p);
    const hard = 1 + v('hard') * Math.min(1, Math.max(0, (0.95 - s) / 0.15));
    const comes = air * hard * v('airMlS') * (share - v('wasted') - this.p / DRY), uses = v('usesMlS') + (1 - air) * (v('strugglesMlS') - v('usesMlS'));
    this.p = Math.max(1, this.p + (dt * (comes - uses)) / (v('lungsMl') / DRY + v('bloodMl') * slope));
    // blood that misses the air, as much as takes the saturation down by the fall above on room air: oxygen answers for the part
    // of that lung still getting some air, not for what is flooded. Suction on top of it, as it was before 0.27.0
    const B = v('breathes'), helped = 1 - v('answers') * Math.min(1, Math.max(0, (share - B.air) / (B.mask - B.air)));
    const q = (this.drop + this.ill) / 100, miss = (q / (v('veinLess') + q)) * helped;
    const got = Math.max(0, saturation(this.p)[0] - (v('veinLess') * miss) / (1 - miss) - v('veinLess') * v('suctionShunt') * this._suck * helped);
    const step = dt / (v('probeS') / 2), L = this._late;
    L[0] += (got - L[0]) * step; L[1] += (L[0] - L[1]) * step;
    const now = this.spo2;
    if (now < this.low) this.low = now;
    this.lowS = now <= this.start - v('warnsBy') || now < v('warnsAt') ? this.lowS + dt : 0;
  }
}
