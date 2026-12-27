/* North-up park plan and perspective overlays share the same metric
 * footways, world transforms, and route progress. No web tiles. */
(function (S) {
  'use strict';
  const P = S.HanParks,
    H = S.HanGeo,
    R = S.HanRoute,
    C = S.HanCamera;
  function fit(canvas, w, h) {
    const d = Math.min(2, devicePixelRatio || 1);
    const width = Math.max(1, Math.round(w * d)),
      height = Math.max(1, Math.round(h * d));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const c = canvas.getContext('2d');
    c.setTransform(width / w, 0, 0, height / h, 0, 0);
    c.clearRect(0, 0, w, h);
    return c;
  }
  function create(g) {
    const nodeul = g.nodeul;
    const layer = () => new Path2D();
    const venue = layer(),
      drums = layer(),
      floor = layer(),
      terrace = layer(),
      court = layer(),
      risers = layer(),
      east = layer(),
      lot = layer(),
      parked = layer(),
      canes = layer(),
      galleries = layer();
    const land = layer(),
      coast = layer(),
      wood = layer(),
      paths = layer(),
      bldg = layer(),
      basin = layer(),
      baffles = layer(),
      wells = layer(),
      town = layer();
    const roads = layer(),
      main = layer(),
      deck = layer(),
      rail = layer(),
      small = layer(),
      signs = layer(),
      trees = layer();
    const widths = new Map();
    const riverside = S.HanDistrict.data(g);
    const parks = layer(),
      groves = layer(),
      fields = layer(),
      pool = layer(),
      jetty = layer(),
      trail = layer(),
      bike = layer();
    function ring(path, pts, close = true) {
      path.moveTo(...pts[0]);
      for (let i = 1; i < pts.length; i++) path.lineTo(...pts[i]);
      if (close) path.closePath();
    }
    const shape = (path, id) => ring(path, g.way(id));
    const { banks, far, islands } = S.HanHorizon.land(g);
    for (const bank of [...banks, ...far, ...islands]) ring(land, bank);
    for (const pts of islands) ring(groves, pts);
    for (const [, ...q] of g.data.rails) ring(rail, P.pairs(q, 1), false);
    ring(coast, g.outline);
    ring(venue, S.HanStage.footprint(g));
    for (const id of g.wood) shape(wood, id);
    for (const id of g.lawns) shape(small, id);
    for (const id of g.structures) shape(bldg, id);
    for (const id of nodeul ? [880047957, 880047958] : [872068120]) shape(main, id);
    function rectangle(to, layer, x, z, u, v) {
      ring(
        layer,
        [
          [x, z],
          [u, z],
          [u, v],
          [x, v],
        ].map(to),
      );
    }
    if (nodeul) {
      shape(parks, 285364014);
      shape(fields, 278144934);
      for (const id of [285364015, 285364016, 1037319493]) shape(bldg, id);
      const a = P.nodeulFrame;
      const to = ([u, v]) => {
        const [x, , z] = a.point(u, v, 5);
        return [x, z];
      };
      const rect = (...args) => rectangle(to, ...args);
      for (const [x, z, u, v] of S.HanPavilions.plinth) rect(terrace, x, z, u, v);
      ring(east, S.HanCity.eastPlaza);
      rect(deck, ...S.HanPavilions.forestRoof);
      ring(bldg, S.HanIchon.outline(g));
      shape(lot, 1279933074);
      for (const { x, z, occupied } of S.HanPavilions.eastParking) {
        if (occupied) rect(parked, x - 2.23, z - 0.91, x + 2.23, z + 0.91);
      }
      rect(court, -11.5, -2.5, 11.65, 21.4);
      rect(small, 19, 4.68, 42.5, 20.5);
      const { front, back, blocks } = P.nodeulStand;
      for (const [a, b] of blocks) rect(terrace, front, a, back, b);
      for (const { a, b, x, run } of S.HanPavilions.seatRows(g.ground)) {
        ring(
          risers,
          [
            [x - run / 2, a],
            [x - run / 2, b],
          ].map(to),
          false,
        );
      }
      for (const points of S.HanBridges.rails()) ring(rail, points, false);
    } else {
      shape(deck, 304321897);
      shape(jetty, 828792406);
      for (const pts of S.HanYanghwa.outlines(g)) ring(bldg, pts);
      for (const id of [304321885, 304321893]) shape(basin, id);
      for (const id of [304321896, 304321898]) shape(drums, id);
      const f = P.seonyuFrame;
      const to = ([u, v]) => {
        const [x, , z] = f.point(u, v, 0);
        return [x, z];
      };
      const { lane, paving, portals, bambooBed, pits } = S.HanGarden;
      for (const pit of pits.slice(0, 2)) {
        const { ribs, boxes } = S.HanWetland.cells(pit);
        for (const [u, v, w, l] of ribs) rectangle(to, baffles, u - w / 2, v - l / 2, u + w / 2, v + l / 2);
        for (const [u, v, s] of boxes) rectangle(to, wells, u - s / 2, v - s / 2, u + s / 2, v + s / 2);
      }
      for (const rect of paving) rectangle(to, terrace, ...rect);
      for (const [u, w] of portals) rectangle(to, galleries, u - w / 2, pits[3][1], u + w / 2, pits[3][3]);
      for (const side of [-1, 1]) {
        const centre = lane + side * 3.6;
        rectangle(to, canes, bambooBed[0], centre - 2.18, bambooBed[1], centre + 2.18);
      }
      for (const [i, [x, z, a, b]] of pits.entries()) {
        if (i >= 5) {
          const [px, pz] = to([(x + a) / 2, (z + b) / 2]);
          const arc = (path, r) => {
            path.moveTo(px + r, pz);
            path.arc(px, pz, r, 0, H.tau);
          };
          const rows = S.HanGarden.tiers(i);
          for (const row of rows) arc(risers, row.r);
          arc(floor, i === 5 ? 5.49 : rows[0].r);
        }
        if (i > 1 && i < 5)
          ring(
            i === 2 ? court : wood,
            [
              [x, z],
              [a, z],
              [a, b],
              [x, b],
            ].map(to),
          );
        if (i === 2)
          for (const [u, v] of S.HanGarden.columnsAt) {
            const [px, pz] = to([u, v]);
            signs.moveTo(px + 1, pz);
            signs.arc(px, pz, 1, 0, H.tau);
          }
      }
    }
    for (const { line, code } of riverside.fields)
      ring(code === 9 ? pool : code >= 4 ? fields : code === 3 ? groves : parks, line);
    for (const pts of riverside.docks) ring(jetty, pts);
    for (const { line, code } of riverside.ways) ring(code < 0 ? bike : trail, line, false);
    ring(rail, riverside.subway, false);
    for (const [, , ...q] of g.data.city) ring(town, P.pairs(q, 1));
    for (const b of riverside.towers) ring(town, b.line);
    for (const { w, points } of S.HanHorizon.data(g).values()) {
      if (!widths.has(w)) widths.set(w, layer());
      ring(
        widths.get(w),
        points.map(([x, , z]) => [x, z]),
        false,
      );
    }
    for (const [id, w, ...q] of g.data.roads) {
      if (S.HanHorizon.replaced(g, id)) continue;
      if (!widths.has(Math.abs(w))) widths.set(Math.abs(w), layer());
      ring(widths.get(Math.abs(w)), P.pairs(q, 1), false);
    }
    for (const t of g.tracks) {
      const key = ['deck', 'stairs', 'timber', 'access', 'arch', 'lookout'].includes(t.kind) ? roads : paths;
      ring(
        key,
        t.points.map((q) => [q[0], q[2]]),
        false,
      );
    }
    const rand = H.random(11);
    for (const id of g.wood) {
      const poly = g.way(id),
        [x, z, a, b] = H.bounds(poly);
      for (let u = x; u < a; u += 8)
        for (let v = z; v < b; v += 8) {
          const px = u + rand() * 8,
            pz = v + rand() * 8,
            r = 1.42 + rand() * 4.3;
          if (P.inside([px, pz], poly)) {
            trees.moveTo(px + r, pz);
            trees.arc(px, pz, r, 0, H.tau);
          }
        }
    }
    function draw(c, view, night = false, mini = false, setting = 'park') {
      const { w, h, scale: s } = view;
      const [x, z] = view.project([0, 0, 0]);
      c.save();
      c.fillStyle = night ? '#0b2937' : mini ? '#0c2938' : '#63b1cb';
      c.fillRect(0, 0, w, h);
      c.translate(x, z);
      c.scale(s, s);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const fill = (path, light, dark = light) => {
        c.fillStyle = night ? dark : light;
        c.fill(path);
      };
      const stroke = (path, light, dark, n, pixels = 0) => {
        c.strokeStyle = night ? dark : light;
        c.lineWidth = Math.max(n, pixels / s);
        c.stroke(path);
      };
      if (!mini) {
        c.strokeStyle = night ? '#afd9d90d' : '#a3eced49';
        c.lineWidth = 0.6 / s;
        const spacing = s > 3 ? 20 : s > 0.75 ? 50 : s > 0.4 ? 100 : 200;
        c.beginPath();
        for (let i = Math.floor(-x / s / spacing); i * spacing < (w - x) / s; i++) {
          c.moveTo(i * spacing, -z / s);
          c.lineTo(i * spacing, (h - z) / s);
        }
        for (let i = Math.floor(-z / s / spacing); i * spacing < (h - z) / s; i++) {
          c.moveTo(-x / s, i * spacing);
          c.lineTo((w - x) / s, i * spacing);
        }
        c.stroke();
      }
      fill(land, '#c4d7bb', '#24434a');
      if (!mini) {
        stroke(land, '#e6e5c4', '#629089', 4);
        fill(parks, '#a9cc8e', '#345951');
        fill(groves, '#8ab487', '#224c48');
        fill(fields, '#8fc590', '#284d51');
        stroke(fields, '#dfedca', '#669489', 0.94, 0.6);
        fill(pool, '#76b6c4', '#517884');
        fill(jetty, '#bca58b', '#687677');
        stroke(trail, '#f5ebcf', '#60837d', 2.4, 0.78);
        stroke(bike, '#d18e72', '#98685b', 3.26, 1);
        fill(town, '#aec3b6', '#2d5054');
        for (const [w, p] of widths) stroke(p, '#f3e8d4', '#526974', w);
      }
      stroke(rail, '#9baba6', '#405966', 12);
      stroke(rail, '#ebf0de', '#94b2b6', 1.43);
      c.save();
      c.translate(3, 5);
      fill(coast, '#195d6b52', '#07191f99');
      c.restore();
      stroke(coast, '#fcf8e2', '#adc0b0', 4, mini ? 1.4 : 3);
      fill(coast, '#b2d89e', '#2f6661');
      if (nodeul) fill(terrace, '#e2dccc', '#516263');
      fill(court, '#b9af9e', '#273c44');
      if (nodeul && !mini && view.scale > 1.34) stroke(risers, '#a59986', '#886e5b', 0.31, 0.56);
      fill(small, '#c1de8c', '#47766a');
      fill(wood, '#72b783', '#1e4a43');
      if (!mini) {
        fill(trees, '#41866057', '#437d693f');
        stroke(basin, '#fff1d6', '#afc8b9', 1.62, 1);
        fill(basin, '#65bec0', '#33788b');
        if (nodeul) {
          fill(east, '#d9d2bf', '#4f6263');
          fill(lot, '#acaaa3', '#3a484e');
          if (s > 1.34) fill(parked, '#e3e5d9', '#829ea3');
        }
        if (!nodeul) {
          fill(drums, '#cebc9d', '#76675c');
          stroke(drums, '#fcf1d8', '#d0ccbb', 0.65, 0.53);
          if (s > 1.34) {
            stroke(risers, '#94735b', '#b99875', 0.15, 0.51);
            fill(floor, '#e2ccb1', '#73543d');
          }
        }
        if (!nodeul && s > 1.34) {
          fill(baffles, '#b9c496', '#688b7b');
          stroke(baffles, '#759b7e', '#779789', 0.065, 0.38);
          if (s > 3.7) {
            fill(wells, '#559b9f', '#215b65');
            stroke(wells, '#e9daba', '#b09c80', 0.136, 0.61);
          }
          fill(terrace, '#daba96', '#6a574b');
          fill(canes, '#326848', '#659c70');
          fill(galleries, '#ad9e88', '#819392');
          stroke(galleries, '#f6e5cd', '#adc4c0', 0.18, 0.75);
        }
        fill(signs, '#387855', '#98c182');
        stroke(bldg, '#947e6b', '#73999c', 1, 0.63);
        fill(bldg, '#efcb9b', '#72888b');
      }
      fill(main, '#e2e3d9', '#566675');
      stroke(main, '#eae6d8', '#93a2a6', 1.28, 1);
      fill(deck, '#e2be8d', '#9c9275');
      for (const p of [paths, roads]) {
        stroke(p, mini ? '#698886' : '#948d7796', '#66918b', p === paths ? 4.86 : 6.65, mini ? 1.22 : 3.2);
        stroke(
          p,
          p === paths ? '#f8f9ea' : '#fff6cd',
          p === paths ? '#94b7b0' : '#ffdda8',
          p === paths ? 3.78 : 5.14,
          mini ? 0.62 : 1.55,
        );
      }
      if (setting === 'festival') {
        fill(venue, '#ea9248', '#f9b868');
        stroke(venue, '#903d25', '#ffdda2', 0.46, mini ? 1.7 : 1.4);
      }
      c.restore();
    }
    return { draw };
  }
  function ink(c, view, trial, pose, { mini = false, marker = true, line = true, done = false } = {}) {
    const { path, at } = trial;
    const width = mini ? 2.29 : view.map ? 4.42 : 3.12;
    const first = view.project(path.first.p),
      end = view.project(path.last.p);
    function trace(again) {
      c.beginPath();
      let previous = null;
      const point = (p) => {
        const q = view.project(p);
        if (q && previous) c.lineTo(q[0], q[1]);
        else if (q) c.moveTo(q[0], q[1]);
        previous = q;
      };
      point(path.first.p);
      const seen = new Set();
      for (const s of path.spans) {
        if (again && s.at >= at) break;
        if (seen.has(s.edge) && path.length > 3800) {
          previous = null;
          continue;
        }
        seen.add(s.edge);
        if (!previous) point(R.point(s.edge, s.from).p);
        point(again && s.end > at ? pose.p : R.point(s.edge, s.to).p);
      }
      c.setLineDash([]);
      c.lineCap = c.lineJoin = 'round';
      c.strokeStyle = again ? '#0b5a53' : '#071f2cbb';
      c.lineWidth = width + (mini ? 1.18 : 2.64);
      c.stroke();
      c.strokeStyle = again ? '#48ffd1' : view.map ? '#fff7e1' : '#fdf4c9';
      c.lineWidth = width;
      c.stroke();
      if (!again && !mini) {
        c.setLineDash([2.33, 7.61]);
        c.strokeStyle = view.map ? '#aa5024' : '#e78140';
        c.lineWidth = width * 0.66;
        c.stroke();
        c.setLineDash([]);
      }
    }
    function dot(p, r, k) {
      if (!p) return;
      c.beginPath();
      c.arc(p[0], p[1], r, 0, 2 * Math.PI);
      c.fillStyle = k;
      c.fill();
      c.lineWidth = mini ? 1.3 : 2;
      c.strokeStyle = 'white';
      c.stroke();
    }
    c.save();
    if (line) {
      trace(false);
      if (at > 0) trace(true);
      if (!mini) {
        dot(end, 5.26, '#fe8c46');
        if (at > 2) dot(first, 4.39, '#134f5a');
      }
    }
    if (marker) {
      const here = view.project(pose.p);
      if (here) {
        c.translate(here[0], here[1]);
        c.rotate(pose.yaw - view.yaw);
        if (!mini) {
          c.fillStyle = '#0c272f44';
          c.beginPath();
          c.arc(0, 0, 17, 0, H.tau);
          c.fill();
        }
        const r = mini ? 4.6 : 8;
        c.beginPath();
        c.moveTo(0, -r * 2.43);
        c.lineTo(-r * 0.83, -r * 0.83);
        c.lineTo(r * 0.83, -r * 0.83);
        c.closePath();
        c.fillStyle = '#ffffff';
        c.fill();
        dot([0, 0], r, done ? '#ee793a' : '#11776e');
      }
    }
    c.restore();
  }
  // A viewpoint is not a route waypoint. Frame it with the walker in
  // the inset and use a different symbol from the round destination dot.
  function pinpoint(c, view, vista, mini = false) {
    const [x, y] = view.project(vista.anchor);
    c.save();
    if (vista.visitor?.vessel) {
      c.setLineDash(mini ? [3, 2] : [7, 4]);
      c.beginPath();
      for (const point of vista.visitor.channel) {
        const [a, b] = view.project(point);
        c.lineTo(a, b);
      }
      c.closePath();
      c.strokeStyle = '#ffdc95';
      c.lineWidth = mini ? 1.29 : 2.4;
      c.stroke();
      c.setLineDash([]);
      c.translate(x, y);
      c.rotate(vista.heading);
      const r = mini ? 4.36 : 8.2;
      c.beginPath();
      c.moveTo(1.72 * r, 0);
      c.lineTo(-r, -0.87 * r);
      c.lineTo(-0.65 * r, 0);
      c.lineTo(-r, 0.87 * r);
      c.closePath();
      c.lineWidth = mini ? 1.3 : 1.8;
      c.fillStyle = '#ffac3d';
      c.fill();
      c.strokeStyle = '#fff9dd';
      c.stroke();
      c.restore();
      return;
    }
    c.translate(x, y);
    c.rotate(Math.PI * 0.25);
    const r = mini ? 3.9 : 7.2;
    c.shadowBlur = 5;
    c.shadowColor = '#15343f';
    c.fillStyle = '#ffc767';
    c.fillRect(-r, -r, 2 * r, 2 * r);
    c.strokeStyle = '#fffdec';
    c.lineWidth = mini ? 1.4 : 2;
    c.strokeRect(-r, -r, 2 * r, 2 * r);
    c.restore();
  }
  // Frame the actual polyline including intermediate curves. Keep the
  // overview in the available canvas when a list is docked on its left.
  const extents = new WeakMap();
  function bounds(path) {
    let size = extents.get(path);
    if (!size) {
      let [x, , z] = path.first.p,
        a = x,
        b = z;
      for (const s of path.spans) {
        const [u, , v] = P.mix(s.edge.a.p, s.edge.b.p, s.to);
        x = Math.min(x, u);
        z = Math.min(z, v);
        a = Math.max(a, u);
        b = Math.max(b, v);
      }
      size = { center: [(a + x) * 0.5, 9, (b + z) * 0.5], width: a - x, height: b - z };
      extents.set(path, size);
    }
    return size;
  }
  function overview(g, camera, path, w, h, left = 0, mini = false) {
    const box = bounds(path);
    const width = Math.max(w - left - (mini ? 22 : 128), w * 0.28);
    const height = Math.max(h - (mini ? 22 : h < 530 ? 174 : 295), h * 0.33);
    const px = Math.min(width / (box.width + 12), height / (box.height + 12));
    const scale = Math.min(w / (g.nodeul ? 850 : 910), h / (g.nodeul ? 539 : 618));
    camera.center = box.center.slice();
    camera.zoom = Math.min(px / scale, mini ? 4.4 : 16);
    // Account for the orbit camera's aspect correction and for the
    // foreshortening on the near side of the tilted view.
    const aspect = w / h,
      fov = aspect < 1 ? 0.98 : 0.753;
    const gain = P.clamp(1.39 / aspect, 0.78, 2.28);
    const d = h / (2 * px * Math.tan(fov * 0.5)) + 0.21 * box.height + 18;
    camera.distance = Math.max(184, d) / gain;
  }
  function inset(canvas, g, plan, trial, pose, wide, vista, setting) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const c = fit(canvas, w, h);
    const camera = C.initial(g);
    camera.zoom = wide ? 0.88 : 3.32;
    camera.center = wide ? g.center : pose.p;
    if (wide && trial.arrivals?.length && !vista) overview(g, camera, trial.path, w, h, 0, true);
    if (vista) {
      const p = pose.p,
        q = vista.anchor;
      camera.center = P.mix(p, q, 0.5);
      const s = C.optic(g, camera, pose, w, h, true).scale / camera.zoom;
      const zx = (w - 33) / (Math.abs(p[0] - q[0]) + 220);
      const zy = (h - 33) / (Math.abs(p[2] - q[2]) + 160);
      camera.zoom = Math.min(zx, zy) / s;
    }
    const view = C.optic(g, camera, pose, w, h, true);
    plan.draw(c, view, true, true, setting);
    if (vista) {
      if (!vista.visitor?.vessel) {
        const a = view.project(pose.p),
          b = view.project(vista.anchor);
        c.save();
        c.strokeStyle = '#ffe2a9';
        c.lineWidth = 1.49;
        c.setLineDash([3, 2.8]);
        c.beginPath();
        c.moveTo(a[0], a[1]);
        c.lineTo(b[0], b[1]);
        c.stroke();
        c.restore();
      }
      pinpoint(c, view, vista, true);
    }
    ink(c, view, trial, pose, { mini: true, line: !vista });
  }
  function scale(view) {
    const d = 104 / view.scale;
    const power = 10 ** Math.floor(Math.log10(d));
    const step = ([10, 5, 2, 1].find((m) => m * power <= d) || 1) * power;
    return { length: step * view.scale, metres: +step.toFixed(1) };
  }
  S.HanMap = Object.freeze({ create, ink, fit, scale, inset, pinpoint, overview });
})(globalThis.HWMStudio);
