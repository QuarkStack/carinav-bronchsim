// The specimen pots of a lavage (27/12/2026), drawn in the panel as each fills and again in the results: clear, graduated,
// side by side, so that one aliquot can be compared with the next. They are a few shapes of SVG that change only when what
// they hold has changed enough to see, and cost the graphics card nothing.

import { el } from './dom.js';
import { LAVAGE } from '../scope/lavage.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, at = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); e.append(...kids); return e; };
const FLOOR = 82, TALL_ML = 64;   // the pot's floor in the drawing, and the most it can show: one unit is 1 mL
const CLEAR = [186, 214, 224];    // saline against the dark panel
const clamp = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);

/**
 * How what is in a pot looks. mucus turns saline hazy, then the colour of cream; blood takes out the green and the blue first, so
 * that 1% is pink, 5% red and 20% nearly black in a pot this wide. Returns { rgb, solid: 0 see-through to 1, foam: 0..1, strands: 0..1 }.
 */
export function potLook({ ml, mucus = 0, blood = 0, foam = 0 }) {
  if (!(ml > 0)) return { rgb: CLEAR, solid: 0, foam: 0, strands: 0 };
  const m = mucus / ml, b = blood / ml, hazy = 1 - Math.exp(-9 * m);
  const rgb = mix(CLEAR, [203, 197, 160], hazy).map((x, i) => Math.round(x * Math.exp(-b * [2.6, 45, 36][i])));
  return { rgb, solid: 1 - (0.68 - 0.55 * hazy) * Math.exp(-28 * b), foam: clamp((foam / ml - 0.05) / 0.6) * clamp(ml / 6), strands: clamp(m * 7) * clamp(ml / 3) };
}

/** One pot as a drawing: draw(pot) shows what it holds. */
function potDrawing() {
  const clip = `pot-in-${potDrawing.n = (potDrawing.n || 0) + 1}`;
  const level = svg('rect', { x: 3, width: 40, y: FLOOR, height: 0 });
  const surface = svg('ellipse', { cx: 23, rx: 20, ry: 1.7, class: 'pot-surface' });
  // froth: rows of small bubbles, uneven, the biggest on top
  const bubbles = Array.from({ length: 33 }, (_, i) => { const row = i % 3, r = [1.1, 1.5, 2][row] * (0.75 + 0.5 * ((i * 7) % 5) / 4); return svg('circle', { cx: (3.5 + (i / 33) * 39.5 + row * 0.5).toFixed(1), cy: (0.9 - row * 1.35 + ((i * 5) % 4) * 0.25).toFixed(1), r: r.toFixed(2), 'fill-opacity': 0.6 + 0.1 * ((i * 3) % 4) }); });
  const froth = svg('g', { class: 'pot-froth' }, svg('rect', { x: 3, width: 40, y: -1.6, height: 3.2, 'fill-opacity': 0.75 }), ...bubbles);
  const strands = svg('g', { class: 'pot-strands' }, svg('path', { d: 'M10 -6 q5 -5 3 -11 t6 -9' }), svg('path', { d: 'M25 -4 q-4 -7 2 -10 t1 -9' }), svg('path', { d: 'M35 -9 q-5 -3 -2 -9 t-4 -8' }));
  const inside = svg('g', { 'clip-path': `url(#${clip})` }, level, surface, strands, froth);
  const marks = svg('g', { class: 'pot-marks' }, ...[10, 20, 30, 40, 50, 60].map((ml) => svg('path', { d: `M43 ${FLOOR - ml} h${ml % 20 ? -5 : -9}` })), ...[20, 40, 60].map((ml) => { const t = svg('text', { x: 32, y: FLOOR - ml + 2.6, 'text-anchor': 'end' }); t.textContent = ml; return t; }));
  const jar = 'M3 15 V77 a5 5 0 0 0 5 5 H38 a5 5 0 0 0 5 -5 V15 Z';
  const s = svg('svg', { viewBox: '0 0 46 86', class: 'pot-art', 'aria-hidden': 'true' },
    svg('defs', {}, svg('clipPath', { id: clip }, svg('path', { d: jar }))),
    svg('path', { d: jar, class: 'pot-glass' }), inside, marks, svg('path', { d: 'M8 19 V74', class: 'pot-shine' }),
    svg('path', { d: jar, class: 'pot-edge' }), svg('rect', { x: 1, y: 8, width: 44, height: 8, rx: 2, class: 'pot-lid' }), svg('path', { d: 'M15 8 V1 M31 8 V1', class: 'pot-tubes' }));
  let was = '';
  return { s, draw(p) {
    const L = potLook(p), h = Math.round(2 * Math.min(TALL_ML, p.ml)) / 2, foam = Math.round(20 * L.foam) / 20, threads = Math.round(10 * L.strands) / 10;
    const now = `${h} ${L.rgb.map((x) => x >> 2)} ${L.solid.toFixed(2)} ${foam} ${threads} ${p.sealed}`;
    if (now === was) return;
    was = now;
    const at = (x) => `rgb(${x.map((c) => Math.round(c)).join(',')})`;
    level.setAttribute('y', FLOOR - h); level.setAttribute('height', h);
    level.setAttribute('fill', at(L.rgb)); level.setAttribute('fill-opacity', L.solid.toFixed(2));
    surface.setAttribute('cy', FLOOR - h); surface.setAttribute('opacity', h ? 1 : 0);
    froth.setAttribute('transform', `translate(0 ${FLOOR - h - 0.6}) scale(1 ${(0.5 + 1.1 * foam).toFixed(2)})`);
    froth.setAttribute('fill', at(mix([250, 250, 246], L.rgb, 0.3))); froth.setAttribute('opacity', Math.min(1, 1.6 * foam).toFixed(2));
    strands.setAttribute('transform', `translate(0 ${FLOOR - Math.min(3, h / 4)}) scale(1 ${Math.min(1, h / 28).toFixed(2)})`);
    strands.setAttribute('opacity', (h > 2 ? 0.85 * threads : 0).toFixed(2));
    s.classList.toggle('sealed', !!p.sealed);
  } };
}

const mlText = (x) => (x < 9.95 ? x.toFixed(1) : String(Math.round(x)));

/** A row of pots in root: show(pots) draws them, each with how much came back and, under it, how much was given while it filled. */
export class Pots {
  constructor(root) { this.root = root; this.all = []; }
  show(pots) {
    while (this.all.length > pots.length) this.all.pop().box.remove();
    pots.forEach((p, i) => {
      let a = this.all[i];
      if (!a) {
        a = this.all[i] = { box: el('div', 'pot'), art: potDrawing(), back: el('b', null, ''), gave: el('span', null, '') };
        a.box.append(el('span', 'pot-n', String(i + 1)), a.art.s, a.back, a.gave);
        this.root.append(a.box);
      }
      a.art.draw(p);
      const back = `${mlText(p.ml)} mL`, gave = `${Math.round(p.gave)} given`;
      if (a.back.textContent !== back) a.back.textContent = back;
      if (a.gave.textContent !== gave) a.gave.textContent = gave;
      a.box.classList.toggle('open', !p.sealed);
    });
  }
}

const LEFT = 0.1; // more than this share of the lavage left behind by what was given before it, and its own return cannot be told

/**
 * The fluid of the whole run (summary().run) as rows of [what, mL instilled, mL suctioned back], which add up to the last one, and
 * what can be said of the return: of the run, and of the lavage by itself. Saline from flushes before the first aliquot that was not
 * sucked out again comes up with the lavage, and nobody could tell the one from the other, so then no figure is given for it.
 */
export function fluidAccount(R) {
  const f = (x) => x.toFixed(1), sum = (t) => [['aliquots', 'aliquots'], ['flushes', 'flushes'], ['lignocaine', 'lignocaine']].filter(([k]) => t[k] >= 0.05).map(([k, n]) => `${n} ${f(t[k])}`).join(', ');
  const some = (t) => t.inMl >= 0.05 || t.outMl >= 0.05, note = (t) => (sum(t) ? ` (${sum(t)})` : '');
  const rows = [
    ...(some(R.early) ? [[`Before the first aliquot${note(R.early)}`, R.early.inMl, R.early.outMl]] : []),
    [`From the first aliquot, in the pots${some(R.over) ? '' : note(R.since)}`, R.pots.inMl, R.pots.outMl],
    ...(some(R.over) ? [['After the last pot was sealed', R.over.inMl, R.over.outMl]] : []),
    ['Whole run', R.inMl, R.outMl],
  ];
  const pct = (out, inn) => (inn > 0 ? Math.round((100 * out) / inn) : 0), left = Math.max(0, R.early.inMl - R.early.outMl), own = pct(R.pots.outMl, R.pots.inMl);
  const clear = left <= LEFT * R.pots.inMl && own <= 100;
  return {
    rows, percent: pct(R.outMl, R.inMl), clear, own, leftMl: left,
    balance: R.outMl > R.inMl ? `${f(R.outMl - R.inMl)} mL more came back than went in: secretions or blood came up with it` : `${f(R.inMl - R.outMl)} mL not suctioned back`,
    lavage: clear ? `${own}%` : left > LEFT * R.pots.inMl ? `Cannot be told: ${f(left)} mL given before it had not been suctioned back, and may have come up with it` : 'Cannot be told: secretions or blood came up with it',
  };
}

/** The lavage in the results: the pots, what came back, how it was drawn, and what had come up the channel before it. */
export function lavageSection(L, nameOf) {
  const sec = el('section', 'sum-checklist sum-lavage'), row = el('div', 'pots');
  const A = fluidAccount(L.run), B = L.before, S = L.suction, [lo, hi] = LAVAGE.aimMmHg.value, hard = LAVAGE.hardMmHg.value[0];
  sec.append(el('h3', null, `Lavage: ${L.run.pots.outMl.toFixed(0)} mL in the pots. Whole run: ${L.run.outMl.toFixed(0)} mL back of ${L.run.inMl.toFixed(0)} mL (${A.percent}%)`), row);
  new Pots(row).show(L.pots);
  const from = Object.entries(B.from).filter(([, t]) => t.ml >= 0.05).sort((a, b) => b[1].ml - a[1].ml).map(([id, t]) => `${nameOf(id)} ${t.ml.toFixed(1)} mL`);
  const thick = [[B.mucusMl, 'mucus'], [B.bloodMl, 'blood']].filter(([ml]) => ml >= 0.05).map(([ml, what]) => `${ml.toFixed(1)} mL ${what}`);
  const sums = el('table', 'sum-table sum-fluid'), head = el('tr');
  head.append(el('th', null, 'Fluid, mL'), el('td', null, 'Instilled'), el('td', null, 'Suctioned back')); sums.append(head);
  for (const [k, a, b] of A.rows) { const tr = el('tr'); tr.append(el('th', null, k), el('td', null, a.toFixed(1)), el('td', null, b.toFixed(1))); sums.append(tr); }
  sec.append(sums);
  const t = el('table', 'sum-table words');
  for (const [k, val] of [
    ['Balance of the whole run', A.balance],
    ['Return of the lavage by itself (30% or more is a good sample, under 10% can mislead)', A.lavage],
    [`Suction with the scope wedged (aim for ${lo} to ${hi} mmHg)`, S ? `${S.meanMmHg} mmHg on average, ${S.maxMmHg} at the most${S.hardS >= 1 ? `; over ${hard} mmHg for ${S.hardS.toFixed(0)} s, which shuts the small airways` : ''}` : 'None'],
    ['Drawn up before the first aliquot (it contaminates the channel)', B.ml >= 0.05 ? `${B.ml.toFixed(1)} mL${thick.length ? `, of which ${thick.join(' and ')}` : ''}. From: ${from.slice(0, 4).join(', ')}${from.length > 4 ? ' and others' : ''}` : 'Nothing'],
    ['In the pots, but drawn up without a wedge', L.strayMl >= 0.05 ? `${L.strayMl.toFixed(1)} mL` : 'Nothing'],
  ]) { const tr = el('tr'); tr.append(el('th', null, k), el('td', null, val)); t.append(tr); }
  sec.append(t, el('p', 'sum-note', 'Return and suction limits: American Thoracic Society 2012. How quickly strong suction shuts the airways, and the colours, haze and froth in the pots, are estimates.'));
  return sec;
}
