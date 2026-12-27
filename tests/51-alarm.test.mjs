// The monitor's alarms (0.31.0): when each starts and stops, what its banner says, the silence button, and how the chimes sound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALARM, MonitorAlarm } from '../src/scope/alarm.js';
import { Oxygen } from '../src/scope/oxygen.js';
import { CHIMES, Machines, chime } from '../src/audio/machines.js';
import { Sounds } from '../src/audio/sounds.js';

/** An alarm, and a hand to run it: go(spo2, s) keeps the reading there for that long, 60 frames a second. */
function monitor() {
  const A = new MonitorAlarm(); let n = 0;
  A.step(0, 97);
  return { A, go(spo2, s) { for (let k = Math.round(60 * s); k > 0; k--) A.step(++n / 60, spo2); return A; } };
}

test('yellow after 10 s under 90%, red after 5 s under 80%, and not at the limits themselves', () => {
  for (const k in ALARM) assert.ok(ALARM[k].basis && ALARM[k].note, k);
  const { A, go } = monitor();
  go(90, 60); assert.equal(A.on, null, '90% is not under 90%');
  go(89, 9.9); assert.equal(A.on, null); go(89, 0.2); assert.equal(A.on, 'medium'); assert.equal(A.heard, 'medium');
  go(80, 60); assert.equal(A.on, 'medium'); go(79, 4.9); assert.equal(A.on, 'medium'); go(79, 0.2); assert.equal(A.on, 'high');
});

test('with the cords left shut both alarms are heard before the run ends', () => {
  const O = new Oxygen(), A = new MonitorAlarm(), heard = { medium: 0, high: 0 };
  for (let t = 0; O.spo2 > O.set.endsSpo2; t += 1 / 60) { O.step(1 / 60, 0); A.step(t, O.spo2); if (A.heard) heard[A.heard] += 1 / 60; assert.ok(t < 200); }
  assert.ok(heard.medium > 10 && heard.high > 3, JSON.stringify(heard));
});

test('a dip that is over within 10 s sets nothing off, and the count starts again', () => {
  const { A, go } = monitor();
  go(88, 9); go(90, 0.1); go(88, 9); assert.equal(A.on, null); assert.equal(A.banner, null);
  go(88, 1.2); assert.equal(A.on, 'medium');
});

test('time under 80% counts for the yellow alarm too', () => {
  const { A, go } = monitor();
  go(85, 6); go(79, 4.1); assert.equal(A.on, 'medium'); go(79, 1); assert.equal(A.on, 'high');
});

test('each stops after 3 s without a break out of its zone; from red it goes back to yellow', () => {
  const { A, go } = monitor();
  go(78, 11); assert.equal(A.on, 'high');
  go(81, 2.9); go(79, 0.5); go(81, 2.9); assert.equal(A.on, 'high'); go(81, 0.2); assert.equal(A.on, 'medium');
  go(90, 2.9); assert.equal(A.on, 'medium'); go(90, 0.2); assert.equal(A.on, null);
});

test('the banner gives the lowest reading and the limit, red in place of yellow, and stays until it is tapped', () => {
  const { A, go } = monitor();
  go(88, 5); go(86, 6); go(87, 1); assert.deepEqual(A.banner, { level: 'medium', low: 86, below: 90 });
  go(77, 11); assert.deepEqual(A.banner, { level: 'high', low: 77, below: 80 });
  go(76, 1); assert.equal(A.banner.low, 76);
  go(97, 300); assert.equal(A.on, null); assert.deepEqual(A.banner, { level: 'high', low: 76, below: 80 }, 'long after');
  A.clear(); assert.equal(A.banner, null, 'one tap clears it'); A.clear();
  go(88, 11); assert.deepEqual(A.banner, { level: 'medium', low: 88, below: 90 }, 'a new fall has its own lowest reading');
  A.clear(); go(87, 5); assert.equal(A.banner, null, 'tapped while the alarm is on: it does not come back by itself'); assert.equal(A.heard, 'medium', 'and the alarm goes on');
});

test('a red banner tapped once only the yellow alarm is left gives way to the yellow one', () => {
  const { A, go } = monitor();
  go(78, 11); go(85, 4); assert.equal(A.on, 'medium'); assert.equal(A.banner.level, 'high');
  A.clear(); assert.deepEqual(A.banner, { level: 'medium', low: 78, below: 90 }); A.clear(); assert.equal(A.banner, null);
});

test('silence lasts 2 minutes, or until the red alarm starts; a second press ends it', () => {
  let { A, go } = monitor();
  A.silence(); assert.equal(A.silentS, 0, 'nothing to silence');
  go(88, 11); A.silence(); assert.equal(A.heard, null); assert.equal(A.on, 'medium'); assert.ok(A.banner);
  go(88, 119.9); assert.equal(A.heard, null); go(88, 0.2); assert.equal(A.heard, 'medium');
  A.silence(); go(78, 4.9); assert.equal(A.heard, null); go(78, 0.2); assert.equal(A.heard, 'high', 'a higher alarm breaks it');
  A.silence(); go(84, 5); assert.equal(A.on, 'medium'); assert.equal(A.heard, null, 'a lower one does not');
  A.silence(); assert.equal(A.heard, 'medium');
  ({ A, go } = monitor()); go(88, 11); A.silence(); go(97, 10); go(88, 11); assert.equal(A.on, 'medium'); assert.equal(A.heard, null, 'nor the same one again');
});

test('it stands still when the run does', () => {
  const A = new MonitorAlarm();
  for (let k = 0; k < 6000; k++) A.step(12, 85);
  assert.equal(A.on, null); A.step(20, 85); A.step(22.1, 85); assert.equal(A.on, 'medium');
});

/** The strength of hz in x. */
const at = (x, sr, hz) => { let a = 0, b = 0; for (let i = 0; i < x.length; i++) { const w = (2 * Math.PI * hz * i) / sr; a += x[i] * Math.cos(w); b += x[i] * Math.sin(w); } return Math.hypot(a, b); };

test('the chimes have the notes, the overtones and the bell shape that were measured', () => {
  const sr = 44100;
  for (const [level, over, len] of [['medium', { 2: 0.244, 3: 0.858, 5: 0.197 }, 1.06], ['high', { 3: 0.276, 5: 0.053 }, 0.64]]) {
    const x = chime(level, sr), { hz, everyS } = CHIMES[level], one = at(x, sr, hz);
    for (const [n, k] of Object.entries(over)) assert.ok(Math.abs(at(x, sr, n * hz) / one - k) < 0.02, `${level} x${n}`);
    const rms = (s) => { let e = 0; const i0 = Math.round((s - 0.01) * sr), n = Math.round(0.02 * sr); for (let i = i0; i < i0 + n; i++) e += x[i] * x[i]; return Math.sqrt(e / n); };
    assert.ok(rms(0.3) / rms(0.03) > 0.4 && rms(0.3) / rms(0.03) < 0.7, 'it dies away'); assert.ok(rms(len) < 0.25 * rms(0.03));
    let most = 0; for (const s of x) most = Math.max(most, Math.abs(s)); assert.ok(most > 0.999 && most <= 1.000001); assert.ok(x[0] === 0 && Math.abs(x.at(-1)) < 0.001, 'no click');
    assert.ok(x.length / sr < everyS, 'over before the next');
  }
  assert.ok(Math.abs(CHIMES.high.hz / CHIMES.medium.hz - 2) < 0.001, 'an octave apart'); assert.ok(Math.abs(CHIMES.medium.everyS / CHIMES.high.everyS - 2) < 0.01);
});

test('they come at an even beat whatever the frame rate, a change is heard at once, and silence cuts them off', () => {
  const started = [], param = () => ({ value: 0, last: null, setTargetAtTime(v) { this.last = v; } }), node = () => ({ gain: param(), frequency: param(), Q: param(), connect: (to) => to, start(t) { if (this.buffer && this.buffer.hz) started.push([t, this.buffer.n]); }, stop() {} });
  const ctx = { state: 'running', currentTime: 1, sampleRate: 8000, createBuffer: (c, n) => ({ n, hz: true, getChannelData: () => new Float32Array(n) }), createBufferSource: node, createBiquadFilter: node, createGain: node };
  const M = new Machines(ctx, { suction: {}, monitor: {}, room: {} }, () => 0.5), S = new Sounds({ on: true, volume: 0.7 }); Object.assign(S, { ctx, machines: M }); started.length = 0;
  const run = (level, s, fps) => { for (let k = 0; k < s * fps; k++) { S.alarm(level); ctx.currentTime += 1 / fps; } };
  run('medium', 10, 23); assert.equal(started.length, 5); for (let i = 1; i < 5; i++) assert.ok(Math.abs(started[i][0] - started[i - 1][0] - 2.04) < 1e-9);
  const was = started.length, now = ctx.currentTime, last = M._rung; run('high', 5, 60); assert.ok(started[was][0] - now < 0.02); assert.equal(last.gain.last, 0); assert.equal(started.length - was, 5);
  const ring = M._rung; S.alarm(null); assert.equal(ring.gain.last, 0); const n = started.length; run(null, 5, 60); assert.equal(started.length, n);
  S.set.on = false; run('high', 3, 60); assert.equal(started.length, n, 'sound off'); new Sounds({ on: true }).alarm('high'); // (before the page may be heard)
});
