// Seeded random driving for the containment and determinism tests: bursts of advance (mostly forward, some
// withdrawals and pauses, some long pushes into the wall), roll targets anywhere within the handle's range, and
// lever positions including both stops. Frames are quantised to 1/1024 exactly as the replay recorder stores them.
import { makeRng } from '../../src/rng.js';

const DEG = Math.PI / 180;
const q = (v) => Math.round(v * 1024) / 1024;

export function randomDriver(seed, opts = {}) {
  const rng = makeRng(seed);
  const hz = opts.stepHz ?? 120;
  const rollMax = (opts.rollMaxDeg ?? 240) * DEG;
  let hold = 0, adv = 0, roll = 0, lever = 0, withdrawUntil = 0;
  /** Next control frame; rod (optional) lets the driver back out after long stays at full insertion. */
  return function next(rod) {
    if (rod && rod.insertion > 0.9 * rod.insertionMax && withdrawUntil <= 0 && rng() < 0.01) withdrawUntil = Math.floor(rng.range(2, 6) * hz);
    if (withdrawUntil > 0) { withdrawUntil--; return { advance: -1, roll: q(roll), lever: 0 }; }
    if (hold <= 0) {
      hold = Math.floor(rng.range(0.15, 2) * hz);
      const m = rng();
      adv = m < 0.55 ? rng.range(0.2, 1) : m < 0.65 ? 1 : m < 0.88 ? rng.range(-1, -0.2) : 0;
      if (m >= 0.55 && m < 0.65) hold = Math.floor(rng.range(2, 5) * hz); // a long push into whatever is ahead
      if (rng() < 0.6) roll = rng.range(-rollMax, rollMax);
      const l = rng();
      lever = l < 0.15 ? 1 : l < 0.3 ? -1 : l < 0.45 ? 0 : rng.range(-1, 1);
    }
    hold--;
    return { advance: q(adv), roll: q(roll), lever: q(lever) };
  };
}
