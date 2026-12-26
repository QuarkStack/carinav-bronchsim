// Graphics settings (22/12/2026): presets, what is kept in the browser, the frame limit, the speed test and its
// choice; the menu's buttons where they were asked for; and the wall shader's rule that keeps it fast on Windows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GRAPHICS_KEY, PRESETS, SHARP_MAX, graphicsDefaults, cleanGraphics, loadGraphics, saveGraphics, presetOf, applyPreset,
  frameDue, choosePreset, FrameMeter,
} from '../src/render/graphics.js';
import { makeAirwayMaterial, noiseTexture } from '../src/render/airway-material.js';

test('graphics settings: High by default, kept in the browser, junk ignored', () => {
  assert.equal(presetOf(graphicsDefaults()), 'high');
  const box = new Map(), store = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  assert.deepEqual(loadGraphics(store), graphicsDefaults());
  const g = applyPreset(graphicsDefaults(), 'low');
  g.cap = 30; g.drops = false;
  saveGraphics(g, store);
  assert.ok(box.has(GRAPHICS_KEY));
  assert.deepEqual(loadGraphics(store), g);
  assert.equal(presetOf(g), 'low', 'the frame limit and the lens drops belong to no preset');
  g.sharp = 0.75;
  assert.equal(presetOf(g), 'custom');
  assert.deepEqual(cleanGraphics({ sharp: 99, detail: 7, edges: '4', glare: 'yes', cap: 45 }), { ...graphicsDefaults(), sharp: SHARP_MAX });
  assert.deepEqual(loadGraphics({ getItem: () => '{not json' }), graphicsDefaults());
  assert.deepEqual(loadGraphics({ getItem: () => { throw new Error('blocked'); } }), graphicsDefaults());
  assert.doesNotThrow(() => saveGraphics(g, { setItem: () => { throw new Error('full'); } }));
});

test('graphics presets: each step up draws at least as much of everything', () => {
  const p = Object.values(PRESETS);
  for (let i = 1; i < p.length; i++) {
    assert.ok(p[i].sharp > p[i - 1].sharp);
    assert.ok(p[i].detail >= p[i - 1].detail && p[i].edges >= p[i - 1].edges && p[i].glare >= p[i - 1].glare);
  }
});

test('frame limit: 60 and 30 a second on 60 and 120 Hz screens', () => {
  const drawn = (hz, cap) => { let last = 0, n = 0; for (let k = 1; k <= hz * 2; k++) { const t = (1000 * k) / hz; if (frameDue(t, last, cap)) { last = t; n++; } } return n / 2; };
  assert.equal(drawn(60, 0), 60); assert.equal(drawn(120, 0), 120);
  assert.equal(drawn(60, 60), 60); assert.equal(drawn(120, 60), 60);
  assert.equal(drawn(60, 30), 30); assert.equal(drawn(120, 30), 30);
});

test('speed test: the average and the slowest second, from what counts only', () => {
  const m = new FrameMeter();
  let t = 0;
  const run = (n, ms, counts = true) => { for (let i = 0; i < n; i++) { t += ms; if (counts) m.add(t); else m.skip(); } };
  run(30, 200, false); // settling: not counted
  run(301, 1000 / 60); run(40, 25); run(300, 1000 / 60);
  const r = m.result();
  assert.ok(Math.abs(r.avg - (640 * 1000) / (600 * (1000 / 60) + 1000)) < 0.01, `average ${r.avg}`);
  assert.ok(Math.abs(r.low - 40) < 0.5, `slowest second ${r.low}`);
  assert.deepEqual(new FrameMeter().result(), { avg: 0, low: 0 });
});

test('speed test: chooses the best-looking preset that keeps up', () => {
  const pick = (...v) => choosePreset(Object.fromEntries(Object.keys(PRESETS).map((k, i) => [k, { avg: v[i][0], low: v[i][1] }])));
  assert.deepEqual(pick([60, 60], [60, 59], [56, 49], [34, 28]), { preset: 'high', fps: 60 });
  assert.deepEqual(pick([60, 60], [60, 59], [58, 40], [34, 28]), { preset: 'medium', fps: 60 }, 'one slow second too many');
  assert.deepEqual(pick([144, 140], [144, 140], [143, 120], [90, 70]), { preset: 'ultra', fps: 60 }, 'a fast screen');
  assert.deepEqual(pick([50, 32], [36, 30], [31, 26], [18, 14]), { preset: 'high', fps: 30 });
  assert.deepEqual(pick([50, 49], [50, 49], [49, 46], [30, 26]), { preset: 'high', fps: 50 }, 'a screen of 50 a second');
  assert.deepEqual(pick([20, 15], [14, 10], [9, 6], [4, 3]), { preset: 'low', fps: 0 });
});

test('graphics and sound: between Controls and Help on the start screen, above Main menu when paused', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/<button id="([^"]+)"/g)].map((m) => m[1]);
  const after = (id) => ids[ids.indexOf(id) + 1];
  assert.equal(after('start-controls'), 'start-graphics');
  assert.equal(after('start-graphics'), 'start-sound'); assert.equal(after('start-sound'), 'start-help');
  assert.equal(after('pause-graphics'), 'pause-sound'); assert.equal(after('pause-sound'), 'pause-menu');
  assert.ok(html.includes('id="graphics"') && html.includes('id="sound"'));
});

test('wall shader: gradients only where every point takes them', () => {
  // inside a branch, Direct3D (every browser on Windows) would work out both sides of it for every point
  const f = makeAirwayMaterial().fragmentShader.replace(/\/\/.*$/gm, '');
  for (const name of ['float vnoise', 'vec4 tint', 'float capillaries', 'float beads', 'Wall treeWall', 'Wall upperWall']) {
    const a = f.indexOf(`${name}(`), body = f.slice(a, f.indexOf('\n}', a));
    assert.ok(a > 0 && body.length > 40, `${name} found`);
    assert.doesNotMatch(body, /fwidth|dFd[xy]|\btexture\(|texture2D\(/, `${name} takes no gradient`);
  }
});

test('wall noise: the same lattice every time, evenly spread, each point carrying its neighbours', () => {
  const { data, width: n } = noiseTexture().image, again = noiseTexture().image.data;
  assert.deepEqual(data, again);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i];
  assert.ok(Math.abs(sum / (data.length / 4) - 127.5) < 1);
  const v = (x, y, z, c = 0) => data[4 * ((x % n) + n * ((y % n) + n * (z % n))) + c];
  for (const [x, y, z] of [[0, 0, 0], [63, 5, 9], [12, 63, 63], [63, 63, 1]]) {
    assert.equal(v(x, y, z, 1), v(x + 1, y, z)); assert.equal(v(x, y, z, 2), v(x, y + 1, z)); assert.equal(v(x, y, z, 3), v(x + 1, y + 1, z));
  }
});
