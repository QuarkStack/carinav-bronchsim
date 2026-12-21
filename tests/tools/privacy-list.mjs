// The private list for test 8: words and short phrases that must never appear in the public sim files (names,
// places, local folder names, scan details). The list keeps only salted SHA-256 hashes, so the file reveals nothing
// if it is ever seen, and it lives OUTSIDE the public folder: ../private/privacy-hashes.json beside sim/ (or the
// path in BRONCHSIM_PRIVACY_LIST). Add entries (1 to 4 words each):
//   node tests/tools/privacy-list.mjs add "a word" "a short phrase"
// Test 8 hashes every run of 1 to 4 words in the public files and fails on any match.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const MAX_WORDS = 4;
const SIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function listPath() {
  return process.env.BRONCHSIM_PRIVACY_LIST || path.resolve(SIM, '..', 'private', 'privacy-hashes.json');
}

/** Lower-case words and numbers (decimals kept whole), in order. */
export function words(text) {
  return text.toLowerCase().match(/[a-z0-9]+(?:\.[0-9]+)*/g) || [];
}

export function hashPhrase(salt, phrase) {
  return crypto.createHash('sha256').update(`${salt}\u0000${phrase}`).digest('hex');
}

export function loadList(file = listPath()) {
  if (!fs.existsSync(file)) return null;
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { file, salt: j.salt, hashes: new Set(j.hashes) };
}

/** Every 1- to 4-word run in text whose hash is on the list: [{ line, words }] (the words themselves are not returned). */
export function findListed(text, list) {
  const hits = [];
  const lines = text.split('\n');
  for (let ln = 0; ln < lines.length; ln++) {
    const w = words(lines[ln]);
    for (let i = 0; i < w.length; i++) {
      let phrase = '';
      for (let n = 1; n <= MAX_WORDS && i + n <= w.length; n++) {
        phrase = n === 1 ? w[i] : `${phrase} ${w[i + n - 1]}`;
        if (list.hashes.has(hashPhrase(list.salt, phrase))) hits.push({ line: ln + 1, words: n });
      }
    }
  }
  return hits;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, ...entries] = process.argv.slice(2);
  if (cmd !== 'add' || !entries.length) {
    console.log('usage: node tests/tools/privacy-list.mjs add "word or phrase" [...]');
    process.exit(1);
  }
  const file = listPath();
  const j = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { note: 'Salted SHA-256 hashes of words and phrases that must never appear in the public sim files. Keep this file out of the public repo.', salt: crypto.randomBytes(16).toString('hex'), hashes: [] };
  let added = 0;
  for (const e of entries) {
    const w = words(e);
    if (!w.length || w.length > MAX_WORDS) { console.log(`skipped an entry with ${w.length} words (1 to ${MAX_WORDS} allowed)`); continue; }
    const h = hashPhrase(j.salt, w.join(' '));
    if (!j.hashes.includes(h)) { j.hashes.push(h); added++; }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(j, null, 1) + '\n');
  console.log(`${added} added, ${j.hashes.length} entries in ${file}`);
}
