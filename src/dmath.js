// Deterministic sine, cosine, arctangent, arccosine, arcsine and exponential, built only from +, -, *, / and sqrt,
// which IEEE 754 rounds the same way everywhere. Browsers and Node versions differ in the last bit of Math.sin,
// Math.exp and friends, which is enough for a contact-rich simulation to drift apart over a minute. With these, the
// physics and scoring give bit-identical results in every engine, so a replay recorded in one browser plays back
// exactly in another, and the test goldens hold across Node versions. Kernels and constants from fdlibm
// (Sun Microsystems, 1993: "Permission to use, copy, modify, and distribute this software is freely granted,
// provided that this notice is preserved"); argument ranges here are the small angles a simulation uses.

// ---------------------------------------------------------------- sin and cos
const PIO2_1 = 1.57079632673412561417e+00;  // first 33 bits of pi/2
const PIO2_1T = 6.07710050650619224932e-11; // pi/2 - PIO2_1
const INV_PIO2 = 6.36619772367581382433e-01;
const S1 = -1.66666666666666324348e-01, S2 = 8.33333333332248946124e-03, S3 = -1.98412698298579493134e-04,
  S4 = 2.75573137070700676789e-06, S5 = -2.50507602534068634195e-08, S6 = 1.58969099521155010221e-10;
const C1 = 4.16666666666666019037e-02, C2 = -1.38888888888741095749e-03, C3 = 2.48015872894767294178e-05,
  C4 = -2.75573143513906633035e-07, C5 = 2.08757232129817482790e-09, C6 = -1.13596475577881948265e-11;

function kSin(x) {
  const z = x * x, v = z * x;
  const r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
  return x + v * (S1 + z * r);
}
function kCos(x) {
  const z = x * x;
  const r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
  const hz = 0.5 * z;
  const w = 1 - hz;
  return w + (((1 - w) - hz) + z * r);
}
/** Reduce x to r in [-pi/4, pi/4] with x = n pi/2 + r. Exact for |x| below about 1e5. */
function reduce(x) {
  const n = Math.round(x * INV_PIO2);
  const r = (x - n * PIO2_1) - n * PIO2_1T;
  return [n & 3, r];
}
export function dsin(x) {
  if (!Number.isFinite(x)) return NaN;
  const [q, r] = reduce(x);
  return q === 0 ? kSin(r) : q === 1 ? kCos(r) : q === 2 ? -kSin(r) : -kCos(r);
}
export function dcos(x) {
  if (!Number.isFinite(x)) return NaN;
  const [q, r] = reduce(x);
  return q === 0 ? kCos(r) : q === 1 ? -kSin(r) : q === 2 ? -kCos(r) : kSin(r);
}

// ---------------------------------------------------------------- atan, atan2, acos, asin
const ATANHI = [4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00];
const ATANLO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
const AT = [3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01,
  9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02,
  4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02];
const PI = 3.1415926535897931160e+00, PI_LO = 1.2246467991473531772e-16, PI_O2 = 1.5707963267948965580e+00;

export function datan(x) {
  if (Number.isNaN(x)) return NaN;
  const neg = x < 0 || Object.is(x, -0);
  let ax = neg ? -x : x;
  if (ax >= 7.3786976294838206e19) return neg ? -(ATANHI[3] + ATANLO[3]) : ATANHI[3] + ATANLO[3]; // 2^66
  let id = -1;
  if (ax < 0.4375) {
    if (ax < 3.725290298461914e-9) return x; // 2^-28
  } else if (ax < 1.1875) {
    if (ax < 0.6875) { id = 0; ax = (2 * ax - 1) / (2 + ax); } else { id = 1; ax = (ax - 1) / (ax + 1); }
  } else if (ax < 2.4375) { id = 2; ax = (ax - 1.5) / (1 + 1.5 * ax); } else { id = 3; ax = -1 / ax; }
  const z = ax * ax, w = z * z;
  const s1 = z * (AT[0] + w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10])))));
  const s2 = w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
  if (id < 0) { const r = ax - ax * (s1 + s2); return neg ? -r : r; }
  const r = ATANHI[id] - ((ax * (s1 + s2) - ATANLO[id]) - ax);
  return neg ? -r : r;
}

export function datan2(y, x) {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x === 1) return datan(y);
  if (y === 0) {
    if (x > 0 || Object.is(x, 0)) return y; // +-0
    return (y < 0 || Object.is(y, -0)) ? -PI : PI;
  }
  if (x === 0) return y > 0 ? PI_O2 : -PI_O2;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    // rare in a simulation: fall back to quadrant limits
    if (!Number.isFinite(y)) return y > 0 ? (x === Infinity ? PI / 4 : x === -Infinity ? 3 * PI / 4 : PI_O2) : (x === Infinity ? -PI / 4 : x === -Infinity ? -3 * PI / 4 : -PI_O2);
    return x > 0 ? (y > 0 ? 0 : -0) : (y > 0 ? PI : -PI);
  }
  const z = datan(Math.abs(y / x));
  if (x > 0) return y > 0 ? z : -z;
  return y > 0 ? PI - (z - PI_LO) : -(PI - (z - PI_LO));
}

/** acos on [-1, 1] (clamped), via atan2 of exact square roots. */
export function dacos(x) {
  if (Number.isNaN(x)) return NaN;
  if (x >= 1) return 0;
  if (x <= -1) return PI;
  return datan2(Math.sqrt((1 - x) * (1 + x)), x);
}
export function dasin(x) {
  if (Number.isNaN(x)) return NaN;
  if (x >= 1) return PI_O2;
  if (x <= -1) return -PI_O2;
  return datan2(x, Math.sqrt((1 - x) * (1 + x)));
}

// ---------------------------------------------------------------- lengths
// Math.hypot is not required to be correctly rounded and engines implement it differently; these are plain
// square roots of sums (fine for the millimetre-scale values here, no overflow risk).
export const hyp3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const hyp4 = (w, x, y, z) => Math.sqrt(w * w + x * x + y * y + z * z);

// ---------------------------------------------------------------- exp
const LN2_HI = 6.93147180369123816490e-01, LN2_LO = 1.90821492927058770002e-10, INV_LN2 = 1.44269504088896338700e+00;
const P1 = 1.66666666666666019037e-01, P2 = -2.77777777770155933842e-03, P3 = 6.61375632143793436117e-05,
  P4 = -1.65339022054652515390e-06, P5 = 4.13813679705723846039e-08;
const F64 = new Float64Array(1), U32 = new Uint32Array(F64.buffer);
const HI = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1 ? 1 : 0; // index of the high word (little endian: 1)
/** 2^k for integer k in the normal range, built from its bits. */
function pow2(k) {
  F64[0] = 0;
  U32[HI] = (k + 1023) << 20;
  U32[1 - HI] = 0;
  return F64[0];
}
export function dexp(x) {
  if (Number.isNaN(x)) return NaN;
  if (x > 709.78) return Infinity;
  if (x < -708.39) return 0; // ignore subnormal results
  const ax = Math.abs(x);
  let hi = 0, lo = 0, k = 0;
  if (ax > 0.34657359027997264) { // 0.5 ln 2
    k = Math.trunc(INV_LN2 * x + (x < 0 ? -0.5 : 0.5));
    hi = x - k * LN2_HI;
    lo = k * LN2_LO;
    x = hi - lo;
  } else if (ax < 3.725290298461914e-9) {
    return 1 + x;
  }
  const t = x * x;
  const c = x - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
  if (k === 0) return 1 - ((x * c) / (c - 2) - x);
  const y = 1 - ((lo - (x * c) / (2 - c)) - hi);
  return y * pow2(k);
}
