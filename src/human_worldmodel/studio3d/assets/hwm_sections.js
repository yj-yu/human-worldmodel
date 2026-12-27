/* Intersection of the actual full-detail anatomy with an orthogonal plane.
 * Every line retains the ID of its source part. No volume reconstruction. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body;
  const clip = (x, lo, hi) => Math.max(lo, Math.min(x, hi));

  // A shared mesh edge has one intersection. Using its vertex IDs avoids
  // snapping nearby but unrelated vessels together. Exactly-on-plane points
  // are keyed by vertex instead. Keep open and branched curves as outlines.
  function contours(layer, p, axis, d, xyz) {
    const vertex = xyz || layer.vertices,
      stride = xyz ? 3 : 12,
      idx = layer.indices;
    const u = axis === 0 ? 2 : 0,
      v = axis === 1 ? 2 : 1;
    const vertices = new Map(),
      links = [];
    const radix = layer.count;
    function crossing(i, j) {
      const a = i * stride,
        b = j * stride;
      const fraction = (d - vertex[a + axis]) / (vertex[b + axis] - vertex[a + axis]);
      const key =
        fraction === 0
          ? i * radix + i
          : fraction === 1
            ? j * radix + j
            : Math.min(i, j) * radix + Math.max(i, j);
      let point = vertices.get(key);
      if (!point) {
        point = {
          x: vertex[a + u] + fraction * (vertex[b + u] - vertex[a + u]),
          y: vertex[a + v] + fraction * (vertex[b + v] - vertex[a + v]),
          links: [],
        };
        vertices.set(key, point);
      }
      return point;
    }
    for (let n = p.layerStart, end = n + p.m * 3; n < end; n += 3) {
      let a = idx[n],
        b = idx[n + 1],
        c = idx[n + 2];
      const i = vertex[stride * a + axis] < d,
        j = vertex[stride * b + axis] < d,
        k = vertex[stride * c + axis] < d;
      if (i === j && j === k) continue;
      // Put the lone vertex on one side of the plane at a.
      if (i === j) {
        const tmp = a;
        a = c;
        c = tmp;
      } else if (i === k) {
        const tmp = a;
        a = b;
        b = tmp;
      }
      const from = crossing(a, b),
        to = crossing(a, c);
      if (from === to) continue;
      const link = { from, to, used: false };
      from.links.push(link);
      to.links.push(link);
      links.push(link);
    }
    if (!links.length) return null;
    const curves = [];
    function trace(first, edge) {
      let node = first;
      const xy = [node.x, node.y];
      do {
        edge.used = true;
        node = edge.from === node ? edge.to : edge.from;
        xy.push(node.x, node.y);
        if (node.links.length !== 2) break;
        edge = node.links[0].used ? node.links[1] : node.links[0];
      } while (!edge.used);
      const closed = node === first && first.links.length === 2 && xy.length >= 8;
      curves.push({ xy, closed });
    }
    // Begin at endpoints, then visit the remaining cycles.
    for (const node of vertices.values())
      if (node.links.length !== 2) for (const edge of node.links) if (!edge.used) trace(node, edge);
    for (const edge of links) if (!edge.used) trace(edge.from, edge);
    return { part: p, curves, segments: links.length };
  }

  function slicer(data = B.anatomy()) {
    const workers = data.layers.map(() => ({ list: [], points: null, stamp: null, shapes: [] }));
    for (const p of data.parts) workers[p.layer].list.push(p);
    const tmp = new Float64Array(5);
    return function slice(
      { axis, at },
      levels = B.presets.state,
      beat = 0,
      breath = 0.38,
      tidal,
      bladder,
      tractOnly = false,
      chestLayers = null,
    ) {
      const c = chestLayers && tidal > 0 ? S.Thorax.frame(breath, tidal) : null;
      const shift = new Float32Array(6);
      const digestive = chestLayers?.digestive && S.BodyDigestive;
      const wave = chestLayers?.wave;
      const pump = B.wave(beat),
        air = c ? 0 : B.expiration(breath, tidal);
      const collection = [];
      for (let i = 0; i < workers.length; i++) {
        if (!levels[i]) continue;
        const layer = data.layers[i],
          worker = workers[i];
        const organ = i === 4 && bladder != null;
        const stamp = [
          axis,
          at,
          i === 6 ? pump : i === 5 ? air : organ ? bladder : 0,
          organ && tractOnly,
          c?.shown,
          chestLayers?.airwayOnly,
          chestLayers?.diaphragmOnly,
          !!digestive,
          chestLayers?.gutMode,
          wave?.index,
          wave?.angle,
        ].join('/');
        if (stamp !== worker.stamp) {
          worker.stamp = stamp;
          worker.shapes = [];
          const d = at / 1000;
          for (const p of worker.list) {
            if (chestLayers && !S.Thorax.visible(p, chestLayers)) continue;
            if (digestive && !digestive.visible(p, chestLayers.gutMode)) continue;
            // The moving dome can rise beyond the reference bounding box.
            if (organ) {
              if (S.BodyTract.contains(p)) {
                const shape = S.BodyTract.cross(contours, p, axis, d, bladder, c);
                if (shape) worker.shapes.push(shape);
                continue;
              }
              if (tractOnly) continue;
            }
            if (digestive && (i === 4 || i === 7)) {
              const shape = digestive.cross(contours, p, axis, d, wave, c);
              if (shape !== undefined) {
                if (shape) worker.shapes.push(shape);
                continue;
              }
            }
            const type = p.finish.type;
            const thoracic = c && p.bounds.max[1] >= 0.94 && p.bounds.min[1] <= 1.53;
            const moving = thoracic || (type === 6 && air !== 0) || (type === 7 && pump !== 0);
            if (!moving && (d < p.bounds.min[axis] || d > p.bounds.max[axis])) continue;
            let points = null;
            if (moving) {
              points = worker.points ??= new Float64Array(layer.count * 3);
              const src = layer.vertices;
              for (let r = p.layerVertex, end = r + p.n; r < end; r++) {
                const j = r * 12;
                let x = src[j],
                  y = src[j + 1],
                  z = src[j + 2];
                if (thoracic) {
                  S.Thorax.field(p, x, y, z, shift);
                  x = Math.fround(x + shift[0] + c.t * shift[3]);
                  y = Math.fround(y + shift[1] + c.t * shift[4]);
                  z = Math.fround(z + shift[2] + c.t * shift[5]);
                }
                B.pose(x, y, z, type, pump, air, tmp);
                points[3 * r] = tmp[0];
                points[3 * r + 1] = tmp[1];
                points[3 * r + 2] = tmp[2];
              }
            }
            const shape = contours(layer, p, axis, d, points);
            if (shape) worker.shapes.push(shape);
          }
        }
        collection.push(...worker.shapes);
      }
      return collection;
    };
  }
  // Find a nearby line before considering the interior. Only closed rings
  // can contribute to the even/odd interior test. Multiple component outlines
  // keep their original part ID, including the two sides of a hollow wall.
  function pickShape(shapes, x, y, tolerance) {
    let best = tolerance * tolerance,
      line = null,
      inside = null,
      area = Infinity;
    for (const shape of shapes) {
      let odd = false,
        hitArea = 0;
      for (const { xy, closed } of shape.curves) {
        let size = 0;
        for (let i = 2; i < xy.length; i += 2) {
          const ax = xy[i - 2],
            ay = xy[i - 1],
            bx = xy[i],
            by = xy[i + 1];
          const dx = bx - ax,
            dy = by - ay;
          const t = clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
          const d = (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2;
          if (d <= best) {
            line = shape.part;
            best = d;
          }
          if (closed) {
            if (ay > y !== by > y && x < ax + ((y - ay) * dx) / dy) odd = !odd;
            size += ax * by - ay * bx;
          }
        }
        if (closed) hitArea += Math.abs(size);
      }
      if (odd && hitArea <= area) {
        area = hitArea;
        inside = shape.part;
      }
    }
    return line || inside;
  }

  function markup(t) {
    const title = t('단면 윤곽', 'Section contours');
    const button = (key, label, symbol) =>
      `<button type="button" data-map="${key}" aria-label="${label}" title="${label}">${S.WorldView.icon(symbol, 15)}</button>`;
    return `<div class="w-map">
    <div class="w-row"><strong>${title}</strong><div>
      ${button('out', t('윤곽 축소', 'Zoom out of contours'), 'remove')}
      ${button('in', t('윤곽 확대', 'Zoom into contours'), 'add')}
      ${button('fit', t('전체 윤곽', 'Fit contours'), 'focus')}
    </div></div>
    <canvas id="w-cross" tabindex="0" aria-label="${t('단면에서 구조 선택. 드래그하거나 방향키로 이동합니다. 더하기와 빼기로 배율을 조절합니다.', 'Identify a contour. Drag or use arrows to pan. Press plus or minus to zoom.')}"></canvas>
    <select id="w-cross-part" aria-label="${t('단면에서 구조 선택', 'Identify a contour')}"></select>
    <small>${t('선택하면 3D에서 강조됩니다. 드래그로 이동하세요.', 'Select to highlight in 3D. Drag to pan.')}</small></div>`;
  }
  function directions({ axis, flip }, t) {
    let [l, r, top, bottom] = t(
      [
        ['앞', '뒤', '머리', '발'],
        ['우', '좌', '뒤', '앞'],
        ['우', '좌', '머리', '발'],
      ],
      [
        ['A', 'P', 'S', 'I'],
        ['R', 'L', 'P', 'A'],
        ['R', 'L', 'S', 'I'],
      ],
    )[axis];
    if (flip) {
      if (axis === 1) [top, bottom] = [bottom, top];
      else [l, r] = [r, l];
    }
    return [l, r, top, bottom];
  }

  function paths(shape) {
    if (shape.paths) return shape.paths;
    const closed = new Path2D(),
      open = new Path2D();
    for (const curve of shape.curves) {
      const path = curve.closed ? closed : open;
      const { xy } = curve;
      path.moveTo(xy[0], xy[1]);
      for (let j = 2; j < xy.length; j += 2) path.lineTo(xy[j], xy[j + 1]);
      if (curve.closed) path.closePath();
    }
    const { finish, layer } = shape.part;
    const tint = layer === 7 ? (finish.rgb[0] > finish.rgb[2] ? '#ff7275' : '#68a3ff') : B.colors[layer];
    shape.paths = { closed, open, tint };
    return shape.paths;
  }
  function bounds(shapes) {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const s of shapes)
      for (const { xy } of s.curves) {
        for (let i = 0; i < xy.length; i += 2) {
          x0 = Math.min(x0, xy[i]);
          x1 = Math.max(x1, xy[i]);
          y0 = Math.min(y0, xy[i + 1]);
          y1 = Math.max(y1, xy[i + 1]);
        }
      }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  }

  function create(host, st, choose) {
    const { t, ko, name } = st.l;
    const slice = slicer();
    let canvas,
      select,
      shapes = [],
      view = null,
      drag = null,
      lastRender = '',
      lastOptions = '',
      activeKey = '',
      hover = null;
    const label = (p) => (ko ? p.ko : p.name);
    const scale = () =>
      Math.min((canvas.clientWidth - 24) / view.w, (canvas.clientHeight - 26) / view.h) * view.zoom;
    function fit(full = false) {
      let { x, y, w, h } = shapes.length ? bounds(shapes) : { x: 0, y: 0, w: 1, h: 1 };
      const vertical = st.section.axis !== 1;
      if (vertical && !full && h > 0.85) {
        y = clip(1.22, y - h / 2 + 0.36, y + h / 2 - 0.36);
        h = 0.72;
      }
      view = { x, y, w: Math.max(0.08, w), h: Math.max(0.08, h), zoom: 1, manual: false };
    }
    function orient() {
      const { axis, flip } = st.section;
      const sx = axis === 0 ? -1 : 1,
        sy = axis === 1 ? 1 : -1;
      return [flip && axis !== 1 ? -sx : sx, flip && axis === 1 ? -sy : sy];
    }
    function paint() {
      if (!canvas || !view || !st.section || !canvas.clientWidth) return;
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      const ratio = Math.min(3, Math.max(2, root.devicePixelRatio || 1));
      if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
      if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
      const g = canvas.getContext('2d'),
        k = scale(),
        [sx, sy] = orient();
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, h);
      g.save();
      g.translate(w / 2, h / 2);
      g.scale(sx * k, sy * k);
      g.translate(-view.x, -view.y);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      const selected = st.part?.id;
      function draw(s, highlight) {
        const { closed, open, tint } = paths(s),
          i = s.part.layer;
        const v = st.levels[i];
        const ink = highlight ? '#f9ffcf' : tint;
        g.fillStyle = g.strokeStyle = ink;
        g.globalAlpha = highlight ? 0.39 : (i === 0 ? 0.07 : 0.25) * Math.sqrt(v);
        g.fill(closed, 'evenodd');
        g.globalAlpha = highlight ? 1 : (0.45 + 0.52 * Math.sqrt(v)) * (selected ? 0.67 : 1);
        g.lineWidth = (highlight ? 2.1 : i === 0 ? 1.35 : i === 7 ? 0.91 : 0.83) / k;
        g.stroke(closed);
        g.stroke(open);
        if (s.fluid) {
          const lumen = paths(s.fluid).closed;
          g.fillStyle = '#38beb3';
          g.globalAlpha = highlight ? 0.88 : 0.64 * Math.sqrt(v);
          g.fill(lumen, 'evenodd');
          g.strokeStyle = '#a5fff0';
          g.lineWidth = 1.05 / k;
          g.stroke(lumen);
        }
      }
      for (const s of shapes) if (s.part.id !== selected) draw(s, false);
      for (const s of shapes) if (s.part.id === selected) draw(s, true);
      g.restore();
      const [l, r, top, bottom] = directions(st.section, t);
      g.font = '600 10px system-ui,sans-serif';
      g.textBaseline = 'middle';
      function note(text, x, y, align = 'center') {
        g.textAlign = align;
        g.lineWidth = 3;
        g.strokeStyle = '#071924';
        g.fillStyle = '#aed1df';
        g.strokeText(text, x, y);
        g.fillText(text, x, y);
      }
      note(l, 5, h / 2, 'left');
      note(r, w - 5, h / 2, 'right');
      note(top, w / 2, 10);
      note(bottom, w / 2, h - 9);
      if (!shapes.length) note(t('교차하는 구조 없음', 'No intersections'), w / 2, h / 2);
      if (hover) {
        const text = label(hover),
          width = Math.min(w - 6, g.measureText(text).width + 20);
        g.fillStyle = '#041019ed';
        g.fillRect((w - width) / 2, 0, width, 21);
        g.fillStyle = '#d2fdf6';
        g.fillText(text, w / 2, 10.5, w - 12);
      }
    }

    function options() {
      if (!select || !canvas) return;
      const stamp = shapes.map((s) => s.part.id).join('/');
      if (lastOptions !== stamp || !select.options.length) {
        // Defer replacing a native popover while a keyboard user is choosing
        // between structures. Moving surfaces may briefly leave the plane.
        if (select === document.activeElement && select.options.length) return;
        lastOptions = stamp;
        select.replaceChildren(
          new Option(t(`구조 ${shapes.length}개 · 선택`, `${shapes.length} structures · Select`), ''),
        );
        const groups = new Map();
        for (const { part: p } of shapes) {
          let group = groups.get(p.layer);
          if (!group) {
            group = document.createElement('optgroup');
            group.label = name(B.keys[p.layer]);
            groups.set(p.layer, group);
            select.appendChild(group);
          }
          group.appendChild(new Option(label(p), p.id));
        }
      }
      select.value = shapes.some((s) => s.part.id === st.part?.id) ? String(st.part.id) : '';
    }
    function translate(dx, dy) {
      const [sx, sy] = orient();
      view.x -= (sx * dx) / scale();
      view.y -= (sy * dy) / scale();
      view.manual = true;
      paint();
    }
    function zoom(multiplier) {
      view.zoom = clip(view.zoom * multiplier, 0.38, 12);
      view.manual = true;
      paint();
    }
    function hit(e) {
      const rect = canvas.getBoundingClientRect();
      const [sx, sy] = orient(),
        k = scale();
      const x = view.x + ((e.clientX - rect.left - rect.width / 2) * sx) / k;
      const y = view.y + ((e.clientY - rect.top - rect.height / 2) * sy) / k;
      return pickShape(shapes, x, y, (e.pointerType === 'touch' ? 5 : 2.4) / k);
    }

    function attach(next) {
      canvas = next;
      hover = drag = null;
      select = host.querySelector('#w-cross-part');
      lastOptions = '';
      select.addEventListener('change', () => {
        const s = shapes.find((b) => b.part.id === Number(select.value));
        choose(s?.part ?? null);
        host.querySelector('#w-cross-part')?.focus({ preventScroll: true });
      });
      select.addEventListener('blur', () => {
        if (select.isConnected) options();
      });
      for (const b of canvas.closest('.w-map').querySelectorAll('button')) {
        b.addEventListener('click', () => {
          if (b.dataset.map === 'fit') {
            fit(true);
            paint();
          } else zoom(b.dataset.map === 'in' ? 1.48 : 1 / 1.48);
        });
      }
      canvas.addEventListener('keydown', (e) => {
        if (['=', '+', '-'].includes(e.key)) zoom(e.key === '-' ? 1 / 1.35 : 1.35);
        else if (e.key.startsWith('Arrow'))
          translate(
            (Number(e.key === 'ArrowLeft') - Number(e.key === 'ArrowRight')) * 18,
            (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')) * 18,
          );
        else if (e.key === 'Home') {
          fit(true);
          paint();
        } else return;
        e.preventDefault();
      });
      canvas.addEventListener('pointerdown', (e) => {
        if (drag || e.button !== 0) return;
        hover = null;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!drag) {
          if (e.pointerType === 'mouse') {
            const part = hit(e);
            if (hover !== part) {
              hover = part;
              paint();
            }
          }
          return;
        }
        if (drag.id !== e.pointerId) return;
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        drag.x = e.clientX;
        drag.y = e.clientY;
        translate(dx, dy);
      });
      canvas.addEventListener('pointerleave', () => {
        if (hover) {
          hover = null;
          paint();
        }
      });
      for (const key of ['lostpointercapture', 'pointerup', 'pointercancel'])
        canvas.addEventListener(key, (e) => {
          if (drag?.id !== e.pointerId) return;
          const tap = key === 'pointerup' && !drag.moved;
          drag = null;
          if (tap) choose(hit(e));
        });
    }
    function render(volume) {
      if (!st.section) {
        activeKey = lastRender = '';
        canvas = select = view = null;
        shapes = [];
        return;
      }
      if (st.tab !== 'layers' || st.expanded) return;
      const next = host.querySelector('#w-cross');
      if (!next?.clientWidth) return;
      const { axis, at, flip } = st.section;
      const tractOnly = st.preset === 'tract';
      const bladder = volume ?? st.result.current.data.bladder[st.minute];
      const diaphragmOnly = st.preset === 'chest';
      const airwayOnly = diaphragmOnly && !!st.airwayOnly;
      const gutMode = st.preset === 'digest' ? st.digestMode : null;
      const wave = S.DigestionView.signal(st);
      const key = [axis, at, ...st.levels, tractOnly, diaphragmOnly, airwayOnly, gutMode].join('/');
      const tidal = st.result.current.data.tidal[st.minute];
      const mark = [
        key,
        flip,
        st.beat,
        st.breath,
        wave?.index,
        wave?.angle,
        tidal,
        bladder,
        st.part?.id,
        next.clientWidth,
        next.clientHeight,
      ].join('/');
      if (mark === lastRender && next === canvas) return;
      lastRender = mark;
      if (next !== canvas) attach(next);
      shapes = slice(st.section, st.levels, st.beat, st.breath, tidal, bladder, tractOnly, {
        diaphragmOnly,
        airwayOnly,
        digestive: true,
        gutMode,
        wave,
      });
      if (!view || key !== activeKey) {
        hover = null;
        if (!view || !view.manual || !activeKey.startsWith(axis + '/')) fit();
        activeKey = key;
      }
      paint();
      options();
    }
    return { render };
  }
  S.Sections = Object.freeze({ slicer, contours, pickShape, markup, create });
})(typeof window !== 'undefined' ? window : globalThis);
