// The lung behind a lavage case (27/12/2026): what lies in the airways before the scope goes in, and what saline washes out of
// the alveoli once it gets there. Clear lung gives back clear saline with a little mucus at first. Alveoli full of blood colour
// every aliquot, each more than the one before, as more of what comes back is from beyond the airways. Alveoli full of pus or
// exudate make it cloudy, less with each. How much of each kind is an estimate set by eye, to look like the pots of such a case.
//
// lung: { airways: { mucus, blood } the shares in the pools of the wide airways, ml: how much lies there, sticksMl: and in thick patches,
//         washes: [{ kind: 1 mucus or 2 blood, from, to, overMl, power, slots: the segments it is in, or null for all }] }
// A share goes from `from` to `to` as mL of saline run into the small airways of a segment, two thirds of the way in overMl;
// a power over 1 makes it start slowly.

import { clamp } from '../math.js';

const NK = 3;            // kinds of fluid (fluid.js)
const MIXES_S = 3;       // s in which the saline down there takes up what it washes
const WIDE = { TR: 0.42, RMB: 0.14, LMB: 0.2, BI: 0.12, LLL: 0.12 }; // where the pools lie, share of them each

const PATCHES = { TR: 0.3, RMB: 0.2, LMB: 0.3, BI: 0.2 }; // and the thick patches

const LUCK = 0;

/** The share of a wash in the fluid of the small airways of a segment that has had ml of saline. */
export const washShare = (w, ml) => w.to + (w.from - w.to) * Math.exp(-((ml / w.overMl) ** (w.power || 1)));

export class Alveoli {
  constructor(fluid, washes) {
    this.fluid = fluid;
    const A = fluid.sdf.airway.branches, { cells, stores } = fluid.grid;
    this.slotOf = stores.map((s) => A[cells[s.cell].branch]?.slot || null);
    this.washes = washes.map((w) => ({ ...w, in: stores.map((s, i) => !w.slots || w.slots.includes(this.slotOf[i])) }));
    this.took0 = Float64Array.from(fluid.took); // what the secretions of the start took up does not count
    this.gaveMl = [0, 0, 0];                    // mL of each kind washed out so far
  }

  step(dt) {
    const F = this.fluid, { stores } = F.grid, k = Math.min(1, dt / MIXES_S);
    for (let s = 0; s < stores.length; s++) {
      const st = F.stores[s];
      if (st.mix[0] < 1) continue; // no saline there
      const seg = stores[s].seg, ml = (F.took[seg] - this.took0[seg]) / 1000;
      if (ml < 0.05) continue;
      for (const w of this.washes) {
        if (!w.in[s]) continue;
        const want = washShare(w, ml), have = st.mix[w.kind] / st.v;
        if (have >= want) continue;
        const x = k * (want * st.v - st.mix[w.kind]) / (1 - want);
        st.mix[w.kind] += x; st.v += x; this.gaveMl[w.kind] += x / 1000;
        if (w.kind === 2) F.bloody = true;
      }
    }
  }
}

/** Pools in the wide airways as they lie before the scope goes in, and the alveoli beyond. rand: the run's own generator, 0..1. */
export function fillsLung(fluid, lung, rand) {
  // how much comes back differs from one patient to the next (fluid.js): here never under the average, so that technique decides
  for (const st of fluid.stores) st.off += Math.max(0, LUCK - fluid.luck);
  const { first, count } = fluid.grid, A = fluid.sdf.airway.branches, { mucus = 0, blood = 0 } = lung.airways;
  for (const [id, part] of Object.entries(WIDE)) {
    const i = A.findIndex((b) => b.id === id);
    if (i < 0) continue;
    const j = first[i] + clamp(Math.floor((0.3 + 0.6 * rand()) * count[i]), 0, count[i] - 1), ml = lung.ml * part * (0.7 + 0.6 * rand());
    fluid.add(j, ml * mucus, 1); fluid.add(j, ml * blood, 2); fluid.add(j, ml * (1 - mucus - blood), 0);
  }
  // and what sticks: patches on the lowest wall, there to be left alone
  for (const [id, part] of Object.entries(PATCHES)) {
    const i = A.findIndex((b) => b.id === id);
    if (i < 0 || !lung.sticksMl) continue;
    const j = first[i] + Math.floor((0.3 + 0.6 * rand()) * count[i]);
    for (const q of [j - 1, j, j + 1]) if (q >= first[i] && q < first[i] + count[i]) fluid.stick(q, lung.sticksMl * part * (q === j ? 0.5 : 0.25), 1);
  }
  fluid.shut = true;
  for (let k = 0; k < 900; k++) fluid.step(1 / 60);
  fluid.shut = false; fluid.brim();
  fluid.stir.fill(0); fluid.speed.fill(0); fluid.aged.fill(0);
  return new Alveoli(fluid, lung.washes);
}
