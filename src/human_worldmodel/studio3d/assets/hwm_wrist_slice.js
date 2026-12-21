/* Section planes are normal to the reference forearm. Intersect the
 * displayed triangles, independently for every atlas part. Do not bridge
 * discontinuities at open shells or extrapolate cross-sectional tissues. */
(function (S) {
  'use strict';
  const { sectionTriangles } = S.AtlasRenderer;
  const bounds = Object.freeze([-150, 94]);
  const fixed = -166;
  const planeCache = new WeakMap();
  const clamp = (x) => Math.max(bounds[0], Math.min(bounds[1], Math.round(x)));
  const near = (x, y) => Math.abs(x - y) < 1e-6;
  function prepare(layer) {
    if (planeCache.has(layer)) return planeCache.get(layer);
    const v = layer.vertices,
      f = layer.indices,
      positions = new Float32Array(layer.count * 3),
      parts = [];
    for (let j = 0; j < layer.count; j++) positions.set(v.subarray(j * 12, j * 12 + 3), j * 3);
    const byId = S.Body.anatomy().byId;
    for (let k = 0; k < f.length; k += 3) {
      const a = f[k] * 12,
        id = v[a + 10] & 4095;
      if (parts.at(-1)?.id !== id) parts.push({ id, key: byId[id].key, m: 0, start: k, arterial: v[a + 6] > 0.5 });
      parts.at(-1).m++;
    }
    const record = { positions, indices: f, projected: true, parts };
    planeCache.set(layer, record);
    return record;
  }
  const coord = (y, z) => ((y - 0.86) * 1000).toFixed(3) + ' ' + (z * 1000).toFixed(3);
  function section(layers, offset) {
    if (!Number.isFinite(offset) || (offset !== fixed && offset !== clamp(offset)))
      throw new RangeError('wrist section');
    const depth = offset / 1000,
      parts = [];
    const byId = S.Body.anatomy().byId;
    for (const k of [0, 1, 2, 7]) {
      const mesh = prepare(layers[k]),
        contours = [];
      const v = sectionTriangles(mesh, mesh.parts, 0, depth, contours);
      for (const { segments, start, end, source } of contours) {
        const meta = byId[source.id];
        let path = '',
          edge = '',
          area = 0;
        const counts = new Map();
        for (const [a, b] of segments) {
          const p = coord(...a),
            q = coord(...b);
          edge += 'M' + p + 'L' + q;
          for (const z of [p, q]) counts.set(z, (counts.get(z) || 0) + 1);
        }
        const closed = [...counts.values()].every((x) => x % 2 === 0);
        if (!closed) continue;
        for (let j = start; j < end; j += 12) {
          const y = v[j + 1],
            z = v[j + 2],
            a = v[j + 5],
            b = v[j + 6],
            c = v[j + 9],
            d = v[j + 10];
          if (!near(depth, v[j])) throw new RangeError('section plane');
          area += Math.abs((a - y) * (d - z) - (b - z) * (c - y)) * 5e5;
          path += 'M' + coord(y, z) + 'L' + coord(a, b) + 'L' + coord(c, d) + 'Z';
        }
        const tone =
          k === 0
            ? '#2c4858'
            : k === 1
              ? '#a55149'
              : k === 2
                ? '#ecddbe'
                : source.arterial
                  ? '#ff6861'
                  : '#568fdb';
        const outline = k === 0 ? '#a1fff1' : k === 1 ? '#e5987c' : k === 2 ? '#ffefd6' : '#d1effb';
        if (area > 0)
          parts.push({
            id: meta.id,
            key: meta.key,
            name: meta.name,
            ko: meta.ko || meta.name,
            k,
            area,
            path,
            edge,
            tone,
            outline,
          });
      }
    }
    return { depth, parts };
  }
  function paint(svg, section, f, layer, highlight) {
    const { depth, parts } = section;
    const [x, y] = f.project([depth, 0.86, 0]);
    const u = f.project([depth, 0.96, 0]),
      v = f.project([depth, 0.86, 0.1]);
    const a = (u[0] - x) / 100,
      b = (u[1] - y) / 100,
      c = (v[0] - x) / 100,
      d = (v[1] - y) / 100;
    const flat = Math.abs(a * d - b * c);
    svg.setAttribute('viewBox', `0 0 ${f.width} ${f.height}`);
    // Only a viewer on the discarded side can see the exposed plane.
    if (f.m[2] >= -0.008 || flat < 0.005) {
      svg.replaceChildren();
      return;
    }
    const prior = svg.firstElementChild;
    const m = `matrix(${a} ${b} ${c} ${d} ${x} ${y})`;
    const key = [depth, ...layer, highlight].join('/');
    if (prior?.getAttribute('data-section') === key) {
      prior.setAttribute('transform', m);
      return;
    }
    const body = parts.map((part) => {
      const select = part.id === highlight;
      const opacity = part.k === 0 || layer[part.k] > 0.45 || select ? 1 : 0.22;
      return `<g opacity="${opacity}"><path d="${part.path}" data-part="${part.id}" fill="${select ? '#afffe5' : part.tone}"/>
       <path d="${part.edge}" fill="none" stroke="${select ? '#fff' : part.outline}" stroke-width="${select ? 1.7 : part.k === 0 ? 1.3 : 0.72}" vector-effect="non-scaling-stroke"/></g>`;
    });
    svg.innerHTML = `<g data-section="${key}" transform="${m}">${body.join('')}</g>`;
  }
  function pick(svg, section, x, y) {
    const g = svg.firstElementChild;
    if (!g || !section) return null;
    const matrix = g.getScreenCTM();
    if (!matrix) return null;
    const pos = new DOMPoint(x, y).matrixTransform(matrix.inverse());
    for (const node of Array.from(g.querySelectorAll('[data-part]')).reverse()) {
      if (node.isPointInFill(pos))
        return section.parts.find((row) => row.id === Number(node.dataset.part)) || null;
    }
    return null;
  }
  S.WristSlice = Object.freeze({ section, paint, pick, fixed, bounds, clamp });
})(globalThis.HWMStudio);
