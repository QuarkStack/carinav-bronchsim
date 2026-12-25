// The patient's oxygen (24/12/2026; nasal prongs and fluid 25/12/2026): what is in the lungs and the blood, used up all the
// time, made good only as far as the cords let air through, and short of what the lungs pass on where fluid has gone down into
// them. One number, the pressure of oxygen (mmHg), and what the finger probe makes of it, which is late: the monitor still
// reads well when the cords have been shut for 20 s, and goes on falling after they have opened. Oxygen can be given by nasal
// prongs at 2, 4 or 6 L/min, or at the bedside by a tight mask. Only + - * /, so that a run made again from its replay has the
// same numbers.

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
  shuntPerMl: { value: 0.0018, basis: 'derived',
    note: 'how much of the blood passes lung that fluid has reached and comes back as it went, for each mL down there. Fitted to published falls: 100 mL took up to 7% off the saturation and 200 mL up to 15% (Pirozynski 1988); in 100 consecutive lavages the mean was 90.2% on air against 91.7% on 5 L/min by prongs, from a baseline of 96.4% (JPMA 2013;63:1363)' },
  shuntMax: { value: 0.45, basis: 'estimate', note: 'however much goes down, no more of the blood than this misses the air' },
  answers: { value: 0.6, basis: 'estimate', note: 'the share of that which is lung still getting some air, so that oxygen helps with it; the rest is flooded and oxygen does nothing for it' },
  clearsS: { value: 900, basis: 'literature', note: 'and how long it takes for fluid in the lung to stop counting: 100 mL was over in 10 minutes and 200 mL in 10 to 30 (Pirozynski 1988); the mean time back to the starting saturation was 4.9 minutes on air and 2.4 on prongs, up to half an hour at the longest (JPMA 2013;63:1363); the lung takes the fluid itself up over hours' },
  fillsS: { value: 8, basis: 'estimate', note: 'fluid that has just gone down takes this long to tell on the saturation' },
  suctionShunt: { value: 0.1, basis: 'estimate', note: 'suction empties the lung beyond the tip as well: this much of the blood misses the air while it is held on, easing over a few seconds afterwards (hence the usual 2 to 3 second bursts)' },
  veinLess: { value: 0.25, basis: 'literature', note: 'blood coming back from the body is about this much less saturated than blood that has been to the air sacs' },
  probeS: { value: 17, basis: 'literature', note: 'how late the number on the monitor is: 17 s (9 to 28) at the finger after holding the breath (Davies 2020); in 90 bronchoscopies it showed a fall 36 s after a probe on the ear (Pertzov 2019), so it can be later still' },
  warnsS: { value: 60, basis: 'literature', note: 'and how long the saturation has to stay more than 4% below where it started, or under 90%, before oxygen is called for (British Thoracic Society 2013, grade D)' },
  warnsBy: { value: 4, basis: 'literature', note: 'that 4%' },
  warnsAt: { value: 90, basis: 'literature', note: 'and that 90%' },
};
const v = (k) => OXYGEN[k].value, DRY = 713; // mmHg of the air in the lungs that is not water vapour

/** Heart beats a minute at this saturation: 78 when well, up to 116 at 80% or less (estimates). */
export function beatsAMinute(spo2) { const low = (97 - spo2) / 17; return 78 + 38 * (low < 0 ? 0 : low > 1 ? 1 : low); }

/** The flows the prongs can be set to, L/min, and off. */
export const FLOWS = [0, 2, 4, 6];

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
  constructor() {
    this.p = DRY * (breathes(0, false) - v('wasted') - v('usesMlS') / v('airMlS')); // breathing quietly, as much comes in as is used
    this.wet = 0;          // mL of fluid down in the lung that still counts
    this._was = 0;         // how much had gone down by the last tick
    this._suck = 0;        // how much the suction still counts for, 0..1
    const s = saturation(this.p)[0];
    this._late = [s, s];
    this.start = Math.round(100 * s); // what the monitor read before anything was done
    this.low = this.start;  // and the lowest it has read since
    this.lowS = 0;          // s it has been more than 4% below the start, or under 90%
  }

  /** SpO2 on the monitor, %. */
  get spo2() { return Math.round(100 * this._late[1]); }

  /** The saturation is low enough, for long enough, that oxygen is called for (British Thoracic Society). */
  get wants() { return this.lowS >= v('warnsS'); }

  /**
   * One tick. air: how far the cords let it through, 0..1; of the rest: prongs, L/min given by nasal prongs; mask, 100% oxygen
   * by a tight mask; lungMl, how much fluid has gone down into the lung in all; suction, how hard it is being sucked, 0..1.
   */
  step(dt, air, { prongs = 0, mask = false, lungMl = 0, suction = 0 } = {}) {
    const fresh = Math.max(0, lungMl - this._was); // what has just gone down
    this._was = lungMl;
    this.wet += fresh - (this.wet * dt) / v('clearsS');
    this._wetter = (this._wetter || 0) + (this.wet - (this._wetter || 0)) * Math.min(1, dt / v('fillsS'));
    this._suck += (suction - this._suck) * Math.min(1, dt / (suction > this._suck ? 1 : 4));
    const share = breathes(prongs, mask), [s, slope] = saturation(this.p);
    const hard = 1 + v('hard') * Math.min(1, Math.max(0, (0.95 - s) / 0.15));
    const comes = air * hard * v('airMlS') * (share - v('wasted') - this.p / DRY), uses = v('usesMlS') + (1 - air) * (v('strugglesMlS') - v('usesMlS'));
    this.p = Math.max(1, this.p + (dt * (comes - uses)) / (v('lungsMl') / DRY + v('bloodMl') * slope));
    // blood that misses the air: oxygen answers for the part of that lung still getting some air, not for what is flooded
    const B = v('breathes'), helped = 1 - v('answers') * Math.min(1, Math.max(0, (share - B.air) / (B.mask - B.air)));
    const miss = Math.min(v('shuntMax'), v('shuntPerMl') * this._wetter + v('suctionShunt') * this._suck) * helped;
    const got = Math.max(0, saturation(this.p)[0] - miss * v('veinLess'));
    const step = dt / (v('probeS') / 2), L = this._late;
    L[0] += (got - L[0]) * step; L[1] += (L[0] - L[1]) * step;
    const now = this.spo2;
    if (now < this.low) this.low = now;
    this.lowS = now <= this.start - v('warnsBy') || now < v('warnsAt') ? this.lowS + dt : 0;
  }
}
