/* The training mean, input and prediction share the same plantar axes.
 * One geometry builder for two cameras. No inferred force arrow. */
(function (S) {
  'use strict';
  const U = S.SoleSupport,
    M = S.SolePredict;
  const pair = ([x, y]) => x.toFixed(2) + ',' + y.toFixed(2);
  const path = (points) => 'M' + points.map(pair).join('L');

  function marks() {
    return `<path class="wfs-grid"/><path class="wfp-links"/>
    <path class="wfp-halo"/><path class="wfp-path wfp-source"/>
    <path class="wfp-halo"/><path class="wfp-path wfp-result"/>
    <path class="wfp-path wfp-mean"/>
    <g class="wfp-at">
      <path class="wfp-distance"/>
      <path class="wfp-ref" d="M-3 0H3M0 -3V3"/>
      <g class="wfp-start"><circle r="10" class="wfp-grab"/><circle r="5.5"/></g>
      <g class="wfp-end"><path class="wfp-bloom" d="M0 -11L11 0L0 11L-11 0Z"/><path d="M0 -6.2L6.2 0L0 6.2L-6.2 0Z"/></g>
    </g>`;
  }
  function overlay() {
    return `<svg id="wfp-3d" aria-hidden="true">${marks()}</svg>`;
  }
  function geometry(model, map) {
    const place = ([x, y]) => map(x, y);
    const grid = [path([map(-6, 0), map(129, 0)])];
    const links = [];
    for (let j = 0; j <= 125; j += 25) {
      const h = j % 100 === 0 ? 21 : 6;
      grid.push(path([map(j, -h), map(j, h)]));
    }
    for (let i = 0; i <= 80; i += 8) {
      links.push(path([place(model.source[i]), place(model.predicted[i])]));
    }
    const input = path(model.source.map(place)),
      out = path(model.predicted.map(place));
    const average = path(model.mean.map(place));
    return [grid.join(''), links.join(''), input, input, out, out, average];
  }
  function move(el, p) {
    el.setAttribute('transform', 'translate(' + pair(p) + ')');
  }
  function cursor(svg, map, values) {
    const group = svg.lastElementChild;
    group.style.display = values ? '' : 'none';
    if (!values) return;
    const [guide, ref, start, end] = group.children;
    const a = map(...values.source),
      b = map(...values.predicted);
    guide.setAttribute('d', path([a, b]));
    move(ref, map(...values.mean));
    move(start, a);
    move(end, b);
  }
  function curves(svg, model, map) {
    geometry(model, map).forEach((d, i) => svg.children[i].setAttribute('d', d));
  }
  function draw(svg, model, reading, camera, head) {
    if (!model || !camera || !reading?.value) {
      svg.style.display = 'none';
      return;
    }
    const { p, elapsed, percent } = reading;
    const map = (a, b) => {
      const [x, y] = camera.project(U.position(p, elapsed, a, b));
      return [x, y - head];
    };
    svg.style.display = '';
    curves(svg, model, map);
    cursor(svg, map, M.at(model, percent));
  }
  function project(svg, model, map) {
    curves(svg, model, map);
    return (values) => cursor(svg, map, values);
  }
  function displacement(map, rect, dx, dy) {
    if (!(rect.width > 0 && rect.height > 0)) return null;
    const a = map(0, 0),
      b = map(1, 1);
    return [(dx * 320) / rect.width / (b[0] - a[0]), (dy * 136) / rect.height / (b[1] - a[1])];
  }
  function changes(svg, model) {
    const d = model.predicted.map((p, i) => p.map((v, j) => v - model.source[i][j]));
    const limit = Math.max(2, Math.ceil(Math.max(...d.flat().map(Math.abs)) / 2) * 2);
    const x = (i) => 34 + (278 * i) / 80;
    const y = (v) => 34 - (26 * v) / limit;
    const line = (j) => path(d.map((p, i) => [x(i), y(p[j])]));
    const f = line(0),
      m = line(1);
    svg.innerHTML = `<path class="wfp-baseline" d="M34 8V60M34 34H312"/>
      <path class="wfp-grid" d="M34 8H312M34 60H312M173 8V60"/>
      <text x="27" y="12">+${limit}</text><text x="27" y="38">0</text><text x="27" y="62">−${limit}</text>
      <text x="55" y="76">10%</text><text x="185" y="76">50%</text><text x="312" y="76">90%</text>
      <path d="${f}L312 34H34Z" fill="#52d8be22"/>
      <path class="wfp-x" d="${f}"/><path class="wfp-y" d="${m}"/>
      <g><path stroke="#cee4ec" stroke-dasharray="2 2" d="M0 2V65"/><circle r="3.8" fill="#ffca83"/><circle r="3.8" fill="#69f5d3"/></g>`;
    const g = svg.lastElementChild;
    return (reading, now) => {
      g.style.display = now ? '' : 'none';
      if (now) {
        move(g, [x(reading.percent - 10), 0]);
        g.children[1].setAttribute('cy', y(now.delta[1]));
        g.children[2].setAttribute('cy', y(now.delta[0]));
      }
    };
  }
  S.SolePredictPlot = Object.freeze({ changes, marks, overlay, geometry, draw, project, displacement });
})(globalThis.HWMStudio);
