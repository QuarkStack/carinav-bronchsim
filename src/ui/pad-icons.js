// Controller symbols drawn as small SVG icons (feedback 21/12/2026: the text symbols sat off centre in their caps
// and looked uneven at different display scales). Drawn on a 16-unit grid, centred, in currentColor. The sticks,
// D-pad, touchpad, tilt and menu buttons joined the four face buttons for the legend (22/12/2026), in the same line.
const NS = 'http://www.w3.org/2000/svg';
const line = (...d) => d.map((x) => ['path', { d: x }]);
const stick = ['circle', { cx: 8, cy: 8, r: 2.9 }];
const UP = 'M5.7 2.7 L8 0.9 L10.3 2.7', DOWN = 'M5.7 13.3 L8 15.1 L10.3 13.3', LEFT = 'M2.7 5.7 L0.9 8 L2.7 10.3', RIGHT = 'M13.3 5.7 L15.1 8 L13.3 10.3';
const CROSS = 'M6 2.2 H10 V6 H13.8 V10 H10 V13.8 H6 V10 H2.2 V6 H6 Z';
const SHAPES = {
  Cross: line('M4.4 4.4 L11.6 11.6 M11.6 4.4 L4.4 11.6'),
  Circle: [['circle', { cx: 8, cy: 8, r: 4.6 }]],
  Square: [['rect', { x: 3.9, y: 3.9, width: 8.2, height: 8.2, rx: 0.6 }]],
  Triangle: line('M8 3.6 L12.6 11.6 L3.4 11.6 Z'),
  // a stick pushed up and down, or side to side
  StickV: [stick, ...line(UP, DOWN)],
  StickH: [stick, ...line(LEFT, RIGHT)],
  Dpad: line(CROSS),
  // the controller turned like a steering wheel
  Tilt: line('M2.4 11 A5.9 5.9 0 0 1 13.6 11', 'M1.2 7.6 L2.4 11 L5.8 10', 'M14.8 7.6 L13.6 11 L10.2 10'),
  Touchpad: [['rect', { x: 1.4, y: 3.6, width: 13.2, height: 8.8, rx: 2 }], ['circle', { cx: 8, cy: 8, r: 0.7 }]],
  Options: line('M3.6 4.4 H12.4 M3.6 8 H12.4 M3.6 11.6 H12.4'),
  Create: line('M4.4 12 V7 M8 12 V4 M11.6 12 V7'),
};
const BOLD = new Set(['Cross', 'Circle', 'Square', 'Triangle']);

/** An <svg> for a controller button or stick (the names above), or null for any other name. */
export function padIcon(name, doc = document) {
  const shape = SHAPES[name];
  if (!shape) return null;
  const s = doc.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': BOLD.has(name) ? 2.1 : 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  for (const [tag, attrs] of shape) {
    const e = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    s.append(e);
  }
  return s;
}
