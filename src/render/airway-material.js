// Mucosa shader: wet mucosa lit by the scope's own light at the lens, falloff 1/(d^2 + d0^2) and dimmer toward the
// edge of the beam, soft wrap diffuse and a wet film that breaks the light into sharp glints. Output is linear
// HDR; exposure, tone mapping, glare and the lens effects are applied in the post pass.
//
// Two looks, both tuned by eye against published photos (nothing is taken from them):
// - the bronchial tree (22/12/2026): pink to beige mucosa; cartilage rings in the trachea that turn into faint,
//   broken plates toward the segments, none on the posterior membrane; lengthwise folds on the membrane and in
//   the smaller bronchi; fine capillaries; and at every carina a pale, taut edge that spreads onto the walls at
//   both ends, like the web between two fingers;
// - the upper airway of the mouth start: cream-pink mucosa with blotchy redness and branching capillaries, a pale
//   epiglottis, and the cords: narrow pale ribbons between the smooth tan mounds of the false cords. Those move, and
//   are put in place here in the vertex shader (folds.js).
//
// Within a few millimetres of the lens the wall is too near to focus and lit hard: it goes smooth and bright, with no
// relief, vessels or glints. Under water nothing glints; after a flush more does. Suction folds the wall shut in the
// vertex shader (the airway itself, and what the scope feels, stay as they are) and leaves redder patches with
// petechiae where it was held (lens-care.js, 22/12/2026).
//
// The rings and folds are drawn from each vertex's place along and around its own branch (mesh.js) and fade out
// where one branch meets the next, so no pattern runs across a boundary.
//
// Speed (22/12/2026): this shader is nearly all of the cost of a frame. The wide-angle image is drawn as such, vertex
// by vertex (fisheye), so every point shaded is a point seen: drawn flat and bent afterwards, as before, it took
// more than twice as many. The patterns read their random numbers from a small 3D texture instead of working them
// out. DETAIL sets how much of the wall is drawn: 2 all of it, 1 without the fine work (capillaries, creases, threads
// and beads in the film), 0 colour only, no relief (graphics settings). UPPER leaves the upper airway's look out of
// the shader when the airway drawn has none. Nothing inside a branch may take a gradient (fwidth, dFdx, or texture()
// with its automatic level): Direct3D would then work out both sides of the branch for every point.
//
// Nothing may divide nothing by nothing, or take a power or a root of less than nothing: an NVIDIA card makes that
// 'not a number', which came out as black dots and lines round the fluid on one computer and not on another
// (23/12/2026). As a last guard main() clamps what it puts out, which turns such a point into a plain dark one.

import * as THREE from '../../vendor/three.module.js';
import { WAVES } from './waves.js';
import { FROTH } from './froth.js';
import { CLOUD, OPAQUE, MILKY } from './cloud.js';
import { WOUND_GLSL, woundUniforms } from './wound.js';
import { FILLET, FOLD_GLSL, FOLD_TISSUE } from '../anatomy/folds.js';
import { FALL_GLSL } from '../anatomy/upper.js';
import { HEAVE } from '../anatomy/heave.js';

/**
 * Camera space to the wide-angle image: equal angles from the axis are equal steps on the screen, as through the
 * scope's own lens. uHalf is the angle at the edge of the square drawn. The distance goes in w, so what is painted
 * on a triangle stays in perspective. Anything well behind the lens is sent past the far plane.
 */
export const FISHEYE = /* glsl */ `
uniform float uHalf;
vec4 fisheye(vec3 v) {
  float d = length(v), s = length(v.xy), th = atan(s, -v.z);
  vec2 f = s > 1e-6 ? v.xy * (th / (s * uHalf)) : vec2(0.0);
  float z = th > 2.2 ? 2.0 * d : (d * (400.0 + 0.1) - 2.0 * 400.0 * 0.1) / (400.0 - 0.1);
  return vec4(f * d, z, d);
}`;

/** Noise from the lattice in uNoise, and relief from a height, for this shader and the mucus's (mucus.js). */
export const NOISE = /* glsl */ `float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
// smooth noise from the lattice in uNoise (noiseTexture), 0..1. Exact, for anything that shapes the relief, whose
// slope has to be smooth: two reads, since each texel also holds its neighbours toward +x, +y and both
float vnoise(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec3 c = ivec3(i) & 63;
  vec4 m = mix(texelFetch(uNoise, c, 0), texelFetch(uNoise, ivec3(c.xy, (c.z + 1) & 63), 0), f.z);
  vec2 n = mix(m.xz, m.yw, f.x);
  return mix(n.x, n.y, f.y);
}
// the same with its slope in xyz and the noise in w, for relief without screen-space derivatives: those are shared by
// four points of the picture at a time, which shows as little steps in a sharp highlight
vec4 vslope(vec3 p) {
  vec3 i = floor(p), f = p - i, s = f * f * (3.0 - 2.0 * f), ds = 6.0 * f * (1.0 - f);
  ivec3 c = ivec3(i) & 63;
  vec4 a = texelFetch(uNoise, c, 0), up = texelFetch(uNoise, ivec3(c.xy, (c.z + 1) & 63), 0) - a, m = a + up * s.z;
  vec2 n = mix(m.xz, m.yw, s.x), dx = m.yw - m.xz, dz = mix(up.xz, up.yw, s.x);
  return vec4(vec3(mix(dx.x, dx.y, s.y), n.y - n.x, mix(dz.x, dz.y, s.y)) * ds, mix(n.x, n.y, s.y));
}
// the same noise blended by the graphics card, four different fields in one read. Its steps are too coarse for relief
// but do not show in colour
vec4 tint(vec3 p) {
  vec3 i = floor(p), f = p - i;
  return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0, 0.0);
}
// bump mapping from screen-space derivatives. The slope of the relief is taken along the triangle itself, not in the
// plane of the smoothed normal: on the thin edge of a carina the two can be almost at right angles, and a slope
// measured in the wrong plane drew short black hairlines there. No relief is steeper than the limit: 0.8, about 40
// degrees, for the tissue; running fluid stands steeper.
vec3 perturb(vec3 pos, vec3 n, float height, float limit, float much) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos), g = cross(dpx, dpy);
  vec3 slope = (dFdx(height) * cross(dpy, g) + dFdy(height) * cross(g, dpx)) / max(dot(g, g), 1e-20);
  return normalize(n - slope * much * min(1.0, limit / max(length(slope), 1e-6)));
}
// the same from a slope that is known
vec3 tilted(vec3 n, vec3 slope, float limit) {
  slope -= n * dot(slope, n);
  return normalize(n - slope * min(1.0, limit / max(length(slope), 1e-6)));
}`;

/** Where a cough has moved a point of the wall, or of what sticks to it, to (how each moves: src/anatomy/squeeze.js). */
export const SQUEEZE = /* glsl */ `
uniform vec3 uLight, uBeam;
uniform vec2 uSqueeze;         // how hard the cough presses on the airways, and how far it has emptied the lungs, 0..1
attribute vec3 aPress, aSpent; // how the wall here moves with the one and with the other (mm)
vec3 squeezed(vec3 p) {
  vec3 by = aPress * uSqueeze.x + aSpent * uSqueeze.y, q = p - uLight;
  float z = dot(q, uBeam), mm = dot(by, by);
  // beside the lens it stops 2 mm short of the scope's own line, and the lower the further to the side of it: a rounded crest
  q -= z * uBeam;
  float up = -dot(q, by) / sqrt(mm + 1e-6), room = max(0.0, up - 2.0 - 0.15 * (dot(q, q) - up * up));
  return p + by * mix(1.0, room / sqrt(sqrt(room * room * room * room + mm * mm + 1e-6)), 1.0 - smoothstep(1.0, 2.0 + 3.0 * sqrt(mm), abs(z)));
}`;

const vertexShader = /* glsl */ `
${FISHEYE}
${HEAVE}
${WAVES}
${SQUEEZE}
uniform float uFold;     // suction shuts the airway: 0 open, 1 shut, a little under 0 as it springs back
uniform vec3 uFoldAt;    // a point on the line it folds along
uniform vec3 uFoldN;     // the way across that line
uniform vec2 uFoldReach; // how far to the side of it the wall moves (mm): wholly up to the first, not past the second
uniform vec4 uMarks[8];  // patches the suction has marked: centre, radius
uniform float uMarkK[8]; // how strongly, 0..1
uniform int uMarkN;
uniform highp sampler2D uFluid; // how the fluid lies in each slice of the airway (water-surface.js)
uniform float uWet;      // 0: no fluid anywhere, and none of it is worked out
uniform float uGel;      // 0: no thick mucus either
uniform float uGore;     // 0: nor any blood, nor a wall that has been splashed
attribute vec4 aSlice;   // the slices this point lies in, on its own branch and the next two, and the shares of those two (mesh.js)
attribute float aSeam;
attribute float aBranch;
attribute float aTis;
attribute vec4 aAround;
attribute vec4 aWall;
attribute vec3 aCarina;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vBranch;
varying float vTis;
varying vec4 vAround;
varying vec4 vWall;
varying vec3 vCarina;
varying float vMark;
varying vec4 vPool;      // how deep under the fluid's surface (mm), how much of the wall it covers, its speed, how wet it left it
varying vec4 vFluid;     // 1 where it stands in a pool, 0 where it runs; its shares of mucus and of blood; how plain its edge is
varying float vSeam;     // 0 well inside this branch, 1 on the boundary with the next
varying float vWave;     // how high the waves stand on it (mm)
varying float vCoat;     // how much mucus sticks to the wall round here, 0..1
varying vec3 vGore;      // how much of that is clot; how much blood there is in what the fluid has left on the wall; and how wet a jet has left it all round
varying vec3 vAxis;      // the way the airway runs
varying vec3 vMoved;     // how far a cough has moved the wall here (mm)
void fluidAt(float slice, vec3 p, out vec4 pool, out vec4 fluid, out float wave, out vec3 gore) { // between the middles of two slices, a bit of each
  int a = int(slice);
  float f = slice - float(a);
  vec4 pa = texelFetch(uFluid, ivec2(0, a), 0), pb = texelFetch(uFluid, ivec2(0, a + 1), 0);
  vec4 q = mix(texelFetch(uFluid, ivec2(1, a), 0), texelFetch(uFluid, ivec2(1, a + 1), 0), f);
  pool = vec4(mix(dot(pa.xyz, p) - pa.w, dot(pb.xyz, p) - pb.w, f), q.xyz);
  vec4 e = mix(texelFetch(uFluid, ivec2(2, a), 0), texelFetch(uFluid, ivec2(2, a + 1), 0), f);
  fluid = vec4(q.w, e.xyz); wave = e.w;
  gore = uGore > 0.0 ? mix(texelFetch(uFluid, ivec2(4, a), 0).xyz, texelFetch(uFluid, ivec2(4, a + 1), 0).xyz, f) : vec3(0.0);
}
#if UPPER > 0
${FOLD_GLSL}
${FALL_GLSL}
#endif
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal); vWall = aWall;
#if UPPER > 0
  if (aTis > ${FOLD_TISSUE}.0 - 0.5) placeFold(aAround, normal.xy, vWall, w.xyz, vNormal);
  else if (aTis > 0.99) leanIn(w.xyz, vNormal);
  bool stays = aBranch < -1.5; // the back and side walls of the throat over again: only there once its front has fallen back (mesh.js)
  if (uFall > 0.0 && aTis > 0.99 && aTis < ${FOLD_TISSUE}.0 - 0.5) { if (stays) w.xyz += 0.12 * vNormal; else fallBack(w.xyz, vNormal); }
#endif
  vec3 rest = w.xyz;
  if (uSqueeze.x + uSqueeze.y > 0.0 && aBranch > -0.5) {
    w.xyz = squeezed(rest);
    vWall.y *= 1.0 + 0.8 * (1.0 - vWall.z) * max(uSqueeze.x, uSqueeze.y); // and gathers in deeper folds
  }
  vMark = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uMarkN) break;
    vMark = max(vMark, uMarkK[i] * (1.0 - smoothstep(0.4 * uMarks[i].w, uMarks[i].w, distance(rest, uMarks[i].xyz))));
  }
  vMoved = w.xyz - rest;
  vec3 soaked = w.y > rest.y ? w.xyz : rest; // (what lies under fluid at rest comes up covered in it: +y is down)
  vPool = vec4(-9.0, 0.0, 0.0, 0.0); vFluid = vec4(0.0); vSeam = aSeam; vWave = 0.0; vCoat = 0.0; vAxis = vec3(0.0); vGore = vec3(0.0);
  if (uGel > 0.0 && aSlice.x >= 0.0) {
    ivec2 i = ivec2(int(aSlice.x), int(aSlice.x) + 1);
    vCoat = mix(texelFetch(uFluid, ivec2(3, i.x), 0).x, texelFetch(uFluid, ivec2(3, i.y), 0).x, fract(aSlice.x));
  }
  if (uWet > 0.0 && aSlice.x >= 0.0) {
    float wave; vec3 gore;
    vAxis = texelFetch(uFluid, ivec2(3, int(aSlice.x)), 0).yzw;
    fluidAt(aSlice.x, soaked, vPool, vFluid, vWave, vGore);
    if (aSlice.w > 0.0) {
      vec2 k = vec2(floor(aSlice.w) / 1000.0, fract(aSlice.w));
      vec4 pool, fluid;
      vPool *= 1.0 - k.x - k.y; vFluid *= 1.0 - k.x - k.y; vWave *= 1.0 - k.x - k.y; vGore *= 1.0 - k.x - k.y;
      fluidAt(aSlice.y, soaked, pool, fluid, wave, gore);
      vPool += k.x * pool; vFluid += k.x * fluid; vWave += k.x * wave; vGore += k.x * gore;
      if (k.y > 0.0) { fluidAt(aSlice.z, soaked, pool, fluid, wave, gore); vPool += k.y * pool; vFluid += k.y * fluid; vWave += k.y * wave; vGore += k.y * gore; }
    }
    if (vWave > 0.0 && abs(vPool.x) < 6.0) vPool.x += vWave * waves(w.xz).x + smoothstep(0.0, 0.4, vWave) * churned(w.xz).x;
  }
  if (uFold != 0.0) {
    vec3 v = w.xyz - uFoldAt;
    float z = dot(v, uBeam), s = dot(v, uFoldN);
    float k = uFold * smoothstep(-0.5, 1.8, z) * (1.0 - smoothstep(7.0, 16.0, z)) * (1.0 - smoothstep(uFoldReach.x, uFoldReach.y, length(v - z * uBeam)));
    w.xyz -= uFoldN * clamp(0.98 * s * k, -5.0, 5.0);
    vNormal = normalize(vNormal - uFoldN * (s / (abs(s) + 1.0) * 1.2 * max(k, 0.0)));
  }
  vWorld = w.xyz;
  vBranch = aBranch; vTis = aTis; vAround = aAround; vCarina = aCarina;
  gl_Position = fisheye((viewMatrix * vec4(heaved(w.xyz), 1.0)).xyz);
#if UPPER > 0
  if (stays && uFall == 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif
}`;

const fragmentShader = /* glsl */ `
precision highp float;
${WAVES}
uniform vec3 uLight;
uniform vec3 uBeam;
uniform float uInWall;
uniform float uGain;
uniform float uD0;
uniform float uWrap;
uniform float uRingPitch;
uniform float uPx;
uniform sampler3D uNoise;
uniform vec3 uGlottis, uLarynxUp, uLarynxBack;
uniform float uUnder; // the lens under water, 0..1
uniform float uFold;
uniform float uShine; // extra wet after a flush, 0..1
uniform float uWet;
uniform float uTime;  // the fluid's own time (s): it runs slower as the fluid settles
uniform float uGel;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vBranch;
varying float vTis;
varying vec4 vAround;
varying vec4 vWall;
varying vec3 vCarina;
varying float vMark;
varying vec4 vPool;
varying vec4 vFluid;
varying float vSeam;
varying float vWave;
varying float vCoat;
varying vec3 vGore;
varying vec3 vAxis;
varying vec3 vMoved;
vec3 P;       // the place on the wall seen here, where it lies at rest (so that its pattern goes with it), or where the waves on the water over it bend the sight of it to
vec3 Q;       // and the place what lies on it goes by: the same, without the waves, and on the cords one that moves with them
float bends;  // and how much light they bend onto it (1 as it was)
float film;   // 1 where a wall that is wet is wet all round, 0 where fluid runs, or ran, down one side of it
float depthPx; // how much the depth of fluid changes from one point to the next (mm)
float hid;    // how much of the wall blood hides here, 0..1: nothing of it shows through (cloud.js)
float sunk;   // and how much of that is a pool, which is level
float flows;  // and how much is a pool or a stream, not just a stain: a wound under it cannot be seen
float raw;    // 1 in a wound
vec3 lean;    // and which way the surface of the blood slopes
float webPx; // how much the place across a carina's web changes from one point to the next (main)

${NOISE}
${CLOUD}
${OPAQUE}
${FROTH}
uniform float uFroth;  // 0: none anywhere
uniform float uFrothB; // the share of blood in it
float fbm(vec3 p) {
  return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.1 + 7.3) + 0.15 * vnoise(p * 4.3 + 1.7);
}
vec4 tints(vec3 p) { return 0.55 * tint(p) + 0.3 * tint(p * 2.1 + 7.3) + 0.15 * tint(p * 4.3 + 1.7); }

// what the wall is like at this point: colour, relief (mm), how wet it is (0..1), and which way the clear film on it
// slopes, which bends the highlights but not the shading of the tissue under it. Then the fluid that has run over it or
// clings to it: how much of the wall here it covers (0..1), and its own slope. Slopes are worked out from the noise itself
// (vslope): taken from one point of the picture to the next they broke sharp highlights up into dots.
struct Wall { vec3 albedo; float height; float wet; vec3 slope; float coat; vec3 tilt; float bend; }; // bend: how fast the coat's slope turns, per mm

// capillaries: thin lines where a warped noise field crosses its middle, at two scales, faded out where they would
// be thinner than a pixel (0.25 and 0.8: how fast the two fields change per mm, on average); gate leaves whole
// patches without any
float capillaries(vec3 p, float mmPerPx, float gate) {
  vec3 q = p + 2.2 * tint(p * 0.31 + 11.0).rgb;
  float v1 = tints(q * 0.5).r, w1 = max(0.02, 0.25 * mmPerPx);
  float l1 = (1.0 - smoothstep(0.0, w1, abs(v1 - 0.5))) * min(1.0, 0.032 / w1);
  float v2 = tint(q * 1.7 + 5.0).r, w2 = max(0.028, 0.8 * mmPerPx);
  float l2 = (1.0 - smoothstep(0.0, w2, abs(v2 - 0.5))) * min(1.0, 0.045 / w2);
  return max(l1 * (0.25 + 0.75 * gate), 0.45 * l2 * gate * gate);
}

// the same beads as a slope
vec3 beading(vec3 p, float mmPerPx, float share) {
  vec3 c = floor(p / 0.8);
  if (hash13(c) < 1.0 - share) return vec3(0.0);
  vec3 o = vec3(hash13(c + 1.3), hash13(c + 2.7), hash13(c + 4.1)), q = p / 0.8 - c - 0.2 - 0.6 * o;
  float d = max(length(q), 1e-4), t = min(d / 0.32, 1.0);
  return q / d * (-6.0 * t * (1.0 - t) / 0.256) * (1.0 - smoothstep(0.05, 0.12, mmPerPx));
}

// beads of mucus on the film, about 0.3 mm, gone when smaller than a few pixels
float beads(vec3 p, float mmPerPx, float share) {
  vec3 c = floor(p / 0.8);
  vec3 o = vec3(hash13(c + 1.3), hash13(c + 2.7), hash13(c + 4.1));
  float d = length(p / 0.8 - c - 0.2 - 0.6 * o);
  return step(1.0 - share, hash13(c)) * (1.0 - smoothstep(0.0, 0.32, d)) * (1.0 - smoothstep(0.05, 0.12, mmPerPx));
}

Wall treeWall(float mmPerPx) {
  Wall w;
  float s = vAround.x, r = max(vAround.w, 0.8);
  vec2 cs = vAround.yz / max(length(vAround.yz), 1e-4);
  float seam = smoothstep(0.0, 1.5, vWall.w);
  float off = vBranch * 7.31;
  // four octaves of colour noise shared by the patches: lo rose to beige, gate where vessels show, patchy the film
  vec4 t1 = tint(P * 0.15 + 3.1);
#if DETAIL > 0
  vec4 t2 = tint(P * 0.33 + 10.4), t3 = tint(P * 0.70 + 14.0);
  float lo = 0.55 * t1.r + 0.3 * t2.r + 0.15 * t3.r;
#else
  float lo = 0.8 * t1.r + 0.1;
#endif
#if DETAIL > 1
  float mid = fbm(P * 0.42 + 9.7);
#elif DETAIL > 0
  float mid = 0.65 * vnoise(P * 0.42 + 9.7) + 0.35 * vnoise(P * 0.95 + 27.0);
#else
  float mid = 0.8 * t1.g + 0.1;
#endif

  // cartilage: raised, paler bands with redder grooves between them; each ring wanders, and differs in strength
  float membrane = vWall.z * smoothstep(0.30, 0.62, cs.x + 0.25 * (mid - 0.5));
  float pitch = uRingPitch * mix(0.6, 1.0, smoothstep(2.0, 8.0, r));
#if DETAIL > 0
  float sw = s / pitch + 0.55 * (vnoise(vec3(cs * 1.7, s * 0.11 + off)) - 0.5);
#else
  float sw = s / pitch + 0.55 * (tint(vec3(cs * 1.7, s * 0.11 + off)).r - 0.5);
#endif
  float ph = fract(sw);
  float ring = smoothstep(0.10, 0.34, ph) * (1.0 - smoothstep(0.60, 0.88, ph));
#if DETAIL > 0
  float plates = mix(smoothstep(0.35, 0.65, vnoise(vec3(cs * 1.4, sw * 0.7 + off))), 1.0, smoothstep(0.35, 0.9, vWall.x));
  float cart = vWall.x * seam * (1.0 - membrane) * plates * (0.55 + 0.45 * vnoise(vec3(sw - 0.47, vBranch, 2.0)));
#else
  float cart = 0.75 * vWall.x * seam * (1.0 - membrane);
#endif

  // lengthwise folds: one about every 3 mm round the wall, that wander, fade and come back along the bronchus
  float foldW = seam * vWall.y * max(membrane, (1.0 - vWall.z) * (0.45 + 0.55 * smoothstep(-0.2, 0.6, cs.x))) * (1.0 - smoothstep(0.35, 0.9, mmPerPx));
  float stripe = 0.5;
  if (foldW > 0.002) {
    float turns = floor(2.0944 * r + 0.5);
#if DETAIL > 1
    float wander = vnoise(vec3(cs * 1.9, s / 11.0 + off)) + 0.5 * vnoise(vec3(cs * 4.3, s / 7.0 + off + 13.0));
    float plain = smoothstep(0.22, 0.62, vnoise(vec3(cs * 2.6, s / 16.0 + off + 40.0)));
#elif DETAIL > 0
    float wander = 0.25 + vnoise(vec3(cs * 1.9, s / 11.0 + off)), plain = 0.8;
#else
    float wander = 0.75, plain = 0.6;
#endif
    stripe = 0.5 + 0.5 * sin(turns * atan(cs.y, cs.x) + min(5.0, 0.42 * turns) * wander); // (less where there are few of them, or they part into wedges with hard edges)
    stripe = mix(0.5, stripe, plain);
#if DETAIL > 1
    stripe += 0.3 * (vnoise(vec3(cs * r / 0.8, s / 9.0 + off)) - 0.5);
#endif
  }
  // fine creases round the smaller bronchi
  float crease = 0.0;
#if DETAIL > 1
  float creaseW = seam * (1.0 - vWall.z) * (1.0 - smoothstep(0.12, 0.35, mmPerPx));
  if (creaseW > 0.002) crease = vnoise(vec3(cs * r / 2.6, s / 0.7 + off)) * creaseW;
#endif

  // the carina: a thin pale cord on its edge with paler shoulders, strands alongside it on the daughters' walls,
  // and at both ends a fan of strands that spreads up the parent's wall and is lost in it
  // (none on a triangle that spans the webs of two carinas, where the place on the web jumps)
  float across = abs(vCarina.x), up = vCarina.y;
  float near = vCarina.z * (1.0 - smoothstep(2.4, 3.2, webPx / max(mmPerPx, 1e-5)));
  float cord = near * (1.0 - smoothstep(0.5, 1.7, across / (0.30 + 0.25 * up))) * (1.0 - smoothstep(0.1, 2.0, up));
  float shoulder = near * (1.0 - smoothstep(0.2, 2.0, across)) * (1.0 - smoothstep(0.0, 1.4, up));
  float fanAt = vCarina.x / (0.45 + 0.85 * up) + 0.5 * (mid - 0.5);
  float strand = 0.5 + 0.5 * cos(10.5 * fanAt);
  float fan = near * smoothstep(0.0, 0.6, up) * (1.0 - smoothstep(0.5, 2.6, up)) * (1.0 - smoothstep(0.5, 1.4, abs(fanAt)))
    * (0.35 + 0.65 * strand * strand);
#if DETAIL > 0
  float strands = near * (1.0 - smoothstep(0.0, 0.6, up)) * (1.0 - smoothstep(0.5, 3.0, across)) * smoothstep(0.42, 0.95, tint(vec3(across * 2.3, P.xz * 0.16)).r); // (soft: a hard edge would show the corners of the mesh)
#else
  float strands = 0.0;
#endif

#if DETAIL > 1
  float caps = capillaries(P, mmPerPx, smoothstep(0.45, 0.72, 0.55 * t1.g + 0.3 * t2.g + 0.15 * t3.g));
#else
  float caps = 0.0;
#endif

  vec3 rose = vec3(0.62, 0.205, 0.136), beige = vec3(0.62, 0.28, 0.18), pale = vec3(0.70, 0.42, 0.30), deep = vec3(0.50, 0.115, 0.085);
  vec3 c = mix(rose, beige, smoothstep(0.36, 0.62, lo));
  c = mix(c, deep, 0.30 * smoothstep(0.56, 0.78, mid));
  c = mix(c, pale, 0.55 * cart * ring);
  c = mix(c, deep, 0.35 * cart * (1.0 - ring));
  c = mix(c, mix(deep, pale, clamp(stripe, 0.0, 1.0)), 0.45 * foldW * smoothstep(0.0, 0.4, abs(stripe - 0.5)));
  c = mix(c, pale, 0.25 * crease);
  c = mix(c, vec3(0.45, 0.06, 0.05), 0.42 * caps * (1.0 - 0.8 * cord));
  c = mix(c, pale, 0.35 * shoulder + 0.35 * strands);
  c = mix(c, vec3(0.72, 0.47, 0.35), max(0.85 * cord, 0.55 * fan));
  // fine grain, in the colour and in the relief
#if DETAIL > 1
  float grain = vnoise(P * 3.2);
  c *= 0.90 + 0.12 * t3.a + 0.08 * grain;
#else
  c *= 0.94 + 0.12 * t1.a;
#endif
  w.albedo = c;

#if DETAIL > 1
  w.height = 0.30 * cart * ring + 0.20 * foldW * stripe + 0.05 * crease + 0.10 * mid + 0.03 * grain * (1.0 - smoothstep(0.08, 0.2, mmPerPx));
#elif DETAIL > 0
  w.height = 0.30 * cart * ring + 0.20 * foldW * stripe + 0.10 * mid;
#else
  w.height = 0.0;
#endif
  // the film: thicker in patches, where it stands in threads and beads
  w.wet = 0.6; w.slope = vec3(0.0); w.coat = 0.0; w.tilt = vec3(0.0); w.bend = 0.0;
#if DETAIL > 0
  float patchy = smoothstep(0.42, 0.70, 0.6 * t2.b + 0.4 * t3.b);
  w.wet = 0.35 + 0.65 * patchy;
#endif
#if DETAIL > 1
  float threadW = patchy * (1.0 - smoothstep(0.10, 0.30, mmPerPx));
  if (threadW > 0.002) {
    vec4 a = vslope(P * 1.1 + 2.0 * vec3(mid, lo, mid) + 41.0);
    float thread = 2.0 * a.w - 1.0, k = 1.0 + 14.0 * thread * thread;
    w.slope = -threadW * 0.14 * 28.0 * thread / (k * k) * 2.2 * a.xyz + patchy * 0.16 * beading(P, mmPerPx, 0.35);
  }
#endif
  return w;
}

// How the surface of a film of fluid slopes: it stands in swells a few millimetres across and in finer threads between
// them, which lie almost still, and in ripples that travel with the stream. (Those come and go with its speed, so that
// nothing jumps where it turns round, and fade where the airway meets the next.)
vec3 swells(vec3 on, float v, float way, out float bend) { // on: the place, moving with the wall
  vec4 a = vslope(on * 0.62 + vec3(7.0, 3.0, 0.10 * uTime));
  vec3 g = 0.62 * a.xyz; bend = 1.5;
#if DETAIL > 0
  vec4 b = vslope(on * 1.35 + 1.6 * a.w + vec3(41.0, 0.10 * uTime, 19.0));
  float thread = 2.0 * b.w - 1.0, k = 1.0 + 10.0 * thread * thread;
  g += -0.13 * 20.0 * thread / (k * k) * 2.7 * b.xyz;
  bend += 19.0 * dot(b.xyz, b.xyz) / (k * k);
#endif
  float moves = v * (1.0 - smoothstep(0.2, 0.7, vSeam));
  if (moves > 0.01) {
    vec3 A = normalize(vAxis + 1e-5), T = cross(A, normalize(vNormal));
    float r = max(vAround.w, 0.8);
    vec2 cs = vAround.yz / max(length(vAround.yz), 1e-4);
    vec4 c = vslope(vec3(cs * r * 1.4, vAround.x * 0.50 - way * uTime * 19.0) + vec3(vBranch * 5.17 + 41.0, 13.0, 0.0));
    g += 0.60 * moves * (T * dot(c.xy, vec2(-cs.y, cs.x)) * 1.4 + A * c.z * 0.50); bend += 2.0 * moves;
  }
  return g;
}

// And of the coat on a wall: in those swells where it runs, or ran down one side of the airway; in broader and lower ones,
// with no threads between them, where it is the film that is left all round (in the throat, and where a jet splashed).
void coatTilt(inout Wall w, float v, float way, float runs) {
  float even = film * (1.0 - runs);
  if (even < 0.99) w.tilt = swells(Q, v, way, w.bend) * mix(0.8, 1.0, runs);
  if (even > 0.0) {
    vec4 a = vslope(Q * 0.3 + vec3(3.0, 17.0, 0.10 * uTime));
    vec3 q = 0.75 * Q + a.w * vec3(7.0, 5.6, 6.3); // (waves, bent by the noise: with no lattice of their own, they round the lights off)
    w.tilt = mix(w.tilt, 0.36 * cos(q.yzx + 0.6 * q.zxy) + 0.22 * cos(1.9 * q.zxy - 1.1 * q.xyz + 2.0) + 0.25 * a.xyz, even); w.bend = mix(w.bend, 0.8, even);
  }
}

// Fluid on the wall (fluid.js, water-surface.js): a clear, glossy coat that rounds off at its edge and goes on over the lip of
// the next bronchus, since each point of the wall there lies between a slice of the one and a slice of the other. Under a
// pool the wall is darker and redder and has no glints of its own, and the pool has a bright edge where it climbs the
// wall. What it leaves behind stays wet for a while. glint: light on it that no relief here is fine enough to give.
void wetWall(inout Wall w, inout float glint, inout float rough, float mmPerPx, float d) {
  float depth = vPool.x, cover = vPool.y, pool = vFluid.x;
  float ink = clamp(1.0 - exp(-uCloud.z * vFluid.y * (max(depth, 0.0) + 0.5)), 0.0, 1.0) * (1.0 - uUnder), red = vFluid.z * max(1.0 - uUnder, solid(clamp(vFluid.z, 0.0, 1.0)) * smoothstep(0.05, -0.05, uCloud.y)); // (under it, clouded() sees to it; with the lens still just over it, blood hides as much as it ever does)
  hid = sunk = flows = buried(red, depth) * smoothstep(0.55, 0.95, pool);
  vec3 dye = vec3(0.84, 0.66, 0.44);
  if (pool > 0.98 && depth > 0.6 + 1.6 * depthPx) { // well under a pool: its colour is all there is to see
    w.wet = 1.0; w.slope = vec3(0.0); rough = 0.4;
    w.albedo = mix(w.albedo * vec3(1.0, 0.80, 0.74), dye, ink * 0.95);
    if (red > 0.0) w.albedo = bled(mix(w.albedo, BARE, hid), red, depth);
    return;
  }
  float n0 = vnoise(Q * 0.36);
  float trail = max(vPool.w * smoothstep(-1.2, 0.2, depth + 1.0 * (n0 - 0.5)), vGore.z); // where fluid ran, or a jet splashed it
  if (vGore.y > 0.001) { // a smear of the blood that ran here: a stain with no edge if it was thin, patches of it if it was whole
    float whole = vGore.y * vGore.y, mm = 0.09 * trail * smoothstep(mix(0.25, 0.45, whole), mix(0.75, 0.55, whole), vnoise(Q * 1.3 + 77.0) + 0.6 * trail - 0.3);
    whole *= buried(vGore.y, mm); hid = max(hid, whole);
    w.albedo = bled(mix(w.albedo, BARE, whole), vGore.y, mm);
  }
  float left = mix(0.85 * trail, smoothstep(0.0, 0.6, trail), film); // the coat that leaves
  if (cover < 0.02) { // only wet from what ran here before
    w.wet = mix(w.wet, 1.0, 0.85 * trail);
    w.albedo *= mix(vec3(1.0), vec3(0.94, 0.84, 0.80), 0.25 * trail);
    w.coat = left; w.slope *= 1.0 - w.coat;
    if (w.coat > 0.01) coatTilt(w, 0.0, 1.0, 0.0);
    return;
  }
  float way = vPool.z < 0.0 ? -1.0 : 1.0, v = smoothstep(2.0, 32.0, abs(vPool.z));
  float seam = 1.0 - smoothstep(0.3, 1.0, vSeam); // it is drawn along one airway: its own shape fades where it meets the next
  // the stream's edge is frayed by a pattern that lies still
  float n1 = vnoise(Q * 0.9 + 21.0);
  float lie = depth + (1.0 - pool) * (1.1 * (n0 - 0.5) + 0.7 * (n1 - 0.5) - 0.9 * (1.0 - cover));
  float soft = mix(0.30, 0.07, red), on = smoothstep(0.05 - soft, 0.05 + soft, lie) * smoothstep(0.02, 0.2, cover); // (blood ends in a plain edge, where it stops hiding the wall)
  float under = on * pool * smoothstep(0.0, 0.5, depth), runs = on * (1.0 - under);
  w.wet = mix(w.wet, 1.0, max(on, 0.85 * trail));
  w.slope *= 1.0 - max(on, 0.85 * trail);
  // clear fluid: a little darker and redder with depth; mucus and blood have a colour of their own
  w.albedo *= mix(vec3(1.0), vec3(0.94, 0.84, 0.80), 0.6 * runs + 0.25 * trail);
  w.albedo *= mix(vec3(1.0), vec3(1.0, 0.80, 0.74), under);
  w.albedo = mix(w.albedo, dye, on * ink * (0.45 + 0.5 * smoothstep(0.0, 1.2, lie)));
  if (red > 0.0) {
    float mm = on * (0.20 + 0.55 * max(lie, 0.0)) * (0.7 + 0.6 * n1);
    flows = max(flows, buried(red, mm)); hid = max(hid, flows);
    w.albedo = bled(mix(w.albedo, BARE, flows), red, mm);
  }
  // It is seen by what its surface mirrors, so only that surface is worked out here: it stands in low, smooth swells drawn
  // out along the airway, with finer ones that travel with it where it runs, and rounds off at its edge
  float lip = clamp((lie + 0.25) / 0.6, 0.0, 1.0);
  w.coat = max(runs, left * (1.0 - under));
  coatTilt(w, v, way, runs);
  w.tilt += vec3(0.0, 1.0, 0.0) * (-1.5 * lip * (1.0 - lip) * (1.0 - pool) * smoothstep(0.02, 0.2, cover));
  // a pool ends in a fine bright line where it climbs the wall: no thinner than a point of the picture, but fainter, and
  // softer and fainter very near the lens, which cannot focus there
  float wr = 0.035 + 0.6 * depthPx + 0.025 * max(0.0, 7.0 - d), de = depth / wr;
  float rim = vFluid.w * smoothstep(0.55, 0.95, pool) * smoothstep(0.12, 0.45, depthPx / max(mmPerPx, 1e-4)) * exp(-de * de) * (0.035 / wr) * smoothstep(0.28, 0.58, vnoise(vec3(vWorld * 0.8 + vec3(0.0, 0.0, uTime * 0.6))));
  glint += seam * rim * 2.2 * (0.35 + 1.3 * smoothstep(0.42, 0.62, n1)) * smoothstep(0.02, 0.2, cover);
  rough = 1.0 - 0.6 * on;
}

// Mucus that sticks to the wall round the lumps of it (mucus.js): threads that branch, and flecks
void coated(inout Wall w, float mmPerPx) {
  float n0 = vnoise(Q * 0.8 + 5.0), n1 = vnoise(Q * 1.9 + 31.0);
  float gate = smoothstep(0.50, 0.72, vnoise(Q * 0.23 + 60.0)) * smoothstep(0.05, 0.6, vCoat);
  if (gate < 0.01) return;
  vec3 q = Q + 1.6 * vec3(n0, n1, n0 * n1);
  float a = abs(2.0 * vnoise(q * 0.42 + 13.0) - 1.0), wide = 0.05 + 0.5 * mmPerPx;
  float on = (1.0 - smoothstep(0.3 * wide, wide, a)) * min(1.0, 0.06 / wide);
  on = 0.6 * gate * max(on, smoothstep(0.66, 0.80, vnoise(q * 0.75 + 44.0)));
  w.albedo = mix(w.albedo, mix(vec3(0.58, 0.47, 0.33), vec3(0.15, 0.007, 0.006), vGore.x) * (0.8 + 0.4 * n1), on);
  w.wet = mix(w.wet, 1.0, on);
}

${WOUND_GLSL}

#if UPPER > 0
${FALL_GLSL}
Wall upperWall(float mmPerPx, float epiT) {
  Wall w;
  w.slope = vec3(0.0); w.coat = 0.0; w.tilt = vec3(0.0); w.bend = 0.0;
  vec4 patches = tints(P * 0.21 + 13.0); // blotches, pale patches, where vessels show
  float blot = smoothstep(0.48, 0.78, patches.r), pale = smoothstep(0.5, 0.82, patches.g);
#if DETAIL > 1
  float caps = capillaries(P, mmPerPx, smoothstep(0.45, 0.72, patches.b));
  if (epiT > 0.3) caps = max(caps, epiT * 0.7 * capillaries(P * 2.1 + 47.0, 2.1 * mmPerPx, 0.35 + 0.65 * smoothstep(0.3, 0.6, patches.r)));
#else
  float caps = 0.0;
#endif
#if DETAIL > 0
  w.wet = 0.45 + 0.55 * smoothstep(0.3, 0.72, tints(P * 0.38 + 17.0).r);
#else
  w.wet = 0.7;
#endif
#if DETAIL > 1
  w.height = (0.058 * vnoise(P * 3.1) + 0.022 * vnoise(P * 6.7 + 7.3)
    + 0.14 * fbm(P * 0.5 + 3.7) + 0.07 * beads(P, mmPerPx, 0.55) * w.wet);
#elif DETAIL > 0
  w.height = (0.05 * vnoise(P * 3.1) + 0.14 * (0.65 * vnoise(P * 0.5 + 3.7) + 0.35 * vnoise(P * 1.1 + 15.0)));
#else
  w.height = 0.0;
#endif
  float aUp = dot(P - uGlottis, uLarynxUp), inlet = smoothstep(8.0, 16.0, aUp) * (1.0 - smoothstep(26.0, 44.0, aUp));
  // the epiglottis is smooth: thin mucosa drawn tight over cartilage, under an even wet film. The folds and mounds round
  // the inlet are half-way there
  float tight = max(epiT, 0.6 * inlet);
  w.height *= 1.0 - 0.85 * tight; w.wet = mix(w.wet, 0.85, 0.7 * epiT);
#if DETAIL > 0
  if (tight > 0.01) { w.coat = 0.55 * tight; w.tilt = 0.22 * swells(P, 0.0, 1.0, w.bend); w.bend *= 0.3; }
#endif
  // creamier in the larynx, pinker above it in the pharynx and mouth (height above the glottis, mm)
  vec3 c = mix(vec3(0.80, 0.42, 0.255), vec3(0.82, 0.355, 0.265), smoothstep(26.0, 44.0, aUp));
  c = mix(c, vec3(0.82, 0.35, 0.235), 0.7 * inlet); // salmon round the inlet
  c = mix(c, vec3(0.72, 0.235, 0.17), 0.55 * blot);
  c = mix(c, vec3(0.87, 0.60, 0.39), 0.4 * pale);
  c *= 0.93 + 0.14 * tint(P * 0.9 + 31.0).r;
  // the epiglottis: salmon pink, with the yellow of the cartilage showing through in patches, and fine vessels over it
  vec3 leaf = mix(vec3(0.83, 0.32, 0.215), vec3(0.87, 0.44, 0.24), smoothstep(0.42, 0.75, 0.6 * patches.g + 0.4 * tint(P * 0.45 + 5.0).g));
  leaf = mix(leaf, vec3(0.74, 0.27, 0.21), 0.35 * blot);
  c = mix(c, leaf * (0.96 + 0.08 * patches.a), epiT);
  // the mouth, in front of the bend: the tongue below, darker and rough with papillae either side of its groove, and the
  // palate above, paler, with ridges across it behind the front teeth
  float back = dot(P - uGlottis, uLarynxBack), mouth = 1.0 - smoothstep(-24.0, -8.0, back);
  if (mouth > 0.0) {
    float side = dot(P - uGlottis, cross(uLarynxBack, uLarynxUp)), level = aUp - 71.0 - 0.087 * (back + 32.0);
    float tongue = mouth * smoothstep(3.0, -2.0, level + 5.0 * (patches.b - 0.5) + 0.35 * max(0.0, abs(side) - 14.0)), palate = mouth - tongue;
    float groove = exp(-side * side / 1.4) * tongue * smoothstep(-52.0, -44.0, back), nap = 0.5 * vnoise(P * 2.6 + 21.0) + 0.5 * vnoise(P * 6.3 + 5.0);
    vec3 dorsum = mix(vec3(0.70, 0.245, 0.21), vec3(0.78, 0.40, 0.335), 0.8 * nap + 0.6 * (patches.a - 0.5));
    dorsum = mix(dorsum, vec3(0.68, 0.14, 0.125), 0.55 * beads(P * 0.6, 0.6 * mmPerPx, 0.3)); // the larger, red ones
    c = mix(c, dorsum * (1.0 - 0.4 * groove), tongue);
    c = mix(c, vec3(0.86, 0.45, 0.355) * (0.94 + 0.1 * patches.a), 0.8 * palate);
    float across = (back + 47.0 + 0.10 * abs(side)) * 2.3 + 5.0 * patches.b + 2.0 * patches.r, ridge = 0.5 + 0.5 * sin(across);
    ridge *= palate * smoothstep(0.5, 3.0, abs(side)) * smoothstep(15.0, 6.0, abs(side)) * smoothstep(-36.0, -42.0, back);
    c = mix(c, vec3(0.90, 0.56, 0.45), 0.25 * ridge);
#if DETAIL > 0
    w.height = w.height * (1.0 - 0.6 * mouth) + 0.14 * nap * tongue - 0.5 * groove + 0.24 * ridge;
#endif
    w.wet = mix(w.wet, 0.35, 0.8 * tongue);
  }
  w.albedo = mix(c, vec3(0.55, 0.10, 0.09), (0.45 - 0.2 * inlet * (1.0 - epiT)) * caps * (1.0 - 0.7 * mouth));
  return w;
}

// The cords (folds.js). vAround: the place along the fold, how far out from its free edge, how far above it, and which
// fold it is. The pattern goes by that place, so it moves with the tissue. ribbon: how much of the cord's own pale,
// pearly cover there is here; it is gone behind the vocal process, and the ventricle beside it is dark.
Wall foldWall(float mmPerPx, out float ribbon) {
  Wall w;
  float shade = 1.0;
  w.slope = vec3(0.0); w.coat = 0.0; w.tilt = vec3(0.0); w.bend = 0.0;
  float p = vAround.x, u = vAround.y, h = vAround.z;
  vec3 q = vec3(p, u, h) + 31.0 * vAround.w;
  vec4 t = tints(q * vec3(0.30, 0.8, 0.8));
  vec3 tan_ = mix(vec3(0.66, 0.35, 0.245), vec3(0.72, 0.43, 0.31), smoothstep(0.35, 0.65, t.r));
  tan_ = mix(tan_, vec3(0.60, 0.22, 0.17), 0.35 * smoothstep(0.5, 0.8, t.g));
  if (abs(vAround.w) > 1.5) { // the false cord: smooth, and duller than what is round it
    ribbon = 0.0;
    w.albedo = mix(tan_, vec3(0.50, 0.17, 0.13), 0.55 * (1.0 - smoothstep(-1.6, -0.2, h))); // redder under its edge
    w.wet = 0.12 + 0.25 * smoothstep(0.55, 0.8, t.b);
  } else {
    float cover = 1.0 - smoothstep(5.8, 9.0, p + 0.8 * (t.a - 0.5));
    ribbon = cover * (1.0 - smoothstep(2.1, 3.0, u + 0.5 * (t.b - 0.5))) * smoothstep(-2.6, -1.2, h);
    vec3 pale = mix(vec3(0.78, 0.62, 0.47), vec3(0.84, 0.70, 0.55), t.r);
    w.albedo = mix(tan_, pale, 0.92 * ribbon);
    w.albedo = mix(w.albedo, vec3(0.62, 0.17, 0.12), 0.35 * ribbon * smoothstep(0.56, 0.72, tint(vec3(p * 0.12, u * 1.6, h) + 9.0).r)); // a few fine vessels along it
    float into = smoothstep(2.3, 4.2, u) * step(0.0, h) * smoothstep(-8.5, -6.5, p) * (1.0 - smoothstep(4.0, 9.0, p)); // the ventricle
    w.albedo *= 1.0 - 0.84 * into; shade = 1.0 - into;
    w.wet = mix(0.5, 0.7, ribbon);
  }
  w.wet *= shade;
#if DETAIL > 1
  w.height = 0.05 * vnoise(q * 1.7) + 0.012 * (1.0 - ribbon) * vnoise(q * 5.3);
#elif DETAIL > 0
  w.height = 0.05 * vnoise(q * 1.7);
#else
  w.height = 0.0;
#endif
  // where it runs into the side wall it looks like the wall
  float join = shade * (1.0 - ribbon) * (1.0 - smoothstep(0.0, ${FILLET.toFixed(1)}, vWall.w));
  if (join > 0.0) {
    Wall o = upperWall(mmPerPx, 0.0);
    w.albedo = mix(w.albedo, o.albedo, join); w.height = mix(w.height, o.height, join); w.slope = join * o.slope; w.wet = mix(w.wet, o.wet, join);
  }
  return w;
}
#endif

void main() {
  if (length(gl_FragCoord.xy * uPx - 1.0) > 1.0) discard; // the corners of the square, outside the round image
  float mmPerPx = length(fwidth(vWorld));
  P = vWorld - vMoved; bends = 1.0; hid = sunk = flows = raw = 0.0; lean = vec3(0.0);
#if UPPER > 0
  if (uFall > 0.0 && vTis > 0.99 && vTis < 4.5 && vBranch > -1.5) P -= uLarynxBack * (uFall * sag(dot(vWorld - uGlottis, uLarynxUp))); // the pattern goes with what has fallen back
#endif
  Q = vTis > 4.5 ? vAround.xyz + 31.0 * vAround.w : P;
  film = smoothstep(0.0, 0.3, vGore.z);
#if UPPER > 0
  film = max(film, clamp(vTis, 0.0, 1.0));
#endif
  webPx = fwidth(vCarina.x); depthPx = fwidth(vPool.x);
  vec3 L = uLight - vWorld;
  float d2 = dot(L, L);
  // a back face close to a lens that is pressed onto the mucosa means the view is inside the wall: show it as the lens
  // lying on the wall. Otherwise it is only the far side of a thin edge, and is lit like the wall round it.
  if (!gl_FrontFacing && d2 < 16.0 * uInWall) { gl_FragColor = vec4(vec3(0.66, 0.13, 0.075) * uGain / (uD0 * uD0), 1.0); return; }
  vec3 l = L * inversesqrt(max(d2, 1e-6));
  // seen through the waves of a pool the wall under it wavers, and they gather the light into bright, moving bands
  if (uWet > 0.0 && vWave > 0.02 && vPool.x > 0.0) {
    vec4 h = waves(vWorld.xz);
    vec3 c = churned(vWorld.xz);
    float under = min(vPool.x, 4.0) * vFluid.x * (1.0 - smoothstep(10.0, 32.0, sqrt(d2)));
    P.xz += 0.9 * under * (vWave * h.yz + 0.6 * c.yz);
    bends = mix(1.0, 1.0 / clamp(1.0 - 0.6 * vWave * under * h.w, 0.5, 1.5), smoothstep(0.0, 0.8, under));
  }

  Wall w;
#if UPPER > 0
  // the upper airway (mouth start) fades into the tree below the cords
  float upperT = clamp(vTis, 0.0, 1.0), cordT = 0.0;
  if (upperT <= 0.0) w = treeWall(mmPerPx);
  else if (vTis > 4.5) w = foldWall(mmPerPx, cordT);
  else {
    w = upperWall(mmPerPx, clamp(0.5 * (vTis - 1.0), 0.0, 1.0));
    if (upperT < 1.0) {
      Wall t = treeWall(mmPerPx);
      w.albedo = mix(t.albedo, w.albedo, upperT); w.height = mix(t.height, w.height, upperT); w.wet = mix(t.wet, w.wet, upperT); w.slope = mix(t.slope, w.slope, upperT);
    }
  }
#else
  float cordT = 0.0;
  w = treeWall(mmPerPx);
#endif
  float glint = 0.0, rough = 1.0; // rough: how plain the relief is (scaling the height itself would draw a step at the water's edge)
  if (uGel > 0.0 && vCoat > 0.05) coated(w, mmPerPx);
  if (uWet > 0.0 && ((vPool.x > -2.5 && vPool.y + vPool.w > 0.01) || vGore.z > 0.01)) wetWall(w, glint, rough, mmPerPx, sqrt(d2));
  if (uWound.w > 0.0) {
    float open = (1.0 - flows) * (1.0 - vFluid.x * smoothstep(-0.05, 0.10, vPool.x));
    wounded(w, rough, open, mmPerPx);
    if (uSpillN > 0 && distance(Q, uSpillAt.xyz) < uSpillAt.w) spilled(w, rough, open);
  }
  rough *= 1.0 - sunk; w.slope *= 1.0 - sunk;
#if UPPER > 0
  if (vTis > 4.5) w.tilt = mat3(uLarynxBack, cross(uLarynxBack, uLarynxUp) * sign(vAround.w), uLarynxUp) * w.tilt; // (on a cord that is worked out along it, out from its edge and up)
#endif
  // where suction was held: a redder patch, and petechiae, dark red points of a fifth to half a millimetre
  if (vMark > 0.01) {
    vec3 p = Q / 0.6, cell = floor(p);
    vec3 o = vec3(hash13(cell + 1.3), hash13(cell + 2.7), hash13(cell + 4.1));
    float point = step(0.35, hash13(cell + 5.9)) * (1.0 - smoothstep(0.14, 0.32, length(p - cell - 0.3 - 0.4 * o)));
    w.albedo = mix(w.albedo, vec3(0.60, 0.075, 0.06), 0.65 * smoothstep(0.0, 0.7, vMark * (0.35 + 1.3 * tint(Q * 1.1).x)));
    w.albedo = mix(w.albedo, vec3(0.22, 0.012, 0.014), 0.9 * point * smoothstep(0.28, 0.45, vMark));
  }
  // too near the lens to focus
  float close = 1.0 - smoothstep(1.4, 3.6, sqrt(d2));
  w.albedo = mix(w.albedo, vec3(0.68, 0.19, 0.115), 0.8 * close * (1.0 - hid));
  w.height *= 1.0 - close; w.slope *= 1.0 - close;
  // under water nothing glints and the reds deepen; after a flush the wall stands wetter
  w.albedo *= mix(vec3(1.0), vec3(1.0, 0.80, 0.74), uUnder);
  w.wet = mix(w.wet, 1.0, 0.8 * uShine);
  float gloss = (1.0 - sunk) * (1.0 - close) * (1.0 - uUnder) * (1.0 + 0.8 * uShine) * (1.0 - 0.8 * clamp(uFold, 0.0, 1.0));
  gloss *= 1.0 - film * vFluid.x * smoothstep(0.0, 0.6, vPool.x); // (in the throat a wall under a pool can face the light: no glint comes from there)
#if DETAIL > 0
  vec3 n = perturb(vWorld, normalize(vNormal), w.height, 0.8, rough);
#else
  vec3 n = normalize(vNormal);
#endif
  if (hid > 0.01) n = tilted(n, lean, 0.8);

  float ndl = dot(n, l);
  float diff = max((ndl + uWrap) / (1.0 + uWrap), 0.0) * bends;
  diff = mix(mix(diff, 0.30 + 0.70 * diff, raw), 0.42 + 0.58 * max(ndl, 0.0), hid); // (raw tissue and blood let light a little way in, and have no black side)
  diff = mix(diff, 0.35 + 0.65 * max(-l.y, 0.0), sunk); // (lit as the pool's own surface is, water-surface.js)
  // the light is at the eye, so the half vector is the light direction. Wet film: a sharp highlight that clips to
  // white and a softer sheen, stronger where the film is thicker; the smooth cords take a broader, pearly one
#if DETAIL > 1
  float cl = max(dot(tilted(n, w.slope, 0.8), l), 0.0);
#else
  float cl = max(ndl, 0.0);
#endif
#if DETAIL > 0
  float spec = (pow(cl, 380.0) * 3.0 + pow(cl, 48.0) * 0.32) * w.wet + pow(cl, 10.0) * 0.04;
#else
  float spec = (pow(cl, 380.0) * 1.5 + pow(cl, 48.0) * 0.10) * w.wet + pow(cl, 10.0) * 0.04; // (with no relief to break it up, a broad sheen shows the facets of the wall)
#endif
  // fluid on the wall: smooth and glossy. It fills the relief under it, and catches the light more readily than one
  // point of light would make it, since that is wider and comes back from the walls as well. A small, hard reflection of
  // the scope's light, spread and fainter by as much where the film turns so fast that it would be finer than a point of
  // the picture (it would break into dots) or is too near to focus, and the lit airway mirrored in it
  if (w.coat > 0.01) {
    vec3 n0 = normalize(vNormal), side = n0 - l * dot(n0, l); // (no point of it leans further from the light than 0.36, about 20 degrees, or about 45 where all the wall is wet)
    vec3 nc = tilted(normalize(l + side * min(1.0, (0.36 + 0.40 * film) / max(length(side), 1e-3))), w.tilt, 2.0);
    float c = clamp(dot(nc, l), 0.0, 1.0), fine = min(0.5 * w.bend * mmPerPx / sqrt(max(ndl, 0.15)), 0.12), wide = fine + 0.020 * max(0.0, 7.0 - sqrt(d2)), e = 1.0 / (1.0 / 900.0 + wide * wide);
    float mirror = 0.03 + 0.97 * pow(max(1.0 - c, 0.0), 4.0), hot = pow(max(c, 0.0), e) * 6.0 * pow(max(e, 0.0) / 900.0, 0.8) + pow(max(c, 0.0), 60.0) * 0.22;
    spec = mix(spec, hot + mirror * 0.75 * smoothstep(0.15, 0.95, c), w.coat);
  }
  spec *= mix(0.10, 1.0, smoothstep(2.5, 9.5, sqrt(d2))); // next to the lens it is out of focus: a faint sheen, not white
  spec = mix(spec, pow(cl, 200.0) * 1.0 + pow(cl, 60.0) * 0.12, cordT * (1.0 - w.coat)) + glint; // (wet, they shine like the rest)
  float beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam)));
  float fall = uGain * beam / (d2 + uD0 * uD0);
  vec3 lit = w.albedo * diff * mix(fall, mix(lamped(fall), evened(fall), sunk), hid) + vec3(1.0, 0.93, 0.9) * spec * gloss * fall;
  if (uFroth > 0.0) { // froth on its way to the channel
    float d = sqrt(d2), much = rises(vWorld);
    if (much > 0.01) {
      vec2 comb = combed(vWorld, d);
      float on = smoothstep(0.25, 1.05, much + 0.75 * (comb.y - 0.45)) * (1.0 - 0.7 * uUnder); // thin at its edges, where the wall shows through
      lit = mix(lit, bled(WHITE, uFrothB, 0.12) * comb.x * (0.55 + 0.45 * max(ndl, 0.0)) * glows(d) * min(fall, 2.5) + vec3(1.0, 0.96, 0.93) * 0.5 * spec * gloss * fall, 0.93 * on);
    }
  }
  lit = clouded(lit, 1.0, vWorld, sqrt(d2), l);
  gl_FragColor = vec4(clamp(lit, 0.0, 1e4), 1.0);
}`;

/**
 * Random values on a 64 x 64 x 64 lattice that tiles, for the shader's noise: r the value at the point, g, b and a
 * those of its neighbours toward +x, +y and both. The same numbers every time.
 */
export function noiseTexture() {
  const n = 64, v = new Uint8Array(n * n * n);
  let s = 0x6d2b79f5;
  for (let i = 0; i < v.length; i++) { // xorshift32
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    v[i] = s >>> 24;
  }
  const data = new Uint8Array(4 * v.length);
  for (let z = 0, o = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, o += 4) {
        const a = n * (y + n * z), b = n * (((y + 1) & (n - 1)) + n * z), x1 = (x + 1) & (n - 1);
        data[o] = v[a + x]; data[o + 1] = v[a + x1]; data[o + 2] = v[b + x]; data[o + 3] = v[b + x1];
      }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

export function makeAirwayMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    defines: { DETAIL: 2, UPPER: 1 },
    uniforms: {
      uHalf: { value: Math.PI / 3 }, // the angle at the edge of the square drawn (endoscope-view.js)
      uPx: { value: 2 / 1024 },      // 2 over its side in pixels
      uNoise: { value: noiseTexture() },
      uLight: { value: new THREE.Vector3() },
      uBeam: { value: new THREE.Vector3(0, 0, -1) }, // the way the lens looks
      uInWall: { value: 1 }, // 1 with the lens on or in the wall, 0 clear of it
      uGain: { value: 70 },
      uD0: { value: 2.0 },
      uWrap: { value: 0.35 },
      uRingPitch: { value: 5.5 },
      uGlottis: { value: new THREE.Vector3() },
      uLarynxUp: { value: new THREE.Vector3(0, 0, 1) }, uLarynxBack: { value: new THREE.Vector3(0, 1, 0) },
      uNotch: { value: new THREE.Vector3() }, uSqueeze: { value: new THREE.Vector2() }, uHeave: { value: new THREE.Vector3() }, uHeaved: { value: new THREE.Vector3() }, uFall: { value: 0 }, uCordHalf: { value: new THREE.Vector4(4, 4, 7, 7) }, uCordRest: { value: new THREE.Vector2(4, 7) }, uCordAt: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uFalseTop: { value: new THREE.Vector3() }, // (folds.js)
      uUnder: { value: 0 }, uShine: { value: 0 }, uCloud: { value: new THREE.Vector4(0, 0, MILKY, 0) }, uStain: { value: 0 }, uTinge: { value: 0 }, // (cloud.js)
      uFluid: { value: null }, uWet: { value: 0 }, uGel: { value: 0 }, uGore: { value: 0 }, uTime: { value: 0 }, uWave: { value: 0 }, uChurn: { value: new THREE.Vector4() }, // the fluid in the airways (water-surface.js)
      uFroth: { value: 0 }, uFrothB: { value: 0 }, uPort: { value: new THREE.Vector3() }, uRuns: { value: 0 }, uRise: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 1)) }, uRiseK: { value: new THREE.Vector3() }, uRiseF: { value: new THREE.Vector3() }, // (froth.js)
      uFold: { value: 0 }, uFoldAt: { value: new THREE.Vector3() }, uFoldN: { value: new THREE.Vector3(1, 0, 0) }, uFoldReach: { value: new THREE.Vector2(6, 9) },
      uShown: { value: 1 }, ...woundUniforms(), // (cloud.js, wound.js)
      uMarks: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uMarkK: { value: new Array(8).fill(0) }, uMarkN: { value: 0 },
    },
    side: THREE.DoubleSide,
  });
}

/** BufferGeometry from the mesh arrays built by mesh.js. */
export function airwayGeometry(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('aBranch', new THREE.BufferAttribute(m.aBranch, 1));
  g.setAttribute('aTis', new THREE.BufferAttribute(m.aTis, 1));
  g.setAttribute('aAround', new THREE.BufferAttribute(m.aAround, 4));
  g.setAttribute('aWall', new THREE.BufferAttribute(m.aWall, 4));
  g.setAttribute('aCarina', new THREE.BufferAttribute(m.aCarina, 3));
  g.setAttribute('aSlice', new THREE.BufferAttribute(m.aSlice, 4));
  g.setAttribute('aSeam', new THREE.BufferAttribute(m.aSeam, 1));
  g.setAttribute('aPress', new THREE.BufferAttribute(m.aPress, 3));
  g.setAttribute('aSpent', new THREE.BufferAttribute(m.aSpent, 3));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}
