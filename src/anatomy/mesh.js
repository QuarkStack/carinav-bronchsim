// Airway surface mesh from the distance field: sparse surface nets on a 0.5 mm grid.
// Only 4 mm blocks near the wall are sampled. Every cell that straddles the wall gets one vertex (the mean of its
// edge crossings); every grid edge that crosses the wall gets a quad joining the four cells around it. A cell
// outside the sampled blocks is filled in on demand, so the mesh is closed. Faces point into the lumen, because
// the camera is always inside. Pure function: runs in Node tests and in the mesh worker.
//
// Carinas (22/12/2026): the mean of the edge crossings would cut the thin edge between two daughters into steps, so
// a cell that holds one puts its vertex on the edge itself (where the tangent planes of the crossings meet, as in
// dual contouring) and the quads there split along the edge.
//
// Surface pattern: each vertex carries its place along and around one branch (rings and folds are drawn from it in
// the material). With opts.split, a triangle that spans two branches gets its own copies of the vertices, all placed
// on one branch, because a pattern stretched between two branches' coordinates came out as jagged black lines.
// The copies share position and normal, so the surface looks the same; without split the mesh stays closed.
//
// Each vertex also carries the slices of the airways it lies in (slices.js), so that the material can draw the fluid
// lying there: its place along its own branch and along the next two, and how much of each it shows, equal shares on
// the boundary, so that a stream runs on over it without a break. In the mouth, the throat and the larynx, which are no
// branches, it carries the slices of those.

import { clamp, smoothstep } from '../math.js';
import { slicesAlong } from './slices.js';
import { foldMesh, leanToFolds, FOLD_TISSUE } from './folds.js';
import { wallMoves } from './squeeze.js';
import { FALLS, MOUTH_FRONT } from './upper.js';

const BLOCK = 8; // cells per block side
// how strongly the cartilage shows through: rings in the trachea, plates that fade out toward the segments
const RINGS = { trachea: 1, main: 0.8, intermediate: 0.55, lobar: 0.4, trunk: 0.3, accessory: 0.25, segmental: 0.18 };
// and how plain the lengthwise folds of the back wall are: the membrane of the trachea and main bronchi, carried on
// into the intermediate bronchus and fading outward
const FOLDS = { trachea: 1, main: 1, intermediate: 0.9, lobar: 0.7, trunk: 0.6, accessory: 0.5, segmental: 0.5 };

/** opts: cell (mm), split (see above; the vocal cords, which move, then come as surfaces of their own), onStep(share done, 0 to 1). */
export function buildAirwayMesh(sdf, opts = {}) {
  if (!opts.split || !sdf.upper) return meshOf(sdf, opts);
  sdf.upper.bare = true;
  try {
    const m = openFront(meshOf(sdf, opts), sdf.upper);
    leanToFolds(sdf.upper, m);
    return withFolds(withBackWall(m, sdf.upper), foldMesh(sdf.upper), sdf);
  } finally { sdf.upper.bare = false; }
}

/**
 * The mouth is open at the front: without the flat wall that would close it just behind the teeth. (Of the mouth's own wall
 * only: a good many bronchi of the middle lobe, the lingula and the bases lie further forward than the teeth.)
 */
function openFront(m, upper) {
  const { incisors: I, oralDir: D } = upper, P = m.position, end = MOUTH_FRONT + 0.4;
  const shut = (i) => m.aBranch[i] < 0 && (P[3 * i] - I[0]) * D[0] + (P[3 * i + 1] - I[1]) * D[1] + (P[3 * i + 2] - I[2]) * D[2] < end;
  const index = m.index.filter((_, k, all) => { const t = k - (k % 3); return !(shut(all[t]) && shut(all[t + 1]) && shut(all[t + 2])); });
  return { ...m, index };
}

/**
 * The airway's arrays with the back and side walls of the throat after them a second time (aBranch -2). In a relaxed throat
 * the first ones fall back with the tongue and the epiglottis (FALL_GLSL) and these stay, so that whichever is nearer the
 * lens is where the field (upper.js) has the wall.
 */
function withBackWall(m, upper) {
  const g = [0, 0, 0], p = [0, 0, 0], copy = new Map(), from = [], index = [], nv = m.aTis.length;
  const stays = (i) => {
    if (m.aTis[i] < 0.99) return false;
    for (let k = 0; k < 3; k++) p[k] = m.position[3 * i + k];
    const a = upper.height(p);
    return a > FALLS[0] - 1 && a < FALLS[3] + 1 && Math.abs(upper.backWall(p, g)) < 0.35;
  };
  const known = new Int8Array(nv).fill(-1), on = (i) => (known[i] < 0 ? (known[i] = stays(i) ? 1 : 0) : known[i]);
  for (let t = 0; t < m.index.length; t += 3) {
    if (!on(m.index[t]) || !on(m.index[t + 1]) || !on(m.index[t + 2])) continue;
    for (let k = 0; k < 3; k++) { const i = m.index[t + k]; if (!copy.has(i)) { copy.set(i, nv + from.length); from.push(i); } index.push(copy.get(i)); }
  }
  const out = { ...m };
  for (const [k, a] of Object.entries(m)) {
    if (!(a instanceof Float32Array)) continue;
    const n = a.length / nv; out[k] = new Float32Array(a.length + n * from.length); out[k].set(a);
    from.forEach((i, j) => out[k].set(a.subarray(n * i, n * i + n), a.length + n * j));
  }
  out.aBranch.fill(-2, nv);
  out.index = new Uint32Array(m.index.length + index.length); out.index.set(m.index); out.index.set(index, m.index.length);
  return out;
}

/** The airway's arrays with those of the cords (foldMesh) after them, which lie in the slices of the larynx. */
function withFolds(m, f, { airway, upper }) {
  const S = slicesAlong(airway.branches, upper), top = upper.wall.notch_a_mm - 0.01;
  f.aSlice = [];
  for (let i = 0; i < f.n; i++) { const q = S.place(upper.W(Math.min(top, upper.height(f.position.slice(3 * i, 3 * i + 3))), 0)); f.aSlice.push(S.sliceAt(q.i, q.mm), 0, 0, 0); }
  const fill = { aTis: [FOLD_TISSUE], aBranch: [-1], aCarina: [0, 0, 0], aSeam: [0], aPress: [0, 0, 0], aSpent: [0, 0, 0] }, nv = m.position.length / 3, out = { ...m };
  for (const k of ['position', 'normal', 'aAround', 'aWall', 'aSlice']) { out[k] = new Float32Array(m[k].length + f[k].length); out[k].set(m[k]); out[k].set(f[k], m[k].length); }
  for (const [k, v] of Object.entries(fill)) { out[k] = new Float32Array(m[k].length + f.n * v.length); out[k].set(m[k]); for (let i = 0; i < f.n; i++) out[k].set(v, m[k].length + i * v.length); }
  out.index = new Uint32Array(m.index.length + f.index.length);
  out.index.set(m.index); out.index.set(f.index.map((i) => i + nv), m.index.length);
  return out;
}

function meshOf(sdf, opts) {
  const h = opts.cell ?? 0.5;
  // the parts' shares of the build's time, as measured: sampling to 0.45, vertices to 0.7, normals to 0.95
  const step = (n, of, from, to, every) => { if (opts.onStep && n % every === 0) opts.onStep(from + ((to - from) * n) / of); };
  const airway = sdf.airway;
  const bs = BLOCK * h;
  const lo = sdf.bounds.lo, hi = sdf.bounds.hi;
  const t0 = Date.now();

  // 1. candidate blocks: centre within (half-diagonal + 1 cell) of the wall
  const halfDiag = 0.5 * Math.sqrt(3) * bs + h;
  const b0 = lo.map((v) => Math.floor(v / bs) - 1), b1 = hi.map((v) => Math.floor(v / bs) + 1);
  const blocks = [];
  const p = [0, 0, 0];
  for (let bz = b0[2]; bz <= b1[2]; bz++)
    for (let by = b0[1]; by <= b1[1]; by++)
      for (let bx = b0[0]; bx <= b1[0]; bx++) {
        p[0] = (bx + 0.5) * bs; p[1] = (by + 0.5) * bs; p[2] = (bz + 0.5) * bs;
        const v = sdf.phi(p);
        if (Math.abs(v) < halfDiag) blocks.push([bx, by, bz]);
      }

  // 2. sample each block's 9^3 lattice
  const N1 = BLOCK + 1;
  const lattice = new Map();
  const bkey = (bx, by, bz) => (bx + 4096) + (by + 4096) * 8192 + (bz + 4096) * 67108864;
  let done = 0;
  for (const [bx, by, bz] of blocks) {
    step(done++, blocks.length, 0.02, 0.45, 300);
    const f = new Float32Array(N1 * N1 * N1);
    let n = 0;
    for (let k = 0; k < N1; k++)
      for (let j = 0; j < N1; j++)
        for (let i = 0; i < N1; i++) {
          p[0] = (bx * BLOCK + i) * h; p[1] = (by * BLOCK + j) * h; p[2] = (bz * BLOCK + k) * h;
          f[n++] = sdf.phi(p);
        }
    lattice.set(bkey(bx, by, bz), f);
  }

  // field value at a global lattice point, from a sampled block when there is one (inside a block, read its lattice
  // straight from the array: a look-up here for every point took most of the build's time)
  const extra = new Map();
  const pkey = (i, j, k) => (i + 4096) + (j + 4096) * 8192 + (k + 4096) * 67108864;
  function F(i, j, k) {
    const bx = Math.floor(i / BLOCK), by = Math.floor(j / BLOCK), bz = Math.floor(k / BLOCK);
    const f = lattice.get(bkey(bx, by, bz));
    if (f) return f[(i - bx * BLOCK) + (j - by * BLOCK) * N1 + (k - bz * BLOCK) * N1 * N1];
    const key = pkey(i, j, k);
    let v = extra.get(key);
    if (v === undefined) { p[0] = i * h; p[1] = j * h; p[2] = k * h; v = sdf.phi(p); extra.set(key, v); }
    return v;
  }

  // 3. one vertex per straddling cell
  const pos = [];
  const edge = [], web = [], margin = [], next = [], margin2 = [], next2 = [], owner = []; // per vertex, see AirwaySDF.surface (web: across, up, share)
  const surf = {};
  const cells = []; // per vertex: its cell
  const vIndex = new Map(); // vertex of a cell outside the sampled blocks
  const inBlock = new Map(); // and those of a block's own cells: -1 where the wall does not pass
  const corner = new Float64Array(8);
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const AT = CO.map(([i, j, k]) => i + j * N1 + k * N1 * N1); // a cell's corners in a block's lattice
  function cellVertex(ci, cj, ck) {
    const bx = Math.floor(ci / BLOCK), by = Math.floor(cj / BLOCK), bz = Math.floor(ck / BLOCK), own = inBlock.get(bkey(bx, by, bz));
    if (own) return own[(ci - bx * BLOCK) + (cj - by * BLOCK) * BLOCK + (ck - bz * BLOCK) * BLOCK * BLOCK];
    const key = pkey(ci, cj, ck);
    let got = vIndex.get(key);
    if (got === undefined) {
      let neg = 0;
      for (let c = 0; c < 8; c++) { const v = F(ci + CO[c][0], cj + CO[c][1], ck + CO[c][2]); corner[c] = v; if (v < 0) neg++; }
      got = neg === 0 || neg === 8 ? -1 : newVertex(ci, cj, ck);
      vIndex.set(key, got);
    }
    return got;
  }
  // the vertex of a cell the wall passes through, from the field at its corners (corner[])
  function newVertex(ci, cj, ck) {
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (const [a, b] of EDGES) {
      const fa = corner[a], fb = corner[b];
      if ((fa < 0) === (fb < 0)) continue;
      const t = fa / (fa - fb);
      sx += CO[a][0] + (CO[b][0] - CO[a][0]) * t;
      sy += CO[a][1] + (CO[b][1] - CO[a][1]) * t;
      sz += CO[a][2] + (CO[b][2] - CO[a][2]) * t;
      cnt++;
    }
    const idx = pos.length / 3;
    p[0] = (ci + sx / cnt) * h; p[1] = (cj + sy / cnt) * h; p[2] = (ck + sz / cnt) * h;
    sdf.surface(p, surf);
    if (surf.edge < 2 * h && onEdge(ci, cj, ck)) sdf.surface(p, surf);
    pos.push(p[0], p[1], p[2]); cells.push(ci, cj, ck);
    edge.push(surf.edge); web.push(surf.across, surf.up, webShare(surf)); margin.push(surf.margin); next.push(surf.next); margin2.push(surf.margin2); next2.push(surf.next2); owner.push(surf.index);
    return idx;
  }
  // Move p from the mean of this cell's crossings to where their tangent planes meet, if that is inside the cell
  // (least squares, with a light pull to the mean so the vertex does not slide along the edge). Uses corner[], the
  // field at the cell's corners.
  function onEdge(ci, cj, ck) {
    const m0 = p[0], m1 = p[1], m2 = p[2];
    let xx = 0.05, yy = 0.05, zz = 0.05, xy = 0, xz = 0, yz = 0, bx = 0, by = 0, bz = 0;
    for (const [a, b] of EDGES) {
      const fa = corner[a], fb = corner[b];
      if ((fa < 0) === (fb < 0)) continue;
      const t = fa / (fa - fb);
      const q = [0, 1, 2].map((k) => ([ci, cj, ck][k] + CO[a][k] + (CO[b][k] - CO[a][k]) * t) * h);
      const g = sdf.grad(q, 0.02);
      const d = g[0] * (q[0] - m0) + g[1] * (q[1] - m1) + g[2] * (q[2] - m2);
      xx += g[0] * g[0]; yy += g[1] * g[1]; zz += g[2] * g[2]; xy += g[0] * g[1]; xz += g[0] * g[2]; yz += g[1] * g[2];
      bx += g[0] * d; by += g[1] * d; bz += g[2] * d;
    }
    const c0 = yy * zz - yz * yz, c1 = xz * yz - xy * zz, c2 = xy * yz - xz * yy, det = xx * c0 + xy * c1 + xz * c2;
    const x = m0 + (c0 * bx + c1 * by + c2 * bz) / det;
    const y = m1 + (c1 * bx + (xx * zz - xz * xz) * by + (xy * xz - xx * yz) * bz) / det;
    const z = m2 + (c2 * bx + (xy * xz - xx * yz) * by + (xx * yy - xy * xy) * bz) / det;
    const e = 0.05 * h;
    if (!(x > ci * h - e && x < (ci + 1) * h + e && y > cj * h - e && y < (cj + 1) * h + e && z > ck * h - e && z < (ck + 1) * h + e)) return false;
    p[0] = x; p[1] = y; p[2] = z;
    return true;
  }
  done = 0;
  for (const [bx, by, bz] of blocks) {
    step(done++, blocks.length, 0.45, 0.7, 600);
    const f = lattice.get(bkey(bx, by, bz)), own = new Int32Array(BLOCK ** 3).fill(-1);
    for (let k = 0, n = 0; k < BLOCK; k++)
      for (let j = 0; j < BLOCK; j++)
        for (let i = 0; i < BLOCK; i++, n++) {
          const o = i + j * N1 + k * N1 * N1;
          let neg = 0;
          for (let c = 0; c < 8; c++) if ((corner[c] = f[o + AT[c]]) < 0) neg++;
          if (neg > 0 && neg < 8) own[n] = newVertex(bx * BLOCK + i, by * BLOCK + j, bz * BLOCK + k);
        }
    inBlock.set(bkey(bx, by, bz), own);
  }

  // 4. quads across every crossing edge (each edge owned by the cell at its lower corner)
  const idx = [];
  let missing = 0;
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) { missing++; return; }
    // at a carina, split along whichever diagonal lies closer to its edge
    if (edge[b] + edge[d] < edge[a] + edge[c] - 0.02) {
      if (flip) idx.push(b, c, d, b, d, a); else idx.push(b, d, c, b, a, d);
    } else if (flip) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  };
  for (const [bx, by, bz] of blocks) {
    const f = lattice.get(bkey(bx, by, bz));
    for (let k = 0; k < BLOCK; k++)
      for (let j = 0; j < BLOCK; j++)
        for (let i = 0; i < BLOCK; i++) {
          const gi = bx * BLOCK + i, gj = by * BLOCK + j, gk = bz * BLOCK + k, o = i + j * N1 + k * N1 * N1;
          const in0 = f[o] < 0;
          if (in0 !== (f[o + 1] < 0))
            quad(cellVertex(gi, gj - 1, gk - 1), cellVertex(gi, gj, gk - 1), cellVertex(gi, gj, gk), cellVertex(gi, gj - 1, gk), !in0);
          if (in0 !== (f[o + N1] < 0))
            quad(cellVertex(gi - 1, gj, gk - 1), cellVertex(gi - 1, gj, gk), cellVertex(gi, gj, gk), cellVertex(gi, gj, gk - 1), !in0);
          if (in0 !== (f[o + N1 * N1] < 0))
            quad(cellVertex(gi - 1, gj - 1, gk), cellVertex(gi, gj - 1, gk), cellVertex(gi, gj, gk), cellVertex(gi - 1, gj, gk), !in0);
        }
  }

  // 5. normals (into the lumen) and per-vertex anatomy attributes
  const nv = pos.length / 3;
  const position = new Float32Array(pos);
  const normal = new Float32Array(nv * 3);
  // tissue: 0 bronchial tree, 1 mouth/pharynx/larynx mucosa, up to 3 the epiglottis (and 5 the cords, folds.js)
  // (mouth start only)
  const aTis = new Float32Array(nv);
  const upper = sdf.upper || null;
  const slope = (e) => {
    const x = p[0], y = p[1], z = p[2];
    p[0] = x + e; const gx1 = sdf.phi(p); p[0] = x - e; const gx0 = sdf.phi(p); p[0] = x;
    p[1] = y + e; const gy1 = sdf.phi(p); p[1] = y - e; const gy0 = sdf.phi(p); p[1] = y;
    p[2] = z + e; const gz1 = sdf.phi(p); p[2] = z - e; const gz0 = sdf.phi(p); p[2] = z;
    return [gx0 - gx1, gy0 - gy1, gz0 - gz1];
  };
  const setNormal = (v, e) => {
    p[0] = position[v * 3]; p[1] = position[v * 3 + 1]; p[2] = position[v * 3 + 2];
    const g = slope(e), l = Math.hypot(g[0], g[1], g[2]) || 1;
    normal[v * 3] = g[0] / l; normal[v * 3 + 1] = g[1] / l; normal[v * 3 + 2] = g[2] / l;
  };
  for (let v = 0; v < nv; v++) {
    step(v, nv, 0.72, 0.95, 20000);
    // on the edge of a carina the normal is taken over a wider span, so the edge is lit as a rounded cord and not
    // as two walls whose shading flips from one triangle to the next
    setNormal(v, 0.05 + 0.4 * (1 - smoothstep(0.1, 1.0, edge[v])));
    if (upper && upper.inBounds(p)) {
      const pu = upper.phi(p, null), piece = upper.lastPiece, leaf = upper.lastLeaf;
      if (pu < sdf._phiTree(p) + 0.5) {
        // under the cricoid the larynx tube and the trachea share a wall: fade into the trachea's look there
        const w = piece === 'larynx' ? upper.styleWeight(p) : 1;
        aTis[v] = w < 1 ? w : 1 + 2 * leaf;
        if (w >= 1) owner[v] = -1;
      } else if (owner[v] === 0) aTis[v] = Math.min(0.98, upper.styleWeight(p)); // the trachea's own wall, where it lies further out than the larynx, looks the same at the same height
    }
  }
  // the upper airway's own sharp edges (epiglottis, folds), found where neighbouring normals part: the same
  // treatment, or they too are drawn as steps
  if (upper) {
    const sharp = new Set();
    for (let t = 0; t < idx.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = idx[t + k], b = idx[t + (k + 1) % 3];
        if (owner[a] >= 0 || owner[b] >= 0) continue;
        if (normal[a * 3] * normal[b * 3] + normal[a * 3 + 1] * normal[b * 3 + 1] + normal[a * 3 + 2] * normal[b * 3 + 2] < 0.8) { sharp.add(a); sharp.add(b); }
      }
    for (const v of sharp) {
      const ci = cells[v * 3], cj = cells[v * 3 + 1], ck = cells[v * 3 + 2];
      for (let c = 0; c < 8; c++) corner[c] = F(ci + CO[c][0], cj + CO[c][1], ck + CO[c][2]);
      p[0] = position[v * 3]; p[1] = position[v * 3 + 1]; p[2] = position[v * 3 + 2];
      if (onEdge(ci, cj, ck)) { position[v * 3] = p[0]; position[v * 3 + 1] = p[1]; position[v * 3 + 2] = p[2]; setNormal(v, 0.35); }
    }
  }

  // 6. how the wall moves in a cough (squeeze.js), and the place on the branch, for the surface pattern. src: the vertex each drawn vertex copies; own: its branch
  const moves = wallMoves(sdf, { position, normal, index: idx, owner, next, margin, next2, margin2 });
  const src = Array.from({ length: nv }, (_, v) => v), own = owner.slice();
  if (opts.split) {
    const copies = new Map();
    for (let t = 0; t < idx.length; t += 3) {
      const a = own[idx[t]], b = own[idx[t + 1]], c = own[idx[t + 2]];
      if ((a === b && b === c) || a < 0 || b < 0 || c < 0) continue;
      const one = b === c ? b : a; // the branch two of them share, or the first one's
      for (let k = 0; k < 3; k++) {
        const v = idx[t + k];
        if (own[v] === one) continue;
        const key = v * 4096 + one;
        let q = copies.get(key);
        if (q === undefined) { q = src.length; src.push(src[v]); own.push(one); copies.set(key, q); }
        idx[t + k] = q;
      }
    }
  }
  const nd = src.length;
  const out = {
    position: new Float32Array(nd * 3), normal: new Float32Array(nd * 3), aTis: new Float32Array(nd), aBranch: new Float32Array(nd),
    aAround: new Float32Array(nd * 4), // along the branch (mm from the top of the trachea), direction from its axis (posterior, side), its radius
    aWall: new Float32Array(nd * 4),   // cartilage 0..1, folds 0..1, 1 where there is a posterior membrane, mm to the next branch
    aCarina: new Float32Array(nd * 3), // place on the nearest carina's web, across and up (AirwaySDF.surface), and its share 0..1
    aSlice: new Float32Array(nd * 4),  // slice on its own branch and on the next two (3.5: between the middles of 3 and 4; -1: none), and the shares of
                                       // those two in one number: thousandths of the first before the point, the second after it
    aSeam: new Float32Array(nd),       // 0 well inside its branch, 1 on the boundary with the next, or past it
    aPress: new Float32Array(nd * 3), aSpent: new Float32Array(nd * 3), // how it moves in a cough, and the more so with the lungs emptied (mm)
  };
  const { runs, place, sliceAt } = slicesAlong(airway.branches, upper), larynx = airway.branches.length + 2, inLarynx = runs.length ? runs[2].length : 0;
  const meets = (mm) => 1 - smoothstep(0, 2.5, mm), coded = (a, b) => Math.floor((1000 * a) / (1 + a + b)) + Math.min(0.999, b / (1 + a + b));
  // arc length from the top of the trachea to the start of each branch
  const arc0 = new Map();
  for (const b of airway.branches) arc0.set(b.id, b.parent ? arc0.get(b.parent) + airway.byId[b.parent].length : 0);
  const at = { arc: 0, c: 1, s: 0 };
  for (let q = 0; q < nd; q++) {
    const v = src[q], i = own[q];
    for (let k = 0; k < 3; k++) { out.position[q * 3 + k] = p[k] = position[v * 3 + k]; out.normal[q * 3 + k] = normal[v * 3 + k]; out.aPress[q * 3 + k] = moves[v * 6 + k]; out.aSpent[q * 3 + k] = moves[v * 6 + 3 + k]; }
    out.aTis[q] = aTis[v]; out.aBranch[q] = i;
    for (let k = 0; k < 3; k++) out.aCarina[q * 3 + k] = web[v * 3 + k];
    const up = place(p); // in the mouth, the throat or the larynx, which runs on into the trachea (slice 0)
    if (up) out.aSlice.set([sliceAt(up.i, up.mm), 0, 0, up.i === larynx ? coded(meets(inLarynx - up.mm), 0) : 0], q * 4);
    if (i < 0) {
      out.aWall.set([0, 0, 0, 9], q * 4);
      if (!up) { out.aAround.set([0, 1, 0, 8], q * 4); out.aSlice[q * 4] = -1; }
      else if (up.i === larynx) { sdf.around(0, p, at); out.aAround.set([at.arc, at.c, at.s, airway.branches[0].r0], q * 4); }
      else { // how far to the back of its middle line it lies, and how far to the side
        const m = runs[up.i - airway.branches.length].at(Math.max(0, up.mm)).pos, back = upper.back(p.map((c, k) => c - m[k])), side = upper.local(p)[2], l = Math.hypot(back, side) || 1;
        out.aAround.set([up.mm, back / l, side / l, l], q * 4);
      }
      continue;
    }
    const b = airway.branches[i];
    sdf.around(i, p, at);
    out.aAround.set([arc0.get(b.id) + at.arc, at.c, at.s, b.r0], q * 4);
    out.aWall.set([RINGS[b.level] || 0, FOLDS[b.level] || 0.4, sdf.flat[i], margin[v]], q * 4);
    const o = owner[v], arc = sdf.around(o, p, at).arc, S = [sliceAt(o, arc), 0, 0], share = [0, 0];
    [[next[v], margin[v]], [next2[v], margin2[v]]].forEach(([j, mm], k) => {
      if (j < 0) return;
      share[k] = 1 - smoothstep(0, clamp(0.6 * Math.min(airway.branches[o].r0, airway.branches[j].r0), 0.8, 2.5), mm);
      if (share[k] > 0) S[k + 1] = sliceAt(j, sdf.around(j, p, at).arc);
    });
    out.aSeam[q] = o === i ? share[0] : 1;
    if (up) continue;
    if (runs.length && o === 0 && arc < 2.5) { S[1] = sliceAt(larynx, inLarynx); share[0] = meets(arc); }
    out.aSlice.set([...S, coded(...share)], q * 4);
  }
  out.index = nd > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  out.stats = { blocks: blocks.length, vertices: nv, copies: nd - nv, triangles: idx.length / 3, missingQuads: missing, ms: Date.now() - t0, cell: h };
  return out;
}

/**
 * How much a point shows the look of the nearest carina's web: 1 on it, fading out beyond its reach, and also where
 * the next carina is as near, since the place on the web jumps from one to the other there (not where the two webs
 * themselves meet, as at a trifurcation).
 */
function webShare(s) {
  const alone = smoothstep(0, 0.8, s.web2 - s.web), on = 1 - smoothstep(0.3, 0.9, s.web);
  return (1 - smoothstep(1.4, 2.6, s.web)) * Math.max(alone, on);
}

/** The mesh's typed arrays (for handing them over from the worker). */
export const meshArrays = (m) => [m.position, m.normal, m.index, m.aBranch, m.aTis, m.aAround, m.aWall, m.aCarina, m.aSlice, m.aSeam, m.aPress, m.aSpent];

/** Edge topology check: boundary edges (used once) and non-manifold edges (used more than twice). */
export function meshTopology(index) {
  const count = new Map();
  const add = (a, b) => {
    const k = a < b ? a * 4294967296 + b : b * 4294967296 + a;
    count.set(k, (count.get(k) || 0) + 1);
  };
  for (let t = 0; t < index.length; t += 3) { add(index[t], index[t + 1]); add(index[t + 1], index[t + 2]); add(index[t + 2], index[t]); }
  let boundary = 0, nonManifold = 0;
  for (const c of count.values()) { if (c === 1) boundary++; else if (c > 2) nonManifold++; }
  return { edges: count.size, boundary, nonManifold };
}
