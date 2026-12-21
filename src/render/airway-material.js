// Mucosa shader: wet mucosa lit by the scope's own light at the lens, falloff 1/(d^2 + d0^2) and dimmer toward the
// edge of the beam, soft wrap diffuse and a wet film that breaks the light into sharp glints. Output is linear
// HDR; exposure, tone mapping, glare and the lens effects are applied in the post pass.
//
// Two looks, both tuned by eye against published photos (nothing is taken from them):
// - the bronchial tree (22/12/2026): pink to beige mucosa; cartilage rings in the trachea that turn into faint,
//   broken plates toward the segments, none on the posterior membrane; lengthwise folds on the membrane and in
//   the smaller bronchi; fine capillaries; and at every carina a pale, taut edge that spreads onto the walls at
//   both ends, like the web between two fingers;
// - the upper airway of the mouth start: cream-pink mucosa with blotchy redness and branching capillaries, pearly
//   cords and a pale epiglottis.
//
// The rings and folds are drawn from each vertex's place along and around its own branch (mesh.js) and fade out
// where one branch meets the next, so no pattern runs across a boundary.

import * as THREE from '../../vendor/three.module.js';

const vertexShader = /* glsl */ `
attribute float aBranch;
attribute float aTis;
attribute vec4 aAround;
attribute vec4 aWall;
attribute vec3 aCarina;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vBranch;
varying float vTis;
varying vec4 vAround;
varying vec4 vWall;
varying vec3 vCarina;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vBranch = aBranch; vTis = aTis; vAround = aAround; vWall = aWall; vCarina = aCarina;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uLight;
uniform vec3 uBeam;
uniform float uInWall;
uniform float uGain;
uniform float uD0;
uniform float uWrap;
uniform float uRingPitch;
uniform vec3 uGlottis;
uniform vec3 uLarynxUp;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vBranch;
varying float vTis;
varying vec4 vAround;
varying vec4 vWall;
varying vec3 vCarina;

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

// bump mapping from screen-space derivatives. The slope of the relief is taken along the triangle itself, not in the
// plane of the smoothed normal: on the thin edge of a carina the two can be almost at right angles, and a slope
// measured in the wrong plane drew short black hairlines there. No relief is steeper than about 40 degrees.
vec3 perturb(vec3 pos, vec3 n, float height) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos), g = cross(dpx, dpy);
  vec3 slope = (dFdx(height) * cross(dpy, g) + dFdy(height) * cross(g, dpx)) / max(dot(g, g), 1e-20);
  return normalize(n - slope * min(1.0, 0.8 / max(length(slope), 1e-6)));
}

// what the wall is like at this point: colour, relief (mm), how wet it is (0..1), and the relief of the clear film
// on it (mm), which bends the highlights but not the shading of the tissue under it
struct Wall { vec3 albedo; float height; float wet; float film; };

// capillaries: thin lines where a warped noise field crosses its middle, at two scales, faded out where they would
// be thinner than a pixel; gate leaves whole patches without any
float capillaries(vec3 p, float gate) {
  vec3 warp = vec3(vnoise(p * 0.31 + 11.0), vnoise(p * 0.31 + 23.0), vnoise(p * 0.31 + 37.0));
  vec3 q = p + 2.2 * warp;
  float v1 = fbm(q * 0.5), w1 = max(0.02, 1.2 * fwidth(v1));
  float l1 = (1.0 - smoothstep(0.0, w1, abs(v1 - 0.5))) * min(1.0, 0.032 / w1);
  float v2 = vnoise(q * 1.7 + 5.0), w2 = max(0.028, 1.2 * fwidth(v2));
  float l2 = (1.0 - smoothstep(0.0, w2, abs(v2 - 0.5))) * min(1.0, 0.045 / w2);
  return max(l1 * (0.25 + 0.75 * gate), 0.45 * l2 * gate * gate);
}

// beads of mucus on the film, about 0.3 mm, gone when smaller than a few pixels
float beads(vec3 p, float mmPerPx, float share) {
  vec3 c = floor(p / 0.8);
  vec3 o = vec3(hash13(c + 1.3), hash13(c + 2.7), hash13(c + 4.1));
  float d = length(p / 0.8 - c - 0.2 - 0.6 * o);
  return step(1.0 - share, hash13(c)) * (1.0 - smoothstep(0.0, 0.32, d)) * (1.0 - smoothstep(0.05, 0.12, mmPerPx));
}

Wall treeWall(float mmPerPx) {
  Wall w;
  float s = vAround.x, r = max(vAround.w, 0.8);
  vec2 cs = normalize(vAround.yz);
  float seam = smoothstep(0.0, 1.5, vWall.w);
  float off = vBranch * 7.31;
  float lo = fbm(vWorld * 0.13 + 3.1), mid = fbm(vWorld * 0.42 + 9.7);

  // cartilage: raised, paler bands with redder grooves between them; each ring wanders, and differs in strength
  float membrane = vWall.z * smoothstep(0.30, 0.62, cs.x + 0.25 * (mid - 0.5));
  float pitch = uRingPitch * mix(0.6, 1.0, smoothstep(2.0, 8.0, r));
  float sw = s / pitch + 0.55 * (vnoise(vec3(cs * 1.7, s * 0.11 + off)) - 0.5);
  float ph = fract(sw);
  float ring = smoothstep(0.10, 0.34, ph) * (1.0 - smoothstep(0.60, 0.88, ph));
  float plates = mix(smoothstep(0.35, 0.65, vnoise(vec3(cs * 1.4, sw * 0.7 + off))), 1.0, smoothstep(0.35, 0.9, vWall.x));
  float cart = vWall.x * seam * (1.0 - membrane) * plates * (0.55 + 0.45 * vnoise(vec3(sw - 0.47, vBranch, 2.0)));

  // lengthwise folds: one about every 3 mm round the wall, that wander, fade and come back along the bronchus
  float turns = floor(2.0944 * r + 0.5);
  float wander = vnoise(vec3(cs * 1.9, s / 11.0 + off)) + 0.5 * vnoise(vec3(cs * 4.3, s / 7.0 + off + 13.0));
  float plain = smoothstep(0.22, 0.62, vnoise(vec3(cs * 2.6, s / 16.0 + off + 40.0)));
  float stripe = 0.5 + 0.5 * sin(turns * atan(cs.y, cs.x) + 5.0 * wander);
  stripe = mix(0.5, stripe, plain) + 0.3 * (vnoise(vec3(cs * r / 0.8, s / 9.0 + off)) - 0.5);
  float foldW = seam * vWall.y * max(membrane, (1.0 - vWall.z) * (0.45 + 0.55 * smoothstep(-0.2, 0.6, cs.x))) * (1.0 - smoothstep(0.35, 0.9, mmPerPx));
  // fine creases round the smaller bronchi
  float crease = vnoise(vec3(cs * r / 2.6, s / 0.7 + off)) * seam * (1.0 - vWall.z) * (1.0 - smoothstep(0.12, 0.35, mmPerPx));

  // the carina: a thin pale cord on its edge with paler shoulders, strands alongside it on the daughters' walls,
  // and at both ends a fan of strands that spreads up the parent's wall and is lost in it
  // (none on a triangle that spans the webs of two carinas, where the place on the web jumps)
  float across = abs(vCarina.x), up = vCarina.y;
  float near = vCarina.z * (1.0 - smoothstep(2.4, 3.2, fwidth(vCarina.x) / max(mmPerPx, 1e-5)));
  float cord = near * (1.0 - smoothstep(0.5, 1.7, across / (0.30 + 0.25 * up))) * (1.0 - smoothstep(0.1, 2.0, up));
  float shoulder = near * (1.0 - smoothstep(0.2, 2.0, across)) * (1.0 - smoothstep(0.0, 1.4, up));
  float fanAt = vCarina.x / (0.45 + 0.85 * up) + 0.5 * (mid - 0.5);
  float fan = near * smoothstep(0.0, 0.6, up) * (1.0 - smoothstep(0.5, 2.6, up)) * (1.0 - smoothstep(0.5, 1.4, abs(fanAt)))
    * (0.35 + 0.65 * pow(0.5 + 0.5 * cos(10.5 * fanAt), 2.0));
  float strands = near * (1.0 - smoothstep(0.0, 0.6, up)) * (1.0 - smoothstep(0.8, 3.4, across)) * smoothstep(0.5, 0.75, vnoise(vec3(across * 2.3, vWorld.xz * 0.16)));

  float gate = smoothstep(0.45, 0.72, fbm(vWorld * 0.17 + 2.3));
  float caps = capillaries(vWorld, gate);

  vec3 rose = vec3(0.62, 0.205, 0.136), beige = vec3(0.62, 0.28, 0.18), pale = vec3(0.70, 0.42, 0.30), deep = vec3(0.50, 0.115, 0.085);
  vec3 c = mix(rose, beige, smoothstep(0.36, 0.62, lo));
  c = mix(c, deep, 0.30 * smoothstep(0.56, 0.78, mid));
  c = mix(c, pale, 0.55 * cart * ring);
  c = mix(c, deep, 0.35 * cart * (1.0 - ring));
  c = mix(c, mix(deep, pale, clamp(stripe, 0.0, 1.0)), 0.45 * foldW * smoothstep(0.0, 0.4, abs(stripe - 0.5)));
  c = mix(c, pale, 0.25 * crease);
  c = mix(c, vec3(0.45, 0.06, 0.05), 0.42 * caps * (1.0 - 0.8 * cord));
  c = mix(c, pale, 0.35 * shoulder + 0.35 * strands);
  c = mix(c, vec3(0.72, 0.47, 0.35), max(0.85 * cord, 0.55 * fan));
  c *= 0.90 + 0.12 * vnoise(vWorld * 0.9 + 31.0) + 0.08 * vnoise(vWorld * 3.1 + 57.0);
  w.albedo = c;

  w.height = 0.30 * cart * ring + 0.20 * foldW * stripe + 0.05 * crease + 0.10 * mid
    + 0.03 * vnoise(vWorld * 3.2) * (1.0 - smoothstep(0.08, 0.2, mmPerPx));
  // the film: thicker in patches, where it stands in threads and beads
  float patchy = smoothstep(0.42, 0.70, fbm(vWorld * 0.38 + 17.0));
  w.wet = 0.35 + 0.65 * patchy;
  float thread = 2.0 * vnoise(vWorld * 1.1 + 2.0 * vec3(mid, lo, mid) + 41.0) - 1.0;
  w.film = patchy * (0.14 / (1.0 + 14.0 * thread * thread) * (1.0 - smoothstep(0.10, 0.30, mmPerPx)) + 0.16 * beads(vWorld, mmPerPx, 0.35));
  return w;
}

Wall upperWall(float mmPerPx, float cordT, float epiT) {
  Wall w;
  w.film = 0.0;
  float gate = smoothstep(0.45, 0.72, fbm(vWorld * 0.17 + 2.3));
  float caps = capillaries(vWorld, gate);
  float blot = smoothstep(0.48, 0.78, fbm(vWorld * 0.21 + 13.0));
  float pale = smoothstep(0.5, 0.82, fbm(vWorld * 0.29 + 21.0));
  w.wet = 0.45 + 0.55 * smoothstep(0.3, 0.72, fbm(vWorld * 0.38 + 17.0));
  // the cords are smooth: little relief there
  w.height = 0.05 * fbm(vWorld * 3.0) * (1.0 - 0.8 * cordT)
    + (1.0 - 0.8 * cordT) * (0.03 * vnoise(vWorld * 3.2) + 0.14 * fbm(vWorld * 0.5 + 3.7) + 0.07 * beads(vWorld, mmPerPx, 0.55) * w.wet);
  // creamier in the larynx, pinker above it in the pharynx and mouth (height above the glottis, mm)
  float aUp = dot(vWorld - uGlottis, uLarynxUp);
  vec3 c = mix(vec3(0.78, 0.50, 0.34), vec3(0.80, 0.43, 0.35), smoothstep(26.0, 44.0, aUp));
  c = mix(c, vec3(0.72, 0.29, 0.23), 0.55 * blot);
  c = mix(c, vec3(0.86, 0.68, 0.48), 0.45 * pale);
  c *= 0.93 + 0.14 * fbm(vWorld * 0.9 + 31.0);
  c = mix(c, vec3(0.55, 0.10, 0.09), 0.55 * caps * (1.0 - 0.85 * cordT) * (1.0 - 0.3 * epiT));
  c = mix(c, vec3(0.80, 0.74, 0.60), 0.9 * cordT);
  w.albedo = mix(c, vec3(0.88, 0.71, 0.52), 0.55 * epiT);
  return w;
}

void main() {
  vec3 L = uLight - vWorld;
  float d2 = dot(L, L);
  // a back face close to a lens that is pressed onto the mucosa means the view is inside the wall: show it as red-out.
  // Otherwise it is only the far side of a thin edge, and is lit like the wall round it.
  if (!gl_FrontFacing && d2 < 16.0 * uInWall) { gl_FragColor = vec4(0.30, 0.03, 0.03, 1.0); return; }
  vec3 l = L * inversesqrt(max(d2, 1e-6));
  float mmPerPx = length(fwidth(vWorld));

  // the upper airway (mouth start) fades into the tree below the cords
  float upperT = clamp(vTis, 0.0, 1.0);
  float cordT = clamp(1.0 - abs(vTis - 2.0), 0.0, 1.0);
  float epiT = clamp(1.0 - abs(vTis - 3.0), 0.0, 1.0);
  Wall w;
  if (upperT <= 0.0) w = treeWall(mmPerPx);
  else {
    w = upperWall(mmPerPx, cordT, epiT);
    if (upperT < 1.0) {
      Wall t = treeWall(mmPerPx);
      w.albedo = mix(t.albedo, w.albedo, upperT); w.height = mix(t.height, w.height, upperT); w.wet = mix(t.wet, w.wet, upperT); w.film = mix(t.film, w.film, upperT);
    }
  }
  vec3 n = perturb(vWorld, normalize(vNormal), w.height);

  float ndl = dot(n, l);
  float diff = max((ndl + uWrap) / (1.0 + uWrap), 0.0);
  // the light is at the eye, so the half vector is the light direction. Wet film: a sharp highlight that clips to
  // white and a softer sheen, stronger where the film is thicker; the smooth cords take a broader, pearly one
  float cl = max(dot(perturb(vWorld, n, w.film), l), 0.0);
  float spec = (pow(cl, 380.0) * 3.0 + pow(cl, 48.0) * 0.32) * w.wet + pow(cl, 10.0) * 0.04;
  spec = mix(spec, pow(cl, 200.0) * 1.0 + pow(cl, 60.0) * 0.12, cordT);
  float beam = mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam)));
  float fall = uGain * beam / (d2 + uD0 * uD0);
  gl_FragColor = vec4((w.albedo * diff + vec3(1.0, 0.93, 0.9) * spec) * fall, 1.0);
}`;

export function makeAirwayMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uLight: { value: new THREE.Vector3() },
      uBeam: { value: new THREE.Vector3(0, 0, -1) }, // the way the lens looks
      uInWall: { value: 1 }, // 1 with the lens on or in the wall, 0 clear of it
      uGain: { value: 70 },
      uD0: { value: 2.0 },
      uWrap: { value: 0.35 },
      uRingPitch: { value: 5.5 },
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
  g.setAttribute('aBranch', new THREE.BufferAttribute(m.aBranch, 1));
  g.setAttribute('aTis', new THREE.BufferAttribute(m.aTis, 1));
  g.setAttribute('aAround', new THREE.BufferAttribute(m.aAround, 4));
  g.setAttribute('aWall', new THREE.BufferAttribute(m.aWall, 4));
  g.setAttribute('aCarina', new THREE.BufferAttribute(m.aCarina, 3));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}
