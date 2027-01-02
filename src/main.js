// Bronchoscopy sim: entry point. Loads the data, builds the airway (the mesh in a
// worker), runs the physics at a fixed 120 Hz and renders on animation frames. Wires the input devices, the HUD
// and training aids, the debug panel, the run lifecycle (practice or training mode; segment-reach or name-as-you-go
// drill, with its choices card), saved runs and replays.

import * as THREE from '../vendor/three.module.js';
import { airwayFromTable, applicableVariants, drawAnatomy, SLOTS, TABLE_FILE } from './anatomy/tree.js';
import { AirwaySDF } from './anatomy/sdf.js';
import { UpperAirway, UPPER_FILE } from './anatomy/upper.js';
import { readPresetText, PRESET_STORE_KEY } from './anatomy/preset-file.js';
import { buildAirwayMesh } from './anatomy/mesh.js';
import { EndoscopeView } from './render/endoscope-view.js';
import { OverviewView } from './render/overview.js';
import { Hud, AIDS } from './render/hud.js';
import { arrange, isTall, loadPanel, savePanel, keysOpen } from './ui/layout.js';
import { ResultsMap, drawOrientation } from './render/results-map.js';
import { ControlComposer, BTN, quant } from './input/control-frame.js';
import { KeyboardMouse } from './input/keyboard-mouse.js';
import { TouchControls } from './input/touch.js';
import { GamepadInput } from './input/gamepad.js';
import { DualSenseHID } from './input/dualsense-hid.js';
import { ReachDrill, LOST_STARTS, LOST_SKIP, ReplaySource, rerunReplay, optionsOf, SIM_VERSION, presetPhysics } from './drills/drill-reach.js';
import { readReplay, saveRun, loadReplay } from './debug/replay.js';
import { saveTargetRun } from './drills/segment-stats.js';
import { learningFor, upperLearning } from './ui/learning.js';
import { caseLine } from './ui/bal-results.js';
import { bleedLine } from './ui/bleed-results.js';
import { bleedNotes } from './drills/bleed.js';
import { TREATMENTS, doseWords } from './scope/brisk-bleed.js';
import { balNotes } from './drills/bal.js';
import { BAL_IDS } from './drills/bal-cases.js';
import { bleedModeOf } from './drills/bleed-case.js';
import { CUE_WORDS } from './drills/bleed-cues.js';
import { ControllerLog } from './debug/gyro-readings.js';
import { DebugPanel } from './debug/debug-panel.js';
import { CARE, STRENGTHS } from './scope/lens-care.js';
import { FLUID_TUNING } from './scope/fluid.js';
import { SECRETIONS } from './scope/secretions.js';
import { COUGHS, MOVES, MOTION } from './scope/patient.js';
import { loadSettings, saveSettings, MAP_SIZES, rumbleLevel, pushRumbleLevel, RumbleGate, BumpDetector, pushBumpDetector, keyName, PAD_BUTTONS, MARKER_DEFAULTS } from './input/settings.js';
import { openingMark, NAME_AIM } from './drills/naming.js';
import { N_PER_NEWTON } from './scope/rod-units.js';
import { ControlsDialog } from './ui/controls-dialog.js';
import { GraphicsDialog } from './ui/graphics-dialog.js';
import { loadGraphics, saveGraphics, frameDue, FrameMeter, PRESETS, PRESET_NAMES } from './render/graphics.js';
import { BenchRun, BENCH } from './drills/benchmark.js';
import { SoundDialog } from './ui/sound-dialog.js';
import { OxygenWindow } from './ui/oxygen-window.js';
import { OXYGEN_TUNING, oxygenTuning } from './scope/oxygen.js';
import { Relief, Sounds, loadSound, saveSound } from './audio/sounds.js';
import { fillResults } from './ui/results.js';
import { MonitorAlarm } from './scope/alarm.js';
import { BedsideCard, cardOf } from './ui/bedside-card.js';
import { buildStart, readStart } from './ui/start-screen.js';
import { loading } from './ui/loading.js';
import { $, el, lowerFirst } from './ui/dom.js';
import { PadMenu } from './ui/pad-menu.js';
import { SalineMenu, CHOICES, BLEED_CHOICES } from './ui/saline-menu.js';
import { BalloonMenu, BALLOON_LINES } from './ui/balloon-menu.js';
import { whyNot } from './scope/balloon.js';
import { LAVAGE } from './scope/lavage.js';
import { Legend, actionCaps } from './ui/legend.js';
import { newSeedString, makeRng } from './rng.js';

const STEP = 1 / 120;
const DEG = Math.PI / 180;
const v = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);

const app = {
  data: null, airway: null, sdf: null, variants: [], meshReady: false,
  // anatomy: 'reference' (commonest pattern), 'random' (a seeded draw from published frequencies), 'custom' (debug
  // panel or a replay) or 'private' (a preset file read on this computer, such as the CT airway); used: the current
  // random airway has had its run, so the next start from the menu draws anew
  anatomy: { mode: 'reference', used: false },
  privatePreset: null, // { table, info, name } once a preset file is loaded (kept in this browser only)
  presetId: 'standard', overrides: {}, approach: 'head', seed: '',
  drill: null, mode: 'live', replay: null, replaySpeed: 1, replayHeader: null,
  inject: null, overlay: 'start',
  ui: { labels: true, clock: true, overview: true, tracker: true, where: true, learn: true },
  // run mode: 'practice' (aids on, the run ends itself back in the trachea after all 18) or 'training' (every aid
  // hidden until the results, the trainee chooses Finish). uiMode: the mode the aids were last set for.
  runMode: 'practice', uiMode: null,
  // drill: 'segment-reach' or 'name-as-you-go' (aim at an opening and name it; scored on checklist steps 4 to 10);
  // sideFirst: the lung the trainee plans to do first; namer: the open choices card { branch, options, sel }
  // or 'target', or 'lavage' (one of three cases, balCase: drills/bal-cases.js)
  drillType: 'segment-reach', balCase: BAL_IDS[0], bleedMode: 'average', sideFirst: 'R', namer: null,
  aidUse: null, // per aid while a live run is on: { s: seconds shown while running, on: times switched on }
  last: null, // { buffer, summary, header, hash }
  bench: null, // the speed test while it is on: { i, name, run (null while the next preset is made ready), meter, end(stopped) }
  dialog: null, // 'controls', 'graphics', 'sound', 'confirm' or 'bleed-ask' while one is open: the scope ignores input
};
const TUNING_KEY = 'bronchsim.tuning';
const PACE = 2; // since 0.22.1 fluid runs at its real speed: a pace set before then is not kept
const settings = loadSettings();
const gfx = loadGraphics(); // this computer's graphics settings (render/graphics.js)
const sounds = new Sounds(loadSound()); // audio/sounds.js
const viewPose = { fwd: null, up: null }; // smoothed camera direction (display only)
const rumbleGate = new RumbleGate(); // rumble only while moving (settings.rumble.onlyMoving)
const bumps = new BumpDetector(); // short pulses when the tip force jumps (settings.rumble.bump)
const pushBumps = pushBumpDetector(); // and when the push felt at the entry jumps (settings.rumble.pushBump)

// ---------------------------------------------------------------- rendering setup
const canvas = $('view');
const overlay = $('overlay');
const octx = overlay.getContext('2d');
let renderer, scopeView, overview;
try {
  // no edge smoothing for the page's whole canvas: each view smooths its own picture before it is put there
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (err) {
  fatal('This browser could not start WebGL, which the simulator needs. Try an up-to-date Chrome, Edge or Firefox.');
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
scopeView = new EndoscopeView(renderer);
overview = new OverviewView(renderer);

// ---------------------------------------------------------------- HUD, debug panel, inputs
const panel = loadPanel(); // the folds and the legend, as the trainee left them
const hud = new Hud($('hud'), $('learn'), panel.folds, () => savePanel(panel));
const resultsMap = new ResultsMap($('sum-map'));
const debug = new DebugPanel($('debug'));
const legend = new Legend($('legend'), $('btn-menu'), $('btn-keys'));
const fitLegend = () => legend.fit(keysOpen(panel, window.innerWidth, window.innerHeight));
$('btn-keys').addEventListener('click', (e) => { panel.keys = !keysOpen(panel, window.innerWidth, window.innerHeight); savePanel(panel); fitLegend(); e.currentTarget.blur(); });
const composer = new ControlComposer();
const kbm = composer.add(new KeyboardMouse());
const touch = composer.add(new TouchControls());
const pad = composer.add(new GamepadInput());
const ds = composer.add(new DualSenseHID({
  gyro: { gyroSigns: settings.gyro.signs, onLearn: (signs) => { settings.gyro.signs = signs; saveSettings(settings); } },
}));
const padLog = new ControllerLog();
ds.onReport = (d) => padLog.note(d);
function applySettings() {
  for (const dev of [kbm, touch, pad, ds]) dev.applySettings(settings, composer.lever);
  if (!settings.gyro.signs && ds.gyro.known) ds.gyro.relearn();
  overview.autoZoom = !!settings.map.autoZoom;
  hud.setNameKeys(controlsFor('name'));
  showLegend();
}

/** The naming drill is on: its Name control is worth showing. */
const namingOn = () => (app.drill ? !!(app.drill.naming && app.mode === 'live') : app.drillType === 'name-as-you-go');
/** The legend along the bottom: the keys or buttons of the device used last, as they are set now. */
function showLegend() { if (legend.show(settings, { kind: app.inputKind, naming: namingOn(), gyro: ds.connected && !ds.stale && ds.gyroEnabled, jaw: !!(app.drill && app.drill.jawMatters), help: !!(app.drill && app.drill.spasm), lavage: potsOn(), balloon: !!(app.drill && app.drill.balloon && app.mode === 'live'), shut: !!(app.drill && app.mode === 'live' && app.drill.channelFull) })) fitLegend(); }
/** A lavage has begun in this live run: there are specimen pots. */
const potsOn = () => !!(app.drill && app.mode === 'live' && app.drill.care.trap.on);

/** The keys and controller buttons an action has now (feedback 19/12/2026), as { keys: ['N'], pads: ['Square'] }. */
function controlsFor(action) {
  const keys = (settings.keys[action] || []).map(keyName);
  const pads = PAD_BUTTONS.filter(([k]) => settings.buttons[k] === action).map(([, label]) => label);
  return { keys, pads }; // the page shows the set for the device used last
}

/** The device used last (feedback 20/12/2026): keys and mouse ('keys') and touch here, the controller ('pad') in the tick. */
function noteInput(kind) { if (app.inputKind !== kind) { app.inputKind = kind; hud.setInputKind(kind); showLegend(); if (app.menuInputKind) app.menuInputKind(); } }
window.addEventListener('keydown', () => noteInput('keys'), true);
window.addEventListener('wheel', () => noteInput('keys'), { capture: true, passive: true });
window.addEventListener('pointerdown', (e) => noteInput(e.pointerType === 'touch' ? 'touch' : 'keys'), true);
noteInput('keys'); // until the controller is used
applySettings();
// L3 (or the debug panel) switching the stick lever's mode is remembered, and both pads follow it
for (const lev of [ds.lever, pad.lever]) {
  lev.onToggle = (hold) => {
    if (settings.sticks.leverHold === hold) return;
    settings.sticks.leverHold = hold;
    saveSettings(settings);
    applySettings();
  };
}
const padMenuUi = new PadMenu(document);
const controls = new ControlsDialog($('controls'), {
  onChange: () => { saveSettings(settings); applySettings(); refreshDevices(); },
  onCaptureKey: (cb) => { kbm.capture = cb; },
  onTestRumble: () => {
    if (ds.connected) { ds.pulse(settings.rumble.strength, 400); return `pulse sent (${ds.vibrationV2 ? 'newer' : 'older'} firmware method)`; }
    if (pad.pulse(settings.rumble.strength, 400)) return 'pulse sent through the gamepad API';
    return 'no controller that can rumble is connected';
  },
  onRelearnGyro: () => { settings.gyro.signs = null; ds.gyro.relearn(); saveSettings(settings); },
  onHelp: () => { $('help').hidden = false; },
  onClose: () => { app.dialog = null; },
  status: () => ({
    rumbleDevice: ds.connected
      ? `DualSense: ${ds.firmware ? `feature version ${(ds.firmware.updateVersion >> 8)}.${String(ds.firmware.updateVersion & 0xff).padStart(2, '0')}, ${ds.firmware.vibrationV2 ? 'newer' : 'older'} rumble method` : 'firmware not read, older rumble method unless set'}.`
      : (pad.connected ? 'Gamepad fallback: rumble where the browser supports it.' : 'No controller connected.'),
  }),
});
/** Outside view buttons show the current size and whether auto-zoom is on. */
function syncMapButtons() {
  const sz = MAP_SIZES[settings.map.size] || MAP_SIZES.m;
  $('ov-size').textContent = settings.map.size.toUpperCase();
  $('ov-size').title = `Outside view size: ${sz[0]} (click for the next size)`;
  $('ov-auto').classList.toggle('on', !!settings.map.autoZoom);
  $('ov-auto').setAttribute('aria-pressed', settings.map.autoZoom ? 'true' : 'false');
}
function openControls() {
  if (app.bench) return;
  if (app.drill && app.drill.phase === 'running' && app.mode === 'live') togglePause(true);
  app.dialog = 'controls';
  controls.show(settings);
}
/** Draw by the graphics settings (picture: other values for them, while the speed test tries each preset). */
function applyGraphics(picture = gfx) {
  scopeView.setQuality(picture);
  overview.samples = picture.edges;
  debug.setLensDrops(gfx.drops);
  $('fps').hidden = !gfx.showFps;
}
const graphics = new GraphicsDialog($('graphics'), {
  onChange: () => { saveGraphics(gfx); applyGraphics(); },
  onTest: () => { graphics.hide(); confirmLeave(speedTest); },
  onClose: closeAside,
});
/** The Graphics and Sound windows stand at the side, with the picture left clear. */
function openAside(name) { app.dialog = name; document.body.classList.add('aside-open'); }
function closeAside() { app.dialog = null; document.body.classList.remove('aside-open'); }
function openGraphics() { openAside('graphics'); graphics.show(gfx); }
applyGraphics();
const sound = new SoundDialog($('sound'), sounds, { onChange: soundChanged, onClose: closeAside });
function openSound() { openAside('sound'); sounds.wake(); sound.show(); }
// The SpO2 window (debug panel): the run is paused while it is open, and goes on when it closes
const o2win = new OxygenWindow($('o2win'), { onChange: oxygenChanged, onClose: closeOxygen });
function openOxygen() {
  if (app.bench || o2win.shown || app.dialog) return;
  const d = app.drill, live = !!(d && app.mode === 'live' && d.phase !== 'finished');
  app.o2paused = false;
  if (d && (d.phase === 'running' || d.phase === 'ready') && !app.overlay) { closeNamer(); d.pause(); app.o2paused = true; }
  app.dialog = 'oxygen';
  o2win.show(live ? d.patient.oxygen.set : { ...OXYGEN_TUNING, ...(app.overrides.oxygen || {}) }, d ? d.patient.oxygen : null, live);
}
function closeOxygen() {
  app.dialog = null;
  if (app.o2paused && app.drill && app.drill.phase === 'paused') app.drill.resume();
  app.o2paused = false;
}
/** Kept for the next runs (only what differs from the starting values) and handed to this one, which writes it into its replay. */
function oxygenChanged(o) {
  const saved = { ...(app.overrides.oxygen || {}), ...o };
  for (const k of Object.keys(saved)) if (saved[k] === OXYGEN_TUNING[k]) delete saved[k];
  app.overrides = { ...app.overrides, oxygen: saved };
  if (!Object.keys(saved).length) delete app.overrides.oxygen;
  savePhysics();
  if (app.drill && app.mode === 'live' && app.drill.phase !== 'finished') app.drill.tuneOxygen(o);
}
function soundChanged() { saveSound(sounds.set); sounds.wake(); sounds.apply(); }
for (const act of ['keydown', 'pointerdown']) window.addEventListener(act, () => sounds.wake(), true); // a page may only be heard after one
// Escape closes the Controls, Graphics or Sound dialog (the x button in its corner does the same); while a key is being
// reassigned the Controls dialog's own capture takes Escape first and cancels that instead.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  if (app.dialog === 'controls' && !kbm.capture) { controls.hide(); e.preventDefault(); }
  if (app.dialog === 'graphics') { graphics.hide(); e.preventDefault(); }
  if (app.dialog === 'sound') { sound.hide(); e.preventDefault(); }
  if (app.dialog === 'bleed-ask') { $('bleed-ask-keep').click(); e.preventDefault(); e.stopImmediatePropagation(); }
  if (app.dialog === 'oxygen') { o2win.hide(); e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
kbm.attach(window, canvas);
kbm.onToggle = (name) => { if (name === 'debug') debug.toggle(); };
touch.attach($('touch'), canvas);
const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
setTouch(coarse);
if (coarse) noteInput('touch');
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') setTouch(true); });
function setTouch(on) { touch.show(on); document.body.classList.toggle('touch', on); }

window.addEventListener('keydown', (e) => {
  if (e.target && /input|select|textarea/i.test(e.target.tagName)) return;
  if (e.repeat) return;
  if (saline.open && !app.overlay && !app.dialog) {
    const n = /^Digit([1-9])$/.exec(e.code);
    if (n) { saline.choose(Number(n[1]) - 1); return; } // it only lights the line: the control that opened the menu gives it
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); saline.nudge(e.code === 'ArrowRight' ? 1 : -1); return; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); return; }
  }
  if (balloonMenu.open && !app.overlay && !app.dialog) { // the same keys as the Instill Solution menu: they light a line or set the volume, and the control that opened the card gives
    const n = /^Digit([1-9])$/.exec(e.code);
    if (n) { balloonMenu.choose(Number(n[1]) - 1); return; }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); balloonMenu.nudge(e.code === 'ArrowRight' ? 1 : -1); return; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); return; }
  }
  if (app.namer && /^Digit[1-4]$/.test(e.code)) { commitName(Number(e.code.slice(5)) - 1); return; }
  if (!app.namer && care.shown && !app.overlay && !app.dialog && /^Digit[1-9]$/.test(e.code)) { care.number(Number(e.code.slice(5))); return; }
  if (app.namer && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { namerRing(e.code === 'ArrowLeft' ? -1 : 1); return; }
  if (app.namer && (e.code === 'Enter' || e.code === 'NumpadEnter')) { e.preventDefault(); commitName(app.namer.sel); return; }
  if (atBedside() && !app.overlay && !app.dialog && (e.code === 'Enter' || e.code === 'NumpadEnter')) { e.preventDefault(); care.pick(); return; }
  if (e.code === 'KeyC') setAid('clock', !app.ui.clock);
  if (e.code === 'KeyT') setAid('tracker', !app.ui.tracker);
  if (e.code === 'KeyP') setAid('where', !app.ui.where);
  if (e.code === 'KeyI') setAid('learn', !app.ui.learn);
  if (e.code === 'KeyM') { sounds.set.on = !sounds.set.on; soundChanged(); if (app.dialog === 'sound') sound.sync(); toast(sounds.set.on ? 'Sound on' : 'Sound off', 1500); }
  if (e.code === 'BracketLeft') overview.angle -= 30 * DEG;
  if (e.code === 'BracketRight') overview.angle += 30 * DEG;
  if (e.code === 'Equal') overview.zoomBy(1.4);
  if (e.code === 'Minus') overview.zoomBy(1 / 1.4);
  if (e.code === 'Enter' && app.overlay === 'start') startFromMenu();
});

for (const [name] of AIDS) {
  hud.aidBtns[name].addEventListener('click', (e) => { setAid(name, !app.ui[name]); e.currentTarget.blur(); });
}
hud.nameBtn.addEventListener('click', (e) => { e.currentTarget.blur(); openNamer(); });
hud.potBtn.addEventListener('click', (e) => { e.currentTarget.blur(); sealPot(); });
hud.wallBtn.addEventListener('click', (e) => { e.currentTarget.blur(); turnWall(); });
hud.alarmBtn.addEventListener('click', (e) => { e.currentTarget.blur(); if (app.drill && app.drill.alarm) app.drill.alarm.clear(); });
hud.silenceBtn.addEventListener('click', (e) => { e.currentTarget.blur(); if (app.drill && app.drill.alarm) app.drill.alarm.silence(); });

hud.connectBtn.addEventListener('click', async () => {
  try {
    if (await ds.connect()) toast('DualSense connected');
  } catch (err) { toast('Could not open the controller: ' + (err && err.message ? err.message : err)); }
  refreshDevices();
});
ds.onChange = () => { pad.suppressed = ds.connected && !ds.stale; refreshDevices(); };
ds.onAutoConnect = () => toast('DualSense connected');
ds.watch();
// stale-connection watchdog: no reports for 2 s while connected shows Reconnect (and tries one reopen)
setInterval(() => ds.checkStale(performance.now()), 1000);
window.addEventListener('gamepadconnected', refreshDevices);
window.addEventListener('gamepaddisconnected', refreshDevices);

function refreshDevices() {
  const list = [{ name: 'Keyboard', state: 'on' }, { name: 'Mouse', state: 'on' }];
  if (document.body.classList.contains('touch')) list.push({ name: 'Touch', state: 'on' });
  const p = pad._pad && pad._pad();
  if (p && !pad.suppressed) list.push({ name: 'Gamepad', state: 'on', detail: p.id });
  if (DualSenseHID.supported()) list.push({ name: 'DualSense', state: ds.connected && !ds.stale ? (ds.status.startsWith('connected (USB)') ? 'on' : 'warn') : ds.connected ? 'warn' : 'off', detail: ds.status });
  let note;
  if (!DualSenseHID.supported()) note = 'Gyro roll needs Chrome or Edge (WebHID). This browser uses the gamepad fallback: right stick rotates.';
  else if (ds.connected && !ds.stale) note = ds.status === 'connected (USB)' ? `Gyro ${ds.gyroEnabled ? 'on' : 'off'} (${settings.gyro.grip === 'upright' ? 'upright grip' : 'wheel grip'}), gain ${ds.gain.toFixed(1)}, clutch ${settings.clutchMode === 'steer' ? 'held to steer' : 'held to freeze'}. Buttons and inversion: Controls.` : ds.status;
  else if (ds.connected) note = `DualSense: ${ds.status}.`;
  else note = ds.status.startsWith('disconnected') || ds.status.startsWith('could not')
    ? `DualSense ${ds.status}.` : 'Plug the DualSense in by USB, then connect (once: after that it reconnects by itself when plugged in). Bluetooth is not supported yet.';
  setConnectButton(hud.connectBtn);
  setConnectButton($('start-connect'));
  hud.setDevices(list, note);
  showLegend();
}

/** The connect buttons show the state: Connect, Connected (no action), or Reconnect after a stale connection. */
function setConnectButton(b) {
  if (!b) return;
  b.hidden = !DualSenseHID.supported();
  const ok = ds.connected && !ds.stale;
  b.textContent = ok ? 'DualSense connected ✓' : ds.stale ? 'Reconnect DualSense' : 'Connect DualSense (USB)';
  b.classList.toggle('connected', ok);
  b.classList.toggle('warn', !!ds.stale);
  b.disabled = ok;
  b.title = ok ? 'Paired over USB. Unplugging it and plugging it back in reconnects by itself.' : ds.stale ? ds.status : 'Choose the controller in the browser\'s list (needed once)';
}

// ---------------------------------------------------------------- data and anatomy
async function getJSON(path) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

let meshWorker = null, meshSeq = 0;
function buildMesh(table, variants, upperData, onStep) {
  const local = () => {
    const airway = airwayFromTable(table, variants);
    return buildAirwayMesh(new AirwaySDF(airway, { upper: upperData ? new UpperAirway(airway, upperData) : null, membraneEase: 6 }), { cell: 0.5, split: true });
  };
  return new Promise((resolve) => {
    if (meshWorker === false) { resolve(local()); return; }
    try {
      if (!meshWorker) meshWorker = new Worker(new URL('./anatomy/mesh.worker.js', import.meta.url), { type: 'module' });
    } catch { meshWorker = false; resolve(local()); return; }
    const id = ++meshSeq;
    const done = (ev) => {
      if (!ev.data || ev.data.id !== id) return;
      if (ev.data.share != null) { onStep(ev.data.share); return; }
      meshWorker.removeEventListener('message', done);
      if (ev.data.ok) resolve(ev.data.mesh);
      else { console.warn('mesh worker failed, building here:', ev.data.error); resolve(local()); }
    };
    meshWorker.addEventListener('message', done);
    meshWorker.addEventListener('error', (e) => {
      console.warn('mesh worker unavailable, building here:', e.message);
      meshWorker.removeEventListener('message', done);
      meshWorker = false;
      resolve(local());
    }, { once: true });
    meshWorker.postMessage({ id, table, variants, cell: 0.5, upper: upperData });
  });
}

/** The table the airway is built from: the public one, or the private preset when that anatomy is chosen. */
function activeTable() {
  return app.anatomy.mode === 'private' && app.privatePreset ? app.privatePreset.table : app.data.table;
}

/** Read a preset file's text; keep it in this browser if asked. Returns true when it can be used. */
function usePresetText(text, name, keep) {
  try {
    const { table, info } = readPresetText(text, app.data.table);
    app.privatePreset = { table, info, name };
    if (keep) { try { localStorage.setItem(PRESET_STORE_KEY, JSON.stringify({ name, text })); } catch { toast('Loaded, but this browser would not keep it: load it again next time'); } }
    return true;
  } catch (err) {
    toast(`That file can't be used: ${err.message}`);
    return false;
  }
}

function forgetPreset() {
  try { localStorage.removeItem(PRESET_STORE_KEY); } catch { /* none kept */ }
  app.privatePreset = null;
}

function describePrivate(info) {
  if (!info) return 'Private preset (not loaded)';
  return `Private ${info.preset === 'ct-study' ? 'CT airway' : 'preset'} (file ${info.fingerprint}${info.patterns.length ? `: ${info.patterns.join('; ')}` : ''})`;
}

/**
 * Build the airway, its distance field and mesh. withUpper adds the mouth, pharynx and larynx (the mouth start);
 * without it the field is the bronchial tree alone, as every trachea start and its replays expect.
 */
async function rebuildAnatomy(variants, withUpper = app.startWhere === 'mouth') {
  const table = activeTable();
  if (table !== app.data.table) variants = [];
  app.meshReady = false;
  loading.start(withUpper ? 'Building the airway, mouth to the lungs' : 'Building the airway', { mouth: withUpper });
  app.variants = variants.slice();
  app.builtTable = table;
  app.airway = airwayFromTable(table, app.variants);
  app.builtUpper = !!(withUpper && app.data.upper);
  app.upper = app.builtUpper ? new UpperAirway(app.airway, app.data.upper) : null;
  app.sdf = new AirwaySDF(app.airway, { upper: app.upper });
  if (app.upper) scopeView.setLarynx(app.upper);
  overview.setAirway(app.airway);
  const t0 = performance.now();
  const mesh = await buildMesh(table, app.variants, app.builtUpper ? app.data.upper : null, (k) => loading.at(0.8 * k));
  scopeView.setMesh(mesh);
  loading.at(0.8, 'Preparing the picture');
  await scopeView.prepare((k) => loading.at(0.8 + 0.2 * k));
  app.meshStats = { ...mesh.stats, browserMs: Math.round(performance.now() - t0) };
  app.meshReady = true;
  loading.done();
}

function versions() {
  const { scopes, scoring, upper } = app.data;
  return { anatomy: activeTable().version, scopes: scopes.version, scoring: scoring.version, ...(app.builtUpper ? { upper: upper.version } : {}) };
}

/** Replay header entry for a private preset: which file (by fingerprint), never its contents. */
function presetTag() {
  if (app.anatomy.mode !== 'private' || !app.privatePreset) return null;
  const { preset, version, fingerprint } = app.privatePreset.info;
  return { preset, version, fingerprint };
}

// ---------------------------------------------------------------- runs
function newRun() {
  if (!app.sdf) return; // nothing built yet: Start does it
  // secretions lie somewhere else in every run (random anatomy draws a new seed by itself)
  if ((app.secretions !== 'none' || ['lavage', 'bleed'].includes(app.drillType)) && app.anatomy.mode !== 'random' && !app.seedAsked) app.seed = freshSeed();
  const { scopes, scoring } = app.data;
  const make = (lostStart) => new ReachDrill({
    airway: app.airway, sdf: app.sdf, scopes, scoring, presetId: app.presetId, overrides: app.overrides,
    approach: app.approach, variants: app.variants, seed: app.seed, versions: versions(), anatomyPreset: presetTag(),
    mode: app.runMode, drill: app.drillType, sideFirst: app.sideFirst, markers: { ...settings.markers },
    ...(app.drillType === 'target' ? { targets: drawTargets(app.targetChoice) } : {}),
    ...(app.drillType === 'lavage' ? { balCase: app.balCase } : {}),
    ...(app.drillType === 'bleed' ? { bleedMode: app.bleedMode, cues: true, bleedRev: 2, balloon: 3 } : {}),
    ...(lostStart ? { lostStart } : {}),
    ...(app.startWhere === 'mouth' && app.upper ? { start: 'mouth' } : {}), secretions: app.secretions, coughs: app.coughs, moves: app.moves,
    lignocaine: app.lignocaine, spasm: app.spasm, throat: app.throat,
  });
  if (app.startWhere === 'lost') {
    // lost-scope start: a random airway this scope can be placed in; if the placement fails, another (at most 3)
    const rng = makeRng(freshSeed()), tried = new Set(LOST_SKIP[app.presetId] || []);
    for (let k = 0; k < 3; k++) {
      const pool = LOST_STARTS.filter((id) => app.airway.byId[id] && !tried.has(id));
      if (!pool.length) break;
      const id = pool[Math.floor(rng() * pool.length)];
      tried.add(id);
      app.drill = make(id);
      if (app.drill.lost && app.drill.lost.placed) break;
    }
  } else app.drill = make(null);
  app.shownTarget = undefined;
  hud.setTarget(planLine(app.drill, app.runMode === 'training'));
  app.mode = 'live';
  closeNamer(); saline.reset(app.drill.bleed ? BLEED_CHOICES : CHOICES); balloonMenu.reset(); app.wallMmHg = LAVAGE.fullMmHg.value;
  rumbleGate.reset();
  bumps.reset(); pushBumps.reset();
  // training and the naming drill start every run with all aids hidden; practice reach turns them back on after
  // those, and otherwise keeps whatever the trainee chose
  const hide = app.runMode === 'training' || app.drillType === 'name-as-you-go';
  const uiKey = `${app.runMode}/${app.drillType}`;
  if (hide || app.uiMode !== uiKey) setAllAids(!hide);
  app.uiMode = uiKey;
  resetAidUse();
  app.replay = null;
  app.inject = null;
  composer.reset();
  if (app.drill.lost) {
    // the controls take over the scope where the lost start left it, and every aid starts hidden
    composer.roll = app.drill.lost.roll; composer.lever = app.drill.lost.lever;
    setAllAids(false);
    toast('Lost scope: the tip is somewhere past the main carina. Work out where you are.');
  }
  beginView(app.drill);
  $('replay-bar').hidden = true;
  showLegend(); // (the jaw thrust is in it only where it does something)
  rebuildDebug();
}

/**
 * The target drill's segments (milestone 3 part 2b): 'random<n>' draws n different segments this airway has, in a
 * random order (seeded afresh each run; the replay keeps the list), or one named slot.
 */
function drawTargets(choice) {
  const avail = SLOTS.filter((s) => app.airway && (app.airway.slotTops ? (app.airway.slotTops[s] || []).length : app.airway.orifices[s]));
  if (SLOTS.includes(choice)) return avail.includes(choice) ? [choice] : avail.slice(0, 1);
  const n = Math.min(avail.length, Math.max(1, parseInt(String(choice).replace('random', ''), 10) || 3));
  const rng = makeRng(freshSeed()), pool = avail.slice(), out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

/** The plan of a case, for the panel, or null. */
function planLine(d, training) { return d.bal ? caseLine(d.bal.case, training) : d.bleed ? bleedLine(d.bleed.case) : null; }

/** A case's notes: what to do now, in the learning points' place. */
function caseNotes(d, live) {
  if (d.bleed) return bleedNotes(d.bleed, d.scorer.slots[d.bleed.case.slot].inside, d.care, d.balloon ? d.balloon.readout() : null);
  if (!d.bal) return null;
  const b = live && app.airway.byId[live.branch];
  return balNotes(d.bal, d.care, (b && b.slot) || null);
}

/** The target line on the view and a note when a target is reached (target drill). */
function targetTick(d) {
  if (!d.targets) return;
  const tg = d.target, T = d.targets;
  if (tg === app.shownTarget) return;
  const last = T.done[T.done.length - 1];
  if (app.shownTarget !== undefined && last) toast(`${last.slot} reached in ${last.s.toFixed(1)} s${tg ? `. Next: ${tg}` : ''}`);
  app.shownTarget = tg;
  hud.setTarget(tg ? `Target ${T.i + 1} of ${T.list.length}: ${tg}. Esc, then Finish to stop early` : null);
}

/** What the debug panel's fluid sliders start at: suction depends on the scope's channel. */
function fluidDefaults() { return { suctionMlS: CARE.suctionMlS.value[app.presetId] ?? CARE.suctionMlS.value.standard, ...FLUID_TUNING }; }

function rebuildDebug() {
  const { scopes, scoring, table } = app.data;
  debug.build({
    scopes, scoring, presetId: app.presetId, overrides: app.overrides, approach: app.approach,
    variants: app.variants, applicable: app.anatomy.mode === 'private' ? [] : applicableVariants(table), seed: app.seed,
    gyro: { enabled: ds.gyroEnabled, gain: ds.gain, deadZoneDeg: ds.gyro.deadZone / DEG, leverHold: ds.lever.hold, rumble: ds.rumbleEnabled },
    feel: { wheelS: settings.wheel.smoothingS, viewS: settings.view.smoothingS, keyRampS: settings.keyboard.rampS, keyRampStart: settings.keyboard.rampStart },
    markers: settings.markers,
    physics: { ...presetPhysics(scopes, app.presetId), ...(app.overrides.physics || {}) }, physicsDefaults: presetPhysics(scopes, app.presetId),
    fluid: { ...fluidDefaults(), ...(app.overrides.fluid || {}) }, fluidDefaults: fluidDefaults(),
    motion: { ...MOTION, ...(app.overrides.motion || {}) }, motionDefaults: MOTION,
    ui: app.ui,
    look: { lensDrops: gfx.drops },
  });
}

async function onFinished() {
  const d = app.drill;
  if (app.mode === 'replay') {
    showSummary(d.summary, app.replayHeader && app.replayHeader.summary);
    return;
  }
  app.last = { buffer: d.replay, summary: d.summary, header: d.header, hash: d.rod.stateHash() };
  showSummary(d.summary);
  if (d.summary.started) {
    if (d.summary.targets) saveTargetRun(d.summary);
    try { await saveRun(`run-${Date.now().toString(36)}`, d.summary, d.header, d.replay); }
    catch (err) { console.warn('could not save the run', err); }
  }
}

/** Finish the live run from the menu or the leave dialog, with the training aids it showed. */
function finishRun() {
  const d = app.drill;
  if (!d) return;
  d.finish(d.mode === 'training' && app.mode === 'live' ? { aidUse: aidUseSummary() } : {});
  onFinished();
}

// ---------------------------------------------------------------- training aids and their use
function setAllAids(on) { for (const [name] of AIDS) setAid(name, on, true); }

function resetAidUse() { app.aidUse = Object.fromEntries(AIDS.map(([n]) => [n, { s: 0, on: 0 }])); }

/** Aids shown during the run: { name: { s, on } } for each aid that was ever on. */
function aidUseSummary() {
  const out = {};
  for (const [name] of AIDS) { const u = app.aidUse && app.aidUse[name]; if (u && (u.s > 0 || u.on > 0)) out[name] = { s: Math.round(u.s * 10) / 10, on: u.on }; }
  return out;
}

// ---------------------------------------------------------------- name as you go: the choices card
const GIVEAWAY_AIDS = ['labels', 'tracker', 'where', 'learn'];

function namingLive() {
  const d = app.drill;
  return !!(d && d.naming && !d.rescue.out && app.mode === 'live' && !app.overlay && !app.dialog && app.meshReady && (d.phase === 'running' || d.phase === 'ready'));
}

/** Name (N, Square or the side panel button): open the choices for the opening the view is aimed at. */
function openNamer() {
  if (app.namer || !namingLive()) return;
  if (GIVEAWAY_AIDS.some((n) => app.ui[n])) { toast('Hide the labels, the segment tracker, the tip position and the learning points first: they give the names away.'); return; }
  const d = app.drill, cands = d.aimCandidates().filter((c) => d.nameOptions(c.branch).length);
  if (!cands.length) { toast(`Aim the view at an opening${d.landmarks.length ? ' or a landmark' : ''}, within about ${Math.round(NAME_AIM.maxMm / 10)} cm, then press Name.`); return; }
  // every opening in the aim cone can be asked about: the most centred first, left and right switch (20/12/2026)
  app.namer = { cands: cands.map((c) => c.branch), ci: 0, branch: cands[0].branch, options: d.nameOptions(cands[0].branch), sel: 0, prevAdv: composer.last.advance, prevPad: padMenu() };
  renderNamer();
  $('namer').hidden = false;
}

/** The controller's raw menu state (DualSense first, then a standard gamepad), or null. */
function padMenu() {
  return (ds.connected && ds.menuState()) || (pad.connected && pad.menuState()) || null;
}

/**
 * The menu the controller works now, or null (feedback 21/12/2026): the leave-the-run question, Controls, Help over
 * an overlay, or the start, pause or results overlay. def: selected first (Start, Resume, New run); close: what
 * Circle presses (Resume, Keep the run, Help's close button, Controls' close button).
 */
function menuContext() {
  if (app.namer) return null;
  const card = (root) => root.querySelector('.card') || root;
  if (app.dialog === 'bleed-ask') { const root = $('bleed-ask'); return { key: 'bleed-ask', root, scroll: card(root), def: $('bleed-ask-keep'), close: $('bleed-ask-keep') }; }
  if (app.dialog === 'confirm') { const root = $('confirm'); return { key: 'confirm', root, scroll: card(root), def: $('confirm-cancel'), close: $('confirm-cancel') }; }
  if (['controls', 'graphics', 'sound'].includes(app.dialog)) { const root = $(app.dialog); return { key: app.dialog, root, scroll: card(root), close: root.querySelector('.ctl-close') }; }
  if (app.dialog || !app.overlay) return null;
  if (!$('help').hidden) return { key: 'help', root: $('help'), scroll: $('help'), def: $('help-close'), close: $('help-close') };
  const root = $(app.overlay);
  if (!root) return null;
  if (app.overlay === 'start') return { key: 'start', root, scroll: card(root), def: $('start-go') };
  if (app.overlay === 'pause') return { key: 'pause', root, scroll: card(root), def: $('pause-resume'), close: $('pause-resume') };
  if (app.overlay === 'summary') return { key: 'summary', root, scroll: card(root), def: $('sum-new') };
  return null;
}

function renderNamer() {
  const n = app.namer;
  $('namer-title').textContent = app.drill.landmark(n.branch) ? 'Which landmark is this?' : 'Which opening is this?';
  const box = $('namer-options');
  box.textContent = '';
  n.options.forEach((o, i) => {
    const b = el('button', `btn namer-opt${i === n.sel ? ' sel' : ''}`, `${i + 1}  ${o.label}`);
    b.addEventListener('click', () => commitName(i));
    box.append(b);
  });
  const rings = $('namer-rings');
  rings.hidden = n.cands.length < 2;
  rings.textContent = `Ring ${n.ci + 1} of ${n.cands.length}: left and right for the others`;
}

/** Switch the card to the next (+1) or previous (-1) ring in the aim cone. */
function namerRing(step) {
  const n = app.namer, d = app.drill;
  if (!n || n.cands.length < 2) return;
  n.ci = (n.ci + step + n.cands.length) % n.cands.length;
  n.branch = n.cands[n.ci];
  const opts = d.nameOptions(n.branch);
  if (opts.map((o) => o.id).join() !== n.options.map((o) => o.id).join()) n.sel = 0; // sisters keep the choice
  n.options = opts;
  renderNamer();
}

function closeNamer() {
  app.namer = null;
  const n = $('namer');
  if (n) n.hidden = true;
}

/** A name in the middle of a sentence: Right main bronchus loses its capital, RB6 keeps it. */

/** The answer: recorded on the run; practice says at once whether it was right, training waits for the results. */
function commitName(i) {
  const n = app.namer, d = app.drill;
  if (!n || !d || !n.options[i]) return;
  const o = n.options[i];
  closeNamer();
  const r = d.name(n.branch, o.id);
  if (!r) return;
  if (d.mode === 'training') toast(`Named: ${o.label}`);
  else toast(r.correct ? `Right: ${o.label}` : `Not quite: that was the ${lowerFirst(d.nameOf(n.branch))}`);
}

/**
 * Controls while the card is open: up and down choose (arrow keys, the advance stick, and the D-pad or left stick),
 * left and right switch the ring, Name or Cross confirms, Esc (pause) or Circle closes.
 */
function namerInput(f) {
  const n = app.namer;
  if (f.buttons & BTN.pause) { closeNamer(); return; }
  const k = cardPress(n, f);
  if (k === 'close') closeNamer();
  else if (k === 'select') commitName(n.sel);
  else if (k === 'left' || k === 'right') namerRing(k === 'left' ? -1 : 1);
  else if (k) { n.sel = (n.sel + (k === 'up' ? -1 : 1) + n.options.length) % n.options.length; renderNamer(); }
}

/** What the controls ask of an open card, once for each press: 'up', 'down', 'left', 'right', 'select', 'close' or null. c keeps what they did last. */
function cardPress(c, f) {
  const pm = padMenu(), was = c.prevPad || {}, edge = Math.abs(f.advance) > 0.05 && !(Math.abs(c.prevAdv) > 0.05);
  c.prevPad = pm; c.prevAdv = f.advance;
  if (f.buttons & BTN.name) return 'select';
  const hit = pm && ['close', 'select', 'up', 'down', 'left', 'right'].find((k) => pm[k] && !was[k]);
  return hit || (edge ? (f.advance > 0 ? 'up' : 'down') : null);
}

// ---------------------------------------------------------------- saline, the wall suction and the specimen pots
const saline = new SalineMenu($('saline'), pushSaline);
app.menuInputKind = () => { if (saline.open) saline.setHelp(...salineHelp()); if (balloonMenu.open) balloonMenu.setHelp(...balloonHelp()); }; // the cap follows the device used (set here: the menu does not exist when the page starts)
const pushes = { was: false, spray: false }; // the Instill Solution control, and the lignocaine control, were down last tick
const CHANNEL_FULL = 'The balloon catheter is in the working channel, so nothing can be instilled or sprayed through it. Take the balloon out first.';

/** A line of the menu was chosen: the flush, an aliquot or a treatment, each of the dose it was set to, and each goes in to the end. */
function pushSaline(ml) {
  if (app.drill.channelFull) { toast(CHANNEL_FULL, 4500); return; }
  if (TREATMENTS[ml]) {
    const d = app.drill, T = TREATMENTS[ml], n = d.care.treated[ml], dose = saline.dose[ml];
    if (d.act(`${ml}:${dose}`)) toast(`${T.name}, ${doseWords(ml, dose)}${T.most < 5 ? `: dose ${n + 1} of ${T.most}` : ''}.`, 2500);
    else toast(!d.care.site ? 'Nothing is bleeding yet.' : n >= T.most ? `${T.name}: ${T.most} doses are the most. Hold the wedge, or repeat the cold saline.` : 'Wait until the last one is in.', 4000);
    return;
  }
  if (ml) { app.drill.act(`saline:${ml}`); showLegend(); return; }
  app.drill.act(`flush:${saline.dose[0]}`); // the dose rides in the act, so that a replay gives the same flush
}

/** The key or button that seals a pot, for its button in the panel: Name does it where it has nothing to name. */
function potKey() {
  const p = controlsFor('pot'), n = controlsFor('name');
  return app.inputKind === 'pad' ? p.pads[0] || (app.drill.naming ? '' : n.pads[0]) : app.inputKind === 'keys' ? p.keys[0] : '';
}

/** The Instill Solution control: it opens the menu, or stops the aliquot going in. */
function salinePressed(d) {
  if (d.channelFull) { toast(CHANNEL_FULL, 4500); return; }
  if (d.care.pushing && d.act('saline:0')) { toast(`Stopped: ${Math.round(d.care.pushedMl)} mL went in.`, 2500); return; }
  if (d.care.pushing || !(d.phase === 'running' || d.phase === 'ready')) return;
  saline.show(...salineHelp());
}
/** The small text under the Instill Solution list and the cap of the control that gives the lit line, for the device used last. */
function salineHelp() {
  if (app.inputKind === 'touch') return ['', []];
  const onPad = app.inputKind === 'pad';
  return [`${onPad ? '↑ ↓' : `↑ ↓ or 1 to ${saline.choices.length}`} to choose, ← → for the dose. ${onPad ? 'Circle' : 'Esc'} to close.`, actionCaps(settings, 'flush', app.inputKind)];
}

// ---------------------------------------------------------------- the balloon blocker of the bleeding drill (scope/balloon.js)
const balloonMenu = new BalloonMenu($('balloon'), pickBalloon);
const balloonCard = {}; // what the controls last did on the balloon card

/** The balloon control (B, Name, the Balloon button): it opens the card. f: this tick's frame. */
function balloonPressed(d, f) {
  if (!d || !d.balloon || app.mode !== 'live' || d.rescue.out) return;
  if (d.phase !== 'running') { toast('Nothing is bleeding yet.', 3000); return; }
  Object.assign(balloonCard, { prevAdv: f.advance, prevPad: padMenu() });
  balloonMenu.sync(d.balloon.readout(), d.mode !== 'training');
  balloonMenu.show(...balloonHelp());
}
/** The small text under the balloon card and the cap of the control that gives the lit line, for the device used last. */
function balloonHelp() {
  if (app.inputKind === 'touch') return ['', []];
  const onPad = app.inputKind === 'pad', own = actionCaps(settings, 'balloon', app.inputKind);
  const caps = onPad && !own.length ? actionCaps(settings, 'name', 'pad') : own; // (Name opens it on a controller that has no button of its own for it)
  return [`${onPad ? '↑ ↓' : `↑ ↓ or 1 to ${BALLOON_LINES.length}`} to choose, ← → for the volume. ${onPad ? 'Circle' : 'Esc'} to close.`, caps];
}
/** A line of the balloon card was chosen, as the act it gives: do it, and say what happened or why it could not be done. */
function pickBalloon(act) {
  const d = app.drill;
  if (!d || !d.balloon || app.mode !== 'live') return;
  d.balloonWhy = '';
  if (d.act(act)) {
    toast(act === 'balloon:pass' ? 'The balloon is passed down the channel.' : act === 'balloon:out' ? 'The balloon is out of the channel.'
      : act === 'balloon:0' ? 'Deflating the balloon.' : `Inflating the balloon to ${act.slice(8)} mL.`, 3000);
    return;
  }
  toast(whyNot(d.balloonWhy, d.balloon.channelMm) || 'That cannot be done now.', 5000);
}

/** The suction on the wall, turned down for a lavage and up again: a page control, as the frames keep the pressure at the tip. */
function turnWall() {
  const { fullMmHg: { value: full }, lowMmHg: { value: low } } = LAVAGE;
  app.wallMmHg = app.wallMmHg === low ? full : low;
  toast(`Wall suction ${app.wallMmHg} mmHg${app.wallMmHg === low ? ': the button right down now stays in the range for a lavage' : ''}`, 2500);
}

/** Seal the specimen pot and take the next one. */
function sealPot() {
  const d = app.drill, T = d && d.care.trap;
  if (!d || app.mode !== 'live' || d.phase !== 'running') return;
  if (!T.on) { toast(`The specimen pots come into use with the first aliquot of saline (${LAVAGE.aliquots.value[0]} mL or more).`, 4000); return; }
  const n = T.pots.length, ml = T.open ? T.open.ml : 0;
  if (d.act('pot')) toast(`Pot ${n} sealed with ${ml.toFixed(ml < 10 ? 1 : 0)} mL. ${T.open ? `Pot ${T.pots.length} is on.` : 'That was the last one.'}`, 2500);
  else toast(T.full ? `All ${n} pots are sealed.` : 'Nothing in this pot yet.', 2500);
}

// ---------------------------------------------------------------- at the bedside: the scope right out of the patient
const care = new BedsideCard($('care'), doForPatient);
const salineCard = {}; // what the controls last did on the Instill Solution menu
const carePress = {}; // what the controls last did on the card

/** The scope is out of the patient in a live run: the controls work the card, and the jaw thrust, until it is back in. */
function atBedside() { const d = app.drill; return !!(d && app.mode === 'live' && d.phase === 'running' && d.rescue.out); }

/** Something is asked for, from the card or with a key: the jaw thrust, which is a control of its own, or one of ACTS (scope/rescue.js). */
function doForPatient(id) {
  const d = app.drill;
  if (!d || app.mode !== 'live') return;
  if (id === 'jaw') { composer.jaw = !composer.jaw; return; }
  if (!d.act(id)) return;
  if (id === 'wipe') care.sel = 'in';
  if (id === 'help' && !d.rescue.now) toast('Help is on its way.', 2500);
  if (id === 'prongs') toast(d.rescue.prongs ? `Oxygen by nasal prongs: ${d.rescue.prongs} L/min` : 'Oxygen off', 2500);
}

/** The scope's own angle of view for a run, which goes in from over the face where it starts at the mouth. */
function beginView(d) { scopeView.setFov(v(d.preset.fov_deg) || 120); scopeView.bedside.begin(d.start === 'mouth'); }

function startReplay(buffer) {
  let rp;
  try { rp = readReplay(buffer); } catch (err) { toast('Not a replay file from this simulator'); return; }
  const h = rp.header;
  const go = () => {
    app.drill = new ReachDrill({ airway: app.airway, sdf: app.sdf, scopes: app.data.scopes, scoring: app.data.scoring, ...optionsOf(h) });
    app.shownTarget = undefined;
    hud.setTarget(planLine(app.drill, false));
    closeNamer(); saline.reset(app.drill.bleed ? BLEED_CHOICES : CHOICES); balloonMenu.reset();
    beginView(app.drill);
    app.mode = 'replay';
    setAllAids(true); // a replay is for review: every aid on (the next run sets them for its mode again)
    app.uiMode = null;
    app.replay = new ReplaySource(rp);
    app.replayHeader = h;
    app.replaySpeed = 1;
    composer.reset();
    showOverlay(null);
    $('replay-bar').hidden = false;
    setReplaySpeed(1);
  };
  const tag = h.anatomyPreset;
  if (tag && !(app.privatePreset && app.privatePreset.info.fingerprint === tag.fingerprint)) {
    toast(`This replay was made on a private airway (file ${tag.fingerprint}). Load that file on the start screen (Anatomy), then watch it again.`);
    return;
  }
  const wasPrivate = app.anatomy.mode === 'private';
  const mouth = h.start === 'mouth';
  if (mouth && !app.data.upper) { toast('This replay starts at the mouth, and the upper airway file did not load: reload the page and try again.'); return; }
  const same = app.meshReady && !!tag === wasPrivate && JSON.stringify(h.variants || []) === JSON.stringify(app.variants) && mouth === !!app.builtUpper;
  if (tag) app.anatomy = { mode: 'private', used: true };
  else if (!same) app.anatomy = { mode: (h.variants || []).length ? 'custom' : 'reference', used: true };
  const thisAnatomy = activeTable().version;
  if (h.versions && h.versions.scopes && h.versions.scopes !== app.data.scopes.version) toast(`Replay made with scopes ${h.versions.scopes}; this build has ${app.data.scopes.version}, so it may differ`);
  else if (h.versions && h.versions.anatomy && h.versions.anatomy !== thisAnatomy) toast(`Replay made with anatomy ${h.versions.anatomy}; this build has ${thisAnatomy}, so it may differ`);
  else if (mouth && (h.versions || {}).upper !== app.data.upper.version) toast(`Replay made with upper airway ${(h.versions || {}).upper || '0.1.0'}; this build has ${app.data.upper.version}, so it may differ`);
  else if (mouth && before020(h.sim)) toast(`Replay made with version ${h.sim}: fluid in the throat and a laryngospasm go differently since 0.20.0, so it may differ`);
  else if (h.moves && !(h.overrides && h.overrides.motion)) toast(`Replay made with version ${h.sim}: breathing and the heartbeat move the airways differently since 0.23.1, so it may differ`);
  else if (!(h.overrides && h.overrides.oxygen)) toast(`Replay made with version ${h.sim}: SpO\u2082 with fluid in the lung goes differently since 0.27.0, so it may differ`);
  else if (h.overrides.oxygen.endsSpo2 === undefined) toast(`Replay made with version ${h.sim}: a run now ends at 71% SpO\u2082, or 85% where fluid in the lung is pulling it down, in place of 70%, so it may differ`);
  if (same) go(); else rebuildAnatomy(h.variants || [], mouth).then(go);
}

/** Whether a version of the simulator is older than 0.20.0. */
const before020 = (sim) => { const [a, b] = String(sim || '0.0').split('.').map(Number); return a === 0 && b < 20; };

function setReplaySpeed(s) {
  app.replaySpeed = s;
  for (const b of document.querySelectorAll('#replay-bar [data-speed]')) b.classList.toggle('on', Number(b.dataset.speed) === s);
}

// ---------------------------------------------------------------- overlays (start, pause, summary)
function showOverlay(name) {
  app.overlay = name;
  padMenuUi.reset(); // each time an overlay opens, the controller starts at its default button
  for (const id of ['start', 'pause', 'summary']) $(id).hidden = id !== name;
}

/** Open the start screen, filled in with the choices as they stand. */
function openStart() {
  buildStart(app, {
    describeAnatomy, describePrivate, connectButton: setConnectButton,
    watch: async (id) => {
      const buf = await loadReplay(id).catch(() => null);
      if (buf) startReplay(buf); else toast('That replay is no longer stored (the last 50 are kept)');
    },
  });
  showOverlay('start');
}

/** A fresh seed for the next random airway (the clock, never Math.random, so runs stay reproducible from it). */
function freshSeed() { return newSeedString((Date.now() ^ Math.round(performance.now() * 1000)) >>> 0); }

/** Variant labels for the summary and the start screen. */
function describeAnatomy(ids) {
  if (!ids || !ids.length) return 'Commonest pattern in every lobe';
  const byId = Object.fromEntries(app.data.table.variants.map((x) => [x.id, x]));
  return ids.map((id) => (byId[id] ? byId[id].label : id)).join('; ');
}

let starting = false;
async function startFromMenu() {
  if (starting) return;
  starting = true;
  try {
    const set = readStart(!!app.data.upper), mode = $('start-anatomy').value, { startWhere } = set;
    if (mode === 'private' && !app.privatePreset) { toast('Load the airway file first (Anatomy: Load file)'); return; }
    let changed = Object.keys(set).some((k) => set[k] !== app[k]) || startWhere === 'lost' || app.mode !== 'live' || !app.drill || app.drill.phase !== 'ready';
    Object.assign(app, set);
    try { localStorage.setItem('bronchsim.prefs', JSON.stringify({ presetId: set.presetId, approach: set.approach, mode: set.runMode, drill: set.drillType, sideFirst: set.sideFirst, balCase: set.balCase, targets: set.targetChoice, bleed: set.bleedMode, startWhere, secretions: set.secretions, coughs: set.coughs, moves: set.moves, lignocaine: set.lignocaine, spasm: set.spasm, throat: set.throat, anatomy: ['random', 'private'].includes(mode) ? mode : 'reference' })); } catch { /* private mode */ }
    let variants = app.variants;
    if (mode === 'reference' || mode === 'private') variants = [];
    else if (mode === 'random' && (app.anatomy.mode !== 'random' || app.anatomy.used)) {
      app.seed = freshSeed();
      variants = drawAnatomy(app.data.table, app.seed).variants;
      changed = true;
    }
    app.anatomy = { mode, used: mode === 'random' };
    const wantUpper = startWhere === 'mouth';
    if (activeTable() !== app.builtTable || JSON.stringify(variants) !== JSON.stringify(app.variants) || wantUpper !== app.builtUpper) { showOverlay(null); await rebuildAnatomy(variants, wantUpper); changed = true; }
    if (changed && startWhere === 'lost') { toast('Placing the scope somewhere in the airways…'); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30))); }
    if (changed) newRun();
    else if (app.runMode === 'training' || app.drillType === 'name-as-you-go') setAllAids(false); // aids peeked at before the start go back
    showOverlay(null);
  } finally { starting = false; }
}

/** Open the results page on a run's summary. original: the summary kept in the replay just watched, if it was one. */
function showSummary(s, original = null) {
  const replay = app.mode === 'replay', h = app.replayHeader, mode = app.anatomy.mode, info = app.privatePreset && app.privatePreset.info;
  fillResults(s, {
    map: resultsMap, airway: app.airway, path: app.drill ? app.drill.path : [], drops: gfx.drops, replay, original, last: !!app.last,
    anatomy: replay ? (h && h.anatomyPreset ? describePrivate(info) : describeAnatomy(h && h.variants)) : mode === 'private' ? describePrivate(info)
      : `${mode === 'random' ? `Random (seed ${app.seed}): ` : mode === 'custom' ? 'Chosen: ' : ''}${describeAnatomy(app.variants)}`,
  });
  showOverlay('summary');
  // open at the top (it kept the last run's scroll position, feedback 21/12/2026)
  const card = $('summary').querySelector('.card');
  if (card) { card.scrollTop = 0; requestAnimationFrame(() => { card.scrollTop = 0; }); }
}

function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

// ---------------------------------------------------------------- leaving a run that is not saved
/** A live run that has started and not finished: leaving it loses it (runs are saved when they finish). */
function unsavedRun() {
  const d = app.drill;
  return !!(d && app.mode === 'live' && (d.phase === 'running' || d.phase === 'paused') && d.ticks > 0);
}

/**
 * Finish from the menu. In the bleeding drill, with the bleeding still going, ask first: the scenario is not over (a clot can
 * look settled for a while, and a run that was never watched to its end teaches nothing). Keep going resumes the run.
 */
function finishAsked() {
  const d = app.drill;
  if (!d || app.mode !== 'live' || !d.bleed || !d.bleed.going || d.phase === 'finished' || app.dialog) { finishRun(); return; }
  const box = $('bleed-ask');
  app.dialog = 'bleed-ask';
  box.hidden = false;
  const done = () => { box.hidden = true; app.dialog = null; for (const b of ['bleed-ask-keep', 'bleed-ask-finish']) $(b).onclick = null; };
  $('bleed-ask-finish').onclick = () => { done(); finishRun(); };
  $('bleed-ask-keep').onclick = () => { done(); if (app.drill.phase === 'paused') togglePause(false); else showOverlay(null); };
  $('bleed-ask-keep').focus();
}

/** Ask before discarding a started run. choices: run `discard` on Discard; Finish and save shows the summary. */
function confirmLeave(discard, what = 'leave') {
  if (!unsavedRun()) { discard(); return; }
  if (app.drill.phase === 'running') app.drill.pause();
  const box = $('confirm');
  $('confirm-text').textContent = `This run has started and is not saved yet (runs are saved when they finish). ${what === 'restart' ? 'Restart' : 'Leave'} and discard it?`;
  const back = app.overlay;
  app.dialog = 'confirm';
  box.hidden = false;
  const done = () => { box.hidden = true; app.dialog = null; for (const b of ['confirm-discard', 'confirm-save', 'confirm-cancel']) $(b).onclick = null; };
  $('confirm-discard').onclick = () => { done(); discard(); };
  $('confirm-save').onclick = () => { done(); finishAsked(); };
  $('confirm-cancel').onclick = () => { done(); showOverlay(back === 'start' ? 'pause' : back || 'pause'); };
  $('confirm-cancel').focus();
}

window.addEventListener('beforeunload', (e) => {
  if (!unsavedRun()) return;
  e.preventDefault();
  e.returnValue = ''; // the browser shows its own "leave site?" message
});

function wireOverlays() {
  $('start-go').addEventListener('click', startFromMenu);
  $('start-private-load').addEventListener('click', () => $('start-private-file').click());
  $('start-private-file').addEventListener('change', async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    if (f.size > 2e6) { toast('That file is too large to be an airway preset'); return; }
    // a newly loaded file is a new table, so the next start rebuilds the airway from it
    if (usePresetText(await f.text(), f.name, true)) toast(`Airway file loaded (${app.privatePreset.info.branches} branches)`);
    if (app.refreshStartNote) app.refreshStartNote();
  });
  $('start-private-forget').addEventListener('click', () => {
    forgetPreset();
    if (app.anatomy.mode === 'private') app.anatomy = { mode: 'reference', used: false }; // the next start builds it
    $('start-anatomy').value = 'reference';
    toast('This browser no longer keeps the airway file');
    if (app.refreshStartNote) app.refreshStartNote();
  });
  $('start-connect').addEventListener('click', () => hud.connectBtn.click());
  $('pause-resume').addEventListener('click', () => togglePause(false));
  $('pause-finish').addEventListener('click', finishAsked);
  $('sum-map-left').addEventListener('click', () => resultsMap.turn(-30));
  $('sum-map-right').addEventListener('click', () => resultsMap.turn(30));
  $('pause-restart').addEventListener('click', () => confirmLeave(() => { newRun(); showOverlay(null); }, 'restart'));
  $('pause-menu').addEventListener('click', () => confirmLeave(() => { newRun(); openStart(); }));
  $('pause-controls').addEventListener('click', openControls);
  $('pause-graphics').addEventListener('click', openGraphics);
  $('pause-sound').addEventListener('click', openSound);
  $('sum-new').addEventListener('click', () => { newRun(); showOverlay(null); });
  $('sum-menu').addEventListener('click', () => { newRun(); openStart(); });
  $('sum-download').addEventListener('click', () => app.last && download(`bronchsim-run-${stamp()}.bsrp`, app.last.buffer, 'application/octet-stream'));
  $('sum-watch').addEventListener('click', () => app.last && startReplay(app.last.buffer));
  for (const b of document.querySelectorAll('#replay-bar [data-speed]')) b.addEventListener('click', () => setReplaySpeed(Number(b.dataset.speed)));
  $('replay-stop').addEventListener('click', () => { newRun(); showOverlay(null); });
  $('btn-menu').addEventListener('click', () => {
    if (app.bench) { app.bench.end(true); return; }
    if (app.dialog) return;
    if (app.drill && app.drill.phase === 'running') togglePause(true);
    else if (app.overlay === 'pause') confirmLeave(() => { newRun(); openStart(); });
    else { openStart(); }
  });
  $('btn-help').addEventListener('click', () => $('help').toggleAttribute('hidden'));
  $('start-help').addEventListener('click', () => $('help').toggleAttribute('hidden'));
  $('btn-controls').addEventListener('click', openControls);
  $('start-controls').addEventListener('click', openControls);
  $('start-graphics').addEventListener('click', openGraphics);
  $('start-sound').addEventListener('click', openSound);
  $('ov-left').addEventListener('click', () => { overview.angle -= 30 * DEG; });
  $('ov-right').addEventListener('click', () => { overview.angle += 30 * DEG; });
  $('ov-zin').addEventListener('click', () => overview.zoomBy(1.4));
  $('ov-zout').addEventListener('click', () => overview.zoomBy(1 / 1.4));
  $('ov-fit').addEventListener('click', () => overview.zoomReset());
  $('ov-auto').addEventListener('click', () => { settings.map.autoZoom = !settings.map.autoZoom; saveSettings(settings); applySettings(); syncMapButtons(); });
  $('ov-size').addEventListener('click', () => {
    const keys = Object.keys(MAP_SIZES);
    settings.map.size = keys[(keys.indexOf(settings.map.size) + 1) % keys.length];
    saveSettings(settings); syncMapButtons();
  });
  syncMapButtons();
  $('help-close').addEventListener('click', () => { $('help').hidden = true; });
  $('bench-stop').addEventListener('click', () => { if (app.bench) app.bench.end(true); });
}

function togglePause(on) {
  if (app.bench) { app.bench.end(true); return; }
  const d = app.drill;
  if (!d) return;
  const want = on ?? (d.phase === 'running' || d.phase === 'ready');
  // also before the first move (live runs, with no card open): the menu opens and Resume goes back to the start pose
  const canPause = d.phase === 'running' || (d.phase === 'ready' && app.mode === 'live' && !app.overlay && app.meshReady);
  if (want && canPause) {
    closeNamer();
    d.pause();
    $('pause-finish').textContent = d.mode === 'training' ? 'Finish and see the results' : 'Finish this run';
    $('pause-finish').hidden = !d.started; // nothing to finish yet
    showOverlay('pause');
  }
  else if (!want && d.phase === 'paused') { d.resume(); showOverlay(null); }
}

/** Switch one training aid. quiet: set by the mode (not the trainee), so it is not counted as use. */
function setAid(name, on, quiet = false) {
  const was = !!app.ui[name];
  app.ui[name] = !!on;
  if (name === 'labels') hud.labelsOn = !!on;
  if (name === 'clock') hud.clockOn = !!on;
  const live = app.drill && app.mode === 'live';
  hud.fromMouth = !!(app.drill && app.drill.start === 'mouth');
  hud.setAids(app.ui, app.drill ? app.drill.mode === 'training' && live : app.runMode === 'training', namingOn());
  showLegend();
  const c = debug['aid_' + name];
  if (c) c.checked = !!on;
  const d = app.drill;
  if (!quiet && on && !was && app.aidUse && d && app.mode === 'live' && d.phase !== 'finished') app.aidUse[name].on++;
}

function savePhysics() {
  try {
    const { physics, fluid, motion, oxygen } = app.overrides;
    if (physics || fluid || motion || oxygen) localStorage.setItem(TUNING_KEY, JSON.stringify({ ...(physics ? { physics } : {}), ...(fluid ? { fluid, pace: PACE } : {}), ...(motion ? { motion } : {}), ...(oxygen ? { oxygen } : {}) }));
    else localStorage.removeItem(TUNING_KEY);
  } catch { /* private mode */ }
}

function wireDebug() {
  debug.on('apply-scope', (o) => {
    app.overrides = {
      ...(o.rigidTipMm != null ? { rigidTipMm: o.rigidTipMm } : {}), ...(o.bendingMm != null ? { bendingMm: o.bendingMm } : {}),
      ...(app.overrides.physics ? { physics: app.overrides.physics } : {}),
      ...(app.overrides.fluid ? { fluid: app.overrides.fluid } : {}),
      ...(app.overrides.motion ? { motion: app.overrides.motion } : {}),
      ...(app.overrides.oxygen ? { oxygen: app.overrides.oxygen } : {}),
    };
    app.approach = o.approach;
    newRun();
    if (!app.drill) return; // nothing built yet
    toast(`Scope: rigid tip ${v(app.drill.preset.rigid_tip_mm)} mm, bending section ${v(app.drill.preset.bending_section_mm)} mm, ${app.approach === 'head' ? 'head end' : 'front'} approach`);
  });
  debug.on('gyro', (o) => {
    if (o.enabled != null) settings.gyro.enabled = o.enabled;
    if (o.gain != null) settings.gyro.gain = o.gain;
    if (o.deadZoneDeg != null) settings.gyro.deadZoneDeg = o.deadZoneDeg;
    saveSettings(settings); applySettings();
    refreshDevices();
  });
  debug.on('controller-log', () => {
    if (!padLog.size) { toast('Nothing in the log yet: connect a DualSense by USB.'); return; }
    download(`dualsense-log-${stamp()}.csv`, padLog.csv(), 'text/csv');
  });
  debug.on('markers', (o) => {
    if (o === 'reset') settings.markers = { ...MARKER_DEFAULTS };
    else Object.assign(settings.markers, o);
    saveSettings(settings);
    if (app.drill) app.drill.setMarkerSettings(settings.markers);
    aimCue.t = 1; // re-check the rings at once
    if (o === 'reset') rebuildDebug();
  });
  debug.on('feel', (o) => {
    if (o.wheelS != null) settings.wheel.smoothingS = o.wheelS;
    if (o.viewS != null) settings.view.smoothingS = o.viewS;
    if (o.keyRampS != null) settings.keyboard.rampS = o.keyRampS;
    if (o.keyRampStart != null) settings.keyboard.rampStart = o.keyRampStart;
    saveSettings(settings); applySettings();
  });
  debug.on('physics', ({ key, value }) => {
    const def = presetPhysics(app.data.scopes, app.presetId)[key];
    const phys = { ...(app.overrides.physics || {}) };
    if (value == null || value === def) delete phys[key]; else phys[key] = value;
    app.overrides = { ...app.overrides, physics: phys };
    if (!Object.keys(phys).length) delete app.overrides.physics;
    savePhysics();
    if (app.drill && app.mode === 'live') app.drill.tune({ [key]: value ?? def });
  });
  debug.on('physics-reset', () => {
    delete app.overrides.physics;
    savePhysics();
    if (app.drill && app.mode === 'live') app.drill.tune(presetPhysics(app.data.scopes, app.presetId));
    rebuildDebug();
    toast('Physics back to the values in scopes.json');
  });
  debug.on('fluid', ({ key, value }) => {
    const fluid = { ...(app.overrides.fluid || {}) };
    if (value === fluidDefaults()[key]) delete fluid[key]; else fluid[key] = value;
    app.overrides = { ...app.overrides, fluid };
    if (!Object.keys(fluid).length) delete app.overrides.fluid;
    savePhysics();
    if (app.drill && app.mode === 'live') app.drill.tuneFluid({ [key]: value });
  });
  debug.on('motion', ({ key, value }) => {
    const motion = { ...(app.overrides.motion || {}) };
    if (value === MOTION[key]) delete motion[key]; else motion[key] = value;
    app.overrides = { ...app.overrides, motion };
    if (!Object.keys(motion).length) delete app.overrides.motion;
    savePhysics();
    if (app.drill && app.mode === 'live') app.drill.tuneMotion({ [key]: value });
  });
  debug.on('oxygen-open', openOxygen);
  debug.on('lever-hold', (on) => { settings.sticks.leverHold = !!on; saveSettings(settings); applySettings(); });
  debug.on('rumble', (on) => { settings.rumble.enabled = on; saveSettings(settings); applySettings(); if (!on) ds.rumble(0, performance.now()); });
  debug.on('capture', () => {
    if (!ds.connected) { toast('Connect the DualSense first'); return; }
    ds.startCapture();
    toast('Capturing: move the sticks and tilt the controller for 1 s');
    setTimeout(() => download(`dualsense-capture-${stamp()}.json`, JSON.stringify(ds.takeCapture()), 'application/json'), 1000);
  });
  debug.on('wireframe', (on) => scopeView.setWireframe(on));
  debug.on('lens-drops', (on) => { gfx.drops = on; saveGraphics(gfx); applyGraphics(); });
  debug.on('put-mucus', (what) => { if (app.drill && app.mode === 'live') app.drill.tuneFluid({ put: what }); });
  debug.on('lens-dirty', (what) => { if (app.drill) app.drill.care.dirty(what); });
  debug.on('aid', ({ name, on }) => setAid(name, on));
  debug.on('variants', async (ids) => {
    app.anatomy = { mode: ids.length ? 'custom' : 'reference', used: false };
    await rebuildAnatomy(ids); newRun(); toast(ids.length ? `Variants: ${ids.join(', ')}` : 'Reference tree');
  });
  debug.on('export-replay', () => { if (app.last) download(`bronchsim-run-${stamp()}.bsrp`, app.last.buffer, 'application/octet-stream'); else toast('Finish a run first'); });
  debug.on('load-replay', async (file) => startReplay(await file.arrayBuffer()));
  debug.on('verify-replay', () => {
    if (!app.last) { debug.verifyOut.textContent = 'Finish a run first.'; return; }
    const t0 = performance.now();
    const { drill } = rerunReplay(app.last.buffer, {
      buildAirway: (vars, o = {}) => (JSON.stringify(vars) === JSON.stringify(app.variants) && !!o.upper === !!app.builtUpper ? { airway: app.airway, sdf: app.sdf }
        : (() => { const a = airwayFromTable(activeTable(), vars); return { airway: a, sdf: new AirwaySDF(a, { upper: o.upper && app.data.upper ? new UpperAirway(a, app.data.upper) : null }) }; })()),
      scopes: app.data.scopes, scoring: app.data.scoring,
    });
    const h = drill.rod.stateHash();
    const ok = h === app.last.hash;
    debug.verifyOut.textContent = `${ok ? 'Identical' : 'DIFFERENT'}: state hash ${h} vs ${app.last.hash}, ${drill.ticks} ticks re-run in ${(performance.now() - t0).toFixed(0)} ms.`;
  });
  debug.on('hash', () => { debug.hashOut.textContent = app.drill ? app.drill.rod.stateHash() : ''; });
}

// ---------------------------------------------------------------- the speed test
/** The same run at each preset, one after another (drills/benchmark.js), then the start screen with the results in the Graphics window. */
async function speedTest() {
  if (app.bench) return;
  const was = { anatomy: app.anatomy, variants: app.variants }, fits = app.meshReady && app.builtTable === app.data.table && !app.variants.length && !app.builtUpper;
  const names = Object.keys(PRESETS), times = {};
  let stopped = false;
  app.bench = { run: null, end: () => { stopped = true; } };
  app.drill = null; app.replay = null; app.replayHeader = null;
  app.mode = 'replay'; // (nothing in it is kept, and the controls do not reach the scope)
  closeNamer(); hud.setTarget(null); showOverlay(null);
  $('replay-bar').hidden = true;
  $('bench').hidden = false;
  try {
    // always the reference airway from the trachea, whatever was chosen for the runs
    if (!fits) { app.anatomy = { mode: 'reference', used: true }; await rebuildAnatomy([], false); }
    setAllAids(true);
    app.uiMode = null; // (the next run sets the aids for its mode again)
    for (let i = 0; i < names.length && !stopped; i++) {
      const name = names[i], B = app.bench;
      Object.assign(B, { i, name, meter: new FrameMeter() });
      benchSays();
      applyGraphics(PRESETS[name]);
      await scopeView.prepare();
      if (stopped) break;
      const run = new BenchRun({ airway: app.airway, sdf: app.sdf, scopes: app.data.scopes, scoring: app.data.scoring });
      app.drill = run.drill;
      beginView(run.drill);
      await new Promise((done) => { B.end = (stop) => { stopped = stop; B.run = null; app.drill = null; done(); }; B.run = run; });
      B.end = () => { stopped = true; };
      times[name] = B.meter.result();
    }
  } finally {
    app.bench = null; app.drill = null; app.mode = 'live';
    $('bench').hidden = true;
    if (!fits) { app.anatomy = was.anatomy; app.variants = was.variants; app.builtTable = null; app.meshReady = false; } // (Start builds that airway again)
    applyGraphics();
    openStart();
  }
  openGraphics();
  graphics.tested(stopped ? null : times);
}

/** One tick of it: nothing reaches the scope but the script; Esc or Options stops it. */
function benchTick() {
  const B = app.bench, snap = composer.save(), f = composer.tick(STEP);
  composer.restore(snap); composer.cancelNeutral();
  if (f.buttons & BTN.pause) { B.end(true); return; }
  if (!B.run) return;
  B.run.tick();
  if (B.run.done) B.end(false);
}

/** Once a frame: it counts from the fifth second of each run. */
function benchFrame(now) {
  const B = app.bench;
  if (B.run && B.run.counting) B.meter.add(now); else if (B.meter) B.meter.skip();
  if (B.run) benchSays();
}

function benchSays() {
  const B = app.bench, left = B.run ? Math.ceil(BENCH.seconds - B.run.s) : null;
  const text = `Speed test ${B.i + 1} of ${Object.keys(PRESETS).length}: ${PRESET_NAMES[B.name]}${left === null ? '' : `, ${left} s left, ${B.run.counting ? `${Math.round(fps)} frames a second` : 'settling'}`}`;
  if ($('bench-text').textContent !== text) $('bench-text').textContent = text;
}

// ---------------------------------------------------------------- the loop
let lastT = performance.now(), acc = 0, physMs = 0, fps = 60, fpsAcc = 0, fpsN = 0, dbgAcc = 0;

function tick() {
  if (app.bench) { benchTick(); return; }
  const d = app.drill;
  const snap = composer.save();
  const f = composer.tick(STEP);
  if (app.wallMmHg) f.suction = quant((f.suction * app.wallMmHg) / LAVAGE.fullMmHg.value);
  const salineHeld = (f.buttons & BTN.flush) !== 0, salinePress = salineHeld && !pushes.was;
  pushes.was = salineHeld;
  const sprayHeld = (f.buttons & BTN.spray) !== 0;
  if (sprayHeld && !pushes.spray && d && app.mode === 'live' && d.channelFull) toast(CHANNEL_FULL, 4500);
  pushes.spray = sprayHeld;
  const shut = !!(d && app.mode === 'live' && d.channelFull);
  if (shut !== app.shut) { app.shut = shut; showLegend(); } // the legend dims the flush and the lignocaine while the catheter is in
  if ((ds.connected && ds.active()) || (pad.connected && pad.active())) noteInput('pad');
  // a menu or overlay is open: the controller works it (D-pad or left stick, Cross, Circle, right stick to scroll)
  // and nothing reaches the scope; Options or Esc still resumes from the pause menu
  const mctx = menuContext();
  padMenuUi.update(mctx, mctx ? padMenu() : null, STEP, app.inputKind === 'pad');
  if (mctx) {
    composer.restore(snap); composer.cancelNeutral();
    if ((f.buttons & BTN.pause) && app.overlay === 'pause' && !app.dialog) togglePause(false);
    return;
  }
  if (app.dialog) { composer.restore(snap); return; }
  if (saline.open) {
    // the same as with the choices card below, but suction goes on
    composer.restore(snap); composer.cancelNeutral();
    if (!d || app.mode !== 'live' || d.rescue.out || !(d.phase === 'running' || d.phase === 'ready')) { saline.close(); return; }
    const k = cardPress(salineCard, f);
    if (f.buttons & BTN.pause || k === 'close') saline.close();
    else if (salinePress) saline.pick(); // nothing else gives it: a number key or the stick only lights a line
    else if (k === 'up' || k === 'down') saline.move(k === 'up' ? -1 : 1);
    else if (k === 'left' || k === 'right') saline.nudge(k === 'right' ? 1 : -1);
    if (d.phase === 'running') advanceRun(d, { ...holding(snap), suction: f.suction });
    return;
  }
  if (balloonMenu.open) {
    // the same as the Instill Solution menu, suction on: the control that opened the card gives the line that is lit, and nothing else does
    composer.restore(snap); composer.cancelNeutral();
    if (!d || app.mode !== 'live' || d.rescue.out || !d.balloon || d.phase !== 'running') { balloonMenu.close(); return; }
    const k = cardPress(balloonCard, f);
    if (f.buttons & BTN.pause || k === 'close') balloonMenu.close();
    else if (f.buttons & (BTN.balloon | BTN.name)) balloonMenu.pick();
    else if (k === 'up' || k === 'down') balloonMenu.move(k === 'up' ? -1 : 1);
    else if (k === 'left' || k === 'right') balloonMenu.nudge(k === 'right' ? 1 : -1);
    if (d.phase === 'running') { balloonMenu.sync(d.balloon.readout(), d.mode !== 'training'); advanceRun(d, { ...holding(snap), suction: f.suction }); }
    return;
  }
  if (app.namer) {
    // the choices card is open: the scope holds still (the clock runs on), and the controls choose instead; a
    // mapped button pressed on the card does nothing to the scope (Circle is lever to neutral by default: its ease
    // back to neutral would otherwise start after the card closed, feedback 20/12/2026)
    composer.restore(snap); composer.cancelNeutral();
    namerInput(f);
    if (d && d.phase === 'running' && app.mode === 'live') advanceRun(d, holding(snap));
    return;
  }
  if (atBedside()) { // the same with the scope out of the patient, but for the jaw thrust and the call for help
    const jaw = composer.jaw;
    composer.restore(snap); composer.jaw = jaw; composer.cancelNeutral();
    if (f.buttons & BTN.pause) { togglePause(true); return; }
    if (f.buttons & BTN.help) doForPatient('help');
    if (f.buttons & BTN.oxygen) doForPatient('prongs');
    const k = cardPress(carePress, f);
    if (care.shown && care.now.out) { if (k === 'select') care.pick(); else if (k === 'up' || k === 'down') care.move(k === 'up' ? -1 : 1); }
    advanceRun(d, holding(composer.save()));
    return;
  }
  const b = f.buttons;
  if (b & BTN.name) { if (d && d.balloon) balloonPressed(d, f); else if (potsOn() && !d.naming) sealPot(); else openNamer(); }
  else if (b & BTN.balloon) balloonPressed(d, f);
  if (b & BTN.pot) sealPot();
  if (b & BTN.vacuum) turnWall();
  if (b & BTN.labels) setAid('labels', !app.ui.labels);
  if (b & BTN.overview) setAid('overview', !app.ui.overview);
  if (b & BTN.clock) setAid('clock', !app.ui.clock);
  if (b & BTN.tracker) setAid('tracker', !app.ui.tracker);
  if (b & BTN.where) setAid('where', !app.ui.where);
  if (b & BTN.help) { if (d && d.spasm) doForPatient('help'); else toast('Calling for help only does something with laryngospasm switched on (start screen).', 5000); }
  if (b & BTN.oxygen) doForPatient('prongs');
  if (b & BTN.pause) {
    if (app.overlay === 'pause') togglePause(false);
    else if (d && (d.phase === 'running' || d.phase === 'ready')) togglePause(true);
  }
  const blocked = !d || !app.meshReady || app.overlay === 'start' || app.overlay === 'summary' || d.phase === 'paused' || d.phase === 'finished';
  if (app.mode === 'replay') {
    composer.restore(snap);
    if (blocked) return;
    const rf = app.replay.next();
    if (!rf) { d.finish(); onFinished(); return; }
    d.tick(rf);
    coughSound(d);
    targetTick(d);
    return;
  }
  if (blocked) { composer.restore(snap); return; }
  if (salinePress) { Object.assign(salineCard, { prevAdv: f.advance, prevPad: padMenu() }); salinePressed(d); }
  // the control itself pushes nothing: the menu gives the line, with its dose, as an act (0.32.3)
  let frame = { ...f, buttons: f.buttons & ~BTN.flush }, injected = false;
  // test hook: frames pushed into app.inject (from the console or the headless check) drive the scope instead
  if (app.inject && app.inject.length) {
    const g = app.inject.shift();
    frame = { advance: quant(g.advance), roll: quant(g.roll), lever: quant(g.lever), suction: quant(g.suction || 0), buttons: g.buttons || 0 };
    injected = true;
  }
  if (frame.buttons & BTN.jaw && !d.jawMatters) {
    composer.jaw = false;
    frame = { ...frame, buttons: frame.buttons & ~BTN.jaw };
    toast('A jaw thrust only does something from the mouth, with laryngospasm or a relaxed throat switched on (start screen).', 5000);
  }
  advanceRun(d, frame);
  if (injected && !app.inject.length) {
    app.injectDone = { hash: d.rod.stateHash(), ticks: d.ticks };
    composer.roll = frame.roll; composer.lever = frame.lever;
  }
}

/** The scope held still where it is, with the jaw thrust kept as it is. */
const holding = (at) => ({ advance: 0, roll: quant(at.roll), lever: quant(at.lever), suction: 0, buttons: at.jaw ? BTN.jaw : 0 });

/** One tick of a live run, and what the page makes of it. */
function advanceRun(d, frame) {
  d.tick(frame);
  coughSound(d);
  gateTick(d, frame);
  targetTick(d);
  lensNotes(d);
  patientNotes(d);
  bleedNews(d); // (after the patient's: one toast shows at a time, and a cue to call for help is the one to keep)
  if (d.phase === 'running' && app.aidUse) for (const [name] of AIDS) if (app.ui[name]) app.aidUse[name].s += STEP;
  if (d.phase === 'finished') onFinished();
  else if (d.rescue.ends) { $('toast').hidden = true; finishRun(); } // the anaesthetic or emergency team has taken over
}

// The canvases stop above the bottom bar, so no opaque element covers them (an occluded strip of a WebGL canvas
// can come out transparent in some compositors).
function canvasSize() {
  const bar = $('bottom').offsetHeight || 0;
  return { W: window.innerWidth, H: Math.max(100, window.innerHeight - bar), bar };
}

/** Where the picture, the outside view and the learning points go this frame (ui/layout.js), and the panel's folds. */
function layout() {
  const { W, H, bar } = canvasSize();
  const tall = document.body.classList.contains('tall'), hudEl = $('hud'), dbg = $('debug');
  if (!hud.fitted) hud.fit(tall ? Math.max(H - W - 200, H * 0.12) : null);
  const at = arrange({
    W, H, tall, panel: tall ? hudEl.offsetHeight : hudEl.offsetWidth,
    map: app.ui.overview && !care.shown ? (MAP_SIZES[settings.map.size] || MAP_SIZES.m)[1] : 0, learn: !!app.ui.learn || care.shown, // (the bedside card takes both their places)
    left: !tall && dbg && !dbg.hidden ? dbg.offsetWidth : 0, // the debug panel sits along the left edge
  });
  const css = document.documentElement.style, seen = `${at.circle.cx} ${tall && hudEl.offsetHeight} ${JSON.stringify(at.learn)}`;
  if (seen !== layout.seen) {
    layout.seen = seen;
    css.setProperty('--picx', `${at.circle.cx}px`);
    css.setProperty('--hudh', `${tall ? hudEl.offsetHeight : 0}px`);
    if (at.learn) for (const id of ['learn', 'care']) {
      const l = $(id).style;
      l.left = `${at.learn.x}px`; l.top = `${at.learn.y}px`; l.width = `${at.learn.w}px`; l.maxHeight = `${at.learn.h}px`;
    }
  }
  return { W, H, bar, circle: at.circle, ov: at.ov };
}

function resize() {
  document.body.classList.toggle('tall', isTall(window.innerWidth, window.innerHeight));
  fitLegend();
  hud.fitted = false;
  const { W, H } = canvasSize();
  renderer.setSize(W, H, false);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const dpr = renderer.getPixelRatio();
  overlay.width = Math.round(W * dpr); overlay.height = Math.round(H * dpr);
  overlay.style.width = W + 'px'; overlay.style.height = H + 'px';
}
window.addEventListener('resize', resize);
// the bar takes as many rows as the legend needs; the panels stand on it and the canvases stop above it
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--bar', `${$('bottom').offsetHeight}px`);
  resize();
}).observe($('bottom'));

function draw(dt) {
  const d = app.drill;
  const L = layout();
  const dpr = renderer.getPixelRatio();
  octx.setTransform(1, 0, 0, 1, 0, 0);
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (!d || !app.meshReady) { renderer.setClearColor(0x0b0d10, 1); renderer.clear(); return; }
  const ro = d.readout(), R = d.rescue, tip = smoothedLens(d.lens, dt);
  const lens = scopeView.stepOut(dt, tip, () => mouthOf(d), { out: R.out && !R.returning, wipes: R.wipes, jaw: ro.jaw, mask: R.mask, prongs: R.prongs, spo2: ro.spo2, breath: d.patient.breathOut }), inside = lens === tip;
  scopeView.setPose(lens.pos, lens.fwd, lens.up, inside ? d.patient.look.jolt : undefined);
  scopeView.setPatient(d.patient);
  scopeView.setCare(d.care, gfx.drops); // the saline, the suction and what is on the lens
  scopeView.setBalloon(ro.balloon); // the balloon blocker on its catheter
  scopeView.updateExposure(app.sdf, lens.pos, lens.fwd, lens.up, dt);
  scopeView.setMarkers(inside ? namingMarkers(d, dt) : [], settings.markers);
  scopeView.render({ cx: L.circle.cx * dpr, cy: L.circle.cy * dpr, r: L.circle.r * dpr }, dt);
  if (L.ov) {
    overview.updateRod(d.rod);
    overview.setFocus(d.scorer.live.branch, dt);
    overview.render(L.ov);
    const oc = $('ov-ctl');
    oc.hidden = false;
    oc.style.left = `${L.ov.x}px`;
    oc.style.width = `${L.ov.w}px`;
    oc.style.bottom = `${L.bar + L.ov.y + L.ov.h - oc.offsetHeight}px`;
  } else $('ov-ctl').hidden = true;
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (L.ov) drawOrientation(octx, { x: L.ov.x, y: L.H - L.ov.y - L.ov.h, w: L.ov.w, h: L.ov.h }, overview.angle, { size: 13 });
  if (inside) hud.drawOverlay(octx, app.airway, app.sdf, d.scorer, lens, L.circle, scopeView.halfFov, d.patient.heave);
  if (inside && ro.balloon) hud.drawBalloon(octx, ro.balloon, app.sdf, lens, L.circle, scopeView.halfFov, d.patient.heave, d.mode !== 'training', true);
  touch.setRescue({ jaw: d.jawMatters ? ro.jaw : null, help: d.spasm ? R.helpS !== null : null, oxygen: R.prongs, pot: potsOn(), balloon: !!d.balloon && app.mode === 'live' });
  const bed = app.mode === 'live' ? cardOf(d) : null, last = bed ? Math.max(...bed.lines.map((l) => l.n || 0)) : 0;
  care.show(bed, { pad: '↑ ↓ to choose, Cross to do it', keys: `1 to ${last}, or ↑ ↓ and Enter`, touch: '' }[app.inputKind]);
  document.body.classList.toggle('caring', care.shown); // (in the learning points' place)
  document.body.classList.toggle('bedside', care.shown && care.now.out); // (and the touch controls, which would do nothing, make way for it)
  if (!gfx.drops && ['drops', 'mucus', 'blood', 'fog'].includes(ro.lens)) ro.lens = 'clear'; // not drawn (Graphics)
  if (app.ui.learn && app.learning) hud.setLearn(upperLearning(app.learning, ro.live && ro.live.region, ro) || caseNotes(d, ro.live) || learningFor(app.learning, app.airway && app.airway.byId, ro.live && ro.live.branch));
  if (!app.bench) (d.alarm ||= new MonitorAlarm()).step(ro.t, ro.spo2);
  hud.update(ro, d, {
    alarm: app.bench ? null : d.alarm,
    replay: app.mode === 'replay', replaySpeed: app.replaySpeed, leverCmd: app.mode === 'replay' ? null : composer.lever,
    leverHold: (ds.connected && ds.lever.hold) || (pad.connected && !pad.suppressed && pad.lever.hold), clutch: !!(composer.last.buttons & BTN.clutch),
    wallMmHg: app.wallMmHg, wallKey: app.inputKind === 'keys' ? controlsFor('vacuum').keys[0] : '', potKey: potKey(),
  });
  rumble(d);
}

/** Where the face stands for the view from outside: over the mouth, or for a run that starts in the trachea in front of wherever the scope is. */
function mouthOf(d) {
  const U = d.start === 'mouth' && app.sdf.upper, turned = d.approach === 'front';
  if (U) { const e = U.entry(); return { teeth: U.incisors, into: e.dir, up: e.up, turned }; }
  const f = d.lens.fwd, up = [0, -1, 0].map((c, i) => c + f[1] * f[i]), l = Math.hypot(...up);
  return { teeth: d.lens.pos, into: f, up: up.map((c) => c / l), turned };
}

/**
 * Camera direction low-passed over the view smoothing time (display only: physics, scoring and replays use the
 * real tip). Takes the edge off single-tick flicks of the tip axis when it is squeezed in a tight bronchus.
 */
function smoothedLens(lens, dt) {
  const tau = settings.view.smoothingS;
  if (!(tau > 0.001) || !viewPose.fwd || app.mode === 'replay' && app.replaySpeed > 1) {
    viewPose.fwd = lens.fwd.slice(); viewPose.up = lens.up.slice();
    return lens;
  }
  const k = 1 - Math.exp(-dt / tau);
  const f = viewPose.fwd, u = viewPose.up;
  for (let i = 0; i < 3; i++) { f[i] += (lens.fwd[i] - f[i]) * k; u[i] += (lens.up[i] - u[i]) * k; }
  // jumps (a new run, a replay) are not smoothed
  if (f[0] * lens.fwd[0] + f[1] * lens.fwd[1] + f[2] * lens.fwd[2] < 0.5) { viewPose.fwd = lens.fwd.slice(); viewPose.up = lens.up.slice(); return lens; }
  const fl = Math.hypot(f[0], f[1], f[2]);
  for (let i = 0; i < 3; i++) f[i] /= fl;
  const dot = u[0] * f[0] + u[1] * f[1] + u[2] * f[2];
  for (let i = 0; i < 3; i++) u[i] -= dot * f[i];
  const ul = Math.hypot(u[0], u[1], u[2]) || 1;
  for (let i = 0; i < 3; i++) u[i] /= ul;
  return { pos: lens.pos, fwd: f.slice(), up: u.slice() };
}

/**
 * The name-as-you-go markers for this frame (feedback 19 and 20/12/2026). While the choices card is open: its
 * opening bright with its arrow, the other rings in the aim cone faint (left and right switch to them). Otherwise,
 * checked ten times a second: the most centred opening in the aim cone half see-through with a faint arrow (the one
 * Name would ask about; it also lights the Name button) and every other opening in the cone mostly see-through.
 * Nothing while naming is not possible (other drill, aids that give names away, paused).
 */
const aimCue = { t: 1, cands: [] };
function namingMarkers(d, dt) {
  const byId = app.airway && app.airway.byId;
  let list = [];
  if (app.namer) list = app.namer.cands.map((b) => [b, b === app.namer.branch ? 'card' : 'other']);
  else if (namingLive() && !GIVEAWAY_AIDS.some((n) => app.ui[n])) {
    aimCue.t += dt;
    if (aimCue.t >= 0.1) { aimCue.t = 0; aimCue.cands = d.aimCandidates().map((c) => c.branch); }
    list = aimCue.cands.map((b, i) => [b, i === 0 ? 'target' : 'other']);
  } else { aimCue.t = 1; aimCue.cands = []; }
  hud.setNameReady(!app.namer && list.length > 0);
  const out = [], p = d.lens.pos, named = d.namedSet ? d.namedSet() : new Set();
  for (const [b, level] of list) {
    const flat = d.landmark(b);
    if (flat) { out.push({ ...flat, dir: flat.normal, key: b, level, named: named.has(b) }); continue; }
    const m = byId[b] && openingMark(app.airway, byId[b]);
    if (!m) continue;
    // at or in the mouth the ring would wrap round the view: show the arrow alone
    const near = Math.hypot(m.centre[0] - p[0], m.centre[1] - p[1], m.centre[2] - p[2]) < settings.markers.nearRadii * m.radius;
    out.push({ ...m, key: b, level, near, named: named.has(b) });
  }
  return out;
}

/** What the lens and the suction tell the trainee as they happen (lens-care.js). */
const LENS_NOTES = {
  mark: 'Suction held on the wall has left petechiae. Let go, draw back a little and use short bursts.',
  bleed: 'The wall is bleeding onto the lens. Let go of the suction, then flush.',
  stubborn: 'Still not clear after three tries. It is quicker to take the scope right out and wipe the tip with gauze: withdraw fully and hold.',
  gauze: 'Tip wiped with saline gauze.',
  blocked: 'The channel is blocked. Flush to clear it, and draw some saline up with thick mucus or clot.',
  unblocked: 'The channel is clear again.',
  shut: 'Too strong: over 100 mmHg shuts the small airways, and little comes back. Ease off, let them open, and draw at 50 to 80 mmHg.',
};
/** Shows them in practice; training keeps all but the gauze for the results. */
function lensNotes(d) {
  for (const e of d.care.take()) {
    const aboutLens = e === 'gauze' || e === 'stubborn';
    if (aboutLens && !gfx.drops) continue; // nothing on the lens is drawn (Graphics)
    const done = e === 'gauze' || e === 'unblocked';
    if (done || e === 'blocked' || d.mode !== 'training') toast(LENS_NOTES[e], done ? 2500 : 6000);
  }
}

/** The biopsies, which the team announces; that it has stopped, or begun again, or that a cue has come (bleed-cues.js), only in practice. */
function bleedNews(d) {
  if (!d.bleed) return;
  for (const e of d.bleed.take()) {
    if (e === 'biopsy') toast(`Biopsies taken from ${d.bleed.case.slot}. It is bleeding.`, 5000);
    else if (e.startsWith('cue-')) { if (d.mode !== 'training') toast(CUE_WORDS[e.slice(4)](d.bleed.cues.at[e.slice(4)].by), 9000); } // (training keeps them for the results)
    else if (d.mode !== 'training') toast(e === 'stopped' ? 'The bleeding has stopped. Leave the clot where it is.' : 'It is bleeding again: the suction pulled the clot off.', 6000);
  }
}

const COUGHED_AT = {
  cords: 'the vocal cords', subglottis: 'the wall just below the cords', larynx: 'the larynx', inlet: 'the folds round the larynx', piriform: 'a piriform fossa', epiglottis: 'the epiglottis', carina: 'the carina', trachea: 'the wall of the trachea',
  main: 'the wall of a main bronchus', lobar: 'the wall of a lobar bronchus', segment: 'the wall of a segment',
};
/** Each cough's sound, asked for a little before the air bursts out so that it is heard as the view goes. */
function coughSound(d) {
  const P = d.patient, inS = P.burstsIn();
  if (inS === null || inS <= 0 || inS > 0.12 || d.coughHeard === P.count.coughs) return;
  d.coughHeard = P.count.coughs; // (the coughs before this one)
  sounds.cough({ first: P.cough.first, k: P.cough.k, inS: app.mode === 'replay' ? inS / app.replaySpeed : inS });
}

/** The crowing breaths of a laryngospasm, for as long as the cords let some air past, and the first two after it: once a frame, so that they stop when the run does. */
function breathSound() {
  if (app.dialog) return; // (the Sound window has one to try)
  const d = app.drill, S = d && d.phase === 'running' && d.patient.spasm;
  if (S && S.shut) sounds.stridor(d.patient.breath.n, S.air); else sounds.hush();
  const half = S && (d.relief ||= new Relief()).step(d.patient);
  if (half) sounds.labour(half);
}

/** The suction, which runs all the time, the fluid it draws and the room, and the monitor's alarm, and its tone as each wave of the pulse trace starts: once a frame. */
function roomSound(dt) {
  if (app.dialog === 'sound') return; // (its own to try)
  const d = app.drill, c = d && d.care, running = !!d && d.phase === 'running' && !document.hidden && !app.bench, P = hud.pleth;
  const on = running || (!!d && !app.bench && d.phase === 'ready' && app.overlay !== 'start' && !document.hidden);
  sounds.follow(dt, on ? { q: c.q, much: c.flow / c.drawMlS, fold: c.fold, blocked: c.blocked, pushes: c.pushing, doses: c.sprayS < CARE.doseS.value } : null, on);
  const news = P.pulse - (roomSound.pulse ?? P.pulse); roomSound.pulse = P.pulse;
  sounds.alarm(running && d.alarm ? d.alarm.heard : null);
  if (running && news > 0 && news < 4) sounds.beep(d.patient.oxygen.spo2); // (more than that is a new run, or a jump in a replay)
}

/** In practice, what set off a cough, each cause and place once a run, or a laryngospasm, and when oxygen is called for. Training keeps them for the results. */
function patientNotes(d) {
  const told = (d.coughsTold ||= new Set());
  const how = (action) => { const { keys, pads } = controlsFor(action), k = (app.inputKind === 'pad' ? pads : app.inputKind === 'touch' ? [] : keys)[0]; return k ? ` (${k})` : ''; };
  oxygenNote(d, how);
  for (const { type, by, where } of d.patient.take()) {
    if (d.mode === 'training') continue;
    const touched = `the scope touched ${COUGHED_AT[where] || 'the wall'}`;
    if (type === 'spasm') { closeNamer(); saline.close(); balloonMenu.close(); toast(`Laryngospasm: ${by === 'touch' ? touched : by === 'lignocaine' ? 'the squirt set it off' : 'the saline set it off'}. The card lists what the patient needs.`, 7000); }
    else if (type === 'spasm-over') toast(`The cords are open again. Keep the oxygen on until SpO₂ is back, then numb the larynx${how('spray')} and wait half a minute before you pass it.`, 9000);
    else if (!told.has(by + where)) {
      told.add(by + where);
      toast(by === 'touch' ? `A cough: ${touched}. Lignocaine${how('spray')} numbs it, within about half a minute.`
        : by === 'lignocaine' ? 'A cough: the squirt itself set it off. It numbs this part of the airway within about half a minute.'
        : by === 'blood' ? 'A cough: blood in the airway set it off. Clear it with suction; lignocaine in the trachea makes it less likely.'
        : 'A cough: the saline set it off. Lignocaine first makes that less likely.', 6000);
    }
  }
}

/**
 * Practice only: SpO2 has been more than 4% below where it started, or under 90%, for over a minute (British Thoracic
 * Society 2013), so oxygen is called for. Said once each time it comes up, and not again until the saturation is back.
 */
function oxygenNote(d, how) {
  const wants = d.patient.oxygen.wants && d.rescue.prongs < 6;
  if (d.mode === 'training' || !wants) { if (!wants) d.oxygenTold = false; return; }
  if (d.oxygenTold) return;
  d.oxygenTold = true;
  const lpm = d.rescue.prongs;
  toast(`SpO₂ ${d.patient.oxygen.spo2}%: ${lpm ? `turn the oxygen up from ${lpm} L/min` : 'put the patient on nasal prongs'}${how('oxygen')}. More than 4% down, or under 90%, for over a minute.`, 8000);
}

/** One running tick for the rumble's movement gate. */
function gateTick(d, frame) {
  if (d.phase !== 'running') return;
  const rod = d.rod;
  rumbleGate.update({ insertion: rod.insertion, roll: rod.roll, lever: rod.leverAngle, force: rod.tipForce, advance: frame.advance }, STEP);
  bumps.update(rod.tipForce, STEP, settings.rumble);
  pushBumps.update(rod.axialForce, STEP, settings.rumble);
}

/**
 * Rumble from the force at the tip: starts at startN, full at fullN along the curve, a full pulse at the hard limit.
 * With rumble.push on, a push that meets resistance at the entry rumbles too, and a slipping hand pulses. With
 * rumble.onlyMoving on, all of it plays only while the scope or the lever is moving (RumbleGate). With rumble.bump
 * on, a jump in the tip force adds a short knock (BumpDetector); with rumble.pushBump, so does a jump in the push.
 */
function rumble(d) {
  const r = settings.rumble;
  const now = performance.now();
  let level = 0;
  if (r.enabled && d && app.mode === 'live' && d.phase === 'running' && !app.dialog) {
    const rod = d.rod;
    const tip = rumbleLevel(r, rod.tipForce);
    const push = pushRumbleLevel(r, rod.axialForce, rod.slipForce / N_PER_NEWTON, rod.slipping, now);
    const hard = rod.tipHardThisTick > 0 ? r.strength : 0;
    // only while moving (asked for 18/12/2026): a steady force with the hands still stays quiet
    const gate = r.onlyMoving !== false ? rumbleGate.level : 1;
    const bump = r.bump !== false ? bumps.level : 0;
    const pushBump = r.pushBump !== false ? pushBumps.level : 0;
    level = Math.max(tip, push, hard, bump, pushBump) * gate;
    app.rumbleParts = { tip, push, hard, bump, pushBump, gate }; // the debug panel shows which one is playing
  } else app.rumbleParts = null;
  if (ds.connected) ds.rumble(level, now); else if (pad.connected) pad.rumble(level, now);
}

function loop(now) {
  requestAnimationFrame(loop);
  if (app.testing || !frameDue(now, lastT, app.bench ? 0 : gfx.cap)) return;
  const real = Math.max(0, (now - lastT) / 1000), dt = Math.min(0.1, real);
  lastT = now;
  acc += dt * (app.mode === 'replay' ? app.replaySpeed : 1);
  let n = 0;
  const t0 = performance.now();
  while (acc >= STEP && n < 24) { tick(); acc -= STEP; n++; }
  if (n >= 24) acc = 0;
  if (app.bench) benchFrame(now);
  if (n) physMs = physMs * 0.9 + ((performance.now() - t0) / n) * 0.1;
  breathSound();
  draw(dt);
  roomSound(dt);
  fpsAcc += real; fpsN++;
  if (fpsAcc >= 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; showFps(); }
  dbgAcc += dt;
  if (dbgAcc > 0.125 && app.drill) {
    dbgAcc = 0;
    debug.updateLive({ drill: app.drill, fps, physMs, red: scopeView.red, exposure: scopeView.exposure, seed: app.seed, gyro: ds.connected ? ds.gyro : null, pad: ds.connected ? ds : null, rumble: app.rumbleParts });
  }
}

let slowS = 0;
/** Twice a second: the frame rate where it is shown, and one hint, ever, if a run stays slow for ten seconds. */
function showFps() {
  if (gfx.showFps) $('fps').textContent = `${Math.round(fps)} frames/s`;
  if (app.dialog === 'graphics') graphics.setFps(fps);
  const running = app.mode === 'live' && !app.overlay && !app.dialog && app.drill && app.drill.phase === 'running';
  slowS = running && fps < 40 && gfx.cap !== 30 ? slowS + 0.5 : 0;
  if (slowS < 10 || gfx.hinted) return;
  gfx.hinted = true;
  saveGraphics(gfx);
  toast(`The picture is running at ${Math.round(fps)} frames a second. Graphics, in the pause menu, can speed it up.`, 8000);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && app.bench) app.bench.end(true); // (a hidden page draws nothing)
  if (document.hidden && app.drill && app.drill.phase === 'running' && app.mode === 'live') togglePause(true);
  if (document.hidden) { sounds.follow(0, null, false); sounds.alarm(null); } // (no more frames come to do it)
  lastT = performance.now(); acc = 0;
});

// ---------------------------------------------------------------- small UI helpers
let toastTimer = null;
function toast(text, ms = 3500) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function fatal(text) { loading.fail(text); }

// ---------------------------------------------------------------- start
async function main() {
  const [table, scopes, scoring] = await Promise.all([
    getJSON(TABLE_FILE), getJSON('data/scopes.json'), getJSON('data/scoring.json'),
  ]);
  app.data = { table, scopes, scoring, upper: null };
  // the upper airway (mouth start) is optional: without it the start menu offers the trachea and lost starts only
  try { app.data.upper = await getJSON(UPPER_FILE); } catch (err) { console.warn('upper airway not loaded:', err.message); }
  getJSON('data/learning-points.json').then((lp) => { app.learning = lp; hud._learnId = undefined; }).catch(() => { /* optional */ });
  sounds.load(); // (the page does not wait for it)
  const params = new URLSearchParams(location.search);
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('bronchsim.prefs') || '{}'); } catch { /* none */ }
  app.seed = params.get('seed') || freshSeed();
  // a private airway file kept in this browser, if there is one (read here only; never fetched or sent)
  try {
    const kept = JSON.parse(localStorage.getItem(PRESET_STORE_KEY) || 'null');
    if (kept && typeof kept.text === 'string') usePresetText(kept.text, kept.name, false);
  } catch { /* nothing kept */ }
  const wanted = params.get('anatomy') || prefs.anatomy;
  app.anatomy = { mode: wanted === 'random' ? 'random' : wanted === 'private' && app.privatePreset ? 'private' : 'reference', used: false };
  app.presetId = params.get('scope') || prefs.presetId || 'standard';
  if (!scopes.presets.some((p) => p.id === app.presetId)) app.presetId = 'standard';
  app.approach = params.get('approach') || prefs.approach || 'head';
  app.runMode = (params.get('mode') || prefs.mode) === 'training' ? 'training' : 'practice';
  const drillPref = params.get('drill') || prefs.drill;
  app.drillType = ['name', 'name-as-you-go'].includes(drillPref) ? 'name-as-you-go' : ['target', 'lavage', 'bleed'].includes(drillPref) ? drillPref : drillPref === 'bleeding' ? 'bleed' : drillPref === 'bal' ? 'lavage' : 'segment-reach';
  const casePref = params.get('case') || prefs.balCase;
  app.balCase = BAL_IDS.includes(casePref) ? casePref : BAL_IDS[0];
  // the bleeding drill's mode: &bleed= in the address, else the one kept from the last start; a name not known is 'easy'
  app.bleedMode = bleedModeOf(params.get('bleed') || prefs.bleed || 'average'); // Average until a choice has been made here (an older run, and a replay, go by their own header)
  // '+' in a query string reads as a space (LB1+2, LB7+8); Bubblesheet's CT atlas calls LB7+8 'LB8'
  const tq = params.get('targets');
  app.targetChoice = (tq && (tq.replace(/ /g, '+') === 'LB8' ? 'LB7+8' : tq.replace(/ /g, '+'))) || prefs.targets || 'random3';
  app.from = params.get('from') === 'bubblesheet' ? 'bubblesheet' : null;
  const swPref = params.get('start') || prefs.startWhere;
  app.startWhere = (swPref === 'lost' && !['lavage', 'bleed'].includes(app.drillType)) || (swPref === 'mouth' && app.data.upper) ? swPref : 'trachea';
  const secPref = params.get('secretions') || prefs.secretions;
  app.secretions = SECRETIONS.includes(secPref) ? secPref : 'none';
  const coughPref = params.get('coughs') || prefs.coughs;
  app.coughs = COUGHS.includes(coughPref) ? coughPref : 'usual';
  const movePref = params.get('moves') || prefs.moves;
  app.moves = MOVES.includes(movePref) ? movePref : 'usual';
  const strengthPref = Number(params.get('lignocaine') || prefs.lignocaine);
  app.lignocaine = STRENGTHS.includes(strengthPref) ? strengthPref : STRENGTHS[0];
  app.spasm = params.has('spasm') ? params.get('spasm') === 'on' : prefs.spasm === true;
  app.throat = (params.get('throat') || prefs.throat) === 'relaxed' ? 'relaxed' : 'awake';
  app.seedAsked = !!params.get('seed');
  app.sideFirst = (params.get('side') || prefs.sideFirst) === 'L' ? 'L' : 'R';
  try {
    const t = JSON.parse(localStorage.getItem(TUNING_KEY) || 'null');
    if (t && t.physics && typeof t.physics === 'object') {
      const phys = {};
      for (const [k, val] of Object.entries(t.physics)) if (k in scopes.physics && typeof val === 'number' && Number.isFinite(val)) phys[k] = val;
      if (Object.keys(phys).length) app.overrides.physics = phys;
    }
    if (t && t.fluid && typeof t.fluid === 'object') {
      const fluid = {};
      const old = t.pace === PACE ? [] : ['runMmS', 'distalMlS'];
      for (const k of Object.keys(fluidDefaults())) if (Number.isFinite(t.fluid[k]) && !old.includes(k)) fluid[k] = t.fluid[k];
      if (Object.keys(fluid).length) app.overrides.fluid = fluid;
    }
    if (t && t.motion && typeof t.motion === 'object') {
      const motion = {};
      for (const k of Object.keys(MOTION)) if (Number.isFinite(t.motion[k])) motion[k] = Math.max(0, Math.min(2, t.motion[k]));
      if (Object.keys(motion).length) app.overrides.motion = motion;
    }
    if (t && t.oxygen && typeof t.oxygen === 'object') { // put right, and only what differs from the starting values
      const ox = oxygenTuning(Object.fromEntries(Object.keys(OXYGEN_TUNING).filter((k) => k in t.oxygen).map((k) => [k, t.oxygen[k]]))), oxygen = {};
      for (const k of Object.keys(OXYGEN_TUNING)) if (k in t.oxygen && ox[k] !== OXYGEN_TUNING[k]) oxygen[k] = ox[k];
      if (Object.keys(oxygen).length) app.overrides.oxygen = oxygen;
    }
  } catch { /* none */ }
  composer.fineFactor = v(scopes.handling.fine_mode_factor) ?? 0.25;
  composer.rollLimit = (v(scopes.handling.handle_roll_hard_limit_deg) ?? 240) * DEG;
  kbm.advMax = v(scopes.handling.advance_speed_max_mm_s) ?? 20;
  $('version').textContent = `v${SIM_VERSION}`;
  $('version').title = `Simulator ${SIM_VERSION}, anatomy ${table.version}, scopes ${scopes.version}, scoring ${scoring.version}`;
  resize();
  wireOverlays();
  wireDebug();
  refreshDevices();
  ds.reconnectKnown().then((ok) => { if (ok) { pad.suppressed = true; refreshDevices(); } }).catch(() => {});
  app.variants = app.anatomy.mode === 'random' ? drawAnatomy(table, app.seed).variants : [];
  app.renderer = renderer; app.scopeView = scopeView; app.overviewView = overview; app.sounds = sounds;
  // the menu comes first: the airway is built when Start is pressed, for what was chosen there (asked for 23/12/2026).
  // The shaders are the same for every airway, so they are made ready meanwhile
  if (params.has('autostart')) { await rebuildAnatomy(app.variants); newRun(); showOverlay(null); }
  else { rebuildDebug(); openStart(); loading.done(); scopeView.prepare(null, app.startWhere === 'mouth'); }
  window.__sim = app; // for the console and the headless browser check
  requestAnimationFrame((t) => { lastT = t; loop(t); });
}

main().catch((err) => { console.error(err); fatal('Could not start: ' + (err && err.message ? err.message : err)); });
