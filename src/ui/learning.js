// Learning points (practice aid): a few lines on the airway the tip is in, from data/learning-points.json.
// Deep and subsegmental airways climb to the nearest airway with points and add the note on subsegment letters.

const DEEP_LEVELS = new Set(['subsegmental']);

/**
 * The points for an airway id: { id, title, points[] } or null.
 * lp: the parsed learning-points file; byId: the airway's branches by id (each with parent, name, level).
 */
export function learningFor(lp, byId, id) {
  if (!lp || !lp.airways || !id || !byId) return null;
  const here = byId[id];
  let cur = id, deep = false, guard = 0;
  while (cur && !lp.airways[cur] && guard++ < 20) {
    const b = byId[cur];
    if (!b) return null;
    deep = true;
    cur = b.parent;
  }
  const entry = cur && lp.airways[cur];
  if (!entry) return null;
  const name = (b) => (b && b.name) || '';
  const points = [];
  if (deep || (here && DEEP_LEVELS.has(here.level))) {
    points.push(`${name(here) || id}${cur !== id ? `, beyond ${name(byId[cur]) || cur}` : ''}.`);
    if (lp.subsegment) points.push(...lp.subsegment.points);
    points.push(...entry.points.slice(0, 1));
  } else points.push(...entry.points);
  return { id, title: name(here) || id, points };
}
