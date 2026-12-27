// The lavage drill on the start screen, in the run and in the results: the texts of the cases (drills/bal-cases.js) and the steps (drills/bal.js).

import { BAL_CASES, BAL_REFS } from '../drills/bal-cases.js';
import { fmtTime } from '../render/hud.js';
import { el } from './dom.js';

const caseOf = (id) => BAL_CASES[id] || BAL_CASES.ild;

/** The start screen's words on a case. Which segment is the worst one is drawn as the run starts. */
export function caseIntro(id) {
  return `${caseOf(id).story.replace('the {segment}', 'one segment, named beside the view once the run starts')} One lavage: get there with a clean channel, wedge, give the aliquots (F or R2 opens the Instill Solution menu), draw each back gently and seal its pot, and keep the patient safe. Seven steps are scored.`;
}

/** The line in the panel: the CT, and in practice the plan. the: the run's case (drawCase). */
export function caseLine(the, training) {
  const plan = `lavage ${the.words}${the.segments.length === 1 ? ` (${the.segments[0]})` : ''}, ${the.totalMl[0]} to ${the.totalMl[1]} mL`;
  return `${the.name}. ${training ? caseOf(the.id).ct.replace('{segment}', the.words) : `Plan: ${plan}`}. Esc, then Finish when you are done`;
}

/** The steps, one line each with what was looked at. B: summary.bal. */
export function balSection(B) {
  const c = caseOf(B.case), sec = el('section', 'sum-check'), list = el('ol', 'sum-check-list');
  sec.append(el('h3', null, `${c.name}: ${B.passed === B.of ? `all ${B.of} steps passed` : `${B.passed} of ${B.of} steps passed`}`));
  if (B.firstS !== null) sec.append(el('p', 'sum-order', `First aliquot at ${fmtTime(B.firstS)}, last fluid drawn up at ${fmtTime(B.lastS ?? B.firstS)}. ${Math.round(B.givenMl)} mL in ${B.aliquots.length} ${B.aliquots.length === 1 ? 'aliquot' : 'aliquots'}.`));
  for (const st of B.steps) {
    const li = el('li', st.pass ? 'pass' : 'fail'), items = el('div', 'sum-check-items');
    li.value = st.n;
    for (const it of st.items) items.append(el('span', `chk ${it.pass === null ? '' : it.pass ? 'ok' : 'no'}`, it.label));
    li.append(el('div', 'sum-check-title', `${st.pass ? '✓' : '✗'} ${st.title}`), items);
    list.append(li);
  }
  sec.append(list, el('p', 'sum-note', 'A step needs every item. Volumes, suction and return follow published guidance; how much contamination, stray fluid and time without oxygen are let pass are estimates.'));
  return sec;
}

/** What the pots of the case should look like, and what to take from it. */
export function balLearning(B) {
  const c = caseOf(B.case), sec = el('section', 'sum-check'), ul = el('ul', 'sum-points');
  for (const p of c.points) ul.append(el('li', null, p));
  sec.append(el('h3', null, 'What the pots show'), el('p', null, c.pots), el('h3', null, 'Learning points'), ul,
    el('p', 'sum-note', `Sources: ${c.refs.map((r) => BAL_REFS[r]).join('; ')}. For teaching: local protocols come first.`));
  return sec;
}
