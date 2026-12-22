// Fluid in the airways (22/12/2026): saline, mucus and blood that run, pool and flood by gravity with the patient
// supine, until suction takes them out or they run too far down to come back.
//
// Every branch is cut into slices about 4 mm long. A slice knows how deep a given volume stands in it (measured once
// from the airway's own shape), and passes fluid to a neighbour whose surface is lower, over whatever sill lies
// between them. So a flush in the trachea runs down its back wall, turns into whichever bronchus lies lower and ends in
// the dependent segments, and a segment that is full backs up into the one above it.
//
// Beyond the smallest airways drawn there is a store for each: part of what gets there is lost to the lung and the
// rest can be drawn back, best with the scope wedged. How much comes back differs from run to run.
//
// It reads the airway and changes nothing the scope feels. All of it is plain arithmetic at a fixed step, so a replay
// floods the same airways again.

import { clamp, smoothstep } from '../math.js';
import { slicesAlong } from '../anatomy/slices.js';

/** Where the numbers come from; estimates are listed in the debug panel. */
export const FLUID = {
  runMmS: { value: 75, basis: 'estimate', note: 'how fast a stream 2 mm deep would run straight down; it slows with the slope and when shallow' },
  returnShare: {
    value: { mean: 0.51, sd: 0.13, lo: 0.1, hi: 0.85 }, basis: 'derived',
    note: 'of the fluid that gets past the airways drawn, how much suction can bring back. Lavage with the scope wedged returned 52% '
      + 'on average, 9 to 86% (Shikano 2021, doi 10.1111/crj.13462), median 51%, middle half 39 to 60% (Shimoda 2022, doi 10.1371/journal.pone.0275377)',
  },
  siteShare: { value: 0.04, basis: 'derived', note: 'more from the middle lobe and lingula than elsewhere (53.5 against 49.2%, Shikano 2021)' },
  distalMlS: { value: 0.02, basis: 'estimate', note: 'how fast each of the smallest airways lets fluid on down, mL/s under 5 mm of it (faster under more)' },
  wedgedMlS: { value: 2, basis: 'estimate', note: 'how fast suction returns it with the scope wedged, mL/s' },
  openShare: { value: 0.08, basis: 'estimate', note: 'share of that rate when the scope is in the segment but not wedged' },
};

/** The numbers the debug panel can change during a run, and what each starts as. */
export const FLUID_TUNING = {
  runMmS: FLUID.runMmS.value, returnMean: FLUID.returnShare.value.mean, distalMlS: FLUID.distalMlS.value,
  wedgedMlS: FLUID.wedgedMlS.value, openShare: FLUID.openShare.value,
};

export const KINDS = ['saline', 'mucus', 'blood'];
const NK = KINDS.length;
const N = 9;              // points across a slice, each way, to measure it
const STEPS = 16;         // entries in a slice's table of depth against volume
const HEAD = 60;          // mm of head when a full slice holds twice its volume
const LIFT = 1.8;         // mm: suction lifts the surface this far to the channel, about the channel's own width
const CALMS_S = 2.2;      // s, in which most of the stir in it dies down
const DRY = 0.5;          // mm3 (half a microlitre) left in a slice counts as dry
const STORE_MM = 8;       // the store's floor lies this far on from the end of the last airway drawn
const STORE_ML = 2, STORE_RISE = 25; // and its surface rises this much (mm) with each so many mL

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const DOWN = [0, 1, 0]; // supine: the back is down

/** The slices of an airway, with their depths and neighbours. Made once for each distance field. */
const made = new WeakMap();
export function slicesOf(sdf) {
  let g = made.get(sdf);
  if (!g) made.set(sdf, (g = buildSlices(sdf)));
  return g;
}

function buildSlices(sdf) {
  const B = sdf.airway.branches, cells = [], { first, count } = slicesAlong(B);
  B.forEach((b, i) => {
    const n = count[i], h = b.length / n;
    const a = b.dir, fall = a[1]; // how steeply the branch runs down, -1 to 1
    let side = cross(a, DOWN);
    const l = Math.hypot(side[0], side[1], side[2]);
    side = l > 1e-3 ? side.map((x) => x / l) : [1, 0, 0];
    const low = cross(side, a); // square to the axis, as near to down as it goes
    const lowY = low[1] < 0 ? -1 : 1;
    const steep = smoothstep(0.6, 0.85, Math.abs(fall));
    for (let k = 0; k < n; k++) {
      const t0 = k / n, c = [0, 1, 2].map((x) => b.start[x] + a[x] * h * (k + 0.5));
      const r = b.r0 + (b.r1 - b.r0) * smoothstep(0.5, 1, t0 + 0.5 / n);
      const own = [], all = [], step = (2 * r) / N, p = [0, 0, 0], down = low.map((x) => x * lowY);
      const deep = clamp(sdf.raycast(c, down, 1.1 * r), 0.5 * r, 1.1 * r), sinks = Math.abs(fall) * steep;
      const bottom = -(c[1] + down[1] * deep + 0.5 * h * sinks);
      let m1 = 0;
      for (let q = 0; q < 3; q++) {
        const z = ((q + 0.5) / 3 - 0.5) * h;
        for (let u = 0; u < N; u++) for (let v = 0; v < N; v++) {
          const x = (u + 0.5) * step - r, y = ((v + 0.5) * step - r) * lowY;
          for (let m = 0; m < 3; m++) p[m] = c[m] + a[m] * z + side[m] * x + low[m] * y;
          if (sdf.capsule(i, p) >= 0) continue;
          // height; along a gentle slope the slice counts as level. Each point stands for the room round it, so it is
          // put anywhere within that: in rows, the surface would rise in jumps (of 2 mm in the trachea)
          m1++;
          const e = Math.max(bottom, -(p[1] - a[1] * z * (1 - steep)) + (((m1 * 0.618034) % 1) - 0.5) * step * down[1] + (((m1 * 0.754878) % 1) - 0.5) * (h / 3) * sinks);
          all.push(e);
          const at = sdf.locate(p);
          if (at && at.index === i) own.push(e);
        }
      }
      const pts = own.length >= 0.25 * all.length && own.length > 12 ? own : all;
      pts.sort((x, y) => x - y);
      const level = new Float64Array(STEPS + 1);
      for (let s = 0; s <= STEPS; s++) level[s] = pts[Math.min(pts.length - 1, Math.round((s / STEPS) * (pts.length - 1)))];
      level[0] = bottom;
      for (let s = 1; s <= STEPS; s++) level[s] = Math.max(level[s], level[s - 1] + 1e-3);
      cells.push({ i: cells.length, branch: i, k, c, r, h, a, side, low: down, deep, fall, steep: steep > 0.5, full: (pts.length * step * step * h) / 3, level, links: [], below: -1, store: -1 });
    }
  });
  const links = [];
  const join = (x, y) => { const l = { a: x, b: y, mm: Math.max(2, Math.hypot(...cells[x].c.map((q, m) => q - cells[y].c[m]))), r: Math.min(cells[x].r, cells[y].r) }; cells[x].links.push(links.length); cells[y].links.push(links.length); links.push(l); };
  B.forEach((b, i) => {
    for (let k = 1; k < count[i]; k++) join(first[i] + k - 1, first[i] + k);
    const p = sdf.parentIdx[i];
    if (p < 0) return;
    // from its parent's end, or from the slice it leaves (a tracheal bronchus)
    const back = b.startOffsetFromParentEnd || 0, h = B[p].length / count[p];
    join(first[p] + clamp(count[p] - 1 - Math.floor(back / h), 0, count[p] - 1), first[i]);
  });
  // the neighbour that lies lowest, if any lies lower: where a slice empties to
  for (const c of cells) {
    let y = c.c[1] + 0.5;
    for (const l of c.links) { const d = cells[links[l].a === c.i ? links[l].b : links[l].a]; if (d.c[1] > y) { y = d.c[1]; c.below = d.i; } }
  }
  const stores = [];
  B.forEach((b, i) => {
    if (b.children.length) return;
    const cell = first[i] + count[i] - 1;
    cells[cell].store = stores.length;
    stores.push({ cell, floor: -(b.end[1] + b.dir[1] * STORE_MM), good: /^(RML|LING)$/.test(b.lobe || '') || /^(RB[45]|LB[45])/.test(b.slot || '') });
  });
  return { cells, links, stores, first, count };
}

export class AirwayFluid {
  /** rand: the run's own generator, 0..1; tuning: any of FLUID_TUNING that differ */
  constructor(sdf, rand, tuning = {}) {
    this.sdf = sdf;
    this.set = { ...FLUID_TUNING };
    const g = (this.grid = slicesOf(sdf));
    const n = g.cells.length;
    this.v = new Float64Array(n);                 // mm3 in each slice
    this.mix = new Float64Array(n * NK);          // of each kind
    this.speed = new Float64Array(n);             // mm/s, down the branch, for the look of it
    this.stir = new Float64Array(n);              // 0..1, how much it has been stirred, by a flush, suction or the scope, for the look of it
    this._in = new Float64Array(n * NK); this._ran = new Uint8Array(n);
    this.lv = new Float64Array(n); this.floor = new Float64Array(n);
    for (let i = 0; i < n; i++) this.lv[i] = this.floor[i] = g.cells[i].level[0];
    const m = FLUID.returnShare.value, run = m.sd * bell(rand); // this run's departure from the average
    this.stores = g.stores.map((s) => ({ v: 0, mix: new Float64Array(NK), off: run + 0.05 * bell(rand) + (s.good ? 0.5 : -0.5) * FLUID.siteShare.value, share: 0 }));
    this.tune(tuning);
    this.gone = 0;     // mm3 that will not come back
    this.wet = false;
    this.block = -1; this.blockBy = 1; // the slice the tip is in, and how much of it the scope leaves open
    this.version = 0;
    this.resets = 0;   // places emptied because their numbers went wrong; should stay 0
  }

  /** Change any of FLUID_TUNING now. A new average return applies to what runs down from here on. */
  tune(o) {
    for (const k of Object.keys(FLUID_TUNING)) if (Number.isFinite(o[k])) this.set[k] = o[k];
    const m = FLUID.returnShare.value;
    for (const s of this.stores) s.share = clamp(this.set.returnMean + s.off, m.lo, m.hi);
  }

  /** The height of the surface with this much in slice i. */
  _level(i, v) {
    const c = this.grid.cells[i], L = c.level;
    if (v <= 0) return L[0];
    const f = v / c.full;
    if (f >= 1) return L[STEPS] + (f - 1) * HEAD;
    const x = f * STEPS, s = Math.floor(x);
    return L[s] + (L[s + 1] - L[s]) * (x - s);
  }
  /** How much slice i holds up to a height. */
  _below(i, e) {
    const c = this.grid.cells[i], L = c.level;
    if (e <= L[0]) return 0;
    if (e >= L[STEPS]) return c.full * (1 + (e - L[STEPS]) / HEAD);
    let s = 0;
    while (L[s + 1] < e) s++;
    return (c.full * (s + (e - L[s]) / (L[s + 1] - L[s]))) / STEPS;
  }
  /** mm3 that raises the surface of slice i by 1 mm. */
  _area(i) {
    const c = this.grid.cells[i], f = this.v[i] / c.full;
    if (f >= 1) return c.full / HEAD;
    const s = Math.floor(f * STEPS);
    return c.full / STEPS / (c.level[s + 1] - c.level[s]);
  }

  /** The slice a point lies in, or -1 (outside the tree). */
  at(p) {
    const w = this.sdf.locate(p);
    if (!w) return -1;
    const g = this.grid;
    return g.first[w.index] + Math.min(g.count[w.index] - 1, Math.floor(w.t * g.count[w.index]));
  }
  /** In a steep airway fluid stands level only where it is held up from below; otherwise it is a film down the wall. */
  runs(i) {
    const c = this.grid.cells[i];
    return c.steep && c.below >= 0 && this.v[i] < 0.5 * c.full && this.v[c.below] < 0.9 * this.grid.cells[c.below].full;
  }
  /** How deep that film is at its middle (mm): what lies in a round pipe of this bore. */
  film(i) { const c = this.grid.cells[i]; return c.r * Math.pow((1.67 * Math.min(this.v[i], c.full)) / c.full, 2 / 3); }

  /** How far the surface at slice i stands above a point (mm, negative: the point is clear of it), or -99 when dry. */
  over(i, p) {
    if (i < 0 || this.v[i] < DRY) return -99;
    const c = this.grid.cells[i], x = p[0] - c.c[0], y = p[1] - c.c[1], z = p[2] - c.c[2];
    if (this.runs(i)) return x * c.low[0] + y * c.low[1] + z * c.low[2] - Math.min(c.deep, c.r) + this.film(i);
    let e = this.lv[i];
    if (!c.steep) { // between the middles of two slices the surface runs from the one level to the other
      const t = (x * c.a[0] + y * c.a[1] + z * c.a[2]) / c.h, j = t < 0 ? i - 1 : i + 1, d = this.grid.cells[j];
      if (d && d.branch === c.branch && (this.v[j] >= DRY || this.lv[j] < e)) e += (this.lv[j] - e) * Math.min(0.5, Math.abs(t));
    }
    return e + p[1];
  }
  /** 0..1, how full slice i is. */
  fill(i) { return i < 0 ? 0 : Math.min(1, this.v[i] / this.grid.cells[i].full); }

  add(i, ml, kind = 0) {
    if (i < 0 || ml <= 0) return;
    this.v[i] += ml * 1000; this.mix[i * NK + kind] += ml * 1000;
    this.lv[i] = this._level(i, this.v[i]);
    this.wet = true; this.version++;
    this.stir[i] = 1;
  }

  /** The scope moving through it, or anything else that stirs it. */
  rouse(i, much) { if (i >= 0 && this.v[i] >= DRY) this.stir[i] = Math.max(this.stir[i], much); }

  /** The scope's tip in slice i leaves this share of the airway open behind it. */
  scope(i, r) {
    this.block = i;
    this.blockBy = i < 0 ? 1 : Math.max(0.02, 1 - (r / this.grid.cells[i].r) ** 2);
  }

  step(dt) {
    if (!this.wet) return;
    const { cells, links, stores } = this.grid, v = this.v, lv = this.lv, C = this.set.runMmS;
    this._ran.fill(0);
    this._sound();
    this._calm(dt);
    // one pair of slices after another, from the far ends back to the trachea, so that what has just run on makes room
    // for what follows. (Worked out all at once, a slice fed from three sides was sent past level and back every tick.)
    for (let l = links.length - 1; l >= 0; l--) {
      const { a, b, mm, r } = links[l];
      if (v[a] < DRY && v[b] < DRY) continue;
      const dz = lv[a] - lv[b], from = dz > 0 ? a : b, to = dz > 0 ? b : a, drop = Math.abs(dz);
      if (v[from] < DRY || drop < 1e-9) continue; // level with each other: nothing runs (and drop divides below)
      const over = lv[from] - Math.max(this.floor[a], this.floor[b]); // over the sill between them
      if (over <= 0.02) continue;
      const x = Math.min(1, over / (2 * r));
      let area = Math.PI * r * r * Math.min(1, 1.3 * x * Math.sqrt(x));
      if (from === this.block || to === this.block) if (l === this._behind()) area *= this.blockBy * Math.sqrt(this.blockBy);
      const s = Math.min(300, C * Math.sqrt(drop / mm) * Math.min(1, Math.pow(over / 2, 2 / 3)));
      const even = drop / (1 / this._area(from) + 1 / this._area(to));
      // never past level with each other: a small step on the flat, a long one down a slope
      let q = Math.min(area * s * dt, (0.3 + 0.6 * clamp((this.floor[from] - this.floor[to]) / drop, 0, 1)) * even, (0.9 * v[from]) / cells[from].links.length);
      // (a slice rises much faster once it is full, so that step can still take it past the other: halve it then)
      for (let n = 0; n < 6 && this._level(to, v[to] + q) > this._level(from, v[from] - q); n++) q *= 0.5;
      if (!(q > 0)) continue;
      const wetA = Math.max(0.3, Math.PI * r * r * this.fill(from)), run = dz > 0 ? q : -q;
      this.speed[from] += (clamp(run / dt / wetA, -300, 300) - this.speed[from]) * 0.2; this._ran[from] = 1;
      this._pass(from, to, q);
    }
    this._in.fill(0);
    // on into the small airways, or slowly back out of those that lie higher
    for (let s = 0; s < stores.length; s++) {
      const { cell, floor } = stores[s], st = this.stores[s];
      if (v[cell] < DRY && st.v < DRY) continue;
      const top = Math.max(floor + (st.v / (STORE_ML * 1000)) * STORE_RISE, this.floor[cell]);
      const head = lv[cell] - top;
      if (head > 0 && v[cell] >= DRY) {
        const q = Math.min(this.set.distalMlS * 1000 * Math.min(25, head / 5) * dt, 0.3 * v[cell]);
        for (let k = 0; k < NK; k++) {
          const x = (q * this.mix[cell * NK + k]) / v[cell];
          this._in[cell * NK + k] -= x; st.mix[k] += x * st.share; st.v += x * st.share; this.gone += x * (1 - st.share);
        }
      } else if (floor > lv[cell] && st.v > 0) this._fromStore(st, Math.min(st.v, 0.2 * this.set.distalMlS * 1000 * dt), (k, x) => { this._in[cell * NK + k] += x; });
    }
    let any = 0;
    for (let i = 0; i < v.length; i++) {
      let t = 0;
      for (let k = 0; k < NK; k++) { const j = i * NK + k; this.mix[j] = Math.max(0, this.mix[j] + this._in[j]); t += this.mix[j]; }
      if (t !== v[i]) { v[i] = t; lv[i] = this._level(i, t); }
      if (t > 0) any += t; else this.speed[i] = 0;
      if (!this._ran[i]) this.speed[i] *= 0.9; // nothing left it: it lies still
    }
    for (const s of this.stores) any += s.v;
    if (any < DRY) this.wet = false;
    this.version++;
  }

  /** The stir in it spreads to the fluid on either side, and dies down. */
  _calm(dt) {
    const s = this.stir, v = this.v, k = Math.min(0.3, 6 * dt), keep = Math.exp(-dt / CALMS_S);
    for (const { a, b } of this.grid.links) if (v[a] >= DRY && v[b] >= DRY && s[a] !== s[b]) { const d = k * (s[a] - s[b]); s[a] -= d; s[b] += d; }
    for (let i = 0; i < s.length; i++) s[i] = v[i] < DRY || s[i] < 1e-4 ? 0 : s[i] * keep;
  }

  /** Empty any slice whose numbers have gone wrong, before it can spread to the rest and to the lens. */
  _sound() {
    for (let i = 0; i < this.v.length; i++) {
      let t = this.v[i] + this.lv[i];
      for (let k = 0; k < NK; k++) t += this.mix[i * NK + k];
      if (Math.abs(t) < 1e9) continue;
      for (let k = 0; k < NK; k++) this.mix[i * NK + k] = 0;
      this.v[i] = 0; this.lv[i] = this.floor[i]; this.speed[i] = 0; this.resets++;
    }
  }

  /** q mm3 from one slice to another, each kind in its share. */
  _pass(from, to, q) {
    const f = q / this.v[from];
    let a = 0, b = 0;
    for (let k = 0; k < NK; k++) {
      const i = from * NK + k, j = to * NK + k, x = this.mix[i] * f;
      a += (this.mix[i] -= x); b += (this.mix[j] += x);
    }
    this.v[from] = a; this.v[to] = b;
    this.lv[from] = this._level(from, a); this.lv[to] = this._level(to, b);
  }

  /** The link from the tip's slice back toward the trachea. */
  _behind() {
    const c = this.grid.cells[this.block];
    return this.block > 0 ? c.links.find((l) => this.grid.links[l].b === this.block) : -1;
  }

  _fromStore(st, q, put) {
    if (st.v <= 0) return 0;
    for (let k = 0; k < NK; k++) { const x = (q * st.mix[k]) / st.v; st.mix[k] -= x; if (put) put(k, x); }
    st.v = Math.max(0, st.v - q);
    return q;
  }
  _take(i, q) {
    if (q <= 0) return 0;
    const f = 1 - q / this.v[i];
    for (let k = 0; k < NK; k++) { this._got[k] += this.mix[i * NK + k] * (1 - f); this.mix[i * NK + k] *= f; }
    this.v[i] *= f;
    this.lv[i] = this._level(i, this.v[i]);
    return q;
  }

  /**
   * Suction at the channel's mouth (port, in slice i), up to ml. The channel must be in the fluid, or within
   * LIFT of it. Wedged (0..1), it also empties the airways beyond and draws on what has run further down.
   * Returns what came up, in mL; this.taken holds how much of it was of each kind.
   */
  suck(i, port, ml, wedged, dt) {
    const got = (this._got = [0, 0, 0]);
    this.taken = got;
    if (!this.wet || i < 0 || ml <= 0) return 0;
    const g = this.grid, want = ml * 1000, reach = -port[1] - LIFT;
    let left = want;
    const near = [i];
    for (let ring = 0, a = 0; ring < 2; ring++) for (const end = near.length; a < end; a++) for (const l of g.cells[near[a]].links) { const L = g.links[l], j = L.a === near[a] ? L.b : L.a; if (!near.includes(j)) near.push(j); }
    for (const j of near) {
      if (left <= 0) break;
      if (this.lv[j] <= reach || this.v[j] < DRY) continue;
      const q = this._take(j, Math.min(left, Math.max(0, this.v[j] - this._below(j, reach))));
      left -= q;
      if (q > 0) this.stir[j] = 1;
    }
    // beyond the tip
    const inSegment = g.cells[i].r < 3.6, pull = Math.max(wedged, inSegment ? this.set.openShare : 0);
    if (left > 0 && pull > 0) {
      let far = Math.min(left, this.set.wedgedMlS * 1000 * pull * dt);
      const under = this._beyond(i);
      for (const j of under) { if (far <= 0) break; if (this.v[j] >= DRY) { const q = this._take(j, Math.min(far, this.v[j])); far -= q; left -= q; } }
      for (const j of under) {
        if (far <= 0) break;
        const s = g.cells[j].store;
        if (s < 0 || this.stores[s].v <= 0) continue;
        const q = this._fromStore(this.stores[s], Math.min(far, this.stores[s].v), (k, x) => { got[k] += x; });
        far -= q; left -= q;
      }
    }
    if (left < want) this.version++;
    return (want - left) / 1000;
  }
  /** The slices beyond slice i, nearest first. */
  _beyond(i) {
    if (this._byI === i) return this._byList;
    const list = [], { cells, links } = this.grid;
    for (let q = [i], a = 0; a < q.length; a++) for (const l of cells[q[a]].links) if (links[l].a === q[a]) { q.push(links[l].b); list.push(links[l].b); }
    this._byI = i; this._byList = list;
    return list;
  }

  /** The share that will be returned from beyond slice i, averaged over the airways there, or null outside them. */
  shareBeyond(i) {
    if (i < 0) return null;
    let n = 0, t = 0;
    for (const j of [i, ...this._beyond(i)]) { const s = this.grid.cells[j].store; if (s >= 0) { n++; t += this.stores[s].share; } }
    return n ? t / n : null;
  }

  /** mL in the airways drawn, and further down but still within reach of suction. */
  total() {
    let a = 0, b = 0;
    if (this.wet) { for (const x of this.v) a += x; for (const s of this.stores) b += s.v; }
    return { airways: a / 1000, distal: b / 1000, gone: this.gone / 1000 };
  }
}

/** Roughly normal, mean 0, spread 1, within 2.4. */
function bell(rand) { return clamp((rand() + rand() + rand() + rand() - 2) * 1.732, -2.4, 2.4); }
