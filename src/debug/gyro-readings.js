// Everything the DualSense says about how it moves and lies, and what the sim makes of it (27/12/2026): the rows of the debug
// panel's Controller readings, and a log of the last minutes to save. It only reads: nothing here changes how the gyro works.

const DEG = Math.PI / 180, AXES = ['pitch', 'yaw', 'roll'];
export const LOG_EVERY = 25, LOG_ROWS = 7200; // one row in 25 reports (about 10 a second), the last 12 minutes

/** Each row: key, label, what it means. */
export const READINGS = [
  ['cStatus', 'Connection', 'The cable, and how many reports have come. About 250 a second is usual.'],
  ['cDt', 'Report gap (ms)', 'Time from one report to the next by the controller\'s own clock: about 4.'],
  ['cGyro', 'Turning: pitch, yaw, roll (°/s)', 'The gyro as calibrated. All near 0 with the controller still on the desk.'],
  ['cBias', 'Gyro zero, learnt (°/s)', 'What the gyro reads when still, learnt whenever the controller lies still for half a second, and taken off.'],
  ['cNet', 'Turning, zero taken off (°/s)', 'What the sim goes by. It should be within about 0.1 of 0 on the desk.'],
  ['cAcc', 'Gravity and shaking: x, y, z (g)', 'The accelerometer as calibrated.'],
  ['cG', 'Its size (g), trust in it', 'Exactly 1 when still. Trust goes to 0 as the size moves away from 1, which is when the controller is being shaken.'],
  ['cUp', 'Up, as tracked: x, y, z', 'Which way is up in the controller\'s own frame, from the gyro and corrected by gravity. z near 1 or -1: it lies flat.'],
  ['cOff', 'Tracked up against gravity (°)', 'How far the tracked direction is from the one gravity gives now. It should stay near 0 when still: if it grows on the desk, the gyro is pulling it away.'],
  ['cTilt', 'Pitch, wheel angle by gravity (°)', 'Nose up or down, and how far it is turned like a steering wheel by gravity alone. Lying flat, the second means nothing.'],
  ['cFace', 'Wheel angle can be told', 'How much of gravity lies in the controller\'s face, 0 to 1, and whether the roll is held because that is too little. Lying flat it is held.'],
  ['cAngle', 'Wheel angle: used, after dead zone (°)', 'The angle the scope\'s roll is worked out from.'],
  ['cRoll', 'Roll asked for (°), gyro', 'The angle after gain and clutch, and whether the gyro turns the scope now.'],
  ['cSigns', 'Direction of each axis: pitch, yaw, roll', '+ or -: which way each gyro axis turns against gravity, learnt from movement; ? is not known yet. These should never change with the same controller. A change makes the roll go the wrong way.'],
  ['cProof', 'Evidence for each direction (°)', 'What has been seen lately for (+) or against (-) each. A sign is set once this passes 4 either way and is a third of the movement seen.'],
  ['cFlips', 'Directions changed (this connection)', 'How often a direction already known was turned round, and which axis, when. More than 0 is the thing to look for.'],
  ['cStill', 'Lying still for (s)', 'Over 0.5 the gyro zero is being learnt.'],
  ['cRaw', 'Raw counts: gyro, then accelerometer', 'Straight from the controller, before calibration.'],
  ['cSticks', 'Sticks: left x, y; right x, y', 'From -1 to 1, before the dead zone. Down is +.'],
  ['cTrig', 'Triggers: L2, R2', 'From 0 to 1.'],
];

const f = (n) => (x) => `${x < 0 && Number(x.toFixed(n)) !== 0 ? '-' : ''}${Math.abs(x).toFixed(n)}`;
const list = (a, n) => a.map(f(n)).join(', ');
const between = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / DEG;

/** What the numbers are now: ds, the DualSenseHID. null with no report yet. */
export function readController(ds) {
  const s = ds.state, G = ds.gyro;
  if (!s || !ds.connected) return null;
  const g = Math.hypot(...s.acc), up = G.up || [0, 0, 0], acc = g > 0.2 ? s.acc.map((x) => x / g) : null;
  return {
    t: G.t, reports: ds.reports, dt: G.dt, gyro: s.gyro, bias: G.biasVec, net: s.gyro.map((x, i) => x - G.biasVec[i]), acc: s.acc, g, trust: G.accTrust, up,
    off: acc && G.up ? between(up, acc) : 0, pitch: G.pitch / DEG, byGravity: acc ? (G._wheel(acc) ?? 0) / DEG : 0, face: Math.hypot(up[0], up[1]), valid: G.valid, upright: G.upright,
    angle: G.angle / DEG, banded: G.banded / DEG, asked: ds.asked / DEG, turning: !ds.gyroEnabled ? 'off' : ds.rollFrozen ? 'clutch' : G.valid ? 'turning the scope' : 'held',
    signs: G.signs, proof: G.evidence.map((x) => x / DEG), flips: G.flips, last: G.lastFlip, still: G.stillS,
    gyroRaw: s.gyroRaw, accRaw: s.accRaw, sticks: [s.lx, s.ly, s.rx, s.ry], triggers: [s.l2, s.r2],
  };
}

/** The same as text, by row. */
export function readingText(ds, hz) {
  const r = readController(ds);
  if (!r) return null;
  return {
    cStatus: `${ds.stale ? 'no reports' : 'USB'}, ${r.reports}${hz ? ` (${Math.round(hz)}/s)` : ''}`, cDt: f(2)(1000 * r.dt), cGyro: list(r.gyro, 2), cBias: list(r.bias, 3), cNet: list(r.net, 2), cAcc: list(r.acc, 3),
    cG: `${f(3)(r.g)}, ${f(2)(r.trust)}`, cUp: list(r.up, 3), cOff: f(1)(r.off), cTilt: `${f(1)(r.pitch)}, ${f(1)(r.byGravity)}`,
    cFace: r.upright ? 'upright grip: gyro alone' : `${f(2)(r.face)}, ${r.valid ? 'yes' : 'no: held'}`, cAngle: `${f(1)(r.angle)}, ${f(1)(r.banded)}`, cRoll: `${f(1)(r.asked)}, ${r.turning}`,
    cSigns: r.signs.map((x) => (x > 0 ? '+' : x < 0 ? '-' : '?')).join('  '), cProof: list(r.proof, 1),
    cFlips: r.last ? `${r.flips}: ${AXES[r.last.axis]}, ${Math.round(r.t - r.last.t)} s ago` : '0', cStill: f(1)(r.still), cRaw: `${r.gyroRaw.join(', ')}; ${r.accRaw.join(', ')}`,
    cSticks: list(r.sticks, 2), cTrig: list(r.triggers, 2),
  };
}

const COLUMNS = ['t_s', 'gyro_pitch', 'gyro_yaw', 'gyro_roll', 'bias_pitch', 'bias_yaw', 'bias_roll', 'acc_x', 'acc_y', 'acc_z', 'trust', 'up_x', 'up_y', 'up_z', 'off_deg', 'wheel_gravity_deg', 'valid', 'angle_deg', 'banded_deg', 'asked_deg',
  'sign_pitch', 'sign_yaw', 'sign_roll', 'proof_pitch', 'proof_yaw', 'proof_roll', 'flips', 'still_s', 'state'];

/** The last minutes of it, kept all the time the controller is connected, to be saved when it has just gone wrong. */
export class ControllerLog {
  constructor() { this.rows = []; this.at = 0; }
  /** After each report. */
  note(ds) {
    if (ds.reports % LOG_EVERY) return;
    const r = readController(ds);
    if (!r) return;
    this.rows[this.at] = [r.t, ...r.gyro, ...r.bias, ...r.acc, r.trust, ...r.up, r.off, r.byGravity, r.valid ? 1 : 0, r.angle, r.banded, r.asked, ...r.signs, ...r.proof, r.flips, r.still, r.turning];
    this.at = (this.at + 1) % LOG_ROWS;
  }
  get size() { return this.rows.length; }
  csv() {
    const full = this.rows.length === LOG_ROWS, all = full ? [...this.rows.slice(this.at), ...this.rows.slice(0, this.at)] : this.rows;
    return [COLUMNS.join(','), ...all.map((r) => r.map((x) => (typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x)).join(','))].join('\n') + '\n';
  }
}
