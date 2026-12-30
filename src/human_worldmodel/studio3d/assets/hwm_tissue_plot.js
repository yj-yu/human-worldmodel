/* The point, reference and shifted comparator always use the same time axis. */
(function (S) {
  'use strict';
  const { clamp } = S.Math;
  const sign = (x) => (Math.abs(x) < 0.05 ? '' : x > 0 ? '+' : '−') + Math.abs(x).toFixed(1);
  function create(root, l, seek) {
    const q = (id) => root.querySelector('#tg-' + id),
      svg = q('graph');
    const control = new AbortController();
    let args = null,
      axis = null;
    function render(run, path, at, compare, near) {
      args = { run, path, at, compare, near };
      const w = svg.clientWidth,
        h = svg.clientHeight;
      if (!w || !h) return;
      const { blood, fluid, shift } = path;
      const margin = { left: 32, right: 18, top: 21, bottom: 28 };
      const span = near ? Math.min(180, run.n) : run.n;
      const first = drag?.first ?? (near ? clamp(Math.round(at - span / 2), 0, run.n - span) : 0),
        end = first + span;
      const width = w - margin.left - margin.right,
        height = h - margin.top - margin.bottom;
      let floor = Infinity,
        top = -Infinity;
      for (let i = first; i <= end; i++) {
        floor = Math.min(floor, blood[i], fluid[i], compare ? shift[i] : Infinity);
        top = Math.max(top, blood[i], fluid[i], compare ? shift[i] : -Infinity);
      }
      const step = [2, 5, 10, 20, 25, 50, 100, 200].find((v) => top - floor < 3.5 * v) ?? 250;
      floor = Math.floor((floor - 0.21 * step) / step) * step;
      top = Math.ceil((top + 0.21 * step) / step) * step;
      const x = (i) => margin.left + (width * (i - first)) / span;
      const y = (g) => margin.top + (height * (top - g)) / (top - floor);
      const tick = (a, b, text, anchor = 'middle') =>
        `<text x="${a}" y="${b}" text-anchor="${anchor}">${text}</text>`;
      const pts = (values, start, inc) =>
        Array.from({ length: span + 1 }, (_, j) => {
          const i = start + j * inc;
          return x(i).toFixed(2) + ' ' + y(values[i]).toFixed(2);
        }).join('L');
      const parts = [];
      for (let value = floor; value <= top; value += step) {
        parts.push(
          `<path class="tg-grid" d="M${margin.left} ${y(value)}h${width}"/>`,
          tick(margin.left - 7, y(value) + 3, value, 'end'),
        );
      }
      const n = w >= 445 ? 4 : 3;
      for (let j = 0; j <= n; j++) {
        const number = first + Math.round((span * j) / n);
        parts.push(
          tick(
            x(number),
            h - 7,
            S.WorldView.clock(run.start + number),
            j === 0 ? 'start' : j === n ? 'end' : 'middle',
          ),
        );
      }
      for (const ev of run.events) {
        const meal = ev.kind === 'meal',
          exercise = ['walk', 'run', 'cycle', 'ergometer', 'lift'].includes(ev.kind);
        if (!meal && !exercise) continue;
        const a = Math.max(first, ev.at),
          b = Math.min(end, ev.at + (ev.duration || 1));
        if (a > b) continue;
        parts.push(
          `<rect class="${meal ? 'tg-food' : 'tg-exercise'}" x="${x(a)}" y="1" width="${Math.max(3, x(b) - x(a))}" height="5" rx="2.5"/>`,
        );
      }
      const trace = (key, line) => `<path class="tg-line tg-${key}" d="M${line}"/>`;
      const red = pts(blood, first, 1),
        blue = pts(fluid, first, 1);
      parts.push(`<path class="tg-fill" d="M${red}L${pts(fluid, end, -1)}Z"/>`);
      if (compare) parts.push(trace('shift', pts(shift, first, 1)));
      parts.push(trace('blood', red), trace('fluid', blue));
      const cursor = x(at);
      parts.push(`<path class="tg-cursor" d="M${cursor} 9V${h - margin.bottom + 5}"/>`);
      const dot = (v, k) => `<circle class="tg-dot tg-${k}" cx="${cursor}" cy="${y(v[at])}" r="4.1"/>`;
      if (compare) parts.push(dot(shift, 'shift'));
      parts.push(dot(blood, 'blood'), dot(fluid, 'fluid'));
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      svg.innerHTML = parts.join('');
      if (held === null) axis = { first, span, width, left: margin.left };
    }
    let held = null,
      drag = null;
    function pick(e) {
      const rect = svg.getBoundingClientRect(),
        base = drag ?? axis;
      if (!base) return;
      const value =
        base.first + Math.round(base.span * clamp((e.clientX - rect.left - base.left) / base.width, 0, 1));
      seek(value);
    }
    const on = (k, fn) => svg.addEventListener(k, fn, { signal: control.signal });
    on('pointerdown', (e) => {
      if (e.button !== 0 || held !== null) return;
      held = e.pointerId;
      drag = axis;
      svg.setPointerCapture(held);
      pick(e);
    });
    on('pointermove', (e) => {
      if (held === e.pointerId) pick(e);
    });
    const refresh = () => {
      if (args) render(args.run, args.path, args.at, args.compare, args.near);
    };
    const finish = (e) => {
      if (e.pointerId === held) {
        held = drag = null;
        refresh();
      }
    };
    for (const key of ['pointerup', 'pointercancel', 'lostpointercapture']) on(key, finish);
    const observer = new ResizeObserver(refresh);
    observer.observe(svg);
    return {
      render,
      dispose() {
        args = null;
        control.abort();
        observer.disconnect();
      },
    };
  }
  S.TissuePlot = Object.freeze({ sign, create });
})(globalThis.HWMStudio);
