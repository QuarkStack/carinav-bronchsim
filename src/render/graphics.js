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

/** Counts frames as they come: the average rate, and the rate of the slowest second. add(now in ms) while it counts, skip() while not. */
export class FrameMeter {
  constructor() { this.gaps = []; this.last = null; }

  add(now) { if (this.last !== null) this.gaps.push(now - this.last); this.last = now; }
  skip() { this.last = null; }

  /** { avg, low } in frames a second; low: the slowest stretch of a second or a little more. */
  result() {
    const g = this.gaps, sum = g.reduce((a, b) => a + b, 0);
    if (!(sum > 0)) return { avg: 0, low: 0 };
    const avg = (1000 * g.length) / sum;
    let low = avg, from = 0, t = 0;
    for (let i = 0; i < g.length; i++) {
      t += g[i];
      while (t - g[from] >= 1000) t -= g[from++];
      if (t >= 1000) low = Math.min(low, (1000 * (i - from + 1)) / t);
    }
    return { avg, low };
  }
}

/**
 * The preset to use, from the speed test ({ low: { avg, low }, ... }): the best-looking one that holds 60 frames a second,
 * failing that 30, failing that Low. To hold it is to average 92% of it with no second under 80%, as a few late frames do
 * not show. A screen that draws fewer than 60 a second itself (some do on battery) gives Low and Medium the same rate:
 * then that rate stands in for 60.
 */
export function choosePreset(r) {
  const order = Object.keys(PRESETS).reverse(), { low: a, medium: b } = r;
  const screen = a && b && a.avg < 55 && a.avg > 40 && b.avg > 0.97 * a.avg ? a.avg : 60;
  for (const fps of [screen, 30]) {
    const p = order.find((k) => r[k] && r[k].avg >= 0.92 * fps && r[k].low >= 0.8 * fps);
    if (p) return { preset: p, fps: Math.round(fps) };
  }
  return { preset: 'low', fps: 0 };
}
