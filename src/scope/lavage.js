// Bronchoalveolar lavage (27/12/2026): the suction trap. Saline goes in as an aliquot of 20, 30 or 60 mL, and from the first
// of these on, whatever suction brings up is collected in a specimen pot until the trainee seals it and takes the next. Up to
// LAVAGE.pots of them are kept, each with what it holds, so that they can be compared side by side as at the bedside.
//
// Whatever was drawn up before that first aliquot came through the same channel. It is kept apart, by the airway it was drawn
// from, as the measure of how far the sample is contaminated with secretions that are not from the lung beyond the wedge.
// lens-care.js moves the fluid; this only keeps account of it, and says how the small airways take the suction.

import { smoothstep } from '../math.js';

/** The numbers behind it, and where each comes from (guideline: published; estimate: set by eye). */
export const LAVAGE = {
  aliquots: { value: [20, 30, 60], basis: 'guideline', note: 'mL. Guidelines give 20 to 60 mL at a time (American Thoracic Society 2012, British Thoracic Society 2013)' },
  fullMmHg: { value: 150, basis: 'estimate', note: 'wall suction with the button right down (lens-care.js works its flows out for this)' },
  lowMmHg: { value: 80, basis: 'guideline', note: 'the most, with the wall suction turned down for a lavage' },
  aimMmHg: { value: [50, 80], basis: 'technique', note: 'the usual range for a lavage' },
  hardMmHg: { value: [100, 130], basis: 'guideline', note: 'under 100 mmHg, or the airways shut (American Thoracic Society 2012). How fast it gets worse above that is an estimate' },
  shutsS: { value: 0.6, basis: 'estimate', note: 'they shut over about this long, and open again in half of it' },
  leaks: { value: 0.06, basis: 'estimate', note: 'the share of the flow that still comes through shut airways' },
  pots: { value: 5, basis: 'technique', note: 'aliquots kept apart' },
  foams: { value: [8, 35], basis: 'estimate', note: 'mL returned from the wedge: from the first to the second of these, more and more of it comes from the alveoli and froths with their surfactant' },
};
const v = (k) => LAVAGE[k].value;
const NONE = () => ({ ml: 0, mucusMl: 0, bloodMl: 0 });
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;

/** What the suction control asks for, 0..1, as a pressure below that of the room. */
export const mmHgOf = (q) => q * v('fullMmHg');

/** A pot with nothing in it. gave: mL of saline given while it was the open one; saline, mucus, blood: mL in it, as fluid; stray: mL drawn up without a wedge. */
const newPot = () => ({ gave: 0, ml: 0, saline: 0, mucus: 0, blood: 0, foam: 0, stray: 0, sealed: false });

export class Trap {
  constructor() {
    this.on = false;         // from the first aliquot
    this.pots = [];          // the last one is open unless it is sealed
    this.before = NONE();    // drawn up before the first aliquot, and from which airways ({ branch id: the same })
    this.from = {};
    this.early = { aliquots: 0, flushes: 0, lignocaine: 0 }; // mL instilled before the first aliquot,
    this.since = { aliquots: 0, flushes: 0, lignocaine: 0 }; // and from it on (what goes in after the last pot is sealed is in overGave as well)
    this.overGave = 0; this.overMl = 0;                       // with every pot sealed: instilled, and drawn up
    this.wedgedMl = 0;       // returned from beyond a wedge so far
    this.shut = 0;           // 0..1, the small airways pulled shut by suction that is too strong
    this.pull = { s: 0, sum: 0, max: 0, hardS: 0 }; // of the suction on a wedged segment once the trap is on
    this.version = 0;        // goes up when a pot is opened or sealed
  }

  /** The pot that is filling, or null. */
  get open() { const p = this.pots[this.pots.length - 1]; return p && !p.sealed ? p : null; }
  get full() { return this.pots.length >= v('pots') && !this.open; }

  /** Fluid going in, of a kind: 'aliquots', 'flushes' or 'lignocaine'. The first aliquot turns the trap on. */
  gave(ml, kind) {
    if (kind === 'aliquots' && !this.on) { this.on = true; this._next(); }
    (this.on ? this.since : this.early)[kind] += ml;
    if (this.open) this.open.gave += ml; else if (this.on) this.overGave += ml;
  }

  _next() { if (this.pots.length < v('pots')) this.pots.push(newPot()); this.version++; }

  /** Seal the open pot and take the next. Returns whether there was anything in it to keep. */
  seal() {
    const p = this.open;
    if (!p || p.ml < 0.5) return false;
    p.sealed = true;
    this._next();
    return true;
  }

  /**
   * How much of a wedge's pull reaches the fluid beyond it this tick. Only once the trap is on: clearing mucus from a segment
   * with the suction right down stays as it was.
   */
  eases(dt, wedged, q, drawing) {
    const mmHg = mmHgOf(q), [a, b] = v('hardMmHg'), want = this.on && drawing ? smoothstep(0.3, 0.8, wedged) * smoothstep(a, b, mmHg) : 0;
    this.shut += (want - this.shut) * (1 - Math.exp(-dt / (want > this.shut ? v('shutsS') : v('shutsS') / 2)));
    if (want === 0 && this.shut < 0.005) this.shut = 0;
    if (this.on && drawing && wedged > 0.5 && mmHg > 5) {
      const P = this.pull;
      P.s += dt; P.sum += mmHg * dt; P.max = Math.max(P.max, mmHg);
      if (mmHg > a) P.hardS += dt;
    }
    return 1 - (1 - v('leaks')) * this.shut;
  }

  /** What suction has brought up in this tick: mm3 of saline, mucus and blood, from an airway (branch id), with the scope wedged this well (0..1). */
  drew([saline, mucus, blood], branch, wedged) {
    const ml = (saline + mucus + blood) / 1000;
    if (!this.on) {
      for (const t of [this.before, (this.from[branch] ||= NONE())]) { t.ml += ml; t.mucusMl += mucus / 1000; t.bloodMl += blood / 1000; }
      return;
    }
    if (wedged > 0.5) this.wedgedMl += ml;
    const p = this.open;
    if (!p) { this.overMl += ml; return; }
    p.ml += ml; p.saline += saline / 1000; p.mucus += mucus / 1000; p.blood += blood / 1000;
    if (wedged > 0.5) p.foam += ml * smoothstep(v('foams')[0], v('foams')[1], this.wedgedMl); else p.stray += ml;
  }

  /** For the results, or null when there was no lavage. */
  summary() {
    if (!this.on) return null;
    const pots = this.pots.filter((p) => p.ml > 0.05 || p.gave > 0), P = this.pull, all = (k) => pots.reduce((a, p) => a + p[k], 0);
    const sum = (t) => t.aliquots + t.flushes + t.lignocaine, given = (t) => ({ aliquots: r2(t.aliquots), flushes: r2(t.flushes), lignocaine: r2(t.lignocaine) });
    const kept = (t) => ({ ml: r2(t.ml), mucusMl: r3(t.mucusMl), bloodMl: r3(t.bloodMl) });
    return {
      pots: pots.map((p) => ({ gave: r1(p.gave), ml: r1(p.ml), saline: r2(p.saline), mucus: r3(p.mucus), blood: r3(p.blood), foam: r2(p.foam), stray: r2(p.stray), sealed: p.sealed })),
      gaveMl: r1(all('gave')), backMl: r1(all('ml')), strayMl: r1(all('stray')),
      before: { ...kept(this.before), from: Object.fromEntries(Object.entries(this.from).map(([k, t]) => [k, kept(t)])) },
      // every mL of the run, in and out: before the first aliquot, into the pots, and after the last pot was sealed
      run: {
        early: { ...given(this.early), inMl: r2(sum(this.early)), outMl: r2(this.before.ml) },
        pots: { inMl: r2(all('gave')), outMl: r2(all('ml')) }, over: { inMl: r2(this.overGave), outMl: r2(this.overMl) }, since: given(this.since),
        inMl: r2(sum(this.early) + sum(this.since)), outMl: r2(this.before.ml + all('ml') + this.overMl),
      },
      ...(P.s > 0 ? { suction: { meanMmHg: Math.round(P.sum / P.s), maxMmHg: Math.round(P.max), hardS: r1(P.hardS), s: r1(P.s) } } : {}),
    };
  }
}

const LEFT = 0.1; // more than this share of the lavage left behind by what was given before it, and its own return cannot be told

/**
 * The fluid of the whole run (summary().run) as rows of [what, mL instilled, mL suctioned back], which add up to the last one, and
 * what can be said of the return: of the run, and of the lavage by itself. Saline from flushes before the first aliquot that was not
 * sucked out again comes up with the lavage, and nobody could tell the one from the other, so then no figure is given for it.
 */
export function fluidAccount(R) {
  const f = (x) => x.toFixed(1), sum = (t) => [['aliquots', 'aliquots'], ['flushes', 'flushes'], ['lignocaine', 'lignocaine']].filter(([k]) => t[k] >= 0.05).map(([k, n]) => `${n} ${f(t[k])}`).join(', ');
  const some = (t) => t.inMl >= 0.05 || t.outMl >= 0.05, note = (t) => (sum(t) ? ` (${sum(t)})` : '');
  const rows = [
    ...(some(R.early) ? [[`Before the first aliquot${note(R.early)}`, R.early.inMl, R.early.outMl]] : []),
    [`From the first aliquot, in the pots${some(R.over) ? '' : note(R.since)}`, R.pots.inMl, R.pots.outMl],
    ...(some(R.over) ? [['After the last pot was sealed', R.over.inMl, R.over.outMl]] : []),
    ['Whole run', R.inMl, R.outMl],
  ];
  const pct = (out, inn) => (inn > 0 ? Math.round((100 * out) / inn) : 0), left = Math.max(0, R.early.inMl - R.early.outMl), own = pct(R.pots.outMl, R.pots.inMl);
  const clear = left <= LEFT * R.pots.inMl && own <= 100;
  return {
    rows, percent: pct(R.outMl, R.inMl), clear, own, leftMl: left,
    balance: R.outMl > R.inMl ? `${f(R.outMl - R.inMl)} mL more came back than went in: secretions or blood came up with it` : `${f(R.inMl - R.outMl)} mL not suctioned back`,
    lavage: clear ? `${own}%` : left > LEFT * R.pots.inMl ? `Cannot be told: ${f(left)} mL given before it had not been suctioned back, and may have come up with it` : 'Cannot be told: secretions or blood came up with it',
  };
}
