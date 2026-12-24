// Bubbles in the fluid lying in the airways (23/12/2026), for the look of it only: they move neither the fluid nor the
// scope. They come from the air a flush carries in with it, from suction that takes air along with the fluid, and from
// a stream that falls into a pool. They ride the stream over the carina and on down, gather along the edge of a pool
// (surface tension draws them up to the wall), and burst after a few seconds. Suction churns the fluid up, the more so the
// more of it comes: it seethes with bubbles, small and large, that swell up round the channel's mouth, jostle, leap, run in
// to it and burst within half a second or so.
//
// A bubble's place is its branch, how far along it lies and how far to the side; where that is in space follows from
// the fluid's surface there. They have random numbers of their own, so a replay shows the same bubbles and everything
// else that is left to chance in a run stays as it was.

import { clamp, smoothstep } from '../math.js';

export const MOST = 192;
const PER_ML = 3.5;     // that come with each mL flushed
const LIFE_S = 6;       // on average
const SLURP_S = [16, 190]; // a second, as suction takes air and fluid together: when hardly any comes, and when plenty does
const SWELLS_S = 0.22;  // how long one takes to swell up to its size; in the froth that suction makes a third of that
const FALL_S = 4;       // a second, where a stream runs into a pool
const RIDE = 1.5;       // the surface runs this much faster than the stream does on average
const THIN = 1.5;       // mm3 in a slice: less will not carry a bubble

export class Bubbles {
  /** fluid: AirwayFluid; rand: this run's own generator for them, 0..1 */
  constructor(fluid, rand) {
    this.fluid = fluid; this.rand = rand;
    this.list = [];    // { b, s, x, r, v, life, y, pos }: branch, mm along it, -1..1 across, radius, mm/s, s left, height, place
    this._owed = 0; this._air = 0; this._n = 0;
    this._wild = 0;    // 0..1, how hard suction churns it up
  }

  /** Air that came in with ml of saline landing in slice i; fizz: so many times as much, in a fine foam, most of it gone again within a second or two. */
  air(ml, i, fizz = 1) {
    if (i < 0) return;
    this._owed += PER_ML * fizz * ml;
    for (; this._owed >= 1; this._owed--) if (fizz > 1) this._make(i, 5, this.rand() < 0.8 ? 1.2 : 3, false, 0.55); else this._make(i, 4);
  }

  /** A new one in slice i, within `about` mm of its middle; fine: how large, against the usual. */
  _make(i, about, life = LIFE_S, froth = false, fine = 1) {
    const { cells } = this.fluid.grid, c = cells[i], R = this.rand;
    if (this.list.length >= MOST) return;
    if (froth && c.r < 3.6 && this.list.reduce((n, q) => n + (q.b === c.branch), 0) >= 7) return; // no room for more side by side
    const u = R(), size = froth ? Math.min(0.22 + 2.3 * u * u * u, 0.42 * c.r) : fine * Math.min(0.16 + 0.8 * u * u * u, 0.3 * c.r);
    this.list.push({ b: c.branch, s: (c.k + 0.5) * c.h + (2 * R() - 1) * about, x: 1.6 * R() - 0.8, r: froth ? 0.3 * size : size, size, v: 0, life: life * (0.4 + 1.2 * R()), y: null, pos: [0, 0, 0], turn: 6.283 * R(), froth, leaps: froth ? 0.9 * R() : 0 });
  }

  /** port: the channel's mouth; slice: where the froth it makes comes up; pull: 0..1, how hard it draws fluid; slurps: 0..1, how much air it takes as well; plenty: 0..1, how much comes up. */
  step(dt, { port = null, slice = -1, pull = 0, slurps = 0, plenty = 0 } = {}) {
    const F = this.fluid;
    if (!F.wet) { this.list.length = 0; this._owed = 0; return; }
    if (slurps > 0 && slice >= 0) {
      this._air = this._air + (SLURP_S[0] + (SLURP_S[1] - SLURP_S[0]) * plenty) * slurps * pull * dt;
      for (; this._air >= 1; this._air--) this._make(slice, 5 + 2 * plenty, 0.75 - 0.3 * plenty, true);
    }
    this._wild = pull * plenty;
    if (this._n++ % 12 === 0) this._falls(12 * dt);
    for (let k = this.list.length - 1; k >= 0; k--) if (!this._move(this.list[k], dt, port, pull)) { this.list[k] = this.list[this.list.length - 1]; this.list.pop(); }
    if (this._n % 4 === 0) this._part();
  }

  /** Where a stream runs down into a pool it takes air in with it. */
  _falls(dt) {
    const F = this.fluid, { cells } = F.grid;
    for (const c of cells) {
      const j = c.below, i = c.i;
      if (j < 0 || F.v[i] < 6 || F.speed[i] < 12 || F.fill(i) > 0.25) continue;
      if (F.lv[j] - F.floor[j] < 1.5 || F.lv[i] - F.lv[j] < 0.6) continue;
      if (this.rand() < FALL_S * Math.min(1, F.speed[i] / 40) * dt) this._make(j, 2, 3);
    }
  }

  /** One bubble, one tick on. False when it is gone. */
  _move(q, dt, port, pull) {
    const F = this.fluid, { cells, first, count, links } = F.grid;
    q.life -= dt;
    if (q.life <= 0) return false;
    let i0 = first[q.b], n = count[q.b], h = cells[i0].h, i = i0 + clamp(Math.floor(q.s / h), 0, n - 1);
    const still = F.v[i] < THIN, full = F.fill(i) > 0.97;
    if (still) q.life -= 4 * dt; // left on the wall it soon goes
    if (full) q.life -= 2 * dt;
    const c = cells[i];
    q.v += ((still ? 0 : full ? -25 * Math.sign(c.fall || 1) : RIDE * F.speed[i]) - q.v) * Math.min(1, dt / 0.1);
    q.s += q.v * dt;
    if (q.r < q.size) q.r = Math.min(q.size, q.r + (q.size * dt) / (q.froth ? SWELLS_S / 3 : SWELLS_S));
    // jostled where the fluid is stirred up
    const stir = F.stir[i];
    if (stir > 0.05 && !still) { const wild = 1 + 1.8 * this._wild; q.turn += (7 + 5 * stir) * wild * dt; q.s += 14 * stir * wild * Math.sin(q.turn) * dt; q.x += (9 * stir * wild * Math.cos(1.3 * q.turn + q.size * 9) * dt) / (q.half || c.r); }
    // on into the next airway that carries fluid, or back into the one before
    if (q.s > n * h) {
      let best = -1, most = THIN;
      for (const l of cells[i0 + n - 1].links) { const L = links[l]; if (L.a !== i0 + n - 1) continue; const w = F.v[L.b] * (1 + Math.max(0, F.speed[L.b])) * (0.5 + this.rand()); if (w > most) { most = w; best = L.b; } }
      if (best < 0) q.s = n * h;
      else { q.s -= n * h; q.b = cells[best].branch; q.x *= 0.7; }
    } else if (q.s < 0) {
      const up = cells[i0].links.map((l) => links[l]).find((L) => L.b === i0);
      if (!up || F.v[up.a] < THIN) q.s = 0;
      else { const p = cells[up.a]; q.b = p.branch; q.s += (p.k + 1) * p.h; }
    }
    this._place(q, dt);
    // to the edge of a pool, the sooner the nearer to it and the stiller it lies
    if (q.pool) q.x += Math.sign(q.x || 1) * (0.15 + 0.5 * q.x * q.x) * (1 - Math.min(1, Math.abs(q.v) / 60)) * dt * Math.min(1, 4 / q.half);
    q.x = clamp(q.x, -q.reach, q.reach);
    // drawn to the channel
    if (port && pull > 0.05) {
      const d = [0, 1, 2].map((k) => port[k] - q.pos[k]), mm = Math.hypot(...d);
      if (mm < 1.3 + q.r) return false;
      if (mm < 7 + 4 * this._wild) {
        const cc = cells[first[q.b]], v = pull * (160 / (1 + mm * mm * 0.5) + 26 * this._wild) * dt;
        q.s += (v * (d[0] * cc.a[0] + d[1] * cc.a[1] + d[2] * cc.a[2])) / mm;
        q.x += (v * (d[0] * cc.side[0] + d[1] * cc.side[1] + d[2] * cc.side[2])) / mm / q.half;
      }
    }
    return true;
  }

  /** Where it lies in space: on the surface of a pool, or on the film that runs down the wall. */
  _place(q, dt) {
    const F = this.fluid, { cells, first, count } = F.grid, i0 = first[q.b], n = count[q.b], h = cells[i0].h;
    const t = clamp(q.s / h, 0, n), i = i0 + Math.min(n - 1, Math.floor(t)), c = cells[i], z = q.s - (c.k + 0.5) * h;
    const deep = Math.min(c.deep, c.r), P = [0, 1, 2].map((k) => c.c[k] + c.a[k] * z);
    // the surface between the middles of two slices
    const j = i + (z < 0 ? -1 : 1), d = j >= i0 && j < i0 + n ? cells[j] : null;
    let e = F.lv[i];
    if (d && F.v[j] > THIN) e += (F.lv[j] - e) * Math.abs(z / h);
    const runs = F.runs(i) || F.lv[i] - F.floor[i] < 0.6 || F.v[i] < THIN;
    let off = runs ? deep - Math.min(0.6, F.film(i)) - 0.4 * q.r : clamp((-e - P[1]) / (c.low[1] || 1), -c.r, deep) + 0.25 * q.r;
    if (!runs && F.fill(i) > 0.97) off = -(c.r - q.r) * 0.85; // flooded: it lies against the roof
    q.y = q.y === null ? off : q.y + (off - q.y) * Math.min(1, dt / 0.06);
    q.pool = !runs;
    const flat = deep < 0.94 * c.r; // the trachea's back wall
    q.half = Math.max(0.5, Math.sqrt(Math.max(0.25, c.r * c.r - q.y * q.y)));
    q.reach = runs && !flat ? 0.75 : Math.max(0, 1 - (0.7 * q.r) / q.half);
    let side = q.x * q.half, down = q.y - q.leaps * this._wild * stirs(F.stir[i]) * q.r * Math.abs(Math.sin(1.7 * q.turn)); // thrown up off it
    if (runs && !flat) { const w = 0.6 * q.x; side = c.r * Math.sin(w); down = q.y * Math.cos(w); }
    for (let k = 0; k < 3; k++) q.pos[k] = P[k] + c.side[k] * side + c.low[k] * down;
  }

  /** No two in the same place: they lie side by side, as a froth. */
  _part() {
    const L = this.list;
    for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
      const p = L[a], q = L[b];
      if (p.b !== q.b) continue;
      const ds = q.s - p.s, dx = (q.x - p.x) * 0.5 * (p.half + q.half) || 0, mm = Math.hypot(ds, dx), gap = p.r + q.r;
      if (!(mm < gap) || mm < 1e-6) continue;
      const k = (0.3 * (gap - mm)) / mm;
      p.s -= k * ds; q.s += k * ds; p.x -= (k * dx) / p.half; q.x += (k * dx) / q.half;
    }
  }
}

const stirs = (x) => Math.min(1, 1.5 * x);

/** How plain a bubble is (0..1): it swells up as it comes and is gone in a moment when it bursts. */
export const plain = (q) => smoothstep(0, 0.05, q.life);
