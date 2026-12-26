// The SpO2 window (26/12/2026), opened from the debug panel: how far the saturation falls with fluid left in the lung, set by
// two points, the most it can fall, how much more it falls the longer a lavage goes on, and the two saturations at which a run
// has to end (27/12/2026).
// A small card beside the debug panel, clear of the monitor; the run is paused while it is open (main.js). What it shows comes
// from oxygen.js, which does the work: this only reads and sets OXYGEN_TUNING.

import { el } from './dom.js';
import { OXYGEN, OXYGEN_TUNING, oxygenTuning, dropFor } from '../scope/oxygen.js';

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const e = document.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const W = 300, H = 150, L = 30, B = 22, T = 8, R = 8; // the graph, and its margins (px)
const fix = (x, n = 1) => (Math.round(x * 10 ** n) / 10 ** n).toString();

export class OxygenWindow {
  /** root: the element to fill. hooks: { onChange(tuning): the whole of it, put right; onClose() } */
  constructor(root, hooks) { this.root = root; this.h = hooks; this.t = oxygenTuning(); this.oxygen = null; this.live = false; root.hidden = true; }

  get shown() { return !this.root.hidden; }

  /** Open with these values. oxygen: the run's (oxygen.js Oxygen) or null; live: changes go to the run now, not only to the next. */
  show(tuning, oxygen, live) {
    this.t = oxygenTuning(tuning); this.oxygen = oxygen; this.live = live;
    this.build();
    this.root.hidden = false;
    this.boxes.p1Ml.focus();
  }

  hide() { if (this.root.hidden) return; this.root.hidden = true; this.h.onClose(); }

  build() {
    const r = this.root;
    r.textContent = '';
    const head = el('div', 'o2-head'), x = el('button', 'ctl-close', '\u00d7');
    x.title = 'Close (Esc)'; x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => this.hide());
    head.append(el('h2', null, 'SpO\u2082 and lung fluid'), x);
    r.append(head, el('p', 'o2-note', `How far SpO\u2082 falls on room air with fluid left in the lung: what has gone past the reach of suction and not come back. Prongs lessen it. ${this.live ? 'The run is paused while this is open, and the monitor shows a change about 25 s after you go back to it.' : 'Changes apply from the next run.'}`));
    this.boxes = {};
    const num = (key, min, max, step, scale = 1) => {
      const inp = el('input');
      Object.assign(inp, { type: 'number', min, max, step });
      inp.dataset.scale = scale;
      inp.value = fix(this.t[key] * scale);
      inp.addEventListener('input', () => this._draw(this._read()));
      inp.addEventListener('change', () => this._commit());
      this.boxes[key] = inp;
      return inp;
    };
    const point = (n) => {
      const row = el('div', 'o2-point');
      row.append(el('span', 'o2-lab', `Point ${n}`), num(`p${n}Ml`, 1, 3000, 10), el('span', null, 'mL \u2192'), num(`p${n}Drop`, 0, 60, 0.5), el('span', null, '% drop'));
      return row;
    };
    const most = el('div', 'o2-point');
    most.append(el('span', 'o2-lab wide', 'Most it can fall'), num('ceiling', 0, 60, 1), el('span', null, '%'));
    this.graph = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'o2-graph', role: 'img', 'aria-label': 'SpO2 drop against fluid left in the lung' });
    r.append(point(1), point(2), most, this.graph);
    // what the run has now, under the graph so that it can be read without scrolling
    this.out = {};
    const dl = el('dl', 'o2-live');
    for (const [k, label] of [['ml', 'Fluid left in the lung now'], ['dwell', 'Lavage dwell'], ['curve', 'Fall from the points / with dwell'], ['spo2', 'Monitor / where it started']]) {
      const dd = el('dd', null, '-');
      dl.append(el('dt', null, label), dd);
      this.out[k] = dd;
    }
    r.append(dl);
    // the lavage going on
    const dw = el('div', 'o2-sec');
    dw.append(el('h3', null, 'Lavage going on'));
    const row = (label, key, min, max, step, unit, scale) => { const d = el('div', 'o2-point'); d.append(el('span', 'o2-lab wide', label), num(key, min, max, step, scale), el('span', null, unit)); dw.append(d); };
    row('Extra fall at full dwell', 'dwellExtra', 0, 200, 5, '% more', 100);
    row('Builds (two thirds) over', 'dwellBuildS', 0.2, 30, 0.5, 'min', 1 / 60);
    row('Eases (two thirds) over', 'dwellEaseS', 0.2, 30, 0.5, 'min', 1 / 60);
    const D = OXYGEN.dwell.value;
    dw.append(el('p', 'o2-note', `While more than ${D.fromMl} mL of saline lies in the airways below the cords within reach of suction (all of it from ${D.fullMl} mL). It only adds to a fall, so with no fluid in the lung it does nothing.`));
    r.append(dw);
    // the saturation at which a run has to end: one level for a laryngospasm and anything else, a higher one for a fall
    // that comes mostly from fluid left in the lung
    const en = el('div', 'o2-sec');
    en.append(el('h3', null, 'Ending the run'));
    const enRow = (label, key) => { const d = el('div', 'o2-point'); d.append(el('span', 'o2-lab wide', label), num(key, 50, 95, 1), el('span', null, '% SpO\u2082')); en.append(d); };
    enRow('Laryngospasm, and any other cause', 'endsSpo2');
    enRow('Mostly fluid left in the lung', 'endsFluidSpo2');
    const ends = el('label', 'o2-check'), box = el('input');
    box.type = 'checkbox'; box.checked = this.t.endsOn;
    box.addEventListener('change', () => this._commit());
    this.boxes.endsOn = box;
    ends.append(box, document.createTextNode(' End a run without a laryngospasm this way (with one it always ends)'));
    en.append(ends, el('p', 'o2-note', 'The anaesthetic team takes over and the run stops. Fluid gets the higher number, because a flooded lung does not come back with a jaw thrust or a mask. Whichever level is reached, the team takes over; the fluid one counts while more than half the fall comes from fluid.'));
    r.append(en);
    const foot = el('div', 'o2-foot'), reset = el('button', 'btn small ghost', 'Reset to 100 mL \u2192 7%, 140 mL \u2192 15%'), done = el('button', 'btn small primary', 'Done');
    reset.title = 'Every value in this window back to what the simulator ships with';
    reset.addEventListener('click', () => { this.t = oxygenTuning(OXYGEN_TUNING); this._fill(); this.h.onChange({ ...this.t }); this._draw(this.t); });
    done.addEventListener('click', () => this.hide());
    foot.append(reset, done);
    r.append(foot);
    this._draw(this.t);
  }

  /** What the boxes say, put right (oxygenTuning). */
  _read() {
    const o = {};
    for (const [k, inp] of Object.entries(this.boxes)) o[k] = inp.type === 'checkbox' ? inp.checked : Number(inp.value) / Number(inp.dataset.scale);
    return oxygenTuning(o);
  }
  _fill() { for (const [k, inp] of Object.entries(this.boxes)) { if (inp.type === 'checkbox') inp.checked = this.t[k]; else inp.value = fix(this.t[k] * Number(inp.dataset.scale)); } }

  /** A box has been left or Enter pressed in it: put the values right, show them as they now are, and hand them on. */
  _commit() {
    const t = this._read(), changed = Object.keys(t).filter((k) => t[k] !== this.t[k]);
    this.t = t;
    this._fill();
    if (changed.length) this.h.onChange(Object.fromEntries(changed.map((k) => [k, t[k]])));
    this._draw(t);
  }

  /** The curve and its points, where the run is on it, and the numbers under it. */
  _draw(t) {
    const g = this.graph, O = this.oxygen, ml = O ? O.counts : 0, dwell = O ? O.dwell : 0;
    const xMax = Math.max(300, 1.6 * t.p2Ml, 1.2 * ml), yMax = Math.max(10, Math.ceil((t.ceiling + 3) / 5) * 5);
    const X = (v) => L + ((W - L - R) * v) / xMax, Y = (v) => H - B - ((H - B - T) * v) / yMax;
    g.textContent = '';
    for (let v = 0; v <= yMax; v += yMax > 30 ? 10 : 5) { g.append(svg('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'o2-grid' })); const s = svg('text', { x: L - 4, y: Y(v) + 3, class: 'o2-tick', 'text-anchor': 'end' }); s.textContent = v; g.append(s); }
    const stepX = xMax > 1000 ? 500 : xMax > 500 ? 200 : 100;
    for (let v = 0; v <= xMax; v += stepX) { const s = svg('text', { x: X(v), y: H - B + 12, class: 'o2-tick', 'text-anchor': 'middle' }); s.textContent = v; g.append(s); }
    const axis = svg('text', { x: W - R, y: H - 2, class: 'o2-tick', 'text-anchor': 'end' }); axis.textContent = 'mL left in the lung'; g.append(axis);
    const ya = svg('text', { x: 2, y: H - B + 12, class: 'o2-tick' }); ya.textContent = '% drop'; g.append(ya);
    g.append(svg('line', { x1: L, x2: W - R, y1: Y(t.ceiling), y2: Y(t.ceiling), class: 'o2-ceil' }));
    const pts = [];
    for (let k = 0; k <= 120; k++) { const v = (xMax * k) / 120; pts.push(`${X(v).toFixed(1)},${Y(dropFor(v, t)).toFixed(1)}`); }
    g.append(svg('polyline', { points: pts.join(' '), class: 'o2-curve' }));
    if (dwell > 0.01 && t.dwellExtra > 0) {
      const more = [];
      for (let k = 0; k <= 120; k++) { const v = (xMax * k) / 120; more.push(`${X(v).toFixed(1)},${Y(Math.min(t.ceiling, dropFor(v, t) * (1 + t.dwellExtra * dwell))).toFixed(1)}`); }
      g.append(svg('polyline', { points: more.join(' '), class: 'o2-dwell' }));
    }
    for (const [a, b] of [[t.p1Ml, t.p1Drop], [t.p2Ml, t.p2Drop]]) g.append(svg('circle', { cx: X(a), cy: Y(b), r: 4, class: 'o2-pt' }));
    const curve = dropFor(ml, t), fall = Math.min(t.ceiling, curve * (1 + t.dwellExtra * dwell));
    if (O) {
      g.append(svg('line', { x1: X(ml), x2: X(ml), y1: Y(0), y2: Y(fall), class: 'o2-now' }));
      g.append(svg('circle', { cx: X(ml), cy: Y(fall), r: 3.5, class: 'o2-nowpt' }));
    }
    const o = this.out;
    if (!o) return;
    o.ml.textContent = O ? `${fix(ml)} mL` : 'no run';
    o.dwell.textContent = O ? `${Math.round(100 * dwell)}%` : '-';
    o.curve.textContent = O ? `${fix(curve)}% / ${fix(fall)}%` : '-';
    o.spo2.textContent = O ? `${O.spo2}% / ${O.start}%` : '-';
  }
}
