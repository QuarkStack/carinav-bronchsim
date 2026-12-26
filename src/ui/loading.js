// The loading screen: a spinner, a comment that changes every few seconds, a line saying what is being done and, once a
// load has gone on for three seconds, a bar that shows how far it is (asked for 23/12/2026). The drawing, the logo and the
// comments came in 0.25.0; index.html and style.css hold the first two.

import { $ } from './dom.js';
import { CommentDeck } from './loading-comments.js';

const BAR_AFTER_MS = 3000, COMMENT_MS = 3200;
const deck = new CommentDeck();
let timer = 0, turn = 0;

function comment(mouth) {
  const p = $('loading-comment');
  p.textContent = deck.next(mouth);
  if (p.animate) p.animate([{ opacity: 0 }, { opacity: 1 }], 300);
}

export const loading = {
  /** Open it with this line. mouth: the run starts at the mouth, so the comments on the way to the cords fit too. */
  start(text, { mouth = false } = {}) {
    this.done();
    $('loading').hidden = false;
    this.at(0, text);
    comment(mouth);
    turn = setInterval(() => comment(mouth), COMMENT_MS);
    timer = setTimeout(() => { $('loading-bar').hidden = false; }, BAR_AFTER_MS);
  },
  /** share: how far the load is, 0 to 1. text: a new line, if it has gone on to something else. */
  at(share, text = null) {
    const bar = $('loading-bar'), pc = Math.round(100 * Math.min(1, share));
    bar.firstElementChild.style.width = `${pc}%`;
    bar.setAttribute('aria-valuenow', String(pc));
    if (text) $('loading-text').textContent = text;
  },
  done() {
    clearTimeout(timer);
    clearInterval(turn);
    $('loading').hidden = true;
    $('loading-bar').hidden = true;
  },
  /** It cannot go on: only this line, with no spinner, bar or comment (body.fatal in style.css). */
  fail(text) {
    this.done();
    $('loading').hidden = false;
    $('loading-text').textContent = text;
    document.body.classList.add('fatal');
  },
};
