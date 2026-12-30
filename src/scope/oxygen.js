// The patient's oxygen. State: one pressure of oxygen in mmHg (Oxygen.p), stepped each tick from what comes in against what is
// used, plus a two-stage lag that produces the SpO2 the monitor shows. Fluid left in the lung is turned into a fall in SpO2 (%)
// by a two-point curve, and from that into a share of blood that misses the air.
//
// Exports: OXYGEN (tuned values, each with its basis), OXYGEN_TUNING and oxygenTuning() (the fields the debug panel's SpO2
// window may change, and the clamp that keeps them workable), FLOWS, dropFor(), saturation(), breathes(), beatsAMinute() and
// the Oxygen class. The free functions are pure. What each tuned value means and where it comes from: docs/sources.md.
//
// Replay determinism: + - * / and Math.min/max/round only, no transcendentals and no reads of clock, random or global state, so
// a run stepped again from its replay with the same dt gives bit-identical numbers.

/** The tuned values. Units are in the key names: Ml mL, MlS mL/s, S seconds, the rest shares 0..1 or %. Sources: docs/sources.md. */
export const OXYGEN = {
  usesMlS: { value: 4.2, basis: 'literature' },
  strugglesMlS: { value: 5.6, basis: 'estimate' },
  lungsMl: { value: 1800, basis: 'literature' },
  bloodMl: { value: 1000, basis: 'calculated' },
  airMlS: { value: 83, basis: 'estimate' },
  hard: { value: 2, basis: 'estimate' },
  breathes: { value: { air: 0.21, prongs2: 0.24, prongs4: 0.32, prongs6: 0.40, mask: 0.87 }, basis: 'literature' },
  wasted: { value: 0.02, basis: 'estimate' },
  curve: { value: [[100, 7], [140, 15]], basis: 'derived' },
  ceiling: { value: 35, basis: 'estimate' },
  dwell: { value: { extra: 0.75, buildS: 180, easeS: 120, fromMl: 1, fullMl: 5 }, basis: 'estimate' },
  answers: { value: 0.6, basis: 'estimate' },
  clearsS: { value: 900, basis: 'literature' },
  fillsS: { value: 8, basis: 'estimate' },
  sheds: { value: 25, basis: 'estimate' },
  suctionShunt: { value: 0.1, basis: 'estimate' },
  veinLess: { value: 0.25, basis: 'literature' },
  probeS: { value: 17, basis: 'literature' },
  warnsS: { value: 60, basis: 'literature' },
  warnsBy: { value: 4, basis: 'literature' },
  warnsAt: { value: 90, basis: 'literature' },
};
const v = (k) => OXYGEN[k].value, DRY = 713; // mmHg of the air in the lungs that is not water vapour

/** spo2: %. more: extra beats/min from drugs. Returns the heart rate, beats/min. Pure. */
export function beatsAMinute(spo2, more = 0) { const low = (97 - spo2) / 17; return 78 + 38 * (low < 0 ? 0 : low > 1 ? 1 : low) + more; }

/** The flows the prongs can be set to, L/min, and off. */
export const FLOWS = [0, 2, 4, 6];

/**
 * The fields the debug panel's SpO2 window may change during a run, with the value each starts at. p1Ml/p1Drop and
 * p2Ml/p2Drop are the two points of the fluid curve (mL in, % fall out); ceiling caps the fall, %; dwellExtra/dwellBuildS/
 * dwellEaseS are the extra share a lavage adds and its rise and fall times, s; endsSpo2 and endsFluidSpo2 are the
 * saturations that end a run, %. The ending is always on: there is no field that switches it off.
 * Read-only: callers pass a copy through oxygenTuning().
 */
export const OXYGEN_TUNING = {
  p1Ml: OXYGEN.curve.value[0][0], p1Drop: OXYGEN.curve.value[0][1], p2Ml: OXYGEN.curve.value[1][0], p2Drop: OXYGEN.curve.value[1][1],
  ceiling: OXYGEN.ceiling.value, dwellExtra: OXYGEN.dwell.value.extra, dwellBuildS: OXYGEN.dwell.value.buildS, dwellEaseS: OXYGEN.dwell.value.easeS,
  endsSpo2: 71, endsFluidSpo2: 85,
};
const between = (x, lo, hi, or) => (Number.isFinite(x) ? (x < lo ? lo : x > hi ? hi : x) : or);
/**
 * o: any subset of OXYGEN_TUNING. Returns a new, fully populated copy with every field clamped to a workable range:
 * p2Ml past p1Ml, p2Drop not below p1Drop, ceiling not below p2Drop, endsSpo2 within 71 to 95, endsFluidSpo2 not
 * below endsSpo2. A non-finite field falls back to its default. Any key that is not a field of OXYGEN_TUNING is
 * dropped, so endsOn and ends70 in an old replay or a saved browser setting are ignored rather than obeyed.
 * Pure: mutates neither o nor the default.
 */
export function oxygenTuning(o = {}) {
  const d = OXYGEN_TUNING, t = { ...d, ...o };
  const p1Ml = between(t.p1Ml, 1, 2000, d.p1Ml), p2Ml = between(t.p2Ml, p1Ml + 1, 3000, Math.max(d.p2Ml, p1Ml + 1));
  const p1Drop = between(t.p1Drop, 0, 60, d.p1Drop), p2Drop = between(t.p2Drop, p1Drop, 60, Math.max(d.p2Drop, p1Drop));
  const ends = between(t.endsSpo2, 71, 95, d.endsSpo2);
  return {
    p1Ml, p1Drop, p2Ml, p2Drop, ceiling: between(t.ceiling, p2Drop, 60, Math.max(d.ceiling, p2Drop)),
    dwellExtra: between(t.dwellExtra, 0, 2, d.dwellExtra), dwellBuildS: between(t.dwellBuildS, 10, 1800, d.dwellBuildS), dwellEaseS: between(t.dwellEaseS, 10, 1800, d.dwellEaseS),
    endsSpo2: ends, endsFluidSpo2: between(t.endsFluidSpo2, ends, 95, Math.max(d.endsFluidSpo2, ends)),
  };
}

/** ml: mL of fluid left in the lung. t: a tuning from oxygenTuning(). Returns the fall in SpO2 on room air, %: 0 for no fluid, never negative, never above t.ceiling. Pure. */
export function dropFor(ml, t) {
  if (!(ml > 0)) return 0;
  const { p1Ml: x1, p1Drop: y1, p2Ml: x2, p2Drop: y2 } = t, slope = (y2 - y1) / (x2 - x1);
  const y = ml <= x1 ? (y1 * ml) / x1 : y1 + slope * (ml - x1);
  return Math.min(t.ceiling, Math.max(0, y));
}

/** p: mmHg. Returns [share of haemoglobin carrying oxygen, 0..1, its slope per mmHg] from the Severinghaus 1979 equation. Pure. */
export function saturation(p) {
  const u = p * p * p + 150 * p, w = u + 23400;
  return [u / w, (23400 * (3 * p * p + 150)) / (w * w)];
}

/** prongs: L/min, 0 for none. mask: a tight mask at the bedside, which wins. Returns the inspired oxygen fraction, 0..1. Pure. */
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

  /** True once lowS has reached warnsS: the flag the drills read to say oxygen is called for. */
  get wants() { return this.lowS >= v('warnsS'); }

  /** dt: s. lungMl: mL past the reach of suction. lying: mL of saline above it. Mutates wet, _most, _wetter, dwell, _lying0. */
  _drains(dt, lungMl, lying) {
    // only what goes beyond the high-water mark counts as new, so fluid drawn back from beyond the tip and run down again
    // is not counted twice
    if (this._lying0 === undefined) { this._most = lungMl; this._lying0 = lying; } // what lies in the airways from the start (secretions) is the patient's own
    const fresh = Math.max(0, lungMl - this._most);
    if (fresh > 0) this._most = lungMl;
    this.wet += fresh - (this.wet * dt) / v('clearsS');
    this._wetter = (this._wetter || 0) + (this.wet - (this._wetter || 0)) * Math.min(1, dt / v('fillsS'));
    // the lavage going on: it builds while saline lies there, and eases once it is gone
    const T = this.set, D = v('dwell'), want = Math.min(1, Math.max(0, (lying - this._lying0 - D.fromMl) / (D.fullMl - D.fromMl)));
    this.dwell += (want - this.dwell) * Math.min(1, dt / (want > this.dwell ? T.dwellBuildS : T.dwellEaseS));
  }

  /** dt: s. ml: all fluid below the cords now. Moves _wetter towards ml (fillsS rising, sheds falling) and resets wet, _most and dwell. */
  _bled(dt, ml) {
    const was = this._wetter || 0;
    this._wetter = was + (ml - was) * Math.min(1, dt / v(ml > was ? 'fillsS' : 'sheds'));
    this.wet = this._most = ml; this.dwell = 0;
  }

  /**
   * One tick. dt: s. air: how far the cords let gas through, 0..1. In the options: prongs, L/min; mask, a tight mask;
   * lungMl, mL past the reach of suction and not come back; suction, 0..1; lying, mL of saline within reach of suction
   * below the cords; bloodMl, mL of all fluid below the cords, which replaces lungMl and lying when it is not null.
   * Mutates p, drop, _suck, _late, low, lowS and whatever _drains or _bled touches. Reads nothing but its arguments.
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
    // the shunt fraction that reproduces this.drop on room air, less the share oxygen can answer for, plus the suction term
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
