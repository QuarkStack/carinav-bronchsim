// The Instill Solution menu (27/12/2026): its control opens it, and only the same control gives the line that is lit (0.32.1).
// The number keys, the arrows and the controller move the light and give nothing; a click or a tap on a line that is not lit
// lights it and gives nothing, and one on the lit line gives it (0.35.0). The lit line carries the cap of the control that gives.
// It has the usual flush and the aliquots of a lavage; in the bleeding drill, the flush and what is given to stop the bleeding
// (scope/brisk-bleed.js: TREATMENTS). The line lit first is the one used last in this run, or the flush.
// The flush and each drug carry a dose, set on one slider under the list: the lit line's, so that only one is ever shown
// (0.32.2, the flush since 0.32.3, which is why holding the control no longer gives a longer flush). A dose stays as it was
// left for as long as the page is open. An aliquot of a lavage is a volume of its own and has no slider.
// main.js holds the scope still while it is open and does what is chosen.

import { el } from './dom.js';
import { capEl } from './legend.js';
import { LAVAGE } from '../scope/lavage.js';
import { FLUSH } from '../scope/lens-care.js';
import { TREATMENTS, TREATS, doseWords, fitDose } from '../scope/brisk-bleed.js';

/** The lines: mL of an aliquot, or a treatment by its name in a replay; 0 is the flush. */
export const CHOICES = [0, ...LAVAGE.aliquots.value];
export const BLEED_CHOICES = [0, ...TREATS];
export const choiceWords = (c) => (TREATMENTS[c] ? TREATMENTS[c].name : c ? `${c} mL` : FLUSH.name);
/** What a line's dose can be: the flush or a treatment, and nothing for an aliquot, whose volume is the line itself. */
export const doseSpec = (c) => (c === 0 ? FLUSH : TREATMENTS[c] || null);
/** A line's dose in words. */
export const doseText = (c, d) => (c === 0 ? `${d} mL` : doseWords(c, d));

export class SalineMenu {
  /** onPick(choice): a line was chosen. */
  constructor(root, onPick) {
    this.root = root; this.onPick = onPick; this.open = false; this.sel = 0; this.last = 0; this.caps = []; this.capOn = -1;
    this.dose = Object.fromEntries([[0, FLUSH.was], ...TREATS.map((id) => [id, TREATMENTS[id].min])]); // kept while the page is open
    this.title = el('div', 'namer-title', 'Instill Solution');
    this.keys = el('div', 'saline-keys');
    this.box = el('div', 'namer-options');
    this.dial = el('div', 'saline-dose');
    this.dialName = el('span', 'saline-dose-name');
    this.range = el('input', 'saline-range');
    this.range.type = 'range'; this.range.tabIndex = -1; this.range.setAttribute('aria-label', 'Dose');
    this.range.addEventListener('input', () => this.setDose(this.choices[this.sel], Number(this.range.value)));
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
      const b = el('button', 'btn namer-opt'), amt = el('span', 'saline-line-dose'), slot = el('span', 'saline-cap');
      b.append(el('span', 'saline-n', String(i + 1)), choiceWords(c), amt, slot);
      b.amt = amt; b.capSlot = slot; // (not b.slot: an element already has one)
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (i === this.sel) this.pick(i); else this.choose(i); });
      return b;
    });
    this.box.replaceChildren(...this.lines);
    this.dial.hidden = !choices.some((c) => doseSpec(c));
  }
  /** A new run, with its lines: nothing has been used yet. The doses stay as they were left. */
  reset(choices = CHOICES) { if (choices !== this.choices) this._fill(choices); this.last = 0; this.close(); }
  /** hint: the small text under the list; caps: the control that gives the line that is lit, as the legend draws it. */
  show(hint, caps = []) { this.open = true; this.sel = this.choices.indexOf(this.last); this.setHelp(hint, caps); this.root.hidden = false; this._light(); }
  /** Change the hint and the cap while the menu is open (another device was used). */
  setHelp(hint, caps = []) { this.keys.textContent = hint; this.keys.hidden = !hint; this.caps = caps; this.capOn = -1; if (this.open) this._light(); }
  close() { this.open = false; this.root.hidden = true; }
  move(by) { this.sel = (this.sel + by + this.choices.length) % this.choices.length; this._light(); }
  /** Light line i and give nothing: the number keys. */
  choose(i) { if (this.open && i in this.choices) { this.sel = i; this._light(); } }
  /** Set the dose of the flush or a treatment, held to its range. */
  setDose(id, d) { const T = doseSpec(id); if (T) { this.dose[id] = fitDose(T, d); this._light(); } }
  /** Move the lit line's dose by so many steps: the arrows and the D-pad. */
  nudge(steps) { const id = this.choices[this.sel], T = doseSpec(id); if (T) this.setDose(id, this.dose[id] + steps * T.step); }
  _light() {
    this.lines.forEach((b, i) => {
      b.classList.toggle('sel', i === this.sel);
      const c = this.choices[i];
      if (doseSpec(c)) b.amt.textContent = ` ${doseText(c, this.dose[c])}`;
    });
    if (this.capOn !== this.sel) { // the cap is redrawn only when the light moves
      this.lines.forEach((b, i) => b.capSlot.replaceChildren(...(i === this.sel ? this.caps.map(capEl) : [])));
      this.capOn = this.sel;
    }
    const id = this.choices[this.sel], T = doseSpec(id);
    this.dial.classList.toggle('off', !T); // kept in place, so that the menu does not jump between lines
    if (!T) return;
    this.dialName.textContent = `${T.name}: ${doseText(id, this.dose[id])}`;
    this.range.min = T.min; this.range.max = T.max; this.range.step = T.step; this.range.value = this.dose[id];
  }
  /** Give line i, or the one that is lit, with its dose. */
  pick(i = this.sel) {
    if (!this.open || !(i in this.choices)) return;
    this.last = this.choices[i];
    this.close();
    this.onPick(this.last);
  }
}
