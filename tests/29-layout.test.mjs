// The window's layout: the scope's picture stays the largest thing in it, and nothing stands on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, isTall, loadPanel, savePanel, keysOpen, RING } from '../src/ui/layout.js';
import { MAP_SIZES } from '../src/input/settings.js';

// canvas sizes (the window without the bottom bar): laptops at 125% and 150%, desktops, square, tall, phones
const SIZES = [[1280, 615], [1536, 775], [1440, 700], [1920, 940], [2560, 1300], [3440, 1300], [1100, 850], [1000, 900], [900, 1160], [1080, 1750], [700, 460], [844, 350], [390, 800]];
const panelOf = (W, H, tall) => (tall ? Math.min(H * 0.44, 150) : W < 1000 ? 236 : W < 1440 ? 264 : 300);

const clear = (c, b) => { // px between the ring round the picture and a box (x, y from the top)
  const x = Math.max(b.x, Math.min(c.cx, b.x + b.w)), y = Math.max(b.y, Math.min(c.cy, b.y + b.h));
  return Math.hypot(x - c.cx, y - c.cy) - (c.r + RING);
};

test('nothing covers the picture at any window size, with any aids on', () => {
  for (const [W, H] of SIZES) for (const map of [0, ...Object.values(MAP_SIZES).map((m) => m[1])]) for (const learn of [false, true]) {
    const tall = isTall(W, H), panel = panelOf(W, H, tall), at = arrange({ W, H, tall, panel, map, learn }), c = at.circle;
    const what = `${W}x${H} map ${map} learn ${learn}`;
    const right = tall ? W : W - panel, foot = tall ? H - panel : H;
    assert.ok(c.cx - c.r >= 0 && c.cx + c.r <= right && c.cy - c.r >= 0 && c.cy + c.r <= foot, `picture outside its area: ${what}`);
    if (c.r <= 60) continue; // a window this small has no room for the aids: the picture keeps its least size
    if (at.ov) {
      const o = { ...at.ov, y: H - at.ov.y - at.ov.h };
      assert.ok(clear(c, o) > -1, `outside view on the picture: ${what} ${clear(c, o)}`);
      assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.w <= right && o.y + o.h <= foot, `outside view cut off: ${what}`);
    }
    if (at.learn) {
      assert.ok(clear(c, at.learn) > -1, `learning points on the picture: ${what} ${clear(c, at.learn)}`);
      assert.ok(at.learn.w >= 100 && at.learn.h >= 80, `no room to read: ${what} ${JSON.stringify(at.learn)}`);
      if (at.ov) assert.ok(at.learn.x >= at.ov.x + at.ov.w || at.learn.y + at.learn.h <= H - at.ov.y - at.ov.h, `the two overlap: ${what}`);
    }
  }
});

test('on a laptop the aids do not cost the picture any of its size', () => {
  for (const [W, H] of [[1280, 615], [1536, 775], [1440, 700], [1920, 940]]) {
    const o = { W, H, tall: false, panel: panelOf(W, H, false) };
    const bare = arrange(o).circle.r, full = arrange({ ...o, map: 1, learn: true }).circle.r;
    assert.equal(full, bare, `${W}x${H}`);
    assert.ok(bare > 0.45 * H, `the picture fills the height: ${W}x${H}`);
  }
});

test('folds and the legend are kept as the trainee left them', () => {
  const kept = {}, store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  assert.deepEqual(loadPanel(store), { folds: {}, keys: undefined });
  savePanel({ folds: { data: true, aids: false }, keys: true }, store);
  assert.deepEqual(loadPanel(store), { folds: { data: true, aids: false }, keys: true });
  kept['bronchsim.panel'] = '{broken'; assert.deepEqual(loadPanel(store), { folds: {}, keys: undefined });
  assert.equal(keysOpen({}, 1280, 656), false); assert.equal(keysOpen({}, 2560, 1300), true); assert.equal(keysOpen({ keys: true }, 1280, 656), true);
});
