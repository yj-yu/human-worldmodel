/* Visual tracer field in body coordinates. Excludes the posed coarse skin
 * envelope. Illustrative only, no pressure/CFD inference or solver feedback. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics;
  const rows = 42,
    cells = 45,
    dz = 0.04,
    half = (cells - 1) / 2,
    count = 76,
    step = 0.043;
  const bell = Float32Array.from({ length: cells }, (_, i) => Math.exp(-0.5 * ((i * dz) / 0.151) ** 2));
  function envelope(pose) {
    const skin = S.Body.anatomy(true).layers[0];
    const v = (pose ? S.ReachRig.deform(skin, pose) : skin).vertices;
    const span = new Float32Array(rows * cells);
    for (let i = 0; i < v.length; i += 12) {
      const row = Math.round((v[i + 1] / 1.8) * rows);
      const z = Math.round(v[i + 2] / dz) + half;
      if (row < 0 || row >= rows || z < 0 || z >= cells) continue;
      const idx = row * cells + z;
      span[idx] = Math.max(span[idx], Math.abs(v[i]) + 0.018);
    }
    // A max over neighbouring heights fills the sparse extremities of a
    // moving pose. Extend each occupied depth with a smooth fall-off.
    const width = new Float32Array(rows * cells);
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < cells; k++) {
        const index = i * cells + k;
        let a = span[index];
        if (i > 0) a = Math.max(a, span[index - cells] * 0.96);
        if (i < rows - 1) a = Math.max(a, span[index + cells] * 0.96);
        if (a === 0) continue;
        for (let z = 0; z < cells; z++) {
          const j = i * cells + z;
          width[j] = Math.max(width[j], a * bell[Math.abs(k - z)]);
        }
      }
    return width;
  }
  const fract = (n) => n - Math.floor(n);
  function field(f, pose, sign, rest) {
    const width = pose ? envelope(pose) : rest;
    const curves = [];
    const streams = f.width < 300 ? 32 : 54;
    const paths = [new Path2D(), new Path2D()];
    for (let j = 0; j < streams; j++) {
      const row = Math.min(rows - 1, Math.floor(1 + ((j + 0.38) * 39) / streams));
      const level = (1.8 * (row + 0.25 * Math.sin(j * 2.18))) / rows;
      const side = j % 2 === 0 ? 1 : -1;
      const a = 0.027 + 0.35 * fract(j * 0.381966 + 0.07) ** 1.6;
      const offset = f.project([0, level, 0])[2];
      const line = new Float32Array((count + 1) * 3);
      for (let i = 0; i <= count; i++) {
        const z = sign * (count / 2 - i) * step;
        const at = half + z / dz,
          cell = Math.floor(at);
        const w =
          cell < 0 || cell >= cells - 1
            ? 0
            : width[row * cells + cell] * (1 - fract(at)) + width[row * cells + cell + 1] * fract(at);
        const x = side * (Math.hypot(w, a) + 0.013 * Math.sin(z * 3 + j));
        const y = level + 0.012 * Math.sin(z * 3.2 + j * 5) - 0.016 * sign * z * w;
        const [px, py, d] = f.project([x, y, z]);
        const k = i * 3;
        line[k] = px;
        line[k + 1] = py;
        line[k + 2] = d - offset;
        if (i > 0) {
          const path = paths[Number(d >= offset)];
          path.moveTo(line[k - 3], line[k - 2]);
          path.lineTo(px, py);
        }
      }
      curves.push({ line, seed: fract(j * 0.618 + 0.25), rate: 0.82 + 0.23 * fract(j * 0.303), depth: a });
    }
    return { curves, paths };
  }
  function paint(ctx, f, stream, front, time) {
    const { curves, paths, u } = stream;
    const color = u > 0 ? '113,219,255' : '255,191,106';
    ctx.strokeStyle = 'rgb(' + color + ')';
    ctx.lineWidth = 0.8;
    ctx.globalAlpha = front ? 0.101 : 0.147;
    ctx.stroke(paths[front]);
    ctx.lineCap = 'round';
    const scale = Math.max(0.68, Math.min(f.scale / 340, 1.25));
    for (const { line, seed, rate, depth } of curves) {
      const phase = fract(seed + rate * time * (0.088 + 0.043 * Math.abs(u)));
      const pos = phase * (count - 5) + 5;
      const n = Math.floor(pos),
        r = pos - n;
      const mult = (front ? 0.78 : 0.94) * (1 - depth) * Math.min(1, phase * 16, (1 - phase) * 16);
      let x, y;
      for (let i = 0; i <= 5; i++) {
        const k = (n - 5 + i) * 3;
        const xp = line[k] + r * (line[k + 3] - line[k]);
        const yp = line[k + 1] + r * (line[k + 4] - line[k + 1]);
        if (i && Number(line[k + 2] > 0) === front) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(xp, yp);
          ctx.globalAlpha = (mult * i) / 5;
          ctx.lineWidth = (0.64 + 0.2 * i) * scale;
          ctx.stroke();
          if (i === 5 && seed < 0.26) {
            const d = Math.atan2(yp - y, xp - x);
            ctx.beginPath();
            for (const s of [-1, 1]) {
              ctx.moveTo(xp, yp);
              ctx.lineTo(xp - scale * 5 * Math.cos(d + s * 0.61), yp - scale * 5 * Math.sin(d + s * 0.61));
            }
            ctx.stroke();
          }
        }
        x = xp;
        y = yp;
      }
    }
  }
  function create(host, st) {
    const { t } = st.l,
      target = host.querySelector('#w-surface'),
      dialog = host.querySelector('#w-dialog');
    const canvas = [0, 1].map((front) => {
      const el = document.createElement('canvas');
      el.className = 'w-airflow';
      el.setAttribute('aria-hidden', 'true');
      el.hidden = true;
      if (front) target.after(el);
      else target.before(el);
      return el;
    });
    const key = document.createElement('button');
    key.id = 'w-air-play';
    key.type = 'button';
    key.hidden = true;
    target.parentElement.append(key);
    let paused = root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame,
      streams = [],
      rest,
      stored = '',
      label = '',
      handle = 0,
      last = 0,
      time = 0,
      disposed = false;
    function running() {
      return (
        !disposed &&
        st.active &&
        !document.hidden &&
        !dialog.open &&
        !st.suspended &&
        !paused &&
        streams.some(Boolean)
      );
    }
    function draw() {
      for (let i = 0; i < canvas.length; i++) {
        const ctx = canvas[i].getContext('2d');
        const { width: w, height: h } = frame;
        const scale = canvas[i].height / h;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.clearRect(0, 0, canvas[i].width / scale, h);
        streams.forEach((s, k) => {
          if (!s) return;
          ctx.save();
          ctx.translate(k * w, 0);
          ctx.beginPath();
          ctx.rect(0, 0, w, h);
          ctx.clip();
          paint(ctx, frame, s, i, time);
          ctx.restore();
        });
      }
    }
    function tick(now) {
      handle = 0;
      if (!running()) return;
      if (!last || now - last >= 30) {
        time += last ? Math.min(0.12, (now - last) / 1000) : 0;
        last = now;
        draw();
      }
      handle = requestAnimationFrame(tick);
    }
    function resume() {
      if (!handle && running()) {
        last = 0;
        handle = requestAnimationFrame(tick);
      }
    }
    function caption() {
      const names = streams
        .map((s, i) =>
          !s
            ? ''
            : (st.pair ? (i ? 'B ' : 'A ') : '') +
              (s.u > 0 ? t('맞바람', 'Headwind') : t('뒷바람', 'Tailwind')) +
              ' ' +
              Math.abs(s.u),
        )
        .filter(Boolean);
      const title = (st.multi ? names.slice(0, 1) : names).join(' · ') + ' m/s';
      if (label === title + paused) return;
      label = title + paused;
      key.title =
        title +
        ' · ' +
        t('흐름선 예시', 'Illustrative flow') +
        ' · ' +
        (paused ? t('재생', 'Play') : t('일시 정지', 'Pause'));
      key.dataset.tone = streams.findLast(Boolean).u < 0 ? 'tail' : 'head';
      key.setAttribute('aria-label', key.title);
      key.setAttribute('aria-pressed', String(!paused));
      const labels = names
        .map(
          (name, i) =>
            `<span data-tone="${streams.filter(Boolean)[i].u < 0 ? 'tail' : 'head'}">${name} m/s</span>`,
        )
        .join('');
      key.innerHTML = S.WorldView.icon(paused ? 'play' : 'pause', 13) + '<span>' + labels + '</span>';
    }
    key.addEventListener('click', () => {
      paused = !paused;
      caption();
      resume();
    });
    function hide() {
      if (key.hidden) return;
      key.hidden = true;
      for (const el of canvas) el.hidden = true;
      streams = [];
      stored = '';
      cancelAnimationFrame(handle);
      handle = 0;
    }
    function update(f, current, reference) {
      if (st.section || st.organs || !f.width || !f.height) return hide();
      const wind = (run) => D.windAt(run, st.minute)?.u || 0;
      const fields = st.pair
        ? [wind(st.result.base), wind(st.result.current)]
        : Array(st.multi ? 3 : 1).fill(wind(st.result.current));
      if (!fields.some(Boolean)) return hide();
      const ratio = Math.min(root.devicePixelRatio || 1, 2);
      const stamp = [ratio, f.width, f.height, f.scale, f.x, f.y, ...f.m, ...fields].join('/');
      if (!current && !reference && stamp === stored) return resume();
      if (!rest) rest = envelope(null);
      stored = current || reference ? '' : stamp;
      frame = f;
      const sheets = new Map();
      streams = fields.map((u, k) => {
        if (!u) return null;
        const sign = Math.sign(u),
          pose = st.pair && !k ? reference : current;
        if (pose && !st.multi) return { ...field(f, pose, sign, rest), u };
        if (!sheets.has(sign)) sheets.set(sign, field(f, pose, sign, rest));
        return { ...sheets.get(sign), u };
      });
      key.hidden = false;
      caption();
      for (const el of canvas) {
        el.hidden = false;
        const w = Math.round(f.width * ratio * fields.length),
          h = Math.round(f.height * ratio);
        if (w !== el.width) el.width = w;
        if (h !== el.height) el.height = h;
      }
      draw();
      resume();
    }
    return {
      update,
      resume,
      info: () =>
        streams.length
          ? {
              fields: streams.map((s) => s?.u || 0),
              paused,
              time,
              lines: streams.map((s) => s?.curves.length || 0),
            }
          : null,
      dispose() {
        disposed = true;
        hide();
      },
    };
  }
  S.Airflow = Object.freeze({ create });
})(globalThis);
