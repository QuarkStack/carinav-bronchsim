// Shared loaders for the headless tests (node --test tests/). Data files are read from sim/data.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { airwayFromTable, TABLE_FILE } from '../src/anatomy/tree.js';
import { AirwaySDF } from '../src/anatomy/sdf.js';
import { UpperAirway, UPPER_FILE } from '../src/anatomy/upper.js';

export const SIM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const readJSON = (rel) => JSON.parse(fs.readFileSync(path.join(SIM, rel), 'utf8'));
export const table = readJSON(TABLE_FILE);
export const scopes = readJSON('data/scopes.json');
export const scoring = readJSON('data/scoring.json');
export const preset = (id) => scopes.presets.find((p) => p.id === id);

export const upperData = readJSON(UPPER_FILE);

const cache = new Map();
/** Airway and distance field for a variant set (cached per set); opts.upper adds the mouth to the larynx. */
export function anatomy(variants = [], opts = {}) {
  const key = JSON.stringify(variants) + (opts.upper ? '+upper' : '');
  if (!cache.has(key)) {
    const airway = airwayFromTable(table, variants);
    const upper = opts.upper ? new UpperAirway(airway, upperData) : null;
    cache.set(key, { airway, sdf: new AirwaySDF(airway, { upper }), upper });
  }
  return cache.get(key);
}
