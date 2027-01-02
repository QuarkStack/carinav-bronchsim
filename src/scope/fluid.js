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
// Mucus comes in two forms. Mixed into the fluid it runs with it, the slower the more there is. Thick mucus sticks where
// it lies ("gel"): like toothpaste it holds until enough of it lies on a steep enough slope, so it fills the lower part
// of an airway or plugs it, and fluid dams up behind it. Saline washing over it takes it up into the fluid bit by bit,
// and suction draws it straight up when the channel touches it, slowly.
//
// How cloudy the fluid is goes by the mucus it holds for the volume it has at that moment: more mucus, cloudier; more
// saline, clearer. The lung takes up saline but no mucus or blood, so what is left gets cloudier as saline goes. Stirred
// fluid mixes with what lies next to it, and breathing mixes it a little all the time.
//
// Blood (23/12/2026) runs like the rest, a little slower than saline, and colours it by its share. None of it is lost to
// the lung. Where it stands still for some minutes and is not too diluted it clots: the clot sticks like thick mucus, in the
// same place (`clot` is the part of `gel` that is clot), but it is firmer, washes away more slowly and comes up more slowly.
//
// With a mouth start the mouth, the throat and the larynx have slices too (24/12/2026; slices.js). Nothing is taken up there and
// nothing is lost: what is not sucked out gathers behind the larynx until it spills over between the arytenoids, through the
// cords. A cough brings it back up there.
//
// It reads the airway and changes nothing the scope feels. All of it is plain arithmetic at a fixed step, so a replay
// floods the same airways again.

import { clamp, smoothstep } from '../math.js';
import { slicesAlong } from '../anatomy/slices.js';

/** Where the numbers come from; estimates are listed in the debug panel. */
export const FLUID = {
  runMmS: { value: 500, basis: 'estimate', note: 'how fast a stream 2 mm deep would run straight down; it slows with the slope and when shallow. '
      + 'Worked out: water 0.5 to 1 mm deep on the 24 degree slope of the trachea reaches 0.3 to 1.3 m/s, and at most about 0.9 m/s from a standstill over 100 mm; taken at the slow end, as a real wall is uneven and coated in mucus' },
  returnShare: {
    value: { mean: 0.51, sd: 0.13, lo: 0.08, hi: 0.9 }, basis: 'derived',
    note: 'how much of a lavage of 150 mL suction can bring back. With the scope wedged 52% came back '
      + 'on average, 9 to 86% (Shikano 2021, doi 10.1111/crj.13462), median 51%, middle half 39 to 60% (Shimoda 2022, doi 10.1371/journal.pone.0275377)',
  },
  holds: {
    value: { first: 0.81, ml: 152 }, basis: 'derived',
    note: 'the first saline to reach a segment mostly stays there, wetting it; of what follows more and more comes back. Share lost of the next mL: 0.81 at the start, '
      + 'and a third of that after 150 mL. Fitted to 50 mL that returned 15.5 and 50 mL more that returned 25 (Levy 2018, doi 10.1186/s12931-018-0786-z); '
      + 'it then gives 49% of 150 mL and 55% of 200 mL (published: 51 and 58%, Heron 2012, doi 10.1111/j.1365-2249.2011.04529.x)',
  },
  absorbH: { value: 0.53, basis: 'derived', note: 'share of the saline in the small airways that the lung takes up in an hour (53% after whole lung lavage in 4 patients, doi 10.1378/chest.120.1.271)' },
  raiseMmS: { value: 110, basis: 'estimate', note: 'how fast wedged suction brings fluid up through the airways ahead of the tip' },
  siteShare: { value: 0.04, basis: 'derived', note: 'more from the middle lobe and lingula than elsewhere (53.5 against 49.2%, Shikano 2021)' },
  distalMlS: { value: 0.012, basis: 'estimate', note: 'how fast each of the smallest airways lets fluid on down, mL/s under 5 mm of it (faster under more). Set so that a wedged lavage returns the published share' },
  clings: {
    value: 0.25, basis: 'estimate',
    note: 'mL that stays on the wall of the small airways of each segment as a film, out of reach of suction: about 100 cm2 of wall with some 25 micrometres on it. '
      + 'The wall does take fluid up, but slowly: about 5 microlitres an hour for each cm2, with a resting film of 5 to 10 micrometres (review: PMC1570918)',
  },
  wedgedMlS: { value: 2, basis: 'estimate', note: 'how fast suction returns it with the scope wedged, mL/s' },
  openShare: { value: 0.08, basis: 'estimate', note: 'share of that rate when the scope is in the segment but not wedged' },
  yieldPa: {
    value: 25, basis: 'derived',
    note: 'how hard thick mucus must be pushed before it gives (yield stress). Sputum: 1 to 40 Pa in COPD, 0.1 to 100 Pa in cystic '
      + 'fibrosis, under 3 Pa in health (reviews: Abrami 2024, doi 10.3390/ijms25031933; arXiv 2510.15562). At 25 Pa a layer 2.5 mm thick stays on an upright wall',
  },
  thinsAt: { value: 0.2, basis: 'estimate', note: 'the share of mucus at which the fluid runs at half the speed of saline' },
  washS: { value: 0.9, basis: 'estimate', note: 'share of the thick mucus that saline rushing over it takes up each second: a flush with suction clears about half of a small plug, so it takes 2 or 3' },
  soakS: { value: 0.008, basis: 'estimate', note: 'and that lying still on it' },
  clouds: {
    value: 0.2, basis: 'estimate',
    note: 'how cloudy mucus makes the fluid: the light lost in each mm, for a fluid that is all mucus. It goes by the share of mucus alone, so saline clears '
      + 'it. At a third mucus the lens sees 2 to 3 cm ahead, at a thirtieth it is almost clear',
  },
  swells: {
    value: 10, basis: 'estimate',
    note: 'thick mucus taken up by saline swells with it to this many times its volume of cloudy mucus. 1 mL of it in 30 mL of fluid is then as cloudy as '
      + 'mucoid secretions (the lens sees 2 to 3 cm), and in 200 mL almost clear',
  },
  breathS: { value: 0.15, basis: 'estimate', note: 'and how fast breathing mixes the fluid in the small airways with what stands above them, a second' },
  blendS: { value: 5, basis: 'estimate', note: 'how fast stirring mixes the fluid of neighbouring places (4 mm apart), a second' },
  thicker: {
    value: { runs: 1, draws: 0.5 }, basis: 'estimate',
    note: 'blood is about four times as thick as saline: undiluted it runs at half the speed here and comes up the channel at two thirds; less so when diluted',
  },
  clotS: {
    value: 300, basis: 'derived',
    note: 'how long blood stands still in an airway before it clots. In a tube it takes 2 to 8 minutes (capillary), or 9 to 15 (glass, Lee-White): textbook ranges',
  },
  clotting: { value: { from: 0.3, still: 0.15, overS: 60 }, basis: 'estimate', note: 'blood diluted below this share does not clot, nor does it while it is stirred; once it starts it takes a minute or so' },
  firmer: { value: { holds: 4, washes: 0.3, draws: 0.5 }, basis: 'estimate', note: 'clot against thick mucus: how much harder it holds, and how fast saline takes it up and suction draws it' },
  bleedMlS: { value: 0.08, basis: 'estimate', note: 'a bleeding segment oozes this fast at first (about 5 mL a minute), and less and less over the next minutes' },
  thickMl: { value: 0.03, basis: 'estimate', note: 'thick mucus comes up the channel at this share of the speed of saline' },
};

/** The numbers the debug panel can change during a run, and what each starts as. */
export const FLUID_TUNING = {
  runMmS: FLUID.runMmS.value, returnMean: FLUID.returnShare.value.mean, distalMlS: FLUID.distalMlS.value,
  wedgedMlS: FLUID.wedgedMlS.value, openShare: FLUID.openShare.value, yieldPa: FLUID.yieldPa.value, clouds: FLUID.clouds.value,
  bleedMlS: FLUID.bleedMlS.value, clotS: FLUID.clotS.value,
};

export const KINDS = ['saline', 'mucus', 'blood'];
const NK = KINDS.length;
const N = 9;              // points across a slice, each way, to measure it
const STEPS = 16;         // entries in a slice's table of depth against volume
const HEAD = 60;          // mm of head when a full slice holds twice its volume
const PASSES = 4;         // steps of the running fluid in each tick: with one, a fast stream moves less than one slice a tick and piles up
const FASTEST = 1000;     // mm/s, the most that a stream reaches over the length of the trachea
const LAST_ML = [0.6, 1.4]; // less than the first of these within reach: air breaks through and only specks come; more than the second: it comes as a stream
const LAST_SHARE = 0.45;    // and then at this share of the rate, during each spit
const LENDS_S = 15;       // s after which what came up out of the small airways counts as new when it runs down again
const TOPS = 1.3;         // fluid pushed into a slice that is this many times full goes on to the nearest that has room
const LIFT = 1.8;         // mm: suction lifts the surface this far to the channel, about the channel's own width
const BLOWS = 45;         // slices a second that a hard cough moves fluid up the trachea (some 180 mm/s; mucus is seen to move a few cm with each)
const CALMS_S = 2.2;      // s, in which most of the stir in it dies down
const DRY = 0.5;          // mm3 (half a microlitre) left in a slice counts as dry
const STORE_MM = 8;       // the store's floor lies this far on from the end of the last airway drawn
const STORE_ML = 2, STORE_RISE = 25; // and its surface rises this much (mm) with each so many mL
const BRIM_ML = 0.25;     // of old secretions in each, within reach of suction
const BREATHS = 0.06;     // breathing stirs fluid at least this much, for mixing it
const ABSORBS = -Math.log(1 - FLUID.absorbH.value) / 3600; // a second
const PA_MM = 9.8;        // Pa under each mm of mucus
const CREEP = 1.5;        // mm/s, thick mucus pushed twice as hard as it takes to move it
const GRIP = 1.0;         // mm: suction reaches this far to thick mucus, less than to water
const AHEAD = 10;         // mm: and this far along an airway the scope fills

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const DOWN = [0, 1, 0]; // supine: the back is down

// how high something stands in a round pipe (0 to 1 of its width) that takes up this share of it, in 32 steps
const RISE = Float64Array.from({ length: 33 }, (_, k) => {
  let lo = 0, hi = 1;
  for (let n = 0; n < 30; n++) { const x = (lo + hi) / 2, t = 2 * Math.acos(1 - 2 * x); if ((t - Math.sin(t)) / (2 * Math.PI) < k / 32) lo = x; else hi = x; }
  return (lo + hi) / 2;
});
export const NONE = -0.6;  // mm: where the top of the thick mucus counts as lying where there is none: under the wall

/** The slices of an airway, with their depths and neighbours. Made once for each distance field. */
const made = new WeakMap();
export function slicesOf(sdf) {
  let g = made.get(sdf);
  if (!g) made.set(sdf, (g = buildSlices(sdf)));
  return g;
}

function buildSlices(sdf) {
  const B = sdf.airway.branches, U = sdf.upper || null, cells = [], { first, count, runs, place } = slicesAlong(B, U);
  // one slice: its middle, the way it runs, its radius, how far it reaches to either side, and which points are in it (holds: there or in the next)
  const cut = (branch, k, h, c, a, r, wide, holds, mine) => {
    const fall = a[1]; // how steeply it runs down, -1 to 1
    let side = cross(a, DOWN);
    const l = Math.hypot(side[0], side[1], side[2]);
    side = l > 1e-3 ? side.map((x) => x / l) : [1, 0, 0];
    const low = cross(side, a); // square to the axis, as near to down as it goes
    const lowY = low[1] < 0 ? -1 : 1, down = low.map((x) => x * lowY);
    const steep = smoothstep(0.6, 0.85, Math.abs(fall));
    if (wide > r) { const to = sdf.raycast(c, down, 3 * r) - r; c = c.map((x, m) => x + down[m] * to); } // so that the wall under it is r away
    const own = [], all = [], step = (2 * r) / N, W = wide > r ? Math.round((2 * wide) / step) : N, across = (2 * wide) / W, p = [0, 0, 0];
    const deep = wide > r ? r : clamp(sdf.raycast(c, down, 1.1 * r), 0.5 * r, 1.1 * r), sinks = Math.abs(fall) * steep;
    const bottom = -(c[1] + down[1] * deep + 0.5 * h * sinks);
    let m1 = 0;
    for (let q = 0; q < 3; q++) {
      const z = ((q + 0.5) / 3 - 0.5) * h;
      for (let u = 0; u < W; u++) for (let v = 0; v < N; v++) {
        const x = (u + 0.5) * across - wide, y = ((v + 0.5) * step - r) * lowY;
        for (let m = 0; m < 3; m++) p[m] = c[m] + a[m] * z + side[m] * x + low[m] * y;
        if (!holds(p)) continue;
        // height; along a gentle slope the slice counts as level. Each point stands for the room round it, so it is
        // put anywhere within that: in rows, the surface would rise in jumps (of 2 mm in the trachea)
        m1++;
        const e = Math.max(bottom, -(p[1] - a[1] * z * (1 - steep)) + (((m1 * 0.618034) % 1) - 0.5) * step * down[1] + (((m1 * 0.754878) % 1) - 0.5) * (h / 3) * sinks);
        all.push(e);
        if (mine(p)) own.push(e);
      }
    }
    const pts = own.length >= 0.25 * all.length && own.length > 12 ? own : all;
    pts.sort((x, y) => x - y);
    const level = new Float64Array(STEPS + 1);
    for (let s = 0; s <= STEPS; s++) level[s] = pts[Math.min(pts.length - 1, Math.round((s / STEPS) * (pts.length - 1)))];
    level[0] = bottom;
    for (let s = 1; s <= STEPS; s++) level[s] = Math.max(level[s], level[s - 1] + 1e-3);
    cells.push({ i: cells.length, branch, k, c, r, wide, h, a, side, low: down, deep, fall, steep: steep > 0.5, full: (pts.length * across * step * h) / 3, level, links: [], below: -1, store: -1 });
  };
  B.forEach((b, i) => {
    const n = count[i], h = b.length / n, a = b.dir;
    for (let k = 0; k < n; k++) {
      const r = b.r0 + (b.r1 - b.r0) * smoothstep(0.5, 1, k / n + 0.5 / n);
      cut(i, k, h, [0, 1, 2].map((x) => b.start[x] + a[x] * h * (k + 0.5)), a, r, r, (p) => sdf.capsule(i, p) < 0, (p) => { const at = sdf.locate(p); return at && at.index === i; });
    }
  });
  const links = [];
  const join = (x, y, sill = -Infinity) => { const l = { a: x, b: y, mm: Math.max(2, Math.hypot(...cells[x].c.map((q, m) => q - cells[y].c[m]))), r: Math.min(cells[x].r, cells[y].r), sill }; cells[x].links.push(links.length); cells[y].links.push(links.length); links.push(l); };
  let notch = 0; // the first link a cough moves fluid through
  if (U) {
    const { bare, fall } = U; U.bare = true; U.fall = 0; // the throat at rest, and without the cords, which move
    runs.forEach((b, j) => {
      const i = B.length + j, n = count[i], h = b.length / n;
      for (let k = 0; k < n; k++) {
        const { pos, dir } = b.at((k + 0.5) * h);
        cut(i, k, h, pos, dir, 8, b.wide, (p) => sdf.phi(p) < 0, (p) => { const q = place(p); return q && q.i === i; });
      }
    });
    U.bare = bare; U.fall = fall;
    const [mouth, throat, larynx] = [0, 1, 2].map((j) => ({ from: first[B.length + j], to: first[B.length + j] + count[B.length + j] - 1 }));
    for (let i = mouth.from + 1; i <= throat.to; i++) join(i - 1, i);
    // over the notch, which stands higher than the floor on either side of it: its highest point on the way across
    const { notch_a_mm: top, p_mm: [front, behind] } = U.wall, down = runs[2].at(0).dir;
    let sill = -Infinity;
    for (let p = front - 1; p <= behind; p += 0.25) { const q = U.W(top + 3, p); sill = Math.max(sill, -q[1] - down[1] * sdf.raycast(q, down, 10)); }
    notch = links.length;
    join(throat.from + Math.floor(place(U.W(top, behind)).mm / cells[throat.from].h), larynx.from, sill);
    for (let i = larynx.from + 1; i <= larynx.to; i++) join(i - 1, i);
    join(larynx.to, 0);
  }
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
  const stores = [], segs = [];
  B.forEach((b, i) => {
    if (b.children.length) return;
    const cell = first[i] + count[i] - 1;
    cells[cell].store = stores.length;
    const slot = b.slot || b.id; if (!segs.includes(slot)) segs.push(slot);
    stores.push({ cell, seg: segs.indexOf(slot), floor: -(b.end[1] + b.dir[1] * STORE_MM), good: /^(RML|LING)$/.test(b.lobe || '') || /^(RB[45]|LB[45])/.test(b.slot || '') });
  });
  // the slice each lies next to on the way to the trachea
  const back = new Int32Array(cells.length).fill(-1);
  for (const { a, b } of links) back[b] = a;
  return { cells, links, stores, segs, back, first, count, runs, place, notch };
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
    this.gel = new Float64Array(n);               // mm3 of thick mucus sticking in each slice
    this.gelled = false;                          // any at all
    this.clot = new Float64Array(n);              // mm3 of that which is clot
    this.aged = new Float64Array(n);              // s that blood has stood still in each slice
    this.bloody = false;                          // whether there is or has been any blood
    this.lv = new Float64Array(n); this.floor = new Float64Array(n); // the surface, and what lies still under it: the wall, or mucus on it
    for (let i = 0; i < n; i++) this.lv[i] = this.floor[i] = g.cells[i].level[0];
    const m = FLUID.returnShare.value, run = m.sd * bell(rand); // this run's departure from the average
    this.luck = run;
    this.stores = g.stores.map((s) => ({ v: 0, up: 0, lent: 0, mix: new Float64Array(NK), off: run + 0.05 * bell(rand) + (s.good ? 0.5 : -0.5) * FLUID.siteShare.value }));
    this.took = new Float64Array(g.segs.length);  // mm3 that has run into the small airways of each segment so far
    this.comes = 0;                               // mm3/s on its way up to the tip
    this.rest = 0;                                // mL that suction can still bring up from beyond the tip
    this.plenty = 1; this.spits = 0;              // 0..1: whether that is enough to come as a stream; and, when it is not, whether some is being spat up just now
    this._films = g.stores.map((s) => (1000 * FLUID.clings.value) / g.stores.filter((x) => x.seg === s.seg).length); // mm3 that stays on the wall there
    this.up = new Float64Array(n);                // mm3/s that suction brings up through each slice, for the look of it
    this._near = new Float64Array(n);             // mm3 drawn straight from each slice near the tip this tick
    this._pulled = new Uint8Array(n); this._pull = 0; // the slices suction draws on beyond the tip, and how hard
    this._seen = new Int32Array(n); this._mark = 0;
    this.tune(tuning);
    this.gone = 0;     // mm3 that will not come back
    this.coughed = 0;  // mm3 of that coughed out at the top
    this.wet = false;
    this.shut = false; // nothing runs on into the small airways (while old secretions settle)
    this.block = -1; this.blockBy = 1; // the slice the tip is in, and how much of it the scope leaves open
    this.plugLink = -1; this.plugOpen = 1; // the link a balloon plugs (into its slice), and the share of it left open (balloon.js)
    this.version = 0;
    this.resets = 0;   // places emptied because their numbers went wrong; should stay 0
  }

  /** Change any of FLUID_TUNING now. A new average return applies to what runs down from here on. */
  tune(o) { for (const k of Object.keys(FLUID_TUNING)) if (Number.isFinite(o[k])) this.set[k] = o[k]; }

  /** The share of the next saline into store s that suction will be able to bring back. */
  _keeps(s) {
    const m = FLUID.returnShare.value, { first, ml } = FLUID.holds.value;
    return clamp(1 - first * Math.exp(-this.took[this.grid.stores[s].seg] / (1000 * ml)) + this.set.returnMean - m.mean + this.stores[s].off, m.lo, m.hi);
  }
  /** q mm3 from slice i into store s. Only saline is lost to the lung. */
  _down(i, s, q, put) {
    const st = this.stores[s], v = this.v[i], again = Math.min(q, st.lent); // what had come up from there is not lost to it twice
    const keeps = (again + (q - again) * this._keeps(s)) / q;
    st.lent -= again;
    for (let k = 0; k < NK; k++) {
      const x = (q * this.mix[i * NK + k]) / v, stays = k ? x : x * keeps;
      put(k, x); st.mix[k] += stays; st.v += stays; this.gone += x - stays;
    }
    this.took[this.grid.stores[s].seg] += q - again;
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
    const c = this.grid.cells[i], f = (this.v[i] + this.gel[i]) / c.full;
    if (f >= 1) return c.full / HEAD;
    const s = Math.floor(f * STEPS);
    return c.full / STEPS / (c.level[s + 1] - c.level[s]);
  }

  /** The slice a point lies in, or -1 (outside the airways, or in front of the teeth). */
  at(p) {
    const g = this.grid, q = g.place(p);
    if (q) return q.mm < 0 ? -1 : g.first[q.i] + Math.min(g.count[q.i] - 1, Math.floor(q.mm / g.cells[g.first[q.i]].h));
    const w = this.sdf.locate(p);
    if (!w) return -1;
    return g.first[w.index] + Math.min(g.count[w.index] - 1, Math.floor(w.t * g.count[w.index]));
  }
  /** The slice n further on from slice i, or the last there is; where the airway divides, pick (0, 1, 2, ...) says which way. */
  further(i, n, pick = 0) {
    const { cells, links } = this.grid;
    for (; n > 0; n--) {
      const on = cells[i].links.filter((l) => links[l].a === i);
      if (!on.length) break;
      i = links[on[pick % on.length]].b; pick = Math.floor(pick / on.length);
    }
    return i;
  }
  /** Whether slice i lies in the mouth, the throat or the larynx. */
  above(i) { return i >= 0 && this.grid.runs.length > 0 && i >= this.grid.first[this.grid.first.length - 3]; }
  /** In a steep airway fluid stands level only where it is held up from below; otherwise it is a film down the wall. */
  runs(i) {
    const c = this.grid.cells[i];
    return c.steep && c.below >= 0 && this.v[i] + this.gel[i] < 0.5 * c.full && this.v[c.below] + this.gel[c.below] < 0.9 * this.grid.cells[c.below].full;
  }
  /** How deep that film is at its middle (mm): what lies in a round pipe of this bore. */
  film(i) { const c = this.grid.cells[i]; return c.r * Math.pow((1.67 * Math.min(this.v[i] + this.gel[i], c.full)) / c.full, 2 / 3); }

  /** How far the surface at slice i stands above a point (mm, negative: the point is clear of it), or -99 when dry. */
  over(i, p) {
    if (i < 0 || this.v[i] < DRY) return -99; // (thick mucus alone: gelOver)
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

  /** How far the thick mucus in slice i stands up from the lowest part of the wall there (mm); NONE when there is none. */
  gelRise(i, gel = this.gel[i]) {
    if (gel < DRY) return NONE;
    const c = this.grid.cells[i], x = Math.min(1, gel / c.full) * 32, k = Math.min(31, Math.floor(x));
    return 2 * c.r * (RISE[k] + (RISE[k + 1] - RISE[k]) * (x - k));
  }
  /** And how far a point near slice i lies inside it (mm, negative: clear of it), or -99. As the wall's shader draws it. */
  gelOver(i, p) {
    if (i < 0 || !this.gelled) return -99;
    const { cells } = this.grid, c = cells[i], x = p[0] - c.c[0], y = p[1] - c.c[1], z = p[2] - c.c[2];
    const t = (x * c.a[0] + y * c.a[1] + z * c.a[2]) / c.h, j = t < 0 ? i - 1 : i + 1, d = cells[j], next = d && d.branch === c.branch;
    if (this.gel[i] < DRY && !(next && this.gel[j] >= DRY)) return -99;
    const down = x * c.low[0] + y * c.low[1] + z * c.low[2], here = this.gelRise(i) - Math.min(c.deep, c.r);
    return down + (next ? here + (this.gelRise(j) - Math.min(d.deep, d.r) - here) * smoothstep(0.2, 0.8, Math.abs(t)) : here);
  }

  /** The surface and the floor of slice i again, after its fluid or its mucus has changed. */
  _stands(i) {
    if (this.gel[i] > 0) this.floor[i] = this._level(i, this.gel[i]); else this.floor[i] = this.grid.cells[i].level[0];
    this.lv[i] = this._level(i, this.v[i] + this.gel[i]);
  }
  /** Thick mucus stuck in slice i, or clot (kind 2). */
  stick(i, ml, kind = 1) {
    if (i < 0 || ml <= 0) return;
    if (kind === 2) { this.clot[i] += ml * 1000; this.bloody = true; }
    this.gel[i] += ml * 1000; this.gelled = true; this.wet = true; this.version++;
    this._stands(i);
  }
  /** The share of mucus in the fluid of slice i, 0..1. */
  mucus(i) { return i < 0 || this.v[i] < DRY ? 0 : clamp(this.mix[i * NK + 1] / this.v[i], 0, 1); }
  /** The share of blood in it, and how much of what sticks there is clot, 0..1. */
  blood(i) { return !this.bloody || i < 0 || this.v[i] < DRY ? 0 : clamp(this.mix[i * NK + 2] / this.v[i], 0, 1); }
  clotted(i) { return !this.bloody || i < 0 || this.gel[i] <= 0 ? 0 : clamp(this.clot[i] / this.gel[i], 0, 1); }
  /** How cloudy the fluid of slice i is: the share of the light lost in each mm of it. */
  cloud(i) { return this.set.clouds * this.mucus(i); }
  /** The same as an amount: mL of thick mucus in each litre of it. */
  perLitre(i) { return (1000 * this.mucus(i)) / FLUID.swells.value; }
  /** Whatever lies in the airways now has filled the small ones beyond as well, so that it stays where it is. */
  brim() {
    this.grid.stores.forEach(({ cell, floor }, s) => {
      if (this.v[cell] < DRY) return;
      const st = this.stores[s], stands = Math.max(0, this.lv[cell] - floor);
      st.v = Math.min(BRIM_ML, (stands / STORE_RISE) * STORE_ML) * 1000;
      st.up = stands - (st.v / (STORE_ML * 1000)) * STORE_RISE;
      for (let k = 0; k < NK; k++) st.mix[k] = (st.v * this.mix[cell * NK + k]) / this.v[cell];
    });
  }
  /** How fast the fluid of slice i runs, as a share of saline's speed. */
  _ease(i) { const m = this.mucus(i) / FLUID.thinsAt.value; return 1 / (1 + m * m + FLUID.thicker.value.runs * this.blood(i)); }
  /** How easily thick mucus is drawn and washed away, against that of the usual thickness. */
  _soft() { return Math.min(4, Math.sqrt(FLUID.yieldPa.value / Math.max(0.5, this.set.yieldPa))); }

  /** Put ml of one kind into slice i; stirs: how much it stirs what is there (0..1). */
  add(i, ml, kind = 0, stirs = 1) {
    if (i < 0 || ml <= 0) return;
    this.v[i] += ml * 1000; this.mix[i * NK + kind] += ml * 1000;
    this.lv[i] = this._level(i, this.v[i] + this.gel[i]);
    this.wet = true; this.version++;
    this.stir[i] = Math.max(this.stir[i], stirs);
    if (kind === 2) this.bloody = true;
  }
  /** Blood that oozes into slice i, without stirring what is there. */
  seep(i, ml) {
    if (i < 0 || !(ml > 0)) return;
    this.v[i] += ml * 1000; this.mix[i * NK + 2] += ml * 1000;
    this._stands(i);
    this.wet = true; this.bloody = true; this.version++;
  }

  /** The scope moving through it, or anything else that stirs it. */
  rouse(i, much) { if (i >= 0 && this.v[i] >= DRY) this.stir[i] = Math.max(this.stir[i], much); }

  /** The scope's tip in slice i leaves this share of the airway open behind it. */
  scope(i, r) {
    this.block = i;
    this.blockBy = i < 0 ? 1 : Math.max(0.02, 1 - (r / this.grid.cells[i].r) ** 2);
  }

  /** A plug in the airway at slice i, leaving open share of the link into it (0..1); i < 0 takes it out. */
  plugAt(i, open = 0) {
    const { cells, links } = this.grid;
    this.plugLink = i < 0 ? -1 : cells[i].links.find((l) => links[l].b === i) ?? -1;
    this.plugOpen = this.plugLink < 0 ? 1 : clamp(open, 0, 1);
  }

  step(dt) {
    if (!this.wet) return;
    const { cells, links, stores } = this.grid, v = this.v, gel = this.gel, lv = this.lv, C = this.set.runMmS;
    this._ran.fill(0);
    this._sound();
    this._calm(dt);
    if (this.gelled) this._thick(dt);
    if (this.bloody) this._clots(dt);
    // one pair of slices after another, from the far ends back to the trachea, so that what has just run on makes room
    // for what follows. (Worked out all at once, a slice fed from three sides was sent past level and back every tick.)
    const part = dt / PASSES;
    for (let pass = 0; pass < PASSES; pass++) {
      for (let l = links.length - 1; l >= 0; l--) {
        const { a, b, mm, r, sill } = links[l];
        if (v[a] < DRY && v[b] < DRY) continue;
        const dz = lv[a] - lv[b], from = dz > 0 ? a : b, to = dz > 0 ? b : a, drop = Math.abs(dz);
        if (v[from] < DRY || drop < 1e-9) continue; // level with each other: nothing runs (and drop divides below)
        const over = lv[from] - Math.max(this.floor[a], this.floor[b], sill); // over the sill between them
        if (over <= 0.02) continue;
        const x = Math.min(1, over / (2 * r));
        let area = Math.PI * r * r * Math.min(1, 1.3 * x * Math.sqrt(x));
        if (from === this.block || to === this.block) if (l === this._behind()) area *= this.blockBy * Math.sqrt(this.blockBy);
        if (l === this.plugLink) area *= this.plugOpen;
        if (this._pull > 0 && to === b && this._pulled[b]) area *= 1 - this._pull; // suction holds it up
        const s = Math.min(FASTEST, C * Math.sqrt(drop / mm) * Math.min(1, Math.pow(over / 2, 2 / 3))) * this._ease(from);
        const even = drop / (1 / this._area(from) + 1 / this._area(to));
        // never past level with each other: a small step on the flat, a long one down a slope
        let q = Math.min(area * s * part, (0.3 + 0.6 * clamp((this.floor[from] - this.floor[to]) / drop, 0, 1)) * even, (0.9 * v[from]) / cells[from].links.length);
        // (a slice rises much faster once it is full, so that step can still take it past the other: halve it then)
        for (let n = 0; n < 6 && this._level(to, v[to] + gel[to] + q) > this._level(from, v[from] + gel[from] - q); n++) q *= 0.5;
        if (!(q > 0)) continue;
        const wetA = Math.max(0.3, Math.PI * r * r * this.fill(from)), run = dz > 0 ? q : -q;
        this.speed[from] += (clamp(run / part / wetA, -300, 300) - this.speed[from]) * 0.2 / PASSES; this._ran[from] = 1;
        this._pass(from, to, q);
      }
    }
    this._spill();
    this._in.fill(0);
    // on into the small airways, or slowly back out of those that lie higher
    for (let s = 0; s < stores.length; s++) {
      const { cell, floor } = stores[s], st = this.stores[s];
      if (v[cell] < DRY && st.v < DRY) continue;
      if (st.lent > 0) st.lent = st.lent < 0.01 ? 0 : st.lent * (1 - dt / LENDS_S);
      if (st.mix[0] > 0) { const x = st.mix[0] * ABSORBS * dt; st.mix[0] -= x; st.v = Math.max(0, st.v - x); this.gone += x; }
      const top = Math.max(floor + st.up + (st.v / (STORE_ML * 1000)) * STORE_RISE, this.floor[cell]);
      const head = lv[cell] - top;
      if (head > 0 && v[cell] >= DRY && !this.shut) {
        const q = Math.min(this.set.distalMlS * 1000 * Math.min(25, head / 5) * dt, 0.3 * v[cell]) * this._ease(cell) * (this._pulled[cell] ? 1 - this._pull : 1);
        if (q > 0) this._down(cell, s, q, (k, x) => { this._in[cell * NK + k] -= x; });
        this._breathe(cell, st, dt);
      } else if (floor > lv[cell] && st.v > 0) this._fromStore(st, Math.min(st.v, 0.2 * this.set.distalMlS * 1000 * dt), (k, x) => { this._in[cell * NK + k] += x; });
    }
    let any = 0;
    for (let i = 0; i < v.length; i++) {
      let t = 0;
      for (let k = 0; k < NK; k++) { const j = i * NK + k; this.mix[j] = Math.max(0, this.mix[j] + this._in[j]); t += this.mix[j]; }
      if (t !== v[i]) { v[i] = t; lv[i] = this._level(i, t + gel[i]); }
      if (t > 0) any += t; else this.speed[i] = 0;
      any += gel[i];
      if (!this._ran[i]) this.speed[i] *= 0.9; // nothing left it: it lies still
    }
    for (const s of this.stores) any += s.v;
    if (any < DRY) this.wet = false;
    if (this._pull > 0 || this._rises) { // (suction sets it again each tick)
      const fades = Math.exp(-dt / 0.12); this._rises = false;
      for (let i = 0; i < v.length; i++) if (this.up[i] > 0) { this.up[i] = this.up[i] < 1 ? 0 : this.up[i] * fades; this._rises = true; }
      this._pull = 0;
    }
    this.version++;
  }

  /**
   * An airway holds no more than it has room for. What is pushed into one that is full goes on to the nearest place with room,
   * past the scope only where the scope leaves room; and with the scope wedged and all beyond it full, into the small airways.
   */
  _spill() {
    const { cells, links } = this.grid, { v, gel } = this;
    for (let i = 0; i < v.length; i++) {
      let left = Math.min(v[i] - DRY, v[i] + gel[i] - TOPS * cells[i].full);
      if (!(left > 0)) continue;
      const seen = this._seen, mark = ++this._mark, shut = this.blockBy < 0.1 ? this._behind() : -1, plugged = this.plugOpen < 0.1 ? this.plugLink : -1, q = (this._queue ||= []), ends = [];
      q.length = 0; q.push(i); seen[i] = mark;
      for (let a = 0; a < q.length && left > 0; a++) {
        if (cells[q[a]].store >= 0) ends.push(cells[q[a]].store);
        for (const l of cells[q[a]].links) {
          const j = links[l].a === q[a] ? links[l].b : links[l].a;
          if (l === shut || l === plugged || seen[j] === mark) continue;
          seen[j] = mark;
          if (gel[j] > 0.95 * cells[j].full) continue; // a plug
          q.push(j);
          const some = Math.min(left, cells[j].full - gel[j] - v[j]);
          if (some <= 0) continue;
          this._pass(i, j, some); this.stir[j] = Math.max(this.stir[j], this.stir[i]);
          if ((left -= some) <= 0) break;
        }
      }
      if (left > 0 && ends.length && !this.shut) {
        const each = left / ends.length;
        for (const s of ends) { let t = 0; this._down(i, s, each, (k, x) => { this.mix[i * NK + k] -= x; }); for (let k = 0; k < NK; k++) t += this.mix[i * NK + k]; v[i] = t; }
        this._stands(i);
      }
    }
  }

  /** Breathing moves fluid to and fro between a small airway and what stands above it: as much of the one as of the other. */
  _breathe(cell, st, dt) {
    const j = cell * NK, a = this.v[cell], b = st.v, m = this.mix, n = st.mix;
    if (a < DRY || b < DRY || (m[j + 1] * b === n[1] * a && m[j + 2] * b === n[2] * a)) return;
    const q = Math.min(0.2, FLUID.breathS.value * dt) * Math.min(a, b);
    for (let k = 0; k < NK; k++) { const x = Math.min(q * (n[k] / b - m[j + k] / a), n[k]); n[k] -= x; this._in[j + k] += x; }
  }

  /** Thick mucus: what the fluid over it takes up, and what is heavy enough on a slope to creep down. */
  _thick(dt) {
    const { cells, links } = this.grid, { gel, v, stir } = this, soft = this._soft();
    let any = 0;
    for (let i = 0; i < gel.length; i++) {
      if (gel[i] <= 0) continue;
      any += gel[i];
      if (v[i] < DRY) continue;
      const cs = this.clotted(i), fresh = 1 - this.mucus(i) - this.blood(i), over = Math.min(1, (4 * v[i]) / Math.min(cells[i].full, 4 * gel[i] + 20));
      const share = (FLUID.soakS.value + FLUID.washS.value * stir[i]) * soft * fresh * fresh * over * (1 - (1 - FLUID.firmer.value.washes) * cs);
      let q = Math.min(gel[i], 400 * dt, (share * gel[i] + 12 * share) * dt);
      if (gel[i] - q < DRY) q = gel[i]; // the last of it goes at once
      const red = q * cs, m = q - red; // clot comes apart into blood again
      gel[i] -= q; this.clot[i] = Math.min(gel[i], this.clot[i] - red);
      const water = Math.min(this.mix[i * NK], m * (FLUID.swells.value - 1)); // mucus swells with
      this.mix[i * NK] -= water; this.mix[i * NK + 1] += m + water; this.mix[i * NK + 2] += red; v[i] += q;
      this._stands(i);
    }
    for (let l = links.length - 1; l >= 0; l--) {
      const { a, b, mm, r } = links[l];
      if (gel[a] < DRY && gel[b] < DRY) continue;
      const drop = Math.abs(this.floor[a] - this.floor[b]), from = this.floor[a] > this.floor[b] ? a : b, to = from === a ? b : a;
      if (gel[from] < DRY) continue;
      // its weight down the slope over the wall it lies on: a thin layer gives by its thickness, a plug by half its radius
      const c = cells[from], full = Math.min(1, gel[from] / c.full), on = 2 * Math.acos(clamp(1 - this.gelRise(from) / c.r, -1, 1));
      const cs = this.clotted(from), push = (PA_MM * ((Math.PI * c.r * full) / Math.max(on, 0.05)) * Math.min(1, drop / mm)) / (Math.max(0.1, this.set.yieldPa) * (1 + (FLUID.firmer.value.holds - 1) * cs));
      if (push <= 1) continue;
      const q = Math.min(gel[from] * 0.1, Math.min(12, CREEP * (push - 1)) * dt * Math.PI * r * r * Math.min(1, gel[from] / cells[from].full), Math.max(0, cells[to].full * 1.02 - gel[to] - v[to]) * 0.1);
      if (!(q > 0)) continue;
      this.clot[from] -= q * cs; this.clot[to] += q * cs;
      gel[from] -= q; gel[to] += q;
      this._stands(from); this._stands(to);
    }
    this.gelled = any > 0;
  }

  /** Blood that stands still long enough turns to clot, where it lies. */
  _clots(dt) {
    const { from, still, overS } = FLUID.clotting.value, { v, gel, stir, aged, mix } = this;
    let any = false;
    for (let i = 0; i < v.length; i++) {
      const j = i * NK + 2, b = mix[j];
      if (b <= 0) { aged[i] = 0; if (this.clot[i] > 0) any = true; continue; }
      any = true;
      if (v[i] < DRY || b < from * v[i]) { aged[i] = 0; continue; }
      aged[i] = stir[i] > still || Math.abs(this.speed[i]) > 8 ? Math.max(0, aged[i] - 3 * dt) : aged[i] + dt;
      if (aged[i] < this.set.clotS || v[i] < 4 * DRY) continue;
      const q = Math.min(b, gel[i] < DRY ? 6 * DRY : ((b + 4) * dt) / overS); // it starts as a small one; and the last of the blood goes too
      mix[j] -= q; v[i] = mix[j - 2] + mix[j - 1] + mix[j];
      gel[i] += q; this.clot[i] += q; this.gelled = true;
      this._stands(i);
    }
    this.bloody = any || this.stores.some((s) => s.mix[2] > 0);
  }

  /** The stir in it spreads to the fluid on either side, and dies down. */
  _calm(dt) {
    const s = this.stir, v = this.v, k = Math.min(0.3, 6 * dt), keep = Math.exp(-dt / CALMS_S);
    for (const { a, b } of this.grid.links) if (v[a] >= DRY && v[b] >= DRY && s[a] !== s[b]) { const d = k * (s[a] - s[b]); s[a] -= d; s[b] += d; }
    for (let i = 0; i < s.length; i++) s[i] = v[i] < DRY || s[i] < 1e-4 ? 0 : s[i] * keep;
    this._blend(dt);
  }

  /** Where it is stirred, fluid changes places with as much of its neighbour's, so mucus and saline mix. */
  _blend(dt) {
    const m = this.mix, v = this.v, s = this.stir;
    for (const { a, b } of this.grid.links) {
      const much = Math.max(BREATHS, Math.min(s[a], s[b]));
      if (v[a] < DRY || v[b] < DRY) continue;
      const i = a * NK, j = b * NK;
      if (m[i + 1] * v[b] === m[j + 1] * v[a] && m[i + 2] * v[b] === m[j + 2] * v[a]) continue; // the same in both
      const q = Math.min(0.2, FLUID.blendS.value * much * dt) * Math.min(v[a], v[b]), fa = q / v[a], fb = q / v[b];
      let x = 0, y = 0;
      for (let k = 0; k < NK; k++) { const d = m[i + k] * fa - m[j + k] * fb; x += (m[i + k] -= d); y += (m[j + k] += d); }
      v[a] = x; v[b] = y;
    }
  }

  /** Empty any slice whose numbers have gone wrong, before it can spread to the rest and to the lens. */
  _sound() {
    for (let i = 0; i < this.v.length; i++) {
      let t = this.v[i] + this.lv[i] + this.gel[i] + this.clot[i];
      for (let k = 0; k < NK; k++) t += this.mix[i * NK + k];
      if (Math.abs(t) < 1e9) continue;
      for (let k = 0; k < NK; k++) this.mix[i * NK + k] = 0;
      this.v[i] = 0; this.gel[i] = 0; this.clot[i] = 0; this._stands(i); this.speed[i] = 0; this.resets++;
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
    this.lv[from] = this._level(from, a + this.gel[from]); this.lv[to] = this._level(to, b + this.gel[to]);
  }

  /**
   * A cough: the air rushing out carries fluid back up the airways, k 0..1 of the way a hard one does; what reaches the
   * top of the trachea is coughed out, or, with a mouth start, up into the throat. Fastest in the wide airways, and past the
   * scope only where it leaves room.
   */
  blow(k, dt) {
    if (!this.wet) return;
    const { cells, links, runs, notch } = this.grid, v = this.v, f = Math.min(0.5, BLOWS * k * dt), stop = this._behind();
    const share = (i) => f * Math.min(1, (cells[i].r / 6) ** 2);
    if (!runs.length && v[0] > DRY) this.coughed += this._loses(0, v[0] * share(0));
    for (let l = notch; l < links.length; l++) { // from the top down, so that nothing goes further than one slice at a time
      const { a, b } = links[l];
      if (v[b] < DRY) continue;
      this._pass(b, a, v[b] * share(b) * (l === stop ? this.blockBy : 1) * (l === this.plugLink ? this.plugOpen : 1));
      this.stir[a] = Math.max(this.stir[a], k); this.stir[b] = Math.max(this.stir[b], k);
    }
    this.version++;
  }
  _loses(i, q) {
    const f = 1 - q / this.v[i];
    for (let k = 0; k < NK; k++) this.mix[i * NK + k] *= f;
    this.v[i] *= f; this.lv[i] = this._level(i, this.v[i] + this.gel[i]); this.gone += q;
    return q;
  }

  /** The link from the tip's slice back toward the trachea. */
  _behind() {
    const c = this.grid.cells[this.block];
    return this.block >= 0 ? c.links.find((l) => this.grid.links[l].b === this.block) : -1;
  }

  _fromStore(st, q, put) {
    if (st.v <= 0) return 0;
    for (let k = 0; k < NK; k++) { const x = (q * st.mix[k]) / st.v; st.mix[k] -= x; if (put) put(k, x); }
    st.v = Math.max(0, st.v - q); st.lent += q;
    return q;
  }
  _take(i, q) {
    if (q <= 0) return 0;
    const f = 1 - q / this.v[i];
    for (let k = 0; k < NK; k++) { this._got[k] += this.mix[i * NK + k] * (1 - f); this.mix[i * NK + k] *= f; }
    this.v[i] *= f;
    this.lv[i] = this._level(i, this.v[i] + this.gel[i]);
    return q;
  }

  /**
   * Suction at the channel's mouth (port, in slice i), up to ml. The channel must be in the fluid, or within
   * LIFT of it. Wedged (0..1), it also empties the airways beyond and draws on what has run further down.
   * Thick mucus comes up only where the channel is in it or all but touches it, slowly and in slugs, faster with saline
   * round it; and the more mucus the fluid holds, the slower it comes. Returns what came up, in mL; this.taken holds how
   * much of it was of each kind, this.thick how much of it had stuck, and this.lumps how much of that was clot.
   */
  suck(i, port, ml, wedged, dt) {
    const got = (this._got = [0, 0, 0]);
    this.taken = got; this.thick = 0; this.lumps = 0; this.comes = 0; this.rest = 0; this.plenty = 1; this.spits = 0;
    if (!this.wet || i < 0 || ml <= 0) return 0;
    const g = this.grid, want = ml * 1000, reach = -port[1] - LIFT;
    let left = want;
    this._near.fill(0);
    const near = [i];
    for (let ring = 0, a = 0; ring < 2; ring++) for (const end = near.length; a < end; a++) for (const l of g.cells[near[a]].links) { const L = g.links[l], j = L.a === near[a] ? L.b : L.a; if (L.sill === -Infinity && !near.includes(j)) near.push(j); } // (not over the notch)
    if (this.gelled) left -= this._slug(i, port, want, wedged, near, dt);
    for (const j of near) {
      if (left <= 0) break;
      if (this.lv[j] <= reach || this.v[j] < DRY) continue;
      const drag = this._drag(j);
      const q = this._take(j, Math.min(left / drag, Math.max(0, this.v[j] + this.gel[j] - Math.max(this.gel[j], this._below(j, reach)))));
      left -= q * drag;
      if (q > 0) { this.stir[j] = 1; this._near[j] = q; }
    }
    // beyond the tip
    const inSegment = g.cells[i].r < 3.6, pull = Math.max(wedged, inSegment ? this.set.openShare : 0);
    if (left > 0 && pull > 0) {
      const under = this._beyond(i);
      const most = this.set.wedgedMlS * 1000 * pull * dt * this._lasts(under, dt);
      let far = Math.min(left, most);
      this._raise(i, under, most, pull, dt);
      let gone = 0;
      for (const j of under) gone += this._near[j];
      for (const j of under) {
        if (far <= 0) break;
        if (this.v[j] < DRY || g.back[j] !== i) continue; // it has to come up to the tip first
        const drag = this._drag(j), q = this._take(j, Math.min(far / drag, this.v[j]));
        far -= q * drag; left -= q * drag; gone += q;
      }
      for (const j of under) { // what is sucked out will not run down again
        const st = gone > 0 && g.cells[j].store >= 0 ? this.stores[g.cells[j].store] : null;
        if (st && st.lent > 0) { const q = Math.min(st.lent, gone); st.lent -= q; gone -= q; }
      }
    }
    if (left < want) this.version++;
    return (got[0] + got[1] + got[2]) / 1000; // all that came up, whatever it is: a suction trap cannot tell one from another
  }
  /**
   * How much is left beyond the tip, and the share of the usual rate at which it comes: all of it while there is plenty to
   * bridge the airways, and after that only a spit of it now and then, as air breaks through.
   */
  _lasts(under, dt) {
    const { cells } = this.grid;
    let t = 0;
    for (const j of under) { t += this.v[j]; const s = cells[j].store; if (s >= 0) t += this._free(s); }
    this.rest = t / 1000;
    this.plenty = smoothstep(LAST_ML[0], LAST_ML[1], this.rest);
    this._turn = (this._turn || 0) + dt;
    const w = this._turn, spit = smoothstep(0.55, 0.9, 0.5 + 0.5 * Math.sin(5.3 * w + 1.9 * Math.sin(2.1 * w)));
    this.spits = this.rest > 0.02 ? spit * (1 - this.plenty) : 0;
    return this.plenty + LAST_SHARE * this.spits;
  }
  /** mm3 in small airway s that is not held on its wall. */
  _free(s) { return Math.max(0, this.stores[s].v - this._films[s]); }

  /**
   * Suction with the scope wedged, or nearly: fluid comes up out of the small airways into those ahead of the tip, now more from
   * one and now from another, and through them to the tip. It is there to be seen on the way.
   */
  _raise(i, under, most, pull, dt) {
    const { cells, back } = this.grid, { v, gel, up } = this, ease = Math.min(1, dt / 0.08);
    this._pull = Math.max(this._pull, smoothstep(0, 0.1, pull));
    this._pulled.fill(0); for (const j of under) this._pulled[j] = 1;
    this.comes = this.plenty < 1 && this.rest > 0.08 ? 600 : 0; // (the wall stays back until the last of it is up)
    // toward the tip, the nearest first, so that each makes room for the next; not past the slice just beyond the tip
    const f = Math.min(0.5, (FLUID.raiseMmS.value * Math.sqrt(pull) * dt) / cells[i].h);
    for (const j of under) {
      let q = 0;
      if (back[j] !== i && v[j] >= DRY) {
        q = Math.min(f * v[j] * this._ease(j), 0.95 * cells[back[j]].full - gel[back[j]] - v[back[j]]);
        if (q > 0) { this._pass(j, back[j], q); this.speed[j] += (-FLUID.raiseMmS.value * Math.sqrt(pull) - this.speed[j]) * ease; this.stir[j] = Math.max(this.stir[j], 0.5); } else q = 0;
      } else if (v[j] >= DRY) q = Math.min(v[j], most);
      up[j] += ((q + this._near[j]) / dt - up[j]) * ease;
      if (q > 0.1 * most) this.comes += q / dt;
    }
    let all = 0;
    const W = (this._weighs ||= []); W.length = 0;
    for (const j of under) {
      const s = cells[j].store;
      if (s < 0) continue;
      const free = this._free(s);
      if (free <= 0) continue;
      const w = (0.12 + Math.pow(0.5 + 0.5 * Math.sin(this._turn * (2.1 + 0.53 * (s % 5)) + 2.4 * s), 3)) * Math.min(1, free / 150);
      W.push(j, w); all += w;
    }
    for (let n = 0; n < W.length; n += 2) {
      const j = W[n], st = this.stores[cells[j].store], q = Math.min(this._free(cells[j].store), (most * W[n + 1]) / all, 0.95 * cells[j].full - gel[j] - v[j]);
      if (!(q > 0)) continue;
      let t = 0;
      this.comes += q / dt;
      this._fromStore(st, q, (k, x) => { this.mix[j * NK + k] += x; });
      for (let k = 0; k < NK; k++) t += this.mix[j * NK + k];
      v[j] = t; this._stands(j);
    }
  }
  /** How many times slower the fluid of slice j comes up the channel than saline does. */
  _drag(j) { const m = this.mucus(j) / 0.4; return 1 + m * m + FLUID.thicker.value.draws * this.blood(j); }
  /**
   * Thick mucus drawn straight into the channel: from where the channel touches it, or, with the scope wedged, from a
   * little way on, since there is no air to draw instead. Returns the share of the suction it took up (mm3 of saline).
   */
  _slug(i, port, want, wedged, near, dt) {
    const { cells, links } = this.grid;
    this._beat = (this._beat || 0) + dt;
    let most = 0, from = -1;
    for (const l of [-1, ...cells[i].links]) {
      const j = l < 0 ? i : links[l].a === i ? links[l].b : links[l].a, k = this.gel[j] < DRY ? 0 : smoothstep(-GRIP, 0.6, this.gelOver(j, port));
      if (k > most) { most = k; from = j; }
    }
    if (wedged > 0 && most < 0.5) for (const j of near) {
      if (this.gel[j] < DRY || cells[j].r > cells[i].r + 0.5) continue;
      const c = cells[j].c, k = 0.6 * wedged * smoothstep(AHEAD, 3, Math.hypot(c[0] - port[0], c[1] - port[1], c[2] - port[2])) * Math.min(1, (2 * this.gel[j]) / cells[j].full);
      if (k > most) { most = k; from = j; }
    }
    if (from < 0 || most < 0.02) return 0;
    // it comes in slugs: held back, then a length of it at once
    const slug = 0.35 + 1.3 * smoothstep(0.1, 0.9, 0.5 + 0.5 * Math.sin(this._beat * 9 + 2 * Math.sin(this._beat * 3.7)));
    const wetted = this.v[from] < DRY ? 1 : 1 + 0.8 * (1 - this.mucus(from) - this.blood(from)) * Math.min(1, (4 * this.v[from]) / cells[from].full);
    const cs = this.clotted(from), rate = FLUID.thickMl.value * Math.min(2.5, this._soft()) * wetted * (1 - (1 - FLUID.firmer.value.draws) * cs), share = want * most * (this.v[from] < DRY ? 1 : 0.7);
    let q = Math.min(this.gel[from], share * rate * slug);
    if (this.gel[from] - q < DRY) q = this.gel[from];
    const red = q * cs;
    this.gel[from] -= q; this.clot[from] = Math.min(this.gel[from], this.clot[from] - red);
    this._got[1] += q - red; this._got[2] += red; this.thick += q; this.lumps += red;
    this._stands(from);
    this.stir[from] = Math.max(this.stir[from], 0.6);
    return share;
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
    for (const j of [i, ...this._beyond(i)]) { const s = this.grid.cells[j].store; if (s >= 0) { n++; t += this._keeps(s); } }
    return n ? t / n : null;
  }

  /** mL of thick mucus, or as much of it as was taken up: stuck, in the fluid of the airways drawn, and further down. */
  mucusMl() {
    let a = 0, b = 0;
    for (let i = 0; i < this.v.length; i++) a += this.mix[i * NK + 1];
    for (const s of this.stores) b += s.mix[1];
    return { stuck: this.gelled ? this.gel.reduce((x, y, i) => x + y - this.clot[i], 0) / 1000 : 0, airways: a / 1000 / FLUID.swells.value, distal: b / 1000 / FLUID.swells.value };
  }

  /** mL of blood: clotted, in the fluid of the airways drawn, and further down. */
  bloodMl() {
    let a = 0, b = 0, c = 0;
    if (this.bloody) { for (let i = 0; i < this.v.length; i++) { a += this.mix[i * NK + 2]; c += this.clot[i]; } for (const s of this.stores) b += s.mix[2]; }
    return { clot: c / 1000, airways: a / 1000, distal: b / 1000 };
  }

  /**
   * mL in the airways drawn, above them in the mouth, throat and larynx, and further down but still within reach of suction; of
   * thick mucus stuck where it lies; lost to the lung, and of that coughed out at the top (a trachea start). saline: of the
   * airways and further down, what is saline (for how long a lavage has gone on, oxygen.js).
   */
  total() {
    let a = 0, t = 0, b = 0, g = 0, w = 0;
    if (this.wet) {
      this.v.forEach((x, i) => { if (this.above(i)) t += x; else { a += x; w += this.mix[i * NK]; } });
      for (const s of this.stores) { b += s.v; w += s.mix[0]; }
    }
    if (this.gelled) for (const x of this.gel) g += x;
    return { airways: a / 1000, throat: t / 1000, distal: b / 1000, gone: this.gone / 1000, coughed: this.coughed / 1000, thick: g / 1000, saline: w / 1000 };
  }
}

/** Roughly normal, mean 0, spread 1, within 2.4. */
function bell(rand) { return clamp((rand() + rand() + rand() + rand() - 2) * 1.732, -2.4, 2.4); }
