// Thick mucus lying in the airways (fluid.js: gel), drawn in the same scene as the wall (23/12/2026). In each airway that
// holds some it is one lumpy surface over the lower wall, as high along the airway as the mucus stands there: a low mound
// in the trachea, a heap with a gap above it, or a plug where it reaches the roof. The wall hides its edges, and where it
// is thin the wall shows through. The threads and flecks that stick to the wall round it are the wall's own
// (airway-material.js). Suction draws the surface toward the channel's mouth, and the fibres in it run in to there.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE, NOISE, SQUEEZE } from './airway-material.js';
import { HEAVE } from '../anatomy/heave.js';
import { CLOUD } from './cloud.js';
import { upload } from './buffers.js';
import { NONE } from '../scope/fluid.js';
import { wallGives } from '../anatomy/squeeze.js';
import { clamp, smoothstep } from '../math.js';

const ACROSS = 21;    // points across it
const STEP = 0.55;    // mm between the lines across
const VERTS = 30000;
const PAST = 1.7;     // mm: it thins out this far beyond the ends of an airway
const SPARE = 0.7;    // mm: and goes this far into the wall
const AT = [0, 0, 0], GIVE = [0, 0, 0];

const vertexShader = /* glsl */ `
${FISHEYE}
${HEAVE}
${SQUEEZE}
attribute vec3 aLies; // how thick it is here (mm), how hard suction draws it, 0..1, and how much of it is clot, 0..1
varying vec3 vRest;   // the place seen, as it lies between coughs
varying vec3 vWorld;  // and where it is now: it goes with the wall under it
varying vec3 vNormal;
varying vec3 vLies;
void main() {
  vRest = position; vWorld = uSqueeze.x + uSqueeze.y > 0.0 ? squeezed(position) : position; vNormal = normal; vLies = aLies;
  gl_Position = fisheye((viewMatrix * vec4(heaved(vWorld), 1.0)).xyz);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform vec3 uBeam;
uniform float uGain;
uniform float uD0;
uniform float uTime;
uniform float uUnder;
uniform vec3 uPort;   // the channel's mouth
uniform sampler3D uNoise;
varying vec3 vRest;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLies;
${NOISE}
${CLOUD}
/** Relief whose slope is g (mm per mm), no steeper than 0.9. */
vec3 lean(vec3 n, vec3 g) {
  g -= n * dot(g, n);
  return normalize(n - g * min(1.0, 0.9 / max(length(g), 1e-6)));
}
void main() {
  float mmPerPx = length(fwidth(vWorld));
  vec3 l = uLight - vWorld;
  float d2 = dot(l, l), d = sqrt(d2);
  l /= max(d, 1e-3);
  vec4 s0 = vslope(vRest * 0.8 + 5.0), s1 = vslope(vRest * 1.9 + 31.0), s2 = vslope(vRest * 4.1 + 17.0);
  float n0 = s0.w, n1 = s1.w, n2 = s2.w;
  // thin at its ragged edge, where the wall shows through
  float deep = max(0.0, vLies.x + 0.5 * (n0 - 0.5) + 0.3 * (n1 - 0.5) + 0.1 * (n2 - 0.5) - 0.12);
  float gore = smoothstep(0.25, 0.75, vLies.z + 0.35 * (n0 - 0.5)); // clot, in lumps of its own where there is mucus too
  float body = 1.0 - exp(-deep * (0.9 + 1.5 * deep) * (1.0 + gore));
#if EDGE > 0
  if (body < 0.01 || body > 0.85) discard;
#else
  if (body <= 0.85) discard;
#endif
  vec3 c = mix(vec3(0.375, 0.315, 0.22), vec3(0.385, 0.285, 0.12), smoothstep(0.35, 0.70, tint(vRest * 0.21 + 9.0).r));
  c *= 0.78 + 0.30 * n1 + 0.14 * n2;
  // clot: a dark red jelly, brighter where it is thin, nearly black in its depth
  if (gore > 0.0) c = mix(c, mix(vec3(0.27, 0.011, 0.010), mix(vec3(0.135, 0.007, 0.007), vec3(0.060, 0.004, 0.005), smoothstep(0.30, 0.75, 0.6 * n0 + 0.4 * n1)), smoothstep(0.15, 1.3, deep)), gore);
  float close = 1.0 - smoothstep(1.4, 3.6, d); // too near the lens to focus
#if DETAIL > 0
  float fine = (1.0 - smoothstep(0.06, 0.28, mmPerPx)) * (1.0 - close);
  float even = 1.0 - 0.72 * gore; // clot is smooth and glossy, in larger lumps
  vec3 rise = 0.30 * 0.8 * s0.xyz + 0.20 * 1.9 * even * s1.xyz + 0.07 * 4.1 * fine * even * even * s2.xyz; // the slope of its lumps
  // fibres: drawn out one way, and toward the channel when it pulls
  vec3 u = vRest + 0.9 * vec3(n0, n1, n0), to = vWorld - uPort;
  const vec3 A = vec3(2.47, 1.69, -2.08), B = vec3(0.455, -0.585, 0.26);
  vec4 fib = vslope(vec3(dot(u, A), dot(u, B), 9.1));
  fib.xyz = A * fib.x + B * fib.y;
  if (vLies.y > 0.02) {
    float far = max(length(to), 0.3);
    vec3 out1 = to / far;
    vec4 drawn = vslope(out1 * 9.0 + vec3(0.0, 0.0, 0.25 * far + 2.0 * uTime));
    drawn.xyz = (drawn.xyz - out1 * dot(drawn.xyz, out1)) * 9.0 / far;
    fib = mix(fib, drawn, smoothstep(0.02, 0.35, vLies.y));
  }
  c *= 1.0 + 0.40 * fine * (1.0 - 0.6 * gore) * (fib.w - 0.5);
  rise += 0.10 * fine * even * fib.xyz;
#endif
#if DETAIL > 1
  // pinhole bubbles: a dark rim round a bright middle
  vec3 p = vRest / 0.7, cell = floor(p);
  vec3 o = vec3(hash13(cell + 1.9), hash13(cell + 3.3), hash13(cell + 6.1));
  float size = 0.10 + 0.16 * o.x, r = length(p - cell - 0.25 - 0.5 * o) / size, here = step(0.60 - 0.3 * vLies.y, hash13(cell + 8.7)) * fine * body * (1.0 - gore);
  c *= 1.0 - 0.28 * here * smoothstep(0.45, 0.85, r) * (1.0 - smoothstep(0.85, 1.25, r));
  c += 0.10 * here * (1.0 - smoothstep(0.1, 0.6, r));
#endif
  c = mix(c, mix(vec3(0.37, 0.305, 0.205), vec3(0.075, 0.005, 0.005), gore), 0.8 * close);
  c *= mix(vec3(1.0), vec3(1.0, 0.86, 0.78), uUnder);
  vec3 n = normalize(vNormal);
  if (dot(n, l) < -0.2) n = -n; // seen from inside
#if DETAIL > 0
  float graze = mix(0.4, 1.0, smoothstep(0.05, 0.65, abs(dot(n, l)))); // seen along it, light going through its lumps leaves little shadow
  n = lean(n, rise * graze * (1.0 - close) * (1.0 - smoothstep(0.10, 0.40, mmPerPx)));
#endif
  // light goes some way into it, so its shadows are soft
  float ndl = dot(n, l), diff = max((ndl + 0.55) / 1.55, 0.0), cl = max(ndl, 0.0);
#if DETAIL > 1
  cl = max(dot(lean(n, 0.07 * 1.9 * s1.xyz + 0.05 * 4.1 * even * even * s2.xyz), l), 0.0); // the wet film on it
#endif
  float spec = (pow(cl, 260.0) * (0.9 + 0.9 * gore) + pow(cl, 30.0) * 0.12 * (1.0 - 0.5 * gore)) * (1.0 - close) * (1.0 - uUnder);
#if DETAIL == 0
  spec *= 0.35; // (smooth here, it would shine in one broad patch)
#endif
  float fall = uGain * mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam))) / (d2 + uD0 * uD0);
  vec3 lit = (c * diff + vec3(1.0, 0.95, 0.9) * spec) * fall;
  lit = clouded(lit, 1.0, vWorld, d, l);
  gl_FragColor = vec4(clamp(lit, 0.0, 1e4) * body, body);
}`;

/** Slow lumps, about -1 to 1. */
const lumps = (x, y, z) => 0.5 * (Math.sin(1.15 * x + 0.7 * z + 1.3) * Math.sin(0.95 * z - 0.8 * y + 0.4) + Math.sin(2.1 * y + 1.7 * x - 0.9) * Math.sin(1.9 * z - 1.2 * x + 2.2));

export class Mucus {
  /** wall: the airway material, whose light and noise it shares */
  constructor(wall) {
    const u = wall.uniforms, uPort = { value: new THREE.Vector3() };
    // twice: first where it is solid, which hides what lies behind it, then its thin edges, which do not
    const make = (edge) => new THREE.ShaderMaterial({
      vertexShader, fragmentShader, defines: { DETAIL: 2, EDGE: edge },
      uniforms: { uHalf: u.uHalf, uHeave: u.uHeave, uHeaved: u.uHeaved, uLight: u.uLight, uBeam: u.uBeam, uGain: u.uGain, uD0: u.uD0, uNoise: u.uNoise, uTime: u.uTime, uUnder: u.uUnder, uCloud: u.uCloud, uStain: u.uStain, uSqueeze: u.uSqueeze, uPort },
      transparent: true, depthTest: true, depthWrite: !edge, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.materials = [make(0), make(1)]; this.port = uPort.value;
    const g = (this.geometry = new THREE.BufferGeometry()), dyn = (n) => { const a = new THREE.BufferAttribute(new Float32Array(VERTS * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', dyn(3)); g.setAttribute('normal', dyn(3)); g.setAttribute('aLies', dyn(3)); g.setAttribute('aPress', dyn(3)); g.setAttribute('aSpent', dyn(3));
    const ix = new THREE.BufferAttribute(new Uint16Array(VERTS * 6), 1); ix.setUsage(THREE.DynamicDrawUsage); g.setIndex(ix);
    this.mesh = new THREE.Group(); this.mesh.visible = false;
    this.materials.forEach((m, k) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = 0.5 + 0.1 * k; this.mesh.add(x); }); // after the wall, before the fluid
    this._was = null; this._sdf = null;
  }

  /** gel: mm3 in each slice as drawn, joints: where each airway begins (both water-surface.js); care: the suction, if any; clot: how much of it is clot, 0..1 in each slice. */
  update(fluid, gel, joints, care = null, clot = null) {
    const { first, count } = fluid.grid, tug = care && care.port ? care.tug : 0;
    let any = 0, moved = 0;
    if (!this._was || this._was.length !== gel.length) { this._was = new Float64Array(gel.length); moved = 9; }
    for (let i = 0; i < gel.length; i++) { any += gel[i]; moved = Math.max(moved, Math.abs(gel[i] - this._was[i])); }
    if (any < 0.5) { this.mesh.visible = false; this._was = null; return; }
    if (moved < 0.02 && tug === 0 && !this._tugged && this.mesh.visible) return;
    this._was.set(gel); this._tugged = tug > 0;
    this._port = tug > 0 ? care.port : null; this._tug = tug;
    if (tug > 0) this.port.set(...care.port);
    this.nv = 0; this.ni = 0; this._clot = clot;
    if (this._sdf !== fluid.sdf) { this._sdf = fluid.sdf; this._gives = wallGives(fluid.sdf); }
    for (let b = 0; b < first.length; b++) {
      let on = false;
      for (let i = first[b]; i < first[b] + count[b]; i++) if (gel[i] > 0.5) on = true;
      if (on) this._branch(fluid, gel, b, joints[b]);
    }
    const g = this.geometry;
    this.mesh.visible = this.ni > 0;
    upload(g, this.nv, this.ni);
  }

  _branch(F, gel, b, J) {
    const { cells, first, count, links } = F.grid, i0 = first[b], n = count[b], h = cells[i0].h, L = n * h, { a, side, low } = cells[i0];
    // how high it stands: at the middle of each slice, and just beyond both ends, where it goes on into the next airway or
    // thins out. (Where the airway leaves the one before it, no further back than its own mouth.)
    const next = (i, way) => { let y = NONE; for (const l of cells[i].links) { const j = links[l].a === i ? links[l].b : links[l].a; if (cells[j].branch !== b && (links[l].a === i) === way) y = Math.max(y, F.gelRise(j, gel[j])); } return y; };
    const at = [[-PAST, Math.min(next(i0, false), F.gelRise(i0, gel[i0]))]];
    for (let k = 0; k < n; k++) { const i = i0 + k, y = F.gelRise(i, gel[i]); at.push([(k + 0.5) * h, y + 0.6 * smoothstep(1.7 * cells[i].r, 1.95 * cells[i].r, y)]); }
    at.push([L + PAST, Math.min(next(i0 + n - 1, true), F.gelRise(i0 + n - 1, gel[i0 + n - 1]))]);
    const lip = J.before < 0 ? -9 : Math.min(J.mouth, L - 2.5), rows = Math.ceil((L + 2 * PAST) / STEP), port = this._port, tug = this._tug;
    const A = this.geometry.attributes, P = A.position.array, T = A.aLies.array, I = this.geometry.index.array, tree = b < F.sdf.airway.branches.length;
    let was = -1, q = 0, from = this.nv;
    for (let m = 0; m <= rows; m++) {
      const s = -PAST + ((L + 2 * PAST) * m) / rows;
      while (q < at.length - 2 && s > at[q + 1][0]) q++;
      const [s0, y0] = at[q], [s1, y1] = at[q + 1], y = NONE + (y0 + (y1 - y0) * smoothstep(0.2, 0.8, (s - s0) / (s1 - s0)) - NONE) * smoothstep(lip - 1.2, lip + 1.6, s);
      if (y <= NONE + 0.02) { if (was >= 0) this._normals(from, low); was = -1; from = this.nv; continue; }
      if (this.nv + ACROSS > VERTS) break;
      const x = clamp(s / h - 0.5, 0, n - 1), i = i0 + Math.floor(x), j = Math.min(i + 1, i0 + n - 1), t = x - Math.floor(x), c = cells[i], d = cells[j];
      const r = c.r + (d.r - c.r) * t, wc = Math.min(c.deep, c.r), wall = wc + (Math.min(d.deep, d.r) - wc) * t, C = c.c;
      const along = s - (c.k + 0.5) * h, off = wall - y, half = Math.sqrt(Math.max(0.1 * r * r, r * r - off * off)) + SPARE;
      const some = Math.min(1, (y - NONE) / 1.4) * (1 - smoothstep(1.8 * r, 2 * r, y)), dome = 0.09 * r * some, rough = 0.32 * Math.min(1, r / 3) * some;
      const row = this.nv, gore = !this._clot ? 0 : gel[i] > 0 && gel[j] > 0 ? this._clot[i] + (this._clot[j] - this._clot[i]) * t : this._clot[gel[i] > 0 ? i : j];
      for (let e = 0; e < ACROSS; e++) {
        const w = (2 * e) / (ACROSS - 1) - 1, X = w * half, o = this.nv * 3;
        let px = C[0] + a[0] * along + side[0] * X + low[0] * off, py = C[1] + a[1] * along + side[1] * X + low[1] * off, pz = C[2] + a[2] * along + side[2] * X + low[2] * off, pull = 0;
        const up = dome * (1 - w * w) + rough * lumps(px, py, pz);
        px -= low[0] * up; py -= low[1] * up; pz -= low[2] * up;
        if (port) {
          const tx = port[0] - px, ty = port[1] - py, tz = port[2] - pz;
          pull = tug * Math.exp(-(tx * tx + ty * ty + tz * tz) / 16);
          px += 0.25 * pull * tx; py += 0.25 * pull * ty; pz += 0.25 * pull * tz;
        }
        P[o] = px; P[o + 1] = py; P[o + 2] = pz;
        const under = Math.sqrt(Math.max(0, r * r - X * X)) + wall - r; // the wall under it, this far from the axis: in a cough it goes with that
        T[o] = Math.max(0, under - off + up); T[o + 1] = pull; T[o + 2] = gore;
        this._rides(tree ? b : -1, C, a, side, low, along, X, under, o);
        this.nv++;
      }
      if (was >= 0) for (let e = 0; e < ACROSS - 1; e++) { I[this.ni++] = was + e; I[this.ni++] = row + e; I[this.ni++] = was + e + 1; I[this.ni++] = was + e + 1; I[this.ni++] = row + e; I[this.ni++] = row + e + 1; }
      was = row;
    }
    if (was >= 0) this._normals(from, low);
  }

  /** How point o moves in a cough: as the wall of airway b does under it (squeeze.js), along, X and under mm from C. b: -1 in the throat, which stays. */
  _rides(b, C, a, side, low, along, X, under, o) {
    const { aPress, aSpent } = this.geometry.attributes, g = GIVE, l = Math.hypot(X, under) || 1;
    if (b < 0) g[0] = g[1] = g[2] = 0;
    else { for (let k = 0; k < 3; k++) AT[k] = C[k] + a[k] * along + side[k] * X + low[k] * under; this._gives(b, AT, g); }
    for (let k = 0; k < 3; k++) { const n = -(side[k] * X + low[k] * under) / l; aPress.array[o + k] = g[0] * n - (k === 1 ? g[2] : 0); aSpent.array[o + k] = g[1] * n; }
  }

  /** Normals, from the points on either side along and across; low: which way is into it. */
  _normals(from, low) {
    const A = this.geometry.attributes, P = A.position.array, N = A.normal.array, rows = (this.nv - from) / ACROSS;
    for (let r = 0; r < rows; r++) {
      const r0 = (from + Math.max(0, r - 1) * ACROSS) * 3, r1 = (from + Math.min(rows - 1, r + 1) * ACROSS) * 3, here = (from + r * ACROSS) * 3;
      for (let e = 0; e < ACROSS; e++) {
        const o = here + e * 3, u = r0 + e * 3, v = r1 + e * 3, w = here + Math.max(0, e - 1) * 3, z = here + Math.min(ACROSS - 1, e + 1) * 3;
        const ax = P[v] - P[u], ay = P[v + 1] - P[u + 1], az = P[v + 2] - P[u + 2], bx = P[z] - P[w], by = P[z + 1] - P[w + 1], bz = P[z + 2] - P[w + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz);
        if (l < 1e-6) { nx = -low[0]; ny = -low[1]; nz = -low[2]; l = 1; }
        if (nx * low[0] + ny * low[1] + nz * low[2] > 0) l = -l;
        N[o] = nx / l; N[o + 1] = ny / l; N[o + 2] = nz / l;
      }
    }
  }
}
