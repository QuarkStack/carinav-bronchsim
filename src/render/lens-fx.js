// Water and mucus on the lens (feedback 22/12/2026): drops and smears on the objective, out of focus as on a
// real bronchoscope, drawn by the endoscope view's post pass. When the lens touches the wall (the red-out rises)
// and then lifts off, it carries some of the wall's film away: a few drops, more and larger in the wet upper
// airway, and after a long, deep press there a milky smear over part of the view. Left alone they stay for the
// better part of a minute, so they are worth clearing.
//
// The gentle mucosal wipe clears them: with the lens resting on the wall (the view pink to red), sliding it across
// the mucosa for a second or two, a few millimetres, rubs drops and smear off, and a lens that was wiped comes away
// clean. Pressed flat onto the wall it does not wipe: the mucosa blanches under it (the view pales from the middle),
// and held there it smears the lens. How hard it presses is read from the gap between lens and wall, not from the
// tip force: the walls are rigid here, so the force jumps as soon as the lever bends the tip into one.
// Saline and suction will join it. Visual only: nothing here touches the drill, its scoring or a replay's state
// hash. A seeded generator, reset with the run's seed, makes the same run (or its replay) leave the same drops.

import { makeRng } from '../rng.js';
import { clamp, smoothstep } from '../math.js';

export const LENS_MAX_DROPS = 24;
const TOUCH_RED = 0.5;       // red-out from which the lens counts as lying on the wall
const PRESS_MM = [0.25, 0.6]; // gap between lens and wall (mm): under the first it is pressed flat, over the second it rests
const WIPE_MM = 2;           // sliding this far takes off about two thirds of what is on the lens
const WIPED_MM = 3;          // slid at least this far before lifting off: the lens comes away clean

export class LensFX {
  constructor(seed = 1) { this.reset(seed); }

  reset(seed = 1) {
    this.clear();
    this._rand = makeRng((seed >>> 0) || 1);
  }

  /** Clear the lens at once (a new run). */
  clear() {
    this.drops = []; // { x, y, r, a, age, life, full }: centre and radius in lens-circle units (radius 1, y up), opacity 0..1
    this.smear = 0;  // 0..1
    this.smearDir = [1, 0];
    this.blanch = 0; // 0..1: how hard the lens presses the mucosa pale
    this.slid = [0, 0]; // how far the lens has slid over the wall (mm, right and up in the view), for the glide
    this._peak = 0;  // deepest red-out while the lens is on the wall
    this._held = 0;  // seconds with the red-out above 0.85
    this._wiped = 0; // mm slid gently on the wall since the lens touched it
    this._pressed = 0; // seconds pressed flat
    this._last = null;
  }

  /**
   * One frame. red: the red-out level (0 clear, 1 lens on the mucosa). wet: how much fluid the wall carries where
   * the tip is (1 in the upper airway, about 0.3 in the bronchial tree). lens: { pos, fwd, up } in mm, to follow how
   * it slides over the wall. gap: the free distance ahead of the lens (mm).
   */
  update(dt, { red = 0, wet = 0.3, lens = null, gap = 1 } = {}) {
    dt = clamp(dt || 0, 0, 0.25);
    const move = this._move(lens);
    const touching = red > TOUCH_RED;
    const press = touching ? 1 - smoothstep(PRESS_MM[0], PRESS_MM[1], gap) : 0;
    this.blanch += (press - this.blanch) * Math.min(1, dt / 0.12);
    if (touching) {
      this.slid[0] += move[0]; this.slid[1] += move[1];
      const mm = (1 - press) * Math.hypot(move[0], move[1]), left = Math.exp(-mm / WIPE_MM);
      this._wiped += mm;
      for (const d of this.drops) d.full *= left;
      this.smear *= left;
      this._pressed = press > 0.5 ? this._pressed + dt : 0;
      if (this._pressed > 0.5) {
        if (this.smear === 0) this._smearFrom();
        this.smear = Math.min(1, this.smear + 0.5 * dt);
      }
    } else this._pressed = 0;
    if (red > 0.35) {
      this._peak = Math.max(this._peak, red);
      this._held = red > 0.85 ? this._held + dt : this._held;
    } else if (red < 0.2 && this._peak > 0) {
      // lifted off: a wiped lens takes nothing with it, or a trace where the wall is awash
      const wiped = this._wiped >= WIPED_MM;
      const k = Math.min(1, this._peak * wet * (1 + Math.min(1, this._held)));
      if (!wiped) this.splash(k, this._held > 0.6 && wet > 0.7);
      else if (wet > 0.7) this.splash(0.12);
      this._peak = 0; this._held = 0; this._wiped = 0;
    }
    for (const d of this.drops) {
      d.age += dt;
      d.r *= 1 - 0.006 * dt;
      d.a = d.full * (1 - smoothstep(0.55, 1, d.age / d.life)); // stays, then thins out
    }
    this.drops = this.drops.filter((d) => d.a > 0.03);
    this.smear = Math.max(0, this.smear - dt / 18);
    if (this.smear < 0.02 && this._pressed === 0) this.smear = 0;
  }

  /** How far the lens moved across its own face since the last frame (mm, right and up); 0 after a jump. */
  _move(lens) {
    if (!lens) return [0, 0];
    const p = lens.pos, f = lens.fwd, u = lens.up, q = this._last;
    this._last = [p[0], p[1], p[2]];
    if (!q) return [0, 0];
    const d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    if (Math.hypot(d[0], d[1], d[2]) > 5) return [0, 0];
    const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    return [d[0] * r[0] + d[1] * r[1] + d[2] * r[2], d[0] * u[0] + d[1] * u[1] + d[2] * u[2]];
  }

  _smearFrom() {
    const ang = this._rand() * 2 * Math.PI;
    this.smearDir = [Math.cos(ang), Math.sin(ang)];
  }

  /** A cough: k 0..1 of up to about 14 drops flung at the lens, most of them small, a few large. */
  spatter(k) {
    const n = Math.round(clamp(k, 0, 1) * (11 + 5 * this._rand()));
    for (let i = 0; i < n; i++) {
      const ang = this._rand() * 2 * Math.PI, rad = 0.92 * Math.sqrt(this._rand()), sz = this._rand(), full = 0.5 + 0.5 * this._rand();
      this.drops.push({ x: rad * Math.cos(ang), y: rad * Math.sin(ang), r: 0.028 + 0.05 * sz + 0.13 * sz * sz * sz * sz, a: full, full, age: 0, life: 25 + 35 * this._rand() });
    }
    while (this.drops.length > LENS_MAX_DROPS) this.drops.shift();
  }

  /** Leave drops on the lens: k 0..1 sets how many and how large; smear adds a milky film over one side. */
  splash(k, smear = false) {
    k = clamp(k, 0, 1);
    if (k < 0.05) return;
    const n = Math.round(1 + k * 6 * (0.6 + 0.4 * this._rand()));
    for (let i = 0; i < n; i++) {
      const ang = this._rand() * 2 * Math.PI, rad = 0.85 * Math.sqrt(this._rand());
      const sz = this._rand(), full = 0.55 + 0.45 * this._rand();
      this.drops.push({
        x: rad * Math.cos(ang), y: rad * Math.sin(ang), r: 0.06 + (0.1 + 0.14 * k) * sz * sz,
        a: full, full, age: 0, life: 30 + 35 * this._rand(),
      });
    }
    while (this.drops.length > LENS_MAX_DROPS) this.drops.shift();
    if (smear) { this._smearFrom(); this.smear = Math.min(1, this.smear + 0.5 + 0.5 * k); }
  }
}
