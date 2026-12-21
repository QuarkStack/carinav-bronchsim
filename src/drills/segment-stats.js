// Per-segment target drill results, shared with Bubblesheet on the same origin (quarkstack.github.io).
// Bubblesheet reads this key to add a sim line to its CT segment tiles. Only slot codes, counts, times
// and forces are kept: nothing about the anatomy, the browser or the learner.
//
// localStorage "carinav.segments" = { v: 1, updated: ISO time, slots: { RB2: {
//   tries, reached, bestS, lastS, lastReached, lastAt, lastWrong, lastMaxN } } }

export const SEGMENT_STATS_KEY = 'carinav.segments';

function blank() { return { v: 1, updated: null, slots: {} }; }

export function readSegmentStats(storage = globalThis.localStorage) {
  try {
    const s = JSON.parse((storage && storage.getItem(SEGMENT_STATS_KEY)) || 'null');
    if (s && s.v === 1 && s.slots && typeof s.slots === 'object') return s;
  } catch { /* unreadable: start again */ }
  return blank();
}

/** Adds one finished target drill run to the stats (pure: returns a new object). */
export function addTargetRun(stats, summary, when = new Date().toISOString()) {
  const out = { v: 1, updated: when, slots: { ...(stats && stats.slots) } };
  const T = summary && summary.targets;
  if (!T || !Array.isArray(T.list) || !summary.started) return stats || blank();
  for (const slot of T.list) {
    const hit = (T.reached || []).find((x) => x.slot === slot);
    const prev = out.slots[slot] || { tries: 0, reached: 0, bestS: null };
    const r = { ...prev, tries: prev.tries + 1, lastReached: !!hit, lastAt: when };
    if (hit) {
      r.reached = prev.reached + 1;
      r.lastS = hit.s;
      r.bestS = prev.bestS == null ? hit.s : Math.min(prev.bestS, hit.s);
      r.lastWrong = (hit.wrong || []).length;
      r.lastMaxN = hit.maxN;
    } else { r.lastS = null; r.lastWrong = null; r.lastMaxN = null; }
    out.slots[slot] = r;
  }
  return out;
}

export function saveTargetRun(summary, storage = globalThis.localStorage) {
  const next = addTargetRun(readSegmentStats(storage), summary);
  try { storage.setItem(SEGMENT_STATS_KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
  return next;
}
