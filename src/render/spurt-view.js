// The place the biopsy was taken from (bleeding drill, replay header bleedRev 2), drawn in the same scene as the wall: a wet
// wound on the wall, and with each heartbeat a short jet of blood from it that falls and meets the opposite wall, with a
// splash where it lands. What comes out of the wound is the site's own flow (scope/brisk-bleed.js): the jet is as strong as
// the beat and the rate are, and gone when the bleeding has stopped. The jet is a chain of overlapping drops turned to the lens
// (so it reads from any side, also when it comes straight at the lens). The wall hides what lies behind it. The places come
// from site.spot (drills/bleed-spot.js); nothing here touches the run, so a replay looks the same.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE } from './airway-material.js';
import { HEAVE } from '../anatomy/heave.js';
import { CLOUD } from './cloud.js';

const ROOM = 200;        // quads: the wound, the drops of a jet, the splash
const WOUND_MM = 0.7;    // radius of the wound
const DROP_GAP_MM = 0.05; // between the middles of two drops of a jet: close, so that they run together into one stream
const BREAKS = 0.6;        // how far along the jet it breaks up into separate drops (0..1)
const BREAK_EVERY = 6;       // and then every so many of the close-set drops is drawn
const SEEN = 80;         // mm

const vertexShader = /* glsl */ `
${FISHEYE}
${HEAVE}
attribute vec4 aMark; // across (-1..1), along (-1..1), what it is (0 drop, 1 wound, 2 splash), mm from the lens
attribute vec4 aLook; // how strong, how fresh (1 red, 0 set), how far nearer than it is the depth test takes it (mm: a wound lies on a curved wall, and so not flat on it), -
varying vec4 vMark;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  vMark = aMark; vLook = aLook; vWorld = position;
  gl_Position = fisheye((viewMatrix * vec4(heaved(position), 1.0)).xyz);
  gl_Position.z -= aLook.z;
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform vec3 uBeam;
uniform float uGain;
uniform float uD0;
uniform float uUnder; // the lens under water, 0..1
uniform float uTinge; // the share of blood in the fluid there
uniform float uTime;
uniform sampler3D uNoise;
${CLOUD}
varying vec4 vMark;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  float kind = vMark.z, d = vMark.w, k = vLook.x, fresh = vLook.y;
  vec2 q = vMark.xy;
  float r = length(q);
  if (r > 1.0) discard;
  vec3 toL = uLight - vWorld;
  float d2 = dot(toL, toL), beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-normalize(toL), uBeam)));
  float fall = min(uGain * beam / (d2 + uD0 * uD0), 1.6);
  vec3 red = mix(vec3(0.05, 0.007, 0.005), vec3(0.72, 0.020, 0.014), fresh); // a set clot is darker and browner
  float soft = clamp(0.03 + 0.08 * max(0.0, 6.0 - d), 0.04, 0.5); // out of focus near the lens
  vec3 c; float a, hot = 0.0;
  if (kind < 0.5) { // a drop of a jet: drops overlap so closely that they make one stream, a little darker at its edge, with a sheen along one side
    float nz = sqrt(max(0.0, 1.0 - r * r));
    a = (1.0 - smoothstep(1.0 - soft, 1.0, r)) * 0.92 * k;
    c = red * (0.45 + 0.55 * nz) * a;
    hot = exp(-pow(length(q - vec2(-0.34, 0.38)) / 0.55, 2.0)) * 0.22 * k * fresh;
  } else if (kind > 1.5) { // the splash: a bead where the jet lands, a bright spot on it
    float nz = sqrt(max(0.0, 1.0 - r * r));
    a = (1.0 - smoothstep(1.0 - soft, 1.0, r)) * 0.75 * k;
    c = red * (0.30 + 0.70 * nz) * a;
    hot = exp(-pow(length(q - vec2(-0.32, 0.36)) / 0.26, 2.0)) * 0.55 * k * fresh;
  } else { // the wound: a small raw dip, dark red round it, a bead of blood in the middle
    float bead = 1.0 - smoothstep(0.30, 0.62, r), ring = 1.0 - smoothstep(0.55, 1.0, r);
    a = max(0.97 * bead * (0.55 + 0.45 * k), 0.55 * ring * (0.5 + 0.5 * fresh));
    c = mix(vec3(0.12, 0.012, 0.009) * (0.4 + 0.6 * fresh), red * (0.40 + 0.35 * bead), bead) * a;
    hot = exp(-pow(length(q - vec2(-0.20, 0.22)) / 0.18, 2.0)) * 0.5 * bead * fresh;
  }
  c *= fall;
  c += vec3(1.0, 0.88, 0.82) * hot * fall * min(1.0, a * 2.0);
  c *= (1.0 - 0.8 * uUnder);
  c = clouded(c, a, vWorld, d, normalize(toL));
  gl_FragColor = clamp(vec4(c, a) * smoothstep(1.0, 3.0, d), 0.0, 1e4);
}`;

/** How high the fluid stands in a round airway that it fills to the share f of its area: -1 (the floor) to 1 (the roof), 0 at the middle. */
export function levelOf(f) {
  if (!(f > 0)) return -1;
  if (f >= 1) return 1;
  let lo = -1, hi = 1;
  for (let i = 0; i < 24; i++) { const y = 0.5 * (lo + hi); if ((Math.PI / 2 + y * Math.sqrt(1 - y * y) + Math.asin(y)) / Math.PI < f) lo = y; else hi = y; }
  return 0.5 * (lo + hi);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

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

export class SpurtView {
  /** wall: the airway material, whose light it shares. */
  constructor(wall) {
    const u = wall.uniforms, g = (this.geometry = new THREE.BufferGeometry());
    for (const [k, n] of [['position', 3], ['aMark', 4], ['aLook', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(ROOM * 4 * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const ix = new Uint16Array(ROOM * 6);
    for (let i = 0; i < ROOM; i++) ix.set([0, 1, 2, 2, 1, 3].map((k) => 4 * i + k), 6 * i);
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { uHalf: u.uHalf, uHeave: u.uHeave, uHeaved: u.uHeaved, uLight: u.uLight, uBeam: u.uBeam, uGain: u.uGain, uD0: u.uD0, uUnder: u.uUnder, uTime: u.uTime, uNoise: u.uNoise, uCloud: u.uCloud, uStain: u.uStain, uTinge: u.uTinge },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 3;
    this.beat = 0;      // beats seen so far: each is a different one of the site's jets
    this._was = 0;      // the site's pulse last frame
    this.jet = 0;       // how strong the jet is now, 0..1 (for the tests and the debug panel)
    this.n = 0;         // quads drawn
  }

  /**
   * care: the lens care of the run (its site, if one bleeds, and the fluid); pose: { pos, right, up } of the lens.
   * Draws the wound while the site exists, and the jet for as long as the beat is high and the site bleeds.
   */
  update(care, { pos: e, right, up }) {
    const S = care && care.site, sp = S && S.spot;
    this.jet = 0; this.n = 0;
    if (!sp || !sp.jets || !sp.jets.length || len(sub(sp.p, e)) > SEEN) { this.mesh.visible = false; return; }
    const P = this.geometry.attributes.position, M = this.geometry.attributes.aMark, L = this.geometry.attributes.aLook;
    const pulse = S.pulse === null || S.pulse === undefined ? 0 : S.pulse;
    if (pulse > 0.5 && this._was <= 0.5) this.beat++; // the first thump of each beat; the small second one stays under this
    this._was = pulse;
    // under the surface of the pool nothing spurts: the wound is at height sp.in[1] (1 at the roof, -1 on the floor) against the level of the fluid in its slice
    const bleeding = !S.stopped, fill = care.fluid.fill(S.cell), dry = fill < 0.01 ? 1 : 1 - smooth(sp.in[1] - 0.2, sp.in[1] - 0.02, levelOf(fill));
    const flow = smooth(0.004, 0.05, S.rate), strength = bleeding ? smooth(0.3, 0.9, pulse) * flow * dry : 0;
    this.jet = strength;
    let i = 0;
    const quad = (mid, r, kind, k, fresh, nearer, x, y) => { // a square of half-side r round mid, turned to the lens unless x, y say how
      if (i >= ROOM) return;
      const d = len(sub(mid, e));
      if (!x) {
        const f = sub(mid, e).map((q) => q / (d || 1)), t = right[0] * f[0] + right[1] * f[1] + right[2] * f[2];
        x = unit(right.map((q, m) => q - f[m] * t)); y = cross(x, f);
        if (y[0] * up[0] + y[1] * up[1] + y[2] * up[2] < 0) y = y.map((q) => -q);
      }
      for (let c = 0; c < 4; c++) {
        const a = c % 2 ? 1 : -1, b = c > 1 ? 1 : -1;
        P.setXYZ(4 * i + c, ...mid.map((q, m) => q + r * (x[m] * a + y[m] * b)));
        M.setXYZW(4 * i + c, a, b, kind, d);
        L.setXYZW(4 * i + c, k, fresh, nearer, 0);
      }
      i++;
    };
    const fresh = bleeding ? 1 : 0.15;
    // the wound: square to the wall, lifted a little off it
    const n = sp.in, t1 = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), t2 = cross(n, t1);
    quad(sp.p.map((q, m) => q + n[m] * 0.05), WOUND_MM * (bleeding ? 1 : 0.8), 1, bleeding ? (0.55 + 0.45 * smooth(0, 0.9, pulse)) * Math.max(0.35, flow) * (0.35 + 0.65 * dry) : 0.4, fresh, 0.6, t1, t2);
    if (strength > 0.1) {
      const J = sp.jets[this.beat % sp.jets.length], drops = along(J.pts, DROP_GAP_MM, Math.min(1, 0.4 + 0.6 * strength)), r = 0.10 + 0.08 * strength, last = Math.max(1, drops.length - 1);
      // a stream near the wound, thinning and a little uneven, and breaking up into separate drops towards the end
      drops.forEach((q, s) => {
        const u = s / last;
        if (u > BREAKS && s % BREAK_EVERY) return;
        quad(q, r * (1 - 0.55 * u) * (1 + 0.14 * Math.sin(41 * u + 1.7 * this.beat)) * (u > BREAKS ? 0.85 : 1), 0, strength * (1 - 0.35 * u), 1, s < 3 ? 0.35 : 0.1);
      });
      // the splash where it lands: a little nearer the lens than the wall, so that the wall does not cut it
      const v = sub(J.hit, e), mm = len(v);
      quad(J.hit.map((q, m) => q - (v[m] / mm) * 0.3), 0.3 + 0.35 * strength, 2, smooth(0.45, 0.85, strength), 1, 0.2);
    }
    this.n = i;
    this.mesh.visible = i > 0;
    P.needsUpdate = M.needsUpdate = L.needsUpdate = true;
    this.geometry.setDrawRange(0, 6 * i);
  }
}
