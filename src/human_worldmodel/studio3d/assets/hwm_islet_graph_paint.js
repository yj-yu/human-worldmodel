(function (S) {
  'use strict';
  const G = S.IsletGraph,
    R = S.IsletGraphRender;
  const gold = '#ffcf83',
    aqua = '#75f6de',
    rose = '#ff96ba',
    indigo = '#b2baff',
    white = '#eaf7ff';
  function pen(canvas, w, h) {
    const ratio = Math.max(1.5, Math.min(2, window.devicePixelRatio || 1));
    const x = Math.round(w * ratio),
      y = Math.round(h * ratio);
    if (canvas.width !== x) canvas.width = x;
    if (canvas.height !== y) canvas.height = y;
    const c = canvas.getContext('2d');
    c.setTransform(x / w, 0, 0, y / h, 0, 0);
    c.clearRect(0, 0, w, h);
    c.lineJoin = c.lineCap = 'round';
    c.font = '500 11.5px system-ui,sans-serif';
    c.textBaseline = 'middle';
    return c;
  }
  function line(c, points, color, width = 1) {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  function ring(c, x, y, r, color, width, fill) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function pin(c, view, tag, [x, y], color) {
    const labelX = Math.min(view.width - 14, Math.max(14, x + (tag === 'A' ? -15 : 15)));
    const labelY = Math.min(view.height - 15, Math.max(15, y + (tag === 'A' ? -21 : 21)));
    if (x < 0 || x > view.width || y < 0 || y > view.height) return;
    line(
      c,
      [
        [x, y],
        [labelX, labelY],
      ],
      '#051521',
      4,
    );
    line(
      c,
      [
        [x, y],
        [labelX, labelY],
      ],
      color,
      1.5,
    );
    ring(c, x, y, 4, color, 2, '#0a2030');
    ring(c, labelX, labelY, 10.5, '#10202a', 2, color);
    c.fillStyle = '#041521';
    c.font = 'bold 12px system-ui,sans-serif';
    c.textAlign = 'center';
    c.fillText(tag, labelX, labelY + 0.3);
  }
  function guide(c, view, state, preview = false) {
    const { a, b, trip, cursor } = state;
    const project = (p) => view.point(p);
    const u = project(a.point.center),
      v = project(b.point.center);
    c.save();
    if (!preview && state.chord) {
      c.setLineDash([4, 4]);
      line(c, [u, v], '#bdd6fbda', 1.45);
      c.setLineDash([]);
    }
    if (trip && (preview || state.guide)) {
      for (const leg of trip.legs) {
        const path = leg.points.map((q) => project(q.xyz));
        line(c, path, preview ? '#041c24cd' : '#1c182967', preview ? 4 : 2.8);
        line(c, path, preview ? gold : '#ffe09fdd', preview ? 1.9 : 1.25);
      }
      if (!preview)
        for (const gap of trip.gaps) {
          const [x, y] = project(gap.from);
          ring(c, x, y, 3.4, rose, 1.8, '#281628');
        }
    }
    if (cursor) {
      const [x, y] = project(cursor.point.center);
      const radius = preview ? 6 : 8;
      ring(c, x, y, radius, '#051622', 4);
      ring(c, x, y, radius, white, 1.8);
      if (!preview)
        for (const i of [-1, 1]) {
          line(
            c,
            [
              [x + 10 * i, y],
              [x + 15 * i, y],
            ],
            white,
            1.5,
          );
          line(
            c,
            [
              [x, y + 10 * i],
              [x, y + 15 * i],
            ],
            white,
            1.5,
          );
        }
    }
    if (preview) {
      ring(c, u[0], u[1], 3.4, aqua, 1.8, '#0b1622');
      ring(c, v[0], v[1], 3.4, indigo, 1.8, '#0b1622');
    } else {
      pin(c, view, 'A', u, aqua);
      pin(c, view, 'B', v, indigo);
    }
    c.restore();
  }
  function annotations(canvas, view, state) {
    const { width: w, height: h } = view;
    const c = pen(canvas, w, h);
    if (state.junctions) {
      for (const links of G.graph().nodes.values()) {
        if (links.length < 3) continue;
        const active =
          state.solo && state.trip
            ? links.find((link) =>
                state.trip.legs.some(
                  (x) => x.edge === link.edge && (link.begin === x.begin || link.begin === x.finish),
                ),
              )
            : links[0];
        if (!active) continue;
        const { edge, begin } = active;
        const [x, y] = view.point(begin ? edge.line.points.at(-1) : edge.line.points[0]);
        ring(c, x, y, 2.65, links.length > 3 ? rose : aqua, 1.1, '#0a0f1f');
      }
    }
    guide(c, view, state);
    c.fillStyle = '#07111dd4';
    const length =
      [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2].find((v) => v * view.unit <= Math.min(112, w * 0.27)) ?? 0.1;
    const bar = length * view.unit,
      box = Math.max(68, bar + 21);
    c.beginPath();
    c.roundRect(8, h - 48, box, 39, 7);
    c.fill();
    const x0 = 8 + (box - bar) / 2;
    line(
      c,
      [
        [x0, h - 25],
        [x0, h - 20],
        [x0 + bar, h - 20],
        [x0 + bar, h - 25],
      ],
      white,
      1.6,
    );
    c.fillStyle = white;
    c.textAlign = 'center';
    c.fillText(length + ' µm', 8 + box / 2, h - 35);
    const x = w - 41,
      y = h - 40;
    ring(c, x, y, 32, '#22394d', 1, '#07111dd9');
    const labels = [];
    for (let k = 0; k < 3; k++) {
      const dx = view.right[k],
        dy = view.down[k];
      if (Math.hypot(dx, dy) < 0.1) continue;
      const color = [gold, aqua, indigo][k];
      line(
        c,
        [
          [x, y],
          [x + dx * 20, y + dy * 20],
        ],
        color,
        1.8,
      );
      c.fillStyle = color;
      const angle = Math.atan2(dy, dx);
      for (const delta of [0, 0.52, -0.52, 1, -1]) {
        const px = x + 24 * Math.cos(angle + delta),
          py = y + 24 * Math.sin(angle + delta);
        if (labels.some(([a, b]) => Math.hypot(px - a, py - b) < 11)) continue;
        labels.push([px, py]);
        c.fillText('XYZ'[k], px, py);
        break;
      }
    }
  }
  function preview(canvas, view, state) {
    guide(pen(canvas, view.width, view.height), view, state, true);
  }
  function profile(canvas, trip, cursor) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h || !trip?.length) return;
    const c = pen(canvas, w, h);
    const top = Math.ceil(Math.max(...trip.steps.map((s) => s.diameter)));
    const x = (d) => 38 + ((w - 53) * d) / trip.length,
      y = (v) => h - 20 - ((h - 28) * v) / top;
    for (const v of [top, top / 2, 0]) {
      line(
        c,
        [
          [x(0), y(v)],
          [x(trip.length), y(v)],
        ],
        '#2a4050',
      );
      c.fillStyle = '#afc6d2';
      c.textAlign = 'right';
      c.fillText(v, 30, y(v));
    }
    for (const leg of trip.legs) {
      const map = leg.points.map((p) => [x(leg.at + Math.abs(p.d - leg.begin)), y(p.diameter)]);
      line(c, map, gold, 1.5);
      c.lineTo(map.at(-1)[0], h - 20);
      c.lineTo(map[0][0], h - 20);
      c.closePath();
      c.fillStyle = '#edaa4628';
      c.fill();
    }
    for (const gap of trip.gaps) {
      const px = x(gap.d);
      line(
        c,
        [
          [px, 4],
          [px, h - 18],
        ],
        rose,
        1.2,
      );
    }
    c.textAlign = 'left';
    c.fillStyle = aqua;
    c.fillText('A · 0', x(0), h - 7);
    c.textAlign = 'right';
    c.fillStyle = indigo;
    c.fillText(trip.length.toFixed(1) + ' µm · B', x(trip.length), h - 7);
    line(
      c,
      [
        [x(cursor.at), 4],
        [x(cursor.at), h - 18],
      ],
      white,
    );
    ring(c, x(cursor.at), y(cursor.point.diameter), 3.8, white, 1.4, '#114250');
  }
  function renderer(canvas, wire, plot) {
    let map,
      view,
      last,
      ax = 1,
      ay = 1;
    const c = canvas.getContext('2d');
    function draw(state, fast = false) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (w <= 1 || h <= 1) return;
      const scale = Math.min(fast ? 0.95 : 2, Math.sqrt((fast ? 305000 : 1650000) / (w * h)));
      const nx = Math.round(w * scale),
        ny = Math.round(h * scale);
      if (!map || map.w !== nx || map.h !== ny || last !== state.revision) {
        if (map?.w !== nx || map?.h !== ny) {
          canvas.width = nx;
          canvas.height = ny;
          map = R.buffers(nx, ny);
        }
        ax = nx / w;
        ay = ny / h;
        last = state.revision;
        view = R.frame(w, h, state.camera);
        const rasterView = R.frame(nx, ny, state.camera);
        R.raster(map, rasterView, state.trip, state.width, state.solo, 0.6 * ax);
        if (!fast) R.shade(map, ax);
        c.putImageData(new ImageData(map.pixels, nx, ny), 0, 0);
        canvas.dataset.paint = fast ? 'moving' : 'still';
        canvas.dataset.zoom = state.camera.zoom.toFixed(3);
      }
      annotations(wire, view, state);
      profile(plot, state.trip, state.cursor);
    }
    return {
      draw,
      pick(x, y, r = 6) {
        return map ? R.pick(map, ax * x, ay * y, r * ax) : null;
      },
      view: () => view,
      clear() {
        map = view = last = null;
      },
    };
  }
  S.IsletGraphPaint = Object.freeze({ renderer, preview });
})(globalThis.HWMStudio);
