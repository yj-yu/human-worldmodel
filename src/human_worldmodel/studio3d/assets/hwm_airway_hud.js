/* Paint registration cues in CSS pixels so motion quality never shifts a
 * pin or pointer target. The range is an optical ray, not tissue thickness. */
(function (S) {
  'use strict';
  const T = S.AirwayTravel,
    P = S.AirwayProbe;
  function forks(graph, { path, d }, cam, exam, w, h, focal, box) {
    const link = graph.junction(path, d);
    const hints = [];
    if (!link || link.at.distance - d > 6 * link.at.r + 3) return { link, hints };
    for (const item of link.branches) {
      let found = null;
      const r = link.at.r;
      for (const amount of [1.98, 1.42, 1, 0.64, 0.36]) {
        const station = T.station(item.route, link.at.distance + amount * r);
        const p = T.project(cam, station.point);
        if (!(p.z > 0.25)) continue;
        const x = w * 0.5 + p.x * focal,
          y = h * 0.5 + p.y * focal;
        if (x < 24 || x > w - 24 || y < Math.min(65, 0.37 * h) || y > h - Math.min(64, 0.37 * h)) continue;
        if (box && x > box.left - 24 && y < box.bottom + 20) continue;
        if (!exam.visible(cam, p)) continue;
        found = { x, y };
        break;
      }
      hints.push(found);
    }
    const [a, b] = hints;
    if (a && b && Math.hypot(b.x - a.x, b.y - a.y) < 44) hints.length = 0;
    return { link, hints };
  }
  function pin(ctx, x, y, label) {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 4.7, 0, 2 * Math.PI);
    ctx.strokeStyle = '#0b2032';
    ctx.fillStyle = '#fdd492';
    ctx.fill();
    ctx.stroke();
    ctx.font = 'bold 13px system-ui';
    ctx.lineWidth = 3;
    ctx.strokeText(label, 7, -6);
    ctx.fillText(label, 7, -6);
    ctx.restore();
  }
  function reticle(ctx, w, h) {
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.moveTo(5, 0);
      ctx.lineTo(11, 0);
      ctx.rotate(Math.PI / 2);
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.75;
    ctx.strokeStyle = '#02132773';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#fff5e2d9';
    ctx.stroke();
    ctx.restore();
  }
  function draw(canvas, graph, map, nav, cam, exam, full, focal, moving) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const ratio = Math.min(moving ? 1 : 2, Math.sqrt(1700000 / (w * h)), window.devicePixelRatio || 1);
    const W = Math.max(1, Math.round(w * ratio)),
      H = Math.max(1, Math.round(h * ratio));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.setTransform(W / w, 0, 0, H / h, 0, 0);
    const center = exam.hit(cam, cam.front);
    const pins = nav.pins.map((mark, i) => {
      const q = P.project(cam, mark);
      const x = 0.5 * w + q.x * focal,
        y = 0.5 * h + q.y * focal;
      const visible =
        x >= 0 && y >= 0 && x <= w && y <= h && exam.visible(cam, q, full === mark.full ? 0.06 : 0.5);
      return { x, y, visible, label: 'AB'[i] };
    });
    let span = null;
    if (pins.length === 2) {
      const [a, b] = pins;
      span = P.span(...nav.pins, cam.transform);
      if (a.visible && b.visible && !nav.minimal) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0c1727aa';
        ctx.stroke();
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#ffdf98';
        ctx.stroke();
        ctx.restore();
      }
    }
    if (!nav.minimal) reticle(ctx, w, h);
    for (const a of pins) if (a.visible && !nav.minimal) pin(ctx, a.x, a.y, a.label);
    const box = nav.minimal ? null : map.draw(ctx, cam, nav.path, w, h);
    ctx.restore();
    const branch = forks(graph, nav, cam, exam, w, h, focal, box);
    return { cam, full, pins, span, range: center?.range, patch: center?.patch, w, h, focal, ...branch };
  }
  S.AirwayHUD = Object.freeze({ draw });
})(globalThis.HWMStudio);
