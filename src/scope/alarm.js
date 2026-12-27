// The monitor's alarms for a low SpO2 (27/12/2026): which of the two is on, what its banner says, and whether it is silenced.
// It goes by the number on the monitor and the clock of the run, so it stands still when the run does. Nothing in a run
// depends on it. What the alarms sound like is in audio/machines.js.

/** The numbers behind it (technique: set as on a hospital monitor, by the simulator's author). */
export const ALARM = {
  medium: { value: { below: 90, delayS: 10 }, basis: 'technique', note: 'the yellow alarm: % SpO2 it has to be under, and for how long without a break before it sounds. 90% is a usual factory setting, 88% and 92% are common on wards; the delay keeps a short dip from setting it off' },
  high: { value: { below: 80, delayS: 5 }, basis: 'tuning', note: 'and the red one (desaturation), which takes the place of the yellow. 5 s where 10 was first asked for: with the cords left shut the reading goes from under 80% to 75%, where the run ends, in 8.8 s, so that after 10 s it would never be heard' },
  resetS: { value: 3, basis: 'technique', note: 'back at the limit or above it for this long, and the alarm stops' },
  silenceS: { value: 120, basis: 'technique', note: 'how long the silence button keeps the chimes quiet, unless a higher alarm starts' },
};
const LEVELS = ['high', 'medium'], RANK = { medium: 1, high: 2 };

export class MonitorAlarm {
  constructor() {
    this.t = null;
    this.high = this._none(); this.medium = this._none();
    this.silentS = 0;      // s of silence left
    this._silenced = 0;    // the rank of the alarm it was pressed for
  }

  /** One alarm: on; its banner shows; s under the limit, and back over it; the lowest reading this time, and the one on the banner. */
  _none() { return { on: false, shown: false, underS: 0, overS: 0, least: 100, low: null }; }

  /** The alarm that is on, 'high' or 'medium', else null. The red one takes the place of the yellow. */
  get on() { return LEVELS.find((k) => this[k].on) || null; }

  /** The one that is heard. */
  get heard() { return this.silentS > 0 ? null : this.on; }

  /** What the banner says: { level, low: the lowest reading, below: the limit it went under }, or null. It stays until it is tapped (clear). */
  get banner() {
    const level = LEVELS.find((k) => this[k].shown);
    return level ? { level, low: this[level].low, below: ALARM[level].value.below } : null;
  }

  /** t: s into the run; spo2: % on the monitor. Once a frame. */
  step(t, spo2) {
    const dt = this.t === null ? 0 : Math.max(0, t - this.t);
    this.t = t;
    this.silentS = Math.max(0, this.silentS - dt);
    for (const k of LEVELS) {
      const A = this[k], { below, delayS } = ALARM[k].value;
      if (spo2 < below) {
        A.underS += dt; A.overS = 0;
        A.least = Math.min(A.least, spo2);
        if (!A.on && A.underS >= delayS) this._start(k);
        if (A.on) A.low = A.least;
      } else {
        A.overS += dt;
        if (!A.on || A.overS >= ALARM.resetS.value) { A.on = false; A.underS = 0; A.least = 100; }
      }
    }
  }

  _start(k) {
    this[k].on = this[k].shown = true;
    if (k === 'high') this.medium.shown = false;
    if (RANK[k] > this._silenced) this.silentS = 0;
  }

  /** The silence button: quiet for two minutes, or heard again if it is pressed a second time. */
  silence() {
    if (this.silentS > 0) this.silentS = 0;
    else if (this.on) { this.silentS = ALARM.silenceS.value; this._silenced = RANK[this.on]; }
  }

  /** The banner has been tapped: it goes. If the red one is over and the yellow is still on, that one shows. */
  clear() {
    const b = this.banner;
    if (!b) return;
    this[b.level].shown = false;
    if (b.level === 'high' && !this.high.on && this.medium.on) this.medium.shown = true;
  }
}
