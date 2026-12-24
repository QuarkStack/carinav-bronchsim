// Learning points: every airway in the table above subsegments has points; subsegments and deeper airways
// climb to their parent and add the note on subsegment letters. Every part of the upper airway has points of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJSON } from './helpers.mjs';
import { TABLE_FILE } from '../src/anatomy/tree.js';
import { learningFor, upperLearning } from '../src/ui/learning.js';
import { UPPER_REGIONS } from '../src/anatomy/upper.js';

const lp = readJSON('data/learning-points.json');
const table = readJSON(TABLE_FILE);
const byId = Object.fromEntries(table.branches.map((b) => [b.id, b]));

test('every non-subsegmental airway has points, and no entry names an airway the table lacks', () => {
  for (const b of table.branches) if (b.level !== 'subsegmental') assert.ok(lp.airways[b.id] && lp.airways[b.id].points.length, b.id);
  for (const id of Object.keys(lp.airways)) assert.ok(byId[id], id);
  for (const [id, e] of Object.entries(lp.airways)) for (const r of e.refs || []) assert.ok(lp.refs[r], `${id}: ${r}`);
});

test('an airway with points shows its own', () => {
  const r = learningFor(lp, byId, 'RUL');
  assert.equal(r.title, byId.RUL.name);
  assert.deepEqual(r.points, lp.airways.RUL.points);
});

test('a subsegment and a deeper airway climb to the segment and explain the letters', () => {
  const r = learningFor(lp, byId, 'RB2b');
  assert.equal(r.title, 'RB2b lateral (horizontal)');
  assert.ok(r.points.some((t) => /Yamashita/.test(t)));
  assert.ok(r.points.includes(lp.airways.RB2.points[0]));
  const deep = { ...byId, 'RB2b.1': { id: 'RB2b.1', name: 'RB2b.1', parent: 'RB2b', level: 'deep' } };
  const d = learningFor(lp, deep, 'RB2b.1');
  assert.ok(d && d.points.some((t) => /Yamashita/.test(t)));
  assert.equal(learningFor(lp, byId, null), null);
  assert.equal(learningFor(lp, byId, 'nope'), null);
});

test('every part of the upper airway has points: what to look for, and when to refer', () => {
  for (const [id, name] of Object.entries(UPPER_REGIONS)) {
    const r = upperLearning(lp, id);
    assert.ok(r && r.points.length >= 2, id);
    assert.ok(id === 'outside' ? r.title : r.title === name, r.title);
    for (const t of r.points) assert.ok(t.length < 330, `${id}: ${t.length} letters`); // it stands beside the picture
  }
  assert.deepEqual(upperLearning(lp, 'piriform-L').points, upperLearning(lp, 'piriform-R').points);
  for (const [id, e] of Object.entries(lp.upper)) {
    assert.ok(UPPER_REGIONS[id] || UPPER_REGIONS[`${id}-L`] || ['spasm', 'fallen'].includes(id), id);
    for (const ref of e.refs) assert.ok(lp.refs[ref], `${id}: ${ref}`);
  }
  for (const id of ['outside', 'oropharynx', 'hypopharynx', 'vallecula', 'piriform', 'oesophagus', 'larynx', 'subglottis']) assert.ok(lp.upper[id].points.some((t) => /ENT/.test(t)), id);
  for (const none of [null, undefined, 'RUL']) assert.equal(upperLearning(lp, none), null);
});

test('what has to be dealt with first comes instead: shut cords anywhere, a fallen throat only where it has fallen', () => {
  for (const [state, id, title, says] of [[{ spasm: true }, 'larynx', 'Laryngospasm', /suxamethonium/], [{ spasm: true, fallen: true }, null, 'Laryngospasm', /jaw thrust/], [{ fallen: true }, 'hypopharynx', 'A relaxed throat', /jaw thrust/]]) {
    const r = upperLearning(lp, id, state);
    assert.equal(r.title, title); assert.ok(r.points.length >= 3 && r.points.some((t) => says.test(t)), title);
    for (const t of r.points) assert.ok(t.length < 240, `${title}: ${t.length} letters`);
  }
  for (const id of ['oral', 'larynx', 'subglottis', 'oesophagus']) assert.equal(upperLearning(lp, id, { fallen: true }).title, UPPER_REGIONS[id]);
});
