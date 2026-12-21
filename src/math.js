// Small vector and quaternion helpers on plain arrays, so the physics and anatomy run in Node
// without three.js. Vectors are [x, y, z]; quaternions are [w, x, y, z].

import { dsin, dcos, datan2 } from './dmath.js';

export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const addScaled = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a, b) => { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.sqrt(x * x + y * y + z * z); };
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function norm(a) {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}
export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const DEG = Math.PI / 180;

/** Any unit vector perpendicular to a (unit). */
export function perp(a) {
  const t = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return norm(cross(a, t));
}

/** Rotate vector v about unit axis k by angle (Rodrigues). */
export function rotateAxis(v, k, angle) {
  const c = dcos(angle), s = dsin(angle);
  const kv = cross(k, v), kd = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
}

/** Signed angle from a to b about unit axis n (a, b roughly perpendicular to n). */
export function signedAngle(a, b, n) {
  return datan2(dot(cross(a, b), n), dot(a, b));
}

// ---------------------------------------------------------------- quaternions [w, x, y, z]
export const qIdentity = () => [1, 0, 0, 0];
export function qMul(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}
export const qConj = (q) => [q[0], -q[1], -q[2], -q[3]];
export function qNorm(q) {
  const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
export function qAxisAngle(axis, angle) {
  const s = dsin(angle / 2);
  return [dcos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s];
}
/** Rotate vector v by unit quaternion q. */
export function qRotate(q, v) {
  const [w, x, y, z] = q;
  // t = 2 * cross(q.xyz, v)
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
/** Material frame axes of q: d1 = q e1, d2 = q e2, d3 = q e3. */
export const qD1 = (q) => qRotate(q, [1, 0, 0]);
export const qD2 = (q) => qRotate(q, [0, 1, 0]);
export const qD3 = (q) => qRotate(q, [0, 0, 1]);

/** Quaternion whose frame has the given orthonormal axes as columns (d1, d2, d3). */
export function qFromFrame(d1, d2, d3) {
  const m00 = d1[0], m01 = d2[0], m02 = d3[0];
  const m10 = d1[1], m11 = d2[1], m12 = d3[1];
  const m20 = d1[2], m21 = d2[2], m22 = d3[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [0.25 * s, (m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [(m21 - m12) / s, 0.25 * s, (m01 + m10) / s, (m02 + m20) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m02 - m20) / s, (m01 + m10) / s, 0.25 * s, (m12 + m21) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, 0.25 * s];
  }
  return qNorm(q);
}

/** Shortest-arc rotation taking unit a to unit b. */
export function qFromTo(a, b) {
  const d = dot(a, b);
  if (d < -0.999999) return qAxisAngle(perp(a), Math.PI);
  const c = cross(a, b);
  return qNorm([1 + d, c[0], c[1], c[2]]);
}

/** Wrap an angle in radians to (-pi, pi]. */
export function wrapPi(a) {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}
