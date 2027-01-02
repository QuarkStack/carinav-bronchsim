// The balloon blocker and its catheter (scope/balloon.js), for the picture alone, in the same scene as the wall: a tube from the
// mouth of the working channel to the balloon, and the balloon.
//
// In: Balloon.readout() (state, ml, target, mm, at, dir, seal, stretch), the run's LensCare (its clock t, its fluid, tipR), the
// fluid as drawn (water-surface.js: stain, trail) and the pose of the lens. All of it is read, none of it written. Lengths in mm in
// the airway's own coordinates, times in s of the run.
// Out: two meshes, catheter and skin, opaque, writing depth. Their geometry never changes: a vertex holds the number of its ring and
// its turn round it, and each frame the place, radius and normal of every ring go to the vertex shader as uniforms.
//
// Where it lies: s is the distance along the middle of the airway from the balloon's centre, toward the lens (under 0: beyond it).
// The catheter leaves the channel straight ahead, turns onto that line and is kept off the wall by the distance field.
// How large it is: as wide as the airway lets a balloon of that seal be, as long as its volume then makes it, and never longer than
// there is room between the carina ahead and the mouth of its own airway behind. A lens that comes close presses its near end in.
//
// State, for the picture only: how far the catheter has run out, how slack the skin is, how much blood is on both. It is stepped by
// the run's clock, so it stands still while the run is paused, and starts afresh with another run or a clock that goes back. What is
// uneven comes from the noise lattice of the wall's shader, at places fixed on the skin or in the airway; there are no random numbers.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE, NOISE } from './airway-material.js';
import { HEAVE } from '../anatomy/heave.js';
import { GIVES } from '../anatomy/squeeze.js';
import { CLOUD, OPAQUE, solid } from './cloud.js';
import { BALLOON } from '../scope/balloon.js';
import { add, addScaled, clamp, cross, dot, len, norm as unit, scale, sub, smoothstep as smooth } from '../math.js';

const TUBE = BALLOON.catheterMm.value / 2; // mm, radius of the catheter
const PORT = 0.55;       // the mouth of the channel, this share of the tip's radius to the right of the lens (lens-care.js)
const SKIN = 0.80;       // mm, radius of the empty balloon drawn tight,
const LOOSE = 0.20;      // mm, and how far its folds stand out from that when it is slack
const NECK_MM = 0.76;    // mm, radius of the neck that holds each end of it on the catheter
const BAND = 1.0;        // mm, length of that neck, which runs out to nothing on the catheter
const SLEEVE = 3.4;      // mm, half the length of the empty balloon
const TIP = 0.9;         // mm, the catheter goes on this far past the empty balloon
const HALF = 8;          // mm, half the length of a filled one, at the most
const AHEAD = [1.8, 3.2]; // mm, its near end stays this far in front of a lens that is 4 mm from its centre, and of one that is 7 mm or more
const GAPS = 0.72;       // how wide one is that does not seal at all, as a share of the airway
const OFF = 0.04;        // mm between it and the wall it touches
const SPARE = 0.07;      // mm between the catheter and a wall,
const SPREAD = 5.5;      // mm, and how far to either side of such a place the catheter bends away from it
const STEP = 0.5;        // mm between the points kept of the middle of the airway
const LONG = 95;         // mm of it kept, back from the balloon
const ROOM = 10;         // mm to either side of the centre for which the room there is kept, every quarter of a mm
const RUNS_S = 0.4, BACK_S = 0.3;   // s, the catheter running out to its place, and back in
const COMES_S = 0.35, GOES_S = 20;  // s, blood coming onto it (to a third short of all), and thinning out again (all of it)
const SEEN = 70;         // mm: a balloon further from the lens than this is not drawn
const TUBES = 48, TURN = 28;        // rings of the catheter, points round each
const INTO = 1.2;        // mm it goes on inside the balloon's neck
const NECK = 4, FOOT = 3, NEAR = 16, BODY = 4, FAR = 7, END = 6, SKINS = NECK + FOOT + NEAR + BODY + FAR + END, ROUND = 40; // rings of the balloon, from the lens on, and points round each
const LEG = 26, STEPS = 8;          // points along the catheter's first bend; steps in which it is laid against a wall
const WETS = [0.5, 3, 6, 9, 13, 18, 25, 35]; // mm from the balloon's neck: where the catheter is asked for blood

const vertexShader = /* glsl */ `
${FISHEYE}
${HEAVE}
uniform vec4 uMid[RINGS];  // the middle of each ring, and its radius
uniform vec4 uSide[RINGS]; // the way to its first point, and how far the surface there faces out from the axis
uniform vec4 uWay[RINGS];  // the way on along the axis, and how far the surface faces that way
uniform vec4 uMore[RINGS]; // mm along; how deep its pleats are, a share of its radius; how much blood; how far along the skin, 0..1
varying vec3 vWorld;
varying vec3 vOut;  // the way it faces
varying vec3 vMid;  // the axis beside it
varying vec3 vWay;  // and the way that runs
varying vec4 vAt;   // its turn (rad), mm along, mm from the axis, how far along the skin
varying float vRed;
void main() {
  int i = int(position.x + 0.5);
  vec4 m = uMid[i], s = uSide[i], w = uWay[i], q = uMore[i];
  float a = 6.2831853 * position.y, ca = cos(a), sa = sin(a);
  vec3 b = cross(w.xyz, s.xyz), e = ca * s.xyz + sa * b, r = ca * b - sa * s.xyz;
  // pleats: lengthwise, uneven, closing again after one turn
  float u = 5.0 * a + 1.1 * sin(2.0 * a + 0.7) + 0.6 * q.x, v = 3.0 * a + 0.9 * q.x + 2.0;
  float by = q.y * (0.6 * cos(u) + 0.4 * cos(v) - 1.0), dby = -q.y * (0.6 * sin(u) * (5.0 + 2.2 * cos(2.0 * a + 0.7)) + 1.2 * sin(v));
  float R = m.w * (1.0 + by);
  vOut = (e - r * (dby / (1.0 + by))) * s.w + w.xyz * w.w;
  vWorld = m.xyz + e * R; vMid = m.xyz; vWay = w.xyz; vAt = vec4(a, q.x, R, q.w); vRed = q.z;
  gl_Position = fisheye((viewMatrix * vec4(heaved(vWorld), 1.0)).xyz);
}`;

const HEAD = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform vec3 uBeam;
uniform vec3 uLamp;    // from the lens to the nearer of the scope's two lights
uniform float uGain;
uniform float uD0;
uniform float uUnder;  // the lens under water, 0..1
uniform float uTime;
uniform sampler3D uNoise;
varying vec3 vWorld;
varying vec3 vOut;
varying vec3 vMid;
varying vec3 vWay;
varying vec4 vAt;
varying float vRed;
${NOISE}
${CLOUD}
${OPAQUE}
// the two lights mirrored in a wet surface that faces n: sharp, and a softer sheen round it
vec2 mirrored(vec3 n, vec3 toL, vec3 l, float sharp) {
  float a = max(dot(n, normalize(l + normalize(toL + uLamp))), 0.0), b = max(dot(n, normalize(l + normalize(toL - uLamp))), 0.0);
  return vec2(pow(max(a, 0.0), sharp) + 0.75 * pow(max(b, 0.0), sharp), pow(max(a, 0.0), 0.12 * sharp) + 0.75 * pow(max(b, 0.0), 0.12 * sharp));
}
// the catheter's plastic d mm from the lens, pale, letting light a little way in, on something round whose axis runs the way of along, where it faces n
vec3 plastic(vec3 n, vec3 l, vec3 toL, vec3 along, float d, out float sunny) {
  vec3 across = toL + 0.55 * uLamp; // (the nearer of the lights stands over the lens, so it is brightest above and dark below)
  across -= along * dot(across, along);
  sunny = dot(n, across / max(length(across), 1e-3)); // 1 on the line along it that faces the light, 0 and under where it is turned away
  vec3 c = mix(vec3(0.87, 0.745, 0.565), vec3(0.68, 0.515, 0.315), smoothstep(1.0, 8.0, d));
  c *= (0.11 + 0.89 * pow(max(0.26 + 0.74 * sunny, 0.0), 1.7)) * mix(0.55, 1.0, smoothstep(0.02, 0.70, dot(n, l)));
  return c + vec3(0.070, 0.024, 0.014) * (1.0 - smoothstep(-0.2, 0.7, sunny)); // (the lit wall round it lights its sides)
}
// blood in a film so thick (0 none, 1 as much as hides what it lies on) over the colour c
vec3 filmed(vec3 c, float t, float nl) {
  c *= exp(-t * vec3(0.55, 6.5, 6.0));
  vec3 body = mix(vec3(0.33, 0.0078, 0.0120), vec3(0.215, 0.0052, 0.0085), smoothstep(0.45, 1.15, t));
  return mix(c, body * (0.14 + 0.86 * nl * (0.55 + 0.45 * nl)), smoothstep(0.10, 0.80, t));
}`;

const tubeFragment = /* glsl */ `${HEAD}
#define PITCH 0.38
void main() {
  float per = fwidth(vAt.y) / PITCH; // rings in one point of the picture
  vec3 toL = uLight - vWorld;
  float d = length(toL);
  vec3 l = toL / max(d, 1e-2), n = normalize(vOut + 1e-5), along = normalize(vWay + 1e-5), over = l - along * dot(l, along);
  float rim = dot(n, over / max(length(over), 1e-3)); // 1 along the middle of what is seen of it, 0 at its edges
  float fall = uGain * mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam))) / (d * d + uD0 * uD0), blur = 1.0 - smoothstep(1.2, 4.5, d);
  float groove = 0.0, gloss = 1.0, rib = 0.6, shade = 1.0;
#if DETAIL > 0
  // fine rings across it, with what it has been in caught between them
  float turn = 6.2831853 * vAt.y / PITCH, seen = (1.0 - smoothstep(0.20, 0.50, per)) * (1.0 - 0.4 * blur);
  vec4 f = vslope(vWorld * 1.7 + 5.0);
  groove = seen * smoothstep(0.45, 1.0, 0.5 - 0.5 * cos(turn)); rib += 0.4 * seen * sin(turn);
  n = tilted(n, seen * 0.17 * sin(turn) * along + 0.10 * (1.0 - blur) * f.xyz, 0.6);
  shade = 0.93 + 0.12 * f.w; gloss = 0.45 + 1.1 * f.w;
#endif
  float nl = clamp(dot(n, l), 0.0, 1.0), lit = mix(lamped(fall), evened(fall), 0.80), sunny;
  vec3 c = plastic(n, l, toL, along, d, sunny) * shade * mix(vec3(1.0), vec3(0.66, 0.53, 0.42), 0.36 * groove);
  float red = 0.0;
  if (vRed > 0.01) { // blood on it: in patches, most of it underneath, a little held between the rings; less where it has just left the channel
    float lies = 0.60 * vnoise(vWorld * 0.70 + 31.0) + 0.40 * vnoise(vWorld * 1.9 + 8.0);
    red = vRed * (1.60 * lies + 0.42 * vOut.y + 0.07 * groove) - 0.86 + 0.16 * vRed - 0.30 * (1.0 - smoothstep(1.5, 6.0, d));
    red = smoothstep(0.0, 0.09 + 0.25 * blur, red) * clamp(0.26 + 1.1 * red, 0.0, 1.1); // (it ends in an edge, not in a pink wash)
  }
  if (red > 0.01) c = filmed(c, red, smoothstep(0.0, 0.9, sunny) * mix(0.5, 1.0, nl));
  c += vec3(0.50, 0.23, 0.155) * 0.30 * pow(max(1.0 - nl, 0.0), 4.0) * smoothstep(0.1, 0.9, sunny) * (1.0 - uUnder); // wet: seen along it, it mirrors the lit wall
  c *= lit;
  vec2 shine = mirrored(n, toL, l, mix(300.0, 14.0, blur)); // (out of focus it is broad and faint)
  float streak = mix(0.34, 0.16, blur) * rib * pow(max(sunny, 0.0), mix(70.0, 18.0, blur)); // (each ring of it mirrors the light a little: a broken line of glints along it)
  c += vec3(1.0, 0.96, 0.91) * (mix(1.1, 0.16, blur) * shine.x + 0.10 * (1.0 - blur) * shine.y + streak) * gloss * lamped(fall) * (1.0 - uUnder);
  c *= mix(vec3(1.0), vec3(0.80, 0.66, 0.60), uUnder); // (under water the reds deepen, as on the wall)
  float a = mix(1.0, smoothstep(0.0, 0.05 + 0.40 * blur, rim), smoothstep(0.35, 0.75, blur)) * smoothstep(0.12, 0.35, d); // out of focus beside the lens: its edges go soft
  if (a < 0.03) discard;
  gl_FragDepth = a > 0.85 ? gl_FragCoord.z : 1.0; // (and what is drawn after it shows right up to its soft edge)
  gl_FragColor = clamp(vec4(clouded(c, 1.0, vWorld, d, l), 1.0) * a, 0.0, 1e4);
}`;

const skinFragment = /* glsl */ `${HEAD}
uniform vec3 uAt;    // the middle of the balloon's near end
uniform vec3 uEx;    // its own axes: two across it, and the way on along it
uniform vec3 uEy;
uniform vec3 uEz;
uniform vec3 uForm;  // its radius (mm); 0 empty to 1 filled; overstretched, 0..1
uniform vec3 uCoat;  // how much blood is on it, 0..1; how far up it reached, -1 the floor to 1 the roof; how much lies on the wall it touches, 0..1
vec3 turned(vec3 g) { return uEx * g.x + uEy * g.y + uEz * g.z; } // from the skin's own axes to the airway's
void main() {
  float mmPerPx = length(fwidth(vWorld));
  vec3 toL = uLight - vWorld;
  float d = length(toL), wide = max(uForm.x, 0.3), full = uForm.y, tight = uForm.z;
  vec3 l = toL / max(d, 1e-2), n = normalize(vOut + 1e-5), way = normalize(vWay + 1e-5);
  float x = clamp(vAt.z / wide, 0.0, 1.0), collar = 1.0 - smoothstep(0.055, 0.085, vAt.w), sunny; // (collar: the band on the catheter)
  vec3 Q = vec3(2.2 * x * vec2(cos(vAt.x), sin(vAt.x)), 3.0 * vAt.w); // a place on the skin, that grows with it
  float blur = 1.0 - smoothstep(1.2, 4.5, d), fine = (1.0 - smoothstep(0.10, 0.40, mmPerPx)) * (1.0 - blur);
  vec4 f0 = vslope(Q * 0.8 + 3.0), f1 = vec4(0.0, 0.0, 0.0, 0.5);
#if DETAIL > 0
  f1 = vslope(Q * 4.7 + 11.0);
#endif
  vec3 frost = tilted(n, fine * turned(0.10 * f1.xyz) + turned(0.05 * f0.xyz), 0.4);
  float nl = clamp(dot(frost, l), 0.0, 1.0);
  float beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam))), fall = uGain * beam / (d * d + uD0 * uD0), lit = mix(lamped(fall), evened(fall), mix(0.80, 0.45, full * (1.0 - collar)));
  // the skin: milky, so that light goes some way in and its shades are soft; paler and thinner as it is stretched, cream and closed while it is empty
  vec3 milk = mix(vec3(0.76, 0.565, 0.390), vec3(0.64, 0.535, 0.435), full);
  milk = mix(milk, vec3(0.82, 0.745, 0.655), 0.75 * tight) * (0.92 + 0.16 * f0.w);
  vec3 c = milk * (0.26 + 0.74 * nl);
  // what lies behind shows through: the dark of the airway in the middle, lit tissue toward the wall
  float see = full * (1.0 - 0.45 * tight) * clamp(1.5 * f0.w + 0.25, 0.3, 1.3);
  c = mix(c, mix(vec3(0.085, 0.040, 0.030), vec3(0.50, 0.125, 0.060), smoothstep(0.30, 0.85, x)), 0.52 * see);
  // and the catheter inside it: how near the line of sight passes to the axis, and how deep under the skin
  vec3 v = -l, w0 = vWorld - vMid;
  float b = dot(v, uEz), deep = (b * dot(uEz, w0) - dot(v, w0)) / max(1.0 - b * b, 2e-3), past = length(w0 + v * deep - uEz * (dot(uEz, w0) + b * deep));
  float inner = full * smoothstep(0.0, 0.5, deep) * exp(-max(deep, 0.0) / 3.5) * (1.0 - smoothstep(0.50, 0.95, past));
  c = mix(c, vec3(0.50, 0.43, 0.32) * (0.35 + 0.65 * nl), 0.40 * inner * (1.0 - 0.5 * tight));
  // its edge, turned away from the light and close to the wall
  float edge = full * smoothstep(0.72, 1.0, x);
  c = mix(c, vec3(0.150, 0.105, 0.085), 0.55 * edge * (1.0 - 0.4 * tight)); c *= 1.0 - 0.45 * full * smoothstep(0.93, 1.0, x);
  // round the neck: shade close against the catheter, and a ring of light outside it
  float off = vAt.z - ${NECK_MM.toFixed(2)}, ring = full * (1.0 - collar) * exp(-(off - 0.30) * (off - 0.30) / 0.022);
  c *= 1.0 - 0.45 * full * (1.0 - collar) * exp(-max(off, 0.0) / 0.10); c += vec3(0.20, 0.195, 0.18) * ring * (0.55 + 0.9 * f0.w);
  c += vec3(0.050, 0.013, 0.006) * (1.0 - full) * (1.0 - nl); // (empty, it takes on the red of the lit wall round it)
  c = mix(c, plastic(n, l, toL, way, d, sunny), collar);
  // blood on it: an uneven film, thicker low down, in the collar and where it meets the wall; a bare window is left high up, that closes as there is more
  float k = uCoat.x, t = 0.0;
  vec3 film = n;
  if (k > 0.002 || uCoat.z > 0.01) {
    vec4 w1 = vslope(Q * 1.15 + 21.0), w2 = vslope(Q * 2.7 + 47.0);
    float lies = 0.62 * w1.w + 0.38 * w2.w, up = (uAt.y - vWorld.y) / wide, under = 1.0 - smoothstep(-0.10, 0.30, up - uCoat.y + 0.9 * (lies - 0.5));
    vec2 to = Q.xy / 2.2 - vec2(0.34, -0.28); // (in its own axes: up, and to the side the catheter does not come from)
    float bare = (1.0 - smoothstep(0.15, 0.75, length(to) - 0.55 * (1.0 - k) + 0.5 * (lies - 0.5))) * (1.0 - 0.55 * k);
    float gathers = 0.55 * exp(-max(off, 0.0) / 0.22) + 0.70 * smoothstep(0.80, 1.0, x);
    t = k * under * (0.12 + 1.15 * lies + gathers - 0.22 * up) - 0.42 * (1.0 - k) - 0.75 * bare;
    t = clamp(max(t, 0.8 * uCoat.z * (smoothstep(0.86, 1.0, x) * (0.4 + lies))), 0.0, 1.3) * smoothstep(0.0, 0.25, max(k, uCoat.z));
    film = tilted(n, turned(0.16 * w1.xyz + 0.20 * w2.xyz) * (1.0 - blur), 0.5);
    c = mix(c, c * vec3(0.98, 0.56, 0.40), 0.85 * k * under); // the light in it has been through blood
    c = filmed(c, t, clamp(dot(film, l), 0.0, 1.0));
  }
  c *= lit;
  float wet = smoothstep(0.05, 0.35, t);
  vec3 water = tilted(n, turned(0.11 * f0.xyz + 0.05 * fine * f1.xyz), 0.4); // the thin film of water on it, smoother than what it lies on
  vec2 clean = mirrored(water, toL, l, mix(330.0, 480.0, tight)), coat = mirrored(film, toL, l, 420.0);
  vec2 shine = mix(clean * vec2(1.25, 0.10), coat * vec2(1.35, 0.11), wet);
  c += vec3(1.0, 0.96, 0.92) * (shine.x + shine.y) * lamped(fall) * mix(0.25, 1.0, smoothstep(1.5, 6.0, d)) * (1.0 - uUnder);
  c += vec3(0.50, 0.20, 0.14) * (0.02 + 0.98 * pow(max(1.0 - clamp(dot(n, l), 0.0, 1.0), 0.0), 5.0)) * 0.16 * lit * (1.0 - uUnder); // the lit wall mirrored along its edge
  c *= mix(vec3(1.0), vec3(0.80, 0.66, 0.60), uUnder);
  vec3 over = l - way * dot(l, way);
  float rim = max(dot(n, l), dot(n, over / max(length(over), 1e-3))); // 0 at its edges
  float a = mix(1.0, smoothstep(0.0, 0.05 + 0.40 * blur, rim), smoothstep(0.35, 0.75, blur)) * smoothstep(0.12, 0.35, d) * smoothstep(0.0, 0.05, vAt.w); // (and the band runs out to nothing on the catheter)
  if (a < 0.03) discard;
  gl_FragColor = clamp(vec4(clouded(c, 1.0, vWorld, d, l), 1.0) * a, 0.0, 1e4);
}`;

/** Rings of points: a vertex's x is the number of its ring, its y the turn round it, 0..1. Its triangles face out. */
function rings(n, round) {
  const at = new Float32Array(n * (round + 1) * 3), ix = new Uint16Array((n - 1) * round * 6), g = new THREE.BufferGeometry();
  for (let i = 0, o = 0; i < n; i++) for (let j = 0; j <= round; j++, o += 3) { at[o] = i; at[o + 1] = j / round; }
  for (let i = 0, o = 0; i < n - 1; i++) for (let j = 0; j < round; j++) { const a = i * (round + 1) + j, b = a + round + 1; for (const k of [a, a + 1, b, a + 1, b + 1, b]) ix[o++] = k; }
  g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1));
  return g;
}

const mix = (a, b, t) => a + (b - a) * t;
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export class BalloonView {
  /** wall: the airway material, whose light, noise and movements it shares. */
  constructor(wall) {
    const u = (this.wall = wall.uniforms);
    const shared = { uLamp: { value: new THREE.Vector3() } };
    for (const k of ['uHalf', 'uHeave', 'uHeaved', 'uLight', 'uBeam', 'uGain', 'uD0', 'uUnder', 'uTime', 'uNoise', 'uCloud', 'uStain', 'uShown']) shared[k] = u[k];
    const make = (n, fragmentShader, more) => new THREE.ShaderMaterial({
      vertexShader, fragmentShader, defines: { DETAIL: 2, RINGS: n },
      uniforms: { ...shared, ...Object.fromEntries(['uMid', 'uSide', 'uWay', 'uMore'].map((k) => [k, { value: new Float32Array(4 * n) }])), ...more },
      transparent: true, depthTest: true, depthWrite: true, side: THREE.FrontSide, // (transparent only so that it comes after the wall, and can go soft beside the lens)
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.lamp = shared.uLamp.value;
    this.materials = [make(TUBES, tubeFragment, {}), make(SKINS, skinFragment, { uAt: { value: new THREE.Vector3() }, uEx: { value: new THREE.Vector3(1, 0, 0) }, uEy: { value: new THREE.Vector3(0, 1, 0) }, uEz: { value: new THREE.Vector3(0, 0, 1) }, uForm: { value: new THREE.Vector3(SKIN, 0, 0) }, uCoat: { value: new THREE.Vector3(0, -1, 0) } })];
    [this.tube, this.skin] = [[TUBES, TURN], [SKINS, ROUND]].map(([n, round], k) => {
      const m = new THREE.Mesh(rings(n, round), this.materials[k]);
      m.frustumCulled = false; m.visible = false; m.renderOrder = 0.3 + 0.05 * k; // after the wall, the catheter before the balloon, both before the jet (0.4), mucus and the fluid (1)
      return m;
    });
    this.meshes = [this.tube, this.skin];
    this._s = new Float64Array(SKINS); this._r = new Float64Array(SKINS); // the balloon's outline, ring by ring: mm along, mm from the axis
    this.reds = new Float64Array(WETS.length); // how much blood is on the catheter at each of WETS, 0..1
    this._start(null);
  }

  /** Another run, or its clock has gone back: nothing in the channel, no blood on anything. */
  _start(care) { this._of = care; this._t = null; this.b = null; this.place = null; this.run = 0; this.slack = 1; this.cap = null; this.laid = false; this._clean(); }
  _clean() { this.coat = 0; this.line = -1.3; this.smear = 0; this.reds.fill(0); }

  /**
   * What the run says of the balloon now: b, Balloon.readout() or null. Steps what the picture keeps by the run's clock. To be
   * called whenever the run has moved on, drawn or not. eye: where the lens is; water: the fluid as drawn, for the blood left on
   * the wall, or null.
   */
  set(care, b, eye, water = null) {
    const now = care.t;
    if (this._of !== care || (this._t !== null && now < this._t)) this._start(care);
    const first = this._t === null, dt = first ? 0 : now - this._t, on = !!b && b.state !== 'out' && !!b.at;
    this._t = now; this.cap = null;
    if (on && (!this.place || this.place.at !== b.at)) { this.place = this._lies(care.fluid, b); this.run = first ? 1 : 0; this.slack = first ? 1 : 0; this.laid = false; }
    this.b = on ? b : null;
    this.run = clamp(this.run + (on ? dt / RUNS_S : -dt / BACK_S), 0, 1);
    if (!on) { if (this.run === 0) { this.place = null; this._clean(); } return; }
    // loose while it empties and when it is empty, a little so at the smallest volume; wrapped tight until it is out of the channel
    const loose = this.run < 1 ? 0 : b.target < b.ml - 2e-3 ? 1 : b.target > b.ml + 2e-3 ? 0 : b.ml < 0.02 ? 1 : 0.35 * (1 - smooth(0.1, 0.2, b.ml));
    this.slack += (loose - this.slack) * (first ? 1 : 1 - Math.exp(-dt / 0.07));
    this._bloods(care, this._lens(eye), water, dt);
  }

  /** Where the balloon lies: the middle of the airway back from it, and how much room there is round its axis. F: the fluid, for its slices and its distance field. */
  _lies(F, b) {
    const { cells, back } = F.grid, sdf = F.sdf, i = F.at(b.at), at = b.at, dir = b.dir, P = [at.slice()];
    for (let j = i < 0 ? -1 : back[i], mm = 0; j >= 0 && mm < LONG; j = back[j]) { mm += len(sub(cells[j].c, P[P.length - 1])); P.push(cells[j].c.slice()); }
    if (P.length < 2) P.push(addScaled(at, dir, -20));
    // a smooth line through the middles of the slices, as points STEP apart
    const turn = (k) => (k === 0 ? scale(dir, -1) : unit(sub(P[Math.min(P.length - 1, k + 1)], P[k - 1]))), way = [at.slice()];
    for (let k = 0, left = STEP; k + 1 < P.length; k++) {
      const p = P[k], q = P[k + 1], L = len(sub(q, p)), a = turn(k), c = turn(k + 1), n = Math.max(1, Math.ceil(L / 0.1));
      for (let m = 1, was = p; m <= n; m++) {
        const t = m / n, t2 = t * t, t3 = t2 * t, x = p.map((y, e) => (2 * t3 - 3 * t2 + 1) * y + (t3 - 2 * t2 + t) * L * a[e] + (3 * t2 - 2 * t3) * q[e] + (t3 - t2) * L * c[e]), mm = len(sub(x, was));
        left -= mm;
        if (left <= 0) { way.push(lerp(was, x, mm > 0 ? 1 + left / mm : 1)); left += STEP; }
        was = x;
      }
    }
    const pl = { at, dir, way, room: null, front: 0, rear: 99, gives: [0, 0, 0] }, was = this.place;
    this.place = pl;
    pl.room = Float64Array.from({ length: 8 * ROOM + 1 }, (_, k) => -sdf.phi(this._mid(k / 4 - ROOM)));
    this.place = was;
    // on, as far as the catheter has room in front of the next carina; back, a little way out of the mouth of its own airway
    while (pl.front < HALF + 1 && pl.room[4 * (ROOM - pl.front) - 1] > TUBE + 0.05) pl.front += 0.25;
    const c = i < 0 ? null : cells[i], own = c && sdf.airway.branches[c.branch];
    if (own) { pl.gives = GIVES[own.level] || pl.gives; if (sdf.parentIdx[c.branch] >= 0) pl.rear = (c.k + 0.5) * c.h + 0.35 * c.r; }
    return pl;
  }

  /** The middle of the airway s mm from the balloon's centre. */
  _mid(s) {
    const { at, dir, way } = this.place;
    if (s <= 0) return addScaled(at, dir, -s);
    const x = Math.min(s / STEP, way.length - 1), k = Math.min(Math.floor(x), way.length - 2);
    return lerp(way[k], way[k + 1], x - k);
  }

  /** The radius of the largest ball that the airway holds there (mm). */
  _room(s) { const R = this.place.room, x = clamp(4 * (s + ROOM), 0, R.length - 1), k = Math.min(Math.floor(x), R.length - 2); return R[k] + (R[k + 1] - R[k]) * (x - k); }

  /** How far back along that line the lens is at e: the nearest place on it, mm from the balloon's centre (under 0: past it). */
  _lens(e) {
    const { at, dir, way } = this.place;
    let best = Infinity, s = 0;
    for (let k = 0; k + 1 < way.length; k++) {
      const p = way[k], v = sub(way[k + 1], p), x = sub(e, p), t = clamp(dot(x, v) / Math.max(dot(v, v), 1e-9), 0, 1), m = addScaled(x, v, -t), mm = dot(m, m);
      if (mm < best) { best = mm; s = (k + t) * STEP; }
    }
    return s > 0 ? s : -Math.max(0, dot(sub(e, at), dir));
  }

  /**
   * The balloon's outline: fills _s and _r from its near end on. lens: how far off the lens is (mm), Infinity for none.
   * Returns { R its radius, N where its near end is (half its length, or less where a lens close to it presses it in), D how far that
   * is rounded back, end where its band begins, tip how far it goes on past its centre, full 0..1, open 0..1 }.
   */
  _outline(lens) {
    const { b, place: pl } = this, sq = this.wall.uSqueeze.value, less = 1 - pl.gives[1] * sq.x - pl.gives[2] * sq.y, room = (s) => this._room(s) * less - OFF;
    // as wide as the airway times GAPS to 1 by its seal; from nothing it opens to that over the first 0.08 mL
    const share = GAPS * Math.sqrt(smooth(0, 0.08, b.ml)) + (1 - GAPS) * b.seal, volume = (Math.PI / 6) * b.mm ** 3, clear = lens - mix(AHEAD[0], AHEAD[1], smooth(4, 7, lens));
    const long = (R) => { const ball = (4 / 3) * Math.PI * R ** 3; return volume < ball ? (R * volume) / Math.max(ball, 1e-6) : R + (volume - ball) / (2 * Math.PI * R * R); };
    let R = Math.max(SKIN, room(0) * share);
    const H = Math.max(0.05, Math.min(long(R), mix(SLEEVE, HALF, smooth(0.05, 0.40, b.ml)), pl.front + 0.45, pl.rear)), N = Math.min(H, Math.max(1 - H, clear));
    // more in it than fits that length makes its ends blunter
    const blunt = clamp(0.5 * b.seal * smooth(0.9, 2.4, volume / (2 * Math.PI * R * R * H)) + 0.5 * b.stretch, 0, 1), most = 0.475 * (H + N);
    let D = Math.min(R * mix(1, 0.6, blunt), most);
    R = Math.max(SKIN, room(N - D) * share); D = Math.min(R * mix(1, 0.6, blunt), most);
    const open = smooth(0.12, 0.9, R - SKIN), full = smooth(0.2, 1, (R - SKIN) / Math.max(0.3, room(0) * 0.62 - SKIN)), dip = (0.10 + 0.32 * b.stretch) * (R / 2.2) * open;
    const on = Math.max(Math.min(SLEEVE, pl.front - 0.35), 0.5), tip = Math.max(H, Math.min(on + TIP, pl.front + 0.5)), past = tip > H + 0.3;
    const E = Math.max(mix(1.5 - tip, N, open), Math.min(SLEEVE, pl.rear, Math.max(1.5 - tip, clear))), band = clamp(lens - E - 0.5, 0.15, BAND), skin = SKIN + LOOSE * this.slack * (1 - open);
    const S = this._s, r = this._r, first = NECK + FOOT; let i = 0;
    const put = (s, x) => { S[i] = s; r[i++] = Math.min(x, Math.max(0.05, room(s))); };
    const wrap = (s, x) => put(mix(mix(E, 0.78 - tip, (i - first + 0.5) / (NEAR + BODY + FAR)), s, open), mix(skin, x, open)); // (empty: a sleeve, its rings evenly along the catheter)
    put(E + band, TUBE * 0.985); put(E + 0.94 * band, mix(TUBE, NECK_MM, 0.35)); put(E + 0.72 * band, mix(TUBE, NECK_MM, 0.80)); put(E + 0.25 * band, NECK_MM);
    for (let k = 0; k < FOOT; k++) { const t = (k + 0.5) / FOOT; put(mix(E, N, t * t * open) + 0.02 * (FOOT - k), mix(NECK_MM, skin, (k + 1) / FOOT)); }
    for (let k = 0; k < NEAR; k++) { const t = k / (NEAR - 1), th = 0.5 * Math.PI * t, x = skin + Math.max(0, R - skin) * mix(smooth(0, 1, t), Math.sin(th), open), a = (x - skin) / (0.3 * R); wrap(N - D * mix(t, 1 - Math.cos(th), open) - dip * Math.exp(-a * a), x); }
    for (let k = 1; k <= BODY; k++) { const s = mix(N - D, D - H, k / BODY); wrap(s, Math.max(skin, Math.min(R, room(s) * share))); }
    for (let k = 1; k <= FAR; k++) { const th = 0.5 * Math.PI * (k / FAR), s = -(H - D) - D * Math.sin(th); wrap(s, mix(H > on ? 0.05 : skin, Math.max(R, skin), Math.cos(th))); }
    for (const [s, x] of [[tip - 0.75, skin], [tip - 0.60, TUBE], [tip - 0.32, TUBE], [tip - 0.14, 0.86 * TUBE], [tip - 0.03, 0.5 * TUBE], [tip, 0.02]]) put(past ? -Math.max(H, s) : -H - 0.001 * i, past ? x : 0.03);
    return { R, N, D, end: E + band, tip, full, open };
  }

  /** Blood on the balloon and the catheter: what lies under the fluid's surface where that holds blood takes it up, and loses it again slowly; what is still in the channel takes up none. lens: as _outline; dt: s. */
  _bloods(care, lens, water, dt) {
    const F = care.fluid, o = this._outline(Infinity), c = this._mid(o.N - 0.5 * o.D), { ex, ey } = this._axes(), at = (p) => { const i = F.at(p), red = i < 0 ? 0 : solid(F.blood(i)); return red > 0 ? red * smooth(-0.1, 0.25, F.over(i, p)) : 0; };
    let wet = 0, high = -1.3;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, p = add(c, add(scale(ex, 0.8 * o.R * Math.cos(a)), scale(ey, 0.8 * o.R * Math.sin(a)))), red = at(p);
      wet += red / 8; if (red > 0.4) high = Math.max(high, 1.25 * ((c[1] - p[1]) / o.R));
    }
    const up = this.run < 1 ? 0 : smooth(0.02, 0.3, wet), rise = 1 - Math.exp(-dt / COMES_S), falls = dt / GOES_S, to = (x, y) => (y > x ? x + (y - x) * rise : Math.max(y, x - falls));
    this.coat = to(this.coat, up);
    if (this.coat === 0) this.line = -1.3; else if (high > this.line) this.line += (high - this.line) * rise;
    for (let k = 0; k < WETS.length; k++) { const p = this.laid ? this._laid(WETS[k]) : o.end + WETS[k] < lens - 0.5 ? this._mid(o.end + WETS[k]) : null; this.reds[k] = to(this.reds[k], p && at(addScaled(p, [0, 1, 0], 0.5 * TUBE)) > 0.4 ? 1 : 0); }
    const i = water && water.stain ? F.at(this._mid(o.N - o.D)) : -1;
    this.smear = to(this.smear, i >= 0 && o.full > 0.5 ? solid(clamp(water.stain[i], 0, 1)) * clamp(water.trail[i], 0, 1) * smooth(0.6, 1, this.b.seal) : 0);
  }

  /** The place on the catheter as last drawn x mm from the balloon's neck, or null where that is still in the channel. */
  _laid(x) {
    const { uMid: { value: M }, uMore: { value: Q } } = this.materials[0].uniforms;
    for (let i = 4 * (TUBES - 1); i > 0; i -= 4) if (x >= Q[i] && x <= Q[i - 4]) return lerp([M[i], M[i + 1], M[i + 2]], [M[i - 4], M[i - 3], M[i - 2]], (x - Q[i]) / Math.max(Q[i - 4] - Q[i], 1e-6));
    return null;
  }

  /** The balloon's own axes, fixed in the airway: ex as near to the roof as goes, ey across it, ez on along it. */
  _axes() { const ez = this.place.dir, r = Math.abs(ez[1]) < 0.9 ? [0, -1, 0] : [0, 0, 1], ex = unit(addScaled(r, ez, -dot(r, ez))); return { ex, ey: cross(ez, ex), ez }; }

  /**
   * The catheter from the channel's mouth to the line: leg[k], LEG points `gap` mm apart from `from` mm ahead of the lens. lens: where
   * the lens is on the line; end: where the catheter ends. It lies on the curve of a springy rod held at both ends, a shorter one the
   * further the lens points away from the balloon. Where that runs into a wall, it starts as the middle of the airway instead and is
   * moved toward the curve in STEPS, held off the wall at each, so that it stays on the balloon's side of a carina; what lies up to
   * SPREAD mm from such a place gives way with it, less and less, so that it bends gently. It keeps a little off the lens as well.
   */
  _bend(sdf, { pos, fwd, right }, tipR, lens, end) {
    const room = clamp(lens - end, 1.5, 12), port = addScaled(pos, right, PORT * tipR), T = Math.max(1.5, room * mix(0.4, 1, smooth(0.1, 0.8, dot(fwd, unit(sub(this._mid(lens - 0.6 * room), port))))));
    const from = -0.6, gap = (T + 0.4 - from) / (LEG - 1), keep = TUBE + SPARE, near = Math.min(1.3, 0.98 * PORT * tipR), us = Array.from({ length: LEG }, (_, k) => from + k * gap);
    const mids = us.map((u) => this._mid(lens - u)), line = us.map((u, k) => lerp(addScaled(port, fwd, u), mids[k], smooth(0, T, u)));
    const off = (p) => { const phi = sdf.phi(p); return phi > -keep ? addScaled(p, sdf.grad(p), -(phi + keep)) : p; };
    let leg = line;
    if (line.some((p, k) => us[k] > 0.2 && sdf.phi(p) > -keep)) {
      let x = mids;
      for (let n = 0; n < STEPS; n++) x = x.map((p, k) => off(addScaled(p, sub(line[k], mids[k]), 1 / STEPS)));
      const moved = x.map((p, k) => (us[k] > 0.2 ? sub(p, line[k]) : [0, 0, 0])), mm = moved.map(len);
      leg = line.map((p, k) => {
        let most = 0, v = [0, 0, 0];
        for (let j = 0; j < LEG; j++) if (mm[j] > 0) { const w = mm[j] * (1 - smooth(0, SPREAD, Math.abs(j - k) * gap)); most = Math.max(most, w); v = addScaled(v, moved[j], w * w); }
        const l = len(v);
        return l > 1e-9 ? addScaled(p, v, (most / l) * smooth(-0.4, 1, us[k]) * (1 - smooth(T - 2, T, us[k]))) : p;
      });
    }
    for (let n = 0; n < 4; n++) {
      if (n) leg = leg.map((p, k) => (k < 2 || k > LEG - 3 ? p : lerp(p, lerp(leg[k - 1], leg[k + 1], 0.5), 0.5)));
      leg = leg.map((p, k) => { const v = sub(p, pos), d = len(v); return us[k] > 0.2 && d < near ? addScaled(pos, d > 1e-3 ? v : fwd, near / Math.max(d, 1e-3)) : p; }).map((p, k) => (us[k] > 0.9 && us[k] < T ? off(p) : p));
    }
    Object.assign(this, { leg, _from: from, _gap: gap, _bends: T, _ahead: [port, fwd] });
  }

  /** A place on the catheter's line as drawn, s mm from the balloon's centre, with the lens at `lens`. */
  _on(s, lens) {
    const u = lens - s;
    if (u >= this._bends) return this._mid(s);
    if (u <= this._from) return addScaled(this._ahead[0], this._ahead[1], u);
    const L = this.leg, x = Math.min((u - this._from) / this._gap, LEG - 1.001), k = Math.floor(x), t = x - k, a = L[Math.max(0, k - 1)], b = L[k], c = L[k + 1], d = L[Math.min(LEG - 1, k + 2)];
    return b.map((y, m) => y + 0.5 * t * (c[m] - a[m] + t * (2 * a[m] - 5 * y + 4 * c[m] - d[m] + t * (3 * (y - c[m]) + d[m] - a[m]))));
  }

  /** Lay both out for this picture. care: the run's; pose: { pos, fwd, right, up } of the lens. Nothing is drawn without a balloon in the channel. */
  update(care, pose) {
    const { place: pl } = this, on = !!pl && this._of === care && this.run > 0;
    this.tube.visible = this.skin.visible = on;
    if (!on) return;
    if (!this.b) this.b = { ml: 0, target: 0, mm: 0, seal: 0, stretch: 0 }; // (on its way back into the channel)
    const e = pose.pos, lens = this._lens(e), o = this._outline(lens), k = smooth(0, 1, this.run), X = (1 - k) * (lens + o.tip + 0.6), sdf = care.fluid.sdf, S = this._s, r = this._r;
    this._bend(sdf, pose, care.tipR, lens, o.end); // (on its way out it runs along the line it ends up on, X mm short of its place)
    this.lamp.set(...add(scale(pose.right, 1.1), scale(pose.up, 1.5)));
    const at = (s) => this._on(s, lens), way = (s) => unit(sub(at(s - 0.3), at(s + 0.3)));

    // the catheter: its rings lie evenly by the angle they are apart as seen from the lens, and closer where it turns and at the neck
    const U = this.materials[0].uniforms, [mid, side, along, more] = ['uMid', 'uSide', 'uWay', 'uMore'].map((n) => U[n].value), far = lens - (o.end + X) + INTO, near = -0.5, q = clamp(1.9 * Math.log(1 + Math.max(0, far) / 6), 0.5, 4.5);
    this.tube.visible = far > near + 0.3;
    if (this.tube.visible) {
      const w = Math.exp(q) - 1, N0 = 2 * TUBES, s0 = Array.from({ length: N0 }, (_, i) => lens - (near + ((far - near) * (Math.exp((q * i) / (N0 - 1)) - 1)) / w)), a = [0], ss = [];
      for (let i = 1, p = at(s0[0]), was = null; i < N0; i++) {
        const n = at(s0[i]), v = sub(n, p), mm = Math.max(len(v), 1e-9), x = sub(n, e), d = Math.max(len(x), 1e-3), on = dot(v, x) / d;
        a.push(a[i - 1] + (Math.sqrt(Math.max(0, mm * mm - on * on)) + 0.25 * mm) / Math.max(0.7, d) + (was ? 0.5 * len(sub(scale(v, 1 / mm), was)) : 0) + 0.3 * mm * Math.exp(-(s0[i] - s0[N0 - 1]) / 2));
        was = scale(v, 1 / mm); p = n;
      }
      for (let i = 0, k = 0; i < TUBES; i++) { const x = (a[N0 - 1] * i) / (TUBES - 1); while (k < N0 - 2 && a[k + 1] < x) k++; ss.push(mix(s0[k], s0[k + 1], clamp((x - a[k]) / Math.max(a[k + 1] - a[k], 1e-9), 0, 1))); }
      const ps = ss.map(at);
      for (let i = 0, N = pose.up; i < TUBES; i++) {
        const v = sub(ps[Math.min(TUBES - 1, i + 1)], ps[Math.max(0, i - 1)]), t = scale(v, 1 / Math.max(len(v), 1e-9)), j = 4 * i; // (as its neighbours lie, so that it faces as it is drawn)
        N = unit(addScaled(N, t, -dot(N, t)));
        mid.set(ps[i], j); mid[j + 3] = TUBE; side.set(N, j); side[j + 3] = 1; along.set(t, j); along[j + 3] = 0;
      }
      for (let i = TUBES - 1, mm = -INTO; i >= 0; i--) { // mm along it from the balloon's neck, so that its rings stay where they are while more of it comes out of the channel
        if (i < TUBES - 1) mm += len(sub(ps[i], ps[i + 1]));
        const j = 4 * i; more[j] = mm; more[j + 1] = 0; more[j + 2] = this._red(mm); more[j + 3] = i / (TUBES - 1);
        mid[j + 3] = TUBE * mix(0.85, 1, smooth(-0.3, 0, mm)); // (thinner inside the neck, where it is not seen and must not come through)
      }
      this.laid = true;
    }

    // the balloon
    const V = this.materials[1].uniforms, { ex, ey, ez } = this._axes(), pleats = this.slack * mix(0.12, 0.085, smooth(0, 1.2, o.R - SKIN));
    this.skin.visible = lens - (X - o.tip) > -0.3 && len(sub(pl.at, e)) < SEEN;
    if (!this.skin.visible) return;
    for (let i = 0, nr = 1, nz = 0; i < SKINS; i++) {
      const a = Math.max(0, i - 1), c = Math.min(SKINS - 1, i + 1), dz = S[a] - S[c], dr = r[c] - r[a], h = Math.hypot(dz, dr), j = 4 * i, s = S[i] + X, p = at(s), t = way(s);
      if (h > 1e-5) { nr = dz / h; nz = -dr / h; }
      const inner = i >= NECK && i < SKINS - END;
      V.uMid.value.set(p, j); V.uMid.value[j + 3] = r[i]; V.uSide.value.set(unit(addScaled(ex, t, -dot(ex, t))), j); V.uSide.value[j + 3] = nr;
      V.uWay.value.set(t, j); V.uWay.value[j + 3] = nz;
      V.uMore.value[j] = S[i]; V.uMore.value[j + 1] = inner ? pleats * smooth(0, 3, Math.min(i - NECK + 1, SKINS - END - i)) : 0; V.uMore.value[j + 2] = 0; V.uMore.value[j + 3] = i / (SKINS - 1);
    }
    V.uAt.value.set(...this._mid(o.N - 0.5 * o.D)); V.uEx.value.set(...ex); V.uEy.value.set(...ey); V.uEz.value.set(...ez);
    V.uForm.value.set(o.R, o.full, smooth(0.4, 1, this.b.stretch)); V.uCoat.value.set(this.coat, this.line, this.smear);
  }

  /** How much blood is on the catheter x mm from the balloon's neck. */
  _red(x) { for (let k = 0; k < WETS.length; k++) if (x <= WETS[k]) { const a = k ? WETS[k - 1] : WETS[0] - 1, t = clamp((x - a) / (WETS[k] - a), 0, 1); return mix(this.reds[Math.max(0, k - 1)], this.reds[k], t); } return this.reds[WETS.length - 1]; }

  /** How far a line of sight from the lens at p along d goes before it meets the near end of the balloon of this run, or mm if it meets it no sooner: for the camera's exposure. */
  reach(care, p, d, mm) {
    if (this._of !== care || !this.b || this.run < 1) return mm;
    const k = this.cap;
    if (!k || k.p[0] !== p[0] || k.p[1] !== p[1] || k.p[2] !== p[2]) { const o = this._outline(this._lens(p)); this.cap = { p: [p[0], p[1], p[2]], at: this._mid(o.N - o.D), r: o.R > 1.1 ? o.R : 0 }; }
    const { at, r } = this.cap, x = sub(p, at), b = dot(x, d), h = b * b - dot(x, x) + r * r, t = h > 0 ? -b - Math.sqrt(h) : -1;
    return t > 0.5 && t < mm ? t : mm;
  }
}
