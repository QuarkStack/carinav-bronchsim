// The wound a biopsy left, and the undiluted blood that spurts from it onto the wall, as part of the wall's own shader
// (airway-material.js): relief, colour and gloss of the wall itself, so that it follows every curve of it, needs no depth
// bias, and lies under whatever fluid covers the wall. spurt-view.js sets the uniforms each frame from the bleeding
// site; nothing here touches the run.
//
// In: uniforms (mm, at rest). Out: the Wall of airway-material.js changed in place, and `hid`, the share of the wall that
// blood hides here.

import * as THREE from '../../vendor/three.module.js';

export const SPILLS = 7; // patches of blood on the wall: one for each jet of a spot (bleed-spot.js), and one under the wound

export const woundUniforms = () => ({
  uWound: { value: new THREE.Vector4() },   // the middle of it, and its radius (0: there is none)
  uWoundIn: { value: new THREE.Vector3(0, 1, 0) }, // the way out of the wall there
  uWoundK: { value: new THREE.Vector2(1, 0) }, // 1 fresh to 0 set; how full of blood it stands, 0..1
  uSpillN: { value: 0 },                    // how many of these there are
  uSpillAt: { value: new THREE.Vector4() }, // a ball round all of them
  uSpill: { value: Array.from({ length: SPILLS }, () => new THREE.Vector4()) }, // where each lies, and how much is there (0..1)
  uSpillSide: { value: Array.from({ length: SPILLS }, () => new THREE.Vector4()) }, // the level way across the wall there, and how steep the wall is (0 level, 1 upright)
  uSpillRun: { value: Array.from({ length: SPILLS }, () => new THREE.Vector2()) }, // how far down the wall it has run, and the radius of the splash (mm)
});

/** Goes after Wall, Q, hid, raw, lean, swells(), NOISE and CLOUD. open: 1 where nothing lies over the wall, 0 under a pool or a stream of blood. */
export const WOUND_GLSL = /* glsl */ `
uniform vec4 uWound;
uniform vec3 uWoundIn;
uniform vec2 uWoundK;
uniform int uSpillN;
uniform vec4 uSpillAt;
uniform vec4 uSpill[${SPILLS}];
uniform vec4 uSpillSide[${SPILLS}];
uniform vec2 uSpillRun[${SPILLS}];
// undiluted blood lying on the wall here: on, how much of this point it covers; mm, how thick; slope, of its surface
void smeared(inout Wall w, inout float rough, float on, float mm, vec3 slope) {
  w.albedo = mix(w.albedo, bled(BARE, 1.0, mm), on);
  rough *= 1.0 - on; w.slope *= 1.0 - on; w.wet = mix(w.wet, 1.0, on);
  float turns;
  vec3 ripples = swells(1.7 * Q, 0.0, 1.0, turns);
  w.tilt = mix(w.tilt, slope + 0.85 * ripples, on); w.coat = max(w.coat, on); w.bend = mix(w.bend, 1.7 * turns, on);
  lean = mix(lean, slope + 0.22 * ripples, on);
  hid = max(hid, on);
}
// a raw, ragged dip with a swollen rim, dark clot caught at its edge, and blood standing in it
void wounded(inout Wall w, inout float rough, float open, float mmPerPx) {
  vec3 q = Q - uWound.xyz;
  float off = dot(q, uWoundIn), R = uWound.w;
  q -= uWoundIn * off;
  float r = length(q);
  if (r > 3.0 * R || open < 0.01 || abs(off) > 1.4 * R) return; // (not on the wall across from it)
  open *= smoothstep(1.4 * R, 0.9 * R, abs(off));
  vec3 way = q / max(r, 1e-4);
  float a = vnoise(way * 1.9 + uWound.xyz), b = vnoise(Q * 4.7 + 3.0), c = mix(0.5, vnoise(Q * 11.0), smoothstep(0.09, 0.03, mmPerPx));
  float x = r / (R * (0.74 + 0.36 * a + 0.16 * b)); // 1 at its ragged edge
  float dip = 1.0 - smoothstep(0.45, 1.0, x), rim = exp(-(x - 1.16) * (x - 1.16) / 0.05), sore = exp(-1.7 * max(x - 1.0, 0.0));
  w.albedo = mix(w.albedo, vec3(0.60, 0.105, 0.080), open * 0.62 * sore);
  w.albedo = mix(w.albedo, vec3(0.66, 0.230, 0.170), open * 0.55 * rim);
  w.albedo = mix(w.albedo, mix(vec3(0.27, 0.020, 0.016), vec3(0.52, 0.066, 0.046), smoothstep(0.30, 0.72, 0.5 * b + 0.5 * c)), open * smoothstep(1.06, 0.84, x));
  w.height += open * (0.13 * rim * (0.5 + a) - 0.20 * dip + 0.06 * (c - 0.5) * smoothstep(1.3, 0.8, x));
  w.wet = mix(w.wet, 1.0, open * smoothstep(1.7, 1.0, x));
  raw = open * smoothstep(1.9, 1.0, x);
  // clot: dark, lumpy and glossy, along the edge, more of it where that is lowest
  float low = way.y - uWoundIn.y * dot(way, uWoundIn), lump = smoothstep(0.42, 0.60, vnoise(way * 1.5 + uWound.yzx + 9.0) + 0.34 * (b - 0.5) + 0.16 * low) * smoothstep(0.68, 0.88, x) * smoothstep(1.24, 1.02, x);
  w.albedo = mix(w.albedo, vec3(0.135, 0.0100, 0.0085), 0.94 * open * lump);
  w.height += open * 0.06 * lump * (0.6 + 0.8 * c);
  // the blood in it stands smooth and a little domed; once it has set it is dark
  float top = 0.20 + 0.72 * uWoundK.y + 0.30 * (b - 0.5), on = open * (1.0 - smoothstep(top - 0.05, top + 0.05, x));
  vec3 was = w.albedo;
  smeared(w, rough, on, 0.12 + 0.55 * (1.0 - smoothstep(0.0, top, x)), -way * 0.9 * smoothstep(0.35, 1.0, x / max(top, 0.1)));
  w.albedo = mix(w.albedo, mix(was, vec3(0.070, 0.0070, 0.0058), on), 1.0 - uWoundK.x);
}
// where the jets have landed: a splash with an uneven edge, and threads of it that run down the wall (+y). Places on it go by
// how far across and how far down the wall they are from the middle, in one frame for each splash, so that a thread
// keeps its shape all the way round a narrow airway
void spilled(inout Wall w, inout float rough, float open) {
  float d = 9.0, much = 0.0, fray = vnoise(Q * 4.3 + 29.0) - 0.5;
  vec4 wob = vslope(Q * 1.7 + 17.0);
  vec3 g = vec3(0.0); // the way out of it
  for (int i = 0; i < ${SPILLS}; i++) {
    if (i >= uSpillN) break;
    float k = uSpill[i].w, L = uSpillRun[i].x * uSpillSide[i].w;
    vec3 v = Q - uSpill[i].xyz, side = uSpillSide[i].xyz;
    if (k < 0.02 || dot(v, v) > (L + 1.6) * (L + 1.6)) continue;
    float x = dot(v, side);
    vec3 o = v - side * x;
    float b = length(o), y = b * clamp(3.0 * o.y / max(b, 1e-3), -1.0, 1.0), beside = sqrt(max(b * b - y * y, 0.0)); // (beside: on the level, and so neither down nor up it)
    vec3 down = o * sign(o.y + 1e-6) / max(b, 1e-3);
    float e = length(v) - uSpillRun[i].y * (1.0 + 1.3 * (wob.w - 0.5)) - 0.26 * fray;
    vec2 ge = vec2(x, y) / max(length(v), 1e-3);
    x += 0.9 * (wob.w - 0.5) * smoothstep(0.0, 1.2, y);
    for (int t = 0; t < 2; t++) {
      float far = L * (t == 0 ? 1.0 : 0.40);
      vec2 p = vec2(x - (t == 0 ? 0.10 : -0.30), y - clamp(y, 0.0, far));
      float s = length(vec3(p, beside)), f = s - (0.09 + 0.10 * k + 0.08 * smoothstep(far - 0.6, far, y)) - 0.05 * fray;
      float h = clamp(0.5 + 0.5 * (e - f) / 0.16, 0.0, 1.0); // (the two run together)
      e = mix(e, f, h) - 0.16 * h * (1.0 - h); ge = mix(ge, p / max(s, 1e-3), h);
    }
    if (e < d) { d = e; g = side * ge.x + down * ge.y; much = k; }
  }
  if (d > 0.06) return;
  float in_ = clamp(-d / 0.20, 0.0, 1.0);
  smeared(w, rough, open * smoothstep(0.03, -0.03, d) * smoothstep(0.02, 0.12, much), 0.04 + 0.38 * much * in_ * (2.0 - in_), -0.7 * (1.0 - in_) * g);
}`;
