/* A point at the level of the floor, in the active body's camera.
 * The vector is drawn over the foot for legibility, like the ECG leads.
 * Its three components share a unit and a single length scale. */
(function (S) {
  'use strict';
  const M = S.SoleSupport;
  const pair = ([x, y]) => x.toFixed(2) + ',' + y.toFixed(2);
  const move = (points) => 'M' + points.map(pair).join('L');
  const arc = (center, x, z, project, steps = 36) => {
    const rows = [];
    for (let j = 0; j < steps; j++) {
      const a = (2 * Math.PI * j) / steps;
      rows.push(project([center[0] + x * Math.cos(a), 0, center[2] + z * Math.sin(a)]));
    }
    return move(rows) + 'Z';
  };
  function layer() {
    return `<svg id="wfs-load" aria-hidden="true">
    <path class="wfs-grid"/><path class="wfs-wide"/><path class="wfs-road"/><path class="wfs-past"/>
    <path class="wfs-dots"/><path class="wfs-ring"/><path class="wfs-base"/>
    <path class="wfs-drop"/><path class="wfs-shaft"/><path class="wfs-tip"/><path class="wfs-facet"/>
    <circle class="wfs-hub" r="4"/></svg>`;
  }
  function vector(a, b, width) {
    const [x, y] = a,
      [u, v] = b;
    const length = Math.hypot(u - x, v - y);
    if (length < 5) return ['', '', '', ''];
    const c = (u - x) / length,
      s = (v - y) / length;
    const h = Math.min(3.6 * width, 0.42 * length);
    const r = Math.min(h / 2.35, width * 1.6);
    const w = 0.335 * r;
    const q = (d, e) => [x + d * c - e * s, y + d * s + e * c];
    const tip = [u, v];
    const end = length - h;
    const left = q(end, -r),
      right = q(end, r),
      middle = q(end, -0.17 * r);
    const start = 2;
    const body = [q(start, -w), q(end, -w), left, tip, right, q(end, w), q(start, w)];
    return [
      move(body) + 'Z',
      move([q(start, -w), q(end, -w), q(end, w), q(start, w)]) + 'Z',
      move([left, tip, right]) + 'Z',
      move([q(start, -w), q(end, -w), left, tip, middle, q(start, -0.17 * r)]) + 'Z',
    ];
  }
  function geometry(reading, frame, head = 0) {
    if (!reading?.value) return null;
    const { elapsed, p, percent, point, tip } = reading;
    const project = (pt) => {
      const [x, y] = frame.project(pt);
      return [x, y - head];
    };
    const place = (u, v) => project(M.position(p, elapsed, u, v));
    const to = (j) => place(p.series.forward[0][j], p.series.medial[0][j]);
    const a = project(point);
    const width = Math.max(2.4, Math.min(5.75, frame.scale * 0.0043));
    const line = [],
      past = [],
      dots = [];
    for (let j = 0; j <= 80; j += 2) {
      const v = to(j);
      line.push(v);
      if (j + 10 < percent) past.push(v);
      if (j % 10 === 0) {
        const [x, y] = v;
        const r = j % 40 ? 1.7 : 2.6;
        dots.push(
          'M' +
            pair([x - r, y]) +
            'a' +
            r +
            ' ' +
            r +
            ' 0 1 0 ' +
            2 * r +
            ' 0a' +
            r +
            ' ' +
            r +
            ' 0 1 0 ' +
            -2 * r +
            ' 0',
        );
      }
    }
    past.push(a);
    const grid = [move([place(-11, 0), place(127, 0)])];
    for (let j = 0; j < 126; j += 25) {
      const range = j % 100 === 0 ? 23 : 7;
      grid.push(move([place(j, -range), place(j, range)]));
    }
    const path = move(line);
    return {
      a,
      paths: [
        grid.join(''),
        path,
        path,
        past.length > 1 ? move(past) : '',
        dots.join(''),
        arc(point, 0.023, 0.023, project),
        arc(point, 0.013, 0.013, project),
        ...vector(a, project(tip), width),
      ],
    };
  }
  function paint(target, reading, frame, head) {
    const g = geometry(reading, frame, head);
    target.style.display = g ? '' : 'none';
    if (!g) return;
    g.paths.forEach((d, i) => target.children[i].setAttribute('d', d));
    const hub = target.lastElementChild;
    hub.setAttribute('cx', g.a[0]);
    hub.setAttribute('cy', g.a[1]);
  }

  // Use the same normalized endpoints in the plantar projection and
  // the oblique scan. No readings outside the reported 81-point path.
  function plan(node, p) {
    const map = S.SoleScan.draw(node.querySelector('canvas'), p.side);
    const points = Array.from({ length: 81 }, (_, i) => map(p.series.forward[0][i], p.series.medial[0][i]));
    const markers = [0, 25, 50, 75, 100, 125]
      .map((u) => move([map(u, -(u % 100 ? 4 : 18)), map(u, u % 100 ? 4 : 18)]))
      .join('');
    const [heel] = map(0, 0),
      [ball] = map(100, 0);
    const svg = node.querySelector('svg');
    svg.innerHTML = `<path class="wfs-grid" d="${move([map(-7, 0), map(131, 0)]) + markers}"/>
    <path class="wfs-wide" d="${move(points)}"/><path class="wfs-road" d="${move(points)}"/>
    ${[0, 20, 40, 60, 80].map((i) => `<circle cx="${points[i][0]}" cy="${points[i][1]}" r="1.9" fill="#a5ebe6"/>`).join('')}
    <text x="${heel}" y="129" text-anchor="middle">0</text><text x="${ball}" y="129" text-anchor="middle">100%</text>
    <g><circle r="8" fill="#ffc37445" stroke="#faca84"/><circle class="wfs-hub" r="3.8"/></g>`;
    return (reading) => {
      const dot = svg.lastElementChild;
      dot.style.display = reading.value ? '' : 'none';
      if (reading.value)
        dot.setAttribute(
          'transform',
          'translate(' + pair(map(reading.value.forward, reading.value.medial)) + ')',
        );
    };
  }
  function plot(node, p, key) {
    const [avg, lo, hi] = p.series[key],
      all = [...avg, ...lo, ...hi];
    const low = Math.min(...all, 0),
      high = Math.max(...all, 0),
      height = Math.max(0.001, high - low);
    const xy = (i, v) => [9 + (302 * i) / 80, 8 + (64 * (high - v)) / height];
    const points = (values) => values.map((v, i) => xy(i, v));
    const ticks = [10, 30, 50, 70, 90].map(
      (q, i) =>
        `<text x="${[8, 84.5, 160, 235.5, 312][i]}" y="88" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}">${q}%</text>`,
    );
    const base = xy(0, 0)[1];
    node.style.color = M.colors[key];
    node.innerHTML = `<path d="M9 8V72H311M9 ${base}H311" fill="none" stroke="#476071" stroke-width=".9"/>
       <path d="${move(points(hi).concat(points(lo).reverse()))}Z" fill="currentColor" fill-opacity=".18"/>
       <path d="${move(points(avg))}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
       ${ticks.join('')}<g><path d="M0 5V73" stroke="#c5f5ee" stroke-dasharray="2 2"/><circle r="4.1" stroke="#08202d" fill="currentColor"/></g>`;
    return (reading) => {
      const g = node.lastElementChild;
      g.style.display = reading.value ? '' : 'none';
      if (!reading.value) return;
      const [x, y] = xy(reading.percent - 10, reading.value[key]);
      g.setAttribute('transform', 'translate(' + x + ' 0)');
      g.lastElementChild.setAttribute('cy', y);
    };
  }
  S.SoleGlyph = Object.freeze({ layer, geometry, paint, plan, plot });
})(globalThis.HWMStudio);
