// The pulse trace of the finger probe (24/12/2026), beside the SpO2 number: it sweeps from left to right and over itself, as on
// a monitor. Only a picture, drawn from the run's clock, so it stands still when the run does. The beat quickens and gets
// smaller as the oxygen falls, and swings with each pull for air against shut cords (estimates; there is no blood pressure here).

import { clamp } from '../math.js';
import { beatsAMinute } from '../scope/oxygen.js';

const SWEEP_S = 5, STEP_S = 1 / 50, GAP = 0.06; // s across the box, between two points, and the share left blank ahead of the newest
const LATE = 0.25;                              // of a beat: the pulse reaches the finger after the heart has moved the airways

/** The wave of one beat, 0..1 for u from 0 to 1: up steeply, down, and a second small wave as the aortic valve shuts. */
export const wave = (u) => (u < 0.16 ? 0.5 - 0.5 * Math.cos((Math.PI * u) / 0.16)
  : Math.exp(-(u - 0.16) * 4.2) * (1 - 0.9 * Math.max(0, u - 0.75)) + 0.16 * Math.exp(-(((u - 0.47) / 0.07) ** 2)));

export class Pleth {
  constructor(canvas) {
    this.canvas = canvas; this.g = canvas.getContext('2d');
    this.points = new Float32Array(Math.round(SWEEP_S / STEP_S)); // the height at each place of the sweep, 0..1
    this.t = null;
    this.pulse = 0;  // goes up by one as each wave starts, for the monitor's tone
  }

  /** The next point: s, see draw. */
  _step({ t, spo2, fights, beats, races = 0 }) {
    const low = clamp((97 - spo2) / 17, 0, 1), rate = beatsAMinute(spo2, races) / 60;
    this.beat = beats == null ? this.beat + STEP_S * rate : beats - LATE - (t - this.t) * rate + 100; // the patient's own heart, where it beats (patient.js)
    if (Math.floor(this.beat) !== this._was) { this._was = Math.floor(this.beat); this.pulse++; }
    this.at += STEP_S;
    const swing = Math.sin(this.at * 2.6) * fights;
    this.points[this.n++ % this.points.length] = clamp(0.1 + 0.08 * swing + 0.8 * wave(this.beat % 1) * (1 - 0.35 * low) * (0.86 + 0.14 * swing), 0, 1);
  }

  /** s: { t: s into the run; spo2: %; fights: how hard the patient pulls against shut cords, 0..1; beats: how many times the heart has beaten, if it does; races: beats a minute more, for adrenaline; colour }. */
  draw(s) {
    if (this.t === null || s.t < this.t || s.t > this.t + SWEEP_S) {
      this.beat = this.at = this.n = 0;
      for (let k = this.points.length - 1; k >= 0; k--) { this.t = s.t - k * STEP_S; this._step(s); }
    } // a new run, or a jump in a replay
    let moved = false;
    while (this.t + STEP_S <= s.t) { this.t += STEP_S; this._step(s); moved = true; }
    const c = this.canvas, dpr = window.devicePixelRatio || 1, W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
    if (!W || !H || (!moved && c.width === W && c.height === H && this.colour === s.colour)) return;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = this.g, N = this.points.length, head = this.n % N, blank = Math.round(GAP * N);
    this.colour = s.colour;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = s.colour; g.lineWidth = 1.5 * dpr; g.lineJoin = 'round';
    g.beginPath();
    let on = false;
    for (let k = 0; k < N; k++) {
      if ((k - head + N) % N < blank) { on = false; continue; }
      const x = (k / (N - 1)) * W, y = H - 1.5 * dpr - this.points[k] * (H - 3 * dpr);
      if (on) g.lineTo(x, y); else g.moveTo(x, y);
      on = true;
    }
    g.stroke();
  }
}
