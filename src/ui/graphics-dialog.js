// Graphics menu (feedback 22/12/2026): presets, the settings behind them, a frame limit, and a test that times every
// preset on this computer and picks one. It stands at the right edge with the picture left clear, so each change
// shows at once. Builds its own DOM inside the given element; main.js opens and closes it.

import { PRESETS, PRESET_NAMES, SHARP_MIN, SHARP_MAX, applyPreset, choosePreset, graphicsDefaults, presetOf } from '../render/graphics.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const perSecond = (ms) => { const f = 1000 / ms; return f >= 200 ? '200 or more' : String(Math.round(f)); };

export class GraphicsDialog {
  /** root: the modal element. hooks: { onChange(), onTest(onStep) -> Promise<{ preset: ms }>, onClose() } */
  constructor(root, hooks) {
    this.root = root;
    this.h = hooks;
    this.g = null;
    this.times = null; // the last test's results, for as long as the page is open
    this.testing = false;
  }

  show(g) { this.g = g; this.build(); this.root.hidden = false; this.root.querySelector('.card').scrollTop = 0; }
  hide() { if (this.testing) return; this.root.hidden = true; this.h.onClose(); }

  /** The frames a second now, from the frame loop. */
  setFps(fps) { if (this.fpsOut && !this.testing) this.fpsOut.textContent = `Now: ${Math.round(fps)} frames a second`; }

  _changed() { this.h.onChange(); this._sync(); }

  build() {
    const g = this.g, old = this.root.querySelector('.card'), y = old ? old.scrollTop : 0;
    this.root.textContent = '';
    const card = el('div', 'card gfx');
    this.root.append(card);
    const head = el('div', 'ctl-head');
    head.append(el('h2', null, 'Graphics'));
    this.fpsOut = el('span', 'muted', '');
    const x = el('button', 'ctl-close', '\u00d7');
    x.title = 'Close (Esc)';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => this.hide());
    head.append(this.fpsOut, x);
    card.append(head);
    card.append(el('p', 'muted', 'Lower settings run faster. Each change shows in the picture at once and is kept on this computer only.'));

    // presets
    const pre = el('div', 'gfx-presets');
    this.presetBtns = {};
    for (const [k, name] of Object.entries(PRESET_NAMES)) {
      const b = el('button', 'btn', name);
      b.addEventListener('click', () => { applyPreset(g, k); this._changed(); });
      this.presetBtns[k] = b;
      pre.append(b);
    }
    card.append(pre);
    this.presetNote = el('p', 'gfx-note', '');
    const test = el('button', 'btn small', 'Test this computer and choose for me');
    test.addEventListener('click', () => this._test());
    this.testBtn = test;
    this.testOut = el('p', 'gfx-note', '');
    card.append(this.presetNote, test, this.testOut);

    // the picture
    const pic = this._sec(card, 'The picture');
    this.sharp = this._range(pic, 'Sharpness', SHARP_MIN, SHARP_MAX, 0.05, (v) => `${Math.round(100 * v)}%`,
      'Points drawn for each point on the screen. The biggest gain in speed: 70% draws half as many as 100%.', (v) => { g.sharp = v; });
    this.detail = this._select(pic, 'Airway wall', [[2, 'Full'], [1, 'Simple'], [0, 'Plain']],
      'Full has vessels, fine creases, and threads and beads in the wet film. Simple keeps the rings, folds and carinas in relief. Plain is colour alone and the fastest. A big gain in speed.', (v) => { g.detail = Number(v); });
    this.edges = this._select(pic, 'Edge smoothing', [[4, 'Best'], [2, 'Some'], [0, 'Off']],
      'Smooths the edges of carinas and openings. Off leaves small steps along them. A small to medium gain on a laptop.', (v) => { g.edges = Number(v); });
    this.glare = this._check(pic, 'Glare round bright highlights', 'A small gain.', (v) => { g.glare = v; });
    this.drops = this._check(pic, 'Drops, mucus, blood and fog on the lens', 'A small gain, only while there is something on the lens. Off also means there is nothing to clear. Saline and suction still work.', (v) => { g.drops = v; });

    // frame rate
    const rate = this._sec(card, 'Frame rate');
    this.cap = this._select(rate, 'Limit', [[0, 'As fast as the screen'], [60, '60 a second'], [30, '30 a second']],
      'A limit keeps a laptop cooler and quieter, and an even 30 can feel steadier than a rate that swings.', (v) => { g.cap = Number(v); });
    this.fpsCheck = this._check(rate, 'Show the frame rate in the corner of the picture', null, (v) => { g.showFps = v; });

    const foot = el('div', 'actions');
    const done = el('button', 'btn primary', 'Done');
    done.addEventListener('click', () => this.hide());
    const reset = el('button', 'btn ghost', 'Reset to defaults');
    reset.addEventListener('click', () => { Object.assign(g, graphicsDefaults(), { hinted: g.hinted }); this._changed(); });
    foot.append(done, reset);
    card.append(foot);
    this._sync();
    card.scrollTop = y;
  }

  /** Show the settings as they are now. */
  _sync() {
    const g = this.g, p = presetOf(g);
    for (const [k, b] of Object.entries(this.presetBtns)) { b.classList.toggle('on', k === p); b.setAttribute('aria-pressed', String(k === p)); }
    this.presetNote.textContent = p === 'custom' ? 'Your own mix of the settings below.' : {
      low: 'For the slowest computers: about a third of the points, and a plain wall.',
      medium: 'For most laptops: two thirds of the points, and a simpler wall.',
      high: 'Everything, one point drawn for each point on the screen.',
      ultra: 'Everything, drawn at twice the points and shrunk to fit. For a strong graphics card.',
    }[p];
    this.sharp.value = g.sharp; this.sharp.dispatchEvent(new Event('sync'));
    this.detail.value = g.detail; this.edges.value = g.edges; this.cap.value = g.cap;
    this.glare.checked = g.glare; this.drops.checked = g.drops; this.fpsCheck.checked = g.showFps;
    if (this.times && !this.testing) {
      const best = choosePreset(this.times);
      this.testOut.textContent = `Frames a second here, about: ${Object.keys(PRESETS).map((k) => `${PRESET_NAMES[k]} ${perSecond(this.times[k])}`).join(', ')}. `
        + (best.fps ? `${PRESET_NAMES[best.preset]} is the best that holds ${best.fps}.` : 'None holds 30, so Low is the one to use, with Sharpness lower still if needed.');
    }
  }

  async _test() {
    if (this.testing) return;
    this.testing = true;
    const all = [...this.root.querySelectorAll('button, input, select')];
    for (const e of all) e.disabled = true;
    try {
      this.times = await this.h.onTest((name) => { this.testOut.textContent = `Testing ${PRESET_NAMES[name]}...`; });
      applyPreset(this.g, choosePreset(this.times).preset);
    } catch (err) {
      console.error(err);
      this.testOut.textContent = 'The test did not finish.';
    }
    this.testing = false;
    for (const e of all) e.disabled = false;
    this._changed();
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
