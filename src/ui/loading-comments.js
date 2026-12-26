// The comments on the loading screen: light humour about bronchoscopy and about this simulator, one at a time. Each has to
// be true of the procedure or of the airway, never at a patient's expense, and short enough for one or two lines.

export const COMMENTS = {
  any: [
    'Warming the saline. Nobody enjoys a cold lavage.',
    'Counting the segments. Still eighteen.',
    'Checking that left is still left.',
    'Looking for the right upper lobe. It left early, as usual.',
    'Asking the carina to stay sharp.',
    'Coaxing the middle lobe out of its corner.',
    'Leak testing the scope. No bubbles, no paperwork.',
    'White balancing. The gauze is extremely white.',
    'Labelling the syringes, legibly this time.',
    'Reminding the suction to be gentle.',
    'Numbering the bronchi. LB7 has moved in with LB8.',
    'Setting out the tracheal rings. They never quite meet at the back.',
    'Looking behind for RB6. It is always behind.',
    'Returning the handle to neutral, and the shoulders too.',
    'Rehearsing the line "you may feel like coughing".',
    'Lubricating the scope, but not the handle.',
    'Finding the middle of the lumen. It was here a moment ago.',
    'Adjusting the bed to suit the tallest person in the room.',
    'Doing the time out. Everyone knows their own name.',
    'Clearing the lens. It was fine until someone needed it.',
    'Untangling the cables. One of them is always the oximeter.',
    'Branching. Then branching again. Then branching again.',
    'Asking the monitor to beep reassuringly.',
    'Polishing the airway walls. Please try not to touch them.',
  ],
  // only when the run starts at the mouth
  mouth: [
    'Checking the bite block. It has one job.',
    'Asking the vocal cords to open on the breath in.',
    'Wishing the epiglottis good morning.',
    'Finding the way past the tongue. It has opinions.',
    'Avoiding the oesophagus. Lovely, but not today.',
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
