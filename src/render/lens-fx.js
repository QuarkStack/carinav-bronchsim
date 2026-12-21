// Water and mucus on the lens (feedback 22/12/2026): drops and smears on the objective, out of focus as on a
// real bronchoscope, drawn by the endoscope view's post pass. When the lens touches the wall (the red-out rises)
// and then lifts off, it carries some of the wall's film away: a few drops, more and larger in the wet upper
// airway, and after a long, deep press a milky smear over part of the view. Drops thin out and shrink over a few
// seconds as the film drains; the smear clears faster. Spray (step 1c) and secretions (part 2) will add their
// own. Visual only: nothing here touches the drill, its scoring or a replay's state hash. A seeded generator,
// reset with the run's seed, makes the same run (or its replay) leave the same drops.

export const LENS_MAX_DROPS = 12;

export class LensFX {
  constructor(seed = 1) { this.reset(seed); }

  reset(seed = 1) {
    this.drops = []; // { x, y, r, a, life }: centre and radius in lens-circle units (radius 1, y up), opacity 0..1
    this.smear = 0; // 0..1
    this.smearDir = [1, 0];
    this._s = (seed >>> 0) || 1;
    this._peak = 0; // deepest red-out while the lens is on the wall
    this._held = 0; // seconds with the red-out above 0.85
  }

  _rand() {
    // mulberry32
    let t = (this._s = (this._s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * red: the red-out level (0 clear, 1 lens on the mucosa). wet: how much fluid the wall carries where the tip
   * is (1 in the upper airway, about 0.5 in the bronchial tree).
   */
  update(dt, red, wet = 0.5) {
    dt = Math.max(0, Math.min(0.25, dt || 0));
    if (red > 0.35) {
      this._peak = Math.max(this._peak, red);
      this._held = red > 0.85 ? this._held + dt : this._held;
    } else if (red < 0.2 && this._peak > 0) {
      this.splash(Math.min(1, this._peak * wet * (1 + Math.min(1, this._held))), this._held > 0.6 && wet > 0.7);
      this._peak = 0; this._held = 0;
    }
    for (const d of this.drops) {
      d.a -= dt / d.life;
      d.r *= 1 - 0.03 * dt;
    }
    this.drops = this.drops.filter((d) => d.a > 0.01);
    this.smear = Math.max(0, this.smear - dt / 3.5);
  }

  /** Leave drops on the lens: k 0..1 sets how many and how large; smear adds a milky film over one side. */
  splash(k, smear = false) {
    k = Math.max(0, Math.min(1, k));
    if (k < 0.05) return;
    const n = Math.round(1 + k * 6 * (0.6 + 0.4 * this._rand()));
    for (let i = 0; i < n; i++) {
      const ang = this._rand() * 2 * Math.PI, rad = 0.85 * Math.sqrt(this._rand());
      const sz = this._rand();
      this.drops.push({
        x: rad * Math.cos(ang), y: rad * Math.sin(ang),
        r: 0.06 + (0.1 + 0.14 * k) * sz * sz,
        a: 0.55 + 0.45 * this._rand(),
        life: 4 + 8 * this._rand(),
      });
    }
    while (this.drops.length > LENS_MAX_DROPS) this.drops.shift();
    if (smear) {
      const ang = this._rand() * 2 * Math.PI;
      this.smear = Math.min(1, this.smear + 0.5 + 0.5 * k);
      this.smearDir = [Math.cos(ang), Math.sin(ang)];
    }
  }

  /** Clear the lens at once (a new run). */
  clear() { this.drops = []; this.smear = 0; this._peak = 0; this._held = 0; }
}
