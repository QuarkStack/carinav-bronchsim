// The Sound window (24/12/2026): sound on or off, the volume, and a cough and a laryngospasm to try them on.

import { SettingsDialog } from './settings-dialog.js';
import { el } from './dom.js';
import { SPASM } from '../scope/spasm.js';

export class SoundDialog extends SettingsDialog {
  /** root: the modal element. sounds: audio/sounds.js. hooks: { onChange(), onClose() } */
  constructor(root, sounds, hooks) { super(root); this.sounds = sounds; this.h = hooks; }

  show() { this.build(); this.root.hidden = false; }
  hide() { this.root.hidden = true; this.h.onClose(); }
  _changed() { this.h.onChange(); this.sync(); }

  build() {
    const { set } = this.sounds, { card } = this._card('Sound');
    this.on = this._check(card, 'Sound on (M)', null, (v) => { set.on = v; });
    this.volume = this._range(card, 'Volume', 0, 1, 0.05, (v) => `${Math.round(100 * v)}%`, null, (v) => { set.volume = v; });
    const try_ = el('div', 'actions'), button = (text, play) => { const b = el('button', 'btn small', text); b.addEventListener('click', () => { this.sounds.wake(); play(); }); try_.append(b); };
    button('Hear a coughing fit', () => this._cough()); button('Hear a laryngospasm', () => this._spasm());
    this.said = el('p', 'muted gfx-help', '');
    const done = el('button', 'btn primary', 'Done'), foot = el('div', 'actions');
    done.addEventListener('click', () => this.hide());
    foot.append(done);
    card.append(try_, this.said, foot);
    this.sync();
  }

  /** Show the settings as they are now. */
  sync() {
    const { set, clips } = this.sounds;
    this.on.checked = set.on;
    this.volume.value = set.volume; this.volume.dispatchEvent(new Event('sync'));
    this.said.textContent = clips.length ? 'The first cough of a fit and the ones after it are different recordings, chosen by chance. A laryngospasm crows with each breath in as the cords close (stridor), is silent while they are shut, and crows again as they come apart. Suction, bubbling and the monitor have no sound yet.' : 'This copy of the simulator has no recordings.';
  }

  _cough() { this._turn = null; [0, 0.75, 1.3].forEach((s, i) => setTimeout(() => this.sounds.cough({ first: i === 0, k: 1 - 0.08 * i }), 100 + 1000 * s)); }

  /** The cords closing in 3 s, shut for 1.5 s and coming apart again in 4 s, with a breath every 2 s: a real one is silent for longer. */
  _spasm() {
    const turn = this._turn = {}, began = performance.now();
    const go = () => {
      const s = (performance.now() - began) / 1000, opens = s - 4.5;
      if (this._turn !== turn || this.root.hidden) return;
      if (opens > 4) { this.sounds.hush(); return; }
      if (opens < 0) this.sounds.stridor(Math.floor(s / 2), Math.max(0, SPASM.ajar.value * (1 - s / 3)));
      else this.sounds.stridor(9 + Math.floor(opens / 2), opens / 4);
      requestAnimationFrame(go);
    };
    go();
  }
}
