// What can be done for the patient, in the learning points' place beside the picture (24/12/2026). With the scope right out
// it has the choices at the bedside: always the same ones in the same order, so that in training they give nothing away. In
// practice, during a laryngospasm, the card is there with the scope still in as well: it lists what the patient needs, says
// why, and ticks each step off as it is done. The results use the same words for what was done and what was not.

import { $, el } from './dom.js';

/** Each line: what it is called, what it says once it is done, and why or how (shown in practice, and in the results for what was missed). */
export const LINES = {
  prongs: ['Oxygen by nasal prongs', 'Oxygen by nasal prongs', 'SpO₂ has been more than 4% down, or under 90%, for over a minute. Each press turns it up: 2, 4, 6 L/min, then off.'],
  clear: ['Scope out of the larynx', 'Scope out of the larynx', 'Draw straight back, then right out of the mouth. Never push through.'],
  help: ['Call for help', 'Help is on its way', 'Do not wait for SpO₂: it lags by 20 s or more.'],
  mask: ['100% oxygen: tight mask with CPAP', '100% oxygen: tight mask with CPAP', 'Scope right out first. Steady pressure, no hard squeezes.'],
  jaw: ["Jaw thrust with Larson's manoeuvre", "Jaw thrust with Larson's manoeuvre", 'Press hard in the notch behind each earlobe.'],
  sedate: ['Ask anaesthetics to deepen sedation', 'Deeper sedation asked for', 'If it is not easing. Takes about half a minute.'],
  wipe: ['Wipe the lens on the gauze', '', ''],
  in: ['Go back in', '', ''],
};

/** The choices at the bedside in this run, in the order they always have. */
export const choicesOf = (d) => [...(d.spasm ? ['help', 'mask'] : []), ...(d.jawMatters ? ['jaw'] : []), ...(d.spasm ? ['sedate'] : []), 'prongs', 'wipe', 'in'];

/** What the card shows for a run now: { title, note, out, lines: [{ id, n, text, why, done, due, can }] }, or null for no card. */
export function cardOf(d) {
  const R = d.rescue, P = d.patient, teach = d.mode !== 'training' && !!R.now, out = R.out && !R.returning;
  const wants = d.mode !== 'training' && P.oxygen.wants && R.prongs < 6; // oxygen is called for (practice says so; training leaves it to the monitor)
  if (d.phase !== 'running' || !(out || teach)) return null;
  const done = { clear: P.clear, prongs: R.prongs > 0, help: R.helpS !== null, mask: R.mask, jaw: P.jaw, sedate: R.deepS !== null };
  const lines = choicesOf(d).map((id, i) => ({ id, n: i + 1, can: id === 'jaw' || R.can(id) })).filter((l) => out || !['wipe', 'in'].includes(l.id));
  if (teach) lines.unshift({ id: 'clear', n: null, can: false });
  for (const l of lines) {
    const [text, then, why] = LINES[l.id];
    l.done = !!done[l.id]; l.text = l.id === 'help' && R.there ? 'Help is here' : l.id === 'prongs' ? `Oxygen by nasal prongs${R.prongs ? `: ${R.prongs} L/min` : ''}` : l.done ? then : text;
    l.why = (teach || (l.id === 'prongs' && wants)) && !l.done ? why : ''; l.due = (teach && l.id in done && l.id !== 'sedate' && l.id !== 'prongs' && !l.done) || (l.id === 'prongs' && wants);
  }
  const S = P.spasm;
  return { title: teach ? 'Laryngospasm: an emergency' : 'At the bedside', out, lines,
    note: !teach ? '' : S.air === 0 ? 'The cords are shut: no sound, no air moving.' : S.closing > 0 ? 'A crowing stridor: the cords are closing.' : 'Stridor again: the cords are coming apart. Keep going.' };
}

export class BedsideCard {
  /** onPick(id): a line was chosen. */
  constructor(root, onPick) { this.root = root; this.onPick = onPick; this.sel = 'wipe'; this.now = null; this._was = ''; }

  get shown() { return !!this.now; }

  /** now: from cardOf; keys: how it is worked from the device in use, in words. */
  show(now, keys) {
    if (now && now.out && !(this.now && this.now.out)) this.sel = 'wipe';
    this.now = now;
    const was = JSON.stringify([now, now && now.out && this.sel, keys]);
    if (was === this._was) return;
    this._was = was;
    this.root.hidden = !now;
    if (!now) return;
    this.root.classList.toggle('alarm', now.title !== 'At the bedside');
    const head = el('div', 'care-head');
    head.append(el('h3', null, now.title), ...(now.note ? [el('p', 'care-note', now.note)] : []), ...(now.out && keys ? [el('p', 'care-keys', keys)] : []));
    this.root.replaceChildren(head, ...now.lines.map((l) => {
      const b = el('button', `care-line${l.done ? ' done' : l.due ? ' due' : ''}${now.out && l.id === this.sel ? ' sel' : ''}`);
      b.disabled = !l.can;
      b.append(el('span', 'care-mark', l.done ? '✓' : l.n === null ? '!' : String(l.n)), el('span', 'care-text', l.text));
      if (l.why) b.append(el('span', 'care-why', l.why));
      b.addEventListener('click', (e) => { e.currentTarget.blur(); this.onPick(l.id); });
      return b;
    }));
  }

  /** Pick the line with this number, if it can be chosen now. */
  number(n) { const l = this.now && this.now.lines.find((x) => x.n === n); if (l && l.can) this.onPick(l.id); return !!l; }
  /** Move the choice up (-1) or down (1), past the lines that cannot be chosen; or pick it. */
  move(by) {
    const L = this.now.lines.filter((l) => l.can), i = L.findIndex((l) => l.id === this.sel);
    if (L.length) this.sel = L[(i + by + L.length) % L.length].id;
  }
  pick() { const l = this.now.lines.find((x) => x.id === this.sel); if (l && l.can) this.onPick(l.id); }
}

/** Why a run had to end, and what happens then. */
export const ENDS = {
  team: 'Help came with the cords still shut, and the anaesthetic team took over the airway.',
  hypoxia: 'SpO₂ fell to where the run has to end with the cords still shut, and the medical emergency team took over the airway.',
  desat: 'SpO₂ fell to where the run has to end: the procedure was stopped, and the anaesthetic team took over the airway. With fluid left in the lung that is 85% by default, and 75% for anything else (debug panel, SpO₂ window).',
  again: 'A second laryngospasm: the procedure was stopped, and the anaesthetic team took over the airway.',
  low: 'The cords opened, but SpO₂ had fallen below 85%: the procedure was stopped, and the patient is watched for 2 to 3 hours.',
};
