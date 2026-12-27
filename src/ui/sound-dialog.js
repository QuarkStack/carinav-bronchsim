// The Sound window (24/12/2026): sound on or off, the volume, how loud each part of it is, and buttons to hear them.

import { SettingsDialog } from './settings-dialog.js';
import { el } from './dom.js';
import { FROTHS } from '../audio/machines.js';
import { SPASM } from '../scope/spasm.js';
import { beatsAMinute } from '../scope/oxygen.js';

export class SoundDialog extends SettingsDialog {
  /** root: the modal element. sounds: audio/sounds.js. hooks: { onChange(), onClose() } */
  constructor(root, sounds, hooks) { super(root); this.sounds = sounds; this.h = hooks; }

  show() { this.build(); this.root.hidden = false; }
  hide() { this._turn = null; this.sounds.hush(); this.sounds.follow(0, null, false); this.sounds.alarm(null); this.root.hidden = true; this.h.onClose(); }
  _changed() { this.h.onChange(); this.sync(); }

  build() {
    const { set } = this.sounds, { card } = this._card('Sound');
    this.on = this._check(card, 'Sound on (M)', null, (v) => { set.on = v; });
    this.volume = this._range(card, 'Volume', 0, 1, 0.05, (v) => `${Math.round(100 * v)}%`, null, (v) => { set.volume = v; });
    this.parts = {};
    for (const [k, label] of [['patient', 'Patient'], ['suction', 'Suction and fluid'], ['monitor', 'Monitor'], ['room', 'Room']]) this.parts[k] = this._range(card, label, 0, 1, 0.05, (v) => `${Math.round(100 * v)}%`, null, (v) => { set[k] = v; });
    this.froth = this._select(card, 'Fluid in the suction', Object.entries(FROTHS).map(([k, f]) => [k, f.name]), null, (k) => { set.froth = k; });
    const try_ = el('div', 'actions'), button = (text, play) => { const b = el('button', 'btn small', text); b.addEventListener('click', () => { this.sounds.wake(); play(); }); try_.append(b); };
    button('Hear a coughing fit', () => this._cough()); button('Hear a laryngospasm', () => this._spasm()); button('Hear the suction', () => this._suction()); button('Hear the monitor', () => this._monitor()); button('Hear the alarms', () => this._alarms());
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
    for (const k in this.parts) { this.parts[k].value = set[k]; this.parts[k].dispatchEvent(new Event('sync')); }
    this.froth.value = set.froth;
    this.said.textContent = clips.length ? 'The first cough of a fit and the ones after it are different recordings, chosen by chance. A laryngospasm crows with each breath in as the cords close (stridor), is silent while they are shut, and crows again as they come apart; the two breaths after it are laboured. The monitor sounds with each beat, lower as the oxygen falls; its alarms chime every 2 s below 90% (yellow) and every second, an octave higher, below 80% (red), and go with the Monitor slider. The suction hisses all the time, and less the further its button is pressed, as the air is then drawn in at the tip of the scope; fluid froths in it.' : 'This copy of the simulator has no recordings of the patient.';
  }

  _cough() { this._over(() => false); [0, 0.75, 1.3].forEach((s, i) => setTimeout(() => this.sounds.cough({ first: i === 0, k: 1 - 0.08 * i }), 100 + 1000 * s)); }

  /** The cords closing in 3 s, shut for 1.5 s and coming apart again in 4 s, with a breath every 2 s, and two laboured breaths: a real one is silent for longer. */
  _spasm() {
    let halves = 0;
    this._over((s) => {
      const opens = s - 4.5;
      if (opens > 4) {
        if (halves === 0) this.sounds.hush();
        if (halves < 4 && opens - 4.2 > [0, 1.3, 3, 4.3][halves]) this.sounds.labour(halves++ % 2 ? 'out' : 'in');
        return halves < 4;
      }
      if (opens < 0) this.sounds.stridor(Math.floor(s / 2), Math.max(0, SPASM.ajar.value * (1 - s / 3)));
      else this.sounds.stridor(9 + Math.floor(opens / 2), opens / 4);
      return true;
    });
  }

  /** Running with the button up, pressed bit by bit in air, drawing fluid, the last of it with air, held on the wall, and let go. */
  _suction() {
    let was = 0;
    this._over((s) => {
      const much = s < 3.5 ? 0 : s < 6 ? 0.9 : s < 7.5 ? 0.25 : 0, q = s < 1.5 ? 0 : s < 9 ? Math.min(1, s - 1.5) : Math.max(0, 1 - (s - 9) / 0.15);
      this.sounds.follow(s - was, s < 10.5 ? { q, much, fold: s < 7.5 || s > 9 ? 0 : 1 } : null, false);
      was = s;
      return s < 10.5;
    });
  }

  /** The room, and a saturation that falls from 98 to 82% and comes back. */
  _monitor() {
    let next = 0.3, was = 0;
    this._over((s) => {
      this.sounds.follow(s - was, null, s < 14);
      was = s;
      const spo2 = Math.round(s < 2 ? 98 : s < 9 ? 98 - (16 * (s - 2)) / 7 : Math.min(98, 82 + (16 * (s - 9)) / 3));
      if (s > next && s < 14) { next += 60 / beatsAMinute(spo2); this.sounds.beep(spo2); }
      return s < 14;
    });
  }

  /** The yellow alarm three times, a moment of quiet, then the red one five times. */
  _alarms() { this._over((s) => { this.sounds.alarm(s < 5.6 ? 'medium' : s > 6.6 && s < 11.5 ? 'high' : null); return s < 11.5; }); }

  /** each(s) once a frame, s since it began, until it returns false, another begins or the window closes. */
  _over(each) {
    this.sounds.hush(); this.sounds.follow(0, null, false); this.sounds.alarm(null);
    const turn = this._turn = {}, began = performance.now();
    const go = () => { if (this._turn === turn && !this.root.hidden && each((performance.now() - began) / 1000)) requestAnimationFrame(go); };
    go();
  }
}
