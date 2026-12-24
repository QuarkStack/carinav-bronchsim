// The patient's oxygen (24/12/2026): what is in the lungs and the blood, used up all the time and made good only as far as the
// cords let air through. One number, the pressure of oxygen (mmHg), and what the finger probe makes of it, which is late: the
// monitor still reads well when the cords have been shut for half a minute, and goes on falling after they have opened. For now
// only a laryngospasm shuts the airway (spasm.js); sedation and suction are for step 2b. Only + - * /, so that a run made again
// from its replay has the same numbers.

/** The numbers behind it, and where each comes from. */
export const OXYGEN = {
  usesMlS: { value: 4.2, basis: 'literature', note: 'an adult at rest uses 200 to 250 mL a minute (Life in the Fast Lane, preoxygenation)' },
  lungsMl: { value: 2800, basis: 'literature', note: 'with this much gas left in the lungs the saturation is down to 90% about a minute after breathing stops without extra oxygen beforehand, as reported there' },
  bloodMl: { value: 1000, basis: 'calculated', note: 'what 5 L of blood with 140 g/L of haemoglobin carries when full, about' },
  airMlS: { value: 83, basis: 'estimate', note: 'fresh gas reaching the lungs with the cords open: 5 L a minute' },
  given: { value: { prongs: 0.19, mask: 0.8 }, basis: 'estimate', note: 'the share of oxygen in it, less what the lungs do not pass on: prongs in the nose keep the saturation at 97%; 100% by a tight mask fills the lungs within a minute or so' },
  probeS: { value: 24, basis: 'literature', note: 'how late the number on the monitor is. In 90 bronchoscopies a finger probe showed a fall 36 s after one on the ear (Pertzov 2019)' },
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
    const [s, slope] = saturation(this.p), comes = air * v('airMlS') * ((mask ? v('given').mask : v('given').prongs) - this.p / DRY);
    this.p = Math.max(1, this.p + (dt * (comes - v('usesMlS'))) / (v('lungsMl') / DRY + v('bloodMl') * slope));
    const L = this._late, share = dt / (v('probeS') / 2);
    L[0] += (s - L[0]) * share; L[1] += (L[0] - L[1]) * share;
  }
}
