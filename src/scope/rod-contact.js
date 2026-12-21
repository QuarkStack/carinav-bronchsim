// Wall contact of the rod: clearance sampling, contact forces and readout, friction anchors and the hard limit,
// split out of rod.js. Methods of ScopeRod, mixed into its prototype there.

import { cross } from '../math.js';
import { dsin, dcos, hyp3 } from '../dmath.js';
import { N_PER_NEWTON } from './rod-units.js';

// Sample points around the rim of the scope's end face and of the rigid tip's side, as fractions of the radius.
// The distal end of a bronchoscope is a flat face, not a dome: a sphere at the end node put an invisible bumper
// half a scope wide in front of the lens, so the tip met a carina while there was still lumen ahead and flicked
// across it, the more so the wider the scope.
const RIM_N = 8;
const RIM_C = new Float64Array(RIM_N), RIM_S = new Float64Array(RIM_N);
for (let k = 0; k < RIM_N; k++) { const a = (2 * Math.PI * k) / RIM_N; RIM_C[k] = dcos(a); RIM_S[k] = dsin(a); }
const RIM_FRAC = 0.95; // the rim samples sit just inside the edge, which is rounded on a real scope

export const contactMethods = {
  /**
   * Near-side clearance of the scope's surface at node i (mm, negative means inside the wall), with the inward
   * normal left in out and the dominant branch from the sampled centre left in sdf.lastBest. Most nodes are a
   * sphere of their own radius. The end node is the flat end face: a disc sampled at its centre and around its
   * rim, in the plane of the face. A node less than one radius behind it is sampled as a ring in its own
   * cross-section, so the rigid tip is a cylinder rather than a string of overlapping balls that bulge past the
   * face. Returns the clearance; this._lastPhi is phi at the centre, for the far-side squeeze.
   */
  _nearClearance(i, out) {
    const o = i * 3, x = this.x;
    return this._nearClearanceAt(i, x[o], x[o + 1], x[o + 2], out);
  },

  /** The same for node i placed at (px, py, pz) instead of where it is. */
  _nearClearanceAt(i, px, py, pz, out) {
    const sdf = this.sdf, r = this.radius[i], p = this._cp3;
    const sNode = this.s[i];
    const face = sNode === 0, ring = !face && sNode < r;
    if (!face && !ring) {
      p[0] = px; p[1] = py; p[2] = pz;
      const phi = sdf.phiGrad(p, out);
      this._lastPhi = phi;
      return -phi - r;
    }
    // frame of the segment that ends at this node: d1 and d2 span the cross-section
    const qo = (i - 1) * 4, q = this.q;
    const qw = q[qo], qx = q[qo + 1], qy = q[qo + 2], qz = q[qo + 3];
    const e1x = 1 - 2 * (qy * qy + qz * qz), e1y = 2 * (qx * qy + qw * qz), e1z = 2 * (qx * qz - qw * qy);
    const e2x = 2 * (qx * qy - qw * qz), e2y = 1 - 2 * (qx * qx + qz * qz), e2z = 2 * (qy * qz + qw * qx);
    const rr = r * RIM_FRAC;
    let best = Infinity, bx = 0, by = 0, bz = 0;
    for (let k = 0; k < RIM_N; k++) {
      const c = rr * RIM_C[k], t = rr * RIM_S[k];
      p[0] = px + e1x * c + e2x * t; p[1] = py + e1y * c + e2y * t; p[2] = pz + e1z * c + e2z * t;
      const cl = -sdf.phiGrad(p, this._cg3);
      if (cl < best) { best = cl; bx = this._cg3[0]; by = this._cg3[1]; bz = this._cg3[2]; }
    }
    // the centre last, so the dominant branch and radius left behind are the node's own
    p[0] = px; p[1] = py; p[2] = pz;
    const phiC = sdf.phiGrad(p, out);
    this._lastPhi = phiC;
    if (face && -phiC < best) { best = -phiC; bx = out[0]; by = out[1]; bz = out[2]; }
    else { out[0] = bx; out[1] = by; out[2] = bz; }
    return best;
  },

  /**
   * Clearance on the far side of the lumen, for a node inside the straight part of a capsule (not in a junction
   * fillet, where the blended lumen is wider). With the near-side clearance this gives a two-sided squeeze in a
   * bronchus narrower than the scope, which holds the node near the axis instead of flicking it across.
   */
  _farClearance(phi, r) {
    const sdf = this.sdf, bi = sdf.lastBest;
    if (bi < 0) return Infinity;
    const t = sdf._t[bi];
    if (!(t > 0 && t < 1)) return Infinity;
    const d = sdf.lastD, R = sdf.lastR;
    if (Math.abs(R - d + phi) > 0.05) return Infinity;
    return R + d - r;
  },

  /**
   * Wall contact. Force begins at the visible wall (clearance cStart, 0 by default) and grows with depth as a spring
   * of stiffness k per node; near and far walls both push in a bronchus narrower than the scope. Friction is
   * Coulomb on the total normal force (both walls), so a wedged scope stays where it is left. Returns nothing;
   * fills this.contact, this._touch and the tip read-outs, and the axial resistance felt at the hand.
   */
  _contacts(deferFriction) {
    const x = this.x, n = this.n, dt2 = this.dt * this.dt, sdf = this.sdf;
    const g = this._g, touch = this._touch;
    touch.fill(0);
    this._distalF = 0; // largest wall force on the rigid tip and bending section this substep (N)
    const Sc = this._Sc, hasS = this._hasS, cf = this._cf, cn = this._cn;
    if (deferFriction) { hasS.fill(0); cf.fill(0); }
    const addS = (i, kk, nx, ny, nz) => {
      const o9 = i * 9;
      if (!hasS[i]) { for (let t = 0; t < 9; t++) Sc[o9 + t] = 0; hasS[i] = 1; }
      Sc[o9] += kk * nx * nx; Sc[o9 + 1] += kk * nx * ny; Sc[o9 + 2] += kk * nx * nz;
      Sc[o9 + 3] += kk * ny * nx; Sc[o9 + 4] += kk * ny * ny; Sc[o9 + 5] += kk * ny * nz;
      Sc[o9 + 6] += kk * nz * nx; Sc[o9 + 7] += kk * nz * ny; Sc[o9 + 8] += kk * nz * nz;
    };
    const p = [0, 0, 0];
    let resist = 0; // axial resistance felt at the handle (N): contact forces resolved along the shaft, plus friction
    const cs = this.cStart;
    for (let i = 0; i < n; i++) {
      if (!this.dynamic[i]) continue;
      const o = i * 3;
      const r = this.radius[i];
      const cNear = this._nearClearance(i, g), cFar = this._farClearance(this._lastPhi, r);
      const cap = cs - this._hardAt(sdf.lastBest);
      if (!deferFriction) {
        // Gauss-Seidel path (kept for comparison): linear wall to the hard limit, friction after
        const dn = cNear < cs ? Math.min(cs - cNear, cap) : 0, df = cFar < cs ? Math.min(cs - cFar, cap) : 0;
        if (dn === 0 && df === 0) continue;
        const k = this.kNode[i], wi = this.w[i];
        const nx = -g[0], ny = -g[1], nz = -g[2];
        const kAct = k * ((dn > 0 ? 1 : 0) + (df > 0 ? 1 : 0));
        const push = (wi * ((k * (dn - df)) / kAct)) / (wi + 1 / (kAct * dt2));
        x[o] += nx * push; x[o + 1] += ny * push; x[o + 2] += nz * push;
        const fN = (k * dn) / N_PER_NEWTON, fTot = (k * (dn + df)) / N_PER_NEWTON;
        const fric = this._friction(o, nx, ny, nz, fTot, wi, dt2);
        this._contactReadout(i, nx, ny, nz, fN, fTot, (k * df) / N_PER_NEWTON, fric);
        resist += this._lastResist;
        continue;
      }
      const dn = cNear < cs ? cs - cNear : 0, df = cFar < cs ? cs - cFar : 0;
      if (dn === 0 && df === 0) { this._hasAnc[i] = 0; continue; }
      const k = this.kNode[i], wi = this.w[i];
      const nx = -g[0], ny = -g[1], nz = -g[2]; // into the lumen from the near wall
      // wall: linear, then firm (hardMul times stiffer) past stiffenAt of the way to the hard limit
      const d1 = this.stiffenAt * cap, kH = k * this.hardMul;
      const Fn = dn <= d1 ? k * dn : k * d1 + kH * (dn - d1), Kn = dn === 0 ? 0 : dn <= d1 ? k : kH;
      const Ff = df <= d1 ? k * df : k * d1 + kH * (df - d1), Kf = df === 0 ? 0 : df <= d1 ? k : kH;
      const K = Kn + Kf;
      const push = (wi * (Fn - Ff) * dt2) / (1 + K * dt2 * wi);
      x[o] += nx * push; x[o + 1] += ny * push; x[o + 2] += nz * push;
      const fN = Fn / N_PER_NEWTON, fTot = (Fn + Ff) / N_PER_NEWTON;
      // the stiffness the rod solve is told about is capped (the force is not): a node the firm wall holds dead
      // still has to be movable, or the shaft shears at the joint behind it instead of sliding along the wall
      const wCap = this.wallWeightMul * this.kNode[i];
      addS(i, Math.min(K, wCap), nx, ny, nz);
      cf[i] = fTot; cn[o] = nx; cn[o + 1] = ny; cn[o + 2] = nz;
      if (this.muS > 0) {
        // tangential tie to the anchor, stiff enough that static friction is reached at stickMm of give
        const kt = (this.muS * (Fn + Ff)) / this.stickMm;
        this._kt[i] = kt;
        const A = this._anc;
        if (!this._hasAnc[i]) { A[o] = x[o]; A[o + 1] = x[o + 1]; A[o + 2] = x[o + 2]; this._hasAnc[i] = 1; }
        else {
          let ex = x[o] - A[o], ey = x[o + 1] - A[o + 1], ez = x[o + 2] - A[o + 2];
          const en = ex * nx + ey * ny + ez * nz;
          ex -= en * nx; ey -= en * ny; ez -= en * nz;
          const f = (kt * dt2 * wi) / (1 + kt * dt2 * wi);
          x[o] -= ex * f; x[o + 1] -= ey * f; x[o + 2] -= ez * f;
        }
        // tangential stiffness kt (I - n n^T) = kt I - kt n n^T, under the same cap as the wall itself
        const ks = Math.min(kt, wCap);
        addS(i, ks, 1, 0, 0); addS(i, ks, 0, 1, 0); addS(i, ks, 0, 0, 1); addS(i, -ks, nx, ny, nz);
      } else this._hasAnc[i] = 0;
      // viscous drag of the mucus film along the wall (implicit, so it cannot overshoot): it takes the snap out of
      // a tip that breaks free in a bronchus as wide as the scope
      if (this.wallVisc > 0) {
        const xp = this.xPrev, c = this.wallVisc;
        let dx = x[o] - xp[o], dy = x[o + 1] - xp[o + 1], dz = x[o + 2] - xp[o + 2];
        const dn2 = dx * nx + dy * ny + dz * nz;
        dx -= dn2 * nx; dy -= dn2 * ny; dz -= dn2 * nz;
        const f = (c * this.dt * wi) / (1 + c * this.dt * wi);
        x[o] -= dx * f; x[o + 1] -= dy * f; x[o + 2] -= dz * f;
        const kv = Math.min(c / this.dt, wCap);
        addS(i, kv, 1, 0, 0); addS(i, kv, 0, 1, 0); addS(i, kv, 0, 0, 1); addS(i, -kv, nx, ny, nz);
      }
      this._contactReadout(i, nx, ny, nz, fN, fTot, Ff / N_PER_NEWTON, 0);
      resist += this._lastResist;
      if (dn > cap * 0.999 && this.s[i] <= 10) this.tipHardThisTick++;
    }
    // segment midpoints of the longer shaft segments, so a 5 mm segment cannot cut a corner
    for (let j = 0; j < this.m; j++) {
      if (this.restLen[j] < 3 || !(this.dynamic[j] || this.dynamic[j + 1])) continue;
      const o0 = j * 3, o1 = (j + 1) * 3;
      p[0] = 0.5 * (x[o0] + x[o1]); p[1] = 0.5 * (x[o0 + 1] + x[o1 + 1]); p[2] = 0.5 * (x[o0 + 2] + x[o1 + 2]);
      const phi = sdf.phiGrad(p, g);
      const r = this.radius[j + 1];
      const cNear = -phi - r, cFar = this._farClearance(phi, r);
      const cap = cs - this._hardAt(sdf.lastBest);
      // the Gauss-Seidel path caps the depth at the hard limit; the direct path firms the wall up instead
      const dn = cNear < cs ? (deferFriction ? cs - cNear : Math.min(cs - cNear, cap)) : 0;
      const df = cFar < cs ? (deferFriction ? cs - cFar : Math.min(cs - cFar, cap)) : 0;
      if (dn === 0 && df === 0) continue;
      const nx = -g[0], ny = -g[1], nz = -g[2];
      const w0 = this.w[j], w1 = this.w[j + 1];
      const W = 0.25 * (w0 + w1);
      if (W === 0) continue;
      const k = this.kMid[j];
      const d1 = deferFriction ? this.stiffenAt * cap : Infinity, kH = k * this.hardMul;
      const Fn = dn <= d1 ? k * dn : k * d1 + kH * (dn - d1), Kn = dn === 0 ? 0 : dn <= d1 ? k : kH;
      const Ff = df <= d1 ? k * df : k * d1 + kH * (df - d1), Kf = df === 0 ? 0 : df <= d1 ? k : kH;
      const kAct = Kn + Kf;
      const dl = (Fn - Ff) / kAct / (W + 1 / (kAct * dt2));
      if (w0) { const a = 0.5 * w0 * dl; x[o0] += nx * a; x[o0 + 1] += ny * a; x[o0 + 2] += nz * a; }
      if (w1) { const a = 0.5 * w1 * dl; x[o1] += nx * a; x[o1 + 1] += ny * a; x[o1 + 2] += nz * a; }
      if (deferFriction) { if (w0) addS(j, 0.5 * kAct, nx, ny, nz); if (w1) addS(j + 1, 0.5 * kAct, nx, ny, nz); }
      const fN = Fn / N_PER_NEWTON, fTot = (Fn + Ff) / N_PER_NEWTON;
      const ex = x[o1] - x[o0], ey = x[o1 + 1] - x[o0 + 1], ez = x[o1 + 2] - x[o0 + 2];
      const el = hyp3(ex, ey, ez) || 1;
      resist += (fN - Ff / N_PER_NEWTON) * -(nx * ex + ny * ey + nz * ez) / el + this.muK * fTot;
      touch[j] = Math.max(touch[j], fTot); touch[j + 1] = Math.max(touch[j + 1], fTot);
      if (fN > this.maxForce) this.maxForce = fN;
    }
    this._axialSub = resist;
  },

  /** Read-outs for a touching node: force on the hand along the shaft, tip force, touch for twist friction. */
  _contactReadout(i, nx, ny, nz, fN, fTot, fFar, fric) {
    const x = this.x, n = this.n;
    // shaft direction at this node (toward the tip)
    const ia = i > 0 ? i - 1 : i, ib = i < n - 1 ? i + 1 : i;
    let sx = x[ib * 3] - x[ia * 3], sy = x[ib * 3 + 1] - x[ia * 3 + 1], sz = x[ib * 3 + 2] - x[ia * 3 + 2];
    const sl = hyp3(sx, sy, sz) || 1;
    sx /= sl; sy /= sl; sz /= sl;
    const facing = -(nx * sx + ny * sy + nz * sz); // 1 = wall straight ahead, 0 = wall alongside
    this._lastResist = (fN - fFar) * facing + fric;
    this.contact[i] = Math.max(this.contact[i], fN);
    this._touch[i] = fTot;
    if (this.s[i] <= this.rigidTip + this.bendLen && fN > this._distalF) this._distalF = fN;
    if (fN > this.maxForce) this.maxForce = fN;
    if (this.s[i] <= 10) {
      if (fN > this.tipForce) this.tipForce = fN;
      const fr = fN * (facing > 0 ? facing : 0);
      if (fr > this.tipFrontal) this.tipFrontal = fr;
    }
  },

  /**
   * After the solve: drag each anchor along behind its node once the tie pulls harder than static friction, so the
   * node slides with kinetic friction from then on. Nothing here moves a node.
   */
  _anchorUpdate() {
    const x = this.x, A = this._anc, cf = this._cf, cn = this._cn;
    const slide = (this.muK / this.muS) * this.stickMm;
    let fr = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this._hasAnc[i]) continue;
      if (!(cf[i] > 0) || !this.w[i]) { this._hasAnc[i] = 0; continue; }
      const o = i * 3, nx = cn[o], ny = cn[o + 1], nz = cn[o + 2];
      let ex = x[o] - A[o], ey = x[o + 1] - A[o + 1], ez = x[o + 2] - A[o + 2];
      const en = ex * nx + ey * ny + ez * nz;
      ex -= en * nx; ey -= en * ny; ez -= en * nz;
      const el = hyp3(ex, ey, ez);
      if (el > this.stickMm) {
        const f = slide / el;
        A[o] = x[o] - ex * f; A[o + 1] = x[o + 1] - ey * f; A[o + 2] = x[o + 2] - ez * f;
        fr += this._kt[i] * slide;
      } else fr += this._kt[i] * el;
    }
    this.frictionNow = fr / N_PER_NEWTON;
    this._axialSub += this.frictionNow;
  },

  /** Inverse mass matrix per node for the rod solve: (m I + dt^2 S)^-1, S = wall stiffness along contact normals. */
  _nodeWeights() {
    const Wm = this._Wm, Sc = this._Sc, hasS = this._hasS, w = this.w, dt2 = this.dt * this.dt;
    for (let i = 0; i < this.n; i++) {
      const o = i * 9, wi = w[i];
      if (!wi || !hasS[i]) {
        Wm[o] = Wm[o + 4] = Wm[o + 8] = wi; Wm[o + 1] = Wm[o + 2] = Wm[o + 3] = Wm[o + 5] = Wm[o + 6] = Wm[o + 7] = 0;
        continue;
      }
      const mi = this.mass[i];
      const a = mi + dt2 * Sc[o], b = dt2 * Sc[o + 1], c = dt2 * Sc[o + 2];
      const d = dt2 * Sc[o + 3], e = mi + dt2 * Sc[o + 4], f = dt2 * Sc[o + 5];
      const g = dt2 * Sc[o + 6], h = dt2 * Sc[o + 7], k = mi + dt2 * Sc[o + 8];
      const A = e * k - f * h, B = -(d * k - f * g), C = d * h - e * g;
      const det = a * A + b * B + c * C;
      Wm[o] = A / det; Wm[o + 1] = -(b * k - c * h) / det; Wm[o + 2] = (b * f - c * e) / det;
      Wm[o + 3] = B / det; Wm[o + 4] = (a * k - c * g) / det; Wm[o + 5] = -(a * f - c * d) / det;
      Wm[o + 6] = C / det; Wm[o + 7] = -(a * h - b * g) / det; Wm[o + 8] = (a * e - b * d) / det;
    }
  },

  /** Coulomb friction for the nodes the contact pass found touching, on the whole substep's motion. */
  _frictionPass() {
    const cf = this._cf, cn = this._cn, dt2 = this.dt * this.dt;
    let fr = 0;
    for (let i = 0; i < this.n; i++) {
      if (!(cf[i] > 0) || !this.w[i]) continue;
      const o = i * 3;
      fr += this._friction(o, cn[o], cn[o + 1], cn[o + 2], cf[i], this.w[i], dt2);
    }
    this._axialSub += fr;
  },

  /**
   * Coulomb friction on node o's motion this substep, from the total normal force fTot (N): static up to
   * muS * fTot, sliding at muK * fTot. Applied as a position change limited by the impulse the force can give in one
   * substep (w F dt^2). Returns the friction force used (N).
   */
  _friction(o, nx, ny, nz, fTot, wi, dt2) {
    const x = this.x, xp = this.xPrev;
    const dx = x[o] - xp[o], dy = x[o + 1] - xp[o + 1], dz = x[o + 2] - xp[o + 2];
    const dn = dx * nx + dy * ny + dz * nz;
    const tx = dx - dn * nx, ty = dy - dn * ny, tz = dz - dn * nz;
    const tl = hyp3(tx, ty, tz);
    if (tl < 1e-12) return 0;
    const F = fTot * N_PER_NEWTON * dt2 * wi;
    if (tl <= this.muS * F) { x[o] -= tx; x[o + 1] -= ty; x[o + 2] -= tz; return this.muS * fTot; }
    // kinetic friction, then viscous drag of the mucus film (implicit, so it cannot overshoot): it takes the snap
    // out of a tip that breaks free in a tight bronchus without adding much drag at normal speeds
    const rem = tl - this.muK * F;
    const visc = this.wallVisc > 0 ? 1 / (1 + this.wallVisc * wi * this.dt) : 1;
    const f = 1 - (rem * visc) / tl;
    x[o] -= tx * f; x[o + 1] -= ty * f; x[o + 2] -= tz * f;
    return this.muK * fTot + (this.wallVisc * rem * visc) / this.dt / N_PER_NEWTON;
  },

  /**
   * Hard limit: no node may sit deeper than cHard in the wall. First a projection along the true field gradient;
   * where that cannot work (a tube narrower than the scope, where the gradient flips across the axis) the node goes
   * back along its own path to the last point that was legal. Always the last position change of a substep.
   */
  _hardLimit() {
    const x = this.x, tol = 1e-4;
    let blocked = 0, hit = 0;
    // the rigid tip cannot bend, so it is moved as one piece first: the largest correction any of its nodes needs
    // is applied to all of them, and only what is left over is then fixed node by node. Shoving one of its nodes
    // on its own used to crook the tip by 15 degrees or more.
    let rgx = 0, rgy = 0, rgz = 0, rgMax = -1, rigid = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.dynamic[i] || this.s[i] > this.rigidTip) continue;
      rigid++;
      const o = i * 3;
      const r = this._needed(i, x[o], x[o + 1], x[o + 2], tol);
      if (!r) continue;
      const l2 = r[0] * r[0] + r[1] * r[1] + r[2] * r[2];
      if (l2 > rgMax) { rgMax = l2; rgx = r[0]; rgy = r[1]; rgz = r[2]; }
    }
    if (rgMax > 0) {
      for (let i = 0; i < this.n; i++) {
        if (!this.dynamic[i] || this.s[i] > this.rigidTip) continue;
        const o = i * 3;
        x[o] += rgx; x[o + 1] += rgy; x[o + 2] += rgz;
      }
    }
    for (let i = 0; i < this.n; i++) {
      if (!this.dynamic[i]) continue;
      const o = i * 3;
      const r = this._needed(i, x[o], x[o + 1], x[o + 2], tol);
      if (!r) continue;
      hit++; this.hardThisTick++; this.stats.hardHits++;
      if (this.s[i] <= 10) this.tipHardThisTick++;
      if (r[3]) blocked++;
      x[o] += r[0]; x[o + 1] += r[1]; x[o + 2] += r[2];
    }
    this.blockedNodes = blocked;
    // a node stopped dead is a hard stop for the hand: the scope slips rather than being forced on
    if (blocked) this._axialSub += 1.2 * this.slipForce / N_PER_NEWTON;
  },

  /**
   * The move node i needs from (px, py, pz) to come back inside its airway's hard limit: first along the field
   * gradient, and where that cannot work (a tube narrower than the scope, where the gradient flips across the
   * axis) back along the node's own path to the last point that was legal. Returns [dx, dy, dz, fellBack] or null
   * if the node is already legal. Writes nothing.
   */
  _needed(i, px, py, pz, tol) {
    const sdf = this.sdf, g = this._hg3, p = this._hp3, xp = this.xPrev, o = i * 3;
    let lim = this.cHardLarge;
    const clear = (ax, ay, az) => { const c = this._nearClearanceAt(i, ax, ay, az, g); lim = this._hardAt(sdf.lastBest); return c; };
    let c = clear(px, py, pz);
    if (c >= lim - tol) return null;
    // a node sampled as a surface (the end face, the rigid tip's side) is moved along the gradient at its own
    // worst point, which _nearClearanceAt leaves in g; a plain sphere uses the field's gradient at its centre
    const surf = this.s[i] === 0 || this.s[i] < this.radius[i];
    let qx = px, qy = py, qz = pz, best = c, bestX = px, bestY = py, bestZ = pz;
    for (let it = 0; it < 8 && c < lim - tol; it++) {
      let gx = g[0], gy = g[1], gz = g[2];
      if (!surf) { p[0] = qx; p[1] = qy; p[2] = qz; const gr = sdf.grad(p, 0.02); gx = gr[0]; gy = gr[1]; gz = gr[2]; }
      const d = lim - c + 1e-3;
      qx -= gx * d; qy -= gy * d; qz -= gz * d;
      c = clear(qx, qy, qz);
      if (c > best) { best = c; bestX = qx; bestY = qy; bestZ = qz; }
    }
    let fell = 0;
    if (c < lim - tol) {
      // back along the node's own path to the last point that was legal, and if even that is inside the wall,
      // whichever of the places tried is least deep (the scope is being crushed; nothing here is legal)
      let ax = xp[o], ay = xp[o + 1], az = xp[o + 2];
      const cPrev = clear(ax, ay, az);
      if (cPrev >= lim - tol) {
        let bx = qx, by = qy, bz = qz;
        for (let k = 0; k < 10; k++) {
          const mx = 0.5 * (ax + bx), my = 0.5 * (ay + by), mz = 0.5 * (az + bz);
          if (clear(mx, my, mz) >= lim - tol) { ax = mx; ay = my; az = mz; } else { bx = mx; by = my; bz = mz; }
        }
        qx = ax; qy = ay; qz = az;
      } else {
        if (cPrev > best) { best = cPrev; bestX = ax; bestY = ay; bestZ = az; }
        qx = bestX; qy = bestY; qz = bestZ;
      }
      fell = 1;
    }
    // last resort: straight towards the axis of the airway the node is in, where the lumen is widest. Used where
    // the gradient cannot help (a flat end face wedged in a corner, a bronchus narrower than the scope).
    if (clear(qx, qy, qz) < lim - tol) {
      const bi = sdf.lastBest;
      if (bi >= 0) {
        const t = sdf._t[bi], ao = bi * 3;
        const cx = sdf.a[ao] + sdf.ba[ao] * t, cy = sdf.a[ao + 1] + sdf.ba[ao + 1] * t, cz = sdf.a[ao + 2] + sdf.ba[ao + 2] * t;
        if (clear(cx, cy, cz) >= lim - tol) {
          let lx = cx, ly = cy, lz = cz, hx = qx, hy = qy, hz = qz; // l legal, h not
          for (let k = 0; k < 12; k++) {
            const mx = 0.5 * (lx + hx), my = 0.5 * (ly + hy), mz = 0.5 * (lz + hz);
            if (clear(mx, my, mz) >= lim - tol) { lx = mx; ly = my; lz = mz; } else { hx = mx; hy = my; hz = mz; }
          }
          qx = lx; qy = ly; qz = lz;
        } else { qx = cx; qy = cy; qz = cz; } // not even the axis: the airway is narrower than this allows
        fell = 1;
      }
    }
    this._hd4[0] = qx - px; this._hd4[1] = qy - py; this._hd4[2] = qz - pz; this._hd4[3] = fell;
    return this._hd4;
  }
};
