// A bleeding run for the tests of 0.36.1: biopsied() goes to the segment and takes the biopsies, heavy() gives every dose the menu allows.
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from '../helpers.mjs';
import { ReachDrill } from '../../src/drills/drill-reach.js';
import { Autopilot } from '../../src/drills/autopilot.js';

export const { airway, sdf } = anatomy();
/** A run whose biopsies have just been taken, with the cues on and bleedRev 2 unless o.bleedRev says otherwise: [drill, run(s, frame), tick(frame)]. */
export function biopsied(seed = 'a', bleedMode = 'always', o = {}) {
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed, drill: 'bleed', mode: 'practice', secretions: 'thick', coughs: 'none', bleedMode, cues: true, bleedRev: 2, ...o });
  const p = new Autopilot(airway, d.bleed.case.slot); let f;
  for (let n = 0; n < 9000 && !d.bleed.site; n++) d.tick(f = p.frame(d.rod, sdf.locate(d.rod.tipPos())));
  assert.ok(d.bleed.site, 'biopsies taken');
  const tick = (x = {}) => d.tick({ advance: 0, roll: f.roll, lever: f.lever, suction: 0, buttons: 0, ...x });
  return [d, (s, x = {}) => { for (let k = 0; k < s * 120 && !d.rescue.ends; k++) tick(x); }, tick];
}
/** Every dose the menu allows, each after the last has gone in, the wedge held for hold s more (125: a fair trial of 3 minutes all told), then eased, the view cleared and the suction stopped: the bleed that medicine alone has to stop. */
export function heavy(d, run, hold = 125) {
  run(1); d.act('cold:20'); run(10); d.act('cold:20'); run(10); d.act('txa:1000'); run(10); d.act('txa:1000'); run(10);
  d.act('adr:200'); run(10); d.act('adr:200'); run(10); d.act('adr:200'); run(hold);
  assert.equal(d.bleed.site.doses.length, 7, 'every dose went in');
  run(0.5, { advance: -1 }); run(5, { suction: 1 }); run(4);
}
