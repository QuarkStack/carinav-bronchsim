// The vocal cords and the false cords above them: the part of the airway that moves (milestone 4 step 1c, 23/12/2026).
//
// Each is a rounded ridge along the side wall of the larynx, from its front corner to its back wall. Seen from above
// its free edge runs straight from the front corner to the vocal process and from there on parallel to the midline, so
// the opening has the shape of a shield (and, at 10 and 5.7 mm across, the published areas of about 126 and 70 mm2).
// One number a side says where the edge is: `half`, how far it stands from the midline at the vocal process (mm).
//
// The distance field (upper.js), the drawn surface (foldMesh, which the wall's vertex shader puts in place by the same
// rule: FOLD_GLSL) and the scoring all go by that number, so the cords seen and the cords felt are the same at every
// moment, and moving them rebuilds nothing. The ridges reach on into the side wall, which hides their roots.
//
// Deterministic: only + - * / and sqrt.

import { dot } from '../math.js';

const BEND = 0.12; // how round the corner at the vocal process is, as a share of the way there

export class Fold {
  /**
   * o: { front_p_mm: the front corner, process_p_mm: the vocal process, back_p_mm: where the fold ends, height_a_mm: how
   * far above the glottis its edge is, round_mm: radius of the edge, slope_above, slope_below: how fast it thickens away
   * from the edge, lateral_limit_mm } (upper-airway data), half: where the edges stand at first (mm).
   */
  constructor(o, half) {
    this.front = o.front_p_mm; this.reach = o.process_p_mm - o.front_p_mm; this.back = o.back_p_mm;
    this.height = o.height_a_mm; this.round = o.round_mm; this.lateral = o.lateral_limit_mm;
    this.above = o.slope_above; this.below = o.slope_below;
    this._up = 1 / Math.sqrt(1 + this.above * this.above); this._down = 1 / Math.sqrt(1 + this.below * this.below);
    this.rest = half; this.half = [half, half]; // left, right
    this.bends = 0; // set by shape()
  }

  /** Where the free edge runs at p, as a share of `half`; how fast that changes per mm is left in this.bends. */
  shape(p) {
    const t = (p - this.front) / this.reach;
    if (t <= 1 - BEND) { this.bends = 1 / this.reach; return t; }
    if (t >= 1 + BEND) { this.bends = 0; return 1; }
    const s = 1 + BEND - t;
    this.bends = s / (2 * BEND * this.reach);
    return 1 - (s * s) / (4 * BEND);
  }

  /**
   * Distance to the fold on one side (side +1 = left, negative inside it) from (a, p, x) in the laryngeal frame, or
   * Infinity as soon as it is sure to be at limit or beyond. g: its gradient there, along a, p and x.
   */
  dist(a, p, x, side, g, limit = Infinity) {
    const xs = x * side, d4 = p - this.back, d5 = xs - this.lateral, r = this.round, h = a - this.height;
    if (d4 >= limit || d5 >= limit) return Infinity;
    const half = this.half[side > 0 ? 0 : 1], e = half * this.shape(p), de = half * this.bends, c = 1 / Math.sqrt(1 + de * de);
    const u = (xs - e) * c - r; // from the middle of the rounding, outward
    if (-u - r >= limit) return Infinity;
    // on the upper slope, the lower one, or round the edge
    const top = (h - this.above * u) * this._up, bot = (-h - this.below * u) * this._down;
    let d, gu, ga;
    if (u + this.above * h < 0 && u - this.below * h < 0) {
      const l = Math.sqrt(u * u + h * h);
      d = l - r; if (l > 1e-9) { gu = u / l; ga = h / l; } else { gu = -1; ga = 0; }
    } else if (top >= bot) { d = top - r; gu = -this.above * this._up; ga = this._up; }
    else { d = bot - r; gu = -this.below * this._down; ga = -this._down; }
    if (d4 > d && d4 >= d5) { g[0] = 0; g[1] = 1; g[2] = 0; return d4 < limit ? d4 : Infinity; }
    if (d5 > d) { g[0] = 0; g[1] = 0; g[2] = side; return d5 < limit ? d5 : Infinity; }
    if (d >= limit) return Infinity;
    g[0] = ga; g[1] = -gu * c * de; g[2] = gu * c * side;
    return d;
  }

  /** The drawn cross-section, from the top of the root round the edge to the bottom: [u, height, normal u, normal a]. */
  section(wide) {
    const r = this.round, out = [], n = 5, m = 14;
    for (let k = 0; k < n; k++) { const t = 1 - k / n, u = r + (wide - r) * t * t; out.push([u - r * this.above * this._up, r * this._up + this.above * (u - r), -this.above * this._up, this._up]); }
    // the arc from square to the upper slope to square to the lower one, the short way round the edge
    const a0 = Math.atan2(this._up, -this.above * this._up), a1 = 2 * Math.PI + Math.atan2(-this._down, -this.below * this._down);
    for (let k = 0; k <= m; k++) { const t = a0 + ((a1 - a0) * k) / m, cu = Math.cos(t), ca = Math.sin(t); out.push([r + r * cu, r * ca, cu, ca]); }
    for (let k = 1; k <= n; k++) { const t = k / n, u = r + (wide - r) * t * t; out.push([u - r * this.below * this._down, -r * this._down - this.below * (u - r), -this.below * this._down, -this._down]); }
    return out;
  }
}

/** The kinds, in the order the shader numbers them (1, 2). */
export const FOLD_KINDS = ['cords', 'falseCords'];
/** What aTis says of a point on them (mesh.js: 0 the tree, 1 the upper airway, 3 the epiglottis). */
export const FOLD_TISSUE = 5;
/** They run into the side wall without a crease: within this far of where they meet (mm), each is lit as if it leaned over to the other. */
export const FILLET = 3;

/**
 * Both pairs as they are drawn, in the arrays mesh.js makes. aAround says where a point lies on its fold: p, how far
 * out from the free edge, how far above it, and which fold: 1 the cord, 2 the false cord, less than 0 on the right.
 * normal is the way it faces across the fold (outward from the edge, and up); position only where it is at rest.
 * aWall: the way the side wall faces straight out from there, and how far off it is (less than 0: the point is in it, until the
 * fold comes in). (upper.bare must be true.)
 */
export function foldMesh(upper, wide = 10, step = 0.4) {
  const v = { position: [], normal: [], aAround: [], aWall: [] }, index = [], g = [0, 0, 0];
  const wallAt = (a, p, side) => { // out from the midline to the side wall
    let x = 0;
    for (let k = 0; k < 40; k++) { const d = upper.phi(upper.W(a, p, side * x), g); if (d > -0.02) return k > 0 ? x : null; x -= 0.9 * d; }
    return x;
  };
  FOLD_KINDS.forEach((name, kind) => {
    const F = upper.folds[name], S = F.section(wide), from = F.front - 1.5, rows = Math.ceil((F.back + 0.5 - from) / step);
    for (const side of [1, -1]) {
      const base = v.position.length / 3;
      for (let i = 0; i <= rows; i++) {
        const p = from + ((F.back + 0.5 - from) * i) / rows, e = F.half[side > 0 ? 0 : 1] * F.shape(p);
        for (const [u, h, nu, na] of S) {
          const past = Math.min(1, 2 * Math.max(0, e + u - F.lateral)); // past its limit the root folds in, deep in the wall
          const at = upper.W(F.height + h * (1 - past), p, side * Math.min(e + u, F.lateral)), wall = wallAt(F.height + h, p, side);
          let off = wall === null ? -upper.phi(at, g) : 0; // (no lumen at this height: the nearest wall)
          if (wall !== null) off = (wall - e - u) * Math.max(0.3, Math.abs(dot(g, upper.L)));
          v.position.push(...at); v.normal.push(nu, na, 0); v.aAround.push(p, u, h, side * (kind + 1)); v.aWall.push(-g[0], -g[1], -g[2], off);
          if (i === 0) continue;
          const b = v.position.length / 3 - 1, j = (b - base) % S.length;
          if (j === 0) continue;
          const a = b - 1, c = a - S.length, d = b - S.length;
          if (side > 0) index.push(c, a, b, c, b, d); else index.push(c, b, a, c, d, b);
        }
      }
    }
  });
  return { ...v, index, n: v.position.length / 3 };
}

/** The wall near them, in the arrays of the same mesh without them (position, normal, aTis): leaned over as FILLET says. */
export function leanToFolds(upper, m) {
  const g = [0, 0, 0], w = [0, 0, 0], N = m.normal;
  for (let i = 0; i < m.aTis.length; i++) {
    if (m.aTis[i] < 0.99) continue;
    const [a, p, x] = upper.local([m.position[3 * i], m.position[3 * i + 1], m.position[3 * i + 2]]);
    if (a < -8 || a > 16 || p > 16) continue;
    for (const name of FOLD_KINDS) {
      const d = upper.folds[name].dist(a, p, x, x < 0 ? -1 : 1, g, FILLET), k = fillet(Math.abs(d));
      if (!(k > 0)) continue;
      upper.world(g, w);
      for (let j = 0; j < 3; j++) w[j] = N[3 * i + j] + k * w[j];
      const l = Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) || 1;
      for (let j = 0; j < 3; j++) N[3 * i + j] = w[j] / l;
    }
  }
}
const fillet = (d) => (d < FILLET ? (1 - d / FILLET) * (1 - d / FILLET) : 0);

/** The same rule for the wall's vertex shader: `half` and the shape above, for a point given as in foldMesh. */
export const FOLD_GLSL = /* glsl */ `
uniform vec4 uCordHalf;   // where the free edges stand (mm from the midline): the cords left and right, the false cords left and right
uniform vec4 uCordAt[2]; // each pair's front corner (p), mm from there to the vocal process, height (a), and how far out it reaches
uniform vec2 uCordRest;  // where each pair stood when the airway was built
uniform vec3 uFalseTop;  // the false cords: the radius of their edge, how fast they thicken above it, and where they end (p)
uniform vec3 uGlottis, uLarynxUp, uLarynxBack;
float edgeAt(float p, vec4 F, float stands, out float bends) { // where an edge runs at p, as a share of how far it stands from the midline
  float t = (p - F.x) / F.y, s = 1.0 + ${BEND} - t;
  bends = stands * (t <= 1.0 - ${BEND} ? 1.0 : t >= 1.0 + ${BEND} ? 0.0 : s / ${(2 * BEND).toFixed(2)}) / F.y;
  return t <= 1.0 - ${BEND} ? t : t >= 1.0 + ${BEND} ? 1.0 : 1.0 - s * s / ${(4 * BEND).toFixed(2)};
}
float comesIn(float stands) { return clamp((uCordRest.y - stands) / 5.0, 0.0, 1.0); } // a false cord, squeezed towards the midline
void placeFold(vec4 on, vec2 facing, inout vec4 wall, out vec3 at, out vec3 normal) {
  bool upper = abs(on.w) > 1.5;
  vec4 F = upper ? uCordAt[1] : uCordAt[0];
  vec2 halves = upper ? uCordHalf.zw : uCordHalf.xy;
  float side = on.w > 0.0 ? 1.0 : -1.0, stands = on.w > 0.0 ? halves.x : halves.y, bends;
  float share = edgeAt(on.x, F, stands, bends), c = inversesqrt(1.0 + bends * bends);
  if (upper && on.z > 0.0) facing = normalize(facing + comesIn(stands) * smoothstep(1.0, 7.0, on.y) * vec2(0.9, 0.2)); // squeezed, it bulges (as it is lit)
  vec3 left = cross(uLarynxBack, uLarynxUp);
  float out_ = stands * share + on.y / c;
  at = uGlottis + uLarynxUp * (F.z + on.z * (1.0 - min(1.0, 2.0 * max(0.0, out_ - F.w)))) + uLarynxBack * on.x + left * side * min(out_, F.w);
  wall.w += max(0.0, ((upper ? uCordRest.y : uCordRest.x) - stands) * share); // as it leaves the wall
  float lean = clamp(1.0 - wall.w / ${FILLET.toFixed(1)}, 0.0, 1.0);
  normal = normalize(normalize(facing.x * c * (left * side - uLarynxBack * bends) + facing.y * uLarynxUp) + lean * lean * wall.xyz);
}
// The side wall above a false cord that has come in leans over to it, as the wall beside one at rest was built to (leanToFolds)
void leanIn(vec3 at, inout vec3 normal) {
  vec3 q = at - uGlottis, left = cross(uLarynxBack, uLarynxUp);
  float x = dot(q, left), p = dot(q, uLarynxBack), h = dot(q, uLarynxUp) - uCordAt[1].z, side = x < 0.0 ? -1.0 : 1.0, stands = x < 0.0 ? uCordHalf.w : uCordHalf.z, bends;
  if (comesIn(stands) < 0.01 || h < 0.0 || h > 16.0 || p > uFalseTop.z) return;
  float share = edgeAt(p, uCordAt[1], stands, bends), c = inversesqrt(1.0 + bends * bends), up = inversesqrt(1.0 + uFalseTop.y * uFalseTop.y);
  float u = (abs(x) - stands * share) * c - uFalseTop.x, off = abs((h - uFalseTop.y * u) * up - uFalseTop.x), lean = clamp(1.0 - off / ${FILLET.toFixed(1)}, 0.0, 1.0);
  normal = normalize(normal + lean * lean * min(1.0, 3.0 * comesIn(stands)) * up * (uLarynxUp - uFalseTop.y * c * (left * side - uLarynxBack * bends)));
}`;
