// Outside view of the tree for learning: a light tube mesh from the centrelines (not the airway mesh) with the
// scope drawn in. Anterior view by default (patient's right on the viewer's left, as on a chest X-ray); the
// view can be turned about the long axis. Off in the unlabelled mode.
//
// Zoom: with auto-zoom on, the view frames the part of the tree ahead of the tip (the branch the tip is in and
// everything beyond it), so it closes in one level each time the tip goes a level deeper: whole tree from the
// trachea, one lung from a main bronchus, a lobe, a segment, a subsegment. The zoom buttons scale that framing;
// zoomed in past it, the view drifts to centre on the tip. Display only: nothing here touches the physics.
//
// It is drawn into a picture of its own with smooth edges and then copied to the page's canvas, which has none.

import * as THREE from '../../vendor/three.module.js';

const copyVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const copyFragment = /* glsl */ `
uniform sampler2D tMap;
varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.0); }`;

export class OverviewView {
  constructor(renderer) {
    this.renderer = renderer;
    this.samples = 4; // edge smoothing (graphics settings)
    this.target = null;
    this.copyScene = new THREE.Scene();
    this.copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.copyMat = new THREE.ShaderMaterial({ vertexShader: copyVertex, fragmentShader: copyFragment, uniforms: { tMap: { value: null } }, depthTest: false, depthWrite: false });
    this.copyScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMat));
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-80, 80, 110, -110, 1, 2000);
    this.angle = 0; // rotation of the view about the patient's long axis (rad); 0 = anterior view
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const dl = new THREE.DirectionalLight(0xffffff, 1.4);
    dl.position.set(-60, -200, 120);
    this.scene.add(dl);
    this.rodGeom = new THREE.BufferGeometry();
    this._rodRoom(128);
    this.rod = new THREE.Line(this.rodGeom, new THREE.LineBasicMaterial({ color: 0x2ee6ff, depthTest: false, transparent: true }));
    this.rod.renderOrder = 10;
    this.rod.frustumCulled = false;
    this.scene.add(this.rod);
    // transparent: drawn after the see-through airways, or they tint it and it is lost where several overlap
    this.tip = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe14d, depthTest: false, transparent: true }));
    this.tip.renderOrder = 11;
    this.scene.add(this.tip);
    this.highlight = null;
    this.autoZoom = true;
    this.zoom = 1;          // the buttons' factor on top of the framing (1 = fit)
    this._focus = null;     // branch id framed now
    this._pending = null;   // branch id the tip has moved into, waiting out the hold time
    this._pendingT = 0;
    this._cam = null;       // smoothed framing: { c: Vector3, hw, hh, z }
  }

  zoomBy(f) { this.zoom = Math.min(12, Math.max(0.5, this.zoom * f)); }
  zoomReset() { this.zoom = 1; }

  /** Follow the tip's branch (id from the scorer) and ease the framing toward it. Call once a frame. */
  setFocus(branchId, dt) {
    if (!this.boxes) return;
    const want = this.autoZoom && branchId && this.boxes[branchId] ? branchId : this.root;
    // a short hold, so the framing does not hunt while the tip sits on a carina between two branches
    if (want !== this._focus) {
      if (want !== this._pending) { this._pending = want; this._pendingT = 0; }
      this._pendingT += dt;
      if (this._pendingT >= 0.35 || this._focus === null) { this._focus = want; this._pending = null; }
    } else this._pending = null;
    const t = this._target(this._focus);
    if (!this._cam) { this._cam = { c: t.c.clone(), hw: t.hw, hh: t.hh, z: this.zoom }; return; }
    const k = 1 - Math.exp(-Math.max(0, dt) / 0.4);
    this._cam.c.lerp(t.c, k);
    this._cam.hw += (t.hw - this._cam.hw) * k;
    this._cam.hh += (t.hh - this._cam.hh) * k;
    this._cam.z += (this.zoom - this._cam.z) * Math.min(1, k * 1.5);
  }

  /** Framing for a branch's subtree at the current view angle: centre (mm) and half extents (screen mm). */
  _target(id) {
    const whole = id === this.root;
    const b = this.boxes[id];
    const min = b.min.slice(), max = b.max.slice();
    if (!whole) {
      // a little of the way in, so the orifice the tip came through is in view
      const s = this.starts[id], m = Math.max(4, 2 * this.radii[id]);
      for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], s[i] - m); max[i] = Math.max(max[i], s[i] + m); }
    }
    const c = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    const ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    // screen right is (cos a, sin a, 0), screen up is +z
    let hw = 0;
    for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) hw = Math.max(hw, Math.abs((x - c.x) * ca + (y - c.y) * sa));
    let hh = (max[2] - min[2]) / 2;
    const pad = whole ? 8 : 0.15 * Math.max(hw, hh) + 3;
    hw += pad; hh += pad;
    if (whole) hh = Math.max(hh, 68); else { hw = Math.max(hw, 9); hh = Math.max(hh, 9); }
    // zoomed in past the framing: drift toward the tip so it stays in view
    const z = this._cam ? this._cam.z : this.zoom;
    if (z > 1) c.lerp(this.tip.position, Math.min(1, (z - 1) / 1.5));
    return { c, hw, hh };
  }

  setAirway(airway) {
    this.group.clear();
    const mat = new THREE.MeshLambertMaterial({ color: 0xe7a3a0, transparent: true, opacity: 0.42, depthWrite: false });
    const geoms = [];
    for (const b of airway.branches) {
      const a = new THREE.Vector3(...b.start), e = new THREE.Vector3(...b.end);
      const len = a.distanceTo(e);
      const g = new THREE.CylinderGeometry(b.r1, b.r0, len, 14, 1, false);
      const mid = a.clone().add(e).multiplyScalar(0.5);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), e.clone().sub(a).normalize());
      g.applyQuaternion(q);
      g.translate(mid.x, mid.y, mid.z);
      geoms.push(g);
      const cap = new THREE.SphereGeometry(b.r1, 12, 8);
      cap.translate(e.x, e.y, e.z);
      geoms.push(cap);
    }
    const merged = mergeGeometries(geoms);
    this.group.add(new THREE.Mesh(merged, mat));
    // fit the camera to the tree
    const box = new THREE.Box3().setFromObject(this.group);
    this.center = box.getCenter(new THREE.Vector3());
    // box of every branch's subtree (itself and everything beyond it), for the auto-zoom; branches come parents first
    this.boxes = {}; this.starts = {}; this.radii = {};
    for (const b of airway.branches) {
      const r = b.r0;
      this.boxes[b.id] = {
        min: [0, 1, 2].map((i) => Math.min(b.start[i], b.end[i]) - r),
        max: [0, 1, 2].map((i) => Math.max(b.start[i], b.end[i]) + r),
      };
      this.starts[b.id] = b.start; this.radii[b.id] = r;
    }
    for (let i = airway.branches.length - 1; i >= 0; i--) {
      const b = airway.branches[i];
      const p = b.parent && this.boxes[b.parent];
      if (!p) continue;
      const q = this.boxes[b.id];
      for (let k = 0; k < 3; k++) { p.min[k] = Math.min(p.min[k], q.min[k]); p.max[k] = Math.max(p.max[k], q.max[k]); }
    }
    this.root = airway.root;
    this._focus = null; this._cam = null;
  }

  /** Room for n nodes in the shaft line. The scope's node count depends on the start: the mouth start has more. */
  _rodRoom(n) {
    if (this.rodPos && this.rodPos.length >= n * 3) return;
    this.rodGeom.dispose(); // frees the old GPU buffer before the longer one replaces it
    this.rodPos = new Float32Array(n * 3);
    this.rodGeom.setAttribute('position', new THREE.BufferAttribute(this.rodPos, 3));
  }

  /** Draw the shaft through every node in the airway, ending at the tip (the last node), whatever the node count. */
  updateRod(rod) {
    const n = rod.n;
    this._rodRoom(n);
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (!rod.dynamic[i] && i < n - 1 && !rod.dynamic[i + 1]) continue;
      this.rodPos[k * 3] = rod.x[i * 3]; this.rodPos[k * 3 + 1] = rod.x[i * 3 + 1]; this.rodPos[k * 3 + 2] = rod.x[i * 3 + 2];
      k++;
    }
    this.rodGeom.setDrawRange(0, k);
    this.rodGeom.attributes.position.needsUpdate = true;
    const t = rod.tipPos();
    this.tip.position.set(t[0], t[1], t[2]);
  }

  _ensureTarget(w, h) {
    const t = this.target;
    if (t && t.width === w && t.height === h && t.samples === this.samples) return;
    if (t) t.dispose();
    this.target = new THREE.WebGLRenderTarget(w, h, {
      samples: this.samples, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', // screen colours, stored as they are
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    // three.js writes screen colours, as it does to the canvas, only into a target flagged like this; any other gets
    // linear light, in which the see-through airways would blend differently
    this.target.isXRRenderTarget = true;
  }

  /** Render into a rectangle (x, y from the bottom-left, w, h) in CSS pixels. */
  render(rect) {
    const r = this.renderer;
    if (!this._cam && this.boxes) this.setFocus(null, 0);
    const cam = this._cam;
    const c = cam ? cam.c : (this.center || new THREE.Vector3());
    const dist = 500;
    // anterior view: camera on the anterior side (-Y) looking posterior, superior up
    const ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    this.camera.position.set(c.x + dist * sa, c.y - dist * ca, c.z);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(c);
    const aspect = rect.w / rect.h;
    const hw = cam ? cam.hw : 80, hh = cam ? cam.hh : 110;
    const halfW = Math.max(hw, hh * aspect) / (cam ? cam.z : 1);
    this.camera.left = -halfW; this.camera.right = halfW;
    this.camera.top = halfW / aspect; this.camera.bottom = -halfW / aspect;
    this.camera.updateProjectionMatrix();
    const dpr = r.getPixelRatio();
    this._ensureTarget(Math.max(1, Math.round(rect.w * dpr)), Math.max(1, Math.round(rect.h * dpr)));
    r.setClearColor(0x0d1117, 1);
    r.setRenderTarget(this.target);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    this.copyMat.uniforms.tMap.value = this.target.texture;
    r.setScissorTest(true);
    r.setScissor(rect.x, rect.y, rect.w, rect.h);
    r.setViewport(rect.x, rect.y, rect.w, rect.h);
    r.render(this.copyScene, this.copyCam);
    r.setScissorTest(false);
    r.setClearColor(0x000000, 1);
  }
}

/** Minimal merge for non-indexed + indexed geometries with position and normal only. */
function mergeGeometries(geoms) {
  let nv = 0, ni = 0;
  for (const g of geoms) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const g of geoms) {
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    pos.set(p, vo * 3); nor.set(n, vo * 3);
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo; io += a.length; }
    else { for (let i = 0; i < g.attributes.position.count; i++) idx[io + i] = vo + i; io += g.attributes.position.count; }
    vo += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
