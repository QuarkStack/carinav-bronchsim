// Debug and tuning panel (backtick toggles it). Live physics values, the seed, every value that is still an
// estimate (in amber), sliders for the M1 feel questions (rigid tip and bending-section length, approach), Feel
// (wheel and view smoothing, gyro gain and dead zone; saved with the controls), Physics (shaft stiffness, wall,
// friction, damping, hard limits, hand slip: live, saved, recorded in the replay header), Fluid (the model's own volumes,
// and how it runs and returns), the variants picker,
// wireframe, DualSense fixture capture, and replay export, load and verification. It only raises events;
// main.js acts on them.
import { READINGS, readingText } from './gyro-readings.js';
import { MARKER_RANGES } from '../input/settings.js';
import { CARE } from '../scope/lens-care.js';
import { FLUID } from '../scope/fluid.js';
import { PATIENT, ZONES } from '../scope/patient.js';
import { heaveAt } from '../anatomy/heave.js';
import { SPASM } from '../scope/spasm.js';
import { THROAT } from '../scope/throat.js';
import { OXYGEN } from '../scope/oxygen.js';

// Physics sliders: [key, label, min, max, step, what it does in plain words and which way to move it]
const PHYSICS = [
  ['insertion_tube_EI_Nmm2', 'Shaft stiffness (N mm²)', 100, 6000, 5,
    'How hard the long shaft is to bend, away from the steerable tip. Raise it if the shaft bows, loops or curls '
    + 'when you push against something; lower it if the shaft will not follow a bend and drags the tip out of a bronchus.'],
  ['bending_section_EI_Nmm2', 'Tip stiffness, lever at neutral (N mm²)', 20, 3000, 5,
    'How hard the steerable bending section is to bend when the lever is not pulled. Raise it if the tip waves about or '
    + 'is pushed around by the wall; lower it if the tip will not follow the airway and jams at take-offs.'],
  ['bending_section_EI_taut_Nmm2', 'Tip stiffness, lever at full (N mm²)', 20, 3000, 5,
    'The same, with the lever at its stop: pulling the angulation cable stiffens the real tip, so it holds its aim '
    + 'against the wall. Raise it if a flexed tip is straightened out by the wall instead of holding its curve; '
    + 'lower it if a flexed tip jams instead of sliding on.'],
  ['bending_section_lateral_EI_mul', 'Tip sideways stiffness (x lever at full)', 1, 20, 0.5,
    'How much stiffer the bending section is sideways than in its bending plane (it only bends up and down). Raise it '
    + 'if a pushed tip bows or crooks sideways; lower it if the tip will not give at all when the wall pushes it sideways.'],
  ['torsion_GJ_Nmm2', 'Twist stiffness (N mm²)', 200, 30000, 50,
    'How much the shaft twists before the tip turns with your hand. Raise it if the view turns too late when you '
    + 'rotate, or not at all with the tip flexed in a narrow bronchus; lower it if the tip snaps round the moment you '
    + 'turn the handle. Endoscope shafts are built to carry rotation: about 8 times the bending stiffness here.'],
  ['wall_stiffness_N_per_mm2', 'Wall firmness (N/mm per mm of scope)', 0.2, 3, 0.05,
    'How hard the airway pushes back at first touch. Raise it for a firmer, more cartilaginous wall; lower it for a '
    + 'softer wall that gives before it stops you.'],
  ['contact_stiffen_fraction', 'Soft part of the wall (fraction)', 0.1, 1, 0.05,
    'How far into the wall it stays soft before firming up, as a fraction of the hard limit. Lower it if the wall '
    + 'feels spongy and the scope sinks in; raise it if the wall feels like a board.'],
  ['contact_firm_stiffness_mul', 'Firmness past that point (×)', 1, 30, 1,
    'How much stiffer the wall becomes past the soft part. Raise it if the scope presses visibly into the wall; '
    + 'lower it if the forces read high (over a few N) or the tip pings off the wall.'],
  ['wall_solve_stiffness_mul', 'Wall grip in the solve (×)', 1, 20, 1,
    'How immovable a node the wall is holding looks to the shaft solver. Keep it low (about 2): higher values let '
    + 'the shaft kink at the joint behind a held tip instead of sliding along the wall.'],
  ['friction_static', 'Wall grip, standing still', 0, 0.5, 0.01,
    'How much sideways force the mucosa takes before the scope starts to slide. Raise it if a wedged scope creeps '
    + 'when you let go; lower it if the scope feels glued and will not slide along a wall.'],
  ['friction_kinetic', 'Wall grip, sliding', 0, 0.5, 0.01,
    'The same once it is sliding. Raise it to slow the scope down against the wall; lower it for a slippier airway.'],
  ['friction_stick_mm', 'Give before it slides (mm)', 0.02, 0.5, 0.01,
    'How far the mucosa stretches with the scope before it lets go. Raise it for a softer, stickier feel; lower it '
    + 'if the scope seems to float a little before it grips.'],
  ['wall_viscous_N_s_per_mm', 'Mucus drag (N per mm/s)', 0, 0.02, 0.0005,
    'Thickness of the film between scope and wall: it resists speed, not position. Raise it if the tip snaps across '
    + 'a carina or pops out of a wedge too fast; lower it if advancing feels like wading.'],
  ['twist_friction', 'Twist grip on the wall', 0, 0.5, 0.01,
    'How much the wall resists the shaft twisting inside it. Raise it if roll reaches the tip too readily in a long '
    + 'bend; lower it if the tip refuses to roll at all once the scope is deep.'],
  ['linear_damping_per_s', 'Movement damping (/s)', 0, 20, 0.5,
    'General slowing of the whole shaft. Raise it if the scope wobbles or jiggles after you stop; lower it if '
    + 'everything feels heavy and slow.'],
  ['angular_damping_per_s', 'Turning damping (/s)', 0, 40, 1,
    'The same for turning. Raise it if the tip twitches or buzzes; lower it if the tip answers the lever sluggishly.'],
  ['bending_damping_s', 'Bending damping time (s)', 0, 0.06, 0.001,
    'Damping of every change of shape, including the ones the lever asks for, so it also sets the slight lag of the '
    + 'tip behind the lever. Raise it if the tip buzzes or wobbles after a lever move; lower it if the tip answers '
    + 'the lever late. For the speed of a release, use Spring-back damping below instead.'],
  ['release_damping_s', 'Spring-back damping (s)', 0, 0.3, 0.005,
    'How slowly a bend lets go once the wall stops holding it: the tip sliding off a carina or out of a wedge, the '
    + 'shaft straightening after a push. It does not slow a free tip following the lever, a quick lever move, or roll. '
    + 'Raise it if a release still snaps faster than you can follow; lower it if the tip seems to ooze into place '
    + 'after it comes off a wall, or a pressed tip is slow to settle. 0 turns it off.'],
  ['contact_hard_limit_mm', 'Deepest into a large airway (mm)', -1.5, -0.1, 0.05,
    'How far the scope may ever press into the wall of a large airway before it is simply stopped. Nearer zero keeps '
    + 'the scope out of the wall but makes take-offs harder to turn into; deeper gives more room to lever against.'],
  ['contact_hard_limit_small_mm', 'Deepest into a small airway (mm)', -2, -0.1, 0.05,
    'The same for airways under 3 mm radius, which have no cartilage and give more. Keep it at or below the large-airway value.'],
  ['slip_force_N', 'Hand slips at push (N)', 0.3, 3, 0.05,
    'How hard you can push the shaft at the mouth before your hand slips on it instead of forcing the scope on. '
    + 'Lower it if you can force the scope into places it should not go; raise it if a normal advance keeps slipping.'],
];

// Fluid sliders: [key, label, min, max, step, what it does]
const FLUID_SLIDERS = [
  ['suctionMlS', 'Suction (mL/s)', 1, 20, 0.5, 'How fast the channel draws fluid while it is in the pool.'],
  ['runMmS', 'How fast fluid runs (mm/s)', 20, 1500, 10,
    'Speed of a stream 2 mm deep running straight down; it slows on gentler slopes and when shallow. Lower it if a flush '
    + 'reaches the dependent segments too soon, or for thicker fluid.'],
  ['distalMlS', 'Lost to small airways (mL/s each)', 0, 0.2, 0.001,
    'How fast each of the smallest airways drawn passes fluid on, out of view. Raise it for pools that drain away sooner; '
    + '0 keeps everything in the airways drawn.'],
  ['returnMean', 'Average return (share)', 0.1, 0.85, 0.01,
    'The share of a wedged lavage of 150 mL that suction returns, on average: less of the first saline into a segment, more of '
    + 'what follows. This run and each segment keep their own difference from it. Applies to what runs down from now on.'],
  ['wedgedMlS', 'Return with the scope wedged (mL/s)', 0, 10, 0.25, 'How fast suction draws fluid back from beyond the tip when the scope is wedged.'],
  ['openShare', 'Return when not wedged (share of that)', 0, 1, 0.02, 'The same with the scope in a segment but not wedged.'],
  ['yieldPa', 'Thickness of thick mucus (yield stress, Pa)', 2, 100, 1,
    'How hard it must be pushed before it gives. Thicker mucus holds on steeper slopes, washes away more slowly and comes up the channel more slowly. '
    + 'Sputum in COPD: 1 to 40 Pa; in cystic fibrosis up to about 100 Pa.'],
  ['clouds', 'How cloudy mucus makes the fluid (light lost per mm)', 0, 0.6, 0.01,
    'For fluid that is all mucus; less in proportion when it is diluted. Raise it for a shorter view under the surface, and for pools that look milkier from above.'],
  ['bleedMlS', 'Bleeding (mL/s)', 0, 0.5, 0.01, 'How fast the bleeding segment oozes at the start (Secretions: Bleeding). It slows over the next minutes, and stops sooner with the scope wedged in it.'],
  ['clotS', 'Blood clots after (s)', 10, 900, 10, 'How long blood must stand still, and little diluted, before it turns to clot.'],
];
// and the model's own volumes, which nobody could read off in a real procedure
const FLUID_LIVE = [
  ['fIn', 'Instilled / returned (mL)', 'What went down the channel, and what suction has taken out.'],
  ['fAir', 'In the airways drawn (mL)', 'Fluid lying in the airways you can see.'],
  ['fThroat', 'In the mouth, throat and larynx (mL)', 'Nothing is taken up there: it stays until it is sucked out or runs on through the cords.'],
  ['fDist', 'Further down, still in reach (mL)', 'Past the airways drawn; suction can still return it, best with the scope wedged.'],
  ['fShareM', 'Cloudiness at the lens (mL/L)', 'mL of thick mucus in each litre of the fluid there, for the volume it has now. Mucus washed into it brings it up, and so does saline the lung takes up; more saline brings it down. Suction by itself leaves it as it is. Dilute secretions are 3.5, mucoid 32.'],
  ['fSight', 'Sight through it (mm)', 'How far ahead the lens still makes out the wall under the surface: 5% of the light comes back from there.'],
  ['fThick', 'Mucus: stuck / in the fluid / returned (mL)', 'All as thick mucus: what still sticks, what the fluid has taken up (in the airways drawn and further down), and what suction has taken out.'],
  ['fBlood', 'Blood: at the lens / in the airways / clot / returned', 'The share of blood in the fluid at the lens, then mL of it in the airways drawn, clotted, and taken out by suction (clot included).'],
  ['fSite', 'Bleeding from', 'The segment that oozes, how much it has lost (mL), and how far wedging has sealed it. The trainee only learns this from the results.'],
  ['fClog', 'Channel filled with mucus or clot', 'At 100% it is blocked until it is flushed.'],
  ['fLost', 'Lost to the lung (mL)', 'Will not be returned on this run.'],
  ['fOver', 'Surface above the lens (mm)', 'Negative: the lens is clear of the fluid by that much.'],
  ['fShare', 'Return share where the tip is', 'Of the next saline to run past the airways drawn beyond the tip, the share suction will be able to return. It rises with what the segment has already taken.'],
  ['fReset', 'Numerical resets', 'Places emptied because their numbers went wrong. Should stay at 0: if it rises, please save the replay.'],
];

// How strongly breathing and the heartbeat move the airways: [key, label, min, max, step, what it does]
const MOTION_SLIDERS = [
  ['breath', 'Breathing moves the airways (strength)', 0, 2, 0.05,
    'How far the airways slide with each breath, and how much they narrow with the breath out. 1 is the average in published scans: 4 mm at the carina, 8 to 9 mm in the basal segments.'],
  ['heart', 'Heartbeat moves the airways (strength)', 0, 2, 0.05,
    'How far they pulse with each beat. At 1, about 1.5 mm in the left main bronchus, the left upper lobe and the lingula, less in the left lower lobe and very little on the right.'],
];

// The patient: what drives the cords and the cough, none of it on show in a real procedure either
const PATIENT_LIVE = [
  ['pCords', 'Cords apart at the back, right + left (mm)', 'From the midline to each cord. They open with each breath in and close no further than the scope between them lets them.'],
  ['pBreath', 'Breath (s of s)', 'How far into this breath. The cords open in its first second and stay narrow after two.'],
  ['pHeave', 'Lungs: breath / vessels / heart (%), beat', 'How far through a quiet breath in, and through a beat, the lungs round the scope are, and how many times the heart has beaten. Start screen, Breathing and heartbeat.'],
  ['pMoved', 'Lung round the tip has moved (mm)', 'To the left, back and up from where it lies at the end of a quiet breath out. The scope stays and the airway slides past it by that much.'],
  ['pLevel', 'Irritation / coughs at', 'Every touch, squirt and mL of saline adds to it, and it settles again within a couple of seconds. Where the next cough starts changes each time.'],
  ['pFeel', `Still felt: ${ZONES.join(' / ')} (%)`, 'What lignocaine has left of the feeling in each part. A dose works mostly where it lands, over about half a minute here (3 to 5 minutes in a patient).'],
  ['pBouts', 'Bouts set off by touch / lignocaine / saline (/ blood)', 'And how many coughs they made, in brackets. Blood is counted only in a bleeding run with the cues on.'],
  ['pSqueeze', 'Airways pressed / lungs emptied (%)', 'By the cough under way, and by all of a fit so far: the first narrows the trachea, main and lobar bronchi most, the second those further out. For the picture only.'],
  ['pSpasm', 'Laryngospasm: irritation / shuts at', 'Only the larynx counts, and it settles over about six seconds. Once it is on, how much of its grip is left (it starts near 1): a jaw thrust, the mask and deeper sedation wear it down, quicker with the larynx numbed. Start screen, Laryngospasm.'],
  ['pO2', 'Lung fluid counting (mL) / dwell / fall (%)', 'Fluid left in the lung that the saturation goes by now, how far a lavage going on has built up, and how far that takes SpO2 down on room air. The button below sets it.'],
  ['pFall', 'Throat fallen back (mm)', 'How far the base of the tongue and the epiglottis have come back from where they are awake. It goes with the breath, stops on the scope, and a jaw thrust lifts it. Start screen, Throat.'],
];

// Live values: [key, label, what it means and what to do about it]
const LIVE = [
  ['fps', 'Frames per second', 'How often the picture is redrawn. 60 is the target; under about 40 the view feels sticky. '
    + 'Turn the outside view off (O) or lower the substeps in scopes.json if it is low.'],
  ['phys', 'Physics per tick (ms)', 'Time one physics step takes. Under about 4 ms leaves plenty of room at 60 frames a second.'],
  ['ticks', 'Ticks this run', 'Physics steps since the run started: 120 a second.'],
  ['ins', 'Insertion (mm)', 'How much scope is inside the patient, measured at the mouth.'],
  ['roll', 'Handle roll (deg)', 'How far you have rotated the handle from neutral. The limit is 240 degrees each way.'],
  ['lever', 'Tip angulation (deg)', 'Where the tip is flexed to, up positive. The stops are 210 up and 130 down on the standard scope.'],
  ['tip', 'Tip force, total / frontal (N)', 'Force on the distal 10 mm: all of it, then the part pressing straight ahead. '
    + 'Above 0.5 N counts as excess force in the summary. If ordinary driving reads high, soften the wall (Wall firmness) '
    + 'or the firm zone (Firmness past that point).'],
  ['push', 'Push at the hand (N)', 'How hard you are pushing the shaft at the mouth. Past the slip force your hand slips instead.'],
  ['rumble', 'Rumble now: tip / push / hard limit / bump / push bump (%)', 'Which rumble is playing, as a share of full strength. Tip follows the tip force sliders '
    + 'in Controls; push comes from Push resistance (your push at the mouth nearing the 1 N slip force), whatever those sliders say; '
    + 'hard limit is a full pulse when the tip reaches the wall\'s hard limit; bump is a short knock when the tip force jumps past the bump threshold. With Only while moving on, all four are scaled by the movement gate (last number).'],
  ['slip', 'Slipping', 'Yes means your hand is sliding on the shaft rather than advancing it: back off and try another angle.'],
  ['blocked', 'Nodes stopped dead', 'Points on the scope that could not be moved legally this tick, so they were put back. '
    + 'A few at a wedge is normal; a lot while driving freely means the wall is letting the scope sink in (raise Firmness past that point).'],
  ['windup', 'Shaft windup (deg)', 'Twist stored between your hand and the tip. A lot of windup means a sudden unwinding is coming.'],
  ['hard', 'Hard-limit hits (run)', 'Running count of the above since the run started.'],
  ['nan', 'Numerical resets', 'Times the physics went unstable and the scope was reset. Should stay at 0: if it rises, '
    + 'something in Physics is set too stiff.'],
  ['lens', 'Free view ahead (mm)', 'Distance from the lens to the wall straight ahead. Under a millimetre or two is a red-out.'],
  ['lensC', 'Lens (°C), fog on it (%)', 'A lens colder than the wet air round it fogs: about 32 °C from the mouth to the top of the trachea, 35.5 °C in the small bronchi. It warms up in the patient and cools again out in the room.'],
  ['red', 'Red-out (0 to 1)', 'How much of the view is wall. The summary counts time above 0.8.'],
  ['exp', 'Auto-exposure', 'Brightness the view is using, as a real scope would brighten in a wide airway.'],
  ['branch', 'Tip in branch', 'Which bronchus the tip is in, by the table\'s own names.'],
  ['centring', 'Centring (0 = axis)', 'How far off the middle of the lumen the tip is, 0 being dead centre.'],
  ['gyro', 'Gyro: accel weight, pitch', 'How much the controller\'s gravity reading is being trusted, and how far the '
    + 'controller is pitched. The weight falls when the controller is being moved about quickly.'],
  ['seed', 'Seed', 'The run\'s random seed, saved in the replay.'],
];

const DEG = Math.PI / 180;
const v = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);
// name-as-you-go marker sliders (saved with the controls, recorded in naming replays): key, label, tip
const MARKER_SLIDERS = [
  ['maxMm', 'Ring reach (mm)', 'How far from the lens an opening can be and still get a ring.'],
  ['maxDeg', 'Ring cone (deg from the centre)', 'How far from the centre of the view an opening can be and still get a ring. The most centred one is the one Name opens.'],
  ['maxMarks', 'Most rings at once', 'At most this many openings get a ring at the same time, the most centred first (left and right on the card switch only between these).'],
  ['pastMm', 'Past the mark allowed (mm)', 'How far the tip may have gone into a bronchus past its mark and still name it.'],
  ['nearRadii', 'Arrow only within (lumen radii)', 'Closer than this to a mark, the ring is left out (it would wrap round the view) and only the arrow shows.'],
  ['targetRing', 'Most centred ring: opacity', '0 is invisible, 1 solid. The ring Name would open.'],
  ['targetArrow', 'Most centred arrow: opacity', 'The flat arrow on the ring Name would open.'],
  ['otherRing', 'Other rings: opacity', 'The other openings in the cone (left and right on the card switch to them).'],
  ['cardRing', 'Card ring: opacity', 'The ring the choices card is asking about (it pulses).'],
  ['cardArrow', 'Card arrow: opacity', 'The arrow on the ring the choices card is asking about.'],
];

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export class DebugPanel {
  constructor(root) {
    this.root = root;
    this.handlers = {};
    this.visible = false;
    this.live = {};
    root.hidden = true;
  }

  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  emit(name, data) { for (const fn of this.handlers[name] || []) fn(data); }

  toggle(force) {
    this.visible = force ?? !this.visible;
    this.root.hidden = !this.visible;
  }

  /** Build the panel. cfg: { scopes, scoring, presetId, overrides, approach, variants, applicable, seed, gyro, ui } */
  build(cfg) {
    const r = this.root;
    // which sections were open, and how far down the panel was: a new run rebuilds it, and used to put both back to the start
    if (r.firstChild) { this.opened = new Set([...r.querySelectorAll('details')].filter((d) => d.open).map((d) => d.dataset.sec)); this.at = r.scrollTop; }
    r.textContent = '';
    const head = el('div', 'dbg-head');
    const fold = el('button', 'btn tiny ghost', 'Fold all');
    fold.title = 'Close every section, so the panel is short again';
    fold.addEventListener('click', () => { for (const d of r.querySelectorAll('details')) d.open = false; r.scrollTop = 0; });
    head.append(el('h2', null, 'Debug and tuning'), fold, el('span', 'dbg-hint', 'Backtick ( ` ) closes'));
    r.append(head);

    // live values
    const live = this._section('Live');
    const grid = this._liveList(LIVE);
    live.append(el('p', 'dbg-note', 'Hover any label here or any slider below for what it means and which way to move it.'));
    const hashBtn = el('button', 'btn small', 'State hash');
    this.hashOut = el('code', 'dbg-code', '');
    hashBtn.addEventListener('click', () => this.emit('hash'));
    live.append(grid, hashBtn, this.hashOut);

    // scope tuning
    const scope = this._section('Scope (values in amber are estimates)');
    const preset = cfg.scopes.presets.find((p) => p.id === cfg.presetId);
    const rigid0 = cfg.overrides.rigidTipMm ?? v(preset.rigid_tip_mm), bend0 = cfg.overrides.bendingMm ?? v(preset.bending_section_mm);
    const rigid = this._slider(scope, 'Rigid tip (mm)', 5, 10, 0.5, rigid0, true,
      'Length of the stiff lens housing at the very end, which cannot bend. Longer means the tip needs more room to '
      + 'turn into a take-off. Not on any spec sheet: 6 to 9 mm is plausible, so set it by feel against real cases.');
    const bend = this._slider(scope, 'Bending section (mm)', 15, 40, 1, bend0, true,
      'Length of the steerable part behind the lens. Shorter gives a tighter curl for the same angle. Also not '
      + 'published: 22 to 35 mm is plausible.');
    const appr = this._select(scope, 'Approach', [['head', 'Head end (default)'], ['front', 'Front (facing the patient)']], cfg.approach,
      'Where you are standing. Head end is the usual bronchoscopy position and puts anterior at 12 o\'clock.');
    const apply = el('button', 'btn', 'Apply and restart the run');
    apply.addEventListener('click', () => this.emit('apply-scope', { rigidTipMm: Number(rigid.value), bendingMm: Number(bend.value), approach: appr.value }));
    const resetBtn = el('button', 'btn small ghost', 'Back to preset values');
    resetBtn.addEventListener('click', () => this.emit('apply-scope', { rigidTipMm: null, bendingMm: null, approach: appr.value }));
    scope.append(apply, resetBtn);

    // controller
    const ctl = this._section('Controller');
    const gyroOn = this._check(ctl, 'Gyro roll (DualSense)', cfg.gyro.enabled,
      'Rotate the scope by tilting the controller like a steering wheel. Off: the right stick rotates instead.');
    gyroOn.addEventListener('change', () => this.emit('gyro', { enabled: gyroOn.checked }));
    const hold = this._check(ctl, 'Stick lever holds position (L3 toggles)', cfg.gyro.leverHold,
      'On: the stick moves the lever and the lever stays where you leave it, like the real thumb lever. '
      + 'Off: the lever springs back to neutral with the stick. On by default; your choice is remembered.');
    hold.addEventListener('change', () => this.emit('lever-hold', hold.checked));
    this.holdCheck = hold;
    const rumble = this._check(ctl, 'Rumble with tip force (levels in Controls)', cfg.gyro.rumble,
      'Buzz as the tip presses on the wall, with a full pulse when it is stopped dead.');
    rumble.addEventListener('change', () => this.emit('rumble', rumble.checked));
    const cap = el('button', 'btn small', 'Capture 1 s of DualSense reports (test fixture)');
    cap.addEventListener('click', () => this.emit('capture'));
    ctl.append(cap);

    // everything the controller says about how it moves and lies
    const say = this._section('Controller readings (DualSense)');
    this.noPad = el('p', 'dbg-note', 'No DualSense connected by USB, or no report from it yet.');
    this.padRows = this._liveList(READINGS);
    const log = el('button', 'btn small', 'Save the last 12 minutes (.csv)');
    log.title = 'A log of these readings, about 10 a second, kept while the controller is connected. Press this as soon as it has misbehaved.';
    log.addEventListener('click', () => this.emit('controller-log'));
    say.append(this.noPad, this.padRows, log, el('p', 'dbg-note', 'To look for the fault: lay the controller flat on the desk for some minutes with this section open, then pick it up and roll it. Directions changed should stay at 0, and the tracked up should stay near gravity.'));

    // feel (saved with the control settings)
    const feel = this._section('Feel (saved)');
    const ws = this._slider(feel, 'Mouse wheel smoothing (s)', 0.02, 0.5, 0.01, cfg.feel.wheelS, true,
      'How long one wheel notch takes to play out. Longer is smoother but less immediate; shorter makes each notch a step.');
    ws.addEventListener('input', () => this.emit('feel', { wheelS: Number(ws.value) }));
    const vs = this._slider(feel, 'View smoothing (s, display only)', 0, 0.15, 0.005, cfg.feel.viewS, true,
      'Low-pass on the camera direction only. Raise it if the picture jitters; the tip, the scoring and the replays '
      + 'always use the real tip, so this changes nothing but the view.');
    vs.addEventListener('input', () => this.emit('feel', { viewS: Number(vs.value) }));
    const kr = this._slider(feel, 'Key acceleration: ramp time (s)', 0, 2, 0.05, cfg.feel.keyRampS, true,
      'How long a held key takes to reach its full speed (set in Controls, Key speeds). Longer gives finer taps and a '
      + 'gentler start; 0 turns the acceleration off, so a key moves at full speed at once. This sim ships with 0.5.');
    kr.addEventListener('input', () => this.emit('feel', { keyRampS: Number(kr.value) }));
    const ks = this._slider(feel, 'Key acceleration: starting speed', 0.05, 1, 0.05, cfg.feel.keyRampStart, true,
      'The speed a held key starts at, as a fraction of its full speed. Lower makes a quick tap move the scope less; '
      + '1 turns the acceleration off. This sim ships with 0.3.');
    ks.addEventListener('input', () => this.emit('feel', { keyRampStart: Number(ks.value) }));
    const gain = this._slider(feel, 'Gyro gain', 0.5, 3, 0.1, cfg.gyro.gain, true,
      'Degrees of scope roll per degree of controller tilt. Raise it to turn further without moving your hands as much.');
    gain.addEventListener('input', () => this.emit('gyro', { gain: Number(gain.value) }));
    const dz = this._slider(feel, 'Gyro dead zone (deg)', 0, 5, 0.5, cfg.gyro.deadZoneDeg, true,
      'Tilt ignored around the centre. Raise it if the scope drifts while you hold the controller still; lower it if '
      + 'small deliberate turns are ignored.');
    dz.addEventListener('input', () => this.emit('gyro', { deadZoneDeg: Number(dz.value) }));
    feel.append(el('p', 'dbg-note', 'View smoothing low-passes the camera direction only: the tip, scoring and replays use the real tip. 0 = off. Key acceleration acts on held keys only (advance, rotate and lever); their top speeds are in Controls.'));

    // name-as-you-go markers (saved with the controls, recorded in the naming drill's replays)
    if (cfg.markers) {
      const mk = this._section('Name-as-you-go markers (saved)');
      for (const [key, label, tip] of MARKER_SLIDERS) {
        const [lo, hi, step] = MARKER_RANGES[key];
        const inp = this._slider(mk, label, lo, hi, step, cfg.markers[key], false, tip);
        inp.addEventListener('input', () => this.emit('markers', { [key]: Number(inp.value) }));
      }
      const rs = el('button', 'btn small', 'Reset markers');
      rs.addEventListener('click', () => this.emit('markers', 'reset'));
      mk.append(rs, el('p', 'dbg-note', 'Kept between visits, and written into every name-as-you-go replay (header.markers), so the values you settle on can be read back from a saved replay.'));
    }

    // physics (live, saved, recorded in the run's replay header)
    const ph = this._section('Physics (live)');
    ph.append(el('p', 'dbg-note', 'Changes apply at once and are kept between visits. Values that differ from scopes.json are recorded in the run\'s replay header; a run changed part-way is marked, and its replay will not match exactly. Stiffer shaft and bending section: less curling. More damping and mucus drag: less jump, retraction and bounce in tight bronchi.'));
    for (const [key, label, min, max, step, tip] of PHYSICS) {
      const val = cfg.physics[key], def = cfg.physicsDefaults[key];
      if (val == null) continue;
      const full = `${tip}\n\nThis sim ships with ${def}.`;
      const inp = this._slider(ph, label, min, max, step, val, true, full);
      const out = inp.nextSibling;
      const mark = () => out.classList.toggle('tuned', Number(inp.value) !== def);
      mark();
      inp.addEventListener('input', () => { mark(); this.emit('physics', { key, value: Number(inp.value) }); });
    }
    const phReset = el('button', 'btn small ghost', 'Back to scopes.json values');
    phReset.addEventListener('click', () => this.emit('physics-reset'));
    ph.append(phReset);

    // fluid (live, saved, recorded in the run's replay)
    const fl = this._section('Fluid (live)');
    fl.append(this._liveList(FLUID_LIVE), el('p', 'dbg-note', 'Changes apply at once, are kept between visits, and are written into the replay with the moment you made them, so it repeats them.'));
    const flInputs = [];
    for (const [key, label, min, max, step, tip] of FLUID_SLIDERS) {
      const def = cfg.fluidDefaults[key];
      const inp = this._slider(fl, label, min, max, step, cfg.fluid[key], key !== 'suctionMlS' && key !== 'returnMean', `${tip}\n\nThis sim ships with ${def}.`);
      const out = inp.nextSibling, mark = () => out.classList.toggle('tuned', Number(inp.value) !== def);
      mark();
      inp.addEventListener('input', () => { mark(); this.emit('fluid', { key, value: Number(inp.value) }); });
      flInputs.push([inp, def]);
    }
    const flReset = el('button', 'btn small ghost', 'Back to the starting values');
    flReset.addEventListener('click', () => { for (const [inp, def] of flInputs) if (Number(inp.value) !== def) { inp.value = def; inp.dispatchEvent(new Event('input')); } });
    fl.append(flReset);
    const put = el('div', 'dbg-row-btns');
    put.append(el('span', 'dbg-note', 'Put ahead of the lens: '));
    for (const [what, label, tip] of [['dilute', 'Dilute fluid', 'Almost clear, with floating debris: 3.5 mL of thick mucus a litre.'], ['thin', 'Mucoid fluid', 'Cloudy: 32 mL of thick mucus a litre. It runs, slowly.'], ['thick', 'Thick mucus', 'It sticks where it lands. Press again for more.'], ['stained', 'Blood-stained', 'A little over 1% blood.'], ['blood', 'Blood', 'Undiluted. It clots if it is left to stand.'], ['clot', 'Clot', 'It sticks where it lands, and is slower to wash away than mucus.']]) {
      const b = el('button', 'btn tiny ghost', label);
      b.title = tip;
      b.addEventListener('click', () => this.emit('put-mucus', what));
      put.append(b);
    }
    fl.append(put);

    // the patient (live; its numbers are among the estimates below, and Cough reflex on the start screen sets how brisk it is)
    const pt = this._section('Patient (live)');
    // the two buttons first: with several sections open they used to sit a long way down the panel (27/12/2026)
    const o2 = el('button', 'btn small', 'SpO\u2082 and lung fluid\u2026');
    o2.title = 'How far SpO2 falls with fluid left in the lung (two points), the lavage going on, and the saturations at which a run has to end. Pauses the run while it is open.';
    o2.addEventListener('click', () => this.emit('oxygen-open'));
    const ptReset = el('button', 'btn small ghost', 'Back to the starting values');
    ptReset.title = 'The sliders in this section back to what the simulator ships with (the SpO2 window has a reset of its own).';
    const ptTop = el('div', 'dbg-row-btns');
    ptTop.append(o2, ptReset);
    pt.append(ptTop, this._liveList(PATIENT_LIVE), el('p', 'dbg-note', 'The two strengths below work with Breathing and heartbeat on Usual or, at half of what they say, on Small (start screen); with it Off nothing moves. Changes apply at once, are kept between visits, and are written into the replay.'));
    const ptInputs = [];
    for (const [key, label, min, max, step, tip] of MOTION_SLIDERS) {
      const def = cfg.motionDefaults[key];
      const inp = this._slider(pt, label, min, max, step, cfg.motion[key], true, `${tip}\n\nThis sim ships with ${def}.`);
      const out = inp.nextSibling, mark = () => out.classList.toggle('tuned', Number(inp.value) !== def);
      mark();
      inp.addEventListener('input', () => { mark(); this.emit('motion', { key, value: Number(inp.value) }); });
      ptInputs.push([inp, def]);
    }
    ptReset.addEventListener('click', () => { for (const [inp, def] of ptInputs) if (Number(inp.value) !== def) { inp.value = def; inp.dispatchEvent(new Event('input')); } });

    // view
    const view = this._section('View');
    const wire = this._check(view, 'Wireframe', false,
      'Draw the airway as a mesh, so you can see the scope through the wall.');
    wire.addEventListener('change', () => this.emit('wireframe', wire.checked));
    const drops = this._check(view, 'Drops, mucus, blood and fog on the lens', cfg.look ? cfg.look.lensDrops : true,
      'Out of focus, as on a real scope. Water and mucus come from touching the wall, more in the upper airway. Drops stay for up to a minute: slide the lens gently along the wall for a second or two, or flush and suck.');
    drops.addEventListener('change', () => this.emit('lens-drops', drops.checked));
    this.dropsCheck = drops;
    // put something on the lens, to see it and to practise clearing it
    const dirt = el('div', 'dbg-row-btns');
    dirt.append(el('span', 'dbg-note', 'Put on the lens: '));
    for (const [what, label, tip] of [
      ['drops', 'Drops', 'Water: a wipe or a flush clears it.'],
      ['mucus', 'Mucus', 'Thin mucus: a wipe or a flush clears it.'],
      ['thick', 'Thick mucus', 'Half of it has stuck, and halves with each flush and suction.'],
      ['blood', 'Blood', 'Fresh blood: flush it, a wipe only spreads it.'],
      ['clot', 'Clot', 'Half of it has set: two or three flushes, or gauze.'],
      ['fog', 'Fog', 'A lens as cold as the room: it clears as it warms, in about 20 s, or sooner slid along the wall. A flush clears it only for a moment.'],
    ]) {
      const b = el('button', 'btn tiny ghost', label);
      b.title = tip;
      b.addEventListener('click', () => this.emit('lens-dirty', what));
      dirt.append(b);
    }
    view.append(dirt);
    for (const [k, label] of [['labels', 'Orifice labels (L)'], ['clock', 'Clock ring (C)'], ['overview', 'Outside view (O)'], ['tracker', 'Segment tracker (T)'], ['where', 'Tip position (P)']]) {
      const c = this._check(view, label, cfg.ui[k]);
      c.addEventListener('change', () => this.emit('aid', { name: k, on: c.checked }));
      this['aid_' + k] = c;
    }

    // anatomy variants
    const ana = this._section('Anatomy variants');
    ana.append(el('p', 'dbg-note', 'Variants with a geometry patch, one pattern per group (ticking one clears the others in its group). The reference tree is the commonest pattern; applying rebuilds the airway and restarts the run.'));
    const boxes = [];
    const list = el('div', 'dbg-variants');
    for (const vr of cfg.applicable) {
      const lab = el('label', 'dbg-check');
      const b = el('input'); b.type = 'checkbox'; b.value = vr.id; b.checked = cfg.variants.includes(vr.id);
      b.dataset.group = vr.group || '';
      b.addEventListener('change', () => {
        if (b.checked && b.dataset.group) for (const o of boxes) if (o !== b && o.dataset.group === b.dataset.group) o.checked = false;
      });
      const pct = vr.frequency && vr.frequency.percent != null ? ` (${vr.frequency.percent}%)` : '';
      lab.append(b, document.createTextNode(` ${vr.region ? vr.region + ': ' : ''}${vr.label || vr.id}${pct}`));
      list.append(lab);
      boxes.push(b);
    }
    const applyVar = el('button', 'btn', 'Apply variants');
    applyVar.addEventListener('click', () => this.emit('variants', boxes.filter((b) => b.checked).map((b) => b.value)));
    ana.append(list, applyVar);

    // replay
    const rep = this._section('Replay');
    const exp = el('button', 'btn small', 'Download the last run');
    exp.addEventListener('click', () => this.emit('export-replay'));
    const load = el('input'); load.type = 'file'; load.accept = '.bsrp,application/octet-stream';
    load.className = 'dbg-file';
    load.addEventListener('change', () => { if (load.files[0]) this.emit('load-replay', load.files[0]); load.value = ''; });
    const loadLab = el('label', 'btn small', 'Watch a replay file');
    loadLab.append(load);
    const verify = el('button', 'btn small', 'Re-run the last run and compare');
    verify.addEventListener('click', () => this.emit('verify-replay'));
    this.verifyOut = el('div', 'dbg-note', '');
    rep.append(exp, loadLab, verify, this.verifyOut);

    // estimates
    const est = this._section('Values still marked estimate');
    const ul = el('ul', 'dbg-est');
    const add = (name, o, unit = '') => {
      if (!o || typeof o !== 'object' || o.basis !== 'estimate') return;
      const li = el('li');
      const val = Array.isArray(o.value) ? o.value.join(' to ') : typeof o.value === 'object' ? Object.values(o.value).join(', ') : o.value;
      li.append(el('span', null, name), el('span', 'amber', `${val}${unit}`));
      ul.append(li);
    };
    add('Rigid tip', preset.rigid_tip_mm, ' mm'); add('Bending section', preset.bending_section_mm, ' mm');
    for (const [k, o] of Object.entries(cfg.scopes.handling)) add(k.replace(/_/g, ' '), o);
    const phys = cfg.physicsDefaults || cfg.scopes.physics; // this preset's own values
    for (const k of ['wall_stiffness_N_per_mm', 'slip_force_N', 'friction_static', 'friction_kinetic', 'twist_friction', 'bending_section_EI_Nmm2', 'insertion_tube_EI_Nmm2', 'torsion_GJ_Nmm2'])
      if (phys[k] != null) add(k.replace(/_/g, ' '), { value: phys[k], basis: 'estimate' });
    const sc = cfg.scoring;
    add('tip contact frontal force N', { value: sc.tip_contact?.frontal_force_N, basis: sc.tip_contact?.basis });
    add('excess force N', { value: sc.excess_force?.force_N, basis: sc.excess_force?.basis });
    for (const [k, name] of [['pushMlS', 'saline push, mL/s'], ['markS', 'suction on the wall before petechiae, s'], ['bleedS', 'and before it bleeds, s'], ['gauzeS', 'handle held back for the gauze, s'], ['roomC', 'the room, °C'], ['warmS', 'a cold lens warming up in the patient, s'], ['coolsS', 'and cooling again out in the room, s']]) add(name, CARE[k]);
    for (const [k, name] of [['runMmS', 'fluid running straight down, mm/s'], ['distalMlS', 'fluid going on into each small airway, mL/s'], ['wedgedMlS', 'fluid returned with the scope wedged, mL/s'], ['openShare', 'share of that when not wedged'], ['yieldPa', 'thickness of thick mucus (yield stress), Pa'], ['thinsAt', 'share of mucus that halves the speed of fluid'], ['clouds', 'light lost in each mm of fluid, if it were all mucus'], ['swells', 'thick mucus taken up by saline: how many times its volume of cloudy mucus it makes'], ['breathS', 'breathing mixing the small airways with what stands above them, share a second'], ['blendS', 'stirred fluid mixing with its neighbours, share a second'], ['washS', 'thick mucus taken up by rushing saline, share a second'], ['thickMl', 'thick mucus up the channel, share of the speed of saline']]) add(name, FLUID[k]);
    for (const [k, name] of [['breathS', 'one quiet breath, s'], ['tideS', 'the lungs filling, emptying in it, s'], ['narrows', 'how much of what a cough does to the airways a quiet breath out does'], ['coughLifts', 'the lungs emptied by a fit of coughs, share of a breath'], ['vesselsLate', 'the great vessels moving after the heart, s'], ['squirt', 'irritation from a squirt of lignocaine'], ['salineMl', 'from each mL of saline in the larynx, the trachea or at the carina'], ['limit', 'irritation that sets off a cough'], ['settlesS', 'irritation settling, s'], ['shutS', 'cords shut before the burst of a cough, s'], ['burstS', 'the burst, s'], ['fit', 'coughs in a fit: share with one only, the most'], ['againS', 'from one cough of a fit to the next, s'], ['fades', 'share of the view each next cough takes'], ['empties', 'share of the air still to come that each cough of a fit blows out'], ['fillsS', 'the breath in after a fit, s'], ['restS', 'rest after a fit, s'], ['numbs', 'share of the feeling a dose of lignocaine takes away where it lands'], ['onsetS', 'time that takes to build up, s (two thirds of it)']]) add(name, PATIENT[k]);
    for (const [k, name] of [['limit', 'irritation that sets off a laryngospasm'], ['settlesS', 'that irritation settling, s'], ['closesS', 'cords closing, s'], ['ajar', 'share of the air they let past as that begins'], ['quick', 'length of a breath meanwhile, share of a quiet one'], ['grip', 'how hard one has to be worked at'], ['eases', 'how much of that goes each second: left alone, and more with a jaw thrust, the mask, deeper sedation'], ['inTheWay', 'share of it with the scope still in the larynx'], ['numb', 'more of it in a numbed larynx, up to'], ['partS', 'grip left when the cords begin to come apart']]) add(name, SPASM[k]);
    for (const [k, name] of [['ceiling', 'most fluid in the lung takes off SpO2, %'], ['dwell', 'lavage going on: extra share, builds s, eases s, from mL, full at mL'], ['answers', 'share of the fall from fluid that oxygen can help'], ['suctionShunt', 'blood missing the air while suction is held']]) add(name, OXYGEN[k]);
    for (const [k, name] of [['breath', 'relaxed throat falling further with a breath in, mm'], ['jawBreath', 'the same with a jaw thrust, mm'], ['fallsS', 'falling back, s'], ['liftsS', 'lifting, s'], ['rests', 'the most it presses on the scope, N'], ['yields', 'giving way beyond that, mm/s for each N']]) add(name, THROAT[k]);
    est.append(ul);
    if (this.at) this.root.scrollTop = this.at; // back to where it was before this rebuild
  }

  _section(title) {
    const s = el('details', 'dbg-sec');
    s.dataset.sec = title;
    s.open = this.opened ? this.opened.has(title) : title === 'Live' || title.startsWith('Scope');
    s.append(el('summary', null, title));
    this.root.append(s);
    return s;
  }
  _liveList(rows) {
    const grid = el('dl', 'dbg-live');
    for (const [k, label, tip] of rows) {
      const dt = el('dt', null, label), dd = el('dd', null, '-');
      if (tip) { dt.title = tip; dd.title = tip; }
      this.live[k] = dd;
      grid.append(dt, dd);
    }
    return grid;
  }
  _slider(parent, label, min, max, step, value, amber, tip) {
    const row = el('label', 'dbg-row');
    if (tip) row.title = tip;
    const name = el('span', null, label);
    const inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
    const out = el('output', amber ? 'amber' : null, String(value));
    inp.addEventListener('input', () => { out.textContent = inp.value; });
    row.append(name, inp, out);
    parent.append(row);
    return inp;
  }
  /** Keep the lens tick box in step with the Graphics menu, which has the same setting. */
  setLensDrops(on) { if (this.dropsCheck) this.dropsCheck.checked = on; }

  _check(parent, label, checked, tip) {
    const row = el('label', 'dbg-check');
    if (tip) row.title = tip;
    const inp = el('input'); inp.type = 'checkbox'; inp.checked = !!checked;
    row.append(inp, document.createTextNode(' ' + label));
    parent.append(row);
    return inp;
  }
  _select(parent, label, options, value, tip) {
    const row = el('label', 'dbg-row');
    if (tip) row.title = tip;
    const sel = el('select');
    for (const [val, text] of options) { const o = el('option', null, text); o.value = val; sel.append(o); }
    sel.value = value;
    row.append(el('span', null, label), sel);
    parent.append(row);
    return sel;
  }

  /** The controller's own readings (ds, or null): only while that section is open. */
  _controller(ds) {
    if (!this.padRows.closest('details').open) { this._rate = null; return; }
    // reports a second, over the last second or so
    const now = performance.now(), n = ds ? ds.reports : 0, was = this._rate;
    if (!was || n < was.n) this._rate = { n, at: now, hz: 0 }; else if (now - was.at > 1000) this._rate = { n, at: now, hz: (1000 * (n - was.n)) / (now - was.at) };
    const text = ds ? readingText(ds, this._rate.hz) : null;
    this.noPad.hidden = !!text; this.padRows.hidden = !text;
    if (text) for (const [k] of READINGS) this.live[k].textContent = text[k];
  }

  /** Refresh live values (called about 8 times a second while visible). */
  updateLive(d) {
    if (!this.visible) return;
    const L = this.live, rod = d.drill.rod, sc = d.drill.scorer;
    L.fps.textContent = d.fps.toFixed(0);
    L.phys.textContent = d.physMs.toFixed(2);
    L.ticks.textContent = String(d.drill.ticks);
    L.ins.textContent = rod.insertion.toFixed(1);
    L.roll.textContent = (rod.roll / DEG).toFixed(1);
    L.lever.textContent = (rod.leverAngle / DEG).toFixed(1);
    L.tip.textContent = `${rod.tipForce.toFixed(3)} / ${(rod.tipFrontal ?? 0).toFixed(3)}`;
    L.push.textContent = rod.axialForce.toFixed(3);
    L.slip.textContent = rod.slipping ? 'yes' : 'no';
    const ru = d.rumble;
    L.rumble.textContent = ru ? `${Math.round(ru.tip * 100)} / ${Math.round(ru.push * 100)} / ${Math.round(ru.hard * 100)} / ${Math.round((ru.bump || 0) * 100)} / ${Math.round((ru.pushBump || 0) * 100)} × ${ru.gate.toFixed(2)}` : '-';
    L.blocked.textContent = String(rod.blockedNodes);
    L.windup.textContent = (rod.windup() / DEG).toFixed(1);
    L.hard.textContent = String(rod.stats.hardHits);
    L.nan.textContent = String(rod.stats.nanResets);
    L.lens.textContent = d.drill.lensMm.toFixed(1);
    L.lensC.textContent = `${d.drill.care.lensC.toFixed(1)}, ${Math.round(100 * d.drill.care.fog)}`;
    L.red.textContent = d.red.toFixed(2);
    L.exp.textContent = d.exposure.toFixed(2);
    L.branch.textContent = sc.live.branch || '-';
    L.centring.textContent = sc.live.centring.toFixed(2);
    L.gyro.textContent = d.gyro ? `${d.gyro.accWeight.toFixed(2)}, ${(d.gyro.pitch / DEG).toFixed(0)}°` : 'no controller';
    L.seed.textContent = d.seed;
    this._controller(d.pad);
    const care = d.drill.care, f = care.fluid.total(), share = care.fluid.shareBeyond(care.slice);
    L.fIn.textContent = `${(care.count.salineMl + care.count.lignocaineMl).toFixed(1)} / ${care.count.suckedMl.toFixed(1)}`;
    L.fAir.textContent = f.airways.toFixed(1);
    L.fDist.textContent = f.distal.toFixed(1);
    L.fThroat.textContent = f.throat.toFixed(1);
    L.fLost.textContent = f.gone.toFixed(1);
    const m = care.fluid.mucusMl();
    L.fThick.textContent = `${m.stuck.toFixed(2)} / ${(m.airways + m.distal).toFixed(2)} / ${care.count.mucusMl.toFixed(2)}`;
    const wet = care.slice >= 0 && care.fluid.fill(care.slice) > 0.01, sight = 1.5 / Math.max(1e-6, care.fluid.cloud(care.slice));
    L.fShareM.textContent = wet ? care.fluid.perLitre(care.slice).toFixed(1) : 'dry here';
    L.fSight.textContent = !wet ? '-' : sight > 200 ? 'over 200' : sight.toFixed(0);
    const red = care.fluid.bloodMl(), site = care.site, here = 100 * care.fluid.blood(care.slice);
    L.fBlood.textContent = `${wet ? `${here.toFixed(here < 10 ? 1 : 0)}%` : '-'} / ${red.airways.toFixed(2)} / ${red.clot.toFixed(2)} / ${care.count.bloodMl.toFixed(2)}`;
    L.fSite.textContent = !site ? '-' : `${site.slot}, ${site.lost.toFixed(1)}, ${site.stopped ? 'stopped' : `${Math.round(100 * site.seal)}% sealed`}`;
    L.fClog.textContent = `${Math.round(care.clog * 100)}%${care.blocked ? ', blocked' : ''}`;
    L.fOver.textContent = care.over > -99 ? care.over.toFixed(1) : 'dry here';
    L.fShare.textContent = share == null ? '-' : `${Math.round(share * 100)}%`;
    L.fReset.textContent = String(care.fluid.resets);
    const P = d.drill.patient, cords = P.upper && P.upper.folds.cords.half, by = P.count.by;
    L.pCords.textContent = cords ? `${cords[0].toFixed(1)} + ${cords[1].toFixed(1)}` : 'mouth start only';
    const H = P.heave, moved = H && heaveAt(H, ...d.drill.lens.pos, [0, 0, 0]);
    L.pHeave.textContent = H ? `${[H.breath, H.vessels, H.heart].map((x) => Math.round(100 * x)).join(' / ')}, ${P.beat.n}` : 'off';
    L.pMoved.textContent = H ? moved.map((x) => x.toFixed(1)).join(', ') : '-';
    L.pBreath.textContent = P.upper || H ? `${P.breath.t.toFixed(1)} of ${P.breath.len.toFixed(1)}` : '-';
    L.pLevel.textContent = P.coughs === 'none' ? 'reflex off' : `${P.level.toFixed(2)} / ${P.limit.toFixed(2)}${P.rest > 0 ? ', resting' : ''}`;
    L.pFeel.textContent = ZONES.map((z) => Math.round(100 * P.feel[z])).join(' / ');
    L.pBouts.textContent = `${by.touch} / ${by.lignocaine} / ${by.saline}${by.blood === undefined ? '' : ` / ${by.blood}`} (${P.count.coughs})`;
    L.pSqueeze.textContent = `${Math.round(100 * P.look.bulge)} / ${Math.round(100 * P.look.empty)}`;
    const S = P.spasm;
    L.pSpasm.textContent = !S ? 'off' : S.shut ? `${S.closing > 0 ? 'closing' : S.air > 0 ? 'coming apart' : 'shut'}, grip ${S.left.toFixed(2)}` : `${S.load.toFixed(2)} / ${S.limit.toFixed(2)}`;
    const O = P.oxygen;
    L.pO2.textContent = `${O.counts.toFixed(0)} / ${Math.round(100 * O.dwell)}% / ${O.drop.toFixed(1)}`;
    L.pFall.textContent = P.throat ? `${P.upper.fall.toFixed(1)}${P.jaw ? ', jaw thrust' : ''}` : 'awake';
    // a value that has once needed a second line keeps the room for it, or the rows under it would move up and down
    for (const k in L) if (L[k].textContent.length > 22) L[k].classList.add('two');
  }
}
