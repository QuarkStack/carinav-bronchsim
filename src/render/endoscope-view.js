// The bronchoscope image: a camera at the lens looking along the tip axis, rendered square at the lens's full
// field angle into a linear HDR target, then one post pass that maps it to an equidistant fisheye circle
// (radius proportional to view angle, as a real wide-angle bronchoscope lens), applies exposure, tone mapping,
// red-out with blur, a soft glare round blown highlights, drops and smears on the lens (lens-fx.js: out of
// focus, each a blurred, flipped image of what lies behind it with a milky, brighter rim where the scope's own
// light catches it), vignette and the circular mask. Nothing is mirrored: the picture follows the scope.
// The name-as-you-go marker (a ring in the opening's mouth and an arrow down the bronchus) is drawn in the same
// scene, so the airway walls hide whatever part of it lies behind them.

import * as THREE from '../../vendor/three.module.js';
import { makeAirwayMaterial, airwayGeometry } from './airway-material.js';
import { smoothstep } from '../math.js';

const postVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const postFragment = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uHalfFov;
uniform float uTanHalf;
uniform float uExposure;
uniform float uRed;
uniform float uTime;
uniform vec4 uDrops[12];
uniform int uDropN;
uniform float uSmear;
uniform vec2 uSmearDir;
uniform float uBlanch;
uniform vec2 uSlid;
uniform float uGlare;
varying vec2 vUv;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec2 fisheyeUV(vec2 px) {
  float r = length(px);
  float rho = r / uRadius;
  float th = rho * uHalfFov;
  float rin = tan(min(th, 1.55)) / uTanHalf;
  vec2 dir = r > 1e-4 ? px / r : vec2(0.0);
  return 0.5 + 0.5 * dir * rin;
}
void main() {
  vec2 px = vUv * uRes - uCenter;
  float rho = length(px) / uRadius;
  float edge = 1.0 - smoothstep(0.985, 1.0, rho);
  if (rho > 1.0) { gl_FragColor = vec4(0.02, 0.02, 0.025, 1.0); return; }
  vec2 uv = fisheyeUV(px);
  vec3 c = texture2D(tScene, uv).rgb;
  vec2 q = px / uRadius;
  // mucus smear: part of the view behind a film, blurred, flattened and milky, with a ragged edge
  if (uSmear > 0.01) {
    float side = dot(q, uSmearDir) + 0.3 * (n2(q * 3.5 + 7.0) - 0.5) + 0.12 * (n2(q * 9.0) - 0.5);
    float m = smoothstep(-0.35, 0.15, side) * uSmear;
    if (m > 0.0) {
      float b = 0.022;
      vec3 acc = texture2D(tScene, uv).rgb;
      acc += texture2D(tScene, uv + vec2(b, 0.0)).rgb + texture2D(tScene, uv - vec2(b, 0.0)).rgb;
      acc += texture2D(tScene, uv + vec2(0.0, b)).rgb + texture2D(tScene, uv - vec2(0.0, b)).rgb;
      acc += texture2D(tScene, uv + vec2(b, b) * 0.7).rgb + texture2D(tScene, uv - vec2(b, b) * 0.7).rgb;
      acc /= 7.0;
      c = mix(c, acc, 0.9 * m);
    }
  }
  // drops: each a small lens, flipping and shrinking what lies behind it, out of focus
  float dropGlow = 0.0;
  for (int i = 0; i < 12; i++) {
    if (i >= uDropN) break;
    vec4 D = uDrops[i];
    vec2 dq = q - D.xy;
    float dist = length(dq) / D.z;
    if (dist > 1.2) continue;
    float body = 1.0 - smoothstep(0.6, 1.0, dist);
    float rim = smoothstep(0.45, 0.88, dist) * (1.0 - smoothstep(0.88, 1.15, dist));
    vec2 quv = fisheyeUV((D.xy - dq * 0.55) * uRadius);
    float b = 0.02 + 0.05 * D.z;
    vec3 behind = 2.0 * texture2D(tScene, quv).rgb;
    behind += texture2D(tScene, quv + vec2(b, 0.0)).rgb + texture2D(tScene, quv - vec2(b, 0.0)).rgb;
    behind += texture2D(tScene, quv + vec2(0.0, b)).rgb + texture2D(tScene, quv - vec2(0.0, b)).rgb;
    behind /= 6.0;
    c = mix(c, behind * 1.1, body * D.w);
    dropGlow += D.w * (0.42 * body + 0.3 * rim);
  }
  // glare: a soft halo round blown highlights, as the lens and sensor give
  if (uGlare > 0.0) {
    float gb = 0.006;
    vec3 g = texture2D(tScene, uv + vec2(gb, 0.0)).rgb + texture2D(tScene, uv - vec2(gb, 0.0)).rgb;
    g += texture2D(tScene, uv + vec2(0.0, gb)).rgb + texture2D(tScene, uv - vec2(0.0, gb)).rgb;
    g += texture2D(tScene, uv + vec2(gb, gb) * 2.2).rgb + texture2D(tScene, uv - vec2(gb, gb) * 2.2).rgb;
    g += texture2D(tScene, uv + vec2(gb, -gb) * 2.2).rgb + texture2D(tScene, uv - vec2(gb, -gb) * 2.2).rgb;
    g *= uExposure / 8.0;
    c += uGlare * 0.35 * max(g - vec3(1.2), vec3(0.0)) / max(uExposure, 1e-3);
  }
  if (uRed > 0.02) {
    float b = uRed * 0.012;
    vec3 acc = c;
    acc += texture2D(tScene, uv + vec2(b, 0.0)).rgb + texture2D(tScene, uv - vec2(b, 0.0)).rgb;
    acc += texture2D(tScene, uv + vec2(0.0, b)).rgb + texture2D(tScene, uv - vec2(0.0, b)).rgb;
    c = mix(c, acc / 5.0, smoothstep(0.0, 0.5, uRed));
  }
  c *= uExposure;
  c = aces(c);
  // light scattered in the lens and off the wall behind it: the depths are never quite black
  c += vec3(0.0075, 0.0085, 0.0100) * (1.0 - c);
  // red-out: clear -> pink haze -> opaque red as the lens closes on the mucosa
  // (wall texture, far out of focus, that glides past as the lens slides over it); pressed too hard the mucosa
  // blanches from the middle of the view outward
  vec3 pink = vec3(0.92, 0.55, 0.48);
  vec3 red = vec3(0.55, 0.06, 0.05);
  float glow = 0.85 + 0.15 * (1.0 - rho);
  if (uRed > 0.02) {
    vec2 wall = q * 2.5 + uSlid;
    glow *= 0.86 + 0.28 * n2(wall * 0.8) + 0.10 * (n2(wall * 2.3 + 9.0) - 0.5);
    float pale = uBlanch * (1.0 - smoothstep(0.35, 1.0, rho));
    red = mix(red, vec3(0.72, 0.52, 0.44), pale); pink = mix(pink, vec3(0.84, 0.68, 0.60), pale);
  }
  c = mix(c, pink * glow, smoothstep(0.0, 0.65, uRed) * 0.75);
  c = mix(c, red * glow, smoothstep(0.55, 1.0, uRed));
  // drops catch the scope's own light: milky discs with a brighter rim, plainest on a dark background
  c = min(c + vec3(0.9, 0.9, 0.93) * dropGlow * 0.55 * (1.0 - smoothstep(0.55, 1.0, uRed)), vec3(1.0));
  // the smear's milky veil, lit by the scope's light
  if (uSmear > 0.01) {
    float side = dot(q, uSmearDir) + 0.3 * (n2(q * 3.5 + 7.0) - 0.5) + 0.12 * (n2(q * 9.0) - 0.5);
    float m = smoothstep(-0.35, 0.15, side) * uSmear;
    c = mix(c, c * 0.55 + vec3(0.78, 0.68, 0.64) * 0.5, 0.75 * m);
  }
  // lens vignette
  c *= mix(1.0, 0.72, smoothstep(0.6, 1.0, rho));
  c = toSRGB(c) * edge + vec3(0.02, 0.02, 0.025) * (1.0 - edge);
  gl_FragColor = vec4(c, 1.0);
}`;

export class EndoscopeView {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0, 0, 0);
    this.camera = new THREE.PerspectiveCamera(120, 1, 0.2, 400);
    this.material = makeAirwayMaterial();
    this.mesh = null;
    this.halfFov = 60 * Math.PI / 180;
    this.renderScale = 1.3;
    this.target = null;
    this.postScene = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMat = new THREE.ShaderMaterial({
      vertexShader: postVertex,
      fragmentShader: postFragment,
      uniforms: {
        tScene: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2() },
        uRadius: { value: 100 }, uHalfFov: { value: this.halfFov }, uTanHalf: { value: Math.tan(this.halfFov) },
        uExposure: { value: 1 }, uRed: { value: 0 }, uTime: { value: 0 },
        uDrops: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, uDropN: { value: 0 },
        uSmear: { value: 0 }, uSmearDir: { value: new THREE.Vector2(1, 0) }, uGlare: { value: 1 },
        uBlanch: { value: 0 }, uSlid: { value: new THREE.Vector2() },
      },
      depthTest: false, depthWrite: false,
    });
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat));
    this.exposure = 1;
    this.red = 0;
    this.circle = { cx: 0, cy: 0, r: 100 }; // in CSS pixels, for overlays
    this.markers = new Map(); // `${key}|${level}` -> { group, level }
    this.markerT = 0;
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
      if (this.markers.has(key)) continue;
      const mk = buildMarker(m, st);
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
      mk.group.traverse((o) => { if (o.material) o.material.color.setRGB((c[0] * k) / e, (c[1] * k) / e, (c[2] * k) / e); });
      if (mk.arrow) faceCamera(mk, cam);
    }
  }

  setMesh(meshData) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    this.mesh = new THREE.Mesh(airwayGeometry(meshData), this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  setFov(fullDeg) {
    this.halfFov = (fullDeg / 2) * Math.PI / 180;
    const renderHalf = Math.min(this.halfFov + 2 * Math.PI / 180, 80 * Math.PI / 180);
    this.camera.fov = (2 * renderHalf * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
    this.postMat.uniforms.uHalfFov.value = this.halfFov;
    this.postMat.uniforms.uTanHalf.value = Math.tan(renderHalf);
  }

  setWireframe(on) { this.material.wireframe = !!on; }

  /** Drops and smear on the lens, and the wall under it when it touches, from a LensFX (lens-fx.js). */
  setLens(fx) {
    const u = this.postMat.uniforms;
    const drops = fx.drops;
    const n = Math.min(drops.length, u.uDrops.value.length);
    for (let i = 0; i < n; i++) u.uDrops.value[i].set(drops[i].x, drops[i].y, drops[i].r, drops[i].a);
    u.uDropN.value = n;
    u.uSmear.value = fx.smear;
    u.uSmearDir.value.set(fx.smearDir[0], fx.smearDir[1]);
    u.uBlanch.value = fx.blanch;
    u.uSlid.value.set(fx.slid[0], fx.slid[1]);
  }

  /** The laryngeal frame of the upper airway (glottis centre G and up axis A), for its regional colour. */
  setLarynxFrame(G, A) {
    const u = this.material.uniforms;
    if (G) u.uGlottis.value.set(G[0], G[1], G[2]);
    if (A) u.uLarynxUp.value.set(A[0], A[1], A[2]);
  }

  /** Lens pose: position, forward (d3) and up (d2) in the LPS mm frame. */
  setPose(pos, fwd, up) {
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.camera.up.set(up[0], up[1], up[2]);
    this.camera.lookAt(pos[0] + fwd[0], pos[1] + fwd[1], pos[2] + fwd[2]);
    this.material.uniforms.uLight.value.set(pos[0], pos[1], pos[2]);
    this.material.uniforms.uBeam.value.set(fwd[0], fwd[1], fwd[2]).normalize();
  }

  _ensureTarget(size) {
    if (this.target && this.target.width === size) return;
    if (this.target) this.target.dispose();
    this.target = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType, samples: 4, depthBuffer: true,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
  }

  /** Render the scope image into the circle (cx, cy, r) given in device pixels of the canvas. */
  render(circle, dt) {
    const r = this.renderer;
    const size = Math.max(256, Math.min(2048, Math.round(2 * circle.r * this.renderScale)));
    this._ensureTarget(size);
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();
    this._markerFrame(dt);
    r.setRenderTarget(this.target); // the target's own viewport covers it whatever the pixel ratio
    r.setScissorTest(false);
    r.clear();
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    const W = r.domElement.width, H = r.domElement.height;
    r.setViewport(0, 0, W / r.getPixelRatio(), H / r.getPixelRatio());
    const u = this.postMat.uniforms;
    u.tScene.value = this.target.texture;
    u.uRes.value.set(W, H);
    u.uCenter.value.set(circle.cx, H - circle.cy);
    u.uRadius.value = circle.r;
    u.uExposure.value = this.exposure;
    u.uRed.value = this.red;
    u.uTime.value += dt || 0;
    r.render(this.postScene, this.postCam);
  }

  /** Auto-exposure from distance-field rays in the view cone: keeps the near wall at a steady brightness. */
  updateExposure(sdf, pos, fwd, up, dt) {
    this.material.uniforms.uInWall.value = smoothstep(-0.6, -0.3, sdf.phi(pos)); // the lens is on or in the wall
    const right = [fwd[1] * up[2] - fwd[2] * up[1], fwd[2] * up[0] - fwd[0] * up[2], fwd[0] * up[1] - fwd[1] * up[0]];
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
        const dist = sdf.raycast(pos, d, 120);
        const w = count === 1 ? 3 : 1;
        sum += w * Math.min(8, (0.6 * g) / (dist * dist + d0 * d0));
        n += w;
      }
    }
    const avg = sum / n;
    const target = Math.min(8, Math.max(0.05, 0.32 / Math.max(avg, 1e-4)));
    const k = 1 - Math.exp(-(dt || 0.016) / 0.25);
    this.exposure += (target - this.exposure) * k;
  }
}

/** One opening's marker: the ring, and the flat arrow for the card and target levels. */
// marker colours before tone mapping: amber (comes out near #ffd166) and, once named on this run, a cool blue
const MARK_RGB = [1.3, 0.42, 0.1], NAMED_RGB = [0.22, 0.62, 1.45];

function buildMarker(m, st) {
  const lv = m.level === 'card' ? { ring: st.cardRing, arrow: st.cardArrow, tube: 0.07 }
    : m.level === 'target' ? { ring: st.targetRing, arrow: st.targetArrow, tube: 0.045 } : { ring: st.otherRing, arrow: 0, tube: 0.03 };
  const r = Math.max(0.8, m.radius);
  const dir = new THREE.Vector3(m.dir[0], m.dir[1], m.dir[2]).normalize();
  const mat = (o) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, depthTest: true, side: THREE.DoubleSide, toneMapped: false });
  const group = new THREE.Group();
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
  group.position.set(m.centre[0], m.centre[1], m.centre[2]);
  group.traverse((o) => { o.frustumCulled = false; o.renderOrder = m.level === 'other' ? 2 : 3; });
  return { group, arrow, dir, centre: group.position, level: m.level, named: !!m.named };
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
