// Module worker: builds the airway mesh off the main thread and hands back the typed arrays.
import { airwayFromTable } from './tree.js';
import { AirwaySDF } from './sdf.js';
import { buildAirwayMesh } from './mesh.js';

self.onmessage = (ev) => {
  const { id, table, variants, cell } = ev.data;
  try {
    const airway = airwayFromTable(table, variants || []);
    const sdf = new AirwaySDF(airway);
    const m = buildAirwayMesh(sdf, { cell: cell ?? 0.5 });
    const arrays = [m.position, m.normal, m.index, m.aBranch, m.aAxial, m.aPost, m.aCart, m.aAng];
    self.postMessage({ id, ok: true, mesh: m }, arrays.map((a) => a.buffer));
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.stack || err) });
  }
};
