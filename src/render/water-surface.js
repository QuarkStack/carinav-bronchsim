// The fluid lying in the airways (fluid.js), drawn in the same scene as the wall. Three things, by how it lies there:
// - what runs or clings is part of the wall: this file hands the wall's shader (airway-material.js) a small texture
//   that says, for each slice of the airway, where the surface stands, how much of the wall is covered and how fast it
//   runs; the shader draws threads of fluid down the lower wall, over the lip of the next bronchus, the bright edge of
//   a pool, the deeper colour under it, and the shine left behind;
// - a pool in a wide airway has a level sheet over it, the patient being supine, with the wall hiding its edges;
// - in a steep or a narrow airway the fluid ends in a face across the lumen: level in the wide ones, and drawn round
//   and hollow by surface tension in the narrow ones, as water stands in a straw.
// Bubbles (bubbles.js) ride on whichever of these is there.
//
// With a mouth start the pool behind the larynx is drawn too (24/12/2026), as wide as the throat and round the larynx; and
// what is pushed down the channel there splashes the walls and the cords ahead of the lens, which dry again in time.
//
// Everything follows the model with a short lag, which takes the jitter out of it. All lit by the scope's own light.
//
// The surface rocks in a few smooth waves about as long as the airway is wide (waves.js, 23/12/2026), higher where the
// fluid has just been stirred. All that moves on it keeps the fluid's own time: fast for the first seconds of a flush or
// of suction, at a middling pace while the level still falls, slow once it has settled, and not at all while the run is
// paused (_pace).

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE } from './airway-material.js';
import { HEAVE } from '../anatomy/heave.js';
import { WAVES, TURN, waveAt } from './waves.js';
import { CLOUD, OPAQUE } from './cloud.js';
import { upload } from './buffers.js';
import { Mucus } from './mucus.js';
import { clamp, smoothstep } from '../math.js';

const ACROSS = 7;     // points across the sheet
const FINE = [19, 0.55, 5]; // close to the lens: points across it, mm between the lines, and how close (mm). The wide-angle image bends what is seen from near by
const ROUND = 48;     // and round a face close by
const RINGS = [0.35, 0.62, 0.8, 0.9, 0.96, 1];
const COS = Array.from({ length: ROUND }, (_, k) => Math.cos((2 * Math.PI * k) / ROUND));
const VERTS = 24000;  // room for every slice at once
const LAG = 0.05;     // s, the drawing behind the model
const DRIES = 25;     // s, how long a wall stays wetter after fluid has run over it
const NARROW = 2;     // mm: in an airway this wide (radius) or less a pool ends in a face, not a sheet
const SEEN = 60;      // mm: the light does not reach much further
const TEXELS = 5;     // for each slice, in the wall's texture
const PLACES = 5;     // and in the surface's own
const SPARE = 0.8;    // mm: a surface goes this far into the wall, which hides its edge
const SHUT = 10;      // mm: and the pool behind the larynx this far on into the mouth of the oesophagus
const SPLASH = 45;    // mm: a jet splashes the throat this far ahead of the lens

// the waves: their height for each mm of the airway's radius when the fluid is stirred up, and for each mm of its depth
const HIGH = 0.24, SHALLOW = 0.40;
const TURNS = 13;     // radians a second, at full pace
// the fluid's own time: how fast it goes while it is stirred, while the level still falls, and once it lies still
const PACE = { stirred: 1, falling: 0.2, still: 0.03 };
const LOOPS = 640;    // s, after which every moving pattern has come round to where it began

const vertexShader = /* glsl */ `
${FISHEYE}
${HEAVE}
${WAVES}
uniform highp sampler2D uPlaces; // for each slice of the airway: its middle and radius, its axis, where that airway starts and ends (mm), its first and its last point, each with the bore there
attribute vec4 aFlow; // mm along the airway, -1..1 across (2 to 3 on a face: middle to wall), speed down it (mm/s), how much there is (0..1)
attribute vec4 aBody; // shares of mucus and of blood, the slice, depth at the middle (mm)
attribute vec4 aEnds; // how far it is on this airway's side of its sisters (mm); how high the waves stand on it (mm)
varying vec3 vWorld;
varying vec4 vFlow;
varying vec4 vBody;
varying vec3 vNormal;
varying vec4 vEnds;
varying vec4 vPlace;
varying vec3 vAxis;
varying vec2 vFrom;
varying vec4 vFirst;
varying vec4 vLast;
varying vec3 vBefore;
void main() {
  int i = int(aBody.z + 0.5);
  vPlace = texelFetch(uPlaces, ivec2(0, i), 0); vAxis = texelFetch(uPlaces, ivec2(1, i), 0).xyz;
  vec4 far = texelFetch(uPlaces, ivec2(2, i), 0);
  vFrom = far.xy; vBefore = vec3(far.zw, texelFetch(uPlaces, ivec2(1, i), 0).w);
  vFirst = texelFetch(uPlaces, ivec2(3, i), 0); vLast = texelFetch(uPlaces, ivec2(4, i), 0);
  vWorld = position; vFlow = aFlow; vBody = aBody; vNormal = normal; vEnds = aEnds;
  if (aFlow.y < 1.5 && aEnds.w > 0.0) vWorld.y -= aEnds.w * waves(position.xz).x + smoothstep(0.0, 0.4, aEnds.w) * churned(position.xz).x;
  gl_Position = fisheye((viewMatrix * vec4(heaved(vWorld), 1.0)).xyz);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
${WAVES}
uniform vec3 uLight;
uniform vec3 uBeam;
uniform float uGain;
uniform float uD0;
uniform float uTime;
uniform float uUnder; // the lens under water, 0..1
uniform sampler3D uNoise;
varying vec3 vWorld;
varying vec4 vFlow;
varying vec4 vBody;
varying vec3 vNormal;
varying vec4 vEnds;
varying vec4 vPlace;
varying vec3 vAxis;
varying vec2 vFrom;
varying vec4 vFirst;  // where it starts: the end of the airway before it, and how wide that is (0: none)
varying vec4 vLast;   // where it ends
varying vec3 vBefore; // the axis of the airway before it
uniform vec3 uGlottis, uLarynxUp, uLarynxBack, uNotch; // the larynx, and how far up, back and to the side it reaches
${CLOUD}
${OPAQUE}
// smooth noise, 0..1, and its slope along x and y
vec3 ripple(vec3 p) {
  vec3 i = floor(p), f = p - i, w = f * f * (3.0 - 2.0 * f);
  ivec3 c = ivec3(i) & 63;
  vec4 m = mix(texelFetch(uNoise, c, 0), texelFetch(uNoise, ivec3(c.xy, (c.z + 1) & 63), 0), w.z);
  vec2 d = 6.0 * f.xy * (1.0 - f.xy);
  vec2 n = mix(m.xz, m.yw, w.x);
  return vec3(mix(n.x, n.y, w.y), mix(m.y - m.x, m.w - m.z, w.y) * d.x, (n.y - n.x) * d.y);
}
float beam(vec3 l) { return mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam))); }
// the lit wall as the surface mirrors it: where the line of sight, turned back by the surface, meets the airway, taken
// as a plain round tube with its rings, no longer than it is
vec3 mirrored(vec3 p, vec3 r) {
  vec3 q = p - vPlace.xyz;
  float ra = dot(r, vAxis), R = vPlace.w + 0.3;
  vec3 u = q - vAxis * dot(q, vAxis), w = r - vAxis * ra;
  float A = max(dot(w, w), 1e-4), B = dot(u, w), C = min(dot(u, u) - R * R, -0.01);
  float t = min((sqrt(max(B * B - A * C, 0.0)) - B) / A, max(0.0, (ra > 0.0 ? vFrom.y - vFlow.x : vFlow.x - vFrom.x) + vPlace.w) / max(abs(ra), 0.02));
  vec3 h = p + r * t, L = uLight - h;
  float d2 = dot(L, L);
  L *= inversesqrt(max(d2, 1e-4));
  float nl = max((dot(-(u + w * t) / R, L) + 0.35) / 1.35, 0.0), ph = fract((vFlow.x + ra * t) / 5.5);
  float ring = smoothstep(0.10, 0.34, ph) * (1.0 - smoothstep(0.60, 0.88, ph)) * smoothstep(3.5, 6.0, vPlace.w) * step(vLast.w, 50.0);
  return mix(vec3(0.60, 0.21, 0.14), vec3(0.66, 0.36, 0.25), 0.3 + 0.6 * ring) * nl * uGain * beam(L) / (d2 + uD0 * uD0);
}
// how far inside its own part of the airways a point of the surface lies, mm: an airway keeps its bore as far as its
// rounded end, and those that follow start there, each on its own side of its sisters
float inside() {
  float e = min(vEnds.x, min(vEnds.y, vEnds.z));
  if (vFirst.w < 0.0) { // the throat: its pool goes round the larynx
    vec3 g = vWorld - uGlottis;
    vec2 h = vec2(dot(g, uLarynxUp), dot(g, uLarynxBack));
    return min(e, max(max(h.x - uNotch.x, h.y - uNotch.y), length(g - h.x * uLarynxUp - h.y * uLarynxBack) - uNotch.z));
  }
  vec3 q = vWorld - vFirst.xyz;
  float s = dot(q, vBefore);
  if (vFirst.w > 0.0) e = min(e, (s > 0.0 ? length(q) : length(q - s * vBefore)) - vFirst.w);
  q = vWorld - vLast.xyz; s = dot(q, vAxis);
  return min(e, vLast.w - (s > 0.0 ? length(q) : length(q - s * vAxis) + s));
}
void main() {
  float own = vFlow.y > 1.5 ? 99.0 : inside();
  if (own < -0.08) discard; // the next airway's surface is drawn here (they overlap by a hair, so that no gap shows)
  vec3 toL = uLight - vWorld;
  float d = length(toL);
  vec3 l = toL / max(d, 1e-2), n0 = normalize(vNormal);
  float fwRim = fwidth(vFlow.y) * 4.0 + 0.10 * max(0.0, 7.0 - d) / vPlace.w; // no thinner than a point, and out of focus near the lens
  bool face = vFlow.y > 1.5, below = dot(n0, l) < 0.0; // below: seen from inside the fluid
  if (below) n0 = -n0;
  // ripples: small and slow where it lies still, drawn out along the way it runs where it runs
  float v = smoothstep(2.0, 32.0, abs(vFlow.z)), way = vFlow.z < 0.0 ? -1.0 : 1.0, near = 1.0 - smoothstep(12.0, 45.0, d);
  vec3 s = ripple(vec3(vWorld.xz * 0.40 + 0.2 * uTime, uTime * 0.6)), n, tilt = vec3(0.0);
  float rim = 0.0, facing = 0.0; // facing: how far the waves turn it to the lens here
  if (face) {
    rim = vFlow.y - 2.0;
    tilt = (0.05 + 0.5 * vEnds.w) * vec3(s.y, 0.0, s.z) * (1.0 - rim);
  } else {
    vec3 side = normalize(cross(n0, vAxis));
    float x = dot(vWorld - vPlace.xyz, side), y = vFlow.x * way;
    // (waves run down it with their crests across the stream)
    vec3 a = ripple(vec3(x * 0.26 + 3.0, y * 0.30 - uTime * 9.0, 3.0));
    vec2 slope = v * vec2(0.20, 0.26) * a.yz + 0.04 * s.yz;
#if DETAIL > 0
    slope += v * near * vec2(0.09, 0.13) * ripple(vec3(x * 0.60 + 9.0, y * 0.85 - uTime * 26.0, 21.0)).yz;
#endif
    tilt = side * slope.x + vAxis * (way * slope.y);
    vec2 w = vEnds.w * waves(vWorld.xz).yz + smoothstep(0.0, 0.4, vEnds.w) * churned(vWorld.xz).yz;
    tilt += (below ? -1.0 : 1.0) * vec3(w.x, 0.0, w.y);
    facing = dot(w, l.xz) / max(length(l.xz), 0.2);
  }
  n = normalize(n0 - tilt);
  float nl = max(dot(n, l), 0.0);
  // seen from inside, the surface mirrors everything beyond about 49 degrees from straight on
  float fres = below ? mix(0.05, 1.0, smoothstep(0.80, 0.62, nl)) : 0.05 + 0.95 * pow(max(1.0 - nl, 0.0), 3.2);
  vec3 seen = mirrored(vWorld, reflect(-l, n));
  // where two airways' surfaces meet, each mirrors its own airway: over the last 3 mm both give way to the same plain
  // wall. (And in part when seen from inside, where the nearer wall lights it as much as the dark further on)
  seen = mix(vec3(0.62, 0.27, 0.18) * 0.7 * uGain * beam(l) / ((d + 7.0) * (d + 7.0) + uD0 * uD0), seen, (below && !face ? 0.6 : 1.0) * smoothstep(0.0, 3.0, max(own, 0.0)));
  seen *= fres * (1.0 + clamp(2.0 * (below ? -facing : facing), -0.65, 1.4)); // the side of a wave toward the lens mirrors the bright wall round it, the far side the dark beyond
  // the scope's own light in it: hard, small glints, wherever a ripple turns to face the lens (sooner than it truly
  // would, since the light is wider than a point and comes back from the walls as well)
  float gl = dot(normalize(mix(l, n0, 0.45) - tilt), l);
  float fall = uGain * beam(l) / (d * d + uD0 * uD0);
  float glint = pow(max(gl, 0.0), 420.0) * 3.0 * (face ? 0.0 : max(smoothstep(0.0, 0.3, v), smoothstep(0.05, 0.35, vEnds.w))) + pow(nl, face ? 900.0 : 700.0) * 2.2;
  if (!face) glint += 0.9 * smoothstep(0.968, 0.996, gl) * smoothstep(0.10, 0.5, vEnds.w) * smoothstep(1.5, 8.0, d); // and broad, soft ones on the waves
  // clear fluid only dims what lies under it a little; mucus and blood have a body of their own
  float deep = 1.0 - exp(-0.18 * vBody.w), far = d + 1.0 + 0.8 * vBody.w;
  float ink = 1.0 - exp(-uCloud.z * vBody.x * (0.75 + 0.5 * s.x) * (vBody.w + 0.3)); // the more mucus and the deeper, the milkier, in slow clouds
  vec3 cream = vec3(0.90, 0.67, 0.43) * (0.80 + 0.40 * s.x);
#if DETAIL > 0
  if (ink > 0.02 && !face) { // marbled: paler and darker streaks of it, folded into each other
    vec2 m = vWorld.xz + 2.6 * s.yz + 2.0 * s.x;
    cream = mix(cream, vec3(0.70, 0.44, 0.24), 0.55 * smoothstep(0.42, 0.72, ripple(vec3(m.x * 0.55, m.y * 0.32 + 0.1 * uTime, 11.0)).x));
  }
#endif
  vec3 body = mix(vec3(0.50, 0.27, 0.21), cream, clamp(1.5 * ink, 0.0, 1.0));
  float mm = (vBody.w + 0.3) * (0.85 + 0.3 * s.x), gore = vBody.y > 0.0 ? 1.0 - exp(-2.1 * vBody.y * mm) : 0.0; // how far blood hides what is under it even from the red light
  float whole = vBody.y > 0.0 && !below ? buried(vBody.y, vBody.w) * max(1.0 - uUnder, smoothstep(0.05, -0.05, uCloud.y)) : 0.0; // how far blood hides everything under it (from inside it, clouded() sees to that)
  if (vBody.y > 0.0) body = bled(mix(body, BARE, whole), vBody.y, mix(mm, vBody.w, whole)) * (1.0 + 0.35 * whole);
  float thick = mix(clamp(0.08 + 0.20 * deep + (0.9 * ink + 0.95 * gore) * (1.0 - uUnder), 0.0, 0.97), 1.0, whole);
  seen *= mix(1.0, smoothstep(1.5, 9.0, d), 0.8 * gore); // (out of focus, over so dark a fluid, the bright wall in it would be a pale patch)
  float sheet = smoothstep(0.0, 0.9, vFlow.w) * mix(smoothstep(0.5, 3.0, d), 1.0, whole); // too close to the lens to be in focus: clear fluid is not seen there, blood still hides what is behind it
  if (!face) sheet *= smoothstep(0.0, mix(0.45 + 1.3 * gore, 0.30, whole), vBody.w * (1.0 - vFlow.y * vFlow.y)); // it thins out to nothing at its edge; blood, which would show that as a step, over a wider strip, unless it is so thick that the wall under it looks the same
  float sharp = mix(0.10, 1.0, smoothstep(2.5, 9.5, d)); // next to the lens it is out of focus, and only a faint sheen
  vec3 shine = vec3(1.0, 0.95, 0.92) * glint * min(fall, 1.5) * (1.0 - uUnder) * sharp;
  if (face) {
    // where it climbs the wall it catches the light in a thin, broken line, with a dark one outside it
    float wide = 0.02 + 0.13 * fwRim, line = 1.0 - smoothstep(0.4 * wide, wide, abs(rim - 0.93));
    shine += vec3(1.0, 0.93, 0.89) * line * (0.12 + 2.2 * smoothstep(0.5, 0.75, ripple(vWorld * 0.7 + vBody.z).x)) * min(fall, 1.2) * mix(0.4, 1.0, sharp) * 0.03 / wide * (below ? 2.0 : 1.0) * (1.0 - 0.7 * gore);
    thick = max(thick, 0.45 * smoothstep(0.93, 1.0, rim));
    body *= 1.0 - 0.6 * smoothstep(0.93, 1.0, rim);
    sheet *= 1.0 - smoothstep(0.945, 0.985, rim); // the wall hides the rest
  }
  far = mix(far, d, 0.8 * gore); // (light goes no way into blood)
  float under = uGain * beam(l) / (far * far + uD0 * uD0);
  under = mix(under, evened(under), whole);
  vec3 lit = (body * (0.35 + 0.65 * nl) * thick * (1.0 - fres) * under + seen + shine) * sheet;
  float hides = sheet * clamp(fres + (1.0 - fres) * thick, 0.0, 1.0);
  lit = clouded(lit, hides, vWorld, d, l);
  gl_FragColor = clamp(vec4(lit, hides), 0.0, 1e4);
}`;

export class WaterSurface {
  /** wall: the airway material, whose light and noise it shares, and whose shader draws what runs down the wall. */
  constructor(wall) {
    const u = (this.wall = wall.uniforms);
    this.mucus = new Mucus(wall); // what sticks: this file brings it after the model with the rest
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, defines: { DETAIL: 2 },
      uniforms: { uHalf: u.uHalf, uHeave: u.uHeave, uHeaved: u.uHeaved, uLight: u.uLight, uBeam: u.uBeam, uGain: u.uGain, uD0: u.uD0, uNoise: u.uNoise, uTime: u.uTime, uWave: u.uWave, uChurn: u.uChurn, uUnder: u.uUnder, uCloud: u.uCloud, uStain: u.uStain, uShown: u.uShown, uGlottis: u.uGlottis, uLarynxUp: u.uLarynxUp, uLarynxBack: u.uLarynxBack, uNotch: u.uNotch, uPlaces: { value: null } },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const g = (this.geometry = new THREE.BufferGeometry()), dyn = (n) => { const a = new THREE.BufferAttribute(new Float32Array(VERTS * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', dyn(3)); g.setAttribute('normal', dyn(3)); g.setAttribute('aFlow', dyn(4)); g.setAttribute('aBody', dyn(4)); g.setAttribute('aEnds', dyn(4));
    const ix = new THREE.BufferAttribute(new Uint16Array(VERTS * 6), 1); ix.setUsage(THREE.DynamicDrawUsage); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1;
    this._to = { pos: g.attributes.position.array, nor: g.attributes.normal.array, flow: g.attributes.aFlow.array, body: g.attributes.aBody.array, ends: g.attributes.aEnds.array };
    this._of = null;
    this.pace = PACE.still;
  }

  /**
   * Redraw from the fluid. dt: s of the run since the last frame, 0 while it is paused; eye, fwd: where the lens is and
   * looks (what it cannot see is left out); care: the suction (churn 0..1 at port), if any.
   */
  update(fluid, dt, eye = null, fwd = null, care = null) {
    const w = this.wall;
    if (this._of !== fluid) this._begin(fluid);
    if (!fluid.wet && !this.damp) { this.mesh.visible = false; w.uWet.value = 0; w.uGel.value = 0; this.mucus.mesh.visible = false; return; }
    this._follow(fluid, dt || 0, eye, fwd, care);
    this._pace(fluid, dt || 0, eye);
    w.uTime.value = (w.uTime.value + this.pace * (dt || 0)) % LOOPS;
    w.uWave.value = (w.uWave.value + TURNS * this.pace * (dt || 0)) % TURN;
    if (care && care.port) w.uChurn.value.set(...care.port, care.churn); else w.uChurn.value.w = 0;
    w.uWet.value = this.damp ? 1 : 0;
    w.uGel.value = this.gelled ? 1 : 0;
    if (this.gelled) this.mucus.update(fluid, this.gel, this.joints, care, this.clot); else this.mucus.mesh.visible = false;
    this.nv = 0; this.ni = 0; this.parts = []; this._eye = eye; this._fwd = fwd;
    const { first, count } = fluid.grid;
    for (let b = 0; b < first.length; b++) if (this._any(first[b], count[b]) && (!eye || within(fluid.grid, b, eye, fwd))) this._branch(fluid, b);
    const g = this.geometry;
    this.mesh.visible = this.ni > 0;
    if (!this.ni) return;
    if (eye) this._sort();
    upload(g, this.nv, this.ni);
  }

  /** One strip or face is done: how far from the lens its middle lies, and which of the triangles are its own. */
  _part(from, x, y, z) { const e = this._eye; if (e) this.parts.push({ mm: (x - e[0]) ** 2 + (y - e[1]) ** 2 + (z - e[2]) ** 2, from, to: this.ni }); }

  /** The furthest is drawn first: milky fluid close by hides what lies beyond it. */
  _sort() {
    const ix = this.geometry.index.array, was = ix.slice(0, this.ni);
    let n = 0;
    for (const { from, to } of this.parts.sort((a, b) => b.mm - a.mm)) { ix.set(was.subarray(from, to), n); n += to - from; }
  }

  /** A new run's fluid: drawn from the start as it lies there, without a lag. */
  _begin(fluid) {
    const n = fluid.v.length;
    this._of = fluid; this.damp = false;
    this.v = Float64Array.from(fluid.v); // mm3 in each slice, as drawn
    this.lv = new Float64Array(n);    // and the level that makes
    this.f = new Float64Array(n);     // 0 empty, 1 full
    this.speed = new Float64Array(n);
    this.trail = new Float64Array(n); // 0..1, how wet the wall was left
    this.pool = new Float64Array(n);  // 0 a film on the wall, 1 a pool with a surface of its own
    this.stir = new Float64Array(n);  // 0..1, how much it has been stirred
    this.gel = Float64Array.from(fluid.gel); // mm3 of thick mucus in each slice, as drawn
    this.coat = new Float64Array(n);  // 0..1, how much of it sticks to the wall round about
    this.clot = new Float64Array(n);  // 0..1, how much of that is clot
    this.stain = Float64Array.from(fluid.v, (_, i) => fluid.blood(i)); // 0..1, the share of blood in what has been left on the wall
    this.splash = new Float64Array(n); // 0..1, how wet the wall is all round (the throat only)
    this.gelled = false; this.gore = 0;
    this.tug = 0;
    this.falls = new Float64Array(n); // mm/s, how fast its level changes
    this.wave = new Float64Array(n);  // mm, how high the waves stand on it
    this.high = new Float64Array(n);  // the same, but drawn to one height where airways meet
    this.at = new Float64Array(n);    // where that surface stands: at its level, or on the way to where it meets the next one's
    this.ends = fluid.grid.first.map(() => ({ y0: 0, w0: 0, full0: 0, much0: 1, h0: 0, y1: 0, w1: 0, full1: 0, much1: 1, h1: 0 }));
    if (!this.wall.uFluid.value || this.wall.uFluid.value.image.height !== n) {
      if (this.wall.uFluid.value) this.wall.uFluid.value.dispose();
      const t = new THREE.DataTexture(new Float32Array(n * TEXELS * 4), TEXELS, n, THREE.RGBAFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter;
      this.wall.uFluid.value = t;
    }
    const { cells } = fluid.grid, u = this.material.uniforms.uPlaces;
    if (this._placed === cells) return;
    this._placed = cells;
    if (u.value) u.value.dispose();
    const d = new Float32Array(n * PLACES * 4), B = fluid.sdf.airway.branches, throat = B.length + 1;
    // which airways end their fluid in a face across them: the steep and the narrow
    this.faced = new Uint8Array(n);
    fluid.grid.first.forEach((i0, b) => { const i1 = i0 + fluid.grid.count[b]; if (cells[i0].steep || Math.max(cells[i0].r, cells[i1 - 1].r) <= NARROW) this.faced.fill(1, i0, i1); });
    this.joints = jointsOf(fluid, this.faced);
    cells.forEach((c, i) => {
      const { mm, length, before, from, bore } = this.joints[c.branch], b = B[c.branch] || { start: c.c, end: c.c }, a = before < 0 ? c.a : cells[before].a;
      d.set([...c.c, c.r, ...c.a, a[2], mm, mm + length, a[0], a[1], ...b.start, c.branch === throat ? -1 : from > 0 ? cells[before].r + SPARE : 0, ...b.end, bore + SPARE], PLACES * 4 * i);
    });
    u.value = new THREE.DataTexture(d, PLACES, n, THREE.RGBAFormat, THREE.FloatType);
    u.value.minFilter = u.value.magFilter = THREE.NearestFilter; u.value.needsUpdate = true;
  }

  /** Bring what is drawn after the model, and tell the wall. */
  _follow(F, dt, eye, fwd, care) {
    if (F.grid.runs.length) this._splash(F, dt, eye, fwd, care);
    const { cells } = F.grid, n = cells.length, k = 1 - Math.exp(-dt / LAG), slow = 1 - Math.exp(-dt / 0.4), dry = Math.exp(-dt / DRIES), T = this.wall.uFluid.value.image.data;
    let damp = false, gelled = false, gore = 0, splashed = 0;
    for (let i = 0; i < n; i++) {
      const c = cells[i], v = (this.v[i] += (F.v[i] - this.v[i]) * k);
      if (F.gelled || this.gelled) {
        this.gel[i] += (F.gel[i] - this.gel[i]) * k;
        if (this.gel[i] < 0.05 && F.gel[i] === 0) this.gel[i] = 0;
        this.coat[i] = Math.max(this.coat[i] * Math.exp(-dt * (0.01 + 0.9 * F.stir[i])), smoothstep(0, 14, this.gel[i]));
        if (this.coat[i] < 0.01) this.coat[i] = 0; else gelled = true;
      }
      if (F.bloody || this.gore) {
        if (F.gel[i] > 0) this.clot[i] = F.clotted(i);
        // the wall takes the colour of what runs over it at once, and gives it up as clearer fluid washes it
        const b = F.blood(i), s = this.stain[i];
        this.stain[i] = b > s ? s + (b - s) * k : Math.max(b, s * Math.exp(-dt * (F.v[i] > 1 ? 0.03 + 1.2 * F.stir[i] + 0.02 * Math.abs(F.speed[i]) : 0.008)));
        if (this.stain[i] < 1e-4) this.stain[i] = 0;
        if (this.stain[i] > 0 || this.clot[i] > 0) gore = 1;
      }
      const g = this.gel[i], lv = F._level(i, v + g);
      if (dt > 0) this.falls[i] += ((v > 1 ? Math.min(20, Math.abs(lv - this.lv[i]) / dt) : 0) - this.falls[i]) * slow;
      this.f[i] = (v + g) / c.full; this.lv[i] = lv;
      this.stir[i] += (F.stir[i] - this.stir[i]) * k;
      this.speed[i] += (F.speed[i] - this.speed[i]) * k;
      this.trail[i] = Math.max(this.trail[i] * dry, smoothstep(1, 12, v));
      if (this.trail[i] > 0.02 || this.splash[i] > 0.02 || v > 0.2) damp = true;
      if (this.splash[i] > 0) splashed = 1;
    }
    this.gelled = gelled; this.gore = gore; this.wall.uGore.value = Math.max(gore, splashed);
    this.damp = damp || gelled;
    for (let i = 0; i < n; i++) {
      const c = cells[i];
      this.pool[i] = this.runs(F, i) || (c.steep && this.f[i] < 0.1) ? 0 : smoothstep(Math.min(0.7, 0.25 * c.r), Math.min(1.8, 0.6 * c.r), this.lv[i] - F.floor[i]);
      // the waves: as high as the airway and the depth allow, where it is stirred, runs fast or is falling; next to none under the roof
      const stirred = Math.max(this.stir[i], 0.6 * smoothstep(8, 70, Math.abs(this.speed[i])), 0.75 * smoothstep(0.3, 7, this.falls[i]));
      this.wave[i] = this.pool[i] * Math.min(HIGH * c.r, SHALLOW * Math.max(0, this.lv[i] - F.floor[i])) * (0.08 + 0.92 * stirred) * (1 - smoothstep(0.8, 0.98, this.f[i]));
    }
    this._meet(F);
    for (let i = 0; i < n; i++) {
      const c = cells[i], v = this.v[i], f = this.f[i], o = i * TEXELS * 4, wall = Math.min(c.deep, c.r), runs = this.runs(F, i);
      // where the surface stands: a plane, as its direction and place. Film is given a footing up the wall to run in
      const foot = Math.min(1, 0.3 * c.r);
      if (runs || (c.steep && f < 0.1)) {
        const off = wall - Math.max(foot, F.film(i));
        T[o] = c.low[0]; T[o + 1] = c.low[1]; T[o + 2] = c.low[2]; T[o + 3] = c.c[0] * c.low[0] + c.c[1] * c.low[1] + c.c[2] * c.low[2] + off;
      } else {
        T[o] = 0; T[o + 1] = 1; T[o + 2] = 0; T[o + 3] = -Math.max(this.at[i], foot - (c.c[1] + c.low[1] * wall));
      }
      const m = i * 3;
      T[o + 4] = 1 - Math.exp(-v / c.h / 2.5); T[o + 5] = this.speed[i]; T[o + 6] = this.trail[i]; T[o + 7] = this.pool[i];
      T[o + 8] = F.v[i] > 0.01 ? clamp(F.mix[m + 1] / F.v[i], 0, 1) : 0; T[o + 9] = F.v[i] > 0.01 ? clamp(F.mix[m + 2] / F.v[i], 0, 1) : 0; T[o + 10] = this.pool[i] * (!this.faced[i] ? 1 - smoothstep(0.8, 0.97, f) : c.steep ? 0 : 1 - smoothstep(0.3, 0.5, f)); // (a face has an edge of its own)
      T[o + 11] = this.faced[i] ? 0 : this.high[i];
      T[o + 12] = this.coat[i]; T[o + 13] = c.a[0]; T[o + 14] = c.a[1]; T[o + 15] = c.a[2];
      T[o + 16] = this.clot[i]; T[o + 17] = this.stain[i]; T[o + 18] = this.splash[i];
    }
    this.wall.uFluid.value.needsUpdate = true;
  }

  /** What a jet wets all round ahead of the lens: the throat, the larynx with its cords, and the top of the trachea. */
  _splash(F, dt, eye, fwd, care) {
    const { cells } = F.grid, dries = Math.exp(-dt / DRIES), jet = eye && fwd && care && care.going && care.slice >= 0 && dt > 0 ? smoothstep(0, 0.5, care.jet) : 0;
    cells.forEach((c, i) => {
      if (this.splash[i] > 0) this.splash[i] = this.splash[i] < 0.01 ? 0 : this.splash[i] * dries;
      const far = F.above(i) ? 0 : c.branch === 0 ? (c.k + 0.5) * c.h : 99;
      if (jet === 0 || far > SPLASH) return;
      const ahead = (c.c[0] - eye[0]) * fwd[0] + (c.c[1] - eye[1]) * fwd[1] + (c.c[2] - eye[2]) * fwd[2];
      this.splash[i] = Math.max(this.splash[i], jet * smoothstep(-6, 0, ahead) * smoothstep(SPLASH, 0.6 * SPLASH, ahead) * smoothstep(SPLASH, 0, far));
    });
  }

  /**
   * How fast the fluid's own time goes, from what it is doing within sight of the lens: quick to rise when it is
   * stirred, slower to fall as it settles.
   */
  _pace(F, dt, eye) {
    const { cells } = F.grid;
    let to = PACE.still;
    for (let i = 0; i < cells.length; i++) {
      if (this.v[i] < 1) continue;
      const c = cells[i].c;
      if (eye && Math.abs(c[0] - eye[0]) + Math.abs(c[1] - eye[1]) + Math.abs(c[2] - eye[2]) > SEEN) continue;
      const falls = Math.max(smoothstep(0.03, 0.5, this.falls[i]), smoothstep(6, 40, Math.abs(this.speed[i])) * smoothstep(4, 40, this.v[i]));
      to = Math.max(to, PACE.still + (PACE.falling - PACE.still) * falls, PACE.still + (PACE.stirred - PACE.still) * smoothstep(0.08, 0.5, this.stir[i]));
    }
    this.pace += (to - this.pace) * (1 - Math.exp(-dt / (to > this.pace ? 0.15 : 0.9)));
  }

  /** How far the waves lift a bubble (mm), and how far its place is off the surface as drawn. */
  lifts(q) {
    const F = this._of;
    if (!F || !q.pool) return 0;
    const { cells, first, count } = F.grid, i0 = first[q.b], i = i0 + clamp(Math.floor(q.s / cells[i0].h), 0, count[q.b] - 1);
    return this.faced[i] ? Math.min(0, this.at[i] - this.lv[i]) : this.high[i] * waveAt(q.pos[0], q.pos[2], this.wall.uWave.value);
  }

  /** As AirwayFluid.runs, for the fluid as drawn. */
  runs(F, i) {
    const c = F.grid.cells[i];
    return c.steep && c.below >= 0 && this.f[i] < 0.5 && this.f[c.below] < 0.9;
  }

  _any(i0, n) { for (let i = i0; i < i0 + n; i++) if (this.v[i] > 1) return true; return false; }

  _branch(F, b) {
    const { cells, first, count } = F.grid, i0 = first[b], n = count[b], i1 = i0 + n - 1, J = this.joints[b];
    if (this.faced[i0]) { for (let i = i0; i <= i1; i++) this._faces(F, i); return; }
    // lines across it, at the ends and the middle of each slice. The surface runs on until it meets the roof: over a
    // slice that is full it is put out of sight above that
    const E = this.ends[b], h = cells[i0].h;
    const line = (s, past = 0) => { // s: mm along it; past: mm beyond its end
      const x = clamp(s / h - 0.5, 0, n - 1), i = i0 + Math.min(Math.floor(x), Math.max(0, n - 2)), j = Math.min(i + 1, i1), t = x - (i - i0), c = cells[i], d = cells[j], mid = (p, q) => p + (q - p) * t;
      const r = mid(c.r, d.r), { ws, we, own } = this._pull(b, s + past, r);
      const lv = mid(this.lv[i], this.lv[j]), full = mid(this._full(i), this._full(j));
      const cx = mid(c.c[0], d.c[0]) + c.a[0] * (s - (x + 0.5) * h), cy = mid(c.c[1], d.c[1]) + c.a[1] * (s - (x + 0.5) * h), cz = mid(c.c[2], d.c[2]) + c.a[2] * (s - (x + 0.5) * h);
      const off = clamp((-lv - cy) / c.low[1], -r, r) - 0.4 * r * full, end = own < 1 || s < 0.1 || s > n * h - 0.1;
      const k = kinds(F, i), q = kinds(F, j), dark = Math.min(1, 3 * mid(k.blood, q.blood)), near = this._ends(b, s, r, dark);
      let y = own * (cy + c.low[1] * off) - ws * (E.y0 + 0.4 * r * E.full0) - we * (E.y1 + 0.4 * r * E.full1);
      if (dark > 0) { // a stream of blood over a steep lip is not drawn down through the wall on its way to the next pool: that would leave a notch in it
        const floor = mid(F.floor[i], F.floor[j]), keep = floor + 0.4 * (lv - floor);
        y -= dark * Math.max(0, keep + y) * smoothstep(0, 0.6 * r, s - J.from) * smoothstep(0, 0.6 * r, J.length - s);
      }
      return {
        i: t < 0.5 ? i : j, pos: [cx + c.low[0] * off * own + c.a[0] * past, y, cz + c.low[2] * off * own + c.a[2] * past], side: c.side, up: c.low.map((u) => -u),
        half: (c.wide > c.r ? c.wide : Math.max(Math.sqrt(Math.max(0, r * r - off * off)), end ? r : 0.8 * r * full)) + SPARE, along: J.mm + s + past, speed: mid(this.speed[i], this.speed[j]),
        much: mid(this.pool[i], this.pool[j]) * near * (1 - smoothstep(0.35, 0.95, full)), full: own * full + ws * E.full0 + we * E.full1,
        wave: own * mid(this.wave[i], this.wave[j]) + ws * E.h0 + we * E.h1,
        mucus: mid(k.mucus, q.mucus), blood: mid(k.blood, q.blood), deep: Math.max(0, mid(Math.min(c.deep, c.r), Math.min(d.deep, d.r)) - off),
      };
    };
    const e = this._eye, all = [line(0)];
    const go = (from, to, past) => { // the next line, and finer ones on the way there if the lens is close
      const L = past ? line(from, to) : line(to), was = all[all.length - 1], a = cells[i0].a;
      if (e) {
        const x = [0, 1, 2].map((k) => e[k] - was.pos[k]), s = x[0] * a[0] + x[1] * a[1] + x[2] * a[2], long = L.along - was.along, off = Math.hypot(...x.map((y, k) => y - s * a[k]));
        if (off < FINE[2] + L.half && s > -FINE[2] && s < long + FINE[2]) {
          was.near = L.near = true;
          const m = Math.ceil(long / FINE[1]);
          for (let k = 1; k < m; k++) { const M = past ? line(from, to - long + (long * k) / m) : line(from + ((to - from) * k) / m); M.near = true; all.push(M); }
        }
      }
      all.push(L);
    };
    for (let k = 1; k <= 2 * n; k++) go(((k - 1) * h) / 2, (k * h) / 2, false);
    if (J.past > 0) for (const k of [0.5, 1]) go(n * h, k * J.past, true);
    // which way it faces: square to its own slope, which is next to none, however much the airway under it slants
    all.forEach((L, k) => {
      const p = all[Math.max(0, k - 1)].pos, q = all[Math.min(all.length - 1, k + 1)].pos, t = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], u = L.side;
      const n = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], l = Math.hypot(...n), up = n[0] * L.up[0] + n[1] * L.up[1] + n[2] * L.up[2];
      L.faces = l > 1e-6 && Math.abs(up) > 0.2 * l ? n.map((x) => (up < 0 ? -x : x) / l) : L.up;
    });
    for (let k = 1; k < all.length; k++) this._strip(all[k - 1], all[k], J.sisters, (all[k - 1].near && all[k].near) || cells[i0].wide > 20 ? FINE[0] : ACROSS);
  }

  /**
   * Where airways meet, their surfaces meet at one height, and each slopes from there to its own level: so fluid pours
   * from a full one into the next without a step. Only as far as their pools are joined: where one lies below the lip
   * of the other, that one's surface thins out at the lip, and the wall's shader shows it running over.
   */
  _meet(F) {
    const { cells, first, count } = F.grid, { lv, at, pool, ends } = this;
    at.set(lv); this.high.set(this.wave);
    for (let b = 0; b < first.length; b++) {
      const J = this.joints[b], E = ends[b], i0 = first[b], i1 = i0 + count[b] - 1;
      E.w1 = 0; E.much1 = 1;
      if (J.before < 0) { E.w0 = 0; E.much0 = 1; }
      if (J.after.length && (this.v[i1] > 1 || J.after.some((j) => this.v[j] > 1))) {
        const e = lv[i1], floor = F.floor[i1], own = this.faced[i1] ? 0 : pool[i1], r2 = cells[i1].r ** 2;
        let y = own * r2 * e, h = own * r2 * this.wave[i1], sum = own * r2, full = this._full(i1), spill = 0;
        for (const j of J.after) {
          const K = ends[cells[j].branch], sill = F.floor[j], lies = this.faced[j];
          const on = own * pool[j] * (lies ? 1 - smoothstep(1, 2.5, Math.abs(lv[j] - e)) : smoothstep(0, 0.8, Math.min(e, lv[j]) - Math.max(floor, sill)));
          if (!lies) { const w = on * cells[j].r ** 2; y += w * lv[j]; h += w * this.wave[j]; sum += w; E.w1 = Math.max(E.w1, on); full = Math.min(full, this._full(j)); }
          spill = Math.max(spill, (1 - on) * (1 - smoothstep(-0.5, 0.3, sill - e)));
          K.w0 = lies ? 0 : on; K.much0 = on + (1 - on) * (1 - smoothstep(-0.3, 0.5, lv[j] - floor));
        }
        E.y1 = sum > 0 ? y / sum : e; E.h1 = sum > 0 ? h / sum : 0; E.full1 = full; E.much1 = Math.max(E.w1, 1 - spill);
        for (const j of J.after) { const K = ends[cells[j].branch]; K.y0 = E.y1; K.h0 = E.h1; K.full0 = full; }
      } else for (const j of J.after) ends[cells[j].branch].w0 = 0;
      if (E.w0 > 0 || E.w1 > 0) for (let i = i0; i <= i1; i++) {
        const { ws, we, own } = this._pull(b, (cells[i].k + 0.5) * cells[i].h, cells[i].r);
        at[i] = own * lv[i] + ws * E.y0 + we * E.y1;
        this.high[i] = own * this.wave[i] + ws * E.h0 + we * E.h1;
      }
      // where the airway starts within the bore of the one before, or beside its sister's, fluid that stands in it alone
      // stands no higher than the lip of its own mouth
      if (this.faced[i0] && J.lip !== null && cells[i0].fall > 0) {
        const over = J.before < 0 ? 0 : pool[J.before] * smoothstep(-0.8, 0, at[J.before] - J.lip);
        for (let i = i0; i <= i1; i++) if (at[i] > J.lip) at[i] += (J.lip - at[i]) * (1 - over);
      }
    }
  }

  /** How far the surface of branch b, s mm along, is drawn to the height where it meets the airway before it (ws) and those after (we). */
  _pull(b, s, r) {
    const E = this.ends[b], J = this.joints[b];
    const ws = E.w0 * (1 - smoothstep(0, Math.max(2, r), s - J.from)), we = E.w1 * (1 - smoothstep(0.6 * r, 1.6 * r, J.length - s)) * (1 - ws);
    return { ws, we, own: 1 - ws - we };
  }

  /** And how much of it is left there, where it is not joined to them. dark: 0..1, blood hides what is under it, and would show a step there where clear fluid does not: it goes sooner. */
  _ends(b, s, r, dark = 0) {
    const E = this.ends[b], J = this.joints[b], less = (m) => m + (smoothstep(0.45, 1, m) - m) * dark;
    return (1 - (1 - less(E.much0)) * (1 - smoothstep(0, r * (1 + 0.8 * dark), s - J.from))) * (1 - (1 - less(E.much1)) * (1 - smoothstep(0, 0.5 * r * (1 + 2 * dark), J.length - s)));
  }

  /** 0..1 as slice i fills to the roof. */
  _full(i) { return smoothstep(0.93, 1, this.f[i]); }

  /** In a steep or narrow airway: a face where a slice that is more than half full meets one that is not. */
  _faces(F, i) {
    const { cells, links } = F.grid, c = cells[i], f = this.f[i], bottom = c.steep && c.below < 0;
    if (f < 0.5 && !(bottom && f > 0.1)) return;
    if (this.gel[i] > 0 && this.v[i] < 0.15 * c.full) return; // thick mucus, not fluid: the wall's shader draws it
    for (const l of c.links) {
      const j = links[l].a === i ? links[l].b : links[l].a, d = cells[j];
      if (this.f[j] >= 0.5 || (f >= 0.5 && j === c.below)) continue; // under fluid too, or where this one empties to
      if (f < 0.5 && d.c[1] > c.c[1]) continue;
      const way = links[l].a === i ? 1 : -1; // the air lies further down the branch, or back up it
      this._face(F, i, way, clamp(f - 0.5 + (d.branch === c.branch ? this.f[j] : 0), -0.45, d.branch === c.branch ? 1 : 0.55), this.faced[j] ? -1 : j);
    }
  }

  /** The face itself: at slices from the middle of slice i toward the air (way). pool: a slice beyond it that may hold a pool, or -1. */
  _face(F, i, way, at, pool = -1) {
    const c = F.grid.cells[i], { a, side, low, r } = c, tension = 1 - smoothstep(1.5, 3.1, r), J = this.joints[c.branch], along = (c.k + 0.5) * c.h;
    // no further up than the mouth of its own airway: a level face at its lip, a round one across it. And it rocks a little
    const mouth = J.lip === null ? 0 : J.mouth + 0.15 * r + (1 - tension) * (a[1] > 0.3 ? clamp((-J.lip - J.y0) / a[1] - J.mouth, -r, 1.5 * r) : 0);
    const turn = this.wall.uWave.value + 2 * c.branch, rocks = 0.16 * this.stir[i], t = Math.max(way * at * c.h, mouth - along) + 0.6 * rocks * r * Math.sin(1.25 * turn);
    const mx = c.c[0] + a[0] * t, my = c.c[1] + a[1] * t, mz = c.c[2] + a[2] * t, eye = this._eye;
    // where the mouth lies under the pool next to it, the surface is that pool's
    const clear = pool < 0 ? 1 : 1 - this.pool[pool] * smoothstep(-0.8, 0, this.at[pool] + my);
    if (clear < 0.02) return;
    let round = ROUND;
    if (eye) { // none that is behind the lens or too small to see, and less fine the further off
      const x = mx - eye[0], y = my - eye[1], z = mz - eye[2], mm = Math.hypot(x, y, z), f = this._fwd;
      if (mm > SEEN || (f && x * f[0] + y * f[1] + z * f[2] < -0.3 * mm - r)) return;
      round = mm < 8 * r ? ROUND : mm < 20 * r ? ROUND / 2 : ROUND / 4;
    }
    if (this.nv + RINGS.length * round + 1 > VERTS) return;
    // the way it faces: up where gravity rules, along the airway where surface tension does, or where the airway lies so
    // flat that a level face would never reach across it
    let nx, ny, nz, na = 0;
    for (let w = 0.12 + tension; na < 0.6 && w < 9; w += 0.1) {
      nx = way * a[0] * w + rocks * Math.cos(turn); ny = way * a[1] * w - (1 - tension); nz = way * a[2] * w + rocks * Math.sin(1.75 * turn);
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      na = way * (nx * a[0] + ny * a[1] + nz * a[2]);
    }
    const climb = (0.10 + 0.25 * tension) * r;
    const from = this.ni, ns = nx * side[0] + ny * side[1] + nz * side[2], nw = nx * low[0] + ny * low[1] + nz * low[2];
    const ix = this.geometry.index.array, { mucus, blood } = kinds(F, i), speed = this.speed[i], step = ROUND / round;
    const middle = this._vertex(mx, my, mz, nx, ny, nz, 0, 2, speed, clear, mucus, blood, i, 2 * r, null, this.stir[i]);
    let was = -1;
    for (const s of RINGS) {
      const v0 = this.nv, up = climb * s ** 4, lean = (4 * climb * s ** 3 * na) / r, R = 1 + 0.12 * s ** 8;
      for (let k = 0; k < round; k++) {
        const cos = COS[k * step], sin = COS[(k * step + 0.75 * ROUND) % ROUND], u = cos * r * s, w = sin * r * s;
        const z = way * (clamp(-(u * ns + w * nw) / na, -1.6 * r, 1.6 * r) + up);
        // the edge turns up along the wall, which hides the last of it
        const px = nx - (side[0] * cos + low[0] * sin) * lean, py = ny - (side[1] * cos + low[1] * sin) * lean, pz = nz - (side[2] * cos + low[2] * sin) * lean, l = Math.hypot(px, py, pz);
        this._vertex(mx + a[0] * z + (side[0] * u + low[0] * w) * R, my + a[1] * z + (side[1] * u + low[1] * w) * R, mz + a[2] * z + (side[2] * u + low[2] * w) * R,
          px / l, py / l, pz / l, 0, 2 + s, speed, clear, mucus, blood, i, 2 * r, null, this.stir[i]);
      }
      for (let k = 0; k < round; k++) {
        const next = (k + 1) % round, p = v0 + k, q = v0 + next;
        if (was < 0) { ix[this.ni++] = middle; ix[this.ni++] = p; ix[this.ni++] = q; continue; }
        ix[this.ni++] = was + k; ix[this.ni++] = p; ix[this.ni++] = was + next; ix[this.ni++] = was + next; ix[this.ni++] = p; ix[this.ni++] = q;
      }
      was = v0;
    }
    this._part(from, mx, my, mz);
  }

  _vertex(x, y, z, nx, ny, nz, along, across, speed, much, mucus, blood, slice, deep, planes = null, wave = 0) {
    const { pos: P, nor: N, flow: A, body: B, ends: E } = this._to, v = this.nv++, v3 = 3 * v, v4 = 4 * v;
    P[v3] = x; P[v3 + 1] = y; P[v3 + 2] = z; N[v3] = nx; N[v3 + 1] = ny; N[v3 + 2] = nz;
    A[v4] = along; A[v4 + 1] = across; A[v4 + 2] = speed; A[v4 + 3] = much;
    B[v4] = mucus; B[v4 + 1] = blood; B[v4 + 2] = slice; B[v4 + 3] = deep;
    E[v4 + 3] = wave;
    for (let k = 0; k < 3; k++) { const q = planes && planes[k]; E[v4 + k] = q ? q[0] * x + q[1] * y + q[2] * z - q[3] : 99; }
    return v;
  }

  _strip(A, B, planes, across) {
    if (Math.max(A.much, B.much) <= 0 || Math.min(A.full, B.full) > 0.99 || this.nv + 2 * across > VERTS) return;
    const ix = this.geometry.index.array, v0 = this.nv, from = this.ni;
    for (let e = 0, L = A; e < 2; e++, L = B) for (let k = 0; k < across; k++) {
      const x = (2 * k) / (across - 1) - 1, w = x * L.half;
      this._vertex(L.pos[0] + L.side[0] * w, L.pos[1] + L.side[1] * w, L.pos[2] + L.side[2] * w, L.faces[0], L.faces[1], L.faces[2], L.along, x, L.speed, L.much, L.mucus, L.blood, L.i, L.deep, planes, L.wave);
    }
    for (let k = 0; k < across - 1; k++) {
      const a = v0 + k, b = a + across;
      ix[this.ni++] = a; ix[this.ni++] = b; ix[this.ni++] = a + 1; ix[this.ni++] = a + 1; ix[this.ni++] = b; ix[this.ni++] = b + 1;
    }
    this._part(from, (A.pos[0] + B.pos[0]) / 2, (A.pos[1] + B.pos[1]) / 2, (A.pos[2] + B.pos[2]) / 2);
  }
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The shares of mucus and blood in slice i. */
function kinds(F, i) { const all = Math.max(F.v[i], 1e-6); return { mucus: F.mix[i * 3 + 1] / all, blood: F.mix[i * 3 + 2] / all }; }
/** Whether the lens at p, looking along f, can see anything of branch b. */
function within({ cells, first, count }, b, p, f) {
  const c = cells[first[b] + (count[b] >> 1)], half = (count[b] * c.h) / 2 + c.wide;
  const x = c.c[0] - p[0], y = c.c[1] - p[1], z = c.c[2] - p[2];
  return Math.hypot(x, y, z) < SEEN + half && (!f || x * f[0] + y * f[1] + z * f[2] > -half);
}
/**
 * For each branch: how far from the top of the trachea it starts (mm); the last slice of the airway before it and the
 * first of those after it; how far along its own axis that airway's bore reaches (from); its own bore at its end, and how
 * far its surface goes on past that (past); and the planes between it and its sisters (a unit vector into it and a
 * distance), but for those whose fluid ends in a face. And its mouth: how far along its axis that lies (mm), and the
 * height of the lowest point of its lip, over which it spills (null at the top of the trachea). The runs of the throat
 * (slices.js) come after the branches: of those only the larynx is joined to another, end to end with the trachea.
 */
function jointsOf({ grid, sdf }, faced) {
  const { cells, links, first, count, runs } = grid, B = sdf.airway.branches, mm = arcStarts(sdf), larynx = first[B.length + 2] + count[B.length + 2] - 1;
  const plain = { mouth: 0, lip: null, before: -1, after: [], from: 0, past: 0, sisters: [], bore: 99 };
  const after = (j) => cells[j].links.map((l) => links[l]).filter((l) => l.a === j && cells[l.b].branch !== cells[j].branch).map((l) => l.b);
  return [...B.map((b, i) => {
    const flat = Math.max(0.4, Math.hypot(b.dir[0], b.dir[2])); // (the surface is level: it goes less far along a slanting axis)
    const i0 = first[i], i1 = i0 + count[i] - 1, up = cells[i0].links.map((l) => links[l]).find((l) => l.b === i0), before = i > 0 ? up.a : runs.length ? larynx : -1;
    const sisters = before < 0 ? [] : after(before).filter((j) => j !== i0 && !faced[j]).map((j) => {
      const m = b.dir.map((x, k) => x - cells[j].a[k]), l = Math.hypot(...m) || 1, u = m.map((x) => x / l);
      return [...u, dot(u, b.start)];
    });
    const { mouth, lip } = i === 0 ? { mouth: 0, lip: null } : mouthOf(sdf, i, cells[i0]), on = after(i1);
    return { mouth, lip, y0: b.start[1], mm: mm[i], length: b.length, before, after: on, from: i === 0 ? 0 : (cells[before].r + SPARE) / flat, bore: cells[i1].r, past: on.length ? (cells[i1].r + SPARE) / flat : 0, sisters: sisters.slice(0, 3) };
  }), ...runs.map(({ length }, k) => ({ ...plain, y0: cells[first[B.length + k]].c[1], mm: k < 2 ? 0 : -length, length, past: k === 1 ? SHUT : 0, after: k === 2 ? [0] : [] }))];
}
/**
 * The mouth of branch i: going down its wall on every side, the last point that still lies within the bore of the airway
 * before it, or of a sister. Their mean place along the axis, and the height of the lowest.
 */
function mouthOf(sdf, i, { side, low, r }) {
  const b = sdf.airway.branches[i], up = sdf.parentIdx[i], beside = [up, ...sdf.airway.branches.map((_, j) => j).filter((j) => j !== i && sdf.parentIdx[j] === up)];
  let sum = 0, lip = Infinity;
  for (let k = 0; k < 16; k++) {
    const c = 0.97 * r * Math.cos((k * Math.PI) / 8), d = 0.97 * r * Math.sin((k * Math.PI) / 8), at = (s) => b.start.map((x, m) => x + b.dir[m] * s + side[m] * c + low[m] * d);
    let s = Math.min(0.8 * b.length, 4 * r + sdf.r0[up]);
    while (s > 0 && !beside.some((j) => sdf.capsule(j, at(s)) < 0)) s -= 0.25;
    sum += s; lip = Math.min(lip, -at(s)[1]);
  }
  return { mouth: sum / 16, lip };
}
/** How far from the top of the trachea each branch starts, mm (as mesh.js counts it). */
function arcStarts(sdf) {
  const B = sdf.airway.branches, at = [];
  B.forEach((b, i) => { const p = sdf.parentIdx[i]; at[i] = p < 0 ? 0 : at[p] + B[p].length; });
  return at;
}
