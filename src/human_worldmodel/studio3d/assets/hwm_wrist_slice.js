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
          area = 0,
          biggest = 0,
          point = null;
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
          const tile = Math.abs((a - y) * (d - z) - (b - z) * (c - y)) * 5e5;
          area += tile;
          if (tile > biggest) {
            biggest = tile;
            point = [depth, (a + c + y) / 3, (b + d + z) / 3];
          }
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
            point,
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
  // Keep the marker inside the selected tissue, including annular
  // outlines whose geometric centroids can fall in empty space.
  function label(svg, f, row, ko) {
    const { width: w, height: h } = f;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    if (!row?.point || f.m[2] >= -0.008) return svg.replaceChildren();
    const [x, y] = f.project(row.point),
      small = w < 470;
    if (x < 2 || y < 1 || x > w - 2 || y > h - 2) return svg.replaceChildren();
    const r = small ? 4 : 5,
      name = ko ? row.ko : row.name;
    const a = row.area.toFixed(2) + ' mm²';
    const size = small ? 11 : 12;
    const width = Math.min(
      w * 0.35,
      Math.max(
        small ? 84 : 110,
        Math.ceil(
          Array.from(name, (c) => (c.charCodeAt(0) > 255 ? size : 0.62 * size)).reduce((a, b) => a + b, 0) + 19,
        ),
      ),
    );
    const left = x > w / 2 - 0.075 * w || x >= width + 52;
    const gap = small ? 9 : 18,
      u = left ? gap : w - gap - width;
    const v = Math.min(h - 94, Math.max(small ? 46 : 61, y - 54));
    const hook = left ? u + width : u;
    const bend = hook + (x - hook) * 0.33;
    // Keep the same marker during orbit and the coarse → full redraw.
    // Measuring and fitting the caption is needed only when its text or
    // available space changes, never for a change of camera position.
    const key = JSON.stringify([row.id, name, a, width, size]);
    const fresh = svg.firstElementChild?.getAttribute('data-wrist-label') !== key;
    if (fresh) {
      svg.innerHTML = `<g>
        <path stroke="#a2ffe8" stroke-width="1.25" fill="none"/>
        <circle r="${r}" fill="#124754" stroke="#f2fffc" stroke-width="1.4"/>
        <g>
          <rect width="${width}" height="43" rx="7" fill="#071927" fill-opacity=".96" stroke="#50817f"/>
          <text x="9" y="16" font-weight="660" font-size="${size}" fill="#a2ffe8"></text>
          <text x="9" y="33" font-size="${size}" fill="#f2fcff">${a}</text>
        </g>
      </g>`;
      svg.firstElementChild.setAttribute('data-wrist-label', key);
    }
    const [line, marker, box] = svg.firstElementChild.children;
    line.setAttribute('d', `M${x} ${y} L${bend} ${v + 21} H${hook}`);
    marker.setAttribute('cx', x);
    marker.setAttribute('cy', y);
    box.setAttribute('transform', `translate(${u} ${v})`);
    if (!fresh) return;
    const caption = box.querySelector('text');
    caption.textContent = name;
    if (caption.getComputedTextLength() > width - 16) {
      const letters = Array.from(name);
      while (letters.length > 1 && caption.getComputedTextLength() > width - 16) {
        letters.pop();
        caption.textContent = letters.join('') + '…';
      }
    }
  }
  S.WristSlice = Object.freeze({ section, label, paint, pick, fixed, bounds, clamp });
})(globalThis.HWMStudio);
