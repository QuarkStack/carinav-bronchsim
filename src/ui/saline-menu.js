// The Instill Solution menu (27/12/2026): its control opens it, and only the same control gives the line that is lit, so that
// it can be held for a longer flush. The number keys, the arrows and the controller move the light and give nothing (0.32.1);
// a click or a tap on a line gives that line, for as long as it is held. It has the usual flush and the aliquots of a lavage. The line lit first is the one used last in this run, or the flush.
// In the bleeding drill the lines are the flush and what is given to stop it (scope/brisk-bleed.js: TREATMENTS).
// main.js holds the scope still while it is open and does what is chosen.

import { el } from './dom.js';
import { LAVAGE } from '../scope/lavage.js';
import { CARE } from '../scope/lens-care.js';
import { TREATMENTS, TREATS } from '../scope/brisk-bleed.js';

/** The lines: mL of an aliquot, or a treatment by its name in a replay; 0 is the flush, which gives more the longer the control is held. */
export const CHOICES = [0, ...LAVAGE.aliquots.value];
export const BLEED_CHOICES = [0, ...TREATS];
export const choiceWords = (c) => (TREATMENTS[c] ? `${TREATMENTS[c].name}, ${TREATMENTS[c].dose}` : c ? `${c} mL` : `Flush: ${CARE.tapMl.value} mL, hold for ${CARE.maxMl.value}`);

export class SalineMenu {
  /** onPick(choice, held): a line was chosen; held: by a finger or the mouse that is still down on it. */
  constructor(root, onPick) {
    this.root = root; this.onPick = onPick; this.open = false; this.sel = 0; this.last = 0;
    this.title = el('div', 'namer-title', 'Instill Solution');
    this.keys = el('div', 'saline-keys');
    this.box = el('div', 'namer-options');
    root.replaceChildren(this.title, this.box, this.keys);
    this._fill(CHOICES);
  }
  _fill(choices) {
    this.choices = choices;
    this.lines = choices.map((c, i) => {
      const b = el('button', 'btn namer-opt');
      b.append(el('span', 'saline-n', String(i + 1)), choiceWords(c));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pick(i, true); });
      return b;
    });
    this.box.replaceChildren(...this.lines);
  }
  /** A new run, with its lines: nothing has been used yet. */
  reset(choices = CHOICES) { if (choices !== this.choices) this._fill(choices); this.last = 0; this.close(); }
  show(keys) { this.open = true; this.sel = this.choices.indexOf(this.last); this.keys.textContent = keys; this.keys.hidden = !keys; this.root.hidden = false; this._light(); }
  close() { this.open = false; this.root.hidden = true; }
  move(by) { this.sel = (this.sel + by + this.choices.length) % this.choices.length; this._light(); }
  /** Light line i and give nothing: the number keys. */
  choose(i) { if (this.open && i in this.choices) { this.sel = i; this._light(); } }
  _light() { this.lines.forEach((b, i) => b.classList.toggle('sel', i === this.sel)); }
  /** Give line i, or the one that is lit. */
  pick(i = this.sel, held = false) {
    if (!this.open || !(i in this.choices)) return;
    this.last = this.choices[i];
    this.close();
    this.onPick(this.last, held);
  }
}
