// Test 2, geometry: the reference airway builds into a connected tree, its centrelines and segment mouths sit
// inside the lumen, and the surface mesh is closed, consistently wound and lies on the distance field's surface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, table } from './helpers.mjs';
import { SLOTS, pathTo } from '../src/anatomy/tree.js';
import { buildAirwayMesh, meshTopology } from '../src/anatomy/mesh.js';

const { airway, sdf } = anatomy();
const near = (a, b, eps = 1e-9) => Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps && Math.abs(a[2] - b[2]) <= eps;

test('airway: one connected tree, every branch placed at its parent end', () => {
  assert.equal(airway.branches.filter((b) => !b.deepGen).length, table.branches.length, 'every table branch is reachable from the trachea');
  const root = airway.byId[airway.root];
  assert.equal(root.level, 'trachea');
  assert.ok(near(root.end, [0, 0, 0]), 'the trachea ends at the main carina (origin)');
  for (const b of airway.branches) {
    for (const k of [...b.start, ...b.end]) assert.ok(Number.isFinite(k), `${b.id} position`);
    if (!b.parent) continue;
    assert.ok(near(b.start, airway.byId[b.parent].end), `${b.id} starts at the end of ${b.parent}`);
    assert.ok(b.depth === airway.byId[b.parent].depth + 1, `${b.id} depth`);
  }
});

test('airway: radii are positive and never widen along a branch', () => {
  for (const b of airway.branches) {
    assert.ok(b.r0 > 0.25 && b.r0 < 15, `${b.id} r0 ${b.r0}`);
    assert.ok(b.r1 > 0 && b.r1 <= b.r0 + 1e-12, `${b.id} r1 ${b.r1} <= r0 ${b.r0}`);
  }
});

test('distance field: each centreline midpoint is deep inside the lumen', () => {
  for (const b of airway.branches) {
    const mid = [0, 1, 2].map((k) => (b.start[k] + b.end[k]) / 2);
    const phi = sdf.phi(mid);
    assert.ok(phi < -0.5 * b.r0, `${b.id}: phi(mid) ${phi.toFixed(3)} should be below ${(-0.5 * b.r0).toFixed(3)}`);
  }
});

test('segment mouths: all 18 slots have a mouth inside the lumen, past the branch start', () => {
  for (const s of SLOTS) {
    const o = airway.orifices[s];
    assert.ok(o, `slot ${s} has a mouth`);
    const b = airway.byId[o.branch];
    assert.ok(b.orificeDepth > 0 && b.orificeDepth <= 0.5 * b.length + 1e-9, `${s} mouth depth ${b.orificeDepth}`);
    assert.ok(sdf.phi(o.point) < -0.25 * o.radius, `${s} mouth is inside the lumen`);
    const beyond = [0, 1, 2].map((k) => o.point[k] + o.normal[k]);
    assert.ok(sdf.phi(beyond) < 0, `${s}: 1 mm beyond the mouth is still lumen`);
  }
});

test('centreline paths stay in the lumen from the trachea to every segment', () => {
  for (const s of SLOTS) {
    const { points } = pathTo(airway, airway.orifices[s].branch);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      for (let t = 0; t <= 1; t += 0.05) {
        const p = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
        assert.ok(sdf.phi(p) < 0, `${s}: path point ${p.map((x) => x.toFixed(1))} is outside the lumen`);
      }
    }
  }
});

test('mesh: closed, manifold, consistently wound, on the surface', (t) => {
  const m = buildAirwayMesh(sdf);
  t.diagnostic(`mesh ${m.stats.vertices} vertices, ${m.stats.triangles} triangles, ${m.stats.ms} ms`);
  assert.equal(m.stats.missingQuads, 0, 'every crossing edge got its quad');
  const topo = meshTopology(m.index);
  assert.equal(topo.boundary, 0, 'no boundary edges (the mesh is closed)');
  assert.ok(topo.nonManifold / topo.edges < 0.001, `non-manifold edges ${topo.nonManifold} of ${topo.edges}`);
  // winding: each face's geometric normal should point the same way as its vertex normals (into the lumen)
  const P = m.position, N = m.normal, I = m.index;
  let agree = 0, faces = 0;
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f] * 3, b = I[f + 1] * 3, c = I[f + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-18) continue; // degenerate sliver
    faces++;
    const nx = N[a] + N[b] + N[c], ny = N[a + 1] + N[b + 1] + N[c + 1], nz = N[a + 2] + N[b + 2] + N[c + 2];
    if (fx * nx + fy * ny + fz * nz > 0) agree++;
  }
  assert.ok(agree / faces >= 0.99, `winding agreement ${(100 * agree / faces).toFixed(2)}%`);
  // vertices on the zero level set: surface nets places them within a cell; nearly all within 0.1 mm
  let close = 0, worst = 0;
  const p = [0, 0, 0], nv = P.length / 3;
  for (let v = 0; v < nv; v++) {
    p[0] = P[v * 3]; p[1] = P[v * 3 + 1]; p[2] = P[v * 3 + 2];
    const d = Math.abs(sdf.phi(p));
    if (d <= 0.1) close++;
    if (d > worst) worst = d;
  }
  t.diagnostic(`vertices within 0.1 mm of the surface: ${(100 * close / nv).toFixed(2)}%, worst ${worst.toFixed(3)} mm`);
  assert.ok(close / nv >= 0.99, 'vertices lie on the surface');
  assert.ok(worst <= 2 * m.stats.cell, `worst vertex ${worst.toFixed(3)} mm off the surface`);
});

// outside view (display only): with auto-zoom on, the framing closes in one level at a time as the tip goes deeper
test('outside view auto-zoom frames a smaller part of the tree at each level, and the whole tree when off', async () => {
  const { OverviewView } = await import('../src/render/overview.js');
  const { airwayFromTable } = await import('../src/anatomy/tree.js');
  const airway = airwayFromTable(table, []);
  const ov = new OverviewView(null);
  ov.setAirway(airway);
  const sub = airway.branches.find((b) => b.parent === 'RB1');
  const chain = [airway.root, 'RMB', 'RUL', 'RB1', ...(sub ? [sub.id] : [])];
  const size = (id) => { for (let k = 0; k < 300; k++) ov.setFocus(id, 1 / 60); return ov._cam.hh; };
  const h = chain.map(size);
  for (let i = 1; i < h.length; i++) assert.ok(h[i] < h[i - 1], `${chain[i]} frames tighter than ${chain[i - 1]}: ${h.map((x) => x.toFixed(1)).join(' > ')}`);
  ov.autoZoom = false;
  const whole = size('RB1');
  assert.ok(Math.abs(whole - h[0]) < 0.5, 'auto-zoom off: the whole tree');
  ov.zoomBy(100); assert.equal(ov.zoom, 12, 'zoom is capped'); ov.zoomReset(); assert.equal(ov.zoom, 1);
});
