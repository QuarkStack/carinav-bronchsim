// Segment-reach drill: one run from the first input to the finish. Pure (no DOM, no three.js), so the browser,
// the replay viewer and the Node tests drive it the same way: one quantised control frame per 120 Hz tick.
// Phases: ready (scope at the start, clock stopped) -> running (first non-zero input) -> paused <-> running
// -> finished (all 18 entered and back in the trachea, or the trainee finishes). Only running ticks are
// recorded, so a replay is exactly the frames the physics read.
// Modes (M3): 'practice' finishes by itself once all 18 are entered and the tip is back in the trachea;
// 'training' never does (that would give the result away): it notes the time silently (completeS) and runs on
// until the trainee chooses Finish. Both keep a thinned trace of the tip (path) for the results map.
// Drills (M3 part 2a): 'segment-reach' (enter all 18) or 'name-as-you-go' (name each opening on the way, scored on
// checklist steps 4 to 10, see naming.js; never finishes by itself). Answers are events with their tick: the
// replay's summary carries them, and a re-run or the viewer applies them at the same ticks (o.namings). So is what is chosen
// at the bedside with the scope right out (o.acts, rescue.js), where the scope's own controls do nothing.

import { ScopeRod } from '../scope/rod.js';
import { LensCare, seedNumber, STRENGTHS, doseMg } from '../scope/lens-care.js';
import { Patient, MOTION } from '../scope/patient.js';
import { Rescue } from '../scope/rescue.js';
import { oxygenTuning } from '../scope/oxygen.js';
import { SECRETIONS } from '../scope/secretions.js';
import { ReachScorer, structuredProgress, standardOrder } from './scoring.js';
import { ReplayRecorder, readReplay, replayFrames, quantFrame } from '../debug/replay.js';
import { Autopilot } from './autopilot.js';
import { SLOTS } from '../anatomy/tree.js';
import { dsin, dcos } from '../dmath.js';
import { BTN } from '../input/control-frame.js';
import { DRILLS, aimCandidates, aimSettings, nameOptions, scoreChecklist, namedLast, landmarkCandidates, scoreLandmarks, shortName } from './naming.js';
import { landmarksOf } from '../anatomy/landmarks.js';
import { drawCase } from './bal-cases.js';
import { BalSteps } from './bal.js';
import { drawBleed, bleedModeOf } from './bleed-case.js';
import { BleedRun } from './bleed.js';
import { BRISK, TREATS } from '../scope/brisk-bleed.js';
import { Balloon, BALLOON_ACT } from '../scope/balloon.js';

const TREAT_ACT = new RegExp(`^(${TREATS.join('|')})(?::(\\d+))?$`); // 'cold:10'; a bare 'cold' (0.32.0 and its replays) takes the dose of that version
import { UpperSteps } from './upper-steps.js';

export const SIM_VERSION = '0.38.3-m5';
/** Tip trace for the results map: one point every PATH_EVERY ticks (10 per second at 120 Hz). */
export const PATH_EVERY = 12;
export const MODES = ['practice', 'training'];
/** Target drill: how far past another segment's mouth the tip must go for a wrong turn (mm; 1 until 21/12/2026). */
export const WRONG_TURN_MM = 3;
const roundWrong = (w) => ({ slot: w.slot, mm: Math.round(w.mm * 10) / 10 });

/**
 * Lost-scope start (milestone 3 part 2b, second round): the run begins with the tip in one of these airways, a few
 * mm short of its far carina, so the trainee has to work out where the scope is (carinas look alike: agreed
 * 17/12/2026 as an optional start, not the default). Main, lobar and trunk airways with a carina of two or three
 * openings; the right lower lobe bronchus (about 4 mm long) is left out.
 */
export const LOST_STARTS = ['RMB', 'RUL', 'BI', 'RML', 'RLL-BT', 'LMB', 'LUL', 'LUL-UD', 'LING', 'LLL', 'LLL-BT'];
export const LOST_NAMES = {
  RMB: 'right main bronchus', RUL: 'right upper lobe bronchus', BI: 'bronchus intermedius', RML: 'middle lobe bronchus',
  'RLL-BT': 'right basal trunk', LMB: 'left main bronchus', LUL: 'left upper lobe bronchus', 'LUL-UD': 'left upper division',
  LING: 'lingular bronchus', LLL: 'left lower lobe bronchus', 'LLL-BT': 'left basal trunk',
};
/** How far short of the airway's end (its far carina) the lost start stops (mm), and the longest it may take (s). */
export const LOST_SHORT_MM = 5, LOST_MAX_S = 16;
/**
 * Starts a scope could not be placed in on the reference tree (checked 21/12/2026: the 6 mm therapeutic scope does
 * not make the turn into the left upper lobe in 16 s). The page skips these and re-draws if a placement fails.
 */
export const LOST_SKIP = { therapeutic: ['LUL', 'LUL-UD', 'LING'] };
const DEG = Math.PI / 180;
const v = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);

/** Scope preset with tuning overrides (rigid tip, bending section) applied; overridden values say so. */
export function presetWithOverrides(preset, overrides = {}) {
  const p = JSON.parse(JSON.stringify(preset));
  if (overrides.rigidTipMm != null) p.rigid_tip_mm = { value: Number(overrides.rigidTipMm), basis: 'tuning' };
  if (overrides.bendingMm != null) p.bending_section_mm = { value: Number(overrides.bendingMm), basis: 'tuning' };
  return p;
}

/**
 * Physics values for a scope preset: scopes.json's shared physics section with the preset's own physics (its
 * stiffness and weight, which scale with its diameter) on top. Debug-panel overrides go over this.
 */
export function presetPhysics(scopes, presetId) {
  const p = scopes.presets.find((x) => x.id === presetId);
  const own = {};
  if (p && p.physics) for (const [k, val] of Object.entries(p.physics)) if (k in scopes.physics) own[k] = v(val);
  return { ...scopes.physics, ...own };
}

export class ReachDrill {
  /**
   * @param o.airway, o.sdf     built anatomy (tree.js, sdf.js)
   * @param o.scopes, o.scoring parsed data/scopes.json and data/scoring.json
   * @param o.presetId          'standard' | 'therapeutic' | 'ultrathin'
   * @param o.overrides         { rigidTipMm, bendingMm, physics: { key: value }, fluid: { key: value }, motion: { breath, heart }, oxygen } from the debug
   *                            panel; physics values are merged over the preset's physics (presetPhysics)
   * @param o.fluidChanges   fluid numbers changed during a run, [[tick, { key: value }], ...] (replays); o.motionChanges and
   *                         o.oxygenChanges: the same for overrides.motion and overrides.oxygen
   * @param o.approach          'head' | 'front'
   * @param o.variants, o.seed, o.versions  recorded in the replay header
   * @param o.anatomyPreset  { preset, version, fingerprint } of a private airway file, recorded in the header
   * @param o.mode           'practice' (default) or 'training'; training never finishes by itself
   * @param o.autoFinish     overrides the mode (replays and tests pass false)
   * @param o.drill          'segment-reach' (default) or 'name-as-you-go'
   * @param o.sideFirst      'R' or 'L': the lung the trainee plans to do first (name-as-you-go)
   * @param o.namings        answers to apply at their ticks (replays of a name-as-you-go run)
   * @param o.acts           the same for what was chosen at the bedside; null: a run from before there was one (v0.18.0)
   * @param o.targets        the target drill's segments, in order (the page draws them; replays pass the header's)
   * @param o.balCase        the lavage drill's case: 'ild' (default), 'dah' or 'host' (bal-cases.js). It brings its own secretions
   * @param o.bleedMode      the bleeding drill: 'easy' (default), 'average', 'higher' or 'always': how many seeds never seal (bleed-case.js); 'usual' and 'stubborn', from 0.33.0, read as 'easy' and 'higher'
   * @param o.bleedRev       2 (with cues): a stubborn bleed keeps bleeding whatever is given and does not fade, the beat no longer changes the rate of the bleeding but is drawn as a jet from the place the biopsy was taken (brisk-bleed.js, bleed-spot.js); recorded in the header as bleedRev, so a run without it plays as in 0.36.0
   * @param o.cues           the bleeding drill watches for the severity cues, a stubborn site bleeds with the heartbeat and blood sets off coughing (bleed-cues.js); recorded in the header, so a run without it plays as it always did
   * @param o.balloon        the bleeding drill has the balloon blocker (balloon.js, acts 'balloon:pass', 'balloon:0.3', 'balloon:out'); recorded in the header, so a run without it plays as it did. true: 0.38.0 (the channel passes 30 % of the suction, fluid can still be instilled); 3 (0.38.2): as 2, and the balloon lies short of the wound, on the way to it (balloon.js _anchor); 2: the share of the suction follows the channel and the catheter, and nothing is instilled while the catheter is in the channel
   * @param o.lostStart      an airway id from LOST_STARTS: drive the scope there before the run (lost-scope start)
   * @param o.secretions     'none' (default), 'dilute', 'thin', 'thick' or 'mixed': what lies in the airways at the start (secretions.js)
   * @param o.coughs         'none' (default), 'usual' or 'brisk': how readily the patient coughs (patient.js)
   * @param o.moves          'none' (default), 'small' or 'usual': how much breathing and the heartbeat move the airways (heave.js)
   * @param o.lignocaine     its strength, %: 1 (default), 2 or 4 (lens-care.js)
   * @param o.spasm          true: a larynx that has not been numbed can lock shut (spasm.js); o.throat: 'awake' (default)
   *                         or 'relaxed': it falls back (throat.js). Both only with a mouth start
   * @param o.start          'trachea' (default) or 'mouth': start at the bite block (needs o.sdf.upper); checklist
   *                         steps 1 to 3 are then scored too (upper-steps.js). Not with lostStart.
   */
  constructor(o) {
    this.airway = o.airway; this.sdf = o.sdf;
    this.scopes = o.scopes; this.scoringCfg = o.scoring;
    this.presetId = o.presetId || 'standard';
    const base = o.scopes.presets.find((p) => p.id === this.presetId);
    if (!base) throw new Error(`unknown scope preset ${this.presetId}`);
    this.overrides = { ...(o.overrides || {}) };
    this.preset = presetWithOverrides(base, this.overrides);
    this.approach = o.approach || 'head';
    const H = o.scopes.handling;
    const P = { ...presetPhysics(o.scopes, this.presetId), ...(this.overrides.physics || {}) };
    if (this.overrides.physics) this.overrides.physics = { ...this.overrides.physics };
    if (this.overrides.fluid) this.overrides.fluid = { ...this.overrides.fluid };
    // how strongly breathing and the heartbeat move the airways: always written down, so that a replay keeps its own if the starting values change
    if (o.moves && o.moves !== 'none') this.overrides.motion = { ...MOTION, ...(this.overrides.motion || {}) }; else delete this.overrides.motion;
    // the fall in SpO2 with fluid in the lung, and when a run ends for it (oxygen.js): always written down, for the same reason
    this.overrides.oxygen = oxygenTuning(this.overrides.oxygen || {});
    this.start = o.start === 'mouth' && o.sdf.upper ? 'mouth' : 'trachea';
    this.drill = DRILLS.includes(o.drill) ? o.drill : 'segment-reach';
    const the = this.drill === 'lavage' ? drawCase(o.balCase, o.airway, seedNumber(o.seed)) : null;
    this.bal = the ? new BalSteps(the, o.airway) : null;
    this.bleedMode = this.drill === 'bleed' ? bleedModeOf(o.bleedMode) : 'easy';
    this.cues = this.drill === 'bleed' && !!o.cues;
    this.bleedRev = this.cues && o.bleedRev === 2 ? 2 : 1;
    this.balloonOn = this.drill === 'bleed' && !!o.balloon;
    this.balloonRev = this.balloonOn && o.balloon === 3 ? 3 : this.balloonOn && o.balloon === 2 ? 2 : 1;
    this.bleed = this.drill === 'bleed' ? new BleedRun(drawBleed(o.airway, seedNumber(o.seed), this.bleedMode), o.airway, this.cues, this.bleedRev) : null;
    this.secretions = !the && !this.bleed && SECRETIONS.includes(o.secretions) ? o.secretions : 'none';
    this.lignocaine = STRENGTHS.includes(o.lignocaine) ? o.lignocaine : STRENGTHS[0];
    // the patient first: it brings the cords, which the scope and the lens are measured against, back to rest
    const mouth = this.start === 'mouth';
    this.spasm = mouth && !!o.spasm;
    this.throat = mouth && o.throat === 'relaxed' ? 'relaxed' : 'awake';
    this.patient = new Patient({ sdf: o.sdf, seed: seedNumber(o.seed), coughs: o.coughs, breathes: mouth, moves: o.moves, motion: this.overrides.motion, oxygen: this.overrides.oxygen, spasm: this.spasm, relaxed: this.throat === 'relaxed', ill: the ? the.drop : 0, cues: this.cues });
    const rodOpts = { approach: this.approach };
    if (this.start === 'mouth') {
      const up = o.sdf.upper, st = up.data.start;
      Object.assign(rodOpts, { entry: up.entry(), fineToMm: st.fine_nodes_to_mm, insertionMax: st.insertion_max_mm, startInsertion: st.start_insertion_mm });
    }
    this.rod = new ScopeRod(o.airway, o.sdf, this.preset, H, P, rodOpts);
    this.upperSteps = this.start === 'mouth' ? new UpperSteps(o.sdf.upper, o.scoring, o.sdf) : null;
    this.scorer = new ReachScorer(o.airway, o.sdf, o.scoring, this.preset, { softRollDeg: v(H.handle_roll_soft_limit_deg) ?? 90 });
    this.advMax = v(H.advance_speed_max_mm_s) ?? 20;
    this.stepHz = P.step_hz ?? 120;
    this.dt = 1 / this.stepHz;
    this.mode = MODES.includes(o.mode) ? o.mode : 'practice';
    this.sideFirst = o.sideFirst === 'L' ? 'L' : 'R';
    this.autoFinish = o.autoFinish ?? (this.drill === 'target' || (this.mode !== 'training' && this.drill === 'segment-reach'));
    // target drill (milestone 3 part 2b): reach each segment in turn; a target counts when the tip has been 1 mm
    // past its mouth for 0.3 s (the same rule as entering), and any other segment the tip goes WRONG_TURN_MM past the
    // mouth of on the way is a wrong turn, kept with the deepest it went (1 mm flagged a brush past an opening,
    // feedback 21/12/2026)
    this.targets = null;
    if (this.drill === 'target') {
      const list = (Array.isArray(o.targets) ? o.targets : []).filter((s) => SLOTS.includes(s));
      this.targets = { list, i: 0, done: [], inside: {}, ex: {}, cur: { t0: 0, wrong: [], maxN: 0 }, doneS: null };
    }
    this.namings = [];
    this.landmarks = this.naming && this.start === 'mouth' ? landmarksOf(o.sdf) : []; // named on the way in from the mouth
    this.acts = [];
    this._scheduled = [...(o.namings || []), ...(o.acts || [])].sort((a, b) => a.tick - b.tick);
    this._fluidDue = Array.isArray(o.fluidChanges) ? o.fluidChanges.slice() : [];
    this._motionDue = Array.isArray(o.motionChanges) ? o.motionChanges.slice() : [];
    this._oxygenDue = Array.isArray(o.oxygenChanges) ? o.oxygenChanges.slice() : [];
    this.phase = 'ready';
    this._started = false;
    this.ticks = 0;
    this.completeS = null; // run time when all segments were first entered and the tip was back in the trachea
    this.path = [];        // tip positions, x y z flattened, every PATH_EVERY running ticks (rounded to 0.1 mm)
    this.header = {
      sim: SIM_VERSION, drill: this.drill, ...(this.drill === 'name-as-you-go' ? { sideFirst: this.sideFirst, ...(o.markers ? { markers: { ...o.markers } } : {}) } : {}),
      ...(this.targets ? { targets: this.targets.list.slice() } : {}), mode: this.mode, preset: this.presetId, overrides: this.overrides, approach: this.approach,
      variants: o.variants || [], seed: o.seed || '', stepHz: this.stepHz, advanceMaxMmS: this.advMax, versions: o.versions || {},
      // a private airway file: which one (fingerprint), never its contents
      ...(o.anatomyPreset ? { anatomyPreset: o.anatomyPreset } : {}),
      ...(the ? { balCase: the.id } : {}),
      ...(this.bleedMode !== 'easy' ? { bleedMode: this.bleedMode } : {}),
      ...(this.cues ? { cues: true } : {}),
      ...(this.bleedRev === 2 ? { bleedRev: 2 } : {}),
      ...(this.balloonOn ? { balloon: this.balloonRev >= 2 ? this.balloonRev : true } : {}),
      ...(this.start === 'mouth' ? { start: 'mouth' } : {}),
      ...(this.secretions !== 'none' ? { secretions: this.secretions } : {}),
      ...(this.patient.coughs !== 'none' ? { coughs: this.patient.coughs } : {}),
      ...(this.patient.moves !== 'none' ? { moves: this.patient.moves } : {}),
      ...(this.lignocaine !== STRENGTHS[0] ? { lignocaine: this.lignocaine } : {}),
      ...(this.spasm ? { spasm: true } : {}),
      ...(this.throat !== 'awake' ? { throat: this.throat } : {}),
    };
    this.lost = null;
    if (o.lostStart && this.start !== 'mouth' && this.airway.byId[o.lostStart]) {
      this._placeLost(o.lostStart);
      this.header.lostStart = o.lostStart;
    }
    this.rod.heave = this.patient.heave; // (once the scope has been placed: the patient's clock starts with the run)
    this.recorder = new ReplayRecorder(this.header);
    this.aimCfg = aimSettings(o.markers);
    this.summary = null;
    this.replay = null; // ArrayBuffer once finished
    this.lens = { pos: [0, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] };
    this.lensMm = 50;
    this.updateLens();
    // the channel and the lens: saline, suction and what they clear (lens-care.js; nothing here depends on it)
    this.care = new LensCare({
      sdf: o.sdf, presetId: this.presetId, tipR: v(this.preset.distal_od_mm) / 2, nearMm: (v(this.preset.depth_of_field_mm) || [3])[0],
      gap: this.lensMm, seed: o.seed, cold: this.start === 'mouth', tuning: this.overrides.fluid, secretions: this.secretions, lung: the ? the.lung : null,
    });
    if (this.bleed && !(this.overrides.fluid && this.overrides.fluid.clotS)) this.care.fluid.set.clotS = BRISK.clotS.value;
    this.rescue = new Rescue(this.patient, this.care, o.acts === null);
    this.balloon = null; this.balloonWhy = ''; // the reason code of the last refused balloon act (balloon.js: whyNot)
    if (this.balloonOn) {
      const cells = this.care.fluid.grid.cells;
      this.balloon = new Balloon(this.care, (i) => { const b = o.airway.branches[cells[i].branch]; return (b && b.slot) || null; }, v(this.preset.channel_mm), this.balloonRev);
    }
  }

  /** The balloon catheter lies in the working channel of a run of revision 2: nothing can go down the channel (saline, drugs, lignocaine) until it is out. */
  get channelFull() { return this.balloonRev >= 2 && !!this.balloon && this.balloon.state !== 'out'; }

  /**
   * Lost-scope start: the autopilot drives the scope to `id`, stopping LOST_SHORT_MM before its end, then it holds
   * still for half a second. None of it is recorded or scored (the run starts at the trainee's first move), and a
   * replay re-runs it from header.lostStart, so it lands in the same place. this.lost keeps where the tip ended and
   * the roll and lever the page must hand over to the trainee's controls.
   */
  _placeLost(id) {
    const { airway, sdf, rod } = this;
    const b = airway.byId[id];
    // steer for the child straight ahead, navigating only (no final flex into a mouth), and stop in `id`
    const kids = (b.children || []).map((c) => airway.byId[c]).filter(Boolean);
    const dotDir = (k) => k.dir[0] * b.dir[0] + k.dir[1] * b.dir[1] + k.dir[2] * b.dir[2];
    const ahead = kids.reduce((best, k) => (!best || dotDir(k) > dotDir(best) ? k : best), null);
    const pilot = new Autopilot(airway, ahead ? ahead.id : id, { commitAtMm: 0 });
    const endS = pilot.total - (ahead ? ahead.length : 0);
    pilot.stopAtMm = Math.max(endS - b.length + 1, endS - LOST_SHORT_MM);
    let q = quantFrame({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 }), n = 0;
    const max = LOST_MAX_S * this.stepHz;
    const there = () => { const tip = rod.tipPos(), loc = sdf.locate(tip); return !!(loc && loc.branch.id === id && pilot.project(tip) >= pilot.stopAtMm - 0.5); };
    const step = (f) => { q = quantFrame(f); rod.step({ advance: q.advance * this.advMax, roll: q.roll, lever: q.lever }); };
    for (; n < max * 0.6 && !there(); n++) step(pilot.frame(rod, sdf.locate(rod.tipPos())));
    // a turn the scope will not make without flexing into the mouth (the therapeutic scope into the left upper lobe):
    // carry on with the usual autopilot, which commits to the mouth
    if (!there()) {
      const p2 = new Autopilot(airway, ahead ? ahead.id : id);
      p2.stopAtMm = pilot.stopAtMm;
      for (; n < max && !there(); n++) step(p2.frame(rod, sdf.locate(rod.tipPos())));
    }
    const inX = () => { const loc = sdf.locate(rod.tipPos()); return !!(loc && loc.branch.id === id); };
    // the hand eases the lever back to neutral over half a second, except in a side branch (the tip would spring
    // back into the parent), backs off a little while the tip still presses on a wall, then holds still
    const parent = airway.byId[b.parent];
    const side = parent && (b.dir[0] * parent.dir[0] + b.dir[1] * parent.dir[1] + b.dir[2] * parent.dir[2]) < dcos(35 * DEG);
    const easeN = Math.round(this.stepHz / 2), lev0 = q.lever;
    if (!side) for (let k = 1; k <= easeN; k++) step({ advance: 0, roll: q.roll, lever: lev0 * (1 - k / easeN), suction: 0, buttons: 0 });
    else {
      // in a side branch: let the lever off slowly while the tip presses on the wall, never so far that it leaves
      for (let k = 0; k < 2 * this.stepHz && rod.tipForce > 0.3 && Math.abs(q.lever) > 0.05; k++) {
        const was = q.lever;
        step({ advance: 0, roll: q.roll, lever: was - Math.sign(was) * 0.004, suction: 0, buttons: 0 });
        if (!inX()) { step({ advance: 0, roll: q.roll, lever: was + Math.sign(was) * 0.08, suction: 0, buttons: 0 }); break; }
      }
    }
    for (let k = 0; k < Math.round(this.stepHz / 4); k++) step({ advance: 0, roll: q.roll, lever: q.lever, suction: 0, buttons: 0 });
    this.updateLens();
    const loc = sdf.locate(rod.tipPos());
    this.lost = { branch: id, at: loc ? loc.branch.id : null, roll: q.roll, lever: q.lever, ticks: n, placed: !!(loc && loc.branch.id === id) };
  }

  static hasInput(f) {
    return f.advance !== 0 || f.lever !== 0 || f.roll !== 0 || f.suction > 0 || (f.buttons & (BTN.flush | BTN.spray)) !== 0;
  }

  get running() { return this.phase === 'running'; }

  get naming() { return this.drill === 'name-as-you-go'; }

  /** The target drill's current segment, or null (another drill, or every target reached). */
  get target() { const T = this.targets; return T && T.i < T.list.length ? T.list[T.i] : null; }

  /** One running tick of the target drill: rising edges of "inside" for every slot. */
  _targetTick() {
    const T = this.targets, sc = this.scorer;
    if (!T || T.i >= T.list.length) return;
    const t = sc.t - sc.startT;
    const f = this.rod.tipFrontal ?? 0;
    if (f > T.cur.maxN) T.cur.maxN = f;
    for (const s of SLOTS) {
      const st = sc.slots[s];
      const inside = !!(st && st.inside), depth = (st && st.depth) || 0;
      if (s === T.list[T.i]) {
        if (inside && !T.inside[s]) {
          T.done.push({ slot: s, s: Math.round((t - T.cur.t0) * 100) / 100, at: Math.round(t * 100) / 100, wrong: T.cur.wrong.map(roundWrong), maxN: Math.round(T.cur.maxN * 1000) / 1000 });
          T.i++;
          T.cur = { t0: t, wrong: [], maxN: 0 };
          if (T.i === T.list.length) T.doneS = Math.round(t * 100) / 100;
          // backing out of the target just reached (or any bronchus the tip is in now) is not a wrong turn
          // for the next one: those slots are exempt until the tip leaves them
          for (const o of SLOTS) {
            const d = (sc.slots[o] && sc.slots[o].depth) || 0;
            if (d > 0 && !T.ex[o]) T.ex[o] = { slot: o, mm: d, exempt: true };
          }
        }
      } else if (depth > 0) {
        // a wrong turn once the tip is WRONG_TURN_MM past the mouth; it keeps the deepest point until the tip leaves
        const ex = T.ex[s];
        if (ex) ex.mm = Math.max(ex.mm, depth);
        else if (depth >= WRONG_TURN_MM) { T.ex[s] = { slot: s, mm: depth }; T.cur.wrong.push(T.ex[s]); }
      } else delete T.ex[s];
      T.inside[s] = inside;
      if (T.i >= T.list.length) break;
    }
  }

  _begin() {
    this.phase = 'running';
    this._started = true;
    this.scorer.start(this.scorer.t);
  }

  /** The opening the view is aimed at now ({ branch, angleDeg, distMm }), or null: the first of aimCandidates. */
  aim() { return this.aimCandidates()[0] || null; }

  /** Everything the view is aimed at, most centred first, what was already named on this run last: openings and, on the way in from the mouth, landmarks. */
  aimCandidates() {
    let list = aimCandidates(this.airway, this.sdf, this.lens, this.aimCfg);
    if (this.landmarks.length) {
      list = list.concat(landmarkCandidates(this.landmarks, this.sdf, this.lens, this.aimCfg)).sort((a, b) => a.angleDeg - b.angleDeg || a.distMm - b.distMm);
      if (this.aimCfg.maxMarks > 0) list = list.slice(0, Math.round(this.aimCfg.maxMarks));
    }
    return namedLast(list, this.namedSet());
  }

  /** An upper airway landmark by its id, or undefined. */
  landmark(id) { return this.landmarks.find((m) => m.id === id); }

  /** What an opening or a landmark is called. */
  nameOf(id) { const m = this.landmark(id); return m ? m.name : shortName(this.airway.byId[id]); }

  /** The openings named so far on this run (branch ids). */
  namedSet() { return new Set(this.namings.map((e) => e.branch)); }

  /** New marker settings mid-run (debug sliders): the aim follows them and the replay records the latest. */
  setMarkerSettings(m) {
    this.aimCfg = aimSettings(m);
    if (this.naming && m) this.recorder.header.markers = { ...m };
  }

  /** The choices for naming an opening (the openings at the same carina) or a landmark (those it lies with). */
  nameOptions(id) {
    const m = this.landmark(id);
    return m ? this.landmarks.filter((x) => x.group === m.group).map((x) => ({ id: x.id, label: x.name })) : nameOptions(this.airway, id);
  }

  /**
   * Name an opening (name-as-you-go): branch is the opening that was aimed at, chosen the answer. Starts the run if
   * it had not begun (the answer is the first act). Returns { correct, event }, or null when the run cannot take it.
   */
  name(branch, chosen) {
    if (!this.naming || !(this.phase === 'running' || this.phase === 'ready') || !(this.airway.byId[branch] || this.landmark(branch))) return null;
    if (this.phase === 'ready') this._begin();
    const sc = this.scorer;
    const e = { tick: this.ticks, t: Math.round((sc.t - sc.startT) * 1000) / 1000, branch, chosen, rollDeg: Math.round(this.rod.roll / DEG * 10) / 10 };
    this.namings.push(e);
    return { correct: chosen === branch, event: e };
  }

  /**
   * Do one of ACTS (rescue.js) for the patient, or a step of a lavage: 'flush:2' pushes a flush of so many mL (0.32.3; before
   * it, and in a replay of an older run, a held control did that through the frames), 'saline:20' (30, 60) pushes an aliquot,
   * 'saline:0' stops it, 'pot' seals the specimen pot (lavage.js); or one of TREATS with its dose, 'cold:10', for a segment
   * that bleeds (brisk-bleed.js). Returns whether it could be done now.
   */
  act(id) {
    const saline = /^saline:(\d+)$/.exec(id), flush = /^flush:(\d+)$/.exec(id), treat = TREAT_ACT.exec(id), bal = BALLOON_ACT.exec(id);
    if (this.phase === 'ready' && (id === 'prongs' || saline || flush)) this._begin(); // oxygen may well go on before the scope moves: the run starts with it
    if (this.phase !== 'running') return false;
    const did = treat ? !this.rescue.out && !this.channelFull && this.care.treat(treat[1], treat[2] === undefined ? undefined : Number(treat[2]))
      : flush ? !this.rescue.out && !this.channelFull && this.care.flush(Number(flush[1]))
      : saline ? !this.rescue.out && !(this.channelFull && Number(saline[1]) > 0) && this.care.instil(Number(saline[1]))
      : id === 'pot' ? !this.rescue.out && this.care.trap.seal()
      : bal ? !this.rescue.out && !!this.balloon && !(this.balloonWhy = this.balloon.act(bal[1], this.lens))
      : this.rescue.act(id);
    if (!did) return false;
    this.acts.push({ tick: this.ticks, act: id });
    return true;
  }

  _applyScheduled() {
    while (this._scheduled.length && this._scheduled[0].tick <= this.ticks) {
      const e = this._scheduled.shift();
      if (this.phase === 'ready') this._begin();
      if (e.act) this.act(e.act); else this.namings.push({ ...e });
    }
  }

  /** One tick. Returns the frame as recorded (quantised), or null when the physics did not run. */
  tick(frame) {
    if (this.phase === 'finished' || this.phase === 'paused') return null;
    if (this.phase === 'ready' && this._scheduled.length && this._scheduled[0].tick === 0) this._applyScheduled();
    if (this.phase === 'ready') {
      if (!ReachDrill.hasInput(frame) && !(this.jawMatters && frame.buttons & BTN.jaw)) return null;
      this._begin();
    }
    while (this._fluidDue.length && this._fluidDue[0][0] <= this.ticks) this.tuneFluid(this._fluidDue.shift()[1]);
    while (this._motionDue.length && this._motionDue[0][0] <= this.ticks) this.tuneMotion(this._motionDue.shift()[1]);
    while (this._oxygenDue.length && this._oxygenDue[0][0] <= this.ticks) this.tuneOxygen(this._oxygenDue.shift()[1]);
    if (this.rescue.out) frame = { ...frame, advance: 0, suction: 0, buttons: frame.buttons & BTN.jaw }; // the scope is in the hand, not in the patient
    const q = this.recorder.push(frame);
    this.patient.update(this.dt, this, this.jawMatters && (q.buttons & BTN.jaw) !== 0);
    this.rod.step({ advance: q.advance * this.advMax, roll: q.roll, lever: q.lever });
    this.ticks++;
    this.updateLens();
    if (this.upperSteps) { this.upperSteps.update(this.dt, this.rod); this.scorer.upperRegion = this.upperSteps.region; }
    this.scorer.update(this.dt, this.rod, this.lens, this.lensMm);
    if (this.upperSteps) this.scorer.live.region = this.upperSteps.region;
    if (this.balloon) this.balloon.update(this.dt, this.lens);
    this.care.update(this.dt, {
      suction: q.suction, flush: (q.buttons & BTN.flush) !== 0 && !this.channelFull, spray: (q.buttons & BTN.spray) !== 0 && !this.channelFull,
      lens: this.lens, gap: this.lensMm, wet: this.upperSteps && this.upperSteps.region ? 1 : 0.3, out: this.rescue.out,
    });
    this.rescue.update(this.dt, this.rod.insertion, q.advance < 0);
    if (this.bal) this.bal.update(this.dt, { care: this.care, tip: this.scorer.live.branch, lensMm: this.lensMm, spo2: this.patient.oxygen.spo2, oxygen: this.rescue.prongs > 0 || this.rescue.mask });
    if (this.bleed) {
      this.bleed.update(this.dt, {
        care: this.care, lens: this.lens, inside: this.scorer.slots[this.bleed.case.slot].inside, spo2: this.patient.oxygen.spo2, oxygen: this.rescue.prongs > 0 || this.rescue.mask,
        ...(this.cues ? { start: this.patient.oxygen.start, fits: this.patient.count.by.blood, pulse: this.patient.pulse } : {}),
      });
    }
    if (this._scheduled.length) this._applyScheduled();
    if (this.targets) this._targetTick();
    if ((this.ticks - 1) % PATH_EVERY === 0) this._trace();
    if (this.completeS === null && this.allEntered() && this.inTrachea()) {
      const sc = this.scorer;
      this.completeS = sc.t - sc.startT;
      if (this.autoFinish && this.drill === 'segment-reach') this.finish();
    }
    if (this.targets && this.targets.doneS !== null && this.autoFinish) this.finish();
    return q;
  }

  /**
   * Lens pose: half the tip radius ahead of the tip node, looking along the tip axis, up = the lever's up.
   * lensMm (free distance ahead) drives red-out: the centre ray, or the mean of four rays 12 degrees off axis
   * when that is shorter (a wall filling most of the view).
   */
  updateLens() {
    const rod = this.rod, fr = rod.tipFrame(), tp = rod.tipPos();
    const off = 0.25 * rod.odTip;
    const pos = [tp[0] + fr.d3[0] * off, tp[1] + fr.d3[1] * off, tp[2] + fr.d3[2] * off];
    this.lens = { pos, fwd: fr.d3, up: fr.d2 };
    const c = this.sdf.raycast(pos, fr.d3, 60);
    const s = dsin(12 * DEG), k = dcos(12 * DEG);
    let sum = 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const d = [
        fr.d3[0] * k + (fr.d1[0] * a + fr.d2[0] * b) * s,
        fr.d3[1] * k + (fr.d1[1] * a + fr.d2[1] * b) * s,
        fr.d3[2] * k + (fr.d1[2] * a + fr.d2[2] * b) * s,
      ];
      sum += this.sdf.raycast(pos, d, 60);
    }
    this.lensMm = Math.min(c, sum / 4);
    if (this.landmarks.length) landmarksOf(this.sdf); // (those on the cords go with them)
  }

  _trace() {
    const t = this.rod.tipPos();
    for (let i = 0; i < 3; i++) this.path.push(Math.round(t[i] * 10) / 10);
  }

  allEntered() { return this.scorer.available.every((s) => this.scorer.slots[s].entered); }

  inTrachea() {
    const loc = this.sdf.locate(this.rod.tipPos());
    return !!(loc && loc.branch.level === 'trachea' && loc.t < 0.9);
  }

  /**
   * Change physics values now (debug panel). Recorded in the header's overrides; a run changed after it started
   * is marked tunedMidRun, because its replay starts with the final values and will not match exactly.
   */
  tune(physics) {
    this.overrides.physics = { ...(this.overrides.physics || {}), ...physics };
    this.rod.setTuning(physics);
    if (this.started) this.recorder.header.tunedMidRun = true;
  }

  /**
   * Change fluid numbers now (debug panel). They never touch the scope's path. The header keeps what the run began
   * with and each change with its tick, so a replay changes them at the same moments.
   */
  tuneFluid(o) {
    this.care.tune(o, this.lens);
    if (this.started || o.put) (this.recorder.header.fluidChanges ||= []).push([this.ticks, { ...o }]);
    else this.overrides.fluid = { ...(this.overrides.fluid || {}), ...o };
  }

  /** Change how strongly breathing or the heartbeat moves the airways now (debug panel): { breath } or { heart }. Kept for the replay like the fluid's. */
  tuneMotion(o) {
    if (!this.patient.heave) return; // they lie still in this run
    Object.assign(this.patient.motion, o);
    if (this.started) (this.recorder.header.motionChanges ||= []).push([this.ticks, { ...o }]);
    else { Object.assign(this.overrides.motion, o); Object.assign(this.patient._motion, o); }
  }

  /**
   * Change the fall in SpO2 with fluid, or whether 70% ends the run, now (the debug panel's SpO2 window): any of OXYGEN_TUNING.
   * Kept for the replay like the fluid's.
   */
  tuneOxygen(o) {
    this.patient.oxygen.tune(o);
    if (this.started) (this.recorder.header.oxygenChanges ||= []).push([this.ticks, { ...o }]);
    else this.overrides.oxygen = oxygenTuning({ ...this.overrides.oxygen, ...o });
  }

  /** Whether a jaw thrust does anything in this run. */
  get jawMatters() { return this.spasm || this.throat === 'relaxed'; }

  /** Whether the run has begun (the first input moved the scope). */
  get started() { return !!this._started; }

  /** Pause, also before the first move (the menu then opens on a run that has not begun; resume goes back to ready). */
  pause() { if (this.phase === 'running' || this.phase === 'ready') { this._resumeTo = this.phase; this.phase = 'paused'; } }
  resume() { if (this.phase === 'paused') this.phase = this._resumeTo || 'running'; }

  /**
   * End the run. extra: fields the page adds to the summary (the training aids it showed, aidUse), kept in the
   * replay's header with the rest of the summary.
   */
  finish(extra = {}) {
    if (this.phase === 'finished') return this.summary;
    const ran = this.started;
    this.phase = 'finished';
    this.scorer.finish(this.scorer.t);
    if (ran && this.ticks % PATH_EVERY !== 1) this._trace(); // the last position too
    this.summary = { ...this.scorer.summary(), drill: this.drill, mode: this.mode, completeS: this.completeS, ticks: this.ticks, started: ran, lensCare: this.care.summary(), patient: this._patient(), acts: this.acts, ...extra };
    if (this.naming) {
      this.summary.sideFirst = this.sideFirst;
      this.summary.namings = this.namings.map((e) => ({ ...e }));
      this.summary.checklist = scoreChecklist(this.airway, this.namings.filter((e) => this.airway.byId[e.branch]), this.scorer.visited, this.sideFirst);
      if (this.landmarks.length) this.summary.landmarks = scoreLandmarks(this.landmarks, this.namings);
    }
    if (this.bal) {
      const O = this.summary.patient.oxygen;
      this.summary.bal = this.bal.summary(this.summary.lensCare.lavage || null, { start: O.start, low: O.low, ends: O.ends || (this.summary.patient.spasm || {}).ends || null, oxygenS: O.at });
    }
    if (this.bleed) {
      const O = this.summary.patient.oxygen;
      this.summary.bleed = this.bleed.summary(this.care.count, O, O.ends || (this.summary.patient.spasm || {}).ends || null);
      if (this.balloon && this.summary.bleed.biopsyS !== null) { const S = this.care.site; this.summary.bleed.balloon = { ...this.balloon.summary(), tamponS: Math.round(S.tamponS * 10) / 10, undone: S.undone }; }
    }
    if (this.lost) this.summary.lostStart = { ...this.lost };
    if (this.upperSteps) {
      this.summary.start = 'mouth';
      this.summary.upper = this.upperSteps.summary();
      const c = this.summary.checklist;
      if (c) {
        // from the mouth, the checklist has all ten steps
        c.steps = [...this.summary.upper.steps, ...c.steps];
        const avail = c.steps.filter((st) => st.available);
        c.stepsAvailable = avail.length; c.stepsPassed = avail.filter((st) => st.pass).length;
        c.passed = avail.length > 0 && avail.every((st) => st.pass);
        c.fromMouth = true;
      }
    }
    if (this.targets) {
      const T = this.targets;
      this.summary.targets = { list: T.list.slice(), reached: T.done.map((x) => ({ ...x, wrong: x.wrong.map(roundWrong) })), allReached: T.list.length > 0 && T.done.length === T.list.length, doneS: T.doneS, wrongTurnMm: WRONG_TURN_MM };
    } else this.summary.standardOrder = standardOrder(this.summary.order || [], this.naming ? this.sideFirst : null);
    this.replay = this.recorder.toBuffer({ summary: this.summary, finishedAtTick: this.ticks });
    return this.summary;
  }

  /** How the patient took it, for the results: coughs, the lignocaine given, spasms and the jaw thrust. */
  _patient() {
    const { count, coughs, spasm } = this.patient, { doses } = this.care.count, r1 = (x) => Math.round(x * 10) / 10;
    const O = this.patient.oxygen;
    return { reflex: coughs, coughs: count.coughs, bouts: count.bouts, by: { ...count.by }, doses, strength: this.lignocaine, lignocaineMg: doses * doseMg(this.lignocaine),
      oxygen: { start: O.start, low: O.low, end: O.spo2, lpm: this.rescue.prongs, most: this.rescue.mostLpm, at: this.rescue.prongsS, ...(!spasm && this.rescue.ends ? { ends: this.rescue.ends } : {}) },
      ...(spasm ? { spasm: { times: spasm.count.times, s: r1(spasm.count.s), by: { ...spasm.count.by }, shut: spasm.shut, ...this.rescue.summary() } } : {}),
      ...(this.throat !== 'awake' ? { throat: this.throat } : {}),
      ...(this.jawMatters ? { jaw: { times: count.jaw, s: r1(count.jawS) } } : {}) };
  }

  /** Values the HUD shows each frame. */
  readout() {
    const rod = this.rod, sc = this.scorer;
    return {
      phase: this.phase,
      t: sc.started ? sc.t - sc.startT : 0,
      insertion: rod.insertion,
      roll: rod.roll,
      leverAngle: rod.leverAngle,
      upMax: rod.upMax, downMax: rod.downMax,
      tipForce: rod.tipForce, tipFrontal: rod.tipFrontal, axialForce: rod.axialForce, slipping: rod.slipping,
      lensMm: this.lensMm,
      live: sc.live,
      entered: SLOTS.filter((s) => sc.slots[s].entered).length,
      available: sc.available.length,
      progress: structuredProgress(sc.order, sc.available),
      contacts: sc.contact.count, excess: sc.excess.count, redOutS: sc.redOutTime,
      lens: this.care.state(), instilledMl: this.care.count.salineMl + this.care.count.lignocaineMl, suckedMl: this.care.count.suckedMl, suctionS: this.care.count.suctionS, suction: this.care.q, trap: this.care.trap.on ? this.care.trap : null, blocked: this.care.blocked, doses: this.care.count.doses, lignocaineMg: this.care.count.doses * doseMg(this.lignocaine), lignocaine: this.lignocaine, coughs: this.patient.count.coughs,
      spo2: this.patient.oxygen.spo2, prongs: this.rescue.prongs, oxygenWanted: this.patient.oxygen.wants && this.rescue.prongs < 6, out: this.rescue.out,
      jaw: this.patient.jaw, spasm: this.rescue.lately, fallen: this.throat === 'relaxed' && !this.patient.jaw,
      balloon: this.balloon ? this.balloon.readout() : null,
    };
  }
}

/** The options that make a run again from its replay's header. */
export const optionsOf = (h) => ({
  presetId: h.preset, overrides: h.overrides || {}, approach: h.approach, variants: h.variants || [], seed: h.seed, versions: h.versions, mode: h.mode,
  autoFinish: false, drill: h.drill, sideFirst: h.sideFirst, namings: h.summary && h.summary.namings, acts: h.summary && (h.summary.acts || null), targets: h.targets, balCase: h.balCase, bleedMode: h.bleedMode, cues: h.cues, bleedRev: h.bleedRev, balloon: h.balloon, lostStart: h.lostStart,
  start: h.start, secretions: h.secretions, fluidChanges: h.fluidChanges, motionChanges: h.motionChanges, oxygenChanges: h.oxygenChanges, coughs: h.coughs, moves: h.moves, lignocaine: h.lignocaine, spasm: h.spasm, throat: h.throat,
});

/**
 * Re-run a replay headlessly. ctx: { buildAirway(variants) -> { airway, sdf }, scopes, scoring }.
 * Returns the drill after the last frame, with its summary.
 */
export function rerunReplay(buf, ctx) {
  const rp = readReplay(buf);
  const h = rp.header;
  const { airway, sdf } = ctx.buildAirway(h.variants || [], { upper: h.start === 'mouth' });
  const drill = new ReachDrill({ airway, sdf, scopes: ctx.scopes, scoring: ctx.scoring, ...optionsOf(h) });
  for (const f of replayFrames(rp)) drill.tick(f);
  drill.finish();
  return { drill, header: h };
}

/** Steps through a parsed replay one frame at a time (for the viewer). */
export class ReplaySource {
  constructor(replay) { this.replay = replay; this.it = replayFrames(replay); this.done = false; this.count = 0; }
  next() {
    const r = this.it.next();
    if (r.done) { this.done = true; return null; }
    this.count++;
    return r.value;
  }
}
