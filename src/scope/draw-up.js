// What the camera sees as suction draws fluid up out of the small airways (23/12/2026), for the look of it only: it moves
// neither the fluid nor the scope. How much comes, and out of which airway, is the fluid model's (fluid.js: up).
//
// In airways this narrow surface tension holds fluid right across the lumen, so it comes up as a plug and not as a pool.
// Each opening ahead of the tip has a face of it that keeps changing: a pale froth that fills the opening and is drawn
// out toward the channel, a dark hole that opens through the froth as air breaks past, clear water that wells up and
// sweeps over the carina and the lens as a sheet, and drops torn off it. When suction stops, or there is no more to
// come, the froth clears and what is left sinks back down the opening as a level, out of sight.
//
// While there is plenty, bubbles swell up all over the froth, run in to the channel and burst, many a second. With less
// than about a millilitre left there is no longer enough to bridge an airway: the froth parts, the openings stand empty,
// and only specks of spray come up now and then, until there is nothing left but the film on the wall.
//
// It has random numbers of its own, so a replay shows the same and nothing else that is left to chance changes.

import { clamp, smoothstep } from '../math.js';

export const FACES = 5, SHEETS = 2, DROPS = 40, FOAM = 56;
const FULL = 420;      // mm3/s up one opening that shows it at its plainest
const SINKS = 9;       // mm/s, the level as it goes back down, at first
const SWEEPS = 85;     // mm/s, a sheet on its way to the lens
const NEAR = 3.2;      // mm: no face comes closer to the lens than this; a sheet does
const PER_S = 60;      // drops torn off a second, at most
const SPECKS_S = 16;   // specks a second while the last of it is spat up
const FOAM_S = 150;    // bubbles a second that swell up over the froth, at most
const FAR = 26;        // mm: further off nothing is made out
const ease = (dt, s) => 1 - Math.exp(-dt / s);

export class DrawUp {
  /** fluid: AirwayFluid; rand: this run's own generator for it, 0..1 */
  constructor(fluid, rand) {
    this.fluid = fluid; this.rand = rand;
    this.faces = [];  // one for each opening: { b, s, froth, hole, k, laid, share, ... } branch, mm along it, 0..1 each (laid: on the wall toward the channel)
    this.sheets = []; // the same, on their way to the lens
    this.drops = [];  // { p, v, r, life }
    this.foam = [];   // bubbles, as bubble-view.js draws them: { pos, r, life, ... }
    this.act = 0;     // how much is coming up, 0..1
    this._owed = 0; this._due = 0;
  }

  get idle() { return !this.faces.length && !this.sheets.length && !this.drops.length && !this.foam.length; }

  /**
   * lens: { pos, fwd }, slice: the one it is in, port: the channel's mouth. Returns how hard the lens was hit this tick
   * (0..1), and whether a sheet of froth went over it.
   */
  step(dt, { lens = null, slice = -1, port = null, drawing = false } = {}) {
    const F = this.fluid, { cells } = F.grid, hit = { drops: 0, sheet: 0 };
    let sum = 0;
    if (lens && slice >= 0) {
      if (drawing && port) this._openings(slice, lens);
      const c = cells[slice], from = { b: c.branch, s: this._along(c, lens.pos) };
      for (const f of this.faces) {
        const act = drawing && port && f.on === slice ? Math.min(1, this._comes(f.first) / FULL) : 0;
        f.act += (act - f.act) * ease(dt, act > f.act ? 0.05 : 0.14);
        sum += f.act;
        this._face(f, dt, from, lens);
      }
      this.act += (Math.min(1, sum) - this.act) * ease(dt, 0.05);
      for (const s of this.sheets) if (this._sheet(s, dt, from)) hit.sheet = Math.max(hit.sheet, s.k * (0.4 + 0.6 * s.froth));
      if (port) { this._tear(dt, port, lens, hit); this._foams(dt, port, lens, drawing); }
      else this.foam.length = 0;
    } else { this.faces.length = 0; this.sheets.length = 0; this.drops.length = 0; this.foam.length = 0; this.act = 0; }
    this.faces = this.faces.filter((f) => f.k > 0.004 || f.act > 0.02);
    this.sheets = this.sheets.filter((s) => s.k > 0.01);
    return hit;
  }

  /** The openings ahead of this slice: the airways its own divides into, or its own where none is drawn beyond it. */
  _openings(slice, lens) {
    if (this._at === slice) { for (const f of this.faces) if (f.on === -1 && this._list.includes(f.b)) f.on = slice; if (this.faces.length >= this._list.length) return; }
    const { cells, links, first, count } = this.fluid.grid, b = cells[slice].branch, last = first[b] + count[b] - 1;
    const kids = cells[last].links.map((l) => links[l]).filter((L) => L.a === last).map((L) => cells[L.b].branch);
    this._at = slice; this._list = kids.length ? kids : slice < last ? [b] : [];
    for (const f of this.faces) f.on = this._list.includes(f.b) ? slice : -1;
    for (const x of this._list) {
      if (this.faces.some((f) => f.b === x) || this.faces.length >= FACES) continue;
      const at = x === b ? slice + 1 : first[x];
      if (!(this._comes(at) > (this.fluid.plenty < 1 ? 0.005 : 0.04) * FULL)) continue;
      const mouth = x === b ? this._along(cells[slice], lens.pos) + NEAR + 1 : 0.95 * cells[at].r;
      this.faces.push({ b: x, on: slice, first: at, own: x === b, mouth, s: mouth + 7, froth: 0.5, hole: 0, k: 0, laid: 0, act: 0, share: 0, blood: 0, how: 'wells', t: 0, for: 0.12, v: 0, turn: 6.283 * this.rand(), seed: 60 * this.rand(), pos: [0, 0, 0], a: cells[at].a, r: cells[at].r });
    }
  }

  /** One opening's face, one tick on. */
  _face(f, dt, from, lens) {
    const R = this.rand, { cells, first, count } = this.fluid.grid, L = count[f.b] * cells[first[f.b]].h;
    if (f.own) f.mouth = from.b === f.b ? from.s + NEAR + 1 : f.mouth;
    f.t += dt;
    if (this.fluid.plenty < 1 && this.fluid.rest > 0 && f.act > 0) { // too little to bridge it: what is there parts, and the opening stands empty
      const p = this.fluid.plenty, keeps = p * p;
      f.how = 'parts'; f.t = f.for = 0;
      f.froth += (0.35 * p - f.froth) * ease(dt, 0.12);
      f.hole += (1 - 0.5 * keeps - f.hole) * ease(dt, 0.09);
      f.laid += (0.4 * keeps * f.act - f.laid) * ease(dt, 0.09);
      f.k += (keeps * smoothstep(0.02, 0.22, f.act) - f.k) * ease(dt, 0.12);
      f.v = 0;
    } else if (f.act > 0.05) {
      if (f.t > f.for) {
        // froth most of the time; the more there is, the oftener clear water wells up
        const x = R(), was = f.how;
        f.how = was === 'wells' ? 'froth' : x < 0.5 * f.act ? 'wells' : x < 0.72 ? 'froth' : 'clears';
        f.t = 0; f.for = { froth: 0.3 + 0.55 * R(), wells: 0.13 + 0.07 * R(), clears: 0.18 + 0.3 * R() }[f.how];
        f.rest = 0.8 * R(); f.wide = 0.35 + 0.45 * R(); f.lies = 0.35 + 0.8 * R(); f.sent = false;
      }
      const u = f.t / f.for, thin = 1 - smoothstep(0.05, 0.6, f.act); // little comes: the opening stands mostly open
      const to = { froth: [0.6 + f.rest, 1, Math.max(f.wide * smoothstep(0.25, 0.95, u), 0.62 * thin)], wells: [0, 0.12, 0.2 * thin], clears: [2.4 + 2 * (f.rest || 0), 0.35, Math.max(0.55 * f.wide || 0, 0.7 * thin)] }[f.how];
      f.s += (f.mouth + to[0] - f.s) * ease(dt, 0.05);
      f.froth += (to[1] - f.froth) * ease(dt, 0.05);
      f.hole += (to[2] - f.hole) * ease(dt, 0.06);
      f.k += (smoothstep(0.02, 0.22, f.act) - f.k) * ease(dt, 0.05);
      f.laid += (Math.min(1, f.lies || 0.6) * smoothstep(0.15, 0.7, f.act) * f.froth - f.laid) * ease(dt, 0.09);
      f.v = 0;
      if (f.how === 'wells' && !f.sent && u > 0.6) { f.sent = true; if (f.act > 0.25) this._send(f, from); }
    } else {
      f.how = 'sinks'; f.t = f.for = 0;
      f.laid -= f.laid * ease(dt, 0.15);
      f.hole += (0 - f.hole) * ease(dt, 0.12);
      f.froth += (0 - f.froth) * ease(dt, 0.45);
      f.v += (SINKS - f.v) * ease(dt, 0.5);
      f.s += f.v * dt;
      if (f.s > Math.min(L, f.mouth + 13)) f.k *= Math.exp(-dt / 0.15);
      else if (f.on < 0) f.k *= Math.exp(-dt / 0.5);
    }
    f.share = this.fluid.mucus(f.first); f.blood = this.fluid.blood(f.first);
    this._place(f, L);
    f.near = Math.hypot(f.pos[0] - lens.pos[0], f.pos[1] - lens.pos[1], f.pos[2] - lens.pos[2]);
    if (f.near > FAR) f.k *= Math.exp(-dt / 0.1);
  }

  /** Water that has welled up out of an opening goes over the carina to the lens. */
  _send(f, from) {
    const { cells, first, count } = this.fluid.grid, i = first[from.b], end = f.own ? f.mouth : count[from.b] * cells[i].h - 0.4;
    if (this.sheets.length >= SHEETS || end - from.s < 1.5) return;
    const R = this.rand;
    this.sheets.push({ b: from.b, s: end, froth: R() < 0.35 ? 0.5 : 0.08, hole: 0, wide: 0.55 * R(), k: 0.1, share: f.share, blood: f.blood, turn: 6.283 * R(), seed: 60 * R(), pos: [0, 0, 0], a: cells[i].a, r: cells[i].r, hit: false });
  }

  _sheet(s, dt, from) {
    if (s.b !== from.b) { s.k = 0; return false; }
    s.s -= SWEEPS * dt;
    s.hole += (s.wide - s.hole) * ease(dt, 0.08);
    s.k += (1 - s.k) * ease(dt, 0.02);
    this._place(s, 1e9);
    if (s.s > from.s + 1.2) return false;
    if (s.hit) { s.k = 0; return false; } // (gone once it has reached the lens)
    return (s.hit = true);
  }

  /** Drops torn off the faces, toward the channel. Some strike the lens. */
  _tear(dt, port, lens, hit) {
    const R = this.rand;
    const { plenty, spits } = this.fluid, few = Math.max(spits, 0.6 * this.act * (1 - plenty)); // the last of it: specks, now and then, most of them at the lens
    this._owed += (PER_S * this.act * plenty + SPECKS_S * few) * dt;
    for (; this._owed >= 1; this._owed--) {
      const from = this.faces.filter((f) => f.act > (plenty < 0.5 ? 0 : 0.08));
      if (!from.length || this.drops.length >= DROPS) continue;
      const f = from[Math.floor(R() * from.length) % from.length], w = 6.283 * R(), x = 0.75 * f.r * Math.sqrt(R()), [u, v] = across(f.a);
      const p = f.pos.map((c, k) => c + x * (Math.cos(w) * u[k] + Math.sin(w) * v[k])), at = R() < (plenty < 0.5 ? 0.65 : 0.4) ? lens.pos : port;
      const d = at.map((c, k) => c + 1.6 * (R() - 0.5) - p[k]), mm = Math.hypot(...d) || 1, speed = 140 + 260 * R();
      this.drops.push({ p, v: d.map((c) => (c / mm) * speed), r: plenty < 0.5 ? 0.05 + 0.08 * R() : 0.07 + 0.17 * R() * R(), life: mm / speed, lens: at === lens.pos, blood: f.blood });
    }
    for (let k = this.drops.length - 1; k >= 0; k--) {
      const q = this.drops[k];
      q.life -= dt;
      for (let i = 0; i < 3; i++) q.p[i] += q.v[i] * dt;
      const ahead = lens.fwd[0] * (q.p[0] - lens.pos[0]) + lens.fwd[1] * (q.p[1] - lens.pos[1]) + lens.fwd[2] * (q.p[2] - lens.pos[2]);
      if (q.life > 0 && ahead > 1.6) continue;
      if (q.lens) hit.drops += q.r;
      this.drops[k] = this.drops[this.drops.length - 1]; this.drops.pop();
    }
  }

  /** Bubbles that swell up over the froth in the openings, jostle, are drawn in to the channel, the faster the nearer, and burst. */
  _foams(dt, port, lens, drawing) {
    const R = this.rand, from = drawing ? this.faces.filter((f) => f.act > 0.12 && f.k > 0.3) : [];
    if (from.length) this._due += FOAM_S * this.act * this.fluid.plenty * dt; else this._due = 0;
    for (; this._due >= 1; this._due--) {
      if (this.foam.length >= FOAM) continue;
      const f = from[Math.floor(R() * from.length) % from.length], [u, v] = across(f.a), w = 6.283 * R(), x = 0.92 * f.r * Math.sqrt(R()), big = R();
      const size = Math.min(0.14 + 1.15 * big * big * big, 0.55 * f.r);
      this.foam.push({ pos: f.pos.map((c, k) => c + x * (Math.cos(w) * u[k] + Math.sin(w) * v[k]) - 0.4 * size * f.a[k]), u, v, a: f.a, size, r: 0.25 * size, life: 0.16 + 0.34 * R(), swells: 0.05 + 0.07 * R(), turn: 6.283 * R(), speed: 0 });
    }
    for (let k = this.foam.length - 1; k >= 0; k--) {
      const q = this.foam[k], d = port.map((c, i) => c - q.pos[i]), mm = Math.hypot(...d) || 1;
      q.life -= dt;
      q.r = Math.min(q.size, q.r + (q.size * dt) / q.swells);
      q.turn += 34 * dt; q.speed += (Math.min(150, 30 + 260 / mm) - q.speed) * ease(dt, 0.09);
      const s = Math.min(mm, q.speed * dt), j = 16 * dt;
      for (let i = 0; i < 3; i++) q.pos[i] += (d[i] / mm) * s + j * (Math.sin(q.turn + 9 * q.size) * q.u[i] + Math.cos(1.37 * q.turn) * q.v[i]);
      const ahead = lens.fwd[0] * (q.pos[0] - lens.pos[0]) + lens.fwd[1] * (q.pos[1] - lens.pos[1]) + lens.fwd[2] * (q.pos[2] - lens.pos[2]);
      if (q.life > 0 && ahead > 1.8 && mm > 1 + q.r) continue;
      this.foam[k] = this.foam[this.foam.length - 1]; this.foam.pop();
    }
  }

  /** mm3/s through the slices from i on: the most of any, since the nearest are drawn from directly. */
  _comes(i) {
    const { cells } = this.fluid.grid, b = cells[i].branch;
    let q = 0;
    for (let j = i; j < i + 3 && j < cells.length && cells[j].branch === b; j++) q = Math.max(q, this.fluid.up[j]);
    return q;
  }

  _along(c, p) { return (c.k + 0.5) * c.h + c.a[0] * (p[0] - c.c[0]) + c.a[1] * (p[1] - c.c[1]) + c.a[2] * (p[2] - c.c[2]); }

  _place(f, L) {
    const { cells, first, count } = this.fluid.grid, i0 = first[f.b], h = cells[i0].h, s = clamp(f.s, 0, L), c = cells[i0 + clamp(Math.floor(s / h), 0, count[f.b] - 1)], z = s - (c.k + 0.5) * h;
    for (let k = 0; k < 3; k++) f.pos[k] = c.c[k] + c.a[k] * z;
    f.r = c.r;
  }
}

/** Two directions square to a. */
export function across(a) {
  const u = Math.abs(a[1]) < 0.9 ? [a[2], 0, -a[0]] : [0, -a[2], a[1]], l = Math.hypot(...u);
  for (let k = 0; k < 3; k++) u[k] /= l;
  return [u, [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]]];
}
