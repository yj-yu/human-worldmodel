/* Project meal-origin signals on the existing moving body. The six
 * fractions have different denominators. Route accents are directional
 * cues derived from atlas cross sections, never tracked molecules. */
(function (S) {
  'use strict';
  const M = S.BodyResponseMesh,
    P = S.PathwayMesh,
    L = S.OralLabel;
  const sites = [
    { id: 'stomach', name: ['위', 'Stomach'], value: 'stomach', unit: 'g', area: 3, detail: 'preset-digest' },
    {
      id: 'intestine',
      name: ['소장', 'Small bowel'],
      value: 'intestine',
      unit: 'g',
      area: 4,
      detail: 'preset-digest',
    },
    { id: 'blood', name: ['혈중', 'Blood'], value: 'glucose', unit: 'g', area: 11, detail: 'rx-open' },
    {
      id: 'kidneys',
      name: ['요당 생성', 'Excretion'],
      value: 'excreted',
      unit: 'mg/min',
      area: 6,
      detail: 'tu-open',
    },
    {
      id: 'transit',
      name: ['요관 이동', 'In transit'],
      value: 'transit',
      unit: 'mg',
      area: 8,
      detail: 'preset-tract',
    },
    {
      id: 'sample',
      name: ['방광', 'Bladder'],
      value: 'concentration',
      unit: 'mg',
      area: 7,
      detail: 'vo-open',
    },
  ];
  const share = (tag, total) => (total > 1e-10 ? Math.max(0, Math.min(1, tag / total)) : null);
  function values(v, mass, t) {
    const { part, pool, renal } = v.source;
    const sample = renal.voided[t] > 0;
    const marks = [
      part.stomach[t],
      part.intestine[t],
      v.blood[t] / 1000,
      v.excreted[t],
      v.inFlight[t],
      sample ? v.released[t] : v.before[t],
    ];
    const totals = [
      mass.stomach[t],
      mass.intestine[t],
      pool[t] / 1000,
      renal.excreted[t],
      renal.transitMass[t],
      sample ? renal.released[t] : renal.beforeMass[t],
    ];
    return sites.map((_, i) => ({ tag: marks[i], total: totals[i], fraction: share(marks[i], totals[i]) }));
  }
  // Full-day bar and curve values are cheap. Only the current specimen
  // needs a reverse trace and sharp bounds. No quadratic playback loop.
  function observe(source, audit, r = 0) {
    const v = L.solve(source, r),
      { n, renal } = source;
    const days = [],
      series = sites.map(() => ({ peak: 0, high: 0, first: null })),
      voids = [];
    for (let t = 0; t <= n; t++) {
      const row = values(v, audit.mass, t);
      days.push(row);
      for (const [i, q] of row.entries()) {
        const a = series[i];
        a.high = Math.max(a.high, q.total);
        if (q.tag > days[a.peak][i].tag) a.peak = t;
        if (a.first === null && q.tag > 1e-8) a.first = t;
      }
    }
    for (const sample of renal.samples) voids.push(sample.at);
    return { source, v, days, series, voids };
  }
  function build(source, audit, r, without = L.omit(source)) {
    return { ...observe(source, audit, r), without };
  }
  function read(book, t) {
    const { v, without, days } = book;
    return { record: L.frame(v, t), difference: L.difference(v, t, without), row: days[t] };
  }
  function options(row, index, level, pose, natural) {
    const site = sites[index],
      close = level > 1.62;
    const opt = M.options(site.value, {}, close ? 1 : 0, pose);
    if (!close) {
      const trunk = Math.min(level, 1);
      opt.levels = [
        0.43 - 0.26 * trunk,
        0.47 - 0.34 * trunk,
        0.47 - 0.21 * trunk,
        0.1,
        0.99,
        0.56 - 0.32 * trunk,
        0.89,
        0.95,
      ];
      // In a close torso view, isolate the digestive route or urinary
      // tract within the visceral layer to uncover posterior structures.
      if (trunk > 0.6) {
        opt.tractOnly = index >= 3;
        opt.gutMode = index < 2 ? 'route' : null;
        if (index === 2) opt.levels[4] = 0.27;
      }
    }
    if (natural || !row) opt.response = null;
    else {
      const { signals } = opt.response;
      signals.fill(0);
      for (let id = 0; id < 12; id++) signals[4 * id + 3] = Math.min(1, level * 0.4);
      for (let i = 0; i < sites.length; i++) {
        const value = row[i].fraction;
        signals.set(
          [value ?? 0, +(index === i), +(value !== null), Math.min(1, level * 0.25)],
          4 * sites[i].area,
        );
      }
      opt.response.oral = true;
    }
    return opt;
  }
  // Distance parameterize each polyline in 3D, independently of the orbit.
  function resample(line, n = 80) {
    if (line.length < 2) return [];
    const d = [0];
    for (let j = 1; j < line.length; j++) {
      const p = line[j],
        q = line[j - 1];
      d.push(d[j - 1] + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
    let j = 1;
    return Array.from({ length: n + 1 }, (_, i) => {
      const k = (d.at(-1) * i) / n;
      while (j < d.length - 1 && d[j] < k) j++;
      const u = (k - d[j - 1]) / (d[j] - d[j - 1] || 1);
      return line[j - 1].map((x, l) => x + u * (line[j][l] - x));
    });
  }
  let paths;
  function lines() {
    if (paths) return paths;
    const routes = P.routes(S.Body.anatomy());
    paths = Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, resample(v)]));
    return paths;
  }
  function cues(v, t) {
    const { part, label, renal } = v.source;
    const select = t > 0 && part.consumed[t] > part.consumed[t - 1] + 1e-10;
    const meal = t > 0 && label[t] > 1e-7;
    const blood = v.fraction[t];
    const transfer = v.mean[t];
    return [
      ['intake', select ? 1 : 0, 0],
      ['portal', meal ? 1 : 0, 1],
      ['aorta', blood, 2],
      ['left', transfer, 3],
      ['right', transfer, 3],
      ...['downLeft', 'downRight'].map((key) => [key, share(v.inFlight[t], renal.transitMass[t]) || 0, 4]),
    ];
  }
  function dot(ctx, x, y, r, c) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function stroke(ctx, xy, w, c) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let j = 0; j < xy.length; j++) {
      const [x, y] = xy[j];
      if (j) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  function route(ctx, pts, strength, phase, scale) {
    ctx.globalAlpha = 0.52 + 0.48 * Math.sqrt(strength);
    stroke(ctx, pts, scale * 4, '#041628a1');
    stroke(ctx, pts, scale * 1.3, '#ffbd5dbd');
    const length = pts.reduce(
      (d, p, i) => (!i ? 0 : d + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])),
      0,
    );
    const count = Math.max(1, Math.min(7, Math.round(length / (30 * scale))));
    const old = ctx.globalAlpha;
    for (let i = 0; i < count; i++) {
      const u = (phase + i / count) % 1;
      const j = Math.round(u * (pts.length - 1));
      const [x, y] = pts[j];
      ctx.globalAlpha = old * Math.min(1, 12 * u, 12 * (1 - u));
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 8 * scale);
      glow.addColorStop(0, '#fffde3');
      glow.addColorStop(0.22, '#ffcd65cd');
      glow.addColorStop(1, '#ffa52d00');
      dot(ctx, x, y, scale * 8, glow);
      dot(ctx, x, y, scale * 1.35, '#fffce1');
    }
    ctx.globalAlpha = 1;
  }
  function draw(ctx, projection, v, t, index, level, pose, phase, top) {
    const routeMap = lines(),
      volume = v.source.renal.beforeVolume[t];
    const bone = pose?.bones.subarray(0, 8);
    const scale = Math.max(0.76, Math.min(1.7, Math.sqrt(projection.scale / 870)));
    const shift = S.BodyTract.shape(volume);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [key, f, site] of cues(v, t)) {
      if (f <= 1e-7) continue;
      if (level > 0.6 && (index < 2 ? site > 1 : index === 2 ? site !== 2 : site < 2)) continue;
      if (level > 1.62 && index < 4 && site !== index) continue;
      let path = routeMap[key];
      if (!path.length) continue;
      if (key.startsWith('down')) path = P.shifted(path, shift);
      const xy = path.map((p) => {
        const [x, y] = projection.project(bone ? S.ReachRig.point(bone, p) : p);
        return [x, y - top];
      });
      route(ctx, xy, f, (phase + (site + 1) * 0.163) % 1, scale);
    }
  }
  S.OralMap = Object.freeze({ sites, observe, build, read, options, resample, cues, draw, lines, route });
})(globalThis.HWMStudio);
