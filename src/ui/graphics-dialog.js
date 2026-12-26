// Graphics menu (feedback 22/12/2026): presets, the settings behind them, a frame limit, and a test that drives
// the same run at every preset on this computer (drills/benchmark.js) and picks one. It stands at the right edge with the picture left clear, so each change
// shows at once. Builds its own DOM inside the given element; main.js opens and closes it.

import { SettingsDialog } from './settings-dialog.js';
import { el } from './dom.js';
import { PRESETS, PRESET_NAMES, SHARP_MIN, SHARP_MAX, applyPreset, choosePreset, graphicsDefaults, presetOf } from '../render/graphics.js';

export class GraphicsDialog extends SettingsDialog {
  /** root: the modal element. hooks: { onChange(), onTest(): start the speed test, which closes this window and comes back through tested(), onClose() } */
  constructor(root, hooks) {
    super(root);
    this.h = hooks;
    this.g = null;
    this.times = null; // the last test's results, for as long as the page is open
    this.stopped = false; // it was stopped before the end
  }

  show(g) { this.g = g; this.build(); this.root.hidden = false; this.root.querySelector('.card').scrollTop = 0; }
  hide() { this.root.hidden = true; this.h.onClose(); }

  /** The frames a second now, from the frame loop. */
  setFps(fps) { if (this.fpsOut) this.fpsOut.textContent = `Now: ${Math.round(fps)} frames a second`; }

  _changed() { this.h.onChange(); this._sync(); }

  build() {
    const g = this.g;
    this.fpsOut = el('span', 'muted', '');
    const { card, y } = this._card('Graphics', this.fpsOut);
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
    test.addEventListener('click', () => this.h.onTest());
    this.testBtn = test;
    this.testOut = el('div', 'gfx-note', '');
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
    this._results();
  }

  /** The speed test is over: its results ({ preset: { avg, low } }), or null if it was stopped. The best that keeps up is taken. */
  tested(times) {
    this.stopped = !times;
    if (times) { this.times = times; applyPreset(this.g, choosePreset(times).preset); }
    this._changed();
  }

  _results() {
    const out = this.testOut, r = this.times;
    out.textContent = '';
    if (this.stopped) out.append(el('p', null, 'The test was stopped before the end.'));
    if (!r) {
      out.append(el('p', null, 'About a minute and a half: the scope drives itself through the same 20 seconds at each preset, with mucus, saline and suction. Plug a laptop in first.'));
      return;
    }
    const table = el('table', 'gfx-times'), row = (cells, tag = 'td') => { const tr = el('tr'); for (const c of cells) tr.append(el(tag, null, c)); table.append(tr); };
    row(['Frames a second', 'Average', 'Slowest second'], 'th');
    for (const k of Object.keys(PRESETS)) if (r[k]) row([PRESET_NAMES[k], String(Math.round(r[k].avg)), String(Math.round(r[k].low))]);
    const best = choosePreset(r);
    out.append(table, el('p', null, best.fps ? `${PRESET_NAMES[best.preset]} is the best-looking one that holds about ${best.fps}, so it is on now. Pick another above if you prefer it.`
      : 'None holds 30, so Low is on now. A lower Sharpness helps further.'));
  }
}
