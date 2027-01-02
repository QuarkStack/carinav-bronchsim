// The place the biopsy was taken from (bleeding drill, replay header bleedRev 2), and with each heartbeat a jet of blood from
// it that falls and meets the opposite wall or the pool. What comes out of the wound is the site's own flow
// (scope/brisk-bleed.js): the jet is as strong as the beat and the rate are, and gone when the bleeding has stopped.
//
// Two parts. The wound and the blood that lands on the wall belong to the wall, and are drawn by its shader: this file sets
// that shader's uniforms (wound.js). The blood in the air, and the bead that stands on the wound, are solid shapes in one
// mesh here, with true normals, lit by the scope's light: a stream that leaves as fast as the pressure drives it, so that
// its arc falls short as the beat fades; whose thickness carries the beat along it; that necks, and parts into drops that
// start long and end round, each with the blood of its length of the stream. A stream as slow and thin as this (Weber number
// about 1, Reynolds number about 50) does not splash where it lands but runs into what lies there. They are opaque and
// write their depth, and are drawn before the fluid's surface, which so hides whatever lies under it.
//
// The places come from site.spot (drills/bleed-spot.js). All of it is drawing: the run is read, never written, and what is
// uneven comes from a hash of the beat's number, not from the run's random numbers, so a replay stays the same.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE, NOISE } from './airway-material.js';
import { HEAVE } from '../anatomy/heave.js';
import { CLOUD, OPAQUE } from './cloud.js';
import { upload } from './buffers.js';
import { SPOT } from '../drills/bleed-spot.js';
import { add, addScaled, cross, len, norm as unit, scale, sub, smoothstep as smooth } from '../math.js';

const WOUND_MM = 0.72;   // radius of the wound
const JET_MM = 0.22;     // radius of the stream at the top of the beat, at FLOW: it then carries 0.05 mL/s at the speed of SPOT, and the rest of the site's flow wells out of the wound
const FLOW = 0.09;       // mL/s, a stubborn site's flow once it is steady; a stronger one gives a thicker stream
const ROUND = 14;        // points round the stream; a drop has as many
const RING_MM = 0.06;    // between two rings of the stream
const CAP = 7;           // rings from one end of a drop to the other
const WAVE = 9;          // a stream parts into drops this many of its radii apart (Rayleigh: 9.0 for a thin fluid, a little more for blood)
const PARTS = 0.88;      // how far along a full jet the first of them comes away (0..1); nearer the wound in a weak one
const SLOWER = 7;        // the blood crosses a small bronchus in about 12 ms, less than a frame: it is drawn on the same path, but this many times slower along it
const STARTS = 0.06;     // the least strength at which blood leaves the wound as a jet
const DRIFTS = 16;       // mm/s, how fast the necks and drops are seen to move
const G = 9810;          // mm/s2, down is +y
const LONGEST = 0.06;    // s, no blood is followed for longer than this
const SEEN = 80;         // mm
const VERTS = 5000;
const RUNS = 5;          // mm/s, how fast what has landed runs down the wall at first
const FAR = 3.4;         // mm, and how far
const DRAINS = 3.2;      // s, how long it takes to thin out

const vertexShader = /* glsl */ `
${FISHEYE}
${HEAVE}
attribute vec3 aSide; // the way it faces
attribute vec4 aLook; // mm along the stream, how fresh (1 red, 0 set), how thick here (mm), how much its surface ripples
varying vec3 vSide;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  vSide = aSide; vLook = aLook; vWorld = position;
  gl_Position = fisheye((viewMatrix * vec4(heaved(position), 1.0)).xyz);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform vec3 uBeam;
uniform vec3 uLamp; // from the lens to the nearer of the scope's lights: what shines lies a little off the middle of a stream
uniform float uGain;
uniform float uD0;
uniform float uUnder; // the lens under water, 0..1
uniform float uTime;
uniform float uFlows; // mm the ripples have moved along
uniform sampler3D uNoise;
${NOISE}
${CLOUD}
${OPAQUE}
varying vec3 vSide;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  vec3 toL = uLight - vWorld;
  float d = length(toL), fresh = vLook.y;
  vec3 l = toL / max(d, 1e-2), n = normalize(vSide + 1e-5);
  if (dot(n, l) < -0.15) discard; // the far side of it, which would show through where it fades next to the lens
  n = tilted(n, vLook.w * (vslope(vWorld * 2.3 + vec3(0.0, uFlows, 0.0)).xyz + 0.5 * vslope(vWorld * 5.9 + vec3(uFlows, 0.0, 7.0)).xyz), 0.5);
  float nl = clamp(dot(n, l), 0.0, 1.0);
  float beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam))), fall = uGain * beam / (d * d + uD0 * uD0), lit = lamped(fall);
  // opaque: no wall shows through, but the light goes a little way in, so that it is brighter where it is thin and darker where it turns away
  vec3 body = mix(vec3(0.31, 0.0070, 0.0115), vec3(0.235, 0.0055, 0.0090), smoothstep(0.10, 0.40, vLook.z));
  body = mix(vec3(0.075, 0.0070, 0.0058), body, fresh);
  vec3 c = body * (0.10 + 0.90 * nl * (0.55 + 0.45 * nl)) * lit;
  // the two lights beside the lens, and the lit wall round it mirrored along its edges
  float h1 = max(dot(n, normalize(l + normalize(toL + uLamp))), 0.0), h2 = max(dot(n, normalize(l + normalize(toL - uLamp))), 0.0);
  float hot = 1.5 * pow(max(h1, 0.0), 420.0) + 1.1 * pow(max(h2, 0.0), 420.0) + 0.10 * pow(max(h1, 0.0), 40.0);
  float edge = 0.02 + 0.98 * pow(max(1.0 - nl, 0.0), 5.0);
  c += vec3(1.0, 0.94, 0.90) * hot * lit * mix(0.35, 1.0, smoothstep(1.5, 6.0, d)) * mix(0.5, 1.0, fresh);
  c += vec3(0.55, 0.20, 0.14) * edge * 0.22 * lit;
  c *= 1.0 - 0.8 * uUnder;
  float a = smoothstep(0.8, 1.7, d) * smoothstep(0.0, 0.04, vLook.z); // too near the lens to be more than a blur; and nothing where it runs out flat on the wall
  if (a < 0.02) discard;
  gl_FragColor = clamp(vec4(clouded(c, 1.0, vWorld, d, l), 1.0) * a, 0.0, 1e4);
}`;

/** How high the fluid stands in a round airway that it fills to the share f of its area: -1 (the floor) to 1 (the roof), 0 at the middle. */
export function levelOf(f) {
  if (!(f > 0)) return -1;
  if (f >= 1) return 1;
  let lo = -1, hi = 1;
  for (let i = 0; i < 24; i++) { const y = 0.5 * (lo + hi); if ((Math.PI / 2 + y * Math.sqrt(1 - y * y) + Math.asin(y)) / Math.PI < f) lo = y; else hi = y; }
  return 0.5 * (lo + hi);
}

/** The points of a path (mm) every `gap` mm along it, from its start to at most `upTo` of its length (0..1). */
export function along(pts, gap, upTo = 1) {
  const out = [pts[0]], total = pts.slice(1).reduce((n, p, i) => n + len(sub(p, pts[i])), 0), stop = total * upTo;
  let run = 0, next = gap;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = len(sub(b, a));
    while (next <= run + l && next <= stop) { const t = (next - run) / l; out.push(a.map((x, m) => x + (b[m] - x) * t)); next += gap; }
    run += l;
  }
  return out;
}

/** 0..1 from two whole numbers: the same each time, and apart from the run's own random numbers. */
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * The jet as it hangs in the air at one moment: where the blood is that left the wound 0, dt, 2 dt, ... ago, each bit of it at the
 * speed the pressure gave it then, and falling since. So a beat that fades leaves a stream whose near end droops under its far
 * end, and then lets go of the wound. J: a jet of the spot. ago(t): how strong it was (0..1) when the blood that has been in the air for t s left.
 * Returns { pts, ks (how strong each was), joined (its near end is at the wound), end (where it lands, or null), out (the way out of what it lands
 * on), wall (that is the wall, not a pool) }. care.fluid.sdf: the distance field; without it, the run's own path, cut short where it is weak.
 */
export function flight(J, care, ago) {
  const F = care.fluid, sdf = F && F.sdf, V = SPOT.speedMmS.value, p0 = J.pts[0], step = sub(J.pts[1] || J.hit, p0), push = (k) => 0.42 + 0.58 * k;
  if (!sdf) { const k = ago(0), pts = along(J.pts, RING_MM, Math.min(1, push(k))), end = pts[pts.length - 1]; return { pts, ks: pts.map(() => k), joined: true, end, out: unit(scale(step, -1)), wall: k >= 1 }; }
  // the velocity it left with in the run's own path: its first step less what gravity did in that time
  let h = len(step) / V; for (let k = 0; k < 3; k++) h = len([step[0], step[1] - 0.5 * G * h * h, step[2]]) / V;
  const v = [step[0] / h, step[1] / h - 0.5 * G * h, step[2] / h], at = (t, p) => [p0[0] + p * v[0] * t, p0[1] + p * v[1] * t + 0.5 * G * t * t, p0[2] + p * v[2] * t];
  const under = (q) => F.over(F.at(q), q) > 0, gone = (q) => sdf.phi(q) > -0.01, dt = 0.0008, pts = [], ks = [];
  let joined = false, was = 0;
  for (let t = 0; t < LONGEST; was = t, t += dt) {
    const k = ago(t); if (k < STARTS) { if (pts.length) break; continue; } // before this beat, or after it
    const p = push(k), q = at(t, p);
    if (!pts.length) joined = t < 2 * dt;
    if (t > 0) {
      const pool = under(q);
      if (pool || gone(q)) { // where between the last and this
        let a = was, b = t; for (let m = 0; m < 5; m++) { const c = 0.5 * (a + b), x = at(c, p); if (pool ? under(x) : gone(x)) b = c; else a = c; }
        const end = at(a, p); pts.push(end); ks.push(k);
        const wall = !pool || sdf.phi(end) > -0.3; // (a film on the wall is the wall)
        return { pts, ks, joined, end, out: wall ? scale(sdf.grad(end), -1) : [0, -1, 0], wall };
      }
    }
    pts.push(q); ks.push(k);
  }
  // the first of a beat left slowly, and what came after has passed it: the front is as far as any of it has got
  let top = Math.min(1, pts.length - 1);
  while (top > 0 && top + 1 < pts.length && len(sub(pts[top + 1], p0)) - len(sub(pts[top], p0)) > 0.6 * len(sub(pts[top + 1], pts[top]))) top++;
  pts.length = ks.length = top + 1;
  return { pts, ks, joined, end: null, out: null, wall: false };
}

export class SpurtView {
  /** wall: the airway material, whose light it shares, and whose shader draws the wound and what lies on the wall. */
  constructor(wall) {
    const u = (this.wall = wall.uniforms), g = (this.geometry = new THREE.BufferGeometry());
    for (const [k, n] of [['position', 3], ['aSide', 3], ['aLook', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(VERTS * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const ix = new THREE.BufferAttribute(new Uint16Array(VERTS * 6), 1); ix.setUsage(THREE.DynamicDrawUsage); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { uHalf: u.uHalf, uHeave: u.uHeave, uHeaved: u.uHeaved, uLight: u.uLight, uBeam: u.uBeam, uGain: u.uGain, uD0: u.uD0, uUnder: u.uUnder, uTime: u.uTime, uNoise: u.uNoise, uCloud: u.uCloud, uStain: u.uStain, uShown: u.uShown, uLamp: { value: new THREE.Vector3() }, uFlows: { value: 0 } },
      transparent: true, depthTest: true, depthWrite: true, side: THREE.DoubleSide, // (transparent only so that it comes after the wall, and can fade next to the lens)
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.renderOrder = 0.4; // after the wall, before mucus (0.5), debris (0.8) and the fluid (1): what lies under a pool is hidden by it
    this._to = { pos: g.attributes.position.array, side: g.attributes.aSide.array, look: g.attributes.aLook.array };
    this.beat = 0;      // beats seen so far at this site: each is a different one of the site's jets
    this._was = 0;      // the site's pulse last frame
    this.near = null;   // { mm, k }: how close the jet passes the lens now, and how strong it is there
    this.jet = 0;       // how strong the jet is now, 0..1 (for the tests and the debug panel)
    this.n = 0;         // shapes drawn: the bead on the wound, each ring of the stream, each drop
    this._clear(null);
  }

  /** A new site, or the run has jumped: no blood on the wall yet. */
  _clear(spot) { this._of = spot; this.beat = 0; this._t = null; this.lies = spot ? spot.jets.map((J) => ({ k: 0, mm: 0, at: J.hit, side: [1, 0, 0, 0] })) : []; this.seeps = { k: 0, mm: 0 }; this._past = []; this._j = 0; this._lands = null; this._wall(null); }

  /** Nothing of it drawn: no wound, no jet, no blood from it on the wall. */
  hide() { this.mesh.visible = false; if (this._of) this._clear(null); }

  /**
   * care: the lens care of the run (its site, if one bleeds, and the fluid); pose: { pos, right, up } of the lens.
   * Draws the wound while the site exists, and the jet for as long as the beat is high and the site bleeds.
   */
  update(care, { pos: e, right, up }) {
    const S = care && care.site, sp = S && S.spot;
    this.jet = 0; this.n = 0; this.nv = 0; this.ni = 0; this.near = null; this._eye = e;
    if (!sp || !sp.jets || !sp.jets.length || len(sub(sp.p, e)) > SEEN) { this.mesh.visible = false; if (this._of) this._clear(null); return; }
    // the run's own time: nothing moves while it is paused, and a jump (another run, a replay wound on) starts afresh
    const now = care.t, jumps = this._of !== sp || (this._t !== null && !(now >= this._t && now - this._t < 1));
    if (jumps) this._clear(sp);
    const dt = now === undefined || this._t === null ? 0 : now - this._t; this._t = now ?? null;
    const pulse = S.pulse === null || S.pulse === undefined ? 0 : S.pulse;
    if (pulse > 0.5 && this._was <= 0.5) this.beat++; // the first thump of each beat; the small second one stays under this
    this._was = pulse;
    // under the surface of the pool nothing spurts: the wound is at height sp.in[1] (1 at the roof, -1 on the floor) against the level of the fluid in its slice
    const bleeding = !S.stopped, fill = care.fluid.fill(S.cell), dry = fill < 0.01 ? 1 : 1 - smooth(sp.in[1] - 0.2, sp.in[1] - 0.02, levelOf(fill));
    const flow = bleeding ? smooth(0.004, 0.05, S.rate) : 0, strength = smooth(0.3, 0.9, pulse) * flow * dry;
    this.jet = strength;
    const past = this._past, T = now ?? 0;
    if (strength > 0 && !(past.length && past[0][1] > 0)) this._j = (pulse > 0.5 ? this.beat : this.beat + 1) % sp.jets.length; // (it starts a moment before the beat is counted, and is the same jet to its end)
    if (dt > 0 || !past.length || now === undefined) { past.unshift([T, strength]); while (past.length > 2 && T - past[past.length - 2][0] > SLOWER * LONGEST) past.pop(); }
    if (now === undefined) past.length = 1;

    const J = sp.jets[this._j % sp.jets.length], spun = this.mesh.material.uniforms;
    spun.uLamp.value.set(...add(scale(right, 1.1), scale(up, 1.5))); spun.uFlows.value = (T * 3.0) % 64;
    // the bead: blood that gathers on the wound between beats, and hangs from a roof; a set clot when it has stopped
    const sunk = care.fluid.over ? care.fluid.over(S.cell, sp.p0 || sp.p) : -99, seeps = Math.max(0.35 * (bleeding ? 1 : 0), flow) * (0.45 + 0.55 * dry), swells = 0.15 + 0.85 * (1 - strength) * smooth(0.9, -0.5, pulse);
    if (sunk < 0.05) {
      const r = bleeding ? WOUND_MM * (0.18 + 0.40 * seeps * swells) : 0.24, high = bleeding ? r * (0.38 + 0.24 * Math.max(0, sp.in[1])) : 0.09;
      this._cap(addScaled(sp.p, sp.in, 0.02), sp.in, high, r, { fresh: bleeding ? 1 : 0.15, thick: 0.30, ripple: 0.12 });
      this.n = 1;
    }
    this._lands = null; this.near = null; this._r = JET_MM * Math.min(1.12, Math.max(0.8, Math.sqrt(Math.sqrt(S.rate / FLOW))));
    if (past.some(([, k]) => k >= STARTS)) this._stream(J, care, T); // (the last of a beat is still in the air when its flow has gone)
    this._settles(sp, care, dt, flow, dry);
    this._wall(sp, { fresh: bleeding ? 1 : 0, full: bleeding ? 0.25 + 0.55 * seeps * swells : 0.25 });

    this.mesh.visible = this.ni > 0;
    if (this.ni) upload(this.geometry, this.nv, this.ni);
  }

  /** How strong the jet was at the time t (s). */
  _at(t) {
    const P = this._past;
    for (let i = 0; i < P.length; i++) if (P[i][0] <= t) { if (!i) return P[0][1]; const [a, x] = P[i], [b, y] = P[i - 1]; return x + ((y - x) * (t - a)) / Math.max(b - a, 1e-6); }
    return P.length > 1 ? 0 : P[0][1];
  }

  /** The jet: the stream, the drops it parts into, and where it lands. */
  _stream(J, care, T) {
    const fl = flight(J, care, (t) => this._at(T - SLOWER * t)), N = fl.pts.length;
    if (N < 2) return;
    // how far along each point lies, from the wound; the jet is drawn from `near` to `far`
    const at = [len(sub(fl.pts[0], J.pts[0]))]; for (let i = 1; i < N; i++) at.push(at[i - 1] + len(sub(fl.pts[i], fl.pts[i - 1])));
    // how close it passes the lens, and how strong it is there (lens-blood.js)
    for (let i = 0; i < N; i++) { const mm = Math.max(0, len(sub(fl.pts[i], this._eye)) - this._r); if (!this.near || mm < this.near.mm) this.near = { mm, k: fl.ks[i] }; }
    const near = at[0], far = at[N - 1], top = Math.max(...fl.ks), L = Math.max(far, 1);
    if (far - near < 0.12) return;
    let i0 = 0;
    const between = (s) => { if (s < at[i0]) i0 = 0; while (i0 < N - 2 && at[i0 + 1] < s) i0++; return [i0, Math.min(1, Math.max(0, (s - at[i0]) / Math.max(at[i0 + 1] - at[i0], 1e-6)))]; };
    // (on: the place s mm along; strong: how hard what is there was driven)
    const on = (s) => { // a smooth line through the points
      const [i, x] = between(s), P = fl.pts, a = P[Math.max(0, i - 1)], c = P[i], d = P[i + 1], e = P[Math.min(N - 1, i + 2)];
      return c.map((y, m) => y + 0.5 * x * (d[m] - a[m] + x * (2 * a[m] - 5 * y + 4 * d[m] - e[m] + x * (3 * (y - d[m]) + e[m] - a[m]))));
    }, strong = (s) => { const [i, x] = between(s); return fl.ks[i] + (fl.ks[i + 1] - fl.ks[i]) * x; };
    const ahead = unit(sub(fl.pts[N - 1], fl.pts[0])), over = unit(cross(ahead, Math.abs(ahead[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), beside = cross(ahead, over), b = this.beat;
    const put = (s) => { const u = Math.min(1, s / 5), k = 0.07 * u * u; return addScaled(addScaled(on(s), over, k * Math.sin(2.1 * s - 9 * T + 2 * b)), beside, k * Math.sin(2.9 * s - 7 * T + b)); }; // (it wavers, more the further it is out)
    const way = (s) => unit(sub(put(Math.min(far, s + 0.15)), put(Math.max(near, s - 0.15))));
    // thicker the harder it is driven; and at its front, where what comes after runs into what left first
    const thick = (s) => this._r * (0.50 + 0.50 * Math.sqrt(strong(s))) * (1 - 0.12 * Math.min(1, s / L)) * (fl.end ? 1 : 1 + 0.25 * Math.exp((s - far) / 0.35));
    const lambda = WAVE * this._r * (0.6 + 0.4 * top), drift = (T * DRIFTS + hash(b, 1) * lambda) % lambda;
    // whole as far as `parts`, then drops: nearer the wound in a weak jet, and nearer still once it has let go of the wound
    const parts = fl.joined && !fl.end ? far : Math.min(far, Math.max(near + 0.4, L * (0.45 + (PARTS - 0.45) * Math.sqrt(top)) * (fl.joined ? 1 : 0.7) + (fl.joined || fl.end ? drift : 0)));
    if (parts - near > 0.2) {
      const rings = Math.max(12, Math.ceil((parts - near) / RING_MM)), cut = Math.min(0.32, 0.45 * (parts - near)), q = { fresh: 1, thick: 0.18, ripple: 0.22 };
      const R = (s) => {
        const neck = parts < far ? smooth(parts - 1.2 * lambda, parts, s) * 0.34 : 0, lands = fl.end && parts >= far, tail = lands ? 1 : Math.min(1, (parts - s) / cut), head = fl.joined ? 1 : Math.min(1, (s - near) / (2.2 * cut));
        const rip = 1 + 0.05 * Math.sin(3.1 * s - 1.7 * b) + 0.025 * Math.sin(6.7 * s + b) + neck * Math.cos((2 * Math.PI * (s - parts)) / lambda + Math.PI);
        const mouth = (fl.joined ? 1 + 0.35 * Math.exp(-s / 0.20) : 1) * (lands ? 1 + 0.28 * Math.exp((s - far) / 0.22) : 1); // (it spreads where it meets the bead, and where it runs into the wall)
        return thick(s) * rip * mouth * Math.sqrt(Math.max(0, 1 - (1 - tail) ** 2)) * Math.sqrt(Math.max(0, 1 - (1 - head) ** 2));
      };
      let ring = -1;
      for (let i = 0; i <= rings; i++) {
        const s = near + ((parts - near) * i) / rings, slope = (R(Math.min(parts, s + 0.02)) - R(Math.max(near, s - 0.02))) / 0.04;
        // not round but oval, and the long side turns as it goes: what leaves a ragged hole does
        ring = this._ring(ring, put(s), way(s), R(s), slope, { ...q, s, oval: 0.16 * (1 - 0.7 * Math.min(1, s / L)), turn: 1.3 * s + b });
      }
      this.n += rings;
    }
    // the drops: each has the blood of its length of the stream; long where it has just come away, round by the end. A fluid
    // as thick as blood does not let go at once: a thread that thins joins each to what is behind it
    let tail = parts - 0.12;
    for (let k = 0, s = parts + 0.45 * lambda; s < far + 0.1 && k < 6; k++, s += lambda) {
      const c = Math.min(far, s), r = thick(c), round = smooth(0, 1, (c - parts) / Math.max(L - parts, lambda)), a = Math.min(0.5 * (far - near), (0.34 * (1 - round) + (Math.cbrt(0.75 * WAVE) / WAVE) * round) * lambda);
      const wide = r * Math.sqrt((0.75 * Math.min(lambda, far - near) * (0.75 + 0.3 * hash(b, k + 31))) / Math.max(a, r)), t = way(c), head = Math.max(tail, c - 0.8 * a);
      this._blob(put(c), t, a, Math.min(wide, 1.15 * a), { fresh: 1, thick: 0.2, ripple: 0.12 });
      if (round < 0.95 && head - tail > 0.05) {
        let ring = -1; const thread = 0.34 * r * (1 - round) + 0.02;
        for (let i = 0; i <= 8; i++) { const x = i / 8, p = tail + (head - tail) * x; ring = this._ring(ring, put(p), way(p), thread * (1 + 0.9 * (2 * x - 1) ** 6), 0, { fresh: 1, thick: 0.2, ripple: 0 }); }
      }
      tail = c + 0.8 * a; this.n += 1;
    }
    if (!fl.end) return;
    const k = fl.ks[N - 1];
    this._lands = { k, wall: fl.wall, at: fl.end, out: fl.out };
  }

  /** What has landed on the wall: it gathers while the jet falls there, runs down, and thins out. dt: s. */
  _settles(sp, care, dt, flow, dry) {
    const sdf = care.fluid.sdf;
    const level = (n) => { const l = Math.hypot(n[0], n[2]); return l > 1e-3 ? [n[2] / l, 0, -n[0] / l, l] : [1, 0, 0, 0]; }; // the level way across a wall that faces n, and how steep it is
    this.lies.forEach((l, j) => {
      const fed = sdf && dt > 0 && this._lands && this._lands.wall && this._lands.k > 0.45 && j === this._j % sp.jets.length;
      if (fed) { // where the stream comes down, which moves as the beat does
        l.at = l.k < 0.03 ? this._lands.at : addScaled(l.at, sub(this._lands.at, l.at), 1 - Math.exp(-dt / 0.1)); l.side = level(this._lands.out);
        l.k += (1 - l.k) * (1 - Math.exp(-dt / 0.05));
      }
      if (l.k > 0) { l.mm += (FAR - l.mm) * (1 - Math.exp((-dt * RUNS) / FAR)) * (fed ? 1 : l.k); if (!fed) l.k *= Math.exp(-dt / DRAINS); if (l.k < 0.03) l.k = l.mm = 0; }
    });
    this.seeps.side = level(sp.in);
    const w = this.seeps, to = flow * dry * 0.55;
    w.k += (to - w.k) * (1 - Math.exp(-dt / (to > w.k ? 0.5 : DRAINS)));
    w.mm = w.k < 0.03 ? 0 : w.mm + (0.7 * FAR * Math.min(1, 1.6 * flow) - w.mm) * (1 - Math.exp(-dt * 0.9));
  }

  /** Tell the wall's shader. sp null: no wound. */
  _wall(sp, { fresh = 0, full = 0 } = {}) {
    const u = this.wall; if (!u.uWound) return; // (a wall without one, as in a test)
    if (!sp) { u.uWound.value.w = 0; u.uSpillN.value = 0; return; }
    u.uWound.value.set(...sp.p, WOUND_MM); u.uWoundIn.value.set(...sp.in); u.uWoundK.value.set(fresh, full);
    const all = [[sp.p, this.seeps, this.seeps.side], ...this.lies.map((l) => [l.at, l, l.side])].filter(([, l]) => l.k > 0).slice(0, u.uSpill.value.length);
    all.forEach(([p, l, s], i) => { u.uSpillSide.value[i].set(...s); u.uSpill.value[i].set(...p, l.k); u.uSpillRun.value[i].set(l.mm, l === this.seeps ? 0.10 : 0.28 + 0.40 * l.k); });
    u.uSpillN.value = all.length;
    if (!all.length) return;
    const mid = scale(all.reduce((s, [p]) => add(s, p), [0, 0, 0]), 1 / all.length);
    u.uSpillAt.value.set(...mid, all.reduce((r, [p, l]) => Math.max(r, len(sub(p, mid)) + l.mm + 1.6), 0));
  }

  _vertex(p, n, s, fresh, thick, ripple) {
    if (this.nv >= VERTS) return VERTS - 1;
    const { pos: P, side: N, look: A } = this._to, v = this.nv++;
    P[3 * v] = p[0]; P[3 * v + 1] = p[1]; P[3 * v + 2] = p[2]; N[3 * v] = n[0]; N[3 * v + 1] = n[1]; N[3 * v + 2] = n[2];
    A[4 * v] = s; A[4 * v + 1] = fresh; A[4 * v + 2] = thick; A[4 * v + 3] = ripple;
    return v;
  }

  /** The skin between two rings of n points. */
  _band(a, b, n) {
    const ix = this.geometry.index.array;
    if (b + n > VERTS || this.ni + 6 * n > ix.length) return;
    for (let j = 0; j < n; j++) { const k = (j + 1) % n; ix[this.ni++] = a + j; ix[this.ni++] = b + j; ix[this.ni++] = a + k; ix[this.ni++] = a + k; ix[this.ni++] = b + j; ix[this.ni++] = b + k; }
  }

  /** One ring of the stream round c, square to t, and the skin from the ring before it (-1: none). slope: how fast r grows along t. oval: how far from round, its long side turned by turn (rad). */
  _ring(before, c, t, r, slope, { fresh, thick, ripple, s = 0, oval = 0, turn = 0 }) {
    const u = unit(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(t, u), v0 = this.nv, ct = Math.cos(turn), st = Math.sin(turn), A = 1 + oval, B = 1 / A;
    for (let j = 0; j < ROUND; j++) {
      const th = (2 * Math.PI * j) / ROUND, x = A * Math.cos(th), y = B * Math.sin(th), nx = Math.cos(th) / A, ny = Math.sin(th) / B, l = Math.hypot(nx, ny);
      const turned = (p, q) => add(scale(u, p * ct - q * st), scale(w, p * st + q * ct));
      this._vertex(add(c, scale(turned(x, y), r)), unit(addScaled(turned(nx / l, ny / l), t, -slope)), s, fresh, thick * (r / JET_MM), ripple);
    }
    if (before >= 0) this._band(before, v0, ROUND);
    return v0;
  }

  /** A drop, a long to each side along t and wide across it. */
  _blob(c, t, a, wide, { fresh, thick, ripple }) {
    const u = unit(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(t, u);
    let before = -1;
    for (let i = 0; i < CAP; i++) {
      const ph = Math.PI * (i / (CAP - 1) - 0.5), x = Math.sin(ph), y = Math.cos(ph), v0 = this.nv;
      for (let j = 0; j < ROUND; j++) {
        const th = (2 * Math.PI * j) / ROUND, dir = add(scale(u, Math.cos(th)), scale(w, Math.sin(th)));
        this._vertex(add(add(c, scale(t, a * x)), scale(dir, wide * y)), unit(add(scale(t, x / a), scale(dir, y / wide))), 0, fresh, thick, ripple);
      }
      if (before >= 0) this._band(before, v0, ROUND);
      before = v0;
    }
  }

  /** A low cap of blood on a wall that faces t: high in the middle, uneven at its edge, where it runs out to nothing. */
  _cap(c, t, high, wide, { fresh, thick, ripple }) {
    const u = unit(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(t, u), N = 2 * ROUND, v0 = this.nv, rings = 6;
    for (let i = 0; i < rings; i++) for (let j = 0; j < N; j++) {
      const x = i / (rings - 1), th = (2 * Math.PI * j) / N, r = wide * (1 + x * (0.10 * Math.sin(2 * th + 3) + 0.08 * Math.sin(3 * th - 6) + 0.05 * Math.sin(5 * th))), dir = add(scale(u, Math.cos(th)), scale(w, Math.sin(th)));
      this._vertex(add(add(c, scale(t, high * (1 - x * x) ** 2 - 0.03 * x)), scale(dir, r * x)), unit(add(t, scale(dir, (4 * high * x * (1 - x * x)) / r))), 0, fresh, i === rings - 1 ? 0 : thick, ripple);
    }
    for (let i = 0; i < rings - 1; i++) this._band(v0 + i * N, v0 + (i + 1) * N, N);
  }
}
