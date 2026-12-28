/* Projected annotations, length marks and picks use the renderer's
 * orthographic camera. Only the 3D distance uses the unprojected sites. */
(function (S) {
  'use strict';
  const {
    LiverMesh: M,
    LiverDetail: X,
    Math: { Vec3: V, clamp },
  } = S;
  const { abs, min, max, hypot, PI } = Math;
  const accent = '#ffe0a6',
    blood = '#ff9c7e',
    blue = '#9bdcff',
    bile = '#97efc6';
  const isMap = (mode) => mode === 'lobule' || mode === 'vessels';
  function nearest(cam, x, y) {
    if (cam.mode === 'lens') {
      if (S.LiverLens.level(cam.view) >= 3.75) return null;
      const anchor = S.LiverLens.registration(cam.view);
      return nearest(
        {
          ...cam,
          mode: 'lobule',
          scale: cam.scale * 1000,
          project: (p) => {
            const [a, b, d] = cam.project(V.scaleAndAdd(anchor, p, 1000));
            return [a, b, d / 1000];
          },
        },
        x,
        y,
      );
    }
    if (!isMap(cam.mode) || cam.front[2] < 0.21) return null;
    let choice = null,
      best = Infinity;
    M.surface().forEach(({ point }, i) => {
      const [u, v, z] = cam.project(point);
      const d = hypot(x - u, y - v);
      if (d > max(9, cam.scale * 16)) return;
      // Favour the exposed surface if the cut is almost edge-on.
      const score = d - 0.08 * cam.scale * z;
      if (score < best) {
        best = score;
        choice = i;
      }
    });
    return choice;
  }
  function span(sites) {
    if (sites.length !== 2) return null;
    const [a, b] = sites.map((k) => M.surface()[k]);
    return { distance: V.length(V.sub(a.point, b.point)), delta: b.s - a.s };
  }
  function scale(cam) {
    const limit = min(93, cam.w * 0.211) / cam.scale;
    const base = 10 ** Math.floor(Math.log10(limit));
    const unit = base * (limit >= 5 * base ? 5 : limit >= 2 * base ? 2 : 1);
    return { unit, width: unit * cam.scale };
  }
  // Move anatomical labels through the same transforms as the surfaces.
  function lensLabels(cam, c, t, add) {
    const E = S.LiverLens;
    const z = E.level(cam.view);
    const index = E.site(cam.view);
    const mapped = (p) => V.scaleAndAdd(E.registration(cam.view), p, 1000);
    const local = (p) => V.scaleAndAdd(E.cell, p, 1000);
    if (cam.front[2] < 0.18 && z < 15.1) return;
    if (z < 3.82) {
      add(E.cell, t('간세포 #', 'Cell #') + (index + 1), accent, 1);
      add(mapped([0, 0, 25]), t('중심정맥', 'Central vein'), blue, -1);
      if (z < 0.95) add(mapped(M.triad(2)[0]), t('문맥 가지', 'Portal vein'), blue, -1);
    } else if (z < 7.73) {
      add([0, 0, 0], t('글리코겐 과립군', 'Glycogen cluster'), accent, 1);
      add(local([-1.46, 0.43, 2.91]), t('핵', 'Nucleus'), '#e5c7eb', -1);
      add(local([4.94, 3.01, 0.75]), t('미토콘드리아', 'Mitochondrion'), blood, 1);
      add(local([-5.45, -3.19, 0.52]), t('거친면소포체', 'Rough ER'), '#e1ceff', -1);
      if (z < 5.65) add(local([0.25, 9.47, 0.01]), t('담세관', 'Canaliculus'), bile, 1);
    } else if (z < 13.84) {
      add([0, 0, 0], t('α 입자 · 약 100 nm', 'α particle · ~100 nm'), accent, -1);
      if (z > 11.7)
        add(V.scaleAndAdd(E.front(), cam.front, 9), t('β 입자 · 약 20 nm', 'β particle · ~20 nm'), accent, 1);
    } else if (z < 14.88) {
      add(E.front(), t('β 입자 단면', 'β cutaway'), accent, 1);
    } else if (z > 16.12) {
      add(V.add(E.front(), E.fork()), t('α-1,6 분기점', 'α-1,6 branch'), '#ff9f8a', 1);
    } else {
      const translate = (p) => V.add(E.front(), p);
      const lens = { ...cam, mode: 'chain', project: (p) => cam.project(translate(p)) };
      S.GlycogenMesh.labels(lens, { section: c.section && z >= 15.58 }, t, (p, ...args) =>
        add(translate(p), ...args),
      );
    }
  }
  function labels(cam, c, t) {
    const names = [];
    const add = (p, word, color, side = 0) => names.push({ p, word, color, side });
    if (cam.mode === 'lens') lensLabels(cam, c, t, add);
    else if (isMap(cam.mode)) {
      add([0, 0, 25], t('중심정맥', 'Central vein'), blue, -1);
      const triads = M.portals.map((_, i) => M.triad(i));
      // Locate the clearest portal fields in screen coordinates.
      const used = new Set();
      for (const [site, word, color, corner] of [
        [0, t('문맥 가지', 'Portal vein'), blue, [0.72, 0.26]],
        [2, t('담관', 'Bile duct'), bile, [0.81, 0.77]],
        [1, t('간동맥 가지', 'Arteriole'), blood, [0.17, 0.81]],
      ]) {
        if (!c.bile && site === 2) continue;
        let chosen = null,
          best = Infinity;
        for (const [i, row] of triads.entries()) {
          if (used.has(i)) continue;
          const p = row[site],
            pos = [p[0], p[1], 22],
            q = cam.project(pos);
          const s = hypot(q[0] / cam.w - corner[0], q[1] / cam.h - corner[1]);
          if (s < best) {
            best = s;
            chosen = { i, pos };
          }
        }
        if (chosen) {
          used.add(chosen.i);
          add(chosen.pos, word, color, corner[0] > 0.5 ? 1 : -1);
        }
      }
    } else if (cam.mode === 'glycogen' || cam.mode === 'chain') {
      S.GlycogenMesh.labels(cam, { section: c.section, spread: c.glycogen.spread }, t, add);
    } else if (cam.mode === 'sinusoid') {
      if (c.vessels) add(X.sinPoint(-24), t('굴모세혈관', 'Sinusoid'), blood, -1);
      add(X.sinPoint(30, 0.5), t('간세포', 'Hepatocyte'), accent, 1);
      if (c.vessels) add(M.offset(X.sinPoint(28), 0, -3.5, -1), t('쿠퍼세포', 'Kupffer cell'), '#decaff', 1);
      if (c.bile) add(M.offset(X.sinPoint(-14, -0.5), 0, 1, 5), t('담세관', 'Canaliculus'), bile, -1);
    } else {
      if (c.section) {
        add([-1.46, 0.41, 3.24], t('핵', 'Nucleus'), '#f3c7ec', -1);
        add([4.94, 3.01, 0.75], t('미토콘드리아', 'Mitochondrion'), blood, 1);
        add([-5.45, -3.19, 0.52], t('거친면소포체', 'Rough ER'), '#e1ceff', -1);
        add([3.58, -2.6, 0.54], t('글리코겐 과립', 'Glycogen granules'), accent, 1);
      } else add([0, 0, 9.21], t('세포막', 'Cell membrane'), accent, -1);
      if (c.bile) add([0.25, 9.47, 0.01], t('담세관', 'Canaliculus'), bile, 1);
      if (c.vessels) add([-1.32, -9.85, -1.51], t('미세융모', 'Microvilli'), accent, -1);
    }
    return names;
  }
  // Annotations use CSS pixels on screen and the same aspect ratio when saved.
  function annotate(ctx, cam, c, t, { pad = 0, bottom = 0, marks = true } = {}) {
    const { w, h } = cam;
    const small = w < 455 || h < 283;
    const size = small ? 11 : clamp(w / 58, 12, 15);
    const dy = size + 10;
    const boxes = [];
    const visible = ([x, y]) => x >= 5 && x < w - 5 && y > pad + 2 && y < h - bottom - 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.font = '600 ' + size + 'px system-ui,sans-serif';
    ctx.textBaseline = 'middle';
    const spot = (x, y, r, col, stroke = false) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * PI);
      ctx.strokeStyle = ctx.fillStyle = col;
      if (stroke) ctx.stroke();
      else ctx.fill();
    };
    function note(point, word, col, side, rank) {
      const p = cam.project(point);
      if (!visible(p)) return false;
      const tw = Math.ceil(ctx.measureText(word).width + 15);
      const [x, y] = p;
      const offset = small ? 22 : clamp(w * 0.084, 31, 92);
      if (!side) side = x < w * 0.5 ? -1 : 1;
      const minY = pad + 3,
        maxY = h - bottom - dy - 4;
      if (maxY < minY || tw > w - 18) return false;
      for (const dir of [side, -side]) {
        const a = clamp(x + dir * offset - (dir < 0 ? tw : 0), 7, w - 7 - tw);
        const lead = dir < 0 ? a + tw : a;
        for (const z of [-1, 1, -2, 2]) {
          const b = clamp(y + z * dy * 1.29 - dy * 0.5, minY, maxY);
          if (x > a - 3 && x < a + tw + 3 && y > b - 4 && y < b + dy + 4) continue;
          if (boxes.some(([m, n, len]) => a < m + len + 7 && m < a + tw + 7 && Math.abs(n - b) < dy + 5))
            continue;
          if (!rank && side !== dir && abs(lead - x) > w * 0.46) continue;
          boxes.push([a, b, tw]);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(lead - dir * 9, b + dy * 0.5);
          ctx.lineTo(lead, b + dy * 0.5);
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#0c0f1e88';
          ctx.stroke();
          ctx.lineWidth = 1.1;
          ctx.strokeStyle = col;
          ctx.stroke();
          spot(x, y, 3.9, '#080e1d');
          spot(x, y, 2.46, col);
          ctx.beginPath();
          ctx.roundRect(a, b, tw, dy, 6);
          ctx.fillStyle = '#0f1728e8';
          ctx.fill();
          ctx.lineWidth = 0.92;
          ctx.strokeStyle = col + '91';
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.fillText(word, a + 7.5, b + dy / 2 + 0.5);
          return true;
        }
      }
      return false;
    }
    if (isMap(cam.mode)) {
      const rows = c.sites.map((i) => M.surface()[i]);
      const p = rows.map((m) => cam.project(m.point));
      if (rows.length === 2) {
        ctx.beginPath();
        ctx.moveTo(p[0][0], p[0][1]);
        ctx.lineTo(p[1][0], p[1][1]);
        ctx.strokeStyle = '#0a0b16';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.setLineDash([5, 3]);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.9;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      for (const [i, m] of rows.entries()) {
        if (!visible(p[i])) continue;
        const r = clamp(12 * cam.scale, 7, 34);
        ctx.lineWidth = 4;
        spot(p[i][0], p[i][1], r, '#150c1999', true);
        ctx.lineWidth = 1.7;
        spot(p[i][0], p[i][1], r, accent, true);
        note(m.point, (c.measure ? (i ? 'B · ' : 'A · ') : '') + 'S ' + m.s.toFixed(2), accent, 0, true);
      }
    }
    if (marks && h > 168 && cam.front[2] > 0.12) {
      const limit = (small ? 3 : 6) - (c.measure ? 1 : 0);
      for (const d of labels(cam, c, t)) {
        if (boxes.length >= limit) break;
        note(d.p, d.word, d.color, d.side, false);
      }
    }
    return boxes;
  }
  function screen(canvas, cam, c, t, options) {
    const ratio = clamp(window.devicePixelRatio || 1, 1.5, 2.5);
    canvas.width = Math.round(cam.w * ratio);
    canvas.height = Math.round(cam.h * ratio);
    const ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / cam.w, canvas.height / cam.h);
    annotate(ctx, cam, c, t, options);
  }
  S.LiverScope = Object.freeze({ isMap, nearest, span, scale, labels, annotate, screen });
})(globalThis.HWMStudio);
