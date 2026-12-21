// Scripted steering along a centreline path, used by the physics reach test and as a demo. It works the scope
// the way a bronchoscopist does: roll so the target lies in the lever's plane, flex the tip toward it, advance
// while the view points down the lumen, back off when the tip is stuck. Produces control frames only.

import { pathTo } from '../anatomy/tree.js';
import { dacos, dasin, datan2, hyp3 } from '../dmath.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => hyp3(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

export class Autopilot {
  constructor(airway, targetBranch, opts = {}) {
    const path = pathTo(airway, targetBranch);
    this.pts = path.points;
    this.chain = path.chain;
    // cumulative arc length of the path
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + len(sub(this.pts[i], this.pts[i - 1])));
    this.total = this.cum[this.cum.length - 1];
    // sharp corners of the path (branch take-offs turning more than 35 degrees): the tip is not aimed round one
    // until it has reached it, as a bronchoscopist advances to the take-off before flexing (a stiff tip flexed early
    // only jams against the near wall)
    this.corners = [];
    for (let i = 1; i < this.pts.length - 1; i++) {
      const a = norm(sub(this.pts[i], this.pts[i - 1])), b = norm(sub(this.pts[i + 1], this.pts[i]));
      const parent = airway.byId[this.chain[i - 1]];
      // only where the parent bronchus leaves little room to flex early (not the trachea or a wide main bronchus)
      if (dot(a, b) < Math.cos(35 * Math.PI / 180) && parent && (parent.r1 ?? parent.r0) < 5.5) this.corners.push(this.cum[i]);
    }
    this.cornerLead = opts.cornerLeadMm ?? null; // null: aim round corners early (no corner rule)
    // stepwise technique: at each take-off turning more than 35 degrees, stop at the take-off, roll the child bronchus
    // into the lever plane, flex toward it while creeping in, then carry on (how the turn into the LUL is taught)
    this.stepwise = !!opts.stepwise;
    this.turnMargin = opts.turnMargin ?? 1.6; // flex up to this multiple of the turn angle
    this.flexRamp = opts.flexRamp ?? 0.006;   // lever per tick while flexing into a take-off
    this.turns = [];
    for (let i = 1; i < this.pts.length - 1; i++) {
      const a = norm(sub(this.pts[i], this.pts[i - 1])), b = norm(sub(this.pts[i + 1], this.pts[i]));
      const parent = airway.byId[this.chain[i - 1]];
      if (dot(a, b) < Math.cos(35 * Math.PI / 180) && parent && (parent.r1 ?? parent.r0) < 5.5) this.turns.push({ s: this.cum[i], dir: b, at: this.pts[i], done: false });
    }
    this._turn = null;
    this.look = opts.lookAheadMm ?? 9;
    this.airway = airway;
    this.commitAt = opts.commitAtMm ?? 9; // 0 = navigate only
    this.gain = opts.leverGain ?? 2.2;
    this.leverStep = opts.leverStep ?? 0.25; // lever change per tick per unit of aim error (a stiff tip answers within a tick)
    this.leverSmooth = opts.leverSmooth ?? 0.3; // fraction of the way to the wanted lever per tick (1 = no smoothing)
    this.rollGain = opts.rollGain ?? 0.35; // fraction of the roll error corrected per tick (twist reaches the tip with a lag)
    this.backoffN = opts.backoffN ?? 0.85; // push at the guide (N) at which to back off and retry
    this.commitFull = opts.commitFull ?? false; // old behaviour: lever to its stop during the final approach
    this.backoff = 0;
    this.stopAtMm = opts.stopAtMm ?? this.total - 2;
    this.rollBias = opts.rollBias ?? 0;
    this.rollFrom = opts.rollFrom ?? 'base-tip'; // frame for roll: base, tip, or base frame with the tip's aim      // rad, added to the roll that puts the target in the lever plane
    this.avoidMm = opts.avoidStepMm ?? 2.5;  // aim this far away from a wrong branch each time the tip falls into it
    this.avoid = new Map();                  // wrong branch id -> times the tip fell into it
  }

  /** Target point, shifted away from side branches the tip has fallen into before. */
  _aim(s) {
    let sAim = s + this.look;
    if (this.cornerLead !== null) for (const c of this.corners) if (s < c - this.cornerLead && sAim > c) { sAim = c + 0.5; break; }
    let target = this.at(sAim);
    if (!this.avoid.size) return target;
    const here = this.at(s), ahead = this.at(s + 4);
    const pd = norm(sub(ahead, here));
    for (const [id, count] of this.avoid) {
      const b = this.airway.byId[id];
      if (len(sub(b.start, here)) > 18) continue;
      const u = sub(b.dir, pd.map((x) => x * dot(b.dir, pd)));
      const ul = len(u);
      if (ul < 1e-3) continue;
      const shift = Math.min(this.avoidMm * count, 8) / ul;
      target = [target[0] - u[0] * shift, target[1] - u[1] * shift, target[2] - u[2] * shift];
    }
    return target;
  }

  /** Stepwise technique at sharp take-offs; returns a control frame while a turn is being made, else null. */
  _stepwise(rod, tip, tf, base, s) {
    let T = this._turn;
    if (!T) {
      T = this.turns.find((t) => !t.done && s > t.s - (this.cornerLead ?? 1.5) - 1.5 && s < t.s + 6);
      if (!T) return null;
      this._turn = T; T.phase = 'roll'; T.t = 0; T.roll = rod.roll; T.lever = 0;
    }
    T.t++;
    const levNow = rod.leverAngle >= 0 ? rod.leverAngle / rod.upMax : rod.leverAngle / rod.downMax;
    const want = T.dir;
    const finish = () => { T.done = true; this._turn = null; return null; };
    if (T.t > 120 * 8) return finish(); // give up on the technique, fall back to steering
    if (T.phase === 'roll') {
      // roll the child's direction into the lever plane, judged from the base of the bending section
      const e = sub(want, base.d3.map((x) => x * dot(want, base.d3)));
      if (len(e) < 0.05) { T.phase = 'flex'; T.sign = 1; }
      else {
        let dr = datan2(-dot(e, base.d1), dot(e, base.d2));
        T.sign = 1;
        if (Math.abs(dr) > 1.92) { dr -= Math.sign(dr) * Math.PI; T.sign = -1; } // flex down instead
        if ((Math.abs(dr) < 0.05 && T.t > 30) || T.t > 240) T.phase = 'flex';
        T.roll += clamp(dr, -0.03, 0.03);
      }
      return { advance: 0, roll: clamp(T.roll, -4, 4), lever: levNow, suction: 0, buttons: 0, done: false };
    }
    // flex toward the child while creeping in; done once the tip points down it
    const c = dot(tf.d3, want);
    const into = dot(sub(tip, T.at), want); // how far the tip is into the child bronchus (mm)
    if (c > Math.cos(20 * Math.PI / 180) || into > 4) return finish();
    // ramp the lever slowly and no further than the turn needs (with margin): a tip flexed hard against the near wall
    // folds back instead of sliding forward into the orifice
    const turn = dacos(clamp(dot(base.d3, want), -1, 1));
    const full = T.sign > 0 ? rod.upMax : rod.downMax;
    const levMax = Math.min(1, (this.turnMargin * turn) / full);
    // once the tip is in the mouth and the push builds, ease the lever back a little rather than flexing harder
    const tight = rod.axialForce > 0.6 * this.backoffN && into > 0;
    T.lever = T.sign * clamp(Math.abs(T.lever) + (tight ? -this.flexRamp : this.flexRamp), 0, levMax);
    const adv = rod.axialForce > this.backoffN || rod.slipping ? 0 : 0.1;
    return { advance: adv, roll: clamp(T.roll, -4, 4), lever: T.lever, suction: 0, buttons: 0, done: false };
  }

  /** Point on the path at arc length s. */
  at(s) {
    s = clamp(s, 0, this.total);
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const t = (s - this.cum[i - 1]) / Math.max(this.cum[i] - this.cum[i - 1], 1e-9);
    const a = this.pts[i - 1], b = this.pts[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  /** Arc length of the path point nearest to p. */
  project(p) {
    let best = 0, bd = Infinity;
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i], ab = sub(b, a);
      const L2 = dot(ab, ab) || 1e-9;
      const t = clamp(dot(sub(p, a), ab) / L2, 0, 1);
      const q = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
      const d = len(sub(p, q));
      if (d < bd) { bd = d; best = this.cum[i - 1] + t * Math.sqrt(L2); }
    }
    return best;
  }

  /**
   * Control frame (advance -1..1, roll target rad, lever -1..1) from the rod state. loc: optional
   * sdf.locate(tip) result, used to back out of a wrong branch.
   */
  frame(rod, loc) {
    const f = this._frame(rod, loc);
    // a thumb does not reverse the lever every tick: the steering above reads the tip it has just moved, and the loop
    // could ring at half the tick rate (the tip whipping across the lumen). Smoothed (0.1.4), it enters the same 16 of
    // 18 segments, most about 0.8 s sooner, with the tip moving at a third of the speed.
    const a = this.leverSmooth;
    if (a < 1) { this._lev = this._lev === undefined ? f.lever : this._lev + (f.lever - this._lev) * a; f.lever = this._lev; }
    return f;
  }

  _frame(rod, loc) {
    const tip = rod.tipPos();
    const tf = rod.tipFrame();
    const base = rod.bendBaseFrame();
    const s = this.project(tip);
    const done = s >= this.stopAtMm;
    // final approach: once the tip is close to the target's mouth, commit like a bronchoscopist does: hold the
    // roll, flex fully toward the mouth and creep in; if that fails, back out a little, adjust the roll, retry
    const goal = this.airway.byId[this.chain[this.chain.length - 1]];
    const toMouth = sub(goal.orifice, tip);
    if (this.commitAt > 0 && !this._commit && len(toMouth) < this.commitAt) {
      const up = dot(toMouth, tf.d2);
      this._commit = { roll: rod.roll + this.rollBias, lever: up >= 0 ? 1 : -1, t: 0, tries: 0, back: 0 };
    }
    if (this._commit) {
      const c = this._commit;
      c.t++;
      // flex only as far as needed to point at a spot 6 mm inside the mouth (a stiff tip flexed fully jams)
      const inside = [goal.orifice[0] + goal.dir[0] * 6, goal.orifice[1] + goal.dir[1] * 6, goal.orifice[2] + goal.dir[2] * 6];
      const wantC = norm(sub(inside, tip));
      const errC = dasin(clamp(dot(wantC, tf.d2), -1, 1));
      const levNow = rod.leverAngle >= 0 ? rod.leverAngle / rod.upMax : rod.leverAngle / rod.downMax;
      c.lever = this.commitFull ? c.lever : clamp(levNow + clamp(errC * this.leverStep, -0.06, 0.06), -1, 1);
      if (!this.commitFull && c.back === 0) {
        // keep the spot inside the mouth in the lever plane (slowly; flip to a down-flex past 100 degrees)
        const e = sub(wantC, tf.d3.map((x) => x * dot(wantC, tf.d3)));
        if (len(e) > 0.06) {
          let dr = datan2(-dot(e, tf.d1), dot(e, tf.d2));
          if (Math.abs(dr) > 1.75) dr -= Math.sign(dr) * Math.PI;
          c.roll += clamp(dr, -0.02, 0.02);
        }
      }
      const aimErr = dacos(clamp(dot(wantC, tf.d3), -1, 1));
      let adv = this.commitFull ? 0.2 : aimErr < 0.6 ? 0.2 : 0.1;
      if (c.back > 0) { c.back--; adv = -0.5; }
      else if (rod.axialForce > 0.8 || rod.slipping) adv = 0;
      if (c.t > 600) { // 5 s without entering
        c.tries++; c.t = 0; c.back = 60;
        c.roll += (c.tries % 2 ? 1 : -1) * 0.26 * Math.ceil(c.tries / 2);
        if (c.tries > 6) this._commit = null;
      }
      if (len(toMouth) > 25) this._commit = null;
      return { advance: adv, roll: clamp(c.roll, -4, 4), lever: c.lever, suction: 0, buttons: 0, done: false };
    }
    if (this.stepwise) {
      const out = this._stepwise(rod, tip, tf, base, s);
      if (out) return out;
    }
    const target = this._aim(s);
    // roll: put the target into the lever's bending plane, judged from the base of the bending section
    // judged from the tip when the tip is nearly straight on the target's side, else from the base of the bend
    const wantB = norm(sub(target, base.pos));
    const wantTip = norm(sub(target, tip));
    const F = this.rollFrom === 'tip' ? tf : base, wv = this.rollFrom === 'base' ? wantB : wantTip;
    const e = sub(wv, F.d3.map((x) => x * dot(wv, F.d3)));
    const eu = dot(e, F.d2), er = -dot(e, F.d1);
    let dRoll = len(e) > 0.04 ? datan2(er, eu) : 0; // clockwise (seen from behind) from base-up to the target
    let dir = this._dir || 1;
    const flipAt = Math.PI / 2 + (dir === 1 ? 0.35 : -0.35);
    if (Math.abs(dRoll) > flipAt) dir = -1; else if (Math.abs(dRoll) < Math.PI - flipAt) dir = 1;
    if (dir === -1) dRoll -= Math.sign(dRoll) * Math.PI;
    this._dir = dir;
    const roll = clamp(rod.roll + clamp(dRoll * this.rollGain, -0.6, 0.6), -4, 4);
    // lever: steer the tip itself onto the target (integrating), in the up-down plane
    const wantT = norm(sub(target, tip));
    const errUp = dasin(clamp(dot(wantT, tf.d2), -1, 1));
    const leverNow = rod.leverAngle >= 0 ? rod.leverAngle / rod.upMax : rod.leverAngle / rod.downMax;
    const lever = clamp(leverNow + clamp(errUp * this.leverStep, -0.06, 0.06), -1, 1);
    // advance while the tip points along the path; back off when stuck or in the wrong branch
    const tipErr = dacos(clamp(dot(wantT, tf.d3), -1, 1));
    const wrong = loc && !this.chain.includes(loc.branch.id) && !this.chain.some((id) => loc.branch.parent === id && loc.t < 0.15);
    let advance = 0;
    if (this.backoff > 0) { this.backoff--; advance = -0.5; }
    else if (rod.axialForce > this.backoffN || rod.slipping) { this.backoff = 30; advance = -0.5; }
    else if (wrong) {
      this.backoff = 20; advance = -0.5;
      if (!this._wasWrong) this.avoid.set(loc.branch.id, (this.avoid.get(loc.branch.id) || 0) + 1);
    }
    else if (!done && Math.abs(dRoll) < 0.35) {
      // with the lever at its stop and the tip still short of the turn, ease forward to hook into the orifice
      const saturated = Math.abs(lever) > 0.97;
      advance = tipErr > 0.55 ? (saturated ? 0.12 : 0) : clamp(1 - tipErr / 0.55, 0.1, 1);
    }
    this._wasWrong = !!wrong;
    this.dbg = { dRoll, tipErr, errUp, lever, s };
    // no progress for 2 s: back out 6 mm and try again
    this._prog = this._prog || { s: s, t: 0 };
    this._prog.t++;
    if (s > this._prog.s + 1) this._prog = { s, t: 0 };
    if (this._prog.t > 240 && !done) { this.backoff = 72; this._prog = { s, t: 0 }; }
    return { advance, roll, lever, suction: 0, buttons: 0, done };
  }
}
