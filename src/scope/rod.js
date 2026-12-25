// The flexible scope as an XPBD Cosserat rod (Kugelstadt and Schomer 2016, orientation-based rods, in the
// compliance form of Macklin, Muller and Chentanez 2016). Fixed topology: about 88 nodes, 2 mm apart over the
// distal 50 mm, 5 mm to 300 mm and 25 mm beyond. Nodes outside the patient are held on the entry guide line,
// so nothing is spawned as the scope advances. Contact with the airway wall: a compliant zone in front of a
// hard limit. Units: mm, g, s. Deterministic: fixed step, fixed order, no randomness.
//
// The solve and the wall contact live in rod-solve.js and rod-contact.js as methods mixed into ScopeRod.prototype at the
// end of this file.

import { qMul, qConj, qAxisAngle, qRotate, qFromFrame, norm, cross, dot, sub, DEG, clamp } from '../math.js';
import { dsin, dcos, datan2, dexp, hyp3, hyp4 } from '../dmath.js';
import { N_PER_NEWTON } from './rod-units.js';
import { solveMethods } from './rod-solve.js';
import { contactMethods } from './rod-contact.js';
import { heaveAt } from '../anatomy/heave.js';

// Spring-back damping (release_damping_s): the solve and its other constants are in rod-solve.js.
// The damping gives way while the lever moves fast (half of it at this cable rate, deg/s), so a tip pressed on a wall
// answers a quick thumb as before; slow lever moves keep it (the releases in the recorded runs came at about 100 deg/s).
const RELEASE_LEVER_DEG_S = 300;
// after a quick lever move it comes back over about this long (s), by which time the tip has settled as before
const RELEASE_RECOVER_S = 0.15;

export function scopeNodeArcs(workingLength = 600, fineTo = 300) {
  // fineTo: where the 5 mm spacing ends (300 mm; further for the mouth start, so the shaft follows the bend
  // behind the tongue)
  const s = [];
  for (let x = 0; x < 50; x += 2) s.push(x);
  for (let x = 50; x < fineTo; x += 5) s.push(x);
  for (let x = fineTo; x <= workingLength; x += 25) s.push(x);
  return s.reverse(); // index 0 = handle end, last = tip
}

const val = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);

export class ScopeRod {
  /**
   * @param airway  built airway (tree.js)
   * @param sdf     AirwaySDF
   * @param preset  scope preset from scopes.json
   * @param handling, physics  sections of scopes.json
   * @param opts    { approach: 'head' | 'front', entry?: { point, dir, up }, fineToMm?, insertionMax?, startInsertion? }
   *                 entry, the guide line for the mouth start (upper.js): through the bite block along the mouth,
   *                 up = the head-end view's 12 o'clock there; the others override handling for that start
   */
  constructor(airway, sdf, preset, handling, physics, opts = {}) {
    this.airway = airway; this.sdf = sdf; this.preset = preset;
    this.H = handling; this.P = physics;
    this.approach = opts.approach || 'head';
    this.odIns = val(preset.insertion_od_mm); this.odTip = val(preset.distal_od_mm);
    this.rigidTip = val(preset.rigid_tip_mm) ?? 9; this.bendLen = val(preset.bending_section_mm) ?? 30;
    this.upMax = val(preset.angulation_up_deg) * DEG; this.downMax = val(preset.angulation_down_deg) * DEG;
    this.workLen = val(preset.working_length_mm) ?? 600;
    this.substeps = physics.substeps ?? 16;
    this.stepHz = physics.step_hz ?? 120;
    this.dt = 1 / this.stepHz / this.substeps;
    this.gravity = physics.gravity_mm_s2 ?? [0, 9810, 0];

    // guide (entry) frame
    let upWorld;
    if (opts.entry) {
      this.gd = norm(opts.entry.dir);
      this.entry = opts.entry.point.slice();
      upWorld = this.approach === 'front' ? opts.entry.up.map((c) => -c) : opts.entry.up.slice();
    } else {
      const tr = airway.byId[airway.root];
      this.gd = norm(tr.dir); // into the patient
      const above = val(handling.entry_above_carina_mm) ?? 75;
      this.entry = [-this.gd[0] * above, -this.gd[1] * above, -this.gd[2] * above];
      upWorld = this.approach === 'front' ? [0, 1, 0] : [0, -1, 0]; // anterior up for the head-end view
    }
    let d2 = sub(upWorld, this.gd.map((x) => x * dot(upWorld, this.gd)));
    d2 = norm(d2);
    const d1 = cross(d2, this.gd);
    this.qBase = qFromFrame(d1, d2, this.gd);

    // nodes
    const s = scopeNodeArcs(this.workLen, opts.fineToMm ?? 300);
    const n = (this.n = s.length);
    this.s = Float64Array.from(s);
    this.x = new Float64Array(n * 3); this.xPrev = new Float64Array(n * 3); this.v = new Float64Array(n * 3);
    this.w = new Float64Array(n); this.mass = new Float64Array(n); this.radius = new Float64Array(n);
    this.dynamic = new Uint8Array(n); this.contact = new Float64Array(n); // contact force per node (N), this tick
    const rho = physics.line_density_g_per_mm ?? 0.05;
    for (let i = 0; i < n; i++) {
      const lPrev = i > 0 ? s[i - 1] - s[i] : 0, lNext = i < n - 1 ? s[i] - s[i + 1] : 0;
      this.mass[i] = rho * 0.5 * (lPrev + lNext);
      this.radius[i] = (s[i] <= this.rigidTip ? this.odTip : this.odIns) / 2;
    }
    // segments
    const m = (this.m = n - 1);
    this.restLen = new Float64Array(m); this.q = new Float64Array(m * 4); this.qPrev = new Float64Array(m * 4);
    this.omega = new Float64Array(m * 3); this.wq = new Float64Array(m); this.segDynamic = new Uint8Array(m);
    this.segKind = new Uint8Array(m); // 0 tube, 1 bending, 2 rigid
    this.Iz = new Float64Array(m);
    for (let j = 0; j < m; j++) {
      const l = s[j] - s[j + 1];
      this.restLen[j] = l;
      const mid = (s[j] + s[j + 1]) / 2;
      this.segKind[j] = mid < this.rigidTip ? 2 : mid < this.rigidTip + this.bendLen ? 1 : 0;
      const r = this.radius[j + 1];
      const I = rho * l * (0.5 * r * r + l * l / 12);
      this.wq[j] = 1 / I;
      this.Iz[j] = rho * l * 0.5 * r * r;
    }
    // bend-twist pairs (segment j, j+1 share node j+1)
    this.pairLen = new Float64Array(m - 1); this.pairKind = new Uint8Array(m - 1);
    this.alphaBT = new Float64Array((m - 1) * 3); this.rest = new Float64Array((m - 1) * 4);
    this._dRef = new Float64Array(m - 1); // change this substep of where a free tip's bend would be (rest x part)
    for (let k = 0; k < m - 1; k++) {
      this.pairLen[k] = 0.5 * (this.restLen[k] + this.restLen[k + 1]);
      const sNode = s[k + 1];
      this.pairKind[k] = sNode < this.rigidTip ? 2 : sNode < this.rigidTip + this.bendLen ? 1 : 0;
      this.rest.set([1, 0, 0, 0], k * 4);
    }
    this.alphaStretch = physics.stretch_compliance ?? 1e-9;
    this.kNode = new Float64Array(n); // wall stiffness per node (g / s^2), from a stiffness per mm of scope in contact
    this.kMid = new Float64Array(m);  // the same for the midpoint of each long segment
    // small airways (segmental and beyond, no cartilage rings) give more before the hard limit than large ones
    this._small = new Uint8Array(sdf.n);
    this.setTuning(physics);

    // drive state
    this.insertion = opts.startInsertion ?? val(handling.start_insertion_mm) ?? 10;
    this.insertionMax = opts.insertionMax ?? val(handling.insertion_max_mm) ?? 300;
    this.roll = 0;           // handle roll (rad) from the approach's neutral
    this.rollHard = (val(handling.handle_roll_hard_limit_deg) ?? 240) * DEG;
    this.rollRate = (val(handling.hand_roll_rate_max_deg_s) ?? 540) * DEG;
    this.leverAngle = 0;     // current tip angulation command (rad), up positive
    this.leverRef = 0;       // the lever as a free tip follows it, through the shape damping's lag (rad)
    this.leverRate = (this.upMax + this.downMax) / (val(handling.lever_full_sweep_s) ?? 0.5);
    this.axialForce = 0;     // N, compressive positive, at the entry
    this.slipping = false;
    this.stats = { hardHits: 0, nanResets: 0 };
    // read-outs per tick: tipForce = largest contact force on the distal 10 mm (N); tipFrontal = its component
    // along the shaft, i.e. the wall ahead of the tip pushing back (a wedge in a narrow bronchus is mostly radial)
    this.tipForce = 0; this.tipFrontal = 0; this.maxForce = 0; this.hardThisTick = 0; this.tipHardThisTick = 0; this._axialSub = 0;
    this.blockedNodes = 0;
    this._g = [0, 0, 0];
    this._touch = new Float64Array(n);
    this._distalF = 0; // largest wall force on the rigid tip and bending section in the last contact pass (N)
    this._releaseOn = 1; // share of the spring-back damping in use this tick
    // scratch for the exact length projection (tridiagonal solve along the chain)
    this._lam = new Float64Array(m); this._cp = new Float64Array(m); this._dp = new Float64Array(m);
    this._nx = new Float64Array(m * 3); this._len = new Float64Array(m);
    // scratch for the direct (block tridiagonal) solve of the whole chain
    this._R = new Float64Array(m * 9); this._G = new Float64Array(m * 9); this._d3 = new Float64Array(m * 3);
    this._D = new Float64Array(m * 36); this._U = new Float64Array(m * 36); this._Inv = new Float64Array(m * 36);
    this._Y = new Float64Array(m * 6); this._DL = new Float64Array(m * 6);
    this._M6 = new Float64Array(36); this._T6 = new Float64Array(36); this._rot = new Float64Array(m * 3);
    // per-node inverse mass matrix for the rod solve: a node pressed on the wall is stiff along the wall normal
    this._Wm = new Float64Array(n * 9); this._Sc = new Float64Array(n * 9); this._hasS = new Uint8Array(n);
    this._cn = new Float64Array(n * 3); this._cf = new Float64Array(n); // contact normal and total normal force (N)
    // friction inside the solve: each touching node is tied to an anchor on the wall by a tangential spring; the
    // anchor is dragged along once the spring pulls harder than static friction (an elastic-plastic, "bristle" model)
    this._anc = new Float64Array(n * 3); this._hasAnc = new Uint8Array(n); this._kt = new Float64Array(n);
    this._cp3 = [0, 0, 0]; this._cg3 = [0, 0, 0]; this._hg3 = [0, 0, 0]; this._hp3 = [0, 0, 0];
    this._hd4 = [0, 0, 0, 0]; this._lastPhi = 0; // surface sampling and hard-limit scratch
    this._xSeen = new Float64Array(n * 3); this._qSeen = new Float64Array(m * 4); this._seen = new Float64Array(n); this._seenEnd = new Float64Array(n); // see _wellClear
    this.frictionNow = 0; // N, total friction carried by the anchors this substep (debug)
    this.slipHold = false;
    // breathing and the heartbeat (heave.js): null, or where the lung is in them. x is kept where the scope lies in the lung; the
    // rod itself is solved in the room, and only the wall is met in the lung. How far each node's lung has moved, before
    // this tick, after it, and now
    this.heave = null;
    this._hWas = new Float64Array(n * 3); this._hTo = new Float64Array(n * 3); this._hNow = new Float64Array(n * 3); this._xWas = new Float64Array(n * 3);
    this._pushF = 0; this._pushAlpha = 1 - dexp(-this.dt / 0.01); // 10 ms filter on the push at the guide
    this.wallResist = 0; this.guideForce = 0;
    this.reset();
  }

  /**
   * Physics values that can change while the sim runs (debug panel sliders). Takes the physics section of
   * scopes.json, or any subset of it; missing keys keep their current value.
   */
  setTuning(t = {}) {
    const P = (this.P = { ...this.P, ...t });
    const s = this.s, n = this.n, m = this.m;
    const kLine = (P.wall_stiffness_N_per_mm2 ?? 0.75) * N_PER_NEWTON; // per mm of depth, per mm of scope
    for (let i = 0; i < n; i++) {
      const lPrev = i > 0 ? s[i - 1] - s[i] : 0, lNext = i < n - 1 ? s[i] - s[i + 1] : 0;
      this.kNode[i] = kLine * Math.max(0.5 * (lPrev + lNext), 1);
    }
    for (let j = 0; j < m; j++) this.kMid[j] = kLine * 0.5 * this.restLen[j];
    this.cStart = P.contact_start_mm ?? 0;
    this.cHardLarge = P.contact_hard_limit_mm ?? -0.5;
    this.cHardSmall = P.contact_hard_limit_small_mm ?? -0.75;
    const smallR = P.small_airway_radius_mm ?? 3.0;
    for (let i = 0; i < this.sdf.n; i++) this._small[i] = this.sdf.r0[i] < smallR ? 1 : 0;
    this.muS = P.friction_static ?? 0.15; this.muK = P.friction_kinetic ?? 0.12;
    this.stickMm = Math.max(P.friction_stick_mm ?? 0.1, 1e-3); // tangential give of the mucosa before the scope slides
    this.wallWeightMul = P.wall_solve_stiffness_mul ?? 2; // cap on the wall stiffness seen by the rod solve
    this.stiffenAt = P.contact_stiffen_fraction ?? 0.6;       // fraction of the way to the hard limit where the wall firms up
    this.hardMul = P.contact_firm_stiffness_mul ?? 30;          // how much stiffer the wall is past that point
    this.twistFriction = P.twist_friction ?? 0.15;
    this.wallVisc = (P.wall_viscous_N_s_per_mm ?? 0) * N_PER_NEWTON; // g/s per touching node
    this.linDamp = P.linear_damping_per_s ?? 4; this.angDamp = P.angular_damping_per_s ?? 8;
    this.slipForce = (P.slip_force_N ?? 1.0) * N_PER_NEWTON;
    this.alignFrames = P.align_frames_after_contact ?? true;
    this.bendDampTau = P.bending_damping_s ?? 0.02;
    this.releaseTau = P.release_damping_s ?? 0; // extra damping of a bend opening or closing (spring-back), see _directSolve
    // A cap on the moment the angulation cable can hold (the real lever gives way when it meets resistance) was
    // tried here and taken out again: clamping a bending row's multiplier inside the coupled block solve leaves the
    // other rows inconsistent, and the tip jammed harder instead of giving way (13 to 29 N instead of 4.5 N). It
    // needs an active-set pass over the solve, which is an M2 job.
    // bending and twist compliance per joint
    this.eiSlack = P.bending_section_EI_Nmm2 ?? 400;       // bending section with the lever at neutral
    this.eiTaut = P.bending_section_EI_taut_Nmm2 ?? this.eiSlack; // at full lever: the pulled cable stiffens it
    // The bending section bends in one plane only (up and down): its vertebrae are hinged on pins, so sideways it is
    // far stiffer than in its bending plane. With one stiffness for both, a wall push bowed it 20 to 40 degrees
    // sideways with the lever at its stop, which showed as a crooked tip (forces round, 17/12/2026).
    this.eiLateral = this.eiTaut * (P.bending_section_lateral_EI_mul ?? 1);
    const EI = { 0: P.insertion_tube_EI_Nmm2 ?? 1500, 1: this.eiSlack, 2: P.rigid_tip_EI_Nmm2 ?? 2e5 };
    this.GJ = P.torsion_GJ_Nmm2 ?? 1200;
    for (let k = 0; k < m - 1; k++) {
      const kind = this.pairKind[k], l = this.pairLen[k];
      const eb = EI[kind] * N_PER_NEWTON, gj = (kind === 2 ? EI[2] : this.GJ) * N_PER_NEWTON;
      const es = kind === 1 ? this.eiLateral * N_PER_NEWTON : eb;
      this.alphaBT[k * 3] = l / (4 * eb); this.alphaBT[k * 3 + 1] = l / (4 * es); this.alphaBT[k * 3 + 2] = l / (4 * gj);
    }
    this._setRestCurvature();
    this._dRef.fill(0); // no rest-shape change for the spring-back damping to see until the lever moves
  }

  /**
   * After contacts and the hard limit have moved nodes, turn each dynamic segment's frame (minimal rotation, twist
   * kept) so its axis lies along the chord between its nodes again. Without this the frames and the nodes disagree
   * when a flexed tip is pressed into a narrow bronchus, and the view flickers as the solver swings between them.
   */
  _alignOrientations() {
    const x = this.x, q = this.q;
    for (let j = 0; j < this.m; j++) {
      if (!this.segDynamic[j]) continue;
      const o0 = j * 3, o1 = o0 + 3, qo = j * 4;
      let cx = x[o1] - x[o0], cy = x[o1 + 1] - x[o0 + 1], cz = x[o1 + 2] - x[o0 + 2];
      const cl = hyp3(cx, cy, cz);
      if (cl < 1e-9) continue;
      cx /= cl; cy /= cl; cz /= cl;
      const qw = q[qo], qx = q[qo + 1], qy = q[qo + 2], qz = q[qo + 3];
      const d3x = 2 * (qx * qz + qw * qy), d3y = 2 * (qy * qz - qw * qx), d3z = qw * qw - qx * qx - qy * qy + qz * qz;
      // minimal rotation r from d3 to c: r = normalize(1 + d3.c, d3 x c)
      const w = 1 + d3x * cx + d3y * cy + d3z * cz;
      if (w < 1e-6) continue; // opposite: leave it to the constraints
      const rx = d3y * cz - d3z * cy, ry = d3z * cx - d3x * cz, rz = d3x * cy - d3y * cx;
      const rl = hyp4(w, rx, ry, rz);
      const aw = w / rl, ax = rx / rl, ay = ry / rl, az = rz / rl;
      // q = r * q
      q[qo] = aw * qw - ax * qx - ay * qy - az * qz;
      q[qo + 1] = aw * qx + ax * qw + ay * qz - az * qy;
      q[qo + 2] = aw * qy - ax * qz + ay * qw + az * qx;
      q[qo + 3] = aw * qz + ax * qy - ay * qx + az * qw;
    }
  }

  /** Deepest clearance allowed where the dominant capsule is branch index bi. */
  _hardAt(bi) { return bi >= 0 && this._small[bi] ? this.cHardSmall : this.cHardLarge; }

  /** Put the whole scope on the guide line with the current insertion and roll. */
  reset() {
    this._hTo.fill(0);
    const qk = this.kinematicQuat();
    for (let i = 0; i < this.n; i++) {
      const off = this.insertion - this.s[i]; // distance beyond the entry along the guide
      for (let k = 0; k < 3; k++) { this.x[i * 3 + k] = this.entry[k] + this.gd[k] * off; this.v[i * 3 + k] = 0; }
    }
    this.xPrev.set(this.x);
    for (let j = 0; j < this.m; j++) { this.q.set(qk, j * 4); this.omega[j * 3] = this.omega[j * 3 + 1] = this.omega[j * 3 + 2] = 0; }
    this.qPrev.set(this.q);
    this._updateDynamic();
  }

  kinematicQuat() { return qMul(qAxisAngle(this.gd, this.roll), this.qBase); }

  _updateDynamic() {
    for (let i = 0; i < this.n; i++) {
      const dyn = this.s[i] < this.insertion - 1e-9 ? 1 : 0;
      this.dynamic[i] = dyn;
      this.w[i] = dyn ? 1 / this.mass[i] : 0;
    }
    for (let j = 0; j < this.m; j++) this.segDynamic[j] = this.dynamic[j + 1]; // distal node decides
  }

  /** Lever angle (rad, up positive) from a lever position -1..1. */
  leverToAngle(u) { return u >= 0 ? u * this.upMax : u * this.downMax; }

  _setRestCurvature(angle = this.leverAngle || 0) { // (setTuning runs in the constructor before the lever exists)
    const kappa = angle / this.bendLen; // rad per mm, up positive
    // the angulation cable stiffens the bending section as it is pulled, so a flexed tip holds its aim against
    // the wall instead of being straightened by it (feedback, 07/12/2026: the controllable tip feels stiffer)
    const u = Math.min(1, Math.abs(angle) / (angle >= 0 ? this.upMax : this.downMax));
    const ei = (this.eiSlack + (this.eiTaut - this.eiSlack) * u) * N_PER_NEWTON;
    for (let k = 0; k < this.m - 1; k++) {
      if (this.pairKind[k] !== 1) continue;
      this.alphaBT[k * 3] = this.pairLen[k] / (4 * ei); // (row 1, sideways, keeps the fixed eiLateral)
      const th = kappa * this.pairLen[k];
      const h = -th / 2; // rotation about e1 by -th bends d3 toward +d2 (tip up)
      this.rest[k * 4] = dcos(h); this.rest[k * 4 + 1] = dsin(h); this.rest[k * 4 + 2] = 0; this.rest[k * 4 + 3] = 0;
    }
  }

  /**
   * Where a free tip's bend would be: the lever's rest shape seen through the shape damping's own lag
   * (bending_damping_s). The spring-back damping works on the bend's departure from this, so a tip that follows the
   * lever freely, lag included, is not slowed and does not creep the last few degrees once the lever stops.
   */
  _leverReference(levSub) {
    const prev = this.leverRef;
    this.leverRef += (levSub - prev) * (this.dt / (this.bendDampTau + this.dt));
    const k0 = prev / this.bendLen, k1 = this.leverRef / this.bendLen;
    for (let k = 0; k < this.m - 1; k++) {
      if (this.pairKind[k] !== 1) { this._dRef[k] = 0; continue; }
      const l = this.pairLen[k];
      this._dRef[k] = dsin((-k1 * l) / 2) - dsin((-k0 * l) / 2); // rest x part is sin(h), h = -kappa l / 2
    }
  }

  /**
   * One physics tick.
   * cmd: { advance: mm/s (signed), roll: target handle roll in rad, lever: -1..1 target position }
   */
  step(cmd) {
    const dtTick = 1 / this.stepHz;
    // lever follows its target at the cable rate
    const leverTarget = this.leverToAngle(clamp(cmd.lever ?? 0, -1, 1));
    const dl = clamp(leverTarget - this.leverAngle, -this.leverRate * dtTick, this.leverRate * dtTick);
    const leverFrom = this.leverAngle;
    this.leverAngle += dl;
    // share of the spring-back damping in use this tick: drops at once while the lever moves quickly, comes back over
    // RELEASE_RECOVER_S (see RELEASE_LEVER_DEG_S)
    const lr = Math.abs(dl) / dtTick / (RELEASE_LEVER_DEG_S * DEG), relTarget = 1 / (1 + lr * lr);
    this._releaseOn = relTarget < this._releaseOn ? relTarget
      : this._releaseOn + (relTarget - this._releaseOn) * (dtTick / (RELEASE_RECOVER_S + dtTick));
    const rollTarget = clamp(cmd.roll ?? 0, -this.rollHard, this.rollHard);
    this.contact.fill(0);
    this.tipForce = 0; this.tipFrontal = 0; this.maxForce = 0; this.hardThisTick = 0; this.tipHardThisTick = 0;
    let axialSum = 0;
    this._guideImp = 0;
    this._axialSub = this._axialSub || 0;
    const moves = this.heave !== null;
    if (moves) this._heaveFrom();
    for (let sub = 0; sub < this.substeps; sub++) {
      // drive: roll at hand speed, insertion with slip when the shaft is pushed hard
      const dr = clamp(rollTarget - this.roll, -this.rollRate * this.dt, this.rollRate * this.dt);
      this.roll += dr;
      let adv = (cmd.advance ?? 0) * this.dt;
      // the hand slips on the shaft once the push it must give at the guide passes the slip force; it grips again
      // below 90% of it. The push is the shaft's own compression at the guide (from the solver), lightly filtered.
      const resist = this._pushF * N_PER_NEWTON;
      if (resist > this.slipForce) this.slipHold = true;
      else if (resist < 0.9 * this.slipForce) this.slipHold = false;
      this.slipping = adv > 0 && this.slipHold;
      if (this.slipping) adv = 0;
      this.insertion = clamp(this.insertion + adv, 0, this.insertionMax);
      this._updateDynamic();
      // the cable moves the bending section's rest shape smoothly through the tick, not in one jump at its start
      const levSub = leverFrom + (dl * (sub + 1)) / this.substeps;
      this._setRestCurvature(levSub);
      this._leverReference(levSub);
      const g0 = this._guideImp;
      this._substep(adv / this.dt, moves ? (sub + 1) / this.substeps : 0);
      const gSub = (this._guideImp - g0) / (this.dt * this.dt) / N_PER_NEWTON;
      this._pushF += (gSub - this._pushF) * this._pushAlpha;
      axialSum += this._axialSub;
    }
    this.wallResist = axialSum / this.substeps; // N, contact forces resolved along the shaft (old estimate, debug)
    // push at the guide from the shaft's own constraints (compression positive), averaged over the tick
    this.guideForce = this._guideImp / (this.dt * this.dt) / this.substeps / N_PER_NEWTON;
    this.axialForce = this._pushF; // what the hand feels (N)
    if (moves) this._shift(this.x, this._hTo, -1);
    this._checkFinite();
  }

  /** Start a tick with the lung moving: how far each node's lung goes in it, and the scope back into the room. */
  _heaveFrom() {
    const x = this.x, to = this._hTo, was = this._hWas, u = this._cg3;
    was.set(to);
    for (let o = 0; o < x.length; o += 3) { heaveAt(this.heave, x[o], x[o + 1], x[o + 2], u); to[o] = u[0]; to[o + 1] = u[1]; to[o + 2] = u[2]; }
    this._hNow.set(was);
    this._shift(x, was, 1);
  }

  /** Points into the room (k 1) or into the lung (k -1), which has moved by h. */
  _shift(x, h, k) { for (let i = 0; i < x.length; i++) x[i] += k * h[i]; }

  /** heaved: how far through this tick's movement of the lung it ends, 0..1; 0 when the lung lies still. */
  _substep(advVel, heaved = 0) {
    const dt = this.dt, n = this.n, m = this.m, x = this.x, v = this.v;
    const qk = this.kinematicQuat();
    // kinematic nodes on the guide line
    for (let i = 0; i < n; i++) {
      if (this.dynamic[i]) continue;
      const off = this.insertion - this.s[i];
      for (let k = 0; k < 3; k++) { x[i * 3 + k] = this.entry[k] + this.gd[k] * off; v[i * 3 + k] = this.gd[k] * advVel; }
    }
    for (let j = 0; j < m; j++) if (!this.segDynamic[j]) { this.q.set(qk, j * 4); this.omega[j * 3] = this.omega[j * 3 + 1] = this.omega[j * 3 + 2] = 0; }
    // predict
    const ld = dexp(-this.linDamp * dt), ad = dexp(-this.angDamp * dt);
    const g = this.gravity;
    this.xPrev.set(x);
    if (heaved) this._xWas.set(x);
    for (let i = 0; i < n; i++) {
      if (!this.dynamic[i]) continue;
      const o = i * 3;
      v[o] = (v[o] + g[0] * dt) * ld; v[o + 1] = (v[o + 1] + g[1] * dt) * ld; v[o + 2] = (v[o + 2] + g[2] * dt) * ld;
      x[o] += v[o] * dt; x[o + 1] += v[o + 1] * dt; x[o + 2] += v[o + 2] * dt;
    }
    this.qPrev.set(this.q);
    for (let j = 0; j < m; j++) {
      if (!this.segDynamic[j]) continue;
      const o = j * 3, qo = j * 4;
      const wx = this.omega[o] * ad, wy = this.omega[o + 1] * ad, wz = this.omega[o + 2] * ad;
      const q = this.q;
      const qw = q[qo], qx = q[qo + 1], qy = q[qo + 2], qz = q[qo + 3];
      // q += 0.5 dt q * (0, w)
      const h = 0.5 * dt;
      q[qo] = qw + h * (-qx * wx - qy * wy - qz * wz);
      q[qo + 1] = qx + h * (qw * wx + qy * wz - qz * wy);
      q[qo + 2] = qy + h * (qw * wy - qx * wz + qz * wx);
      q[qo + 3] = qz + h * (qw * wz + qx * wy - qy * wx);
      const l = hyp4(q[qo], q[qo + 1], q[qo + 2], q[qo + 3]);
      q[qo] /= l; q[qo + 1] /= l; q[qo + 2] /= l; q[qo + 3] /= l;
    }
    // walls first (normal push, and how stiff each touching node is along the wall normal), then the whole rod in one
    // solve that knows those nodes are held, then an exact length projection, then the hard limit (always last).
    // Friction and the firm wall short of the hard limit are part of that solve too: moving single nodes after it
    // (as friction and the hard limit used to) left kinks the bending stiffness never got to see, and the shaft
    // zigzagged and the tip folded back under a moderate push.
    const H = this._hNow;
    if (heaved) { // the wall is met in the lung, where it and the friction's anchors lie still
      this._shift(this.xPrev, H, -1);
      for (let i = 0; i < H.length; i++) H[i] = this._hWas[i] + (this._hTo[i] - this._hWas[i]) * heaved;
      this._shift(x, H, -1);
    }
    this._contacts();
    if (heaved) this._shift(x, H, 1);
    this._nodeWeights();
    this._directSolve();
    this._projectLengths();
    if (heaved) this._shift(x, H, -1);
    this._anchorUpdate();
    this._hardLimit(); // safety net only: the firm wall keeps nodes short of the limit
    if (heaved) { this._shift(x, H, 1); this.xPrev.set(this._xWas); }
    if (this.alignFrames) this._alignOrientations();
    // velocities
    for (let i = 0; i < n; i++) {
      if (!this.dynamic[i]) continue;
      const o = i * 3;
      v[o] = (x[o] - this.xPrev[o]) / dt; v[o + 1] = (x[o + 1] - this.xPrev[o + 1]) / dt; v[o + 2] = (x[o + 2] - this.xPrev[o + 2]) / dt;
      const sp = hyp3(v[o], v[o + 1], v[o + 2]);
      if (sp > 2000) { const f = 2000 / sp; v[o] *= f; v[o + 1] *= f; v[o + 2] *= f; }
    }
    for (let j = 0; j < m; j++) {
      if (!this.segDynamic[j]) continue;
      const qo = j * 4, o = j * 3;
      const a = [this.qPrev[qo], this.qPrev[qo + 1], this.qPrev[qo + 2], this.qPrev[qo + 3]];
      const b = [this.q[qo], this.q[qo + 1], this.q[qo + 2], this.q[qo + 3]];
      let r = qMul(qConj(a), b);
      if (r[0] < 0) r = [-r[0], -r[1], -r[2], -r[3]];
      let wx = 2 * r[1] / dt, wy = 2 * r[2] / dt, wz = 2 * r[3] / dt;
      // torsional (Coulomb) friction where the segment touches the wall: torque mu * fN * r about the axis (body z)
      const fT = this._touch[j] + this._touch[j + 1];
      if (fT > 0) {
        const r = this.radius[j + 1];
        const dw = (this.twistFriction * fT * N_PER_NEWTON * r * dt) / this.Iz[j];
        wz = Math.abs(wz) <= dw ? 0 : wz - Math.sign(wz) * dw;
      }
      const sp = hyp3(wx, wy, wz);
      if (sp > 200) { const f = 200 / sp; wx *= f; wy *= f; wz *= f; }
      this.omega[o] = wx; this.omega[o + 1] = wy; this.omega[o + 2] = wz;
    }
  }

  _checkFinite() {
    for (let i = 0; i < this.x.length; i++) if (!Number.isFinite(this.x[i])) { this.stats.nanResets++; this.reset(); return; }
    for (let i = 0; i < this.q.length; i++) if (!Number.isFinite(this.q[i])) { this.stats.nanResets++; this.reset(); return; }
  }

  // ---------------------------------------------------------------- read-outs
  /** Clearance of the scope's surface at node i (mm, negative means inside the wall) and the airway's hard limit. */
  nodeClearance(i) {
    const c = this._nearClearance(i, this._hg3);
    // where the lumen is narrower than the scope, some of the wall cannot be avoided however the node is placed
    const unavoidable = Math.max(0, this.radius[i] - this.sdf.lastR);
    return { clearance: c, limit: this._hardAt(this.sdf.lastBest), lumenR: this.sdf.lastR, unavoidable };
  }
  tipPos() { const o = (this.n - 1) * 3; return [this.x[o], this.x[o + 1], this.x[o + 2]]; }
  tipQuat() { const o = (this.m - 1) * 4; return [this.q[o], this.q[o + 1], this.q[o + 2], this.q[o + 3]]; }
  tipFrame() { const q = this.tipQuat(); return { d1: qRotate(q, [1, 0, 0]), d2: qRotate(q, [0, 1, 0]), d3: qRotate(q, [0, 0, 1]) }; }
  nodePos(i) { const o = i * 3; return [this.x[o], this.x[o + 1], this.x[o + 2]]; }
  /** Material frame of the segment at arc length s from the tip (s = rigid tip + bending section gives the base of the bend). */
  frameAt(s) {
    let j = this.m - 1;
    while (j > 0 && this.s[j] < s) j--;
    const o = j * 4, q = [this.q[o], this.q[o + 1], this.q[o + 2], this.q[o + 3]];
    return { d1: qRotate(q, [1, 0, 0]), d2: qRotate(q, [0, 1, 0]), d3: qRotate(q, [0, 0, 1]), pos: this.nodePos(j + 1) };
  }
  /** Frame at the base of the bending section. */
  bendBaseFrame() { return this.frameAt(this.rigidTip + this.bendLen); }

  /** Total twist between the handle frame and the tip frame along the rod (rad), excluding bending. */
  windup() {
    let tw = 0;
    for (let k = 0; k < this.m - 1; k++) {
      const oa = k * 4, ob = (k + 1) * 4;
      const a = [this.q[oa], this.q[oa + 1], this.q[oa + 2], this.q[oa + 3]], b = [this.q[ob], this.q[ob + 1], this.q[ob + 2], this.q[ob + 3]];
      let om = qMul(qConj(a), b);
      if (om[0] < 0) om = om.map((x) => -x);
      tw += 2 * datan2(om[3], om[0]);
    }
    return tw;
  }

  /** Compact state for hashing and replays. */
  stateHash() {
    let h = 2166136261 >>> 0;
    const f = new Float64Array(this.x.length + this.q.length + 3);
    f.set(this.x, 0); f.set(this.q, this.x.length);
    f[f.length - 3] = this.insertion; f[f.length - 2] = this.roll; f[f.length - 1] = this.leverAngle;
    const u = new Uint8Array(f.buffer);
    for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(16).padStart(8, '0');
  }
}

// The methods kept in the sibling modules become ordinary (non-enumerable) methods of ScopeRod, as if written here.
for (const methods of [solveMethods, contactMethods]) {
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(methods))) {
    if (Object.prototype.hasOwnProperty.call(ScopeRod.prototype, k)) throw new Error(`ScopeRod.${k} defined twice`);
    Object.defineProperty(ScopeRod.prototype, k, { ...d, enumerable: false });
  }
}
