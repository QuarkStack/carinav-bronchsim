// Graphics settings (22/12/2026): presets, what is kept in the browser, the frame limit, the speed test and its
// choice; the menu's buttons where they were asked for; and the wall shader's rule that keeps it fast on Windows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GRAPHICS_KEY, PRESETS, SHARP_MAX, graphicsDefaults, cleanGraphics, loadGraphics, saveGraphics, presetOf, applyPreset,
  frameDue, choosePreset, speedTest,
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

test('speed test: times each preset without its warm-up, and chooses the best that keeps up', async () => {
  // a pretend graphics card: the first frame at a preset also compiles for 400 ms, and drawing is only felt on finish()
  const cost = { low: 3, medium: 7, high: 11, ultra: 21 };
  let clock = 0, owed = 0, at = null, fresh = false;
  const steps = [];
  const ms = await speedTest({
    apply: (p) => { at = Object.keys(PRESETS).find((k) => PRESETS[k] === p); fresh = true; },
    draw: () => { owed += cost[at] + (fresh ? 400 : 0); fresh = false; },
    finish: () => { clock += owed; owed = 0; },
    now: () => clock, rest: async () => { clock += 30; }, onStep: (n) => steps.push(n),
  });
  assert.deepEqual(steps, ['low', 'medium', 'high', 'ultra']);
  for (const k of steps) assert.ok(Math.abs(ms[k] - cost[k]) < 0.05, `${k}: ${ms[k]} ms`);
  assert.deepEqual(choosePreset(ms), { preset: 'high', fps: 60 });
  assert.deepEqual(choosePreset({ low: 9, medium: 14, high: 24, ultra: 50 }), { preset: 'low', fps: 60 });
  assert.deepEqual(choosePreset({ low: 14, medium: 24, high: 40, ultra: 90 }), { preset: 'medium', fps: 30 });
  assert.deepEqual(choosePreset({ low: 60, medium: 90, high: 200, ultra: 400 }), { preset: 'low', fps: 0 });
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
