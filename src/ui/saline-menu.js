// The Instill Solution menu (27/12/2026): its control opens it, and only the same control gives the line that is lit, so that
// it can be held for a longer flush. The number keys, the arrows and the controller move the light and give nothing (0.32.1);
// a click or a tap on a line gives that line, for as long as it is held. It has the usual flush and the aliquots of a lavage.
// The line lit first is the one used last in this run, or the flush.
// In the bleeding drill the lines are the flush and what is given to stop it (scope/brisk-bleed.js: TREATMENTS). Each of those
// carries a dose, set on one slider under the list (0.32.2): the lit line's, so that only one is ever shown. A dose stays as it
// was left for as long as the page is open.
// main.js holds the scope still while it is open and does what is chosen.

import { el } from './dom.js';
import { LAVAGE } from '../scope/lavage.js';
import { CARE } from '../scope/lens-care.js';
import { TREATMENTS, TREATS, doseWords, holdDose } from '../scope/brisk-bleed.js';

/** The lines: mL of an aliquot, or a treatment by its name in a replay; 0 is the flush, which gives more the longer the control is held. */
export const CHOICES = [0, ...LAVAGE.aliquots.value];
export const BLEED_CHOICES = [0, ...TREATS];
export const choiceWords = (c) => (TREATMENTS[c] ? TREATMENTS[c].name : c ? `${c} mL` : `Flush: ${CARE.tapMl.value} mL, hold for ${CARE.maxMl.value}`);

export class SalineMenu {
  /** onPick(choice, held): a line was chosen; held: by a finger or the mouse that is still down on it. */
  constructor(root, onPick) {
    this.root = root; this.onPick = onPick; this.open = false; this.sel = 0; this.last = 0;
    this.dose = Object.fromEntries(TREATS.map((id) => [id, TREATMENTS[id].min])); // kept while the page is open
    this.title = el('div', 'namer-title', 'Instill Solution');
    this.keys = el('div', 'saline-keys');
    this.box = el('div', 'namer-options');
    this.dial = el('div', 'saline-dose');
    this.dialName = el('span', 'saline-dose-name');
    this.range = el('input', 'saline-range');
    this.range.type = 'range'; this.range.tabIndex = -1; this.range.setAttribute('aria-label', 'Dose');
    this.range.addEventListener('input', () => { const id = this.choices[this.sel]; if (TREATMENTS[id]) this.setDose(id, Number(this.range.value)); });
    // the slider takes the focus when it is dragged, and the page lets a focused field keep the keys: give it back, or the
    // control that gives the dose would do nothing afterwards
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) this.range.addEventListener(end, () => this.range.blur());
    this.dial.append(this.dialName, this.range);
    root.replaceChildren(this.title, this.box, this.dial, this.keys);
    this._fill(CHOICES);
  }
  _fill(choices) {
    this.choices = choices;
    this.lines = choices.map((c, i) => {
      const b = el('button', 'btn namer-opt'), amt = el('span', 'saline-line-dose');
      b.append(el('span', 'saline-n', String(i + 1)), choiceWords(c), amt);
      b.amt = amt;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pick(i, true); });
      return b;
    });
    this.box.replaceChildren(...this.lines);
    this.dial.hidden = !choices.some((c) => TREATMENTS[c]);
  }
  /** A new run, with its lines: nothing has been used yet. The doses stay as they were left. */
  reset(choices = CHOICES) { if (choices !== this.choices) this._fill(choices); this.last = 0; this.close(); }
  show(keys) { this.open = true; this.sel = this.choices.indexOf(this.last); this.keys.textContent = keys; this.keys.hidden = !keys; this.root.hidden = false; this._light(); }
  close() { this.open = false; this.root.hidden = true; }
  move(by) { this.sel = (this.sel + by + this.choices.length) % this.choices.length; this._light(); }
  /** Light line i and give nothing: the number keys. */
  choose(i) { if (this.open && i in this.choices) { this.sel = i; this._light(); } }
  /** Set the dose of a treatment, held to its range. */
  setDose(id, d) { if (TREATMENTS[id]) { this.dose[id] = holdDose(id, d); this._light(); } }
  /** Move the lit line's dose by so many steps: the arrows and the D-pad. */
  nudge(steps) { const id = this.choices[this.sel]; if (TREATMENTS[id]) this.setDose(id, this.dose[id] + steps * TREATMENTS[id].step); }
  _light() {
    this.lines.forEach((b, i) => {
      b.classList.toggle('sel', i === this.sel);
      const c = this.choices[i];
      if (TREATMENTS[c]) b.amt.textContent = ` ${doseWords(c, this.dose[c])}`;
    });
    const id = this.choices[this.sel], T = TREATMENTS[id];
    this.dial.classList.toggle('off', !T); // kept in place, so that the menu does not jump between lines
    if (!T) return;
    this.dialName.textContent = `${T.name}: ${doseWords(id, this.dose[id])}`;
    this.range.min = T.min; this.range.max = T.max; this.range.step = T.step; this.range.value = this.dose[id];
  }
  /** Give line i, or the one that is lit. */
  pick(i = this.sel, held = false) {
    if (!this.open || !(i in this.choices)) return;
    this.last = this.choices[i];
    this.close();
    this.onPick(this.last, held);
  }
}
