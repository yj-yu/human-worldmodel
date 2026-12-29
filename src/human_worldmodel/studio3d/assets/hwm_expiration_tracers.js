/* Registered cutaway overlay. Tracers follow the same deformed coordinates
 * as the lung surface. Markers behind the shell remain visible deliberately. */
(function (S) {
  'use strict';
  const R = S.AirwayRoutes,
    clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ink = ['#62e6fb', '#ffcb6b', '#80abff', '#ff9ca6', '#bb9fff'];
  function sprite(color) {
    const image = document.createElement('canvas');
    image.width = image.height = 48;
    const ctx = image.getContext('2d'),
      g = ctx.createRadialGradient(24, 24, 0, 24, 24, 23);
    for (const [k, v] of [
      [0, '#ffffff'],
      [0.16, '#faffff'],
      [0.25, color],
      [0.36, color + 'a0'],
      [0.54, color + '47'],
      [0.78, color + '13'],
      [1, color + '00'],
    ])
      g.addColorStop(k, v);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 48, 48);
    return image;
  }
  // Fine branches are tinted outlines, so the extrapolated geometry is easy
  // to distinguish from the opaque reference bronchi even while zoomed in.
  function detail(ctx, tree, p, zoom, px, selected, moving, cam) {
    const { nodes } = tree;
    const plans = Array.from({ length: 45 }, () => []);
    const maxX = cam.width + 12,
      maxY = cam.height + 12;
    for (let i = S.AirwayData.nodes; i < nodes.length; i++) {
      const a = nodes[i];
      if (selected >= 0 && !(a.mask & (1 << selected))) continue;
      // Reject segments entirely beyond one side of the viewport.
      // Never drop an edge crossing it, including one with two offscreen ends.
      const j = 3 * i,
        k = 3 * a.up;
      if (
        moving &&
        ((p[j] < -12 && p[k] < -12) ||
          (p[j] > maxX && p[k] > maxX) ||
          (p[j + 1] < -12 && p[k + 1] < -12) ||
          (p[j + 1] > maxY && p[k + 1] > maxY))
      )
        continue;
      const lobe = 31 - Math.clz32(a.mask),
        r = a.r;
      const bin = r > 0.66 ? 2 : r > 0.32 ? 1 : 0;
      const depth = p[3 * i + 2] < -30 ? 0 : p[3 * i + 2] > 30 ? 2 : 1;
      plans[lobe + 5 * bin + 15 * depth].push(i);
    }
    ctx.lineCap = moving ? 'butt' : 'round';
    for (let k = 0; k < plans.length; k++) {
      const ids = plans[k];
      if (!ids.length) continue;
      const lod = Math.floor(k / 5) % 3,
        depth = Math.floor(k / 15);
      const thick = [0.29, 0.58, 1.01][lod];
      ctx.lineWidth = Math.max(0.48, thick * zoom) * px;
      ctx.strokeStyle = ink[k % 5];
      ctx.globalAlpha = (0.17 + lod * 0.082 + depth * 0.095) * (selected < 0 ? 0.93 : 1.4);
      ctx.beginPath();
      for (const i of ids) {
        const a = nodes[i],
          j = a.up * 3;
        ctx.moveTo(p[j], p[j + 1]);
        ctx.lineTo(p[3 * i], p[3 * i + 1]);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;
  }
  // Quantize brightness only. Each segment samples the flux-weighted
  // fraction halfway along it, including mixtures from sibling branches.
  function taggedEdges(ctx, transport, p, selected, px, zoom) {
    const { nodes } = transport.tree;
    const groups = [[], [], [], []];
    for (let i = 1; i < nodes.length; i++) {
      if (selected >= 0 && !(nodes[i].mask & (1 << selected))) continue;
      const fraction = transport.section(i, 0.5);
      if (fraction > 0) groups[Math.ceil(4 * fraction) - 1].push(i);
    }
    ctx.save();
    ctx.strokeStyle = '#ffc052';
    for (let q = 0; q < groups.length; q++) {
      if (!groups[q].length) continue;
      ctx.lineWidth = px * clamp((1.6 + q * 0.61) * Math.sqrt(zoom), 1, 7);
      ctx.globalAlpha = 0.21 + q * 0.17;
      ctx.beginPath();
      for (const i of groups[q]) {
        const j = 3 * nodes[i].up;
        ctx.moveTo(p[j], p[j + 1]);
        ctx.lineTo(p[i * 3], p[i * 3 + 1]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function create(canvas) {
    const ctx = canvas.getContext('2d');
    let dots,
      coords,
      scene,
      camera,
      dpr = 1,
      active = -1;
    const cache = [new WeakMap(), new WeakMap()];
    function clear() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      scene = null;
    }
    function draw(
      { cam, calibration, origin, software },
      volume,
      sample,
      selected,
      focus,
      moving,
      fine = false,
      site = null,
    ) {
      const bank = cache[Number(fine)];
      if (!bank.has(calibration)) bank.set(calibration, R.prepare(calibration, fine));
      const tree = (scene = bank.get(calibration)),
        { nodes } = tree;
      const p = (coords = R.project(tree, calibration, volume, cam, origin, coords));
      camera = cam;
      active = selected;
      dots ??= [sprite('#3afcf1'), ...ink.map(sprite), sprite('#ffad2e')];
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      dpr = Math.min(
        moving ? (software ? Math.min(1, Math.sqrt(270000 / Math.max(1, w * h))) : 1) : 2,
        window.devicePixelRatio || 1,
      );
      const W = Math.max(1, Math.round(w * dpr)),
        H = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.setTransform(W / cam.width, 0, 0, H / cam.height, 0, 0);
      ctx.lineJoin = ctx.lineCap = 'round';
      const px = cam.width / Math.max(w, 1),
        zoom = cam.scale / px;
      const { transport } = sample;
      const color = transport || selected < 0 ? '#51fdeb' : ink[selected];
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      if (fine) detail(ctx, tree, p, zoom, px, selected, moving && software, cam);
      {
        ctx.lineWidth = 0.65 * px;
        ctx.strokeStyle = color + (selected < 0 ? '37' : '70');
        ctx.beginPath();
        for (let i = 1; i < S.AirwayData.nodes; i++) {
          const a = nodes[i];
          if (selected >= 0 && !(a.mask & (1 << selected))) continue;
          ctx.moveTo(p[a.up * 3], p[a.up * 3 + 1]);
          ctx.lineTo(p[3 * i], p[3 * i + 1]);
        }
        ctx.stroke();
      }
      if (transport) taggedEdges(ctx, transport, p, selected, px, zoom);
      let anchor = null;
      if (focus > 0 && focus < nodes.length) {
        const list = R.branch(tree, focus);
        const i = focus * 3;
        let x = p[i],
          y = p[i + 1];
        if (site) {
          const L = S.Lung,
            field = L.field(calibration.a, site.x, site.y, site.z, new Float32Array(4));
          const q = L.point(site.x, site.y, site.z, field, 0, L.frame(calibration, volume), []);
          const dx = q[0] - origin[0],
            dy = q[1] - origin[1],
            dz = q[2] - origin[2],
            m = cam.m;
          x = cam.width * 0.5 + cam.scale * (m[0] * dx + m[3] * dy + m[6] * dz);
          y = cam.height * 0.5 - cam.scale * (m[1] * dx + m[4] * dy + m[7] * dz);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(x, y);
          for (const id of site.remaining) ctx.lineTo(p[3 * id], p[3 * id + 1]);
          ctx.lineWidth = 1.45 * px;
          ctx.strokeStyle = '#ffdd9bd0';
          ctx.setLineDash([4 * px, 5 * px]);
          ctx.stroke();
          ctx.restore();
        }
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (const id of list) ctx.lineTo(p[3 * nodes[id].up], p[3 * nodes[id].up + 1]);
        ctx.lineWidth = 4 * px;
        ctx.strokeStyle = '#08192890';
        ctx.stroke();
        ctx.lineWidth = 1.65 * px;
        ctx.strokeStyle = '#ffd38a';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 6.7 * px, 0, Math.PI * 2);
        ctx.fillStyle = '#10203499';
        ctx.fill();
        ctx.lineWidth = 1.5 * px;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 2 * px, 0, 6.284);
        ctx.fillStyle = '#fff4cc';
        ctx.fill();
        anchor = { x: x / px, y: (y * h) / cam.height };
      }
      const trails = [];
      const elapsed = sample.volume,
        flow = transport ? -sample.flow : sample.flow;
      const routes = transport?.tree || tree;
      R.markers(routes, elapsed, selected, (path, d, hit, i) => {
        const { a, b, t } = hit,
          j = a * 3,
          k = b * 3;
        const x = p[j] + (p[k] - p[j]) * t,
          y = p[j + 1] + (p[k + 1] - p[j + 1]) * t;
        if (x < -20 || x > cam.width + 20 || y < -20 || y > cam.height + 20) return;
        const depth = p[j + 2] + (p[k + 2] - p[j + 2]) * t;
        const radius = nodes[a].r + (nodes[b].r - nodes[a].r) * t;
        const size = clamp((0.86 + 0.14 * radius) * Math.sqrt(zoom), 0.95, 4.1) * px;
        const strength = clamp(0.65 + depth / 450, 0.3, 0.96);
        const phase = 1 - (Math.abs(i) % 5) * 0.061;
        const glyph = transport ? (transport.tagged(path.tip, d, i) ? 6 : 0) : selected + 1;
        trails.push({ x, y, d, hit, path, size, strength: strength * phase, glyph });
      }, transport);
      ctx.globalCompositeOperation = 'lighter';
      const sign = flow >= 0 ? 1 : -1;
      const abs = Math.abs(flow);
      if (abs > 0.007) {
        ctx.strokeStyle = color;
        ctx.lineWidth = px * (0.88 + 0.28 * Math.sqrt(zoom));
        ctx.globalAlpha = clamp(0.24 + abs * 0.035, 0.2, 0.57);
        ctx.beginPath();
        for (const a of trails) {
          const { ids } = a.path;
          const amount = transport ? Math.min(0.002, Math.abs(transport.speed) * 0.01) : R.slow * abs * 0.02;
          const end = R.locate(routes.nodes, ids, a.d + sign * amount, !!transport);
          const stop = clamp(end.k, a.hit.k - 4, a.hit.k + 4);
          ctx.moveTo(a.x, a.y);
          for (let k = a.hit.k; k !== stop; k += sign) {
            const j = 3 * ids[sign > 0 ? k + 1 : k];
            ctx.lineTo(p[j], p[j + 1]);
          }
          if (end.k === stop) {
            const j = end.a * 3,
              k = end.b * 3;
            ctx.lineTo(p[j] + (p[k] - p[j]) * end.t, p[j + 1] + (p[k + 1] - p[j + 1]) * end.t);
          }
        }
        ctx.stroke();
      }
      const still = abs < 0.005 ? 0.52 : 1;
      for (const a of trails) {
        const r = a.size * 3.82;
        ctx.globalAlpha = a.strength * still;
        ctx.drawImage(dots[a.glyph], a.x - r, a.y - r, 2 * r, 2 * r);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return { count: trails.length, anchor };
    }
    function pick(x, y, r = 10) {
      if (!scene) return null;
      const f = camera.width / canvas.clientWidth;
      return R.nearest(scene, coords, x * f, (y * camera.height) / canvas.clientHeight, r * f, active);
    }
    return { draw, clear, pick, node: (i) => scene?.nodes[i] };
  }
  S.ExpirationTracers = Object.freeze({ create, ink });
})(globalThis.HWMStudio);
