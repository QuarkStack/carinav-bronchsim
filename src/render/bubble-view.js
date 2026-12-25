// The bubbles in the airways' fluid (scope/bubbles.js), drawn in the same scene as the wall: each a small disc turned to
// the lens, clear in the middle, with a dark rim, a thin bright line inside it, and the scope's two lights mirrored in it
// as small windows. The wall hides what lies behind it.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE } from './airway-material.js';
import { HEAVE } from '../anatomy/heave.js';
import { CLOUD } from './cloud.js';
import { MOST, plain } from '../scope/bubbles.js';
import { FOAM } from '../scope/draw-up.js';

const ROOM = MOST + FOAM;

const SEEN = 60; // mm

const vertexShader = /* glsl */ `
${FISHEYE}
${HEAVE}
attribute vec4 aDisc; // place on the disc, -1 to 1 each way; how far off it is (mm); how plain
varying vec4 vDisc;
varying vec3 vWorld;
void main() {
  vDisc = aDisc; vWorld = position;
  gl_Position = fisheye((viewMatrix * vec4(heaved(position), 1.0)).xyz);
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
varying vec4 vDisc;
varying vec3 vWorld;
// a light mirrored in it: a small window lying along the rim, at p, of this size
float window(vec2 q, vec2 p, vec2 size, float soft) {
  vec2 n = normalize(p), d = q - p;
  d = vec2(dot(d, vec2(-n.y, n.x)), dot(d, n) + 0.35 * dot(d, vec2(-n.y, n.x)) * dot(d, vec2(-n.y, n.x)));
  return 1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(d / size));
}
void main() {
  vec2 q = vDisc.xy;
  float r = length(q), px = fwidth(r), d = vDisc.z;
  float soft = clamp(1.2 * px + 0.10 * max(0.0, 6.0 - d), 0.02, 0.6); // one point of the picture, and out of focus near the lens
  if (r > 1.0) discard;
  float inside = 1.0 - smoothstep(1.0 - soft, 1.0, r);
  float dark = smoothstep(0.80 - soft, 0.92, r) * inside;
  float line = (1.0 - smoothstep(0.03, 0.07 + soft, abs(r - 0.80))) * 0.09 / (0.07 + soft);
  line *= 0.12 + 0.88 * smoothstep(0.35, 1.0, abs(dot(q / max(r, 1e-3), vec2(-0.64, 0.77))));
  float hot = max(window(q, vec2(-0.36, 0.42), vec2(0.20, 0.10), 0.3 + 4.0 * soft), 0.8 * window(q, vec2(0.40, -0.46), vec2(0.15, 0.07), 0.3 + 4.0 * soft));
  hot *= (1.0 - 0.9 * uUnder) / (1.0 + 6.0 * soft);
  vec3 toL = uLight - vWorld;
  float d2 = dot(toL, toL), beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-normalize(toL), uBeam)));
  float fall = uGain * beam / (d2 + uD0 * uD0);
  float a = (0.05 * inside + 0.55 * dark) * vDisc.w;
  vec3 c = bled(vec3(0.60, 0.40, 0.33) * 0.10 * inside + vec3(0.10, 0.025, 0.018) * dark + vec3(1.0, 0.88, 0.80) * 0.42 * line * inside, uTinge, 0.15) + vec3(1.0, 0.98, 0.96) * 3.2 * hot;
  c *= min(fall, 2.5) * vDisc.w * (1.0 - 0.45 * min(1.0, 4.0 * uTinge));
  c = clouded(c, a, vWorld, d, normalize(toL));
  gl_FragColor = clamp(vec4(c, a) * smoothstep(1.0, 3.0, d), 0.0, 1e4);
}`;

export class BubbleView {
  /** wall: the airway material, whose light it shares. */
  constructor(wall) {
    const u = wall.uniforms, g = (this.geometry = new THREE.BufferGeometry());
    for (const [k, n] of [['position', 3], ['aDisc', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(ROOM * 4 * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const ix = new Uint16Array(ROOM * 6);
    for (let i = 0; i < ROOM; i++) ix.set([0, 1, 2, 2, 1, 3].map((k) => 4 * i + k), 6 * i);
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { uHalf: u.uHalf, uHeave: u.uHeave, uHeaved: u.uHeaved, uLight: u.uLight, uBeam: u.uBeam, uGain: u.uGain, uD0: u.uD0, uUnder: u.uUnder, uTime: u.uTime, uNoise: u.uNoise, uCloud: u.uCloud, uStain: u.uStain, uTinge: u.uTinge },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 2;
  }

  /** pose: { pos, right, up } of the lens; water: the surface they ride on (WaterSurface); foam: those over the froth that suction draws up (DrawUp). The furthest are drawn first. */
  update(bubbles, { pos: e, right, up }, water = null, foam = []) {
    const near = [];
    const see = (q, lifts) => {
      const v = [q.pos[0] - e[0], q.pos[1] - lifts - e[1], q.pos[2] - e[2]], mm = Math.hypot(...v);
      if (mm > 0.5 && mm < SEEN) near.push({ q, v, mm });
    };
    for (const q of bubbles.list) see(q, water ? water.lifts(q) : 0);
    for (const q of foam) see(q, 0);
    this.mesh.visible = near.length > 0;
    if (!near.length) return;
    near.sort((a, b) => b.mm - a.mm);
    const P = this.geometry.attributes.position, D = this.geometry.attributes.aDisc;
    near.forEach(({ q, v, mm }, i) => {
      // square to the line of sight, a little nearer than the bubble's middle so that the wall it lies on does not cut it
      const f = v.map((x) => x / mm), t = right[0] * f[0] + right[1] * f[1] + right[2] * f[2];
      let x = right.map((a, k) => a - f[k] * t);
      const l = Math.hypot(...x) || 1; x = x.map((a) => a / l);
      const y = [x[1] * f[2] - x[2] * f[1], x[2] * f[0] - x[0] * f[2], x[0] * f[1] - x[1] * f[0]], k = plain(q);
      const flip = y[0] * up[0] + y[1] * up[1] + y[2] * up[2] < 0 ? -1 : 1, at = mm - 0.6 * q.r;
      for (let c = 0; c < 4; c++) {
        const a = c % 2 ? 1 : -1, b = c > 1 ? 1 : -1;
        P.setXYZ(4 * i + c, ...[0, 1, 2].map((m) => e[m] + f[m] * at + q.r * (x[m] * a + y[m] * b * flip)));
        D.setXYZW(4 * i + c, a, b, mm, k);
      }
    });
    P.needsUpdate = D.needsUpdate = true;
    this.geometry.setDrawRange(0, 6 * near.length);
  }
}
