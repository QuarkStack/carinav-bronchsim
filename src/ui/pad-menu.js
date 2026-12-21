// Controller navigation for the menus and overlays (feedback 21/12/2026): the start screen, the pause menu, the
// results, the leave-the-run question, Help and Controls. The D-pad or left stick moves the selection (held, it
// repeats), left and right change a drop-down or slider, Cross presses the selected control, Circle closes where
// there is something to close, and the right stick scrolls. After controller use a [✕] sits beside the selected
// control and a [○] beside the one Circle presses, as on the name-as-you-go card; nothing shows after keys or mouse.

import { padIcon } from './pad-icons.js';

const FOCUSABLE = 'button, select, input[type=checkbox], input[type=range]';
export const REPEAT_DELAY_S = 0.4, REPEAT_EVERY_S = 0.12, SCROLL_PX_S = 1400, SCROLL_DEAD = 0.15;

/** The controls a controller can select inside root, in page order: shown, enabled, not inside anything hidden. */
export function focusables(root) {
  if (!root) return [];
  return [...root.querySelectorAll(FOCUSABLE)].filter((e) => !e.disabled && !e.closest('[hidden]') && e.getClientRects().length > 0);
}

/** Next index for a step through n items from i (wraps). */
export function stepIndex(i, n, step) {
  if (n <= 0) return -1;
  if (i < 0) return step > 0 ? 0 : n - 1;
  return (i + step + n) % n;
}

/** Scroll speed (px/s) for a right stick value: none inside the dead zone, then rising to SCROLL_PX_S. */
export function scrollRate(ry) {
  const a = Math.abs(ry || 0);
  if (a <= SCROLL_DEAD) return 0;
  return Math.sign(ry) * ((a - SCROLL_DEAD) / (1 - SCROLL_DEAD)) * SCROLL_PX_S;
}

/** Held-direction repeat: the first press acts at once, then after REPEAT_DELAY_S every REPEAT_EVERY_S. */
export class DirRepeat {
  constructor() { this.dir = null; this.t = 0; this.next = 0; }
  /** Prime with what is held now (a direction held while a menu opens does not act in it). */
  reset(dir = null) { this.dir = dir; this.t = 0; this.next = REPEAT_DELAY_S; }
  /** The direction to act on this step, or null. */
  step(dir, dt) {
    if (dir !== this.dir) { this.reset(dir); return dir; }
    if (!dir) return null;
    this.t += dt;
    if (this.t >= this.next) { this.next += REPEAT_EVERY_S; return dir; }
    return null;
  }
}

const heldDir = (pm) => (pm ? ['up', 'down', 'left', 'right'].find((k) => pm[k]) || null : null);

function fire(el, type) { el.dispatchEvent(new Event(type, { bubbles: true })); }

/** Move a drop-down by one option (skipping disabled or hidden ones); wrap: go round at the ends. */
function stepSelect(sel, step, wrap) {
  const n = sel.options.length;
  let i = sel.selectedIndex;
  for (let k = 0; k < n; k++) {
    let j = i + step;
    if (j < 0 || j >= n) { if (!wrap) return; j = (j + n) % n; }
    i = j;
    const o = sel.options[i];
    if (!o.disabled && !o.hidden) break;
  }
  if (i === sel.selectedIndex) return;
  sel.selectedIndex = i;
  fire(sel, 'input'); fire(sel, 'change');
}

function makeGlyph(doc, cls, text) {
  const g = doc.createElement('span');
  g.className = `pad-glyph cap icon ${cls}`;
  g.append(padIcon(text === '\u2715' ? 'Cross' : 'Circle', doc));
  g.setAttribute('aria-hidden', 'true');
  g.hidden = true;
  doc.body.append(g);
  return g;
}

export class PadMenu {
  constructor(doc = document) {
    this.doc = doc;
    this.key = null;
    this.sel = null;
    this.prev = {};
    this.rep = new DirRepeat();
    this.gx = makeGlyph(doc, 'pad-x', '\u2715');
    this.go = makeGlyph(doc, 'pad-o', '\u25cb');
  }

  /** Forget the selection: the next update starts again at the context's default (an overlay just opened). */
  reset() { this.key = null; }

  /**
   * One step. ctx: { key, root, scroll (element the right stick scrolls), def (element selected first), close
   * (element Circle presses) or onClose() } or null when no menu is open. pm: padMenuState (or null with no
   * controller). show: the controller was used last (draw the glyphs and the selection outline).
   */
  update(ctx, pm, dt, show) {
    if (!ctx) { this._leave(); return; }
    if (ctx.key !== this.key) {
      this.key = ctx.key;
      this._setSel(null);
      this.prev = pm || {}; // the press that opened the menu does not act in it
      this.rep.reset(heldDir(pm));
    }
    const list = focusables(ctx.root);
    if (!this.sel || !list.includes(this.sel)) this._setSel(list.includes(ctx.def) ? ctx.def : list[0] || null);
    if (pm) {
      const was = this.prev;
      this.prev = pm;
      const hit = (k) => pm[k] && !was[k];
      const dir = this.rep.step(heldDir(pm), dt);
      if (dir) this._move(dir, list, ctx);
      if (hit('select') && this.sel) this._press(this.sel);
      else if (hit('close')) { if (ctx.onClose) ctx.onClose(); else if (ctx.close && !ctx.close.disabled) ctx.close.click(); }
      const v = scrollRate(pm.ry);
      if (v && ctx.scroll) ctx.scroll.scrollTop += v * dt;
    }
    this._draw(ctx, show);
  }

  _setSel(el) {
    if (this.sel === el) return;
    if (this.sel) this.sel.classList.remove('pad-sel');
    this.sel = el;
    if (el) el.classList.add('pad-sel');
  }

  _move(dir, list, ctx) {
    const s = this.sel;
    const side = dir === 'left' || dir === 'right', step = dir === 'up' || dir === 'left' ? -1 : 1;
    if (side && s && s.tagName === 'SELECT') { stepSelect(s, step, false); return; }
    if (side && s && s.type === 'range') {
      if (step > 0) s.stepUp(); else s.stepDown();
      fire(s, 'input'); fire(s, 'change');
      return;
    }
    const next = list[stepIndex(list.indexOf(s), list.length, step)];
    if (!next) return;
    this._setSel(next);
    if (next.scrollIntoView) next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  _press(el) {
    if (el.tagName === 'SELECT') stepSelect(el, 1, true);
    else if (el.type === 'range') return;
    else el.click();
  }

  /**
   * Put a glyph beside a control: inside a button, after its text (so it never covers the next button); for a
   * drop-down, slider or tick box, floating at the right end of its label's caption line, above the control.
   */
  _put(g, el, ctx) {
    if (el.tagName === 'BUTTON') {
      g.classList.remove('floating');
      g.style.left = g.style.top = '';
      if (g.parentNode !== el) el.append(g);
      g.hidden = false;
      return;
    }
    if (g.parentNode !== this.doc.body) this.doc.body.append(g);
    g.classList.add('floating');
    const r = el.getBoundingClientRect();
    const view = ctx.scroll && ctx.scroll.getBoundingClientRect ? ctx.scroll.getBoundingClientRect() : null;
    if (!r.width || (view && (r.bottom < view.top || r.top > view.bottom))) { g.hidden = true; return; }
    g.hidden = false;
    const w = g.offsetWidth || 22, h = g.offsetHeight || 18;
    const lab = el.closest('label');
    const lr = lab && lab !== el ? lab.getBoundingClientRect() : null;
    const top = lr && lr.top < r.top - h / 2 ? Math.max(lr.top, r.top - h - 2) : r.top + (r.height - h) / 2;
    const left = lr && lr.top < r.top - h / 2 ? r.right - w : r.right + 6;
    g.style.left = `${Math.round(left)}px`;
    g.style.top = `${Math.round(top)}px`;
  }

  _hide(g) {
    g.hidden = true;
    if (g.parentNode !== this.doc.body) this.doc.body.append(g);
  }

  _draw(ctx, show) {
    if (!show || !this.sel) { this._hide(this.gx); this._hide(this.go); return; }
    this._put(this.gx, this.sel, ctx);
    const c = ctx.close;
    if (c && !c.closest('[hidden]') && c.getClientRects().length) {
      this._put(this.go, c, ctx);
      // on the same button: [✕] then [○]
      if (c === this.sel && c.tagName === 'BUTTON' && this.gx.nextSibling !== this.go) c.append(this.gx, this.go);
    } else this._hide(this.go);
  }

  _leave() {
    if (this.key === null && !this.sel) return;
    this.key = null;
    this._setSel(null);
    this._hide(this.gx);
    this._hide(this.go);
  }
}
