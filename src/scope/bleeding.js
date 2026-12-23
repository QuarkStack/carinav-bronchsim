// A segment that bleeds (23/12/2026), as after a biopsy: blood oozes into one of its smallest airways, wells up through
// the segment and runs on to wherever lies lowest. It slows by itself over some minutes. With the scope wedged in the
// segment the blood is held back there, where it presses on the place and clots, and the bleeding stops sooner. All of
// it is an estimate: nobody has measured how fast such a segment bleeds.
//
// Which segment it is stays unsaid until the results: the trainee follows the blood back to it.

import { smoothstep } from '../math.js';

const SLOWS_S = 360;   // s in which it falls to about a third by itself
const SEALS_S = 150;   // s of wedging that stops it
const HELD = 0.85;     // the share a wedged scope holds back
const OVER = 0.04;     // of the first rate: less than this counts as stopped

export class BleedingSite {
  /** cell: the slice (fluid.js) the blood comes out into; slot: the segment it lies in */
  constructor(fluid, cell, slot) {
    this.fluid = fluid; this.cell = cell; this.slot = slot;
    this.t = 0;
    this.lost = 0;     // mL
    this.seal = 0;     // 0..1, how far wedging has stopped it
    this.stopped = false;
    this.wedged = 0;   // 0..1, how well the scope closes the segment now
  }

  /** slice: the one the lens is in, or -1; tipR: mm. */
  step(dt, slice = -1, tipR = 0) {
    if (this.stopped) return;
    const F = this.fluid, { cells } = F.grid;
    this.t += dt;
    this.wedged = slice >= 0 && (slice === this.cell || F._beyond(slice).includes(this.cell)) ? smoothstep(0.62, 0.9, tipR / cells[slice].r) : 0;
    this.seal = Math.min(1, this.seal + (this.wedged * dt) / SEALS_S);
    const share = Math.exp(-this.t / SLOWS_S) * (1 - this.seal);
    if (share < OVER) { this.stopped = true; return; }
    const ml = F.set.bleedMlS * share * (1 - HELD * this.wedged) * dt;
    this.lost += ml;
    F.seep(this.cell, ml);
  }
}
