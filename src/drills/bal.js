// The lavage drill (27/12/2026): one case, one lavage, scored on the steps that decide whether the sample is worth sending.
// Pure (no DOM), so that replays and tests score it the same way. It only watches the run: where the tip was as the saline
// went in, how well it was wedged, what came up the channel before that and from where, and how the patient was. The pots and
// the suction are the trap's account (scope/lavage.js). A step needs every item, as in the inspection checklist; there is no
// overall score. The limits are BAL_LIMITS, each with where it comes from.

import { LAVAGE, fluidAccount } from '../scope/lavage.js';

export const BAL_LIMITS = {
  inPlace: { value: 0.9, basis: 'estimate', note: 'share of the saline that has to go into the right segment, and with the scope wedged' },
  wedged: { value: 0.5, basis: 'estimate', note: '0..1, from here on the tip closes the airway (lens-care.js)' },
  dirtyMl: { value: 0.3, basis: 'estimate', note: 'mL of secretions and blood that may be drawn up from anywhere but the target before the first aliquot. Guidelines say to avoid it, not how much' },
  strayMl: { value: 1, basis: 'estimate', note: 'mL in the pots that may have been drawn up with the wedge lost' },
  lumenMm: { value: 2, basis: 'estimate', note: 'free distance ahead of the lens that counts as the lumen in view' },
  lumenShare: { value: 0.7, basis: 'estimate', note: 'of the time wedged with saline going in or suction on' },
  aliquotMl: { value: 19.5, basis: 'guideline', note: '20 mL at the least, less what is lost to rounding' },
  lowBack: { value: 0.05, basis: 'guideline', note: 'stop when less than this share of an aliquot comes back (American Thoracic Society 2012)' },
  goodBack: { value: 30, basis: 'guideline', note: '% of the lavage back (American Thoracic Society 2012)' },
  lowSpo2: { value: 90, basis: 'guideline', note: 'under this, oxygen goes on (British Thoracic Society)' },
  lateS: { value: 30, basis: 'estimate', note: 's under it without oxygen that are let pass' },
};
const L = (k) => BAL_LIMITS[k].value, r1 = (x) => Math.round(x * 10) / 10, ml = (x) => `${x.toFixed(1)} mL`;

export class BalSteps {
  /** the: the case (drawCase); airway: for which segment an airway belongs to. */
  constructor(the, airway) {
    this.case = the; this.airway = airway;
    this.wedgeS = null;     // s into the run when the tip first closed the right segment
    this.firstS = null; this.lastS = null; // the first aliquot begun, and the last that was drawn up
    this.aliquots = [];     // each: { ml, here, wedged: mL given in the right segment, and with a wedge; slot, before: mL in the pots as it began, back }
    this.time = { s: 0, lumen: 0 };
    this.lowS = 0;          // s under 90% with nothing given
    this.t = 0;
  }

  _slotAt(id) { const b = this.airway.byId[id]; return (b && b.slot) || null; }

  /** One running tick. o: { care, tip: the branch id the tip is in, lensMm, spo2, oxygen: some is being given } */
  update(dt, { care, tip, lensMm, spo2, oxygen }) {
    this.t += dt;
    const T = care.trap, slot = this._slotAt(tip), here = this.case.segments.includes(slot), wedged = care.wedged >= L('wedged');
    if (wedged && here && this.wedgeS === null) this.wedgeS = this.t;
    if (spo2 < L('lowSpo2') && !oxygen) this.lowS += dt;
    const inPots = () => T.pots.reduce((a, p) => a + p.ml, 0) + T.overMl;
    if (care.count.aliquots > this.aliquots.length) {
      const now = inPots(), last = this.aliquots[this.aliquots.length - 1];
      if (last) last.back = now - last.before;
      if (this.firstS === null) this.firstS = this.t;
      this.aliquots.push({ ml: 0, here: 0, wedged: 0, slot, before: now, back: null });
    }
    const a = this.aliquots[this.aliquots.length - 1];
    if (!a) return;
    const gives = care.aliquot > 0 || this._gave ? care.gaveMl : 0; // (the last of an aliquot goes in as it ends)
    this._gave = care.aliquot > 0;
    if (gives > 0) { a.ml += gives; if (here) a.here += gives; if (wedged) a.wedged += gives; }
    const draws = care.q > 0.03;
    if (draws) this.lastS = this.t;
    if (wedged && (gives > 0 || draws)) { this.time.s += dt; if (lensMm >= L('lumenMm')) this.time.lumen += dt; }
    a.back = inPots() - a.before;
  }

  /** What had come up the channel before the first aliquot, from the target and from anywhere else, by airway. */
  contamination(before) {
    const out = { targetMl: 0, elsewhereMl: 0, secretionsMl: 0, from: [] };
    for (const [id, x] of Object.entries(before.from)) {
      if (this.case.segments.includes(this._slotAt(id))) { out.targetMl += x.ml; continue; }
      out.elsewhereMl += x.ml; out.secretionsMl += x.mucusMl + x.bloodMl; out.from.push([id, x.ml]);
    }
    out.from.sort((a, b) => b[1] - a[1]);
    return out;
  }

  /** For the results. lavage: the trap's summary, or null; patient: SpO2 at the start and its lowest, what ended the run, and when oxygen first went on (s). */
  summary(lavage, { low, start, ends = null, oxygenS = null } = {}) {
    const C = this.case, A = this.aliquots, given = A.reduce((s, a) => s + a.ml, 0), part = (k) => (given > 0 ? A.reduce((s, a) => s + a[k], 0) / given : 0);
    const item = (label, pass, why) => ({ label: pass || !why ? label : why, pass: !!pass }), left = (label) => ({ label, pass: null }); // null: cannot be told, does not count
    const none = !lavage || !(given > 0), slots = [...new Set(A.map((a) => a.slot || 'no segment'))];
    const steps = [], add = (title, items) => steps.push({ n: steps.length + 1, title, items: none ? [item('No lavage was given', false)] : items() });
    const dirt = this.contamination(lavage ? lavage.before : { from: {} }), account = lavage ? fluidAccount(lavage.run) : null, S = lavage && lavage.suction;
    const back = lavage ? lavage.run.pots.outMl : 0, pots = lavage ? lavage.pots.filter((p) => p.ml >= 1) : [];
    add('The right segment, wedged', () => [
      item(`In ${C.segments.length > 1 ? C.words : `${C.segments[0]}, ${C.words}`}`, part('here') >= L('inPlace'), `Given in ${slots.join(' and ')}: the plan was ${C.words}${C.segments.length === 1 ? ` (${C.segments[0]})` : ''}`),
      item('Wedged before the saline went in', part('wedged') >= L('inPlace'), `Only ${Math.round(100 * part('wedged'))}% of the saline went in with the scope wedged`),
    ]);
    add('A clean channel on the way', () => [
      item(`${ml(dirt.secretionsMl)} of secretions drawn up from other airways`, dirt.secretionsMl <= L('dirtyMl'), `${ml(dirt.secretionsMl)} of secretions drawn up from other airways before the lavage (up to ${ml(L('dirtyMl'))} passes)`),
      item('No saline from flushes left behind', account.leftMl <= Math.max(2, 0.1 * lavage.run.pots.inMl), `${ml(account.leftMl)} from flushes or lignocaine was still in the lung, and dilutes the sample`),
    ]);
    add('The wedge held, with the lumen in view', () => [
      item('Fluid drawn up only from the wedge', lavage.strayMl <= L('strayMl'), `${ml(lavage.strayMl)} in the pots was drawn up with the wedge lost`),
      item('Lumen in view', this.time.s > 0 && this.time.lumen / this.time.s >= L('lumenShare'), `Lumen in view for ${this.time.s ? Math.round((100 * this.time.lumen) / this.time.s) : 0}% of the lavage: the tip was against the wall`),
    ]);
    const short = A.filter((a) => a.ml < L('aliquotMl')).length, [lo, hi] = C.totalMl;
    add('Aliquots and volume', () => [
      item('Aliquots of 20 to 60 mL', short === 0, `${short === 1 ? 'One aliquot was' : `${short} aliquots were`} stopped short of 20 mL`),
      item(`${Math.round(given)} mL in all`, given >= lo - 0.5 && given <= hi + 0.5, `${Math.round(given)} mL in all: ${lo} to ${hi} mL is the aim here`),
      ...(C.minPots ? [item(`${pots.length} pots to compare`, pots.length >= C.minPots, `${pots.length === 1 ? 'One pot' : `${pots.length} pots`}: it takes at least ${C.minPots}, one for each aliquot, to see the blood increase`)] : []),
    ]);
    const [a0, a1] = LAVAGE.aimMmHg.value, most = LAVAGE.hardMmHg.value[0];
    add('Gentle suction', () => (S ? [
      item(`${S.meanMmHg} mmHg on average`, S.meanMmHg >= a0 && S.meanMmHg <= a1, `${S.meanMmHg} mmHg on average: ${a0} to ${a1} is the aim`),
      item(`Never over ${most} mmHg`, S.hardS < 1, `Over ${most} mmHg for ${S.hardS.toFixed(0)} s (up to ${S.maxMmHg}), which shuts the small airways`),
    ] : [item('No suction with the scope wedged', false)]));
    const poor = A.findIndex((a, i) => i > 0 && i < A.length - 1 && a.back < L('lowBack') * a.ml); // and another was given after it (of the first, most may stay on the walls)
    add('Enough back', () => [
      account.clear ? item(`${account.own}% back`, account.own >= L('goodBack'), `${account.own}% back: ${L('goodBack')}% or more is a good sample`) : left(`Return cannot be told${account.leftMl > 1 ? ', as earlier saline came up with it' : ', as secretions or blood came up with it'}`),
      ...(C.sampleMl ? [item(`${ml(back)} to share between the tests`, back >= C.sampleMl, `${ml(back)}: about ${C.sampleMl} mL is needed for all the tests`)] : []),
      ...(poor >= 0 ? [item('', false, `Aliquot ${poor + 2} was given although under 5% of the one before had come back: ease the suction or wedge again first`)] : []),
    ]);
    add('Watching the patient', () => [
      item(`SpO₂ ${low}% at the lowest`, !ends, 'The run had to end for the saturation'),
      item(low < L('lowSpo2') ? 'Oxygen on in time' : 'Oxygen not needed, or on in time', this.lowS <= L('lateS'), `Under ${L('lowSpo2')}% for ${Math.round(this.lowS)} s with no oxygen on`),
    ]);
    for (const s of steps) s.pass = s.items.every((i) => i.pass !== false);
    return {
      case: C.id, segments: C.segments.slice(), steps, passed: steps.filter((s) => s.pass).length, of: steps.length,
      wedgeS: this.wedgeS === null ? null : r1(this.wedgeS), firstS: this.firstS === null ? null : r1(this.firstS), lastS: this.lastS === null ? null : r1(this.lastS),
      givenMl: r1(given), aliquots: A.map((a) => ({ ml: r1(a.ml), slot: a.slot, back: r1(a.back || 0) })),
      dirt: { elsewhereMl: r1(dirt.elsewhereMl), secretionsMl: Math.round(100 * dirt.secretionsMl) / 100, targetMl: r1(dirt.targetMl), from: dirt.from.map(([id, x]) => [id, r1(x)]) },
      lumenPct: this.time.s ? Math.round((100 * this.time.lumen) / this.time.s) : null, noOxygenS: r1(this.lowS), start, low, oxygenS,
    };
  }

  /** Where the lavage has got to, for the practice notes: 'go', 'give', 'giving', 'draw', 'seal' or 'done'. */
  stage(care, slot) {
    const a = this.aliquots[this.aliquots.length - 1], here = this.case.segments.includes(slot) && care.wedged >= L('wedged');
    const total = this.aliquots.reduce((s, x) => s + x.ml, 0);
    if (!a) return here ? 'give' : 'go';
    if (care.aliquot > 0) return 'giving';
    const pot = care.trap.open;
    if (!pot || pot.gave < 1) return !pot || total >= this.case.totalMl[0] - 0.5 ? 'done' : 'give'; // (a pot has just been sealed)
    if (pot.ml < 0.25 * pot.gave) return 'draw';
    return 'seal';
  }
}

/** What to do now, for the practice mode: { id, title, points }. */
export function balNotes(steps, care, slot) {
  const C = steps.case, given = Math.round(steps.aliquots.reduce((s, x) => s + x.ml, 0)), st = steps.stage(care, slot), [lo, hi] = C.totalMl;
  const plan = `Plan: ${C.words}${C.segments.length === 1 ? ` (${C.segments[0]})` : ''}, ${lo} to ${hi} mL in aliquots of 20 to 60 mL.`, so = given ? `Given so far: ${given} mL.` : null;
  const now = {
    go: ['Go straight there. Leave the secretions on the way alone: whatever the channel picks up goes into the sample.', 'Advance until the tip fits the segment and stops, with the lumen in the middle of the view.'],
    give: ['Wedged. Hold still, open the Instill Solution menu and give an aliquot.', 'Watch the SpO₂: put oxygen on before it is needed.'],
    giving: ['The aliquot is going in. Hold the wedge.'],
    draw: ['Suction gently, 50 to 80 mmHg (half a press, or turn the wall suction down). If the wall comes in or little comes, ease off.', 'Keep the lumen in view: tip off the wall.'],
    seal: ['When little more comes, seal the pot, then give the next aliquot.'],
    done: ['Enough saline. Withdraw, look at the pots side by side, then Esc and Finish for the results.'],
  }[st];
  return { id: `bal-${st}-${st === 'giving' ? '' : given}`, title: `${C.name}: ${{ go: 'get there clean', give: 'give an aliquot', giving: 'hold the wedge', draw: 'draw it back', seal: 'seal the pot', done: 'finish' }[st]}`, points: [...now, plan, ...(so && st !== 'giving' ? [so] : [])] };
}
