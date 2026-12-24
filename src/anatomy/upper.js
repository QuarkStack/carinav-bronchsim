// Upper airway for the mouth start (milestone 4 step 1b): a low-detail analytic model from the bite block to the
// top of the trachea, sized from published adult measurements (data/anatomy/upper-airway.v0.1.json, which cites
// them and marks the estimates). It is built in a laryngeal frame tied to the trachea of the airway it joins:
//   origin G = centre of the glottis, the subglottis length above the top of the trachea
//   a = up the larynx (opposite the trachea's direction), p = posterior (perpendicular to a, in the sagittal
//   plane), x = patient left (p x a).
// Lumen pieces (unioned): the oral and pharyngeal tube (bite block, mouth, the bend behind the tongue base, the
// oropharynx and hypopharynx, ending blind as the closed oesophageal inlet), the laryngeal tube (vestibule,
// glottis, subglottis, into the trachea), two piriform pockets and the valleculae. Tissue pieces (cut out): the
// epiglottis, the aryepiglottic folds, the median glossoepiglottic fold, the wall between the larynx and the
// post-cricoid hypopharynx, and the vocal cords with the false cords above them (folds.js), which move. In a relaxed throat
// the front of all this, the tongue and the epiglottis, also falls back towards the back wall (`fall`, scope/throat.js).
// phi(p) is negative inside, like the bronchial field, and leaves an approximate unit gradient (the leading
// piece's) for the contact fast path. Deterministic: only + - * / and sqrt, and dmath for trig at build time.

import { dsin, dcos } from '../dmath.js';
import { dot, cross, norm, sub, smoothstep } from '../math.js';
import { Fold } from './folds.js';

const DEG = Math.PI / 180;

/**
 * Where a relaxed throat falls back, in mm above the glottis: not at all up to the first height, wholly from the second to the
 * third, and not at all from the fourth. The epiglottis hinges on its stalk and the larynx keeps its place.
 */
export const FALLS = [14, 32, 46, 66];
/** The same rule for the wall's shaders (after FOLD_GLSL, which has the larynx's frame): how much of the fall there is at a height, and where it takes a point of the wall. */
export const FALL_GLSL = /* glsl */ `
uniform float uFall; // how far a relaxed throat has fallen back (mm)
vec2 sagAt(float a) { return clamp(vec2((a - ${FALLS[0].toFixed(1)}) / ${(FALLS[1] - FALLS[0]).toFixed(1)}, (${FALLS[3].toFixed(1)} - a) / ${(FALLS[3] - FALLS[2]).toFixed(1)}), 0.0, 1.0); }
float sag(float a) { vec2 t = sagAt(a), s = t * t * (3.0 - 2.0 * t); return s.x * s.y; }
void fallBack(inout vec3 at, inout vec3 normal) {
  float a = dot(at - uGlottis, uLarynxUp);
  vec2 t = sagAt(a), s = t * t * (3.0 - 2.0 * t), d = 6.0 * t * (1.0 - t) / vec2(${(FALLS[1] - FALLS[0]).toFixed(1)}, ${(FALLS[3] - FALLS[2]).toFixed(1)});
  at += uLarynxBack * (uFall * s.x * s.y);
  normal = normalize(normal - uLarynxUp * (uFall * (d.x * s.y - d.y * s.x) * dot(normal, uLarynxBack)));
}`;

/** How far behind the front teeth the drawn mouth begins (mm). */
export const MOUTH_FRONT = 1.5;

/** The upper airway data file (sizes, sources and model settings), relative to sim/. */
export const UPPER_FILE = 'data/anatomy/upper-airway.v0.1.json';

/** Ellipse (ellipsoid where z, the overshoot past a tube's end, is not 0) distance, negative inside (Quilez's
 *  approximation: exact for circles, close near the wall). g gets the local unit gradient. */
function ellDist(x, y, z, ax, ay, az, g) {
  const k0 = Math.sqrt((x / ax) * (x / ax) + (y / ay) * (y / ay) + (z / az) * (z / az));
  const gx = x / (ax * ax), gy = y / (ay * ay), gz = z / (az * az);
  const k1 = Math.sqrt(gx * gx + gy * gy + gz * gz);
  if (k1 < 1e-12) { g[0] = 0; g[1] = 1; g[2] = 0; return -Math.min(ax, ay); }
  g[0] = gx / k1; g[1] = gy / k1; g[2] = gz / k1;
  return k0 * (k0 - 1) / k1;
}

/** Rounded box distance at local (x, y, z) with half sizes (bx, by, bz) and corner radius r. g: local gradient. */
function boxDist(x, y, z, bx, by, bz, r, g) {
  const qx = Math.abs(x) - (bx - r), qy = Math.abs(y) - (by - r), qz = Math.abs(z) - (bz - r);
  const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0, mz = qz > 0 ? qz : 0;
  const out = Math.sqrt(mx * mx + my * my + mz * mz);
  if (out > 1e-9) { g[0] = (mx / out) * (x < 0 ? -1 : 1); g[1] = (my / out) * (y < 0 ? -1 : 1); g[2] = (mz / out) * (z < 0 ? -1 : 1); return out - r; }
  // inside: the face nearest
  if (qx >= qy && qx >= qz) { g[0] = x < 0 ? -1 : 1; g[1] = 0; g[2] = 0; return qx - r; }
  if (qy >= qz) { g[0] = 0; g[1] = y < 0 ? -1 : 1; g[2] = 0; return qy - r; }
  g[0] = 0; g[1] = 0; g[2] = z < 0 ? -1 : 1; return qz - r;
}

/**
 * A tube swept along a smooth curve: a uniform cubic B-spline on closely spaced points, with an elliptical
 * cross-section (lateral half-width ax along the frame's x axis, the other half-width ay at right angles to it and
 * to the tube) that changes along its length; both ends closed by half-ellipsoids. pts: world points; sizes:
 * [ax, ay] per point. The nearest point on the curve is found on the polyline, then refined with a few Newton
 * steps on the spline, so the wall has no crease at the points (a crease shades as a ring).
 */
class SweptTube {
  /** sizeFn(s, out), optional: the section at arc length s + s0 along the tube, used in place of the per-point sizes
   *  (a size that changes fast, sampled per point, puts a kink in the wall at each point). */
  constructor(pts, sizes, lateral, name, sizeFn = null, s0 = 0) {
    this.name = name;
    this.sizeFn = sizeFn; this.s0 = s0; this._sz = [0, 0];
    this.n = pts.length;
    this.P = pts; this.S = sizes;
    this.T = []; this.len = []; this.s = [0];
    for (let i = 0; i < this.n - 1; i++) {
      const d = sub(pts[i + 1], pts[i]);
      const l = Math.sqrt(dot(d, d));
      this.T.push(d.map((c) => c / l)); this.len.push(l);
      this.s.push(this.s[i] + l);
    }
    this.total = this.s[this.n - 1];
    this.lateral = lateral;
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.n; i++) {
      const r = Math.max(sizes[i][0], sizes[i][1]) + 2;
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pts[i][k] - r); hi[k] = Math.max(hi[k], pts[i][k] + r); }
    }
    this.lo = lo; this.hi = hi;
    this._g = [0, 0, 0]; this._c = [0, 0, 0]; this._d1 = [0, 0, 0]; this._d2 = [0, 0, 0];
    this.lastS = 0; // arc length of the nearest point after dist()
    // the points with a mirrored point past each end (so the spline runs straight on at the ends), flat
    const n = this.n, PP = new Float64Array((n + 2) * 3);
    for (let j = -1; j <= n; j++) for (let k = 0; k < 3; k++) {
      PP[(j + 1) * 3 + k] = j < 0 ? 2 * pts[0][k] - pts[1][k] : j > n - 1 ? 2 * pts[n - 1][k] - pts[n - 2][k] : pts[j][k];
    }
    this.PP = PP;
    // segments in blocks of 8 with a bounding sphere each, to skip far ones in the nearest-segment search
    this.blocks = [];
    for (let i0 = 0; i0 < n - 1; i0 += 8) {
      const i1 = Math.min(n - 1, i0 + 8), c = [0, 0, 0];
      for (let j = i0; j <= i1; j++) for (let k = 0; k < 3; k++) c[k] += pts[j][k] / (i1 - i0 + 1);
      let r = 0;
      for (let j = i0; j <= i1; j++) r = Math.max(r, Math.hypot(pts[j][0] - c[0], pts[j][1] - c[1], pts[j][2] - c[2]));
      this.blocks.push({ i0, i1, c, r });
    }
    this._last = 0; // the nearest segment last time: tried first, so most blocks are skipped
  }

  /** Squared distance from q to segment i, and its clamped parameter in _bt. */
  _seg(q, i) {
    const P = this.P[i], T = this.T[i];
    const px = q[0] - P[0], py = q[1] - P[1], pz = q[2] - P[2];
    let t = px * T[0] + py * T[1] + pz * T[2];
    t = t < 0 ? 0 : t > this.len[i] ? this.len[i] : t;
    this._bt = t;
    const dx = px - T[0] * t, dy = py - T[1] * t, dz = pz - T[2] * t;
    return dx * dx + dy * dy + dz * dz;
  }

  /**
   * Spline position, first and second derivative at parameter t (0..n-1) into _c, _d1, _d2: a uniform cubic
   * B-spline on the points, which has no jump in curvature at a point (a jump there, with a section that changes
   * size, still bends the wall) and lies within hundredths of a millimetre of points this close together.
   */
  _eval(t) {
    let i = Math.floor(t);
    if (i > this.n - 2) i = this.n - 2;
    if (i < 0) i = 0;
    const u = t - i, u2 = u * u, u3 = u2 * u, v = 1 - u;
    const b0 = v * v * v / 6, b1 = (3 * u3 - 6 * u2 + 4) / 6, b2 = (-3 * u3 + 3 * u2 + 3 * u + 1) / 6, b3 = u3 / 6;
    const e0 = -v * v / 2, e1 = (3 * u2 - 4 * u) / 2, e2 = (-3 * u2 + 2 * u + 1) / 2, e3 = u2 / 2;
    const f0 = v, f1 = 3 * u - 2, f2 = 1 - 3 * u, f3 = u;
    const c = this._c, d1 = this._d1, d2 = this._d2, PP = this.PP, o = i * 3; // PP[o] is point i - 1
    for (let k = 0; k < 3; k++) {
      const p0 = PP[o + k], p1 = PP[o + 3 + k], p2 = PP[o + 6 + k], p3 = PP[o + 9 + k];
      c[k] = b0 * p0 + b1 * p1 + b2 * p2 + b3 * p3;
      d1[k] = e0 * p0 + e1 * p1 + e2 * p2 + e3 * p3;
      d2[k] = f0 * p0 + f1 * p1 + f2 * p2 + f3 * p3;
    }
    return i;
  }

  /** Arc length at spline parameter t: the same B-spline on the points' arc lengths, so it is smooth through a point. */
  _arc(t) {
    const S = this.s, n = this.n;
    let i = Math.floor(t);
    if (i > n - 2) i = n - 2;
    if (i < 0) i = 0;
    const u = t - i, u2 = u * u, u3 = u2 * u, v = 1 - u;
    const s0 = i > 0 ? S[i - 1] : 2 * S[0] - S[1], s1 = S[i], s2 = S[i + 1], s3 = i + 2 < n ? S[i + 2] : 2 * S[n - 1] - S[n - 2];
    return (v * v * v * s0 + (3 * u3 - 6 * u2 + 4) * s1 + (-3 * u3 + 3 * u2 + 3 * u + 1) * s2 + u3 * s3) / 6;
  }

  /** The place on its middle line s mm from its first point, and the way it runs there. */
  at(s) {
    let i = 0;
    while (i < this.n - 2 && s > this.s[i + 1]) i++;
    return { pos: this.P[i].map((c, k) => c + this.T[i][k] * (s - this.s[i])), dir: this.T[i] };
  }

  /** Distance (negative inside) and world gradient in g. open: with its front left open, the side walls running straight on. */
  dist(q, g, open = false) {
    // nearest point on the polyline: last time's segment first, then the blocks that could hold a nearer one
    let bi = this._last, best = this._seg(q, bi), bt = this._bt;
    for (const B of this.blocks) {
      const cx = q[0] - B.c[0], cy = q[1] - B.c[1], cz = q[2] - B.c[2];
      const lb = Math.sqrt(cx * cx + cy * cy + cz * cz) - B.r;
      if (lb > 0 && lb * lb >= best) continue;
      for (let i = B.i0; i < B.i1; i++) {
        const d2 = this._seg(q, i);
        if (d2 < best || (d2 === best && i < bi)) { best = d2; bi = i; bt = this._bt; }
      }
    }
    this._last = bi;
    // refine on the spline (Newton on the squared distance), staying near that segment
    const tMin = Math.max(0, bi - 1), tMax = Math.min(this.n - 1, bi + 2);
    let t = bi + bt / this.len[bi];
    const c = this._c, d1 = this._d1, d2 = this._d2;
    for (let it = 0; it < 3; it++) {
      this._eval(t);
      const ex = c[0] - q[0], ey = c[1] - q[1], ez = c[2] - q[2];
      const f1 = ex * d1[0] + ey * d1[1] + ez * d1[2];
      const f2 = d1[0] * d1[0] + d1[1] * d1[1] + d1[2] * d1[2] + ex * d2[0] + ey * d2[1] + ez * d2[2];
      if (!(f2 > 1e-9)) break;
      let tn = t - f1 / f2;
      tn = tn < tMin ? tMin : tn > tMax ? tMax : tn;
      if (Math.abs(tn - t) < 1e-7) { t = tn; break; }
      t = tn;
    }
    const i = this._eval(t), u = t - i;
    let tl = Math.sqrt(d1[0] * d1[0] + d1[1] * d1[1] + d1[2] * d1[2]);
    const Tx = d1[0] / tl, Ty = d1[1] / tl, Tz = d1[2] / tl;
    const La = this.lateral, lt = La[0] * Tx + La[1] * Ty + La[2] * Tz;
    let Xx = La[0] - Tx * lt, Xy = La[1] - Ty * lt, Xz = La[2] - Tz * lt;
    tl = Math.sqrt(Xx * Xx + Xy * Xy + Xz * Xz); Xx /= tl; Xy /= tl; Xz /= tl;
    const Nx = Ty * Xz - Tz * Xy, Ny = Tz * Xx - Tx * Xz, Nz = Tx * Xy - Ty * Xx;
    const rx = q[0] - c[0], ry = q[1] - c[1], rz = q[2] - c[2];
    let ax, ay;
    const arc = this._arc(t);
    if (this.sizeFn) { const z = this.sizeFn(arc + this.s0, this._sz); ax = z[0]; ay = z[1]; }
    else { const a0 = this.S[i], a1 = this.S[i + 1]; ax = a0[0] + (a1[0] - a0[0]) * u; ay = a0[1] + (a1[1] - a0[1]) * u; }
    const lx = rx * Xx + ry * Xy + rz * Xz;
    let ly = rx * Nx + ry * Ny + rz * Nz;
    if (open && ly > 0) ly = 0;
    // overshoot past either end (0 along the tube), so the ends are rounded caps
    let lz = 0, sgn = 0;
    const along = rx * Tx + ry * Ty + rz * Tz;
    if (t <= 0 && along < 0) { lz = -along; sgn = -1; }
    else if (t >= this.n - 1 && along > 0) { lz = along; sgn = 1; }
    const lg = this._g;
    const d = ellDist(lx, ly, lz, ax, ay, Math.min(ax, ay), lg);
    g[0] = Xx * lg[0] + Nx * lg[1] + Tx * lg[2] * sgn;
    g[1] = Xy * lg[0] + Ny * lg[1] + Ty * lg[2] * sgn;
    g[2] = Xz * lg[0] + Nz * lg[1] + Tz * lg[2] * sgn;
    this.lastS = arc;
    return d;
  }
}

/**
 * Monotone cubic interpolation (Fritsch and Carlson) through keys [[x, y0, y1, ...], ...] sorted by x: smooth
 * sizes along a tube without the kinks of straight-line interpolation (a kink in a wall shades as a ring) and
 * without overshoot. Returns f(x, out) filling out with [y0, y1, ...]; constant past either end.
 */
function monotone(keys) {
  const n = keys.length, m = keys[0].length - 1, X = keys.map((k) => k[0]), tan = [];
  for (let c = 0; c < m; c++) {
    const y = keys.map((k) => k[c + 1]), d = [], t = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (X[i + 1] - X[i]));
    if (n > 1) { t[0] = d[0]; t[n - 1] = d[n - 2]; }
    for (let i = 1; i < n - 1; i++) t[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
      const a = t[i] / d[i], b = t[i + 1] / d[i], h = a * a + b * b;
      if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * d[i]; t[i + 1] = k * b * d[i]; }
    }
    tan.push(t);
  }
  return (x, out) => {
    if (n === 1 || x <= X[0]) { for (let c = 0; c < m; c++) out[c] = keys[0][c + 1]; return out; }
    if (x >= X[n - 1]) { for (let c = 0; c < m; c++) out[c] = keys[n - 1][c + 1]; return out; }
    let i = 0;
    while (x > X[i + 1]) i++;
    const h = X[i + 1] - X[i], u = (x - X[i]) / h, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = 3 * u2 - 2 * u3, h11 = u3 - u2;
    for (let c = 0; c < m; c++) out[c] = h00 * keys[i][c + 1] + h10 * h * tan[c][i] + h01 * keys[i + 1][c + 1] + h11 * h * tan[c][i + 1];
    return out;
  };
}

/**
 * A straight tube from p0 along dir, length len, whose section is two half-ellipses on a shared lateral axis: the
 * lateral half-width ax, and ahead/behind half-widths (ayN on the side of the frame's N, ayB on the other) that
 * change smoothly along it. keys: [[s, ax, ayN, ayB], ...] from p0. Both ends closed by half-ellipsoids. Being
 * straight, it has a single nearest axis point everywhere, however wide it is.
 */
class AxialTube {
  constructor(p0, dir, len, lateral, keys, name) {
    this.name = name; this.p0 = p0; this.T = dir; this.len = len;
    this.X = norm(sub(lateral, dir.map((c) => c * dot(lateral, dir))));
    this.N = cross(dir, this.X);
    this.size = monotone(keys);
    this._s = [0, 0, 0]; this._g = [0, 0, 0];
    const r = Math.max(...keys.map((k) => Math.max(k[1], k[2], k[3]))) + 2;
    const p1 = p0.map((c, k) => c + dir[k] * len);
    this.lo = [0, 1, 2].map((k) => Math.min(p0[k], p1[k]) - r);
    this.hi = [0, 1, 2].map((k) => Math.max(p0[k], p1[k]) + r);
    this.lastS = 0;
    this.round = keys.every((k) => k[1] === keys[0][1] && k[2] === k[1] && k[3] === k[1]) ? keys[0][1] : 0; // the radius, if it is a plain cylinder
    this.widest = r - 2;
  }

  /**
   * Distance (negative inside) and world gradient in g. From limit upwards the caller does not need it: Infinity. open:
   * with its front left open, the side walls running straight on.
   */
  dist(q, g, limit = Infinity, open = false) {
    const T = this.T, X = this.X, N = this.N, p0 = this.p0;
    const rx = q[0] - p0[0], ry = q[1] - p0[1], rz = q[2] - p0[2];
    const s = rx * T[0] + ry * T[1] + rz * T[2];
    if (-s - this.widest > limit || s - this.len - this.widest > limit) return Infinity; // well past an end
    const sc = s < 0 ? 0 : s > this.len ? this.len : s;
    const lx = rx * X[0] + ry * X[1] + rz * X[2];
    let ly = rx * N[0] + ry * N[1] + rz * N[2];
    if (open && ly > 0) ly = 0;
    if (this.round && lx * lx + ly * ly > (limit + this.round) * (limit + this.round) * 1.0001 && limit > -this.round) return Infinity;
    const sz = this.size(sc, this._s);
    const ay = ly >= 0 ? sz[1] : sz[2];
    let lz = 0, sgn = 0;
    if (s < 0) { lz = -s; sgn = -1; } else if (s > this.len) { lz = s - this.len; sgn = 1; }
    const lg = this._g;
    const d = ellDist(lx, ly, lz, sz[0], ay, Math.min(sz[0], ay), lg);
    g[0] = X[0] * lg[0] + N[0] * lg[1] + T[0] * lg[2] * sgn;
    g[1] = X[1] * lg[0] + N[1] * lg[1] + T[1] * lg[2] * sgn;
    g[2] = X[2] * lg[0] + N[2] * lg[1] + T[2] * lg[2] * sgn;
    this.lastS = sc;
    return d;
  }
}

/** Smooth union (polynomial smooth minimum) of two distances. */
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export const UPPER_REGIONS = {
  outside: 'Outside the mouth',
  oral: 'Mouth (oral cavity)',
  oropharynx: 'Oropharynx',
  hypopharynx: 'Hypopharynx',
  vallecula: 'Vallecula',
  'piriform-L': 'Left piriform fossa',
  'piriform-R': 'Right piriform fossa',
  oesophagus: 'Oesophageal inlet',
  larynx: 'Larynx (above the cords)',
  subglottis: 'Subglottis',
};

/** Path length of a polyline. */
function plen(pts) { let s = 0; for (let i = 1; i < pts.length; i++) { const d = sub(pts[i], pts[i - 1]); s += Math.sqrt(dot(d, d)); } return s; }

/**
 * Uniform Catmull-Rom curve through 2D stations, sampled about every `step` mm, so a tube swept along it has no
 * sharp joints. prev and next set the end tangents (default: straight on). extra: per-station values ([ax, ay])
 * interpolated linearly along each span. Returns { pts, vals, at } with at[k] = the sample index of station k.
 */
function catmull(st, step, prev = null, next = null, extra = null) {
  const n = st.length;
  const P = [prev || [2 * st[0][0] - st[1][0], 2 * st[0][1] - st[1][1]], ...st, next || [2 * st[n - 1][0] - st[n - 2][0], 2 * st[n - 1][1] - st[n - 2][1]]];
  const pts = [], vals = [], at = [];
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const m = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    at.push(pts.length);
    for (let k = 0; k < m; k++) {
      const t = k / m, t2 = t * t, t3 = t2 * t;
      pts.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3)));
      if (extra) vals.push(extra[i - 1].map((v, j) => v + (extra[i][j] - v) * t));
    }
  }
  at.push(pts.length); pts.push(st[n - 1].slice()); if (extra) vals.push(extra[n - 1].slice());
  return { pts, vals, at };
}

export class UpperAirway {
  /**
   * @param airway  built airway (tree.js): the trachea (root) sets the frame
   * @param data    parsed data/anatomy/upper-airway.v0.1.json
   */
  constructor(airway, data) {
    this.data = data;
    const S = data.sizes, M = data.model;
    const val = (k) => S[k].value;
    const tr = airway.byId[airway.root];
    const A = norm(tr.dir.map((c) => -c));
    const Y = [0, 1, 0];
    const Pv = norm(sub(Y, A.map((c) => c * dot(A, Y))));
    const L = cross(Pv, A); // patient left
    this.A = A; this.Pv = Pv; this.L = L;
    const sub0 = val('subglottis_length_mm');
    this.G = tr.start.map((c, k) => c + A[k] * sub0);
    this.trachea = { start: tr.start.slice(), id: tr.id };
    const W = (a, p, x = 0) => [0, 1, 2].map((k) => this.G[k] + A[k] * a + Pv[k] * p + L[k] * x);
    this.W = W;

    // ---- route from the incisors to the cords: oral straight, the bend behind the tongue base, down the
    // oropharynx, then a gentle S under the epiglottis into the larynx (tangent down the larynx at the cords)
    const bend = M.bend_deg * DEG, r = M.bend_radius_mm;
    const [aE, pE] = M.pharynx_top_ap; // end of the bend, behind the tongue base
    const C = [aE, pE - r];            // bend centre (a, p)
    const phiE = 90 * DEG, phiS = phiE - bend;
    const arcAt = (ph) => [C[0] + r * dcos(ph), C[1] + r * dsin(ph)];
    const head0 = [-dsin(phiS), dcos(phiS)]; // heading at the start of the bend (a, p): into the mouth
    const arcLen = r * bend;
    const [aD, pD] = M.pharynx_descent_end_ap;
    const bez = (t) => {
      const gp = M.route_glottis_p_mm ?? 0; // through the back of the glottis, where the gap is widest
      const P0 = [aD, pD], P1 = [aD * 2 / 3, pD], P2 = [aD / 3, gp], P3 = [0, gp];
      const u = 1 - t;
      return [0, 1].map((k) => u * u * u * P0[k] + 3 * u * u * t * P1[k] + 3 * u * t * t * P2[k] + t * t * t * P3[k]);
    };
    const bezPts = []; for (let k = 0; k <= 24; k++) bezPts.push(bez(k / 24));
    const descent = aE - aD; // straight down from the end of the bend
    const bezLen = plen(bezPts.map(([a, p]) => [a, p, 0]));
    const oralLen = val('incisors_to_cords_mm') - arcLen - descent - bezLen;
    if (!(oralLen > 10)) throw new Error('upper airway: route too short for the oral segment');
    const arcStart = arcAt(phiS);
    const inc = [arcStart[0] - head0[0] * oralLen, arcStart[1] - head0[1] * oralLen];
    this.oralLen = oralLen;
    this.incisors = W(inc[0], inc[1]);
    this.oralDir = norm(sub(W(arcStart[0], arcStart[1]), this.incisors));
    this.oralUp = this.entry().up;

    // route polyline (a, p) for tests and aids: incisors -> cords -> top of the trachea
    const route = [];
    const stepN = (n, f) => { for (let k = 0; k <= n; k++) route.push(f(k / n)); };
    stepN(Math.ceil(oralLen / 2), (t) => [inc[0] + (arcStart[0] - inc[0]) * t, inc[1] + (arcStart[1] - inc[1]) * t]);
    route.pop(); // the bend starts where the straight ends
    stepN(Math.ceil(arcLen / 2), (t) => arcAt(phiS + bend * t));
    route.push([aD, pD]);
    for (let k = 1; k <= 24; k++) route.push(bezPts[k]);
    route.push([-sub0, 0]);
    this.routeAP = route;
    this.route = route.map(([a, p]) => W(a, p));

    // ---- the oral and pharyngeal tube: from outside the bite block along the route to the end of the bend, then
    // down the back of the pharynx, ending blind behind the cricoid (closed oesophageal inlet)
    const st = M.u1_lower_ap; // [[a, p], ...] after the bend
    const u1 = [];
    const out0 = M.bite_block_outside_mm;
    for (let k = 0; k <= 5; k++) { const t = -out0 + (out0 * k) / 5; u1.push([inc[0] + head0[0] * t, inc[1] + head0[1] * t]); }
    const nO = Math.ceil(oralLen / 2);
    for (let k = 1; k <= nO; k++) { const t = k / nO; u1.push([inc[0] + (arcStart[0] - inc[0]) * t, inc[1] + (arcStart[1] - inc[1]) * t]); }
    const nA = Math.ceil(arcLen / 2);
    for (let k = 1; k <= nA; k++) u1.push(arcAt(phiS + (bend * k) / nA));
    // after the bend: a smooth curve through the lower stations, its first tangent along the end of the bend
    const lowerC = catmull([u1[u1.length - 1], ...st], 2, u1[u1.length - 2]);
    const stIdx = lowerC.at.slice(1).map((k) => u1.length - 1 + k);
    for (let k = 1; k < lowerC.pts.length; k++) u1.push(lowerC.pts[k]);
    // arc length of each point from the incisors, for the size stations
    const u1s = [];
    let acc = -out0;
    for (let k = 0; k < u1.length; k++) {
      if (k > 0) { const da = u1[k][0] - u1[k - 1][0], dp = u1[k][1] - u1[k - 1][1]; acc += Math.sqrt(da * da + dp * dp); }
      u1s.push(acc);
    }
    const sArcS = oralLen, sArcE = oralLen + arcLen;
    const sLower = stIdx.map((k) => u1s[k]);
    const keys = this._u1Keys(M, sArcS, sArcE, sLower);
    const sizeFn = monotone(keys);
    const sizeAt = (s) => sizeFn(s, [0, 0]);
    this.u1S = { arcStart: sArcS, arcEnd: sArcE, lower: sLower, offset: -out0 };
    this.U1 = new SweptTube(u1.map(([a, p]) => W(a, p)), u1s.map(sizeAt), L, 'pharynx', sizeFn, -out0);

    // ---- the larynx: vestibule, glottis, subglottis and on into the trachea
    // straight down the laryngeal axis: [a, lateral half-width, in front of the axis, behind it] per station
    const lx = M.larynx_tube, aTop = lx[0][0], aBot = lx[lx.length - 1][0];
    const down = A.map((c) => -c);
    // N of the tube's frame is anterior (down x left), so its half-widths are [front, back]
    this.U3 = new AxialTube(W(aTop, 0), down, aTop - aBot, L, lx.map((q) => [aTop - q[0], q[1], q[2], q[3]]), 'larynx');

    // ---- piriform pockets, blind, either side of the larynx
    const pf = M.piriform; // { top: [a, p, x], bottom: [a, p, x], half_mm: [ax, ay] }
    this.U4 = [1, -1].map((sx) => {
      const top = W(pf.top[0], pf.top[1], sx * pf.top[2]), bot = W(pf.bottom[0], pf.bottom[1], sx * pf.bottom[2]);
      const d = sub(bot, top), len = Math.sqrt(dot(d, d)), [ax, ay] = pf.half_mm;
      return new AxialTube(top, d.map((c) => c / len), len, L, [[0, ax, ay, ay], [len, ax, ay, ay]], sx > 0 ? 'piriform-L' : 'piriform-R');
    });

    // ---- epiglottis frame: tilted back from the body's vertical by the published angle, its tip a set distance
    // from the cords and a little behind the front of the glottis
    const tilt = val('epiglottis_tilt_deg') * DEG, eLen = val('epiglottis_free_length_mm');
    const Zb = [0, 0, 1];
    const lean = [0, 1, 2].map((k) => dcos(tilt) * Zb[k] + dsin(tilt) * Y[k]);
    const e = norm(sub(lean, L.map((c) => c * dot(lean, L)))); // in the sagittal plane
    const ea = dot(e, A), ep = dot(e, Pv);
    const tipD = val('epiglottis_tip_to_cords_mm'), tipP = M.epiglottis_tip_p_mm;
    const tipA = Math.sqrt(tipD * tipD - tipP * tipP);
    const B = W(tipA - ea * eLen, tipP - ep * eLen);
    this.epi = { B, e, x: L, w: cross(L, e), len: eLen, halfWidth: val('epiglottis_width_mm') / 2, halfThick: val('epiglottis_edge_thickness_mm') / 2, tip: W(tipA, tipP), ...M.epiglottis };
    this.valle = M.vallecula;

    // ---- glottis
    // the cords, at rest half-way between a quiet breath in and out, and the false cords above them
    this.widths = { in: val('glottic_width_in_mm'), out: val('glottic_width_out_mm') };
    this.folds = { cords: new Fold(M.glottis, (this.widths.in + this.widths.out) / 4), falseCords: new Fold(M.false_cords, M.false_cords.half_mm) };
    this.bare = false; // true: the field for the drawn airway (mesh.js), which has them apart and the front of the mouth wide open
    this.fall = 0;     // how far a relaxed throat has fallen back (mm)
    this.ae = M.ae_folds;
    this.wall = M.postcricoid_wall;
    this.mounds = M.arytenoid_mounds;
    this.soft = M.tissue_blend_mm; // how widely the folds and mounds run into each other and into the wall

    // bounds (world) for the fast reject
    let lo = [...this.U1.lo], hi = [...this.U1.hi];
    for (const t of [this.U3, ...this.U4]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], t.lo[k]); hi[k] = Math.max(hi[k], t.hi[k]); }
    this.bounds = { lo: lo.map((c) => c - 3), hi: hi.map((c) => c + 3) };

    // scratch
    this._g = [0, 0, 0]; this._h = [0, 0, 0]; this._lg = [0, 0, 0]; this._q = [0, 0, 0]; this._fg = [0, 0, 0]; this._bg = [0, 0, 0];
    this._tilts = 0;       // set by sag()
    this.lastPiece = '';
    this.lastFell = false; // whether the wall nearest the last point is one that falls back
  }

  /** U1 size stations (arc length from the incisors, lateral half-width, other half-width). */
  _u1Keys(M, sArcS, sArcE, sLower) {
    const k = M.u1_sizes;
    const out = [];
    for (const [at, ax, ay] of k.oral) out.push([at, ax, ay]);               // from the incisors
    for (const [f, ax, ay] of k.bend) out.push([sArcS + f * (sArcE - sArcS), ax, ay]); // fraction of the bend
    k.lower.forEach(([ax, ay], i) => out.push([sLower[i], ax, ay]));         // at the lower points
    out.sort((a, b) => a[0] - b[0]);
    return out;
  }

  /** Inside the box the model fills (cheap test before phi). */
  inBounds(p) {
    const lo = this.bounds.lo, hi = this.bounds.hi;
    return p[0] >= lo[0] && p[0] <= hi[0] && p[1] >= lo[1] && p[1] <= hi[1] && p[2] >= lo[2] && p[2] <= hi[2];
  }

  /** Laryngeal-frame coordinates [a, p, x] of a world point. */
  local(p) {
    const r = sub(p, this.G);
    return [dot(r, this.A), dot(r, this.Pv), dot(r, this.L)];
  }

  /** How far p is up the larynx (mm above the glottis), and how far a direction leads backwards. */
  height(p) { const G = this.G, A = this.A; return (p[0] - G[0]) * A[0] + (p[1] - G[1]) * A[1] + (p[2] - G[2]) * A[2]; }
  back(d) { return dot(d, this.Pv); }

  /** How far along the mouth and throat p lies, mm from the front teeth, by the nearest point of their middle line. */
  along(p) { this.U1.dist(p, this._h); return this.U1.lastS + this.u1S.offset; }

  /** How much of `fall` the front of the throat takes up at height a (0..1); how fast that changes per mm is left in this._tilts. */
  sag(a) {
    const [a0, a1, a2, a3] = FALLS;
    this._tilts = 0;
    if (a <= a0 || a >= a3) return 0;
    if (a >= a1 && a <= a2) return 1;
    const low = a < a1, w = low ? a1 - a0 : a3 - a2, t = (low ? a - a0 : a3 - a) / w;
    this._tilts = (low ? 6 : -6) * t * (1 - t) / w;
    return t * t * (3 - 2 * t);
  }

  /**
   * Signed distance (negative in the lumen); g gets an approximate unit gradient (out of the lumen). In a relaxed throat
   * the lumen is what is left between the front, which has fallen back, and the back and side walls, which stay.
   */
  phi(p, g) {
    if (this.fall === 0) return this._rest(p, g);
    const a = this.height(p);
    this.lastFell = false;
    if (a <= FALLS[0] || a >= FALLS[3]) return this._rest(p, g);
    const d = this.fallenPhi(p, this.fall, g), e = this.backWall(p, this._bg, d);
    if (!(e > d)) { this.lastFell = true; return d; }
    this.lastPiece = 'pharynx'; this.lastLeaf = 0;
    if (g) { g[0] = this._bg[0]; g[1] = this._bg[1]; g[2] = this._bg[2]; }
    return e;
  }

  /** The field with all of it, the back wall too, moved back by `fall` as far as its height takes that up (each height slides on the next). */
  fallenPhi(p, fall, g = null) {
    const s = fall * this.sag(this.height(p)), tilts = fall * this._tilts, P = this.Pv, A = this.A, q = this._q, h = this._fg;
    q[0] = p[0] - P[0] * s; q[1] = p[1] - P[1] * s; q[2] = p[2] - P[2] * s;
    const d = this._rest(q, h), k = tilts * dot(h, P);
    h[0] -= A[0] * k; h[1] -= A[1] * k; h[2] -= A[2] * k;
    const l = Math.sqrt(dot(h, h)) || 1;
    if (g) { g[0] = h[0] / l; g[1] = h[1] / l; g[2] = h[2] / l; }
    return l > 1 ? d / l : d;
  }

  /** The back and side walls of the throat, which stay: its lumen with the front left open. At limit or below the caller does not need it. */
  backWall(p, g, limit = -Infinity) {
    let d = this.U1.dist(p, g, true);
    if (d <= limit) return d;
    const h = this._h, near = (v, k) => {
      if (v < d) { g[0] = h[0]; g[1] = h[1]; g[2] = h[2]; }
      if (v < Infinity) d = smin(d, v, k);
    };
    near(this.U3.dist(p, h, d + 2, true), 2);
    for (const t of this.U4) near(t.dist(p, h, d + 4, true), 4);
    return d;
  }

  /**
   * The same field with nothing fallen back. A piece too far away to change the answer is left out as soon as that is
   * certain (each takes the limit from which it cannot), which is most of them at most places.
   */
  _rest(p, g) {
    const lg = this._g, h = this._h, A = this.A, P = this.Pv, X = this.L, E = this.epi, G = this.G;
    // lumen pieces, joined by smooth unions: one that is k or more farther out than the rest does nothing
    let d = this.U1.dist(p, lg), gx = lg[0], gy = lg[1], gz = lg[2], piece = 'pharynx', v = this.U3.dist(p, h, d + 2);
    if (this.bare) d = this._openMouth(p, d);
    if (v < d) { gx = h[0]; gy = h[1]; gz = h[2]; piece = 'larynx'; }
    if (v < Infinity) d = smin(d, v, 2);
    for (let i = 0; i < 2; i++) {
      const t = this.U4[i];
      v = t.dist(p, h, d + 4);
      if (v < d) { gx = h[0]; gy = h[1]; gz = h[2]; piece = t.name; }
      if (v < Infinity) d = smin(d, v, 4);
    }
    let rx = p[0] - E.B[0], ry = p[1] - E.B[1], rz = p[2] - E.B[2]; // in the epiglottis's frame
    const u = rx * E.e[0] + ry * E.e[1] + rz * E.e[2], ex = rx * E.x[0] + ry * E.x[1] + rz * E.x[2], w = rx * E.w[0] + ry * E.w[1] + rz * E.w[2];
    v = this._vallecula(u, ex, w, h, d + 3);
    if (v < d) { gx = h[0]; gy = h[1]; gz = h[2]; piece = 'vallecula'; }
    if (v < Infinity) d = smin(d, v, 3);
    // tissue pieces: the lumen ends where any of them begins, so one much farther off than the wall already is does
    // nothing. They run into each other and into the wall as one skin (K: over how far)
    const K = this.soft;
    let tis = -d, near = -d, tx = -gx, ty = -gy, tz = -gz, tname = '', leaf = Infinity;
    const join = (t, name) => {
      const f = K - Math.abs(tis - t);
      if (t < near) { near = t; tname = name; }
      if (t < tis) { if (f > 0) { const m = 0.5 * f / K; tx = h[0] + (tx - h[0]) * m; ty = h[1] + (ty - h[1]) * m; tz = h[2] + (tz - h[2]) * m; } else { tx = h[0]; ty = h[1]; tz = h[2]; } }
      else if (f > 0) { const m = 0.5 * f / K; tx += (h[0] - tx) * m; ty += (h[1] - ty) * m; tz += (h[2] - tz) * m; }
      tis = smin(tis, t, K);
    };
    const cut = (t, name) => { if (t < tis) { tis = t; tx = h[0]; ty = h[1]; tz = h[2]; tname = name; } };
    rx = p[0] - G[0]; ry = p[1] - G[1]; rz = p[2] - G[2]; // in the larynx's
    const la = rx * A[0] + ry * A[1] + rz * A[2], lp = rx * P[0] + ry * P[1] + rz * P[2], lx = rx * X[0] + ry * X[1] + rz * X[2];
    if ((v = this._medianFold(u, ex, w, h, tis + K)) < tis + K) join(v, 'vallecula');
    if ((v = this._aeFold(la, lp, lx, h, tis + K)) < tis + K) join(v, 'aryepiglottic fold');
    if ((v = this._wall(la, lp, lx, h, tis + K)) < tis + K) join(v, 'arytenoid');
    for (const m of this.mounds) if ((v = this._mound(la, lp, lx, m, h, tis + K)) < tis + K) join(v, 'arytenoid');
    const rest = near;
    if ((v = this._epiglottis(u, ex, w, h, tis + K)) < tis + K) { leaf = v; join(v, 'epiglottis'); }
    this.lastLeaf = leaf === Infinity ? 0 : smoothstep(-2, 2, rest - leaf); // how much of the epiglottis's own look a point here has
    if (!this.bare && la > -12 && la < 18) {
      const { cords, falseCords } = this.folds;
      for (let side = 1; side > -2; side -= 2) {
        if ((v = cords.dist(la, lp, lx, side, lg, tis)) < tis) { this.world(lg, h); cut(v, 'vocal fold'); }
        if ((v = falseCords.dist(la, lp, lx, side, lg, tis)) < tis) { this.world(lg, h); cut(v, 'false cord'); }
      }
    }
    if (tis < -d) { d = -tis; gx = -tx; gy = -ty; gz = -tz; if (tname) piece = tname; }
    if (g) { const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; g[0] = gx / l; g[1] = gy / l; g[2] = gz / l; }
    this.lastPiece = piece;
    return d;
  }

  // The pieces below take the place in the epiglottis's frame (u along it, x, w) or the larynx's (a, pp, x), leave the
  // world gradient in g, and answer Infinity as soon as they are sure to be at limit or beyond.

  /**
   * The front of the mouth as it is drawn, d being the tube of the bite block and the mouth: nothing in front of the teeth, and
   * from there it narrows, between a round tongue and the palate, to the flat way in. The scope feels the bite block, 20 mm wide,
   * in the middle of it. (The teeth, the lips and the face: render/bedside.js.)
   */
  _openMouth(p, d) {
    const r = sub(p, this.incisors), s = dot(r, this.oralDir);
    if (s > 28) return d;
    const y = dot(r, this.oralUp), x = dot(r, this.L), u = Math.max(0, Math.min(1, (26 - s) / 24)), w = 20 + 5 * u;
    const e = Math.sqrt(Math.max(0, 1 - (x / w) * (x / w))), flat = 6 * (e + (1 - e) * u) - 1.2 * (1 - u); // (it ends inside the tube)
    const tongue = y - flat - (5 + 4 * u * u * u + 0.012 * x * x) * u * u, palate = -y - flat - 9 * u * u * u * u;
    const wide = Math.max(-smin(smin(-tongue, -palate, 5), w - Math.abs(x), 6), s - 27);
    return Math.max(smin(d, wide, 2), MOUTH_FRONT - s);
  }

  /** A rounded box in the epiglottis's frame, centre (cu, 0, cw), half sizes (hu, hx, hw). */
  _epiBox(u, x, w, cu, cw, hu, hx, hw, r, g, limit) {
    if (Math.abs(u - cu) - hu >= limit || Math.abs(x) - hx >= limit || Math.abs(w - cw) - hw >= limit) return Infinity;
    const E = this.epi, lg = this._lg, d = boxDist(u - cu, x, w - cw, hu, hx, hw, r, lg);
    for (let k = 0; k < 3; k++) g[k] = E.e[k] * lg[0] + E.x[k] * lg[1] + E.w[k] * lg[2];
    return d;
  }

  _vallecula(u, x, w, g, limit = Infinity) {
    const U = this.valle.u_mm, W = this.valle.w_mm;
    const d = this._epiBox(u, x, w, (U[0] + U[1]) / 2, (W[0] + W[1]) / 2, (U[1] - U[0]) / 2, this.valle.half_width_mm, (W[1] - W[0]) / 2, this.valle.round_mm, g, limit);
    if (d === Infinity) return d;
    // each side is a bowl: its floor rises towards the midline fold, the tongue, the epiglottis and the side
    const F = this.valle.floor, hx = this.valle.half_width_mm / 2, sx = x < 0 ? -1 : 1, hw = (W[1] - W[0]) / 2;
    const px = Math.max(-1.2, Math.min(1.2, (Math.abs(x) - hx) / hx)), pw = Math.max(-1.2, Math.min(1.2, (w - (W[0] + W[1]) / 2) / hw));
    const fx = 2 * F.across_mm * px / hx, fw = 2 * F.along_mm * pw / hw, s = Math.sqrt(1 + fx * fx + fw * fw);
    const f = (U[0] + F.across_mm * px * px + F.along_mm * pw * pw - u) / s;
    const k = 3, near = k - Math.abs(f - d), m = near > 0 ? 0.5 * near / k : 0, c = f > d ? 1 - m : m; // the two run into each other
    for (let i = 0; i < 3; i++) g[i] += c * ((this.epi.x[i] * fx * sx + this.epi.w[i] * fw - this.epi.e[i]) / s - g[i]);
    return -smin(-d, -f, k);
  }

  /**
   * A ridge: tissue as thick as t either side of a sheet, with a round free margin. across: from the sheet, over: above
   * the margin (negative below it, where it thickens towards its root).
   */
  _ridge(across, over, t, root) {
    return over > 0 ? Math.sqrt(across * across + over * over) - t : Math.abs(across) - t - root * Math.min(-over, 8);
  }

  /** The median glossoepiglottic fold, from the tongue to the epiglottis: its margin hangs between the two. */
  _medianFold(u, x, w, g, limit = Infinity) {
    const F = this.valle.median_fold, E = this.epi, mid = F.w_mm / 2, ends = Math.max(w - F.w_mm, -w);
    if (Math.abs(x) - 3 >= limit || ends >= limit || u - F.u_mm >= limit) return Infinity;
    const h = (w - mid) / mid, hang = h < -1 ? -1 : h > 1 ? 1 : h, s = 2 * F.hangs_mm * hang / mid; // s: how steep its margin is
    const over = (u - F.u_mm + F.hangs_mm * (1 - hang * hang)) / Math.sqrt(1 + s * s);
    const d = this._ridge(x, over, F.half_width_mm, 0.12), l = over > 0 ? Math.sqrt(x * x + over * over) || 1 : Math.abs(x) || 1;
    for (let i = 0; i < 3; i++) g[i] = (E.x[i] * x + (over > 0 ? E.e[i] * over : 0)) / l;
    return Math.max(d, ends);
  }

  /**
   * The epiglottis: a leaf of even thickness, narrow at its stalk, with a broad round free edge. It is bent like a horseshoe,
   * the sides reaching back towards the aryepiglottic folds, and its tip curls forward over the tongue. The distance is
   * to the nearest point of its middle sheet, so every edge is round.
   */
  _epiglottis(u, x, w, g, limit = Infinity) {
    const E = this.epi, k = E.cup, W = E.halfWidth - E.halfThick, top = E.len - E.halfThick, H = E.round_mm, u0 = top - H;
    if (u - E.len >= limit || -10 - u >= limit || Math.abs(x) - E.halfWidth >= limit || w - E.lip_mm - 3 >= limit || -k * W * W - 3 - w >= limit) return Infinity;
    const lipAt = (q) => { const c = q < u0 ? 0 : (q - u0) / H; return E.lip_mm * c * c; };
    // the nearest point of the sheet: across first (w = lip - k x^2), then held inside the outline
    const dw = w - lipAt(u < top ? u : top);
    let xs = x < -W ? -W : x > W ? W : x, us = u < -8 ? -8 : u;
    for (let i = 0; i < 3; i++) {
      xs -= (xs - x + 2 * k * xs * (dw + k * xs * xs)) / Math.max(0.35, 1 + 2 * k * dw + 6 * k * k * xs * xs);
      xs = xs < -W ? -W : xs > W ? W : xs;
    }
    if (us > u0) {
      const a = xs / W, b = (us - u0) / H, n = Math.sqrt(a * a + b * b);
      if (n > 1) { xs /= n; us = u0 + (us - u0) / n; }
    } else {
      const wide = E.stalk_half_mm + (W - E.stalk_half_mm) * smoothstep(-4, 10, us);
      xs = xs < -wide ? -wide : xs > wide ? wide : xs;
    }
    const a0 = u - us, a1 = x - xs, a2 = w - lipAt(us) + k * xs * xs, l = Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2);
    if (l > 1e-6) for (let i = 0; i < 3; i++) g[i] = (E.e[i] * a0 + E.x[i] * a1 + E.w[i] * a2) / l;
    else for (let i = 0; i < 3; i++) g[i] = E.w[i];
    return l - E.halfThick - 0.8 * (1 - smoothstep(-2, 12, us));
  }

  /**
   * Aryepiglottic folds: from the sides of the epiglottis they sweep back, down and inward to the arytenoids. A round
   * margin on a wall that thickens and leans out below it, between the way into the larynx and the piriform fossa.
   */
  _aeFold(a, pp, x, g, limit = Infinity) {
    const F = this.ae, sx = x < 0 ? -1 : 1, ax = Math.abs(x);
    if (F.a_min_mm - a >= limit || ax - F.x_mm[0] - 5 >= limit || F.x_mm[1] - 4 - ax >= limit || pp - F.p_mm[1] - 4 >= limit || F.p_mm[0] - pp >= limit) return Infinity;
    const q = pp - F.p_mm[1] > 0 ? F.p_mm[1] : pp, front = q < F.crest_p_mm; // it is highest where it leaves the epiglottis
    const slope = front ? F.front_slope : -F.margin_slope, marg = F.crest_a_mm + slope * (q - F.crest_p_mm);
    const sn = Math.sqrt(1 + slope * slope), over = (a - marg) / sn, below = over < 0 ? Math.min(-over, 10) : 0;
    const t = smoothstep(F.crest_p_mm, F.p_mm[1], q), xc = F.x_mm[0] + (F.x_mm[1] - F.x_mm[0]) * t + F.leans * below * t;
    const end = pp - q, across = (ax - xc) / 1.1, up = over > 0 ? over : 0, l = Math.sqrt(across * across + up * up + end * end) || 1;
    const d = l - F.half_width_mm - F.widens_mm * t - 0.12 * Math.min(below, 8);
    const ga = up / l / sn, gp = end / l - slope * ga, gxx = sx * across / l;
    for (let i = 0; i < 3; i++) g[i] = this.A[i] * ga + this.Pv[i] * gp + this.L[i] * gxx;
    return Math.max(d, F.a_min_mm - a, F.p_mm[0] - pp);
  }

  /** One pair of round mounds on the arytenoids: m.at [a, p, x], m.r. */
  _mound(a, pp, x, m, g, limit = Infinity) {
    const da = a - m.at[0], dp = pp - m.at[1], dx = Math.abs(x) - m.at[2], l = Math.sqrt(da * da + dp * dp + dx * dx) || 1;
    if (l - m.r >= limit) return Infinity;
    const s = x < 0 ? -1 : 1;
    for (let i = 0; i < 3; i++) g[i] = (this.A[i] * da + this.Pv[i] * dp + this.L[i] * dx * s) / l;
    return l - m.r;
  }

  /**
   * The wall between the larynx and the post-cricoid hypopharynx (arytenoids and cricoid lamina). Its top dips to
   * the interarytenoid notch in the midline and rises to the arytenoid apices either side; the top edges are
   * rounded so a shaft crossing the notch slides over it instead of catching on a corner.
   */
  _wall(a, pp, x, g, limit = Infinity) {
    const F = this.wall;
    const cp = (F.p_mm[0] + F.p_mm[1]) / 2, hp = (F.p_mm[1] - F.p_mm[0]) / 2;
    const ax = Math.abs(x), sx = x < 0 ? -1 : 1;
    if (F.a_min_mm - a >= limit || ax - F.half_width_mm >= limit || Math.abs(pp - cp) - hp >= limit) return Infinity;
    let top = F.a_max_mm, slope = 0; // slope: d top / d|x|
    if (F.notch_a_mm !== undefined && ax < F.apex_x_mm) {
      const t0 = F.notch_half_mm, span = F.apex_x_mm - t0;
      const u = ax <= t0 ? 0 : (ax - t0) / span;
      top = F.notch_a_mm + (F.a_max_mm - F.notch_a_mm) * u * u * (3 - 2 * u);
      slope = (F.a_max_mm - F.notch_a_mm) * 6 * u * (1 - u) / span;
    } else if (ax > F.apex_x_mm) { // and falls away again beside them
      const o = Math.min(ax, F.half_width_mm + 1) - F.apex_x_mm;
      top -= F.falls * o * o; slope = -2 * F.falls * o;
    }
    const sn = Math.sqrt(1 + slope * slope), r = F.round_mm || 0;
    // rounded profile in the (p, a) plane: front/back faces and the top
    const side = Math.max(0, ax - F.half_width_mm + hp), across = Math.sqrt((pp - cp) * (pp - cp) + side * side); // (its ends are round)
    const q1 = across - hp + r, q2 = (a - top) / sn + r;
    const g1p = across > 0 ? (pp - cp) / across : 1, g1x = across > 0 ? sx * side / across : 0; // gradient of q1 (along p and x)
    const g2a = 1 / sn, g2x = -slope * sx / sn;      // gradient of q2 (along a and x)
    let d, ga = 0, gp = 0, gxx = 0;
    if (q1 > 0 && q2 > 0) {
      const l = Math.sqrt(q1 * q1 + q2 * q2);
      d = l - r; gp = g1p * q1 / l; ga = g2a * q2 / l; gxx = (g2x * q2 + g1x * q1) / l;
    } else if (q1 > q2) { d = q1 - r; gp = g1p; gxx = g1x; }
    else { d = q2 - r; ga = g2a; gxx = g2x; }
    const d3 = F.a_min_mm - a;
    if (d3 > d) { d = d3; ga = -1; gp = 0; gxx = 0; }
    for (let i = 0; i < 3; i++) g[i] = this.A[i] * ga + this.Pv[i] * gp + this.L[i] * gxx;
    return d;
  }

  /** A direction in the laryngeal frame (along a, p, x) as one in the world. */
  world(d, out) { for (let i = 0; i < 3; i++) out[i] = this.A[i] * d[0] + this.Pv[i] * d[1] + this.L[i] * d[2]; }

  /** Distance from p to the nearer vocal cord (mm, negative inside it), for telling a touch on the cords apart. */
  cordDistance(p) {
    const [a, pp, x] = this.local(p), h = this._lg, F = this.folds.cords;
    return Math.min(F.dist(a, pp, x, 1, h), F.dist(a, pp, x, -1, h));
  }

  /**
   * How much of the upper airway's look a wall point of the larynx tube keeps (1) against the trachea's rings (0).
   * Under the cricoid the tube and the trachea share one wall, so the look fades over 12 to 20 mm below the cords
   * (the cricoid's lower edge sits 14 mm down, the subglottis length) instead of switching vertex by vertex.
   */
  styleWeight(p) {
    const t = (this.local(p)[0] + 20) / 8;
    return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  }

  /**
   * Which part of the upper airway holds p most deeply: { id, a, p, x, s } (ids in UPPER_REGIONS), or null
   * outside the model. a, p, x: laryngeal frame; s: arc length along the oral and pharyngeal tube.
   */
  regionAt(p) {
    if (!this.inBounds(p)) return null;
    const h = this._h;
    const [a, pp, x] = this.local(p);
    const d1 = this.U1.dist(p, h), s = this.U1.lastS + this.u1S.offset;
    const d3 = this.U3.dist(p, h);
    const dL = this.U4[0].dist(p, h), dR = this.U4[1].dist(p, h);
    const E = this.epi, back = this.fall * this.sag(a), r = [0, 1, 2].map((k) => p[k] - this.Pv[k] * back - E.B[k]), dV = this._vallecula(dot(r, E.e), dot(r, E.x), dot(r, E.w), h);
    let id = null, best = Infinity;
    const consider = (dd, name) => { if (dd < best) { best = dd; id = name; } };
    consider(d1, 'u1'); consider(d3, 'larynx'); consider(dL, 'piriform-L'); consider(dR, 'piriform-R'); consider(dV, 'vallecula');
    if (best > 1.5) return null;
    if (id === 'u1') {
      if (s < 0) id = 'outside';
      else if (s < this.u1S.arcStart) id = 'oral';
      else if (s < this.u1S.arcEnd + 6) id = 'oropharynx';
      else if (a < this.data.model.oesophagus_below_a_mm) id = 'oesophagus';
      else id = 'hypopharynx';
    } else if (id === 'larynx') {
      // the laryngeal tube reaches back over the inlet; above the inlet (the plane of the aryepiglottic folds) it
      // is still the hypopharynx
      if (a < 0) id = 'subglottis';
      else if (a > this.ae.margin_a_at_p0 - this.ae.margin_slope * pp || pp > this.wall.p_mm[1]) id = 'hypopharynx';
    }
    return { id, a, p: pp, x, s, depth: -best };
  }

  /** Entry for the rod: the guide line through the bite block, along the mouth, with the tongue at 12 o'clock. */
  entry() {
    const st = this.data.start;
    const d = this.oralDir;
    const point = this.incisors.map((c, k) => c - d[k] * st.entry_outside_incisors_mm);
    // up on screen: towards the tongue (inferior in the mouth), which becomes anterior in the trachea
    const down = this.A.map((c) => -c);
    const up = norm(sub(down, d.map((c) => c * dot(down, d))));
    return { point, dir: d, up };
  }
}
