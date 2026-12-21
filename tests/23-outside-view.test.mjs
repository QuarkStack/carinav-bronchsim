// Outside view (22/12/2026): the drawn shaft ends at the tip marker whatever the scope's node count. The mouth
// start has about 105 nodes; the line used to stop at node 100, so the shaft and the yellow tip came apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OverviewView } from '../src/render/overview.js';

/** A stand-in scope: n nodes in a gentle curve, the first `held` of them still outside the patient. */
function standIn(n, held) {
  const x = new Float64Array(n * 3), dynamic = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    x[i * 3] = 10 * Math.sin(i / 20); x[i * 3 + 1] = 0.1 * i; x[i * 3 + 2] = 120 - 2 * i;
    dynamic[i] = i >= held ? 1 : 0;
  }
  return { n, x, dynamic, tipPos: () => [x[(n - 1) * 3], x[(n - 1) * 3 + 1], x[(n - 1) * 3 + 2]] };
}

function lastDrawn(view) {
  const k = view.rodGeom.drawRange.count, a = view.rodGeom.attributes.position.array;
  return { k, p: [a[(k - 1) * 3], a[(k - 1) * 3 + 1], a[(k - 1) * 3 + 2]] };
}

test('outside view: the shaft line ends at the tip marker for 88, 105 and 300 nodes, and back again', () => {
  const view = new OverviewView(null);
  for (const n of [88, 105, 300, 88]) {
    const rod = standIn(n, 10);
    view.updateRod(rod);
    const { k, p } = lastDrawn(view);
    assert.equal(k, n - 10 + 1, `${n} nodes: every node in the airway, and the last one held outside it`);
    const t = view.tip.position;
    assert.ok(Math.hypot(p[0] - t.x, p[1] - t.y, p[2] - t.z) < 1e-4, `${n} nodes: line end ${p} vs tip ${t.toArray()}`);
  }
});
