// The surface of the fluid lying in the airways (fluid.js), drawn in the same scene as the wall: a sheet through each
// slice that holds some, level across the airway because the patient is supine, with the wall hiding its edges. A steep
// airway shows either a level pool or, while fluid only runs through it, a stream down its lower wall.
//
// One mesh for the whole tree, rebuilt when the fluid has moved. Lit by the scope's own light like the wall.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE } from './airway-material.js';
import { clamp, smoothstep } from '../math.js';

const ACROSS = 7;     // points across the sheet
const HAZE = 40;      // mm3 in a slice from which its sheet shows in full
const VERTS = 24000;  // room for every slice at once

const vertexShader = /* glsl */ `
${FISHEYE}
attribute vec4 aFlow; // mm along the branch, -1..1 across, speed down it (mm/s), how much there is (0..1)
attribute vec4 aBody; // shares of mucus and of blood, which branch, depth at the middle (mm)
varying vec3 vWorld;
varying vec4 vFlow;
varying vec4 vBody;
varying vec3 vNormal;
void main() {
  vWorld = position; vFlow = aFlow; vBody = aBody; vNormal = normal;
  gl_Position = fisheye((viewMatrix * vec4(position, 1.0)).xyz);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform vec3 uBeam;
uniform float uGain;
uniform float uD0;
uniform float uTime;
uniform sampler3D uNoise;
varying vec3 vWorld;
varying vec4 vFlow;
varying vec4 vBody;
varying vec3 vNormal;
// smooth noise, 0..1, and its slope along x and y
vec3 ripple(vec3 p) {
  vec3 i = floor(p), f = p - i, w = f * f * (3.0 - 2.0 * f);
  ivec3 c = ivec3(i) & 63;
  vec4 m = mix(texelFetch(uNoise, c, 0), texelFetch(uNoise, ivec3(c.xy, (c.z + 1) & 63), 0), w.z);
  vec2 d = 6.0 * f.xy * (1.0 - f.xy);
  vec2 n = mix(m.xz, m.yw, w.x);
  return vec3(mix(n.x, n.y, w.y), mix(m.y - m.x, m.w - m.z, w.y) * d.x, (n.y - n.x) * d.y);
}
void main() {
  vec3 toL = uLight - vWorld;
  float d2 = dot(toL, toL);
  vec3 l = toL * inversesqrt(max(d2, 1e-4));
  vec3 n0 = normalize(vNormal);
  if (dot(n0, l) < 0.0) n0 = -n0;
  // ripples: small and slow where it lies still, drawn out along the way it runs where it runs
  float v = clamp(abs(vFlow.z) / 60.0, 0.0, 1.0), way = vFlow.z < 0.0 ? -1.0 : 1.0;
  float x = vFlow.y * 3.0, along = vFlow.x;
  vec3 a = ripple(vec3(x * 1.3, along * 0.35 - way * uTime * 16.0 * 0.35, 3.0 + vBody.z));
  vec3 b = ripple(vec3(x * 2.4 + 9.0, along * 0.9 - way * uTime * 26.0 * 0.9, 21.0 + vBody.z));
  vec3 s = ripple(vec3(vWorld.x * 0.8, vWorld.z * 0.8 + 5.0, uTime * 0.7));
  vec2 slope = (0.5 * a.yz + 0.35 * b.yz) * v + 0.12 * s.yz;
  // the edge climbs the wall
  float rim = smoothstep(0.62, 1.0, abs(vFlow.y));
  vec3 side = normalize(cross(n0, vec3(0.0, 0.0, 1.0)) + vec3(1e-4, 0.0, 0.0)), on = cross(side, n0);
  vec3 n = normalize(n0 - side * (slope.x - sign(vFlow.y) * 0.7 * rim * rim) - on * slope.y);
  float nl = max(dot(n, l), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - nl, 5.0);
  // what it mirrors: the lit wall opposite, broken up by the ripples
  vec3 r = reflect(-l, n);
  float glim = ripple(vWorld * 0.22 + r * 5.0).x;
  float env = 0.25 + 1.5 * smoothstep(0.55, 0.82, glim);
  float spec = pow(nl, 220.0) * 2.6 + pow(nl, 30.0) * 0.12;
  float beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam)));
  // light that went on to the wall below or opposite and came back has come further than the surface itself
  float d = sqrt(d2), far = d + 1.0 + 0.8 * vBody.w, wide = d + 7.0;
  float fall = uGain * beam / (d2 + uD0 * uD0), under = uGain * beam / (far * far + uD0 * uD0), over = uGain * beam / (wide * wide + uD0 * uD0);
  // clear fluid only dims what lies under it a little; mucus and blood have a body of their own
  float deep = 1.0 - exp(-0.18 * vBody.w);
  vec3 body = mix(vec3(0.62, 0.36, 0.30), vec3(0.86, 0.80, 0.62), clamp(1.6 * vBody.x, 0.0, 1.0));
  body = mix(body, vec3(0.36, 0.012, 0.01), clamp(3.0 * vBody.y, 0.0, 1.0));
  float thick = clamp(0.10 + 0.22 * deep + 0.9 * clamp(1.4 * vBody.x + 3.0 * vBody.y, 0.0, 1.0) * (0.35 + 0.65 * deep), 0.0, 0.96);
  float sheet = smoothstep(0.0, 0.9, vFlow.w) * smoothstep(0.5, 3.0, d); // too close to the lens to be in focus
  vec3 shine = vec3(1.0, 0.70, 0.60) * fres * env * 0.9 * over + vec3(1.0, 0.95, 0.92) * spec * min(fall, 3.0 * over);
  float cover = sheet * clamp(thick + 0.6 * fres, 0.0, 1.0);
  gl_FragColor = vec4((body * (0.35 + 0.65 * nl) * thick * under + shine) * sheet, cover);
}`;

export class WaterSurface {
  /** wall: the airway material, whose light and noise it shares. */
  constructor(wall) {
    const u = wall.uniforms;
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: { uHalf: u.uHalf, uLight: u.uLight, uBeam: u.uBeam, uGain: u.uGain, uD0: u.uD0, uNoise: u.uNoise, uTime: { value: 0 } },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const g = (this.geometry = new THREE.BufferGeometry()), dyn = (n) => { const a = new THREE.BufferAttribute(new Float32Array(VERTS * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', dyn(3)); g.setAttribute('normal', dyn(3)); g.setAttribute('aFlow', dyn(4)); g.setAttribute('aBody', dyn(4));
    const ix = new THREE.BufferAttribute(new Uint16Array(VERTS * 6), 1); ix.setUsage(THREE.DynamicDrawUsage); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1;
    this._to = { pos: g.attributes.position.array, nor: g.attributes.normal.array, flow: g.attributes.aFlow.array, body: g.attributes.aBody.array };
    this._of = null; this._version = -1;
  }

  /** Redraw from the fluid if it has moved. eye: where the lens is; what lies too far off to see is left out. */
  update(fluid, dt, eye) {
    this.material.uniforms.uTime.value = (this.material.uniforms.uTime.value + (dt || 0)) % 600;
    if (this._of === fluid && this._version === fluid.version) return;
    this._of = fluid; this._version = fluid.version;
    this.nv = 0; this.ni = 0;
    if (fluid.wet) for (let b = 0; b < fluid.grid.first.length; b++) if (!eye || within(fluid.grid, b, eye)) this._branch(fluid, b);
    const g = this.geometry;
    this.mesh.visible = this.ni > 0;
    if (!this.ni) return;
    for (const k of ['position', 'normal', 'aFlow', 'aBody']) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.nv * a.itemSize); a.needsUpdate = true; }
    g.index.clearUpdateRanges(); g.index.addUpdateRange(0, this.ni); g.index.needsUpdate = true;
    g.setDrawRange(0, this.ni);
  }

  _branch(F, b) {
    const { cells, first, count, links } = F.grid, i0 = first[b], n = count[b];
    let any = false;
    for (let i = i0; i < i0 + n; i++) if (F.v[i] > 1) { any = true; break; }
    if (!any) return;
    // a line across each slice: how far below the axis the surface lies (toward the lower wall), and half its width
    const line = (i, end) => {
      const c = cells[i], v = F.v[i], f = v / c.full;
      let off; // from the axis along c.low, + toward the lower wall
      if (c.steep || v < 1) off = c.r * (1 - Math.min(2, Math.pow(1.67 * Math.min(1, f), 2 / 3)));
      else off = (-F.lv[i] - c.c[1]) / c.low[1];
      off = clamp(off, -c.r, c.r);
      const pos = [0, 1, 2].map((k) => c.c[k] + c.a[k] * end * 0.5 * c.h + c.low[k] * off);
      const mix = i * 3, all = Math.max(v, 1e-6);
      return {
        i, pos, side: c.side, half: Math.sqrt(Math.max(0, c.r * c.r - off * off)) + 0.25, up: c.low.map((x) => -x),
        along: (c.k + 0.5 + 0.5 * end) * c.h, speed: F.speed[i], much: clamp(v / HAZE, 0, 1) * (1 - smoothstep(0.97, 1.02, f)),
        mucus: F.mix[mix + 1] / all, blood: F.mix[mix + 2] / all, deep: Math.max(0, c.r - off), b,
      };
    };
    const lines = [];
    for (let k = 0; k < n; k++) {
      const i = i0 + k, c = cells[i];
      if (c.steep && this._pooled(F, i)) this._disc(F, i, b);
      if (k === 0) lines.push(line(i, -1));
      lines.push(line(i, 0));
      if (k === n - 1) lines.push(line(i, 1));
    }
    // at each end of the branch: level with the surface it meets there, or thinning out where that lies much higher
    // or lower, so that no cut edge hangs in the airway
    const meet = (L, i, others) => {
      let gap = 9, y = L.pos[1];
      for (const j of others) if (F.v[j] > DRYISH) { const g = Math.abs(F.lv[j] - F.lv[i]); if (g < gap) { gap = g; y = -(F.lv[j] + F.lv[i]) / 2; } }
      L.much *= 1 - smoothstep(0.6, 2, gap);
      if (gap < 2 && !cells[i].steep) L.pos[1] = clamp(y, L.pos[1] - 1, L.pos[1] + 1);
    };
    const i1 = i0 + n - 1, next = (i, end) => cells[i].links.map((l) => links[l]).filter((l) => (end ? l.a : l.b) === i).map((l) => (end ? l.b : l.a));
    if (F.v[i0] > 1) meet(lines[0], i0, next(i0, false));
    if (F.v[i1] > 1) meet(lines[lines.length - 1], i1, next(i1, true));
    for (let k = 1; k < lines.length; k++) {
      if (lines[k - 1].much <= 0 && lines[k].much <= 0) continue;
      const m = between(lines[k - 1], lines[k]);
      this._strip(lines[k - 1], m); this._strip(m, lines[k]);
    }
  }

  /** A steep slice holds a level pool when it is over half full or rests on a full one. */
  _pooled(F, i) {
    const { cells, links } = F.grid, c = cells[i], f = F.v[i] / c.full;
    if (f < 0.12 || f > 1) return false;
    // and only where the pool ends: the slice above is not full too
    for (const l of c.links) {
      const j = links[l].a === i ? links[l].b : links[l].a, d = cells[j].c[1] - c.c[1];
      if (d < -1 && F.v[j] / cells[j].full > 0.5) return false;
      if (f <= 0.5 && d > 1 && F.v[j] / cells[j].full > 0.9) return true;
    }
    return f > 0.5;
  }

  _vertex(x, y, z, n, along, across, speed, much, mucus, blood, branch, deep) {
    const { pos: P, nor: N, flow: A, body: B } = this._to, v = this.nv++, v3 = 3 * v, v4 = 4 * v;
    P[v3] = x; P[v3 + 1] = y; P[v3 + 2] = z; N[v3] = n[0]; N[v3 + 1] = n[1]; N[v3 + 2] = n[2];
    A[v4] = along; A[v4 + 1] = across; A[v4 + 2] = speed; A[v4 + 3] = much;
    B[v4] = mucus; B[v4 + 1] = blood; B[v4 + 2] = branch; B[v4 + 3] = deep;
    return v;
  }

  _strip(A, B) {
    if (this.nv + 2 * ACROSS > VERTS) return;
    const ix = this.geometry.index.array, v0 = this.nv;
    for (let e = 0, L = A; e < 2; e++, L = B) for (let k = 0; k < ACROSS; k++) {
      const x = (2 * k) / (ACROSS - 1) - 1, w = x * L.half;
      this._vertex(L.pos[0] + L.side[0] * w, L.pos[1] + L.side[1] * w, L.pos[2] + L.side[2] * w, L.up, L.along, x, L.speed, L.much, L.mucus, L.blood, L.b, L.deep);
    }
    for (let k = 0; k < ACROSS - 1; k++) {
      const a = v0 + k, b = a + ACROSS;
      ix[this.ni++] = a; ix[this.ni++] = b; ix[this.ni++] = a + 1; ix[this.ni++] = a + 1; ix[this.ni++] = b; ix[this.ni++] = b + 1;
    }
  }

  /** The level surface of a pool in a steep airway: an ellipse, out to the wall. */
  _disc(F, i, b) {
    const N = 18;
    if (this.nv + 2 * N + 1 > VERTS) return;
    const c = F.grid.cells[i], y = -F.lv[i], t = clamp((y - c.c[1]) / c.a[1], -0.6 * c.h, 0.6 * c.h);
    const mid = c.c.map((x, k) => x + c.a[k] * t), long = [c.a[1] * c.side[2], 0, -c.a[1] * c.side[0]]; // level, square to side
    const l = Math.hypot(long[0], long[2]) || 1, reach = (c.r / Math.abs(c.a[1]) + 0.25) / l, w = c.r + 0.25, up = [0, -1, 0];
    const all = Math.max(F.v[i], 1e-6), mucus = F.mix[i * 3 + 1] / all, blood = F.mix[i * 3 + 2] / all;
    const ix = this.geometry.index.array, m = this._vertex(mid[0], mid[1], mid[2], up, 0, 0, 0, 1, mucus, blood, b, c.r), v0 = this.nv;
    for (const s of [0.6, 1]) for (let k = 0; k < N; k++) {
      const an = (2 * Math.PI * k) / N, x = Math.cos(an) * w * s, z = Math.sin(an) * reach * s;
      this._vertex(mid[0] + c.side[0] * x + long[0] * z, mid[1] + c.side[1] * x, mid[2] + c.side[2] * x + long[2] * z, up, Math.sin(an) * c.r * s, s, 0, 1, mucus, blood, b, c.r);
    }
    for (let k = 0; k < N; k++) {
      const a = v0 + k, a2 = v0 + ((k + 1) % N);
      ix[this.ni++] = m; ix[this.ni++] = a; ix[this.ni++] = a2;
      ix[this.ni++] = a; ix[this.ni++] = a + N; ix[this.ni++] = a2; ix[this.ni++] = a2; ix[this.ni++] = a + N; ix[this.ni++] = a2 + N;
    }
  }
}

const DRYISH = 5; // mm3
const SEEN = 75;  // mm: the light does not reach much further
function within({ cells, first, count }, b, p) {
  const c = cells[first[b] + (count[b] >> 1)];
  return Math.hypot(c.c[0] - p[0], c.c[1] - p[1], c.c[2] - p[2]) < SEEN + (count[b] * c.h) / 2;
}
/** The line half-way between two. */
function between(A, B) {
  const m = {};
  for (const k of ['half', 'along', 'speed', 'much', 'mucus', 'blood', 'deep']) m[k] = (A[k] + B[k]) / 2;
  m.b = A.b; m.side = A.side; m.up = A.up;
  m.pos = [0, 1, 2].map((k) => (A.pos[k] + B.pos[k]) / 2);
  return m;
}
