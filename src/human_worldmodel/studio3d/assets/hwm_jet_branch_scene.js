/* Matched cameras for two forward solves. Concentration and inventory
 * lines describe the bladder, including both sides of each withdrawal.
 * The cup, with its actual withdrawn fraction, is reported separately. */
(function (S) {
  'use strict';
  const D = S.JetDraw,
    arms = ['a', 'b'],
    ink = ['#74ecdb', '#ffc27c'];
  const metrics = {
    glucose: { names: ['혈당', 'Blood glucose'], unit: 'mg/dL', digits: 1, index: 2, mode: 'circulation' },
    stomach: {
      names: ['위 표식', 'Stomach mark'],
      unit: 'g',
      scale: 0.001,
      digits: 2,
      index: 0,
      mode: 'digest',
    },
    intestine: {
      names: ['소장 표식', 'Bowel mark'],
      unit: 'g',
      scale: 0.001,
      digits: 2,
      index: 1,
      mode: 'digest',
    },
    blood: {
      names: ['혈중 표식', 'Blood mark'],
      unit: 'g',
      scale: 0.001,
      digits: 2,
      index: 2,
      mode: 'circulation',
    },
    formed: { names: ['누적 요당 생성', 'Glucose excreted'], unit: 'mg', digits: 2, index: 3, mode: 'tract' },
    volume: { names: ['방광 부피', 'Bladder volume'], unit: 'mL', digits: 1, index: 5, mode: 'tract' },
    stored: { names: ['방광 포도당', 'Bladder glucose'], unit: 'mg', digits: 2, index: 5, mode: 'tract' },
    storedDl: {
      names: ['방광 농도', 'Bladder concentration'],
      unit: 'mg/dL',
      digits: 2,
      index: 5,
      mode: 'tract',
    },
  };
  function number(v, n = 2, sign = false) {
    if (v == null) return '—';
    const u = Math.abs(v);
    const s =
      u !== 0 && u < Math.pow(10, -n)
        ? sign || v < 0
          ? u < 1e-4
            ? u.toExponential(0)
            : u.toPrecision(1)
          : '<' + Math.pow(10, -n).toFixed(n)
        : u >= 1000
          ? String(Math.round(u))
          : u.toFixed(n);
    return (v < 0 ? '−' : sign && v > 0 ? '+' : '') + s;
  }
  function values(key, series) {
    const metric = metrics[key],
      scale = metric.scale || 1;
    const read = (q) => (q[key] == null ? null : q[key] * scale);
    const format = (q, sign = false) => number(read(q), metric.digits, sign);
    let low = Infinity,
      high = 0;
    for (const p of series)
      for (const k of arms) {
        const v = read(p[k]);
        if (v != null) {
          low = Math.min(low, v);
          high = Math.max(high, v);
        }
      }
    const step = high === 0 ? 1 : 10 ** (Math.floor(Math.log10(high)) - 1);
    const top = Math.max(step, Math.ceil(high / step) * step);
    const bottom = key === 'glucose' ? Math.max(0, Math.floor((low - 5) / 5) * 5) : 0;
    const position = (q) => {
      const value = read(q);
      return value == null ? null : D.clip((value - bottom) / (top - bottom), 0, 1);
    };
    const ticks = step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step)));
    return { ...metric, format, key, top, bottom, ticks, position };
  }
  function chart(canvas, series, metric, pin, now, time, origin) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 100 || h < 37) return;
    const c = D.init(canvas, w, h),
      { top, bottom, ticks, position } = metric;
    c.font = '500 11px system-ui,sans-serif';
    const labels = [bottom.toFixed(ticks), top.toFixed(ticks)];
    const start = 9 + Math.ceil(Math.max(...labels.map((s) => c.measureText(s).width)));
    const span = w - start - 12,
      from = 9,
      height = h - from - 22;
    const end = series.at(-1).t;
    const x = (t) => start + (span * t) / end,
      y = (v) => from + height * (1 - v);
    const left = start + 'px';
    if (canvas.parentElement.style.getPropertyValue('--jb-gutter') !== left)
      canvas.parentElement.style.setProperty('--jb-gutter', left);
    const line = (x0, y0, x1, y1, color) => {
      c.strokeStyle = color;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    };
    c.fillStyle = '#9dbccf';
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    for (const v of [0, 1]) {
      line(start, y(v), w - 12, y(v), '#315268');
      c.fillText(labels[v], start - 7, y(v));
    }
    const ticksX = Math.max(2, Math.min(8, Math.floor(span / 94)));
    for (let j = 0; j <= ticksX; j++) {
      const t = Math.round(((end / 60) * j) / ticksX) * 60;
      line(x(t), from, x(t), y(0) + 3, '#203a4d');
      c.textAlign = j === ticksX ? 'right' : j === 0 ? 'left' : 'center';
      c.fillText(time(t).slice(0, 5), x(t), h - 8);
    }
    for (const row of series) {
      if (row.a.kind === 'cup') {
        const p = x(row.t);
        c.fillStyle = '#899fc7';
        c.beginPath();
        c.moveTo(p - 4, 0);
        c.lineTo(p + 4, 0);
        c.lineTo(p, 6);
        c.closePath();
        c.fill();
      }
    }
    if (origin > 0) line(x(origin), from, x(origin), y(0), '#82eca44a');
    c.setLineDash([3, 4]);
    line(x(pin.t), 0, x(pin.t), y(0), '#b7c5ed');
    for (const [i, k] of arms.entries()) {
      c.setLineDash(i ? [6, 4] : []);
      c.strokeStyle = ink[i];
      c.lineWidth = 2;
      c.beginPath();
      let gap = true;
      for (const p of series) {
        const v = position(p[k]);
        if (v === null) {
          gap = true;
          continue;
        }
        if (gap) c.moveTo(x(p.t), y(v));
        else c.lineTo(x(p.t), y(v));
        gap = false;
      }
      c.stroke();
    }
    c.setLineDash([]);
    const px = x(now.t);
    line(px, 0, px, y(0) + 4, '#e4edff');
    for (const [i, k] of arms.entries()) {
      const v = position(now[k]);
      if (v == null) continue;
      c.beginPath();
      c.arc(px, y(v), i ? 3.2 : 5.4, 0, 2 * Math.PI);
      c.lineWidth = 1.2;
      c.strokeStyle = '#081624';
      c.fillStyle = ink[i];
      c.fill();
      c.stroke();
    }
  }
  function signal(metric, q, level, pose) {
    // In the atlas the blue-to-amber ramp takes a square root. Square
    // the common linear coordinate so the legend maps directly to data.
    const amount = metric.position(q);
    const row = S.OralMap.sites.map((_, i) => ({
      fraction: i === metric.index && amount !== null ? amount * amount : null,
    }));
    const { response } = S.OralMap.options(row, metric.index, level, pose, false);
    // A missing concentration has neither a colour nor a selected rim.
    if (amount === null) response.signals[4 * S.OralMap.sites[metric.index].area + 1] = 0;
    return response;
  }
  function project(cam, renderer, metric, q, pose) {
    const site = S.OralMap.sites[metric.index].area;
    const part = renderer.find(S.BodyResponseMesh.sites[site][1]);
    return cam.project(S.BodyTract.center(part, q.volume, pose, S.ReachRig));
  }
  // Position the readouts on the projected moving organs. Side labels
  // disappear before they would obscure the structure they refer to.
  function labels(c, body, cam, q, pose, i, w, h, current, t, open) {
    if (w < 317 || h < 268 || body.view.zoom > 1.37) return;
    const labelWidth = Math.min(122, Math.floor(0.3 * w));
    const radius = labelWidth / 2;
    const inset = radius + Math.max(9, 0.067 * w);
    const chosen = (k) => (metrics[current.key].mode === metrics[k].mode ? current.key : k);
    const keys = [chosen('glucose'), chosen('stomach'), chosen('volume')];
    c.save();
    c.translate(i * w, 0);
    for (const [j, key] of keys.entries()) {
      const field = metrics[key],
        active = key === current.key;
      const [x, y] = project(cam, body.renderer, field, q, pose);
      const right = j === 1;
      const ax = right ? w - inset : inset,
        ay = h * [0.19, 0.4, 0.665][j];
      if (x < 10 || x > w - 10 || y < 13 || y > h - 13 || Math.abs(x - ax) < radius + 22) continue;
      const edge = right ? ax - radius : ax + radius;
      const value =
        q[key] == null ? '—' : number(q[key] * (field.scale ?? 1), field.digits) + ' ' + field.unit;
      const color = ink[i];
      c.lineWidth = 1;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.strokeStyle = color + (active ? 'b2' : '76');
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(edge + (x - edge) * 0.33, ay);
      c.lineTo(edge, ay);
      c.stroke();
      if (!active) {
        c.beginPath();
        c.arc(x, y, 3.5, 0, 2 * Math.PI);
        c.fillStyle = color;
        c.fill();
        c.strokeStyle = '#082436';
        c.stroke();
      }
      c.fillStyle = active ? '#0e293deb' : '#0a2030df';
      c.strokeStyle = active ? color + '92' : '#31516b';
      c.beginPath();
      c.roundRect(ax - radius, ay - 23, labelWidth, 46, 9);
      c.fill();
      c.stroke();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '520 11.5px system-ui,sans-serif';
      c.fillStyle = active ? '#eefaff' : '#bdd6e6';
      c.fillText(t(...field.names), ax, ay - 8.4, labelWidth - 10);
      c.font = '650 14px system-ui,sans-serif';
      c.fillStyle = color;
      c.fillText(value, ax, ay + 8.6, labelWidth - 9);
      const inspect = () => open(key, field.mode);
      for (const dx of [-1, 0, 1]) body.hits.push({ x: i * w + ax + dx * (radius - 18), y: ay, inspect });
      body.hits.push({ x: i * w + x, y, inspect });
    }
    c.restore();
  }
  function mark(c, device, cam, metric, q, pose, i, w, h) {
    const [x, y] = project(cam, device.renderer, metric, q, pose);
    if (x < 0 || x > w || y < 0 || y > h) return;
    c.save();
    c.translate(i * w, 0);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    const hue = ink[i],
      size = D.clip(w * 0.027, 6, 11);
    const p = metric.position(q);
    c.lineWidth = 1.15;
    c.fillStyle = '#04111eac';
    c.strokeStyle = '#b3d2e8ad';
    c.beginPath();
    c.arc(x, y, size, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    if (p !== null) {
      c.beginPath();
      c.arc(x, y, size, -Math.PI / 2, Math.PI * (2 * p - 0.5));
      c.strokeStyle = hue;
      c.lineWidth = 2.5;
      c.stroke();
      c.beginPath();
      c.arc(x, y, 2, 0, Math.PI * 2);
      c.fillStyle = hue;
      c.fill();
    }
    c.restore();
  }
  // A meal edit can change all labels while the articulated skin,
  // lungs, heart and bladder stay put. Compare the complete walking
  // pose, not just its time. Never reuse a hand or prop animation.
  function samePose(a, b) {
    if (!a || !b) return a === b;
    if (a.props || b.props || a.gesture || b.gesture) return false;
    const same = (u, v) => u === v || (u && v && u.length === v.length && u.every((x, i) => x === v[i]));
    return (
      a.running === b.running &&
      a.activity === b.activity &&
      same(a.bones, b.bones) &&
      same(a.signal, b.signal)
    );
  }
  function sameBody(a, b) {
    if (!a) return false;
    if (a.swallowFrame || b.swallowFrame) return a === b;
    return (
      a.state.beat === b.state.beat &&
      a.state.breath === b.state.breath &&
      a.state.tidal === b.state.tidal &&
      samePose(a.pose, b.pose)
    );
  }
  function create({ body, view, home, motion, shadows }, t, select) {
    let variant, other, last, painted, priorLeft, priorRight;
    const views = {};
    function render(pair, m, now, layer, map, moving, eating = null) {
      const w = body.host.clientWidth / 2,
        h = body.host.clientHeight;
      if (w < 35 || h < 45) return;
      body.view = views[layer] ??= home(layer);
      const { x, y, zoom, yaw, pitch } = body.view;
      const key = [
        pair,
        !!eating,
        m,
        now.t,
        now.after,
        layer,
        map,
        moving,
        w,
        h,
        x,
        y,
        zoom,
        yaw,
        pitch,
        devicePixelRatio,
        body.revision,
      ];
      if (last && key.every((x, i) => last[i] === x)) return;
      last = key;
      if (!eating && variant !== pair.b.run) {
        variant = pair.b.run;
        other = pair.a.run === variant ? motion : S.LiveMotion.compile(variant);
      }
      const a = eating?.a ?? motion.frame(now.t),
        b = eating?.b ?? (other === motion ? a : other.frame(now.t));
      const left = sameBody(priorLeft, a) ? priorLeft : a;
      const right = sameBody(left, b) ? left : sameBody(priorRight, b) ? priorRight : b;
      priorLeft = left;
      priorRight = right;
      const whole = layer === 'state';
      const oral = layer === 'mouth';
      const close = layer === 'bite';
      const snapshot = ({ pose, state, swallowFrame }, q) => ({
        pose,
        liveMotion: true,
        immutablePose: true,
        beat: state.beat,
        breath: state.breath,
        tidal: state.tidal,
        highDetail: !moving,
        reveal: whole || close,
        swallowFrame,
        levels: oral ? [0, 0, 0, 0, 1, 0, 0, 0] : S.Body.presets[close ? 'state' : layer],
        bladder: q.volume,
        gutMode: layer === 'digest' ? 'route' : null,
        tractOnly: layer === 'tract',
        response: map ? signal(m, q, whole ? 0 : 1, pose) : null,
      });
      const camera = (row) => {
        const cam = view(body.view, w, h, row.pose, { inspect: true });
        // A tall phone has room for the mouth at a larger scale. Leave
        // space by the lips for the entering food in the default profile.
        if (oral && h > w) {
          const narrow = Math.min(1, (h / w - 1) * 1.3);
          cam.zoom *= 1 + 0.34 * narrow;
          cam.x += Math.sin(cam.yaw) * 0.014 * narrow;
        }
        return cam;
      };
      body.hits = [];
      const leftCamera = camera(left);
      const geometry = [
        left,
        right,
        now.a.volume,
        now.b.volume,
        layer,
        moving,
        w,
        h,
        x,
        y,
        zoom,
        yaw,
        pitch,
        devicePixelRatio,
        body.revision,
      ];
      if (map) geometry.push(m.index, m.position(now.a), m.position(now.b));
      if (oral) geometry.push(left.swallowFrame.revision, right.swallowFrame.revision);
      if (!painted || painted.length !== geometry.length || geometry.some((v, i) => painted[i] !== v)) {
        body.cam = body.renderer.draw(
          camera(right),
          {
            ...snapshot(right, now.b),
            reference: { ...snapshot(left, now.a), camera: leftCamera },
          },
          moving,
        );
        painted = geometry;
      }
      const c = D.init(body.hud, 2 * w, h);
      const cam = S.Body.frame(leftCamera, w, h);
      body.host.style.backgroundImage = whole
        ? [...shadows(cam, left.pose), ...shadows(body.cam, right.pose, w)].join(',')
        : '';
      if (eating) return;
      if (whole) {
        labels(c, body, cam, now.a, left.pose, 0, w, h, m, t, select);
        labels(c, body, body.cam, now.b, right.pose, 1, w, h, m, t, select);
      }
      mark(c, body, cam, m, now.a, left.pose, 0, w, h);
      mark(c, body, body.cam, m, now.b, right.pose, 1, w, h);
    }
    return { render };
  }
  S.JetBranchScene = Object.freeze({ create, chart, metrics, values, number });
})(globalThis.HWMStudio);
