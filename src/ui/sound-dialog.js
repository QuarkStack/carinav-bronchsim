// The Sound window (24/12/2026): sound on or off, the volume, and a cough to try them on.

import { SettingsDialog } from './settings-dialog.js';
import { el } from './dom.js';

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
    const hear = el('button', 'btn small', 'Hear a coughing fit');
    hear.addEventListener('click', () => this._hear());
    this.said = el('p', 'muted gfx-help', '');
    const done = el('button', 'btn primary', 'Done'), foot = el('div', 'actions');
    done.addEventListener('click', () => this.hide());
    foot.append(done);
    card.append(hear, this.said, foot);
    this.sync();
  }

  /** Show the settings as they are now. */
  sync() {
    const { set, clips } = this.sounds;
    this.on.checked = set.on;
    this.volume.value = set.volume; this.volume.dispatchEvent(new Event('sync'));
    this.said.textContent = clips.length ? 'The first cough of a fit and the ones after it are different recordings, chosen by chance. Suction, bubbling and the monitor have no sound yet.' : 'This copy of the simulator has no recordings of a cough.';
  }

  _hear() {
    this.sounds.wake();
    [0, 0.75, 1.3].forEach((s, i) => setTimeout(() => this.sounds.cough({ first: i === 0, k: 1 - 0.08 * i }), 100 + 1000 * s));
  }
}
