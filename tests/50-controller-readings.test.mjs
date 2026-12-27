// The controller's readings in the debug panel (0.30.0): every row says something, a turned-round axis is counted, and the log keeps the last minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GyroRoll } from '../src/input/gyro-roll.js';
import { READINGS, readingText, readController, ControllerLog, LOG_EVERY, LOG_ROWS } from '../src/debug/gyro-readings.js';

const pad = (G, o = {}) => ({ connected: true, stale: false, reports: 0, gyroEnabled: true, rollFrozen: false, asked: 0.2, gyro: G, state: { gyro: [0.1, -0.2, 0.3], acc: [0, 0, 1], gyroRaw: [1, 2, 3], accRaw: [4, 5, 6], lx: 0, ly: 0, rx: 0, ry: 0.5, l2: 0, r2: 1 }, ...o });

test('every row has text, flat on the desk says the roll is held, and with no controller there is none', () => {
  const G = new GyroRoll({ gyroSigns: [1, 1, 1] }), ds = pad(G);
  for (let k = 0; k < 500; k++) G.update([0.1, -0.2, 0.3], [0, 0, 1], k * 12000);
  const t = readingText(ds, 250);
  for (const [k, label, tip] of READINGS) assert.ok(t[k] && !/NaN|undefined/.test(t[k]) && label && tip, `${k}: ${t[k]}`);
  assert.equal(Object.keys(t).length, READINGS.length);
  assert.match(t.cFace, /held/); assert.match(t.cSigns, /\+ {2}\+ {2}\+/); assert.equal(t.cFlips, '0'); assert.ok(readController(ds).off < 1);
  assert.equal(readingText({ ...ds, state: null }), null); assert.equal(readingText({ ...ds, connected: false }), null);
});

test('an axis whose known direction is turned round is counted, with which and when', () => {
  const G = new GyroRoll({ gyroSigns: [1, 1, -1] }), DEG = Math.PI / 180; let a = 0;
  for (let k = 0; k < 1500; k++) { const w = 60 * Math.sin(k / 80); a += (w * DEG) / 250; G.update([0, 0, w], [Math.sin(a), Math.cos(a), 0], k * 12000); }
  assert.equal(G.flips, 1); assert.equal(G.lastFlip.axis, 2); assert.match(readingText(pad(G)).cFlips, /^1: roll, \d+ s ago$/);
});

test('the log keeps the last rows in order', () => {
  const G = new GyroRoll({ gyroSigns: [1, 1, 1] }), ds = pad(G), log = new ControllerLog();
  for (let k = 1; k <= LOG_EVERY * (LOG_ROWS + 5); k++) { ds.reports = k; if (k % LOG_EVERY === 0) G.update([0, 0, 0], [0, 1, 0], k * 12000); log.note(ds); }
  const rows = log.csv().trim().split('\n'); assert.equal(log.size, LOG_ROWS); assert.equal(rows.length, LOG_ROWS + 1);
  const t = rows.slice(1).map((r) => Number(r.split(',')[0])); assert.ok(t.every((x, i) => i === 0 || x > t[i - 1]));
  assert.ok(rows.every((r) => r.split(',').length === rows[0].split(',').length));
});
