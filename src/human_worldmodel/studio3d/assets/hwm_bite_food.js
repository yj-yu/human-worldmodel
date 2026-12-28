/* Reuse the kitchen cross-section for the pie lifted from the tray.
 * Portions and carbohydrate always come from the original meal record.
 * A few discrete, grippable shapes keep both renderers' prop caches small. */
(function (S) {
  'use strict';
  const meshes = new Map();
  const { unit, qy, turn } = S.GaitRig.skeleton;
  const P = S.ReachProps;
  function make(left, angle) {
    const table = P.mesh('empty', 'tray');
    if (left <= 1e-8) return table;
    const m = S.HomeMesh.create();
    const cut = S.HomeServing.section(left);
    S.HomeServing.solid(m, cut);
    S.HomeServing.detail(m, cut, false);
    const vertices = Array.from(table.vertices),
      indices = Array.from(table.indices),
      weights = Array.from(table.weights);
    const t = qy(angle);
    // Map the home plate's aspect ratio into ReachRig's existing food grip.
    const sx = P.vessel.food.r / 0.0365;
    for (const { points: p, nx, ny, color } of m.patches) {
      for (let j = 0; j <= ny; j++) {
        for (let i = 0; i <= nx; i++) {
          const a = 6 * (j * (nx + 1) + i);
          const v = turn(t, [sx * p[a], p[a + 1], sx * p[a + 2]]);
          const n = unit(turn(t, [p[a + 3] / sx, p[a + 4], p[a + 5] / sx]));
          const at = vertices.length / 12;
          const u = 1000 * p[a],
            y = 1000 * p[a + 1],
            w = 1000 * p[a + 2];
          const crumb = Math.cos(9.74 * u - 5.95 * w + 8.29 * y) * Math.sin(7.17 * u + 1.86 * w - 4.1 * y);
          const glaze = Math.cos(0.36 * u + 0.15 * w) * Math.sin(0.72 * w - 0.44 * y);
          const light = 0.965 + 0.111 * crumb + 0.075 * glaze;
          vertices.push(...v, ...n, 0, 0, 0, color, 12 * 4096 + 4095, Math.min(1, light));
          weights.push(P.held, 0, 0, 0, 255, 0, 0, 0);
          if (i && j) indices.push(at - nx - 2, at - nx - 1, at, at, at - 1, at - nx - 2);
        }
      }
    }
    return {
      vertices: new Float32Array(vertices),
      indices: new Uint32Array(indices),
      weights: new Uint8Array(weights),
      count: vertices.length / 12,
    };
  }
  function prop(focus, state, fallback) {
    if (!focus.plan.pie) return fallback;
    const dose = focus.dose;
    const first = (dose?.portion ?? 1) === 1;
    const before = dose?.fraction ?? 1;
    const after = dose?.remaining ?? 2 / 3;
    const left = state.transfer >= 0.5 ? after : before;
    const key = first + '/' + left.toFixed(7);
    if (!meshes.has(key)) {
      if (meshes.size >= 16) meshes.delete(meshes.keys().next().value);
      meshes.set(key, make(left, first ? 2.591 : -0.551));
    }
    return meshes.get(key);
  }
  S.BiteFood = Object.freeze({ prop });
})(globalThis.HWMStudio);
