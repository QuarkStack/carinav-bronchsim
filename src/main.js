// Bronchoscopy sim: entry point. Loads the data, builds the airway (the mesh in a
// worker), runs the physics at a fixed 120 Hz and renders on animation frames. Wires the input devices, the HUD
// and training aids, the debug panel, the run lifecycle (practice or training mode; segment-reach or name-as-you-go
// drill, with its choices card), saved runs and replays.

import * as THREE from '../vendor/three.module.js';
import { airwayFromTable, applicableVariants, drawAnatomy, SLOTS, RIGHT_SLOTS, LEFT_SLOTS, TABLE_FILE } from './anatomy/tree.js';
import { AirwaySDF } from './anatomy/sdf.js';
import { UpperAirway, UPPER_FILE } from './anatomy/upper.js';
import { readPresetText, PRESET_STORE_KEY } from './anatomy/preset-file.js';
import { buildAirwayMesh } from './anatomy/mesh.js';
import { EndoscopeView } from './render/endoscope-view.js';
import { OverviewView } from './render/overview.js';
import { Hud, fmtTime, AIDS } from './render/hud.js';
import { arrange, isTall, loadPanel, savePanel, keysOpen } from './ui/layout.js';
import { ResultsMap, drawOrientation, slotStatus } from './render/results-map.js';
import { ControlComposer, BTN, quant } from './input/control-frame.js';
import { KeyboardMouse } from './input/keyboard-mouse.js';
import { TouchControls } from './input/touch.js';
import { GamepadInput } from './input/gamepad.js';
import { DualSenseHID } from './input/dualsense-hid.js';
import { ReachDrill, LOST_STARTS, LOST_SKIP, LOST_NAMES, ReplaySource, rerunReplay, SIM_VERSION, presetPhysics } from './drills/drill-reach.js';
import { readReplay, saveRun, loadReplay, loadRunSummaries } from './debug/replay.js';
import { saveTargetRun } from './drills/segment-stats.js';
import { learningFor } from './ui/learning.js';
import { DebugPanel } from './debug/debug-panel.js';
import { CARE } from './scope/lens-care.js';
import { FLUID_TUNING } from './scope/fluid.js';
import { SECRETIONS, BLOODY } from './scope/secretions.js';
import { loadSettings, saveSettings, MAP_SIZES, rumbleLevel, pushRumbleLevel, RumbleGate, BumpDetector, pushBumpDetector, keyName, PAD_BUTTONS, MARKER_DEFAULTS } from './input/settings.js';
import { shortName, NEUTRAL_DEG, openingMark, NAME_AIM } from './drills/naming.js';
import { N_PER_NEWTON } from './scope/rod-units.js';
import { ControlsDialog } from './ui/controls-dialog.js';
import { GraphicsDialog } from './ui/graphics-dialog.js';
import { loadGraphics, saveGraphics, speedTest, frameDue } from './render/graphics.js';
import { PadMenu } from './ui/pad-menu.js';
import { Legend } from './ui/legend.js';
import { newSeedString, makeRng } from './rng.js';

const STEP = 1 / 120;
const DEG = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const v = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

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
  drillType: 'segment-reach', sideFirst: 'R', namer: null,
  aidUse: null, // per aid while a live run is on: { s: seconds shown while running, on: times switched on }
  last: null, // { buffer, summary, header, hash }
  dialog: null, // 'controls', 'graphics' or 'confirm' while one is open: the scope ignores input
};
const TUNING_KEY = 'bronchsim.tuning';
const settings = loadSettings();
const gfx = loadGraphics(); // this computer's graphics settings (render/graphics.js)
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
function applySettings() {
  for (const dev of [kbm, touch, pad, ds]) dev.applySettings(settings, composer.lever);
  if (!settings.gyro.signs && ds.gyro.known) ds.gyro.relearn();
  overview.autoZoom = !!settings.map.autoZoom;
  hud.setNameKeys(nameKeysLabel());
  showLegend();
}

/** The naming drill is on: its Name control is worth showing. */
const namingOn = () => (app.drill ? !!(app.drill.naming && app.mode === 'live') : app.drillType === 'name-as-you-go');
/** The legend along the bottom: the keys or buttons of the device used last, as they are set now. */
function showLegend() { if (legend.show(settings, { kind: app.inputKind, naming: namingOn(), gyro: ds.connected && !ds.stale && ds.gyroEnabled })) fitLegend(); }

/** The keys and controller buttons for Name, as the side panel shows them (feedback 19/12/2026): "N, or Square". */
function nameKeysLabel() {
  const keys = (settings.keys.name || []).map(keyName);
  const pads = PAD_BUTTONS.filter(([k]) => settings.buttons[k] === 'name').map(([, label]) => label);
  return { keys, pads }; // the side panel shows the set for the device used last
}

/** The device used last (feedback 20/12/2026): keys and mouse ('keys') and touch here, the controller ('pad') in the tick. */
function noteInput(kind) { if (app.inputKind !== kind) { app.inputKind = kind; hud.setInputKind(kind); showLegend(); } }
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
  onTest: async (onStep) => {
    const gl = renderer.getContext(), px = new Uint8Array(4);
    app.testing = true; // the frame loop stands still meanwhile
    try {
      return await speedTest({
        apply: applyGraphics, draw: () => draw(0), finish: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px),
        now: () => performance.now(), rest: () => new Promise((res) => { setTimeout(res, 30); }), onStep,
      });
    } finally { app.testing = false; lastT = performance.now(); applyGraphics(); }
  },
  onClose: () => { app.dialog = null; document.body.classList.remove('graphics-open'); },
});
function openGraphics() {
  app.dialog = 'graphics';
  document.body.classList.add('graphics-open');
  graphics.show(gfx);
}
applyGraphics();
// Escape closes the Controls or Graphics dialog (the x button in its corner does the same); while a key is being
// reassigned the Controls dialog's own capture takes Escape first and cancels that instead.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  if (app.dialog === 'controls' && !kbm.capture) { controls.hide(); e.preventDefault(); }
  if (app.dialog === 'graphics') { graphics.hide(); e.preventDefault(); }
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
  if (app.namer && /^Digit[1-4]$/.test(e.code)) { commitName(Number(e.code.slice(5)) - 1); return; }
  if (app.namer && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { namerRing(e.code === 'ArrowLeft' ? -1 : 1); return; }
  if (app.namer && (e.code === 'Enter' || e.code === 'NumpadEnter')) { e.preventDefault(); commitName(app.namer.sel); return; }
  if (e.code === 'KeyC') setAid('clock', !app.ui.clock);
  if (e.code === 'KeyT') setAid('tracker', !app.ui.tracker);
  if (e.code === 'KeyP') setAid('where', !app.ui.where);
  if (e.code === 'KeyI') setAid('learn', !app.ui.learn);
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
  let note = '';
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
function buildMesh(table, variants, upperData = null) {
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
  setLoading(withUpper ? 'Building the airway, mouth to the lungs' : 'Building the airway');
  app.variants = variants.slice();
  app.builtTable = table;
  app.airway = airwayFromTable(table, app.variants);
  app.builtUpper = !!(withUpper && app.data.upper);
  app.upper = app.builtUpper ? new UpperAirway(app.airway, app.data.upper) : null;
  app.sdf = new AirwaySDF(app.airway, { upper: app.upper });
  if (app.upper) scopeView.setLarynxFrame(app.upper.G, app.upper.A);
  overview.setAirway(app.airway);
  const t0 = performance.now();
  const mesh = await buildMesh(table, app.variants, app.builtUpper ? app.data.upper : null);
  scopeView.setMesh(mesh);
  app.meshStats = { ...mesh.stats, browserMs: Math.round(performance.now() - t0) };
  app.meshReady = true;
  setLoading(null);
}

function versions() {
  const { scopes, scoring } = app.data;
  return { anatomy: activeTable().version, scopes: scopes.version, scoring: scoring.version };
}

/** Replay header entry for a private preset: which file (by fingerprint), never its contents. */
function presetTag() {
  if (app.anatomy.mode !== 'private' || !app.privatePreset) return null;
  const { preset, version, fingerprint } = app.privatePreset.info;
  return { preset, version, fingerprint };
}

// ---------------------------------------------------------------- runs
function newRun() {
  // secretions lie somewhere else in every run (random anatomy draws a new seed by itself)
  if (app.secretions !== 'none' && app.anatomy.mode !== 'random' && !app.seedAsked) app.seed = freshSeed();
  const { scopes, scoring } = app.data;
  const make = (lostStart) => new ReachDrill({
    airway: app.airway, sdf: app.sdf, scopes, scoring, presetId: app.presetId, overrides: app.overrides,
    approach: app.approach, variants: app.variants, seed: app.seed, versions: versions(), anatomyPreset: presetTag(),
    mode: app.runMode, drill: app.drillType, sideFirst: app.sideFirst, markers: { ...settings.markers },
    ...(app.drillType === 'target' ? { targets: drawTargets(app.targetChoice) } : {}),
    ...(lostStart ? { lostStart } : {}),
    ...(app.startWhere === 'mouth' && app.upper ? { start: 'mouth' } : {}), secretions: app.secretions,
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
  hud.setTarget(null);
  app.mode = 'live';
  closeNamer();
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
  const preset = app.drill.preset;
  scopeView.setFov(v(preset.fov_deg) || 120);
  $('replay-bar').hidden = true;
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
    ui: app.ui,
    look: { lensDrops: gfx.drops },
  });
}

async function onFinished() {
  const d = app.drill;
  if (app.mode === 'replay') {
    showSummary(d.summary, { replay: true, original: app.replayHeader && app.replayHeader.summary });
    return;
  }
  app.last = { buffer: d.replay, summary: d.summary, header: d.header, hash: d.rod.stateHash() };
  showSummary(d.summary, {});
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
  return !!(d && d.naming && app.mode === 'live' && !app.overlay && !app.dialog && app.meshReady && (d.phase === 'running' || d.phase === 'ready'));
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
  if (app.dialog === 'confirm') { const root = $('confirm'); return { key: 'confirm', root, scroll: card(root), def: $('confirm-cancel'), close: $('confirm-cancel') }; }
  if (app.dialog === 'controls' || app.dialog === 'graphics') { const root = $(app.dialog); return { key: app.dialog, root, scroll: card(root), close: root.querySelector('.ctl-close') }; }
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
const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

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
  if (f.buttons & BTN.name) { commitName(n.sel); return; }
  const pm = padMenu(), was = n.prevPad || {};
  n.prevPad = pm;
  if (pm) {
    const hit = (k) => pm[k] && !was[k];
    if (hit('close')) { closeNamer(); return; }
    if (hit('select')) { commitName(n.sel); return; }
    if (hit('up') || hit('down')) { n.sel = (n.sel + (hit('up') ? -1 : 1) + n.options.length) % n.options.length; renderNamer(); }
    if (hit('left') || hit('right')) namerRing(hit('left') ? -1 : 1);
  }
  const a = f.advance, edge = Math.abs(a) > 0.05 && !(Math.abs(n.prevAdv) > 0.05);
  n.prevAdv = a;
  if (edge) { n.sel = (n.sel + (a > 0 ? -1 : 1) + n.options.length) % n.options.length; renderNamer(); }
}

/** Checklist section of the results (name-as-you-go). */
/** Target drill results: one row per target, in order (milestone 3 part 2b). */
function targetSection(s) {
  const T = s.targets, sec = el('section', 'sum-checklist');
  sec.append(el('h3', null, T.allReached ? `Targets: all ${T.list.length} reached in ${fmtTime(T.doneS || 0)}` : `Targets: ${T.reached.length} of ${T.list.length} reached`));
  const t = el('table', 'sum-table');
  const head = el('tr'); for (const h of ['Target', 'Time', 'Wrong turns', 'Peak frontal tip force']) head.append(el('th', null, h)); t.append(head);
  T.list.forEach((slot, i) => {
    const r = T.reached[i], tr = el('tr');
    tr.append(el('td', null, slot), el('td', null, r ? `${r.s.toFixed(1)} s` : 'not reached'),
      el('td', null, r ? (r.wrong.length ? r.wrong.map((w) => (typeof w === 'string' ? w : `${w.slot} (${w.mm.toFixed(1)} mm)`)).join(', ') : 'none') : '-'), el('td', null, r ? `${r.maxN.toFixed(2)} N` : '-'));
    t.append(tr);
  });
  sec.append(t);
  sec.append(el('p', 'sum-note', `A wrong turn is any other segment the tip went ${T.wrongTurnMm ?? 1} mm or more past the mouth of while looking for the target; the brackets give the deepest it went. A target counts when the tip is 1 mm past its mouth for 0.3 s. The time runs from the previous target (the first from your first move).`));
  return sec;
}

function checklistSection(s) {
  const c = s.checklist;
  const sec = el('section', 'sum-check');
  sec.append(el('h3', null, `Checklist steps ${c.fromMouth ? 1 : 4} to 10: ${c.passed ? 'all passed' : `${c.stepsPassed} of ${c.stepsAvailable} passed`}`));
  if (c.fromMouth && s.upper) sec.append(el('p', 'sum-order', upperLine(s.upper)));
  const side = (x) => (x === 'L' ? 'left' : 'right');
  const firstSeg = (s.order || [])[0];
  const began = firstSeg ? (RIGHT_SLOTS.includes(firstSeg) ? 'R' : 'L') : null;
  sec.append(el('p', 'sum-order', `Openings named: ${c.named}, right first time: ${c.rightFirstTime}. Planned first: the ${side(c.sideFirst)} lung${began ? `; first segment entered on the ${side(began)}${began === c.sideFirst ? '' : ' (the other side)'}` : ''}.`));
  const text = (it) => ({
    right: it.label, entered: it.label,
    wrong: `${it.label}: you said ${it.given}`,
    'not named': `${it.label}: not named`,
    'not entered': `${it.label}: not entered`,
    'handle not neutral': `${it.label}: handle at ${Math.round(it.rollDeg)}° (neutral is within ${NEUTRAL_DEG}°)`,
  }[it.status] || it.label);
  const list = el('ol', 'sum-check-list');
  for (const st of c.steps) {
    if (!st.available) continue;
    if (st.upper) { list.append(upperStepItem(st)); continue; }
    const li = el('li', st.pass ? 'pass' : 'fail');
    li.value = st.n;
    li.append(el('div', 'sum-check-title', `${st.pass ? '✓' : '✗'} ${st.title}`));
    const items = el('div', 'sum-check-items');
    for (const it of st.items) items.append(el('span', `chk ${it.pass ? 'ok' : 'no'}`, text(it)));
    li.append(items);
    list.append(li);
  }
  sec.append(list);
  if (s.landmarks) {
    const L = s.landmarks;
    sec.append(el('h3', null, `Upper airway landmarks: ${L.named} of ${L.of} named, ${L.right} right first time`));
    const items = el('div', 'sum-check-items');
    for (const it of L.list) items.append(el('span', `chk ${it.status === 'right' ? 'ok' : it.status === 'wrong' ? 'no' : ''}`, it.status === 'wrong' ? `${it.label}: you said ${lowerFirst(it.given)}` : it.status === 'right' ? it.label : `${it.label}: not named`));
    sec.append(items, el('p', 'sum-note', 'The landmarks are not part of the checklist, so they do not change its steps.'));
  }
  sec.append(el('p', 'sum-note', c.fromMouth
    ? `Steps after a published step-by-step inspection checklist (Colt, Bronchoscopy International, 2010), in this sim’s own words. ${UPPER_NOTE} A step needs every item, and the first answer for each opening is the one that counts.`
    : 'Steps after a published step-by-step inspection checklist (Colt, Bronchoscopy International, 2010), in this sim’s own words. Steps 1 to 3, from the nose to the carina, come before the start pose. A step needs every item, and the first answer for each opening is the one that counts.'));
  return sec;
}

const UPPER_NOTE = 'Steps 1 to 3 start at the mouth here (the published checklist starts at the nose), and a cord touch is any press of the tip on a vocal fold.';

/** One of checklist steps 1 to 3 (mouth start) as a list item. */
function upperStepItem(st) {
  const li = el('li', st.pass ? 'pass' : 'fail');
  li.value = st.n;
  li.append(el('div', 'sum-check-title', `${st.pass ? '✓' : '✗'} ${st.title}`));
  const items = el('div', 'sum-check-items');
  for (const it of st.items) items.append(el('span', `chk ${it.pass ? 'ok' : 'no'}`, it.status));
  li.append(items);
  return li;
}

/** Times and events of steps 1 to 3, one line. */
function upperLine(u) {
  const t = (x) => (x == null ? 'not reached' : `${x.toFixed(1)} s`);
  const where = { 'piriform-L': 'left piriform fossa', 'piriform-R': 'right piriform fossa', oesophagus: 'oesophageal inlet' };
  const wrong = u.wrong.length ? u.wrong.map((w) => `${where[w.where] || w.where} at ${w.atS.toFixed(1)} s`).join(', ') : 'none';
  return `Larynx ${t(u.toLarynxS)}, through the cords ${t(u.toCordsS)}, carina ${t(u.toCarinaS)}. Cord touches: ${u.cordTouches}. Wrong turns: ${wrong}.`;
}

/** Checklist steps 1 to 3 for a mouth start in the drills without the naming checklist. */
function upperSection(s) {
  const u = s.upper, sec = el('section', 'sum-check');
  const n = u.steps.filter((st) => st.pass).length;
  sec.append(el('h3', null, `Checklist steps 1 to 3, mouth to carina: ${u.passed ? 'all passed' : `${n} of 3 passed`}`));
  sec.append(el('p', 'sum-order', upperLine(u)));
  const list = el('ol', 'sum-check-list');
  for (const st of u.steps) list.append(upperStepItem(st));
  sec.append(list);
  sec.append(el('p', 'sum-note', `Steps after a published step-by-step inspection checklist (Colt, Bronchoscopy International, 2010), in this sim’s own words. ${UPPER_NOTE}`));
  return sec;
}

function startReplay(buffer) {
  let rp;
  try { rp = readReplay(buffer); } catch (err) { toast('Not a replay file from this simulator'); return; }
  const h = rp.header;
  const go = () => {
    const { scopes, scoring } = app.data;
    app.drill = new ReachDrill({
      airway: app.airway, sdf: app.sdf, scopes, scoring, presetId: h.preset, overrides: h.overrides || {},
      approach: h.approach, variants: h.variants || [], seed: h.seed, versions: h.versions, mode: h.mode, autoFinish: false,
      drill: h.drill, sideFirst: h.sideFirst, namings: h.summary && h.summary.namings, targets: h.targets, lostStart: h.lostStart,
      start: h.start, secretions: h.secretions, fluidChanges: h.fluidChanges,
    });
    app.shownTarget = undefined;
    hud.setTarget(null);
    closeNamer();
    scopeView.setFov(v(app.drill.preset.fov_deg) || 120);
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
  const same = !!tag === wasPrivate && JSON.stringify(h.variants || []) === JSON.stringify(app.variants) && mouth === !!app.builtUpper;
  if (tag) app.anatomy = { mode: 'private', used: true };
  else if (!same) app.anatomy = { mode: (h.variants || []).length ? 'custom' : 'reference', used: true };
  const thisAnatomy = activeTable().version;
  if (h.versions && h.versions.scopes && h.versions.scopes !== app.data.scopes.version) toast(`Replay made with scopes ${h.versions.scopes}; this build has ${app.data.scopes.version}, so it may differ`);
  else if (h.versions && h.versions.anatomy && h.versions.anatomy !== thisAnatomy) toast(`Replay made with anatomy ${h.versions.anatomy}; this build has ${thisAnatomy}, so it may differ`);
  if (same) go(); else rebuildAnatomy(h.variants || [], mouth).then(go);
}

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

function buildStart() {
  const sel = $('start-scope');
  sel.textContent = '';
  for (const p of app.data.scopes.presets) {
    const o = el('option', null, `${p.name} (${v(p.distal_od_mm)} mm tip)`);
    o.value = p.id;
    sel.append(o);
  }
  sel.value = app.presetId;
  $('start-approach').value = app.approach;
  const modeSel = $('start-mode'), drillSel = $('start-drill'), sideSel = $('start-side'), tgtSel = $('start-targets');
  modeSel.value = app.runMode;
  drillSel.value = app.drillType;
  sideSel.value = app.sideFirst;
  if (tgtSel.options.length === 4) for (const s of SLOTS) tgtSel.append(new Option(`${s} only`, s));
  tgtSel.value = app.targetChoice;
  const mouthOpt = $('start-where').querySelector('option[value="mouth"]');
  if (mouthOpt) mouthOpt.disabled = !app.data.upper;
  $('start-where').value = app.startWhere || 'trachea';
  $('start-secretions').value = app.secretions || 'none';
  const fromNote = $('start-from');
  if (fromNote && app.from === 'bubblesheet' && SLOTS.includes(app.targetChoice) && !app.fromShown) {
    fromNote.hidden = false;
    fromNote.textContent = `From your Bubblesheet route question: reach ${app.targetChoice}. The result is kept in this browser and shows in the Bubblesheet CT segment tiles.`;
    app.fromShown = true;
  } else if (fromNote) fromNote.hidden = true;
  if (!tgtSel.value) tgtSel.value = 'random3';
  const modeNote = () => {
    const naming = drillSel.value === 'name-as-you-go', target = drillSel.value === 'target';
    $('start-side-row').hidden = !naming;
    $('start-targets-row').hidden = !target;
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
  drillSel.onchange = modeNote;
  modeNote();
  const ana = $('start-anatomy');
  for (const o of [...ana.options]) if (o.value === 'custom') o.remove();
  if (app.anatomy.mode === 'custom' && app.variants.length) {
    const o = el('option', null, 'As chosen in the debug panel or the replay');
    o.value = 'custom';
    ana.append(o);
  }
  ana.value = app.anatomy.mode;
  const note = () => {
    const pv = ana.value === 'private';
    $('start-private').hidden = !pv;
    $('start-private-forget').hidden = !app.privatePreset;
    $('start-anatomy-note').textContent = ana.value === 'random'
      ? 'A new airway each time you start from this menu, drawn from published variant frequencies; New run keeps the same one. The summary names any variant you had.'
      : ana.value === 'custom' ? describeAnatomy(app.variants)
      : pv ? (app.privatePreset
        ? `Loaded: ${app.privatePreset.name || 'airway file'}, ${app.privatePreset.info.branches} branches, ${describePrivate(app.privatePreset.info).replace(/^Private /, '')}. It was read on this computer and is kept only in this browser; nothing is uploaded.`
        : 'Load an airway file (.json) from this computer. It is read here and kept only in this browser; nothing is uploaded.')
      : '';
  };
  ana.onchange = note;
  app.refreshStartNote = note;
  note();
  setConnectButton($('start-connect'));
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
      : s.targets ? `target · ${s.targets.reached.length}/${s.targets.list.length} reached · ` : '';
    const lostTag = s.lostStart ? 'lost start · ' : s.upper ? `from the mouth · steps 1-3 ${s.upper.steps.filter((st) => st.pass).length}/3 · ` : '';
    li.append(el('span', null, `${dstr} · ${lostTag}${chk}${s.mode === 'training' ? 'training · ' : ''}${r.header?.preset || ''} · ${s.completeness ?? 0}/18 entered · progress ${s.structuredProgress ?? 0} · ${fmtTime(s.procedureS || 0)}`));
    const w = el('button', 'btn small ghost', 'Watch');
    w.addEventListener('click', async () => {
      const buf = await loadReplay(r.id).catch(() => null);
      if (buf) startReplay(buf); else toast('That replay is no longer stored (the last 50 are kept)');
    });
    li.append(w);
    list.append(li);
  }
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
    const preset = $('start-scope').value, approach = $('start-approach').value, mode = $('start-anatomy').value;
    const runMode = $('start-mode').value === 'training' ? 'training' : 'practice';
    const dv = $('start-drill').value;
    const drillType = dv === 'name-as-you-go' || dv === 'target' ? dv : 'segment-reach';
    const sideFirst = $('start-side').value === 'L' ? 'L' : 'R';
    const targetChoice = $('start-targets').value || 'random3';
    const sw = $('start-where').value;
    const startWhere = sw === 'lost' || (sw === 'mouth' && app.data.upper) ? sw : 'trachea';
    const secretions = SECRETIONS.includes($('start-secretions').value) ? $('start-secretions').value : 'none';
    if (mode === 'private' && !app.privatePreset) { toast('Load the airway file first (Anatomy: Load file)'); return; }
    let changed = preset !== app.presetId || approach !== app.approach || runMode !== app.runMode || drillType !== app.drillType || sideFirst !== app.sideFirst
      || targetChoice !== app.targetChoice || startWhere !== app.startWhere || startWhere === 'lost' || secretions !== app.secretions || app.mode !== 'live' || !app.drill || app.drill.phase !== 'ready';
    app.presetId = preset; app.approach = approach; app.runMode = runMode; app.drillType = drillType; app.sideFirst = sideFirst; app.targetChoice = targetChoice; app.startWhere = startWhere; app.secretions = secretions;
    try { localStorage.setItem('bronchsim.prefs', JSON.stringify({ presetId: preset, approach, mode: runMode, drill: drillType, sideFirst, targets: targetChoice, startWhere, secretions, anatomy: ['random', 'private'].includes(mode) ? mode : 'reference' })); } catch { /* private mode */ }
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

/** Aid use for the results: one line per aid that was shown. */
function describeAidUse(use) {
  const names = Object.fromEntries(AIDS.map(([n, text]) => [n, text]));
  const lines = Object.entries(use || {}).map(([n, u]) => `${names[n] || n}: shown for ${fmtTime(u.s)}${u.on ? `, switched on ${u.on === 1 ? 'once' : `${u.on} times`}` : ''}`);
  return lines.length ? lines : ['None: every aid stayed hidden.'];
}

/** Results: each segment as a tile (entered with its place in the order, seen only, or missed), then the map. */
function showResults(s, opts) {
  const status = slotStatus(s, SLOTS);
  const tiles = $('sum-tiles');
  tiles.textContent = '';
  for (const [title, list] of [['Right', RIGHT_SLOTS], ['Left', LEFT_SLOTS]]) {
    const col = el('div', 'slot-col');
    col.append(el('h3', null, title));
    const grid = el('div', 'slot-grid');
    for (const slot of list) {
      const st = status[slot];
      const t = el('div', `slot res-${st}`, slot);
      const n = (s.order || []).indexOf(slot);
      if (n >= 0) t.append(el('span', 'slot-n', String(n + 1)));
      t.title = { entered: `${slot}: entered${n >= 0 ? `, ${n + 1} of ${s.order.length}` : ''}`, seen: `${slot}: seen, not entered`, missed: `${slot}: not entered`, absent: `${slot}: not in this airway` }[st];
      grid.append(t);
    }
    col.append(grid);
    tiles.append(col);
  }
  const training = s.mode === 'training';
  $('sum-results-title').textContent = training ? 'Results' : 'Where you went';
  $('sum-complete').textContent = s.completeS != null
    ? `All ${s.available ?? 18} segments entered and back in the trachea at ${fmtTime(s.completeS)}.`
    : `${s.completeness} of ${s.available ?? 18} segments entered${training ? '; the run was finished before all of them were entered and the tip was back in the trachea' : ''}.`;
  const aidBox = $('sum-aids');
  aidBox.textContent = '';
  aidBox.hidden = !training;
  if (training) {
    aidBox.append(el('h3', null, 'Training aids shown'));
    const use = s.aidUse || (opts.original && opts.original.aidUse);
    const ul = el('ul', 'sum-aid-list');
    for (const line of describeAidUse(use)) ul.append(el('li', null, line));
    aidBox.append(ul);
  }
  // the map is drawn once the card is on screen, so the canvas has its size
  requestAnimationFrame(() => { resultsMap.angle = 0; resultsMap.set(app.airway, app.drill ? app.drill.path : [], status); });
}

/** The results' rows on the lens and the suction (runs recorded before v0.10.0 have none). */
function lensRows(c) {
  if (!c) return [];
  const by = [['wipe', 'on the wall'], ['flush', 'by flushing'], ['gauze', 'with gauze']].filter(([k]) => c.cleared[k]).map(([k, how]) => `${c.cleared[k]} ${how}`);
  return [
    ['Saline instilled', c.flushes ? `${c.salineMl.toFixed(1)} mL in ${c.flushes} ${c.flushes === 1 ? 'flush' : 'flushes'}` : 'None'],
    // (runs recorded before v0.11.0 have no account of where it went)
    // All that came up, saline or not, since a suction trap cannot tell them apart: it can be more than was instilled.
    ...((c.flushes || c.suckedMl) && c.suckedMl !== undefined ? [
      ['Total fluid returned by suction', `${c.suckedMl.toFixed(1)} mL${c.salineMl ? ` (${Math.round((100 * c.suckedMl) / c.salineMl)}% of the saline volume)` : ''}`],
      ...(c.flushes ? [['Fluid balance', `${Math.abs(c.salineMl - c.suckedMl).toFixed(1)} mL ${c.salineMl >= c.suckedMl ? 'more instilled than returned' : 'more returned than instilled'}`]] : []),
    ] : []),
    ...(c.bleeding ? [['Bleeding from', `${LOST_NAMES[c.bleeding.slot] || c.bleeding.slot}: ${c.bleeding.lostMl.toFixed(0)} mL so far, ${c.bleeding.stopped ? 'stopped' : 'still oozing at the end'}`]] : []),
    ...(c.secretions ? [
      [`Segments with ${BLOODY.includes(c.secretions.kind) ? 'blood' : 'mucus'} cleared`, c.secretions.of ? `${c.secretions.cleared} of ${c.secretions.of}` : 'None held any'],
      ...(c.secretions.blocks ? [[`Channel blocked with ${BLOODY.includes(c.secretions.kind) ? 'clot' : 'mucus'}`, c.secretions.blocks === 1 ? 'Once' : `${c.secretions.blocks} times`]] : []),
    ] : []),
    ['Suction', c.suctionS ? `${c.suctionS.toFixed(1)} s, ${c.wallS ? `${c.wallS.toFixed(1)} s of it on the wall (longest ${c.longestWallS.toFixed(1)} s)` : 'none on the wall'}` : 'None'],
    ['Suction marks left on the wall (estimate: from 1.5 s in one place)', String(c.marks)],
    ...(gfx.drops ? [['Lens cleared', by.length ? by.join(', ') : c.dirtyS ? 'Not cleared' : '-'], ['Time with the lens dirty', `${c.dirtyS.toFixed(1)} s`]] : []),
  ];
}

function showSummary(s, opts) {
  const box = $('summary-body');
  box.textContent = '';
  showResults(s, opts);
  const lost = s.lostStart, lostName = (id) => LOST_NAMES[id] || id || 'unknown';
  const rows = [
    ...(lost ? [['Start', `Lost scope: in the ${lostName(lost.at)}${lost.at !== lost.branch ? ` (aimed for the ${lostName(lost.branch)})` : ''}`]] : []),
    ['Segments entered (completeness, Cold 2020)', `${s.completeness} / ${s.available ?? 18}`],
    ['Structured progress (Cold 2020)', `${s.structuredProgress} / ${s.available ?? 18}`],
    ['Mean time between segments (Cold 2020)', s.intersegmentalS == null ? '-' : `${s.intersegmentalS.toFixed(1)} s`],
    ['Procedure time (Ost 2001)', fmtTime(s.procedureS)],
    ['Segments seen (Ost 2001)', `${s.seen} / ${s.available ?? 18}`],
    ['Red-out time (Ost 2001)', `${s.redOutS.toFixed(1)} s`],
    ['Tip wall contacts (Ost 2001)', String(s.tipContacts)],
    ['Carina contacts', String(s.carinaContacts)],
    ['Excess force events', String(s.excessForce)],
    ['Peak frontal tip force', s.frontalMaxN == null ? '-' : `${s.frontalMaxN.toFixed(2)} N`],
    [`Time with the frontal tip force over ${s.traumaN ?? 0.8} N (the range reported for mucosal trauma)`, s.frontalOverS == null ? '-' : `${s.frontalOverS.toFixed(1)} s`],
    ...lensRows(s.lensCare),
    ['Centred while moving (central half of the lumen)', s.centringGoodPct == null ? '-' : `${s.centringGoodPct.toFixed(0)}% of moving time`],
    ['Mean angle between view and bronchus', s.axisAngleDeg == null ? '-' : `${s.axisAngleDeg.toFixed(0)}°`],
    ['View steadiness while holding still', s.stabilityDegS == null ? '-' : `${s.stabilityDegS.toFixed(1)}°/s RMS`],
    ['Handle rolled beyond 90°', `${s.postureS.toFixed(1)} s`],
    ['Deepest airway reached (generation, main bronchi = 1)', s.deepestBranch ? `${s.deepestBranch} (${s.deepestGeneration})` : '-'],
    ['Anatomy', (opts.replay ? (app.replayHeader && app.replayHeader.anatomyPreset ? describePrivate(app.privatePreset && app.privatePreset.info) : describeAnatomy(app.replayHeader && app.replayHeader.variants))
      : app.anatomy.mode === 'private' ? describePrivate(app.privatePreset && app.privatePreset.info)
      : `${app.anatomy.mode === 'random' ? `Random (seed ${app.seed}): ` : app.anatomy.mode === 'custom' ? 'Chosen: ' : ''}${describeAnatomy(app.variants)}`)],
  ];
  if (s.upper && !(s.checklist && s.checklist.fromMouth)) box.append(upperSection(s));
  if (s.checklist) box.append(checklistSection(s));
  if (s.targets) box.append(targetSection(s));
  const t = el('table', 'sum-table');
  for (const [k, val] of rows) { const tr = el('tr'); tr.append(el('th', null, k), el('td', null, val)); t.append(tr); }
  box.append(t);
  box.append(el('p', 'sum-order', s.order.length ? `Order: ${s.order.join(' → ')}` : 'No segment entered.'));
  if (s.standardOrder && s.standardOrder.standard !== null) {
    const so = s.standardOrder, first = so.firstSide === 'R' ? 'right' : 'left';
    box.append(el('p', `sum-order ${so.standard ? 'order-ok' : 'order-off'}`, so.standard
      ? `Standard order: yes. One lung at a time (${first} first), and in each the upper lobe, the middle lobe or lingula, the superior segment, then the basal segments.`
      : `Standard order: no. ${so.issues.slice(0, 4).join('; ')}${so.issues.length > 4 ? `; and ${so.issues.length - 4} more` : ''}. The usual sequence is one lung at a time, and in each the upper lobe, the middle lobe or lingula, the superior segment, then the basal segments (checklist steps 7 and 8).`));
  }
  const missing = SLOTS.filter((x) => !s.entered.includes(x) && !(s.missing || []).includes(x));
  if (missing.length && missing.length < (s.available ?? 18)) box.append(el('p', 'sum-order', `Not entered: ${missing.join(', ')}`));
  box.append(el('p', 'sum-note', 'Raw measures only: no combined score and no pass mark. Contact and force thresholds are estimates until they are checked against real procedures.'));
  if (opts.replay && opts.original) {
    const o = opts.original;
    const same = ['completeness', 'structuredProgress', 'tipContacts', 'excessForce'].every((k) => o[k] === s[k]) && Math.abs((o.procedureS || 0) - s.procedureS) < 1e-6
      && (!o.checklist || (s.checklist && o.checklist.stepsPassed === s.checklist.stepsPassed && o.checklist.rightFirstTime === s.checklist.rightFirstTime));
    box.append(el('p', same ? 'sum-ok' : 'sum-warn', same ? 'Replay matches the recorded run.' : 'Replay differs from the recorded run (made with different data or code).'));
  }
  $('summary-title').textContent = opts.replay ? 'Replay finished' : s.drill === 'name-as-you-go' ? 'Name-as-you-go run finished' : s.mode === 'training' ? 'Training run finished' : 'Run finished';
  $('sum-download').hidden = !!opts.replay;
  $('sum-watch').hidden = !!opts.replay || !app.last;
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
  $('confirm-save').onclick = () => { done(); finishRun(); };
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
    if (app.anatomy.mode === 'private') { app.anatomy = { mode: 'reference', used: false }; rebuildAnatomy([]).then(newRun); }
    $('start-anatomy').value = 'reference';
    toast('This browser no longer keeps the airway file');
    if (app.refreshStartNote) app.refreshStartNote();
  });
  $('start-connect').addEventListener('click', () => hud.connectBtn.click());
  $('pause-resume').addEventListener('click', () => togglePause(false));
  $('pause-finish').addEventListener('click', finishRun);
  $('sum-map-left').addEventListener('click', () => resultsMap.turn(-30));
  $('sum-map-right').addEventListener('click', () => resultsMap.turn(30));
  $('pause-restart').addEventListener('click', () => confirmLeave(() => { newRun(); showOverlay(null); }, 'restart'));
  $('pause-menu').addEventListener('click', () => confirmLeave(() => { newRun(); buildStart(); showOverlay('start'); }));
  $('pause-controls').addEventListener('click', openControls);
  $('pause-graphics').addEventListener('click', openGraphics);
  $('sum-new').addEventListener('click', () => { newRun(); showOverlay(null); });
  $('sum-menu').addEventListener('click', () => { newRun(); buildStart(); showOverlay('start'); });
  $('sum-download').addEventListener('click', () => app.last && download(`bronchsim-run-${stamp()}.bsrp`, app.last.buffer, 'application/octet-stream'));
  $('sum-watch').addEventListener('click', () => app.last && startReplay(app.last.buffer));
  for (const b of document.querySelectorAll('#replay-bar [data-speed]')) b.addEventListener('click', () => setReplaySpeed(Number(b.dataset.speed)));
  $('replay-stop').addEventListener('click', () => { newRun(); showOverlay(null); });
  $('btn-menu').addEventListener('click', () => {
    if (app.dialog) return;
    if (app.drill && app.drill.phase === 'running') togglePause(true);
    else if (app.overlay === 'pause') confirmLeave(() => { newRun(); buildStart(); showOverlay('start'); });
    else { buildStart(); showOverlay('start'); }
  });
  $('btn-help').addEventListener('click', () => $('help').toggleAttribute('hidden'));
  $('start-help').addEventListener('click', () => $('help').toggleAttribute('hidden'));
  $('btn-controls').addEventListener('click', openControls);
  $('start-controls').addEventListener('click', openControls);
  $('start-graphics').addEventListener('click', openGraphics);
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
}

function togglePause(on) {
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
    const { physics, fluid } = app.overrides;
    if (physics || fluid) localStorage.setItem(TUNING_KEY, JSON.stringify({ ...(physics ? { physics } : {}), ...(fluid ? { fluid } : {}) }));
    else localStorage.removeItem(TUNING_KEY);
  } catch { /* private mode */ }
}

function wireDebug() {
  debug.on('apply-scope', (o) => {
    app.overrides = {
      ...(o.rigidTipMm != null ? { rigidTipMm: o.rigidTipMm } : {}), ...(o.bendingMm != null ? { bendingMm: o.bendingMm } : {}),
      ...(app.overrides.physics ? { physics: app.overrides.physics } : {}),
      ...(app.overrides.fluid ? { fluid: app.overrides.fluid } : {}),
    };
    app.approach = o.approach;
    newRun();
    toast(`Scope: rigid tip ${v(app.drill.preset.rigid_tip_mm)} mm, bending section ${v(app.drill.preset.bending_section_mm)} mm, ${app.approach === 'head' ? 'head end' : 'front'} approach`);
  });
  debug.on('gyro', (o) => {
    if (o.enabled != null) settings.gyro.enabled = o.enabled;
    if (o.gain != null) settings.gyro.gain = o.gain;
    if (o.deadZoneDeg != null) settings.gyro.deadZoneDeg = o.deadZoneDeg;
    saveSettings(settings); applySettings();
    refreshDevices();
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

// ---------------------------------------------------------------- the loop
let lastT = performance.now(), acc = 0, physMs = 0, fps = 60, fpsAcc = 0, fpsN = 0, dbgAcc = 0;

function tick() {
  const d = app.drill;
  const snap = { roll: composer.roll, lever: composer.lever };
  const f = composer.tick(STEP);
  if ((ds.connected && ds.active()) || (pad.connected && pad.active())) noteInput('pad');
  // a menu or overlay is open: the controller works it (D-pad or left stick, Cross, Circle, right stick to scroll)
  // and nothing reaches the scope; Options or Esc still resumes from the pause menu
  const mctx = menuContext();
  padMenuUi.update(mctx, mctx ? padMenu() : null, STEP, app.inputKind === 'pad');
  if (mctx) {
    composer.roll = snap.roll; composer.lever = snap.lever; composer.cancelNeutral();
    if ((f.buttons & BTN.pause) && app.overlay === 'pause' && !app.dialog) togglePause(false);
    return;
  }
  if (app.dialog) { composer.roll = snap.roll; composer.lever = snap.lever; return; }
  if (app.namer) {
    // the choices card is open: the scope holds still (the clock runs on), and the controls choose instead; a
    // mapped button pressed on the card does nothing to the scope (Circle is lever to neutral by default: its ease
    // back to neutral would otherwise start after the card closed, feedback 20/12/2026)
    composer.roll = snap.roll; composer.lever = snap.lever; composer.cancelNeutral();
    namerInput(f);
    if (d && d.phase === 'running' && app.mode === 'live') {
      const hold = { advance: 0, roll: quant(snap.roll), lever: quant(snap.lever), suction: 0, buttons: 0 };
      d.tick(hold);
      gateTick(d, hold);
      if (app.aidUse) for (const [name] of AIDS) if (app.ui[name]) app.aidUse[name].s += STEP;
      if (d.phase === 'finished') onFinished();
    }
    return;
  }
  const b = f.buttons;
  if (b & BTN.name) openNamer();
  if (b & BTN.labels) setAid('labels', !app.ui.labels);
  if (b & BTN.overview) setAid('overview', !app.ui.overview);
  if (b & BTN.clock) setAid('clock', !app.ui.clock);
  if (b & BTN.tracker) setAid('tracker', !app.ui.tracker);
  if (b & BTN.where) setAid('where', !app.ui.where);
  if (b & BTN.pause) {
    if (app.overlay === 'pause') togglePause(false);
    else if (d && (d.phase === 'running' || d.phase === 'ready')) togglePause(true);
  }
  const blocked = !d || !app.meshReady || app.overlay === 'start' || app.overlay === 'summary' || d.phase === 'paused' || d.phase === 'finished';
  if (app.mode === 'replay') {
    composer.roll = snap.roll; composer.lever = snap.lever;
    if (blocked) return;
    const rf = app.replay.next();
    if (!rf) { d.finish(); onFinished(); return; }
    d.tick(rf);
    targetTick(d);
    return;
  }
  if (blocked) { composer.roll = snap.roll; composer.lever = snap.lever; return; }
  let frame = f, injected = false;
  // test hook: frames pushed into app.inject (from the console or the headless check) drive the scope instead
  if (app.inject && app.inject.length) {
    const g = app.inject.shift();
    frame = { advance: quant(g.advance), roll: quant(g.roll), lever: quant(g.lever), suction: quant(g.suction || 0), buttons: g.buttons || 0 };
    injected = true;
  }
  d.tick(frame);
  gateTick(d, frame);
  targetTick(d);
  lensNotes(d);
  if (d.phase === 'running' && app.aidUse) for (const [name] of AIDS) if (app.ui[name]) app.aidUse[name].s += STEP;
  if (injected && !app.inject.length) {
    app.injectDone = { hash: d.rod.stateHash(), ticks: d.ticks };
    composer.roll = frame.roll; composer.lever = frame.lever;
  }
  if (d.phase === 'finished') onFinished();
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
    map: app.ui.overview ? (MAP_SIZES[settings.map.size] || MAP_SIZES.m)[1] : 0, learn: !!app.ui.learn,
    left: !tall && dbg && !dbg.hidden ? dbg.offsetWidth : 0, // the debug panel sits along the left edge
  });
  const css = document.documentElement.style, seen = `${at.circle.cx} ${tall && hudEl.offsetHeight} ${JSON.stringify(at.learn)}`;
  if (seen !== layout.seen) {
    layout.seen = seen;
    css.setProperty('--picx', `${at.circle.cx}px`);
    css.setProperty('--hudh', `${tall ? hudEl.offsetHeight : 0}px`);
    if (at.learn) {
      const l = $('learn').style;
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
  const lens = smoothedLens(d.lens, dt);
  scopeView.setPose(lens.pos, lens.fwd, lens.up);
  scopeView.setCare(d.care, gfx.drops); // the saline, the suction and what is on the lens
  scopeView.updateExposure(app.sdf, lens.pos, lens.fwd, lens.up, dt);
  scopeView.setMarkers(namingMarkers(d, dt), settings.markers);
  scopeView.render({ cx: L.circle.cx * dpr, cy: L.circle.cy * dpr, r: L.circle.r * dpr }, dt);
  if (app.ui.overview) {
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
  if (app.ui.overview) drawOrientation(octx, { x: L.ov.x, y: L.H - L.ov.y - L.ov.h, w: L.ov.w, h: L.ov.h }, overview.angle, { size: 13 });
  hud.drawOverlay(octx, app.airway, app.sdf, d.scorer, lens, L.circle, scopeView.halfFov);
  const ro = d.readout();
  if (!gfx.drops && ['drops', 'mucus', 'blood', 'fog'].includes(ro.lens)) ro.lens = 'clear'; // not drawn (Graphics)
  if (app.ui.learn && app.learning) hud.setLearn(learningFor(app.learning, app.airway && app.airway.byId, ro.live && ro.live.branch));
  hud.update(ro, d, {
    replay: app.mode === 'replay', replaySpeed: app.replaySpeed, leverCmd: app.mode === 'replay' ? null : composer.lever,
    leverHold: (ds.connected && ds.lever.hold) || (pad.connected && !pad.suppressed && pad.lever.hold), clutch: !!(composer.last.buttons & BTN.clutch),
  });
  rumble(d);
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
  if (app.testing || !frameDue(now, lastT, gfx.cap)) return;
  const real = Math.max(0, (now - lastT) / 1000), dt = Math.min(0.1, real);
  lastT = now;
  acc += dt * (app.mode === 'replay' ? app.replaySpeed : 1);
  let n = 0;
  const t0 = performance.now();
  while (acc >= STEP && n < 24) { tick(); acc -= STEP; n++; }
  if (n >= 24) acc = 0;
  if (n) physMs = physMs * 0.9 + ((performance.now() - t0) / n) * 0.1;
  draw(dt);
  fpsAcc += real; fpsN++;
  if (fpsAcc >= 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; showFps(); }
  dbgAcc += dt;
  if (dbgAcc > 0.125 && app.drill) {
    dbgAcc = 0;
    debug.updateLive({ drill: app.drill, fps, physMs, red: scopeView.red, exposure: scopeView.exposure, seed: app.seed, gyro: ds.connected ? ds.gyro : null, rumble: app.rumbleParts });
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
  if (document.hidden && app.drill && app.drill.phase === 'running' && app.mode === 'live') togglePause(true);
  lastT = performance.now(); acc = 0;
});

// ---------------------------------------------------------------- small UI helpers
function setLoading(text) {
  const e = $('loading');
  e.hidden = !text;
  if (text) $('loading-text').textContent = text;
}
let toastTimer = null;
function toast(text, ms = 3500) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function fatal(text) {
  const e = document.getElementById('loading');
  if (e) { e.hidden = false; document.getElementById('loading-text').textContent = text; }
}

// ---------------------------------------------------------------- start
async function main() {
  setLoading('Loading data');
  const [table, scopes, scoring] = await Promise.all([
    getJSON(TABLE_FILE), getJSON('data/scopes.json'), getJSON('data/scoring.json'),
  ]);
  app.data = { table, scopes, scoring, upper: null };
  // the upper airway (mouth start) is optional: without it the start menu offers the trachea and lost starts only
  try { app.data.upper = await getJSON(UPPER_FILE); } catch (err) { console.warn('upper airway not loaded:', err.message); }
  getJSON('data/learning-points.json').then((lp) => { app.learning = lp; hud._learnId = undefined; }).catch(() => { /* optional */ });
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
  app.drillType = ['name', 'name-as-you-go'].includes(drillPref) ? 'name-as-you-go' : drillPref === 'target' ? 'target' : 'segment-reach';
  // '+' in a query string reads as a space (LB1+2, LB7+8); Bubblesheet's CT atlas calls LB7+8 'LB8'
  const tq = params.get('targets');
  app.targetChoice = (tq && (tq.replace(/ /g, '+') === 'LB8' ? 'LB7+8' : tq.replace(/ /g, '+'))) || prefs.targets || 'random3';
  app.from = params.get('from') === 'bubblesheet' ? 'bubblesheet' : null;
  const swPref = params.get('start') || prefs.startWhere;
  app.startWhere = swPref === 'lost' || (swPref === 'mouth' && app.data.upper) ? swPref : 'trachea';
  const secPref = params.get('secretions') || prefs.secretions;
  app.secretions = SECRETIONS.includes(secPref) ? secPref : 'none';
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
      for (const k of Object.keys(fluidDefaults())) if (Number.isFinite(t.fluid[k])) fluid[k] = t.fluid[k];
      if (Object.keys(fluid).length) app.overrides.fluid = fluid;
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
  await rebuildAnatomy(app.anatomy.mode === 'random' ? drawAnatomy(table, app.seed).variants : [], app.startWhere === 'mouth');
  newRun();
  buildStart();
  showOverlay(params.has('autostart') ? null : 'start');
  app.renderer = renderer; app.scopeView = scopeView; app.overviewView = overview;
  window.__sim = app; // for the console and the headless browser check
  requestAnimationFrame((t) => { lastT = t; loop(t); });
}

main().catch((err) => { console.error(err); fatal('Could not start: ' + (err && err.message ? err.message : err)); });
