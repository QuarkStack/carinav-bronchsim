// Graphics settings: how much of the picture is drawn, so a laptop can trade looks for speed (feedback 22/12/2026).
// Kept in this browser under their own key, apart from the controls, so each computer has its own. No page elements
// here: ui/graphics-dialog.js is the menu, and EndoscopeView.setQuality() draws by them.

export const GRAPHICS_KEY = 'bronchsim.graphics';

/**
 * What each preset sets, slowest last. sharp: points drawn per screen point along a line (0.7 draws half as many
 * points as 1); detail: how much of the wall is drawn, 2 full, 1 simple, 0 plain; edges: samples per point for edge
 * smoothing; glare: the soft halo round bright highlights.
 */
export const PRESETS = {
  low: { sharp: 0.6, detail: 0, edges: 2, glare: false },
  medium: { sharp: 0.8, detail: 1, edges: 4, glare: true },
  high: { sharp: 1, detail: 2, edges: 4, glare: true },
  ultra: { sharp: 1.4, detail: 2, edges: 4, glare: true },
};
export const PRESET_NAMES = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
export const SHARP_MIN = 0.4, SHARP_MAX = 1.6;
const PICTURE = Object.keys(PRESETS.high);

/** drops: water and mucus on the lens; cap: frames a second at most (0: as the screen); showFps; hinted: told once. */
export const graphicsDefaults = () => ({ ...PRESETS.high, drops: true, cap: 0, showFps: false, hinted: false });

/** Settings from whatever was stored: anything missing or out of range takes the default. */
export function cleanGraphics(raw) {
  const g = graphicsDefaults(), o = raw && typeof raw === 'object' ? raw : {};
  if (Number.isFinite(o.sharp)) g.sharp = Math.min(SHARP_MAX, Math.max(SHARP_MIN, o.sharp));
  if ([0, 1, 2].includes(o.detail)) g.detail = o.detail;
  if ([0, 2, 4].includes(o.edges)) g.edges = o.edges;
  if ([0, 30, 60].includes(o.cap)) g.cap = o.cap;
  for (const k of ['glare', 'drops', 'showFps', 'hinted']) if (typeof o[k] === 'boolean') g[k] = o[k];
  return g;
}

export function loadGraphics(store = globalThis.localStorage) {
  try { return cleanGraphics(JSON.parse(store.getItem(GRAPHICS_KEY) || 'null')); } catch { return graphicsDefaults(); }
}
export function saveGraphics(g, store = globalThis.localStorage) {
  try { store.setItem(GRAPHICS_KEY, JSON.stringify(g)); } catch { /* private window: the settings last until it closes */ }
}

/** The preset these settings amount to, or 'custom'. */
export function presetOf(g) {
  return Object.keys(PRESETS).find((p) => PICTURE.every((k) => PRESETS[p][k] === g[k])) || 'custom';
}
export function applyPreset(g, name) { if (PRESETS[name]) Object.assign(g, PRESETS[name]); return g; }

/** Whether the frame at `now` (ms) is drawn, given when the last one was and the cap: 1.5 ms of slack, as screens drift. */
export function frameDue(now, last, cap) { return !cap || now - last >= 1000 / cap - 1.5; }

/**
 * The preset to use, from the time each takes to draw a frame ({ low: ms, ... }): the best-looking one that leaves a
 * quarter of a sixtieth of a second for everything else; failing that, a quarter of a thirtieth; failing that, Low.
 */
export function choosePreset(ms) {
  const order = Object.keys(PRESETS).reverse();
  for (const fps of [60, 30]) {
    const p = order.find((k) => Number.isFinite(ms[k]) && ms[k] <= (0.75 * 1000) / fps);
    if (p) return { preset: p, fps };
  }
  return { preset: 'low', fps: 0 };
}

/**
 * How long each preset takes on this computer. apply(picture): switch to it; draw(): one whole frame; finish(): wait
 * until the graphics card has drawn everything asked of it; now(): ms; rest(): let the page breathe; onStep(name).
 * The first frames at each preset are thrown away: the card compiles the new wall and wakes up from saving power.
 */
export async function speedTest({ apply, draw, finish, now, rest, onStep = () => {}, minMs = 220, minFrames = 5, warmMs = 120 }) {
  const out = {};
  for (const name of Object.keys(PRESETS)) {
    onStep(name);
    await rest();
    apply(PRESETS[name]);
    draw(); finish();
    for (let t = now(); now() - t < warmMs;) { draw(); finish(); }
    let n = 0;
    const t0 = now();
    // a few frames at a time, then wait for them, as in a run, where one is drawn while the next is prepared
    do { draw(); if (++n % 3 === 0) finish(); } while (n < minFrames || now() - t0 < minMs);
    finish();
    out[name] = (now() - t0) / n;
  }
  return out;
}
