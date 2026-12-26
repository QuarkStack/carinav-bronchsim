// Test 46, the loading screen: the comments are short, plain and never repeat until all have been shown, those about the
// mouth come only on the way in from the mouth, and the logo is real text in fonts that come with the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SIM } from './helpers.mjs';
import { COMMENTS, CommentDeck } from '../src/ui/loading-comments.js';

const file = (f) => fs.readFileSync(path.join(SIM, f), 'utf8');
const every = [...COMMENTS.any, ...COMMENTS.mouth];

test('the comments fit two lines and are all different', () => {
  assert.equal(new Set(every).size, every.length);
  for (const c of every) {
    assert.ok(c.length <= 70, `too long: ${c}`);
    assert.match(c, /^[A-Z].*\.$/, c);
    assert.doesNotMatch(c, /[\u2013\u2014!]/, c);
  }
});

test('each comment comes once before any comes again, and never twice running', () => {
  let x = 7;
  const deck = new CommentDeck(() => (x = (x * 16807) % 2147483647) / 2147483647);
  const n = COMMENTS.any.length, got = Array.from({ length: 3 * n }, () => deck.next());
  for (let i = 0; i < 3; i++) assert.equal(new Set(got.slice(i * n, (i + 1) * n)).size, n);
  for (let i = 1; i < got.length; i++) assert.notEqual(got[i], got[i - 1]);
  assert.ok(got.every((c) => COMMENTS.any.includes(c)), 'nothing about the mouth on a start in the trachea');
  const both = new CommentDeck(() => 0.999);
  assert.ok(COMMENTS.mouth.includes(both.next(true)));
});

test('the logo is real text, and its fonts and pictures come with the page', () => {
  const html = file('index.html'), css = file('style.css');
  assert.match(html, /class="wordmark">Cari<span>nav<\/span>/);
  const fonts = [...css.matchAll(/url\("(vendor\/fonts\/[^"]+)"\)/g)].map((m) => m[1]);
  assert.equal(fonts.length, 3);
  for (const f of [...fonts, 'vendor/fonts/poppins-LICENSE.txt', 'vendor/fonts/montserrat-alternates-LICENSE.txt']) assert.ok(fs.existsSync(path.join(SIM, f)), f);
  for (const f of ['pictures/loading-airway.svg', 'pictures/carinav-mark.svg']) {
    assert.ok(html.includes(`src="${f}"`), f);
    // (the page's security rules forbid styles and scripts inside a page; the drawings carry neither)
    assert.doesNotMatch(file(f), /<(style|script|image|text)|style=|href=/, f);
  }
});
