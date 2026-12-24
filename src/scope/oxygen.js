// The patient's oxygen (24/12/2026): what is in the lungs and the blood, used up all the time and made good only as far as the
// cords let air through. One number, the pressure of oxygen (mmHg), and what the finger probe makes of it, which is late: the
// monitor still reads well when the cords have been shut for 20 s, and goes on falling after they have opened. For now
// only a laryngospasm shuts the airway (spasm.js); sedation and suction are for step 2b. Only + - * /, so that a run made again
// from its replay has the same numbers.

/** The numbers behind it, and where each comes from. */
export const OXYGEN = {
  usesMlS: { value: 4.2, basis: 'literature', note: 'an adult at rest uses 200 to 250 mL a minute (Life in the Fast Lane, preoxygenation)' },
  strugglesMlS: { value: 5.6, basis: 'estimate', note: 'and pulling hard against shut cords about a third more; 400 mL a minute in place of 250 takes 40% off the time the oxygen lasts (Sirian 2009)' },
  lungsMl: { value: 1800, basis: 'literature', note: 'the gas left in the lungs at the end of a breath out: 30 mL/kg, 2100 mL at 70 kg (Biffen 2013), less the 300 to 500 mL that sedation and lying flat take (Laviola 2020)' },
  bloodMl: { value: 1000, basis: 'calculated', note: 'what 5 L of blood with 140 g/L of haemoglobin carries when full, about' },
  airMlS: { value: 83, basis: 'estimate', note: 'fresh gas reaching the lungs with the cords open: 5 L a minute' },
  hard: { value: 2, basis: 'estimate', note: 'and up to this many times more while the blood is short of oxygen (all of it by 80%): once the cords open, the patient breathes hard. Volunteers brought down to 74% were nine tenths of the way back within about half a minute of breathing air (Healthcare 2025;13(20):2648)' },
  given: { value: { prongs: 0.19, mask: 0.8 }, basis: 'estimate', note: 'the share of oxygen in it, less what the lungs do not pass on: prongs in the nose keep the saturation at 97%; 100% by a tight mask fills the lungs within a minute or so' },
  probeS: { value: 17, basis: 'literature', note: 'how late the number on the monitor is: 17 s (9 to 28) at the finger after holding the breath (Davies 2020); in 90 bronchoscopies it showed a fall 36 s after a probe on the ear (Pertzov 2019), so it can be later still' },
};
const v = (k) => OXYGEN[k].value, DRY = 713; // mmHg of the air in the lungs that is not water vapour

/** The share of haemoglobin that carries oxygen at a pressure of p mmHg (Severinghaus 1979), and how fast that changes with it. */
export function saturation(p) {
  const u = p * p * p + 150 * p, w = u + 23400;
  return [u / w, (23400 * (3 * p * p + 150)) / (w * w)];
}

export class Oxygen {
  constructor() {
    this.p = DRY * (v('given').prongs - v('usesMlS') / v('airMlS')); // breathing quietly, as much comes in as is used
    this._late = [saturation(this.p)[0], saturation(this.p)[0]];
  }

  /** SpO2 on the monitor, %. */
  get spo2() { return Math.round(100 * this._late[1]); }

  /** One tick. air: how far the cords let it through, 0..1; mask: 100% oxygen by a tight mask. */
  step(dt, air, mask) {
    const [s, slope] = saturation(this.p), hard = 1 + v('hard') * Math.min(1, Math.max(0, (0.95 - s) / 0.15));
    const comes = air * hard * v('airMlS') * ((mask ? v('given').mask : v('given').prongs) - this.p / DRY), uses = v('usesMlS') + (1 - air) * (v('strugglesMlS') - v('usesMlS'));
    this.p = Math.max(1, this.p + (dt * (comes - uses)) / (v('lungsMl') / DRY + v('bloodMl') * slope));
    const L = this._late, share = dt / (v('probeS') / 2);
    L[0] += (s - L[0]) * share; L[1] += (L[0] - L[1]) * share;
  }
}
