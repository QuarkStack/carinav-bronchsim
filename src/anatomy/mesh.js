// Airway surface mesh from the distance field: sparse surface nets on a 0.5 mm grid.
// Only 4 mm blocks near the wall are sampled. Every cell that straddles the wall gets one vertex (the mean of its
// edge crossings); every grid edge that crosses the wall gets a quad joining the four cells around it. A cell
// outside the sampled blocks is filled in on demand, so the mesh is closed. Faces point into the lumen, because
// the camera is always inside. Pure function: runs in Node tests and in the mesh worker.

const BLOCK = 8; // cells per block side

export function buildAirwayMesh(sdf, opts = {}) {
  const h = opts.cell ?? 0.5;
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
  for (const [bx, by, bz] of blocks) {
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

  // field value at a global lattice point, from a sampled block when there is one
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
  const vIndex = new Map();
  const corner = new Float64Array(8);
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  function cellVertex(ci, cj, ck) {
    const key = pkey(ci, cj, ck);
    const got = vIndex.get(key);
    if (got !== undefined) return got;
    let neg = 0;
    for (let c = 0; c < 8; c++) { const v = F(ci + CO[c][0], cj + CO[c][1], ck + CO[c][2]); corner[c] = v; if (v < 0) neg++; }
    if (neg === 0 || neg === 8) { vIndex.set(key, -1); return -1; }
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
    pos.push((ci + sx / cnt) * h, (cj + sy / cnt) * h, (ck + sz / cnt) * h);
    vIndex.set(key, idx);
    return idx;
  }
  for (const [bx, by, bz] of blocks)
    for (let k = 0; k < BLOCK; k++)
      for (let j = 0; j < BLOCK; j++)
        for (let i = 0; i < BLOCK; i++) cellVertex(bx * BLOCK + i, by * BLOCK + j, bz * BLOCK + k);

  // 4. quads across every crossing edge (each edge owned by the cell at its lower corner)
  const idx = [];
  let missing = 0;
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) { missing++; return; }
    if (flip) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  };
  for (const [bx, by, bz] of blocks)
    for (let k = 0; k < BLOCK; k++)
      for (let j = 0; j < BLOCK; j++)
        for (let i = 0; i < BLOCK; i++) {
          const gi = bx * BLOCK + i, gj = by * BLOCK + j, gk = bz * BLOCK + k;
          const f0 = F(gi, gj, gk);
          const in0 = f0 < 0;
          // x edge
          const fx = F(gi + 1, gj, gk);
          if (in0 !== (fx < 0))
            quad(cellVertex(gi, gj - 1, gk - 1), cellVertex(gi, gj, gk - 1), cellVertex(gi, gj, gk), cellVertex(gi, gj - 1, gk), !in0);
          const fy = F(gi, gj + 1, gk);
          if (in0 !== (fy < 0))
            quad(cellVertex(gi - 1, gj, gk - 1), cellVertex(gi - 1, gj, gk), cellVertex(gi, gj, gk), cellVertex(gi, gj, gk - 1), !in0);
          const fz = F(gi, gj, gk + 1);
          if (in0 !== (fz < 0))
            quad(cellVertex(gi - 1, gj - 1, gk), cellVertex(gi, gj - 1, gk), cellVertex(gi, gj, gk), cellVertex(gi - 1, gj, gk), !in0);
        }

  // 5. normals (into the lumen) and per-vertex anatomy attributes
  const nv = pos.length / 3;
  const position = new Float32Array(pos);
  const normal = new Float32Array(nv * 3);
  const aBranch = new Float32Array(nv), aAxial = new Float32Array(nv), aPost = new Float32Array(nv), aCart = new Float32Array(nv);
  const aAng = new Float32Array(nv); // angle around the branch axis from its posterior direction (rad)
  // tissue: 0 bronchial tree, 1 mouth/pharynx/larynx mucosa, up to 2 the white of a vocal fold, 3 epiglottis
  // (mouth start only)
  const aTis = new Float32Array(nv);
  const upper = sdf.upper || null;
  // arc length from the top of the trachea to the start of each branch
  const arc0 = new Map();
  for (const b of airway.branches) arc0.set(b.id, b.parent ? arc0.get(b.parent) + airway.byId[b.parent].length : 0);
  const e = 0.05;
  for (let v = 0; v < nv; v++) {
    const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
    p[0] = x + e; p[1] = y; p[2] = z; const gx1 = sdf.phi(p); p[0] = x - e; const gx0 = sdf.phi(p); p[0] = x;
    p[1] = y + e; const gy1 = sdf.phi(p); p[1] = y - e; const gy0 = sdf.phi(p); p[1] = y;
    p[2] = z + e; const gz1 = sdf.phi(p); p[2] = z - e; const gz0 = sdf.phi(p); p[2] = z;
    let nx = -(gx1 - gx0), ny = -(gy1 - gy0), nz = -(gz1 - gz0);
    const l = Math.hypot(nx, ny, nz) || 1;
    normal[v * 3] = nx / l; normal[v * 3 + 1] = ny / l; normal[v * 3 + 2] = nz / l;
    if (upper && upper.inBounds(p)) {
      const pu = upper.phi(p, null), piece = upper.lastPiece;
      if (pu < sdf._phiTree(p) + 0.5) {
        // under the cricoid the larynx tube and the trachea share a wall: fade into the trachea's look there
        const w = piece === 'larynx' ? upper.styleWeight(p) : 1;
        if (w >= 1) {
          aTis[v] = piece === 'vocal fold' ? 1 + upper.cordWhite(p) : piece === 'epiglottis' ? 3 : 1;
          aBranch[v] = -1;
          continue;
        }
        aTis[v] = w;
      }
    }
    const loc = sdf.locate(p);
    if (loc) {
      const b = loc.branch;
      aBranch[v] = loc.index;
      aAxial[v] = arc0.get(b.id) + loc.t * b.length;
      aCart[v] = b.cartilage ? 1 : 0;
      // posterior membrane: radial direction against the branch's posterior direction
      const o = loc.index * 3;
      const ax = sdf.a[o] + sdf.ba[o] * loc.t, ay = sdf.a[o + 1] + sdf.ba[o + 1] * loc.t, az = sdf.a[o + 2] + sdf.ba[o + 2] * loc.t;
      let rx = x - ax, ry = y - ay, rz = z - az;
      const rl = Math.hypot(rx, ry, rz) || 1;
      const cp = (rx * sdf.post[o] + ry * sdf.post[o + 1] + rz * sdf.post[o + 2]) / rl;
      aPost[v] = sdf.flat[loc.index] ? cp : 0;
      // side = axis x posterior
      const bl = Math.sqrt(sdf.baLen2[loc.index]);
      const ux = sdf.ba[o] / bl, uy = sdf.ba[o + 1] / bl, uz = sdf.ba[o + 2] / bl;
      const sx = uy * sdf.post[o + 2] - uz * sdf.post[o + 1], sy = uz * sdf.post[o] - ux * sdf.post[o + 2], sz = ux * sdf.post[o + 1] - uy * sdf.post[o];
      aAng[v] = Math.atan2((rx * sx + ry * sy + rz * sz) / rl, cp);
    }
  }
  const index = nv > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  return {
    position, normal, index, aBranch, aAxial, aPost, aCart, aAng, aTis,
    stats: { blocks: blocks.length, vertices: nv, triangles: idx.length / 3, missingQuads: missing, ms: Date.now() - t0, cell: h },
  };
}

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
