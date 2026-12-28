/* One orthographic camera, in nanometres. Every level is registered to the
 * chosen cell in the synthetic lobule. Subcellular geometry is illustrative,
 * not an observation or a measure of the number of molecules in that cell. */
(function (S) {
  'use strict';
  const {
    LiverMesh: D,
    LiverDetail: X,
    GlycogenMesh: G,
    MicroMesh: M,
    Math: { Vec3: V, clamp },
  } = S;
  const { sin, cos, sqrt, log2, hypot, max, min } = Math;
  const { K, draw, tau, random, offset, lerp } = D;
  const origin = [0, 0, 0];
  const unit = 1000;
  const granule = [3620, -2610, 1320]; // exposed patch of hepatocyte cytoplasm
  const cell = V.scale(granule, -1);
  const front = () => G.rosette()[32].p;
  // A visible α-1,6 branch on a primary chain after the anterior cut.
  const fork = () => G.chains()[153].path[18];
  const defaultSite = 1323;
  const stops = [0, 5.34, 9.13, 13.34, 15.59];
  const limit = 17.3;
  const level = (v) => clamp(log2(v.zoom), 0, limit);
  const site = (v) => (Number.isInteger(v.site) && D.surface()[v.site] ? v.site : defaultSite);
  const index = (z) => (z < 3.75 ? 0 : z < 7.55 ? 1 : z < 11.33 ? 2 : z < 14.49 ? 3 : 4);
  function fade(a, b, z) {
    const f = clamp((z - a) / (b - a), 0, 1);
    return f * f * (3 - 2 * f);
  }
  function registration(v) {
    return V.scaleAndAdd(cell, D.surface()[site(v)].point, -unit);
  }
  function frame(v, [, span, minWidth]) {
    const z = level(v),
      h = span / v.zoom;
    // Pull the selected cell to the optical axis early enough to keep even
    // a cell at a corner of the lobule in sight throughout the move.
    const start = offset(registration(v), 0, 0, -39000);
    const macro = lerp(cell, start, 2 ** (-2.8 * z) * (1 - fade(1, 3.25, z)));
    const cyto = lerp(macro, origin, fade(5.34, 7.38, z));
    const levelAim = lerp(cyto, front(), fade(13.24, 15.24, z));
    const aim = z > 15.59 ? V.scaleAndAdd(levelAim, fork(), fade(15.59, 17.3, z)) : levelAim;
    // Limit depth quantisation at the molecular end. Scale the depth of field
    // with the field of view, rather than using microns at every setting.
    const focus = 36 * (1 - fade(13.24, 15.1, z)) + 2.3 * fade(13.24, 15.1, z) - 2.3 * fade(15.59, 17.3, z);
    const fit = v.fit || 1;
    return [aim, span / fit, minWidth / fit, max(3000, 2.15 * h), focus];
  }
  function nested(mesh, center, scale = 1, tint = 0, omit = null) {
    const item = draw(mesh, tint);
    Object.assign(item.pose, { center, scale, omit });
    return item;
  }
  // A fixed neighbourhood of alpha particles. Keep a clear cone in front of
  // the particle on the optical axis, and leave gaps between neighbours.
  function neighbourhood() {
    const rand = random(156930);
    const row = [];
    for (let i = 0; i < 3200 && row.length < 196; i++) {
      const a = rand() * tau,
        r = 88 + 820 * sqrt(rand()),
        size = 0.61 + 0.5 * rand();
      const p = [r * cos(a), r * sin(a), -55 - 0.51 * r + rand() * 185];
      if (p[2] > -0.22 * r || r < 127 * size) continue;
      if (row.some((q) => V.distance(p, q.p) < 55 * (q.size + size))) continue;
      row.push({ p, size, phase: rand() * tau });
    }
    return row.sort((a, b) => V.length(a.p) - V.length(b.p));
  }
  let neighbours;
  const patch = () => (neighbours ??= neighbourhood());
  function granules(near) {
    const b = M.builder(),
      rand = random(9271);
    for (const q of near ? patch().slice(0, 28) : patch().slice(28)) {
      const { p, size, phase } = q,
        c = cos(phase),
        s = sin(phase);
      for (const {
        p: [x, y, z],
        r,
        i,
      } of G.rosette()) {
        const v = offset(p, size * (x * c - y * s), size * (y * c + x * s), size * z);
        const tone = 0.81 + rand() * 0.22;
        b.sphere(i % 5 === 0 ? K.residue : K.glycogen, v, r * size, tone);
      }
    }
    return b.finish();
  }
  function floor(low) {
    const b = M.builder();
    b.patch(low ? 38 : 69, low ? 38 : 69, (u, v) => {
      const x = (u - 0.5) * 3560,
        y = (v - 0.5) * 3560;
      const rib = Math.sin((x + 0.38 * y) / 39 + 1.5 * Math.cos(y / 104)) + 0.6 * Math.cos((x - y) / 58);
      const h = 48 * rib + 140 * cos(0.003 * x) * sin(0.004 * y);
      return [[x, y, -778 + h - 0.00023 * (x * x + y * y)], K.er, 0.49 + 0.047 * rib, v];
    });
    return b.finish();
  }
  // Local smooth ER winds below the patch. The paths remain fixed in space
  // while the camera moves. There is no random regeneration on a size change.
  function cisterns(low) {
    const b = M.builder(),
      rand = random(347);
    for (let i = 0; i < 19; i++) {
      const a = rand() * tau;
      const d = 215 + rand() * 975;
      const path = D.each(low ? 22 : 40, (u) => {
        const x = (u - 0.5) * 1940,
          y = d + 87 * cos(i + u * 10) + 41 * sin(i * 4 + u * 19);
        return [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a), -410 - 360 * undulation(u, i) - 37 * i];
      });
      M.line(
        b,
        K.cistern,
        path,
        (u) => 26 + 4.5 * sin(10 * u - i),
        low ? 7 : 13,
        0.63 + 0.37 * rand(),
        true,
        0.71,
      );
      if (i % 3 === 0) continue;
      for (let j = 0; j < path.length; j += low ? 2 : 1) {
        const p = path[j];
        M.ball(
          b,
          K.thread,
          offset(p, 8 * cos(i + 2 * j), 7 * sin(j), 20),
          10 + 3 * rand(),
          low ? 5 : 7,
          low ? 3 : 5,
          0.64 + 0.35 * rand(),
        );
      }
    }
    for (let i = 0; i < (low ? 160 : 465); i++) {
      const a = rand() * tau,
        d = 90 + Math.pow(rand(), 0.77) * 977;
      const p = [d * cos(a), d * sin(a), -20 - 0.32 * d + rand() * 385 - 200];
      const r = 1.5 + rand() ** 2 * 8.6;
      b.sphere(i % 17 ? K.solute : K.lipid, p, r, 0.58 + 0.34 * rand());
    }
    return b.finish();
    function undulation(u, i) {
      return 0.54 + 0.26 * sin(11 * u + i * 3) + 0.16 * cos(u * 17 + i * 7);
    }
  }
  function coarseParticle() {
    const b = M.builder();
    for (const q of G.rosette()) b.sphere(K.glycogen, q.p, q.r, 1.2);
    return b.finish();
  }
  function layers(store, v, c, low) {
    const z = level(v),
      tone = 1 + (c.glycoTone || 0),
      all = [];
    const cache = (store.lens ??= {});
    if (z < 7.45) {
      const a = (store.lobule ??= D.lobule(low)),
        p = registration(v),
        i = site(v);
      const zone = a.plates.cells[i].zone;
      all.push(nested(a.base, p, unit));
      a.plates.meshes.forEach((m, k) =>
        all.push(nested(m, p, unit, 0, k === zone ? a.plates.spans[i] : null)),
      );
      all.push(nested(a.trunks, p, unit));
    }
    if (z < 9.94) {
      const d = (store.cell ??= X.cell(low));
      all.push(nested(d.cut, cell, unit));
      all.push(nested(d.cytoplasm, cell, unit, tone, d.cytoplasm.focusPatch));
      if (z < 6.88) {
        all.push(nested(d.villi, cell, unit), nested(d.bile, cell, unit));
      }
    }
    if (z > 2.84 && z < 11.9) {
      all.push(draw((cache.far ??= granules(false)), tone));
      all.push(draw((cache.cisterns ??= cisterns(low))));
    }
    if (z > 2.84 && z < 14.5) all.push(draw((cache.floor ??= floor(low))));
    if (z > 6.34) all.push(draw((cache.back ??= G.backdrop(low))));
    if (z > 3.2 && z < 14.16) all.push(draw((cache.near ??= granules(true)), tone));
    if (z < 8.38) {
      if (z > 3.2) all.push(draw((cache.coarse ??= coarseParticle()), tone));
      return all;
    }
    const alpha = G.layers(store, { mode: 'glycogen' }, { glycoTone: c.glycoTone }, low);
    // Cut away the surface of this beta particle in its own coordinates.
    // Display the branches in situ as the surface opens, never by scaling a
    // flat image or by interpolating between unrelated camera projections.
    const peel = fade(13.72, 15.28, z);
    const focus = front();
    for (const [i, q] of G.rosette().entries()) {
      const particle = alpha[i + 1];
      if (q.p === focus) {
        if (peel >= 1) continue;
        if (peel > 0) particle.pose.clipAt = 14 - 28 * peel;
      } else {
        // Clear the optical path by moving the surrounding units, keeping
        // their diameters, the chosen centre and all its branch points fixed.
        const t = fade(13.78, 15.68, z);
        const ray = V.sub(q.p, focus);
        const p = V.scaleAndAdd(q.p, ray, 1.2 * t);
        const shift = (52 * fade(14.18, 15.66, z)) / max(hypot(ray[0], ray[1]), 0.1);
        particle.pose.center = offset(p, ray[0] * shift, ray[1] * shift, 0);
      }
      all.push(particle);
    }
    if (peel > 0) {
      const molecule = G.layers(store, { mode: 'chain' }, { glycoTone: c.glycoTone, section: false }, low);
      const [, core, back, surface] = molecule;
      core.pose.center = back.pose.center = surface.pose.center = focus;
      all.push(core, back);
      const cut = c.section ? fade(15.04, 15.58, z) : 0;
      if (cut < 1) {
        if (cut) surface.pose.clipAt = 12 - 24 * cut;
        all.push(surface);
      }
    }
    return all;
  }
  S.LiverLens = Object.freeze({
    defaultSite,
    stops,
    limit,
    index,
    site,
    level,
    registration,
    cell,
    granule,
    front,
    fork,
    frame,
    patch,
    layers,
  });
})(globalThis.HWMStudio);
