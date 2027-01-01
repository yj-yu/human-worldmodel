/* Link simulated bulk compartments to atlas landmarks. Only identified
 * anatomical groups may receive a tissue tint. Site labels for the blood
 * pools use plasma. No unobserved fat or "other" surface is invented. */
(function (S) {
  'use strict';
  const { clamp } = S.Math;
  const { min, max, log1p, abs, round } = Math;
  const E = S.Exposure,
    M = S.ExposureMicro;
  const points = {
    brain: [0, 1.62, 0.023],
    heart: [0.028, 1.298, 0.04],
    vein: [-0.015, 1.371, 0.026],
    artery: [0.014, 1.378, 0.004],
    portal: [-0.0143, 1.1648, 0.0439],
    gut: [0.024, 0.985, 0.063],
    stomach: [0.038, 1.176, 0.048],
    kidney: [0.0616, 1.1156, -0.0101],
    liver: [-0.066, 1.159, 0.063],
    muscle: [-0.088, 0.64, 0.033],
    lungs: [-0.062, 1.344, 0.013],
  };
  const parts = {
    body: [
      ['brain', 'liver', 'muscle'],
      ['vein', 'kidney', 'gut'],
    ],
    trunk: [
      ['vein', 'liver', 'portal'],
      ['heart', 'stomach', 'kidney'],
    ],
    abdomen: [
      ['liver', 'portal', 'gut'],
      ['stomach', 'kidney'],
    ],
  };
  const frames = {
    body: [[0, 0.857, 0], 0.94, 1.853, 0.16, 0],
    trunk: [[0, 1.18, 0.02], 0.65, 0.66, -0.26, 0.05],
    abdomen: [[0, 1.092, 0.026], 0.63, 0.43, -0.47, 0.085],
  };
  const tissueNames = ['brain', 'liver', 'kidney', 'gut', 'stomach', 'muscle'];
  function site({ layer, group, key, name }) {
    if (layer === 1 && group !== 'tendon') return 'muscle';
    if (['brain', 'brainstem', 'cerebellum'].includes(group)) return 'brain';
    if (group === 'digestive') {
      if (key === 'FJ2564') return 'stomach';
      if (/duodenum|ileum|jejunum|intestine|colon|cecum|rectum/i.test(name)) return 'gut';
    }
    if (['liver', 'kidney', 'portal', 'heart'].includes(group)) return group;
    if (group.startsWith('lung-')) return 'lungs';
    if (['caval', 'veins', 'hepatic veins', 'renal veins'].includes(group)) return 'vein';
    if (['aortic', 'arteries', 'cerebral arteries', 'hepatic arteries', 'renal arteries'].includes(group))
      return 'artery';
    return '';
  }
  const vascularNames = ['liver', 'kidney', 'gut', 'vein', 'artery', 'portal'];
  const vascularParts = {
    body: [
      ['artery', 'liver', 'gut'],
      ['vein', 'portal', 'kidney'],
    ],
    trunk: [
      ['artery', 'liver', 'gut'],
      ['vein', 'portal', 'kidney'],
    ],
    abdomen: [
      ['liver', 'gut'],
      ['portal', 'kidney'],
    ],
  };
  const cache = [];
  function membership(vascular = false) {
    const type = Number(vascular);
    if (cache[type]) return cache[type];
    cache[type] = mapSites(vascular ? vascularNames : tissueNames, site);
    return cache[type];
  }
  function mapSites(sites, classify) {
    if (sites.length > 8) throw RangeError('tissue palette');
    const codes = new Uint8Array(4096),
      words = new Uint32Array(512);
    for (const p of S.Body.anatomy().ranges.values()) {
      const k = sites.indexOf(classify(p)) + 1;
      if (!k) continue;
      codes[p.id] = k;
      words[p.id >> 3] |= k << ((p.id & 7) * 4);
    }
    return { codes, words };
  }
  const value = (r, k) => (1000 * r.mass[k]) / S.ExposureData.volume[k];
  function dye(x) {
    const u = clamp(log1p(x / 10) / log1p(20), 0, 1);
    return [0.19 + 0.92 * u ** 1.8, 0.53 + 0.29 * Math.sin(2.34 * u), 0.81 - 0.54 * u ** 2];
  }
  function tints(row, focus, mode) {
    const rgba = new Float32Array(24);
    const vascular = !!row.sites;
    const sites = vascular ? vascularNames : tissueNames;
    sites.forEach((k, i) => {
      const active = k === focus;
      const color = dye(vascular ? row.sites[k] : value(row, k));
      const opacity =
        vascular && ['vein', 'artery', 'portal'].includes(k)
          ? 0.92
          : k === 'muscle'
            ? mode === 'body'
              ? 0.21
              : 0.045
            : k === 'kidney'
              ? 0.98
              : k === 'gut'
                ? 0.48
                : 0.68;
      rgba.set(
        [...color.map((x) => x * (active ? 1.2 : 1)), active ? (k === 'muscle' ? 0.61 : 1) : opacity],
        i * 4,
      );
    });
    return { ...membership(vascular), rgba };
  }
  function camera(v, w, h) {
    const [at, x, y] = frames[v.mode];
    const scale = min(w / x, h / y) * v.zoom;
    const c = { ...v, x: 0, y: 0, zoom: scale / min(w / 0.795, h / 1.825) };
    const [u, r] = S.Body.frame(c, w, h).project(at);
    c.x = (w / 2 - u) / scale;
    c.y = (r - h / 2) / scale;
    return c;
  }
  function initial(mode) {
    if (mode === 'tract') return { ...S.RenalRenderer.origin(true), mode };
    if (!Object.hasOwn(frames, mode)) return M.initial(mode);
    const [, , , yaw, pitch] = frames[mode];
    return { mode, yaw, pitch, zoom: 1 };
  }
  function create(root, t, names, signal, software, pick) {
    const el = (id) => root.querySelector('#xp-' + id),
      on = (el, type, fn, opt) => el.addEventListener(type, fn, { ...opt, signal });
    const stage = el('stage'),
      labels = el('labels'),
      host = el('body'),
      urinary = el('tract'),
      inset = el('inset'),
      scale = el('scale'),
      links = el('links');
    const poses = new Map();
    let mode = 'body',
      view = initial(mode),
      atlas,
      micro,
      tract,
      drawId = 0,
      settleId = 0;
    let drag = null,
      closed = false,
      state,
      lastKey = '',
      lastLabels = '',
      pins = [],
      shown = true;
    function anchors(cam, row, model, focus) {
      const { width: w, height: h } = cam;
      const overlay = row.overlay;
      const key = [w, h, view.yaw, view.pitch, view.zoom, mode, focus, !!row.sites, overlay?.key].join('|');
      if (key !== lastLabels) {
        lastLabels = key;
        let svg = '';
        pins = [];
        labels.replaceChildren();
        const pinsForMode = overlay?.parts ?? (row.sites ? vascularParts : parts);
        for (const [i, list] of pinsForMode[mode].entries()) {
          const side = i === 0 ? 'left' : 'right';
          const spread = clamp(w * 0.18, 72, 102);
          const layout = list
            .filter((k) => !overlay?.only || k === focus)
            .map((k) => ({ k, p: cam.project(overlay?.points[k] ?? points[k]) }))
            .filter(({ p: [x, y] }) => x > 0 && x < w && y > 4 && y < h - 4)
            .sort((a, b) => a.p[1] - b.p[1]);
          const foot = overlay ? 17 : 0;
          const step = min(61, (h - 22 - foot) / max(layout.length, 1));
          let previous = -step;
          for (let j = 0; j < layout.length; j++) {
            const {
              k,
              p: [x, y],
            } = layout[j];
            const a = k === focus;
            const base = clamp(
              y,
              max(step * 0.59, previous + step),
              h - foot - step * (layout.length - j - 0.42),
            );
            previous = base;
            const end = i ? w - spread - 4 : spread + 4;
            const bend = (x + end) / 2;
            const el = document.createElement('button');
            el.type = 'button';
            el.dataset.xpPin = k;
            el.setAttribute('aria-pressed', String(a));
            el.style.cssText = `top:${base}px;${side}:6px;width:${spread}px;text-align:${side}`;
            const name = document.createElement('span'),
              n = document.createElement('b');
            name.textContent = overlay?.names[k] ?? names[k];
            el.append(name, n);
            labels.appendChild(el);
            pins.push({ k, n });
            svg += `<g class="${a ? 'xp-hot' : ''}"><path d="M${end},${base}H${bend}L${x},${y}"/><circle cx="${x}" cy="${y}" r="3.4"/><circle class="xp-halo" cx="${x}" cy="${y}" r="7"/></g>`;
          }
        }
        links.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
        links.innerHTML = svg;
      }
      for (const { k, n } of pins) {
        if (overlay) {
          const v = overlay.label(k);
          if (n.textContent !== v) n.textContent = v;
          continue;
        }
        const a = row.sites ? null : E.point(model, row, k),
          x = row.sites ? row.sites[k] : (a.sample?.plasma ?? a.mean);
        const label = x >= 1e4 ? x.toExponential(1) : x.toFixed(x < 1 ? 2 : 1);
        if (n.textContent !== label) n.textContent = label;
      }
    }
    function draw(draft = false) {
      const w = stage.clientWidth,
        h = stage.clientHeight;
      if (closed || !state || !shown || w < 32 || h < 32 || document.hidden) return;
      const { model, row, focus, seconds, filter, moving, sample } = state;
      const quick = draft || !!drag || moving;
      const body = Object.hasOwn(frames, mode);
      const key = [mode, w, h, view.yaw, view.pitch, view.zoom, quick, row.minute, focus, filter].join('/');
      if (key === lastKey && mode !== 'blood' && mode !== 'tract') return;
      lastKey = key;
      if (mode === 'tract') {
        tract ??= S.ExposureTract.create(urinary, links, scale, stage, t, signal, software, () => {
          lastKey = '';
          queue();
        });
        tract.draw(view, state, w, h, quick);
        return;
      }
      let projection;
      if (body) {
        if (!atlas)
          atlas = S.Body.create(host, {
            cardiac: true,
            studio: true,
            software,
            pixels: software ? 574000 : 1510000,
            motionPixels: 185000,
            fallback() {
              lastKey = '';
              queue();
            },
          });
        const cam = camera(view, w, h);
        const levels =
          mode === 'body'
            ? [0.19, 0.054, 0.22, 0.056, 0.25, 0.38, 0.93, 0.88]
            : [0.065, 0.026, 0.099, 0.035, 0.28, 0.16, 0.85, 0.63];
        const tissues = row.overlay ? row.overlay.tints(focus, mode) : tints(row, focus, mode);
        atlas.draw(
          cam,
          {
            levels: tissues.levels ?? levels,
            surfaces: tissues.surfaces,
            tissues,
            beat: 0.2,
            reveal: false,
            liveMotion: true,
            highDetail: !quick,
          },
          quick,
          true,
        );
        projection = S.Body.frame(cam, w, h);
        anchors(projection, row, model, focus);
        stage.dataset.engine = atlas.info().backend;
      } else {
        if (!micro)
          micro = M.create(inset, () => {
            lastKey = '';
            queue();
          });
        projection = micro.draw(view, { seconds, sample, filter }, quick);
        stage.dataset.engine = micro.info().backend;
        if (micro.info().error) stage.dataset.error = micro.info().error.slice(0, 100);
      }
      if (!projection) return;
      const units = body ? 100 : 1;
      const nominal = (62 * units) / projection.scale;
      const base = 10 ** Math.floor(Math.log10(nominal)),
        d = nominal / base;
      const bar = (d < 1.4 ? 1 : d < 3.25 ? 2 : d < 7 ? 5 : 10) * base;
      scale.style.width = (bar * projection.scale) / units + 'px';
      scale.textContent = Number(bar.toPrecision(2)) + (body ? ' cm' : mode === 'blood' ? ' µm' : ' nm');
    }
    function queue(quick = false) {
      if (!drawId)
        drawId = requestAnimationFrame(() => {
          drawId = 0;
          draw(quick);
        });
    }
    function zoom(v) {
      view.zoom = clamp(v, 0.74, mode === 'body' ? 5 : 3.5);
      clearTimeout(settleId);
      settleId = setTimeout(() => {
        lastKey = '';
        queue();
      }, 160);
      queue(true);
    }
    function rotate(dx, dy) {
      view.yaw += dx;
      view.pitch = clamp(view.pitch + dy, -1.36, 1.36);
      queue();
    }
    function reset() {
      view = initial(mode);
      poses.set(mode, view);
      queue();
    }
    function switchMode(next) {
      if (!Object.hasOwn(frames, next) && !['blood', 'complex', 'pocket', 'drug', 'tract'].includes(next))
        throw RangeError('view');
      if (mode !== next) {
        poses.set(mode, view);
        mode = next;
        view = poses.get(mode) || initial(mode);
        drag = null;
        lastLabels = lastKey = '';
      }
      stage.dataset.layer = mode;
      const body = Object.hasOwn(frames, mode);
      for (const e of [host, labels]) e.toggleAttribute('hidden', !body);
      if (urinary) urinary.hidden = mode !== 'tract';
      links.toggleAttribute('hidden', !body && mode !== 'tract');
      inset.hidden = body || mode === 'tract';
      queue();
    }
    on(labels, 'click', (e) => {
      const button = e.target.closest('[data-xp-pin]');
      if (button) pick(button.dataset.xpPin);
    });
    on(stage, 'pointerdown', (e) => {
      if (drag || e.button !== 0 || e.target.closest('button')) return;
      stage.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, total: 0 };
    });
    on(stage, 'pointermove', (e) => {
      if (e.pointerId !== drag?.id) return;
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      drag.total += abs(x) + abs(y);
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.total >= 4) rotate(0.009 * x, 0.009 * y);
    });
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(stage, k, (e) => {
        if (e.pointerId !== drag?.id) return;
        if (k === 'pointerup' && drag.total < 4 && atlas && !host.hidden) {
          const rect = stage.getBoundingClientRect();
          const part = atlas.pick(e.clientX - rect.left, e.clientY - rect.top);
          if (part && site(part)) pick(site(part));
        }
        drag = null;
        lastKey = '';
        queue();
      });
    on(
      stage,
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(view.zoom * Math.exp(clamp(-e.deltaY * 0.0014, -0.38, 0.38)));
      },
      { passive: false },
    );
    on(stage, 'keydown', (e) => {
      if (e.target !== stage) return;
      const args = {
        ArrowRight: [0.15, 0],
        ArrowLeft: [-0.15, 0],
        ArrowDown: [0, 0.12],
        ArrowUp: [0, -0.12],
      };
      if (e.key === 'Home') reset();
      else if (['+', '=', '-'].includes(e.key)) zoom(view.zoom * (e.key === '-' ? 1 / 1.18 : 1.18));
      else if (Object.hasOwn(args, e.key)) rotate(...args[e.key]);
      else return;
      e.preventDefault();
    });
    const size = new ResizeObserver(() => queue());
    size.observe(stage);
    switchMode('body');
    return {
      switchMode,
      reset,
      zoom: (factor) => zoom(view.zoom * factor),
      set(data, active = true) {
        if (state?.model !== data.model || !shown) lastKey = '';
        state = data;
        shown = active;
        if (shown) queue();
      },
      dispose() {
        closed = true;
        cancelAnimationFrame(drawId);
        clearTimeout(settleId);
        size.disconnect();
        atlas?.dispose();
        micro?.dispose();
        tract?.dispose();
      },
    };
  }
  S.ExposureScene = Object.freeze({ create, site, initial, membership, mapSites, points, tints, camera });
})(globalThis.HWMStudio);
