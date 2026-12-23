// The meshes that are laid out anew each frame (fluid, mucus, fluid drawn up) fill the front part of a large buffer.

/** Send the graphics card just that part of a geometry: nv vertices and ni indices. */
export function upload(g, nv, ni) {
  for (const k in g.attributes) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, nv * a.itemSize); a.needsUpdate = true; }
  g.index.clearUpdateRanges(); g.index.addUpdateRange(0, ni); g.index.needsUpdate = true;
  g.setDrawRange(0, ni);
}
