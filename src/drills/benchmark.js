// The speed test's run (asked for 26/12/2026): the same 20 seconds each time, driven by the autopilot with the hands of a
// script, so that every graphics preset draws the same scenes and the frame rate can settle before it is counted. It goes
// from the trachea to the right lower lobe through mucus and dilute secretions, with the airways moving, pushing saline and
// sucking it out over and over, as that is what takes the most drawing. Nothing in it follows the trainee's choices or
// tuning, so two computers can be compared too. No page elements here: main.js shows it, ui/graphics-dialog.js the results.

import { ReachDrill } from './drill-reach.js';
import { Autopilot } from './autopilot.js';
import { BTN } from '../input/control-frame.js';

/** seconds: how long the run is; fromS: when counting begins (compiling, a card waking up and the way in come before). */
export const BENCH = { seconds: 20, fromS: 5 };
const SCOPE = 'standard', SEED = 'speed-test', TARGET = 'RB10';
/** The hands, over and over from the first second: saline (held), a pause to let it run, suction, a breath. Seconds. */
const HANDS = { start: 1, advance: 0.5, stopShortMm: 42, cycle: 3.2, flush: 1.1, suckFrom: 1.5, suckTo: 2.9 };

export class BenchRun {
  /** The reference airway from the trachea (tree.js, sdf.js) and the parsed data files. */
  constructor({ airway, sdf, scopes, scoring }) {
    this.drill = new ReachDrill({ airway, sdf, scopes, scoring, presetId: SCOPE, seed: SEED, secretions: 'mixed', moves: 'usual', autoFinish: false });
    this.pilot = new Autopilot(airway, airway.orifices[TARGET].branch, { commitAtMm: 0 });
    this.pilot.stopAtMm = this.pilot.total - HANDS.stopShortMm; // in the basal trunk, with the openings below in view
    this.sdf = sdf;
    this.ticks = BENCH.seconds * this.drill.stepHz;
    this.n = 0;
  }

  get s() { return this.n / this.drill.stepHz; }
  get done() { return this.n >= this.ticks; }
  /** The frame rate counts by now. */
  get counting() { return this.s >= BENCH.fromS && !this.done; }

  /** One tick of the run. */
  tick() {
    const rod = this.drill.rod, f = this.pilot.frame(rod, this.sdf.locate(rod.tipPos()));
    const t = this.s - HANDS.start, at = t < 0 ? -1 : t % HANDS.cycle;
    this.drill.tick({
      advance: f.advance * HANDS.advance, roll: f.roll, lever: f.lever,
      suction: at >= HANDS.suckFrom && at < HANDS.suckTo ? 1 : 0, buttons: at >= 0 && at < HANDS.flush ? BTN.flush : 0,
    });
    this.n++;
  }
}
