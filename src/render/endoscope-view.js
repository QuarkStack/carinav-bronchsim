// The bronchoscope image: a camera at the lens looking along the tip axis, drawn straight as an equidistant fisheye
// circle (radius proportional to view angle, as a real wide-angle bronchoscope lens; airway-material.js, FISHEYE)
// into a linear HDR target, then one post pass over the circle that applies exposure, tone mapping, a soft glare
// round blown highlights, vignette and the circular mask, and everything that lies on the lens or against it: drops
// (out of focus, each a blurred, flipped image of what lies behind it with a milky, brighter rim where the scope's own
// light catches it), mucus, blood and fog, the water of a saline flush, and the wall itself when the lens rests on
// it; and a cough, which flings the wall across the view. What there is of each comes
// from the run (lens-care.js and patient.js, through setCare and setPatient). Nothing is mirrored: the picture follows
// the scope.
// The name-as-you-go marker (a ring in the opening's mouth and an arrow down the bronchus) is drawn in the same
// scene, so the airway walls hide whatever part of it lies behind them.
// How much is drawn (points per screen point, edge smoothing, wall detail, glare) comes from the graphics settings
// through setQuality().

import * as THREE from '../../vendor/three.module.js';
import { makeAirwayMaterial, airwayGeometry, FISHEYE } from './airway-material.js';
import { Bedside } from './bedside.js';
import { WaterSurface } from './water-surface.js';
import { BubbleView } from './bubble-view.js';
import { Debris } from './debris.js';
import { DrawUpView } from './draw-up-view.js';
import { SpurtView } from './spurt-view.js';
import { BalloonView } from './balloon-view.js';
import { LensBlood } from './lens-blood.js';
import { cloudy, glow, tinge, MILKY } from './cloud.js';
import { cross, dot, norm, smoothstep } from '../math.js';
import { FLUID } from '../scope/fluid.js';
import { PATIENT } from '../scope/patient.js';
import { LENS_MAX_DROPS } from './lens-fx.js';
import { HEAVE, heaveAt, still } from '../anatomy/heave.js';

// the round image fills this much of the square it is drawn in, so its rim has something to blend with
const FILL = 0.98;
const SURROUND = 0x050506; // the dark round the circle, the same as the post pass's own

const postVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const postFragment = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uFill;
uniform float uExposure;
uniform float uTime;
uniform float uGlare;
// the lens on the wall
uniform float uRed;    // 0 clear of it, 1 on it
uniform float uBlanch; // pressed flat
uniform vec2 uSlid;    // how far it has slid over it
uniform vec3 uNear;    // the side where the wall is nearest, and the white-out before the camera settles
uniform vec3 uBulge;   // the wall drawn across the view by suction: from which side, how far
uniform vec2 uCrease;  // the airway shut over the lens: the line where its walls meet, how plain and how long
// on the lens
uniform vec4 uDrops[${LENS_MAX_DROPS}];
uniform int uDropN;
uniform vec4 uMucus;   // how much, on which side, and whether the lens is in it
uniform vec4 uBlood;   // how much, on which side, how much of it has set
uniform float uStained; // a thin film of blood over all of the lens, 0..1 (lens-blood.js)
uniform float uFog;
// saline
uniform vec4 uWater;   // the lens under water, how cloudy, the jet's white-out, how pale the cloud is (0 tan to 1.6 cream)
uniform vec4 uSwirl;   // streaks as it is drawn off: strength, direction, a number that changes with each
uniform vec4 uArc;     // the last water being drawn off the lens: where it goes, how far out its edge is, strength
uniform vec2 uRush;    // a number that changes with each pass, and how fast it goes (0..1)
uniform float uMilk;
uniform vec2 uFoam;   // lignocaine and air going over the lens: how much of it, and s since it began
uniform vec3 uTint;  // blood in the water: what is left of red, green and blue in the pale things in it
uniform float uClot; // how much of what the lens sticks in is clot
uniform vec3 uCough; // how much of the view a cough has taken, a number that changes with each flash, and which kind it is (patient.js)
vec3 tinted(vec3 c) { return c * uTint + vec3(0.30, 0.012, 0.010) * (1.0 - uTint); }
varying vec2 vUv;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// for whole numbers, in whole numbers: a compiler may work out a sum inside h21 in another order, and then the two sides of a
// cell's edge get two different values for the same corner, which drew straight seams across whatever lies on the lens
float h2i(ivec2 p) { uvec2 u = uvec2(p) * uvec2(1597334677u, 3812015801u); uint n = (u.x ^ u.y) * 1597334677u; return float(n >> 8) / 16777216.0; }
float n2(vec2 p) {
  vec2 i = floor(p), f = p - i;
  ivec2 c = ivec2(i);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2i(c), h2i(c + ivec2(1, 0)), f.x), mix(h2i(c + ivec2(0, 1)), h2i(c + ivec2(1, 1)), f.x), f.y);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
// the drawn image at q (0 at the middle of the circle, 1 at its rim), held inside the part that was drawn
// (textureLod, not texture: with an automatic level Direct3D would work through every drop at every point)
vec2 bend = vec2(0.0); // how far the water on the lens shifts what is seen through it
vec3 at(vec2 q, float coarse) { q += bend; return textureLod(tScene, 0.5 + 0.5 * uFill * q * min(1.0, 1.01 / max(length(q), 1e-4)), coarse).rgb; }
vec3 at(vec2 q) { return at(q, 0.0); }
// foam too near the lens to be in focus: pale round bubbles of all sizes, one over another, each with a brighter rim
float froth(vec2 p) {
  vec2 i = floor(p), f = p - i;
  float lit = 0.0;
  for (int k = 0; k < 9; k++) {
    vec2 g = vec2(float(k % 3), float(k / 3)) - 1.0, n = i + g;
    float h = h21(n + 3.1), e = h21(n + 71.3), d = length(g + vec2(h21(n), h21(n + 37.7)) - f) / (0.16 + 0.60 * h * h);
    lit = max(lit, (0.35 + 0.65 * e) * (0.50 * (1.0 - smoothstep(0.55, 1.0, d)) + 0.60 * exp(-(d - 0.80) * (d - 0.80) / 0.018)));
  }
  return min(1.0, lit);
}
// a film lying on one side of the lens, ragged at its edge; as it clears it draws back to a crescent at the rim
float film(vec2 q, vec2 side, float k, float seed) {
  float s = dot(q, side) + 0.3 * (n2(q * 3.5 + seed) - 0.5) + 0.12 * (n2(q * 9.0 + seed) - 0.5);
  float edge = mix(0.85, -0.4, k);
  return smoothstep(edge - 0.15, edge + 0.3, s) * min(1.0, 2.0 * k);
}
void main() {
  vec2 px = vUv * uRes - uCenter;
  float rho = length(px) / uRadius;
  float edge = 1.0 - smoothstep(0.985, 1.0, rho);
  if (rho > 1.0) { gl_FragColor = vec4(0.02, 0.02, 0.025, 1.0); return; }
  vec2 q = px / uRadius;
  // the edge of the water leaving the lens, uneven like any film: the way out from where it is going, and how far
  // outside the edge this point is. The water bends the view, most of all along its edge
  vec3 rim = vec3(1.0, 0.0, 9.0);
  if (uArc.w > 0.01) {
    vec2 p = q - uArc.xy;
    float r = max(length(p), 1e-3);
    rim.xy = p / r;
    float edgeAt = uArc.z * (1.0 + 0.55 * (n2(rim.xy * 1.4 + uRush.x) - 0.5)) + 0.16 * (n2(rim.xy * 3.4 + uRush.x * 1.7 + 9.0) - 0.5) + 0.05 * (n2(rim.xy * 9.0 + uRush.x * 3.1) - 0.5);
    rim.z = r - edgeAt;
    float in_ = 1.0 - smoothstep(-0.05, 0.02, rim.z);
    bend = uArc.w * (rim.xy * (0.13 * exp(-rim.z * rim.z / 0.0032) - 0.10 * in_ * r)
      + 0.10 * in_ * (vec2(n2(q * 3.1 + uRush.x), n2(q * 3.1 + uRush.x + 50.0)) - 0.5));
  }
  if (uSwirl.x > 0.01) bend += 0.09 * uSwirl.x * (vec2(n2(q * 2.7 + uSwirl.w * 1.9), n2(q * 2.7 + uSwirl.w * 1.9 + 60.0)) - 0.5);
  vec3 c = at(q);
  // a cough: what was in view, smeared up or down
  if (uCough.x > 0.01) {
    vec2 way = vec2(0.5 * (h21(vec2(uCough.y, 1.7)) - 0.5), 1.0) * (0.03 + 0.06 * h21(vec2(uCough.y, 4.9))) * uCough.x;
    // (each point starts a little further along than the next, and the brightest of the nine is left out: a glint smaller
    // than their spacing would show as a row of copies)
    float from = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 4.5;
    vec3 s = vec3(0.0), top = vec3(0.0);
    for (int i = 0; i < 9; i++) { vec3 e = min(at(q + way * (from + float(i))), vec3(0.5)); s += e; if (e.g > top.g) top = e; }
    c = mix(c, (s - top) / 8.0, min(1.0, 2.0 * uCough.x));
  }
  float mucus = max(uMucus.w, uMucus.x > 0.02 ? film(q, uMucus.yz, uMucus.x, 7.0) : 0.0);
  float blood = uBlood.x > 0.02 ? film(q, uBlood.yz, uBlood.x, 31.0) : 0.0;
  float stained = uStained > 0.01 ? uStained * (0.70 + 0.35 * n2(q * 1.6 + 23.0) + 0.25 * n2(q * 4.3 + 57.0)) : 0.0; // thicker in places
  // cloudy water: thickest over the depth of the view, clearing from the rim inward, in slow clouds
  float murk = 0.0;
  if (uWater.y > 0.01) {
    murk = smoothstep(0.75 * rho - 0.3, 0.75 * rho + 0.3, uWater.y) * min(1.0, 1.3 * uWater.y);
    murk = min(1.0, murk * (0.7 + 0.6 * n2(q * 2.6 + vec2(0.35, -0.2) * uTime)));
  }
  // one blur for whatever lies on the lens or before it
  float soft = max(max(0.055 * mucus, max(0.045 * blood, 0.020 * uStained)), max(0.03 * uFog, max(0.010 * uWater.x, 0.05 * murk)));
  if (soft > 0.003) {
    vec2 u = vec2(soft, 0.0), v = vec2(0.0, soft), w = vec2(0.6 * soft), z = vec2(0.6 * soft, -0.6 * soft);
    float l = log2(max(1.0, 0.36 * uFill * float(textureSize(tScene, 0).x) * soft)); // (each from a copy as coarse as they lie apart, or a small, bright light would be seen nine times over)
    c = (2.0 * at(q, l) + at(q + u, l) + at(q - u, l) + at(q + v, l) + at(q - v, l) + at(q + w, l) + at(q - w, l) + at(q + z, l) + at(q - z, l)) / 10.0;
  }
  // drops: each a small lens, flipping and shrinking what lies behind it, out of focus
  float dropGlow = 0.0;
  for (int i = 0; i < ${LENS_MAX_DROPS}; i++) {
    if (i >= uDropN) break;
    vec4 D = uDrops[i];
    vec2 dq = q - D.xy;
    float dist = length(dq) / D.z;
    if (dist > 1.2) continue;
    float body = 1.0 - smoothstep(0.6, 1.0, dist);
    float rim = smoothstep(0.45, 0.88, dist) * (1.0 - smoothstep(0.88, 1.15, dist));
    vec2 o = D.xy - dq * 0.55;
    float b = 0.052 + 0.13 * D.z;
    vec3 behind = 2.0 * at(o) + at(o + vec2(b, 0.0)) + at(o - vec2(b, 0.0)) + at(o + vec2(0.0, b)) + at(o - vec2(0.0, b));
    behind /= 6.0;
    c = mix(c, behind * 1.1, body * D.w);
    dropGlow += D.w * (0.42 * body + 0.3 * rim);
  }
  // glare: a soft halo round blown highlights, as the lens and sensor give; fog spreads it wide
  float halo = 0.35 * uGlare + 1.4 * uFog;
  if (halo > 0.0) {
    float gb = 0.016 + 0.035 * uFog;
    vec3 g = at(q + vec2(gb, 0.0)) + at(q - vec2(gb, 0.0)) + at(q + vec2(0.0, gb)) + at(q - vec2(0.0, gb));
    g += at(q + vec2(gb, gb) * 2.2) + at(q - vec2(gb, gb) * 2.2) + at(q + vec2(gb, -gb) * 2.2) + at(q - vec2(gb, -gb) * 2.2);
    g *= uExposure / 8.0;
    c += halo * max(g - vec3(1.2 - 0.6 * uFog), vec3(0.0)) / max(uExposure, 1e-3);
  }
  if (uRed > 0.02) {
    float b = uRed * 0.032;
    vec3 acc = c + at(q + vec2(b, 0.0)) + at(q - vec2(b, 0.0)) + at(q + vec2(0.0, b)) + at(q - vec2(0.0, b));
    c = mix(c, acc / 5.0, smoothstep(0.0, 0.5, uRed));
  }
  c *= uExposure;
  c = aces(c);
  // light scattered in the lens and off the wall behind it: the depths are never quite black
  c += vec3(0.0075, 0.0085, 0.0100) * (1.0 - c);
  // The lens on the wall: too near to focus and lit from a millimetre away. The view whites out, then settles through
  // cream to a bright coral as the camera does, palest on the side where the wall is nearest, and glides past as the
  // lens slides; pressed flat, the mucosa blanches from the middle outward. Suction draws the wall across from the
  // channel's side, or shuts the airway over the lens: then a short dark line is left where its walls meet.
  float on = uRed;
  if (uBulge.z > 0.01) {
    float reach = 0.9 - 2.1 * uBulge.z;
    on = max(on, smoothstep(reach - 0.3, reach + 0.3, dot(q, uBulge.xy) + 0.3 * (n2(q * 2.0 + 3.0) - 0.5)) * min(1.0, 4.0 * uBulge.z));
  }
  if (on > 0.02) {
    vec2 wall = q * 2.5 + uSlid;
    float v = n2(wall * 0.8), side = dot(q, uNear.xy) + 0.5 * (v - 0.5);
    vec3 skin = mix(vec3(0.60, 0.062, 0.038), vec3(1.0, 0.33, 0.165), smoothstep(-0.9, 0.4, side));
    skin = mix(skin, vec3(1.0, 0.74, 0.53), smoothstep(0.25, 1.05, side));
    skin *= 0.90 + 0.14 * v + 0.08 * (n2(wall * 2.3 + 9.0) - 0.5);
    skin = mix(skin, vec3(0.93, 0.60, 0.43), 0.8 * uBlanch * (1.0 - smoothstep(0.1, 1.0, rho + 0.5 * (n2(q * 1.6 + 21.0) - 0.5))));
    skin = mix(skin, vec3(1.0, 0.90, 0.76), uNear.z * smoothstep(-1.1, 0.2, side));
    if (uCrease.x > 0.01) {
      float s = dot(q, vec2(0.766, 0.643)) + 0.42 + 0.10 * (n2(q * 2.2 + 17.0) - 0.5), l = dot(q, vec2(0.643, -0.766)) / uCrease.y;
      skin = mix(skin, vec3(0.30, 0.016, 0.010), uCrease.x * exp(-s * s / (0.0022 * exp(-l * l)) - l * l));
    }
    c = mix(c, skin, smoothstep(0.05, 0.85, on));
  }
  // drops catch the scope's own light: milky discs with a brighter rim, plainest on a dark background
  c = min(c + vec3(0.9, 0.9, 0.93) * dropGlow * 0.55 * (1.0 - smoothstep(0.55, 1.0, on)), vec3(1.0));
  // a film of blood: whatever is paler than it is brought down to its red, and what is dark stays as it was
  if (stained > 0.0) c = mix(c, min(c, mix(vec3(0.43, 0.040, 0.027), vec3(0.20, 0.024, 0.014), 0.7 * uBlood.w)), min(0.64 * stained, 0.85));
  // more blood than that, on one side: it stains what shows through it red, browner once it has set, and hides it where it is thick
  if (blood > 0.0) {
    c = mix(c, c * mix(vec3(0.80, 0.20, 0.15), vec3(0.55, 0.22, 0.12), uBlood.w) + vec3(0.06, 0.005, 0.003), blood);
    c = mix(c, mix(vec3(0.30, 0.018, 0.014), vec3(0.11, 0.022, 0.012), uBlood.w), 0.75 * blood * smoothstep(0.25, 0.9, uBlood.x));
  }
  // mucus: a milky, yellowish veil lit by the scope's light, streaked the way it lies
  if (mucus > 0.0) {
    float streak = n2(vec2(dot(q, uMucus.yz) * 1.5, dot(q, vec2(-uMucus.z, uMucus.y)) * 7.0) + 5.0);
    c = mix(c, c * 0.55 + vec3(0.80, 0.72, 0.58) * (0.38 + 0.24 * streak), 0.78 * mucus);
    if (uMucus.w > 0.01) { // in it: nothing but its own pale, uneven glow
      float cloud = 0.55 * n2(q * 1.9 + 11.0) + 0.45 * n2(q * 5.0 + vec2(3.0, 0.3 * uTime));
      c = mix(c, mix(vec3(0.74, 0.67, 0.53), vec3(0.24, 0.010, 0.009), uClot) * (0.50 + 0.55 * cloud) * (1.0 - 0.35 * rho * rho), 0.92 * uMucus.w);
    }
  }
  if (uFog > 0.0) c = mix(c, c * 0.6 + vec3(0.42, 0.36, 0.34), 0.85 * uFog * (0.85 + 0.3 * n2(q * 2.0 + 40.0)));
  // under water the reds deepen; the jet turns everything one flat warm tone, then leaves it cloudy
  c *= mix(vec3(1.0), vec3(1.0, 0.84, 0.78), uWater.x);
  if (murk + uWater.z > 0.01) {
    vec3 cloud = mix(vec3(0.352, 0.122, 0.051), vec3(0.591, 0.270, 0.141), min(1.0, uWater.w));
    cloud = mix(cloud, vec3(0.78, 0.43, 0.24), clamp(uWater.w / 0.6 - 1.67, 0.0, 1.0));
    cloud = tinted(cloud);
    // it glows where the wall behind it is near and bright, and is dull over the depth
    float lit = 0.45 + 1.5 * dot(c, vec3(0.333));
    c = mix(c, cloud * lit, 0.6 * murk);
    c = mix(c, cloud * (0.45 + 0.35 * lit + 0.65 * n2(q * 1.8 + vec2(2.0, -1.3) * uTime)), uWater.z);
  }
  // lignocaine and air: a white foam shoots in from the channel at 3 o'clock, spreads over the lens, thins out and is gone
  if (uFoam.x > 0.01) {
    float gone = 1.0 - exp(-uFoam.y / 0.09), lit = 0.62 + 0.8 * dot(c, vec3(0.333));
    vec2 p = q + vec2(1.9, 0.5) * gone + vec2(0.0, 0.5 * uFoam.y);
    float foam = max(froth(p * 3.1), max(0.85 * froth(p * 6.3 + 5.0), 0.7 * froth(p * 12.0 + 11.0)));
    float here = smoothstep(1.45 - uFoam.x, 1.85 - uFoam.x, 0.2 + 1.1 * n2(p * 1.6 + 13.0) + 0.25 * q.x) * min(1.0, 3.0 * uFoam.x);
    c = mix(c, tinted(vec3(1.0, 0.76, 0.60)) * lit, here * (0.10 + 0.78 * foam));
  }
  // suction draws the water off in long pale streaks, blurred by their speed, a new way every tenth of a second
  if (uSwirl.x > 0.01) {
    float a = dot(q, uSwirl.yz), b = dot(q, vec2(-uSwirl.z, uSwirl.y));
    b += 0.6 * a * a * (fract(uSwirl.w * 0.37) - 0.5);
    float streak = smoothstep(0.5, 0.95, n2(vec2(a * 0.9 + uSwirl.w * 3.7, b * 6.0 + uSwirl.w * 11.3)));
    streak = max(streak, 0.6 * smoothstep(0.55, 0.95, n2(vec2(a * 1.4 - uSwirl.w * 5.1, b * 12.0 + uSwirl.w * 7.9))));
    streak *= smoothstep(0.3, 0.7, n2(q * 1.4 + uSwirl.w * 2.3));
    c = mix(c, tinted(vec3(0.80, 0.47, 0.25)), 0.7 * uSwirl.x * streak);
  }
  if (uMilk > 0.01) c = mix(c, tinted(vec3(0.591, 0.270, 0.141)) * (0.9 + 0.3 * n2(q * 2.0 + uSwirl.w)), uMilk);
  // air coming back: the scope's light on the edge of the last water as it is drawn off the lens, and on the bubbles
  // running with it: short bright dashes along the edge, and streaks drawn out toward where it is going
  if (uArc.w > 0.01) {
    float gone = 1.0 - min(1.0, on), hot = 0.0, wide = 0.012 + 0.045 * smoothstep(0.45, 0.9, n2(rim.xy * 2.3 + uRush.x * 5.3));
    float dash = smoothstep(0.54, 0.74, n2(rim.xy * 5.2 + uRush.x * 2.9 + 40.0));
    hot = dash * (1.0 - smoothstep(0.35 * wide, wide, abs(rim.z + 0.4 * wide)));
    // a second, fainter edge behind the first, broken into beads
    float bead = smoothstep(0.55, 0.8, n2(rim.xy * 17.0 + uRush.x * 7.7));
    hot = max(hot, 0.75 * bead * (1.0 - smoothstep(0.004, 0.016, abs(rim.z + 0.10 + 0.05 * n2(rim.xy * 4.0 + 3.0)))));
    vec3 pale = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float k = float(i), h = h21(vec2(k + 1.3, uRush.x + 2.1)), g = h21(vec2(uRush.x + 5.7, k + 3.9)), a = 6.2832 * (h + 0.13 * k);
      vec2 P = uArc.xy + vec2(cos(a), sin(a)) * uArc.z * (0.45 + 0.6 * g) * (1.0 + 0.3 * h), way = normalize(uArc.xy - P + 0.25 * vec2(g - 0.5, h - 0.5));
      vec2 d = q - P;
      float len = (0.05 + 0.26 * g * g) * (0.5 + uRush.y), t = clamp(dot(d, way) / len, 0.0, 1.0);
      d -= way * t * len + vec2(-way.y, way.x) * 0.10 * len * sin(3.1416 * t) * (h - 0.5) * 4.0;
      float r = (0.016 + 0.028 * h) * mix(1.0, 0.35, t), s = length(d);
      hot = max(hot, 1.0 - smoothstep(0.45 * r, r, s));
      pale += vec3(0.20, 0.18, 0.17) * exp(-s * s / (6.0 * r * r));
    }
    c = min(c + pale * uArc.w * gone, vec3(1.0));
    c = mix(c, vec3(1.0, 0.99, 0.97), min(1.0, uArc.w * hot) * gone);
  }
  // a cough: the back wall flung across the lens, too near and too fast to make out. Pale and blown out on one side, grey
  // where it is further off, with the dark of the airway showing now and then; another picture every one or two frames
  if (uCough.x > 0.01) {
    float n = uCough.y, a = h21(vec2(n, 5.1)), b = h21(vec2(n, 8.3)), e = h21(vec2(n, 2.2));
    vec2 k = q + 0.30 * (vec2(n2(q * 1.7 + n * 3.1), n2(q * 1.7 + n * 3.1 + 40.0)) - 0.5);
    float cloud = n2(vec2(k.x * 1.3 + n, k.y * 3.4)) * 0.6 + n2(k * 4.1 + n * 1.3) * 0.4;
    vec3 wall = mix(vec3(0.15, 0.115, 0.115), vec3(0.62, 0.47, 0.42), smoothstep(0.15, 0.85, cloud)) * (uCough.z > 2.5 ? 0.65 : 1.0);
    float side = dot(k, normalize(vec2(0.9 * (a - 0.35), -1.0))), lit = uCough.z < 0.5 ? 0.75 : uCough.z < 1.5 ? -0.05 : -0.25; // (from below, where the wall comes from)
    wall = mix(wall, vec3(1.0, 0.95, 0.88), smoothstep(-0.05 - lit, 0.75 - lit, side + 0.5 * (cloud - 0.5)));
    if (uCough.z > 1.5) { // the airway beyond, for a moment
      vec2 o = (k - vec2(0.7 * (b - 0.5), 0.12 + 0.35 * e)) / vec2(0.62, 0.17 + 0.16 * a);
      wall = mix(wall, vec3(0.028, 0.012, 0.012), 0.92 * (1.0 - smoothstep(0.25, 1.25, length(o))));
    }
    c = mix(c, wall, 0.92 * smoothstep(0.1, 0.95, uCough.x) * (0.55 + 0.45 * uCough.x));
  }
  // lens vignette, less where the wall lies on the lens
  c *= 1.0 - 0.28 * smoothstep(0.6, 1.0, rho) * (1.0 - 0.7 * min(1.0, on));
  c = toSRGB(c) * edge + vec3(0.02, 0.02, 0.025) * (1.0 - edge);
  gl_FragColor = vec4(c, 1.0);
}`;

export class EndoscopeView {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0, 0, 0);
    this.camera = new THREE.PerspectiveCamera(120, 1, 0.1, 400); // for its pose only: the projection is FISHEYE
    this.material = makeAirwayMaterial();
    this.mesh = null;
    this.halfFov = 60 * Math.PI / 180;
    this.renderScale = 1; // points drawn per screen point, along a line
    this.samples = 4;     // edge smoothing
    this.target = null;
    this.postScene = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMat = new THREE.ShaderMaterial({
      vertexShader: postVertex,
      fragmentShader: postFragment,
      uniforms: {
        tScene: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2() },
        uRadius: { value: 100 }, uFill: { value: FILL },
        uExposure: { value: 1 }, uTime: { value: 0 }, uGlare: { value: 1 },
        uRed: { value: 0 }, uBlanch: { value: 0 }, uSlid: { value: new THREE.Vector2() },
        uNear: { value: new THREE.Vector3(0.35, 0.1, 0) }, uBulge: { value: new THREE.Vector3(1, 0, 0) }, uCrease: { value: new THREE.Vector2(0, 1) },
        uDrops: { value: Array.from({ length: LENS_MAX_DROPS }, () => new THREE.Vector4()) }, uDropN: { value: 0 },
        uMucus: { value: new THREE.Vector4(0, 1, 0, 0) }, uBlood: { value: new THREE.Vector4(0, 1, 0, 0) }, uStained: { value: 0 }, uFog: { value: 0 },
        uWater: { value: new THREE.Vector4() }, uSwirl: { value: new THREE.Vector4(0, 1, 0, 0) },
        uArc: { value: new THREE.Vector4(1, 0, 1, 0) }, uRush: { value: new THREE.Vector2() }, uMilk: { value: 0 }, uFoam: { value: new THREE.Vector2() }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uClot: { value: 0 },
        uCough: { value: new THREE.Vector3() },
      },
      depthTest: false, depthWrite: false,
    });
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat));
    this.exposure = 1; this.dim = 1; // dim: the picture comes back dark from a cough
    this.red = 0;
    this.fold = 0;            // how far suction has shut the airway (0..1), for the exposure
    this.near = [0.35, 0.1];  // the side of the view where the wall is nearest
    this.circle = { cx: 0, cy: 0, r: 100 }; // in CSS pixels, for overlays
    this.markers = new Map(); // `${key}|${level}` -> { group, level }
    this.markerT = 0;
    this.water = new WaterSurface(this.material); // the fluid lying in the airways
    this.ran = null; // the run's own time (s) as far as the fluid has been drawn
    this.froth = new BubbleView(this.material);
    this.debris = new Debris(this.material);
    this.drawn = new DrawUpView(this.material);  // what suction draws up out of the small airways
    this.bled = new LensBlood(); this.film = true; // blood on the lens
    this.spurt = new SpurtView(this.material);   // where the biopsy was taken, and what comes out of it with each beat
    this.mucus = this.water.mucus;                // and the thick mucus
    this.balloon = new BalloonView(this.material); // the balloon blocker and its catheter
    this.inside = [this.mucus.mesh, this.water.mesh, this.froth.mesh, this.debris.mesh, this.drawn.mesh, this.spurt.mesh, ...this.balloon.meshes]; // what lies in the airway
    this.scene.add(...this.inside);
    this.bedside = new Bedside(this.scene, this.material.uniforms.uHalf, this.material.uniforms.uPx);
    this.mouth = false; // the airway drawn begins with the mouth
  }

  /**
   * The name-as-you-go markers (feedback 19 and 20/12/2026): for each opening, a ring fitted inside its mouth,
   * square to the bronchus, and a flat arrow (a shaft and a '>' head) from its centre down the bronchus, turned
   * about the bronchus's axis every frame so its face is as square to the camera as it can be. They are objects in
   * the airway scene with the depth test on, so a spur or wall in front hides them as it would hide anything real
   * (blood or secretions later too). list: [{ key, centre, dir, radius, beyond, level, near, named }] (named: already
   * named on this run, drawn blue instead of amber), level 'card' (the
   * opening the choices card is asking about, pulsing), 'target' (the most centred opening, the one Name would ask
   * about) or 'other' (another opening in the aim cone: ring only). near: the lens is at or in the mouth, where the
   * ring would wrap round the view as a wide band: only the arrow shows (nothing at the 'other' level, though it can
   * still be chosen on the card). style: how see-through each part is (settings.markers: targetRing, targetArrow,
   * otherRing, cardRing, cardArrow). An empty list or null removes them.
   */
  setMarkers(list, style = {}) {
    const st = { targetRing: 0.4, targetArrow: 0.3, otherRing: 0.12, cardRing: 0.95, cardArrow: 0.9, ...style };
    const sig = [st.targetRing, st.targetArrow, st.otherRing, st.cardRing, st.cardArrow].join(',');
    const want = new Map((list || []).map((m) => [`${m.key}|${m.level}|${m.near ? 1 : 0}|${m.named ? 1 : 0}|${sig}`, m]));
    for (const [key, mk] of this.markers) {
      if (want.has(key)) continue;
      this.scene.remove(mk.group); disposeGroup(mk.group); this.markers.delete(key);
    }
    for (const [key, m] of want) {
      if (this.markers.has(key)) { this.markers.get(key).group.position.set(...m.centre); continue; } // (those on the cords move)
      const mk = buildMarker(m, st, this.material.uniforms);
      this.scene.add(mk.group);
      this.markers.set(key, mk);
    }
  }

  /**
   * Each frame: the colour (the post pass multiplies the scene by the exposure, so the colour divides by it) and
   * each arrow turned about its bronchus's axis to face the camera.
   */
  _markerFrame(dt) {
    if (!this.markers.size) return;
    this.markerT += dt || 0;
    const e = Math.max(0.05, this.exposure);
    const cam = this.camera.position;
    for (const mk of this.markers.values()) {
      // pre-tone-map values that come out near #ffd166 after the ACES curve
      const k = mk.level === 'card' ? 0.8 + 0.2 * Math.cos(this.markerT * 2 * Math.PI * 1.2) : 0.75;
      // amber, or a cool blue for an opening already named on this run (21/12/2026)
      const c = mk.named ? NAMED_RGB : MARK_RGB;
      mk.group.traverse((o) => { if (o.material) o.material.uniforms.uColor.value.set((c[0] * k) / e, (c[1] * k) / e, (c[2] * k) / e); });
      if (mk.arrow) faceCamera(mk, cam);
    }
  }

  setMesh(meshData) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    this.mesh = new THREE.Mesh(airwayGeometry(meshData), this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.mouth = this.mesh.geometry.attributes.aTis.array.some((t) => t > 0);
    this._define('UPPER', this.mouth ? 1 : 0);
  }

  /**
   * Make the shaders ready before the first picture, without holding up the page. onStep(share ready, 0 to 1). What is
   * ready stays so: called again, it only makes what has changed. upper: with the mouth and larynx, if the airway is
   * not built yet.
   */
  async prepare(onStep, upper = false) {
    if (!this.mesh) this._define('UPPER', upper ? 1 : 0);
    const r = this.renderer, wall = this.mesh || new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    const all = [wall, ...this.scene.children.filter((o) => o !== wall && o.isMesh)];
    let ready = 0;
    const one = () => { ready++; if (onStep) onStep(ready / (all.length + 1)); };
    this._ensureTarget(this.target ? this.target.width : 256);
    r.setRenderTarget(this.target);
    const wait = all.map((o) => r.compileAsync(o, this.camera, this.scene).then(one));
    r.setRenderTarget(null);
    await Promise.all([...wait, r.compileAsync(this.postScene, this.postCam).then(one)]);
  }

  /** Set one of the wall shader's switches (or another's); it is compiled again only if that changes it. */
  _define(name, value, material = this.material) {
    if (material.defines[name] === value) return;
    material.defines[name] = value;
    material.needsUpdate = true;
  }

  setFov(fullDeg) {
    this.halfFov = (fullDeg / 2) * Math.PI / 180;
    this.material.uniforms.uHalf.value = this.halfFov / FILL;
  }

  /**
   * How much work a frame takes (graphics.js): sharp, points drawn per screen point along a line; edges, samples per
   * point for edge smoothing (4, 2 or 0); detail, how much of the wall is drawn (2 all, 1 simple, 0 plain); glare,
   * the soft halo round bright highlights.
   */
  setQuality({ sharp, edges, detail, glare }) {
    this.renderScale = sharp;
    this.samples = edges;
    this.postMat.uniforms.uGlare.value = glare ? 1 : 0;
    this._define('DETAIL', detail); this._define('DETAIL', detail, this.water.material); this._define('DETAIL', detail, this.drawn.material); for (const m of [...this.mucus.materials, ...this.balloon.materials]) this._define('DETAIL', detail, m);
    this.debris.setDetail(detail);
  }

  setWireframe(on) { this.material.wireframe = !!on; }

  /**
   * What is on the lens and in front of it, from the run's LensCare (after setPose, before updateExposure). film: draw
   * what sticks to the lens (the graphics setting); the wall, the water and the suction are drawn either way.
   */
  setCare(care, film = true) {
    const u = this.postMat.uniforms, w = this.material.uniforms, fx = care.fx, g = care.grip, { pos: p, right: r, up } = this.pose;
    const narrow = !!g && g.narrow, shut = narrow ? smoothstep(0.72, 1, care.fold) : 0;
    this.red = Math.max(care.red, shut);
    this.fold = narrow ? Math.max(0, care.fold) : 0;
    u.uBlanch.value = fx.blanch;
    u.uSlid.value.set(fx.slid[0], fx.slid[1]);
    // held shut, the line left between the walls draws in to a short slit; the wall comes in from the channel's side
    const held = smoothstep(0.1, 0.9, care.heldS);
    u.uCrease.value.set(shut * (1 - 0.45 * held), 0.75 - 0.5 * held);
    const over = narrow ? 0.62 * smoothstep(0.15, 0.95, care.fold) : care.bulge;
    if (g) u.uBulge.value.set(g.n[0], g.n[1], over); else u.uBulge.value.z = over;
    // the wall folding toward the channel, and the patches it left
    w.uFold.value = g ? care.fold : 0;
    if (g) {
      const n = w.uFoldN.value.set(r[0] * g.n[0] + up[0] * g.n[1], r[1] * g.n[0] + up[1] * g.n[1], r[2] * g.n[0] + up[2] * g.n[1]);
      w.uFoldAt.value.set(p[0] + n.x * g.mm, p[1] + n.y * g.mm, p[2] + n.z * g.mm);
      w.uFoldReach.value.set(g.reach[0], g.reach[1]);
    }
    const marks = care.marks, m = Math.min(marks.length, 8);
    for (let i = 0; i < m; i++) { const { pos, r: size, k } = marks[i]; w.uMarks.value[i].set(pos[0], pos[1], pos[2], size); w.uMarkK.value[i] = k; }
    w.uMarkN.value = m;
    // on the lens
    const n = film ? Math.min(fx.drops.length, u.uDrops.value.length) : 0;
    for (let i = 0; i < n; i++) u.uDrops.value[i].set(fx.drops[i].x, fx.drops[i].y, fx.drops[i].r, fx.drops[i].a);
    u.uDropN.value = n;
    u.uMucus.value.set(film ? fx.smear : 0, fx.smearDir[0], fx.smearDir[1], film ? care.inGel : 0);
    u.uBlood.value.set(film ? Math.max(0, (care.blood - 0.45) / 0.55) : 0, care.bloodDir[0], care.bloodDir[1], care.blood > 0 ? Math.min(1, (1.6 * care.stuck.blood) / care.blood) : 0);
    u.uFog.value = film ? care.fog * (1 - care.under) : 0;
    this.care = care; this.film = film;
    // saline
    const seen = 1 - 0.85 * this.debris.near * Math.min(1, care.under * 2); // with debris in the water it is that which shows how it whirls
    u.uWater.value.set(care.under, care.murk * seen, care.white, care.tone);
    u.uSwirl.value.set(care.swirl * seen, care.swirlDir[0], care.swirlDir[1], care.swirlN);
    u.uArc.value.set(care.arc.x, care.arc.y, care.arc.r, care.arc.k);
    u.uRush.value.set(care.arc.n, care.arc.v);
    u.uMilk.value = care.milk * seen; u.uFoam.value.set(care.foam, care.jetS);
    u.uTint.value.set(...tinge(care.tinge, 1)); u.uClot.value = care.inClot;
    w.uUnder.value = Math.max(care.under, Math.min(1, 1.5 * care.murk));
    w.uShine.value = care.shine;
    w.uCloud.value.set(care.cloud, care.over, (MILKY * care.fluid.set.clouds) / FLUID.clouds.value, glow(care.cloud));
    w.uStain.value = care.stain; w.uTinge.value = care.tinge;
  }

  /** The balloon blocker of a bleeding run: b, Balloon.readout(), or nothing without one. After setPose and setCare, each time the run has moved on. */
  setBalloon(b) { this.balloon.set(this.care, b, this.pose.pos, this.water); }

  /** The upper airway drawn (upper.js): the laryngeal frame, for its regional colour and to place the cords in, and the cords' shape. */
  setLarynx(upper) {
    const u = this.material.uniforms, { cords, falseCords } = upper.folds;
    u.uGlottis.value.set(...upper.G); u.uLarynxUp.value.set(...upper.A); u.uLarynxBack.value.set(...upper.Pv);
    u.uNotch.value.set(upper.wall.notch_a_mm, (upper.wall.p_mm[0] + upper.wall.p_mm[1]) / 2, upper.wall.half_width_mm);
    [cords, falseCords].forEach((f, k) => u.uCordAt.value[k].set(f.front, f.reach, f.height, f.lateral));
    u.uCordRest.value.set(cords.rest, falseCords.rest); u.uFalseTop.value.set(falseCords.round, falseCords.above, falseCords.back);
    this.setCords(upper);
  }

  /** Where the cords stand now. */
  setCords({ folds: { cords, falseCords } }) { this.material.uniforms.uCordHalf.value.set(...cords.half, ...falseCords.half); }

  /** What the patient does to the view (patient.js): where the cords stand, how far the throat has fallen back, and a cough. */
  setPatient({ look, upper, heave }) {
    // the lungs in their breath and beat: what is further on moves further than what is round the lens (heave.js)
    const { breath, vessels, heart } = heave || still(), p = this.pose.pos, { uHeave, uHeaved, uSqueeze } = this.material.uniforms;
    uHeave.value.set(breath, vessels, heart);
    uHeaved.value.fromArray(heaveAt(heave || still(), p[0], p[1], p[2], [0, 0, 0]));
    if (upper) this.setCords(upper);
    this.material.uniforms.uFall.value = upper ? upper.fall : 0;
    this.postMat.uniforms.uCough.value.set(look.lost, look.seed, look.kind);
    const spent = look.empty * (0.6 + 0.4 * look.bulge), [press, empty] = PATIENT.narrows.value, tide = look.tide || 0; // (some of what emptier lungs do lasts between the coughs)
    uSqueeze.value.set(look.bulge + (1 - look.bulge) * press * tide, spent + (1 - spent) * empty * tide);
    this.dim = look.dim;
  }

  /** Lens pose: position, forward (d3) and up (d2) in the LPS mm frame. jolt: turned this much by a cough (rad: right, up, round). */
  setPose(pos, fwd, up, jolt = [0, 0, 0]) {
    const [jx, jy, jz] = jolt;
    if (jx || jy || jz) {
      const r = cross(fwd, up), f = norm(fwd.map((c, k) => c + jx * r[k] + jy * up[k])), u = up.map((c, k) => c + jz * r[k]), l = dot(u, f);
      fwd = f; up = norm(u.map((c, k) => c - l * f[k]));
    }
    this.pose = { pos, fwd, up, right: [fwd[1] * up[2] - fwd[2] * up[1], fwd[2] * up[0] - fwd[0] * up[2], fwd[0] * up[1] - fwd[1] * up[0]] };
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.camera.up.set(up[0], up[1], up[2]);
    this.camera.lookAt(pos[0] + fwd[0], pos[1] + fwd[1], pos[2] + fwd[2]);
    this.material.uniforms.uLight.value.set(pos[0], pos[1], pos[2]);
    this.material.uniforms.uBeam.value.set(fwd[0], fwd[1], fwd[2]).normalize();
  }

  /**
   * Where the view is seen from: the tip's own camera (lens), or with the scope right out somewhere on its way back to look
   * down on the face. at: gives where the mouth is (Bedside.place); s: see Bedside.update. Returns the pose to draw from.
   */
  stepOut(dt, lens, at, s) {
    const B = this.bedside, was = B.k;
    B.update(dt, s);
    if (B.k > 0 && (was === 0 || !B.frame)) B.place(at());
    const p = B.pose(lens, this.halfFov, this.mouth), out = !!p && !(this.mouth && B.d < 95);
    this.material.uniforms.uHalf.value = (p ? p.half : this.halfFov) / FILL;
    if (this.mesh) this.mesh.visible = !out;
    for (const m of this.inside) m.layers.set(p ? 1 : 0); // (each is shown or hidden by itself as well)
    return p || lens;
  }

  _ensureTarget(size) {
    if (this.target && this.target.width === size && this.target.samples === this.samples) return;
    if (this.target) this.target.dispose();
    this.target = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType, samples: this.samples, depthBuffer: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, // (coarser copies of it, for the blur of what lies on the lens)
    });
  }

  /**
   * Render the scope image into the circle (cx, cy, r) given in device pixels of the canvas; the rest of the canvas is
   * cleared to the dark surround.
   */
  render(circle, dt) {
    const r = this.renderer, dpr = r.getPixelRatio();
    const size = Math.max(256, Math.min(2560, 2 * Math.round((circle.r / FILL) * this.renderScale)));
    this._ensureTarget(size);
    this.material.uniforms.uPx.value = 2 / size;
    this._markerFrame(dt);
    this.bedside.draw(this.exposure, this.mouth);
    const ran = this._ran(dt);
    this.material.uniforms.uShown.value = this.exposure;
    if (this.care) { this.water.update(this.care.fluid, ran, this.pose.pos, this.pose.fwd, this.care); this.froth.update(this.care.bubbles, this.pose, this.water, this.care.drawn.foam); this.drawn.update(this.care.drawn, ran, this.pose, this.care.port); this.debris.update(this.care, ran, this.pose, (2 * this.halfFov) / size); this.spurt.update(this.care, this.pose); this.balloon.update(this.care, this.pose); this._bled(); }
    r.setRenderTarget(this.target); // the target's own viewport covers it whatever the pixel ratio
    r.setScissorTest(false);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    // the post pass covers only the square round the circle
    const cy = r.domElement.height - circle.cy; // from the canvas bottom, as GL counts
    const x0 = Math.floor(circle.cx - circle.r) - 1, y0 = Math.floor(cy - circle.r) - 1, side = Math.ceil(2 * circle.r) + 3;
    const u = this.postMat.uniforms;
    u.tScene.value = this.target.texture;
    u.uRes.value.set(side, side);
    u.uCenter.value.set(circle.cx - x0, cy - y0);
    u.uRadius.value = circle.r;
    u.uExposure.value = this.exposure * this.dim;
    u.uRed.value = this.red;
    u.uTime.value += ran;
    r.setClearColor(SURROUND, 1);
    r.setViewport(x0 / dpr, y0 / dpr, side / dpr, side / dpr);
    r.render(this.postScene, this.postCam);
    r.setViewport(0, 0, r.domElement.width / dpr, r.domElement.height / dpr);
    r.setClearColor(0x000000, 1);
  }

  /** Blood on the lens, now that it is known where the jet and the blood on the wall are; and what is left of the drops of water. */
  _bled() {
    const c = this.care, W = this.water, B = this.bled, u = this.postMat.uniforms, i = c.slice, n = u.uDropN.value;
    B.update(c, this.spurt.near, i >= 0 && W.stain ? W.stain[i] * W.trail[i] : 0, this.bedside.k > 0.5);
    u.uStained.value = this.film ? B.level : 0;
    for (let k = 0; k < n; k++) u.uDrops.value[k].w = c.fx.drops[k].a * B.clear(c.fx.drops[k]);
  }

  /**
   * How much of the run's own time (s) has gone by since the last frame, smoothed over a few: none while it is paused,
   * and twice as much in a replay at twice the speed. What moves in the fluid goes by this.
   */
  _ran(dt) {
    const now = this.care ? this.care.t : 0, behind = now - (this.ran ?? now);
    if (this.ran === null || behind < 0 || behind > 0.6) { this.ran = now; return 0; }
    const step = behind * (1 - Math.exp(-(dt || 0) / 0.05));
    this.ran += step;
    return step;
  }

  /** Auto-exposure from distance-field rays in the view cone: keeps the near wall at a steady brightness. */
  updateExposure(sdf, pos, fwd, up, dt) {
    const B = this.bedside;
    if (B.k > 0) { // drawing back from the mouth: brighter by as much as the light on it falls off, up to a limit
      this.outside ||= this.exposure;
      this.exposure = this.outside * Math.min(4, ((B.d + 14) / 18) ** 1.6);
      this.material.uniforms.uInWall.value = 0; this.postMat.uniforms.uNear.value.z = 0;
      return;
    }
    this.outside = 0;
    this.material.uniforms.uInWall.value = smoothstep(-0.6, -0.3, sdf.phi(pos)); // the lens is on or in the wall
    const right = this.pose.right, cloud = this.material.uniforms.uCloud.value, stain = this.material.uniforms.uStain.value;
    const g = this.material.uniforms.uGain.value, d0 = this.material.uniforms.uD0.value;
    let sum = 0, n = 0;
    const rings = [[0, 1], [0.35, 6], [0.7, 8]];
    for (const [ang, count] of rings) {
      for (let k = 0; k < count; k++) {
        const phi = (2 * Math.PI * k) / count;
        const s = Math.sin(ang), c = Math.cos(ang);
        const d = [
          fwd[0] * c + (right[0] * Math.cos(phi) + up[0] * Math.sin(phi)) * s,
          fwd[1] * c + (right[1] * Math.cos(phi) + up[1] * Math.sin(phi)) * s,
          fwd[2] * c + (right[2] * Math.cos(phi) + up[2] * Math.sin(phi)) * s,
        ];
        let dist = sdf.raycast(pos, d, 120);
        dist = this.balloon.reach(this.care, pos, d, dist); // (a balloon in the way)
        if (this.fold > 0) dist += (Math.min(dist, 2.5) - dist) * this.fold; // the wall folded in front of the lens
        const w = count === 1 ? 3 : 1;
        const [veil, left] = cloud.x + stain > 0 ? cloudy([cloud.x, cloud.y, stain], dist, -d[1] * dist, g, d0) : [0, 1];
        sum += w * Math.min(8, (0.6 * g * left) / (dist * dist + d0 * d0) + veil);
        n += w;
      }
    }
    const avg = sum / n;
    const target = Math.min(8, Math.max(0.05, 0.32 / Math.max(avg, 1e-4)));
    const k = 1 - Math.exp(-(dt || 0.016) / 0.25);
    this.exposure += (target - this.exposure) * k;
    // the lens coming onto the wall: white until the camera has settled, and palest where the wall is nearest
    const u = this.postMat.uniforms.uNear.value;
    if (this.red > 0.02) {
      const s = this.fold > 0.5 ? right : sdf.grad(pos), a = 1 - Math.exp(-(dt || 0.016) / 0.1);
      const x = s[0] * right[0] + s[1] * right[1] + s[2] * right[2], y = s[0] * up[0] + s[1] * up[1] + s[2] * up[2];
      this.near[0] += (0.25 + 0.75 * x - this.near[0]) * a; this.near[1] += (0.08 + 0.75 * y - this.near[1]) * a;
    }
    u.set(this.near[0], this.near[1], smoothstep(1.3, 3.5, this.exposure / target));
  }
}

// marker colours before tone mapping: amber (comes out near #ffd166) and, once named on this run, a cool blue
const MARK_RGB = [1.3, 0.42, 0.1], NAMED_RGB = [0.22, 0.62, 1.45];
const markVertex = /* glsl */ `
${FISHEYE}
${HEAVE}
void main() { gl_Position = fisheye((viewMatrix * vec4(heaved((modelMatrix * vec4(position, 1.0)).xyz), 1.0)).xyz); }`;
const markFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
void main() { gl_FragColor = vec4(uColor, uOpacity); }`;

/**
 * One marker: for an opening the ring, and the flat arrow for the card and target levels; for a landmark a ring laid on the wall. u: the wall's own uniforms,
 * some of them shared so that both are drawn through the same lens and move together.
 */
function buildMarker(m, st, u) {
  const lv = m.level === 'card' ? { ring: st.cardRing, arrow: st.cardArrow, tube: 0.07 }
    : m.level === 'target' ? { ring: st.targetRing, arrow: st.targetArrow, tube: 0.045 } : { ring: st.otherRing, arrow: 0, tube: 0.03 };
  const r = Math.max(0.8, m.radius);
  const dir = new THREE.Vector3(m.dir[0], m.dir[1], m.dir[2]).normalize();
  const mat = (o) => new THREE.ShaderMaterial({
    vertexShader: markVertex, fragmentShader: markFragment,
    uniforms: { uHalf: u.uHalf, uHeave: u.uHeave, uHeaved: u.uHeaved, uColor: { value: new THREE.Vector3(1, 1, 1) }, uOpacity: { value: o } },
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
  });
  const group = new THREE.Group();
  if (m.rings) { // a landmark: a ring laid on the wall, and for the one asked about a faint patch inside it; no arrow
    const [outer, inner] = m.rings.map((l) => l.map((p) => new THREE.Vector3(p[0] - m.laid[0], p[1] - m.laid[1], p[2] - m.laid[2])));
    const line = Math.min(0.32, Math.max(0.09, 2 * lv.tube * (m.across || r)));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outer, true), 96, line, 8, true), mat(lv.ring)));
    if (lv.arrow > 0 && !m.open) group.add(new THREE.Mesh(patchGeometry(outer, inner), mat(0.4 * lv.arrow)));
    return placed();
  }
  // ring: 0.8 of the lumen radius, so it sits clear of the wall and reads as "this mouth"
  if (!m.near && lv.ring > 0) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8 * r, Math.max(0.06, lv.tube * r), 10, 56), mat(lv.ring));
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    group.add(ring);
  }
  let arrow = null;
  if (lv.arrow > 0) {
    // flat arrow in its own x-y plane, pointing along +y: a shaft from the ring's centre and a '>' head, as long as
    // the branch allows (2.2 radii, at least 4 mm); faceCamera turns it about the axis each frame
    const len = Math.max(2, Math.min(0.85 * (m.beyond || 4 * r), Math.max(4, 2.2 * r)));
    arrow = new THREE.Mesh(flatArrowGeometry(len, r, m.level === 'card' ? 1 : 0.75), mat(lv.arrow));
    group.add(arrow);
  }
  return placed(arrow);

  function placed(arrow = null) {
    group.position.set(m.centre[0], m.centre[1], m.centre[2]);
    group.traverse((o) => { o.frustumCulled = false; o.renderOrder = m.level === 'other' ? 2 : 3; });
    return { group, arrow, dir, centre: group.position, level: m.level, named: !!m.named };
  }
}

/** The patch inside a landmark's ring: two rings of points on the wall and the middle (0, 0, 0). */
function patchGeometry(outer, inner) {
  const n = outer.length, at = [], g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    at.push(outer[i], outer[j], inner[i], inner[i], outer[j], inner[j], inner[i], inner[j], new THREE.Vector3());
  }
  g.setFromPoints(at);
  return g;
}

/**
 * A flat arrow, length len along +y in the x-y plane: a thin shaft and an open '>' head (a chevron whose two strokes
 * meet at the tip). r: the lumen radius, which sets the widths; w: a width scale (thinner for the target level).
 */
export function flatArrowGeometry(len, r, w = 1) {
  const hw = Math.max(0.45, 0.42 * r) * w;   // half the head's width
  const hl = Math.min(0.45 * len, 1.0 * r);  // head length
  const s = Math.max(0.12, 0.13 * r) * w;    // stroke width of the head
  const sw = Math.max(0.07, 0.06 * r) * w;   // half the shaft's width
  const th = Math.atan2(hw, hl);             // angle between a stroke and the axis
  const apexIn = len - s / Math.sin(th);     // inner corner of the '>'
  const endIn = Math.max(0, hw - s / Math.cos(th)); // inner end of each stroke, on the line y = len - hl
  const head = new THREE.Shape();
  head.moveTo(0, len); head.lineTo(-hw, len - hl); head.lineTo(-endIn, len - hl);
  head.lineTo(0, apexIn); head.lineTo(endIn, len - hl); head.lineTo(hw, len - hl); head.closePath();
  const shaft = new THREE.Shape();
  const top = Math.max(0.5, apexIn + 0.02);
  shaft.moveTo(-sw, 0); shaft.lineTo(sw, 0); shaft.lineTo(sw, top); shaft.lineTo(-sw, top); shaft.closePath();
  return new THREE.ShapeGeometry([head, shaft]);
}

const _x = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
/**
 * Turn an arrow about its bronchus's axis so its face is as square to the camera as it can be: y along the axis,
 * z (the face's normal) toward the camera with the axis component taken out. Looking straight down the axis the
 * face cannot turn toward the camera; it keeps the last good orientation.
 */
export function faceCamera(mk, cam) {
  const d = mk.dir;
  _z.subVectors(cam, mk.centre);
  _z.addScaledVector(d, -_z.dot(d));
  if (_z.lengthSq() < 1e-6) return;
  _z.normalize();
  _x.crossVectors(d, _z);
  _m.makeBasis(_x, d, _z);
  mk.arrow.quaternion.setFromRotationMatrix(_m);
}

function disposeGroup(g) {
  g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
}
