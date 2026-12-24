// What the settings windows share (graphics-dialog.js, sound-dialog.js): a card at the right edge with a head and a close
// button, sections, and rows with a slider, a list or a tick, each with a line of help under it. A change goes to
// _changed(), which the window itself defines, as it does hide().

import { el } from './dom.js';

export class SettingsDialog {
  constructor(root) { this.root = root; }

  /** An empty card with its head, in place of the one before; y: how far that was scrolled. beside: put next to the title. */
  _card(title, beside = null) {
    const old = this.root.querySelector('.card'), y = old ? old.scrollTop : 0;
    this.root.textContent = '';
    const card = el('div', 'card gfx'), head = el('div', 'ctl-head'), x = el('button', 'ctl-close', '\u00d7');
    x.title = 'Close (Esc)';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => this.hide());
    head.append(el('h2', null, title), ...(beside ? [beside] : []), x);
    card.append(head);
    this.root.append(card);
    return { card, y };
  }

  _sec(parent, title) { const s = el('section', 'ctl-sec'); s.append(el('h3', null, title)); parent.append(s); return s; }
  _note(parent, text) { if (text) parent.append(el('p', 'muted gfx-help', text)); }
  _select(parent, label, options, note, set) {
    const row = el('label', 'gfx-row'), sel = el('select');
    for (const [val, text] of options) { const o = el('option', null, text); o.value = val; sel.append(o); }
    sel.addEventListener('change', () => { set(sel.value); this._changed(); });
    row.append(el('span', null, label), sel);
    parent.append(row);
    this._note(parent, note);
    return sel;
  }
  _range(parent, label, min, max, step, fmt, note, set) {
    const row = el('label', 'gfx-row with-out'), inp = el('input'), out = el('output');
    Object.assign(inp, { type: 'range', min, max, step });
    const show = () => { out.textContent = fmt(Number(inp.value)); };
    inp.addEventListener('sync', show);
    inp.addEventListener('input', () => { set(Number(inp.value)); this._changed(); });
    row.append(el('span', null, label), inp, out);
    parent.append(row);
    this._note(parent, note);
    return inp;
  }
  _check(parent, label, note, set) {
    const row = el('label', 'ctl-check'), inp = el('input');
    inp.type = 'checkbox';
    inp.addEventListener('change', () => { set(inp.checked); this._changed(); });
    row.append(inp, document.createTextNode(' ' + label));
    parent.append(row);
    this._note(parent, note);
    return inp;
  }
}
