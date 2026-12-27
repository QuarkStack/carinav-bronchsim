// The three lavage cases (27/12/2026): the story, where the lavage belongs, how much saline, what lies in the airways and the
// alveoli (alveoli.js), what the pots should look like and what to take from it. The patients are made up. The texts are this
// sim's own words for teaching, not a protocol. refs: keys of BAL_REFS.
//
// segments: the slots the lavage may be done in; from: one of these is drawn for each run instead (the worst place on its CT).
// totalMl, minPots, sampleMl: what the scoring asks for (bal.js). drop: % SpO2 the lung disease takes off before anything is done.

/** Segments in words, for a run that must not give their codes away. */
export const SEGMENT_WORDS = {
  RB9: 'lateral basal segment of the right lower lobe', RB10: 'posterior basal segment of the right lower lobe',
  LB9: 'lateral basal segment of the left lower lobe', LB10: 'posterior basal segment of the left lower lobe',
};

export const BAL_CASES = {
  ild: {
    name: 'Diffuse interstitial lung disease',
    story: '62-year-old, six months of breathlessness on exertion and fine crackles. HRCT: ground-glass and fine reticulation in every lobe, alike on both sides. The multidisciplinary meeting asks for a cell differential.',
    ct: 'HRCT: alike in every lobe',
    segments: ['RB4', 'RB5', 'LB4', 'LB5'], where: 'the middle lobe or the lingula', totalMl: [100, 200], drop: 1,
    lung: { ml: 2, sticksMl: 2.4, airways: { mucus: 0.2 }, washes: [{ kind: 1, from: 0.16, to: 0.006, overMl: 22, slots: null }] },
    pots: 'The first pot is a little hazy, with strands of mucus: much of it washed the bronchus. Later ones clear and froth, as more of the fluid comes from the alveoli and brings surfactant with it.',
    points: [
      'Plan the site from a recent HRCT. Where disease is alike everywhere, the middle lobe or the lingula gives the best return with the patient on their back; where it is not, go to the part with ground-glass, not to old fibrosis.',
      'A sample for cells needs 5 mL at the least, better 10 to 20 mL of the pooled fluid. Under 30% back, and above all under 10%, the differential can mislead.',
      'Over 15% lymphocytes is a lymphocytic pattern. 25% or more points to granulomatous disease (sarcoidosis, hypersensitivity pneumonitis), cellular NSIP, a drug reaction, organising pneumonia or lymphoma; over 50% above all to hypersensitivity pneumonitis or cellular NSIP.',
      '25% eosinophils or more is all but diagnostic of eosinophilic lung disease in the right setting. Over 50% neutrophils points to acute lung injury, aspiration or suppurative infection.',
      'Outside a few rare diseases the differential does not make the diagnosis: read it with the HRCT and the story at the multidisciplinary meeting.',
    ], refs: ['ats'],
  },
  dah: {
    name: 'Diffuse alveolar haemorrhage',
    story: '48-year-old, five days of worsening breathlessness, streaks of blood in the sputum, haemoglobin down from 130 to 92 g/L, and red cell casts in the urine. CT: ground-glass through both lungs. Is this alveolar haemorrhage?',
    ct: 'CT: ground-glass through both lungs',
    segments: ['RB4', 'RB5', 'LB4', 'LB5'], where: 'the middle lobe or the lingula', totalMl: [100, 200], minPots: 3, drop: 4,
    lung: { ml: 2, sticksMl: 1.2, airways: { mucus: 0.05, blood: 0.02 }, washes: [{ kind: 1, from: 0.04, to: 0.01, overMl: 20, slots: null }, { kind: 2, from: 0, to: 0.24, overMl: 78, power: 1.7, slots: null }] },
    pots: 'Each pot is bloodier than the one before: pink, then red, then dark. That is the sign of alveolar haemorrhage. Blood from the airways, or from the scope itself, clears with each aliquot instead.',
    points: [
      'Give at least three aliquots into the same wedge, and keep them apart and in order: the diagnosis is in how one compares with the next. Moving the scope between them loses it.',
      'Label the pots 1, 2 and 3 and say on the form what you saw. Ask for haemosiderin-laden macrophages: 20% or more supports it, but they take about two days to appear.',
      'Send the same fluid for microbiology: infection can cause it, and the treatment for vasculitis would make that worse.',
      'Look for the cause the same day: ANCA, anti-GBM, ANA, dsDNA and complement, antiphospholipid antibodies, urine for casts and protein, creatinine, and a coagulation screen.',
      'The lung is already full of blood, so the saturation falls sooner. Start with oxygen on, and have a plan for ventilation before the scope goes in.',
    ], refs: ['msd', 'dah'],
  },
  host: {
    name: 'Infiltrates in an immunocompromised host',
    story: '55-year-old, three months after an allogeneic stem cell transplant, on prednisolone, with a dry cough, fever and more breathlessness each day. CT: patchy ground-glass on both sides, by far the densest in the {segment}. Pneumocystis, mould and CMV are all possible.',
    ct: 'CT: worst in the {segment}',
    from: ['RB9', 'RB10', 'LB9', 'LB10'], where: 'the worst segment on CT', totalMl: [60, 100], sampleMl: 20, drop: 4,
    lung: { ml: 3, sticksMl: 3, airways: { mucus: 0.25 }, washes: [{ kind: 1, from: 0.24, to: 0.04, overMl: 40, here: true }, { kind: 1, from: 0.05, to: 0.01, overMl: 15, slots: null }] },
    pots: 'From the worst segment the first pot is cloudy and yellow-grey, and the next hazy with froth. Clear pots mean that the lavage missed the disease.',
    points: [
      'Go straight to the segment that is worst on CT, and be quick: two or three aliquots, 60 to 100 mL in all. A third is worth it only if the saturation allows.',
      'Reach it with as little suction as you can. What the channel picks up in the trachea grows in the laboratory too.',
      'About 20 mL back has to be shared out: bacterial, fungal and mycobacterial microscopy and culture, Pneumocystis PCR, galactomannan, respiratory virus PCR and CMV PCR. Agree the order of priority with microbiology beforehand.',
      'Galactomannan in the fluid counts towards invasive aspergillosis from an index of 1.0, or from 0.8 with 0.7 in the serum. A negative Pneumocystis PCR all but rules it out; a weak positive can be colonisation.',
      'A little CMV may only be shedding. After an allogeneic transplant 1000 IU/mL has been proposed for probable pneumonia, and under 500 makes it unlikely. Do not hold back treatment for the results.',
    ], refs: ['eortc', 'pjp', 'cmv'],
  },
};
export const BAL_IDS = Object.keys(BAL_CASES);

export const BAL_REFS = {
  ats: 'American Thoracic Society 2012, bronchoalveolar lavage in interstitial lung disease',
  msd: 'MSD Manual, Diffuse alveolar haemorrhage',
  dah: 'Review of diffuse alveolar haemorrhage, 2019 (PMC7247111)',
  eortc: 'EORTC/MSGERC consensus definitions 2020',
  pjp: 'Quantitative Pneumocystis PCR in lavage fluid, 2020 (PMC7451042)',
  cmv: 'CMV definitions for transplant trials, 2024 update (PMC11426271)',
};

/** The case as one run has it: with the segments the lavage belongs in, and its words. n: a number from the run's seed. */
export function drawCase(id, airway, n = 0) {
  const c = BAL_CASES[id] || BAL_CASES.ild, has = (s) => (airway.slotTops ? (airway.slotTops[s] || []).length > 0 : !!(airway.orifices && airway.orifices[s]));
  const there = (list) => { const l = list.filter(has); return l.length ? l : list; };
  const pool = c.from ? there(c.from) : null, one = pool ? pool[(n >>> 0) % pool.length] : null, segments = one ? [one] : there(c.segments);
  const words = one ? SEGMENT_WORDS[one] : c.where;
  return {
    id: BAL_CASES[id] ? id : 'ild', name: c.name, segments, words, story: c.story.replace('{segment}', words), totalMl: c.totalMl, minPots: c.minPots || 0, sampleMl: c.sampleMl || 0, drop: c.drop,
    lung: { ...c.lung, washes: c.lung.washes.map(({ here, ...w }) => (here ? { ...w, slots: segments } : w)) },
  };
}
