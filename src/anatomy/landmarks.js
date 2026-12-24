// The landmarks of the upper airway that Name as you go asks about and the labels show (asked for 23/12/2026). Most
// are flat, so a mark is a ring laid on the mucosa, with no arrow; the valleculae, the piriform fossae and the
// oesophageal inlet are spaces, and get a ring across them. Each is given in the laryngeal frame of upper.js (a up the larynx,
// p towards the back, x to the patient's left) as a point in the lumen and the way to look from there; the ring is
// then laid on whatever wall is met, so it follows the model; those on the vocal cords move with them, and all of them with a
// throat that falls back. Only what the
// model has is listed: it has no uvula or tonsils. Pure: no DOM.

import { cross, dot, norm } from '../math.js';

const both = (id, name, group, at) => [['R', 'Right', -1], ['L', 'Left', 1]].map(([k, side, s]) => ({ id: `${id}-${k}`, name: `${side} ${name}`, group, ...at(s) }));

/**
 * from: [a, p, x] in the lumen; to: the way to the wall; r: [along x or the edge, across] half-widths of the ring (mm);
 * along: the direction of the first. face: the way the wall faces, where it is an edge. epi: from and to are in the epiglottis's own frame instead (along it, forward,
 * left). open: a ring across a space at `from`, facing back along `to`. group: the landmarks offered together on the
 * card, those that lie side by side and are mixed up with each other. cord: it lies on that vocal cord (1 left, -1 right), at p.
 */
const LANDMARKS = [
  { id: 'UA-TONGUE', name: 'Base of the tongue', group: 'above', from: [47, 4, 0], to: [-0.2, -1, 0], r: [4.5, 3] },
  ...both('UA-VALL', 'vallecula', 'above', (s) => ({ open: true, epi: true, from: [15, 5.3, 5.3 * s], to: [-1, 0, 0], r: [3.4, 2.5] })),
  { id: 'UA-EPI', name: 'Epiglottis', group: 'above', epi: true, from: [32, 0, 0], to: [-1, 0, 0], face: [1, 0, 0], r: [5, 1.3] },
  ...both('UA-AE', 'aryepiglottic fold', 'rim', (s) => ({ from: [32, 6, 8.4 * s], to: [-1, 0, 0], face: [1, 0.88, 0], r: [3.4, 1.4], along: [-0.88, 1, -0.32 * s] })),
  ...both('UA-ARY', 'arytenoid', 'rim', (s) => ({ from: [22, 13, 3.2 * s], to: [-1, 0, 0], r: [2.4, 1.3] })),
  ...both('UA-PIRI', 'piriform fossa', 'beside', (s) => ({ open: true, from: [15, 9, 17 * s], to: [-1, 0, 0], r: [4.2, 4.2] })),
  { id: 'UA-OES', name: 'Oesophageal inlet', group: 'beside', open: true, from: [5, 18, 0], to: [-1, 0, 0], r: [5, 1.9] },
  ...both('UA-CORD', 'vocal cord', 'glottis', (s) => ({ from: [4, -1, 3.2 * s], to: [-1, 0, 0], r: [3.4, 0.9], along: [0, 16, 4 * s], cord: s, p: -1 })),
  ...both('UA-FALSE', 'false cord', 'glottis', (s) => ({ from: [14, -3, 5.6 * s], to: [-1, 0, 0.15 * s], r: [3, 1.6], along: [0, 15.5, 7.2 * s] })),
  { id: 'UA-AC', name: 'Anterior commissure', group: 'glottis', from: [10, -8, 0], to: [-1, -0.12, 0], r: [1.7, 1.2] },
];

const POINTS = 40, LIFT = 0.35;

function lay(sdf, m) {
  const up = sdf.upper, E = up.epi, axes = m.epi ? [E.e, E.w, E.x] : [up.A, up.Pv, up.L], o = m.epi ? E.B : up.G;
  const turn = (v) => [0, 1, 2].map((k) => axes[0][k] * v[0] + axes[1][k] * v[1] + axes[2][k] * v[2]);
  const from = turn(m.from).map((c, k) => c + o[k]), to = norm(turn(m.to));
  const go = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];
  let centre = from, n = to.map((c) => -c);
  if (!m.open) {
    centre = go(from, to, sdf.raycast(from, to, 40));
    // the way the wall faces, leaning on the way it was looked at
    const h = 0.8, g = [0, 1, 2].map((k) => { const e = [0, 0, 0]; e[k] = h; const c = go(centre, n, 0.4); return sdf.phi(c.map((x, i) => x - e[i])) - sdf.phi(c.map((x, i) => x + e[i])); });
    n = m.face ? norm(turn(m.face)) : norm(norm(g).map((c, k) => c + n[k]));
  }
  let u = m.along ? turn(m.along) : m.epi ? E.x : up.L;
  u = norm(u.map((c, k) => c - n[k] * dot(u, n)));
  const v = cross(n, u), most = 0.8 * Math.max(...m.r);
  // one ring of points at a share of its size, each let down onto the wall (an edge falls away: no further than `most`)
  const ring = (share) => Array.from({ length: POINTS }, (_, i) => {
    const t = (2 * Math.PI * i) / POINTS, c = Math.cos(t) * m.r[0] * share, s = Math.sin(t) * m.r[1] * share;
    const p = centre.map((x, k) => x + u[k] * c + v[k] * s);
    if (m.open) return p;
    const down = n.map((x) => -x);
    let top = 3; while (top > 0 && sdf.phi(go(p, n, top)) > -0.05) top -= 0.25; // from inside the lumen
    const s0 = go(p, n, top), d = Math.min(sdf.raycast(s0, down, top + most), top + most);
    return go(s0, down, d - LIFT);
  });
  const middle = go(centre, n, m.open ? 0 : LIFT);
  return { id: m.id, name: m.name, group: m.group, open: !!m.open, centre: middle, laid: [...middle], cord: m.cord, p: m.p, normal: n, radius: Math.max(...m.r), across: Math.min(...m.r), rings: [ring(1), ring(0.5)] };
}

const made = new WeakMap();
/**
 * The landmarks of a mouth start's airway, in a fixed order, or none without an upper airway. The same marks each time,
 * with the `centre` brought to where the cords are now, for those on them, and to where the throat is if it has fallen
 * back (`laid`: where the rings were laid).
 */
export function landmarksOf(sdf) {
  if (!sdf || !sdf.upper) return [];
  const U = sdf.upper, { cords, falseCords } = U.folds;
  if (!made.has(sdf)) { // laid with both pairs at rest and nothing fallen back
    const now = [cords.half, falseCords.half, U.fall];
    cords.half = [cords.rest, cords.rest]; falseCords.half = [falseCords.rest, falseCords.rest]; U.fall = 0;
    made.set(sdf, LANDMARKS.map((m) => { const l = lay(sdf, m); return { ...l, sags: U.sag(U.height(l.laid)) }; }));
    [cords.half, falseCords.half, U.fall] = now;
  }
  const marks = made.get(sdf);
  for (const m of marks) {
    const out = m.cord ? m.cord * (cords.half[m.cord > 0 ? 0 : 1] - cords.rest) * cords.shape(m.p) : 0, back = U.fall * m.sags;
    for (let k = 0; k < 3; k++) m.centre[k] = m.laid[k] + out * U.L[k] + back * U.Pv[k];
  }
  return marks;
}
