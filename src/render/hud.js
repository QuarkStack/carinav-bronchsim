// Heads-up display. The panel (HTML) keeps in view what is needed at every moment: the timer, where the tip is, and
// the handle (lever gauge with the controller's hold-mode lock, roll against the soft and hard limits, insertion).
// Everything else folds away below it: the 18-slot tracker, the training aids, the procedure data (contacts, red-out,
// forces, saline, lignocaine, coughs) and the controls. A closed fold still shows its main figure. Folds the trainee has not set
// themselves open as far as the window has room (fit). The learning points stand beside the picture (ui/layout.js).
// The overlay (2D canvas over the view) draws the
// training aids: orifice labels and the clock ring that shows where anterior is. The aid buttons switch each
// training aid (labels, clock ring, outside view, segment tracker, tip position); training mode starts with all
// of them off. CSP-safe: no inline styles, values are set through the CSSOM or SVG attributes.

import { SLOTS, RIGHT_SLOTS, LEFT_SLOTS } from '../anatomy/tree.js';
import { UPPER_REGIONS } from '../anatomy/upper.js';
import { landmarksOf } from '../anatomy/landmarks.js';
import { CARE } from '../scope/lens-care.js';
import { Pleth } from './pleth.js';
import { LAVAGE, mmHgOf } from '../scope/lavage.js';
import { Pots } from '../ui/pots.js';
import { balloonWords } from '../scope/balloon.js';
import { heaveAt } from '../anatomy/heave.js';

/** The silence button's sign, as on a monitor: an alarm sounding, and a tick for "seen". */
function silenceIcon() {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 38 24'); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', 'M9 3 L2 17 H16 Z M13 2.5 Q18 5 18.5 11 M20 15 L24 21 L35 3');
  svg.append(path);
  return svg;
}

/** DualSense face buttons drawn as their symbols (the colours follow the controller's). */
import { padIcon } from '../ui/pad-icons.js';
const PAD_GLYPHS = { Cross: { text: '✕', cls: 'pad-x', icon: 'Cross' }, Circle: { text: '○', cls: 'pad-o', icon: 'Circle' }, Square: { text: '□', cls: 'pad-sq', icon: 'Square' }, Triangle: { text: '△', cls: 'pad-tri', icon: 'Triangle' } };

const DEG = Math.PI / 180;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs) => { const e = document.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

/** Display names for labels: segments by their code, larger airways by name. */
export const LABEL_NAMES = {
  RMB: 'Right main', LMB: 'Left main', RUL: 'RUL', BI: 'BI', RML: 'RML', RLL: 'RLL', 'RLL-BT': 'Basal trunk',
  LUL: 'LUL', 'LUL-UD': 'Upper division', LING: 'Lingula', LLL: 'LLL', 'LLL-BT': 'Basal trunk',
};

/** Training aids, in the order of their buttons: [name, button text, key]. */
export const AIDS = [
  ['labels', 'Labels', 'L'], ['clock', 'Clock', 'C'], ['overview', 'Outside view', 'O'],
  ['tracker', 'Segments', 'T'], ['where', 'Tip position', 'P'], ['learn', 'Learning points', 'I'],
];
export const AID_TITLES = {
  labels: 'Orifice labels on the view',
  clock: 'Clock ring: where anterior is',
  overview: 'Outside view of the tree with the scope in it',
  tracker: 'Segment tracker: which segments you have seen and entered, with the counts',
  where: 'Tip position: the airway the tip is in, and its segment on the tracker',
  learn: 'Learning points: how to recognise the airway the tip is in, and tips for moving on from it; down to the cords, what to look for and when to refer to ENT',
};

/** Where the tip is, in words, for the airways whose label is short. */
const WHERE = { TR: 'trachea', RMB: 'right main bronchus', LMB: 'left main bronchus', BI: 'bronchus intermedius' };

/** The panel's folds, in order: [id, title]; and the order in which they open while there is room. */
const FOLDS = [['segments', 'Segments'], ['aids', 'Training aids'], ['data', 'Procedure data'], ['controls', 'Controls']];

const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };

export function fmtTime(s) {
  s = s >= 0 ? Math.round(s * 10) / 10 : 0; // (rounded first, or 119.96 s reads 1:60.0)
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`;
}

export class Hud {
  /** root: the panel; learnRoot: the learning points beside the picture; folds: { id: open } as the trainee left them. */
  constructor(root, learnRoot, folds = {}, onFold = () => {}) {
    this.root = root;
    this.learnEl = learnRoot;
    this.folds = folds;
    this.onFold = onFold;
    this.slotEls = {};
    this._build();
    this.labelsOn = true;
    this.clockOn = true;
    this.trackerOn = true;
    this.whereOn = true;
  }

  /** Show which aids are on (buttons) and hide the tracker and the tip position when they are off. */
  setAids(ui, training, naming = false) {
    for (const [name] of AIDS) {
      const b = this.aidBtns[name];
      b.classList.toggle('on', !!ui[name]);
      b.setAttribute('aria-pressed', ui[name] ? 'true' : 'false');
    }
    this.trackerOn = !!ui.tracker;
    this.whereOn = !!ui.where;
    this.root.classList.toggle('no-tracker', !ui.tracker);
    this.root.classList.toggle('no-where', !ui.where);
    this.learnOn = !!ui.learn;
    this.learnEl.hidden = !ui.learn;
    put(this.foldEls.aids.info, `${AIDS.filter(([name]) => ui[name]).length} on`);
    this.fitted = false;
    if (!ui.learn) this._learnId = undefined;
    this.modeEl.hidden = !training && !naming && !this.targetText;
    this.naming = !!naming;
    this.training = !!training;
    if (this._nameFor !== !!this.fromMouth && this.nameKeySets) { this._nameFor = !!this.fromMouth; this.setNameKeys(this.nameKeySets); }
    if (this.targetText) this.modeEl.textContent = this.targetText;
    else this.modeEl.textContent = naming ? this._nameLine() : 'Training: aids hidden. Esc, then Finish when you are done';
    this.nameBtn.hidden = !naming;
  }

  /**
   * The keys and controller buttons that do Name, from the Controls settings (feedback 19/12/2026: show the
   * controller button beside the key), e.g. "N, or Square".
   */
  setNameKeys(label) {
    let caps = null;
    if (label && typeof label === 'object') { this.nameKeySets = label; caps = this._nameCaps(); label = caps.map((c) => c.text).join(', or ') || 'no key set: see Controls'; }
    this.nameKeys = label;
    // the button shows the key or the controller symbol as a key cap, like the choices card's legend (feedback
    // 20/12/2026: only the device used last)
    this.nameBtn.textContent = this.fromMouth ? 'Name it ' : 'Name the opening ';
    if (caps && caps.length) for (const c of caps) {
      // controller buttons as drawn icons (centred at any display scale), keys as text
      const ic = c.icon && padIcon(c.icon);
      const cap = el('span', `cap ${c.cls}${ic ? ' icon' : ''}`, ic ? null : c.text);
      if (ic) { cap.append(ic); cap.title = c.text; }
      this.nameBtn.append(cap);
    }
    else this.nameBtn.append(`(${label})`);
    if (this.naming) this.modeEl.textContent = this._nameLine();
  }

  /**
   * The input the trainee used last, 'pad' or 'keys' (feedback 20/12/2026: show only that device's symbols, as most
   * games do). Sets a class on the page for the choices card's legend and relabels the Name button.
   */
  setInputKind(kind) {
    if (this.inputKind === kind) return;
    this.inputKind = kind;
    document.body.classList.toggle('input-pad', kind === 'pad');
    document.body.classList.toggle('input-keys', kind !== 'pad');
    if (this.nameKeySets) this.setNameKeys(this.nameKeySets);
  }

  /** The Name key caps for the device used last: { text, cls } each, controller buttons as their symbols. */
  _nameCaps() {
    const { keys = [], pads = [] } = this.nameKeySets || {};
    const padCaps = pads.map((p) => PAD_GLYPHS[p] || { text: p, cls: '' });
    const keyCaps = keys.map((k) => ({ text: k, cls: '' }));
    return this.inputKind === 'pad' ? (padCaps.length ? padCaps : keyCaps) : (keyCaps.length ? keyCaps : padCaps);
  }

  /** The target drill's line on the view (null: back to the mode line). */
  setTarget(text) {
    this.fitted = false;
    this.targetText = text || null;
    this.modeEl.classList.toggle('target', !!text);
    if (text) { this.modeEl.hidden = false; this.modeEl.textContent = text; }
    else {
      this.modeEl.hidden = !this.training && !this.naming;
      this.modeEl.textContent = this.naming ? this._nameLine() : 'Training: aids hidden. Esc, then Finish when you are done';
    }
  }

  _nameLine() { return `Name as you go: aim at an opening${this.fromMouth ? ' or a landmark' : ''} and press Name (${this.nameKeys}). Esc, then Finish when you are done`; }

  /** Lights the Name button while the view is aimed at something that can be named. */
  setNameReady(on) {
    if (this.nameReady === on) return;
    this.nameReady = on;
    this.nameBtn.classList.toggle('ready', on);
  }

  _build() {
    const r = this.root;
    r.textContent = '';
    // run
    const run = el('section', 'hud-run');
    this.timer = el('div', 'hud-timer', '0:00.0');
    this.status = el('div', 'hud-status', 'Not started');
    this.modeEl = el('div', 'hud-mode', 'Training: aids hidden. Esc, then Finish when you are done');
    this.modeEl.hidden = true;
    this.whereEl = el('div', 'hud-where', '');
    this.nameKeys = 'N, or Square';
    this.nameBtn = el('button', 'btn small primary hud-name', 'Name the opening (N, or Square)');
    this.nameBtn.title = 'Aim the centre of the view at an opening, then name it';
    this.nameBtn.hidden = true;
    this.spo2El = el('div', 'hud-spo2');
    this.spo2El.title = 'Oxygen saturation at the finger: it is about 20 seconds late';
    this.bpmEl = el('div', 'hud-bpm');
    this.bpmEl.title = 'Pulse from the finger probe, with the same delay as the saturation';
    this.plethEl = el('canvas', 'hud-pleth');
    this.plethEl.setAttribute('role', 'img'); this.plethEl.setAttribute('aria-label', 'Pulse trace of the finger probe');
    this.pleth = new Pleth(this.plethEl);
    const time = el('div', 'hud-time');
    time.append(this.timer, this.spo2El, this.bpmEl, this.status, this.plethEl);
    // the monitor's alarm (scope/alarm.js): its banner, which stays until it is tapped, and the silence button beside it
    this.alarmEl = el('div', 'hud-alarm');
    this.alarmBtn = el('button', 'alarm-banner');
    this.alarmBtn.title = 'Tap to clear this banner';
    this.silenceBtn = el('button', 'alarm-silence');
    this.silenceBtn.append(silenceIcon(), this.silenceLeft = el('span', null, ''));
    this.alarmEl.append(this.alarmBtn, this.silenceBtn);
    run.append(this.alarmEl, time, this.whereEl, this.modeEl, this.nameBtn);
    // the folds: a line with the title and the main figure, and what opens under it
    this.foldEls = {};
    for (const [id, title] of FOLDS) {
      const box = el('details', 'hud-fold'), head = el('summary', null), info = el('span', 'fold-info', '');
      head.append(el('span', 'fold-title', title), info);
      box.dataset.fold = id;
      box.append(head);
      head.addEventListener('click', () => {
        // the element opens or closes by itself after this
        this.folds[id] = !box.open;
        this.onFold(this.folds);
        head.blur(); // so that Space stays a control of the scope
        if (this.folds[id]) requestAnimationFrame(() => box.scrollIntoView({ block: 'nearest' }));
      });
      this.foldEls[id] = { box, info };
    }
    // training aid buttons
    const aids = el('div', 'hud-aids');
    const row = el('div', 'aid-row');
    this.aidBtns = {};
    for (const [name, text, key] of AIDS) {
      const b = el('button', 'btn tiny toggle aid', `${text} (${key})`);
      b.dataset.aid = name;
      b.title = AID_TITLES[name];
      b.setAttribute('aria-pressed', 'true');
      this.aidBtns[name] = b;
      row.append(b);
    }
    aids.append(row);
    // slots
    const slots = el('div', 'hud-slots');
    for (const [title, list] of [['Right', RIGHT_SLOTS], ['Left', LEFT_SLOTS]]) {
      const col = el('div', 'slot-col');
      col.append(el('h3', null, title));
      const grid = el('div', 'slot-grid');
      for (const s of list) {
        const t = el('div', 'slot', s);
        t.title = s;
        this.slotEls[s] = t;
        grid.append(t);
      }
      col.append(grid);
      slots.append(col);
    }
    const legend = el('div', 'slot-legend');
    legend.append(el('span', 'slot seen', 'seen'), el('span', 'slot entered', 'entered'), el('span', 'slot current', 'tip here'));
    slots.append(legend);
    this.progressEl = el('b', null, '0');
    const prog = el('div', 'hud-counts', 'Structured progress ');
    prog.append(this.progressEl);
    slots.append(prog);
    // metrics
    const met = el('div', 'hud-metrics');
    this.contactsEl = el('b', null, '0'); this.excessEl = el('b', null, '0'); this.redEl = el('b', null, '0.0 s');
    const m1 = el('span', null, 'Tip contacts '); m1.append(this.contactsEl);
    const m2 = el('span', null, 'Excess force '); m2.append(this.excessEl);
    const m3 = el('span', null, 'Red-out '); m3.append(this.redEl);
    this.lensEl = el('b', null, 'clear'); this.salineEl = el('b', null, '0.0 mL'); this.suctionEl = el('b', null, '0.0 s');
    const m4 = el('span', null, 'Lens '); m4.append(this.lensEl);
    const m5 = el('span', null, 'Fluid '); m5.append(this.salineEl);
    const m6 = el('span', null, 'Suction '); m6.append(this.suctionEl);
    this.doseEl = el('b', null, 'none'); this.coughEl = el('b', null, '0');
    const m7 = el('span', null, 'Lignocaine '); m7.append(this.doseEl);
    const m8 = el('span', null, 'Coughs '); m8.append(this.coughEl);
    met.append(m1, m2, m3, m4, m5, m6, m7, m8);
    // handle gauges
    const g = el('section', 'hud-gauges');
    // lever: vertical track, fill from the centre, commanded position marker, hold lock
    const lever = el('div', 'gauge lever');
    lever.append(el('div', 'gauge-title', 'Lever'));
    const track = el('div', 'lever-track');
    this.leverFill = el('div', 'lever-fill');
    this.leverCmd = el('div', 'lever-cmd');
    track.append(el('div', 'lever-mid'), this.leverFill, this.leverCmd);
    this.leverText = el('div', 'gauge-value', '0°');
    this.holdIcon = el('div', 'hold-icon', 'HOLD');
    this.holdIcon.title = 'Controller lever in hold mode (L3 toggles)';
    lever.append(track, this.leverText, this.holdIcon);
    // roll dial: needle on a 270 degree scale, green inside the soft limit, amber to the hard limit
    const roll = el('div', 'gauge roll');
    roll.append(el('div', 'gauge-title', 'Roll'));
    const s = svg('svg', { viewBox: '-50 -50 100 100', class: 'roll-dial' });
    const arc = (a0, a1, cls) => {
      const p = (a) => [42 * Math.sin(a * DEG), -42 * Math.cos(a * DEG)];
      const [x0, y0] = p(a0), [x1, y1] = p(a1);
      const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
      return svg('path', { d: `M ${x0.toFixed(2)} ${y0.toFixed(2)} A 42 42 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`, class: cls });
    };
    // the dial shows -240..+240 compressed into -135..+135 degrees of arc
    this.rollScale = 135 / 240;
    const k = this.rollScale;
    s.append(arc(-240 * k, -90 * k, 'arc-amber'), arc(-90 * k, 90 * k, 'arc-green'), arc(90 * k, 240 * k, 'arc-amber'));
    this.rollNeedle = svg('line', { x1: 0, y1: 0, x2: 0, y2: -36, class: 'needle' });
    s.append(this.rollNeedle, svg('circle', { cx: 0, cy: 0, r: 3.5, class: 'hub' }));
    this.rollText = el('div', 'gauge-value', '0°');
    roll.append(s, this.rollText);
    // insertion and forces
    const ins = el('div', 'gauge ins');
    ins.append(el('div', 'gauge-title', 'Insertion'));
    this.insText = el('div', 'gauge-big', '0 mm');
    ins.append(this.insText);
    const bar = (title, ticks) => {
      const w = el('div', 'fbar');
      w.append(el('span', 'fbar-title', title));
      const tr = el('div', 'fbar-track');
      const fill = el('div', 'fbar-fill');
      tr.append(fill);
      for (const [at, cls] of ticks) { const t = el('div', 'fbar-tick ' + cls); t.style.left = `${(at / 1.2) * 100}%`; tr.append(t); }
      const val = el('span', 'fbar-val', '0.00 N');
      w.append(tr, val);
      return { w, fill, val };
    };
    this.tipBar = bar('Tip', [[0.02, 'contact'], [0.5, 'excess']]);
    this.pushBar = bar('Push', [[1.0, 'slip']]);
    this.slipEl = el('div', 'slip-flag', 'Slipping');
    // suction, under it: how far the button is pressed, as a pressure; amber while the channel is blocked or it is too strong for a
    // lavage, whose usual range is marked in practice; and how far the suction on the wall is turned up
    const suck = (this.suckGauge = el('div', 'suck')), well = el('div', 'suck-track'), named = el('div', 'gauge-title', 'Suction');
    this.suckFill = el('div', 'suck-fill');
    this.suckText = el('span', 'suck-value', 'off');
    named.append(this.suckText); this.wallBtn = el('button', 'btn tiny suck-wall', '');
    well.append(el('i', 'suck-aim'), this.suckFill); suck.append(named, well, this.wallBtn);
    this.wallBtn.title = 'The suction on the wall, mmHg: turn it down to 80 mmHg for a lavage';
    suck.title = 'The suction at the tip: how far the button is pressed, of what the wall gives. A held key presses it further the longer you hold it (Controls, Key speeds); a trigger follows your finger.';
    this.jawEl = el('div', 'jaw-flag', 'Jaw thrust');
    const flags = el('div', 'ins-flags');
    flags.append(this.jawEl, this.slipEl);
    ins.append(flags, suck);
    g.append(lever, roll, ins);
    const forces = el('div', 'hud-forces');
    forces.append(this.tipBar.w, this.pushBar.w);
    forces.title = 'Tip: largest wall force on the distal 10 mm (contact counts from 0.02 N straight ahead; excess above 0.5 N). Push: resistance at the hand; the hand slips at 1 N.';
    // devices
    const dev = el('div', 'hud-devices');
    this.devList = el('div', 'dev-list');
    this.connectBtn = el('button', 'btn small', 'Connect DualSense (USB)');
    this.devNote = el('div', 'dev-note', '');
    dev.append(this.devList, this.connectBtn, this.devNote);
    // learning points (practice aid), beside the picture
    this.learnTitle = el('h3', null, 'Learning points');
    this.learnList = el('ul', 'learn-list');
    this.learnEl.replaceChildren(this.learnTitle, this.learnList);
    // the specimen pots, once there is a lavage
    this.potsEl = el('section', 'hud-pots'); this.potsEl.hidden = true;
    const potRow = el('div', 'pots');
    this.pots = new Pots(potRow);
    this.potBtn = el('button', 'btn small', 'Seal this pot');
    this.potsEl.append(el('div', 'gauge-title', 'Specimen pots'), potRow, this.potBtn);
    // the balloon blocker of the bleeding drill: a status line, while it is in the channel
    this.balloonEl = el('div', 'balloon-line'); this.balloonEl.hidden = true;
    const main = el('div', 'hud-main');
    main.append(run, g, this.balloonEl, this.potsEl);
    this.foldEls.segments.box.append(slots);
    this.foldEls.aids.box.append(aids);
    this.foldEls.data.box.append(met, forces);
    this.foldEls.controls.box.append(dev);
    const folds = el('div', 'hud-folds');
    folds.append(...FOLDS.map(([id]) => this.foldEls[id].box));
    this.mainEl = main; this.foldsEl = folds;
    r.append(main, folds);
  }

  /**
   * Open the folds the trainee has not set themselves, in order, as far as they fit without scrolling. most: px the
   * whole panel may take (a tall window), or null when the panel has the window's height.
   */
  fit(most = null) {
    this.fitted = true;
    const free = FOLDS.filter(([id]) => typeof this.folds[id] !== 'boolean').map(([id]) => this.foldEls[id].box);
    for (const [id] of FOLDS) if (typeof this.folds[id] === 'boolean') this.foldEls[id].box.open = this.folds[id];
    for (const box of free) box.open = false;
    const fits = () => (most == null ? this.foldsEl.scrollHeight <= this.foldsEl.clientHeight + 1 : this.mainEl.offsetHeight + this.foldsEl.scrollHeight <= most);
    for (const box of free) { box.open = true; if (!fits()) box.open = false; }
  }

  /** Learning points for the airway the tip is in: { id, title, points } or null (redrawn only on change). */
  setLearn(lp) {
    const id = lp ? lp.id : null;
    if (id === this._learnId) return;
    this._learnId = id;
    this.learnTitle.textContent = lp ? `Learning points: ${lp.title}` : 'Learning points';
    this.learnList.textContent = '';
    if (!lp) { this.learnList.append(el('li', 'muted', 'Move the tip into an airway.')); return; }
    for (const t of lp.points) this.learnList.append(el('li', null, t));
  }

  /** The monitor's alarm: "DESAT 86 < 90" on yellow, "*** DESAT 77 < 80" on red. */
  _alarm(A) {
    const b = A && A.banner, silent = !!A && A.silentS > 0;
    this.alarmBtn.hidden = !b;
    this.silenceBtn.hidden = !(b || silent || (A && A.on));
    if (b) { put(this.alarmBtn, `${b.level === 'high' ? '*** ' : ''}DESAT ${b.low} < ${b.below}`); this.alarmBtn.dataset.level = b.level; }
    if (this.silenceBtn.hidden) return;
    const left = silent ? Math.ceil(A.silentS) : 0;
    this.silenceBtn.disabled = !silent && !A.on;
    this.silenceBtn.classList.toggle('on', silent);
    put(this.silenceLeft, silent ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '');
    const says = silent ? 'Alarm silenced: press to hear it again' : 'Silence the alarm for 2 minutes';
    if (this.silenceBtn.title !== says) { this.silenceBtn.title = says; this.silenceBtn.setAttribute('aria-label', says); this.silenceBtn.setAttribute('aria-pressed', String(silent)); }
  }

  /** Per-frame update from drill.readout() plus UI state. */
  update(ro, drill, ui) {
    this.timer.textContent = fmtTime(ro.t);
    const phaseText = {
      ready: 'Ready: advance, roll or move the lever to start',
      running: ui.replay ? `Replay ${ui.replaySpeed}x` : 'Running',
      paused: 'Paused', finished: 'Finished',
    };
    this.status.textContent = phaseText[ro.phase] || ro.phase;
    this.spo2El.hidden = this.bpmEl.hidden = this.plethEl.hidden = ro.spo2 == null;
    if (ro.spo2 != null) {
      const low = ro.spo2 < 85 ? 2 : ro.spo2 < 90 ? 1 : 0;
      const S = drill.patient.spasm;
      put(this.bpmEl, `HR ${drill.patient.bpmAt(ro.spo2)}`);
      put(this.spo2El, `SpO₂ ${ro.spo2}%`); this.spo2El.dataset.o2 = ro.prongs ? `O₂ ${ro.prongs} L/min` : ''; this.spo2El.dataset.low = low || '';
      this.pleth.draw({ t: ro.t, spo2: ro.spo2, fights: S ? 1 - S.air : 0, beats: drill.patient.beats, races: drill.patient.races, colour: ['#3fd0c9', '#f2b84b', '#ff6b5e'][low] });
    }
    this._alarm(ui.alarm);
    this.status.dataset.phase = ro.phase;
    put(this.foldEls.segments.info, `${ro.entered} / ${ro.available ?? 18} entered`);
    this.progressEl.textContent = String(ro.progress);
    const sc = drill.scorer;
    for (const s of SLOTS) {
      const st = sc.slots[s], t = this.slotEls[s];
      t.classList.toggle('absent', !sc.available.includes(s));
      t.classList.toggle('seen', st.seen && !st.entered);
      t.classList.toggle('entered', st.entered);
      t.classList.toggle('current', this.whereOn && sc.current === s);
    }
    const at = ro.live, where = at.region ? UPPER_REGIONS[at.region].replace(/^./, (c) => c.toLowerCase()) : at.branch ? WHERE[at.branch] || LABEL_NAMES[at.branch] || at.branch : null;
    this.whereEl.textContent = !this.whereOn ? '' : ro.out ? 'Scope out of the patient' : at.region === 'outside' ? `Tip ${where}` : where ? `Tip in ${where}` : '';
    this.contactsEl.textContent = String(ro.contacts);
    this.excessEl.textContent = String(ro.excess);
    this.redEl.textContent = `${ro.redOutS.toFixed(1)} s`;
    this.lensEl.textContent = ro.lens;
    this.lensEl.classList.toggle('amber', ro.lens !== 'clear');
    put(this.foldEls.data.info, `lens ${ro.lens}`);
    this.foldEls.data.info.classList.toggle('amber', ro.lens !== 'clear');
    // what went in is the saline and the lignocaine; what came up is all of it, mucus and anything else too: a suction
    // trap cannot tell them apart
    const { instilledMl: gave = 0, suckedMl: back = 0 } = ro;
    this.salineEl.textContent = gave || back ? `${gave.toFixed(1)} mL instilled, ${back.toFixed(1)} mL returned` : '0.0 mL';
    this.suctionEl.textContent = `${ro.suctionS.toFixed(1)} s`;
    this.doseEl.textContent = ro.doses ? `${ro.lignocaineMg} mg (${ro.doses * CARE.doseMl.value} mL of ${ro.lignocaine}%)` : 'none';
    this.coughEl.textContent = String(ro.coughs);
    // lever: fill from the middle, + up; the scale is the larger of the two angulations
    const full = Math.max(ro.upMax, ro.downMax);
    const frac = ro.leverAngle / full;
    this.leverFill.style.transform = `scaleY(${Math.abs(frac).toFixed(3)})`;
    this.leverFill.classList.toggle('down', frac < 0);
    const cmd = ui.leverCmd ?? 0;
    const cmdAngle = cmd >= 0 ? cmd * ro.upMax : cmd * ro.downMax;
    this.leverCmd.style.top = `${(50 - 50 * cmdAngle / full).toFixed(2)}%`;
    this.leverText.textContent = `${ro.leverAngle >= 0 ? 'up' : 'down'} ${Math.abs(ro.leverAngle / DEG).toFixed(0)}°`;
    this.holdIcon.classList.toggle('on', !!ui.leverHold);
    const pressed = ro.suction || 0;
    this.suckFill.style.transform = `scaleX(${pressed.toFixed(3)})`;
    const mmHg = mmHgOf(pressed), T = ro.trap, teach = drill.mode !== 'training';
    this.suckText.textContent = pressed > 0.01 ? `${Math.round(mmHg)} mmHg` : 'off';
    this.suckGauge.classList.toggle('on', pressed > 0.01);
    this.suckGauge.classList.toggle('blocked', !!ro.blocked || (!!T && teach && mmHg > LAVAGE.hardMmHg.value[0]));
    this.suckGauge.classList.toggle('aim', !!T && teach);
    put(this.wallBtn, `Wall ${ui.wallMmHg ?? LAVAGE.fullMmHg.value}${ui.wallKey ? ` (${ui.wallKey})` : ''}`);
    const B = ro.balloon, inB = !!B && B.state !== 'out';
    if (this.balloonEl.hidden === inB) { this.balloonEl.hidden = !inB; this.fitted = false; }
    if (inB) { put(this.balloonEl, balloonWords(B, teach)); this.balloonEl.dataset.hold = !teach ? '' : B.stretch >= 0.5 ? 'over' : B.hold >= 0.9 ? 'sealed' : B.ml > 0.02 ? 'leak' : ''; }
    if (this.potsEl.hidden !== !T) { this.potsEl.hidden = !T; this.fitted = false; }
    if (T) {
      this.pots.show(T.pots);
      put(this.potBtn, T.open ? `Seal pot ${T.pots.length}${ui.potKey ? ` (${ui.potKey})` : ''}` : `All ${T.pots.length} pots sealed`);
      this.potBtn.disabled = !T.open || T.open.ml < 0.5;
    }
    // roll
    const rd = ro.roll / DEG;
    this.rollNeedle.setAttribute('transform', `rotate(${(rd * this.rollScale).toFixed(1)})`);
    this.rollNeedle.setAttribute('class', Math.abs(rd) > 90 ? 'needle amber' : 'needle');
    this.rollText.textContent = `${rd >= 0 ? '+' : '−'}${Math.abs(rd).toFixed(0)}°${ui.clutch ? ' clutch' : ''}`;
    this.insText.textContent = `${ro.insertion.toFixed(0)} mm`;
    const setBar = (b, f, warn) => {
      b.fill.style.transform = `scaleX(${Math.min(1, f / 1.2).toFixed(3)})`;
      b.fill.classList.toggle('warn', warn);
      b.val.textContent = `${f.toFixed(2)} N`;
    };
    setBar(this.tipBar, ro.tipForce, ro.tipForce > 0.5);
    setBar(this.pushBar, Math.max(0, ro.axialForce), ro.slipping);
    this.slipEl.classList.toggle('on', ro.slipping);
    this.jawEl.classList.toggle('on', !!ro.jaw);
  }

  /** Device chips: [{ name, state: 'on' | 'off' | 'warn', detail }]. */
  setDevices(list, note) {
    this.devList.textContent = '';
    for (const d of list) {
      const c = el('span', 'dev ' + d.state, d.name);
      if (d.detail) c.title = d.detail;
      this.devList.append(c);
    }
    this.devNote.textContent = note || '';
    const pad = list.find((d) => /DualSense|Gamepad/.test(d.name) && d.state !== 'off');
    put(this.foldEls.controls.info, pad ? pad.name : list.some((d) => d.name === 'Touch') ? 'Touch' : 'Keyboard and mouse');
    this.foldEls.controls.info.classList.toggle('amber', !!pad && pad.state === 'warn');
  }

  /**
   * The balloon's marker over the view (the bleeding drill): a ring where the balloon lies, as large as it is seen from here, drawn
   * whatever aids are on; dashed while a wall hides it. Practice colours it by what it does (teal sealed, amber leaking, red
   * overstretched); training leaves it white. b: the balloon's readout; the other arguments as drawOverlay. drawn: the balloon itself is
   * in the picture (balloon-view.js), so the ring is left to practice, and there only while a wall hides the balloon.
   */
  drawBalloon(ctx, b, sdf, lens, circle, halfFov, heave = null, teach = true, drawn = false) {
    if (!b || b.state === 'out' || !b.at || (drawn && !teach)) return;
    const { cx, cy, r } = circle, f = lens.fwd, u = lens.up;
    const right = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    let vx = b.at[0] - lens.pos[0], vy = b.at[1] - lens.pos[1], vz = b.at[2] - lens.pos[2];
    const dist = Math.hypot(vx, vy, vz);
    if (dist < 1) return;
    const d = [vx / dist, vy / dist, vz / dist], here = [0, 0, 0], there = [0, 0, 0];
    if (heave) { heaveAt(heave, ...lens.pos, here); heaveAt(heave, ...b.at, there); vx += there[0] - here[0]; vy += there[1] - here[1]; vz += there[2] - here[2]; }
    const th = Math.acos(Math.max(-1, Math.min(1, (vx * f[0] + vy * f[1] + vz * f[2]) / Math.hypot(vx, vy, vz))));
    if (th > halfFov) return;
    const az = Math.atan2(vx * u[0] + vy * u[1] + vz * u[2], vx * right[0] + vy * right[1] + vz * right[2]), rho = (th / halfFov) * r;
    const sx = cx + rho * Math.cos(az), sy = cy - rho * Math.sin(az);
    const rad = Math.max(7, (Math.atan2(Math.max(b.mm, 2.5) / 2, dist) / halfFov) * r);
    const hidden = sdf.raycast(lens.pos, d, dist) < dist - 1.5;
    if (drawn) { // its near end, half its width in front of its centre, may be in sight while the centre is not
      const e = b.at.map((c, k) => c - (b.mm / 2) * b.dir[k] - lens.pos[k]), mm = Math.hypot(...e);
      if (!hidden || (mm > 0.5 && sdf.raycast(lens.pos, e.map((c) => c / mm), mm) >= mm - 1.5)) return;
    }
    const colour = !teach || b.ml < 0.02 ? '#e8eaee' : b.stretch >= 0.5 ? '#ff6b5e' : b.hold >= 0.9 ? '#3fd0c9' : '#f2b84b';
    ctx.save();
    ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineWidth = 2.5; ctx.globalAlpha = hidden ? 0.6 : 0.95;
    ctx.setLineDash(hidden ? [5, 4] : []);
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 2 * Math.PI); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(sx, sy, 2.5, 0, 2 * Math.PI); ctx.fill();
    ctx.restore();
  }

  /**
   * Training aids over the view. circle in CSS pixels; lens { pos, fwd, up }; halfFov in rad.
   * Labels: larger airways by name and segments by code, at their mouths, only when the mouth is in view and
   * nothing hides it. Clock ring: a ring fixed to the screen with a marker where anterior lies.
   */
  drawOverlay(ctx, airway, sdf, scorer, lens, circle, halfFov, heave = null) {
    const { cx, cy, r } = circle;
    const f = lens.fwd, u = lens.up;
    const right = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    if (this.clockOn) {
      ctx.save();
      const R = r + 12;
      ctx.strokeStyle = 'rgba(200,215,230,0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
      for (let h = 0; h < 12; h++) {
        const a = (h / 12) * 2 * Math.PI;
        const l = h % 3 === 0 ? 7 : 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * (R - l / 2), cy - Math.cos(a) * (R - l / 2));
        ctx.lineTo(cx + Math.sin(a) * (R + l / 2), cy - Math.cos(a) * (R + l / 2));
        ctx.stroke();
      }
      // anterior (-Y in the LPS frame) projected onto the image plane
      const A = [0, -1, 0];
      const along = A[0] * f[0] + A[1] * f[1] + A[2] * f[2];
      const ax = A[0] * right[0] + A[1] * right[1] + A[2] * right[2];
      const ay = A[0] * u[0] + A[1] * u[1] + A[2] * u[2];
      const alpha = 1 - smooth(0.85, 0.98, Math.abs(along));
      if (alpha > 0.02) {
        const az = Math.atan2(ay, ax);
        const x = cx + Math.cos(az) * R, y = cy - Math.sin(az) * R;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#3fd0c9';
        ctx.beginPath(); ctx.arc(x, y, 11, 0, 2 * Math.PI); ctx.fill();
        ctx.fillStyle = '#04201f';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('A', x, y + 0.5);
      }
      ctx.restore();
    }
    if (!this.labelsOn) return;
    const items = [], here = [0, 0, 0], there = [0, 0, 0];
    if (heave) heaveAt(heave, ...lens.pos, here);
    const consider = (id, name, point, slot) => {
      let vx = point[0] - lens.pos[0], vy = point[1] - lens.pos[1], vz = point[2] - lens.pos[2];
      const dist = Math.hypot(vx, vy, vz);
      if (dist < 1.5 || dist > 70) return;
      const d = [vx / dist, vy / dist, vz / dist];
      if (heave) { heaveAt(heave, ...point, there); vx += there[0] - here[0]; vy += there[1] - here[1]; vz += there[2] - here[2]; } // where it is seen (heave.js)
      const cosA = (vx * f[0] + vy * f[1] + vz * f[2]) / Math.hypot(vx, vy, vz);
      const th = Math.acos(Math.max(-1, Math.min(1, cosA)));
      if (th > halfFov - 3 * DEG) return;
      if (sdf.raycast(lens.pos, d, dist) < dist - 1.5) return; // hidden behind a wall or spur
      const x = vx * right[0] + vy * right[1] + vz * right[2], y = vx * u[0] + vy * u[1] + vz * u[2];
      const az = Math.atan2(y, x), rho = (th / halfFov) * r;
      items.push({ id, name, dist, slot, sx: cx + rho * Math.cos(az), sy: cy - rho * Math.sin(az) });
    };
    for (const s of SLOTS) {
      // a slot with several mouths (a variant that splits its segment bronchus) labels each by its own bronchus
      const mouths = airway.slotTops ? airway.slotTops[s] || [] : airway.orifices[s] ? [airway.orifices[s]] : [];
      for (const o of mouths) consider(o.branch, o.branch === s ? s : o.branch.startsWith(s) ? o.branch : `${o.branch} (${s})`, o.point, s);
    }
    for (const id of Object.keys(LABEL_NAMES)) { const b = airway.byId[id]; if (b) consider(id, LABEL_NAMES[id], b.orifice, null); }
    for (const m of landmarksOf(sdf)) consider(m.id, m.name, m.centre, null); // the upper airway, from the mouth
    // nearest first; each label tries right, left, above and below its dot and is dropped if all overlap
    items.sort((a, b) => a.dist - b.dist);
    const placed = [];
    const hits = (b) => placed.some((p) => b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y);
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const it of items.slice(0, 12)) {
      const size = Math.round(Math.max(11, Math.min(16, 18 - it.dist / 8)));
      ctx.font = `600 ${size}px system-ui, sans-serif`;
      const w = ctx.measureText(it.name).width + 10, h = size * 1.4;
      const dot = { x: it.sx - 4, y: it.sy - 4, w: 8, h: 8 };
      if (hits(dot)) continue;
      const tries = [[6, -h / 2], [-6 - w, -h / 2], [-w / 2, -h - 6], [-w / 2, 6]];
      let box = null;
      for (const [dx, dy] of tries) {
        const b = { x: it.sx + dx, y: it.sy + dy, w, h };
        if (!hits(b)) { box = b; break; }
      }
      if (!box) continue;
      placed.push(box, dot);
      const entered = it.slot && scorer.slots[it.slot].entered;
      const colour = entered ? '#7ee2a8' : '#ffffff';
      ctx.fillStyle = colour;
      ctx.beginPath(); ctx.arc(it.sx, it.sy, 3, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = 'rgba(8,12,16,0.62)';
      roundRect(ctx, box.x, box.y, box.w, box.h, 4);
      ctx.fill();
      ctx.fillStyle = colour;
      ctx.fillText(it.name, box.x + 5, box.y + h / 2 + 0.5);
    }
    ctx.restore();
  }
}

function smooth(e0, e1, x) { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
