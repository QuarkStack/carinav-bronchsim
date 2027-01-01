// The learning points of the bleeding drill (0.37.0): text only, so these check what the text says against the numbers it rests on
// (the doses in TREATMENTS, the channel of each scope), that each source it names exists, and that docs/sources.md carries the evidence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SIM, preset } from './helpers.mjs';
import { BLEED_CASE, BLEED_REFS } from '../src/drills/bleed-case.js';
import { BRISK, TREATMENTS } from '../src/scope/brisk-bleed.js';

const SOURCES = fs.readFileSync(path.join(SIM, 'docs/sources.md'), 'utf8');
const LP = SOURCES.slice(SOURCES.indexOf('## Learning points of the bleeding drill'));
const P = BLEED_CASE.points, all = P.join('\n');
const find = (re) => P.filter((p) => re.test(p));

test('the doses come first, a line for each drug, and the numbers are the ones the drill uses', () => {
  const lines = P[0].split('\n');
  assert.match(lines[0], /^Doses/); assert.equal(lines.length, 6, 'the lead, three drugs, the time between doses, the flush');
  assert.match(lines[1], /^Cold saline: 5 to 10 mL at 4 \u00b0C/); assert.match(lines[2], /^Tranexamic acid: 100 mg, up to 3 doses/);
  assert.match(lines[3], /^Adrenaline: 100 to 200 mcg/); assert.match(lines[4], /^Between doses: .*90 seconds/); assert.match(lines[5], /^A flush behind a dose/);
  assert.ok(P.slice(1).every((p) => !p.includes('\n')), 'only the doses point has lines');
  // the doses the text gives are the ones the sliders work at
  assert.equal(TREATMENTS.cold.works, 5); assert.equal(TREATMENTS.txa.works, 100); assert.equal(TREATMENTS.txa.most, 3);
  assert.equal(TREATMENTS.adr.max, 200); assert.equal(TREATMENTS.adr.works, 100); assert.match(lines[3], /never more than 200 mcg at once, and about 600 mcg in all/);
  assert.match(lines[2], /1 mL of saline to give the 100 mg in 2 mL/);
});

test('the channel volumes in the flush line are worked out from the scopes', () => {
  const vol = (id) => { const p = preset(id); return (Math.PI * (p.channel_mm.value / 2) ** 2 * 600) / 1000; };
  assert.equal(preset('standard').channel_mm.value, 2.0); assert.equal(preset('therapeutic').channel_mm.value, 2.8);
  assert.equal(vol('standard').toFixed(1), '1.9'); assert.equal(vol('therapeutic').toFixed(1), '3.7');
  assert.match(P[0], /about 1\.9 mL at 2\.0 mm and 3\.7 mL at 2\.8 mm over 60 cm/);
  assert.ok(LP.includes('1885 mm\u00b3 (1.9 mL)') && LP.includes('3695 mm\u00b3 (3.7 mL)'), 'the sum is in docs/sources.md');
});

test('the corrected wording and the points that were added', () => {
  assert.equal(P.length, 12);
  // the wedge: the suction off, at least 3 minutes, and the figures behind it
  const wedge = find(/^Hold the wedge with the suction off for at least 3 minutes/); assert.equal(wedge.length, 1);
  assert.match(wedge[0], /3 to 5 minutes/); assert.match(wedge[0], /2 to 3 minutes/); assert.match(wedge[0], /10 to 15 minutes, ungraded/); assert.equal(BRISK.sealsS.value, 180);
  assert.equal(BRISK.sealsS.basis, 'literature');
  // the look: more than a minute of suction, or a second wedge, is grade 2, and what says the wedge has failed
  const look = find(/^Then ease the wedge off and look/); assert.equal(look.length, 1);
  assert.match(look[0], /more than a minute, or a second wedge, already makes it grade 2/); assert.match(look[0], /straight back/); assert.match(look[0], /spread out of the bleeding lobe/); assert.match(look[0], /getting worse/);
  assert.match(look[0], /no published list of triggers was found/);
  // the order does not put the suction on while the wedge is held, and gives the trial's figure without a side effect claim
  const order = find(/^The order is/); assert.equal(order.length, 1); assert.match(order[0], /wedge with the suction off/); assert.match(order[0], /83\.1%/); assert.ok(!/side effect/.test(all));
  // the tube is 8.5 mm or more, never 8.0
  const tube = find(/tracheal tube/); assert.equal(tube.length, 1); assert.match(tube[0], /8\.5 mm internal diameter or larger/); assert.ok(!/8\.0/.test(all));
  // intravenous tranexamic acid, sedatives, the blood lost
  assert.match(find(/^Tranexamic acid into a vein/)[0], /Cochrane/); assert.match(find(/not intubated/)[0], /sedatives to a minimum/);
  const vol = find(/^The blood lost cannot be judged/); assert.equal(vol.length, 1); assert.match(vol[0], /22%/); assert.match(vol[0], /not by millilitres/);
  // the Nashville scale as its paper words it: grade 1 is under a minute of suction or one wedge and the bleeding stops by itself
  const nash = find(/^Report how bad it was/); assert.equal(nash.length, 1);
  assert.match(nash[0], /grade 1 is under a minute of suction or one wedge, and the bleeding stops by itself/); assert.match(nash[0], /grade 2 is suction for more than a minute, a second wedge/);
  assert.match(nash[0], /grade 3 is a blocker or selective intubation for under 20 minutes, or the procedure cut short/); assert.match(nash[0], /not a deadline/);
});

test('every source named exists, each one is in docs/sources.md, and the house style holds', () => {
  assert.ok(LP.startsWith('## Learning points of the bleeding drill'));
  assert.deepEqual([...BLEED_CASE.refs].sort(), Object.keys(BLEED_REFS).sort(), 'every source is used and every one used exists');
  const ids = { erj: 'PMC5478796', radchenko: 'PMC5696556', fekri: 'PMC5366360', nashville: 'PMC7403751', vf: 'PMC11390090', rct: '36273651', cochrane: 'CD008711' };
  for (const [k, id] of Object.entries(ids)) { assert.ok(BLEED_REFS[k].includes(id), k); assert.ok(LP.includes(id), `${id} is not in the learning points of docs/sources.md`); }
  // no private file is named in any text (test 8 holds the list of words that must not appear)
  for (const t of [...P, ...Object.values(BLEED_REFS), LP]) { assert.ok(!/[\u2014\u2013]/.test(t), 'no dashes'); assert.ok(!/plans\//.test(t)); }
  for (const p of P) assert.ok(p.length < 2000 && /[.)]$/.test(p), p.slice(0, 40));
  // what is not stated as a rule stays out of the text: no time between adrenaline doses of 3 to 5 minutes, no balloon times, no 10 minute cap
  assert.ok(!/3 to 5 minutes between|10 minute cap|5 to 10 minutes/.test(all));
  assert.ok(SOURCES.includes('### `sealsS`') && /`literature`/.test(SOURCES.slice(SOURCES.indexOf('### `sealsS`'), SOURCES.indexOf('### `loosensS`'))));
});
