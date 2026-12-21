// Mucosa shader: pink wet mucosa lit by a point light at the lens with falloff 1/(d^2 + d0^2), soft wrap
// diffuse, a tight wet highlight, horseshoe cartilage rings (none on the posterior membrane), longitudinal
// folds on the membrane and faint vessels. The upper airway of the mouth start has its own look (22/12/2026,
// tuned by eye against published laryngoscopy photos, nothing taken from them): cream-pink mucosa with blotchy
// redness and fine branching capillaries, pearly cords, a pale epiglottis, and a wet film whose small beads and
// ripples break the light into sharp glints. Output is linear HDR; exposure, tone mapping, glare and the lens
// effects are applied in the post pass.

import * as THREE from '../../vendor/three.module.js';

const vertexShader = /* glsl */ `
attribute float aAxial;
attribute float aPost;
attribute float aCart;
attribute float aAng;
attribute float aTis;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vAxial;
varying float vPost;
varying float vCart;
varying float vAng;
varying float vTis;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vAxial = aAxial; vPost = aPost; vCart = aCart; vAng = aAng; vTis = aTis;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform float uGain;
uniform float uD0;
uniform float uWrap;
uniform float uRingPitch;
uniform float uUpperLook;
uniform vec3 uGlottis;
uniform vec3 uLarynxUp;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vAxial;
varying float vPost;
varying float vCart;
varying float vAng;
varying float vTis;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i), n100 = hash13(i + vec3(1, 0, 0)), n010 = hash13(i + vec3(0, 1, 0)), n110 = hash13(i + vec3(1, 1, 0));
  float n001 = hash13(i + vec3(0, 0, 1)), n101 = hash13(i + vec3(1, 0, 1)), n011 = hash13(i + vec3(0, 1, 1)), n111 = hash13(i + vec3(1, 1, 1));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float fbm(vec3 p) {
  return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.1 + 7.3) + 0.15 * vnoise(p * 4.3 + 1.7);
}

// bump mapping from screen-space derivatives (as in three.js perturbNormalArb)
vec3 perturb(vec3 pos, vec3 n, float height) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos);
  float dhx = dFdx(height), dhy = dFdy(height);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * n - grad);
}

void main() {
  // a back face means the view is inside the wall (pressed onto the mucosa): show it as red-out, not lit tissue
  if (!gl_FrontFacing) { gl_FragColor = vec4(0.30, 0.03, 0.03, 1.0); return; }
  vec3 n = normalize(vNormal);
  vec3 L = uLight - vWorld;
  float d2 = dot(L, L);
  vec3 l = L * inversesqrt(max(d2, 1e-6));

  // cartilage: rings in the trachea and main bronchi, softer plates beyond; none on the posterior membrane
  // upper airway (mouth start): no rings or membrane folds; pearly vocal folds, a paler epiglottis
  float upperT = clamp(vTis, 0.0, 1.0);
  float cordT = clamp(1.0 - abs(vTis - 2.0), 0.0, 1.0);
  float epiT = clamp(1.0 - abs(vTis - 3.0), 0.0, 1.0);
  float membrane = smoothstep(0.3, 0.6, vPost) * (1.0 - upperT);
  float ph = fract(vAxial / uRingPitch);
  float ring = smoothstep(0.12, 0.32, ph) * (1.0 - smoothstep(0.62, 0.86, ph));
  ring *= vCart * (1.0 - membrane) * (1.0 - upperT);
  float folds = membrane * (0.5 + 0.5 * sin(vAng * 42.0 + 3.0 * vnoise(vWorld * 0.6)));
  // fine vessels: thin contour lines of a noise field, faint
  float vn = fbm(vWorld * 0.7);
  float vess = (1.0 - smoothstep(0.0, 0.025, abs(vn - 0.58))) * smoothstep(0.35, 0.6, fbm(vWorld * 0.23 + 4.1));
  float height = 0.35 * ring + 0.12 * folds + 0.05 * fbm(vWorld * 3.0) * (1.0 - 0.8 * cordT * uUpperLook);

  // upper airway look (mouth start): domain-warped noise contours at two scales for the capillaries (faded out
  // where they would be thinner than a pixel), blotches of redness and paler cream, and a wet film: fine
  // pebbling, slow ripples and beads of mucus that catch the light (beads fade out when smaller than a few pixels)
  float uw = upperT * uUpperLook;
  float uves = 0.0, blot = 0.0, pale = 0.0, wetMap = 0.0;
  if (uw > 0.0) {
    vec3 warp = vec3(vnoise(vWorld * 0.31 + 11.0), vnoise(vWorld * 0.31 + 23.0), vnoise(vWorld * 0.31 + 37.0));
    vec3 wq = vWorld + 2.2 * warp;
    float v1 = fbm(wq * 0.5);
    float w1 = max(0.02, 1.2 * fwidth(v1));
    float l1 = (1.0 - smoothstep(0.0, w1, abs(v1 - 0.5))) * min(1.0, 0.032 / w1);
    float v2 = vnoise(wq * 1.7 + 5.0);
    float w2 = max(0.028, 1.2 * fwidth(v2));
    float l2 = (1.0 - smoothstep(0.0, w2, abs(v2 - 0.5))) * min(1.0, 0.045 / w2);
    float gate = smoothstep(0.45, 0.72, fbm(vWorld * 0.17 + 2.3));
    uves = max(l1 * (0.25 + 0.75 * gate), 0.45 * l2 * gate * gate);
    blot = smoothstep(0.48, 0.78, fbm(vWorld * 0.21 + 13.0));
    pale = smoothstep(0.5, 0.82, fbm(vWorld * 0.29 + 21.0));
    wetMap = 0.45 + 0.55 * smoothstep(0.3, 0.72, fbm(vWorld * 0.38 + 17.0));
    vec3 bc = floor(vWorld / 0.8);
    vec3 bo = vec3(hash13(bc + 1.3), hash13(bc + 2.7), hash13(bc + 4.1));
    float bd = length(vWorld / 0.8 - bc - 0.2 - 0.6 * bo);
    float mmPerPx = length(fwidth(vWorld));
    float bead = step(0.45, hash13(bc)) * (1.0 - smoothstep(0.0, 0.32, bd)) * (1.0 - smoothstep(0.05, 0.12, mmPerPx));
    // the cords are smooth: little relief there
    height += uw * (1.0 - 0.8 * cordT) * (0.03 * vnoise(vWorld * 3.2) + 0.14 * fbm(vWorld * 0.5 + 3.7) + 0.07 * bead * wetMap);
  }
  n = perturb(vWorld, n, height);

  vec3 mucosa = vec3(0.86, 0.47, 0.44);
  vec3 cart = vec3(0.93, 0.75, 0.70);
  vec3 albedo = mix(mucosa, cart, 0.55 * ring);
  albedo *= 1.0 - 0.10 * folds;
  albedo = mix(albedo, vec3(0.66, 0.2, 0.2), 0.3 * vess);
  albedo *= 0.92 + 0.16 * fbm(vWorld * 0.35);
  albedo = mix(albedo, albedo * vec3(1.04, 0.92, 0.92), upperT * (1.0 - cordT - epiT));
  albedo = mix(albedo, vec3(0.93, 0.86, 0.80), 0.85 * cordT);
  albedo = mix(albedo, vec3(0.92, 0.66, 0.58), 0.6 * epiT);
  if (uw > 0.0) {
    // creamier in the larynx, pinker above it in the pharynx and mouth (height above the glottis, mm)
    float aUp = dot(vWorld - uGlottis, uLarynxUp);
    vec3 up = mix(vec3(0.78, 0.50, 0.34), vec3(0.80, 0.43, 0.35), smoothstep(26.0, 44.0, aUp));
    up = mix(up, vec3(0.72, 0.29, 0.23), 0.55 * blot);
    up = mix(up, vec3(0.86, 0.68, 0.48), 0.45 * pale);
    up *= 0.93 + 0.14 * fbm(vWorld * 0.9 + 31.0);
    up = mix(up, vec3(0.55, 0.10, 0.09), 0.55 * uves * (1.0 - 0.85 * cordT) * (1.0 - 0.3 * epiT));
    up = mix(up, vec3(0.80, 0.74, 0.60), 0.9 * cordT);
    up = mix(up, vec3(0.88, 0.71, 0.52), 0.55 * epiT);
    albedo = mix(albedo, up, uw);
  }

  float ndl = dot(n, l);
  float diff = max((ndl + uWrap) / (1.0 + uWrap), 0.0);
  // light at the eye: the half vector is the light direction
  float cl = max(ndl, 0.0);
  float spec = pow(cl, 80.0) * 0.55 + pow(cl, 12.0) * 0.06;
  // wet film (upper airway): a sharp highlight that clips to white and a softer sheen, both stronger where the
  // film is thicker; the smooth cords take a broader, pearly highlight
  if (uw > 0.0) {
    float wetSpec = (pow(cl, 380.0) * 3.0 + pow(cl, 48.0) * 0.32) * wetMap + pow(cl, 10.0) * 0.04;
    float cordSpec = pow(cl, 200.0) * 1.0 + pow(cl, 60.0) * 0.12;
    spec = mix(spec, mix(wetSpec, cordSpec, cordT), uw);
  }
  float fall = uGain / (d2 + uD0 * uD0);
  vec3 col = (albedo * diff + vec3(1.0, 0.93, 0.9) * spec) * fall;
  gl_FragColor = vec4(col, 1.0);
}`;

export function makeAirwayMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uLight: { value: new THREE.Vector3() },
      uGain: { value: 70 },
      uD0: { value: 2.0 },
      uWrap: { value: 0.35 },
      uRingPitch: { value: 5.5 },
      uUpperLook: { value: 1 },
      uGlottis: { value: new THREE.Vector3() },
      uLarynxUp: { value: new THREE.Vector3(0, 0, 1) },
    },
    side: THREE.DoubleSide,
  });
}

/** BufferGeometry from the mesh arrays built by mesh.js. */
export function airwayGeometry(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('aAxial', new THREE.BufferAttribute(m.aAxial, 1));
  g.setAttribute('aPost', new THREE.BufferAttribute(m.aPost, 1));
  g.setAttribute('aCart', new THREE.BufferAttribute(m.aCart, 1));
  g.setAttribute('aAng', new THREE.BufferAttribute(m.aAng, 1));
  g.setAttribute('aBranch', new THREE.BufferAttribute(m.aBranch, 1));
  g.setAttribute('aTis', new THREE.BufferAttribute(m.aTis || new Float32Array(m.aAng.length), 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}
