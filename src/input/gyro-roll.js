// Steering-wheel roll from the DualSense motion sensors, referenced to gravity so it cannot drift off centre.
// The controller's "up" direction (the accelerometer's reading at rest) is tracked in the controller's own frame:
// all three gyro axes carry it through any rotation, including pitching and yawing the controller, and the
// accelerometer pulls it back whenever the controller is not being shaken. The wheel angle is where "up" lies in
// the controller's face plane (rotation about the axis pointing at the player). Because that angle is always
// measured against gravity, turning the controller back to level always brings the scope back to the same roll,
// however the controller was waved about in between (the old gyro-only roll axis lost its zero after off-axis
// moves). The sign of each gyro axis relative to the accelerometer is learnt from motion and can be remembered.
// When the controller's face points at the floor or the ceiling the wheel angle is undefined: it is held, and
// steering resumes without a jump. Pure: tested in Node with synthetic reports.
//
// Upright grip (option, 17/12/2026): with the controller held upright, turning it is a turn about the vertical,
// which gravity cannot show, so the wheel angle held still. In upright grip the angle comes from the gyro alone:
// the rate about the controller's own steering axis (the one pointing at the player in the wheel grip),
// integrated with the learnt zero-rate offset removed. It turns the same way as the wheel angle for the same hand
// movement, but nothing pulls it back to centre, so a slow drift is possible: recentre (Cross) clears it.

const DEG = Math.PI / 180;
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const smoothstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

export class GyroRoll {
  /**
   * opts: tau (s, how fast gravity corrects the gyro once the signs are known), deadZoneDeg, lowpassS,
   * gyroSigns ([sx, sy, sz] remembered from an earlier session, or null to learn), sign (+1 or -1: direction of the
   * output relative to the roll gyro), onLearn(signs) called once the three signs are known.
   */
  constructor(opts = {}) {
    this.axis = 2;                           // roll gyro index (pitch, yaw, roll)
    this.sign = opts.sign ?? 1;
    this.tau = opts.tau ?? 0.5;
    this.tauLearning = opts.tauLearning ?? 0.08;
    this.deadZone = (opts.deadZoneDeg ?? 2) * DEG;
    this.lowpass = opts.lowpassS ?? 0.03;
    this.validFrom = opts.validFrom ?? 0.35;  // |up| in the face plane below this: wheel angle held
    this.validFull = opts.validFull ?? 0.55;
    this.onLearn = opts.onLearn || null;
    this.signs = Array.isArray(opts.gyroSigns) && opts.gyroSigns.length === 3 ? opts.gyroSigns.slice() : [0, 0, 0];
    this._corr = [0, 0, 0]; this._norm = [0, 0, 0];
    this.biasVec = [0, 0, 0];
    this.up = null;          // tracked up direction in the controller frame (unit)
    this.angle = 0;          // wheel angle (rad, unwrapped)
    this.out = 0;            // dead-banded, low-passed output angle (rad)
    this._db = 0;            // dead-band anchor
    this.dt = 1 / 250;
    this._lastTs = null;
    this._lastAcc = null;
    this._still = 0;
    this.accWeight = 0;      // how much the face plane tells about roll (0 when pitched past about 60 degrees)
    this.accTrust = 0;       // how much the accelerometer was trusted this report (0 while shaken)
    this.pitch = 0;
    this.valid = false;
    this.resumed = false;    // true for one report after the wheel angle became defined again
    this.initialised = false;
    this._upright = !!opts.upright;
    this._switched = false;
    this.t = 0;              // s of reports so far; how often a known sign was turned round, and the last time ({ axis, t }), for the debug panel
    this.flips = 0; this.lastFlip = null;
  }

  /** Upright grip: the angle comes from the gyro alone (see the header). Switching skips one report, so no jump. */
  get upright() { return this._upright; }
  set upright(on) { on = !!on; if (on !== this._upright) { this._upright = on; this._switched = true; } }

  /** Learnt (or remembered) sign of the roll gyro relative to the accelerometer angle; 0 = not yet known. */
  get accSign() { return this.signs[2] ? this.sign * this.signs[2] : 0; }
  set accSign(s) { this.signs[2] = s ? this.sign * s : 0; }
  /** Zero-rate offset of the roll gyro (deg/s). */
  get bias() { return this.biasVec[2]; }
  get known() { return this.signs.every((s) => s !== 0); }

  /** For the debug panel: the evidence for each axis's sign (rad of turn), and how long the controller has lain still (s). */
  get evidence() { return this._corr; }
  get stillS() { return this._still; }

  /** Forget the learnt gyro signs (for example after changing controller). */
  relearn() { this.signs = [0, 0, 0]; this._corr = [0, 0, 0]; this._norm = [0, 0, 0]; }

  /** Feed one report. gyro deg/s [pitch, yaw, roll], acc g [x, y, z], ts in 1/3 us (uint32, wraps). */
  update(gyro, acc, ts) {
    let dt = 1 / 250;
    if (ts != null && this._lastTs != null) {
      let d = ts - this._lastTs;
      if (d < 0) d += 4294967296;
      dt = d / 3e6;
    }
    this._lastTs = ts;
    if (!(dt > 0) || dt > 0.05) dt = 1 / 250;
    this.dt = dt; this.t += dt;
    const g = Math.hypot(acc[0], acc[1], acc[2]);
    const a = g > 0.2 ? [acc[0] / g, acc[1] / g, acc[2] / g] : null;
    this.resumed = false;
    if (!this.up) {
      if (!a) return this.out;
      this.up = a.slice();
      this.angle = this._wheel(this.up) ?? 0;
      this._db = this.angle; this.out = this.angle;
      this.initialised = true;
      this._lastAcc = a;
      return this.out;
    }
    // body rates (rad/s); an axis whose sign is not known yet is not integrated (the accelerometer carries "up"
    // alone until then, so a wrong guess cannot push it the wrong way)
    const raw = [gyro[0] - this.biasVec[0], gyro[1] - this.biasVec[1], gyro[2] - this.biasVec[2]];
    const w = raw.map((r, i) => this.signs[i] * r * DEG);
    // forget old evidence slowly, so a remembered sign that is wrong (another controller) is corrected by use
    const leak = Math.exp(-dt / 20);
    // learn the sign of each gyro axis: the change of the measured up direction should match -(w_i x up)
    if (a && this._lastAcc && Math.abs(g - 1) < 0.15) {
      const dA = [a[0] - this._lastAcc[0], a[1] - this._lastAcc[1], a[2] - this._lastAcc[2]];
      const u = this.up;
      for (let i = 0; i < 3; i++) {
        this._corr[i] *= leak; this._norm[i] *= leak;
        const ri = raw[i] * DEG * dt;
        if (Math.abs(raw[i]) < 15) continue;
        // predicted change from axis i alone with sign +1: -(e_i x u) * ri
        const p = i === 0 ? [0, u[2] * ri, -u[1] * ri] : i === 1 ? [-u[2] * ri, 0, u[0] * ri] : [u[1] * ri, -u[0] * ri, 0];
        const pl = Math.hypot(p[0], p[1], p[2]), ml = Math.hypot(dA[0], dA[1], dA[2]);
        if (pl < 1e-6) continue;
        // evidence in radians of turn: the measured change projected on the predicted direction, against the
        // size of the measured change (noise adds to the second but averages out of the first)
        this._corr[i] += (p[0] * dA[0] + p[1] * dA[1] + p[2] * dA[2]) / pl;
        this._norm[i] += ml;
        if (Math.abs(this._corr[i]) > 0.07 && Math.abs(this._corr[i]) > 0.3 * this._norm[i]) {
          const s = Math.sign(this._corr[i]);
          if (s !== this.signs[i]) {
            if (this.signs[i]) { this.flips++; this.lastFlip = { axis: i, t: this.t }; }
            this.signs[i] = s;
            if (this.known && this.onLearn) this.onLearn(this.signs.slice());
          }
        }
      }
    }
    if (a) this._lastAcc = a;
    // carry "up" through the rotation: a fixed direction seen from a frame turning at w changes by -(w x up) dt
    const u = this.up;
    const nx = u[0] - (w[1] * u[2] - w[2] * u[1]) * dt;
    const ny = u[1] - (w[2] * u[0] - w[0] * u[2]) * dt;
    const nz = u[2] - (w[0] * u[1] - w[1] * u[0]) * dt;
    let l = Math.hypot(nx, ny, nz) || 1;
    u[0] = nx / l; u[1] = ny / l; u[2] = nz / l;
    // accelerometer correction, trusted only when the controller is not being accelerated
    const trust = a ? 1 - smoothstep(0.05, 0.25, Math.abs(g - 1)) : 0;
    this.accTrust = trust;
    if (trust > 0) {
      const tau = this.signs[2] && this.known ? this.tau : this.signs[2] ? Math.max(this.tauLearning, this.tau / 2) : this.tauLearning;
      const k = trust * Math.min(1, dt / tau);
      u[0] += (a[0] - u[0]) * k; u[1] += (a[1] - u[1]) * k; u[2] += (a[2] - u[2]) * k;
      l = Math.hypot(u[0], u[1], u[2]) || 1;
      u[0] /= l; u[1] /= l; u[2] /= l;
    }
    this.pitch = Math.asin(Math.max(-1, Math.min(1, u[2])));
    // wheel angle from where "up" lies in the face plane; held while that is undefined
    const r = Math.hypot(u[0], u[1]);
    this.accWeight = smoothstep(this.validFrom, this.validFull, r);
    const wasValid = this.valid;
    if (this._upright) {
      // upright grip: the rate about the steering axis, the same sign as the wheel angle's (d/dt of the wheel angle
      // is sign x roll rate for a turn about that axis, whatever the learnt signs)
      this.angle += this.sign * raw[2] * DEG * dt;
      this.valid = true;
      if (!wasValid) this.resumed = true;
    } else {
    // until the roll sign is known the direction of the wheel is not, so the output holds (one-off per controller:
    // the learnt signs are remembered through onLearn)
    this.valid = r >= this.validFrom && this.signs[2] !== 0;
    if (this.valid) {
      const wa = this._wheel(u);
      const next = this.angle + wrap(wa - this.angle);
      if (!wasValid) { this.resumed = true; this._db = next + (this._db - this.angle); }
      this.angle = next;
    }
    }
    if (this._switched) {
      // the grip changed: start the dead band from here and skip this report's change, so the scope does not jump
      this._switched = false;
      this._db = this.angle; this.out = this.angle;
      this.resumed = true;
    }
    // learn the gyro zero-rate offsets while the controller is still
    if (Math.abs(g - 1) < 0.05 && raw.every((x) => Math.abs(x) < 1.5)) {
      this._still += dt;
      if (this._still > 0.5) for (let i = 0; i < 3; i++) this.biasVec[i] += (gyro[i] - this.biasVec[i]) * Math.min(1, dt / 4);
    } else this._still = 0;
    // dead band then light low-pass
    const diff = this.angle - this._db;
    if (Math.abs(diff) > this.deadZone) this._db = this.angle - Math.sign(diff) * this.deadZone;
    this.out += (this._db - this.out) * Math.min(1, dt / this.lowpass);
    return this.out;
  }

  /** Wheel angle of an up vector (rad), signed so that it turns the same way as the roll gyro times sign. */
  _wheel(u) {
    if (Math.hypot(u[0], u[1]) < 1e-6) return null;
    const s = this.accSign || this.sign;
    return s * Math.atan2(u[0], u[1]);
  }

  /** Dead-banded angle before the low-pass (rad): no lag, so a clutch can gate it without a tail leaking out later. */
  get banded() { return this._db; }
}
