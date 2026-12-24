/* A reversible layer in the window experiment. Draw on B or use the
 * straight pass control. Changing the lens never paints on another room. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    C = S.HomeWipe;
  function tools(t, button) {
    return `<div id="hd-clean-tools" hidden>
    <div>
     ${button('sweep', t('한 번 닦기', 'One pass'))}
     ${button('undo', t('마지막 닦기 취소', 'Undo last wipe'), t('한 번 취소', 'Undo'))}
     ${button('reset', t('닦기 모두 취소하고 환기 비교로 돌아가기', 'Clear wipes and restore ventilation comparison'), t('초기화', 'Reset'))}
    </div>
    <label><input id="hd-same" type="checkbox">${t('거실 창은 A와 같게', 'Match the living window to A')}</label>
    <small id="hd-clean-hint"></small>
    <output id="hd-taken"></output>
   </div>`;
  }
  function option(t, button) {
    return button(
      'wipe',
      t('B의 유리를 직접 닦기', 'Wipe glass in B'),
      t('닦기', 'Wipe'),
      'aria-pressed="false"',
    );
  }
  function cursor() {
    return `<span id="hd-ring" hidden aria-hidden="true"></span>`;
  }
  function create({ scope, t, $, signal, redraw, refresh, selectB, stop }) {
    let state,
      pointer = null,
      sample,
      zone,
      side,
      plan,
      playing,
      rect;
    const series = new Map();
    const overlay = scope.querySelector('#hm-dew-window');
    function reset() {
      cancel();
      series.clear();
      state = sample = rect = null;
      delete scope.dataset.wiping;
    }
    function use(name, sweepTimes = [], arm = false) {
      cancel();
      if (!series.has(name)) {
        const strokes = sweepTimes.map((at) => C.sweep(0, at));
        const armed = arm || strokes.length > 0;
        series.set(name, {
          armed,
          strokes,
          same: armed,
          timeline: strokes.length ? C.schedule(strokes) : null,
        });
      }
      state = series.get(name);
      $('same').checked = state.same;
    }
    function tip() {
      return state.strokes.length >= C.limit
        ? t(
            '48회까지 기록합니다. 이전 동작을 취소해 주세요.',
            '48 passes recorded. Undo a pass to add another.',
          )
        : state.armed && side === 'b'
          ? t('B 유리 위를 끌거나 한 번 닦기를 누르세요.', 'Drag on glass B or choose One pass.')
          : t('닦기를 다시 눌러 새 자국을 그립니다.', 'Choose Wipe again to add a stroke.');
    }
    function drawInfo() {
      const { strokes, armed, same } = state;
      const show = armed || strokes.length > 0;
      const active = armed && !playing && side === 'b';
      $('clean-tools').hidden = !show;
      $('wipe').setAttribute('aria-pressed', String(active));
      $('undo').disabled = strokes.length === 0;
      $('sweep').disabled = strokes.length >= C.limit;
      $('after').disabled = same || $('seek').disabled;
      $('opening').disabled = same;
      for (const id of ['opening', 'after']) $(id).closest('label').hidden = same;
      if (active) scope.dataset.wiping = 'true';
      else delete scope.dataset.wiping;
      $('taken').textContent = '';
      $('cloth').hidden = !show;
      if (!show) return;
      $('clean-hint').textContent = tip();
      const parts = sample.b.patches?.[zone]?.filter((p) => p.id) ?? [];
      const area = parts.reduce((s, p) => s + p.area, 0);
      const local = parts.reduce((s, p) => s + p.area * p.depth, 0);
      const count = strokes.filter((c) => c.at <= sample.at).length;
      const towel = t('천에 ', 'On cloth ') + sample.b.wiped.toFixed(3) + ' g';
      $('taken').textContent = towel + ' · ' + count + '/' + strokes.length + t('회', ' passes');
      $('cloth').textContent = pointer
        ? t('닦는 중 ', 'Wiping ') + pointer.pen.area.toFixed(3) + ' m²'
        : !count && active
          ? t('유리를 끌어 닦기', 'Drag over the glass')
          : 'B · ' + towel + (area ? t(' · 닦은 곳 ', ' · Patch ') + (local / area).toFixed(2) + ' µm' : '');
      if (area)
        $('taken').textContent +=
          '\n' +
          t('이 창에서 닦은 면적 ', 'Wiped here ') +
          area.toFixed(3) +
          ' m² · ' +
          t('현재 ', 'Now ') +
          local.toFixed(3) +
          ' g';
    }
    function status(point, i, k, flat, isPlaying) {
      sample = point;
      zone = i;
      side = k;
      plan = flat;
      playing = isPlaying;
      if (pointer && (zone !== pointer.zone || sample.at !== pointer.at || side !== 'b' || playing)) cancel();
      drawInfo();
    }
    function config() {
      const { same, timeline } = state;
      return { sameWindow: same, wipes: timeline };
    }
    function change() {
      state.timeline = state.strokes.length ? C.schedule(state.strokes) : null;
      $('same').checked = state.same;
      stop();
      selectB();
      refresh();
    }
    function command(key) {
      if (!['wipe', 'undo', 'reset', 'sweep'].includes(key)) return false;
      cancel();
      if (key === 'wipe') {
        const active = state.armed && side === 'b' && !playing;
        state.armed = !active;
        if (!state.strokes.length) state.same = state.armed;
      } else if (key === 'reset') {
        state.strokes = [];
        state.armed = state.same = false;
      } else if (key === 'undo') {
        state.strokes.pop();
        if (!state.strokes.length) state.armed = true;
      } else if (state.strokes.length < C.limit) {
        state.strokes.push(C.sweep(zone, sample.at));
      }
      change();
      return true;
    }
    $('same').addEventListener(
      'input',
      () => {
        cancel();
        state.same = $('same').checked;
        change();
      },
      { signal },
    );
    function surface(i, k, record = sample[k]) {
      return record.patches?.[i]?.[0]?.depth ?? record.rooms[i].depth;
    }
    function place(scene, area) {
      rect = area;
      if (!sample || (!plan && side !== 'b')) return;
      if (!state.timeline && !pointer) return;
      const paint = state.timeline ?? pointer.timeline;
      scene.dewdrops = scene.dewdrops.map((d, i) => surface(i, 'b'));
      scene.wipeMask = paint.picture(sample.b, pointer?.pen);
    }
    function mark(view, x, y) {
      const pt = plan
        ? S.HomeGlassPlan.hit(rect, zone, x, y, state.armed, sample.b.opening)
        : pointer.probe?.(x, y, zone)
          ? C.hit(view, zone, sample.b.opening, x, y)
          : null;
      const valid = pointer.pen.move(pt);
      $('ring').hidden = !valid;
      if (valid) {
        const r = overlay.getBoundingClientRect(),
          host = scope.getBoundingClientRect();
        let size = 48;
        if (!plan) {
          const [u, v] = pt;
          const world = C.world(zone, sample.b.opening, u, v);
          const top = view.project([world[0], v + C.radius, world[2]]);
          if (top) size = Math.max(18, Math.min(210, Math.hypot(top[0] - x, top[1] - y) * 2));
        }
        Object.assign($('ring').style, {
          left: x + host.left - r.left + 'px',
          top: y + host.top - r.top + 'px',
          width: size + 'px',
          height: size + 'px',
        });
        drawInfo();
        redraw();
      }
    }
    function down(view, id, x, y, glassProbe) {
      if (!scope.dataset.wiping || !view || !sample || !rect) return false;
      if (pointer || state.strokes.length >= C.limit) return true;
      stop();
      const probe = plan ? null : glassProbe?.();
      const opening = sample.b.opening;
      const exposed = plan
        ? null
        : (u, v) => {
            const p = view.project(C.world(zone, opening, u, v));
            return p && probe?.(p[0], p[1], zone);
          };
      pointer = {
        id,
        probe,
        at: sample.at,
        zone,
        pen: C.brush(zone, opening, exposed),
        timeline: state.timeline ?? C.schedule([]),
      };
      mark(view, x, y);
      return true;
    }
    function move(view, id, x, y) {
      if (!pointer) return false;
      if (pointer.id === id) mark(view, x, y);
      return true;
    }
    function cancel() {
      pointer = null;
      $('ring').hidden = true;
    }
    function end(id, apply) {
      if (!pointer || pointer.id !== id) return false;
      const { pen, at } = pointer;
      cancel();
      if (apply && pen.cells.length) {
        state.strokes.push(pen.event(at));
        change();
      } else {
        drawInfo();
        if (apply)
          $('clean-hint').textContent = t(
            '창틀이나 열린 틈을 피해 유리를 닦아 보세요.',
            'Choose glass, away from the frame or opening.',
          );
        redraw();
      }
      return true;
    }
    return {
      reset,
      use,
      config,
      command,
      status,
      place,
      down,
      move,
      end,
      cancel,
      surface,
      get armed() {
        return !!scope.dataset.wiping;
      },
      get painting() {
        return !!pointer;
      },
    };
  }
  S.HomeWipeView = Object.freeze({ create, tools, option, cursor });
})(globalThis);
