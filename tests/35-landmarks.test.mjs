// Upper airway landmarks in Name as you go, and as labels (23/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { landmarksOf } from '../src/anatomy/landmarks.js';
import { landmarkCandidates, NAME_AIM } from '../src/drills/naming.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';

const { airway, sdf, upper } = anatomy([], { upper: true }), marks = landmarksOf(sdf);
const by = (id) => marks.find((m) => m.id === id), local = (id) => upper.local(by(id).centre);
const make = (o = {}) => new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'name-as-you-go', start: 'mouth', seed: 'lm', autoFinish: false, ...o });

test('every mark lies where its name says: on that wall, on that side, in the lumen', () => {
  assert.equal(marks.length, 16); assert.equal(new Set(marks.map((m) => m.id)).size, 16); assert.equal(new Set(marks.map((m) => m.name)).size, 16);
  const wall = { 'UA-EPI': 'epiglottis', 'UA-AE-R': 'aryepiglottic fold', 'UA-AE-L': 'aryepiglottic fold', 'UA-ARY-R': 'arytenoid', 'UA-ARY-L': 'arytenoid', 'UA-CORD-R': 'vocal fold', 'UA-CORD-L': 'vocal fold', 'UA-FALSE-R': 'false cord', 'UA-FALSE-L': 'false cord' };
  for (const m of marks) {
    assert.ok(sdf.phi(m.centre) < 0, `${m.id} in the lumen`);
    if (!m.open) assert.ok(sdf.phi(m.centre) > -0.6, `${m.id} on the wall: ${sdf.phi(m.centre)}`);
    for (const p of m.rings[0]) { const d = sdf.phi(p); assert.ok(d < 0.05 && (m.open || d > -1.2), `${m.id} ring ${d}`); }
    assert.ok(Math.abs(Math.hypot(...m.normal) - 1) < 1e-6);
    if (wall[m.id]) { upper.phi(m.centre, [0, 0, 0]); assert.equal(upper.lastPiece, wall[m.id], m.id); }
    const x = upper.local(m.centre)[2];
    if (m.id.endsWith('-L')) { assert.ok(x > 1 && m.name.startsWith('Left')); assert.ok(Math.abs(x + local(m.id.replace(/L$/, 'R'))[2]) < 0.1, 'the right one is its mirror image'); }
    else if (m.id.endsWith('-R')) assert.ok(x < -1 && m.name.startsWith('Right')); else assert.ok(Math.abs(x) < 0.1);
  }
  const { cords } = upper.folds, [, p, x] = local('UA-CORD-L'), in_ = x - cords.half[0] * cords.shape(p); assert.ok(in_ > 0.5 && in_ < 2, `on the pale part of the cord, ${in_} mm from its edge`);
  assert.equal(upper.regionAt(by('UA-PIRI-L').centre).id, 'piriform-L'); assert.equal(upper.regionAt(by('UA-VALL-R').centre).id, 'vallecula'); assert.equal(upper.regionAt(by('UA-OES').centre).id, 'oesophagus');
  assert.equal(landmarksOf(sdf), marks, 'worked out once'); assert.deepEqual(landmarksOf(anatomy().sdf), [], 'none without the mouth');
});

test('each can be aimed at on the way in, and not from behind, too near or through a wall', () => {
  const see = (m, pos) => { const v = m.centre.map((c, k) => c - pos[k]), l = Math.hypot(...v); return landmarkCandidates([m], sdf, { pos, fwd: v.map((x) => x / l) }, NAME_AIM).length > 0; };
  for (const m of marks) {
    const from = upper.route.filter((p) => see(m, p)); assert.ok(from.length >= 3, `${m.id} from ${from.length} points on the route`);
    assert.ok(!see(m, m.centre.map((c, k) => c - m.normal[k] * 3)), `${m.id} from behind`); assert.ok(!see(m, m.centre.map((c, k) => c + m.normal[k] * m.radius)), `${m.id} too near`);
  }
  assert.ok(!see(by('UA-CORD-L'), upper.incisors), 'not from the teeth');
  const below = upper.W(-20, 0); for (const m of marks) assert.ok(!see(m, below), `${m.id} from below the cords`);
});

test('the run: rings nearest the centre first, four at most, choices from its neighbours, results apart from the checklist', () => {
  const d = make(); const at = upper.W(20, 6), to = upper.W(0, -1), v = to.map((c, k) => c - at[k]), l = Math.hypot(...v);
  Object.defineProperty(d, 'lens', { get: () => ({ pos: at, fwd: v.map((x) => x / l), up: [0, -1, 0] }) });
  let c = d.aimCandidates(); assert.ok(c.length > 1 && c.length <= 4); assert.ok(c[0].branch.startsWith('UA-CORD')); for (let i = 1; i < c.length; i++) assert.ok(c[i].angleDeg >= c[i - 1].angleDeg);
  assert.deepEqual(d.nameOptions('UA-CORD-L').map((o) => o.label), ['Right vocal cord', 'Left vocal cord', 'Right false cord', 'Left false cord', 'Anterior commissure']);
  for (const m of marks) { const o = d.nameOptions(m.id); assert.ok(o.length >= 3 && o.length <= 5 && o.some((x) => x.id === m.id)); }
  assert.equal(d.nameOf('UA-EPI'), 'Epiglottis'); assert.equal(d.nameOf('RMB'), 'Right main bronchus');
  assert.equal(d.name('UA-CORD-L', 'UA-CORD-R').correct, false); assert.equal(d.name('UA-CORD-L', 'UA-CORD-L').correct, true); assert.equal(d.name('UA-EPI', 'UA-EPI').correct, true); assert.equal(d.name('UA-NONE', 'UA-EPI'), null);
  c = d.aimCandidates(); assert.equal(c[c.length - 1].branch, 'UA-CORD-L', 'the named one last');
  d.finish(); const s = d.summary;
  assert.equal(s.landmarks.of, 16); assert.equal(s.landmarks.named, 2); assert.equal(s.landmarks.right, 1, 'the first answer counts');
  assert.deepEqual(s.landmarks.list.find((x) => x.id === 'UA-CORD-L'), { id: 'UA-CORD-L', label: 'Left vocal cord', status: 'wrong', given: 'Right vocal cord' });
  assert.equal(s.checklist.named, 0); assert.equal(s.checklist.wrong.length, 0); assert.equal(s.checklist.stepsAvailable, 10);
});

test('a replay carries the answers; other drills and other starts ask about none', () => {
  const d = make(); for (let k = 0; k < 30; k++) d.tick({ advance: 1, roll: 0, lever: 0, buttons: 0 });
  d.name('UA-EPI', 'UA-VALL-R'); d.tick({ advance: 0, roll: 0, lever: 0, buttons: 0 }); d.finish();
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring });
  assert.deepEqual(again.drill.summary.landmarks, d.summary.landmarks); assert.equal(again.drill.summary.landmarks.named, 1);
  assert.equal(make({ drill: 'segment-reach' }).landmarks.length, 0); assert.equal(make({ start: 'trachea' }).landmarks.length, 0);
  const t = make({ start: 'trachea' }); t.tick({ advance: 1, roll: 0, lever: 0, buttons: 0 }); t.finish(); assert.ok(!('landmarks' in t.summary));
});
