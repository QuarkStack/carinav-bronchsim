// Blood on the lens, for the picture alone: a thin red film that darkens what is pale and blurs it a little, in the place of
// the pale drops that water leaves. It comes at once when the lens goes under blood or a jet strikes it, a little of it shows
// while the lens is only close to either, and it stays until it is rubbed off on a wall, rinsed in clear fluid or wiped with gauze.
//
// In: the run's LensCare (scope/lens-care.js), read and never written, and how near the jet passes (spurt-view.js).
// Out: level, 0..1, how much of it there is; set, 0..1, how brown; clear(drop), how much of a drop of water still shows.
// Lengths in mm, times in s of the run. No random numbers.

import { clamp, smoothstep } from '../math.js';
import { solid } from './cloud.js';

const NEAR_MM = 1.5;   // from this far off, blood close by begins to show
const NEAR = 0.40;     // and how much of it at the most, short of touching
const STRUCK_MM = 0.9; // a jet whose middle passes this close strikes the lens
const COMES_S = 0.10;  // how fast the film comes
const WIPES_MM = 8;    // slid over a clean wall for this far, a third of it is left: the same as LensCare.blood, which a wipe takes down by exp(-mm / 8) (lens-care.js)
const RINSES_S = 0.5;  // held in clear, moving fluid for this long, the same
const FILM = 0.45;     // of LensCare.blood, as much as a dip in undiluted blood leaves (lens-care.js)

export class LensBlood {
  constructor() { this._red = new WeakMap(); this._start(null); }

  _start(care) { this._of = care; this._t = null; this._blood = 0; this._slid = 0; this.film = 0; this.near = 0; this.level = 0; this.set = 0; }

  /** jet: { mm, k }, how close the jet passes the lens and how strong it is there, or null. wall: 0..1, how bloody the wall is round the lens. out: the scope is out of the patient, where the tip is wiped. */
  update(care, jet = null, wall = 0, out = false) {
    const now = care.t;
    if (this._of !== care || (this._t !== null && !(now >= this._t && now - this._t < 1))) this._start(care);
    const dt = this._t === null ? 0 : now - this._t, first = this._t === null, blood = care.blood; this._t = now;
    const comes = first ? 1 : 1 - Math.exp(-dt / COMES_S), own = solid(clamp(care.tinge, 0, 1)), under = care.under * solid(clamp(care.stain, 0, 1));
    // what touches the lens
    const struck = jet ? jet.k * (1 - smoothstep(STRUCK_MM, NEAR_MM, jet.mm)) : 0;
    let to = Math.max(smoothstep(0.05, 0.5, under), 0.9 * struck, blood > this._blood + 1e-6 ? smoothstep(0, FILM, blood) : 0);
    // drops of blood are part of it, not drops: each is known for what it is when it lands
    for (const d of care.fx.drops) if (!this._red.has(d)) { const red = Math.max(own, this.film > 0.15 ? 1 : 0); this._red.set(d, red); to = Math.max(to, Math.min(0.7, this.film + 6 * red * d.full * d.r * d.r)); }
    if (to > this.film) this.film += (to - this.film) * comes;
    // what takes it off: a slide over the wall (one with blood on it takes little), clear fluid, gauze. What has set stays longest
    const slid = care.fx._wiped, mm = Math.max(0, slid - this._slid); this._slid = slid;
    const rinse = care.under * (1 - solid(clamp(Math.max(care.stain, 0.5 * care.tinge), 0, 1))) * smoothstep(0.02, 0.3, care.under);
    const left = Math.exp(-(mm / WIPES_MM) * (1 - 0.85 * wall) - (dt / RINSES_S) * rinse), stuck = blood > 0 ? 0.5 * smoothstep(0.05, 0.4, care.stuck.blood) : 0;
    if (left < 1) this.film = Math.max(Math.min(this.film, stuck), this.film * left);
    if (out || this.film < 0.01) this.film = 0;
    this._blood = blood;
    // close to it, not touching: gone again as the lens draws back
    const surface = care.over > -90 && care.over < 0 ? own * smoothstep(-NEAR_MM, 0, care.over) : 0, by = jet ? jet.k * (1 - smoothstep(STRUCK_MM, 2 * NEAR_MM, jet.mm)) : 0;
    this.near += (NEAR * Math.max(surface, by) - this.near) * (first ? 1 : 1 - Math.exp(-dt / 0.15));
    this.level = Math.max(this.film, this.near);
    this.set = blood > 0 ? Math.min(1, (1.6 * care.stuck.blood) / blood) : 0;
  }

  /** How much of a drop shows as one of water, 0..1. */
  clear(d) { return (1 - (this._red.get(d) || 0)) * (1 - smoothstep(0.05, 0.35, this.level)); }
}
