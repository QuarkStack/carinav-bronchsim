// The saline menu (27/12/2026): the saline control opens it, and the same control confirms the line that is lit. It has the
// usual flush and the aliquots of a lavage. The line lit first is the one used last in this run, or the flush.
// main.js holds the scope still while it is open and does what is chosen.

import { el } from './dom.js';
import { LAVAGE } from '../scope/lavage.js';
import { CARE } from '../scope/lens-care.js';

/** mL of each line; 0 is the flush, which gives more the longer the control is held. */
export const CHOICES = [0, ...LAVAGE.aliquots.value];
const words = (ml) => (ml ? `${ml} mL` : `Flush: ${CARE.tapMl.value} mL, hold for ${CARE.maxMl.value}`);

export class SalineMenu {
  /** onPick(ml, held): a line was chosen; held: by a finger or the mouse that is still down on it. */
  constructor(root, onPick) {
    this.root = root; this.onPick = onPick; this.open = false; this.sel = 0; this.last = 0;
    this.title = el('div', 'namer-title', 'Saline');
    this.keys = el('div', 'saline-keys');
    this.lines = CHOICES.map((ml, i) => {
      const b = el('button', 'btn namer-opt');
      b.append(el('span', 'saline-n', String(i + 1)), words(ml));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pick(i, true); });
      return b;
    });
    const box = el('div', 'namer-options'); box.append(...this.lines);
    root.replaceChildren(this.title, box, this.keys);
  }
  /** A new run: nothing has been used yet. */
  reset() { this.last = 0; this.close(); }
  show(keys) { this.open = true; this.sel = CHOICES.indexOf(this.last); this.keys.textContent = keys; this.keys.hidden = !keys; this.root.hidden = false; this._light(); }
  close() { this.open = false; this.root.hidden = true; }
  move(by) { this.sel = (this.sel + by + CHOICES.length) % CHOICES.length; this._light(); }
  _light() { this.lines.forEach((b, i) => b.classList.toggle('sel', i === this.sel)); }
  /** Choose line i, or the one that is lit. */
  pick(i = this.sel, held = false) {
    if (!this.open || !(i in CHOICES)) return;
    this.last = CHOICES[i];
    this.close();
    this.onPick(this.last, held);
  }
}
