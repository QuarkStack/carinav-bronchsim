// The direct block-tridiagonal solve of the rod's stretch-shear and bend-twist constraints (with the wall, friction and
// spring-back damping rows), then the exact length projection. Methods of ScopeRod, mixed into its prototype in rod.js.
// The solve is the most costly part of a tick: its sums are written out, in the order the plain loops would add them.

import { hyp4 } from '../dmath.js';

// Spring-back damping (release_damping_s), see _directSolve. A joint bent less than this (quaternion units, about
// 0.06 deg) has no clear bend axis, so there the damping acts in every direction.
const RELEASE_AXIS_EPS = 5e-4;
// The lever's own change of the rest shape passes straight through the damping while the rigid tip and bending section
// are free or only touching a wall; pressed harder than about this (N), the lever only changes how hard the spring pulls.
const RELEASE_FOLLOW_N = 0.3;

/** Inverse of the 6x6 block src[so..so+35] into dst[dO..], Gauss-Jordan in place (diagonally dominant, so no pivoting). */
function inv6(src, so, dst, dO) {
  for (let t = 0; t < 36; t++) dst[dO + t] = src[so + t];
  for (let p = 0; p < 6; p++) {
    const o = dO + p * 6, piv = 1 / dst[o + p];
    dst[o + p] = 1; // this column now holds the inverse's own column p
    const a = (dst[o] *= piv), b = (dst[o + 1] *= piv), c = (dst[o + 2] *= piv), d = (dst[o + 3] *= piv), e = (dst[o + 4] *= piv), g = (dst[o + 5] *= piv);
    for (let r = 0; r < 6; r++) {
      if (r === p) continue;
      const q = dO + r * 6, f = dst[q + p];
      if (f === 0) continue;
      dst[q + p] = 0;
      dst[q] -= f * a; dst[q + 1] -= f * b; dst[q + 2] -= f * c; dst[q + 3] -= f * d; dst[q + 4] -= f * e; dst[q + 5] -= f * g;
    }
  }
}

export const solveMethods = {
  /**
   * Direct solve of every stretch-shear and bend-twist constraint of the dynamic chain at once (after Deul, Kugelstadt,
   * Weiler and Bender 2018, "Direct position-based solver for stiff rods", here on nodes plus segment frames). One
   * 6x6 block per segment: its stretch-shear rows, then the bend-twist rows of its joint with the next segment. The
   * system is block tridiagonal and is solved by block Thomas elimination, so the stiffness set in scopes.json is
   * the stiffness the shaft has. Gauss-Seidel sweeps left a 60 mm free shaft sagging 13 to 52 mm under its own
   * weight (about 0.5 mm expected) whatever EI was set, which made the scope curl and jump.
   * Orientation updates are world-frame rotation vectors; inverse inertia is taken as isotropic (wq).
   */
  _directSolve() {
    const m = this.m, x = this.x, q = this.q, w = this.w, dt2 = this.dt * this.dt;
    let jd = 0;
    while (jd < m && !this.segDynamic[jd]) jd++;
    if (jd >= m) return;
    const s0 = jd > 0 ? jd - 1 : 0;
    const R = this._R, G = this._G, D3 = this._d3, D = this._D, U = this._U, Inv = this._Inv, Y = this._Y, DL = this._DL;
    const M = this._M6, T = this._T6, Wm = this._Wm, Rot = this._rot;
    const aS = this.alphaStretch / dt2, aB = this.alphaBT;
    // Damping of bending and twist (XPBD damping, gamma = tau / dt, rows scaled by 1 / (1 + gamma)), in two parts.
    // bending_damping_s (gamS) damps the shape's own rate, bending and twist, as before: it gives the tip its slight
    // lag behind the lever. release_damping_s (gamE) slows spring-back, a bend the wall forced on the scope or held
    // back from the lever letting go (feedback 10/12/2026: the release flick was faster than a blink). It damps the
    // bend's rate less the rate a free tip would bend at (the lever's rest shape through the shape damping's lag), so
    // a free tip follows the lever exactly as before, and
    //  - only along each joint's own bend axis, the bend opening or closing. Across it the bend only turns about the
    //    scope's axis, which is what rolling does while a wall holds the curve: damping that slowed roll reaching the
    //    tip (90% of a roll took 250 ms instead of 92 ms in LB6). Twist is left out for the same reason.
    //  - passing the lever's motion through only while the distal scope is free or just touching (fol): pressed on a
    //    wall, passing it on dragged the held bend along with the lever, and the tip swung 3 to 6 deg past where it
    //    settles once the wall let go.
    //  - at full strength only while the lever is still or moving slowly (_releaseOn).
    const gamS = this.bendDampTau / this.dt, gamE = (this.releaseTau * (this._releaseOn ?? 1)) / this.dt, damped = gamS > 0 || gamE > 0;
    const scT = 1 / (1 + gamS), DR = this._dRef;
    // how much of the lever's own motion the spring-back damping passes straight to the bend (see below)
    const fq = (this._distalF || 0) / RELEASE_FOLLOW_N, fq2 = fq * fq, fol = 1 / (1 + fq2 * fq2);
    const wqOf = (j) => (this.segDynamic[j] ? this.wq[j] : 0);
    // rotation matrices and axes
    for (let j = s0; j < m; j++) {
      const o = j * 4, r = j * 9;
      const qw = q[o], qx = q[o + 1], qy = q[o + 2], qz = q[o + 3];
      R[r] = 1 - 2 * (qy * qy + qz * qz); R[r + 1] = 2 * (qx * qy - qw * qz); R[r + 2] = 2 * (qx * qz + qw * qy);
      R[r + 3] = 2 * (qx * qy + qw * qz); R[r + 4] = 1 - 2 * (qx * qx + qz * qz); R[r + 5] = 2 * (qy * qz - qw * qx);
      R[r + 6] = 2 * (qx * qz - qw * qy); R[r + 7] = 2 * (qy * qz + qw * qx); R[r + 8] = 1 - 2 * (qx * qx + qy * qy);
      D3[j * 3] = R[r + 2]; D3[j * 3 + 1] = R[r + 5]; D3[j * 3 + 2] = R[r + 8];
      // rotation since the start of the substep (world rotation vector), for the bending damping
      if (damped) {
        const pw = this.qPrev[o], px = -this.qPrev[o + 1], py = -this.qPrev[o + 2], pz = -this.qPrev[o + 3];
        let rw = qw * pw - qx * px - qy * py - qz * pz;
        let rx = qw * px + qx * pw + qy * pz - qz * py;
        let ry = qw * py - qx * pz + qy * pw + qz * px;
        let rz = qw * pz + qx * py - qy * px + qz * pw;
        if (rw < 0) { rx = -rx; ry = -ry; rz = -rz; }
        Rot[j * 3] = 2 * rx; Rot[j * 3 + 1] = 2 * ry; Rot[j * 3 + 2] = 2 * rz;
      }
    }
    // constraint values, Jacobian pieces and blocks
    for (let j = s0; j < m; j++) {
      const b6 = j * 6, b36 = j * 36, g = j * 9;
      const l = this.restLen[j], o0 = j * 3, o1 = o0 + 3;
      const wj = w[j], wj1 = w[j + 1], wqj = wqOf(j), wqn = j < m - 1 ? wqOf(j + 1) : 0;
      const dx = D3[o0], dy = D3[o0 + 1], dz = D3[o0 + 2];
      for (let t = 0; t < 36; t++) D[b36 + t] = 0;
      // stretch-shear rows
      const ssLive = wj || wj1 || wqj;
      if (ssLive) {
        Y[b6] = -((x[o1] - x[o0]) / l - dx);
        Y[b6 + 1] = -((x[o1 + 1] - x[o0 + 1]) / l - dy);
        Y[b6 + 2] = -((x[o1 + 2] - x[o0 + 2]) / l - dz);
        // (W_j + W_j+1) / l^2 + alpha + wq (I - d d^T)
        const il2 = 1 / (l * l), wa = j * 9, wb = wa + 9;
        for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) {
          D[b36 + a * 6 + c] = (Wm[wa + a * 3 + c] + Wm[wb + a * 3 + c]) * il2 - wqj * D3[o0 + a] * D3[o0 + c];
        }
        D[b36] += aS + wqj; D[b36 + 7] += aS + wqj; D[b36 + 14] += aS + wqj;
      } else {
        Y[b6] = Y[b6 + 1] = Y[b6 + 2] = 0; D[b36] = D[b36 + 7] = D[b36 + 14] = 1;
      }
      // bend-twist rows (joint j, j+1)
      const btLive = j < m - 1 && (wqj || wqn);
      if (btLive) {
        const pa = j * 4, pb = pa + 4;
        const aw = q[pa], ax = -q[pa + 1], ay = -q[pa + 2], az = -q[pa + 3];
        const bw = q[pb], bx = q[pb + 1], by = q[pb + 2], bz = q[pb + 3];
        let ow = aw * bw - ax * bx - ay * by - az * bz;
        let ox = aw * bx + ax * bw + ay * bz - az * by;
        let oy = aw * by - ax * bz + ay * bw + az * bx;
        let oz = aw * bz + ax * by - ay * bx + az * bw;
        const rw = this.rest[j * 4], rx = this.rest[j * 4 + 1], ry = this.rest[j * 4 + 2], rz = this.rest[j * 4 + 3];
        if (ow * rw + ox * rx + oy * ry + oz * rz < 0) { ow = -ow; ox = -ox; oy = -oy; oz = -oz; }
        const a3 = j * 3;
        // G = 0.5 (ow I - [o]x) R_j^T ;  (ow I - [o]x) = [[ow, oz, -oy], [-oz, ow, ox], [oy, -ox, ow]]
        const r = j * 9;
        const m00 = ow, m01 = oz, m02 = -oy, m10 = -oz, m11 = ow, m12 = ox, m20 = oy, m21 = -ox, m22 = ow;
        for (let c = 0; c < 3; c++) {
          const r0 = R[r + c * 3], r1 = R[r + c * 3 + 1], r2 = R[r + c * 3 + 2]; // row c of R = column c of R^T
          G[g + c] = 0.5 * (m00 * r0 + m01 * r1 + m02 * r2);
          G[g + 3 + c] = 0.5 * (m10 * r0 + m11 * r1 + m12 * r2);
          G[g + 6 + c] = 0.5 * (m20 * r0 + m21 * r1 + m22 * r2);
        }
        // damping terms (see the top of this function). Twist row (2, about d3): gamS only. Bending rows (0, 1): gamS
        // on the shape change, plus gamE on the shape change less fol times the change of where a free tip's bend
        // would be (_leverReference), projected on the joint's bend axis n (body frame) by P = w n n^T + (1 - w) I,
        // w going to 0 for a near-straight joint.
        // Implicit form: the two rows are scaled by Mi = ((1 + gamS) I + gamE P)^-1 as a 2x2 block.
        let v0 = 0, v1 = 0, v2 = 0, mi00 = scT, mi01 = 0, mi11 = scT;
        if (damped) {
          const e0 = Rot[a3 + 3] - Rot[a3], e1 = Rot[a3 + 4] - Rot[a3 + 1], e2 = Rot[a3 + 5] - Rot[a3 + 2];
          const j0 = G[g] * e0 + G[g + 1] * e1 + G[g + 2] * e2, j1 = G[g + 3] * e0 + G[g + 4] * e1 + G[g + 5] * e2;
          v0 = gamS * j0; v1 = gamS * j1;
          v2 = gamS * (G[g + 6] * e0 + G[g + 7] * e1 + G[g + 8] * e2);
          if (gamE) {
            const u0 = j0 - fol * DR[j], u1 = j1; // (the rest shape only ever bends about the joint's x axis)
            const nb = Math.sqrt(ox * ox + oy * oy), wn = nb / (nb + RELEASE_AXIS_EPS);
            const n0 = nb > 0 ? ox / nb : 1, n1 = nb > 0 ? oy / nb : 0, un = (u0 * n0 + u1 * n1) * wn;
            v0 += gamE * (un * n0 + (1 - wn) * u0); v1 += gamE * (un * n1 + (1 - wn) * u1);
            const aPar = 1 / (1 + gamS + gamE), aPerp = 1 / (1 + gamS + gamE * (1 - wn)), dA = aPar - aPerp;
            mi00 = aPerp + dA * n0 * n0; mi01 = dA * n0 * n1; mi11 = aPerp + dA * n1 * n1;
          }
        }
        const r0 = -(ox - rx) - v0, r1 = -(oy - ry) - v1;
        Y[b6 + 3] = mi00 * r0 + mi01 * r1;
        Y[b6 + 4] = mi01 * r0 + mi11 * r1;
        Y[b6 + 5] = (-(oz - rz) - v2) * scT;
        // BT-BT = (wq_j + wq_j+1) G G^T + alpha / dt^2
        const ws = wqj + wqn;
        for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) {
          D[b36 + (3 + a) * 6 + 3 + c] = ws * (G[g + a * 3] * G[g + c * 3] + G[g + a * 3 + 1] * G[g + c * 3 + 1] + G[g + a * 3 + 2] * G[g + c * 3 + 2]);
        }
        // Mi alpha, with alpha = diag(in-plane, sideways): the bending section is stiffer sideways, so this 2x2 is not
        // symmetric when the damping couples the rows (mi01); inv6 and the elimination take a general diagonal block
        D[b36 + 21] += (aB[a3] / dt2) * mi00; D[b36 + 22] += (aB[a3 + 1] / dt2) * mi01;
        D[b36 + 27] += (aB[a3] / dt2) * mi01; D[b36 + 28] += (aB[a3 + 1] / dt2) * mi11;
        D[b36 + 35] += (aB[a3 + 2] / dt2) * scT;
        // SS-BT = -wq_j [d]x G^T, only when the stretch-shear rows are live
        if (ssLive && wqj) {
          for (let c = 0; c < 3; c++) {
            const g0 = G[g + c * 3], g1 = G[g + c * 3 + 1], g2 = G[g + c * 3 + 2];
            // ([d]x g) = d x g
            const v0 = dy * g2 - dz * g1, v1 = dz * g0 - dx * g2, v2 = dx * g1 - dy * g0;
            D[b36 + 3 + c] = -wqj * v0; D[b36 + 9 + c] = -wqj * v1; D[b36 + 15 + c] = -wqj * v2;
            D[b36 + (3 + c) * 6] = -wqj * v0; D[b36 + (3 + c) * 6 + 1] = -wqj * v1; D[b36 + (3 + c) * 6 + 2] = -wqj * v2;
          }
        }
      } else {
        for (let t = 0; t < 9; t++) G[g + t] = 0;
        Y[b6 + 3] = Y[b6 + 4] = Y[b6 + 5] = 0; D[b36 + 21] = D[b36 + 28] = D[b36 + 35] = 1;
      }
    }
    // off-diagonal blocks U_j = A(block j, block j+1)
    for (let j = s0; j < m - 1; j++) {
      const b36 = j * 36, g = j * 9, gn = g + 9;
      for (let t = 0; t < 36; t++) U[b36 + t] = 0;
      const wn = w[j + 1], wqn = wqOf(j + 1);
      const ssA = w[j] || w[j + 1] || wqOf(j), ssB = w[j + 1] || w[j + 2] || wqn;
      if (ssA && ssB && wn) {
        const c = -1 / (this.restLen[j] * this.restLen[j + 1]), wo = (j + 1) * 9;
        for (let a = 0; a < 3; a++) for (let cc = 0; cc < 3; cc++) U[b36 + a * 6 + cc] = c * Wm[wo + a * 3 + cc];
      }
      if (!wqn) continue;
      // BT_j - SS_j+1 = -wq_j+1 G_j [d_j+1]x  (only if SS_j+1 live, which it is when wq_j+1 > 0)
      const ex = D3[(j + 1) * 3], ey = D3[(j + 1) * 3 + 1], ez = D3[(j + 1) * 3 + 2];
      for (let a = 0; a < 3; a++) {
        const g0 = G[g + a * 3], g1 = G[g + a * 3 + 1], g2 = G[g + a * 3 + 2];
        // row a of G [e]x: [e]x = [[0,-ez,ey],[ez,0,-ex],[-ey,ex,0]]
        U[b36 + (3 + a) * 6] = -wqn * (g1 * ez - g2 * ey);
        U[b36 + (3 + a) * 6 + 1] = -wqn * (-g0 * ez + g2 * ex);
        U[b36 + (3 + a) * 6 + 2] = -wqn * (g0 * ey - g1 * ex);
      }
      // BT_j - BT_j+1 = -wq_j+1 G_j G_j+1^T (zero if joint j+1 is a dummy: G_j+1 is zeroed)
      for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) {
        U[b36 + (3 + a) * 6 + 3 + c] = -wqn * (G[g + a * 3] * G[gn + c * 3] + G[g + a * 3 + 1] * G[gn + c * 3 + 1] + G[g + a * 3 + 2] * G[gn + c * 3 + 2]);
      }
    }
    // block Thomas, forward: D'_j = D_j - U_j-1^T inv(D'_j-1) U_j-1,  y_j -= U_j-1^T inv(D'_j-1) y_j-1. The upper right
    // 3x3 of every U is zero (a joint's stretch-shear rows do not see the next joint's bending), so those terms are left out
    inv6(D, s0 * 36, Inv, s0 * 36);
    for (let j = s0 + 1; j < m; j++) {
      const up = (j - 1) * 36, b36 = j * 36, y0 = (j - 1) * 6;
      // M = U_{j-1}^T Inv_{j-1}
      for (let a = 0; a < 6; a++) {
        const u0 = U[up + a], u1 = U[up + 6 + a], u2 = U[up + 12 + a], u3 = U[up + 18 + a], u4 = U[up + 24 + a], u5 = U[up + 30 + a], o = a * 6;
        if (a < 3) for (let c = 0; c < 6; c++) M[o + c] = u0 * Inv[up + c] + u1 * Inv[up + 6 + c] + u2 * Inv[up + 12 + c] + u3 * Inv[up + 18 + c] + u4 * Inv[up + 24 + c] + u5 * Inv[up + 30 + c];
        else for (let c = 0; c < 6; c++) M[o + c] = u3 * Inv[up + 18 + c] + u4 * Inv[up + 24 + c] + u5 * Inv[up + 30 + c];
      }
      for (let a = 0; a < 6; a++) {
        const o = a * 6, m0 = M[o], m1 = M[o + 1], m2 = M[o + 2], m3 = M[o + 3], m4 = M[o + 4], m5 = M[o + 5];
        Y[j * 6 + a] -= m0 * Y[y0] + m1 * Y[y0 + 1] + m2 * Y[y0 + 2] + m3 * Y[y0 + 3] + m4 * Y[y0 + 4] + m5 * Y[y0 + 5];
        for (let c = 0; c < 3; c++) T[o + c] = D[b36 + o + c] - (m0 * U[up + c] + m1 * U[up + 6 + c] + m2 * U[up + 12 + c] + m3 * U[up + 18 + c] + m4 * U[up + 24 + c] + m5 * U[up + 30 + c]);
        for (let c = 3; c < 6; c++) T[o + c] = D[b36 + o + c] - (m3 * U[up + 18 + c] + m4 * U[up + 24 + c] + m5 * U[up + 30 + c]);
      }
      inv6(T, 0, Inv, b36);
    }
    // back substitution
    for (let j = m - 1; j >= s0; j--) {
      const b6 = j * 6, b36 = j * 36;
      let r0 = Y[b6], r1 = Y[b6 + 1], r2 = Y[b6 + 2], r3 = Y[b6 + 3], r4 = Y[b6 + 4], r5 = Y[b6 + 5];
      if (j < m - 1) {
        const l0 = DL[b6 + 6], l1 = DL[b6 + 7], l2 = DL[b6 + 8], l3 = DL[b6 + 9], l4 = DL[b6 + 10], l5 = DL[b6 + 11];
        r0 = r0 - U[b36] * l0 - U[b36 + 1] * l1 - U[b36 + 2] * l2;
        r1 = r1 - U[b36 + 6] * l0 - U[b36 + 7] * l1 - U[b36 + 8] * l2;
        r2 = r2 - U[b36 + 12] * l0 - U[b36 + 13] * l1 - U[b36 + 14] * l2;
        r3 = r3 - U[b36 + 18] * l0 - U[b36 + 19] * l1 - U[b36 + 20] * l2 - U[b36 + 21] * l3 - U[b36 + 22] * l4 - U[b36 + 23] * l5;
        r4 = r4 - U[b36 + 24] * l0 - U[b36 + 25] * l1 - U[b36 + 26] * l2 - U[b36 + 27] * l3 - U[b36 + 28] * l4 - U[b36 + 29] * l5;
        r5 = r5 - U[b36 + 30] * l0 - U[b36 + 31] * l1 - U[b36 + 32] * l2 - U[b36 + 33] * l3 - U[b36 + 34] * l4 - U[b36 + 35] * l5;
      }
      for (let a = 0; a < 6; a++) {
        const o = b36 + a * 6;
        DL[b6 + a] = Inv[o] * r0 + Inv[o + 1] * r1 + Inv[o + 2] * r2 + Inv[o + 3] * r3 + Inv[o + 4] * r4 + Inv[o + 5] * r5;
      }
    }
    // apply: dx_i = w_i (dl_SS(i-1) / l_(i-1) - dl_SS(i) / l_i)
    for (let i = s0; i <= m; i++) {
      const wi = w[i];
      if (!wi) continue;
      let ax = 0, ay = 0, az = 0;
      if (i - 1 >= s0) { const l = this.restLen[i - 1], b = (i - 1) * 6; ax += DL[b] / l; ay += DL[b + 1] / l; az += DL[b + 2] / l; }
      if (i < m) { const l = this.restLen[i], b = i * 6; ax -= DL[b] / l; ay -= DL[b + 1] / l; az -= DL[b + 2] / l; }
      const o9 = i * 9;
      x[i * 3] += Wm[o9] * ax + Wm[o9 + 1] * ay + Wm[o9 + 2] * az;
      x[i * 3 + 1] += Wm[o9 + 3] * ax + Wm[o9 + 4] * ay + Wm[o9 + 5] * az;
      x[i * 3 + 2] += Wm[o9 + 6] * ax + Wm[o9 + 7] * ay + Wm[o9 + 8] * az;
    }
    // guide: push carried by the first segment that has a kinematic proximal node
    if (!w[jd] && w[jd + 1]) {
      const b = jd * 6, gd = this.gd;
      this._guideImp += (DL[b] * gd[0] + DL[b + 1] * gd[1] + DL[b + 2] * gd[2]) / this.restLen[jd];
    }
    // dtheta_j = wq_j (dl_SS x d - G_j^T dl_BT_j + G_j-1^T dl_BT_j-1)
    for (let j = s0; j < m; j++) {
      const wqj = wqOf(j);
      if (!wqj) continue;
      const b = j * 6, g = j * 9, dx = D3[j * 3], dy = D3[j * 3 + 1], dz = D3[j * 3 + 2];
      const sx = DL[b], sy = DL[b + 1], sz = DL[b + 2];
      let tx = sy * dz - sz * dy, ty = sz * dx - sx * dz, tz = sx * dy - sy * dx;
      const l0 = DL[b + 3], l1 = DL[b + 4], l2 = DL[b + 5];
      tx -= G[g] * l0 + G[g + 3] * l1 + G[g + 6] * l2;
      ty -= G[g + 1] * l0 + G[g + 4] * l1 + G[g + 7] * l2;
      tz -= G[g + 2] * l0 + G[g + 5] * l1 + G[g + 8] * l2;
      if (j - 1 >= s0) {
        const gp = (j - 1) * 9, bp = (j - 1) * 6, p0 = DL[bp + 3], p1 = DL[bp + 4], p2 = DL[bp + 5];
        tx += G[gp] * p0 + G[gp + 3] * p1 + G[gp + 6] * p2;
        ty += G[gp + 1] * p0 + G[gp + 4] * p1 + G[gp + 7] * p2;
        tz += G[gp + 2] * p0 + G[gp + 5] * p1 + G[gp + 8] * p2;
      }
      tx *= wqj; ty *= wqj; tz *= wqj;
      // q = (1, t/2) q
      const o = j * 4, qw = q[o], qx = q[o + 1], qy = q[o + 2], qz = q[o + 3];
      const hx = 0.5 * tx, hy = 0.5 * ty, hz = 0.5 * tz;
      const nw = qw - hx * qx - hy * qy - hz * qz;
      const nx = qx + hx * qw + hy * qz - hz * qy;
      const ny = qy - hx * qz + hy * qw + hz * qx;
      const nz = qz + hx * qy - hy * qx + hz * qw;
      const nl = hyp4(nw, nx, ny, nz);
      q[o] = nw / nl; q[o + 1] = nx / nl; q[o + 2] = ny / nl; q[o + 3] = nz / nl;
    }
  },

  /**
   * Exact inextensibility for the dynamic part of the chain: one linearised solve of all segment-length
   * constraints together (symmetric tridiagonal system, Thomas algorithm), so a long chain does not shorten
   * when it is pushed against a blocked tip.
   */
  _projectLengths() {
    const x = this.x, w = this.w, m = this.m;
    let j0 = 0;
    while (j0 < m && w[j0] === 0 && w[j0 + 1] === 0) j0++;
    if (j0 >= m) return;
    const nx = this._nx, L = this._len, cp = this._cp, dp = this._dp, lam = this._lam;
    for (let j = j0; j < m; j++) {
      const o0 = j * 3, o1 = o0 + 3;
      const ex = x[o1] - x[o0], ey = x[o1 + 1] - x[o0 + 1], ez = x[o1 + 2] - x[o0 + 2];
      const l = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-9;
      L[j] = l; nx[o0] = ex / l; nx[o0 + 1] = ey / l; nx[o0 + 2] = ez / l;
    }
    // A lam = -C;  A_jj = w_j + w_j+1,  A_j,j+1 = -w_j+1 (n_j . n_j+1)
    for (let j = j0; j < m; j++) {
      const diag = w[j] + w[j + 1];
      const rhs = -(L[j] - this.restLen[j]);
      const lower = j > j0 ? -w[j] * (nx[(j - 1) * 3] * nx[j * 3] + nx[(j - 1) * 3 + 1] * nx[j * 3 + 1] + nx[(j - 1) * 3 + 2] * nx[j * 3 + 2]) : 0;
      const upper = j < m - 1 ? -w[j + 1] * (nx[j * 3] * nx[(j + 1) * 3] + nx[j * 3 + 1] * nx[(j + 1) * 3 + 1] + nx[j * 3 + 2] * nx[(j + 1) * 3 + 2]) : 0;
      const den = j > j0 ? diag - lower * cp[j - 1] : diag;
      cp[j] = upper / den;
      dp[j] = (rhs - (j > j0 ? lower * dp[j - 1] : 0)) / den;
    }
    lam[m - 1] = dp[m - 1];
    for (let j = m - 2; j >= j0; j--) lam[j] = dp[j] - cp[j] * lam[j + 1];
    if (w[j0] === 0) this._guideImp += lam[j0] * (nx[j0 * 3] * this.gd[0] + nx[j0 * 3 + 1] * this.gd[1] + nx[j0 * 3 + 2] * this.gd[2]);
    // dx_i = w_i (lam_i-1 n_i-1 - lam_i n_i)
    for (let i = j0; i < this.n; i++) {
      const wi = w[i];
      if (!wi) continue;
      const o = i * 3;
      let dx = 0, dy = 0, dz = 0;
      if (i - 1 >= j0) { const l = lam[i - 1], oo = (i - 1) * 3; dx += l * nx[oo]; dy += l * nx[oo + 1]; dz += l * nx[oo + 2]; }
      if (i < m) { const l = lam[i]; dx -= l * nx[o]; dy -= l * nx[o + 1]; dz -= l * nx[o + 2]; }
      x[o] += wi * dx; x[o + 1] += wi * dy; x[o + 2] += wi * dz;
    }
  }
};
