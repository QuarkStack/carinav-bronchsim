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
    'Doses, one line for each drug.\nCold saline: 5 to 10 mL at 4 \u00b0C at a time, repeated. There is no agreed ceiling: published series run from 5 mL to over 500 mL. Large volumes have their own cost, transient sinus bradycardia and even complete heart block, and every mL of it sits in the lung until it is sucked back.\nTranexamic acid: 100 mg, up to 3 doses, after cold saline has failed. The ampoules here are 100 mg/mL, so 100 mg is 1 mL: dilute it with 1 mL of saline to give the 100 mg in 2 mL of the trial. Published doses run from 100 to 1500 mg, and nothing found shows that more than 100 mg works better. An older review advised against it, for want of evidence at the time.\nAdrenaline: 100 to 200 mcg (1 to 2 mL of 1:10,000) a dose, never more than 200 mcg at once, and about 600 mcg in all. It gets into the blood: arrhythmia and coronary spasm are described from 200 mcg, and ventricular fibrillation has been reported. Watch the ECG and the blood pressure, and leave it out in heart disease, where tranexamic acid or a blocker is the safer way. The 5 to 10 mL of 1:10,000 (500 to 1000 mcg) of the older British guideline is now held to be far too much.\nBetween doses: if it is still bleeding 90 seconds after a dose, give the next. The 90 seconds comes from one trial of 50 patients that gave far larger doses (tranexamic acid 500 mg or adrenaline 1 mg in 20 mL), not from a guideline, and this drill does not mark you on it.\nA flush behind a dose carries it on: a dose of 1 or 2 mL is less than the channel holds (about 1.9 mL at 2.0 mm and 3.7 mL at 2.8 mm over 60 cm), so it lies in the channel until a flush behind it pushes it to the airway. That is worked out from the size of the channel and is a teaching point only: this drill does not model it.',
    'Know before the biopsy what you will do if it bleeds, and stay in the segment while you wait to see. A wedged scope keeps the blood in one segment and lets it clot. If you pull back to look, it runs into the trunk, across the carina and over the lens, and the way back is hard to find.',
    'Hold the wedge with the suction off for at least 3 minutes, longer than feels natural, so that the clot can set. One review says at least 3 to 5 minutes, and another starts suction only 2 to 3 minutes after the biopsy. The British guideline says 10 to 15 minutes, ungraded. Suction on a fresh clot draws it away and the bleeding starts again. (The British guideline begins with the scope drawn back a little to keep the airway in view, and wedges if it goes on.)',
    'Then ease the wedge off and look, with the suction on only as long as it takes to see. Suction for more than a minute, or a second wedge, already makes it grade 2 on the Nashville scale. The wedge has failed, and a balloon is next, if the blood comes straight back once the suction stops, if blood has spread out of the bleeding lobe, or if the patient is getting worse (the saturation falls, or the blood sets off coughing). Call for help at any of these. This drill teaches these signs, and no published list of triggers was found.',
    'The order is the wedge with the suction off, then cold saline, then tranexamic acid or adrenaline, and a balloon blocker if it goes on. In the randomised trial, after cold saline had failed, topical tranexamic acid and topical adrenaline each stopped the bleeding in 83.1%.',
    'What kills is the blood in the other airways, not the blood lost. Oxygen on, call for help early, and turn the patient onto the bleeding side to keep the other lung dry (this sim keeps them on their back).',
    'Once it has stopped, clear the blood from the other airways and leave the clot on the place alone. Suction on it starts the bleeding again.',
    'If it goes on, tamponade it: a Fogarty balloon or an Arndt blocker in the segment or lobe, a tracheal tube of 8.5 mm internal diameter or larger so that the scope and a blocker fit beside each other (a smaller lumen makes the clot hard to clear), or a tube down the good main bronchus; then interventional radiology or thoracic surgery.',
    'Tranexamic acid into a vein is not a substitute for the dose down the scope. A Cochrane review of antifibrinolytic drugs for haemoptysis from any cause (two trials, 70 patients, by mouth or into a vein) found too little evidence to say whether they should be used, though they may shorten the bleeding.',
    'In a patient who is not intubated, keep sedatives to a minimum so that the cough reflex is there to clear the blood. A review lists this as a principle of management. This drill has no sedation.',
    'The blood lost cannot be judged at the bedside. Only 22% of the Nashville panel said they could quantify the blood they suctioned, and the British guideline calls an estimate unreliable: the blood is diluted with saline and secretions. The scale grades a bleed by what it took, not by millilitres. The results list the mL this drill measured so that you can debrief the run, a figure nobody has in life.',
    'Report how bad it was by what it took. On the Nashville scale, grade 1 is under a minute of suction or one wedge, and the bleeding stops by itself; grade 2 is suction for more than a minute, a second wedge, or cold saline or a drug (one that narrows vessels or one that helps clot); grade 3 is a blocker or selective intubation for under 20 minutes, or the procedure cut short; grade 4 is selective intubation for longer than that, a new intensive care admission, a red cell transfusion, bronchial artery embolisation or resuscitation. The 20 minutes only divides grade 3 from grade 4 and is not a deadline. A bleed in this drill that needs a 3 minute wedge and a drug is grade 2 at least, and one that needs a balloon is grade 3.',
  ],
  refs: ['rct', 'bts', 'sab', 'erj', 'radchenko', 'fekri', 'cochrane', 'nashville', 'vf'],
};

export const BLEED_REFS = {
  rct: 'Tranexamic acid or adrenaline for bleeding during bronchoscopy, randomised trial, Chest 2023 (PMID 36273651)',
  bts: 'British Thoracic Society 2013, bronchoscopy guideline, appendix 6',
  sab: 'Society for Advanced Bronchoscopy, bleeding tool kit, 2024 (100 mg of tranexamic acid in 2 mL; 1 mL aliquots of 1:10,000 adrenaline, never over 200 mcg at a time)',
  erj: 'Iatrogenic bleeding during flexible bronchoscopy: risk factors, prophylactic measures and management, Bernasconi et al, ERJ Open Research 2017 (PMC5478796)',
  radchenko: 'A systematic approach to the management of massive hemoptysis, Radchenko et al, Journal of Thoracic Disease 2017 (PMC5696556)',
  fekri: 'Comparing adrenaline with tranexamic acid to control acute endobronchial bleeding: a randomized controlled trial, Fekri et al, Iranian Journal of Medical Sciences 2017 (PMC5366360)',
  cochrane: 'Antifibrinolytic therapy to reduce haemoptysis from any cause, Cochrane Database of Systematic Reviews 2016 (CD008711)',
  nashville: 'Standardized definitions of bleeding after transbronchial lung biopsy: a Delphi consensus statement from the Nashville Working Group, Folch et al, Chest 2020 (PMC7403751)',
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
