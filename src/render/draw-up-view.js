// The fluid that suction draws up out of the small airways (scope/draw-up.js), drawn in the same scene as the wall. The face
// of it is a sheet right across the airway, a little hollow, that climbs the wall at its edge: clear water with rings of
// light on its ripples, or a pale froth of small bubbles drawn out toward the channel, with a hole through it. The wall
// hides whatever of it would lie outside the airway. The drops torn off it are short streaks, as long as they fly in one
// picture of the camera.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE, NOISE } from './airway-material.js';
import { CLOUD } from './cloud.js';
import { FROTH } from './froth.js';
import { FACES, SHEETS, DROPS, across } from '../scope/draw-up.js';

const RINGS = 9, ROUND = 40, EACH = (RINGS + 1) * ROUND, VERTS = (FACES + SHEETS) * EACH + DROPS * 4;
const SHUTTER = 1 / 110; // s

const vertexShader = /* glsl */ `
${FISHEYE}
attribute vec4 aAt;   // where on it, -1 to 1 each way, x toward the channel; how much of it is froth; how wide its hole is
attribute vec4 aLook; // how plain it is; a number of its own; its share of mucus; its radius (mm), or 0 for a drop
attribute vec3 aFace; // the way it faces
attribute vec4 aSide; // its x; its share of blood
varying vec4 vAt;
varying vec4 vLook;
varying vec3 vFace;
varying vec4 vSide;
varying vec3 vWorld;
void main() {
  vAt = aAt; vLook = aLook; vFace = aFace; vSide = aSide; vWorld = position;
  gl_Position = fisheye((viewMatrix * vec4(position, 1.0)).xyz);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform vec3 uBeam;
uniform float uGain;
uniform float uD0;
uniform float uTime;
uniform float uUnder;
uniform sampler3D uNoise;
varying vec4 vAt;
varying vec4 vLook;
varying vec3 vFace;
varying vec4 vSide;
varying vec3 vWorld;
${NOISE}
${CLOUD}
${FROTH}
/** Bubbles lying side by side: how far from the middle of the nearest (0..1), its own number, and where in it. */
vec4 cells(vec2 p, float n) {
  vec2 i = floor(p), f = p - i, at = vec2(0.0);
  float best = 9.0, own = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(float(x), float(y));
    vec4 h = texelFetch(uNoise, ivec3(int(c.x) & 63, int(c.y) & 63, int(n) & 63), 0);
    vec2 d = vec2(float(x), float(y)) + 0.15 + 0.7 * h.xw - f;
    float m = dot(d, d);
    if (m < best) { best = m; own = h.y; at = d; }
  }
  return vec4(min(1.0, 1.35 * sqrt(best)), own, at);
}
void main() {
  vec2 q = vAt.xy;
  float r = length(q), k = vLook.x, n0 = vLook.y, froth = vAt.z, hole = vAt.w, wide = vLook.w;
  vec3 toL = uLight - vWorld;
  float d = max(length(toL), 1e-3);
  vec3 l = toL / d;
  float beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam))), fall = uGain * beam / (d * d + uD0 * uD0);
  float blur = 0.05 + 0.10 * max(0.0, 5.0 - d); // out of focus close to the lens
  vec3 c; float a;
  if (wide <= 0.0) { // a drop in flight
    float along = 1.0 - q.x * q.x, thin = 1.0 - smoothstep(0.35, 1.0, abs(q.y));
    a = 0.22 * along * thin * k;
    a = mix(a, 0.85 * along * thin * k, clamp(3.0 * vSide.w, 0.0, 1.0));
    c = (bled(vec3(1.0, 0.96, 0.92), vSide.w, 0.3) * 0.25 * thin + vec3(1.0, 0.96, 0.92) * mix(2.4, 1.2, clamp(3.0 * vSide.w, 0.0, 1.0)) * (1.0 - smoothstep(0.06, 0.34, abs(q.y - 0.2)))) * along * k;
  } else {
    vec3 side = normalize(vSide.xyz + 1e-5), face = normalize(vFace + 1e-5), up = cross(face, side);
    vec2 way = q / max(r, 1e-3);
    vec2 mm = q * wide;
    float t = uRuns;
    vec2 comb = combed(vWorld, d);
    // the hole, its edge drawn out into spikes
    float w1 = vnoise(vec3(way * 1.6, n0 + 4.0 * t)), w2 = vnoise(vec3(way * 6.0, n0 + 9.0 + 7.0 * t));
    float gap = length(q - vec2(0.16, 0.05) * hole) - hole * (0.70 + 0.45 * w1) - 0.5 * hole * hole * (w2 - 0.35);
    float open = hole > 0.02 ? 1.0 - smoothstep(-0.10 - blur, 0.12 + blur, gap) : 0.0;
    // clear water: ripples that run in from the edge in rings, and a disturbance of the whole
    vec4 v = vslope(vec3(mm * 0.75 + vec2(-7.0 * t, 0.0), n0 + 6.0 * t));
    float rings = cos(17.0 * r - 21.0 * t + 5.0 * v.w + n0);
    float tilt = 0.55 * r * r * r + 0.30 * rings * smoothstep(0.1, 0.5, r);
    vec3 n = normalize(face - (side * way.x + up * way.y) * tilt - (side * v.x + up * v.y) * 0.75 + (side * 0.10 - up * 0.06));
    // the scope's two lights in it
    float h1 = dot(n, normalize(l + 0.10 * side)), h2 = dot(n, normalize(l - 0.13 * side + 0.05 * up));
    float sharp = 0.010 + 0.05 * blur;
    float hot = smoothstep(sharp, 0.15 * sharp, 1.0 - h1) + 0.7 * smoothstep(sharp, 0.15 * sharp, 1.0 - h2);
    hot *= 0.010 / sharp * smoothstep(0.30, 0.52, v.w + 0.10 * w2);
    // a thin grey veil that darkens at the edge; mucus in it shows
    float rim = smoothstep(0.62, 1.0, r), ink = clamp(4.0 * vLook.z, 0.0, 1.0);
    float gore = 1.0 - exp(-12.0 * vSide.w) * (1.0 - 0.65 * smoothstep(0.70, 0.92, r)), wa = mix(mix(0.20 + 0.22 * rim + 0.12 * v.w, 0.75, ink), 0.96, gore) * (1.0 - smoothstep(0.3, 0.9, froth));
    vec3 pale = mix(WHITE, vec3(0.84, 0.70, 0.48), 0.8 * ink);
    vec3 wc = mix(mix(vec3(0.52, 0.42, 0.38), vec3(0.20, 0.08, 0.06), rim) * (0.55 + 0.45 * max(h1, 0.0)), 0.7 * pale, ink);
    wc = bled(wc, vSide.w, 1.2) * mix(1.0, 0.6 + 0.6 * max(h1, 0.0), gore) * wa;
    pale = bled(pale, vSide.w, 0.12); // froth is mostly air: its thin walls let the red through, and it is far brighter than the blood itself
    // froth, thin where it is going: larger bubbles are left in it, and grey shows through
    float lie = smoothstep(0.62, 0.30, 0.55 * comb.y + 1.05 * (1.0 - froth) - 0.12 * w1);
    // combed in toward the hole
    vec2 in_ = q - vec2(0.16, 0.05) * hole;
    float ri = length(in_); in_ /= max(ri, 1e-3);
    float hair = 0.55 * vnoise(vec3(in_ * 7.0, n0 + 1.3 * ri - 5.0 * t)) + 0.45 * vnoise(vec3(in_ * 17.0, n0 + 30.0 + 2.4 * ri - 9.0 * t));
    hair = mix(0.5, hair, smoothstep(0.05, 0.35, ri));
    float holes = 0.0;
#if DETAIL > 0
    if (froth < 0.95) {
      vec4 b = cells(mm * 0.9 + vec2(-2.0 * t, 0.0), n0);
      holes = step(0.62, b.y) * smoothstep(0.42, 0.30, b.x) * smoothstep(0.98, 0.7, froth);
    }
#endif
    float fa = lie * (0.80 + 0.18 * froth) * (1.0 - 0.8 * holes) * (1.0 - smoothstep(0.48, 0.84, r + 0.4 * (comb.y - 0.5))); // it runs into the froth on the wall
    vec3 fc = pale * (0.45 * comb.x + 0.55 * (0.40 + 0.95 * hair)) * (0.45 + 0.55 * froth) * mix(0.50, 0.95, smoothstep(0.0, 0.7, r)) * glows(d) * fa; // darker in the hollow
    a = fa + wa * (1.0 - fa);
    c = fc + wc * (1.0 - fa) + vec3(1.0, 0.96, 0.93) * 3.0 * hot * (1.0 - 0.95 * smoothstep(0.2, 0.9, froth));
    // through the hole the airway beyond, and light on the wet strands round it
    float strands = open > 0.0 ? smoothstep(0.62, 0.80, vnoise(vec3(in_ * 5.0, 5.0 * ri + n0 - 8.0 * t))) * smoothstep(0.45, 0.62, vnoise(vec3(in_ * 1.7, n0 + 50.0 + 5.0 * t))) * smoothstep(-0.24, -0.02, gap) : 0.0;
    c *= 1.0 - open; a *= 1.0 - open;
    c += vec3(1.0, 0.95, 0.91) * 1.4 * smoothstep(0.15, 0.45, hole) * strands * open * glows(d) * (0.05 / (0.05 + blur));
    c *= k; a *= k;
  }
  c *= (1.0 - 0.8 * uUnder) * min(fall, 2.5); a *= 1.0 - 0.8 * uUnder;
  c = clouded(c, a, vWorld, d, l);
  gl_FragColor = clamp(vec4(c, a) * smoothstep(0.7, 2.2, d), 0.0, 1e4);
}`;

export class DrawUpView {
  /** wall: the airway material, whose light and noise it shares. */
  constructor(wall) {
    const u = wall.uniforms, g = (this.geometry = new THREE.BufferGeometry());
    for (const [k, n] of [['position', 3], ['aAt', 4], ['aLook', 4], ['aFace', 3], ['aSide', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(VERTS * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    this._index = new Uint16Array((FACES + SHEETS) * RINGS * ROUND * 6 + DROPS * 6);
    g.setIndex(new THREE.BufferAttribute(this._index, 1)); g.index.setUsage(THREE.DynamicDrawUsage);
    this.runs = u.uRuns; this.port = u.uPort.value; this.rise = u.uRise.value; this.riseK = u.uRiseK.value; this.riseF = u.uRiseF.value; this.any = u.uFroth; this.blood = u.uFrothB;
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, defines: { DETAIL: 2 },
      uniforms: { uHalf: u.uHalf, uLight: u.uLight, uBeam: u.uBeam, uGain: u.uGain, uD0: u.uD0, uUnder: u.uUnder, uTime: u.uTime, uNoise: u.uNoise, uCloud: u.uCloud, uStain: u.uStain, uRuns: u.uRuns, uPort: u.uPort, uRise: u.uRise, uRiseK: u.uRiseK, uRiseF: u.uRiseF },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1.5; // after the fluid, before the bubbles
  }

  /** drawn: DrawUp; dt: s that passed for the airways (0 when paused); port: the channel's mouth, or null. */
  update(drawn, dt, { pos: e }, port) {
    this.mesh.visible = !drawn.idle;
    this.riseK.set(0, 0, 0); this.riseF.set(0, 0, 0); this.any.value = 0;
    if (drawn.idle) return;
    if (port) this.port.set(...port);
    // how much of it lies on the wall between each opening and the channel
    drawn.faces.slice(0, 3).forEach((f, i) => { this.rise[i].set(f.pos[0], f.pos[1], f.pos[2], f.r); this.riseK.setComponent(i, port ? f.k * f.laid : 0); this.riseF.setComponent(i, f.k * f.froth); this.any.value = Math.max(this.any.value, f.k); });
    let red = 0, all = 1e-6;
    for (const f of drawn.faces) { red += f.k * f.blood; all += f.k; }
    this.blood.value = red / all;
    this.runs.value = (this.runs.value + dt * (0.12 + 0.88 * drawn.act)) % 600;
    this.nv = this.ni = 0;
    const far = (f) => Math.hypot(f.pos[0] - e[0], f.pos[1] - e[1], f.pos[2] - e[2]);
    for (const f of [...drawn.faces, ...drawn.sheets].sort((a, b) => far(b) - far(a))) if (f.k > 0.01) this._face(f, port || e);
    for (const q of drawn.drops) this._drop(q, e);
    const g = this.geometry;
    for (const k in g.attributes) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.nv * a.itemSize); a.needsUpdate = true; }
    g.index.clearUpdateRanges(); g.index.addUpdateRange(0, this.ni); g.index.needsUpdate = true;
    g.setDrawRange(0, this.ni);
  }

  _put(p, x, y, froth, hole, k, n, share, r, face, side, blood) {
    const A = this.geometry.attributes, i = this.nv++;
    A.position.setXYZ(i, ...p); A.aAt.setXYZW(i, x, y, froth, hole); A.aLook.setXYZW(i, k, n, share, r);
    A.aFace.setXYZ(i, ...face); A.aSide.setXYZW(i, ...side, blood);
  }

  _face(f, port) {
    const face = f.a.map((x) => -x), to = port.map((x, k) => x - f.pos[k]), t = to[0] * face[0] + to[1] * face[1] + to[2] * face[2];
    let side = to.map((x, k) => x - t * face[k]);
    const m = Math.hypot(...side);
    side = m > 0.05 ? side.map((x) => x / m) : across(face)[0];
    const up = [face[1] * side[2] - face[2] * side[1], face[2] * side[0] - face[0] * side[2], face[0] * side[1] - face[1] * side[0]];
    const R = 1.12 * f.r, v0 = this.nv, I = this._index;
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < ROUND; j++) {
      const w = (6.2831853 * j) / ROUND, r = i / RINGS, x = r * Math.cos(w), y = r * Math.sin(w);
      // hollow, the more so where air breaks through it
      const z = R * (0.28 * r * r * r * r - (0.25 + 0.75 * f.hole) * (1 - r) * f.froth);
      this._put([0, 1, 2].map((k) => f.pos[k] + R * (x * side[k] + y * up[k]) + z * face[k]), x, y, f.froth, f.hole, f.k, f.seed, f.share, R, face, side, f.blood || 0);
    }
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < ROUND; j++) {
      const a = v0 + i * ROUND + j, b = v0 + i * ROUND + ((j + 1) % ROUND);
      I[this.ni++] = a; I[this.ni++] = a + ROUND; I[this.ni++] = b; I[this.ni++] = b; I[this.ni++] = a + ROUND; I[this.ni++] = b + ROUND;
    }
  }

  _drop(q, e) {
    const v = q.v.map((x) => 0.5 * SHUTTER * x), to = q.p.map((x, k) => e[k] - x);
    let y = [v[1] * to[2] - v[2] * to[1], v[2] * to[0] - v[0] * to[2], v[0] * to[1] - v[1] * to[0]];
    const m = Math.hypot(...y);
    if (m < 1e-6) return;
    y = y.map((x) => (q.r * x) / m);
    // long enough to cover the drop itself, however it flies
    const l = Math.hypot(...v), I = this._index, a = this.nv, s = v.map((x) => x * (1 + q.r / l));
    for (let c = 0; c < 4; c++) { const x = c % 2 ? 1 : -1, z = c > 1 ? 1 : -1; this._put(q.p.map((p, k) => p + x * s[k] + z * y[k]), x, z, 0, 0, 1, 0, 0, 0, [0, 0, 1], [1, 0, 0], q.blood || 0); }
    for (const x of [0, 1, 2, 2, 1, 3]) I[this.ni++] = a + x;
  }
}
