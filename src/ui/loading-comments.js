// The comments on the loading screen, one at a time: the steps of getting ready, in the simulator author's own words
// (26/12/2026). Each is short enough for one or two lines.

export const COMMENTS = {
  any: [
    'Warming the lavage saline.',
    'Confirming the 18 bronchopulmonary segments.',
    'Confirming left-right orientation.',
    'Locating the right upper lobe takeoff.',
    'Inspecting the main carina.',
    'Locating the right middle lobe bronchus.',
    'Leak testing the bronchoscope.',
    'White balancing against sterile gauze.',
    'Labelling specimen syringes.',
    'Checking suction settings.',
    'Confirming bronchial numbering (LB7+8 common stem).',
    'Orienting to the tracheal rings and membranous wall.',
    'Locating RB6 posteriorly.',
    'Returning the handle to neutral.',
    'Lubricating the insertion tube.',
    'Centring the scope in the lumen.',
    'Completing the procedural time-out.',
    'Clearing the lens.',
    'Mapping the bronchial tree.',
    'Confirming vital sign monitoring.',
    'Rendering the airway mucosa.',
  ],
  // only when the run starts at the mouth
  mouth: [
    'Checking the bite block.',
    'Timing passage with vocal cord abduction on inspiration.',
    'Identifying the epiglottis.',
    'Advancing midline past the base of the tongue.',
    'Staying anterior to the oesophagus.',
  ],
};

/** Hands out the comments in a random order, each once before any comes again. rand: 0 to 1, as Math.random gives. */
export class CommentDeck {
  constructor(rand = Math.random) { this.rand = rand; this.seen = new Set(); this.last = null; }

  /** The next one. mouth: the run starts at the mouth, so those comments fit too. */
  next(mouth = false) {
    const all = mouth ? [...COMMENTS.any, ...COMMENTS.mouth] : COMMENTS.any;
    let left = all.filter((c) => !this.seen.has(c));
    if (!left.length) { this.seen.clear(); left = all.filter((c) => c !== this.last); }
    this.last = left[Math.floor(this.rand() * left.length)];
    this.seen.add(this.last);
    return this.last;
  }
}
