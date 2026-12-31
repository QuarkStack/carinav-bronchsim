// The results page: what a finished run (or replay) shows. Everything comes from the run's summary (drill-reach.js,
// scoring.js, naming.js, upper-steps.js, lens-care.js, patient.js); main.js opens the page.

import { SLOTS, RIGHT_SLOTS, LEFT_SLOTS } from '../anatomy/tree.js';
import { LOST_NAMES } from '../drills/drill-reach.js';
import { NEUTRAL_DEG } from '../drills/naming.js';
import { BLOODY } from '../scope/secretions.js';
import { CARE, DOSE_LIMIT } from '../scope/lens-care.js';
import { slotStatus } from '../render/results-map.js';
import { AIDS, fmtTime } from '../render/hud.js';
import { STEPS } from '../scope/rescue.js';
import { LINES, ENDS } from './bedside-card.js';
import { lavageSection } from './pots.js';
import { balSection, balLearning } from './bal-results.js';
import { bleedSection, bleedLearning } from './bleed-results.js';
import { $, el, lowerFirst } from './dom.js';

/**
 * Fill the results page from a run's summary s. o: { map: the results map, airway, path: the tip's trace, anatomy: the airway
 * in words, drops: the lens's water is drawn, replay: this was a replay, original: the summary kept in it, last: a run is kept }
 */
export function fillResults(s, o) {
  const box = $('summary-body');
  box.textContent = '';
  showWhere(s, o);
  const lost = s.lostStart, lostName = (id) => LOST_NAMES[id] || id || 'unknown';
  const bal = s.bal, bled = s.bleed, own = bal || bled, rows = [
    ...(lost ? [['Start', `Lost scope: in the ${lostName(lost.at)}${lost.at !== lost.branch ? ` (aimed for the ${lostName(lost.branch)})` : ''}`]] : []),
    ...(own ? [] : [['Segments entered (completeness, Cold 2020)', `${s.completeness} / ${s.available ?? 18}`],
    ['Structured progress (Cold 2020)', `${s.structuredProgress} / ${s.available ?? 18}`],
    ['Mean time between segments (Cold 2020)', s.intersegmentalS == null ? '-' : `${s.intersegmentalS.toFixed(1)} s`]]),
    ['Procedure time (Ost 2001)', fmtTime(s.procedureS)],
    ...(own ? [] : [['Segments seen (Ost 2001)', `${s.seen} / ${s.available ?? 18}`]]),
    ['Red-out time (Ost 2001)', `${s.redOutS.toFixed(1)} s`],
    ['Tip wall contacts (Ost 2001)', String(s.tipContacts)],
    ['Carina contacts', String(s.carinaContacts)],
    ['Excess force events', String(s.excessForce)],
    ['Peak frontal tip force', s.frontalMaxN == null ? '-' : `${s.frontalMaxN.toFixed(2)} N`],
    [`Time with the frontal tip force over ${s.traumaN ?? 0.8} N (the range reported for mucosal trauma)`, s.frontalOverS == null ? '-' : `${s.frontalOverS.toFixed(1)} s`],
    ...lensRows(s.lensCare, o.drops, s.patient, bled),
    ...patientRows(s.patient),
    ['Centred while moving (central half of the lumen)', s.centringGoodPct == null ? '-' : `${s.centringGoodPct.toFixed(0)}% of moving time`],
    ['Mean angle between view and bronchus', s.axisAngleDeg == null ? '-' : `${s.axisAngleDeg.toFixed(0)}°`],
    ['View steadiness while holding still', s.stabilityDegS == null ? '-' : `${s.stabilityDegS.toFixed(1)}°/s RMS`],
    ['Handle rolled beyond 90°', `${s.postureS.toFixed(1)} s`],
    ['Deepest airway reached (generation, main bronchi = 1)', s.deepestBranch ? `${s.deepestBranch} (${s.deepestGeneration})` : '-'],
    ['Anatomy', o.anatomy],
  ];
  const spasm = (s.patient && s.patient.spasm) || {}, O2 = (s.patient && s.patient.oxygen) || {}, ends = spasm.ends || O2.ends;
  // the reading at the end, so that it is plain which rule stopped the run (27/12/2026)
  const endsLine = ends && ENDS[ends] ? `${ENDS[ends]}${Number.isFinite(O2.end) ? ` The monitor read ${O2.end}% then.` : ''}` : null;
  const lavage = () => lavageSection(s.lensCare.lavage, (id) => (o.airway && o.airway.byId[id] ? lowerFirst(lostName(id)) : 'the throat'));
  $('sum-spasm').replaceChildren(...(endsLine ? [el('p', 'sum-ends', endsLine)] : []), ...(spasm.each && spasm.each.length ? [spasmSection(spasm.each)] : []),
    ...(bal ? [balSection(bal), ...(s.lensCare.lavage ? [lavage()] : []), balLearning(bal)] : []), ...(bled ? [bleedSection(bled), bleedLearning()] : [])); // (an emergency: before the rest)
  if (s.upper && !(s.checklist && s.checklist.fromMouth)) box.append(upperSection(s));
  if (s.checklist) box.append(checklistSection(s));
  if (s.targets) box.append(targetSection(s));
  if (!bal && s.lensCare && s.lensCare.lavage) box.append(lavage());
  const t = el('table', 'sum-table');
  for (const [k, val] of rows) { const tr = el('tr'); tr.append(el('th', null, k), el('td', null, val)); t.append(tr); }
  box.append(t);
  if (!own) box.append(el('p', 'sum-order', s.order.length ? `Order: ${s.order.join(' → ')}` : 'No segment entered.'));
  if (!own && s.standardOrder && s.standardOrder.standard !== null) {
    const so = s.standardOrder, first = so.firstSide === 'R' ? 'right' : 'left';
    box.append(el('p', `sum-order ${so.standard ? 'order-ok' : 'order-off'}`, so.standard
      ? `Standard order: yes. One lung at a time (${first} first), and in each the upper lobe, the middle lobe or lingula, the superior segment, then the basal segments.`
      : `Standard order: no. ${so.issues.slice(0, 4).join('; ')}${so.issues.length > 4 ? `; and ${so.issues.length - 4} more` : ''}. The usual sequence is one lung at a time, and in each the upper lobe, the middle lobe or lingula, the superior segment, then the basal segments (checklist steps 7 and 8).`));
  }
  const missing = SLOTS.filter((x) => !s.entered.includes(x) && !(s.missing || []).includes(x));
  if (!own && missing.length && missing.length < (s.available ?? 18)) box.append(el('p', 'sum-order', `Not entered: ${missing.join(', ')}`));
  box.append(el('p', 'sum-note', 'Raw measures only: no combined score and no pass mark. Contact and force thresholds are estimates until they are checked against real procedures.'));
  if (o.replay && o.original) {
    const was = o.original;
    const same = ['completeness', 'structuredProgress', 'tipContacts', 'excessForce'].every((k) => was[k] === s[k]) && Math.abs((was.procedureS || 0) - s.procedureS) < 1e-6
      && (!was.checklist || (s.checklist && was.checklist.stepsPassed === s.checklist.stepsPassed && was.checklist.rightFirstTime === s.checklist.rightFirstTime));
    box.append(el('p', same ? 'sum-ok' : 'sum-warn', same ? 'Replay matches the recorded run.' : 'Replay differs from the recorded run (made with different data or code).'));
  }
  $('summary-title').textContent = o.replay ? 'Replay finished' : s.drill === 'name-as-you-go' ? 'Name-as-you-go run finished' : bal ? 'Lavage finished' : bled ? 'Bleeding drill finished' : s.mode === 'training' ? 'Training run finished' : 'Run finished';
  $('sum-download').hidden = !!o.replay;
  $('sum-watch').hidden = !!o.replay || !o.last;
}

/** Results: each segment as a tile (entered with its place in the order, seen only, or missed), then the map. */
function showWhere(s, o) {
  const status = slotStatus(s, SLOTS);
  const tiles = $('sum-tiles');
  tiles.textContent = '';
  for (const [title, list] of [['Right', RIGHT_SLOTS], ['Left', LEFT_SLOTS]]) {
    const col = el('div', 'slot-col');
    col.append(el('h3', null, title));
    const grid = el('div', 'slot-grid');
    for (const slot of list) {
      const st = status[slot];
      const t = el('div', `slot res-${st}`, slot);
      const n = (s.order || []).indexOf(slot);
      if (n >= 0) t.append(el('span', 'slot-n', String(n + 1)));
      t.title = { entered: `${slot}: entered${n >= 0 ? `, ${n + 1} of ${s.order.length}` : ''}`, seen: `${slot}: seen, not entered`, missed: `${slot}: not entered`, absent: `${slot}: not in this airway` }[st];
      grid.append(t);
    }
    col.append(grid);
    tiles.append(col);
  }
  const training = s.mode === 'training';
  const own = s.bal || s.bleed; // (a case with a section of its own)
  tiles.hidden = $('sum-legend').hidden = !!own;
  $('sum-results-title').textContent = training && !own ? 'Results' : 'Where you went';
  $('sum-complete').textContent = s.bleed ? `The biopsies ${s.bleed.biopsyS === null ? 'were planned from' : 'came from'} ${s.bleed.slot}, the ${s.bleed.words}.` : s.bal ? `The lavage belonged in ${s.bal.segments.join(', ')}. ${s.bal.aliquots.length ? `Saline went into ${[...new Set(s.bal.aliquots.map((a) => a.slot || 'no segment'))].join(', ')}.` : 'None was given.'}` : s.completeS != null
    ? `All ${s.available ?? 18} segments entered and back in the trachea at ${fmtTime(s.completeS)}.`
    : `${s.completeness} of ${s.available ?? 18} segments entered${training ? '; the run was finished before all of them were entered and the tip was back in the trachea' : ''}.`;
  const aidBox = $('sum-aids');
  aidBox.textContent = '';
  aidBox.hidden = !training;
  if (training) {
    aidBox.append(el('h3', null, 'Training aids shown'));
    const use = s.aidUse || (o.original && o.original.aidUse);
    const ul = el('ul', 'sum-aid-list');
    for (const line of describeAidUse(use)) ul.append(el('li', null, line));
    aidBox.append(ul);
  }
  // the map is drawn once the card is on screen, so the canvas has its size
  requestAnimationFrame(() => { o.map.angle = 0; o.map.set(o.airway, o.path, status); });
}

/** Aid use for the results: one line per aid that was shown. */
function describeAidUse(use) {
  const names = Object.fromEntries(AIDS.map(([n, text]) => [n, text]));
  const lines = Object.entries(use || {}).map(([n, u]) => `${names[n] || n}: shown for ${fmtTime(u.s)}${u.on ? `, switched on ${u.on === 1 ? 'once' : `${u.on} times`}` : ''}`);
  return lines.length ? lines : ['None: every aid stayed hidden.'];
}

/** The results' rows on the lens and the suction (runs recorded before v0.10.0 have none). */
function lensRows(c, drops, patient, bled) {
  if (!c) return [];
  const by = [['wipe', 'on the wall'], ['flush', 'by flushing'], ['gauze', 'with gauze']].filter(([k]) => c.cleared[k]).map(([k, how]) => `${c.cleared[k]} ${how}`);
  const doses = (patient && patient.doses) || 0, lignoMl = c.lignocaineMl ?? doses * CARE.doseMl.value; // (not in the runs recorded before v0.17.0)
  const inMl = c.salineMl + lignoMl, of = [[c.salineMl, 'saline', c.flushes, 'flush', 'flushes'], [lignoMl, 'lignocaine', doses, 'dose', 'doses']].filter(([ml]) => ml > 0);
  return [
    ['Fluid instilled', inMl ? `${inMl.toFixed(1)} mL: ${of.map(([ml, what, n, one, more]) => {
      const saline = what === 'saline', parts = [[saline && c.aliquots, 'aliquot', 'aliquots'], [saline && c.treatments, 'treatment', 'treatments'], [n, one, more]].filter(([k]) => k);
      return `${what} ${ml.toFixed(1)} mL in ${parts.map(([k, a, b]) => `${k} ${k === 1 ? a : b}`).join(' and ')}`;
    }).join(', ')}` : 'None'],
    // (runs recorded before v0.11.0 have no account of where it went)
    // All that came up, saline or not, since a suction trap cannot tell them apart: it can be more than was instilled.
    ...((inMl || c.suckedMl) && c.suckedMl !== undefined ? [
      ['Total fluid returned by suction', `${c.suckedMl.toFixed(1)} mL${inMl ? ` (${Math.round((100 * c.suckedMl) / inMl)}% of the volume instilled)` : ''}`],
      ...(inMl ? [['Fluid balance', `${Math.abs(inMl - c.suckedMl).toFixed(1)} mL ${inMl >= c.suckedMl ? 'more instilled than returned' : 'more returned than instilled'}`]] : []),
    ] : []),
    ...(c.bleeding && !bled ? [['Bleeding from', `${LOST_NAMES[c.bleeding.slot] || c.bleeding.slot}: ${c.bleeding.lostMl.toFixed(0)} mL so far, ${c.bleeding.stopped ? 'stopped' : 'still oozing at the end'}`]] : []),
    ...(c.secretions ? [
      [`Segments with ${BLOODY.includes(c.secretions.kind) ? 'blood' : 'mucus'} cleared`, c.secretions.of ? `${c.secretions.cleared} of ${c.secretions.of}` : 'None held any'],
      ...(c.secretions.blocks ? [[`Channel blocked with ${BLOODY.includes(c.secretions.kind) ? 'clot' : 'mucus'}`, c.secretions.blocks === 1 ? 'Once' : `${c.secretions.blocks} times`]] : []),
    ] : []),
    ['Suction', c.suctionS ? `${c.suctionS.toFixed(1)} s, ${c.wallS ? `${c.wallS.toFixed(1)} s of it on the wall (longest ${c.longestWallS.toFixed(1)} s)` : 'none on the wall'}` : 'None'],
    ['Suction marks left on the wall (estimate: from 1.5 s in one place)', String(c.marks)],
    ...(drops ? [['Lens cleared', by.length ? by.join(', ') : c.dirtyS ? 'Not cleared' : '-'], ['Time with the lens dirty', `${c.dirtyS.toFixed(1)} s`]] : []),
  ];
}

/** The lignocaine given, the coughs and spasms with what set them off, and the jaw thrust (runs recorded before v0.15.0 have none of it). */
function patientRows(p) {
  if (!p) return [];
  const { mgPerKg, leanKg } = DOSE_LIMIT, times = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
  const setOff = (by) => `set off by: ${[['touch', 'touching the wall'], ['lignocaine', 'the lignocaine itself'], ['saline', 'saline'], ['blood', 'blood in the airway']].filter(([k]) => by[k]).map(([k, what]) => `${what} ${by[k]}`).join(', ')}`;
  const S = p.spasm, relaxed = p.throat === 'relaxed';
  return [
    [`Lignocaine down the scope (limit ${mgPerKg} mg/kg of lean body weight, everything counted: about ${50 * Math.round((mgPerKg * leanKg) / 50)} mg in this 70 kg patient)`,
      p.doses ? `${p.lignocaineMg} mg in ${times(p.doses, 'dose')} of ${CARE.doseMl.value} mL of ${p.strength || 1}%: ${(p.lignocaineMg / leanKg).toFixed(1)} mg/kg` : 'None'],
    ['Coughs', p.reflex === 'none' ? 'Cough reflex off' : p.bouts ? `${p.coughs} in ${times(p.bouts, 'fit')}, ${setOff(p.by)}` : 'None'],
    ...(S ? [['Laryngospasm', S.times ? `${times(S.times, 'time')}, ${Math.round(S.s)} s in all${S.shut ? ' and not over at the end' : ''}; ${setOff(S.by)}` : 'None']] : []),
    ...(p.jaw ? [[`Jaw thrust${relaxed ? ' (relaxed throat)' : ''}`, p.jaw.times ? `Held ${times(p.jaw.times, 'time')}, ${Math.round(p.jaw.s)} s in all` : 'Not used']] : []),
    ...(p.oxygen ? [['SpO₂', `${p.oxygen.start}% at the start, lowest ${p.oxygen.low}%, ${p.oxygen.end}% at the end`],
      ['Oxygen by nasal prongs', p.oxygen.most ? `First on at ${fmtTime(p.oxygen.at)}, up to ${p.oxygen.most} L/min, ${p.oxygen.lpm ? `${p.oxygen.lpm} L/min at the end` : 'off at the end'}` : 'Not used']] : []), // (runs recorded before v0.22.0 have neither)
  ];
}

const CAUSES = { touch: 'the scope touched the larynx', lignocaine: 'the squirt of lignocaine set it off', saline: 'the saline set it off' };

/** Each laryngospasm: what was done for it and how soon, and what it did to the saturation (runs recorded before v0.18.0 do not say). */
function spasmSection(each) {
  const sec = el('section', 'sum-checklist'), after = (s) => (s < 1 ? 'At once' : `After ${Math.round(s)} s`);
  each.forEach((one, i) => {
    sec.append(el('h3', null, `Laryngospasm${each.length > 1 ? ` ${i + 1}` : ''}, ${fmtTime(one.at)} into the run: ${CAUSES[one.by]}`));
    const t = el('table', 'sum-table words'), row = (k, val, cls) => { const tr = el('tr', cls); tr.append(el('th', null, k), el('td', null, val)); t.append(tr); };
    for (const id of STEPS) { const [text, , why] = LINES[id], s = one[id]; row(`${s === null ? '✗' : '✓'} ${text}`, s === null ? `Not done. ${why}` : after(s), s === null ? 'missed' : ''); }
    if (one.sedate !== null) row(`✓ ${LINES.sedate[0]}`, after(one.sedate));
    row('Cords open again', one.over === null ? 'Not while the run lasted' : after(one.over));
    row('Lowest SpO₂', `${one.low}%`);
    sec.append(t);
  });
  sec.append(el('p', 'sum-note', 'Seconds count from when the cords began to close. How long a spasm holds and how much each step shortens it are estimates; the fall in oxygen follows published figures for an adult who stops breathing without extra oxygen, a little faster for the struggle.'));
  return sec;
}

/** Target drill results: one row per target, in order (milestone 3 part 2b). */
function targetSection(s) {
  const T = s.targets, sec = el('section', 'sum-checklist');
  sec.append(el('h3', null, T.allReached ? `Targets: all ${T.list.length} reached in ${fmtTime(T.doneS || 0)}` : `Targets: ${T.reached.length} of ${T.list.length} reached`));
  const t = el('table', 'sum-table');
  const head = el('tr'); for (const h of ['Target', 'Time', 'Wrong turns', 'Peak frontal tip force']) head.append(el('th', null, h)); t.append(head);
  T.list.forEach((slot, i) => {
    const r = T.reached[i], tr = el('tr');
    tr.append(el('td', null, slot), el('td', null, r ? `${r.s.toFixed(1)} s` : 'not reached'),
      el('td', null, r ? (r.wrong.length ? r.wrong.map((w) => (typeof w === 'string' ? w : `${w.slot} (${w.mm.toFixed(1)} mm)`)).join(', ') : 'none') : '-'), el('td', null, r ? `${r.maxN.toFixed(2)} N` : '-'));
    t.append(tr);
  });
  sec.append(t);
  sec.append(el('p', 'sum-note', `A wrong turn is any other segment the tip went ${T.wrongTurnMm ?? 1} mm or more past the mouth of while looking for the target; the brackets give the deepest it went. A target counts when the tip is 1 mm past its mouth for 0.3 s. The time runs from the previous target (the first from your first move).`));
  return sec;
}

/** Checklist section of the results (name-as-you-go). */
function checklistSection(s) {
  const c = s.checklist;
  const sec = el('section', 'sum-check');
  sec.append(el('h3', null, `Checklist steps ${c.fromMouth ? 1 : 4} to 10: ${c.passed ? 'all passed' : `${c.stepsPassed} of ${c.stepsAvailable} passed`}`));
  if (c.fromMouth && s.upper) sec.append(el('p', 'sum-order', upperLine(s.upper)));
  const side = (x) => (x === 'L' ? 'left' : 'right');
  const firstSeg = (s.order || [])[0];
  const began = firstSeg ? (RIGHT_SLOTS.includes(firstSeg) ? 'R' : 'L') : null;
  sec.append(el('p', 'sum-order', `Openings named: ${c.named}, right first time: ${c.rightFirstTime}. Planned first: the ${side(c.sideFirst)} lung${began ? `; first segment entered on the ${side(began)}${began === c.sideFirst ? '' : ' (the other side)'}` : ''}.`));
  const text = (it) => ({
    right: it.label, entered: it.label,
    wrong: `${it.label}: you said ${it.given}`,
    'not named': `${it.label}: not named`,
    'not entered': `${it.label}: not entered`,
    'handle not neutral': `${it.label}: handle at ${Math.round(it.rollDeg)}° (neutral is within ${NEUTRAL_DEG}°)`,
  }[it.status] || it.label);
  const list = el('ol', 'sum-check-list');
  for (const st of c.steps) {
    if (!st.available) continue;
    if (st.upper) { list.append(upperStepItem(st)); continue; }
    const li = el('li', st.pass ? 'pass' : 'fail');
    li.value = st.n;
    li.append(el('div', 'sum-check-title', `${st.pass ? '✓' : '✗'} ${st.title}`));
    const items = el('div', 'sum-check-items');
    for (const it of st.items) items.append(el('span', `chk ${it.pass ? 'ok' : 'no'}`, text(it)));
    li.append(items);
    list.append(li);
  }
  sec.append(list);
  if (s.landmarks) {
    const L = s.landmarks;
    sec.append(el('h3', null, `Upper airway landmarks: ${L.named} of ${L.of} named, ${L.right} right first time`));
    const items = el('div', 'sum-check-items');
    for (const it of L.list) items.append(el('span', `chk ${it.status === 'right' ? 'ok' : it.status === 'wrong' ? 'no' : ''}`, it.status === 'wrong' ? `${it.label}: you said ${lowerFirst(it.given)}` : it.status === 'right' ? it.label : `${it.label}: not named`));
    sec.append(items, el('p', 'sum-note', 'The landmarks are not part of the checklist, so they do not change its steps.'));
  }
  sec.append(el('p', 'sum-note', c.fromMouth
    ? `Steps after a published step-by-step inspection checklist (Colt, Bronchoscopy International, 2010), in this sim’s own words. ${UPPER_NOTE} A step needs every item, and the first answer for each opening is the one that counts.`
    : 'Steps after a published step-by-step inspection checklist (Colt, Bronchoscopy International, 2010), in this sim’s own words. Steps 1 to 3, from the nose to the carina, come before the start pose. A step needs every item, and the first answer for each opening is the one that counts.'));
  return sec;
}

const UPPER_NOTE = 'Steps 1 to 3 start at the mouth here (the published checklist starts at the nose), and a cord touch is any press of the tip on a vocal fold.';

/** One of checklist steps 1 to 3 (mouth start) as a list item. */
function upperStepItem(st) {
  const li = el('li', st.pass ? 'pass' : 'fail');
  li.value = st.n;
  li.append(el('div', 'sum-check-title', `${st.pass ? '✓' : '✗'} ${st.title}`));
  const items = el('div', 'sum-check-items');
  for (const it of st.items) items.append(el('span', `chk ${it.pass ? 'ok' : 'no'}`, it.status));
  li.append(items);
  return li;
}

/** Times and events of steps 1 to 3, one line. */
function upperLine(u) {
  const t = (x) => (x == null ? 'not reached' : `${x.toFixed(1)} s`);
  const where = { 'piriform-L': 'left piriform fossa', 'piriform-R': 'right piriform fossa', oesophagus: 'oesophageal inlet' };
  const wrong = u.wrong.length ? u.wrong.map((w) => `${where[w.where] || w.where} at ${w.atS.toFixed(1)} s`).join(', ') : 'none';
  return `Larynx ${t(u.toLarynxS)}, through the cords ${t(u.toCordsS)}, carina ${t(u.toCarinaS)}. Cord touches: ${u.cordTouches}. Wrong turns: ${wrong}.`;
}

/** Checklist steps 1 to 3 for a mouth start in the drills without the naming checklist. */
function upperSection(s) {
  const u = s.upper, sec = el('section', 'sum-check');
  const n = u.steps.filter((st) => st.pass).length;
  sec.append(el('h3', null, `Checklist steps 1 to 3, mouth to carina: ${u.passed ? 'all passed' : `${n} of 3 passed`}`));
  sec.append(el('p', 'sum-order', upperLine(u)));
  const list = el('ol', 'sum-check-list');
  for (const st of u.steps) list.append(upperStepItem(st));
  sec.append(list);
  sec.append(el('p', 'sum-note', `Steps after a published step-by-step inspection checklist (Colt, Bronchoscopy International, 2010), in this sim’s own words. ${UPPER_NOTE}`));
  return sec;
}
