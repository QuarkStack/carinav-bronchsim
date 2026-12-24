// What is heard of the patient, coughs and the stridor of a laryngospasm: where each recording lies in the one file, which is
// played when, how it follows the cords, and what is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SIM, readJSON, anatomy } from './helpers.mjs';
import { crow, Sounds, SOUND_KEY, loadSound, pickClip, saveSound, soundDefaults } from '../src/audio/sounds.js';
import { Patient } from '../src/scope/patient.js';
import { RESERVED_KEYS } from '../src/input/settings.js';

const list = readJSON('audio/patient.json');
const wav = fs.readFileSync(path.join(SIM, 'audio', list.file));

test('the recordings lie one after the other in the file, first coughs, later ones and stridor, with silence between', () => {
  assert.equal(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 12), 'RIFFWAVE');
  assert.equal(wav.readUInt16LE(22), 1, 'one channel'); assert.equal(wav.readUInt16LE(34), 16);
  const rate = wav.readUInt32LE(24), at = wav.indexOf('data') + 8, n = wav.readUInt32LE(at - 4) / 2, x = (i) => wav.readInt16LE(at + 2 * i) / 32768;
  const loudest = (from, to) => { let m = 0; for (let i = Math.max(0, Math.round(from * rate)); i < Math.min(n, Math.round(to * rate)); i++) m = Math.max(m, Math.abs(x(i))); return m; };
  assert.deepEqual(['first', 'later', 'stridor'].map((kind) => list.clips.filter((c) => c.kind === kind).length), [2, 4, 3]); assert.equal(list.clips.length, 9);
  let end = 0;
  for (const c of list.clips) {
    const breath = c.kind === 'stridor';
    assert.ok(c.at > end + 0.05 && c.s > (breath ? 1 : 0.25) && c.s < (breath ? 1.8 : 0.8), JSON.stringify(c));
    assert.equal(loudest(end, c.at - 0.002), 0, 'nothing between them'); assert.ok(loudest(c.at, c.at + c.s) > 0.2 && loudest(c.at, c.at + c.s) < 1);
    assert.ok(loudest(c.at, c.at + (breath ? 0.4 : 0.12)) > 0.5 * loudest(c.at, c.at + c.s), 'it starts at once');
    end = c.at + c.s;
  }
  assert.ok(end < n / rate);
});

test('by chance, but never the one before it again while there is another', () => {
  const clips = list.clips; let u = 0.3; const rand = () => { u = (u * 997.13 + 0.317) % 1; return u; };
  for (const kind of ['first', 'later', 'stridor']) {
    let was = -1; const seen = new Set();
    for (let k = 0; k < 200; k++) { const i = pickClip(clips, kind, was, rand); assert.equal(clips[i].kind, kind); assert.notEqual(i, was); seen.add(i); was = i; }
    assert.equal(seen.size, clips.filter((c) => c.kind === kind).length, 'each of them comes up');
  }
  assert.equal(pickClip([{ kind: 'first' }], 'first', 0, rand), 0, 'the only one there is'); assert.equal(pickClip([], 'first', -1, rand), -1);
});

test('the settings are kept, and what cannot be used is left out', () => {
  const store = { v: {}, getItem(k) { return this.v[k] ?? null; }, setItem(k, x) { this.v[k] = x; } };
  assert.deepEqual(loadSound(store), soundDefaults()); assert.equal(soundDefaults().on, true);
  saveSound({ on: false, volume: 0.25 }, store); assert.deepEqual(loadSound(store), { on: false, volume: 0.25 });
  for (const [kept, want] of [['{"volume":7}', { on: true, volume: 1 }], ['{"on":"no","volume":"loud"}', soundDefaults()], ['nonsense', soundDefaults()]]) { store.v[SOUND_KEY] = kept; assert.deepEqual(loadSound(store), want); }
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
