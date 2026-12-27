// The bleeding drill's case (27/12/2026): the story, where the biopsies are taken, and what to take from it. The patient is made
// up. The texts are this sim's own words for teaching, not a protocol. The steps are those of the bronchoscope: what the team
// does beside it (help, position, the airway) is in the points. refs: keys of BLEED_REFS.

import { SEGMENT_WORDS } from './bal-cases.js';

export const BLEED_CASE = {
  name: 'Bleeding after a biopsy',
  story: '58-year-old, not on anticoagulants or clopidogrel, normal platelets and clotting. CT: reticulation and ground-glass, most of it in the {segment}. Transbronchial biopsies are planned from there.',
  from: ['RB8', 'RB9', 'RB10', 'LB9', 'LB10'], // one is drawn for each run
  points: [
    'Know before the biopsy what you will do if it bleeds, and stay in the segment while you wait to see. A wedged scope keeps the blood in one segment and lets it clot. If you pull back to look, it runs into the trunk, across the carina and over the lens, and the way back is hard to find.',
    'Hold the wedge until the clot has set, longer than feels natural. Teaching runs from 2 to 5 minutes up to 10 to 15, and suction draws the new clot away. (The British guideline begins with the scope drawn back a little to keep the airway in view, and wedges if it goes on.)',
    'Cold saline first: 5 to 10 mL, repeated. If it goes on, tranexamic acid 100 mg or adrenaline 0.2 mg, up to 3 doses. In a randomised trial each stopped it in 83%. An older review advised against tranexamic acid, for want of evidence at the time.',
    'Adrenaline down the scope gets into the blood: arrhythmias are described at doses as low as 0.1 mg, and ventricular fibrillation has been reported. Watch the ECG, keep the total low (0.6 mg in that trial; the British guideline allows 0.5 to 1 mg), and be wary of it in heart disease.',
    'What kills is the blood in the other airways, not the blood lost. Oxygen on, call for help early, and turn the patient onto the bleeding side to keep the other lung dry (this sim keeps them on their back).',
    'Once it has stopped, clear the blood from the other airways and leave the clot on the place alone. Suction on it starts the bleeding again.',
    'If it goes on: a balloon or bronchial blocker in the segment or lobe, a tracheal tube of 8.0 or more so that the scope still fits, or a tube down the good main bronchus; then interventional radiology or thoracic surgery.',
    'Report how bad it was by what it took. On the Nashville scale, grade 1 stops with under a minute of suction or wedging; grade 2 needs more than that, cold saline or a drug; grade 3 a blocker or selective intubation for under 20 minutes, or the procedure cut short; grade 4 longer than that, intensive care, transfusion, embolisation or resuscitation.',
  ],
  refs: ['rct', 'bts', 'erj', 'nashville', 'vf'],
};

export const BLEED_REFS = {
  rct: 'Tranexamic acid or adrenaline for bleeding during bronchoscopy, randomised trial, Chest 2023 (PMID 36273651)',
  bts: 'British Thoracic Society 2013, bronchoscopy guideline, appendix 6',
  erj: 'Bleeding during flexible bronchoscopy, review, ERJ Open Research 2017 (PMC5478796)',
  nashville: 'Nashville bleeding scale, Chest 2020 (PMC7403751)',
  vf: 'Ventricular fibrillation after adrenaline down the scope, case report, 2024 (PMC11390090)',
};

const WORDS = { ...SEGMENT_WORDS, RB8: 'anterior basal segment of the right lower lobe' };

/** The case as one run has it. n: a number from the run's seed. much: how fast it bleeds against the usual rate. */
export function drawBleed(airway, n = 0) {
  const has = (s) => (airway.slotTops ? (airway.slotTops[s] || []).length > 0 : !!(airway.orifices && airway.orifices[s]));
  const there = BLEED_CASE.from.filter(has), pool = there.length ? there : BLEED_CASE.from, slot = pool[(n >>> 0) % pool.length], words = WORDS[slot];
  return { name: BLEED_CASE.name, slot, words, story: BLEED_CASE.story.replace('{segment}', words), much: 0.8 + 0.4 * (((n >>> 8) % 101) / 100) };
}
