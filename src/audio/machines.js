// The sounds of the room (25/12/2026): the monitor, the suction, what the suction draws up, saline and lignocaine going in, and
// the air conditioning. No recordings: the browser makes them, from noise and short tones, out of what is happening in the run.
// Nothing in a run depends on any of it, and its chance is its own (not in the replay).

import { clamp } from '../math.js';

/** The numbers behind it, and where each comes from (estimate: set by reckoning, to be tuned by ear). */
export const ROOM = {
  full: { value: 880, basis: 'literature', note: 'Hz of the monitor\'s tone at 100%; 21 pulse oximeters on sale had 479 to 921 (Loeb 2016)' },
  perPercent: { value: 0.9713, basis: 'literature', note: 'and how much lower with each 1% less: the same step to the ear each time, 930 Hz at 100% and 695 at 90% in a study in which the lower readings were told better that way than by equal steps in Hz (Brown, Edworthy and Sneyd). Half of the oximeters on sale do it so (Loeb 2016)' },
  lowest: { value: 50, basis: 'estimate', note: '% below which it falls no further; 5 of 11 models stop somewhere (Loeb 2016)' },
  toneS: { value: 0.09, basis: 'estimate', note: 'how long each tone lasts' },
  bubble: { value: 3260, basis: 'physics', note: 'Hz times mm: a bubble of air in water rings at this over its radius (Minnaert)' },
  radii: { value: [1.2, 5], basis: 'estimate', note: 'mm, the bubbles heard as fluid goes up the channel and into the jar' },
  most: { value: 34, basis: 'estimate', note: 'of them a second at the most' },
};
const v = (k) => ROOM[k].value;

/** The monitor's tone at this saturation, Hz. */
export const tone = (spo2) => v('full') * Math.pow(v('perPercent'), 100 - clamp(spo2, v('lowest'), 100));

/**
 * What the suction sounds like. q: how hard it pulls, 0..1; much: fluid coming up, as a share of the most the channel takes;
 * fold: how far the wall has shut it, 0..1; blocked: with thick mucus or clot. Air rushing in hisses; fluid in the channel leaves
 * less room for the air, so the hiss drops, in loudness and in pitch, and gurgles; shut off, there is hardly any of either.
 * Returns { hiss: 0..1, hz, gurgle: 0..1 }.
 */
export function suctionSound({ q, much = 0, fold = 0, blocked = false }) {
  const wet = clamp(much, 0, 1), shut = blocked ? 1 : clamp(fold, 0, 1), some = Math.min(1, wet / 0.25);
  return {
    hiss: q * (1 - 0.6 * some) * (1 - 0.85 * shut),
    hz: 2100 * (1 - 0.5 * some) * (1 - 0.6 * shut),
    gurgle: q * some * (1 - 0.35 * wet) * (1 - shut), // (most with air in it)
  };
}

export class Machines {
  /** ctx: the browser's audio. to: { suction, monitor, room }, where each goes. */
  constructor(ctx, to, rand = Math.random) {
    this.ctx = ctx; this.to = to; this.rand = rand;
    const n = Math.round(2.7 * ctx.sampleRate), noise = ctx.createBuffer(1, n, ctx.sampleRate), x = noise.getChannelData(0);
    for (let i = 0; i < n; i++) x[i] = 2 * rand() - 1;
    this._noise = noise;
    this.hiss = this._wind('bandpass', 2100, 0.7, to.suction);
    this.hum = this._wind('lowpass', 260, 0.5, to.suction);    // the pump
    this.gurgle = this._wind('bandpass', 420, 1.4, to.suction);
    this.jet = this._wind('bandpass', 3200, 0.8, to.suction);  // saline or lignocaine going in
    this.air = this._wind('lowpass', 210, 0.4, to.room);       // the air conditioning
    this.draught = this._wind('bandpass', 700, 0.4, to.room);
    this._flutter = 0; this._next = 0; this.bubbles = 0; this.beeps = 0;
  }

  /** Noise without end through a filter, silent until it is turned up. */
  _wind(type, hz, q, to) {
    const C = this.ctx, src = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain();
    src.buffer = this._noise; src.loop = true;
    f.type = type; f.frequency.value = hz; f.Q.value = q; g.gain.value = 0;
    src.connect(f).connect(g).connect(to);
    src.start(0, 2.6 * this.rand());
    return { f, g, k: 0 };
  }

  _to(w, k, s = 0.04) { if (Math.abs(k - w.k) > 0.002 || (k === 0 && w.k !== 0)) { w.k = k; w.g.gain.setTargetAtTime(k, this.ctx.currentTime, s); } }

  /** Once a frame. now: null while the run stands still, else { q, much, fold, blocked: see suctionSound; pushes, doses: saline, lignocaine going in }. on: the room is heard. */
  follow(dt, now, on) {
    this._to(this.air, on ? 0.18 : 0, 0.4); this._to(this.draught, on ? 0.03 : 0, 0.4);
    const S = suctionSound(now || { q: 0 }), t = this.ctx.currentTime;
    this._to(this.hiss, 0.16 * S.hiss); this._to(this.hum, 0.2 * (now ? now.q : 0));
    if (S.hiss > 0) this.hiss.f.frequency.setTargetAtTime(S.hz, t, 0.05);
    this._to(this.jet, now && now.doses ? 0.12 : now && now.pushes ? 0.07 : 0, 0.02);
    // gurgling: it swells and drops several times a second, never evenly
    this._flutter -= dt;
    if (S.gurgle === 0) this._to(this.gurgle, 0, 0.05);
    else if (this._flutter <= 0) {
      this._flutter = 0.03 + 0.09 * this.rand();
      this._to(this.gurgle, 0.5 * S.gurgle * this.rand(), 0.02);
      this.gurgle.f.frequency.setTargetAtTime(260 + 420 * this.rand(), t, 0.03);
    }
    // and single bubbles
    if (S.gurgle < 0.02) { this._next = 0; return; }
    this._next -= dt * v('most') * S.gurgle;
    for (let k = 0; this._next <= 0 && k < 4; k++) { this._next -= Math.log(1 - 0.999 * this.rand()); this._bubble(dt * this.rand(), S.gurgle); }
  }

  /** A bubble: a short ring, a little higher at its end. */
  _bubble(inS, k) {
    const [a, b] = v('radii'), r = a + (b - a) * this.rand() * this.rand(), hz = v('bubble') / r, s = 0.02 + 0.012 * r;
    this._ring('sine', hz, hz * (1.1 + 0.35 * this.rand()), inS, 0.004, s, (0.05 + 0.03 * r) * (0.4 + 0.6 * k) * (0.5 + 0.5 * this.rand()), this.to.suction);
    this.bubbles++;
  }

  /** The monitor's tone for one beat. */
  beep(spo2) {
    const hz = tone(spo2);
    this._ring('sine', hz, hz, 0, 0.006, v('toneS'), 0.16, this.to.monitor, true);
    this._ring('triangle', 2 * hz, 2 * hz, 0, 0.006, 0.7 * v('toneS'), 0.02, this.to.monitor, true); // (a small loudspeaker)
    this.beeps++;
  }

  /** One short tone from hz to hz2 that starts in inS and lasts s: held, or dying away from the start. */
  _ring(type, hz, hz2, inS, up, s, k, to, held = false) {
    const C = this.ctx, o = C.createOscillator(), g = C.createGain(), t = C.currentTime + 0.005 + inS;
    o.type = type; o.frequency.setValueAtTime(hz, t);
    if (hz2 !== hz) o.frequency.linearRampToValueAtTime(hz2, t + s);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(k, t + up);
    if (held) g.gain.setValueAtTime(k, t + s - 0.02);
    g.gain.linearRampToValueAtTime(0, t + s);
    o.connect(g).connect(to);
    o.start(t); o.stop(t + s + 0.01);
  }
}
