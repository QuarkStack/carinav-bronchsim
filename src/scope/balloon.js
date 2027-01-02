// The balloon blocker of the bleeding drill: one 4 Fr catheter with a balloon on its tip, passed down the working channel of a
// wedged scope. State: state ('out' not in the channel, 'in' passed and empty, 'up' with a volume asked for), target and ml (mL
// asked for and in the balloon now), slice and at (the slice it lies in and its centre, mm), refMm (calibre of the airway the
// scope was wedged in when it was passed), seal, grip, stretch, hold (0..1 each, from the balloon's diameter over refMm),
// covers (it lies on the way out of the bleeding segment), blocks (other segments that lie beyond it), plug (what the bleeding
// site reads, 0..1), behindMm (straight line from the lens to it), events and log (for the results).
//
// Exports: BALLOON (tuned values, each with its basis), STEP_ML, fitMl, BALLOON_ACT, annulusShare, channelLeft, whyNot, balloonWords, Balloon. What each tuned value
// is and where it comes from: docs/sources.md.
//
// Replay determinism: the only state is on the instance, every term is driven by dt and the frames, and nothing reads a clock,
// Math.random or any global. It is switched on by `balloon` in a replay's header (drill-reach.js); a run without that
// field has no instance, so it plays as it did. `balloon: true` (0.38.0) is revision 1: the channel passes 30 % of the suction
// and fluid can still be instilled. `balloon: 2` (0.38.1) is revision 2: the share of the suction comes from the channel and the
// catheter (channelLeft), and nothing can be instilled while the catheter is in the channel (drill-reach.js act and tick).
// `balloon: 3` (0.38.2, placed as below from 0.38.3) is revision 3: as revision 2, and the balloon is placed on the way to the wound (_anchor), level with it or
// as far along as aheadMm, so that the wound lies in its cell or beyond it; it is refused (reason 'level') when the wound lies in the
// scope's own cell or behind it, or the balloon would lie less than minAheadMm from the lens; it covers the wound only when the wound
// lies in its cell or beyond it; the readout carries the path of the catheter and its direction there.
// Acts: 'balloon:pass', 'balloon:0.3' (a volume, 0 to 0.5 in steps of 0.1), 'balloon:out'.

import { smoothstep, clamp } from '../math.js';
import { dexp } from '../dmath.js';

export const BALLOON = {
  catheterMm: { value: 1.33, basis: 'literature' },
  needsMm: { value: 2, basis: 'literature' },
  maxMl: { value: 0.5, basis: 'literature' },
  fullMm: { value: 9, basis: 'literature' },
  aheadMm: { value: 15, basis: 'estimate' },
  reachMm: { value: 80, basis: 'estimate' },
  pastMm: { value: 2, basis: 'estimate' },
  riseS: { value: 0.4, basis: 'estimate' },
  fallS: { value: 0.3, basis: 'estimate' },
  sealFrom: { value: 1, basis: 'estimate' },
  sealTo: { value: 1.3, basis: 'estimate' },
  gripFrom: { value: 0.9, basis: 'estimate' },
  gripTo: { value: 1.1, basis: 'estimate' },
  stretchFrom: { value: 1.5, basis: 'estimate' },
  stretchTo: { value: 1.8, basis: 'estimate' },
  suckLeft: { value: 0.3, basis: 'estimate' },
  eccentric: { value: 2, basis: 'estimate' },
  aimCos: { value: 0.5, basis: 'estimate' },
  minAheadMm: { value: 4, basis: 'estimate' },
};
const v = (k) => BALLOON[k].value;
export const STEP_ML = 0.1;
/** ml: any number. Returns it held to 0..maxMl and to whole steps of STEP_ML. Pure. */
export const fitMl = (ml) => Math.round(clamp(Number(ml) || 0, 0, v('maxMl')) * 10) / 10;
/** The act strings: 'balloon:pass', 'balloon:out' or 'balloon:' and a volume. */
export const BALLOON_ACT = /^balloon:(pass|out|\d(?:\.\d)?)$/;

/** x > 0. Returns its natural logarithm by the series 2 (z + z^3/3 + z^5/5 ...), z = (x - 1) / (x + 1), with arithmetic only. Pure. */
function ln(x) {
  const z = (x - 1) / (x + 1), z2 = z * z;
  let term = z, sum = 0;
  for (let k = 0; k < 120; k++) { sum += term / (2 * k + 1); term *= z2; }
  return 2 * sum;
}
/**
 * toolMm, channelMm: diameters, mm. Returns the share (0..1) of the flow of an open channel that gets through the ring left
 * round a tool lying along its axis: the laminar flow through a concentric annulus over that through the bare tube,
 * 1 - k^4 - (1 - k^2)^2 / ln(1 / k) with k = toolMm / channelMm. Pure.
 */
export function annulusShare(toolMm, channelMm) {
  const k = toolMm / channelMm;
  if (!(k > 0)) return 1;
  if (!(k < 1)) return 0;
  const k2 = k * k;
  return Math.max(0, 1 - k2 * k2 - (1 - k2) * (1 - k2) / -ln(k));
}
/** channelMm: the scope's working channel, mm. Returns the share of the suction that gets through with the catheter lying against one side of it: the ring's share times eccentric (at most 1). Pure. */
export const channelLeft = (channelMm) => Math.min(1, annulusShare(v('catheterMm'), channelMm) * v('eccentric'));

/** x in 0..1. Returns its cube root by Newton steps, with arithmetic only. Pure. */
function cbrt01(x) {
  if (!(x > 0)) return 0;
  let y = 0.5 + 0.5 * x;
  for (let k = 0; k < 14; k++) y = (2 * y + x / (y * y)) / 3;
  return y;
}
const dist = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

/** Words for why a balloon act was refused, by the reason code the model gives. */
export function whyNot(code, channelMm = 0) {
  return {
    channel: `The channel of this scope is ${channelMm} mm. The 4 Fr catheter (${v('catheterMm')} mm) needs a channel of ${v('needsMm')} mm or more.`,
    site: 'Nothing is bleeding yet.',
    wedge: 'Pass the balloon while the scope is wedged in the segment that bleeds.',
    already: 'The balloon is in the channel already.',
    fluid: 'Fluid is still going in down the channel. Wait until it has finished.',
    gone: 'There is no balloon in the channel.',
    same: 'The balloon is at that volume already.',
    place: 'The scope is not in an airway the balloon can be passed into.',
    level: 'The bleeding site is level with the tip of the scope, behind it or too close to it for the balloon. Draw the scope back a little, then pass the catheter again.',
  }[code] || '';
}

/**
 * b: a readout() or null; teach: practice mode, which also says whether it holds (training mode leaves that to the bleeding).
 * Returns one line saying what the balloon is doing, for the card and the HUD. Pure.
 */
export function balloonWords(b, teach = true) {
  if (!b || b.state === 'out') return 'Balloon: not passed';
  const bits = [];
  if (b.ml < 0.02 && b.target < 0.02) bits.push('passed, empty');
  else {
    bits.push(`${b.ml.toFixed(1)} mL`);
    if (teach) {
      bits.push(b.hold >= 0.9 ? 'sealed' : b.grip < 0.5 ? 'too small to hold' : 'leaking');
      if (b.stretch >= 0.5) bits.push('overstretched');
      if (b.hold >= 0.9 && !b.covers) bits.push(b.rev >= 3 ? 'the bleeding site is not beyond it' : 'not in the bleeding segment');
    }
  }
  if (teach && b.blocks.length) bits.push(`also blocks ${b.blocks.join(', ')}`);
  if (b.shut) bits.push(teach ? `nothing can be instilled, suction down to ${Math.round(100 * b.left)}%` : 'nothing can be instilled');
  if (b.behindMm > 0.85 * b.reachMm) bits.push(`the scope is ${Math.round(b.behindMm)} mm back and ${b.reachMm} mm is the most`);
  return `Balloon: ${bits.join(', ')}`;
}

export class Balloon {
  /** care: the LensCare of the run (its fluid grid, its bleeding site); slotOf(i): the segment slice i lies in, or null; channelMm: the scope's working channel, mm; rev: 1 (0.38.0), 2 or 3 (see the top). */
  constructor(care, slotOf, channelMm, rev = 1) {
    this.care = care; this.fluid = care.fluid; this.slotOf = slotOf; this.channelMm = channelMm;
    this.rev = rev >= 3 ? 3 : rev >= 2 ? 2 : 1;
    this.path = []; this.dir = [0, 0, 1]; // centres of the cells from the slice the scope is wedged in to the balloon's, and the way the airway runs there
    this.left = this.rev >= 2 ? channelLeft(channelMm) : v('suckLeft'); // share of the suction that gets through with the catheter in the channel
    this.state = 'out';
    this.target = 0; this.ml = 0;
    this.slice = -1; this.at = null; this.refMm = 0;
    this.seal = 0; this.grip = 0; this.stretch = 0; this.hold = 0; this.plug = 0; this.mm = 0;
    this.covers = false; this.blocks = []; this.routes = []; this.everBlocked = new Set();
    this.woundAhead = false; // revision 3: the bleeding cell is the balloon's own or lies beyond it
    this.behindMm = 0; this.aheadAxisMm = 0;
    this.events = [];   // { at: s after the bleeding began, kind, ml }
    this.log = { passes: 0, inflations: 0, deflations: 0, removals: 0, dragged: 0, pushed: 0, maxMl: 0, heldS: 0, sealedS: 0, overS: 0 };
  }

  /** Returns the reason code for why the balloon cannot be passed now ('' when it can). lens: the scope's lens. */
  canPass(lens) {
    if (this.channelMm < v('needsMm')) return 'channel';
    if (this.state !== 'out') return 'already';
    if (!this.care.site) return 'site';
    if (!lens || this.care.slice < 0 || !(this.care.wedged >= 0.5)) return 'wedge';
    if (this.rev >= 2 && this.care.going) return 'fluid';
    return '';
  }

  /**
   * cmd: 'pass', 'out' or a volume in mL (a string or a number). lens: the scope's lens ({ pos, fwd }). Returns the reason code
   * for a refusal, or '' when it was done. Mutates state, target, slice, at, refMm, routes, events, log.
   */
  act(cmd, lens) {
    if (cmd === 'pass') {
      const why = this.canPass(lens);
      if (why) return why;
      const no = this._anchor(lens);
      if (no) return no;
      this._range(lens);
      this.state = 'in'; this.target = 0; this.ml = 0; this.log.passes++;
      this._note('pass');
      return '';
    }
    if (this.state === 'out') return 'gone';
    if (cmd === 'out') {
      this.state = 'out'; this.target = 0; this.ml = 0; this.log.removals++;
      this._off(); this._note('out');
      return '';
    }
    const ml = fitMl(cmd);
    if (ml === this.target) return 'same';
    const up = ml > this.target;
    this.target = ml; this.state = ml > 0 ? 'up' : 'in';
    if (up) { this.log.inflations++; this.log.maxMl = Math.max(this.log.maxMl, ml); } else this.log.deflations++;
    this._note(up ? 'inflate' : 'deflate');
    return '';
  }

  /**
   * i: a cell; n: most steps; fwd: the way the lens points; site: the cell that bleeds, or -1. Returns the cell n steps on along the
   * airway, taking at each fork the child that best matches fwd, or with a site the child that leads to it when it lies within
   * aimCos of fwd; with a site it stops on it. Fills this.path with the centres of the cells passed, i's first, and this.dir with
   * the way the last step ran (fwd when there was none).
   */
  _walk(i, n, fwd, site = -1) {
    const { cells, links } = this.fluid.grid;
    const path = [cells[i].c.slice()]; let dir = null;
    for (; n > 0 && i !== site; n--) {
      let best = -1, at = -2, toSite = -1, siteAt = -2;
      for (const l of cells[i].links) {
        if (links[l].a !== i) continue;
        const b = links[l].b, c = cells[b].c, o = cells[i].c;
        const d = Math.sqrt((c[0] - o[0]) ** 2 + (c[1] - o[1]) ** 2 + (c[2] - o[2]) ** 2) || 1;
        const s = ((c[0] - o[0]) * fwd[0] + (c[1] - o[1]) * fwd[1] + (c[2] - o[2]) * fwd[2]) / d;
        if (s > at) { at = s; best = b; }
        if (site >= 0 && s > siteAt && (b === site || this.fluid._beyond(b).includes(site))) { siteAt = s; toSite = b; }
      }
      if (toSite >= 0 && siteAt >= v('aimCos')) best = toSite;
      if (best < 0) break;
      const o = cells[i].c, c = cells[best].c, d = Math.sqrt((c[0] - o[0]) ** 2 + (c[1] - o[1]) ** 2 + (c[2] - o[2]) ** 2) || 1;
      dir = [(c[0] - o[0]) / d, (c[1] - o[1]) / d, (c[2] - o[2]) / d];
      i = best; path.push(c.slice());
    }
    this.path = path; this.dir = dir || [fwd[0], fwd[1], fwd[2]];
    return i;
  }

  /**
   * Fix the balloon in the airway in front of the lens. Revisions 1 and 2: aheadMm along the branch best matching the lens. Revision 3:
   * on the way to the wound, level with it (its cell) or aheadMm along if that is nearer. force: as revisions 1 and 2 when the wound
   * is in the scope's cell or behind it, and no refusals (the catheter that the scope pushes on is put in front of the lens again).
   * Returns '' when it lies, or the reason code: 'place' (no airway there, or it would lie behind the lens) or 'level' (revision 3:
   * the wound is in the scope's cell or behind it, or the balloon would lie less than minAheadMm from the lens).
   */
  _anchor(lens, force = false) {
    const F = this.fluid, { cells } = F.grid, i = this.care.slice, rev3 = this.rev >= 3;
    if (i < 0) return 'place';
    const bleed = rev3 && this.care.site ? this.care.site.cell : -1;
    const here = bleed >= 0 && (i === bleed || F._beyond(bleed).includes(i)); // the wound is in the scope's cell, or the scope is past it
    if (here && !force) return 'level';
    const site = here ? -1 : bleed, n = Math.max(1, Math.round(v('aheadMm') / (cells[i].h || 4)));
    const b = this._walk(i, n, lens.fwd, site);
    if (rev3 && !force) {
      const c = cells[b].c, d = [c[0] - lens.pos[0], c[1] - lens.pos[1], c[2] - lens.pos[2]];
      const away = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), along = d[0] * lens.fwd[0] + d[1] * lens.fwd[1] + d[2] * lens.fwd[2];
      if (away < v('minAheadMm')) return bleed >= 0 ? 'level' : 'place';
      if (along < 0) return 'place';
    }
    this.slice = b; this.at = cells[b].c.slice(); this.refMm = 2 * cells[i].r;
    this.woundAhead = bleed >= 0 && (b === bleed || F._beyond(b).includes(bleed));
    // the segments that lie beyond it, and whether the bleeding one is among them
    const set = new Set(), own = this.slotOf(b);
    if (own) set.add(own);
    for (const j of F._beyond(b)) if (cells[j].store >= 0) { const s = this.slotOf(j); if (s) set.add(s); }
    this.routes = [...set];
    this._sortOut();
    return '';
  }

  _sortOut() {
    const slot = this.care.site ? this.care.site.slot : null;
    this.covers = slot !== null && this.routes.includes(slot) && (this.rev < 3 || this.woundAhead);
    this.blocks = this.routes.filter((s) => s !== slot);
  }

  _note(kind) {
    const S = this.care.site;
    this.events.push({ at: S ? Math.round(S.t * 10) / 10 : 0, kind, ml: this.target });
  }

  /** The plug comes out of the fluid and the channel is clear. */
  _off() {
    this.fluid.plugAt(-1);
    this.care.plug = 0; this.care.suckLeft = 1;
    this.seal = this.grip = this.stretch = this.hold = this.plug = 0; this.mm = 0;
    this.slice = -1; this.at = null; this.covers = false; this.blocks = []; this.routes = []; this.woundAhead = false;
  }

  /** The catheter comes back with the scope, or is shoved on by it: it is out of place, empty, and at the lens again. */
  _lose(kind, lens) {
    this.log[kind === 'dragged' ? 'dragged' : 'pushed']++;
    this._note(kind);
    this.ml = 0; this.target = 0; this.state = 'in';
    if (this._anchor(lens, true)) { this.state = 'out'; this._off(); } else this._range(lens);
  }

  /** Sets behindMm (straight line from the lens to the balloon) and aheadAxisMm (how far ahead of the lens it lies along the way the lens points). */
  _range(lens) {
    const d = [this.at[0] - lens.pos[0], this.at[1] - lens.pos[1], this.at[2] - lens.pos[2]];
    this.behindMm = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
    this.aheadAxisMm = d[0] * lens.fwd[0] + d[1] * lens.fwd[1] + d[2] * lens.fwd[2];
  }

  /** One tick. dt: s. lens: as for act. Reads the care's slice; mutates the eased volume, the numbers above, the fluid's plug, care.plug and care.suckLeft. */
  update(dt, lens) {
    const care = this.care;
    if (this.state === 'out') return;
    if (this.at && lens) {
      this._range(lens);
      if (this.behindMm > v('reachMm')) this._lose('dragged', lens);
      else if (this.aheadAxisMm < -v('pastMm')) this._lose('pushed', lens);
    }
    if (this.state === 'out') return;
    const tau = this.target > this.ml ? v('riseS') : v('fallS');
    this.ml += (this.target - this.ml) * (1 - dexp(-dt / tau));
    if (Math.abs(this.target - this.ml) < 1e-4) this.ml = this.target;
    this.mm = v('fullMm') * cbrt01(this.ml / v('maxMl'));
    const rho = this.refMm > 0 ? this.mm / this.refMm : 0;
    this.seal = smoothstep(v('sealFrom'), v('sealTo'), rho);
    this.grip = smoothstep(v('gripFrom'), v('gripTo'), rho);
    this.stretch = smoothstep(v('stretchFrom'), v('stretchTo'), rho);
    this.hold = this.seal * this.grip;
    this._sortOut();
    this.plug = this.covers ? this.hold : 0;
    this.fluid.plugAt(this.hold > 0.01 ? this.slice : -1, 1 - this.hold);
    care.plug = this.plug; care.suckLeft = this.left;
    if (this.hold >= 0.5) for (const s of this.blocks) this.everBlocked.add(s);
    if (this.ml > 0.02) this.log.heldS += dt;
    if (this.plug >= 0.9) this.log.sealedS += dt;
    if (this.stretch >= 0.5) this.log.overS += dt;
  }

  /** For the HUD and the marker: what it is now. Pure. */
  readout() {
    return {
      state: this.state, ml: this.ml, target: this.target, mm: this.mm, at: this.at, seal: this.seal, grip: this.grip, stretch: this.stretch,
      hold: this.hold, covers: this.covers, blocks: this.blocks, behindMm: this.behindMm, reachMm: v('reachMm'), refMm: this.refMm,
      left: this.left, shut: this.rev >= 2 && this.state !== 'out', path: this.path, dir: this.dir, rev: this.rev,
    };
  }

  /** For the results: what was done with it, in s after the bleeding began where a time is given. Pure. */
  summary() {
    const r1 = (x) => Math.round(x * 10) / 10, L = this.log;
    return {
      passes: L.passes, inflations: L.inflations, deflations: L.deflations, removals: L.removals, dragged: L.dragged, pushed: L.pushed,
      maxMl: L.maxMl, heldS: r1(L.heldS), sealedS: r1(L.sealedS), overS: r1(L.overS), covers: this.covers, blocks: this.blocks.slice(), blocked: [...this.everBlocked].sort(), in: this.state !== 'out',
      events: this.events.map((e) => ({ ...e })),
    };
  }
}
