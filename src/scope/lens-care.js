// Lens care (22/12/2026): the scope's working channel and what is on its lens, stepped once per physics tick beside
// the scope. Saline goes in and suction takes it out; suction held on the wall folds the airway shut over the lens
// and marks it; and the lens carries drops and mucus (lens-fx.js), blood and fog until something clears them.
//
// It reads the scope and the airway and changes neither, so forces, scores and a replay's state hash are the same
// with it or without it. As part of the run, a replay fills, shuts and clears the lens again just as it was.
//
// What clears what (the usual in-situ techniques):
// - a gentle wipe on the wall takes off fog, drops and thin mucus, but only spreads blood;
// - a flush of 2 to 5 mL with brief suction takes most of everything; without the suction it leaves drops behind;
// - what has stuck (thick mucus, clot) halves with each flush and suction. After two or three tries it is quicker to
//   take the scope right out and wipe the tip with gauze (rescue.js).
// Where the fluid goes is worked out in fluid.js: it runs on down with gravity, pools, and has to be sucked out. Here it
// wets the lens, and suction draws it only while the channel is in it.
// The times the airway takes to shut and spring open, and the look of the water, are read from published clips.

import { makeRng } from '../rng.js';
import { LensFX } from '../render/lens-fx.js';
import { AirwayFluid, FLUID } from './fluid.js';
import { Bubbles } from './bubbles.js';
import { DrawUp } from './draw-up.js';
import { SECRETIONS, BLOODY, SHARE, placeSecretions, clearedOf } from './secretions.js';
import { LAVAGE, Trap } from './lavage.js';
import { fillsLung } from './alveoli.js';
import { TREATMENTS, doseMl, holdDose } from './brisk-bleed.js';
import { clamp, smoothstep } from '../math.js';

/**
 * The numbers behind the channel, and where each comes from. technique: the usual teaching for clearing a lens;
 * derived: worked out from a published measurement; estimate: set by eye, to be tuned (the debug panel lists these).
 */
export const CARE = {
  tapMl: { value: 2, basis: 'technique', note: 'a flush is 2 to 5 mL: the slider starts here' },
  maxMl: { value: 5, basis: 'technique', note: 'and goes no further than this' },
  pushMlS: { value: 5, basis: 'estimate', note: 'a brisk push by hand, mL/s' },
  suctionMlS: {
    value: { standard: 6, therapeutic: 10, ultrathin: 2 }, basis: 'derived',
    note: 'water drawn through scopes of 5.0, 5.8 and 3.8 mm at about 360 mmHg: 8 to 14, 13 to 20 and 2 to 4 mL/s '
      + '(Lamb 2022, doi 10.1186/s12890-022-01982-4), scaled by the square root of the pressure to about 150 mmHg',
  },
  markS: {
    value: 1.5, basis: 'estimate',
    note: 'suction held on the wall this long leaves petechiae. In animals the damage grows with the pressure and the '
      + 'time (Sackner 1973, Czarnik 1991); no published time was found',
  },
  bleedS: { value: 3, basis: 'estimate', note: 'and this long, blood on the lens' },
  blockMl: {
    value: { standard: 0.5, therapeutic: 1.1, ultrathin: 0.2 }, basis: 'estimate',
    note: 'thick mucus drawn up without saline blocks the channel after about this much: about a quarter of what a 2.0, 2.8 or 1.2 mm '
      + 'channel 600 mm long holds. Saline drawn up with it carries it on, and a flush clears it',
  },
  rinses: { value: 0.35, basis: 'estimate', note: 'each mL of saline drawn up carries this many mL of thick mucus on up the channel' },
  tries: { value: 3, basis: 'technique', note: 'failed tries before the gauze is suggested (2 to 3)' },
  airC: { value: [32, 35.5], basis: 'derived', note: 'the air at the top of the trachea and in the subsegmental bronchi, measured in quiet breathing (McFadden 1985). It is wet through, so a lens colder than it fogs' },
  roomC: { value: 21, basis: 'estimate', note: 'the room, and a scope that has hung in it' },
  bodyC: { value: 37, basis: 'estimate', note: 'where a lens in the patient ends up: a little warmer than the air there, by its own light' },
  warmS: { value: 18, basis: 'estimate', note: 'and it gets there over about this long (usual teaching: wait about 10 s once through the nose)' },
  coolsS: { value: 45, basis: 'estimate', note: 'out in the room, wet, it cools again over about this long: from a heat balance of a 5 mm tip in still air' },
  doseMl: { value: 2, basis: 'technique', note: 'one squirt of lignocaine (aliquots of 2 mL: British Thoracic Society guideline 2013)' },
  doseS: { value: 0.2, basis: 'estimate', note: 'a brisk squirt takes this long' },
  doseShows: { value: 0.45, basis: 'estimate', note: 'how much of a flush of saline it looks like as it goes over the lens (1: all of it)' },
  dosesS: { value: 1, basis: 'estimate', note: 'and the next can follow after this' },
};

/**
 * The flush on the menu's own slider (0.32.3): 1 mL up to CARE.maxMl, starting at CARE.tapMl, the volumes that a tap and a
 * held control used to give. Its shape matches a treatment of brisk-bleed.js, so that the menu handles every line alike.
 */
export const FLUSH = {
  name: 'Flush', unit: 'mL', min: 1, step: 1,
  get max() { return CARE.maxMl.value; },
  get was() { return CARE.tapMl.value; },
};
/**
 * The strengths of lignocaine to choose from (%), the usual one first. The British Thoracic Society recommends 1% down the
 * scope (2013: it is the volume that settles the cough, not the strength); most respiratory physicians in a British survey
 * used 2% (61%, against 21% for 1%: European Respiratory Society congress 2013, P3775); 4% is sold in Australia for the throat
 * and windpipe, 1 to 5 mL at a time (Xylocaine 4% Topical). They all numb alike here: a stronger one uses up the limit faster.
 */
export const STRENGTHS = [1, 2, 4];
/** Lignocaine in each squirt of that strength (mg): 1% is 10 mg in each mL. */
export const doseMg = (strength) => 10 * strength * CARE.doseMl.value;
/**
 * The most to give, for the results: 9 mg for each kg of lean body weight, however it is given (Difficult Airway Society,
 * awake tracheal intubation, 2020, PMID 31729018). The patient here weighs 70 kg and is 175 cm tall: 56 kg lean (a man, by
 * Janmahasatian's formula). No Australian hospital's own limit was found (21/12/2026).
 */
export const DOSE_LIMIT = { mgPerKg: 9, leanKg: 56 };

/** The run's generator number from its seed string (FNV-1a). */
export function seedNumber(seed) {
  let h = 0x811c9dc5;
  for (const ch of String(seed ?? '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h || 1;
}

// Share of the lumen open against time (s): as suction shuts it, with a flutter on the way, and as it springs back
const SHUTS = [[0, 1], [0.03, 0.7], [0.07, 0.5], [0.1, 0.6], [0.13, 0.35], [0.23, 0.3], [0.27, 0.15], [0.3, 0.05], [0.43, 0]];
const OPENS = [[0, 0], [0.03, 0], [0.07, 0.7], [0.1, 1.1], [0.13, 1.2], [0.33, 1.2], [0.45, 1]];
function along(curve, t) {
  for (let i = 1; i < curve.length; i++) {
    const [t0, v0] = curve[i - 1], [t1, v1] = curve[i];
    if (t < t1) return v0 + ((v1 - v0) * Math.max(0, t - t0)) / (t1 - t0);
  }
  return curve[curve.length - 1][1];
}
/** Where on a curve to pick up from the share open now, so that a change of mind half-way does not jump. */
function joinAt(curve, share, falling) {
  for (let t = 0; t <= curve[curve.length - 1][0]; t += 0.005) if (falling ? along(curve, t) <= share : along(curve, t) >= share) return t;
  return curve[curve.length - 1][0];
}

const RED_S = 0.05;         // how fast the view reddens as the lens meets the wall
const WETS = [-0.8, 0.5];   // mm the surface stands over the middle of the lens: from the first touch to under water
const STALL = 0.4;          // mL/s coming up the channel: below this there is only air to draw, and the wall comes in
const REACH = 40;           // mm: how far a jet carries in the wide throat
const LANDS = 0.2;          // this share of a squirt of lignocaine lands as a small pool a little way ahead of the lens,
const SPREADS = 20;         // and the rest wets this many places, 4 mm apart, on down the airway and the ones after it
const FIZZ = 25;            // the air that goes in with it makes this many times the bubbles of saline, a fine foam
const MARKS_MAX = 8;        // marks kept on the wall
const CREASE = [0.766, 0.643]; // across the line the airway folds along: upper left to lower right in the view
const CREASE_MM = -0.9;     // that line passes this far to the left of and below the lens
const PORT = 0.55;          // the channel's mouth, at 3 o'clock, this share of the tip's radius from the lens

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const move = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);

export class LensCare {
  /**
   * @param o.sdf       the airway's distance field
   * @param o.presetId  the scope: how fast its channel drains
   * @param o.tipR      radius of its tip (mm)
   * @param o.nearMm    where its depth of field begins (mm): the view reddens from there in
   * @param o.gap       free distance ahead of the lens at the start (mm)
   * @param o.seed      the run's seed string
   * @param o.cold      start with a lens as cold as the room, which fogs in the warm mouth
   * @param o.tuning    fluid numbers changed in the debug panel (tune, below)
   * @param o.secretions what lies in the airways at the start: 'none' (default), 'dilute', 'thin', 'thick' or 'mixed' (secretions.js)
   * @param o.lung      for a lavage case instead of secretions: what lies in the airways and the alveoli (alveoli.js)
   * @param o.fluid     what is in the airways already (AirwayFluid); dry without it
   */
  constructor(o) {
    this.sdf = o.sdf;
    this.tipR = o.tipR ?? 2.4;
    this.nearMm = Math.max(1.5, o.nearMm ?? 3);
    this.drawMlS = CARE.suctionMlS.value[o.presetId] ?? CARE.suctionMlS.value.standard;
    this.blockMl = CARE.blockMl.value[o.presetId] ?? CARE.blockMl.value.standard;
    const n = seedNumber(o.seed);
    this.fx = new LensFX(n);
    this._next = makeRng((n ^ 0x9e3779b9) >>> 0);
    this.t = 0;
    this.red = this.redAt(o.gap ?? 50); // 0 clear of the wall, 1 on it

    // saline and suction
    this.fluid = o.fluid || new AirwayFluid(o.sdf, () => this._rand());
    this.bubbles = new Bubbles(this.fluid, makeRng((n ^ 0x2545f491) >>> 0)); // for the look of it only
    this.drawn = new DrawUp(this.fluid, makeRng((n ^ 0x71c94d3b) >>> 0));        // this too
    if (o.tuning) this.tune(o.tuning);
    this.slice = -1;      // which slice of the airway the lens is in (-1: none, in front of the teeth)
    this.over = -99;      // mm the surface there stands over the middle of the lens
    this.churn = 0;       // 0..1, how hard suction is churning it up round the channel's mouth, and where that is
    this.port = null;
    this.flow = 0;        // mL/s of fluid coming up the channel
    this._rate = 0; this._dipped = false; // the same this tick; the channel's mouth is in fluid
    this.clog = 0;        // 0..1, thick mucus lodged in the channel; blocked: nothing comes up until it is flushed
    this.blocked = false;
    this.dosed = false;   // a squirt of lignocaine began in this tick; sprayS: s since the last began
    this.sprayS = 9; this._sprayed = CARE.doseMl.value; this._sprayHeld = false; this._runs = false;
    this.trap = new Trap(); // what suction brings up, kept for a lavage (lavage.js)
    this.wedged = 0;      // 0..1, how well the tip closes the airway it is in
    this._aliquot = 0;    // mL of the aliquot going in, 0 for a flush
    this._treat = null;   // cold saline or a drug going in instead (brisk-bleed.js: TREATMENTS)
    this.treated = { cold: 0, txa: 0, adr: 0 }; // times each was given
    this.plug = 0;        // 0..1, how well a balloon closes the way out of the bleeding segment (set by balloon.js, read by the site)
    this.suckLeft = 1;    // share of the suction that gets through the channel: under 1 with a catheter in it (set by balloon.js)
    this.gaveMl = 0;      // mL of saline that went in in this tick
    this.tug = 0;         // 0..1, thick mucus being drawn into the channel
    this.inGel = 0;       // 0..1, the lens in thick mucus
    this.under = 0;       // 0..1, the lens under water
    this.share = 0; this.cloud = 0; // of mucus in the fluid it is under, and how much light that takes in each mm (fluid.js: cloud)
    this.stain = 0; this.tinge = 0; // of blood in the fluid it is under, and in the fluid of that airway whether it is under or not
    this.inClot = 0;      // 0..1, how much of what sticks round the tip is clot
    this.pushing = false; // saline going in
    this._flushMl = 0; // mL of the flush going in, 0 for an aliquot, a treatment or the old held flush
    this.jetS = 9; this.jet = 1; // since the last push began, of saline or lignocaine; and how much of a jet it is (1: saline)
    this.white = 0; this.murk = 0; this.tone = 0; // the jet's white-out, how cloudy the water is, how pale
    this.foam = 0;        // 0..1, a squirt of lignocaine and its air going over the lens
    this.swirl = 0; this.swirlDir = [1, 0]; this.swirlN = 0; // streaks as suction draws the water off
    this.arc = { x: 0, y: 0, r: 1, k: 0, n: 0, v: 1, r0: 1, s: 0.1 }; this.milk = 0;    // the water's surface passing the lens as air returns
    this.shine = 0;       // 0..1, extra wet for a while after a flush
    this.q = 0;           // suction in the channel, 0..1
    this._pushed = 0; this._flushHeld = false; this._deep = 0; this._sucked = 0; this._washed = false;
    this._air = 0; this._arcS = 0; this._arcN = 0; this._swirlS = 0;
    this._jet = 0;        // 0..1, the lens wet by the jet itself
    this._dip = false; this._dab = 0; // the lens has been under; time to the next drop as it touches the surface (s)
    this._lateS = 0;      // time left in which suction still takes the drops a flush has just left (s)

    // the wall drawn onto the channel
    this.fold = 0;        // 0 open, 1 shut, a little under 0 as it springs back
    this.grip = null;     // { narrow, n: [x, y] in the view, mm: the fold's distance from the lens, reach: [mm, mm] }
    this.bulge = 0;       // 0..1 of the view covered from the channel's side, where the airway is too wide to shut
    this.marks = [];      // { pos, r, k, petechiae }: k 0..1
    this.heldS = 0;       // how long suction has held the wall this time (s)
    this._shutting = false; this._foldS = 9; this._mark = null;

    // on the lens, besides the drops and mucus in fx
    this.blood = 0; this.bloodDir = [1, 0];
    this.fog = 0; this.lensC = (o.cold ? CARE.roomC : CARE.bodyC).value; // of water breathed onto it; and how warm it is (°C)
    this.stuck = { mucus: 0, blood: 0 }; // the part of each that will not wash off at once
    this.tries = 0;
    this._worst = 0; this._by = 'wipe'; this._byT = -9; this._ownSpots = false;

    // secretions from the start of the run (secretions.js), and the airways that held them
    const some = makeRng((n ^ 0x51ed270b) >>> 0);
    this.secretions = SECRETIONS.includes(o.secretions) ? o.secretions : 'none';
    this.places = []; this.site = null; // (the segment that bleeds, if one does: bleeding.js)
    this.alveoli = null;            // what a lavage washes out of the lung of its case (alveoli.js)
    if (o.lung) this.alveoli = fillsLung(this.fluid, o.lung, some);
    else if (this.secretions !== 'none') ({ places: this.places, site: this.site } = placeSecretions(this.fluid, this.secretions, some));

    this.count = { blocks: 0, mucusMl: 0, bloodMl: 0, salineMl: 0, lignocaineMl: 0, flushes: 0, aliquots: 0, suckedMl: 0, doses: 0, suctionS: 0, wallS: 0, longestWallS: 0, marks: 0, wipe: 0, flush: 0, gauze: 0, dirtyS: 0 };
    this._events = [];
  }

  /** Change fluid numbers now (the debug panel): suctionMlS, and those in FLUID_TUNING; or put mucus ahead of the lens (put). */
  tune(o, lens = null) {
    if (Number.isFinite(o.suctionMlS)) this.drawMlS = o.suctionMlS;
    if (o.put && lens) this._put(o.put, lens);
    this.fluid.tune(o);
  }

  /** Put just ahead of the lens from the debug panel: 'dilute', 'thin' or 'thick' mucus, 'stained' fluid, 'blood' or 'clot'. */
  _put(kind, L) {
    for (const mm of [16, 12, 9, 6]) {
      const i = this.fluid.at(move(L.pos, L.fwd, mm));
      if (i < 0) continue;
      const c = this.fluid.grid.cells[i], ml = c.full / 1000;
      if (kind === 'thick' || kind === 'clot') for (const j of [i - 1, i, i + 1]) { const d = this.fluid.grid.cells[j]; if (d && d.branch === c.branch) this.fluid.stick(j, Math.min(0.3, ml * (j === i ? 0.4 : 0.2)), kind === 'clot' ? 2 : 1); }
      else { const some = Math.min(3, 1.2 * ml), of = SHARE[kind]; this.fluid.add(i, some * of, BLOODY.includes(kind) ? 2 : 1); this.fluid.add(i, some * (1 - of), 0); }
      return;
    }
  }

  _rand() { return this._next(); }
  _dir() { const a = this._rand() * 2 * Math.PI; return [Math.cos(a), Math.sin(a)]; }

  /** How red the view is this far from the wall ahead. */
  redAt(gap) { return 1 - smoothstep(1.0, this.nearMm, gap); }

  /** What has happened since the last call, for the page's notes: 'mark', 'bleed', 'gauze', 'stubborn', 'blocked', 'unblocked' or 'shut' (the small airways, by strong suction). */
  take() { const e = this._events; if (e.length) this._events = []; return e; }
  _tell(type) { if (this._events.length < 20) this._events.push(type); }

  /**
   * One tick of the run. suction: 0..1; flush, spray: the control is held; lens: { pos, fwd, up }; gap: free distance ahead
   * of the lens (mm); wet: how much fluid the wall carries here (lens-fx.js); out: the scope is out of the patient.
   */
  update(dt, { suction = 0, flush = false, spray = false, lens = null, gap = 50, wet = 0.3, out = false } = {}) {
    this.t += dt;
    this.red += (this.redAt(gap) - this.red) * Math.min(1, dt / RED_S);
    this._where(lens, flush || spray);
    this._saline(dt, flush, lens, gap);
    this._squirt(dt, spray, lens, gap);
    this._draw(dt, clamp(suction, 0, 1), lens);
    this._water(dt, lens);
    this._wall(dt, lens, gap, wet);
    this._breathedOn(dt, lens, out);
    this._tally(dt);
  }

  /** Which slice of the airway the lens is in; fluid gets past the scope only where there is room round it. */
  _where(lens, going) {
    if (!lens) { this.slice = -1; return; }
    if (!this.fluid.wet && !going && !this.going) return; // dry: nothing asks
    this.slice = this.fluid.at(lens.pos);
    this.fluid.scope(this.slice, this.tipR);
    // the scope moving through it stirs it
    const p = lens.pos, w = this._was || (this._was = [...p]), mm = Math.hypot(p[0] - w[0], p[1] - w[1], p[2] - w[2]);
    for (let k = 0; k < 3; k++) w[k] = p[k];
    if (mm > 0.02 && mm < 5 && this.over > -this.tipR) this.fluid.rouse(this.slice, smoothstep(0.05, 0.5, mm));
  }

  /** Saline or lignocaine on its way out of the channel. */
  get going() { return this.pushing || this._sprayed < CARE.doseMl.value; }

  /** The slice where what is pushed down the channel lands: this far ahead of the lens (mm), or, in the wide throat, where the jet meets the wall. */
  _lands(lens, gap, mm) {
    if (this.slice < 0) return -1;
    const i = this.fluid.at(move(lens.pos, lens.fwd, Math.min(gap, this.fluid.above(this.slice) ? REACH : mm)));
    return i < 0 ? this.slice : i;
  }

  /** Begin to push an aliquot of 20, 30 or 60 mL for a lavage, or stop the one going in (0). Returns whether it could be done. */
  instil(ml) {
    if (ml === 0) { if (!this.pushing || !this._aliquot) return false; this.pushing = false; this._aliquot = 0; return true; }
    if (this.pushing || !LAVAGE.aliquots.value.includes(ml)) return false;
    this._push(ml);
    this.count.aliquots++;
    return true;
  }
  /** Give one of TREATMENTS to a segment that bleeds, down the channel. Returns whether it could be done. */
  treat(id, dose) {
    const T = TREATMENTS[id];
    if (!T || !this.site || !this.site.give || this.pushing || this.treated[id] >= T.most) return false;
    this._push(0); this._treat = { id, dose: holdDose(id, dose === undefined ? T.was : dose) }; this.treated[id]++;
    return true;
  }
  /**
   * Push a flush of so many mL (FLUSH) down the channel: the menu's slider sets it (0.32.3). Before that version a flush
   * came from the control being held, which still works for a replay of an older run. Returns whether it could be done.
   */
  flush(ml) {
    if (this.pushing) return false;
    this._push(0);
    this._flushMl = Math.min(FLUSH.max, Math.max(FLUSH.min, Math.round(Number(ml) || 0)));
    this.count.flushes++;
    return true;
  }
  /** mL of the last push of saline that have gone in. */
  get pushedMl() { return this._pushed; }
  /** mL of the aliquot going in, 0 for a flush or nothing. */
  get aliquot() { return this._aliquot; }
  _push(aliquot) {
    this.pushing = true; this._pushed = 0; this._flushMl = 0; this.jetS = 0; this.jet = 1; this._aliquot = aliquot;
    this.tone = this.under > 0.4 ? 1.6 : 1;
  }

  /** Saline going in: the flush gives the mL it was asked for (a held control, in an older replay, 2 mL for a tap and up to 5); an aliquot goes in to the end. */
  _saline(dt, held, lens, gap) {
    if (held && !this._flushHeld && !this.pushing) { this._push(0); this.count.flushes++; }
    this._flushHeld = held; this.gaveMl = 0;
    this.jetS += dt;
    if (this.pushing) {
      const upTo = this._aliquot || (this._treat ? doseMl(this._treat.id, this._treat.dose)
        : this._flushMl || (held ? CARE.maxMl.value : CARE.tapMl.value));
      const ml = Math.min(CARE.pushMlS.value * dt, Math.max(0, upTo - this._pushed));
      this._pushed += ml; this.gaveMl = ml;
      this.count.salineMl += ml;
      this.trap.gave(ml, this._aliquot ? 'aliquots' : 'flushes');
      this._through(ml);
      const on = this._lands(lens, gap, 2); // just ahead of the lens
      this.fluid.add(on, ml); this.bubbles.air(ml, on);
      if (this._pushed >= upTo - 1e-9) {
        this.pushing = false; this._aliquot = 0;
        if (this._treat) { this.site.give(this._treat.id, this.slice, this.wedged, this._treat.dose); this._treat = null; } // it counts from when it is all in
      }
      // the jet rinses the lens
      this._washed = true;
      for (const d of this.fx.drops) d.full *= Math.exp(-1.2 * ml);
      this._soften(0.28 * ml);
      this.fog *= Math.exp(-2 * ml); // (it comes back if the lens is still cold)
      this._did('flush');
    }
    // white for a tenth of a second, then cloudy, clearing over about a second
    const s = this.jetS;
    this.white = this.jet * (s < 0.03 ? 0 : s < 0.13 ? 1 : Math.exp(-(s - 0.13) / 0.06));
    // (suction keeps it stirred up while there is water to draw)
    const want = this.going ? this.jet * (s < 0.2 ? 1 : 0.6) : 0.7 * this.swirl;
    this.murk += (want - this.murk) * ease(dt, want > this.murk ? 0.04 : this.jet < 1 ? 0.11 : this.q > 0.2 ? 0.25 : 0.42); // (foam is gone sooner)
    this.tone *= Math.exp(-dt / 0.2);
    this.foam = this.jet === 1 || s > 1 ? 0 : clamp(s / 0.03, 0, 1) * Math.exp(-Math.max(0, s - CARE.doseS.value) / 0.06);
  }

  /** What goes in through the channel pushes out what has lodged there. */
  _through(ml) {
    if (this.clog === 0) return;
    this.clog = Math.max(0, this.clog - 0.8 * ml);
    if (this.blocked && this.clog < 0.3) { this.blocked = false; this._tell('unblocked'); }
  }

  /**
   * Lignocaine: each press is one dose; holding the control gives no more. It goes in like a small flush, with much more air:
   * a white foam over the lens for a moment, some of it into a small pool ahead and the rest all along the walls, as far as
   * they run straight and then on into the airways beyond.
   */
  _squirt(dt, held, lens, gap) {
    const dose = CARE.doseMl.value;
    this.dosed = held && !this._sprayHeld && this.sprayS >= CARE.dosesS.value;
    this._sprayHeld = held;
    this.sprayS += dt;
    if (this.dosed) { this.sprayS = 0; this._sprayed = 0; this.count.doses++; this._runs = true; if (!this.pushing) { this.jetS = 0; this.jet = CARE.doseShows.value; this.tone = 1.6; } }
    if (this._sprayed >= dose) return;
    const ml = Math.min((dose / CARE.doseS.value) * dt, dose - this._sprayed);
    this._sprayed += ml; this.count.lignocaineMl += ml;
    this.trap.gave(ml, 'lignocaine');
    this._through(ml);
    let i = this._lands(lens, gap, 8), past = 0;
    if (i < 0) return;
    this.fluid.add(i, LANDS * ml, 0, 0.7); this.bubbles.air(ml, i, FIZZ);
    for (let k = 0; k < SPREADS; k++) {
      const mm = 6 + 4 * k, j = mm < gap ? this.fluid.at(move(lens.pos, lens.fwd, mm)) : -1;
      if (j >= 0) i = j; else if (!this.fluid.above(i)) past++; // (above the cords what stops it is a wall, and there it stays)
      this.fluid.add(past ? this.fluid.further(i, past, k) : i, ((1 - LANDS) * ml) / SPREADS, 0, 0.2);
    }
  }

  /** A cough with the lens in the airway, or near above it (near: how near, 0..1): a spatter of drops on it, more where there is fluid about, and the wall is left wet. */
  coughedOn(k, inside, near = 1) {
    this.fx.spatter(k * (inside ? (this.fluid.wet ? 1 : 0.8) : Math.min(0.8, 1.5 * near)));
    if (inside) this.shine = 1;
  }

  /** Suction: how hard it pulls, and the wall folding onto the channel when it has no water to draw. */
  _draw(dt, cmd, lens) {
    this.q += (cmd - this.q) * ease(dt, 0.05);
    if (cmd === 0 && this.q < 0.01) this.q = 0;
    if (cmd > 0.05) this.count.suctionS += dt;
    const at = this.q > 0.05 && lens && Math.max(this.flow, this._rate, this.fluid.comes / 1000) < STALL && !this._dipped ? this._sealed(lens) : null;
    const pull = at ? this._open() * at.seal : 0;
    const shut = pull > (this._shutting ? 0.15 : 0.4);
    if (shut !== this._shutting) {
      this._shutting = shut;
      this._foldS = joinAt(shut ? SHUTS : OPENS, 1 - this.fold, shut);
      if (shut) { this.grip = at.grip; this.heldS = 0; }
      else if (this.heldS > 0.3) { this.fx.splash(0.12); this.shine = Math.max(this.shine, 0.5); }
      this._mark = null;
    } else this._foldS += dt;
    this.fold = 1 - along(shut ? SHUTS : OPENS, this._foldS);
    if (this._foldS > 0.5 && !shut) { this.fold = 0; this.grip = null; }

    if (shut) {
      this.heldS += dt;
      const s = this.heldS;
      this.count.wallS += dt;
      this.count.longestWallS = Math.max(this.count.longestWallS, s);
      if (s > 0.4) this._redden(lens, s);
      if (s > CARE.bleedS.value) {
        if (this.blood === 0) { this.blood = 0.2; this.bloodDir = this._dir(); this._tell('bleed'); }
        this.blood = Math.min(0.7, this.blood + 0.1 * dt);
        if (s < CARE.bleedS.value + 5) this.fluid.seep(this.fluid.at(lens.pos), 0.02 * dt); // and a trace of it runs down from there
      }
    }
    // too wide to shut: the wall by the channel is drawn across the view instead, further the longer it is held
    const over = this.grip && !this.grip.narrow && shut ? 0.35 + 0.65 * smoothstep(0, 4, this.heldS) : 0;
    this.bulge += (over - this.bulge) * ease(dt, shut ? 0.2 : 0.05);
    if (this.bulge < 0.01 && !shut) this.bulge = 0;
  }

  /** How hard suction pulls at the tip: the control, less what mucus in the channel holds back. */
  _open() {
    const open = this.blocked ? 0 : this.clog > 0 ? this.q * (1 - 0.7 * this.clog * this.clog) : this.q;
    return this.suckLeft === 1 ? open : open * this.suckLeft;
  }

  /** How well the wall closes the channel's mouth from here (0..1), and how it would fold. */
  _sealed({ pos: p, fwd: f, up: u }) {
    const r = cross(f, u), port = move(p, r, PORT * this.tipR);
    const wall = 1 - smoothstep(0.5, 1.2, -this.sdf.phi(move(port, f, 1)));
    this.sdf.phiGrad(move(p, f, 2.5), this._g || (this._g = [0, 0, 0]));
    const lumen = this.sdf.lastUpper ? 99 : this.sdf.lastR || 99; // the airway just ahead (mm)
    const narrow = smoothstep(0.62, 0.9, this.tipR / lumen);
    if (narrow >= wall) return { seal: narrow, grip: { narrow: true, n: CREASE, mm: CREASE_MM, reach: [2 * lumen + 1, 2 * lumen + 4] } };
    const g = this.sdf.grad(move(port, f, 0.5));
    let n = [dot(g, r), dot(g, u)];
    const l = Math.hypot(n[0], n[1]);
    n = l > 0.3 ? [n[0] / l, n[1] / l] : [1, 0];
    return { seal: wall, grip: { narrow: false, n, mm: n[0] * PORT * this.tipR, reach: [2.5, 5.5] } };
  }

  /** The patch of wall under suction: redder at once, with petechiae when it is held too long. */
  _redden(lens, s) {
    if (!this._mark) {
      const { pos: p, fwd: f, up: u } = lens, r = cross(f, u), n = this.grip.n;
      const out = this.grip.narrow ? r : [0, 1, 2].map((k) => r[k] * n[0] + u[k] * n[1]);
      let q = move(p, f, 2.5);
      if (this.sdf.phi(q) > -0.05) q = p;
      const pos = move(q, out, this.sdf.raycast(q, out, 8));
      const near = this.marks.find((m) => Math.hypot(m.pos[0] - pos[0], m.pos[1] - pos[1], m.pos[2] - pos[2]) < 2);
      this._mark = near || { pos, r: 1.6, k: 0, petechiae: false };
      if (!near) {
        // no room: the oldest that is only red goes first
        if (this.marks.length >= MARKS_MAX) this.marks.splice(Math.max(0, this.marks.findIndex((m) => !m.petechiae)), 1);
        this.marks.push(this._mark);
      }
    }
    const m = this._mark, held = s > CARE.markS.value;
    m.k = Math.max(m.k, held ? 0.35 + 0.65 * smoothstep(CARE.markS.value, 6, s) : 0.25);
    m.r = Math.max(m.r, Math.min(3.2, 1.6 + 0.3 * Math.max(0, s - CARE.markS.value)));
    if (held && !m.petechiae) { m.petechiae = true; this.count.marks++; this._tell('mark'); }
  }

  /** The fluid round the tip: running on, drawn off, and the air coming back. */
  _water(dt, lens) {
    const F = this.fluid, want = this.drawMlS * this._open() * (1 - clamp(this.fold, 0, 1)) * dt;
    let got = 0, inAirway = false;
    if (this.site) this.site.step(dt, this.slice, this.tipR, this.q, this.plug);
    if (this.alveoli) this.alveoli.step(dt);
    F.step(dt);
    const port = lens && this.slice >= 0 ? move(lens.pos, cross(lens.fwd, lens.up), PORT * this.tipR) : null;
    const inMucus = port && F.gelled ? F.gelOver(this.slice, port) : -99;
    this._dipped = !!port && (F.over(this.slice, port) > 0 || inMucus > -0.3 || this.tug > 0.05);
    const cell = this.slice >= 0 ? F.grid.cells[this.slice] : null, wedged = cell ? smoothstep(0.62, 0.9, this.tipR / cell.r) : 0;
    this.wedged = wedged;
    const eased = this.trap.eases(dt, wedged, this.q, want > 0); // (suction that is too strong shuts the small airways)
    if (this.trap.shut > 0.5 && !this._toldShut) { this._toldShut = true; this._tell('shut'); }
    if (want > 0 && port && F.wet) {
      inAirway = true;
      got = F.suck(this.slice, port, want, wedged * eased, dt);
      if (got > 0 && this.site && this.site.drew) this.site.drew(got, this.site.reaches(this.slice, wedged) > 0);
      if (got > 0) this.trap.drew(F.taken, (this.sdf.airway.branches[cell.branch] || { id: 'throat' }).id, wedged);
    }
    this.count.suckedMl += got;
    this._channel(dt, got, inAirway);
    this._rate = got / dt;
    // bubbles come up a little way ahead, where they are seen
    const ahead = got > 0 && port ? F.at(move(lens.pos, lens.fwd, 5)) : -1;
    const much = this.flow / this.drawMlS, froths = Math.max(F.plenty, smoothstep(0.15, 0.4, much)); // (the last of it from further down makes none)
    this.bubbles.step(dt, { port, slice: F.fill(ahead) > 0.02 ? ahead : this.slice, pull: got > 0 ? this.q : 0, slurps: got > 0 ? (this._dipped ? 0.6 : 1) * froths : 0, plenty: smoothstep(0.08, 0.6, much) });
    this.flow += (this._rate - this.flow) * ease(dt, 0.08);
    this.port = port;
    // what comes up out of the small airways ahead, some of it over the lens
    const over = this.drawn.step(dt, { lens, slice: this.slice, port, drawing: inAirway && got > 0 });
    if (over.sheet > 0) { // it washes the lens as it goes over
      this.fx.drops.splice(0, this.fx.drops.length - 2);
      this.fx.splash(0.1 * over.sheet);
      if (over.sheet > 0.5) this.milk = Math.max(this.milk, 0.7);
    }
    if (over.drops > 0) this.fx.splash(0.12 * over.drops);
    this.churn += ((port ? this.q * Math.min(1, this.flow / (0.4 * this.drawMlS)) : 0) - this.churn) * ease(dt, 0.15);
    if (this.churn < 0.005) this.churn = 0;
    // the lens: under the jet, and under the surface where it lies
    this._jet += ((this.going ? this.jet : 0) - this._jet) * ease(dt, this.going ? 0.03 : 0.12);
    this.over = this.slice >= 0 && lens ? F.over(this.slice, lens.pos) : -99;
    const deep = smoothstep(WETS[0], WETS[1], this.over);
    this.under += (Math.max(this._jet, deep) - this.under) * ease(dt, 0.05);
    if (this.under < 0.01 && deep === 0) this.under = 0;
    // the fluid round it and just ahead: how much mucus it holds, and so how cloudy it is
    const next = deep > 0 && this.slice >= 0 ? F.at(move(lens.pos, lens.fwd, 6)) : -1, here = this.slice >= 0 ? F.mucus(this.slice) : 0;
    this.share += (deep * (F.fill(next) > 0.05 ? 0.5 * (here + F.mucus(next)) : here) - this.share) * ease(dt, 0.25);
    if (this.share < 1e-4) this.share = 0;
    this.cloud = F.set.clouds * this.share;
    // and how much blood
    const own = this.slice >= 0 ? F.blood(this.slice) : 0, red = deep * (F.fill(next) > 0.05 ? 0.5 * (own + F.blood(next)) : own);
    this.stain += (red - this.stain) * ease(dt, 0.25);
    if (this.stain < 1e-5) this.stain = 0;
    this.tinge += (own - this.tinge) * ease(dt, 0.25);
    if (this.tinge < 1e-5) this.tinge = 0;
    if (this.fluid.wet) this._smears(dt, lens);
    if (this.under > 0.6) { this._deep += dt; if (!this._washed) this._dip = true; }
    if (this.q > 0.2 && this.under > 0) this._sucked += dt;
    // touching the surface leaves drops
    this._dab -= dt;
    if (deep > 0.02 && deep < 0.6 && this.q < 0.2 && this._dab <= 0) { this._dab = 0.8 + 1.2 * this._rand(); this.fx.splash(0.08); }
    // suction streaks the water, a new way every tenth of a second or so, and scrubs the lens
    const pulls = this.q * this.under * Math.min(1, this.flow / (0.3 * this.drawMlS));
    this.swirl += (pulls - this.swirl) * ease(dt, 0.05);
    if (this.swirl < 0.01) this.swirl = 0;
    if (pulls > 0.05) {
      this._soften(1.4 * pulls * dt);
      this._swirlS -= dt;
      if (this._swirlS <= 0) {
        this._swirlS = 0.07 + 0.06 * this._rand();
        this.swirlDir = this._dir();
        this.swirlN = (this.swirlN + 1) % 64;
        if (this._rand() < 0.12) this.milk = 0.8;
      }
    }
    if (!this.going) { if (this._washed || this._dip) { if (this.under < 0.12) this._airBack(); } else if (this._runs && this.under < 0.35) this._runsOff(); }
    if (this._lateS > 0) {
      this._lateS -= dt;
      if (this.q > 0.3 && (this._sucked += dt) > 0.12) { this._lateS = 0; this._rinsed(true, true); }
    }
    if (this._air > 0) this._arcs(dt, lens);
    else { this.arc.k = 0; this.milk *= Math.exp(-dt / 0.03); }
    this.shine = Math.max(0, this.shine - dt / 40);
  }

  /** Mucus going up the channel: it lodges there, and saline drawn up with it carries it on. */
  _channel(dt, got, fromAirway) {
    const F = this.fluid, on = fromAirway && got > 0, thick = on ? F.thick / 1000 : 0, mucus = on ? F.taken[1] / 1000 : 0, stuck = on ? (F.thick - F.lumps) / 1000 : 0;
    if (on) this.count.bloodMl += F.taken[2] / 1000;
    this.count.mucusMl += stuck + (mucus - stuck) / FLUID.swells.value; // as thick mucus, whether it came up thick or in the fluid
    this.tug += (Math.min(1, thick / (0.02 * this.drawMlS * dt)) - this.tug) * ease(dt, thick > 0 ? 0.08 : 0.2);
    if (this.tug < 0.01) this.tug = 0;
    if (thick > 0 || this.clog > 0) {
      const water = on ? F.taken[0] / 1000 : got;
      this.clog = Math.max(0, this.clog + (thick - CARE.rinses.value * water) / this.blockMl);
      if (this.clog >= 1 && !this.blocked) { this.clog = 1; this.blocked = true; this.count.blocks++; this._tell('blocked'); }
    }
  }

  /** The lens in thick mucus, or coming up out of fluid that holds some: it is smeared, and some of it sticks. */
  _smears(dt, lens) {
    const F = this.fluid, fx = this.fx, i = this.slice;
    const inside = i >= 0 && lens && F.gelled ? smoothstep(-1.3, 0.5, F.gelOver(i, lens.pos)) : 0;
    this.inGel += (inside - this.inGel) * ease(dt, inside > this.inGel ? 0.06 : 0.2);
    if (this.inGel < 0.01) this.inGel = 0;
    const clot = !(inside > 0 || this.tug > 0) ? 0 : F.thick > 0 ? F.lumps / F.thick : i >= 0 && F.gel[i] > 0 ? F.clotted(i) : this.inClot;
    this.inClot += (clot - this.inClot) * ease(dt, 0.1);
    if (clot > 0.5) {
      if (inside > 0.15) this._bloodied(0.35 + 0.5 * inside, 0.3 * inside * dt); else if (this.tug > 0.3) this._bloodied(this.blood + 0.2 * this.tug * dt);
    } else if (inside > 0.15) {
      if (fx.smear < 0.05) fx._smearFrom();
      fx.smear = Math.min(1, Math.max(fx.smear, 0.25 + 0.75 * inside));
      this.stuck.mucus = Math.min(0.45, this.stuck.mucus + 0.35 * inside * dt);
    } else if (this.tug > 0.3 && fx.smear < 0.4) { // drawn past the lens into the channel beside it, some brushes over it
      if (fx.smear < 0.05) { fx._smearFrom(); fx.smear = 0.05; }
      fx.smear += 0.25 * this.tug * dt;
    } else if (i >= 0 && this.under > 0.3 && F.wet) {
      const m = F.mucus(i);
      if (m > 0.05) {
        if (fx.smear < 0.05) fx._smearFrom();
        fx.smear = Math.min(1, Math.max(fx.smear, Math.min(0.3, 0.9 * m) * this.under));
      }
      const b = F.blood(i);
      if (b > 0.08) this._bloodied(Math.min(0.45, 0.6 * b) * this.under);
    }
  }
  /** At least this much blood on the lens, and some more of it that will not wash off at once. */
  _bloodied(k, sticks = 0) {
    if (this.blood === 0 && k > 0.02) this.bloodDir = this._dir();
    this.blood = Math.max(this.blood, Math.min(0.85, k));
    if (sticks > 0) this.stuck.blood = Math.min(0.4, this.stuck.blood + sticks);
  }

  /**
   * The end of a flush: air returns past the lens, which is left clean if suction took the water and spotted if it
   * ran off by itself. Suction within the next second still takes the spots. The same when the lens comes up out of a pool.
   */
  _airBack() {
    const sucked = this._sucked > 0.12, flushed = this._washed;
    this._air = this._deep > 0.5 ? (sucked ? 0.5 : 0.25) : 0.1;
    this._arcS = 0; this._arcN = 0;
    this._washed = false; this._dip = false; this._runs = false; this._deep = 0; this._sucked = 0;
    this.shine = 1;
    if (!sucked) {
      if (this.dirt() < 0.06) this._ownSpots = true; // a clean lens spotted by the water itself
      this.fx.splash(0.35); this._lateS = 1;
    }
    if (flushed) this._rinsed(sucked);
    else if (sucked) { this.fx.drops = []; this._did('flush'); }
  }

  /** The end of a squirt of lignocaine: the last of it runs off the lens, bending the view for a moment, and leaves a few drops. */
  _runsOff() {
    this._runs = false;
    this._air = 0.12; this._arcS = 0; this._arcN = 0;
    this.fx.splash(0.12); this.shine = Math.max(this.shine, 0.8);
  }

  /**
   * What one flush takes off with it: with suction half of what has stuck and most of the rest, without it less.
   * late: the suction came just after the water had run off, which makes up the difference.
   */
  _rinsed(sucked, late = false) {
    if (sucked) { this.fx.drops = []; this._did('flush'); }
    const left = late ? 0.5 / 0.75 : sucked ? 0.5 : 0.75;
    this.stuck.mucus *= left; this.stuck.blood *= left;
    this._soften(sucked ? 1.5 : 0.4);
    if (!late) this._tried(); else if (this.dirt() < 0.15) this.tries = 0;
  }

  /**
   * Air returning: the last of the water is drawn off the lens in three to five quick passes, with milky moments
   * between. Its edge starts beyond the rim and closes in on where it is going: the channel under suction, or down.
   */
  _arcs(dt, lens) {
    this._air = Math.max(0, this._air - dt);
    this._arcS -= dt;
    const A = this.arc;
    if (this._arcS <= 0) {
      this._arcN++;
      if (this._arcN % 2) {
        let x = 1, y = 0;
        if (this.q < 0.2 && lens) {
          const r = cross(lens.fwd, lens.up), l = Math.hypot(r[1], lens.up[1]); // which way is down in the view
          if (l > 0.2) { x = r[1] / l; y = lens.up[1] / l; } else { x = 0; y = -1; }
        }
        const far = 0.55 + 0.35 * this._rand(), side = 0.7 * (this._rand() - 0.5);
        A.x = x * far - y * side; A.y = y * far + x * side;
        A.r = A.r0 = 0.9 + 0.7 * this._rand();
        A.n = Math.floor(this._rand() * 97); A.v = this.q > 0.2 ? 1 : 0.5;
        A.k = 1; this.milk = 0; this._arcS = A.s = 0.08 + 0.06 * this._rand();
      } else { A.k = 0; this.milk = this.jet < 1 ? 0 : 0.4; this._arcS = 0.03; }
    }
    if (A.k > 0) A.r = A.r0 * (0.35 + 0.65 * clamp(this._arcS / A.s, 0, 1));
    if (this._air === 0) A.k = 0;
  }

  /** The lens on the wall: what it picks up there, and what a wipe takes off. */
  _wall(dt, lens, gap, wet) {
    const fx = this.fx, before = fx._wiped;
    fx.update(dt, { red: this.red, wet: this.under > 0.3 ? 0 : wet, lens, gap });
    const mm = Math.max(0, fx._wiped - before); // slid gently on the wall this tick
    if (mm > 0) {
      this.fog *= Math.exp(-mm); this.lensC += (CARE.bodyC.value - this.lensC) * (1 - Math.exp(-mm / 3)); // (and the wall warms the lens)
      if (this.blood > this.stuck.blood) this.blood = this.stuck.blood + (this.blood - this.stuck.blood) * Math.exp(-mm / 8);
      if (fx._wiped > 1) this._did('wipe');
    } else if (before >= 3 && fx._wiped === 0) { this.stuck.mucus *= 0.75; this._tried(); } // lifted off after a wipe
    if (fx.smear < this.stuck.mucus) fx.smear = this.stuck.mucus;
    // blood sets
    if (this.blood > 0) this.stuck.blood = Math.max(this.stuck.blood, Math.min(this.blood, this.stuck.blood + ((0.6 * this.blood - this.stuck.blood) * dt) / 25));
    if (this.blood < 0.02) { this.blood = 0; this.stuck.blood = 0; }
    if (this.stuck.mucus < 0.04) this.stuck.mucus = 0;
    // the plain redness of a patch that was sucked on fades; petechiae stay
    for (const m of this.marks) if (!m.petechiae && m !== this._mark) m.k -= dt / 240;
    if (this.marks.some((m) => m.k <= 0.02 && m !== this._mark)) this.marks = this.marks.filter((m) => m.k > 0.02 || m === this._mark);
  }

  /**
   * Fog: what the wet air of the airways leaves on a lens colder than it is. The air is warmer the further down, so a cold lens
   * fogs all the way; once it has warmed up there is no more, and what there was dries off. Out in the room (out) it cools.
   */
  _breathedOn(dt, lens, out) {
    const [top, deep] = CARE.airC.value, room = CARE.roomC.value;
    this.lensC += ((out ? room : CARE.bodyC.value) - this.lensC) * ease(dt, (out ? CARE.coolsS : CARE.warmS).value);
    if (this.fog === 0 && (out || this.lensC >= deep)) return;
    const at = lens && !out ? this.sdf.locate(lens.pos) : null, air = top + (deep - top) * (at ? Math.min(1, (at.branch.depth + at.t) / 4) : 0);
    const want = out ? 0 : 0.4 * clamp((air - this.lensC) / (air - room), 0, 1);
    this.fog += (want - this.fog) * ease(dt, 1.5);
    if (this.fog < 0.01 && want < 0.01) this.fog = 0;
  }

  /** Washing takes mucus and blood down toward the part that has stuck; k: how much washing. */
  _soften(k) {
    const f = Math.exp(-k), s = this.stuck;
    if (this.fx.smear > s.mucus) this.fx.smear = s.mucus + (this.fx.smear - s.mucus) * f;
    if (this.blood > s.blood) this.blood = s.blood + (this.blood - s.blood) * f;
  }

  /** With the scope right out, the tip is wiped with saline gauze (rescue.js): whatever is on it comes off. */
  wipe() {
    if (this.dirt() < 0.05) return;
    this.fx.drops = []; this.fx.smear = 0; this.blood = 0; this.fog = 0;
    this.stuck.mucus = 0; this.stuck.blood = 0;
    this._did('gauze');
    this._tell('gauze');
  }

  /** How much is on the lens, 0..1. */
  dirt() {
    let a = 0;
    for (const d of this.fx.drops) a += d.a * d.r * d.r;
    return Math.min(1, 4 * a + this.fx.smear + this.blood + this.fog);
  }

  /** The plainest thing in the way of the view, for the side panel. */
  state() {
    if (this.inGel > 0.5) return this.inClot > 0.5 ? 'in clot' : 'in mucus';
    if (this.under > 0.5 || this.murk > 0.3) return this.stain > 0.2 ? 'in blood' : 'under water';
    if (this.fold > 0.8 || this.bulge > 0.5) return 'wall sucked in';
    const of = [['blood', this.blood], ['mucus', this.fx.smear], ['fog', this.fog]].reduce((a, b) => (b[1] > a[1] ? b : a));
    if (of[1] > 0.08) return of[0];
    return this.fx.drops.some((d) => d.a > 0.15) ? 'drops' : 'clear';
  }

  _did(what) { this._by = what; this._byT = this.t; }

  /** One try at clearing is over: three that fail bring the gauze to mind. */
  _tried() {
    if (this.dirt() < 0.15) { this.tries = 0; return; }
    if (++this.tries === CARE.tries.value) this._tell('stubborn');
  }

  _tally(dt) {
    const x = this.dirt();
    if (x > 0.3) this.count.dirtyS += dt;
    if (x > this._worst) this._worst = x;
    if (x >= 0.06) return;
    // clear again: by whatever was last used, unless it went by itself or was only the flush's own spots
    if (this._worst > 0.2 && !this._ownSpots && this.t - this._byT < 4) this.count[this._by]++;
    this._worst = 0; this.tries = 0; this._ownSpots = false;
  }

  /** For the debug panel, to see how each looks: 'drops', 'mucus', 'thick', 'blood', 'clot' or 'fog'. */
  dirty(what) {
    if (what === 'drops') this.fx.splash(1);
    if (what === 'mucus' || what === 'thick') { this.fx._smearFrom(); this.fx.smear = 1; this.stuck.mucus = what === 'thick' ? 0.5 : 0; }
    if (what === 'blood' || what === 'clot') { this.bloodDir = this._dir(); this.blood = 0.85; this.stuck.blood = what === 'clot' ? 0.5 : 0; }
    if (what === 'fog') { this.lensC = CARE.roomC.value; this.fog = 0.5; }
  }

  /** What was done, for the results. */
  summary() {
    const c = this.count, r1 = (x) => Math.round(x * 10) / 10, f = this.fluid.total();
    return {
      salineMl: r1(c.salineMl), lignocaineMl: r1(c.lignocaineMl), flushes: c.flushes, ...(this.site && this.site.give ? { treatments: this.site.doses.length } : {}), ...(c.aliquots ? { aliquots: c.aliquots, lavage: this.trap.summary() } : {}), suckedMl: r1(c.suckedMl), airwaysMl: r1(f.airways), distalMl: r1(f.distal), suctionS: r1(c.suctionS), wallS: r1(c.wallS), longestWallS: r1(c.longestWallS),
      marks: c.marks, cleared: { wipe: c.wipe, flush: c.flush, gauze: c.gauze }, dirtyS: r1(c.dirtyS),
      ...(this.site ? { bleeding: { slot: this.site.slot, lostMl: r1(this.site.lost), stopped: this.site.stopped } } : {}),
      ...(this.secretions !== 'none' ? { secretions: { kind: this.secretions, mucusMl: r1(c.mucusMl), blocks: c.blocks, ...clearedOf(this.fluid, this.places) } } : {}),
    };
  }
}
