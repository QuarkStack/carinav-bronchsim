// The sounds of the room (25/12/2026; the monitor's alarms 27/12/2026): the monitor, the suction, the froth it draws up, saline and lignocaine going in, and
// the air conditioning. No recordings: the browser makes them, from noise and short tones, out of what is happening in the run.
// Nothing in a run depends on any of it, and its chance is its own (not in the replay).

import { clamp } from '../math.js';

/** The numbers behind it, and where each comes from (estimate: set by reckoning, to be tuned by ear). */
export const ROOM = {
  full: { value: 880, basis: 'literature', note: 'Hz of the monitor\'s tone at 100%; 21 pulse oximeters on sale had 479 to 921 (Loeb 2016)' },
  perPercent: { value: 0.9713, basis: 'literature', note: 'and how much lower with each 1% less: the same step to the ear each time, 930 Hz at 100% and 695 at 90% in a study in which the lower readings were told better that way than by equal steps in Hz (Brown, Edworthy and Sneyd). Half of the oximeters on sale do it so (Loeb 2016)' },
  lowest: { value: 50, basis: 'estimate', note: '% below which it falls no further; 5 of 11 models stop somewhere (Loeb 2016)' },
  toneS: { value: 0.09, basis: 'estimate', note: 'how long each tone lasts' },
  channel: { value: { air: 0.35, fluid: 0.2, shut: 0.12 }, basis: 'estimate', note: 'how much of the hiss is left with the suction button right down. The suction runs all the time: with the button up it draws the air of the room in at the valve, beside the ear; the further down it goes, the more comes up the channel instead, from the far end of the scope, and least of all through fluid or a channel that is shut' },
};
const v = (k) => ROOM[k].value;

/** The monitor's tone at this saturation, Hz. */
export const tone = (spo2) => v('full') * Math.pow(v('perPercent'), 100 - clamp(spo2, v('lowest'), 100));

/**
 * What the suction sounds like. q: how far the button is down, 0..1; much: fluid coming up, as a share of the most the channel takes;
 * fold: how far the wall has shut it, 0..1; blocked: with thick mucus or clot. Returns { hiss: 0..1, hz, froth: 0..1 }.
 */
export function suctionSound({ q, much = 0, fold = 0, blocked = false }) {
  const { air, fluid, shut } = v('channel'), wet = clamp(much, 0, 1), some = Math.min(1, wet / 0.25), closed = blocked ? 1 : clamp(fold, 0, 1);
  const through = (air + (fluid - air) * some) * (1 - closed) + shut * closed;
  return {
    hiss: 1 - q + q * through,
    hz: 2600 - q * (900 + 500 * some * (1 - closed) + 700 * closed),
    froth: q * some * (1 - 0.35 * wet) * (1 - closed), // (most with air in it)
  };
}

/**
 * Froth: thousands of tiny bubbles bursting, each a click that dies within a few thousandths of a second, too short and too many to
 * have a note of their own. Kinds to choose from (the Sound window), each with its layers: [how many a second, Hz from, to, how many
 * swings each lasts, how loud], and slurp: how loud the rush of fluid under them is, and round how many Hz. All estimates.
 */
export const FROTHS = {
  frothy: { name: 'Frothy', layers: [[1500, 1400, 6000, 1.6, 0.5], [420, 450, 1700, 1.3, 1]], slurp: [0.55, 420] },
  fine: { name: 'Fine foam', layers: [[3200, 2200, 9000, 1.5, 0.8], [160, 700, 2000, 1.3, 0.6]], slurp: [0.3, 600] },
  wet: { name: 'Wet slurp', layers: [[500, 1200, 5000, 1.4, 0.4], [380, 220, 900, 1.2, 1]], slurp: [1, 300] },
};

/** A stretch of froth to go round and round: n samples, sr a second. It comes in surges, a few a second and never even. */
export function froth(kind, n, sr, rand) {
  const x = new Float32Array(n), surge = new Float32Array(Math.ceil((9 * n) / sr) + 1).map(() => 0.25 + 0.75 * rand() * rand() * 1.6);
  surge[surge.length - 1] = surge[0];
  for (const [rate, from, to, swings, loud] of FROTHS[kind].layers) {
    for (let k = Math.round((rate * n) / sr); k > 0; k--) {
      const at = Math.floor(rand() * n), hz = from * Math.pow(to / from, rand()), tau = (swings / hz) * sr / 2, u = (at / n) * (surge.length - 1), i = Math.floor(u);
      const big = loud * Math.pow(rand(), 3) * (surge[i] + (surge[i + 1] - surge[i]) * (u - i)), w = (2 * Math.PI * hz) / sr, sign = rand() < 0.5 ? -1 : 1;
      for (let t = 0; t < 5 * tau; t++) x[(at + t) % n] += sign * big * Math.sin(w * t) * Math.exp(-t / tau);
    }
  }
  let e = 0; for (const s of x) e += s * s;
  const to = 0.12 / Math.sqrt(e / n || 1);
  for (let i = 0; i < n; i++) x[i] = Math.max(-1, Math.min(1, to * x[i]));
  return x;
}

/**
 * The chimes of the monitor's two alarms, rebuilt from measurements of a bedside monitor's (the pulse beeps heard with them left
 * out): hz, the note; everyS, from the start of one to the next; partials, how loud each multiple of the note is; shape, how loud
 * the whole is at s from its start, joined by straight lines, each a mean of three chimes. Each strikes and dies away like a bell.
 */
export const CHIMES = {
  medium: { hz: 480.17, everyS: 2.04, partials: { 1: 1, 2: 0.244, 3: 0.858, 4: 0.034, 5: 0.197, 6: 0.016, 7: 0.015, 9: 0.015, 10: 0.006 },
    shape: [[0, 0], [0.01, 0.8], [0.027, 1], [0.045, 0.95], [0.065, 0.65], [0.097, 0.609], [0.193, 0.568], [0.29, 0.499], [0.387, 0.387], [0.483, 0.31], [0.579, 0.241], [0.676, 0.193], [0.773, 0.139], [0.869, 0.092], [0.966, 0.06], [1.063, 0.031], [1.25, 0]] },
  high: { hz: 960.22, everyS: 1.02, partials: { 1: 1, 2: 0.03, 3: 0.276, 4: 0.014, 5: 0.053 },
    shape: [[0, 0], [0.005, 0.5], [0.0127, 1], [0.03, 0.85], [0.058, 0.768], [0.117, 0.776], [0.175, 0.633], [0.233, 0.574], [0.292, 0.562], [0.35, 0.5], [0.408, 0.424], [0.467, 0.375], [0.525, 0.303], [0.583, 0.245], [0.642, 0.19], [0.75, 0.11], [0.85, 0.07], [1, 0]] },
};
/** How loud a chime is at its peak, against the monitor's 0.16 for a beep (estimate; on the monitor measured the beeps were fainter still). */
const CHIME = 0.55;

/** One chime of that alarm, sr samples a second, 1 at its loudest. */
export function chime(level, sr) {
  const { hz, partials, shape } = CHIMES[level], n = Math.ceil(shape.at(-1)[0] * sr), x = new Float32Array(n), all = Object.entries(partials);
  let most = 0;
  for (let i = 0, j = 0; i < n; i++) {
    const t = i / sr;
    while (j < shape.length - 2 && t > shape[j + 1][0]) j++;
    const [a, p] = shape[j], [b, q] = shape[j + 1];
    let s = 0;
    for (const [m, k] of all) s += k * Math.sin(2 * Math.PI * hz * m * t);
    x[i] = s * (p + ((q - p) * (t - a)) / (b - a));
    most = Math.max(most, Math.abs(x[i]));
  }
  for (let i = 0; i < n; i++) x[i] /= most;
  return x;
}

export class Machines {
  /** ctx: the browser's audio. to: { suction, monitor, room }, where each goes. */
  constructor(ctx, to, rand = Math.random, kind = 'frothy') {
    this.ctx = ctx; this.to = to; this.rand = rand;
    const n = Math.round(2.7 * ctx.sampleRate), noise = ctx.createBuffer(1, n, ctx.sampleRate), x = noise.getChannelData(0);
    for (let i = 0; i < n; i++) x[i] = 2 * rand() - 1;
    this._noise = noise;
    this.hiss = this._wind('bandpass', 2100, 0.7, to.suction);
    this.hum = this._wind('lowpass', 260, 0.5, to.suction);    // the pump
    this.slurp = this._wind('bandpass', 420, 0.6, to.suction); // fluid rushing in the tube
    this.foam = ctx.createGain(); this.foam.gain.value = 0; this.foam.connect(to.suction);
    this.foams = { g: this.foam, k: 0 }; this._loop = null;
    this.kind = kind;
    this.jet = this._wind('bandpass', 3200, 0.8, to.suction);  // saline or lignocaine going in
    this.air = this._wind('lowpass', 210, 0.4, to.room);       // the air conditioning
    this.draught = this._wind('bandpass', 700, 0.4, to.room);
    this._flutter = 0; this.beeps = 0;
    this._chimes = {}; this._alarm = null; this._rung = null; this._next = 0; // each alarm's chime once made; the alarm that is on, its last chime, and when the next is due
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

  /** The froth of this.kind, made the first time it is wanted. */
  _froths() {
    if (this._loop && this._loop.kind === this.kind) return;
    if (this._loop) this._loop.src.stop();
    const C = this.ctx, n = Math.round(5.3 * C.sampleRate), b = C.createBuffer(1, n, C.sampleRate), src = C.createBufferSource();
    b.getChannelData(0).set(froth(this.kind, n, C.sampleRate, this.rand));
    src.buffer = b; src.loop = true; src.connect(this.foam); src.start(0, 5 * this.rand());
    this._loop = { src, kind: this.kind };
  }

  _to(w, k, s = 0.04) { if (Math.abs(k - w.k) > 0.002 || (k === 0 && w.k !== 0)) { w.k = k; w.g.gain.setTargetAtTime(k, this.ctx.currentTime, s); } }

  /** Once a frame. now: null while all is silent, else { q, much, fold, blocked: see suctionSound; pushes, doses: saline, lignocaine going in }. on: the room is heard. */
  follow(dt, now, on) {
    this._to(this.air, on ? 0.18 : 0, 0.4); this._to(this.draught, on ? 0.03 : 0, 0.4);
    const S = now ? suctionSound(now) : { hiss: 0, froth: 0 }, t = this.ctx.currentTime;
    this._to(this.hiss, 0.12 * S.hiss, 0.06); this._to(this.hum, now ? 0.12 : 0);
    if (now) this.hiss.f.frequency.setTargetAtTime(S.hz, t, 0.06);
    this._to(this.jet, now && now.doses ? 0.12 : now && now.pushes ? 0.07 : 0, 0.02);
    // what comes up: froth, over a rush of fluid that swells and drops, never evenly
    if (S.froth < 0.02) { this._to(this.foams, 0, 0.08); this._to(this.slurp, 0, 0.08); return; }
    this._froths();
    if ((this._flutter -= dt) > 0) return;
    const [loud, hz] = FROTHS[this.kind].slurp, r = this.rand();
    this._flutter = 0.05 + 0.12 * this.rand();
    this._to(this.foams, 0.9 * S.froth * (0.6 + 0.4 * r), 0.05);
    this._to(this.slurp, 0.45 * loud * S.froth * (0.35 + 0.65 * r), 0.05);
    this.slurp.f.frequency.setTargetAtTime(hz * (0.75 + 0.5 * this.rand()), t, 0.08);
    this._loop.src.playbackRate.setTargetAtTime(0.9 + 0.2 * r, t, 0.1);
  }

  /** The monitor's tone for one beat. */
  beep(spo2) {
    const hz = tone(spo2);
    this._ring('sine', hz, v('toneS'), 0.16);
    this._ring('triangle', 2 * hz, 0.7 * v('toneS'), 0.02); // (a small loudspeaker)
    this.beeps++;
  }

  /** Once a frame: the alarm that is to be heard, 'medium' or 'high', or null. A change is heard at once. */
  alarm(level) {
    const C = this.ctx, now = C.currentTime;
    if (level !== this._alarm) {
      if (this._rung) this._rung.gain.setTargetAtTime(0, now, 0.03);
      this._alarm = level; this._rung = null; this._next = 0;
    }
    if (!level || now < this._next - 0.05) return; // (asked for a little ahead, so that the beat is even whatever the frame rate)
    if (!this._chimes[level]) {
      const x = chime(level, C.sampleRate), b = C.createBuffer(1, x.length, C.sampleRate);
      b.getChannelData(0).set(x);
      this._chimes[level] = b;
    }
    const src = C.createBufferSource(), g = C.createGain(), t = Math.max(now + 0.005, this._next);
    src.buffer = this._chimes[level]; g.gain.value = CHIME;
    src.connect(g).connect(this.to.monitor);
    src.start(t);
    this._rung = g; this._next = t + CHIMES[level].everyS;
  }

  /** One short tone of hz that lasts s. */
  _ring(type, hz, s, k) {
    const C = this.ctx, o = C.createOscillator(), g = C.createGain(), t = C.currentTime + 0.005;
    o.type = type; o.frequency.setValueAtTime(hz, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(k, t + 0.006);
    g.gain.setValueAtTime(k, t + s - 0.02); g.gain.linearRampToValueAtTime(0, t + s);
    o.connect(g).connect(this.to.monitor);
    o.start(t); o.stop(t + s + 0.01);
  }
}
