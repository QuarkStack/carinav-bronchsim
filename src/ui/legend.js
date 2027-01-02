// The legend along the bottom of the page (feedback 22/12/2026: follow the device used last, show its own keys or
// buttons, and be large enough to read at a glance). It is built from the controls as they are set now, so a key or
// button given another job in Controls shows that job here. The Menu button beside it carries its own key or button.

import { keyName } from '../input/settings.js';
import { padIcon } from './pad-icons.js';

/** Buttons drawn as an icon: the icon, its colour class, and the button's name for a tooltip. The rest show their letters. */
const PAD_CAPS = {
  cross: { icon: 'Cross', cls: 'pad-x', title: 'Cross' }, circle: { icon: 'Circle', cls: 'pad-o', title: 'Circle' },
  square: { icon: 'Square', cls: 'pad-sq', title: 'Square' }, triangle: { icon: 'Triangle', cls: 'pad-tri', title: 'Triangle' },
  l1: { text: 'L1' }, r1: { text: 'R1' }, l2: { text: 'L2' }, r2: { text: 'R2' },
  l3: { text: 'L3', title: 'Press the left stick' }, r3: { text: 'R3', title: 'Press the right stick' },
  create: { icon: 'Create', title: 'Create' }, options: { icon: 'Options', title: 'Options' },
  touchpad: { icon: 'Touchpad', title: 'Touchpad click' }, ps: { text: 'PS' }, mute: { text: 'Mute' },
  dpadUp: { icon: 'Dpad', text: '↑', title: 'D-pad up' }, dpadDown: { icon: 'Dpad', text: '↓', title: 'D-pad down' },
  dpadLeft: { icon: 'Dpad', text: '←', title: 'D-pad left' }, dpadRight: { icon: 'Dpad', text: '→', title: 'D-pad right' },
};

/** What each action is called here (short; Controls has the full names). */
const WORDS = {
  fine: 'Fine', suction: 'Suction', flush: 'Instill Solution', pot: 'Seal pot', balloon: 'Balloon', vacuum: 'Wall suction', spray: 'Lignocaine', jaw: 'Jaw thrust', help: 'Call for help', oxygen: 'Oxygen', name: 'Name', leverNeutral: 'Tip straight', recentre: 'Recentre',
  labels: 'Labels', clock: 'Clock', overview: 'Outside view', tracker: 'Segments', where: 'Tip position',
  leverHold: 'Lever hold', advance: 'Advance', withdraw: 'Withdraw', rollLeft: 'Rotate left', rollRight: 'Rotate right',
  tipUp: 'Tip up', tipDown: 'Tip down',
};
const HELD = new Set(['fine', 'suction']); // act while held down

/** One name for a pair such as Left Shift and Right Shift, otherwise the first key given to the action. */
function keyCap(codes = []) {
  if (!codes.length) return null;
  const names = codes.map(keyName), both = names.length > 1 && names[0].replace(/^Left /, '') === names[1].replace(/^Right /, '');
  return { text: both ? names[0].replace(/^Left /, '') : names[0] };
}

/** The keys or buttons that open the menu, on the device used last. */
export function menuCaps(settings, kind) {
  if (kind === 'touch') return [];
  if (kind !== 'pad') return [keyCap(settings.keys.pause)].filter(Boolean);
  return Object.entries(settings.buttons).filter(([, a]) => a === 'pause').map(([b]) => PAD_CAPS[b]).filter(Boolean);
}

/** The cap of the control that does an action, on the device used last: the first key or button set for it. */
export function actionCaps(settings, action, kind) {
  if (kind === 'touch') return [];
  if (kind !== 'pad') return [keyCap(settings.keys[action])].filter(Boolean);
  return Object.entries(settings.buttons).filter(([, a]) => a === action).map(([b]) => PAD_CAPS[b]).filter(Boolean).slice(0, 1);
}

/**
 * The legend's entries for the device used last, in the order they are needed: [{ caps, or, text, held }].
 * caps: { icon, text, cls, title } each; or: a second way of doing it, in words.
 * o.kind: 'keys', 'pad' or 'touch' (no entries: the controls on the screen carry their own names); o.naming: the
 * name-as-you-go drill is on (the aids that show names stay off in it and are left out); o.gyro: tilting the controller
 * rotates the scope; o.jaw, o.help: a jaw thrust, a call for help matters in this run; oxygen by nasal prongs always does;
 * o.lavage: a specimen pot is on; o.balloon: the bleeding drill has the balloon blocker; o.shut: the catheter lies in the channel,
 * so nothing can be instilled or sprayed (those two entries are drawn dimmed).
 */
export function legendItems(settings, { kind = 'keys', naming = false, gyro = false, jaw = false, help = false, lavage = false, balloon = false, shut = false } = {}) {
  const out = [];
  const dim = (a) => (shut && (a === 'flush' || a === 'spray') ? { off: true } : {});
  if (kind === 'touch') return out;
  const put = (caps, text, more = {}) => { const c = caps.filter(Boolean); if (c.length) out.push({ caps: c, text, ...more }); };
  if (kind !== 'pad') {
    const k = (a) => keyCap(settings.keys[a]);
    const flip = settings.invertLever.keyboard; // the key that goes down flexes the tip up
    put([k('advance'), k('withdraw')], 'Advance', { or: 'wheel' });
    put([k('rollLeft'), k('rollRight')], 'Rotate', { or: 'drag' });
    put(flip ? [k('tipDown'), k('tipUp')] : [k('tipUp'), k('tipDown')], 'Tip up, down', { or: 'right drag' });
    for (const a of ['suction', 'flush', ...(lavage ? ['pot', 'vacuum'] : []), ...(balloon ? ['balloon'] : []), 'spray', ...(jaw ? ['jaw'] : []), ...(help ? ['help'] : []), 'oxygen', 'fine', ...(naming ? ['name'] : []), 'leverNeutral', 'recentre']) put([k(a)], WORDS[a], { held: HELD.has(a), ...dim(a) });
    if (!naming) put([k('labels')], WORDS.labels);
    put([{ text: 'C' }], WORDS.clock);
    put([k('overview')], WORDS.overview);
    if (!naming) for (const [key, text] of [['T', WORDS.tracker], ['P', WORDS.where], ['I', 'Learning points']]) put([{ text: key }], text);
    return out;
  }
  const on = {}; // action -> its buttons
  for (const [b, a] of Object.entries(settings.buttons)) if (a !== 'none') (on[a] = on[a] || []).push(b);
  const caps = (a) => (on[a] || []).map((b) => PAD_CAPS[b]).filter(Boolean);
  const [lever, move] = settings.swapSticks ? ['R', 'L'] : ['L', 'R'];
  const stick = (side, icon) => ({ icon, text: side, title: `${side === 'L' ? 'Left' : 'Right'} stick` });
  const both = (a, b) => (on[a] && on[b] && on[a].length === 1 && on[b].length === 1 && /^dpad/.test(on[a][0]) && /^dpad/.test(on[b][0])
    ? [{ icon: 'Dpad', title: 'D-pad' }] : [...caps(a), ...caps(b)]);
  put([stick(move, 'StickV'), ...both('advance', 'withdraw')], 'Advance');
  put([gyro ? { icon: 'Tilt', title: 'Tilt the controller' } : stick(move, 'StickH'), ...both('rollLeft', 'rollRight')], gyro ? 'Tilt to rotate' : 'Rotate');
  put([stick(lever, 'StickV'), ...both('tipUp', 'tipDown')], settings.invertLever.stick ? 'Lever (up = tip up)' : 'Lever (down = tip up)');
  if (gyro) put(caps('clutch'), settings.clutchMode === 'steer' ? 'Rotate while held' : 'Freeze rotation', { held: settings.clutchMode !== 'steer' });
  const aids = naming ? ['clock', 'overview'] : ['labels', 'clock', 'overview', 'tracker', 'where'];
  if (lavage && !on.pot && !naming) on.pot = on.name; // (Name has nothing else to do there)
  if (balloon && !on.balloon && !naming) on.balloon = on.name; // (nor in the bleeding drill)
  for (const a of ['suction', 'flush', ...(lavage ? ['pot', 'vacuum'] : []), ...(balloon ? ['balloon'] : []), 'spray', ...(jaw ? ['jaw'] : []), ...(help ? ['help'] : []), 'oxygen', 'fine', ...(naming ? ['name'] : []), 'leverNeutral', 'recentre', ...aids, 'leverHold']) put(caps(a), WORDS[a], { held: HELD.has(a), ...dim(a) });
  return out;
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function capEl(c) {
  const cap = el('span', `cap${c.cls ? ` ${c.cls}` : ''}`);
  const ic = c.icon && padIcon(c.icon);
  if (ic) cap.append(ic);
  if (c.text) cap.append(el('span', null, c.text));
  if (c.title) cap.title = c.title;
  return cap;
}

/** Draws the entries into root and the menu's own cap on its button, and only when they change. */
export class Legend {
  /** more: the button that shows every key, or keeps the legend to its first line. */
  constructor(root, menuBtn, more) { this.root = root; this.menuBtn = menuBtn; this.more = more; this.key = null; }
  /** One line or as many as it needs; the button is there only while a line would hide something. */
  fit(open) {
    const r = this.root;
    r.classList.add('one-line');
    const hides = r.scrollHeight > r.clientHeight + 4;
    r.classList.toggle('one-line', !open);
    this.more.hidden = !hides;
    this.more.textContent = open ? 'Fewer keys' : 'All keys';
    this.more.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  show(settings, o) {
    const items = legendItems(settings, o), menu = menuCaps(settings, o.kind), key = JSON.stringify([items, menu]);
    if (key === this.key) return false;
    this.key = key;
    this.menuBtn.replaceChildren('Menu', ...menu.map(capEl));
    this.root.replaceChildren(...items.map((it) => {
      const e = el('span', 'leg');
      e.append(...it.caps.map(capEl));
      if (it.or) e.append(el('span', 'leg-or', `or ${it.or}`));
      e.append(el('span', 'leg-text', it.text));
      if (it.held) e.title = 'Hold';
      if (it.off) { e.classList.add('off'); e.title = 'Not while the balloon catheter is in the channel'; }
      return e;
    }));
    return true;
  }
}
