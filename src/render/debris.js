// Debris in fluid that holds mucus (23/12/2026): pale specks, and larger see-through fluff, that float in it and are
// plainest with the lens under the surface. In still fluid they hang, turn over and drift. A flush or suction whirls them round
// the airway, and they go on for a few seconds until the fluid has calmed down; the jet drives those ahead of it away,
// and suction draws them in to the channel's mouth. Clear saline has none; the more mucus the fluid has taken up, the
// more there are, up to a point: after that they are lost in the cloud (cloud.js).
//
// For the look of it only: they have random numbers of their own and change nothing in the run. They move with the
// run's own time, so they stand still while it is paused.
//
// Each lives in one airway at a time: a place in space, kept inside that airway's bore and under the fluid's surface,
// and handed to the next airway as it passes the end. Drawn as small discs turned to the lens, drawn out along the way
// they move as a camera's shutter shows them, soft where the lens cannot focus. The wall hides what lies behind it.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE } from './airway-material.js';
import { CLOUD } from './cloud.js';
import { clamp, smoothstep } from '../math.js';

const MOST = [[80, 14], [140, 26], [220, 40]]; // specks and fluff at each level of detail
const PER_ML = [600, 50];  // of each, in every mL of fluid with some mucus in it
const SEEN = 48;           // mm: none further from the lens
const CLOSE = 15;          // mm: near enough to be seen well
const BEHIND = 6;          // mm behind it
const ROOM = 330;          // drawn at once at the most, with those that are on their way out
const COMES_S = 0.35;      // they come and go over this long
const RINSES_S = 7;        // s: what a flush has stirred up is about this long in clearing, though the fluid itself is thinned at once
const CALMS_S = 1.8;       // s, in which most of the whirling dies down
const SHUTTER = 0.012;     // s, for how far a moving one is drawn out
const TURNS = 12;          // radians a second round the airway, in fluid that has just been stirred
const ROLLS = 42;          // mm/s, on down the middle of it and back along the wall
const SHAKES = 20;         // mm/s
const JET = 150, DRAWN = 170; // mm/s, by the flush and by suction, close to the channel's mouth

const vertexShader = /* glsl */ `
${FISHEYE}
attribute vec4 aDisc; // place on the disc, turned with it, -1 to 1 each way; how far off it is (mm); how plain
attribute vec4 aKind; // a number of its own; 1 for fluff; how soft its edge is, 0..1; how it is turned over
varying vec4 vDisc;
varying vec4 vKind;
varying vec3 vWorld;
void main() {
  vDisc = aDisc; vKind = aKind; vWorld = position;
  gl_Position = fisheye((viewMatrix * vec4(position, 1.0)).xyz);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform vec3 uBeam;
uniform float uGain;
uniform float uD0;
uniform float uTime;
uniform sampler3D uNoise;
varying vec4 vDisc;
varying vec4 vKind;
varying vec3 vWorld;
${CLOUD}
float cloud1(vec3 p) { vec3 i = floor(p), f = p - i; return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0, 0.0).r; }
void main() {
  vec2 q = vDisc.xy;
  float r = length(q), d = vDisc.z;
  if (r > 1.0) discard;
  float a;
  vec3 c;
  if (vKind.y > 0.5) { // fluff: a wisp cut out of slow noise, no two alike, that changes as it turns over
    vec3 p = vec3(q * 1.3, vKind.w) + vKind.x * vec3(61.0, 37.0, 23.0);
    float bent = cloud1(p * 0.9 + 21.0), n = 0.6 * cloud1(p + 1.6 * bent) + 0.4 * cloud1(vec3(p.x * 1.3, p.y * 3.4, p.z) + 3.0 * bent);
    a = smoothstep(0.30, 0.85, n + 0.10 - 0.25 * r * r) * (1.0 - smoothstep(0.35, 1.0, r));
    a *= 0.60;
    a *= 0.35 + 0.65 * smoothstep(1.5, 9.0, d); // spread thin when it is too near to focus
    c = vec3(0.51, 0.43, 0.34) * (0.7 + 0.6 * n);
  } else { // a speck, seldom quite round
    float w = atan(q.y, q.x + 1e-5), edge = 0.80 + 0.13 * sin(2.0 * w + 40.0 * vKind.x) + 0.07 * sin(3.0 * w + 90.0 * vKind.x);
    a = 1.0 - smoothstep(edge * (0.55 - 0.5 * vKind.z), edge, r);
    c = mix(vec3(0.90, 0.80, 0.62), vec3(0.72, 0.52, 0.36), step(0.80, vKind.x));
  }
  a *= vDisc.w;
  vec3 toL = uLight - vWorld, l = normalize(toL);
  float fall = uGain * mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam))) / (d * d + uD0 * uD0);
  c *= min(fall, 6.0) * a;
  if (uCloud.x > 0.0) { vec4 v = cloudy(vWorld, d, l); c = c * v.a + v.rgb * a; }
  gl_FragColor = clamp(vec4(c, a), 0.0, 1e4);
}`;

/** How full of debris fluid with this share of mucus is, 0..1: a little mucus makes a lot of it. */
const laden = (share) => (share > 3e-4 ? share / (share + 0.004) : 0);

/** A generator of numbers 0..1 (mulberry32). */
function numbers(s) {
  return () => { let t = (s = (s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Debris {
  /** wall: the airway material, whose light and noise it shares; none for a test, which only moves them. */
  constructor(wall = null) {
    this.list = []; // { b, p, v, r, fluff, own, ph, turn, spin, age, life, a }
    this.most = MOST[2];
    this.near = 0; // how full of it the fluid round the lens is, 0..1
    this._of = null;
    const most = ROOM, g = (this.geometry = new THREE.BufferGeometry());
    for (const [k, n] of [['position', 3], ['aDisc', 4], ['aKind', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(most * 4 * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const ix = new Uint16Array(most * 6);
    for (let i = 0; i < most; i++) ix.set([0, 1, 2, 2, 1, 3].map((k) => 4 * i + k), 6 * i);
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    if (!wall) return;
    const u = wall.uniforms;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { uHalf: u.uHalf, uLight: u.uLight, uBeam: u.uBeam, uGain: u.uGain, uD0: u.uD0, uTime: u.uTime, uNoise: u.uNoise, uCloud: u.uCloud },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }

  /** detail: 0..2 (graphics.js) */
  setDetail(detail) { this.most = MOST[clamp(detail, 0, 2)]; }

  /** Move them on by dt (s of the run) and draw them. care: the run's LensCare; pose: { pos, fwd, right, up } of the lens; px: mm per point of the picture, 1 mm off. */
  update(care, dt, pose, px = 0.002) {
    this.step(care, dt, pose);
    if (this.mesh) this._draw(care, pose, px);
  }

  step(care, dt, pose) {
    const F = care.fluid;
    if (this._of !== F) { this._of = F; this.list.length = 0; this.rand = numbers(0x3c6ef372); this.full = new Float32Array(F.v.length); this.whirl = new Float32Array(F.v.length); }
    if (!F.wet) { this.list.length = 0; this.near = 0; return; }
    const { full, whirl } = this, calm = Math.exp(-dt / CALMS_S), come = 1 - Math.exp(-dt / 0.2), go = 1 - Math.exp(-dt / RINSES_S);
    for (let i = 0; i < full.length; i++) {
      const to = F.v[i] < 1 ? 0 : laden(F.mix[i * 3 + 1] / F.v[i]);
      if (to !== full[i]) full[i] += (to - full[i]) * (to > full[i] ? come : go);
      if (full[i] < 0.002) full[i] = 0;
      whirl[i] = Math.max(whirl[i] * calm, F.stir[i]);
      if (whirl[i] < 0.01) whirl[i] = 0;
    }
    this.near = care.slice >= 0 ? full[care.slice] : 0;
    this._fill(care, pose);
    for (let left = dt; left > 1e-6; left -= 0.02) this._move(care, Math.min(left, 0.02), pose);
  }

  /** How many belong within sight of the lens, close by and further off, and so how many are missing or too many. */
  _fill(care, { pos, fwd }) {
    const F = care.fluid, at = [[], []], all = [0, 0], have = [[0, 0], [0, 0]], R = this.rand;
    const band = (x) => { const d = [x[0] - pos[0], x[1] - pos[1], x[2] - pos[2]], mm = Math.hypot(...d); this._mm = mm; return mm > SEEN || dot(d, fwd) < -BEHIND ? -1 : mm < CLOSE ? 0 : 1; };
    for (const c of F.grid.cells) {
      if (F.v[c.i] < 4 || this.full[c.i] === 0) continue;
      const g = band(c.c);
      if (g < 0) continue;
      all[g] += ((F.v[c.i] / 1000) * this.full[c.i] * Math.exp(-2 * care.cloud * this._mm)) / (1 + this._mm ** 2 / 90); // most where the lens can see them
      at[g].push([all[g], c.i]);
    }
    for (const q of this.list) if ((q.at = q.life > COMES_S ? band(q.p) : -1) >= 0) have[q.at][q.fluff]++;
    const few = [0, 1].map((k) => Math.min(1, this.most[k] / Math.max(1, PER_ML[k] * (all[0] + all[1]))));
    for (let g = 0; g < 2; g++) for (let k = 0; k < 2; k++) {
      let more = Math.floor(PER_ML[k] * all[g] * few[k] + R()) - have[g][k];
      for (; more > 0 && at[g].length && this.list.length < ROOM; more--) { const x = R() * all[g]; this._make(F, (at[g].find((e) => e[0] >= x) || at[g][at[g].length - 1])[1], k); }
      if (more < -2) for (const q of this.list) if (q.at === g && q.fluff === k) { q.life = COMES_S * (0.5 + 0.5 * R()); q.at = -1; if (++more >= 0) break; }
    }
  }

  _make(F, i, fluff) {
    const c = F.grid.cells[i], R = this.rand, u = R(), size = fluff ? Math.min(0.5 + 1.4 * u * u, 0.5 * c.r) : (0.035 + 0.12 * u * u * u) * (1 + 0.6 * smoothstep(0.04, 0.3, F.mucus(i)));
    const w = 6.283 * R(), rr = Math.sqrt(R()) * (c.r - size), z = (R() - 0.5) * c.h;
    const p = [0, 1, 2].map((k) => c.c[k] + c.a[k] * z + (c.side[k] * Math.cos(w) + c.low[k] * Math.sin(w)) * rr);
    // somewhere under the surface
    const deep = F.lv[i] - F.floor[i], y = F.floor[i] + R() * deep;
    if (Math.abs(c.low[1]) > 0.3 && -p[1] > F.lv[i] - size) { const t = (-y - p[1]) / c.low[1]; for (let k = 0; k < 3; k++) p[k] += c.low[k] * t; }
    this.list.push({ b: c.branch, p, v: [0, 0, 0], r: size, fluff, own: R(), ph: 6.283 * R(), turn: 6.283 * R(), spin: (R() - 0.5) * 1.6, tip: R() * 9, age: 0, life: 4 + 9 * R(), a: 0 });
  }

  _move(care, dt, { pos, fwd }) {
    const F = care.fluid, { cells, first, count, links } = F.grid, port = care.port, L = this.list, to = [0, 0, 0];
    const jet = care.pushing ? 1 : 0, pull = port ? care.churn : 0, k = 1 - Math.exp(-dt / 0.06);
    for (let n = L.length - 1; n >= 0; n--) {
      const q = L[n], { p, v } = q;
      q.age += dt; q.life -= dt;
      let i0 = first[q.b], m = count[q.b], c = cells[i0];
      const s = dot(p, c.a) - dot(c.c, c.a) + 0.5 * c.h, i = i0 + clamp(Math.floor(s / c.h), 0, m - 1);
      c = cells[i];
      const d = [p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]];
      if (q.life > COMES_S && (F.v[i] < 3 || Math.hypot(...d) > SEEN + 6 || dot(d, fwd) < -BEHIND - 4)) q.life = COMES_S;
      if (q.life <= 0) { L[n] = L[L.length - 1]; L.pop(); continue; }
      // where it is across the airway: from the middle of the fluid
      const z = s - (c.k + 0.5) * c.h, half = Math.min(c.r, 0.5 * Math.max(0.5, F.lv[i] - F.floor[i]));
      const mid = Math.abs(c.low[1]) > 0.3 ? c.low.map((x) => x * (Math.min(c.deep, c.r) - half)) : [0, 0, 0];
      const o = [0, 1, 2].map((e) => p[e] - c.c[e] - c.a[e] * z - mid[e]), rho = Math.min(1, Math.hypot(...o) / half);
      // still: it hangs, drifts and very slowly sinks, and goes with the stream
      const t = q.age, w1 = q.ph + 1.1 * t, w2 = 2.3 * q.ph - 0.9 * t;
      const W = this.whirl, near = Math.max(W[i], i > i0 ? W[i - 1] : 0, i < i0 + m - 1 ? W[i + 1] : 0), stir = Math.max(near, dot(d, d) < 200 ? pull : 0);
      const stream = clamp(0.8 * F.speed[i], -40, 40) * (1 - 0.7 * stir);
      for (let e = 0; e < 3; e++) to[e] = 0.55 * Math.sin(w1 + 2.1 * e) + 0.35 * Math.sin(w2 + 4.4 * e) + c.a[e] * stream;
      to[1] += q.fluff ? 0.06 : 0.14;
      if (stir > 0.02) { // whirled round the airway, on down the middle and back along the wall, and shaken about
        const round = cross(c.a, o), own = 0.55 + 0.9 * q.own, way = Math.sin(0.35 * s + 2.0 * q.b) > -0.55 ? 1 : -1, x1 = q.ph + 23 * t, x2 = 3.1 * q.ph + 37 * t;
        const roll = ROLLS * stir * Math.cos(Math.PI * rho) * own * Math.sin(0.55 * s + 1.7 * Math.floor(1.5 * t + q.own));
        for (let e = 0; e < 3; e++) to[e] += way * TURNS * stir * own * round[e] + c.a[e] * roll + SHAKES * stir * (0.6 * Math.sin(x1 + 2.1 * e) + 0.4 * Math.sin(x2 + 4.4 * e));
      }
      if (jet) { // driven on by the flush
        const on = dot(d, fwd), off = Math.sqrt(Math.max(0, dot(d, d) - on * on));
        if (on > -1) { const g = JET * Math.exp(-(off * off) / (4 + 0.25 * on * on)) / (1 + 0.1 * Math.max(0, on)); for (let e = 0; e < 3; e++) to[e] += g * fwd[e]; }
      }
      let taken = false;
      if (pull > 0.02) { // round and in to the channel's mouth
        const x = [port[0] - p[0], port[1] - p[1], port[2] - p[2]], mm = Math.hypot(...x);
        if (mm < 0.7 + 0.5 * q.r) taken = true;
        else if (mm < 16) {
          const g = (pull * DRAWN) / (1 + 0.22 * mm * mm) / mm, sw = cross(fwd, x);
          for (let e = 0; e < 3; e++) to[e] += g * (x[e] + 0.8 * sw[e]);
        }
      }
      if (taken) { L[n] = L[L.length - 1]; L.pop(); continue; }
      for (let e = 0; e < 3; e++) { v[e] += (to[e] - v[e]) * k; p[e] += v[e] * dt; }
      q.turn += (q.spin + 9 * q.spin * stir) * dt; q.tip += (0.12 + 2.6 * stir) * dt;
      this._hold(F, q, i0, m, k);
      q.a = Math.min(1, q.age / COMES_S) * Math.min(1, q.life / COMES_S);
    }
  }

  /** Kept in the bore and under the surface; past the end of its airway it goes on into the next. */
  _hold(F, q, i0, m, k) {
    const { cells, links } = F.grid, p = q.p;
    let c = cells[i0], s = dot(p, c.a) - dot(c.c, c.a) + 0.5 * c.h, i = i0 + clamp(Math.floor(s / c.h), 0, m - 1);
    if (s > m * c.h || s < 0) {
      const end = s < 0 ? i0 : i0 + m - 1;
      let best = -1, least = 1e9;
      for (const l of cells[end].links) {
        const K = links[l], j = K.a === end ? K.b : K.a, e = cells[j];
        if (e.branch === q.b || F.v[j] < 3) continue;
        const x = [p[0] - e.c[0], p[1] - e.c[1], p[2] - e.c[2]], along = dot(x, e.a), off = Math.hypot(...x.map((y, n) => y - along * e.a[n])) / e.r;
        if (off < least) { least = off; best = j; }
      }
      if (best >= 0) { q.b = cells[best].branch; i = best; }
      else { const back = s < 0 ? -s : m * c.h - s; for (let e = 0; e < 3; e++) p[e] += c.a[e] * back; }
      c = cells[i];
    }
    // back inside the bore
    const x = [p[0] - c.c[0], p[1] - c.c[1], p[2] - c.c[2]], z = dot(x, c.a), o = x.map((y, n) => y - z * c.a[n]), off = Math.hypot(...o), room = Math.max(0.2, 0.94 * c.r - q.r);
    if (off > room) for (let e = 0; e < 3; e++) p[e] -= (o[e] * (1 - room / off)) * Math.max(k, 0.3);
    const low = dot(o, c.low), flat = Math.min(c.deep, c.r) - 0.6 * q.r; // the trachea's flat back wall
    if (low > flat) for (let e = 0; e < 3; e++) p[e] -= c.low[e] * (low - flat);
    // under the surface
    const over = -p[1] + 0.7 * Math.min(q.r, 0.6) - F.lv[i];
    if (over > 0) p[1] += over * Math.max(k, 0.3);
  }

  _draw(care, { pos: e, fwd, right, up }, px) {
    const F = care.fluid, { cells, first, count } = F.grid, near = [], under = care.under > 0.5, milky = this.mesh.material.uniforms.uCloud.value.z;
    for (const q of this.list) {
      const v = [q.p[0] - e[0], q.p[1] - e[1], q.p[2] - e[2]], mm = Math.hypot(...v);
      if (mm < 0.9 || mm > SEEN || dot(v, fwd) < 0.3 * mm) continue;
      near.push({ q, v, mm });
    }
    this.mesh.visible = near.length > 0;
    this.mesh.renderOrder = under ? 2.2 : 0.8; // before the fluid's surface, seen from above, or after it
    if (!near.length) return;
    near.sort((a, b) => b.mm - a.mm);
    if (near.length > ROOM) near.length = ROOM;
    const P = this.geometry.attributes.position, D = this.geometry.attributes.aDisc, K = this.geometry.attributes.aKind;
    near.forEach(({ q, v, mm }, n) => {
      const f = v.map((x) => x / mm), t = dot(right, f);
      let x = right.map((a, k) => a - f[k] * t);
      const l = Math.hypot(...x) || 1; x = x.map((a) => a / l);
      const y = cross(x, f), flip = dot(y, up) < 0 ? -1 : 1;
      // out of focus near the lens, never thinner than a point of the picture, and drawn out by its speed; as much light over more room
      const blur = 0.05 * Math.max(0, 7 - mm) + 0.6 * px * mm, r = Math.sqrt(q.r * q.r + blur * blur), soft = clamp(blur / r, 0, 1);
      let mx = dot(q.v, x), my = dot(q.v, y) * flip;
      const speed = Math.hypot(mx, my), long = Math.min(q.fluff ? 0.6 * q.r : 1.6, 0.5 * SHUTTER * speed);
      if (speed > 1e-3) { mx /= speed; my /= speed; } else { mx = 1; my = 0; }
      const R = r + long, thin = Math.max(q.fluff ? 0.5 : 0.22, (q.r * q.r) / (r * r)) * Math.max(0.35, r / R);
      const c = cells[first[q.b]], i = first[q.b] + clamp(Math.floor((dot(q.p, c.a) - dot(c.c, c.a)) / c.h + 0.5), 0, count[q.b] - 1);
      const hid = under ? 1 : Math.exp(-0.5 * milky * F.mucus(i) * Math.max(0, F.lv[i] + q.p[1])); // seen from outside, by the cloud over it
      const co = Math.cos(q.turn), si = Math.sin(q.turn), a = q.a * thin * hid * smoothstep(0.9, 2.2, mm), at = Math.max(0.8 * mm, mm - 0.8 * q.r), z = at / mm; // (a little nearer, and as much smaller, so that the wall beside it does not cut it)
      for (let k = 0; k < 4; k++) {
        const u = k % 2 ? 1 : -1, w = k > 1 ? 1 : -1, X = z * (u * R * mx - w * r * my), Y = z * (u * R * my + w * r * mx); // along the way it moves, and across
        P.setXYZ(4 * n + k, e[0] + f[0] * at + x[0] * X + y[0] * Y * flip, e[1] + f[1] * at + x[1] * X + y[1] * Y * flip, e[2] + f[2] * at + x[2] * X + y[2] * Y * flip);
        // (what is on it turns with it, not with the way it moves)
        const qx = u * mx - w * my, qy = u * my + w * mx;
        D.setXYZW(4 * n + k, qx * co + qy * si, qy * co - qx * si, mm, a);
        K.setXYZW(4 * n + k, q.own, q.fluff, soft, q.tip);
      }
    });
    P.needsUpdate = D.needsUpdate = K.needsUpdate = true;
    this.geometry.setDrawRange(0, 6 * near.length);
  }
}
