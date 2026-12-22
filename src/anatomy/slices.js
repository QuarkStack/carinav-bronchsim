// The slices the airways are cut into for the fluid (fluid.js), about 4 mm long, numbered branch by branch. The mesh
// (mesh.js) needs the same numbers, to tell each point of the wall which slices it lies in.

export const SLICE = 4; // mm

/** For each branch, the number of its first slice and how many it has. */
export function slicesAlong(branches) {
  const first = [], count = [];
  let n = 0;
  branches.forEach((b, i) => { first[i] = n; n += count[i] = Math.max(1, Math.round(b.length / SLICE)); });
  return { first, count };
}
