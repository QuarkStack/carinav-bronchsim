// Single-constraint projections of the rod (stretch-shear, twist, lengths, bend-twist), split out of rod.js.
// Methods of ScopeRod, mixed into its prototype there.

import { qMul, qConj } from '../math.js';
import { dsin, dcos, datan2, hyp4 } from '../dmath.js';
import { N_PER_NEWTON } from './rod-units.js';

export const constraintMethods = {
  _stretchShear(j) {
    const i0 = j, i1 = j + 1;
    const w0 = this.w[i0], w1 = this.w[i1], wq = this.segDynamic[j] ? this.wq[j] : 0;
    if (w0 === 0 && w1 === 0 && wq === 0) return;
    const x = this.x, q = this.q, qo = j * 4, l = this.restLen[j];
    const qw = q[qo], qx = q[qo + 1], qy = q[qo + 2], qz = q[qo + 3];
    // d3 = q e3
    const d3x = 2 * (qx * qz + qw * qy), d3y = 2 * (qy * qz - qw * qx), d3z = qw * qw - qx * qx - qy * qy + qz * qz;
    const o0 = i0 * 3, o1 = i1 * 3;
    const cx = (x[o1] - x[o0]) / l - d3x, cy = (x[o1 + 1] - x[o0 + 1]) / l - d3y, cz = (x[o1 + 2] - x[o0 + 2]) / l - d3z;
    const W = (w0 + w1) / (l * l) + 4 * wq + this.alphaStretch / (this.dt * this.dt);
    const sx = cx / W, sy = cy / W, sz = cz / W; // = -dlambda
    // positions
    if (w0) { x[o0] += w0 * sx / l; x[o0 + 1] += w0 * sy / l; x[o0 + 2] += w0 * sz / l; }
    if (w1) { x[o1] -= w1 * sx / l; x[o1 + 1] -= w1 * sy / l; x[o1 + 2] -= w1 * sz / l; }
    if (!w0 && w1) this._guideImp -= (sx * this.gd[0] + sy * this.gd[1] + sz * this.gd[2]) / l;
    // orientation: dq = 2 wq (0, s) * (q * conj(e3)); q * conj(e3) = (qz, -qy, qx, -qw)
    if (wq) {
      const aw = qz, ax = -qy, ay = qx, az = -qw;
      // (0, s) * (aw, ax, ay, az)
      const rw = -sx * ax - sy * ay - sz * az;
      const rx = sx * aw + sy * az - sz * ay;
      const ry = -sx * az + sy * aw + sz * ax;
      const rz = sx * ay - sy * ax + sz * aw;
      const f = 2 * wq;
      q[qo] += f * rw; q[qo + 1] += f * rx; q[qo + 2] += f * ry; q[qo + 3] += f * rz;
      const nl = hyp4(q[qo], q[qo + 1], q[qo + 2], q[qo + 3]);
      q[qo] /= nl; q[qo + 1] /= nl; q[qo + 2] /= nl; q[qo + 3] /= nl;
    }
  },

  /**
   * Exact twist solve along the chain (tridiagonal, compliance from GJ): handle roll reaches the tip at once and
   * twist stored by a bent tip in a curved airway is carried back to the handle, instead of diffusing slowly
   * through Gauss-Seidel sweeps.
   */
  _projectTwist() {
    const m = this.m, q = this.q, dt2 = this.dt * this.dt;
    let j0 = 0;
    while (j0 < m && !this.segDynamic[j0]) j0++;
    if (j0 >= m) return;
    const k0 = Math.max(j0 - 1, 0), kn = m - 1; // pairs k0 .. kn-1 (segments k, k+1)
    if (kn - k0 < 1) return;
    const e = this._tw || (this._tw = new Float64Array(m)), cp = this._cp, dp = this._dp, lam = this._lam;
    const wOf = (j) => (this.segDynamic[j] ? 1 / this.Iz[j] : 0);
    for (let k = k0; k < kn; k++) {
      const a = k * 4, b = (k + 1) * 4;
      // om = conj(q_a) q_b: we need only w and z
      const aw = q[a], ax = -q[a + 1], ay = -q[a + 2], az = -q[a + 3];
      const bw = q[b], bx = q[b + 1], by = q[b + 2], bz = q[b + 3];
      let ow = aw * bw - ax * bx - ay * by - az * bz;
      let oz = aw * bz + ax * by - ay * bx + az * bw;
      if (ow < 0) { ow = -ow; oz = -oz; }
      e[k] = 2 * datan2(oz, ow); // rest twist is zero for every pair
    }
    for (let k = k0; k < kn; k++) {
      const wa = wOf(k), wb = wOf(k + 1);
      const at = (this.pairLen[k] / (this.GJ * N_PER_NEWTON)) / dt2;
      const diag = wa + wb + at;
      const lower = k > k0 ? -wa : 0, upper = k < kn - 1 ? -wb : 0;
      const den = k > k0 ? diag - lower * cp[k - 1] : diag;
      cp[k] = upper / den;
      dp[k] = (-e[k] - (k > k0 ? lower * dp[k - 1] : 0)) / den;
    }
    lam[kn - 1] = dp[kn - 1];
    for (let k = kn - 2; k >= k0; k--) lam[k] = dp[k] - cp[k] * lam[k + 1];
    // dphi_j = w_j (lam_j-1 - lam_j), applied about the segment's own axis (right multiplication by a z rotation)
    for (let j = k0; j < m; j++) {
      const wj = wOf(j);
      if (!wj) continue;
      const d = wj * ((j - 1 >= k0 ? lam[j - 1] : 0) - (j < kn ? lam[j] : 0));
      if (d === 0) continue;
      const c = dcos(d / 2), sn = dsin(d / 2), o = j * 4;
      const qw = q[o], qx = q[o + 1], qy = q[o + 2], qz = q[o + 3];
      q[o] = qw * c - qz * sn; q[o + 1] = qx * c + qy * sn; q[o + 2] = qy * c - qx * sn; q[o + 3] = qz * c + qw * sn;
    }
  },

  /**
   * Exact inextensibility for the dynamic part of the chain: one linearised solve of all segment-length
   * constraints together (symmetric tridiagonal system, Thomas algorithm). Gauss-Seidel alone lets a long
   * chain shorten when pushed against a blocked tip; this removes that.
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
  },

  _bendTwist(k) {
    const j0 = k, j1 = k + 1;
    const wa = this.segDynamic[j0] ? this.wq[j0] : 0, wb = this.segDynamic[j1] ? this.wq[j1] : 0;
    if (wa === 0 && wb === 0) return;
    const q = this.q, oa = j0 * 4, ob = j1 * 4;
    const a = [q[oa], q[oa + 1], q[oa + 2], q[oa + 3]], b = [q[ob], q[ob + 1], q[ob + 2], q[ob + 3]];
    const om = qMul(qConj(a), b);
    const r0 = this.rest[k * 4], r1 = this.rest[k * 4 + 1], r2 = this.rest[k * 4 + 2], r3 = this.rest[k * 4 + 3];
    // double cover: pick the closer of omega - rest and omega + rest
    let c0 = om[0] - r0, c1 = om[1] - r1, c2 = om[2] - r2, c3 = om[3] - r3;
    const p0 = om[0] + r0, p1 = om[1] + r1, p2 = om[2] + r2, p3 = om[3] + r3;
    if (c0 * c0 + c1 * c1 + c2 * c2 + c3 * c3 > p0 * p0 + p1 * p1 + p2 * p2 + p3 * p3) { c1 = p1; c2 = p2; c3 = p3; }
    const dt2 = this.dt * this.dt, W = wa + wb;
    const al = this.alphaBT;
    const s1 = c1 / (W + al[k * 3] / dt2), s2 = c2 / (W + al[k * 3 + 1] / dt2), s3 = c3 / (W + al[k * 3 + 2] / dt2);
    // corr_a = wa * b * (0, s); corr_b = -wb * a * (0, s)
    if (wa) {
      const r = qMul(b, [0, s1, s2, s3]);
      for (let t = 0; t < 4; t++) q[oa + t] += wa * r[t];
      const nl = hyp4(q[oa], q[oa + 1], q[oa + 2], q[oa + 3]);
      for (let t = 0; t < 4; t++) q[oa + t] /= nl;
    }
    if (wb) {
      const r = qMul(a, [0, s1, s2, s3]);
      for (let t = 0; t < 4; t++) q[ob + t] -= wb * r[t];
      const nl = hyp4(q[ob], q[ob + 1], q[ob + 2], q[ob + 3]);
      for (let t = 0; t < 4; t++) q[ob + t] /= nl;
    }
  }
};
