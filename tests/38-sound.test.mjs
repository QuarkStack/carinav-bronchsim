// What is heard of the patient, coughs and the stridor of a laryngospasm: where each recording lies in the one file, which is
// played when, how it follows the cords, and what is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SIM, readJSON, anatomy } from './helpers.mjs';
import { crow, Relief, Sounds, SOUND_KEY, loadSound, pickClip, saveSound, soundDefaults } from '../src/audio/sounds.js';
import { froth, FROTHS, Machines, suctionSound, tone } from '../src/audio/machines.js';
import { Patient } from '../src/scope/patient.js';
import { RESERVED_KEYS } from '../src/input/settings.js';

const list = readJSON('audio/patient.json');
const wav = fs.readFileSync(path.join(SIM, 'audio', list.file));

test('the recordings lie one after the other in the file, first coughs, later ones, stridor and laboured breaths, with silence between', () => {
  assert.equal(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 12), 'RIFFWAVE');
  assert.equal(wav.readUInt16LE(22), 1, 'one channel'); assert.equal(wav.readUInt16LE(34), 16);
  const rate = wav.readUInt32LE(24), at = wav.indexOf('data') + 8, n = wav.readUInt32LE(at - 4) / 2, x = (i) => wav.readInt16LE(at + 2 * i) / 32768;
  const loudest = (from, to) => { let m = 0; for (let i = Math.max(0, Math.round(from * rate)); i < Math.min(n, Math.round(to * rate)); i++) m = Math.max(m, Math.abs(x(i))); return m; };
  assert.deepEqual(['first', 'later', 'stridor', 'laboured'].map((kind) => list.clips.filter((c) => c.kind === kind).length), [2, 4, 3, 2]); assert.equal(list.clips.length, 11);
  let end = 0;
  for (const c of list.clips) {
    const both = c.kind === 'laboured', breath = both || c.kind === 'stridor';
    assert.ok(c.at > end + 0.05 && c.s > (breath ? 1 : 0.25) && c.s < (breath ? 1.8 : 0.8), JSON.stringify(c));
    assert.equal(loudest(end, c.at - 0.002), 0, 'nothing between them'); assert.ok(loudest(c.at, c.at + c.s) > 0.2 && loudest(c.at, c.at + c.s) < 1);
    if (both) { // both halves are heard, with a moment of quiet where the one becomes the other
      const all = loudest(c.at, c.at + c.s), turn = c.at + c.out;
      assert.ok(c.out > 0.5 && c.s - c.out > 0.4); assert.ok(loudest(c.at, turn) > 0.1 * all && loudest(turn, c.at + c.s) > 0.1 * all); assert.ok(loudest(turn - 0.01, turn + 0.01) < 0.03 * all);
    } else assert.ok(loudest(c.at, c.at + (breath ? 0.4 : 0.12)) > 0.5 * loudest(c.at, c.at + c.s), 'it starts at once');
    end = c.at + c.s;
  }
  assert.ok(end < n / rate);
});

test('by chance, but never the one before it again while there is another', () => {
  const clips = list.clips; let u = 0.3; const rand = () => { u = (u * 997.13 + 0.317) % 1; return u; };
  for (const kind of ['first', 'later', 'stridor', 'laboured']) {
    let was = -1; const seen = new Set();
    for (let k = 0; k < 200; k++) { const i = pickClip(clips, kind, was, rand); assert.equal(clips[i].kind, kind); assert.notEqual(i, was); seen.add(i); was = i; }
    assert.equal(seen.size, clips.filter((c) => c.kind === kind).length, 'each of them comes up');
  }
  assert.equal(pickClip([{ kind: 'first' }], 'first', 0, rand), 0, 'the only one there is'); assert.equal(pickClip([], 'first', -1, rand), -1);
});

test('the settings are kept, and what cannot be used is left out', () => {
  const store = { v: {}, getItem(k) { return this.v[k] ?? null; }, setItem(k, x) { this.v[k] = x; } };
  assert.deepEqual(loadSound(store), soundDefaults()); assert.equal(soundDefaults().on, true);
  saveSound({ on: false, volume: 0.25, monitor: 0, froth: 'wet' }, store); assert.deepEqual(loadSound(store), { ...soundDefaults(), on: false, volume: 0.25, monitor: 0, froth: 'wet' });
  for (const [kept, want] of [['{"volume":7,"room":-1,"froth":"toString"}', { ...soundDefaults(), volume: 1, room: 0 }], ['{"on":"no","volume":"loud"}', soundDefaults()], ['nonsense', soundDefaults()]]) { store.v[SOUND_KEY] = kept; assert.deepEqual(loadSound(store), want); }
  assert.deepEqual(loadSound({ getItem() { throw new Error('private window'); } }), soundDefaults());
  assert.ok(RESERVED_KEYS.KeyM, 'M turns the sound on and off');
});

/** The little of a browser's audio that Sounds uses, keeping what was asked of it. */
function fakeAudio() {
  const played = [], level = () => { const g = { gain: { value: 1, set: [], setTargetAtTime(v, t) { this.set.push([v, t]); } }, connect: (to) => to }; return g; };
  const ctx = { state: 'running', currentTime: 5, baseLatency: 0.01, outputLatency: 0.03, createGain: level, createBufferSource: () => { const s = { playbackRate: level().gain, connect: (to) => { s.to = to; return to; }, start: (t, at, len) => played.push({ t, at, len, level: s.to, rate: s.playbackRate }) }; return s; } };
  return { ctx, played, level };
}

test('a cough plays a little ahead by the time the sound takes to come out, and the one before it stops', () => {
  const { ctx, played, level } = fakeAudio(), S = new Sounds({ on: true, volume: 0.7 }, { rand: () => 0.5 });
  assert.equal(S.cough({ first: true }), false, 'nothing before the page may be heard');
  Object.assign(S, { ctx, out: level(), clips: list.clips, _heard: {} });
  assert.equal(S.cough({ first: true, k: 0.8, inS: 0.1 }), true); assert.equal(S.cough({ first: false, k: 0.7, inS: 0.1 }), true);
  const [a, b] = played, of = (p) => list.clips.find((c) => c.at === p.at);
  assert.equal(of(a).kind, 'first'); assert.equal(of(b).kind, 'later'); assert.equal(a.len, of(a).s);
  assert.ok(Math.abs(a.t - 5.07) < 1e-9); assert.equal(a.level.gain.value, 0.8); assert.deepEqual(a.level.gain.set, [[0, b.t]]);
  S.set.on = false; S.apply(); assert.equal(S.cough({ first: true }), false); assert.equal(S.out.gain.set.at(-1)[0], 0); assert.equal(played.length, 2);
});

test('stridor: one recording for each breath, that follows the cords: louder the narrower they are, until nothing gets past', () => {
  const { ctx, played, level } = fakeAudio(), S = new Sounds({ on: true, volume: 0.7 }, { rand: () => 0.5 }), last = (p) => p.level.gain.set.at(-1)[0];
  S.stridor(1, 0.35); S.hush(); assert.equal(played.length, 0, 'nothing before the page may be heard');
  Object.assign(S, { ctx, out: level(), clips: list.clips, _heard: {} });
  S.stridor(1, 0.35); S.stridor(1, 0.35); S.stridor(1, 0.3); assert.equal(played.length, 1); assert.equal(list.clips.find((c) => c.at === played[0].at).kind, 'stridor'); assert.equal(played[0].level.gain.value, 0); assert.equal(last(played[0]), 1);
  S.stridor(2, 0.08); assert.equal(played.length, 2); assert.equal(played[0].level.gain.set.at(-1)[0], 0, 'the breath before it stops'); assert.ok(last(played[1]) > 0.5 && last(played[1]) < 0.7);
  S.stridor(2, 0); assert.equal(last(played[1]), 0, 'shut'); S.stridor(3, 0); S.hush(); assert.equal(played.length, 2);
  S.stridor(4, 0.06); S.stridor(4, 0.3); const loud = last(played[2]); S.stridor(4, 0.8); assert.ok(loud === 1 && last(played[2]) < 0.4, 'and fainter as they come apart'); assert.ok(played[2].rate.set.at(-1)[0] < played[2].rate.set[0][0], 'and lower');
  S.cough({ first: true }); assert.equal(last(played[2]), 0); S.hush(); assert.equal(played[3].level.gain.set.length, 0, 'a cough goes on to its end'); assert.ok(crow(0).k === 0 && crow(1).k === 0);
});

test('every cough of a fit says when its air bursts out, the first of them as the first', () => {
  const { sdf } = anatomy(), P = new Patient({ sdf, seed: 12, coughs: 'usual' }), none = { dosed: false, gaveMl: 0, fluid: { blow() {} }, coughedOn() {} };
  assert.equal(P.burstsIn(), null);
  const rod = { n: 1, x: [0, 0, 2], s: [0], radius: [2.4], contact: [0.8] }, heard = []; let was = -1;
  for (let k = 0; k < 120 * 30 && P.count.bouts < 3; k++) {
    P.update(1 / 120, { rod, lens: { pos: [0, 0, 2] }, care: none });
    const s = P.burstsIn();
    if (s !== null && s > 0 && s <= 0.12 && was !== P.count.coughs) { was = P.count.coughs; heard.push(P.cough.first); }
  }
  assert.ok(heard.length >= P.count.coughs && heard.length <= P.count.coughs + 1 && heard[0], `${heard.length} heard of ${P.count.coughs}`);
  assert.equal(heard.filter(Boolean).length, P.count.coughs + 1 - heard.length ? P.count.bouts - 1 : heard.filter(Boolean).length);
  assert.ok(heard.filter((f) => !f).length > 0, 'and the later ones as later');
});

test('the two breaths after a laryngospasm are heard, in and out as the lungs move, each from a recording of its own', () => {
  const R = new Relief(), P = { spasm: { shut: false }, breath: { n: 3, t: 0, len: 3.8 }, cough: null }, heard = [];
  const breathes = (n, len = 3.8) => { P.breath = { n, t: 0, len }; for (; P.breath.t < len; P.breath.t += 1 / 60) { const h = R.step(P); if (h) heard.push([n, h, P.breath.t]); } };
  breathes(3); assert.equal(heard.length, 0, 'not without one');
  P.spasm.shut = true; breathes(4, 2.1); P.spasm.shut = false; breathes(4, 2.1); assert.equal(heard.length, 0, 'the breath in which the cords come apart is still the stridor');
  for (const n of [5, 6, 7, 8]) breathes(n);
  assert.deepEqual(heard.map(([n, h]) => n + h), ['5in', '5out', '6in', '6out']);
  assert.ok(heard[0][2] < 0.02 && Math.abs(heard[1][2] - 1.3) < 0.03, 'out as the lungs start to empty');
  P.spasm.shut = true; R.step(P); P.spasm.shut = false; R.step(P); P.cough = {}; P.breath.n++; assert.equal(R.step(P), null); P.cough = null; assert.equal(R.step(P), null, 'a cough ends it');
  assert.equal(new Relief().step({ spasm: null }), null);

  const { ctx, played, level } = fakeAudio(), S = new Sounds({ on: true, volume: 0.7 }, { rand: () => 0.5 });
  Object.assign(S, { ctx, out: level(), clips: list.clips, _heard: {} });
  for (const h of ['in', 'out', 'in', 'out']) S.labour(h);
  const L = list.clips.filter((c) => c.kind === 'laboured'), order = played[0].at === L[0].at ? L : [L[1], L[0]];
  assert.deepEqual(played.map((p) => [p.at, p.len]), order.flatMap((c) => [[c.at, c.out], [c.at + c.out, c.s - c.out]]), 'one recording each');
});

test('the monitor sounds lower by the same step for each 1% less, within what oximeters on sale do', () => {
  assert.ok(tone(100) >= 479 && tone(100) <= 921);
  for (let s = 99; s >= 50; s--) assert.ok(Math.abs(tone(s) / tone(s + 1) - tone(99) / tone(100)) < 1e-9);
  assert.ok(tone(90) / tone(100) > 0.72 && tone(90) / tone(100) < 0.78); assert.equal(tone(30), tone(50));
});

test('the suction hisses all the time, less the further its button is down, least when it is shut off, and never not at all', () => {
  const up = suctionSound({ q: 0 }), half = suctionSound({ q: 0.5 }), air = suctionSound({ q: 1 }), wet = suctionSound({ q: 1, much: 0.8 }), held = suctionSound({ q: 1, fold: 1 }), clogged = suctionSound({ q: 1, much: 0.1, blocked: true });
  assert.equal(up.hiss, 1); assert.ok(up.hiss > half.hiss && half.hiss > air.hiss && air.hiss > wet.hiss && wet.hiss > held.hiss && held.hiss > 0.05); assert.deepEqual(clogged, held);
  assert.ok(up.hz > air.hz && air.hz > wet.hz); assert.ok(wet.froth > 0.5); for (const s of [up, air, held, suctionSound({ q: 0, much: 1 })]) assert.equal(s.froth, 0);
  assert.equal(suctionSound({ q: 1, fold: -0.1 }).hiss, air.hiss, 'the wall springing back is not louder');
});

test('froth is a crackle of tiny bubbles without a note of its own, as loud in each kind', () => {
  let u = 0.3; const rand = () => { u = (u * 997.13 + 0.317) % 1; return u; }, sr = 16000, n = 2 * sr;
  for (const kind of Object.keys(FROTHS)) {
    const x = froth(kind, n, sr, rand); let e = 0, most = 0; for (const s of x) { e += s * s; most = Math.max(most, Math.abs(s)); }
    assert.ok(Math.abs(Math.sqrt(e / n) - 0.12) < 0.02, kind); assert.ok(most <= 1);
    // a note would show as the sound being like itself a whole number of swings later
    let alike = 0; for (let lag = Math.round(sr / 200); lag > 40; lag--) { let c = 0; for (let i = 0; i + lag < n; i += 2) c += x[i] * x[i + lag]; alike = Math.max(alike, (2 * c) / e); }
    assert.ok(alike < 0.12, `${kind}: ${alike}`);
  }
});

test('the room, the suction and the froth follow the run, and stop with it', () => {
  const param = () => ({ value: 0, last: null, setTargetAtTime(v) { this.last = v; }, setValueAtTime() {}, linearRampToValueAtTime() {} }), rings = [];
  const node = () => ({ gain: param(), frequency: param(), Q: param(), playbackRate: param(), connect: (to) => to, start() {}, stop() {} });
  const ctx = { currentTime: 1, sampleRate: 8000, createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }), createBufferSource: node, createBiquadFilter: node, createGain: node, createOscillator: () => { const o = node(); rings.push(o); return o; } };
  let u = 0.3; const M = new Machines(ctx, { suction: {}, monitor: {}, room: {} }, () => { u = (u * 997.13 + 0.317) % 1; return u; }), k = (w) => w.k;
  const run = (now, on = true, s = 2) => { for (let i = 0; i < 60 * s; i++) M.follow(1 / 60, now, on); };
  run({ q: 0, much: 0, fold: 0 }); const idle = k(M.hiss); assert.ok(k(M.air) > 0 && idle > 0 && k(M.foams) === 0);
  run({ q: 1, much: 0, fold: 0 }); assert.ok(k(M.hiss) > 0 && k(M.hiss) < 0.5 * idle && k(M.foams) === 0 && !M._loop, 'made only when it is wanted');
  run({ q: 1, much: 0.5, fold: 0 }); assert.ok(k(M.foams) > 0.2 && k(M.slurp) > 0); M.kind = 'wet'; run({ q: 1, much: 0.5, fold: 0 }); assert.equal(M._loop.kind, 'wet');
  run({ q: 0, much: 0, fold: 0, pushes: true }); assert.ok(k(M.jet) > 0);
  M.beep(97); assert.equal(M.beeps, 1);
  run(null, false); for (const w of [M.hiss, M.hum, M.slurp, M.foams, M.jet, M.air, M.draught]) assert.equal(k(w), 0);
});
