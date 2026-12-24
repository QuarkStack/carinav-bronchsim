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
const PACK = 13; // numbers per branch in _pack

export class AirwaySDF {
  constructor(airway, opts = {}) {
    this.airway = airway;
    this.kBlend = opts.kBlend ?? 1.5;        // parent-daughter fillet, mm
    this.kSister = opts.kSister ?? 0.3;      // daughter-daughter join, mm
    this.ridgeWidth = opts.ridgeWidth ?? 2.0; // mm over which the fillet fades near a carina
    this.membrane = opts.membrane ?? 0.14;   // posterior flattening of the D-shaped airways (fraction of radius)
    // mm over which the flattening eases in and out at the ends of a branch. 0 for the physics, where it stops short
    // at the ends; the drawn mesh eases it, or a ledge of up to 1 mm shows across the back wall at each end
    this.membraneEase = opts.membraneEase ?? 0;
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
    // the same numbers side by side for capsule(), the most called function of the physics: start, axis, length
    // squared, start radius, end radius less start radius, whether it is flattened, posterior direction
    this._pack = new Float64Array(this.n * PACK);
    for (let i = 0; i < this.n; i++) {
      const o = i * 3, q = i * PACK;
      for (let k = 0; k < 3; k++) { this._pack[q + k] = this.a[o + k]; this._pack[q + 3 + k] = this.ba[o + k]; this._pack[q + 10 + k] = this.post[o + k]; }
      this._pack[q + 6] = this.baLen2[i]; this._pack[q + 7] = this.r0[i]; this._pack[q + 8] = this.r1[i] - this.r0[i]; this._pack[q + 9] = this.flat[i];
    }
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
    // which of a cell's branches have their parent in it too, and which sisters: child, parent, number of sisters, sisters
    for (const list of this.hash.values()) {
      const fam = list.fam = [];
      for (const c of list) {
        const par = this.parentIdx[c];
        if (par < 0 || !list.includes(par)) continue;
        const sis = this.sisters[c].filter((s) => list.includes(s));
        fam.push(c, par, sis.length, ...sis);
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
    const C = this._pack, o = i * PACK;
    const pax = p[0] - C[o], pay = p[1] - C[o + 1], paz = p[2] - C[o + 2];
    const bx = C[o + 3], by = C[o + 4], bz = C[o + 5];
    let t = (pax * bx + pay * by + paz * bz) / C[o + 6];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = pax - bx * t, dy = pay - by * t, dz = paz - bz * t;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // lumen keeps its own calibre for the first half of the branch, then narrows smoothly to the end radius
    let r = C[o + 7];
    if (t > 0.5) { const u = (t - 0.5) * 2; r += C[o + 8] * u * u * (3 - 2 * u); }
    if (C[o + 9] && d > 1e-6 && t > 0 && t < 1) {
      const c = (dx * C[o + 10] + dy * C[o + 11] + dz * C[o + 12]) / d;
      if (c > 0) {
        let f = this.membrane * c * c;
        if (this.membraneEase > 0) f *= smoothstep(0, this.membraneEase, Math.min(t, 1 - t) * Math.sqrt(C[o + 6]));
        r *= 1 - f;
      }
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
    const fam = cand.fam;
    for (let j = 0; j < fam.length; j += 3 + fam[j + 2]) {
      const a = ph[fam[j + 1]], b = ph[fam[j]], gap = Math.abs(a - b);
      if (gap >= this.kBlend) continue;
      let f = 1;
      for (let s = j + 3, end = s + fam[j + 2]; s < end; s++) {
        const g = smoothstep(0, this.ridgeWidth, Math.abs(b - ph[fam[s]]));
        if (g < f) f = g;
      }
      const k = this.kSister + (this.kBlend - this.kSister) * f;
      const h = Math.max(k - gap, 0) / k;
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

  /**
   * For the look of the wall (mesh.js, not the physics): which branch owns the wall at p, how far p is from the
   * next branch's territory, and where the nearest carina is. Fills and returns out:
   *   index   the branch (as locate), or -1
   *   margin  mm to the boundary with the next branch (0 on it, whichever side p is on; up to 9)
   *   next    that branch, or -1; margin2 and next2 the same for the one after it
   *   edge    mm off the thin edge between two sister lumens (0 on it; up to 9)
   *   web     distance from the nearest carina's web (up to 9), in units of the carina's size: 0 on the edge, growing
   *           down the daughters' walls, and up the parent's wall from the two ends of the edge
   *   web2    the same for the next nearest (up to 9)
   *   across, up   the place on that web, same units: across it (signed, 0 on the edge and on the line that carries
   *           it on up the parent's wall) and how far up the parent's wall (0 on the daughters')
   */
  surface(p, out) {
    const cand = this.candidates(p), ph = this._phi;
    out.index = -1; out.margin = 9; out.next = -1; out.margin2 = 9; out.next2 = -1; out.edge = 9; out.web = 9; out.web2 = 9; out.across = 9; out.up = 0;
    let bestV = Infinity;
    for (let j = 0; j < cand.length; j++) {
      const i = cand[j];
      ph[i] = this.capsule(i, p);
      const v = ph[i] / Math.max(this.r0[i], 0.5);
      if (v < bestV) { bestV = v; out.index = i; }
    }
    if (out.index < 0) return out;
    const rb = Math.max(this.r0[out.index], 0.5);
    for (let j = 0; j < cand.length; j++) {
      const i = cand[j];
      if (i === out.index) continue;
      const ri = Math.max(this.r0[i], 0.5), m = (ph[i] / ri - bestV) * 0.5 * (ri + rb);
      if (m < out.margin) { out.margin2 = out.margin; out.next2 = out.next; out.margin = m; out.next = i; }
      else if (m < out.margin2) { out.margin2 = m; out.next2 = i; }
    }
    // the junctions this wall can belong to: at the end of its branch, at its start, and one further back
    const par = this.parentIdx[out.index];
    this._webAt(this._kids(out.index), p, out);
    if (par >= 0) {
      this._webAt(this._kids(par), p, out);
      if (this.parentIdx[par] >= 0) this._webAt(this._kids(this.parentIdx[par]), p, out);
    }
    return out;
  }

  _kids(i) {
    if (!this._kidIdx) this._kidIdx = this.airway.branches.map((b) => b.children.map((id) => this.index[id]));
    return this._kidIdx[i];
  }

  /** Bring out.edge and out.web (see surface) down to those of the carinas between these sisters. */
  _webAt(kids, p, out) {
    if (kids.length < 2) return;
    const ph = this._phi;
    for (const i of kids) ph[i] = this.capsule(i, p);
    for (let a = 0; a < kids.length; a++)
      for (let b = a + 1; b < kids.length; b++) {
        const i = kids[a], s = kids[b];
        const outside = Math.max(0, Math.min(ph[i], ph[s])), diff = ph[s] - ph[i]; // > 0 on the side of i
        if (Math.abs(diff) + outside < out.edge) out.edge = Math.abs(diff) + outside;
        const c = this._carina(i, s);
        const qx = p[0] - c.J[0], qy = p[1] - c.J[1], qz = p[2] - c.J[2];
        const z = qx * c.m[0] + qy * c.m[1] + qz * c.m[2], x = qx * c.w[0] + qy * c.w[1] + qz * c.w[2], y = qx * c.v[0] + qy * c.v[1] + qz * c.v[2];
        // past the point where the daughters start: off the edge itself. Before it, on the parent's wall: off the
        // plane that carries the edge on upward from its end on this side
        const below = smoothstep(0, 1.5 * c.k, Math.min(z * c.cos + x * c.sin, z * c.cos - x * c.sin));
        const gap = below * outside + (1 - below) * (y > 0 ? c.gapUp : c.gapDown);
        const across = (below * diff / (2 * c.cos) + (1 - below) * (x - c.x)) / c.k, up = Math.max(0, -z) / c.k;
        const web = Math.abs(across) / (1 + 0.5 * up) + 0.5 * up + gap / c.k;
        if (web < out.web) { out.web2 = out.web; out.web = web; out.across = Math.max(-9, Math.min(9, across)); out.up = Math.min(9, up); }
        else if (web < out.web2) out.web2 = web;
      }
  }

  /**
   * The carina between sister branches i and s, in the frame of the point J they start from: m the direction between
   * them, w from s toward i, v across (along the edge); x: how far off the middle the ends of the edge lie when one
   * lumen is larger; k its size against a lobar carina; gapUp, gapDown: 9 where a third sister opens on that side,
   * so there is no wall for the web to run up.
   */
  _carina(i, s) {
    const key = i * this.n + s;
    if (!this._carinas) this._carinas = new Map();
    let c = this._carinas.get(key);
    if (c) return c;
    const unit = (j) => [0, 1, 2].map((k) => this.ba[j * 3 + k] / Math.sqrt(this.baLen2[j]));
    const ui = unit(i), us = unit(s), ri = this.r0[i], rs = this.r0[s];
    const m = norm(ui.map((q, k) => q + us[k])), w = norm(sub(ui, us)), v = cross(m, w), cos = dot(ui, m);
    const x = (ri > rs ? -1 : 1) * Math.sqrt(Math.abs(ri * ri - rs * rs)) / (2 * cos);
    const J = [0, 1, 2].map((k) => this.a[i * 3 + k]);
    const gap = (side) => {
      const end = J.map((q, k) => q + x * w[k] + side * Math.min(ri, rs) * v[k]);
      let g = 0;
      for (const t of this.sisters[i]) if (t !== s) g = Math.max(g, 9 * (1 - smoothstep(-0.8, 0.4, this.capsule(t, end))));
      return g;
    };
    c = { J, m, w, v, cos, sin: dot(ui, w), x, k: Math.min(1.25, Math.max(0.45, (ri + rs) / 9)), gapUp: gap(1), gapDown: gap(-1) };
    this._carinas.set(key, c);
    return c;
  }

  /**
   * Position along and around branch i, for the surface pattern: arc (mm from the branch's start, not clamped to its
   * ends), and the direction from the axis as c (toward the posterior wall) and s (the side), a unit vector; off: how far
   * from the axis (mm).
   */
  around(i, p, out) {
    const o = i * 3, l = Math.sqrt(this.baLen2[i]);
    const ux = this.ba[o] / l, uy = this.ba[o + 1] / l, uz = this.ba[o + 2] / l;
    const dx = p[0] - this.a[o], dy = p[1] - this.a[o + 1], dz = p[2] - this.a[o + 2];
    const arc = dx * ux + dy * uy + dz * uz;
    const rx = dx - ux * arc, ry = dy - uy * arc, rz = dz - uz * arc;
    const qx = this.post[o], qy = this.post[o + 1], qz = this.post[o + 2];
    const c = rx * qx + ry * qy + rz * qz;
    const s = rx * (uy * qz - uz * qy) + ry * (uz * qx - ux * qz) + rz * (ux * qy - uy * qx);
    const rl = Math.sqrt(c * c + s * s) || 1;
    out.arc = arc; out.c = c / rl; out.s = s / rl; out.off = rl;
    return out;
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
