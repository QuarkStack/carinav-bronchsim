// The bleeding drill on the start screen, in the run and in the results: the texts of the case (drills/bleed-case.js) and what was done (drills/bleed.js).

import { BLEED_CASE, BLEED_REFS } from '../drills/bleed-case.js';
import { bleedRemarks, clock } from '../drills/bleed.js';
import { CUES, CUE_NAMES, cuesOf, cueDetail } from '../drills/bleed-cues.js';
import { TREATMENTS, doseWords } from '../scope/brisk-bleed.js';
import { fmtTime } from '../render/hud.js';
import { el } from './dom.js';

/** The start screen's words. Which segment it is, is drawn as the run starts. */
export function bleedIntro() {
  return `${BLEED_CASE.story.replace('the {segment}', 'one segment, named beside the view once the run starts')} Go there and settle in it: after a few seconds the biopsies are taken, and it bleeds briskly. Stop it. F or R2 opens the Instill Solution menu, with cold saline, tranexamic acid and adrenaline, each with a dose to set. If it will not settle, B or Square opens the balloon card.`;
}

/** The line in the panel. the: the run's case (drawBleed). */
export function bleedLine(the) {
  return `Biopsies from ${the.slot}, the ${the.words}. Esc, then Finish when the bleeding has stopped and the airways are clear`;
}

const pct = (x) => `${Math.round(100 * x)}%`;
/** Where a treatment got to, in words. */
function got(t, slot) {
  if (t.reached < 0.3) return t.reached > 0.02 ? `about ${pct(t.reached)} of it reached ${slot}` : `none of it reached ${slot}`;
  const part = t.reached >= 0.99 ? 'all of it' : `about ${pct(t.reached)} of it`;
  return `${part} reached ${slot}${t.kept < 0.6 ? ', then most was sucked back up' : ''}`;
}

/** The cues, the look at the clot and where the blood went (runs from 0.36.0 on). t: the table; row: its row(); b: summary.bleed. */
function cueRows(t, row, b) {
  const K = b.cues, L = K.look, came = cuesOf(K);
  row('Looked', L ? `The wedge was eased after ${clock(L.heldS)}${L.early ? ` (under ${CUES.trialS.value / 60} minutes, too early)` : ''} and suction put on at ${clock(L.at)}. ${L.back === null ? '' : L.back ? 'Blood came back.' : 'It stayed clear.'}`
    : b.wedge.firstS === null ? 'Never wedged' : 'The wedge was never eased with suction on');
  row('Suction while wedged', K.suckedS ? `${Math.round(K.suckedS)} s` : 'None');
  row('Cues to call for help', came.length ? '' : 'None came');
  if (came.length) {
    const ul = el('ul', 'sum-points');
    for (const c of came) ul.append(el('li', null, `${clock(c.at)} ${CUE_NAMES[c.kind]}: ${cueDetail(c, clock)}`));
    t.lastChild.lastChild.append(ul);
  }
  row('Blood outside the bleeding lobe', `${K.outMl.toFixed(1)} mL at most. ${K.other ? `It reached the other lung: ${K.otherMl.toFixed(1)} mL at most, from ${clock(K.otherAt)}` : 'None reached the other lung'}`);
}

/** What was done with the balloon, in order (runs from 0.38.0 on). t: the table; row: its row(); b: summary.bleed. */
function balloonRows(t, row, b) {
  const L = b.balloon, say = {
    pass: () => 'passed down the channel', inflate: (e) => `inflated to ${e.ml.toFixed(1)} mL`, deflate: () => 'let down', out: () => 'taken out of the channel',
    dragged: () => 'drawn out of place by the scope, and emptied', pushed: () => 'pushed out of place by the scope, and emptied',
  };
  row('Balloon', L.passes ? '' : 'Not used');
  if (!L.passes) return;
  const ul = el('ul', 'sum-points');
  for (const e of L.events) ul.append(el('li', null, `${clock(e.at)} ${say[e.kind](e)}`));
  t.lastChild.lastChild.append(ul);
}

/** What happened, one line each, and what helped and what did not. b: summary.bleed. */
export function bleedSection(b) {
  const sec = el('section', 'sum-check'), title = (t) => el('h3', null, t);
  if (b.biopsyS === null) { sec.append(title('No biopsies taken'), el('p', null, bleedRemarks(b)[0].text)); return sec; }
  sec.append(title(b.stopped ? `Bleeding from ${b.slot}: stopped after ${clock(b.stoppedS)}` : (b.ends ? `Bleeding from ${b.slot}: still bleeding after ${clock(b.forS)}` : `Bleeding from ${b.slot}: finished early, still bleeding after ${clock(b.forS)}`)));
  const t = el('table', 'sum-table'), row = (k, val) => { const tr = el('tr'); tr.append(el('th', null, k), el('td', null, val)); t.append(tr); }, W = b.wedge;
  row('Biopsies taken', `${fmtTime(b.biopsyS)} into the run. Times below count from then`);
  row('Wedged', W.firstS === null ? 'Never' : `${W.firstS <= 1 ? 'From the start' : `From ${clock(W.firstS)}`}, ${clock(W.heldS)} in all while it bled, longest ${clock(W.longestS)}`);
  row('Treatments', b.treats.length ? '' : 'None');
  if (b.treats.length) {
    const ul = el('ul', 'sum-points');
    for (const x of b.treats) ul.append(el('li', null, `${clock(x.at)} ${TREATMENTS[x.id].name}, ${doseWords(x.id, x.dose)}: ${got(x, b.slot)}`));
    t.lastChild.lastChild.append(ul);
  }
  if (b.balloon) balloonRows(t, row, b);
  row('Blood', `${b.lostMl.toFixed(0)} mL lost, ${b.suckedMl.toFixed(0)} mL of it sucked back up`);
  if (b.cues) cueRows(t, row, b);
  if (b.blocks) row('Channel blocked with clot', b.blocks === 1 ? 'Once' : `${b.blocks} times`);
  row('SpO₂', `${b.start}% at the start, ${b.low}% at the lowest. Oxygen ${b.oxygenS === null ? 'never on' : `on at ${fmtTime(b.oxygenS)} into the run`}`);
  const ul = el('ul', 'sum-check-items bleed-remarks');
  for (const r of bleedRemarks(b)) ul.append(el('li', `chk ${r.ok ? 'ok' : 'no'}`, r.text));
  sec.append(t, ul, el('p', 'sum-note', 'Not scored yet. How fast it bleeds, and how much the wedge, each drug and the balloon slow it, are estimates, as is the 3 minutes the clot needs under the balloon. The doses you can set, and what is said about them, follow the published ones.'));
  return sec;
}

export function bleedLearning() {
  const sec = el('section', 'sum-check'), ul = el('ul', 'sum-points');
  for (const p of BLEED_CASE.points) { // a point with lines in it (the doses) shows its first line in bold and the rest beneath it
    const [lead, ...lines] = p.split('\n'), li = el('li', null, lines.length ? null : lead);
    if (lines.length) { li.append(el('strong', null, lead)); for (const t of lines) li.append(el('div', 'pt-line', t)); }
    ul.append(li);
  }
  sec.append(el('h3', null, 'Learning points'), ul, el('p', 'sum-note', `Sources: ${BLEED_CASE.refs.map((r) => BLEED_REFS[r]).join('; ')}. For teaching: local protocols come first.`));
  return sec;
}
