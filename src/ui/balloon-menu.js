// The balloon card of the bleeding drill, built as the Instill Solution card is (saline-menu.js): its control opens it (B, Name on
// the controller, the Balloon button on touch), and only the same control gives the line that is lit. The number keys, the arrows
// and the D-pad move the light and give nothing; a click or a tap on a line that is not lit lights it, and one on the lit line
// gives it. Left and Right set the volume of the Inflate line (0.1 to 0.5 mL in steps of 0.1), kept for as long as the page is open.
// main.js holds the scope still while it is open and does what is chosen (acts, balloon.js).

import { el } from './dom.js';
import { capEl } from './legend.js';
import { BALLOON, STEP_ML, fitMl, balloonWords } from '../scope/balloon.js';

/** The lines, with the act each gives: the volume rides in 'inflate'. */
export const BALLOON_LINES = [
  { id: 'pass', name: 'Pass the balloon', act: () => 'balloon:pass' },
  { id: 'inflate', name: 'Inflate', act: (ml) => `balloon:${ml}` },
  { id: 'deflate', name: 'Deflate', act: () => 'balloon:0' },
  { id: 'out', name: 'Remove', act: () => 'balloon:out' },
];
/** Whether a line can be given with the balloon in state ('out', 'in' or 'up'). */
export const lineOpen = (id, state) => (id === 'pass' ? state === 'out' : state !== 'out' && (id !== 'deflate' || state === 'up'));

export class BalloonMenu {
  /** onPick(act, id): a line was chosen; act is the act string to do. */
  constructor(root, onPick) {
    this.root = root; this.onPick = onPick; this.open = false; this.sel = 0; this.caps = []; this.capOn = -1; this.state = 'out';
    this.ml = STEP_ML; // kept while the page is open
    this.title = el('div', 'namer-title', 'Balloon (4 Fr catheter)');
    this.status = el('div', 'saline-keys balloon-status');
    this.keys = el('div', 'saline-keys');
    this.box = el('div', 'namer-options');
    this.dial = el('div', 'saline-dose');
    this.dialName = el('span', 'saline-dose-name');
    this.range = el('input', 'saline-range');
    this.range.type = 'range'; this.range.tabIndex = -1; this.range.setAttribute('aria-label', 'Volume');
    this.range.min = STEP_ML; this.range.max = BALLOON.maxMl.value; this.range.step = STEP_ML;
    this.range.addEventListener('input', () => this.setMl(Number(this.range.value)));
    // as the dose slider: dragging gives it the focus, and the page lets a focused field keep the keys
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) this.range.addEventListener(end, () => this.range.blur());
    this.dial.append(this.dialName, this.range);
    this.lines = BALLOON_LINES.map((L, i) => {
      const b = el('button', 'btn namer-opt'), amt = el('span', 'saline-line-dose'), slot = el('span', 'saline-cap');
      b.append(el('span', 'saline-n', String(i + 1)), L.name, amt, slot);
      b.amt = amt; b.capSlot = slot;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (i === this.sel) this.pick(i); else this.choose(i); });
      return b;
    });
    this.box.replaceChildren(...this.lines);
    root.replaceChildren(this.title, this.status, this.box, this.dial, this.keys);
    this._light();
  }
  /** hint: the small text under the list; caps: the control that gives the line that is lit, as the legend draws it. */
  show(hint, caps = []) { this.open = true; this.sel = this.state === 'out' ? 0 : 1; this.setHelp(hint, caps); this.root.hidden = false; this._light(); }
  setHelp(hint, caps = []) { this.keys.textContent = hint; this.keys.hidden = !hint; this.caps = caps; this.capOn = -1; if (this.open) this._light(); }
  close() { this.open = false; this.root.hidden = true; }
  /** A new run: the card starts again from a balloon that is not in the channel. The volume stays as it was left. */
  reset() { this.state = 'out'; this.close(); this._light(); }
  /** The balloon's readout (drill-reach.js), each frame while the card is open: which lines can be given, and what it says (teach: practice mode). */
  sync(b, teach = true) {
    const s = b ? b.state : 'out', text = balloonWords(b, teach);
    if (this.status.textContent !== text) this.status.textContent = text;
    if (s !== this.state) { this.state = s; this._light(); }
  }
  move(by) { this.sel = (this.sel + by + this.lines.length) % this.lines.length; this._light(); }
  /** Light line i and give nothing. */
  choose(i) { if (this.open && i >= 0 && i < this.lines.length) { this.sel = i; this._light(); } }
  setMl(ml) { this.ml = Math.max(STEP_ML, fitMl(ml)); this._light(); }
  /** Move the volume by so many steps: the arrows and the D-pad (the Inflate line only). */
  nudge(steps) { if (BALLOON_LINES[this.sel].id === 'inflate') this.setMl(this.ml + steps * STEP_ML); }
  _light() {
    this.lines.forEach((b, i) => {
      const L = BALLOON_LINES[i];
      b.classList.toggle('sel', i === this.sel);
      b.classList.toggle('off', !lineOpen(L.id, this.state));
      b.amt.textContent = L.id === 'inflate' ? ` ${this.ml.toFixed(1)} mL` : '';
    });
    if (this.capOn !== this.sel) {
      this.lines.forEach((b, i) => b.capSlot.replaceChildren(...(i === this.sel ? this.caps.map(capEl) : [])));
      this.capOn = this.sel;
    }
    const inflate = BALLOON_LINES[this.sel].id === 'inflate';
    this.dial.classList.toggle('off', !inflate); // kept in place, so that the card does not jump between lines
    this.dialName.textContent = `Volume: ${this.ml.toFixed(1)} mL`;
    this.range.value = this.ml;
  }
  /** Give line i, or the one that is lit, with the volume set. */
  pick(i = this.sel) {
    if (!this.open || !(i in BALLOON_LINES)) return;
    const L = BALLOON_LINES[i];
    this.close();
    this.onPick(L.act(this.ml.toFixed(1)), L.id);
  }
}
