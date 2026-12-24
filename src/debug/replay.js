// Binary replays: one quantised control frame per tick (8 bytes), run-length encoded because most ticks repeat
// the last one. Layout: 'BSRP', uint32 header length, UTF-8 JSON header, then runs of [uint16 count, frame].
// Frame: int16 advance*1024, int16 roll*1024 (rad), int16 lever*1024, uint8 suction*255, uint8 buttons (the low seven
// BTN bits, with the lignocaine in place of the labels button and the jaw thrust in place of the outside view's, and in
// the top one the saline flush). Older files had buttons there that did nothing in a run, which are dropped when they are
// read: the clock ring's in the top bit up to version 1 (22/12/2026), the labels button up to version 2 (23/12/2026), the
// outside view's up to version 3 (24/12/2026).
// IndexedDB keeps the last 50 replays; run summaries live in localStorage ("bronchsim.runs").

import { BTN } from '../input/control-frame.js';

const MAGIC = [0x42, 0x53, 0x52, 0x50];
const FRAME = 8, RUN = 2 + FRAME;
export const REPLAY_VERSION = 4;
const LOW = 0x7f & ~(BTN.labels | BTN.overview), SPRAY = BTN.labels, JAW = BTN.overview, FLUSH = 0x80;

function packFrame(f, dv, o) {
  dv.setInt16(o, Math.round(f.advance * 1024), true);
  dv.setInt16(o + 2, Math.round(f.roll * 1024), true);
  dv.setInt16(o + 4, Math.round(f.lever * 1024), true);
  dv.setUint8(o + 6, Math.round((f.suction || 0) * 255));
  dv.setUint8(o + 7, (f.buttons & LOW) | (f.buttons & BTN.spray ? SPRAY : 0) | (f.buttons & BTN.jaw ? JAW : 0) | (f.buttons & BTN.flush ? FLUSH : 0));
}
function unpackFrame(dv, o, version = REPLAY_VERSION) {
  const b = dv.getUint8(o + 7);
  return {
    advance: dv.getInt16(o, true) / 1024, roll: dv.getInt16(o + 2, true) / 1024, lever: dv.getInt16(o + 4, true) / 1024,
    suction: dv.getUint8(o + 6) / 255, buttons: (b & LOW) | (version >= 2 && b & FLUSH ? BTN.flush : 0) | (version >= 3 && b & SPRAY ? BTN.spray : 0) | (version >= 4 && b & JAW ? BTN.jaw : 0),
  };
}
const SCRATCH = new DataView(new ArrayBuffer(FRAME));
/** A frame as the physics reads it back from a replay (quantised), without recording it. */
export function quantFrame(frame) { packFrame(frame, SCRATCH, 0); return unpackFrame(SCRATCH, 0); }
const same = (a, b) => a && b && a.advance === b.advance && a.roll === b.roll && a.lever === b.lever && a.suction === b.suction && a.buttons === b.buttons;

export class ReplayRecorder {
  constructor(header) {
    this.header = { format: 'bronchsim-replay', version: REPLAY_VERSION, ...header };
    this.runs = []; // [count, frame]
    this.ticks = 0;
  }
  push(frame) {
    // store the frame exactly as the physics will read it back
    packFrame(frame, SCRATCH, 0);
    const q = unpackFrame(SCRATCH, 0);
    const last = this.runs[this.runs.length - 1];
    if (last && last[0] < 65535 && same(last[1], q)) last[0]++;
    else this.runs.push([1, q]);
    this.ticks++;
    return q;
  }
  toBuffer(extra = {}) {
    const head = new TextEncoder().encode(JSON.stringify({ ...this.header, ...extra, ticks: this.ticks }));
    const buf = new ArrayBuffer(8 + head.length + this.runs.length * RUN);
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    u8.set(MAGIC, 0);
    dv.setUint32(4, head.length, true);
    u8.set(head, 8);
    let o = 8 + head.length;
    for (const [count, f] of this.runs) { dv.setUint16(o, count, true); packFrame(f, dv, o + 2); o += RUN; }
    return buf;
  }
}

export function readReplay(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  for (let i = 0; i < 4; i++) if (u8[i] !== MAGIC[i]) throw new Error('not a bronch-sim replay');
  const hl = dv.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
  const runs = [];
  for (let o = 8 + hl; o + RUN <= buf.byteLength; o += RUN) runs.push([dv.getUint16(o, true), unpackFrame(dv, o + 2, header.version || 1)]);
  return { header, runs };
}

/** Iterate frames of a parsed replay. */
export function* replayFrames(replay) {
  for (const [count, f] of replay.runs) for (let i = 0; i < count; i++) yield f;
}

// ---------------------------------------------------------------- storage (browser only)
const DB = 'bronchsim', STORE = 'replays', RUNS_KEY = 'bronchsim.runs', CAP = 50;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveRun(id, summary, header, buffer) {
  const runs = loadRunSummaries();
  runs.push({ id, date: new Date().toISOString(), header, summary });
  try { localStorage.setItem(RUNS_KEY, JSON.stringify(runs)); } catch { /* storage full: keep going */ }
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ id, date: Date.now(), buffer });
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
  // prune the oldest replays beyond the cap; their summaries stay
  const all = await new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
  if (all.length > CAP) {
    all.sort((a, b) => a.date - b.date);
    const tx = db.transaction(STORE, 'readwrite');
    for (const r of all.slice(0, all.length - CAP)) tx.objectStore(STORE).delete(r.id);
  }
}

export async function loadReplay(id) {
  const db = await openDb();
  return new Promise((resolve) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result ? req.result.buffer : null);
    req.onerror = () => resolve(null);
  });
}

export function loadRunSummaries() {
  try { return JSON.parse(localStorage.getItem(RUNS_KEY) || '[]'); } catch { return []; }
}
