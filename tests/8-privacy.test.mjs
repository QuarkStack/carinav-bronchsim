// Test 8, privacy: nothing private or identifying goes public with this folder. Always checked: no email addresses,
// no images but the few drawn for the bedside, no scans or CT-derived private tables, no local folder paths, no CT comparison fields in the public airway
// table, no third-party requests from the page, and three.js unmodified. With the private list beside the folder
// (../private/privacy-hashes.json, salted hashes only; see tests/tools/privacy-list.mjs), also no listed word or
// phrase anywhere. Run this from the private copy before publishing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SIM, readJSON } from './helpers.mjs';
import { TABLE_FILE } from '../src/anatomy/tree.js';
import { loadList, findListed, listPath } from './tools/privacy-list.mjs';

const TEXT = new Set(['.js', '.mjs', '.json', '.html', '.css', '.md', '.txt', '.svg', '.py', '.bat', '.cmd', '.sh']);
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const all = walk(SIM).map((p) => ({ abs: p, rel: path.relative(SIM, p).split(path.sep).join('/') }));
const vendored = (f) => f.rel.startsWith('vendor/');
const text = all.filter((f) => TEXT.has(path.extname(f.rel).toLowerCase()));
const ours = text.filter((f) => !vendored(f));
const read = (f) => fs.readFileSync(f.abs, 'utf8');
const lineOf = (s, i) => s.slice(0, i).split('\n').length;

test('no email addresses in any file', () => {
  const re = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  for (const f of text) {
    const s = read(f);
    for (const m of s.matchAll(re)) assert.fail(`${f.rel}:${lineOf(s, m.index)} has an email address`);
  }
});

test('no images, scans, archives or private CT-derived files', () => {
  const badExt = /\.(png|jpe?g|gif|bmp|tiff?|webp|dcm|nii|nrrd|mha|zip|7z|gz|rar|pdf|docx?)$/i;
  const badName = new RegExp(['internal\\.json', 'ct-study', 'ct-measurements', 'check-results', 'overlay', 'unmarked', 'privacy-hashes'].join('|'), 'i');
  const drawn = ['face', 'face-map', 'gauze', 'hands', 'mask', 'prongs'].map((n) => `pictures/${n}.webp`); // (made for the sim, NOTICE.md)
  for (const f of all) {
    assert.ok(drawn.includes(f.rel) || !badExt.test(f.rel), `${f.rel}: images, scans and archives stay out of the public folder`);
    assert.ok(!badName.test(path.basename(f.rel)), `${f.rel}: private file name`);
  }
});

test('no local folder paths or private-tool phrases in our files', () => {
  const pats = [
    [/\b[A-Za-z]:\\[A-Za-z]/, 'a Windows folder path'],
    [/\/(mnt|home|Users|sessions)\/[A-Za-z]/, 'an absolute folder path'],
    [new RegExp(['study', 'CT'].join('\\s+'), 'i'), 'a CT-study phrase'],
    [new RegExp(['expert', 'read'].join('\\s+'), 'i'), 'a CT-reading phrase'],
    [new RegExp(['source', 'slices'].join('\\s+'), 'i'), 'a CT-slice phrase'],
    [new RegExp(['Segment', 'Boundary', 'Editor'].join('\\s+'), 'i'), 'the private editor'],
    [new RegExp(['ct', 'value'].join('_')), 'a CT value field'],
  ];
  for (const f of ours) {
    const s = read(f);
    for (const [re, what] of pats) {
      const m = re.exec(s);
      assert.ok(!m, `${f.rel}:${m ? lineOf(s, m.index) : 0} has ${what}`);
    }
  }
});

test('public airway table: no CT comparisons, CT keys or private flags', () => {
  const t = readJSON(TABLE_FILE);
  const banned = new Set(['ct_key', 'matches_ct']);
  const visit = (o, where) => {
    if (Array.isArray(o)) { o.forEach((x, i) => visit(x, `${where}[${i}]`)); return; }
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      assert.ok(!banned.has(k), `${where}.${k}`);
      if (k === 'checks') for (const c of v || []) assert.notEqual(c && c.source, 'ct-study', `${where}.checks has a CT comparison`);
      if (k === 'private') assert.notEqual(v, true, `${where} is marked private`);
      visit(v, `${where}.${k}`);
    }
  };
  visit(t, 'table');
  // since table v0.3 no value comes from the private CT at all: no CT source, basis or reference
  assert.equal(t.sources['ct-study'], undefined, 'the public table names no CT source');
  const values = (o, out = []) => {
    if (Array.isArray(o)) o.forEach((x) => values(x, out));
    else if (o && typeof o === 'object') { if ('basis' in o) out.push(o); Object.values(o).forEach((x) => values(x, out)); }
    return out;
  };
  for (const v of values(t.branches)) {
    assert.notEqual(v.basis, 'ct', 'a public value measured on the CT');
    assert.ok(!(v.refs || []).includes('ct-study'), 'a public value that cites the CT');
  }
});

test('the page makes no third-party requests', () => {
  const html = fs.readFileSync(path.join(SIM, 'index.html'), 'utf8');
  const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
  assert.ok(csp, 'CSP meta tag');
  assert.match(csp[1], /default-src 'self'/);
  assert.match(csp[1], /connect-src 'self'/);
  assert.doesNotMatch(csp[1], /https?:/, 'no outside origins allowed');
  for (const f of ours.filter((x) => /\.(js|mjs|html|css)$/.test(x.rel) && !x.rel.startsWith('tests/'))) {
    const s = read(f);
    const m = /\b(fetch|import)\s*\(\s*['"`]https?:/.exec(s) || /\bsrc=["']https?:/.exec(s) || /url\(\s*['"]?https?:/.exec(s);
    assert.ok(!m, `${f.rel}:${m ? lineOf(s, m.index) : 0} loads something from another site`);
  }
});

test('vendored three.js is the unmodified release', () => {
  const want = readJSON('tests/fixtures/vendor-sha256.json').files;
  const files = all.filter(vendored).filter((f) => /\.js$/.test(f.rel)).map((f) => f.rel).sort();
  assert.deepEqual(files, Object.keys(want).sort(), 'vendor folder holds only the recorded files');
  for (const [rel, sha] of Object.entries(want)) {
    const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(SIM, rel))).digest('hex');
    assert.equal(got, sha, `${rel} differs from the recorded release`);
  }
});

test('no word or phrase from the private list (needs the private list beside this folder)', (t) => {
  const list = loadList();
  if (!list) { t.skip(`no private list at ${path.relative(SIM, listPath())}: identifying words not checked`); return; }
  t.diagnostic(`${list.hashes.size} private entries checked`);
  for (const f of ours) {
    const hits = findListed(read(f), list);
    assert.equal(hits.length, 0, `${f.rel}: listed private word or phrase on line(s) ${hits.map((h) => h.line).join(', ')}`);
  }
});
