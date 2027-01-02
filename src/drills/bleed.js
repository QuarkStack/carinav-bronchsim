// The bleeding drill (27/12/2026): the trainee takes the scope to a named segment, biopsies are taken from it, and it bleeds
// briskly. Pure (no DOM), so that replays and tests get the same. It starts the bleeding (scope/brisk-bleed.js), then only
// watches: when the scope was wedged and for how long, what was given and whether it got there, and how the patient was.
// The results say what was done and what it did; nothing is scored yet.

import { BriskSite, BRISK, TREATMENTS, doseWords } from '../scope/brisk-bleed.js';
import { BleedCues, CUE_WORDS, CUES } from './bleed-cues.js';
import { biopsySpot } from './bleed-spot.js';

export const BLEED = {
  biopsyS: { value: 3, basis: 'estimate', note: 's the tip has to stay in the segment for the biopsies to be taken' },
  wedged: { value: 0.5, basis: 'estimate', note: '0..1, from here on the tip closes the airway (lens-care.js)' },
  slipS: { value: 1, basis: 'estimate', note: 'a wedge lost for no longer than this counts as held' },
  promptS: { value: 20, basis: 'estimate', note: 'wedged within this long of the first blood counts as prompt' },
  stuckS: { value: 150, basis: 'estimate', note: 's of wedge, with three doses given, after which practice mode says a stubborn bleed is not going to settle' },
};
const B = (k) => BLEED[k].value, r1 = (x) => Math.round(x * 10) / 10;
/** s as 1:05. */
export const clock = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

export class BleedRun {
  /** the: the case (drawBleed); airway: for which segment an airway belongs to; cues: watch for the severity cues (bleed-cues.js; replay header `cues`); rev: 2 for replay header `bleedRev` 2 (brisk-bleed.js, bleed-spot.js). */
  constructor(the, airway, cues = false, rev = 1) {
    this.case = the; this.airway = airway;
    this.cues = null; this._cues = !!cues; // (made once the biopsies are taken)
    this.rev = rev >= 2 ? 2 : 1;
    this.t = 0;
    this.inS = 0;        // s the tip has been in the segment, before the biopsies
    this.biopsyS = null; // s into the run when they were taken
    this.site = null;
    this.firstS = null;  // s after that when the scope was first wedged on it
    this.heldS = 0;      // s wedged while it bled, the longest at one go, this time, and how often it was let go too soon
    this.longestS = 0; this.nowS = 0; this.lost = 0;
    this._off = 0;
    this.lowS = 0;       // s under 90% with no oxygen on
    this.news = [];      // for the page: 'biopsy', 'stopped', 'again'
  }

  /** The bleeding has started and has not stopped: finishing now ends a scenario that is not over. */
  get going() { return !!this.site && !this.site.stopped; }

  /** mL of blood in the airways outside the lobe that bleeds, for the cough it sets off (patient.js); 0 without the cues. */
  get bloodOut() { return this.cues ? this.cues.outAir : 0; }

  take() { const e = this.news; if (e.length) this.news = []; return e; }

  _biopsies(care, lens) {
    const F = care.fluid, { cells } = F.grid, slotOf = (i) => { const b = this.airway.branches[cells[i].branch]; return (b && b.slot) || null; };
    const at = F.at(lens.pos), ends = (list) => list.filter((j) => cells[j].store >= 0 && slotOf(j) === this.case.slot);
    // rev 2: the biopsy was taken from the wall a few mm ahead of the scope, and the blood comes out there; else from the end of one of the small airways
    const spot = this.rev >= 2 && lens.fwd ? biopsySpot({ lens, fluid: F, sdf: care.sdf, slotOf, slot: this.case.slot, draw: this.case.draw }) : null;
    let of = at >= 0 ? ends([at, ...F._beyond(at)]) : [];
    if (!of.length) of = ends(cells.map((c) => c.i));
    this.site = care.site = new BriskSite(F, spot ? spot.cell : of[Math.floor(of.length / 2)], this.case.slot, slotOf, this.case.much, this.case.stubborn, this.rev);
    this.site.spot = spot;
    this.biopsyS = this.t;
    if (this._cues) this.cues = new BleedCues(F, this.site, this.airway.branches, B('slipS'));
    this.news.push('biopsy');
  }

  /**
   * One running tick. o: { care, lens, inside: the tip counts as in the segment, spo2, oxygen: some is being given }, and with the
   * cues on also { start: SpO2 at the start, fits: coughing fits that blood set off, pulse: the heart's beat (patient.js) }
   */
  update(dt, { care, lens, inside, spo2, oxygen, start = spo2, fits = 0, pulse = null }) {
    this.t += dt;
    if (!this.site) {
      this.inS = inside ? this.inS + dt : 0;
      if (this.inS >= B('biopsyS')) this._biopsies(care, lens);
      return;
    }
    if (spo2 < 90 && !oxygen) this.lowS += dt;
    const S = this.site;
    if (S.stopped !== !!this._was) this.news.push(S.stopped ? 'stopped' : 'again');
    this._was = S.stopped;
    if (this.cues) {
      S.pulse = pulse;
      this.cues.update(dt, { wedged: S.wedged >= B('wedged'), q: care.q, spo2, start, fits });
      for (const e of this.cues.take()) this.news.push(`cue-${e}`);
    }
    if (S.stopped) { this.nowS = 0; return; }
    if (S.wedged >= B('wedged') || care.plug >= BRISK.plugHolds.value) { // (a balloon that closes the way out holds it as the wedge does)
      if (this.firstS === null) this.firstS = S.t;
      this.heldS += dt; this.nowS += dt + this._off; this._off = 0;
      this.longestS = Math.max(this.longestS, this.nowS);
    } else if (this.nowS > 0 && (this._off += dt) > B('slipS')) {
      if (!this.cues || this.nowS < CUES.trialS.value) this.lost++; // (with the cues, easing it after a fair trial is a look, not a wedge let go too soon)
      this.nowS = this._off = 0;
    }
  }

  /** Where the run has got to, for the practice notes: 'go', 'stay', 'wedge', 'hold', 'clear'. inside: the tip is in the segment; plug: what a balloon closes (care.plug). */
  stage(inside, plug = 0) {
    if (!this.site) return inside ? 'stay' : 'go';
    if (this.site.stopped) return 'clear';
    return this.site.wedged >= B('wedged') || plug >= BRISK.plugHolds.value ? 'hold' : 'wedge';
  }

  /** For the results. count: care.count; O: the patient's oxygen in the summary; ends: what ended the run, or null. */
  summary(count, O, ends = null) {
    const S = this.site, the = this.case;
    if (!S) return { slot: the.slot, words: the.words, biopsyS: null, ends };
    const treats = S.doses.map((d) => ({ id: d.id, dose: d.dose, at: r1(d.at), reached: Math.round(100 * d.first) / 100, kept: d.first > 0 ? Math.round((100 * d.share) / d.first) / 100 : 0 }));
    return {
      slot: the.slot, words: the.words, biopsyS: r1(this.biopsyS), stubborn: S.stubborn, stopped: S.stopped, stoppedS: S.stoppedS === null ? null : r1(S.stoppedS), again: S.again, forS: r1(S.t),
      lostMl: r1(S.lost), suckedMl: r1(count.bloodMl), wedge: { firstS: this.firstS === null ? null : r1(this.firstS), heldS: r1(this.heldS), longestS: r1(this.longestS), lost: this.lost },
      treats, low: O.low, start: O.start, oxygenS: O.at, noOxygenS: r1(this.lowS), blocks: count.blocks, ends,
      ...(this.cues ? { cues: this.cues.summary() } : {}),
    };
  }
}

/** What helped and what did not, in sentences, from the summary b. Good things first. */
export function bleedRemarks(b) {
  const good = [], bad = [], W = b.wedge, n = (k, one, more) => `${k} ${k === 1 ? one : more}`;
  if (b.biopsyS === null) return [{ ok: false, text: `The scope never settled in ${b.slot}, so no biopsies were taken.` }];
  const say = (ok, text) => (ok ? good : bad).push({ ok, text });
  if (b.stubborn && !b.stopped) say(false, `It slowed but never settled. Some do not: the clot keeps washing off the raw vessel, and no length of wedging and no further dose will finish it. That is when the next step is tamponade, a balloon blocker in ${b.slot} with senior help${b.balloon ? (b.balloon.passes ? '.' : '. The balloon was not used.') : ', which this run did not have.'}`);
  if (W.firstS === null) say(false, 'The scope was never wedged in the bleeding segment, so nothing held the blood back.');
  else say(W.firstS <= B('promptS'), W.firstS <= 1 ? 'Already wedged when it began to bleed.' : `Wedged ${Math.round(W.firstS)} s after it began to bleed.`);
  if (W.firstS !== null) say(W.lost === 0, W.lost ? `The wedge was let go ${W.lost === 1 ? 'once' : `${W.lost} times`} before the bleeding had stopped. Each time the clot loosens and the blood runs on.` : `The wedge was held throughout (${clock(W.longestS)}).`);
  const missed = b.treats.filter((t) => t.reached < 0.3).length, drawn = b.treats.filter((t) => t.reached >= 0.3 && t.kept < 0.6).length, fine = b.treats.length - missed - drawn;
  if (fine) say(true, `${n(fine, 'treatment', 'treatments')} reached ${b.slot} and stayed there.`);
  if (missed) say(false, `${n(missed, 'treatment was', 'treatments were')} given where little or nothing could reach ${b.slot}.`);
  if (drawn) say(false, `${n(drawn, 'treatment was', 'treatments were')} sucked straight back up. Leave it for half a minute.`);
  if (b.again) say(false, `Suction on the fresh clot started the bleeding again${b.again > 1 ? ` (${b.again} times)` : ''}.`);
  const K = b.cues;
  if (K) {
    if (K.other) say(false, `Blood reached the other lung (${K.otherMl} mL at most). That is what does the harm, more than the blood lost.`);
    else if (K.outMl < CUES.otherMl.value) say(true, 'The blood stayed inside the bleeding lobe.');
    else say(false, `${K.outMl} mL of blood got out of the bleeding lobe, none of it as far as the other lung.`);
  }
  for (const r of doseRemarks(b.treats)) say(r.ok, r.text);
  for (const r of balloonRemarks(b)) say(r.ok, r.text);
  if (b.low < 90) say(b.noOxygenS <= 30, b.noOxygenS <= 30 ? 'Oxygen was on in time.' : `SpO₂ was under 90% for ${Math.round(b.noOxygenS)} s with no oxygen on.`);
  return [...good, ...bad];
}

/**
 * What the balloon did, in sentences, good first; none when the run had no balloon or it was not passed. b: summary.bleed. The
 * seconds it held it (tamponS) and the times it let go too soon (undone) come from the bleeding site.
 */
export function balloonRemarks(b) {
  const L = b.balloon, out = [];
  if (!L || !L.passes) return out;
  const say = (ok, text) => out.push({ ok, text }), times = (k) => (k === 1 ? 'once' : `${k} times`);
  if (L.sealedS > 0) say(true, `The balloon closed the way out of ${b.slot} for ${clock(L.sealedS)}.`);
  else if (!L.inflations) say(false, 'The balloon was passed but never inflated.');
  else if (L.maxMl < 0.2) say(false, `The balloon never held: ${L.maxMl.toFixed(1)} mL is too small for a segment this size, where about 0.2 to 0.3 mL seals it.`);
  else say(false, `The balloon never closed the way out of ${b.slot}: it sat in an airway that does not lead there, or was let down at once.`);
  if (L.tamponS >= BRISK.setsS.value) say(true, `It was kept up for ${clock(L.tamponS)} with the seal on, long enough for the clot to set.`);
  if (L.undone) say(false, `The balloon was let down before the clot had set (${times(L.undone)}), and the bleeding came back. In this drill it needs about 3 minutes up, then deflate it and look.`);
  if (L.overS > 0) say(false, `The balloon was overstretched for ${Math.round(L.overS)} s: it was bigger than the airway it sat in. About 0.2 to 0.3 mL is enough in a segment this size.`);
  if (L.blocked && L.blocked.length) say(false, `It also shut off ${L.blocked.join(', ')}, which were not bleeding. The nearer the bleeding segment it sits, the fewer healthy segments it blocks.`);
  if (L.dragged) say(false, `The scope was drawn back too far and took the balloon with it (${times(L.dragged)}).`);
  if (L.pushed) say(false, `The scope ran on into the balloon and pushed it out of place (${times(L.pushed)}).`);
  return out;
}

/**
 * What to do with the balloon now, for the practice notes: { code, points }, or null when there is nothing to say. b: the
 * balloon's readout (scope/balloon.js), in the channel; S: the bleeding site; slot: the segment that bleeds.
 */
function balloonNotes(b, S, slot) {
  const long = S.tamponS >= BRISK.setsS.value, up = b.ml > 0.02 || b.target > 0.02;
  if (!up) {
    if (S.stopped && long) return { code: 'd', points: ['It has stayed dry with the balloon down. Take the balloon out of the channel, clear the blood out of the other airways, then Esc and Finish.'] };
    if (!S.stopped && S.undone) return { code: 'r', points: ['The bleeding came back when the balloon was let down. Inflate it again and leave it up for longer.'] };
    if (!S.stopped) return { code: 'i', points: ['The balloon is in the channel. Inflate it: about 0.2 to 0.3 mL fills a segment 5 mm across. Less leaks past, and more overstretches it.'] };
    return null;
  }
  if (b.stretch >= 0.5) return { code: 'x', points: ['The balloon is overstretched. Let some out: about 0.2 to 0.3 mL is enough for a segment this size.'] };
  if (b.grip < 0.5) return { code: 's', points: ['The balloon is too small to hold here. Add volume, 0.1 mL at a time.'] };
  if (b.hold < 0.9) return { code: 'l', points: ['The balloon is leaking past. Add a little more volume.'] };
  if (!b.covers) return { code: 'n', points: [`The balloon is sealed in an airway that does not lead to ${slot}. Let it down, take it out, and pass it again while the scope is wedged in ${slot}.`] };
  if (!S.stopped) return { code: 'h', points: ['The balloon is holding. Give it a few seconds, with the scope where it is.'] };
  if (!long) return { code: 'u', points: ['The bleeding has stopped with the balloon up. In this drill, leave it up for about 3 minutes, then deflate it and look.', 'Keep the other lung clear and the oxygen on.'] };
  return { code: 'k', points: ['It has been up long enough. Deflate the balloon and look at the segment for fresh blood.', 'If it comes back, inflate the balloon again and leave it up for longer.'] };
}

/**
 * What the doses chosen say about the dosing, good first. Each is judged against what is published, not against what the sim
 * made of it: a dose can work here and still be one to think again about.
 */
export function doseRemarks(treats) {
  const out = [], of = (id) => treats.filter((t) => t.id === id), tot = (id) => of(id).reduce((n, t) => n + t.dose, 0);
  const say = (ok, text) => out.push({ ok, text });
  const cold = of('cold'), txa = of('txa'), adr = of('adr');
  if (cold.length) {
    const small = cold.filter((t) => t.dose < TREATMENTS.cold.works).length, all = tot('cold');
    if (small) say(false, `${small === cold.length ? (cold.length === 1 ? 'The cold saline dose was' : 'Every cold saline dose was') : `${small} of the ${cold.length} cold saline doses were`} under 5 mL. The guideline describes 5 to 10 mL at a time, repeated.`);
    else say(true, `Cold saline in doses of 5 to 10 mL, as the guideline describes (${all.toFixed(0)} mL in all).`);
    if (all > 50) say(false, `${all.toFixed(0)} mL of cold saline in all. There is no agreed ceiling, but large volumes slow the heart, and complete heart block is described.`);
  }
  const big = txa.filter((t) => t.dose > TREATMENTS.txa.works);
  if (txa.length) say(!big.length, big.length
    ? `Tranexamic acid was given at ${[...new Set(big.map((t) => t.dose))].join(' and ')} mg. The trial that supports it used 100 mg, up to 3 times, and nothing found shows more works better.`
    : 'Tranexamic acid at 100 mg, the dose of the randomised trial.');
  if (adr.length) {
    const all = tot('adr'), most = Math.max(...adr.map((t) => t.dose));
    say(all <= 600, `Adrenaline: ${adr.length === 1 ? `${most} mcg` : `${all} mcg in all, the largest dose ${most} mcg`}.${all > 600 ? ' That is over the 600 mcg the trial kept to.' : ''}`);
    if (most >= 200) say(false, '200 mcg is the most to give at once, and arrhythmia and coronary spasm are described at that dose. 100 mcg in 1 mL of 1:10,000 is the usual aliquot.');
    if (txa.length && adr[0].at < txa[0].at) say(false, 'Adrenaline was given before tranexamic acid. After cold saline, tranexamic acid comes first: it did as well in the trial, with fewer side effects.');
    if (!cold.length) say(false, 'Adrenaline was given with no cold saline first.');
  }
  return out;
}

/** What to do now, for the practice mode: { id, title, points }. inside: the tip is in the segment; balloon: the balloon's readout, or null when this run has none. */
export function bleedNotes(run, inside, care, balloon = null) {
  const { slot, words } = run.case, st = run.stage(inside, care.plug), S = run.site, given = S ? S.doses.length : 0, min = Math.floor(run.nowS / 60), most = TREATMENTS.adr.most;
  // held a good while, several doses in, and this one is not going to seal: say so rather than ask for more of the same
  const stuck = !!(S && S.stubborn && !S.stopped && given >= 3 && run.nowS >= B('stuckS'));
  const plan = `The biopsies are from ${slot}, the ${words}.`;
  const now = {
    go: ['Go to the segment and advance until the tip fits it, lumen in the middle of the view.', 'Put oxygen on before you start.', plan],
    stay: ['Hold still: the biopsies are being taken.', plan],
    wedge: [`Do not pull back to look. Go on into ${slot} until the tip fits it, and hold there.`, 'If you have lost the view: flush, short suction, and follow the blood back to where it comes from.', 'Put oxygen on if it is not.'],
    hold: [
      'Hold the wedge. Red-out is expected, and there is no need to see. Leave the suction off: the clot has to set.',
      given === 0 ? 'Open the Instill Solution menu, set the dose with \u2190 \u2192, and give cold saline, 5 to 10 mL. Let it lie there.' : given < 3 ? 'Repeat the cold saline. If it goes on, tranexamic acid 100 mg, then adrenaline 100 mcg.' : `Give each treatment time to work. Adrenaline: ${care.treated.adr} of ${most} doses given.`,
      ...(stuck ? [`It is not settling. Hold the wedge all the same, keep the other lung clear and the oxygen on, and get senior help: a bleed that does this needs tamponade, a balloon blocker in the segment. ${balloon ? `Open the balloon card and pass the balloon down the channel while the scope is wedged in ${slot}.` : 'This run was recorded without one.'}`] : []),
      ...(min ? [`Held for ${min} min so far.`] : []),
    ],
    clear: ['Draw back slowly and watch the segment for fresh blood.', `Leave the clot in ${slot} alone. Clear the blood out of the other airways, right and left, with short suction and small flushes.`, 'Then Esc and Finish for the results.'],
  }[st];
  const came = run.cues ? run.cues.fired() : [];
  // with the balloon in the channel its notes come first and stand for the stage's (the wedge is not what holds it now)
  const bn = balloon && balloon.state !== 'out' && S && ['wedge', 'hold', 'clear'].includes(st) ? balloonNotes(balloon, S, slot) : null;
  if (bn) now.splice(0, now.length, ...bn.points, ...(st === 'hold' && min ? [`Held for ${min} min so far.`] : []));
  return { id: `bleed-${st}-${st === 'hold' ? `${Math.min(given, 3)}-${min}${stuck ? '-stuck' : ''}` : ''}${bn ? `-b${bn.code}` : ''}${came.length ? `-${came.map((c) => c.kind[0]).join('')}` : ''}`, title: { go: `Biopsy: go to ${slot}`, stay: `Biopsy: ${slot}`, wedge: 'It is bleeding: wedge the scope', hold: 'Hold the wedge', clear: S && S.again ? 'The bleeding has stopped again' : 'The bleeding has stopped' }[st], points: [...came.map((c) => `At ${clock(c.at)}: ${CUE_WORDS[c.kind](c.by)}`), ...now] };
}
