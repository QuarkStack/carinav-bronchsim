// Run scoring for the segment-reach drill: raw published metrics (Cold 2020: diagnostic completeness,
// structured progress, intersegmental time; Ost 2001: procedure time, segments seen, red-out time, wall
// contacts) plus this sim's own centring and stability measures. No composite score and no pass mark.
// Pure: reads the rod, the airway and the distance field each tick; no rendering, no DOM.

import { SLOTS, RIGHT_SLOTS } from '../anatomy/tree.js';
import { dcos, dacos, hyp3 } from '../dmath.js';

const DEG = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => hyp3(a[0], a[1], a[2]);
const sideOf = (slot) => (RIGHT_SLOTS.includes(slot) ? 'R' : 'L');

const step = (slot) => (slot === 'RB10' ? 'LB1+2' : slot === 'LB10' ? 'RB1' : SLOTS[SLOTS.indexOf(slot) + 1]);

/**
 * The slot after `slot` in the 18-slot order, crossing to the other lung after RB10 or LB10, skipping any slot this
 * airway does not have (available: the slots with a bronchus; all 18 unless a variant removes one).
 */
export function nextSlot(slot, available = SLOTS) {
  let s = slot;
  for (let k = 0; k < SLOTS.length; k++) {
    s = step(s);
    if (available.includes(s)) return s;
  }
  return null;
}

/** Structured progress (Cold 2020, made exact): pure function of the order of first entries. */
export function structuredProgress(firstEntryOrder, available = SLOTS) {
  let pts = 0, prev = null;
  const credited = new Set();
  const firstRight = SLOTS.slice(0, 10).find((x) => available.includes(x));
  const firstLeft = SLOTS.slice(10).find((x) => available.includes(x));
  for (const s of firstEntryOrder) {
    if (prev === null) {
      if (s === firstRight || s === firstLeft) { pts++; credited.add('carina>' + s); }
    } else if (nextSlot(prev, available) === s && !credited.has(prev + '>' + s)) {
      pts++; credited.add(prev + '>' + s);
    }
    prev = s;
  }
  return Math.min(pts, available.length);
}

/**
 * Standard order (milestone 3 part 2b): an inspection goes one lung at a time and, in each, the upper lobe (or the
 * left upper division), the middle lobe (or the lingula), the superior segment, then the basal segments, as in
 * steps 7 and 8 of the published checklist (Colt, Bronchoscopy International, 2010). Either lung may go first
 * (Cold 2020), but in the naming drill the trainee says which; within a group any order counts. A pure function of
 * the order of first entries: a segment never entered is not an order fault (completeness covers it).
 */
export const ORDER_GROUPS = {
  R: [['RB1', 'RB2', 'RB3'], ['RB4', 'RB5'], ['RB6'], ['RB7', 'RB8', 'RB9', 'RB10']],
  L: [['LB1+2', 'LB3'], ['LB4', 'LB5'], ['LB6'], ['LB7+8', 'LB9', 'LB10']],
};
export const ORDER_GROUP_NAMES = {
  R: ['right upper lobe', 'middle lobe', 'superior segment (RB6)', 'right basal segments'],
  L: ['left upper division', 'lingula', 'superior segment (LB6)', 'left basal segments'],
};
const lungOf = (s) => (s[0] === 'R' ? 'R' : 'L');
const lungName = (x) => (x === 'R' ? 'right' : 'left');

/** { standard: true | false | null (nothing entered), firstSide, issues: [plain-language faults, in order] }. */
export function standardOrder(order, sideFirst = null) {
  const issues = [];
  if (!order || !order.length) return { standard: null, firstSide: null, issues };
  const first = lungOf(order[0]);
  if (sideFirst && first !== sideFirst) issues.push(`started in the ${lungName(first)} lung, not the ${lungName(sideFirst)} as planned`);
  let lung = first, switched = false, maxG = -1;
  for (const s of order) {
    const sd = lungOf(s), g = ORDER_GROUPS[sd].findIndex((grp) => grp.includes(s));
    if (g < 0) continue;
    if (sd !== lung) {
      if (switched) issues.push(`went back to the ${lungName(sd)} lung for ${s}`);
      switched = true; lung = sd; maxG = -1;
    }
    if (g < maxG) issues.push(`${s} after the ${ORDER_GROUP_NAMES[sd][maxG]}`);
    if (g > maxG) maxG = g;
  }
  return { standard: issues.length === 0, firstSide: first, issues };
}

/** Every mouth of a slot: one, or several where a variant splits its segment bronchus. */
export function slotMouths(airway, s) {
  if (airway.slotTops) return airway.slotTops[s] || [];
  return airway.orifices[s] ? [airway.orifices[s]] : [];
}

const HAND_S = 0.5; // s after the hand stops, a touch is still its own (see _driven)

export class ReachScorer {
  constructor(airway, sdf, scoring, preset, opts = {}) {
    this.airway = airway; this.sdf = sdf; this.cfg = scoring;
    const v = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);
    this.scopeR = v(preset.distal_od_mm) / 2;
    this.dof = v(preset.depth_of_field_mm) || [3, 100];
    this.halfFov = (v(preset.fov_deg) || 120) / 2 * DEG;
    this.enterMm = scoring.entered?.beyond_orifice_plane_mm ?? 1.0;
    this.enterDwell = scoring.entered?.min_dwell_s ?? 0.3;
    this.exitMm = scoring.entered?.exit_hysteresis_mm ?? 1.0;
    this.seenDeg = scoring.seen?.max_off_axis_deg ?? 15;
    this.seenDwell = scoring.seen?.min_dwell_s ?? 0.5;
    this.seenMaxMm = scoring.seen?.max_distance_mm ?? 30;
    this.redMm = scoring.red_out?.counted_within_mm ?? 1.0;
    // contact counts the wall ahead of the tip only (frontal force), so lying wedged in a bronchus narrower than
    // the scope plus 0.5 mm is not a contact; excess counts any distal force above the wedge range, or the hard limit
    this.tipForceN = opts.tipForceN ?? scoring.tip_contact?.frontal_force_N ?? 0.02;
    this.excessN = opts.excessForceN ?? scoring.excess_force?.force_N ?? 0.5;
    // frontal tip force in the range reported for mucosal trauma (about 0.8 N; perforation 0.9 to 1.1 N with
    // bougies of a scope's diameter): time above it and the peak
    this.traumaN = scoring.trauma_force?.frontal_N ?? 0.8;
    this.mergeS = (scoring.tip_contact?.merge_ms ?? 250) / 1000;
    this.carinaMm = scoring.carina_contact?.within_mm_of_carina ?? 2.0;
    this.centringGood = scoring.centring?.good_below ?? 0.5;
    this.holdS = scoring.hold?.min_still_s ?? 1.0;
    this.softRoll = (opts.softRollDeg ?? 90) * DEG;
    this.reset();
  }

  reset() {
    this.t = 0;
    this.started = false; this.startT = null; this.endT = null;
    this.slots = Object.fromEntries(SLOTS.map((s) => [s, { entered: false, firstEntry: null, dwell: 0, inside: false, seen: false, seenDwell: 0 }]));
    this.available = SLOTS.filter((s) => slotMouths(this.airway, s).length);
    this.order = [];
    this.current = null;
    this.redOutTime = 0;
    this.contact = { count: 0, time: 0, lastT: -1e9, active: false };
    this.carina = { count: 0, lastT: -1e9 };
    this.excess = { count: 0, lastT: -1e9 };
    this.centring = { movingTime: 0, goodTime: 0, sum: 0, n: 0, angleSum: 0 };
    this.hold = { stillFor: 0, sumSq: 0, time: 0, lastIns: null };
    this.postureTime = 0;
    this.deepest = { depth: 0, branch: null };
    this._hand = null; // where the hand last had the scope, and when it moved it (see _driven)
    this.visited = new Set(); // branches the tip went 1 mm past the mouth of (and every airway on the way)
    this._visitBranch = null;
    this.frontal = { maxN: 0, overS: 0 };
    this.live = { slot: null, branch: null, centring: 0, wallMm: 0, lensMm: 0, red: 0, tipForce: 0, contact: false };
    this._lastFwd = null; this._lastTip = null;
  }

  start(t) { if (!this.started) { this.started = true; this.startT = t; } }
  finish(t) { if (this.started && this.endT === null) this.endT = t; }

  /**
   * One tick. rod: ScopeRod. lens: { pos, fwd } of the camera. lensMm: free distance ahead of the lens.
   */
  update(dt, rod, lens, lensMm) {
    this.t += dt;
    const tip = rod.tipPos();
    const loc = this.sdf.locate(tip);
    this.live.branch = loc ? loc.branch.id : null;
    this.live.lensMm = lensMm;
    // deepest airway: the tip 1 mm past a branch's mouth (branchings from the trachea; main bronchi are 1)
    if (this.started && this.endT === null && loc && loc.inside && loc.branch.depth > this.deepest.depth
      && loc.t * loc.branch.length >= loc.branch.orificeDepth + 1) this.deepest = { depth: loc.branch.depth, branch: loc.branch.id };
    this.live.tipForce = rod.tipForce;
    this.live.tipFrontal = rod.tipFrontal ?? 0;
    if (!this.started || this.endT !== null) return;

    if (loc && loc.inside && loc.branch.id !== this._visitBranch && loc.t * loc.branch.length >= loc.branch.orificeDepth + 1) {
      this._visitBranch = loc.branch.id;
      for (let b = loc.branch; b && !this.visited.has(b.id); b = this.airway.byId[b.parent]) this.visited.add(b.id);
    }
    const frontal = rod.tipFrontal ?? 0;
    if (frontal > this.frontal.maxN) this.frontal.maxN = frontal;
    if (frontal > this.traumaN) this.frontal.overS += dt;

    // entered: tip at least 1 mm beyond the plane of one of the slot's mouths, inside that bronchus, for 0.3 s
    let inSlot = null;
    for (const s of SLOTS) {
      const mouths = slotMouths(this.airway, s);
      if (!mouths.length) continue;
      const st = this.slots[s];
      const threshold = st.inside ? -this.exitMm : this.enterMm;
      // the tube test helps where the tip sits near the mouth, but never while the tip is in another slot's bronchus
      // (LB4 and LB5 leave the lingula 28 degrees apart: without this, entering one could count both)
      const otherSlot = loc && loc.branch.slot && loc.branch.slot !== s;
      let isIn = false, depth = 0;
      for (const o of mouths) {
        const d = dot(sub(tip, o.point), o.normal);
        if (d < threshold) continue;
        const ownBranch = loc && (loc.branch.slotTop !== undefined ? loc.branch.slotTop === o.branch : loc.branch.slot === s);
        if (ownBranch) { isIn = true; depth = d; break; }
        if (otherSlot) continue;
        const axial = dot(sub(tip, o.start), o.normal);
        const radial = len(sub(sub(tip, o.start), o.normal.map((x) => x * axial)));
        if (axial <= o.length + 2 && radial <= o.radius + 1.0) { isIn = true; depth = d; break; }
      }
      // how far the tip is past the slot's mouth (mm) while it is in that bronchus, else 0 (target drill wrong turns)
      st.depth = isIn ? Math.max(0, depth) : 0;
      if (isIn && !st.inside) {
        st.dwell += dt;
        if (st.dwell >= this.enterDwell) {
          st.inside = true;
          if (!st.entered) { st.entered = true; st.firstEntry = this.t - st.dwell; this.order.push(s); }
        }
      } else if (!isIn) {
        st.dwell = 0;
        st.inside = false;
      }
      if (st.inside) inSlot = s;
    }
    this.current = inSlot;
    this.live.slot = inSlot;

    // seen: a mouth of the slot within 15 degrees of the view axis, in focus and within 30 mm, not hidden, for 0.5 s
    for (const s of SLOTS) {
      const st = this.slots[s];
      if (st.seen) continue;
      const mouths = slotMouths(this.airway, s);
      if (!mouths.length) continue;
      let ok = false;
      for (const o of mouths) {
        const v = sub(o.point, lens.pos);
        const dist = len(v);
        ok = dist >= this.dof[0] && dist <= Math.min(this.dof[1], this.seenMaxMm);
        if (ok) ok = dot(v, lens.fwd) / dist >= dcos(this.seenDeg * DEG);
        if (ok) ok = this.sdf.raycast(lens.pos, v.map((x) => x / dist), dist) >= dist - 1.0;
        if (ok) break;
      }
      st.seenDwell = ok ? st.seenDwell + dt : 0;
      if (st.seenDwell >= this.seenDwell) st.seen = true;
    }

    // red-out time
    if (lensMm <= this.redMm) this.redOutTime += dt;

    // tip contact events (merged within 250 ms), carina contacts and excess force
    const touching = (rod.tipFrontal ?? rod.tipForce) > this.tipForceN;
    this.live.contact = touching;
    const driven = this._driven(rod);
    if (touching) {
      this.contact.time += dt;
      this._count(this.contact, driven);
      if (this._nearCarina(tip)) this._count(this.carina, driven);
    }
    if (rod.tipForce > this.excessN || rod.tipHardThisTick > 0) this._count(this.excess, driven);

    // centring: offset from the local lumen centre over the room available; angle to the centreline (not in the
    // mouth, pharynx or larynx of a mouth start, which have no bronchus to centre in)
    if (loc && !this.upperRegion) {
      const b = loc.branch, i = loc.index, o3 = i * 3, sdf = this.sdf;
      const t = loc.t;
      const axisPt = [sdf.a[o3] + sdf.ba[o3] * t, sdf.a[o3 + 1] + sdf.ba[o3 + 1] * t, sdf.a[o3 + 2] + sdf.ba[o3 + 2] * t];
      const rLumen = b.r0 + (b.r1 - b.r0) * t;
      const room = rLumen - this.scopeR;
      const off = len(sub(tip, axisPt));
      const c = room > 0.05 ? Math.min(1, off / room) : 1;
      this.live.centring = c;
      const speed = this._lastTip ? len(sub(tip, this._lastTip)) / dt : 0;
      if (speed > 1) {
        this.centring.movingTime += dt;
        if (c < this.centringGood) this.centring.goodTime += dt;
        this.centring.sum += c; this.centring.n++;
        this.centring.angleSum += dacos(Math.min(1, Math.abs(dot(lens.fwd, b.dir))));
      }
    }
    this._lastTip = tip;

    // stability: RMS angular velocity of the view while the insertion is still for more than 1 s
    if (this._lastFwd) {
      const w = dacos(Math.min(1, dot(lens.fwd, this._lastFwd))) / dt;
      const still = this.hold.lastIns !== null && Math.abs(rod.insertion - this.hold.lastIns) < 1e-6;
      this.hold.stillFor = still ? this.hold.stillFor + dt : 0;
      if (this.hold.stillFor > this.holdS) { this.hold.sumSq += w * w * dt; this.hold.time += dt; }
    }
    this._lastFwd = lens.fwd.slice();
    this.hold.lastIns = rod.insertion;

    if (Math.abs(rod.roll) > this.softRoll) this.postureTime += dt;
  }

  /** Whether the hand has moved the scope just now. In lungs that lie still nothing else can bring it to a wall, so always. */
  _driven(rod) {
    if (!rod.heave) return true;
    const L = this._hand;
    if (!L || L.ins !== rod.insertion || L.roll !== rod.roll || L.lever !== rod.leverAngle) this._hand = { ins: rod.insertion, roll: rod.roll, lever: rod.leverAngle, t: this.t };
    return this.t - this._hand.t <= HAND_S;
  }

  /**
   * One more event, unless the last one is hardly over. One that begins with the scope held still was brought by the patient's
   * breath or heartbeat and is not counted, until the hand moves the scope while it lasts.
   */
  _count(e, driven) {
    if (this.t - e.lastT > this.mergeS) { if (!driven) return; e.count++; }
    e.lastT = this.t;
  }

  _nearCarina(p) {
    for (const c of this.airway.carinae) {
      const ia = this.sdf.index[c.a], ib = this.sdf.index[c.b];
      if (ia == null || ib == null) continue;
      const fa = this.sdf.capsule(ia, p), fb = this.sdf.capsule(ib, p);
      // the ridge is where the two sister lumens meet: equal distance to both walls, close to both
      if (Math.abs(fa - fb) < this.carinaMm && fa < this.scopeR + this.carinaMm && fb < this.scopeR + this.carinaMm) return true;
    }
    return false;
  }

  summary() {
    const entered = SLOTS.filter((s) => this.slots[s].entered);
    const seen = SLOTS.filter((s) => this.slots[s].seen || this.slots[s].entered);
    const firsts = this.order.map((s) => this.slots[s].firstEntry);
    const gaps = firsts.slice(1).map((t, i) => t - firsts[i]);
    const end = this.endT ?? this.t;
    return {
      completeness: entered.length,
      available: this.available.length,
      missing: SLOTS.filter((s) => !this.available.includes(s)),
      entered, order: this.order.slice(),
      structuredProgress: structuredProgress(this.order, this.available),
      intersegmentalS: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null,
      procedureS: this.started ? end - this.startT : 0,
      seen: seen.length, seenSlots: seen,
      redOutS: this.redOutTime,
      tipContacts: this.contact.count, tipContactS: this.contact.time,
      carinaContacts: this.carina.count,
      excessForce: this.excess.count,
      frontalMaxN: this.frontal.maxN, frontalOverS: this.frontal.overS, traumaN: this.traumaN,
      centringGoodPct: this.centring.movingTime > 0 ? (100 * this.centring.goodTime) / this.centring.movingTime : null,
      centringMean: this.centring.n ? this.centring.sum / this.centring.n : null,
      axisAngleDeg: this.centring.n ? this.centring.angleSum / this.centring.n / DEG : null,
      stabilityDegS: this.hold.time > 0 ? Math.sqrt(this.hold.sumSq / this.hold.time) / DEG : null,
      postureS: this.postureTime,
      deepestGeneration: this.deepest.depth, deepestBranch: this.deepest.branch,
    };
  }
}

export { sideOf };
