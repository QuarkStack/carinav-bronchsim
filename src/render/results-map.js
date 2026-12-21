// Results map (M3): a flat drawing of the whole tree with the run's tip trace over it, shown in the summary when a
// run finishes. Same projection as the outside view (anterior view at angle 0: the patient's right on the viewer's
// left, superior up; the turn buttons step 30 degrees about the long axis), drawn on a 2D canvas so it needs no
// second WebGL context. Each segment's airways take the colour of what the trainee did there: entered, only seen,
// or missed. The trace runs from blue (start) to yellow (finish), so the order of the run can be read off it.
//
// orientLabels() is shared with the live outside view, which shows the same R/L/A/P letters at its edges.

const DIRS = [['L', [1, 0]], ['P', [0, 1]], ['R', [-1, 0]], ['A', [0, -1]]]; // LPS frame: +x left, +y posterior
const NAMES = { L: 'the left', P: 'behind', R: 'the right', A: 'the front' };

/**
 * Patient directions for a view turned by angle (rad) about the long axis: the letter nearest each side edge of
 * the picture, and the side the viewer looks from. Screen right is (cos a, sin a, 0); the camera sits on the
 * (sin a, -cos a, 0) side. At angle 0 this is the anterior view: R on the left edge, L on the right.
 */
export function orientLabels(angle) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const nearest = (x, y) => {
    let best = null, bd = -2;
    for (const [k, [dx, dy]] of DIRS) { const d = x * dx + y * dy; if (d > bd) { bd = d; best = k; } }
    return best;
  };
  const right = nearest(ca, sa), left = nearest(-ca, -sa), from = nearest(sa, -ca);
  return { left, right, from, fromName: NAMES[from] };
}

export const STATUS_COLOURS = {
  entered: '#3fbf7f', seen: '#d9a441', missed: '#c95a5a', absent: '#5a6470', airway: '#c9a3a1',
};

/** Status of each slot from a summary: entered, seen (seen but never entered) or missed; absent if not in this airway. */
export function slotStatus(summary, slots) {
  const out = {};
  const entered = new Set(summary.entered || []), absent = new Set(summary.missing || []);
  const seen = new Set(summary.seenSlots || []);
  for (const s of slots) out[s] = absent.has(s) ? 'absent' : entered.has(s) ? 'entered' : seen.has(s) ? 'seen' : 'missed';
  return out;
}

export class ResultsMap {
  /** canvas: the 2D canvas to draw on (CSS size set by the stylesheet). */
  constructor(canvas) {
    this.canvas = canvas;
    this.angle = 0;
    this.airway = null; this.path = []; this.status = {};
  }

  /** airway: built airway (tree.js); path: flat x y z list (drill.path); status: slotStatus(). */
  set(airway, path, status) {
    this.airway = airway; this.path = path || []; this.status = status || {};
    this.draw();
  }

  turn(deg) { this.angle += (deg * Math.PI) / 180; this.draw(); }

  draw() {
    const cv = this.canvas, a = this.airway;
    if (!cv || !a) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const W = cv.clientWidth || 420, H = cv.clientHeight || 460;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);
    const ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    // screen x along (cos a, sin a, 0), screen up along +z, depth toward the viewer along (sin a, -cos a, 0)
    const sx = (p) => p[0] * ca + p[1] * sa, sz = (p) => p[2], dep = (p) => p[0] * sa - p[1] * ca;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const b of a.branches) for (const p of [b.start, b.end]) {
      const x = sx(p), z = sz(p);
      x0 = Math.min(x0, x - b.r0); x1 = Math.max(x1, x + b.r0); z0 = Math.min(z0, z - b.r0); z1 = Math.max(z1, z + b.r0);
    }
    const pad = 26;
    const k = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (z1 - z0));
    const cx = W / 2 - k * (x0 + x1) / 2, cy = H / 2 + k * (z0 + z1) / 2;
    const P = (p) => [cx + k * sx(p), cy - k * sz(p)];
    // airways, farthest first, each coloured by the slot it belongs to
    const order = a.branches.slice().sort((p, q) => dep(mid(p)) - dep(mid(q)));
    ctx.lineCap = 'round';
    for (const b of order) {
      const st = b.slot ? this.status[b.slot] : null;
      ctx.strokeStyle = st ? STATUS_COLOURS[st] : STATUS_COLOURS.airway;
      ctx.globalAlpha = st ? 0.9 : 0.55;
      ctx.lineWidth = Math.max(1.2, k * (b.r0 + b.r1));
      const [ax, ay] = P(b.start), [bx, by] = P(b.end);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // the tip's trace, blue to yellow
    const n = Math.floor(this.path.length / 3);
    if (n > 1) {
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      for (let i = 1; i < n; i++) {
        const f = (i - 1) / Math.max(1, n - 2);
        ctx.strokeStyle = `hsl(${(200 - 150 * f).toFixed(0)}, 95%, ${(58 + 8 * f).toFixed(0)}%)`;
        const p0 = P(this.path.slice(i * 3 - 3, i * 3)), p1 = P(this.path.slice(i * 3, i * 3 + 3));
        ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
      }
      const end = P(this.path.slice(n * 3 - 3, n * 3));
      ctx.fillStyle = '#ffe14d';
      ctx.beginPath(); ctx.arc(end[0], end[1], 3.5, 0, 2 * Math.PI); ctx.fill();
    }
    // segment codes at each segment bronchus' far end: centred there, else beside, above or below it, else left out
    const placed = [];
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    const tops = [];
    for (const [slot, mouths] of Object.entries(a.slotTops || {})) for (const o of mouths) if (a.byId[o.branch]) tops.push([slot, a.byId[o.branch]]);
    for (const [slot, b] of tops) {
      const [x, y] = P(b.end);
      const name = b.id === slot || b.id.startsWith(slot) ? slot : b.id;
      const w = ctx.measureText(name).width + 6, h = 13;
      let box = null;
      for (const [dx, dy] of [[0, 0], [w / 2 + 6, 0], [-w / 2 - 6, 0], [0, -h - 3], [0, h + 3]]) {
        const c = { x: x + dx - w / 2, y: y + dy - h / 2, w, h };
        if (c.x < 2 || c.x + w > W - 2 || c.y < 2 || c.y + h > H - 2) continue;
        if (!placed.some((q) => c.x < q.x + q.w && c.x + c.w > q.x && c.y < q.y + q.h && c.y + c.h > q.y)) { box = c; break; }
      }
      if (!box) continue;
      placed.push(box);
      ctx.fillStyle = 'rgba(8,12,16,0.78)';
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.fillStyle = STATUS_COLOURS[this.status[slot]] || '#e6edf3';
      ctx.fillText(name, box.x + w / 2, box.y + h / 2 + 0.5);
    }
    drawOrientation(ctx, { x: 0, y: 0, w: W, h: H }, this.angle);
  }
}

/** R/L/A/P letters at the side edges of a picture and the viewing side under it. rect in CSS px, top-left origin. */
export function drawOrientation(ctx, rect, angle, opts = {}) {
  const o = orientLabels(angle);
  const size = opts.size || 14;
  ctx.save();
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = opts.colour || 'rgba(230,237,243,0.85)';
  const y = rect.y + rect.h / 2;
  ctx.textAlign = 'left'; ctx.fillText(o.left, rect.x + 6, y);
  ctx.textAlign = 'right'; ctx.fillText(o.right, rect.x + rect.w - 6, y);
  if (opts.caption !== false) {
    ctx.font = `500 ${Math.round(size * 0.78)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(150,163,178,0.9)';
    ctx.fillText(`seen from ${o.fromName}`, rect.x + rect.w / 2, rect.y + rect.h - 9);
  }
  ctx.restore();
}

function mid(b) { return [(b.start[0] + b.end[0]) / 2, (b.start[1] + b.end[1]) / 2, (b.start[2] + b.end[2]) / 2]; }
