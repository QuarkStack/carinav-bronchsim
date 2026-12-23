// The loading screen: a spinner and a line saying what is being done, and, once a load has gone on for three seconds,
// a bar that shows how far it is (asked for 23/12/2026).

import { $ } from './dom.js';

const BAR_AFTER_MS = 3000;
let timer = 0;

export const loading = {
  /** Open it with this line. */
  start(text) {
    $('loading').hidden = false;
    this.at(0, text);
    clearTimeout(timer);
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
    $('loading').hidden = true;
    $('loading-bar').hidden = true;
  },
};
