// The bedside (24/12/2026): once the scope is right out, its camera draws back from between the teeth to look down on the
// patient's face, with gauze beside it. One picture (pictures/face.webp, see NOTICE.md) stands in the scene as a sheet with
// the mouth's opening cut out: near, the drawn mouth (upper.js) shows through it, further off the picture's own. The sheet has
// depth (pictures/face-map.webp), so the teeth, the lips and the nose go by as solid things do. The gauze, the gloved hands of
// a jaw thrust with Larson's manoeuvre, the nasal prongs and the oxygen mask are pictures of their own, laid over it. What is on the lens still
// lies over it all, until the tip is wiped. The mouth is in focus and everything round it is not, so that the face and the
// drapes draw no attention; the gauze comes into focus only close up. Only a picture: nothing in a run depends on it.

import * as THREE from '../../vendor/three.module.js';
import { FISHEYE } from './airway-material.js';
import { smoothstep } from '../math.js';

const MM = 0.135, W = 1752, H = 2060;   // mm a point of the picture, and its size (tools/bedside/face.py)
const MOUTH = [876, 813];               // the point between the front teeth where the scope goes in
const FROM = [0, -22.5, 230];           // where the picture is seen from: mm to the right, towards the chin, in front of the teeth
const HALF = 31.9 * Math.PI / 180;      // half the angle it is seen under there
const NEAR = 30;                        // mm: where the view begins with no mouth behind the picture (a trachea start)
const OUT_S = 1.5, IN_S = 1.0, WIPE_S = 1.3;
const GAUZE = [1645, 740];              // its middle in the picture
const FOCUS = [215, 600];               // points from the mouth up to which it is sharp, and from which it is fully out of focus

/** The things laid over the face (tools/bedside/things.py): where in the picture (left, top, right, bottom), how far in front of the teeth (mm), whether the other side has one too, and how soft each is out of focus (points of the picture, as seen from FROM; the face: SOFT). */
const SOFT = 28, LAID = {
  gauze: { at: [1455, 550, 1835, 930], z: -92, soft: 20 },
  hands: { at: [-190, 860, 640, 1920], z: -40, both: true, soft: 16 },
  prongs: { at: [295, 991, 1451, 1420], z: 10, soft: 14 },
  mask: { at: [330, 380, 1930, 1760], z: 24, soft: 16 },
};

const vertex = /* glsl */ `
uniform sampler2D tMap;
uniform float uFlat; // the depth of something laid flat, or over 100 for the face itself
uniform float uJaw;
varying vec2 vAt;
varying vec4 vMap;
varying float vFar;
${FISHEYE}
void main() {
  vAt = position.xy; // points of the picture, from its top left corner; past its sides it goes on mirrored
  vec2 uv = position.xy / vec2(${W}.0, ${H}.0);
  uv.x = 1.0 - abs(1.0 - abs(uv.x)); uv.y = abs(uv.y);
  vMap = texture2D(tMap, vec2(uv.x, 1.0 - uv.y));
  float z = uFlat < 100.0 ? uFlat : vMap.r * ${(140).toFixed(1)} - 110.0 + 9.0 * uJaw * vMap.b;
  vec3 from = vec3(${FROM.map((x) => x.toFixed(1)).join(', ')}), at = vec3((position.x - ${MOUTH[0]}.0) * ${MM}, (${MOUTH[1]}.0 - position.y) * ${MM}, 0.0);
  at = mix(at, from, z / from.z); // along the line it is seen along, so that from there it looks just as it was taken
  vec3 seen = (modelViewMatrix * vec4(at, 1.0)).xyz;
  vFar = length(seen);
  gl_Position = fisheye(seen);
}`;

const fragment = /* glsl */ `
uniform sampler2D tFace;
uniform float uExposure, uWhole, uBlue, uShow, uFlat, uPx, uMist, uDark, uSoft, uAway;
uniform vec4 uBox;
varying vec2 vAt;
varying vec4 vMap;
varying float vFar;
// what the last pass will turn back into c (its ACES curve, undone)
vec3 before(vec3 c) {
  vec3 y = min(c, vec3(0.96)), b = 0.59 * y - 0.03, a = 2.43 * y - 2.51;
  return (-b - sqrt(b * b - 4.0 * a * 0.14 * y)) / (2.0 * a);
}
// where this point of the picture is in its file
vec2 file(vec2 at) {
  vec2 uv = (at - uBox.xy) / (uBox.zw - uBox.xy);
  if (uFlat > 100.0) { uv.x = 1.0 - abs(1.0 - abs(uv.x)); uv.y = abs(uv.y); }
  return vec2(uv.x, 1.0 - uv.y);
}
// how much of the thing is there at all: nothing past the edge of its file
float held(vec2 at) {
  vec2 uv = abs((at - uBox.xy) / (uBox.zw - uBox.xy) - 0.5);
  return uFlat > 100.0 ? 1.0 : step(max(uv.x, uv.y), 0.5);
}
void main() {
  if (length(gl_FragCoord.xy * uPx - 1.0) > 1.0) discard;
  bool face = uFlat > 100.0;
  vec4 t = texture2D(tFace, file(vAt)); t.a *= held(vAt);
  // out of focus: the mean over a disc this wide, much the same on the screen however near it is, wider close up
  float off = smoothstep(${FOCUS[0]}.0, ${FOCUS[1]}.0, length((vAt - vec2(${MOUTH[0]}.0, ${MOUTH[1] + 15}.0)) * vec2(1.0, 1.15)));
  float wide = uSoft * max(off, uAway) * (vFar + 60.0) / ${FROM[2]}.0;
  if (wide > 0.6) {
    float lod = max(0.0, log2(0.55 * wide * float(textureSize(tFace, 0).x) / (uBox.z - uBox.x)));
    vec4 sum = vec4(0.0); float n = 0.0;
    for (int i = 0; i < 18; i++) {
      float r = sqrt((float(i) + 0.5) / 18.0), a = 2.39996 * float(i), w = 1.0 - 0.6 * r * r;
      vec2 at = vAt + wide * r * vec2(cos(a), sin(a));
      vec4 s = textureLod(tFace, file(at), lod); s.a *= held(at);
      sum += w * vec4(s.rgb * (face ? 1.0 : s.a), s.a); n += w;
    }
    sum /= n;
    t = mix(t, vec4(sum.rgb / (face ? 1.0 : max(sum.a, 1e-3)), sum.a), min(1.0, wide - 0.6));
  }
  vec3 c = t.rgb;
  if (face) {
    t.a = mix(t.a, 1.0, uWhole);
    // too little oxygen: the lips first, then the skin
    float grey = dot(c, vec3(0.3, 0.59, 0.11)), skin = smoothstep(0.06, 0.16, (c.r - c.b) / max(c.r, 0.02));
    c = mix(c, grey * vec3(0.80, 0.82, 1.30), uBlue * min(1.0, 0.85 * vMap.g + 0.30 * skin));
  }
  if (uMist > 0.0) { // breath in the mask
    vec2 q = (vAt - vec2(${MOUTH[0]}.0, 850.0)) / vec2(190.0, 250.0);
    float m = 0.8 * uMist * smoothstep(1.0, 0.35, length(q)) * step(0.05, t.a) * smoothstep(0.93, 0.8, t.a);
    c = mix(c, vec3(0.62, 0.66, 0.68), m); t.a = mix(t.a, 0.92, m);
  }
  float lamp = 1.0 / (1.0 + vFar * vFar / 500.0); // the room lights it as it was taken, and the scope's own lamp what is near
  c *= 1.0 + (face ? 2.2 : 0.7) * lamp; c /= 1.0 + 0.8 * lamp * c;
  gl_FragColor = vec4(before(c) * (1.0 - uDark) / uExposure, t.a * uShow);
}`;

export class Bedside {
  /** scene: the airway's; half: its material's uniform for half the angle of the view (endoscope-view.js); px: and for the size of a point. */
  constructor(scene, half, px) {
    this.k = 0;            // how far the camera has drawn back: 0 at the tip, 1 over the face
    this.t = 0;            // s into a wipe, 0 for none
    this.wiped = 0;
    this.shows = {};       // how plainly each thing laid over the face is there now (0..1)
    this.jaw = 0; this.blue = 0; this.mist = 0;
    this.group = new THREE.Group(); this.group.visible = false; this.group.matrixAutoUpdate = false;
    scene.add(this.group);
    this._files = new THREE.TextureLoader();
    this.map = this._picture('face-map', false);
    this._shared = { uHalf: half, uPx: px, tMap: { value: this.map }, uExposure: { value: 1 }, uJaw: { value: 0 }, uWhole: { value: 1 }, uBlue: { value: 0 }, uDark: { value: 0 } };
    this.face = this._sheet('face', [-W / 4, -H / 8, W * 1.25, H], 1e3, [0, 0, W, H], 150, 10, SOFT);
    this.face.onBeforeRender = (r) => r.clearDepth(); // it covers the airway wherever it lies: only the opening of the mouth shows that
    this.laid = [];
    for (const [name, { at: [x0, y0, x1, y1], z, both, soft }] of Object.entries(LAID)) for (const at of [[x0, y0, x1, y1], ...(both ? [[W - x0, y0, W - x1, y1]] : [])]) {
      const edge = at[2] > at[0] ? soft * 2 : -soft * 2; // (room for its soft edge)
      this.laid.push({ name, mesh: this._sheet(name, [at[0] - edge, y0 - 2 * soft, at[2] + edge, y1 + 2 * soft], z, at, 6, 11 + this.laid.length, soft) });
    }
  }

  _picture(name, colour = true) {
    const t = typeof document === 'undefined' ? new THREE.Texture() : this._files.load(new URL(`../../pictures/${name}.webp`, import.meta.url).href); // (the tests have no page to load it with)
    if (colour) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; } else t.generateMipmaps = false, t.minFilter = THREE.LinearFilter;
    return t;
  }

  /** A part of the picture as a sheet of n by n pieces, small round the mouth; box: the part its own file covers; soft: see SOFT. */
  _sheet(name, [x0, y0, x1, y1], z, box, n, order, soft) {
    const g = new THREE.PlaneGeometry(2, 2, n, n), P = g.attributes.position, [mx, my] = z > 100 ? MOUTH : [(x0 + x1) / 2, (y0 + y1) / 2];
    const to = (u, m, a, b) => m + (z > 100 ? u * (0.2 + 0.8 * u * u) : u) * (u < 0 ? m - a : b - m);
    for (let i = 0; i < P.count; i++) P.setXY(i, to(P.getX(i), mx, x0, x1), to(P.getY(i), my, y0, y1));
    // from the mouth outwards: its opening is then there first, and hides whatever of the sheet lies further off behind it
    const all = g.index.array, off = (t) => Math.hypot(P.getX(all[t]) - mx, P.getY(all[t]) - my);
    g.setIndex(Array.from({ length: all.length / 3 }, (_, k) => 3 * k).sort((a, b) => off(a) - off(b)).flatMap((t) => [all[t], all[t + 1], all[t + 2]]));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: z > 100, depthTest: z > 100, side: THREE.DoubleSide,
      uniforms: { ...this._shared, tFace: { value: this._picture(name) }, uFlat: { value: z }, uShow: { value: 1 }, uMist: { value: 0 }, uSoft: { value: soft }, uAway: { value: 0 }, uBox: { value: new THREE.Vector4(...box) } },
    }));
    m.frustumCulled = false; m.renderOrder = order;
    this.group.add(m);
    return m;
  }

  /** Stand it over the mouth: teeth, the point between them; into, the way in; up, towards the tongue; turned: seen from the patient's feet, not their head. */
  place({ teeth, into, up, turned = false }) {
    const V = (a) => new THREE.Vector3(...a), z = V(into).negate(), y = V(up), x = new THREE.Vector3().crossVectors(y, z);
    this.group.matrix.makeBasis(x, y, z).setPosition(...teeth);
    this.group.matrixWorldNeedsUpdate = true;
    this.frame = { at: teeth, x: x.toArray(), y: up, z: z.toArray(), turned };
  }

  /** A new run, with nothing left of the last one: over the face, to go in from there, or with the scope in already. */
  begin(over) { this.k = over ? 1 : 0; this.t = this.wiped = this.jaw = this.blue = this.mist = 0; this.shows = {}; this.frame = null; }

  _at([x, y, z]) { const F = this.frame; return F.at.map((c, i) => c + F.x[i] * x + F.y[i] * y + F.z[i] * z); }

  /**
   * The camera now: { pos, fwd, up, half }, or null with the scope in the airway. lens: where the tip's own camera is; half: half
   * its angle; behind: whether there is a mouth behind the picture.
   */
  pose(lens, half, behind) {
    if (this.k <= 0) return null;
    const F = this.frame, r = lens.pos.map((c, i) => c - F.at[i]), start = behind ? Math.max(2, r[0] * F.z[0] + r[1] * F.z[1] + r[2] * F.z[2]) : NEAR;
    const e = smoothstep(0, 1, this.k), d = start * (FROM[2] / start) ** e, over = smoothstep(20, FROM[2], d);
    let to = [FROM[0] * over, FROM[1] * over, d], angle = half + (HALF - half) * smoothstep(0.3, 1, e);
    // down to the gauze and back
    const dip = this.t > 0 ? Math.min(1, 1.35 * Math.sin((Math.PI * this.t) / WIPE_S)) : 0;
    if (dip > 0) {
      const s = smoothstep(0, 1, dip), g = [(GAUZE[0] - MOUTH[0]) * MM, (MOUTH[1] - GAUZE[1]) * MM, 0], z = LAID.gauze.z;
      const on = g.map((c, i) => c + ((FROM[i] - c) * z) / FROM[2]), rub = 9 * Math.sin((4 * Math.PI * this.t) / WIPE_S);
      to = to.map((c, i) => c + (on[i] + [rub, 0.4 * rub, 11][i] - c) * s);
    }
    // it turns to face the patient, and level with them however far the scope is rolled
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((c) => c / l); }, near = 1 - smoothstep(0, 0.2, this.k);
    const fwd = unit(F.z.map((c, i) => -c * (1 - near) + lens.fwd[i] * near)), across = (a) => { const l = dot(a, fwd); return unit(a.map((c, i) => c - l * fwd[i])); };
    const level = across(F.turned ? F.y.map((c) => -c) : F.y), side = cross(fwd, level), was = across(lens.up), turn = Math.atan2(dot(was, side), dot(was, level)) * (1 - smoothstep(0, 0.6, this.k));
    const P = this._at(to), away = smoothstep(0, 0.12, this.k);
    this.d = d; this.dip = dip;
    return { pos: behind ? P.map((c, i) => lens.pos[i] + (c - lens.pos[i]) * away) : P, fwd, up: level.map((c, i) => c * Math.cos(turn) + side[i] * Math.sin(turn)), half: angle };
  }

  /**
   * One frame of dt seconds. s: { out: the scope is right out; wipes: how often the tip has been wiped; jaw, mask: whether each is on;
   * prongs: L/min of oxygen by nasal prongs, 0 for none; spo2: %; breath: how much of a breath out passes the mouth, 0..1 }.
   */
  update(dt, s) {
    const toward = (v, on, secs) => (on ? Math.min(1, v + dt / secs) : Math.max(0, v - dt / secs));
    this.k = toward(this.k, s.out, s.out ? OUT_S : IN_S);
    if (s.wipes !== this.wiped) { if (s.wipes > this.wiped && this.k > 0) this.t = 1e-3; this.wiped = s.wipes; }
    if (this.t > 0) { this.t += dt; if (this.t >= WIPE_S) this.t = 0; }
    this.jaw = toward(this.jaw, s.jaw, 0.35);
    this.shows.hands = toward(this.shows.hands || 0, s.jaw, 0.3);
    this.shows.mask = toward(this.shows.mask || 0, s.mask, 0.4);
    this.shows.prongs = toward(this.shows.prongs || 0, s.prongs > 0, 0.4);
    this.shows.gauze = 1;
    this.mist += ((s.mask ? s.breath || 0 : 0) - this.mist) * Math.min(1, dt / 0.5);
    this.blue += (1 - smoothstep(70, 90, s.spo2 ?? 98) - this.blue) * Math.min(1, dt / 2);
  }

  /** Before it is drawn: exposure, the scene's. behind: whether there is a mouth behind the picture. */
  draw(exposure, behind) {
    const u = this._shared;
    this.group.visible = this.k > 0;
    if (!this.group.visible) return;
    u.uExposure.value = exposure; u.uJaw.value = smoothstep(0, 1, this.jaw); u.uBlue.value = this.blue;
    u.uWhole.value = behind ? smoothstep(35, 95, this.d) : 1; u.uDark.value = behind ? 0 : 1 - smoothstep(0, 0.2, this.k); // (with no mouth to come out of, a blink)
    const close = smoothstep(0.7, 0.98, this.dip); // close up to the gauze that is in focus, and nothing else
    this.face.material.uniforms.uAway.value = close;
    for (const { name, mesh } of this.laid) { const a = smoothstep(0, 1, this.shows[name] || 0) * smoothstep(25, 60, this.d); mesh.visible = a > 0; mesh.material.uniforms.uShow.value = a; if (name === 'mask') mesh.material.uniforms.uMist.value = this.mist; if (name === 'gauze') mesh.material.uniforms.uSoft.value = LAID.gauze.soft * (1 - close); }
  }
}
