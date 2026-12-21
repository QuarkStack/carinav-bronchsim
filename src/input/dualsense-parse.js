// DualSense USB report parsing, pure functions (no WebHID), so captured reports can be tested in Node.
// Offsets follow the Linux hid-playstation driver. WebHID's inputreport event delivers the data WITHOUT the
// report id byte, so input offsets here start at the left stick X. Feature report 0x05 (calibration) is read
// with receiveFeatureReport, which returns the report id at byte 0 on Chromium; we detect and handle both.

export const SONY_VENDOR = 0x054c;
export const DUALSENSE_PIDS = [0x0ce6, 0x0df2]; // DualSense, DualSense Edge
export const USB_INPUT_REPORT = 0x01;
export const BT_INPUT_REPORT = 0x31;
export const CALIBRATION_REPORT = 0x05;
export const FIRMWARE_REPORT = 0x20;

const S16 = (dv, o) => dv.getInt16(o, true);

/**
 * Parse calibration into per-axis conversion factors.
 * Gyro follows the corrected driver (Linux 6.3, "correct DualSense gyro bias handling"): the bias is NOT
 * subtracted; it only enters the sensitivity:  deg/s = raw * (speed+ + speed-) / (|plus - bias| + |minus - bias|).
 * Accelerometer:  g = (raw - (plus - range/2)) * 2 / range,  range = plus - minus.
 */
export function parseCalibration(dv) {
  // with the report id at byte 0 the buffer is 41 bytes long and starts with 0x05
  const off = dv.byteLength >= 41 && dv.getUint8(0) === CALIBRATION_REPORT ? 1 : 0;
  const r = (i) => S16(dv, off + i);
  const pitchBias = r(0), yawBias = r(2), rollBias = r(4);
  const pitchPlus = r(6), pitchMinus = r(8), yawPlus = r(10), yawMinus = r(12), rollPlus = r(14), rollMinus = r(16);
  const speedPlus = r(18), speedMinus = r(20);
  const accXPlus = r(22), accXMinus = r(24), accYPlus = r(26), accYMinus = r(28), accZPlus = r(30), accZMinus = r(32);
  const speed2 = speedPlus + speedMinus;
  const gyro = [
    speed2 / (Math.abs(pitchPlus - pitchBias) + Math.abs(pitchMinus - pitchBias)),
    speed2 / (Math.abs(yawPlus - yawBias) + Math.abs(yawMinus - yawBias)),
    speed2 / (Math.abs(rollPlus - rollBias) + Math.abs(rollMinus - rollBias)),
  ];
  const acc = [[accXPlus, accXMinus], [accYPlus, accYMinus], [accZPlus, accZMinus]].map(([p, m]) => {
    const range = p - m;
    return { center: p - range / 2, scale: 2 / range };
  });
  const sane = gyro.every((g) => Number.isFinite(g) && g > 0 && g < 1) && acc.every((a) => Number.isFinite(a.scale) && a.scale > 0);
  return { offset: off, gyroScale: gyro, acc, raw: { pitchBias, yawBias, rollBias, speedPlus, speedMinus }, sane };
}

/** Fallback when the calibration report is missing or nonsense: typical DualSense values. */
export const DEFAULT_CALIBRATION = {
  offset: 0, sane: true, fallback: true,
  gyroScale: [1 / 16.384, 1 / 16.384, 1 / 16.384],
  acc: [{ center: 0, scale: 1 / 8192 }, { center: 0, scale: 1 / 8192 }, { center: 0, scale: 1 / 8192 }],
};

/** Parse USB input report 0x01 data (report id already stripped). */
export function parseUsbInput(dv, cal = DEFAULT_CALIBRATION) {
  const u8 = (i) => dv.getUint8(i);
  const b7 = u8(7), b8 = u8(8), b9 = u8(9);
  const stick = (v) => (v - 128) / 127.5; // -1 .. 1, +Y = down
  const gyroRaw = [S16(dv, 15), S16(dv, 17), S16(dv, 19)];
  const accRaw = [S16(dv, 21), S16(dv, 23), S16(dv, 25)];
  return {
    lx: stick(u8(0)), ly: stick(u8(1)), rx: stick(u8(2)), ry: stick(u8(3)),
    l2: u8(4) / 255, r2: u8(5) / 255,
    dpad: b7 & 0x0f,
    square: !!(b7 & 0x10), cross: !!(b7 & 0x20), circle: !!(b7 & 0x40), triangle: !!(b7 & 0x80),
    l1: !!(b8 & 0x01), r1: !!(b8 & 0x02), l2b: !!(b8 & 0x04), r2b: !!(b8 & 0x08),
    create: !!(b8 & 0x10), options: !!(b8 & 0x20), l3: !!(b8 & 0x40), r3: !!(b8 & 0x80),
    ps: !!(b9 & 0x01), touchpad: !!(b9 & 0x02), mute: !!(b9 & 0x04),
    gyroRaw, accRaw,
    gyro: gyroRaw.map((v, i) => v * cal.gyroScale[i]), // deg/s: pitch, yaw, roll
    acc: accRaw.map((v, i) => (v - cal.acc[i].center) * cal.acc[i].scale), // g: x, y, z
    timestamp: dv.getUint32(27, true), // units of 1/3 microsecond
  };
}

/**
 * Firmware info (feature report 0x20). Following hid-playstation (Linux 6.2, "DualSense new rumble support"):
 * the update version is the little-endian uint16 at byte 44 of the report counted with its id byte; feature
 * version 2.21 (0x0215) and later use the newer compatible-vibration flag, and the DualSense Edge always does.
 */
export function parseFirmware(dv, productId) {
  const off = dv.byteLength >= 64 && dv.getUint8(0) === FIRMWARE_REPORT ? 0 : -1;
  if (dv.byteLength < 46 + off) return null;
  const updateVersion = dv.getUint16(44 + off, true);
  const hw = dv.getUint32(24 + off, true), fw = dv.getUint32(28 + off, true);
  const edge = productId === 0x0df2;
  return { updateVersion, hardware: hw, firmware: fw, vibrationV2: edge || updateVersion >= 0x0215 };
}

/**
 * USB output report 0x02 body (report id excluded) for rumble through the compatible-vibration path. Older
 * firmware takes valid_flag0 bit 0; feature version 2.21 and later take valid_flag2 (byte 38) bit 2 instead.
 * Haptics select (valid_flag0 bit 1) is set either way. Byte 2 = right (light) motor, byte 3 = left (heavy).
 */
export function rumbleReport(left, right, v2 = false) {
  const data = new Uint8Array(47);
  data[0] = v2 ? 0x02 : 0x01 | 0x02;
  if (v2) data[38] = 0x04;
  data[2] = Math.max(0, Math.min(255, Math.round(right * 255)));
  data[3] = Math.max(0, Math.min(255, Math.round(left * 255)));
  return data;
}
