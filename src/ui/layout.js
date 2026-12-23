// Where things go in the window: the scope's picture first, as large as the window lets it be, then the outside view
// and the learning points beside it on the dark background, never over it (feedback 23/12/2026).
//
// Wide windows: the panel stands along the right edge, and the outside view and learning points share a column at the
// left. The picture is centred in what is left, and steps aside only as far as that column needs.
// Tall windows (about as high as wide, or higher): the panel lies along the bottom, with the outside view and the
// learning points in a strip between it and the picture.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const RING = 24;  // px outside the picture that the clock ring and its marker take
const EDGE = 12, GAP = 14; // px
const LEARN_W = [220, 300, 400]; // px, the text column: narrowest, wide enough to read well, widest

export const isTall = (W, H) => W / Math.max(1, H) < 1.05;

/**
 * W, H: the canvas (above the bottom bar), CSS px. panel: the panel's width (wide) or height (tall).
 * map: the outside view's size factor, 0 when it is off. learn: the learning points are on. left: px taken at the
 * left edge (the debug panel). Returns { circle: { cx, cy, r }, ov: { x, y, w, h } or null (y from the canvas bottom),
 * learn: { x, y, w, h } or null (y from the top) }.
 */
export function arrange({ W, H, tall, panel, map = 0, learn = false, left = 0 }) {
  return tall ? tallWindow(W, H, panel, map, learn) : wideWindow(W, H, panel, map, learn, left);
}

function wideWindow(W, H, panel, map, learn, left) {
  const A = Math.max(120, W - panel - left);
  let ov = null, col = 0;
  if (map) {
    const w = Math.min(clamp(W * 0.18, 150, 240) * map, A * 0.45);
    // room is kept for the learning points above it
    const h = Math.min(w * 1.3, H * (map > 1 ? 0.85 : learn ? 0.4 : 0.45), H - 2 * EDGE - (learn ? GAP + Math.max(130, H * 0.35) : 0));
    ov = { x: left + EDGE, y: EDGE, w: Math.round(w), h: Math.round(Math.max(80, h)) };
    col = EDGE + ov.w + EDGE;
  }
  // the text gets a good width where the picture can step aside for it, and a narrow one where it would have to shrink
  if (learn) col = Math.max(col, 2 * EDGE + Math.min(LEARN_W[0], A * 0.24), Math.min(2 * EDGE + LEARN_W[1], A - H));
  const r = Math.max(60, Math.min(H / 2, (A - col) / 2) - RING);
  const cx = left + clamp(Math.max(A / 2, col + r + RING), 0, Math.max(A / 2, A - r - RING));
  const room = cx - r - RING - left - 2 * EDGE; // px beside the picture
  return {
    circle: { cx, cy: H / 2, r }, ov,
    learn: learn ? { x: left + EDGE, y: EDGE, w: Math.round(clamp(room, 100, LEARN_W[2])), h: Math.round(H - 2 * EDGE - (ov ? ov.h + GAP : 0)) } : null,
  };
}

function tallWindow(W, H, panel, map, learn) {
  const free = Math.max(120, H - panel), any = map || learn;
  let strip = any ? Math.min(clamp(H * 0.2, 130, 240) * Math.max(1, map), free * 0.45) : 0;
  const r = Math.max(60, Math.min(W / 2, (free - strip) / 2) - RING);
  // height that the picture cannot use goes to the strip
  if (any) strip = clamp(free - 2 * (r + RING), strip, Math.max(strip, H * 0.4));
  const h = Math.round(strip - EDGE), w = map ? Math.round(clamp(h / 1.2, 140, learn ? W * 0.45 : W - 2 * EDGE)) : 0;
  const x = EDGE + (map ? w + GAP : 0);
  return {
    circle: { cx: W / 2, cy: (free - strip) / 2, r },
    ov: map ? { x: EDGE, y: panel + EDGE / 2, w, h } : null,
    learn: learn ? { x, y: Math.round(free - strip + EDGE / 2), w: Math.round(W - x - EDGE), h } : null,
  };
}

// ---------------------------------------------------------------- what the trainee has opened and closed
const PANEL_KEY = 'bronchsim.panel';

/** { folds: { id: open }, keys: legend in full, or undefined } as kept on this computer. */
export function loadPanel(store = localStorage) {
  const out = { folds: {}, keys: undefined };
  try {
    const p = JSON.parse(store.getItem(PANEL_KEY) || 'null') || {};
    for (const [id, open] of Object.entries(p.folds || {})) if (typeof open === 'boolean') out.folds[id] = open;
    if (typeof p.keys === 'boolean') out.keys = p.keys;
  } catch { /* nothing kept, or not readable */ }
  return out;
}

export function savePanel(p, store = localStorage) {
  try { store.setItem(PANEL_KEY, JSON.stringify(p)); } catch { /* private window: it lasts until it closes */ }
}

/** The legend shows every key where the window can spare the lines it takes, unless the trainee has chosen. */
export const keysOpen = (p, W, H) => p.keys ?? H >= (W < 1400 ? 1200 : 900);
