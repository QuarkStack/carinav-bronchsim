// The bleeding drill's case (27/12/2026): the story, where the biopsies are taken, and what to take from it. The patient is made
// up. The texts are this sim's own words for teaching, not a protocol. The steps are those of the bronchoscope: what the team
// does beside it (help, position, the airway) is in the points. refs: keys of BLEED_REFS.

import { SEGMENT_WORDS } from './bal-cases.js';
import { makeRng } from '../rng.js';

const STUBBORN_SALT = 0x51ed2701; // its own stream off the run's seed, so that adding it left the segment and the rate alone
const SPOT_SALT = 0x2b7e1516;     // and another for where the biopsy was taken (bleed-spot.js)

export const BLEED_CASE = {
  name: 'Bleeding after a biopsy',
  story: '58-year-old, not on anticoagulants or clopidogrel, normal platelets and clotting. CT: reticulation and ground-glass, most of it in the {segment}. Transbronchial biopsies are planned from there.',
  from: ['RB8', 'RB9', 'RB10', 'LB9', 'LB10'], // one is drawn for each run
  points: [
    'Know before the biopsy what you will do if it bleeds, and stay in the segment while you wait to see. A wedged scope keeps the blood in one segment and lets it clot. If you pull back to look, it runs into the trunk, across the carina and over the lens, and the way back is hard to find.',
    'Hold the wedge until the clot has set, longer than feels natural. Teaching runs from 2 to 5 minutes up to 10 to 15, and suction draws the new clot away. (The British guideline begins with the scope drawn back a little to keep the airway in view, and wedges if it goes on.)',
'The order is the wedge and suction first, then cold saline, then tranexamic acid, then adrenaline, and a balloon blocker if it goes on. Tranexamic acid moved ahead of adrenaline after the randomised trial: it did as well, with fewer side effects.',
    'Cold saline: 5 to 10 mL at 4 \u00b0C at a time, repeated. There is no agreed ceiling, and the number and the volume are not settled: published series run from 5 mL to over 500 mL. Large volumes have their own cost, transient sinus bradycardia and even complete heart block, and every mL of it sits in the lung until it is sucked back.',
    'Tranexamic acid 100 mg, up to 3 doses, after cold saline has failed. Published doses run from 100 to 1500 mg, and nothing found shows more than 100 mg works better. The ampoules here are 100 mg/mL, so 100 mg is 1 mL: dilute it with 1 mL of saline to give the 100 mg in 2 mL of the trial. An older review advised against it, for want of evidence at the time.',
    'Adrenaline: 100 to 200 mcg (1 to 2 mL of 1:10,000) an aliquot, and never more than 200 mcg at once. It gets into the blood: arrhythmia and coronary spasm are described from 200 mcg, and ventricular fibrillation has been reported. Watch the ECG and the blood pressure, keep the total to about 600 mcg, and leave it out in heart disease, where tranexamic acid or a blocker is the safer way. The 5 to 10 mL of 1:10,000 (500 to 1000 mcg) of the older British guideline is now held to be far too much.',
    'What kills is the blood in the other airways, not the blood lost. Oxygen on, call for help early, and turn the patient onto the bleeding side to keep the other lung dry (this sim keeps them on their back).',
    'Once it has stopped, clear the blood from the other airways and leave the clot on the place alone. Suction on it starts the bleeding again.',
    'If it goes on, tamponade it: a Fogarty balloon or an Arndt blocker in the segment or lobe, a tracheal tube of 8.0 or more so that the scope still fits, or a tube down the good main bronchus; then interventional radiology or thoracic surgery.',
    'Report how bad it was by what it took. On the Nashville scale, grade 1 stops with under a minute of suction or wedging; grade 2 needs more than that, cold saline or a drug; grade 3 a blocker or selective intubation for under 20 minutes, or the procedure cut short; grade 4 longer than that, intensive care, transfusion, embolisation or resuscitation.',
  ],
  refs: ['rct', 'bts', 'sab', 'erj', 'nashville', 'vf'],
};

export const BLEED_REFS = {
  rct: 'Tranexamic acid or adrenaline for bleeding during bronchoscopy, randomised trial, Chest 2023 (PMID 36273651)',
  bts: 'British Thoracic Society 2013, bronchoscopy guideline, appendix 6',
  sab: 'Society for Advanced Bronchoscopy, bleeding tool kit, 2024 (100 mg of tranexamic acid in 2 mL; 1 mL aliquots of 1:10,000 adrenaline, never over 200 mcg at a time)',
  erj: 'Bleeding during flexible bronchoscopy, review, ERJ Open Research 2017 (PMC5478796)',
  nashville: 'Nashville bleeding scale, Chest 2020 (PMC7403751)',
  vf: 'Ventricular fibrillation after adrenaline down the scope, case report, 2024 (PMC11390090)',
};

const WORDS = { ...SEGMENT_WORDS, RB8: 'anterior basal segment of the right lower lobe' };

/**
 * How a run's bleeding is drawn, from the start screen or &bleed= in the address: 'easy' (every seed settles), 'average',
 * 'higher' or 'always' (every seed is a stubborn one). 0.33.0 called the first and the third 'usual' and 'stubborn'; those
 * names still read, so its addresses and its replays play as before.
 */
export const BLEED_MODES = ['easy', 'average', 'higher', 'always'];
const OLD_NAMES = { usual: 'easy', stubborn: 'higher' };
/** A mode name as one of BLEED_MODES; anything not known is 'easy'. */
export const bleedModeOf = (m) => (BLEED_MODES.includes(m) ? m : OLD_NAMES[m] || 'easy');

/** The share of seeds that are stubborn ones in 'average' and 'higher' (what each is and where it comes from: docs/sources.md). 'easy' is 0 and 'always' is 1. */
export const BLEED_SHARES = {
  unsettledAverage: { value: 0.169, basis: 'literature' },
  unsettledHigher: { value: 0.5, basis: 'estimate' },
};
/** How many of the seeds are stubborn ones in a mode, 0 to 1. */
export function stubbornShare(mode) {
  const m = bleedModeOf(mode);
  return m === 'always' ? 1 : m === 'higher' ? BLEED_SHARES.unsettledHigher.value : m === 'average' ? BLEED_SHARES.unsettledAverage.value : 0;
}

/**
 * The case as one run has it. n: a number from the run's seed. much: how fast it bleeds against the usual rate.
 * mode: one of BLEED_MODES. One value is drawn from the seed through a generator of its own, so that the segment and the rate
 * come out as they always did, and is compared with the mode's share: a seed that is stubborn in 'average' is so in 'higher'
 * and 'always' too. Stubborn means the wedge and the drugs slow it but never seal it, and nothing tells the trainee which seed
 * they have.
 */
export function drawBleed(airway, n = 0, mode = 'easy') {
  const has = (s) => (airway.slotTops ? (airway.slotTops[s] || []).length > 0 : !!(airway.orifices && airway.orifices[s]));
  const there = BLEED_CASE.from.filter(has), pool = there.length ? there : BLEED_CASE.from, slot = pool[(n >>> 0) % pool.length], words = WORDS[slot];
  return {
    name: BLEED_CASE.name, slot, words, story: BLEED_CASE.story.replace('{segment}', words), much: 0.8 + 0.4 * (((n >>> 8) % 101) / 100),
    stubborn: makeRng((n ^ STUBBORN_SALT) >>> 0)() < stubbornShare(mode),
    draw: makeRng((n ^ SPOT_SALT) >>> 0)(),
  };
}
