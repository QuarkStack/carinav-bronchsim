// Controls dialog: lever direction per input, the clutch mode, controller button assignments, keyboard keys,
// the mouse wheel, rumble and the gyro. Every change is saved at once (onChange); "Reset to defaults" asks
// once more before it clears them. Builds its own DOM inside the given element; main.js opens and closes it.

import {
  ACTIONS, PAD_BUTTONS, KEY_ACTIONS, LEVER_INPUTS, RESERVED_KEYS, RUMBLE_MAX_N, BUMP_NPS_MIN, BUMP_NPS_MAX, BUMP_NPS_DEFAULT, BUMP_PULSE_MS, PUSH_BUMP_NPS_MIN, PUSH_BUMP_NPS_MAX, PUSH_BUMP_NPS_DEFAULT, KEY_FULL, KEY_SPEED_MIN, KEY_SPEED_MAX, KEY_SUCTION_MAX_S,
  RUMBLE_CURVE_MIN, RUMBLE_CURVE_MAX, rumbleLevel,
  defaultSettings, bindKey, keyName,
} from '../input/settings.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export class ControlsDialog {
  /**
   * root: the modal element. hooks: { onChange(settings), onCaptureKey(cb or null), onTestRumble(),
   * onRelearnGyro(), onHelp(), onClose(), status() -> { gyroSigns, rumbleDevice, firmware } }
   */
  constructor(root, hooks) {
    this.root = root;
    this.h = hooks;
    this.s = null;
    this._resetArmed = false;
  }

  get open() { return !this.root.hidden; }

  show(settings) {
    this.s = settings;
    this.build(false);
    this.root.hidden = false;
  }

  hide() {
    this.h.onCaptureKey(null);
    this.root.hidden = true;
    this.h.onClose && this.h.onClose();
  }

  _changed() { this.h.onChange(this.s); this._saved(); }
  _saved() { if (this.savedNote) { this.savedNote.textContent = 'Saved'; clearTimeout(this._t); this._t = setTimeout(() => { if (this.savedNote) this.savedNote.textContent = 'Changes save automatically'; }, 1500); } }

  /** Redraws the dialog. keepScroll (default) keeps the scroll position, so changing a key
   * or clearing one leaves the dialog where it was; opening it starts at the top. */
  build(keepScroll = true) {
    const prev = this.root.querySelector('.card');
    const y = keepScroll && prev ? prev.scrollTop : 0;
    this._build();
    const card = this.root.querySelector('.card');
    if (card) card.scrollTop = y;
  }

  _build() {
    const s = this.s, r = this.root;
    r.textContent = '';
    const card = el('div', 'card wide');
    r.append(card);
    const head = el('div', 'ctl-head');
    head.append(el('h2', null, 'Controls'));
    this.savedNote = el('span', 'muted', 'Changes save automatically');
    head.append(this.savedNote);
    // close button, kept in view while the dialog is scrolled
    const x = el('button', 'ctl-close', '\u00d7');
    x.title = 'Close (Esc)';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => this.hide());
    head.append(x);
    card.append(head);

    // lever direction
    const lev = this._sec(card, 'Lever direction', 'Each input can be inverted on its own. By default every input follows the thumb lever: the direction that goes down (stick down, S, dragging the mouse down) flexes the tip up.');
    const grid = el('div', 'ctl-checks');
    for (const [k, label] of LEVER_INPUTS) {
      const c = this._check(grid, `Invert: ${label}`, s.invertLever[k]);
      c.addEventListener('change', () => { s.invertLever[k] = c.checked; this._changed(); });
    }
    lev.append(grid);

    // controller sticks
    const sk = this._sec(card, 'Controller sticks', 'How far the scope moves for how far you push a stick. This applies to the advance stick, the lever stick and stick rotation, on the DualSense and on any other pad.');
    const sens = this._range(sk, 'Sensitivity near the centre', 0.3, 3, 0.1, s.sticks.sensitivity);
    const sensNote = el('p', 'muted', '');
    const sensText = () => {
      const v = s.sticks.sensitivity;
      sensNote.textContent = v > 1.05 ? 'Quicker: a small push already moves the scope a good deal. Full deflection is unchanged.'
        : v < 0.95 ? 'Finer: a small push moves the scope very little, which helps in a segment. Full deflection is unchanged.'
        : 'Straight through: the scope follows the stick exactly.';
    };
    sensText();
    sens.addEventListener('input', () => { s.sticks.sensitivity = Number(sens.value); sensText(); this._changed(); });
    const dzr = this._range(sk, 'Dead zone (stick slack)', 0, 0.4, 0.01, s.sticks.deadZone);
    dzr.addEventListener('input', () => { s.sticks.deadZone = Number(dzr.value); this._changed(); });
    sk.append(sensNote, el('p', 'muted', 'Raise the dead zone if the scope creeps while you are not touching the sticks.'));
    const hold = this._check(sk, 'Stick lever stays where you leave it (hold mode, like the real lever)', s.sticks.leverHold);
    hold.addEventListener('change', () => { s.sticks.leverHold = hold.checked; this._changed(); });
    sk.append(el('p', 'muted', 'Untick for spring-back: the lever follows the stick and returns to neutral when you let go. L3 switches between the two at any time, and the choice is remembered.'));

    // clutch
    const cl = this._sec(card, 'Clutch (gyro roll)', null);
    const clSel = this._select(cl, 'When the clutch button is held', [
      ['freeze', 'Roll stops while held (re-grip with it held)'],
      ['steer', 'Roll follows only while held (inverted clutch)'],
    ], s.clutchMode);
    clSel.addEventListener('change', () => { s.clutchMode = clSel.value; this._changed(); this._clutchWarn(); });
    this.clutchWarn = el('p', 'ctl-warn', '');
    cl.append(this.clutchWarn);
    this._clutchWarn();

    // controller buttons
    const pad = this._sec(card, 'Controller buttons', 'For the DualSense by USB (Chrome or Edge) and for other pads through the browser\'s gamepad support.');
    const sw = this._check(pad, 'Swap sticks (lever on the right stick; advance, and stick rotation when the gyro is off, on the left)', s.swapSticks);
    sw.addEventListener('change', () => { s.swapSticks = sw.checked; this._changed(); });
    const t = el('table', 'ctl-table');
    const opts = Object.entries(ACTIONS).map(([k, a]) => [k, a.label]);
    for (const [name, label] of PAD_BUTTONS) {
      const tr = el('tr');
      tr.append(el('th', null, label));
      const td = el('td');
      const sel = el('select');
      for (const [k, text] of opts) { const o = el('option', null, text); o.value = k; sel.append(o); }
      sel.value = s.buttons[name] || 'none';
      sel.addEventListener('change', () => { s.buttons[name] = sel.value; this._changed(); this._clutchWarn(); });
      td.append(sel);
      if (name === 'mute') td.append(el('span', 'muted', ' DualSense by USB only'));
      if (name === 'touchpad') td.append(el('span', 'muted', ' gamepad fallback: Chrome only'));
      tr.append(td);
      t.append(tr);
    }
    pad.append(t);

    // keyboard
    const kb = this._sec(card, 'Keyboard', `Choose Change, then press the new key (Esc cancels). A key moves from any action that had it. Kept by the page: ${[...new Set(Object.entries(RESERVED_KEYS).map(([k, v]) => `${keyName(k)} (${v})`))].join(', ')}.`);
    const kt = el('table', 'ctl-table');
    this.keyMsg = el('p', 'ctl-warn', '');
    for (const a of KEY_ACTIONS) {
      const tr = el('tr');
      tr.append(el('th', null, ACTIONS[a].label));
      const td = el('td');
      const cur = el('code', 'ctl-key', s.keys[a].length ? s.keys[a].map(keyName).join(' or ') : '(none)');
      const b = el('button', 'btn tiny', 'Change');
      b.addEventListener('click', () => {
        cur.textContent = 'press a key...';
        this.keyMsg.textContent = '';
        this.h.onCaptureKey((code) => {
          this.h.onCaptureKey(null);
          if (code === 'Escape') { this.build(); return; }
          const res = bindKey(s, a, code);
          if (!res.ok) { this.build(); this.keyMsg.textContent = res.reason; return; }
          this._changed();
          this.build();
          if (res.movedFrom) this.keyMsg.textContent = `${keyName(code)} was taken from "${ACTIONS[res.movedFrom].label}", which now has no key.`;
        });
      });
      const clr = el('button', 'btn tiny ghost', 'Clear');
      clr.addEventListener('click', () => { s.keys[a] = []; this._changed(); this.build(); });
      td.append(cur, ' ', b, ' ', clr);
      tr.append(td);
      kt.append(tr);
    }
    kb.append(kt, this.keyMsg);

    // key speeds (sliders in percent of the fastest; stored as fractions)
    kb.append(el('h4', null, 'Key speeds'));
    kb.append(el('p', 'muted', 'How fast each movement goes while its key is held, as a percentage of the fastest. A held key also speeds up: it starts slower and reaches this speed after the ramp time (ramp and starting speed are in the debug panel, Feel). Shift still gives a quarter of the speed. The mouse wheel is not affected.'));
    const pct = (f) => Math.round(f * 100);
    const speeds = [
      ['advance', 'Advance and withdraw', (p) => `${p}% (${(KEY_FULL.advanceMmS * p / 100).toFixed(1)} mm/s)`],
      ['roll', 'Rotate', (p) => `${p}% (${Math.round(KEY_FULL.rollDegS * p / 100)} deg/s)`],
      ['lever', 'Lever', (p) => `${p}% (neutral to full in ${(KEY_FULL.leverNeutralToFullS / (p / 100)).toFixed(1)} s)`],
    ];
    for (const [k, label, fmt] of speeds) {
      const r = this._range(kb, label, pct(KEY_SPEED_MIN), pct(KEY_SPEED_MAX), 5, pct(s.keyboard[k]), fmt);
      r.addEventListener('input', () => { s.keyboard[k] = Number(r.value) / 100; this._changed(); });
    }
    kb.append(el('p', 'muted', 'The longer the suction key is held, the further it presses the suction button: from a light touch to right down in this time. Letting go stops it at once. With Shift held it builds up at a quarter of the pace.'));
    const su = this._range(kb, 'Suction builds up over', 0, KEY_SUCTION_MAX_S, 0.1, s.keyboard.suctionS, (x) => (Number(x) ? `${Number(x).toFixed(1)} s` : 'full at once'));
    su.addEventListener('input', () => { s.keyboard.suctionS = Number(su.value); this._changed(); });

    // mouse
    const ms = this._sec(card, 'Mouse wheel', 'Each notch adds a distance that plays out smoothly (smoothing time in the debug panel, Feel).');
    const mm = this._range(ms, 'Distance per notch (mm)', 0.5, 6, 0.5, s.wheel.mmPerNotch);
    mm.addEventListener('input', () => { s.wheel.mmPerNotch = Number(mm.value); this._changed(); });
    const wi = this._check(ms, 'Invert the wheel (roll towards you to advance)', s.wheel.invert);
    wi.addEventListener('change', () => { s.wheel.invert = wi.checked; this._changed(); });

    // rumble
    const ru = this._sec(card, 'Rumble', `The controller rumbles as the force at the tip rises: from the first value, full at the second along the curve, and a full pulse at the hard limit. For scale: excess force in the run summary is counted above 0.5 N, normal driving reads under 4 N, and a hard wedge 8 N or more. Both sliders go to ${RUMBLE_MAX_N} N. Push resistance adds a rumble as your push at the entry nears the point where the hand slips (the Push bar), and a pulse while it slips: the scope will not go further that way. The two force sliders set the tip rumble only: Push resistance and the hard-limit pulse can rumble below them (switch Push resistance off to feel the tip alone; the debug panel's Live list shows which one is playing). Only while moving keeps the controller quiet while your hands are still, however hard the tip presses: it rumbles while you advance, withdraw or rotate the scope, or move the lever the way that presses the tip harder, and fades within 0.15 s of stopping. Bumps adds a short knock (${BUMP_PULSE_MS} ms) when the force at the tip jumps faster than the bump threshold, for the small catches felt as the scope moves: half strength at the threshold, full at twice it, at most one per quarter second. Lower thresholds give more bumps: in recorded runs 10 N/s gave about 50 a minute of driving, the default ${BUMP_NPS_DEFAULT} N/s about 37, 40 N/s about 23 and 60 N/s about 17. Push bumps gives the same knock when the push you feel at the entry jumps faster than its own threshold, so driving full speed into the carina or a main bronchus knocks often (about once or twice a second at the default ${PUSH_BUMP_NPS_DEFAULT} N/s in scripted runs) and half speed does not.`);
    const ron = this._check(ru, 'Rumble on', s.rumble.enabled);
    ron.addEventListener('change', () => { s.rumble.enabled = ron.checked; this._changed(); });
    const rpu = this._check(ru, 'Push resistance', s.rumble.push !== false);
    rpu.addEventListener('change', () => { s.rumble.push = rpu.checked; this._changed(); });
    const rmo = this._check(ru, 'Only while moving', s.rumble.onlyMoving !== false);
    rmo.addEventListener('change', () => { s.rumble.onlyMoving = rmo.checked; this._changed(); });
    const rbu = this._check(ru, 'Bumps', s.rumble.bump !== false);
    rbu.addEventListener('change', () => { s.rumble.bump = rbu.checked; this._changed(); });
    const bth = this._range(ru, 'Bump threshold (N/s)', BUMP_NPS_MIN, BUMP_NPS_MAX, 1, s.rumble.bumpNps);
    bth.addEventListener('input', () => { s.rumble.bumpNps = Number(bth.value); this._changed(); });
    const rpb = this._check(ru, 'Push bumps', s.rumble.pushBump !== false);
    rpb.addEventListener('change', () => { s.rumble.pushBump = rpb.checked; this._changed(); });
    const pth = this._range(ru, 'Push bump threshold (N/s)', PUSH_BUMP_NPS_MIN, PUSH_BUMP_NPS_MAX, 0.1, s.rumble.pushBumpNps);
    pth.addEventListener('input', () => { s.rumble.pushBumpNps = Number(pth.value); this._changed(); });
    const st = this._range(ru, 'Starts at (N)', 0.05, RUMBLE_MAX_N - 0.05, 0.05, s.rumble.startN);
    const fu = this._range(ru, 'Full at (N)', 0.1, RUMBLE_MAX_N, 0.05, s.rumble.fullN);
    const sg = this._range(ru, 'Strength', 0.1, 1, 0.05, s.rumble.strength);
    st.addEventListener('input', () => { s.rumble.startN = Number(st.value); if (s.rumble.fullN <= s.rumble.startN) { s.rumble.fullN = s.rumble.startN + 0.05; fu.value = s.rumble.fullN; fu.dispatchEvent(new Event('sync')); } this._changed(); });
    fu.addEventListener('input', () => { s.rumble.fullN = Math.max(Number(fu.value), s.rumble.startN + 0.05); this._changed(); });
    sg.addEventListener('input', () => { s.rumble.strength = Number(sg.value); this._changed(); curveNote(); });
    // curve: how the rumble rises between the two forces, with the strength it gives a quarter, half and three
    // quarters of the way (1 = a straight line; the default 3 stays barely felt over the first quarter)
    const cu = this._range(ru, 'Curve (1 = straight)', RUMBLE_CURVE_MIN, RUMBLE_CURVE_MAX, 0.1, s.rumble.curve);
    const cuOut = el('p', 'muted ctl-curve', '');
    const curveNote = () => {
      const at = (f) => Math.round(100 * rumbleLevel({ ...s.rumble, startN: 0, fullN: 1 }, f));
      cuOut.textContent = `A quarter of the way from the first force to the second: ${at(0.25)}% strength; half way: ${at(0.5)}%; three quarters: ${at(0.75)}%; at the second force: ${at(1)}%.`;
    };
    cu.addEventListener('input', () => { s.rumble.curve = Number(cu.value); this._changed(); curveNote(); });
    // a small graph of the same curve: strength against tip force, with a dashed straight line for comparison
    // (feedback 17/12/2026)
    const plot = el('canvas', 'ctl-curve-plot');
    plot.setAttribute('role', 'img');
    plot.setAttribute('aria-label', 'Graph of rumble strength against the force at the tip');
    const drawCurve = () => {
      const W = 260, H = 112, dpr = window.devicePixelRatio || 1;
      plot.width = Math.round(W * dpr); plot.height = Math.round(H * dpr);
      const g = plot.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const r = s.rumble, maxF = Math.max(1, r.fullN * 1.25);
      const L = 36, R = W - 8, T = 8, B = H - 24;
      const X = (f) => L + ((R - L) * f) / maxF, Y = (v) => B - (B - T) * v;
      g.font = '10px system-ui, sans-serif';
      g.lineWidth = 1; g.strokeStyle = '#6b7280'; g.fillStyle = '#9ca3af';
      g.beginPath(); g.moveTo(L, T); g.lineTo(L, B); g.lineTo(R, B); g.stroke();
      g.textAlign = 'right'; g.fillText('100%', L - 4, T + 4); g.fillText('0', L - 4, B + 3);
      g.fillText('tip force', R, B - 5);
      g.textAlign = 'left'; g.fillText('strength', L + 4, T + 7);
      g.textAlign = 'center';
      const close = X(r.fullN) - X(r.startN) < 44;
      for (const [f, below] of [[r.startN, !close], [r.fullN, true]]) {
        g.setLineDash([2, 3]); g.beginPath(); g.moveTo(X(f), T); g.lineTo(X(f), B); g.stroke(); g.setLineDash([]);
        g.fillText(`${+f.toFixed(2)} N`, X(f), below ? H - 9 : T - 1 + 10);
      }
      g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(r.startN), Y(0)); g.lineTo(X(r.fullN), Y(r.strength)); g.stroke();
      g.setLineDash([]);
      g.lineWidth = 2; g.strokeStyle = '#60a5fa'; g.beginPath();
      for (let i = 0; i <= 160; i++) {
        const f = (maxF * i) / 160, y = Y(rumbleLevel(r, f));
        if (i) g.lineTo(X(f), y); else g.moveTo(X(f), y);
      }
      g.stroke();
    };
    for (const inp of [st, fu, sg, cu]) inp.addEventListener('input', drawCurve);
    fu.addEventListener('sync', drawCurve);
    ru.append(cuOut, plot);
    curveNote();
    drawCurve();
    const mode = this._select(ru, 'DualSense rumble method', [
      ['auto', 'Automatic (from the controller firmware)'], ['classic', 'Older firmware method'], ['v2', 'Newer firmware method (2.21 on)'],
    ], s.rumble.mode);
    mode.addEventListener('change', () => { s.rumble.mode = mode.value; this._changed(); });
    const test = el('button', 'btn small', 'Test rumble');
    const tOut = el('span', 'muted', '');
    test.addEventListener('click', () => { tOut.textContent = ' ' + this.h.onTestRumble(); });
    const stat = this.h.status();
    ru.append(test, tOut, el('p', 'muted', stat.rumbleDevice));

    // gyro
    const gy = this._sec(card, 'Gyro roll (DualSense)', 'The steering-wheel angle is measured against gravity, so it comes back to the same place whatever the controller did in between. Gain and dead zone are in the debug panel (Feel).');
    const gon = this._check(gy, 'Gyro roll on (off: the right stick rotates)', s.gyro.enabled);
    gon.addEventListener('change', () => { s.gyro.enabled = gon.checked; this._changed(); });
    const grip = this._select(gy, 'Grip', [
      ['wheel', 'Steering wheel: angle against gravity, never drifts'],
      ['upright', 'Upright: from the gyro alone, for a controller held upright (Cross recentres any drift)'],
    ], s.gyro.grip);
    grip.addEventListener('change', () => { s.gyro.grip = grip.value; this._changed(); });
    gy.append(el('p', 'muted', 'Held upright, turning the controller is a turn about the vertical, which gravity cannot show, so the steering-wheel grip holds the roll there. The upright grip follows the same turn from the gyro at any angle, but nothing pulls it back to centre, so recentre now and then.'));
    const signs = s.gyro.signs;
    gy.append(el('p', 'muted', signs ? 'Motion directions learnt and remembered for this controller.' : 'Motion directions not learnt yet: the first turn of the controller teaches them (the scope starts to follow after a few degrees).'));
    const rl = el('button', 'btn small ghost', 'Forget and relearn the motion directions');
    rl.addEventListener('click', () => { this.h.onRelearnGyro(); this.build(); });
    gy.append(rl);

    // footer
    const foot = el('div', 'actions');
    const reset = el('button', 'btn ghost', 'Reset all controls to defaults');
    reset.addEventListener('click', () => {
      if (!this._resetArmed) { this._resetArmed = true; reset.textContent = 'Click again to reset everything here'; setTimeout(() => { this._resetArmed = false; reset.textContent = 'Reset all controls to defaults'; }, 4000); return; }
      this._resetArmed = false;
      const d = defaultSettings();
      for (const k of Object.keys(d)) this.s[k] = d[k];
      this._changed();
      this.build();
      this.savedNote.textContent = 'Defaults restored and saved';
    });
    const help = el('button', 'btn ghost', 'Control reference');
    help.addEventListener('click', () => this.h.onHelp());
    const close = el('button', 'btn primary', 'Done');
    close.addEventListener('click', () => this.hide());
    foot.append(close, help, reset);
    card.append(foot);
  }

  _clutchWarn() {
    if (!this.clutchWarn) return;
    const has = Object.values(this.s.buttons).includes('clutch');
    this.clutchWarn.textContent = !has
      ? (this.s.clutchMode === 'steer' ? 'No button is the clutch, so in this mode the gyro never rolls the scope. Give the clutch to a button below.' : 'No button is the clutch: you cannot re-grip without rolling the scope.')
      : '';
  }

  _sec(parent, title, note) {
    const s = el('section', 'ctl-sec');
    s.append(el('h3', null, title));
    if (note) s.append(el('p', 'muted', note));
    parent.append(s);
    return s;
  }
  _check(parent, label, checked) {
    const row = el('label', 'ctl-check');
    const inp = el('input'); inp.type = 'checkbox'; inp.checked = !!checked;
    row.append(inp, document.createTextNode(' ' + label));
    parent.append(row);
    return inp;
  }
  _select(parent, label, options, value) {
    const row = el('label', 'ctl-row');
    const sel = el('select');
    for (const [val, text] of options) { const o = el('option', null, text); o.value = val; sel.append(o); }
    sel.value = value;
    row.append(el('span', null, label), sel);
    parent.append(row);
    return sel;
  }
  _range(parent, label, min, max, step, value, fmt) {
    const row = el('label', fmt ? 'ctl-row wide-out' : 'ctl-row');
    const inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
    const show = (x) => (fmt ? fmt(Number(x)) : String(x));
    const out = el('output', null, show(value));
    const sync = () => { out.textContent = show(inp.value); };
    inp.addEventListener('input', sync); inp.addEventListener('sync', sync);
    row.append(el('span', null, label), inp, out);
    parent.append(row);
    return inp;
  }
}
