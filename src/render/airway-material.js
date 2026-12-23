// Mucosa shader: wet mucosa lit by the scope's own light at the lens, falloff 1/(d^2 + d0^2) and dimmer toward the
// edge of the beam, soft wrap diffuse and a wet film that breaks the light into sharp glints. Output is linear
// HDR; exposure, tone mapping, glare and the lens effects are applied in the post pass.
//
// Two looks, both tuned by eye against published photos (nothing is taken from them):
// - the bronchial tree (22/12/2026): pink to beige mucosa; cartilage rings in the trachea that turn into faint,
//   broken plates toward the segments, none on the posterior membrane; lengthwise folds on the membrane and in
//   the smaller bronchi; fine capillaries; and at every carina a pale, taut edge that spreads onto the walls at
//   both ends, like the web between two fingers;
// - the upper airway of the mouth start: cream-pink mucosa with blotchy redness and branching capillaries, pearly
//   cords and a pale epiglottis.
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
import { CLOUD, MILKY } from './cloud.js';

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
}`;

const vertexShader = /* glsl */ `
${FISHEYE}
${WAVES}
uniform vec3 uBeam;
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
void fluidAt(float slice, vec3 p, out vec4 pool, out vec4 fluid, out float wave) { // between the middles of two slices, a bit of each
  int a = int(slice);
  float f = slice - float(a);
  vec4 pa = texelFetch(uFluid, ivec2(0, a), 0), pb = texelFetch(uFluid, ivec2(0, a + 1), 0);
  vec4 q = mix(texelFetch(uFluid, ivec2(1, a), 0), texelFetch(uFluid, ivec2(1, a + 1), 0), f);
  pool = vec4(mix(dot(pa.xyz, p) - pa.w, dot(pb.xyz, p) - pb.w, f), q.xyz);
  vec4 e = mix(texelFetch(uFluid, ivec2(2, a), 0), texelFetch(uFluid, ivec2(2, a + 1), 0), f);
  fluid = vec4(q.w, e.xyz); wave = e.w;
}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vMark = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uMarkN) break;
    vMark = max(vMark, uMarkK[i] * (1.0 - smoothstep(0.4 * uMarks[i].w, uMarks[i].w, distance(w.xyz, uMarks[i].xyz))));
  }
  vPool = vec4(-9.0, 0.0, 0.0, 0.0); vFluid = vec4(0.0); vSeam = aSeam; vWave = 0.0; vCoat = 0.0;
  if (uGel > 0.0 && aSlice.x >= 0.0) {
    ivec2 i = ivec2(int(aSlice.x), int(aSlice.x) + 1);
    vCoat = mix(texelFetch(uFluid, ivec2(3, i.x), 0).x, texelFetch(uFluid, ivec2(3, i.y), 0).x, fract(aSlice.x));
  }
  if (uWet > 0.0 && aSlice.x >= 0.0) {
    float wave;
    fluidAt(aSlice.x, w.xyz, vPool, vFluid, vWave);
    if (aSlice.w > 0.0) {
      vec2 k = vec2(floor(aSlice.w) / 1000.0, fract(aSlice.w));
      vec4 pool, fluid;
      vPool *= 1.0 - k.x - k.y; vFluid *= 1.0 - k.x - k.y; vWave *= 1.0 - k.x - k.y;
      fluidAt(aSlice.y, w.xyz, pool, fluid, wave);
      vPool += k.x * pool; vFluid += k.x * fluid; vWave += k.x * wave;
      if (k.y > 0.0) { fluidAt(aSlice.z, w.xyz, pool, fluid, wave); vPool += k.y * pool; vFluid += k.y * fluid; vWave += k.y * wave; }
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
  vBranch = aBranch; vTis = aTis; vAround = aAround; vWall = aWall; vCarina = aCarina;
  gl_Position = fisheye((viewMatrix * w).xyz);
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
uniform vec3 uGlottis;
uniform vec3 uLarynxUp;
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
vec3 P;       // the place on the wall seen here: vWorld, or where the waves on the water over it bend the sight of it to
float bends;  // and how much light they bend onto it (1 as it was)
float roundPx, depthPx; // how much the place round the airway, and the depth of fluid, change from one point to the next (mm)
float webPx; // how much the place across a carina's web changes from one point to the next (main)

${NOISE}
${CLOUD}
${FROTH}
uniform float uFroth; // 0: none anywhere
float fbm(vec3 p) {
  return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.1 + 7.3) + 0.15 * vnoise(p * 4.3 + 1.7);
}
vec4 tints(vec3 p) { return 0.55 * tint(p) + 0.3 * tint(p * 2.1 + 7.3) + 0.15 * tint(p * 4.3 + 1.7); }

// what the wall is like at this point: colour, relief (mm), how wet it is (0..1), and the relief of the clear film
// on it (mm), which bends the highlights but not the shading of the tissue under it
struct Wall { vec3 albedo; float height; float wet; float film; };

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
    stripe = 0.5 + 0.5 * sin(turns * atan(cs.y, cs.x) + 5.0 * wander);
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
  float strands = near * (1.0 - smoothstep(0.0, 0.6, up)) * (1.0 - smoothstep(0.8, 3.4, across)) * smoothstep(0.5, 0.75, tint(vec3(across * 2.3, P.xz * 0.16)).r);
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
  w.wet = 0.6; w.film = 0.0;
#if DETAIL > 0
  float patchy = smoothstep(0.42, 0.70, 0.6 * t2.b + 0.4 * t3.b);
  w.wet = 0.35 + 0.65 * patchy;
#endif
#if DETAIL > 1
  float threadW = patchy * (1.0 - smoothstep(0.10, 0.30, mmPerPx));
  if (threadW > 0.002) {
    float thread = 2.0 * vnoise(P * 1.1 + 2.0 * vec3(mid, lo, mid) + 41.0) - 1.0;
    w.film = threadW * 0.14 / (1.0 + 14.0 * thread * thread) + patchy * 0.16 * beads(P, mmPerPx, 0.35);
  }
#endif
  return w;
}

// Fluid on the wall (fluid.js, water-surface.js). Where it runs it lies in threads that wander, part and join, drawn out
// the way they run, and breaks the light into dashes along them; it goes on over the lip of the next bronchus, since
// each point of the wall there lies between a slice of the one and a slice of the other. Under a pool the wall is
// darker and redder and has no glints of its own, and the pool has a bright edge where it climbs the wall. What it
// leaves behind stays wet for a while. glint: light on it that no relief here is fine enough to give; run: how much of
// what lies here is running, which stands steeper than tissue and catches the light more readily.
void wetWall(inout Wall w, inout float glint, inout float run, inout float rough, float mmPerPx, float d) {
  float depth = vPool.x, cover = vPool.y, pool = vFluid.x;
  float ink = clamp(1.0 - exp(-uCloud.z * vFluid.y * (max(depth, 0.0) + 0.5)) + 3.0 * vFluid.z, 0.0, 1.0) * (1.0 - uUnder); // (under it, cloudy() sees to it)
  vec3 dye = mix(vec3(0.84, 0.66, 0.44), vec3(0.34, 0.012, 0.01), clamp(3.0 * vFluid.z, 0.0, 1.0));
  if (pool > 0.98 && depth > 0.6 + 1.6 * depthPx) { // well under a pool: its colour is all there is to see
    w.wet = 1.0; w.film = 0.0; rough = 0.4;
    w.albedo = mix(w.albedo * vec3(1.0, 0.80, 0.74), dye, ink * 0.95);
    return;
  }
  float n0 = vnoise(vWorld * 0.36);
  float trail = vPool.w * smoothstep(-1.2, 0.2, depth + 1.0 * (n0 - 0.5));
  if (cover < 0.02) { // only wet from what ran here before
    w.wet = mix(w.wet, 1.0, 0.85 * trail);
    w.albedo *= mix(vec3(1.0), vec3(0.94, 0.84, 0.80), 0.25 * trail);
    return;
  }
  float way = vPool.z < 0.0 ? -1.0 : 1.0, v = smoothstep(2.0, 32.0, abs(vPool.z));
  float q = max(vAround.w, 0.8) * atan(vAround.z, vAround.y), s = vAround.x * way, off = vBranch * 5.17;
  float seam = 1.0 - smoothstep(0.3, 1.0, vSeam); // the threads are drawn along one airway: they fade where it meets the next
  // what bends the threads: one part (n0) lies still and frays the stream's edge, one drifts, one races. Each moves at
  // one speed, and how plain it is follows the stream's (moving a pattern by its local speed would tear it apart in time)
  float n1 = vnoise(vec3(q * 0.55 + 1.4 * n0, s * 0.26 - uTime * 3.4, off + 7.0));
  float n2 = vnoise(vec3(q * 1.10 + 2.0 * n0, s * 0.42 - uTime * 19.0, off + 19.0));
  float lie = depth + (1.0 - pool) * (1.0 * (n0 - 0.5) + 0.8 * v * seam * (n1 - 0.5) - 0.9 * (1.0 - cover));
  float on = smoothstep(-0.10, 0.22, lie) * smoothstep(0.02, 0.2, cover);
  float under = on * pool * smoothstep(0.0, 0.5, depth), runs = on * (1.0 - under);
  w.wet = mix(w.wet, 1.0, max(on, 0.85 * trail));
  w.film *= 1.0 - under;
  // clear fluid: a little darker and redder with depth; mucus and blood have a colour of their own
  w.albedo *= mix(vec3(1.0), vec3(0.94, 0.84, 0.80), 0.6 * runs + 0.25 * trail);
  w.albedo *= mix(vec3(1.0), vec3(1.0, 0.80, 0.74), under);
  w.albedo = mix(w.albedo, dye, on * ink * (0.45 + 0.5 * smoothstep(0.0, 1.2, lie)));
  // light on it: bright lines along the threads, a millimetre or so apart, that swell and end in points as they run,
  // and along the edge that climbs what the fluid meets. No thinner than a point of the picture, but fainter; and
  // softer very near the lens, which cannot focus there
  float soft = 0.7 * roundPx + 0.030 * max(0.0, 7.0 - d) + 1e-3, far = smoothstep(0.35, 1.3, depthPx);
  float at_ = 0.95 * q + 1.7 * n1 + 0.8 * v * n2, id = floor(at_), mm = abs(at_ - id - 0.5) / 0.95;
  float swell = smoothstep(0.50, 0.82, vnoise(vec3(id * 2.7 + 0.5, s * 0.52 - uTime * 22.0, off + 3.0)));
  float wide = 0.11 * swell, w1 = wide + soft;
  float lines = swell * (1.0 - smoothstep(0.25 * w1, w1, mm)) * wide / w1;
#if DETAIL > 1
  at_ = 2.3 * q + 2.6 * n1 + 1.5 * n2; id = floor(at_); mm = abs(at_ - id - 0.5) / 2.3;
  swell = smoothstep(0.52, 0.80, vnoise(vec3(id * 3.1 + 0.5, s * 0.75 - uTime * 33.0, off + 41.0)));
  wide = 0.06 * swell; w1 = wide + soft;
  lines = max(lines, swell * (1.0 - smoothstep(0.25 * w1, w1, mm)) * wide / w1);
#endif
  // they come in patches, and run together into a faint shimmer further off, where no single line could be made out
  lines *= (0.25 + 1.1 * smoothstep(0.42, 0.62, n1)) * (1.0 - 0.75 * far);
  float wr = 0.05 + 0.7 * depthPx + 0.5 * soft, le = lie / wr, de = depth / wr;
  float edge = exp(-le * le) * (0.05 / wr) * smoothstep(0.02, 0.2, cover) * smoothstep(0.50, 0.70, n2);
  float rim = vFluid.w * smoothstep(0.12, 0.45, depthPx / max(mmPerPx, 1e-4)) * exp(-de * de) * sqrt(0.05 / wr) * smoothstep(0.28, 0.58, vnoise(vec3(vWorld * 0.8 + vec3(0.0, 0.0, uTime * 0.6))));
  glint += seam * (runs * v * lines * 4.0 + (1.0 - pool) * edge * (0.4 + 1.8 * v)) + (0.35 + 0.65 * seam) * rim * 2.6 * smoothstep(0.02, 0.2, cover);
  // and its relief, which shades it from thread to thread
#if DETAIL > 0
  float fine = 1.0 - smoothstep(0.12, 0.45, mmPerPx);
  w.film = mix(w.film, 0.10 * n0 + v * (0.20 * n1 + 0.16 * n2), runs * fine * seam);
  run = runs * fine * seam;
#endif
  rough = 1.0 - 0.6 * on;
}

// Mucus that sticks to the wall round the lumps of it (mucus.js): threads that branch, and flecks
void coated(inout Wall w, float mmPerPx) {
  float n0 = vnoise(vWorld * 0.8 + 5.0), n1 = vnoise(vWorld * 1.9 + 31.0);
  float gate = smoothstep(0.50, 0.72, vnoise(vWorld * 0.23 + 60.0)) * smoothstep(0.05, 0.6, vCoat);
  if (gate < 0.01) return;
  vec3 q = vWorld + 1.6 * vec3(n0, n1, n0 * n1);
  float a = abs(2.0 * vnoise(q * 0.42 + 13.0) - 1.0), wide = 0.05 + 0.5 * mmPerPx;
  float on = (1.0 - smoothstep(0.3 * wide, wide, a)) * min(1.0, 0.06 / wide);
  on = 0.6 * gate * max(on, smoothstep(0.66, 0.80, vnoise(q * 0.75 + 44.0)));
  w.albedo = mix(w.albedo, vec3(0.58, 0.47, 0.33) * (0.8 + 0.4 * n1), on);
  w.wet = mix(w.wet, 1.0, on);
}

#if UPPER > 0
Wall upperWall(float mmPerPx, float cordT, float epiT) {
  Wall w;
  w.film = 0.0;
  vec4 patches = tints(vWorld * 0.21 + 13.0); // blotches, pale patches, where vessels show
  float blot = smoothstep(0.48, 0.78, patches.r), pale = smoothstep(0.5, 0.82, patches.g);
#if DETAIL > 1
  float caps = capillaries(vWorld, mmPerPx, smoothstep(0.45, 0.72, patches.b));
#else
  float caps = 0.0;
#endif
#if DETAIL > 0
  w.wet = 0.45 + 0.55 * smoothstep(0.3, 0.72, tints(vWorld * 0.38 + 17.0).r);
#else
  w.wet = 0.7;
#endif
  // the cords are smooth: little relief there
#if DETAIL > 1
  w.height = (1.0 - 0.8 * cordT) * (0.058 * vnoise(vWorld * 3.1) + 0.022 * vnoise(vWorld * 6.7 + 7.3)
    + 0.14 * fbm(vWorld * 0.5 + 3.7) + 0.07 * beads(vWorld, mmPerPx, 0.55) * w.wet);
#elif DETAIL > 0
  w.height = (1.0 - 0.8 * cordT) * (0.05 * vnoise(vWorld * 3.1) + 0.14 * (0.65 * vnoise(vWorld * 0.5 + 3.7) + 0.35 * vnoise(vWorld * 1.1 + 15.0)));
#else
  w.height = 0.0;
#endif
  // creamier in the larynx, pinker above it in the pharynx and mouth (height above the glottis, mm)
  float aUp = dot(vWorld - uGlottis, uLarynxUp);
  vec3 c = mix(vec3(0.78, 0.50, 0.34), vec3(0.80, 0.43, 0.35), smoothstep(26.0, 44.0, aUp));
  c = mix(c, vec3(0.72, 0.29, 0.23), 0.55 * blot);
  c = mix(c, vec3(0.86, 0.68, 0.48), 0.45 * pale);
  c *= 0.93 + 0.14 * tint(vWorld * 0.9 + 31.0).r;
  c = mix(c, vec3(0.55, 0.10, 0.09), 0.55 * caps * (1.0 - 0.85 * cordT) * (1.0 - 0.3 * epiT));
  c = mix(c, vec3(0.80, 0.74, 0.60), 0.9 * cordT);
  w.albedo = mix(c, vec3(0.88, 0.71, 0.52), 0.55 * epiT);
  return w;
}
#endif

void main() {
  if (length(gl_FragCoord.xy * uPx - 1.0) > 1.0) discard; // the corners of the square, outside the round image
  float mmPerPx = length(fwidth(vWorld));
  P = vWorld; bends = 1.0;
  webPx = fwidth(vCarina.x); roundPx = vAround.w * length(fwidth(vAround.yz)); depthPx = fwidth(vPool.x);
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
  float upperT = clamp(vTis, 0.0, 1.0);
  float cordT = clamp(1.0 - abs(vTis - 2.0), 0.0, 1.0);
  float epiT = clamp(1.0 - abs(vTis - 3.0), 0.0, 1.0);
  if (upperT <= 0.0) w = treeWall(mmPerPx);
  else {
    w = upperWall(mmPerPx, cordT, epiT);
    if (upperT < 1.0) {
      Wall t = treeWall(mmPerPx);
      w.albedo = mix(t.albedo, w.albedo, upperT); w.height = mix(t.height, w.height, upperT); w.wet = mix(t.wet, w.wet, upperT); w.film = mix(t.film, w.film, upperT);
    }
  }
#else
  float cordT = 0.0;
  w = treeWall(mmPerPx);
#endif
  float glint = 0.0, run = 0.0, rough = 1.0; // rough: how plain the relief is (scaling the height itself would draw a step at the water's edge)
  if (uGel > 0.0 && vCoat > 0.05) coated(w, mmPerPx);
  if (uWet > 0.0 && vPool.x > -2.5 && vPool.y + vPool.w > 0.01) wetWall(w, glint, run, rough, mmPerPx, sqrt(d2));
  // where suction was held: a redder patch, and petechiae, dark red points of a fifth to half a millimetre
  if (vMark > 0.01) {
    vec3 p = vWorld / 0.6, cell = floor(p);
    vec3 o = vec3(hash13(cell + 1.3), hash13(cell + 2.7), hash13(cell + 4.1));
    float point = step(0.35, hash13(cell + 5.9)) * (1.0 - smoothstep(0.14, 0.32, length(p - cell - 0.3 - 0.4 * o)));
    w.albedo = mix(w.albedo, vec3(0.60, 0.075, 0.06), 0.65 * smoothstep(0.0, 0.7, vMark * (0.35 + 1.3 * tint(vWorld * 1.1).x)));
    w.albedo = mix(w.albedo, vec3(0.22, 0.012, 0.014), 0.9 * point * smoothstep(0.28, 0.45, vMark));
  }
  // too near the lens to focus
  float close = 1.0 - smoothstep(1.4, 3.6, sqrt(d2));
  w.albedo = mix(w.albedo, vec3(0.68, 0.19, 0.115), 0.8 * close);
  w.height *= 1.0 - close; w.film *= 1.0 - close;
  // under water nothing glints and the reds deepen; after a flush the wall stands wetter
  w.albedo *= mix(vec3(1.0), vec3(1.0, 0.80, 0.74), uUnder);
  w.wet = mix(w.wet, 1.0, 0.8 * uShine);
  float gloss = (1.0 - close) * (1.0 - uUnder) * (1.0 + 0.8 * uShine) * (1.0 - 0.8 * clamp(uFold, 0.0, 1.0));
#if DETAIL > 0
  vec3 n = perturb(vWorld, normalize(vNormal), w.height, 0.8, rough);
#else
  vec3 n = normalize(vNormal);
#endif

  float ndl = dot(n, l);
  float diff = max((ndl + uWrap) / (1.0 + uWrap), 0.0) * bends;
  // the light is at the eye, so the half vector is the light direction. Wet film: a sharp highlight that clips to
  // white and a softer sheen, stronger where the film is thicker; the smooth cords take a broader, pearly one
#if DETAIL > 1
  float cl = max(dot(perturb(vWorld, mix(n, l, 0.55 * run), w.film, 0.8 + 2.2 * run, 1.0), l), 0.0);
#else
  float cl = max(ndl, 0.0);
#endif
  float spec = (pow(cl, 380.0) * 3.0 + pow(cl, 48.0) * 0.32 * (1.0 - 0.8 * run)) * w.wet + pow(cl, 10.0) * 0.04 * (1.0 - run);
  spec = mix(spec, pow(cl, 200.0) * 1.0 + pow(cl, 60.0) * 0.12, cordT) + glint;
  float beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam)));
  float fall = uGain * beam / (d2 + uD0 * uD0);
  vec3 lit = (w.albedo * diff + vec3(1.0, 0.93, 0.9) * spec * gloss) * fall;
  if (uFroth > 0.0) { // froth on its way to the channel
    float d = sqrt(d2), much = rises(vWorld);
    if (much > 0.01) {
      vec2 comb = combed(vWorld, d);
      float on = smoothstep(0.25, 1.05, much + 0.75 * (comb.y - 0.45)) * (1.0 - 0.7 * uUnder); // thin at its edges, where the wall shows through
      lit = mix(lit, WHITE * comb.x * (0.55 + 0.45 * max(ndl, 0.0)) * glows(d) * min(fall, 2.5) + vec3(1.0, 0.96, 0.93) * 0.5 * spec * gloss * fall, 0.93 * on);
    }
  }
  if (uCloud.x > 0.0) { vec4 c = cloudy(vWorld, sqrt(d2), l); lit = lit * c.a + c.rgb; }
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
      uLarynxUp: { value: new THREE.Vector3(0, 0, 1) },
      uUnder: { value: 0 }, uShine: { value: 0 }, uCloud: { value: new THREE.Vector4(0, 0, MILKY, 0) }, // (cloud.js)
      uFluid: { value: null }, uWet: { value: 0 }, uGel: { value: 0 }, uTime: { value: 0 }, uWave: { value: 0 }, uChurn: { value: new THREE.Vector4() }, // the fluid in the airways (water-surface.js)
      uFroth: { value: 0 }, uPort: { value: new THREE.Vector3() }, uRuns: { value: 0 }, uRise: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 1)) }, uRiseK: { value: new THREE.Vector3() }, uRiseF: { value: new THREE.Vector3() }, // (froth.js)
      uFold: { value: 0 }, uFoldAt: { value: new THREE.Vector3() }, uFoldN: { value: new THREE.Vector3(1, 0, 0) }, uFoldReach: { value: new THREE.Vector2(6, 9) },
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
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}
