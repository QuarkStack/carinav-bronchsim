// The start screen: what it offers and explains, and the trainee's choices read back from it. main.js starts the run.

import { SLOTS } from '../anatomy/tree.js';
import { SECRETIONS } from '../scope/secretions.js';
import { COUGHS, MOVES } from '../scope/patient.js';
import { STRENGTHS } from '../scope/lens-care.js';
import { DualSenseHID } from '../input/dualsense-hid.js';
import { loadRunSummaries } from '../debug/replay.js';
import { fmtTime } from '../render/hud.js';
import { BAL_IDS, BAL_CASES } from '../drills/bal-cases.js';
import { caseIntro } from './bal-results.js';
import { bleedIntro } from './bleed-results.js';
import { bleedModeOf } from '../drills/bleed-case.js';
import { $, el } from './dom.js';

/**
 * Fill in the start screen from the app's choices. o: { describeAnatomy, describePrivate, connectButton, watch(run) }:
 * the airway in words, the state of the DualSense button, and what Watch does with a kept run.
 */
export function buildStart(app, o) {
  const sel = $('start-scope');
  sel.textContent = '';
  for (const p of app.data.scopes.presets) {
    const opt = el('option', null, `${p.name} (${p.distal_od_mm.value ?? p.distal_od_mm} mm tip)`);
    opt.value = p.id;
    sel.append(opt);
  }
  sel.value = app.presetId;
  $('start-approach').value = app.approach;
  const modeSel = $('start-mode'), drillSel = $('start-drill'), sideSel = $('start-side'), tgtSel = $('start-targets'), caseSel = $('start-case'), bleedSel = $('start-bleed');
  modeSel.value = app.runMode;
  bleedSel.value = app.bleedMode;
  drillSel.value = app.drillType;
  sideSel.value = app.sideFirst;
  if (tgtSel.options.length === 4) for (const s of SLOTS) tgtSel.append(new Option(`${s} only`, s));
  tgtSel.value = app.targetChoice;
  if (!caseSel.options.length) for (const id of BAL_IDS) caseSel.append(new Option(BAL_CASES[id].name, id));
  caseSel.value = app.balCase || BAL_IDS[0];
  const mouthOpt = $('start-where').querySelector('option[value="mouth"]');
  if (mouthOpt) mouthOpt.disabled = !app.data.upper;
  const whereSel = $('start-where');
  whereSel.value = app.startWhere || 'trachea';
  // the larynx and the throat are only there on the way in from the mouth
  whereSel.onchange = () => { for (const k of ['spasm', 'throat']) $(`start-${k}-row`).hidden = whereSel.value !== 'mouth'; };
  whereSel.onchange();
  $('start-secretions').value = app.secretions || 'none';
  $('start-coughs').value = app.coughs || 'usual';
  $('start-moves').value = app.moves || 'usual';
  $('start-lignocaine').value = String(app.lignocaine || STRENGTHS[0]);
  $('start-spasm').value = app.spasm ? 'on' : 'off';
  $('start-throat').value = app.throat || 'awake';
  const fromNote = $('start-from');
  if (fromNote && app.from === 'bubblesheet' && SLOTS.includes(app.targetChoice) && !app.fromShown) {
    fromNote.hidden = false;
    fromNote.textContent = `From your Bubblesheet route question: reach ${app.targetChoice}. The result is kept in this browser and shows in the Bubblesheet CT segment tiles.`;
    app.fromShown = true;
  } else if (fromNote) fromNote.hidden = true;
  if (!tgtSel.value) tgtSel.value = 'random3';
  const modeNote = () => {
    const naming = drillSel.value === 'name-as-you-go', target = drillSel.value === 'target', lavage = drillSel.value === 'lavage', bleed = drillSel.value === 'bleed', own = lavage || bleed;
    $('start-side-row').hidden = !naming;
    $('start-targets-row').hidden = !target;
    $('start-case-row').hidden = !lavage;
    $('start-bleed-row').hidden = !bleed;
    $('start-bleed-note').hidden = !bleed || bleedModeOf(bleedSel.value) === 'easy';
    $('start-secretions-row').hidden = own; // (the case brings its own)
    whereSel.querySelector('option[value="lost"]').disabled = own;
    if (own && whereSel.value === 'lost') whereSel.value = 'trachea';
    if (bleed) {
      $('start-intro').textContent = bleedIntro();
      $('start-mode-note').textContent = modeSel.value === 'training'
        ? 'Training: you know where the biopsies are planned, and every aid starts hidden. Press Esc, then Finish, when you are done.'
        : 'Practice: every aid on, with the next step in the notes beside the view. Press Esc, then Finish, when you are done.';
      return;
    }
    if (lavage) {
      $('start-intro').textContent = caseIntro(caseSel.value);
      $('start-mode-note').textContent = modeSel.value === 'training'
        ? 'Training: you are told what the CT shows, the choice of segment is yours, and every aid starts hidden. Press Esc, then Finish, when you are done.'
        : 'Practice: every aid on, with the plan in the panel and the next step in the notes beside the view. Press Esc, then Finish, when you are done.';
      return;
    }
    if (target) {
      $('start-intro').textContent = 'Reach each segment named at the top of the view, one after another. A target counts when the tip is 1 mm past its mouth for 0.3 s; any other segment entered on the way counts as a wrong turn. The results give the time, the wrong turns and the peak tip force for each target.';
      $('start-mode-note').textContent = modeSel.value === 'training'
        ? 'Training: every aid starts hidden (each has its own button and key, and the results list what you used). The run ends when the last target is reached, or Esc, then Finish.'
        : 'Practice: every aid on. The run ends when the last target is reached, or Esc, then Finish.';
      return;
    }
    $('start-intro').textContent = naming
      ? 'Work down from the main carina (or from the mouth, where the landmarks above the cords are named too) and name each opening as it comes into view: aim the centre of the view at it and press Name (N, Square on the controller, or the button on the side panel), then pick its name from the openings at that carina. Scored on the steps of a published inspection checklist (steps 4 to 10): the main carina with the handle in neutral, both main bronchi, the lobar bronchi, then each lung, the side you choose first going first. Aids that show names stay off while you name.'
      : 'Enter all 18 segmental bronchi (RB1 to RB10, LB1+2 to LB10) in any order. The clock starts with your first move. A segment counts as entered when the tip is 1 mm past its mouth for 0.3 s.';
    $('start-mode-note').textContent = naming
      ? (modeSel.value === 'training'
        ? 'Training: every aid starts hidden and your answers are kept until the results. Press Esc, then Finish, when you are done.'
        : 'Practice: every aid starts hidden, and each answer tells you at once whether it was right. Press Esc, then Finish, when you are done.')
      : modeSel.value === 'training'
        ? 'Training: labels, the clock ring, the outside view, the segment tracker and the tip position start hidden. Each has its own button and key if you need it, and the results list what you used. The run goes on until you choose Finish (Esc, then Finish), then the results show where you went.'
        : 'Practice: every aid on. The run ends by itself when all 18 segments are entered and the tip is back in the trachea.';
  };
  modeSel.onchange = modeNote;
  drillSel.onchange = caseSel.onchange = bleedSel.onchange = modeNote;
  modeNote();
  const ana = $('start-anatomy');
  for (const x of [...ana.options]) if (x.value === 'custom') x.remove();
  if (app.anatomy.mode === 'custom' && app.variants.length) {
    const opt = el('option', null, 'As chosen in the debug panel or the replay');
    opt.value = 'custom';
    ana.append(opt);
  }
  ana.value = app.anatomy.mode;
  const note = () => {
    const pv = ana.value === 'private';
    $('start-private').hidden = !pv;
    $('start-private-forget').hidden = !app.privatePreset;
    $('start-anatomy-note').textContent = ana.value === 'random'
      ? 'A new airway each time you start from this menu, drawn from published variant frequencies; New run keeps the same one. The summary names any variant you had.'
      : ana.value === 'custom' ? o.describeAnatomy(app.variants)
      : pv ? (app.privatePreset
        ? `Loaded: ${app.privatePreset.name || 'airway file'}, ${app.privatePreset.info.branches} branches, ${o.describePrivate(app.privatePreset.info).replace(/^Private /, '')}. It was read on this computer and is kept only in this browser; nothing is uploaded.`
        : 'Load an airway file (.json) from this computer. It is read here and kept only in this browser; nothing is uploaded.')
      : '';
  };
  ana.onchange = note;
  app.refreshStartNote = note;
  note();
  o.connectButton($('start-connect'));
  $('start-hid-note').textContent = DualSenseHID.supported()
    ? 'DualSense: plug in by USB and press Connect. Gyro roll works in Chrome and Edge.'
    : 'This browser has no WebHID, so a DualSense works through the gamepad fallback (no gyro). Use Chrome or Edge for gyro roll.';
  // recent runs
  const list = $('start-runs');
  list.textContent = '';
  const runs = loadRunSummaries().slice(-6).reverse();
  if (!runs.length) list.append(el('li', 'muted', 'No runs yet.'));
  for (const r of runs) {
    const li = el('li');
    const when = new Date(r.date);
    const dstr = `${String(when.getDate()).padStart(2, '0')}/${String(when.getMonth() + 1).padStart(2, '0')}/${when.getFullYear()} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
    const s = r.summary || {};
    const chk = s.checklist ? `name as you go · steps ${s.checklist.stepsPassed}/${s.checklist.stepsAvailable} · `
      : s.targets ? `target · ${s.targets.reached.length}/${s.targets.list.length} reached · ` : s.bal ? `lavage, ${(BAL_CASES[s.bal.case] || BAL_CASES.ild).name.toLowerCase()} · steps ${s.bal.passed}/${s.bal.of} · ` : s.bleed ? `bleeding from ${s.bleed.slot}, ${s.bleed.biopsyS === null ? 'no biopsies' : s.bleed.stopped ? 'stopped' : 'not stopped'} · ` : '';
    const lostTag = s.lostStart ? 'lost start · ' : s.upper ? `from the mouth · steps 1-3 ${s.upper.steps.filter((st) => st.pass).length}/3 · ` : '';
    li.append(el('span', null, `${dstr} · ${lostTag}${chk}${s.mode === 'training' ? 'training · ' : ''}${r.header?.preset || ''} · ${s.bal || s.bleed ? '' : `${s.completeness ?? 0}/18 entered · progress ${s.structuredProgress ?? 0} · `}${fmtTime(s.procedureS || 0)}`));
    const w = el('button', 'btn small ghost', 'Watch');
    w.addEventListener('click', () => o.watch(r.id));
    li.append(w);
    list.append(li);
  }
}

/** The choices on the start screen, under the names main.js keeps them by. hasUpper: the mouth start can be used. */
export function readStart(hasUpper) {
  const drill = $('start-drill').value, where = $('start-where').value, sec = $('start-secretions').value, coughs = $('start-coughs').value, moves = $('start-moves').value, strength = Number($('start-lignocaine').value);
  return {
    presetId: $('start-scope').value, approach: $('start-approach').value,
    runMode: $('start-mode').value === 'training' ? 'training' : 'practice',
    drillType: ['name-as-you-go', 'target', 'lavage', 'bleed'].includes(drill) ? drill : 'segment-reach',
    sideFirst: $('start-side').value === 'L' ? 'L' : 'R', targetChoice: $('start-targets').value || 'random3', balCase: BAL_IDS.includes($('start-case').value) ? $('start-case').value : BAL_IDS[0], bleedMode: bleedModeOf($('start-bleed').value),
    startWhere: (where === 'lost' && drill !== 'lavage' && drill !== 'bleed') || (where === 'mouth' && hasUpper) ? where : 'trachea',
    secretions: SECRETIONS.includes(sec) ? sec : 'none', coughs: COUGHS.includes(coughs) ? coughs : 'usual', moves: MOVES.includes(moves) ? moves : 'usual',
    lignocaine: STRENGTHS.includes(strength) ? strength : STRENGTHS[0],
    spasm: $('start-spasm').value === 'on', throat: $('start-throat').value === 'relaxed' ? 'relaxed' : 'awake',
  };
}
