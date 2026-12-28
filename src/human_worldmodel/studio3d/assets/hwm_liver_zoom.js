/* The optical scale, model time and study cursor are independent. */
(function (S) {
  'use strict';
  const {
    LiverLens: E,
    Math: { clamp },
  } = S;
  const { log2, abs, round } = Math;
  const steps = [
    ['간소엽', 'Lobule'],
    ['간세포', 'Cell'],
    ['과립군', 'Cluster'],
    ['α 입자', 'α unit'],
    ['β 사슬', 'β chains'],
  ];
  const display = (value) => String(Number(value.toPrecision(3)));
  function length(nm) {
    return nm >= 1e6
      ? display(nm / 1e6) + ' mm'
      : nm >= 1e3
        ? display(nm / 1e3) + ' µm'
        : display(nm) + ' nm';
  }
  function markup(t, button, icon) {
    return {
      entry: button(
        'lens',
        t('간소엽부터 포도당 사슬까지 연속 확대', 'Continuous zoom from lobule to glucose chains'),
        icon('lens', 17) + '<span>' + t('연속 확대', 'Zoom through') + '</span>',
        'whv-entry',
      ),
      choices: `<div id="whv-focal" role="group" aria-label="${t('초점 이동', 'Focus on a scale')}" hidden>${steps.map((pair, i) => button('target' + i, t(...pair))).join('')}</div>`,
      sweep: button(
        'sweep',
        t('카메라로 안까지 이동', 'Travel inward'),
        icon('play', 13) + '<span>' + t('안으로', 'Inward') + '</span>',
      ),
      rail: `<div id="whv-rail" hidden>
       <label for="whv-zoom">${t('시야 폭', 'Field width')}</label>
       <output for="whv-zoom" id="whv-fov"></output>
       <div><input type="range" id="whv-zoom" min="0" max="${E.limit * 100}" step="1" aria-label="${t('연속 확대', 'Continuous zoom')}">
         <span aria-hidden="true">${E.stops.map((z) => `<i style="left:${(100 * z) / E.limit}%"></i>`).join('')}</span>
       </div></div>`,
    };
  }
  function create(st, t, u, buttons, icon, put, tip, pressed) {
    const here = () => E.level(st.view);
    function set(z, carry = false) {
      const v = st.view;
      const zoom = 2 ** clamp(z, 0, E.limit);
      // Keep the lateral displacement in screen pixels, then gently recenter
      // as the virtual objective crosses into a different scale.
      const shift = carry ? (v.zoom / zoom) * 2 ** -abs(z - here()) : 0;
      v.x = (v.x || 0) * shift;
      v.y = (v.y || 0) * shift;
      v.zoom = zoom;
    }
    function config(c, enabled) {
      u.focal.hidden = u.rail.hidden = buttons.sweep.hidden = !enabled;
      u.scales.hidden = buttons.next.hidden = u.direction.hidden = enabled;
      pressed(buttons.lens, enabled);
      const label = enabled ? t('나가기', 'Exit') : t('연속 확대', 'Zoom through');
      put(buttons.lens.querySelector('span'), label);
      tip(
        buttons.lens,
        enabled
          ? t('연속 확대 닫기', 'Leave continuous zoom')
          : t('간소엽부터 포도당 사슬까지 연속 확대', 'Continuous zoom from lobule to glucose chains'),
      );
      if (!enabled) return;
      const pause = st.motion;
      const next = pause
        ? t('정지', 'Pause')
        : here() >= E.limit - 1e-5
          ? t('처음부터', 'Restart')
          : t('안으로', 'Inward');
      if (buttons.sweep.textContent !== next)
        buttons.sweep.innerHTML = icon(pause ? 'pause' : 'play', 13) + '<span>' + next + '</span>';
      tip(
        buttons.sweep,
        pause ? t('카메라 정지', 'Pause camera') : t('카메라로 사슬까지 이동', 'Zoom to the chains'),
      );
      pressed(buttons.sweep, pause);
    }
    function sync(cam) {
      const z = here();
      const value = length(cam.w / cam.scale);
      const i = E.index(z);
      steps.forEach((pair, k) => pressed(buttons['target' + k], i === k));
      put(u.fov, value);
      u.zoom.value = round(z * 100);
      const label = t(...steps[i]) + ' · ' + t('시야 폭 ', 'Field width ') + value;
      u.zoom.setAttribute('aria-valuetext', label);
      u.zoom.title = label;
      buttons.section.hidden = z < 15.04;
      if (!st.motion)
        put(
          buttons.sweep.querySelector('span'),
          z >= E.limit - 1e-5 ? t('처음부터', 'Restart') : t('안으로', 'Inward'),
        );
    }
    function control(k) {
      if (k === 'sweep') {
        if (!st.motion && here() >= E.limit - 1e-5) set(0);
        st.motion = !st.motion;
      } else if (/^target[0-4]$/.test(k)) {
        st.motion = false;
        set(E.stops[Number(k.at(-1))]);
      } else return false;
      return true;
    }
    function advance(dt) {
      if (!(dt > 0)) return false;
      const z = here();
      // Dwell near landmarks. The timebase belongs to the camera alone.
      const d = Math.min(...E.stops.map((q) => abs(z - q)));
      set(z + dt * (0.29 + 0.56 * clamp(d / 0.82, 0, 1)), true);
      if (here() < E.limit - 1e-5) return false;
      st.motion = false;
      return true;
    }
    function zoom(factor) {
      st.motion = false;
      if (factor > 0) set(here() + log2(factor), true);
    }
    function fit(c) {
      st.view.site = c.sites.at(-1) ?? E.defaultSite;
      set(0);
    }
    return { config, control, advance, sync, fit, zoom, set, here, name: () => t(...steps[E.index(here())]) };
  }
  S.LiverZoom = Object.freeze({ markup, create, length });
})(globalThis.HWMStudio);
