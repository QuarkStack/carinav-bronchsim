// Control settings: lever inversion per input, the clutch mode, button and key assignments, mouse wheel
// smoothing, view smoothing, rumble and the gyro. Saved to localStorage on every change; "Reset to defaults"
// puts every value back. Pure (no DOM): main.js applies a settings object to the devices, and the Controls
// dialog edits it. Settings are not recorded in replays: they shape the control frames, and the frames are.

export const SETTINGS_KEY = 'bronchsim.controls';
export const SETTINGS_VERSION = 12;

/** Actions a controller button or a key can be given. Held actions act while down; the rest act on the press. */
export const ACTIONS = {
  none: { label: 'Nothing' },
  clutch: { label: 'Clutch (gyro roll)', held: true },
  fine: { label: 'Fine control (hold)', held: true },
  recentre: { label: 'Recentre roll' },
  labels: { label: 'Orifice labels' },
  overview: { label: 'Outside view' },
  clock: { label: 'Clock ring' },
  tracker: { label: 'Segment tracker' },
  where: { label: 'Tip position' },
  pause: { label: 'Pause' },
  leverHold: { label: 'Stick lever: hold mode on or off' },
  tipUp: { label: 'Lever: tip up', held: true },
  tipDown: { label: 'Lever: tip down', held: true },
  leverNeutral: { label: 'Lever to neutral' },
  suction: { label: 'Suction', held: true },
  flush: { label: 'Instill Solution: opens the menu, then gives the choice', held: true },
  pot: { label: 'Seal the specimen pot (lavage)' },
  balloon: { label: 'Balloon blocker (bleeding drill): opens the card, then gives the choice' },
  vacuum: { label: 'Wall suction: 150 or 80 mmHg' },
  spray: { label: 'Lignocaine: one 2 mL dose' },
  jaw: { label: "Jaw thrust with Larson's manoeuvre: tap for on and off, or hold" },
  help: { label: 'Call for help (with laryngospasm switched on)' },
  oxygen: { label: 'Oxygen by nasal prongs: 2, 4, 6 L/min, then off' },
  advance: { label: 'Advance', held: true },
  withdraw: { label: 'Withdraw', held: true },
  rollLeft: { label: 'Rotate anticlockwise', held: true },
  rollRight: { label: 'Rotate clockwise', held: true },
  name: { label: 'Name the opening (name-as-you-go drill)' },
};

/** Controller buttons, by the names the DualSense parser uses, with their index in the standard gamepad mapping. */
export const PAD_BUTTONS = [
  ['cross', 'Cross', 0], ['circle', 'Circle', 1], ['square', 'Square', 2], ['triangle', 'Triangle', 3],
  ['l1', 'L1', 4], ['r1', 'R1', 5], ['l2', 'L2 (trigger)', 6], ['r2', 'R2 (trigger)', 7],
  ['create', 'Create', 8], ['options', 'Options', 9], ['l3', 'L3 (press left stick)', 10], ['r3', 'R3 (press right stick)', 11],
  ['dpadUp', 'D-pad up', 12], ['dpadDown', 'D-pad down', 13], ['dpadLeft', 'D-pad left', 14], ['dpadRight', 'D-pad right', 15],
  ['ps', 'PS button', 16], ['touchpad', 'Touchpad click', 17], ['mute', 'Mute', null],
];

/** Keyboard actions, in the order the dialog lists them. */
export const KEY_ACTIONS = ['advance', 'withdraw', 'rollLeft', 'rollRight', 'tipUp', 'tipDown', 'leverNeutral', 'fine',
  'suction', 'vacuum', 'flush', 'pot', 'balloon', 'spray', 'jaw', 'help', 'oxygen', 'recentre', 'labels', 'overview', 'pause', 'name'];

/** Keys the page keeps for itself (the aids that have a key of their own, sound, the outside view, the debug panel, start). */
export const RESERVED_KEYS = {
  KeyC: 'clock ring', KeyT: 'segment tracker', KeyP: 'tip position', KeyI: 'learning points', KeyM: 'sound on or off', BracketLeft: 'outside view', BracketRight: 'outside view', Minus: 'outside view zoom', Equal: 'outside view zoom',
  Backquote: 'debug panel', Enter: 'start',
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`Digit${n}`, 'choices on a card'])),
};

/** Outside view sizes: label and scale on the default box (about 240 by 310 px on a wide screen). */
export const MAP_SIZES = { s: ['Small', 0.8], m: ['Medium', 1], l: ['Large', 1.5], xl: ['Extra large', 2.1] };

/** Range of the key speed sliders, as a fraction of the fastest key speeds (KEY_FULL). */
export const KEY_SPEED_MIN = 0.1, KEY_SPEED_MAX = 1.5;
/** The longest a held suction key may take to press the button right down (s). */
export const KEY_SUCTION_MAX_S = 3;
/** The fastest key speeds (100%): advance mm/s, rotate deg/s, lever seconds from neutral to full flex. */
export const KEY_FULL = { advanceMmS: 20, rollDegS: 120, leverNeutralToFullS: 0.75 };

/** Top of the rumble sliders (N at the tip). Normal driving reads under 4 N; a hard wedge reaches 8 N or more. */
export const RUMBLE_MAX_N = 10;
/** Range of the rumble curve (power on the way from the start force to the full force; 1 = straight line). */
export const RUMBLE_CURVE_MIN = 1, RUMBLE_CURVE_MAX = 5;

/**
 * Rumble level (0..1) for a tip force. t = how far the force is from the start force to the full force (0..1);
 * the level is strength x t^curve, so a curve of 3 stays barely felt over the first quarter (1.6% of full
 * strength at t = 0.25) and rises steeply near the full force. The hard limit gives a full pulse elsewhere.
 */
export function rumbleLevel(r, forceN) {
  if (!(forceN > r.startN)) return 0;
  const t = Math.min(1, (forceN - r.startN) / Math.max(0.01, r.fullN - r.startN));
  return Math.pow(t, r.curve ?? 1) * r.strength;
}

/** Share of the strength that the push rumble reaches, and its pulse period while the hand slips (ms). */
export const PUSH_RUMBLE_SHARE = 0.5, PUSH_RUMBLE_PULSE_MS = 90;

/**
 * Rumble level (0..1) for the push the hand gives at the entry (r.push on): none below 60% of the slip force,
 * rising to PUSH_RUMBLE_SHARE x strength at the slip force; while the hand slips (the scope will not go further)
 * it pulses between that level and 40% of it. The page takes the larger of this and the tip-force level.
 */
export function pushRumbleLevel(r, pushN, slipN, slipping, nowMs = 0) {
  if (!r.push || !(slipN > 0)) return 0;
  const top = PUSH_RUMBLE_SHARE * r.strength;
  if (slipping) return Math.floor(nowMs / PUSH_RUMBLE_PULSE_MS) % 2 ? top : 0.4 * top;
  const t = Math.min(1, Math.max(0, (pushN - 0.6 * slipN) / (0.4 * slipN)));
  return t * t * top;
}

/** How long the rumble takes to fade once movement stops (s), with rumble.onlyMoving on. */
export const RUMBLE_FADE_S = 0.15;
const DEG = Math.PI / 180;

/**
 * Movement gate for the rumble (rumble.onlyMoving, asked for 18/12/2026): a steady force with the hands still gives
 * no rumble. The gate is 1 while the scope moves (an advance or withdraw command, the insertion changing, or the
 * handle turning) or while the lever moves and the tip force is rising (the lever going the way that presses
 * harder); otherwise it fades to 0 over RUMBLE_FADE_S. The page multiplies the tip, push and hard-limit rumble by it.
 * update() takes one physics tick: { insertion (mm), roll (rad), lever (rad), force (N at the tip), advance (command) }.
 */
export class RumbleGate {
  constructor(fadeS = RUMBLE_FADE_S) { this.fadeS = fadeS; this.reset(); }
  reset() { this.level = 0; this.prev = null; this.forceRate = 0; }
  update(s, dt) {
    const p = this.prev;
    this.prev = { insertion: s.insertion, roll: s.roll, lever: s.lever, force: s.force };
    if (!p || !(dt > 0)) return this.level;
    const ins = Math.abs(s.insertion - p.insertion) / dt, roll = Math.abs(s.roll - p.roll) / dt, lever = Math.abs(s.lever - p.lever) / dt;
    // the force rate is low-passed (50 ms) so tick-to-tick jitter in a wedge does not flicker the gate
    this.forceRate += ((s.force - p.force) / dt - this.forceRate) * Math.min(1, dt / 0.05);
    const moving = (s.advance || 0) !== 0 || ins > 0.5 || roll > 3 * DEG || (lever > 5 * DEG && this.forceRate > 0);
    this.level = moving ? 1 : Math.max(0, this.level - dt / this.fadeS);
    return this.level;
  }
}

/**
 * Bumps (asked for 19/12/2026): a short pulse when the force at the tip jumps, for the small knocks and catches
 * felt as the scope moves. The threshold is the rise rate of the tip force (N/s, low-passed over 20 ms). Default
 * 20 N/s since 20/12/2026 (asked for after trying 40): in six recorded practice runs re-run on the v0.6.0 physics,
 * 20 N/s gives about 37 bumps a minute of driving (between the 95th and 98th centile of the rising force rate while
 * moving); 10 N/s gave about 53, 40 N/s about 23 (the first default, the 98th centile) and 60 N/s about 17.
 */
export const BUMP_NPS_MIN = 5, BUMP_NPS_MAX = 150, BUMP_NPS_DEFAULT = 20;
/**
 * Push bumps (asked for 20/12/2026): the same knock when the push felt at the entry (the hand's axial force) rises
 * faster than its own, lower threshold, so that driving full speed into a main bronchus knocks often and slow
 * driving does not. Default 1.5 N/s from scripted 8 s runs on the standard scope from the start pose: full speed
 * into the carina and on into a main bronchus gave 5 to 16 knocks (1 N/s 8 to 18, 2 N/s 4 to 14, 5 N/s 0 to 8),
 * half speed 0 (0.5 N/s gave 1).
 */
export const PUSH_BUMP_NPS_MIN = 0.5, PUSH_BUMP_NPS_MAX = 20, PUSH_BUMP_NPS_DEFAULT = 1.5;
/** Pulse length and the quiet time after it (ms); the rate must also fall below 70% of the threshold to re-arm. */
export const BUMP_PULSE_MS = 60, BUMP_REFRACTORY_MS = 150, BUMP_REARM = 0.7;

/**
 * Bump detector: update() takes one physics tick (tip force in N, dt in s, the rumble settings) and returns the
 * bump level (0 to the strength). A pulse is half strength at the threshold, full when the rate reaches twice the
 * threshold during the pulse.
 */
export class BumpDetector {
  /** o.key / o.on: the threshold and on-off settings (rumble.bumpNps and rumble.bump, or the push pair). */
  constructor(o = {}) {
    this.key = o.key || 'bumpNps'; this.on = o.on || 'bump';
    this.min = o.min ?? BUMP_NPS_MIN; this.max = o.max ?? BUMP_NPS_MAX; this.def = o.def ?? BUMP_NPS_DEFAULT;
    this.reset();
  }
  reset() { this.prev = null; this.rate = 0; this.t = 0; this.last = -1; this.amp = 0; this.armed = true; this.level = 0; }
  update(forceN, dt, r) {
    const p = this.prev;
    this.prev = forceN;
    if (p === null || !(dt > 0)) { this.level = 0; return 0; }
    this.t += dt;
    this.rate += ((forceN - p) / dt - this.rate) * Math.min(1, dt / 0.02);
    const thr = Math.min(this.max, Math.max(this.min, Number(r[this.key]) || this.def));
    if (this.rate < BUMP_REARM * thr) this.armed = true;
    const quiet = this.last < 0 || this.t - this.last >= (BUMP_PULSE_MS + BUMP_REFRACTORY_MS) / 1000 - 1e-9;
    if (this.armed && quiet && this.rate > thr) {
      this.armed = false;
      this.last = this.t;
      this.amp = Math.min(1, 0.5 + 0.5 * (this.rate / thr - 1));
    }
    const on = this.last >= 0 && this.t - this.last < BUMP_PULSE_MS / 1000 - 1e-9;
    // the pulse grows with the peak rate while it lasts (the rate is only just over the threshold when it fires)
    if (on) this.amp = Math.max(this.amp, Math.min(1, 0.5 + 0.5 * (this.rate / thr - 1)));
    this.level = on && r[this.on] !== false ? this.amp * r.strength : 0;
    return this.level;
  }
}

/**
 * Name-as-you-go markers (debug panel, saved with the controls; asked for 20/12/2026): when a ring shows (reach in
 * mm, cone in degrees from the view's centre, how far past a mark the tip may be, and within how many lumen radii
 * of a mark only the arrow is drawn) and how see-through each kind is (0 = invisible, 1 = solid). target: the most
 * centred ring, the one Name opens; other: the other rings in the cone; card: the ring the choices card is asking
 * about. Every replay of the naming drill records them (header.markers).
 */
export const pushBumpDetector = () => new BumpDetector({ key: 'pushBumpNps', on: 'pushBump', min: PUSH_BUMP_NPS_MIN, max: PUSH_BUMP_NPS_MAX, def: PUSH_BUMP_NPS_DEFAULT });

export const MARKER_RANGES = {
  maxMm: [20, 100, 1, 50], maxDeg: [10, 70, 1, 50], maxMarks: [1, 10, 1, 4], pastMm: [0, 6, 0.5, 3], nearRadii: [0, 5, 0.1, 2.5],
  targetRing: [0, 1, 0.01, 0.4], targetArrow: [0, 1, 0.01, 0.3], otherRing: [0, 1, 0.01, 0.12],
  cardRing: [0, 1, 0.01, 0.95], cardArrow: [0, 1, 0.01, 0.9],
};
export const MARKER_DEFAULTS = Object.fromEntries(Object.entries(MARKER_RANGES).map(([k, r]) => [k, r[3]]));

export const LEVER_INPUTS = [
  ['keyboard', 'Keyboard keys'], ['mouse', 'Mouse right-drag'], ['touch', 'Touch lever slider'],
  ['stick', 'Controller stick'], ['dpad', 'Controller D-pad and buttons'],
];

export function defaultSettings() {
  return {
    version: SETTINGS_VERSION,
    // keyboard and mouse follow the thumb lever: the key or drag that goes down flexes the tip up (asked for in
    // feedback, 07/12/2026; version 2 of these settings turns it on for anyone who still had the old default)
    invertLever: { keyboard: true, mouse: true, touch: false, stick: false, dpad: false },
    clutchMode: 'freeze',        // 'freeze': hold the clutch to stop the gyro roll; 'steer': roll follows only while held
    swapSticks: false,           // lever on the right stick, advance and stick roll on the left
    buttons: {
      cross: 'recentre', circle: 'leverNeutral', square: 'name', triangle: 'labels',
      l1: 'clutch', r1: 'fine', l2: 'suction', r2: 'flush',
      create: 'spray', options: 'pause', l3: 'leverHold', r3: 'oxygen',
      dpadUp: 'tipDown', dpadDown: 'tipUp', dpadLeft: 'jaw', dpadRight: 'help',
      ps: 'none', touchpad: 'overview', mute: 'none',
    },
    keys: {
      advance: ['ArrowUp'], withdraw: ['ArrowDown'], rollLeft: ['ArrowLeft'], rollRight: ['ArrowRight'],
      tipUp: ['KeyW'], tipDown: ['KeyS'], leverNeutral: ['Space'], fine: ['ShiftLeft', 'ShiftRight'],
      suction: ['KeyQ'], vacuum: ['KeyV'], flush: ['KeyF'], pot: ['KeyE'], balloon: ['KeyB'], spray: ['KeyG'], jaw: ['KeyJ'], help: ['KeyH'], oxygen: ['KeyX'], recentre: ['KeyR'], labels: ['KeyL'], overview: ['KeyO'], pause: ['Escape'], name: ['KeyN'],
    },
    // controller sticks: response curve, dead zone, and the stick lever's mode. Hold (the lever stays where the
    // stick leaves it, like the real lever) is the default since feedback of 08/12/2026; L3 switches to spring-back
    sticks: { sensitivity: 1, deadZone: 0.1, leverHold: true },
    wheel: { mmPerNotch: 2, smoothingS: 0.15, invert: false },
    // held keys: speed of each movement as a fraction of the fastest (advance 20 mm/s, rotate 120 deg/s, lever from
    // neutral to full in 0.75 s, the speeds before 14/12/2026), and the acceleration while a key is held: it starts
    // at rampStart of that speed and reaches it after rampS (0 = full speed at once). Shift still gives a quarter.
    keyboard: { advance: 0.4, roll: 0.4, lever: 0.4, rampS: 0.5, rampStart: 0.3, suctionS: 1.2 }, // suctionS: how long the suction key takes to press the button right down (23/12/2026)
    view: { smoothingS: 0.025 },
    // grip: 'wheel' (steering-wheel angle against gravity) or 'upright' (gyro only, for a controller held upright;
    // recentre clears its slow drift), added 17/12/2026
    gyro: { enabled: true, gain: 1.5, deadZoneDeg: 2, signs: null, grip: 'wheel' },
    // curve: power on the way from startN to fullN (1 = straight; 3 from 17/12/2026, barely felt over the first
    // quarter, replacing the S-curve that felt linear on the controller)
    // onlyMoving (18/12/2026): rumble only while the scope moves or the lever moves the way that raises the tip force
    // bump/bumpNps (19/12/2026): a short pulse when the tip force jumps faster than bumpNps (N/s)
    rumble: { enabled: true, startN: 0.25, fullN: 0.5, strength: 0.7, mode: 'auto', curve: 3, push: true, onlyMoving: true, bump: true, bumpNps: BUMP_NPS_DEFAULT, pushBump: true, pushBumpNps: PUSH_BUMP_NPS_DEFAULT },
    // outside view (map): size, automatic zoom to the part of the tree ahead of the tip
    map: { size: 'm', autoZoom: true },
    markers: { ...MARKER_DEFAULTS },
  };
}

const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);

/** Deep-merge saved values over the defaults, keeping only known keys with the right types. */
export function mergeSettings(saved) {
  const d = defaultSettings();
  const walk = (base, over) => {
    if (!isObj(over)) return base;
    for (const k of Object.keys(base)) {
      const b = base[k], o = over[k];
      if (o === undefined) continue;
      if (isObj(b)) base[k] = walk(b, o);
      else if (Array.isArray(b)) { if (Array.isArray(o) && o.every((x) => typeof x === 'string')) base[k] = o.slice(0, 4); }
      else if (b === null) { if (Array.isArray(o) && o.length === 3 && o.every((x) => x === 1 || x === -1 || x === 0)) base[k] = o.slice(); }
      else if (typeof b === typeof o) base[k] = o;
    }
    return base;
  };
  const s = walk(d, saved);
  // version 2 (07/12/2026) inverted the keyboard and mouse lever. Settings saved before it kept the old value,
  // which is the opposite of the new default, so take the new one for those two inputs and leave the rest alone.
  if (isObj(saved) && (saved.version ?? 1) < 2) { const d2 = defaultSettings(); s.invertLever.keyboard = d2.invertLever.keyboard; s.invertLever.mouse = d2.invertLever.mouse; }
  // version 3 (18/12/2026) gave the free Square button the new Name action; a Square that was still free gets it
  if (isObj(saved) && (saved.version ?? 1) < 3 && s.buttons.square === 'none') s.buttons.square = 'name';
  // version 4 (20/12/2026) lowered the bump threshold default from 40 to 20 N/s (asked for after trying it); a save
  // still at the old default takes the new one
  if (isObj(saved) && (saved.version ?? 1) < 4 && s.rumble.bumpNps === 40) s.rumble.bumpNps = BUMP_NPS_DEFAULT;
  // version 5 (20/12/2026) widened the marker cone's default from 40 to 50 degrees (asked for); a save still at 40
  // takes the new one
  if (isObj(saved) && (saved.version ?? 1) < 5 && s.markers.maxDeg === 40) s.markers.maxDeg = MARKER_RANGES.maxDeg[3];
  // version 6 (22/12/2026) added the saline flush, on R2 and F, version 7 (23/12/2026) lignocaine, on Create and G, and
  // versions 8 and 9 (24/12/2026) the jaw thrust, on D-pad left and J, and the call for help, on D-pad right and H, and version 10
  // (25/12/2026) oxygen by nasal prongs, on R3 and X, and version 11 (27/12/2026) sealing a specimen pot, on E, and the wall
  // suction, on V (keys alone: the controller has no button left, so Name, which does nothing in the other drills, seals the pot), and version 12 (02/01/2027) the balloon blocker of the bleeding drill, on B (keys alone: Name opens its card there): a button
  // that was still free gets it, and the key does unless it had been given to something else (then the action has no key
  // until one is chosen)
  for (const [from, action, button, key] of [[6, 'flush', 'r2', 'KeyF'], [7, 'spray', 'create', 'KeyG'], [8, 'jaw', 'dpadLeft', 'KeyJ'], [9, 'help', 'dpadRight', 'KeyH'], [10, 'oxygen', 'r3', 'KeyX'], [11, 'pot', null, 'KeyE'], [11, 'vacuum', null, 'KeyV'], [12, 'balloon', null, 'KeyB']]) {
    if (!isObj(saved) || (saved.version ?? 1) >= from) continue;
    if (s.buttons[button] === 'none' && !Object.values(s.buttons).includes(action)) s.buttons[button] = action;
    if (KEY_ACTIONS.some((a) => a !== action && (s.keys[a] || []).includes(key))) s.keys[action] = [];
  }
  s.version = SETTINGS_VERSION;
  s.sticks.sensitivity = Math.min(3, Math.max(0.3, s.sticks.sensitivity));
  s.sticks.deadZone = Math.min(0.4, Math.max(0, s.sticks.deadZone));
  for (const a of ['advance', 'roll', 'lever']) s.keyboard[a] = Math.min(KEY_SPEED_MAX, Math.max(KEY_SPEED_MIN, s.keyboard[a]));
  s.keyboard.rampS = Math.min(2, Math.max(0, s.keyboard.rampS));
  s.keyboard.rampStart = Math.min(1, Math.max(0.05, s.keyboard.rampStart));
  s.keyboard.suctionS = Math.min(KEY_SUCTION_MAX_S, Math.max(0, s.keyboard.suctionS));
  for (const [k, a] of Object.entries(s.buttons)) if (!ACTIONS[a]) s.buttons[k] = 'none';
  if (!['freeze', 'steer'].includes(s.clutchMode)) s.clutchMode = 'freeze';
  if (!['auto', 'classic', 'v2'].includes(s.rumble.mode)) s.rumble.mode = 'auto';
  if (!['wheel', 'upright'].includes(s.gyro.grip)) s.gyro.grip = 'wheel';
  s.rumble.curve = Math.min(RUMBLE_CURVE_MAX, Math.max(RUMBLE_CURVE_MIN, Number(s.rumble.curve) || 3));
  s.rumble.startN = Math.min(RUMBLE_MAX_N - 0.05, Math.max(0.05, s.rumble.startN));
  s.rumble.fullN = Math.min(RUMBLE_MAX_N, Math.max(s.rumble.startN + 0.05, s.rumble.fullN));
  s.rumble.bumpNps = Math.min(BUMP_NPS_MAX, Math.max(BUMP_NPS_MIN, Number(s.rumble.bumpNps) || BUMP_NPS_DEFAULT));
  s.rumble.pushBumpNps = Math.min(PUSH_BUMP_NPS_MAX, Math.max(PUSH_BUMP_NPS_MIN, Number(s.rumble.pushBumpNps) || PUSH_BUMP_NPS_DEFAULT));
  if (!MAP_SIZES[s.map.size]) s.map.size = 'm';
  for (const [k, [lo, hi, , d]] of Object.entries(MARKER_RANGES)) { const x = Number(s.markers[k]); s.markers[k] = Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; }
  for (const a of Object.keys(s.keys)) s.keys[a] = s.keys[a].filter((c) => !RESERVED_KEYS[c]); // keys the page took later
  return s;
}

export function loadSettings(storage = globalThis.localStorage) {
  try { return mergeSettings(JSON.parse(storage.getItem(SETTINGS_KEY) || 'null')); } catch { return defaultSettings(); }
}

export function saveSettings(s, storage = globalThis.localStorage) {
  try { storage.setItem(SETTINGS_KEY, JSON.stringify(s)); return true; } catch { return false; }
}

/**
 * Give a key to an action. The key is taken away from any other action first, so one key never does two things.
 * Returns { ok, reason, movedFrom }.
 */
export function bindKey(s, action, code) {
  if (!KEY_ACTIONS.includes(action)) return { ok: false, reason: 'not a keyboard action' };
  if (RESERVED_KEYS[code]) return { ok: false, reason: `${code} is kept for the ${RESERVED_KEYS[code]}` };
  let movedFrom = null;
  for (const a of KEY_ACTIONS) {
    if (a === action) continue;
    const i = s.keys[a].indexOf(code);
    if (i >= 0) { s.keys[a].splice(i, 1); movedFrom = a; }
  }
  s.keys[action] = [code];
  return { ok: true, movedFrom };
}

/** Which keyboard action a key code does, or null. */
export function keyAction(s, code) {
  for (const a of KEY_ACTIONS) if (s.keys[a].includes(code)) return a;
  return null;
}

/** Readable name for a KeyboardEvent.code. */
export function keyName(code) {
  if (!code) return '(none)';
  const m = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Escape: 'Esc',
    ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl',
    AltLeft: 'Left Alt', AltRight: 'Right Alt', Backspace: 'Backspace', Tab: 'Tab' };
  if (m[code]) return m[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return 'Num ' + code.slice(6);
  return code;
}

/**
 * Stick response: the dead zone first, then a curve. Sensitivity 1 is straight through; above 1 the stick answers
 * faster near the centre (quicker, twitchier), below 1 it answers more slowly there (finer control of small
 * movements, full deflection unchanged). The sign is kept.
 */
export function stickCurve(v, s) {
  const d = s.sticks.deadZone, a = v < 0 ? -v : v;
  if (!(a > d)) return 0;
  const u = (a - d) / (1 - d);
  const e = 1 / s.sticks.sensitivity;
  const out = e === 1 ? u : Math.pow(u > 1 ? 1 : u, e);
  return v < 0 ? -out : out;
}

/**
 * Turn controller button states into control input, through the assignments. state: { name: pressed (bool) or
 * analogue value 0..1 }; prev: the previous states. Returns { held, pressed, lever (-1, 0 or 1 rate, tip up = +1),
 * advance, roll (-1..1), suction, leverHoldToggle, leverNeutral }.
 */
export function mapButtons(s, state, prev, BTN) {
  const out = { held: 0, pressed: 0, lever: 0, advance: 0, roll: 0, suction: 0, leverHoldToggle: false, leverNeutral: false, clutch: false };
  for (const [name] of PAD_BUTTONS) {
    const a = s.buttons[name];
    if (!a || a === 'none') continue;
    const raw = state[name];
    const val = typeof raw === 'number' ? raw : raw ? 1 : 0;
    const down = val > 0.5;
    const p = prev ? prev[name] : undefined;
    const wasDown = (typeof p === 'number' ? p : p ? 1 : 0) > 0.5;
    const edge = down && !wasDown && prev != null;
    switch (a) {
      case 'clutch': if (down) { out.held |= BTN.clutch; out.clutch = true; } break;
      case 'fine': if (down) out.held |= BTN.fine; break;
      case 'suction': out.suction = Math.max(out.suction, val); break;
      case 'flush': if (down) out.held |= BTN.flush; break;
      case 'jaw': if (down) out.held |= BTN.jaw; if (edge) out.pressed |= BTN.jaw; break;
      case 'tipUp': if (down) out.lever += 1; break;
      case 'tipDown': if (down) out.lever -= 1; break;
      case 'advance': if (down) out.advance += 1; break;
      case 'withdraw': if (down) out.advance -= 1; break;
      case 'rollLeft': if (down) out.roll -= 1; break;
      case 'rollRight': if (down) out.roll += 1; break;
      case 'leverHold': if (edge) out.leverHoldToggle = true; break;
      case 'leverNeutral': if (edge) out.leverNeutral = true; break;
      default: if (edge && BTN[a]) out.pressed |= BTN[a];
    }
  }
  return out;
}
