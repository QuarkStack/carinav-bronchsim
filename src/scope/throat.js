// A relaxed throat (milestone 4 step 1c, 24/12/2026): in a sedated patient on their back the base of the tongue and the
// epiglottis fall back towards the back wall of the throat, further with each breath in, and a jaw thrust lifts them off it. A
// choice on the start screen, off unless it is asked for. How far back they are is one number, upper.fall (mm), which the
// field, the drawn surface and the landmarks all go by (upper.js), so what is seen is what is felt.
//
// How far: magnetic resonance pictures of nine adults on their back (Kuna 2008, PMC2614140) give the depth of the throat
// from front to back behind the tip of the epiglottis as 11.6 mm awake, 5.4 with propofol and 9.3 with the jaw then moved
// fully forward. The model's throat is deeper there (18 mm, so that a scope passes), so it is the shares that are kept: 47%
// and 80% of the depth awake. In two of the nine it shut altogether; here a breath in all but shuts it.
//
// The tissue is soft and light: it slows as it comes down on the scope, rests on it with no more than a set force, and gives
// way when the scope presses harder than that. Stepped once a tick by the patient (patient.js), before the scope moves; only
// + - * / and sqrt.

/** The numbers behind it, and where each comes from (estimate: set by eye, to be tuned). */
export const THROAT = {
  relaxed: { value: 9.5, basis: 'measured', note: 'mm it has fallen back at the end of a breath out: leaves 47% of the depth awake (Kuna 2008)' },
  breath: { value: 7.5, basis: 'estimate', note: 'and further with a breath in, which draws it back: it leaves 2 to 3 mm behind the tip of the epiglottis' },
  jaw: { value: 3.4, basis: 'measured', note: 'with a jaw thrust: leaves 80% of the depth awake (Kuna 2008, full jaw advancement)' },
  jawBreath: { value: 1, basis: 'estimate', note: 'and further with a breath in' },
  fallsS: { value: 0.35, basis: 'estimate', note: 'how quickly it follows: falling back' },
  liftsS: { value: 0.22, basis: 'estimate', note: 'and lifting' },
  fastest: { value: 30, basis: 'estimate', note: 'mm/s, at most' },
  rests: { value: 0.3, basis: 'estimate', note: 'the most it presses on the scope with (N, all of it together); harder than that, the scope lifts it' },
  yields: { value: 60, basis: 'estimate', note: 'by this many mm/s for each N more' },
  slows: { value: [4, 20], basis: 'estimate', note: 'mm/s it comes down at as it touches the scope, and more for each mm it still has to go' },
};
const WALL = 0.75; // N for each mm of depth and mm of scope, as the wall presses back (data/scopes.json, wall_stiffness_N_per_mm2)
const EVERY = 3;   // mm: a part of the scope longer than this between two of its points is looked at half-way too
const v = (o) => o.value;

export class RelaxedThroat {
  constructor(upper) { this.upper = upper; this._g = [0, 0, 0]; upper.fall = v(THROAT.relaxed); }

  /** One tick. in_: how far through a breath in (0..1); jaw: a jaw thrust is held; rod: the scope as the last tick left it. */
  step(dt, rod, in_, jaw) {
    const U = this.upper, was = U.fall, most = v(THROAT.fastest), { press, down } = this._meets(rod), over = press - v(THROAT.rests);
    const want = jaw ? v(THROAT.jaw) + v(THROAT.jawBreath) * in_ : v(THROAT.relaxed) + v(THROAT.breath) * in_;
    let speed = (want - was) / v(want > was ? THROAT.fallsS : THROAT.liftsS);
    if (speed > 0) speed = Math.min(speed, down) * Math.max(0, -over / v(THROAT.rests));
    if (over > 0) speed = Math.min(speed, -v(THROAT.yields) * over);
    U.fall = Math.max(0, was + Math.max(-most, Math.min(most, speed)) * dt);
  }

  /**
   * How the scope and the front of the throat meet: how hard they press on each other from front to back (N), and how fast
   * the throat may come down (mm/s). Each point of the scope counts as far as the throat there moves with the rest (sag).
   */
  _meets(rod) {
    const U = this.upper, x = rod.x, g = this._g, p = [0, 0, 0], q = [0, 0, 0], out = { press: 0, down: Infinity }, [touching, each] = v(THROAT.slows);
    const at = (c, r, mm) => {
      const share = U.sag(U.height(c));
      if (share === 0) return;
      const off = -U.fallenPhi(c, U.fall, g) - r, front = -U.back(g);
      if (front < 0.2) return; // (the back wall, or a side one)
      out.down = Math.min(out.down, (touching + each * Math.max(0, off)) / share);
      if (off < 0) out.press += WALL * mm * front * share * -off;
    };
    for (let i = rod.n - 1; i >= 0; i--) {
      if (!rod.dynamic[i]) continue;
      for (let k = 0; k < 3; k++) p[k] = x[3 * i + k];
      const mm = i > 0 ? rod.s[i - 1] - rod.s[i] : 0, half = mm >= EVERY;
      at(p, rod.radius[i], half ? mm / 2 : mm);
      if (half) { for (let k = 0; k < 3; k++) q[k] = 0.5 * (p[k] + x[3 * i - 3 + k]); at(q, rod.radius[i], mm / 2); }
    }
    return out;
  }
}
