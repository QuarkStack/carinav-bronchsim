// Module worker: builds the airway mesh off the main thread, says how far it is as it goes ({ id, share }), and hands
// back the typed arrays.
import { airwayFromTable } from './tree.js';
import { AirwaySDF } from './sdf.js';
import { UpperAirway } from './upper.js';
import { buildAirwayMesh, meshArrays } from './mesh.js';

self.onmessage = (ev) => {
  const { id, table, variants, cell, upper } = ev.data;
  try {
    const airway = airwayFromTable(table, variants || []);
    const sdf = new AirwaySDF(airway, { upper: upper ? new UpperAirway(airway, upper) : null, membraneEase: 6 });
    const m = buildAirwayMesh(sdf, { cell: cell ?? 0.5, split: true, onStep: (share) => self.postMessage({ id, share }) });
    self.postMessage({ id, ok: true, mesh: m }, meshArrays(m).map((a) => a.buffer));
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.stack || err) });
  }
};
