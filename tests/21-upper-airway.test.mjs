// Milestone 4 step 1b: the upper airway (mouth to the top of the trachea) and the mouth start, with checklist
// steps 1 to 3 (mouth to the larynx, through the cords, down to the carina).
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring, upperData } from './helpers.mjs';
import { AirwaySDF } from '../src/anatomy/sdf.js';
import { UPPER_REGIONS } from '../src/anatomy/upper.js';
import { buildAirwayMesh } from '../src/anatomy/mesh.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * A plain driver for the checks: aim at the front of the glottis until the tip is through it, then follow the
 * route down the trachea, steering with the lever only (no roll); advance slowly while the aim is off. Just above the
 * cords it waits for them to open with a breath in, as one does with a scope almost as wide as the gap.
 */
function driver(d, up, airway) {
  const route = [...up.route], tr = airway.byId[airway.root];
  for (let k = 1; k <= 20; k++) route.push(tr.start.map((c, i) => c + ((tr.end[i] - c) * k) / 20));
  const cum = [0];
  for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + Math.hypot(...route[i].map((c, k) => c - route[i - 1][k])));
  const near = (p) => {
    let b = Infinity, bs = 0;
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i], ab = route[i + 1].map((x, k) => x - a[k]), l2 = dot3(ab, ab);
      const t = Math.max(0, Math.min(1, dot3(ab, p.map((x, k) => x - a[k])) / l2));
      const dd = Math.hypot(...a.map((x, k) => x + ab[k] * t - p[k]));
      if (dd < b) { b = dd; bs = cum[i] + t * Math.sqrt(l2); }
    }
    return bs;
  };
  const at = (s) => {
    for (let i = 0; i < route.length - 1; i++) if (cum[i + 1] >= s) { const t = (s - cum[i]) / (cum[i + 1] - cum[i]); return route[i].map((x, k) => x + (route[i + 1][k] - x) * t); }
    return route[route.length - 1];
  };
  const aim = up.W(0, 0);
  let lever = 0, through = false;
  return () => {
    const rod = d.rod, tip = rod.tipPos(), fr = rod.tipFrame(), s = near(tip);
    if (up.local(tip)[0] < 2) through = true;
    const tgt = !through && s > 85 ? aim : at(s + 10);
    const u = tgt.map((x, i) => x - tip[i]), l = Math.hypot(...u);
    const eUp = Math.atan2(dot3(u, fr.d2) / l, dot3(u, fr.d3) / l);
    lever += 0.06 * (Math.max(-1, Math.min(1, 2 * eUp)) - lever);
    const [a, p] = up.local(tip), waits = !through && a < 9 && a > 3 && p < 10 && !(d.patient.open > 0.35 && d.patient.breath.t < 0.9);
    return { advance: waits ? 0 : through && a > -8 ? 1 : Math.abs(eUp) > 0.4 ? 0.15 : 0.5, roll: 0, lever, suction: 0, buttons: 0 };
  };
}

test('upper airway: 120 mm from the incisors to the cords, all lumen, joined to the trachea', () => {
  const { sdf, upper } = anatomy([], { upper: true });
  const r = upper.route;
  let len = 0;
  for (let i = 1; i < r.length; i++) len += Math.hypot(...r[i].map((c, k) => c - r[i - 1][k]));
  const toCords = len - upperData.sizes.subglottis_length_mm.value;
  assert.ok(Math.abs(toCords - upperData.sizes.incisors_to_cords_mm.value) < 1, `route to the cords ${toCords.toFixed(1)} mm`);
  for (const p of r) assert.ok(sdf.phi(p) < 0, `route point in the lumen (phi ${sdf.phi(p).toFixed(2)})`);
  // from the top of the trachea down to the carina the field is still lumen
  const tr = anatomy([], { upper: true }).airway.byId['TR'];
  for (let k = 0; k <= 10; k++) assert.ok(sdf.phi(tr.start.map((c, i) => c + ((tr.end[i] - c) * k) / 10)) < 0);
});

test('upper airway: the glottis is a gap widest at the back; pockets and the oesophageal inlet are blind', () => {
  const { sdf, upper } = anatomy([], { upper: true });
  const open = (a, p, x) => sdf.phi(upper.W(a, p, x)) < 0;
  assert.ok(open(0, 6, 0) && open(0, 6, 3.5), 'posterior glottis open');
  assert.ok(!open(0, 6, 6), 'vocal fold lateral to the gap');
  assert.ok(open(0, -6, 0) && !open(0, -6, 1.5), 'the gap narrows to the front');
  assert.ok(!open(0, -11, 0), 'closed in front of the anterior commissure');
  const pf = upperData.model.piriform;
  for (const sx of [1, -1]) {
    assert.ok(open(10, pf.top[1] + 0.5, sx * 17), 'piriform fossa open');
    assert.ok(!open(-12, pf.bottom[1], sx * pf.bottom[2]), 'piriform fossa blind');
  }
  assert.ok(open(-15, 17, 0), 'oesophageal inlet: a slit behind the cricoid');
  assert.ok(!open(-40, 17, 0), 'and blind below');
  assert.ok(!open(3, 13.2, 0), 'the arytenoids part the glottis from the inlet');
});

test('upper airway: regions along the route, in order', () => {
  const { upper } = anatomy([], { upper: true });
  const seen = [];
  // from just inside the incisors (the route's first point is on them)
  for (const p of upper.route.slice(1)) { const r = upper.regionAt(p); const id = r ? r.id : null; if (id && seen[seen.length - 1] !== id) seen.push(id); }
  assert.deepEqual(seen, ['oral', 'oropharynx', 'hypopharynx', 'larynx', 'subglottis']);
  for (const id of seen) assert.ok(UPPER_REGIONS[id]);
});

test('upper airway: without it the field is the bronchial tree alone (trachea starts unchanged)', () => {
  const plain = anatomy().sdf, both = anatomy([], { upper: true }).sdf;
  assert.equal(plain.upper, null);
  const tr = anatomy().airway.byId['TR'];
  for (let k = 0; k < 40; k++) {
    const p = [tr.start[0] + ((k * 7) % 13) - 6, tr.start[1] + ((k * 5) % 11) - 5, tr.start[2] - 4 * k];
    assert.equal(plain.phi(p), both._phiTree(p));
  }
  const ent = anatomy().airway.byId['RB1'];
  assert.equal(plain.phi(ent.end), both.phi(ent.end), 'far from the upper airway the two fields agree');
});

test('mouth start: a steady drive passes steps 1 to 3 with every scope', () => {
  for (const presetId of ['standard', 'ultrathin', 'therapeutic']) {
    const { airway, sdf, upper } = anatomy([], { upper: true });
    const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId, start: 'mouth', autoFinish: false });
    assert.equal(d.start, 'mouth');
    assert.equal(d.header.start, 'mouth');
    assert.equal(d.upperSteps.region, null);
    const step = driver(d, upper, airway);
    for (let k = 0; k < 120 * 30 && d.upperSteps.step < 4; k++) d.tick(step());
    const s = d.finish(), u = s.upper;
    assert.equal(s.start, 'mouth');
    assert.ok(u.passed, `${presetId}: ${JSON.stringify(u.steps.map((x) => x.items.map((i) => i.status)))}`);
    assert.ok(u.toLarynxS < u.toCordsS && u.toCordsS < u.toCarinaS && u.toCarinaS < 30, presetId);
    assert.equal(u.cordTouches, 0, presetId);
    assert.deepEqual(u.wrong, []);
    assert.equal(d.rod.stats.nanResets, 0);
  }
});

test('mouth start: pushing straight on without flexing goes down the oesophageal inlet, a wrong turn in step 1', () => {
  const { airway, sdf, upper } = anatomy([], { upper: true });
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', start: 'mouth', autoFinish: false });
  const step = driver(d, upper, airway);
  for (let k = 0; k < 120 * 18; k++) {
    const c = step();
    if (upper.local(d.rod.tipPos())[0] < 30) c.lever = 0; // stop steering once behind the epiglottis
    d.tick(c);
  }
  const u = d.finish().upper;
  assert.equal(u.wrong[0] && u.wrong[0].where, 'oesophagus');
  assert.equal(u.wrong[0].step, 1);
  assert.equal(u.steps[0].pass, false);
  assert.equal(u.toLarynxS, null);
});

test('mouth start: a replay re-runs to the same state, and the naming checklist gains steps 1 to 3', () => {
  const { airway, sdf, upper } = anatomy([], { upper: true });
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', start: 'mouth', drill: 'name-as-you-go', autoFinish: false });
  const step = driver(d, upper, airway);
  for (let k = 0; k < 120 * 14; k++) d.tick(step());
  const s = d.finish();
  assert.equal(s.checklist.fromMouth, true);
  assert.deepEqual(s.checklist.steps.slice(0, 3).map((x) => x.n), [1, 2, 3]);
  assert.equal(s.checklist.stepsAvailable, s.checklist.steps.filter((x) => x.available).length);
  const calls = [];
  const again = rerunReplay(d.replay, { buildAirway: (v, o) => { calls.push(o); return anatomy(v, o); }, scopes, scoring }).drill;
  assert.deepEqual(calls, [{ upper: true }]);
  assert.equal(again.rod.stateHash(), d.rod.stateHash());
  assert.deepEqual(again.summary.upper, s.upper);
});

test('the wall as it is drawn with a mouth start: its own tissue codes, no patches where larynx and trachea meet, and no hole in it but the open mouth', () => {
  const { airway, upper } = anatomy([], { upper: true });
  const m = buildAirwayMesh(new AirwaySDF(airway, { upper, membraneEase: 6 }), { cell: 0.5, split: true }), { position: P, index: I } = m;
  const count = [0, 0, 0, 0, 0, 0];
  for (const t of m.aTis) count[Math.round(t)]++;
  assert.ok(count[0] > 100000, 'bronchial tree');
  assert.ok(count[1] > 20000, 'mouth, pharynx and larynx');
  assert.ok(count[3] > 200, 'epiglottis');
  assert.equal(m.aTis.length, P.length / 3);
  // Where airways meet, points are there twice, in the same place: taken as one, every edge has a triangle on either side.
  // Only round the front of the mouth is there none. (The cords and the second back wall of the throat are sheets by themselves.)
  // Opening the mouth once cut away every bronchus that lies further forward than the teeth: black holes in the middle lobe (v0.18.0).
  const at = new Map(), one = Int32Array.from({ length: P.length / 3 }, (_, i) => { const k = `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`; if (!at.has(k)) at.set(k, i); return at.get(k); });
  const edges = new Map(), open = [];
  for (let t = 0; t < I.length; t += 3) {
    if (m.aBranch[I[t]] < -1.5 || m.aTis[I[t]] > 4.5) continue;
    for (let k = 0; k < 3; k++) { const a = one[I[t + k]], b = one[I[t + ((k + 1) % 3)]], e = Math.min(a, b) * 4e6 + Math.max(a, b); edges.set(e, (edges.get(e) || 0) + 1); }
  }
  for (const [e, n] of edges) if (n === 1) { const a = Math.floor(e / 4e6); open.push([P[3 * a], P[3 * a + 1], P[3 * a + 2]]); }
  // The look of the larynx passes into that of the trachea by height alone. (Where the trachea's side walls lie further out than the
  // larynx's they once took their own look at once: patches with ragged edges below the cords, up to v0.20.2.)
  let step = 0;
  for (const e of edges.keys()) { const a = m.aTis[Math.floor(e / 4e6)], b = m.aTis[e % 4e6]; if (a <= 1 && b <= 1) step = Math.max(step, Math.abs(a - b)); }
  assert.ok(step < 0.2, `${step} from one point to the next`);
  assert.ok(open.length > 100, 'the mouth is open');
  const holes = open.filter((p) => !upper.inBounds(p) || upper.along(p) > 6);
  assert.equal(holes.length, 0, `no edge of a hole elsewhere (${holes.slice(0, 3).map((p) => p.map((x) => x.toFixed(0)))})`);
});
