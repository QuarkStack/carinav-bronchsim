// Name as you go (M3 part 2a): from the main carina the trainee works down the tree and names each opening as it
// comes into view. Aim the centre of the view at an opening (its mark within NAME_AIM.maxDeg of the axis,
// NAME_AIM.maxMm away, not hidden behind a spur) and press Name; the choices are the openings that leave the same carina, so the
// question is always "which of these is it", as at a real carina. The first answer for each opening is the one
// that counts. Pure: no DOM; the page shows the choices, and replays carry the answers as events.
//
// Scoring follows the steps of a published step-by-step inspection checklist (Colt, Bronchoscopy International,
// 2010; 10 steps, every step needed to pass, a partly done step does not count). Steps 1 to 3 (nose, larynx, the
// way down the trachea) happen before the sim's start pose, so it scores steps 4 to 10 in its own words: the main
// carina with the scope in neutral, both main bronchi, the lobar bronchi, then each lung's upper and middle
// openings and its basal segments, the side the trainee chose first going first.

import { dacos, dcos, hyp3 } from '../dmath.js';

const DEG = Math.PI / 180;

/** Branch levels that can be named (subsegments are left out: the checklist stops at segments). */
export const NAME_LEVELS = new Set(['main', 'lobar', 'intermediate', 'trunk', 'segmental']);

/**
 * Whether an opening gets a mark and a place on the choices card: a branch at a nameable level, or the top of a
 * segment slot whatever its level. Where a variant has no single segment bronchus (the upper division trifurcating
 * into LB1+2a+b, LB1+2c and LB3, a defective RB1 as BX1a and BX1b, LB3a and LB3b+c), the subsegments that stand
 * in for it are the slot's openings and are named by their own codes (missing until v0.7.3, feedback 21/12/2026).
 */
export function isNameable(b) {
  return !!b && (NAME_LEVELS.has(b.level) || (!!b.slot && b.slotTop === b.id));
}

/**
 * Aim rule: the opening's mark within maxDeg of the view axis, between minMm and maxMm from the lens. maxMm was 40;
 * doubled 19/12/2026 (feedback: the right distance was hard to find), then set to 50 on 20/12/2026 (asked for; a
 * debug slider sets it, 20 to 100).
 * maxDeg was 15; 40 since 20/12/2026 (feedback: RB1 and LB1+2 could not be centred: with the lever at its 210 degree
 * stop the tip still enters RB1 about 30 degrees off its axis, so its mouth sits near the edge of the view),
 * with every opening inside it shown and the most centred one the default; 50 since the same evening (asked for).
 * maxMarks: at most this many openings (the most centred first) get a ring at once (asked for 20/12/2026). pastMm: the tip may have gone this far
 * into the bronchus past its mark and still name it (the aim then goes to a point on the arrow just ahead).
 */
export const NAME_AIM = { maxDeg: 50, minMm: 2, maxMm: 50, maxGen: 2, pastMm: 3, maxMarks: 4 };

/** The aim rule with the saved marker settings (settings.markers: maxMm, maxDeg, pastMm, maxMarks) over NAME_AIM. */
export function aimSettings(m) {
  if (!m) return NAME_AIM;
  const pick = (k) => (Number.isFinite(Number(m[k])) ? Number(m[k]) : NAME_AIM[k]);
  return { ...NAME_AIM, maxMm: pick('maxMm'), maxDeg: pick('maxDeg'), pastMm: pick('pastMm'), maxMarks: pick('maxMarks') };
}

/**
 * maxGen: only openings at most this many generations below the airway the lens is in (its sisters count too, for
 * a lens still in their shared mouth). With the longer reach this stops a deep opening far down a straight run of
 * airways (RB9+10 seen from the right main bronchus, down the intermedius) from being named without going there.
 */
function withinGen(airway, b, here, maxGen) {
  if (b === here) return true;
  // counted from the parent of the lens's airway: its sisters are one step, its children two, and so on
  const ref = here.parent ? airway.byId[here.parent] : here, steps = here.parent ? maxGen + 1 : maxGen;
  let x = b;
  for (let k = 0; k <= steps && x; k++) {
    if (x === ref) return true;
    x = x.parent ? airway.byId[x.parent] : null;
  }
  return false;
}

/** A side branch (more than this many degrees off its parent) has its mouth where its axis leaves the parent's wall. */
const SIDE_BRANCH_DEG = 35;

/** The handle counts as neutral at the main carina within this many degrees of its centre. */
export const NEUTRAL_DEG = 30;

export const DRILLS = ['segment-reach', 'name-as-you-go', 'target', 'lavage', 'bleed'];

const SHORT_NAMES = {
  RMB: 'Right main bronchus', LMB: 'Left main bronchus', RUL: 'Right upper lobe', BI: 'Bronchus intermedius',
  RML: 'Middle lobe', RLL: 'Right lower lobe', 'RLL-BT': 'Right basal trunk', 'RB8-10': 'Basal trunk beyond RB7',
  LUL: 'Left upper lobe', 'LUL-UD': 'Upper division', LING: 'Lingula', LLL: 'Left lower lobe', 'LLL-BT': 'Left basal trunk',
};

/** The name shown for a branch: segments by their code, larger airways by name. */
export function shortName(b) {
  if (!b) return '?';
  if (SHORT_NAMES[b.id]) return SHORT_NAMES[b.id];
  if (b.level === 'segmental' || (b.slot && b.slotTop === b.id)) return b.id;
  return String(b.name || b.id).replace(/\s*\(.*\)\s*$/, '');
}

/**
 * Where an opening's mark sits: the centre of the branch's own lumen at its mouth, facing down the branch. The
 * table's orifice point (half a radius past the branch point) lies on the parent's axis for a side branch, out in
 * the parent's lumen, which is where the first ring was drawn (feedback 19/12/2026); the mark goes to where the
 * lumen has parted from its sisters (the spur) and, for a side branch, where the axis leaves the parent's wall,
 * at most 0.6 of the branch's length in. Returns { centre, dir, radius (lumen radius there, mm), depth, beyond
 * (mm of the branch left past the mark) }.
 */
export function openingMark(airway, b) {
  if (!b || !b.start || !b.dir) return null;
  let depth = b.spurDepth ?? b.orificeDepth ?? 0;
  const p = b.parent ? airway.byId[b.parent] : null;
  if (p && p.dir && p.start) {
    const c = b.dir[0] * p.dir[0] + b.dir[1] * p.dir[1] + b.dir[2] * p.dir[2];
    const sin = Math.sqrt(Math.max(0, 1 - c * c));
    if (sin > Math.sin(SIDE_BRANCH_DEG * DEG)) {
      const along = (b.start[0] - p.start[0]) * p.dir[0] + (b.start[1] - p.start[1]) * p.dir[1] + (b.start[2] - p.start[2]) * p.dir[2];
      const t = Math.min(1, Math.max(0, along / (p.length || 1)));
      depth = Math.max(depth, (p.r0 + (p.r1 - p.r0) * t) / sin);
    }
  }
  depth = Math.min(depth, 0.6 * b.length);
  const t = b.length > 0 ? depth / b.length : 0;
  return {
    centre: [b.start[0] + b.dir[0] * depth, b.start[1] + b.dir[1] * depth, b.start[2] + b.dir[2] * depth],
    dir: b.dir.slice(), radius: b.r0 + (b.r1 - b.r0) * t, depth, beyond: b.length - depth,
  };
}

/**
 * Every opening the view is aimed at, most centred first: the nameable branches whose mark (openingMark) lies
 * within NAME_AIM of the view axis, that the tip has not gone more than pastMm beyond, not hidden behind a wall (a
 * hit within the lumen radius of the aim point is the mouth's own rim), and no more than maxGen generations below
 * the airway the lens is in. Once the tip nears or passes a mark, the aim point moves along the branch's axis to
 * stay 2.5 mm ahead of the lens. lens: { pos, fwd }. Returns [{ branch, angleDeg, distMm }].
 */
export function aimCandidates(airway, sdf, lens, aim = NAME_AIM) {
  const cosMax = dcos(aim.maxDeg * DEG);
  const loc = aim.maxGen != null && sdf.locate ? sdf.locate(lens.pos) : null;
  const here = loc && loc.branch;
  const past = aim.pastMm ?? 0;
  const out = [];
  for (const b of airway.branches) {
    if (!b.parent || !isNameable(b)) continue;
    if (here && !withinGen(airway, b, here, aim.maxGen)) continue;
    const m = openingMark(airway, b);
    if (!m) continue;
    // how far the lens is past the mark along the branch (negative: still before it)
    const s = (lens.pos[0] - m.centre[0]) * b.dir[0] + (lens.pos[1] - m.centre[1]) * b.dir[1] + (lens.pos[2] - m.centre[2]) * b.dir[2];
    if (s > past) continue;
    const shift = Math.min(Math.max(0, s + 2.5), Math.max(0, m.beyond - 0.5));
    const p = [m.centre[0] + b.dir[0] * shift, m.centre[1] + b.dir[1] * shift, m.centre[2] + b.dir[2] * shift];
    const v = [p[0] - lens.pos[0], p[1] - lens.pos[1], p[2] - lens.pos[2]];
    const dist = hyp3(v[0], v[1], v[2]);
    if (dist < aim.minMm || dist > aim.maxMm) continue;
    const c = (v[0] * lens.fwd[0] + v[1] * lens.fwd[1] + v[2] * lens.fwd[2]) / dist;
    if (c < cosMax) continue;
    if (v[0] * b.dir[0] + v[1] * b.dir[1] + v[2] * b.dir[2] <= 0) continue; // the point is behind the lens's way in
    const d = [v[0] / dist, v[1] / dist, v[2] / dist];
    if (sdf.raycast(lens.pos, d, dist) < dist - Math.max(1.5, m.radius + 1)) continue;
    out.push({ branch: b.id, angleDeg: dacos(Math.min(1, c)) / DEG, distMm: dist });
  }
  out.sort((a, b) => a.angleDeg - b.angleDeg || a.distMm - b.distMm);
  return aim.maxMarks > 0 ? out.slice(0, Math.round(aim.maxMarks)) : out;
}

/**
 * The upper airway landmarks (landmarks.js) the view is aimed at: the same rule as for the openings, for marks that lie
 * on a surface, so the surface has to face the lens. Returns the same shape, most centred first.
 */
export function landmarkCandidates(marks, sdf, lens, aim = NAME_AIM) {
  const cosMax = dcos(aim.maxDeg * DEG), out = [];
  for (const m of marks || []) {
    const v = [m.centre[0] - lens.pos[0], m.centre[1] - lens.pos[1], m.centre[2] - lens.pos[2]], dist = hyp3(v[0], v[1], v[2]);
    if (dist < 1.3 * m.radius || dist > aim.maxMm) continue; // nearer than that its ring goes round the whole view
    const c = (v[0] * lens.fwd[0] + v[1] * lens.fwd[1] + v[2] * lens.fwd[2]) / dist;
    if (c < cosMax || (v[0] * m.normal[0] + v[1] * m.normal[1] + v[2] * m.normal[2]) / dist > -0.15) continue;
    if (sdf.raycast(lens.pos, [v[0] / dist, v[1] / dist, v[2] / dist], dist) < dist - 1.5) continue;
    out.push({ branch: m.id, angleDeg: dacos(Math.min(1, c)) / DEG, distMm: dist });
  }
  return out.sort((a, b) => a.angleDeg - b.angleDeg || a.distMm - b.distMm);
}

/** How the landmarks were named: the first answer for each counts. A landmark never named is only listed. */
export function scoreLandmarks(marks, namings) {
  const name = (id) => (marks.find((m) => m.id === id) || {}).name || '?';
  const list = marks.map((m) => {
    const e = (namings || []).find((x) => x.branch === m.id);
    return { id: m.id, label: m.name, status: !e ? 'not named' : e.chosen === m.id ? 'right' : 'wrong', ...(e && e.chosen !== m.id ? { given: name(e.chosen) } : {}) };
  });
  return { of: list.length, named: list.filter((x) => x.status !== 'not named').length, right: list.filter((x) => x.status === 'right').length, list };
}

/**
 * Openings already named on this run go to the end, each group keeping its order (feedback 21/12/2026): Name asks
 * about an unnamed one first, and left and right reach the named ones last. named: a Set of branch ids.
 */
export function namedLast(cands, named) {
  if (!named || !named.size) return cands;
  return [...cands.filter((c) => !named.has(c.branch)), ...cands.filter((c) => named.has(c.branch))];
}

/** The opening the view is aimed at (the most centred of aimCandidates), or null. */
export function aimedOpening(airway, sdf, lens, aim = NAME_AIM) {
  return aimCandidates(airway, sdf, lens, aim)[0] || null;
}

/** The choices for an opening: every nameable opening that leaves the same carina, in the table's order. */
export function nameOptions(airway, branchId) {
  const b = airway.byId[branchId];
  const parent = b && airway.byId[b.parent];
  if (!parent) return [];
  const kids = parent.children.map((id) => airway.byId[id]).filter(Boolean);
  let named = kids.filter((c) => isNameable(c));
  // a displaced segment bronchus leaving a subsegmental carina (BX1a off RB2, BX7 off RB10) would be the only choice:
  // its sisters there join the card by their own codes, so the card never gives the answer away
  if (named.length < 2) named = kids;
  return named.map((c) => ({ id: c.id, label: c.level === 'subsegmental' ? c.id : shortName(c) }));
}

const UPPER = {
  R: { title: 'Right upper lobe segments, middle lobe, RB6 and the way into the basal segments', items: [['slot', 'RB1'], ['slot', 'RB2'], ['slot', 'RB3'], ['name', 'RML'], ['slot', 'RB6'], ['name', 'RLL-BT']] },
  L: { title: 'Left upper lobe segments, lingula, LB6 and the way into the basal segments', items: [['slot', 'LB1+2'], ['slot', 'LB3'], ['name', 'LING'], ['slot', 'LB6'], ['name', 'LLL-BT']] },
};
const BASAL = {
  R: { title: 'Right basal segments', items: [['slot', 'RB7'], ['slot', 'RB8'], ['slot', 'RB9'], ['slot', 'RB10']] },
  L: { title: 'Left basal segments', items: [['slot', 'LB7+8'], ['slot', 'LB9'], ['slot', 'LB10']] },
};
const LOBAR = { R: [['name', 'RUL'], ['name', 'BI'], ['name', 'RLL']], L: [['name', 'LUL'], ['name', 'LLL']] };

/** Steps 4 to 10 for the side the trainee goes to first ('R' or 'L'): [{ n, title, items: [[kind, key]] }]. */
export function checklistSteps(sideFirst = 'R') {
  const a = sideFirst === 'L' ? 'L' : 'R', b = a === 'R' ? 'L' : 'R';
  return [
    { n: 4, title: `Main carina: name the right and left main bronchi with the handle in neutral (within ${NEUTRAL_DEG}°)`, items: [['neutral', 'RMB'], ['neutral', 'LMB']] },
    { n: 5, title: 'Pass into both main bronchi', items: [['enter', 'RMB'], ['enter', 'LMB']] },
    { n: 6, title: 'Name the lobar bronchi', items: [...LOBAR[a], ...LOBAR[b]] },
    { n: 7, ...UPPER[a] }, { n: 8, ...BASAL[a] }, { n: 9, ...UPPER[b] }, { n: 10, ...BASAL[b] },
  ];
}

/**
 * Score a run. namings: [{ tick, branch, chosen, rollDeg }] in order; visited: Set of branch ids the tip went 1 mm
 * past the mouth of. Each item passes when the first answer for its opening was right (a slot passes on any of its
 * mouths); a neutral item also needs the handle within NEUTRAL_DEG; an enter item, the tip in that bronchus.
 * Items for airways this anatomy does not have are left out. Returns { sideFirst, steps, passed, stepsPassed,
 * stepsAvailable, named, rightFirstTime, wrong }.
 */
export function scoreChecklist(airway, namings, visited, sideFirst = 'R') {
  const first = new Map();
  for (const e of namings || []) if (!first.has(e.branch)) first.set(e.branch, e);
  const has = (id) => !!airway.byId[id];
  const label = (id) => shortName(airway.byId[id]);
  const judge = (ids, neutral) => {
    const named = ids.map((id) => first.get(id)).filter(Boolean);
    const right = named.find((e) => e.chosen === e.branch && (!neutral || Math.abs(e.rollDeg) <= NEUTRAL_DEG));
    if (right) return { pass: true, status: 'right' };
    if (!named.length) return { pass: false, status: 'not named' };
    const e = named[0];
    if (e.chosen === e.branch) return { pass: false, status: 'handle not neutral', rollDeg: e.rollDeg };
    return { pass: false, status: 'wrong', given: label(e.chosen) };
  };
  const steps = checklistSteps(sideFirst).map((st) => {
    const items = [];
    for (const [kind, key] of st.items) {
      if (kind === 'slot') {
        const ids = (airway.slotTops ? airway.slotTops[key] || [] : []).map((o) => o.branch).filter(has);
        if (!ids.length) continue;
        items.push({ kind, key, label: key, ...judge(ids, false) });
      } else if (kind === 'enter') {
        if (!has(key)) continue;
        const ok = visited.has(key);
        items.push({ kind, key, label: label(key), pass: ok, status: ok ? 'entered' : 'not entered' });
      } else {
        if (!has(key)) continue;
        items.push({ kind, key, label: label(key), ...judge([key], kind === 'neutral') });
      }
    }
    return { n: st.n, title: st.title, items, available: items.length > 0, pass: items.length > 0 && items.every((i) => i.pass) };
  });
  const avail = steps.filter((s) => s.available);
  const answers = [...first.values()];
  return {
    sideFirst: sideFirst === 'L' ? 'L' : 'R',
    steps,
    stepsAvailable: avail.length,
    stepsPassed: avail.filter((s) => s.pass).length,
    passed: avail.length > 0 && avail.every((s) => s.pass),
    named: answers.length,
    rightFirstTime: answers.filter((e) => e.chosen === e.branch).length,
    wrong: answers.filter((e) => e.chosen !== e.branch).map((e) => ({ branch: e.branch, label: label(e.branch), given: label(e.chosen) })),
  };
}
