// How much of its area each airway loses as its walls are drawn in (src/anatomy/squeeze.js), for tests 43 and 45.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** For a drawn wall m (buildAirwayMesh, split): lost(b, press, spent) = the share (%) of its area branch b has lost halfway along it. press: how hard the airways are pressed; spent: how empty the lungs are. */
export function narrowing(airway, m) {
  const P = m.position, on = new Map(airway.branches.map((b, i) => [i, []]));
  for (let i = 0; i < P.length / 3; i++) if (m.aBranch[i] >= 0) on.get(m.aBranch[i]).push(i);
  return (b, press, spent) => {
    const u = b.dir, e = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], k = dot(e, u), l = Math.sqrt(1 - k * k);
    const x = e.map((c, i) => (c - k * u[i]) / l), y = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]];
    const slab = on.get(airway.branches.indexOf(b)).filter((i) => Math.abs(dot([0, 1, 2].map((k) => P[3 * i + k] - b.start[k]), u) - 0.5 * b.length) < Math.max(0.6, 0.1 * b.length));
    const area = (press, spent) => { // of the outline through the middles of 48 sectors
      const sum = Array.from({ length: 48 }, () => [0, 0, 0]);
      for (const i of slab) {
        const was = [0, 1, 2].map((k) => P[3 * i + k] - b.start[k]), now = was.map((c, k) => c + press * m.aPress[3 * i + k] + spent * m.aSpent[3 * i + k]);
        const s = sum[Math.min(47, Math.floor((48 * (Math.atan2(dot(was, y), dot(was, x)) + Math.PI)) / (2 * Math.PI)))];
        s[0] += dot(now, x); s[1] += dot(now, y); s[2]++;
      }
      const q = sum.filter((s) => s[2]).map((s) => [s[0] / s[2], s[1] / s[2]]);
      return 0.5 * Math.abs(q.reduce((a, [x0, y0], n) => a + x0 * q[(n + 1) % q.length][1] - q[(n + 1) % q.length][0] * y0, 0));
    };
    return 100 * (1 - area(press, spent) / area(0, 0));
  };
}
