// Touch controls. Each control is its own element with touch-action: none and reads only its own axis, so
// advancing never rotates the scope by accident. Lever slider on the left edge (stays where it is left),
// advance slider on the right edge (springs to centre, sets speed), rotation dial at the bottom right (only
// the angle around its centre counts), two-finger twist on the view, a button to hold for suction and one for the saline
// menu, and buttons for a dose of lignocaine, the jaw thrust (tap for on and off) and a call for help (each only in a run it matters in), oxygen by nasal prongs (every run), recentre, fine, labels, overview and pause. The lever slider can be inverted in Controls (the thumb then follows the finger, with
// up meaning tip down).

import { BTN } from './control-frame.js';

export class TouchControls {
  constructor() {
    this.advance = 0;
    this._leverAbs = null;
    this._roll = 0;
    this.edges = 0;
    this.fine = false;
    this.suction = false; this.flush = false; // while their buttons are held
    this.el = null;
    this.settings = null;
  }

  /** Build the controls inside container; the view element receives two-finger twists. */
  attach(container, viewEl) {
    const root = document.createElement('div');
    root.className = 'touch-controls';
    root.innerHTML = `
      <div class="tc-lever" aria-label="Tip lever"><div class="tc-track"></div><div class="tc-thumb"></div><span>Lever</span></div>
      <div class="tc-advance" aria-label="Advance and withdraw"><div class="tc-track"></div><div class="tc-thumb"></div><span>Advance</span></div>
      <div class="tc-dial" aria-label="Rotate scope"><div class="tc-dial-mark"></div><span>Rotate</span></div>
      <div class="tc-buttons tc-hold">
        <button data-hold="suction">Suction</button><button data-hold="flush">Instill Solution</button><button data-b="pot" hidden>Seal pot</button><button data-b="balloon" hidden>Balloon</button><button data-b="spray">Lignocaine</button><button data-b="jaw" hidden>Jaw thrust</button><button data-b="help" hidden>Help</button><button data-b="oxygen">Oxygen</button>
      </div>
      <div class="tc-buttons">
        <button data-b="recentre">Recentre</button><button data-b="fine">Fine</button>
        <button data-b="labels">Labels</button><button data-b="overview">Map</button><button data-b="pause">Pause</button>
      </div>`;
    container.appendChild(root);
    this.el = root;
    const lever = root.querySelector('.tc-lever'), adv = root.querySelector('.tc-advance'), dial = root.querySelector('.tc-dial');
    this._leverThumb = lever.querySelector('.tc-thumb');
    this._advThumb = adv.querySelector('.tc-thumb');
    this._dialMark = dial.querySelector('.tc-dial-mark');

    // lever: relative drag, so touching the slider never makes the lever jump
    let lv = null;
    lever.addEventListener('pointerdown', (e) => {
      lever.setPointerCapture(e.pointerId);
      lv = { y: e.clientY, from: this.currentLever ?? 0, h: lever.clientHeight };
    });
    lever.addEventListener('pointermove', (e) => {
      if (!lv) return;
      const v = lv.from + ((lv.y - e.clientY) / (lv.h * 0.45)) * (this.fine ? 0.25 : 1) * this._inv();
      this._leverAbs = Math.max(-1, Math.min(1, v));
    });
    const lvEnd = () => { lv = null; this._leverAbs = null; };
    lever.addEventListener('pointerup', lvEnd); lever.addEventListener('pointercancel', lvEnd);

    // advance: position = speed, springs back to centre
    let av = null;
    const advSet = (e) => {
      const r = adv.getBoundingClientRect();
      const v = (r.top + r.height / 2 - e.clientY) / (r.height * 0.45);
      this.advance = Math.max(-1, Math.min(1, v));
    };
    adv.addEventListener('pointerdown', (e) => { adv.setPointerCapture(e.pointerId); av = true; advSet(e); });
    adv.addEventListener('pointermove', (e) => { if (av) advSet(e); });
    const avEnd = () => { av = null; this.advance = 0; };
    adv.addEventListener('pointerup', avEnd); adv.addEventListener('pointercancel', avEnd);

    // dial: only the change of angle around the centre counts
    let dv = null;
    const ang = (e) => { const r = dial.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
    dial.addEventListener('pointerdown', (e) => { dial.setPointerCapture(e.pointerId); dv = ang(e); });
    dial.addEventListener('pointermove', (e) => {
      if (dv === null) return;
      const a = ang(e);
      let d = a - dv; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      this._roll += d * (this.fine ? 0.25 : 1); // clockwise on screen = clockwise scope roll
      dv = a;
    });
    const dvEnd = () => { dv = null; };
    dial.addEventListener('pointerup', dvEnd); dial.addEventListener('pointercancel', dvEnd);

    // held, as on the scope's handle: on while the finger is down
    root.querySelectorAll('[data-hold]').forEach((b) => {
      const set = (on) => { this[b.dataset.hold] = on; b.classList.toggle('on', on); };
      b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true); });
      for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(end, () => set(false));
    });
    root.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => {
      const name = b.dataset.b;
      if (name === 'fine') { this.fine = !this.fine; b.classList.toggle('on', this.fine); return; }
      this.edges |= BTN[name];
    }));

    // two-finger twist on the view
    if (viewEl) {
      const pts = new Map();
      let twist = null;
      viewEl.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') pts.set(e.pointerId, [e.clientX, e.clientY]); });
      viewEl.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'touch' || !pts.has(e.pointerId)) return;
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 2) {
          const [a, b] = [...pts.values()];
          const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
          if (twist !== null) {
            let d = angle - twist; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
            this._roll += d;
          }
          twist = angle;
        }
      });
      const up = (e) => { pts.delete(e.pointerId); twist = null; };
      viewEl.addEventListener('pointerup', up); viewEl.addEventListener('pointercancel', up);
    }
  }

  applySettings(st) { this.settings = st; }
  _inv() { return this.settings && this.settings.invertLever.touch ? -1 : 1; }

  show(on) { if (this.el) this.el.style.display = on ? '' : 'none'; }

  /** The buttons for the jaw thrust and the call for help: for each, null where it does nothing, or whether it is on; the prongs, L/min; pot, whether there is one to seal; and balloon, whether the run has one. */
  setRescue(o) {
    const now = JSON.stringify(o);
    if (!this.el || this._rescue === now) return;
    this._rescue = now;
    this.el.querySelector('[data-b="pot"]').hidden = !o.pot;
    this.el.querySelector('[data-b="balloon"]').hidden = !o.balloon;
    for (const k of ['jaw', 'help']) { const b = this.el.querySelector(`[data-b="${k}"]`); b.hidden = o[k] === null; b.classList.toggle('on', !!o[k]); }
    const ox = this.el.querySelector('[data-b="oxygen"]');
    ox.textContent = o.oxygen ? `O\u2082 ${o.oxygen}` : 'Oxygen'; ox.classList.toggle('on', !!o.oxygen);
  }

  contribute(acc) {
    this.currentLever = acc.lever;
    if (this.fine) acc.held |= BTN.fine;
    if (this.flush) acc.held |= BTN.flush;
    if (this.suction) acc.suction = 1;
    acc.advance += this.advance;
    acc.rollDelta += this._roll; this._roll = 0;
    if (this._leverAbs !== null) acc.leverAbs = this._leverAbs;
    acc.pressed |= this.edges; this.edges = 0;
    // reflect state on the controls
    if (this._leverThumb) this._leverThumb.style.setProperty('--v', String(acc.lever * this._inv()));
    if (this._advThumb) this._advThumb.style.setProperty('--v', String(this.advance));
  }
}
