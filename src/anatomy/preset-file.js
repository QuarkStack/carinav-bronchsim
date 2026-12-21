// A private anatomy preset read from a file on this computer (for example one measured from your own CT): checked, then turned into a
// table the airway builder takes like the public one. The file never leaves the browser: it is read with the File
// API and, if kept, stored in this browser's own storage. Nothing here fetches or sends anything.
//
// Preset format (schema bronch-sim.airway-tree/1, preset "ct-study"): branches with id, parent (null for the
// trachea), length_mm, diameter_mm, direction_lps (unit vector) and, where measured, start_mm (LPS mm, main carina at
// the origin). Where start points are given, each branch runs from its parent's division to its own division, the
// mean start point of its daughters, so the carinae sit where they were measured; a branch without daughters runs
// along its own direction for its own length.

import { add, sub, scale, norm, len } from '../math.js';

export const PRESET_SCHEMA = 'bronch-sim.airway-tree/1';
export const PRESET_STORE_KEY = 'bronchsim.anatomyPreset';

const isVec = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
const isPos = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

/** Short, stable fingerprint of the preset's numbers (FNV-1a over the branch list), to match replays to a file. */
export function presetFingerprint(preset) {
  const s = JSON.stringify((preset.branches || []).map((b) => [b.id, b.parent, b.length_mm, b.diameter_mm, b.direction_lps, b.start_mm || null]));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** Check a parsed preset; returns a list of problems in plain words (empty when it can be used). */
export function checkPreset(preset) {
  const errs = [];
  if (!preset || typeof preset !== 'object') return ['not a JSON object'];
  if (preset.schema !== PRESET_SCHEMA) errs.push(`not an airway preset from this simulator (schema ${preset.schema ?? 'missing'})`);
  if (!Array.isArray(preset.branches) || !preset.branches.length) { errs.push('no branches'); return errs; }
  const ids = new Set();
  for (const b of preset.branches) {
    const id = b && b.id;
    if (typeof id !== 'string' || !id) { errs.push('a branch without an id'); continue; }
    if (ids.has(id)) errs.push(`${id} appears twice`);
    ids.add(id);
    if (!isPos(b.length_mm)) errs.push(`${id}: length_mm must be a positive number`);
    if (!isPos(b.diameter_mm)) errs.push(`${id}: diameter_mm must be a positive number`);
    if (!isVec(b.direction_lps) || len(b.direction_lps) < 0.5) errs.push(`${id}: direction_lps must be a unit vector`);
    if (b.start_mm != null && !isVec(b.start_mm)) errs.push(`${id}: start_mm must be three numbers`);
  }
  const roots = preset.branches.filter((b) => b && b.parent == null);
  if (roots.length !== 1) errs.push(`needs exactly one root branch (the trachea), found ${roots.length}`);
  for (const b of preset.branches) if (b && b.parent != null && !ids.has(b.parent)) errs.push(`${b.id}: parent ${b.parent} is not in the file`);
  return errs;
}

/**
 * Turn a checked preset into a table for airwayFromTable. Names, levels and lobes come from the public table where
 * the id matches, otherwise from the parent. Returns { table, info }.
 */
export function presetToTable(preset, refTable) {
  const errs = checkPreset(preset);
  if (errs.length) throw new Error(errs.slice(0, 4).join('; ') + (errs.length > 4 ? `; and ${errs.length - 4} more` : ''));
  const ref = Object.fromEntries((refTable?.branches || []).map((b) => [b.id, b]));
  const byId = Object.fromEntries(preset.branches.map((b) => [b.id, b]));
  const kids = {};
  for (const b of preset.branches) if (b.parent != null) (kids[b.parent] ||= []).push(b.id);
  const withStarts = preset.branches.every((b) => isVec(b.start_mm));
  // each branch's own division point (end), from its daughters' measured start points when there are any
  const end = {};
  const endOf = (id) => {
    if (end[id]) return end[id];
    const b = byId[id], ks = kids[id] || [];
    end[id] = ks.length ? scale(ks.reduce((acc, k) => add(acc, byId[k].start_mm), [0, 0, 0]), 1 / ks.length)
      : add(b.start_mm, scale(norm(b.direction_lps), b.length_mm));
    return end[id];
  };
  const order = [];
  const root = preset.branches.find((b) => b.parent == null);
  for (const stack = [root.id]; stack.length;) { const id = stack.shift(); order.push(id); stack.push(...(kids[id] || [])); }
  const unreached = preset.branches.filter((b) => !order.includes(b.id)).map((b) => b.id);
  if (unreached.length) throw new Error(`branches not joined to the trachea: ${unreached.slice(0, 4).join(', ')}`);
  const lvl = {}, lobe = {}, side = {};
  const branches = order.map((id) => {
    const b = byId[id], r = ref[id], p = b.parent;
    let dir = norm(b.direction_lps), length = b.length_mm;
    if (withStarts) {
      const from = p == null ? b.start_mm : endOf(p);
      const v = sub(endOf(id), from);
      if (len(v) > 0.5) { dir = norm(v); length = len(v); }
    }
    lvl[id] = r ? r.level : p == null ? 'trachea' : ['segmental', 'subsegmental'].includes(lvl[p]) ? 'subsegmental' : 'trunk';
    lobe[id] = r ? r.lobe : (p != null ? lobe[p] : null);
    side[id] = r ? r.side : (p != null ? side[p] : null);
    const val = (value) => ({ value, basis: 'ct', refs: ['private-preset'] });
    return {
      id, name: r ? r.name : id, parent: p ?? null, level: lvl[id], lobe: lobe[id], side: side[id],
      length_mm: val(length), diameter_mm: val(b.diameter_mm), direction_lps: val(dir),
    };
  });
  const labels = Object.fromEntries((refTable?.variants || []).map((v) => [v.id, v.label]));
  const fingerprint = presetFingerprint(preset);
  const table = {
    schema: PRESET_SCHEMA, version: `${preset.preset || 'preset'} ${preset.version || ''}`.trim(), preset: preset.preset || 'private',
    description: 'Private anatomy preset read from a file on this computer', branches, variants: [], variant_groups: [], sources: {},
  };
  const info = {
    preset: preset.preset || 'private', version: preset.version || '', fingerprint, branches: branches.length, measuredStarts: withStarts,
    patterns: (preset.variants_present || []).map((id) => labels[id] || id),
  };
  return { table, info };
}

/** Parse file text into { preset, table, info }, or throw an Error that says what is wrong. */
export function readPresetText(text, refTable) {
  let preset;
  try { preset = JSON.parse(text); } catch { throw new Error('the file is not JSON'); }
  const { table, info } = presetToTable(preset, refTable);
  return { preset, table, info };
}
