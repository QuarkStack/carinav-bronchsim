// The sounds of a run (24/12/2026): for now what is heard of the patient, which are recordings: coughs, and the crowing breath in
// (stridor) of a laryngospasm. audio/patient.json says where each lies in the one file and what it is: the first cough of a fit,
// a later one, or a stridor. Nothing in a run depends on any of this: the choice of recording has its own random numbers and
// is not in the replay.
//
// A browser keeps a page silent until the first key press or click on it, so the sound is set up then (wake).

import { SPASM } from '../scope/spasm.js';

export const SOUND_KEY = 'bronchsim.sound';
export const soundDefaults = () => ({ on: true, volume: 0.7 });

/** The settings kept on this computer. */
export function loadSound(store = globalThis.localStorage) {
  const s = soundDefaults();
  try {
    const kept = JSON.parse(store.getItem(SOUND_KEY) || '{}');
    if (typeof kept.on === 'boolean') s.on = kept.on;
    if (Number.isFinite(kept.volume)) s.volume = Math.min(1, Math.max(0, kept.volume));
  } catch { /* none kept */ }
  return s;
}
export function saveSound(s, store = globalThis.localStorage) { try { store.setItem(SOUND_KEY, JSON.stringify(s)); } catch { /* not kept */ } }

/** One of the recordings of that kind by chance, but not the one before it again where there is another: its place in clips, or -1. */
export function pickClip(clips, kind, before, rand) {
  const all = clips.map((_, i) => i).filter((i) => clips[i].kind === kind), others = all.filter((i) => i !== before);
  const from = others.length ? others : all;
  return from.length ? from[Math.floor(rand() * from.length)] : -1;
}

/**
 * How loud a stridor is through cords that let this share of the air past, 0 to 1: nothing with them shut, soon at its loudest,
 * and fainter again the further they come apart; and how high, against the recording: a little higher the narrower they are.
 */
export const crow = (air) => ({ k: Math.min(1, Math.max(0, air / SPASM.parted.value - 1)) * Math.min(1, 1.6 * (1 - air)), rate: 1.05 - 0.1 * air });

export class Sounds {
  /** set: the settings (loadSound), changed in place by the Sound window; then apply() */
  constructor(set, { file = 'audio/patient.json', rand = Math.random } = {}) {
    this.set = set; this.file = file; this.rand = rand;
    this.clips = [];
    this.ctx = null; this.out = null; // the browser's audio, and the volume everything goes through
    this._raw = null; this._heard = null; // the file as it came, and ready to play
    this._before = {}; this._now = null; // the recording last played of each kind; the one that is playing: { src, level }
    this._breath = null;                 // the crowing breath that is on: { n: which, on: it can be heard, k: how loud by now }
  }

  /** Bring in the recordings. Without them the run is silent. */
  async load() {
    try {
      const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; };
      const list = await (await get(this.file)).json();
      this._raw = await (await get(this.file.replace(/[^/]*$/, list.file))).arrayBuffer();
      this.clips = list.clips;
      this._decode();
    } catch (err) { console.warn('the sounds did not load:', err.message); }
  }

  /** On a key press or a click: the browser lets the page be heard from then on. */
  wake() {
    if (!this.set.on || typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.out = this.ctx.createGain();
      this.out.connect(this.ctx.destination);
      this.apply();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this._decode();
  }

  _decode() {
    if (!this.ctx || !this._raw) return;
    const raw = this._raw;
    this._raw = null;
    this.ctx.decodeAudioData(raw).then((b) => { this._heard = b; }, (err) => console.warn('the sounds would not play:', err.message));
  }

  /** The settings have changed. */
  apply() {
    if (this.out) this.out.gain.setTargetAtTime(this.set.on ? this.set.volume * this.set.volume : 0, this.ctx.currentTime, 0.02);
  }

  /** One of the recordings of that kind, k loud, inS seconds from now; the one before it stops as this one starts. True if it will be heard. */
  _play(kind, k, inS) {
    const C = this.ctx;
    if (!this.set.on || !this._heard || C.state !== 'running') return false;
    const i = pickClip(this.clips, kind, this._before[kind], this.rand);
    if (i < 0) return false;
    this._before[kind] = i;
    const { at, s } = this.clips[i], src = C.createBufferSource(), level = C.createGain();
    const t = C.currentTime + Math.max(0.005, inS - (C.outputLatency || C.baseLatency || 0)); // early by the time it takes to come out
    src.buffer = this._heard;
    src.playbackRate.value = 0.97 + 0.06 * this.rand(); // no two quite the same
    level.gain.value = k;
    src.connect(level).connect(this.out);
    src.start(t, at, s);
    if (this._now) this._now.level.gain.setTargetAtTime(0, t, 0.02);
    this._now = { src, level };
    return true;
  }

  /** A cough, inS seconds from now: first, the first of a fit; k, how strong (0 to 1). True if it will be heard. */
  cough({ first, k = 1, inS = 0 }) { this._breath = null; return this._play(first ? 'first' : 'later', k, inS); }

  /** Breath n of a laryngospasm, with the cords letting `air` past (0 to 1). Asked for again and again while it lasts: it follows them. */
  stridor(n, air) {
    const { k, rate } = crow(air);
    if (!(k > 0)) { this.hush(); return; }
    let B = this._breath;
    if (!B || B.n !== n) B = this._breath = { n, on: this._play('stridor', 0, 0), k: 0 };
    if (!B.on || Math.abs(k - B.k) < 0.02) return;
    B.k = k;
    this._now.level.gain.setTargetAtTime(k, this.ctx.currentTime, 0.04);
    this._now.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.1);
  }

  /** The crowing breath that is on dies away: the cords have shut, or are open, or the run stands still. */
  hush() {
    if (this._breath && this._breath.on) this._now.level.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    this._breath = null;
  }
}
