// Signed distance field of the airway lumen: negative inside the lumen, positive in the wall.
// Each branch is a tapered capsule. Junctions: a daughter joins its parent with a smooth union
// (k about 1.5 mm) that rounds the outer wall, but the blend fades to sharp near the ridge between
// sister daughters, so carinal spurs stay crisp. The trachea and main bronchi have a flattened
// posterior membrane. Physics and the mesh both read this one field.
// With opts.upper (an UpperAirway, mouth start) the upper airway joins the trachea by a smooth union; where it is
// the deeper of the two, lastBest is -1, lastUpper is true and phiGrad hands on the upper airway's gradient.

import { sub, dot, norm, cross, perp, smoothstep } from '../math.js';
import { hyp3 } from '../dmath.js';

const CELL = 8; // mm, spatial hash cell

export class AirwaySDF {
  constructor(airway, opts = {}) {
    this.airway = airway;
    this.kBlend = opts.kBlend ?? 1.5;        // parent-daughter fillet, mm
    this.kSister = opts.kSister ?? 0.3;      // daughter-daughter join, mm
    this.ridgeWidth = opts.ridgeWidth ?? 2.0; // mm over which the fillet fades near a carina
    this.membrane = opts.membrane ?? 0.14;   // posterior flattening of the D-shaped airways (fraction of radius)
    this.margin = opts.margin ?? 4;
    const B = airway.branches;
    this.n = B.length;
    // packed capsule data
    this.a = new Float64Array(this.n * 3); this.ba = new Float64Array(this.n * 3);
    this.baLen2 = new Float64Array(this.n); this.r0 = new Float64Array(this.n); this.r1 = new Float64Array(this.n);
    this.parentIdx = new Int32Array(this.n).fill(-1);
    this.flat = new Uint8Array(this.n);
    this.post = new Float64Array(this.n * 3); // posterior direction perpendicular to the axis
    this.sisters = [];
    const idx = Object.fromEntries(B.map((b, i) => [b.id, i]));
    B.forEach((b, i) => {
      const ba = sub(b.end, b.start);
      this.a.set(b.start, i * 3); this.ba.set(ba, i * 3);
      this.baLen2[i] = dot(ba, ba) || 1e-9;
      this.r0[i] = b.r0; this.r1[i] = b.r1;
      this.parentIdx[i] = b.parent && idx[b.parent] != null ? idx[b.parent] : -1;
      const flatLevels = ['trachea', 'main'];
      this.flat[i] = flatLevels.includes(b.level) ? 1 : 0;
      let p = [0, 1, 0];
      p = sub(p, b.dir.map((x) => x * dot(p, b.dir)));
      const pl = hyp3(p[0], p[1], p[2]);
      const pn = pl > 1e-6 ? p.map((x) => x / pl) : perp(b.dir);
      this.post.set(pn, i * 3);
    });
    B.forEach((b, i) => {
      const parent = b.parent ? airway.byId[b.parent] : null;
      this.sisters[i] = parent ? parent.children.filter((c) => c !== b.id).map((c) => idx[c]) : [];
    });
    this.index = idx;
    this.upper = opts.upper || null;
    this.lastUpper = false;
    this._ug = [0, 0, 0];
    this._buildHash();
    if (this.upper) {
      const ub = this.upper.bounds;
      for (let k = 0; k < 3; k++) { this.bounds.lo[k] = Math.min(this.bounds.lo[k], ub.lo[k]); this.bounds.hi[k] = Math.max(this.bounds.hi[k], ub.hi[k]); }
    }
    this._phi = new Float64Array(this.n);
    this._t = new Float64Array(this.n);
  }

  _buildHash() {
    this.hash = new Map();
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.n; i++) {
      const r = Math.max(this.r0[i], this.r1[i]) + this.margin;
      const a = [this.a[i * 3], this.a[i * 3 + 1], this.a[i * 3 + 2]];
      const b = [a[0] + this.ba[i * 3], a[1] + this.ba[i * 3 + 1], a[2] + this.ba[i * 3 + 2]];
      const mn = [0, 1, 2].map((k) => Math.min(a[k], b[k]) - r), mx = [0, 1, 2].map((k) => Math.max(a[k], b[k]) + r);
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], mn[k]); hi[k] = Math.max(hi[k], mx[k]); }
      for (let x = Math.floor(mn[0] / CELL); x <= Math.floor(mx[0] / CELL); x++)
        for (let y = Math.floor(mn[1] / CELL); y <= Math.floor(mx[1] / CELL); y++)
          for (let z = Math.floor(mn[2] / CELL); z <= Math.floor(mx[2] / CELL); z++) {
            const key = this._key(x, y, z);
            let list = this.hash.get(key);
            if (!list) this.hash.set(key, (list = []));
            list.push(i);
          }
    }
    this.bounds = { lo, hi };
  }
  _key(x, y, z) { return (x + 512) + (y + 512) * 1024 + (z + 512) * 1048576; }
  candidates(p) {
    return this.hash.get(this._key(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL), Math.floor(p[2] / CELL))) || EMPTY;
  }

  /** Capsule distance for branch i (negative inside). Also stores t (0..1 along the axis). */
  capsule(i, p) {
    const o = i * 3;
    const pax = p[0] - this.a[o], pay = p[1] - this.a[o + 1], paz = p[2] - this.a[o + 2];
    const bx = this.ba[o], by = this.ba[o + 1], bz = this.ba[o + 2];
    let t = (pax * bx + pay * by + paz * bz) / this.baLen2[i];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = pax - bx * t, dy = pay - by * t, dz = paz - bz * t;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // lumen keeps its own calibre for the first half of the branch, then narrows smoothly to the end radius
    const u = t <= 0.5 ? 0 : (t - 0.5) * 2;
    let r = this.r0[i] + (this.r1[i] - this.r0[i]) * u * u * (3 - 2 * u);
    if (this.flat[i] && d > 1e-6 && t > 0 && t < 1) {
      const c = (dx * this.post[o] + dy * this.post[o + 1] + dz * this.post[o + 2]) / d;
      if (c > 0) r *= 1 - this.membrane * c * c;
    }
    this._t[i] = t;
    return d - r;
  }

  /** Signed distance at p (mm). Returns phi; this.lastBest = index of the dominant branch. */
  phi(p) {
    if (this.upper && this.upper.inBounds(p)) return this._phiUpper(p);
    this.lastUpper = false;
    return this._phiTree(p);
  }

  /** The trachea and bronchi with the upper airway: smooth union, the deeper piece leads. */
  _phiUpper(p) {
    const u = this.upper.phi(p, this._ug);
    const m = this._phiTree(p);
    if (u < m) { this.lastBest = -1; this.lastUpper = true; } else this.lastUpper = false;
    const k = 2, h = Math.max(k - Math.abs(m - u), 0) / k;
    return Math.min(m, u) - h * h * k * 0.25;
  }

  _phiTree(p) {
    const cand = this.candidates(p);
    if (cand.length === 0) { this.lastBest = -1; return 10; }
    const ph = this._phi;
    let m = Infinity, best = -1;
    for (let j = 0; j < cand.length; j++) {
      const i = cand[j];
      const v = this.capsule(i, p);
      ph[i] = v;
      if (v < m) { m = v; best = i; }
    }
    this.lastBest = best;
    // fillets between each daughter and its parent, faded to sharp near sister ridges
    for (let j = 0; j < cand.length; j++) {
      const c = cand[j], par = this.parentIdx[c];
      if (par < 0 || !cand.includes(par)) continue;
      const a = ph[par], b = ph[c];
      if (Math.abs(a - b) >= this.kBlend) continue;
      let f = 1;
      const sis = this.sisters[c];
      for (let s = 0; s < sis.length; s++) {
        const si = sis[s];
        if (!cand.includes(si)) continue;
        const g = smoothstep(0, this.ridgeWidth, Math.abs(b - ph[si]));
        if (g < f) f = g;
      }
      const k = this.kSister + (this.kBlend - this.kSister) * f;
      const h = Math.max(k - Math.abs(a - b), 0) / k;
      const sm = Math.min(a, b) - h * h * k * 0.25;
      if (sm < m) m = sm;
    }
    // sisters always join with at most a small blend
    return m;
  }

  /** phi plus an approximate unit gradient (radial direction of the dominant capsule). Fast path for contacts. */
  phiGrad(p, out) {
    const v = this.phi(p);
    if (this.lastUpper) {
      out[0] = this._ug[0]; out[1] = this._ug[1]; out[2] = this._ug[2];
      this.lastD = 0; this.lastR = v < 0 ? -v : 0;
      return v;
    }
    const i = this.lastBest;
    if (i < 0) { out[0] = 0; out[1] = 0; out[2] = 0; this.lastD = 0; this.lastR = 0; return v; }
    const o = i * 3, t = this._t[i];
    let dx = p[0] - (this.a[o] + this.ba[o] * t), dy = p[1] - (this.a[o + 1] + this.ba[o + 1] * t), dz = p[2] - (this.a[o + 2] + this.ba[o + 2] * t);
    let l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // offset from the dominant capsule's axis and its lumen radius there, for the two-sided (squeeze) contact
    this.lastD = l; this.lastR = l - this._phi[i];
    if (l < 1e-9) { const q = perp([this.ba[o], this.ba[o + 1], this.ba[o + 2]].map((x) => x / Math.sqrt(this.baLen2[i]))); dx = q[0]; dy = q[1]; dz = q[2]; l = 1; }
    out[0] = dx / l; out[1] = dy / l; out[2] = dz / l;
    return v;
  }

  /** Distance from p to the wall, positive inside the lumen. */
  wallDist(p) { return -this.phi(p); }

  /** Unit gradient of phi (points out of the lumen, into the wall). Central differences. */
  grad(p, h = 0.05) {
    const x = p[0], y = p[1], z = p[2];
    const gx = this.phi([x + h, y, z]) - this.phi([x - h, y, z]);
    const gy = this.phi([x, y + h, z]) - this.phi([x, y - h, z]);
    const gz = this.phi([x, y, z + h]) - this.phi([x, y, z - h]);
    const l = hyp3(gx, gy, gz);
    return l > 1e-12 ? [gx / l, gy / l, gz / l] : [0, 0, 0];
  }

  /** The branch whose lumen holds p most deeply, with axial t and offset from its axis. */
  locate(p) {
    const cand = this.candidates(p);
    let best = -1, bestV = Infinity;
    for (const i of cand) {
      const v = this.capsule(i, p) / Math.max(this.r0[i], 0.5); // relative depth, so small branches win inside themselves
      if (v < bestV) { bestV = v; best = i; }
    }
    if (best < 0) return null;
    const phiB = this.capsule(best, p);
    return { index: best, branch: this.airway.branches[best], t: this._t[best], phi: phiB, inside: phiB < 0 };
  }

  /** Sphere-trace along unit direction d from p; distance to the first wall hit (or maxDist). */
  raycast(p, d, maxDist = 100) {
    let s = 0;
    for (let k = 0; k < 128 && s < maxDist; k++) {
      const q = [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];
      const w = -this.phi(q);
      if (w < 0.02) return s;
      s += Math.max(w * 0.9, 0.02);
    }
    return Math.min(s, maxDist);
  }
}
const EMPTY = [];
export { cross, norm };
