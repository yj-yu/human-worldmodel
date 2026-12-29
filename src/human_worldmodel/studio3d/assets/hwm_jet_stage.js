/* Two independent virtual cameras. Pan is in millimetres. The section
 * follows the transported local frame through turns in the duct. */
(function (S) {
  'use strict';
  const R = S.JetRender,
    D = S.JetDraw,
    { clip } = D;
  function create(ui, l, act, refresh) {
    const { el, on, set } = ui,
      { t } = l;
    const views = {};
    const names = {
      whole: t('비뇨계', 'Urinary tract'),
      outlet: t('방광 속 분출', 'Ureter jets'),
      tube: t('길이 방향 단면', 'Longitudinal cut'),
      kidney: t('콩팥과 혈관', 'Renal anatomy'),
    };
    const cameras = [0, 1].map((i) => {
      const div = el('view-' + i),
        host = el('canvas-' + i),
        hud = el('hud-' + i);
      const renderer = R.create(host, refresh);
      const device = { div, host, hud, renderer, view: null, hits: [] };
      function change(zoom = 1, dx = 0, dy = 0, pan = false) {
        const v = device.view,
          cam = device.cam;
        if (!v || !cam) return;
        v.zoom = clip(v.zoom * zoom, 0.5, v.mode === 'outlet' ? 8 : 5);
        if (pan) {
          v.x += dx / cam.scale;
          v.y -= dy / cam.scale;
        } else {
          v.yaw += dx * 0.008;
          v.pitch = clip(v.pitch + dy * 0.008, -1.45, 1.45);
        }
        refresh(true);
      }
      function reset() {
        if (!device.view) return;
        Object.assign(device.view, R.home(device.view.mode));
        refresh();
      }
      device.reset = reset;
      device.change = change;
      const pts = new Map();
      let from,
        drag = false;
      function pose() {
        const [a, b] = pts.values();
        return b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1])] : [...a, 0];
      }
      on(div, 'pointerdown', (e) => {
        if (e.target.closest('button') || e.button > 2 || pts.size >= 2) return;
        div.setPointerCapture(e.pointerId);
        div.focus({ preventScroll: true });
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        from = pose();
        drag = pts.size > 1;
      });
      on(div, 'pointermove', (e) => {
        if (!pts.has(e.pointerId)) return;
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        const p = pose();
        const dx = p[0] - from[0],
          dy = p[1] - from[1];
        if (!drag && Math.hypot(dx, dy) < 3) return;
        drag = true;
        change(
          p[2] && from[2] ? p[2] / from[2] : 1,
          dx,
          dy,
          pts.size === 2 || e.shiftKey || !!(e.buttons & 6),
        );
        from = p;
      });
      function release(e) {
        if (!pts.delete(e.pointerId)) return;
        if (pts.size) {
          from = pose();
          return;
        }
        if (!drag && e.type === 'pointerup' && e.button === 0) {
          const box = hud.getBoundingClientRect();
          let best = 21,
            target;
          for (const h of device.hits) {
            const d = Math.hypot(h.x + box.left - e.clientX, h.y + box.top - e.clientY);
            if (d < best) {
              target = h;
              best = d;
            }
          }
          if (target) {
            act(target.side);
            if (target.track) act('tube');
          }
        }
        refresh();
      }
      for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) on(div, k, release);
      on(div, 'dblclick', (e) => {
        if (!e.target.closest('button')) reset();
      });
      on(div, 'contextmenu', (e) => e.preventDefault());
      on(
        div,
        'wheel',
        (e) => {
          if (e.ctrlKey || e.target.closest('button')) return;
          e.preventDefault();
          change(Math.exp(clip(-e.deltaY * 0.0018, -0.37, 0.37)));
        },
        { passive: false },
      );
      on(div, 'keydown', (e) => {
        if (e.target !== div) return;
        const { key: k } = e;
        if (k === 'Home' || k === '0') reset();
        else if (['=', '+', '-'].includes(k)) change(k === '-' ? 0.8 : 1.25);
        else if (k.startsWith('Arrow'))
          change(
            1,
            k === 'ArrowLeft' ? -16 : k === 'ArrowRight' ? 16 : 0,
            k === 'ArrowUp' ? -16 : k === 'ArrowDown' ? 16 : 0,
            e.shiftKey,
          );
        else return;
        e.preventDefault();
      });
      return device;
    });
    function command(k) {
      const [, kind, index] = /^(plus|minus|reset)-(0|1)$/.exec(k) || [];
      if (!kind) return false;
      const cam = cameras[index];
      if (kind === 'reset') cam.reset();
      else cam.change(kind === 'plus' ? 1.25 : 0.8);
      return true;
    }
    function draw(scene, o) {
      const { detail, side, u } = o;
      const lft = side === 'left',
        sideName = lft ? t('좌', 'Left') : t('우', 'Right');
      const frames = [];
      cameras.forEach((d, i) => {
        const mode = i ? detail : 'whole';
        const view = (d.view = views[mode] ??= R.home(mode));
        if (!d.host.clientWidth || !d.host.clientHeight) return;
        const cam = (d.cam = d.renderer.draw(scene, view, o));
        d.hits = D.overlay(d.hud, cam, scene, o, l);
        const name = names[mode];
        const path = scene[side];
        const info =
          mode === 'tube'
            ? sideName +
              ' · ' +
              (u * 100).toFixed(1) +
              '% · ' +
              (u > path.join ? t('추정 구간', 'Modelled') : t('형상 기반', 'Atlas path'))
            : mode === 'outlet'
              ? scene.state.volume.toFixed(1) + ' mL'
              : mode === 'whole'
                ? o.marks
                  ? sideName + ' · ' + Math.round(path.length) + ' mm'
                  : ''
                : scene.f.formed.ml.toFixed(2) + ' mL ' + t('생성', 'formed');
        set('name-' + i, name);
        set('scene-' + i, info);
        frames.push({ image: d.host.firstElementChild, hud: d.hud, name, info, w: cam.w, h: cam.h });
      });
      return frames;
    }
    return {
      draw,
      command,
      info: () => cameras.map((c) => c.renderer.info()),
      dispose() {
        for (const d of cameras) d.renderer.dispose();
      },
    };
  }
  S.JetStage = Object.freeze({ create });
})(globalThis.HWMStudio);
