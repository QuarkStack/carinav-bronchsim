// Controller button symbols drawn as small SVG icons (feedback 21/12/2026: the text symbols sat off centre in
// their caps and looked uneven at different display scales). Drawn on a 16-unit grid, centred, in currentColor.
const NS = 'http://www.w3.org/2000/svg';
const SHAPES = {
  Cross: [['path', { d: 'M4.4 4.4 L11.6 11.6 M11.6 4.4 L4.4 11.6' }]],
  Circle: [['circle', { cx: 8, cy: 8, r: 4.6 }]],
  Square: [['rect', { x: 3.9, y: 3.9, width: 8.2, height: 8.2, rx: 0.6 }]],
  Triangle: [['path', { d: 'M8 3.6 L12.6 11.6 L3.4 11.6 Z' }]],
};

/** An <svg> for a controller button (Cross, Circle, Square, Triangle), or null for any other name. */
export function padIcon(name, doc = document) {
  const shape = SHAPES[name];
  if (!shape) return null;
  const s = doc.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  for (const [tag, attrs] of shape) {
    const e = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    s.append(e);
  }
  return s;
}
