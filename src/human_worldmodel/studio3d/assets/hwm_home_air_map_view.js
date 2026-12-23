/* An independent room experiment on the same minute boundaries as the
 * household preview. Drag the camera or place a probe over any room. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    F = S.HomeAirReplay,
    V = S.HomeAirVolume,
    R = S.HomeRoomFlow,
    M = S.HomeAirMap;
  const names = {
    window: ['창가', 'Window'],
    bed: ['침대', 'Bed'],
    bike: ['자전거', 'Bike'],
    table: ['식탁', 'Table'],
    bath: ['욕실', 'Bath'],
    free: ['내 센서', 'My sensor'],
  };
  const label = (id, t) => t(...names[id]);
  function markup(t, btn, flat) {
    const icon = S.WorldView.icon;
    const b = (id, name, text = '', extra = '') => btn('air-' + id, name, text, extra);
    return `<aside id="hm-journey-air" hidden aria-label="${t('집 안 공기 지도', 'Indoor air map')}">
    <div class="haf-top">
      ${b('close', t('공기 지도 닫기', 'Close air map'), icon('left', 16))}
      <b>${t('집 안 공기', 'Room air')}</b>
      ${flat ? '' : b('mode', t('부피와 단면 전환', 'Toggle volume and slice'), t('입체', 'Volume'), 'aria-pressed="true"')}
      ${b('csv', t('이 위치의 계획과 비교안 CSV', 'Export both forecasts here'), 'CSV', 'disabled')}
    </div>
    <div class="haf-tab" role="group" aria-label="${t('표시할 농도', 'Displayed concentration')}">
     ${b('pm', t('초미세먼지', 'Fine particles'), t('초미세먼지', 'PM₂.₅'))}
     ${b('co2', t('이산화탄소', 'Carbon dioxide'), 'CO₂')}
    </div>
    <div class="haf-probe">
      <select id="haf-site" aria-label="${t('측정 위치', 'Probe location')}">
       ${Object.keys(names)
         .map((k) => `<option value="${k}" ${k === 'free' ? 'disabled' : ''}>${label(k, t)}</option>`)
         .join('')}
      </select>
      <label for="haf-height">${t('높이', 'Height')}</label>
      <input id="haf-height" type="range" min="0" max="5" value="3" step="1">
      <b id="haf-metres"></b>
    </div>
    <div class="haf-values" role="group" aria-label="${t('지도에 표시할 창문 조건', 'Choose which window setting to show')}">
      ${['plan', 'alt']
        .map((k, i) =>
          b(
            k,
            i ? t('비교안 보기', 'Show alternative') : t('계획 보기', 'Show plan'),
            `<span><i></i><span id="haf-${k}"></span></span><b id="haf-${k}-n">…</b><small class="haf-unit"></small>`,
          ),
        )
        .join('')}
    </div>
    <div class="haf-line"><b id="haf-gap"></b><span id="haf-mean"></span></div>
    <div id="haf-plot">
     <svg viewBox="0 0 310 88" preserveAspectRatio="none" aria-hidden="true">
      <g stroke="#bddbee24"><path d="M0 7H310M0 44H310M0 81H310"/></g>
      <path id="haf-other"/><path id="haf-route"/><path id="haf-tick"/><circle id="haf-dot" r="3"/>
     </svg>
     <input id="haf-time" type="range" step="1" aria-label="${t('공기 지도 시각', 'Room map time')}">
    </div>
    <div class="haf-line haf-times"><span id="haf-start"></span><b id="haf-at"></b><span id="haf-end"></span></div>
    <div class="haf-alt">
      <span>${t('비교안 창문', 'Alternative')}</span>
      ${[0, 50, 100].map((n, i) => b('set-' + n, t('창문 ', 'Window ') + n + '%', t(['닫기', '절반', '활짝'][i], ['Closed', 'Half', 'Open'][i]))).join('')}
    </div>
    <div class="haf-scale"></div>
    <div class="haf-line haf-keys"><span id="haf-low"></span><span id="haf-mid"></span><span id="haf-high"></span></div>
    <div id="haf-source"></div>
    <div id="haf-budget"></div>
    <div id="haf-info">${t('원하는 곳을 눌러 센서를 옮기세요. 실내 수치는 모형 추정값입니다.', 'Tap anywhere to move the probe. Indoor readings are simulated.')}</div>
    <details>
     <summary>${t('흐름 방향과 확산 설정', 'Airflow and mixing settings')}</summary>
     <label>${t('창문 유입', 'Inlet')}<select id="haf-inlet">
      <option value="low">${t('아래쪽', 'Lower')}</option><option value="high">${t('위쪽', 'Upper')}</option>
     </select></label>
     <label>${t('확산계수', 'Diffusivity')}<select id="haf-mix">
      <option value="0.004">0.004 m²/s</option><option value="0.012" selected>0.012 m²/s</option><option value="0.036">0.036 m²/s</option>
     </select></label>
     <p>${t('유입 방향과 확산계수는 두 경우에 똑같이 적용하는 가정입니다. 1,920개 공간에서 계산합니다. 색은 칸 사이를 보간하고 숫자는 그 칸의 값입니다.', 'Both cases share these assumptions in 1,920 cells. Colour interpolates between cells. Numbers use the selected cell.')}</p>
     <p>${t('비교안은 처음부터 창문을 선택한 만큼 엽니다. 실내 초미세먼지는 외부 유입만, CO₂는 외기와 호흡을 반영합니다. 배출 위치의 농도는 들이마신 양으로 해석할 수 없습니다.', 'The alternative holds the selected opening from the start. PM₂.₅ comes from outdoors. CO₂ includes outdoor air and exhalation. A source cell cannot measure an inhaled dose.')}</p>
     <p id="haf-origin"></p>
    </details>
    <div id="haf-progress" role="status" hidden></div>
   </aside>`;
  }
  function create({ track, t, panel, el, button, clock, save, redraw, seek, layer, flat, pause }) {
    const pane = el('air');
    if (!pane) return null;
    const $ = (k) => pane.querySelector('#haf-' + k),
      btn = (k) => button('air-' + k);
    const pressed = (k, v) => btn(k)?.setAttribute('aria-pressed', String(v));
    const say = (id, v) => {
      if ($(id).textContent !== v) $(id).textContent = v;
    };
    const mesh = R.mesh(),
      heights = mesh.Y.centers;
    const { start, day } = track;
    let run = null,
      compare = false,
      key = 'pm',
      site = 'window',
      height = 3,
      free,
      volume = !flat;
    let last = null,
      field = null,
      pins = [],
      camera = null,
      timer = 0,
      raf = 0,
      surface = null,
      velocity = null;
    let paths = [],
      markers = [],
      generation = 0;
    const reduced = root.matchMedia('(prefers-reduced-motion: reduce)');
    const probe = (id = site) => {
      const [x, z] = id === 'free' ? free : F.sites[id];
      return F.sensor(x, heights[height], z);
    };
    const decimals = () => (key === 'pm' ? 1 : 0);
    const format = (x) => x.toFixed(decimals());
    const unit = () => (key === 'pm' ? 'µg/m³' : 'ppm');
    function update() {
      last = null;
      redraw();
    }
    let requested = start.at,
      waiting = false;
    function build() {
      clearTimeout(timer);
      if (pane.hidden) return;
      const at = run.advance(run.end, 12);
      const busy = at < run.end;
      $('progress').hidden = !busy;
      btn('csv').disabled = busy;
      if (busy) {
        pane.dataset.complete = 'false';
        say(
          'progress',
          t('계산 중 ', 'Computing ') + Math.floor((100 * (at - run.start)) / (run.end - run.start)) + '%',
        );
        timer = setTimeout(build, 0);
      }
      // Keep the route responsive. Do not redraw the entire WebGL room
      // each time another chunk of an overnight simulation completes.
      if (!busy || (waiting && at >= requested)) update();
    }
    function reset() {
      generation++;
      const prior = run?.override;
      run = F.create(track, Number($('mix').value), $('inlet').value === 'high');
      if (prior !== undefined) run.change(prior);
      field = null;
      velocity = null;
      last = null;
      build();
      update();
    }
    function open(initial) {
      pause();
      if (!flat) layer('map');
      pane.hidden = false;
      pane.scrollTop = 0;
      panel.dataset.tracing = 'true';
      panel.dataset.air = 'true';
      btn('open').setAttribute('aria-expanded', 'true');
      if (initial) {
        key = initial;
        seek(S.HomeJourney.seek(track, Math.min(day.at, start.at + 10)));
      }
      $('time').min = start.at;
      $('time').max = day.at;
      say('start', clock(start.at));
      say('end', clock(day.at));
      if (!run) reset();
      else build();
      btn(key).focus({ preventScroll: true });
      update();
    }
    function stop() {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      raf = 0;
      surface = null;
    }
    function close(focus = false) {
      if (pane.hidden) return;
      stop();
      pane.hidden = true;
      pins = [];
      field = null;
      last = null;
      delete panel.dataset.air;
      panel.dataset.tracing = 'false';
      btn('open').setAttribute('aria-expanded', 'false');
      if (focus) btn('open').focus({ preventScroll: true });
      redraw();
    }
    function click(k) {
      if (k === 'open') return pane.hidden ? open() : close(true);
      if (!run || pane.hidden) return;
      if (k === 'close') return close(true);
      if (k === 'csv') return save(F.csv(run, probe(), start.start), 'room-air-' + site + '.csv');
      if (k === 'mode') volume = !volume;
      else if (k === 'pm' || k === 'co2') key = k;
      else if (k === 'plan' || k === 'alt') compare = k === 'alt';
      else if (k.startsWith('set-')) {
        compare = true;
        run.change(Number(k.slice(4)));
        field = null;
        build();
      } else return;
      update();
    }
    $('site').addEventListener('change', () => {
      site = $('site').value;
      update();
    });
    $('height').addEventListener('input', () => {
      height = $('height').valueAsNumber;
      volume = false;
      update();
    });
    $('time').addEventListener('input', () => seek(S.HomeJourney.seek(track, $('time').valueAsNumber)));
    for (const id of ['mix', 'inlet']) $(id).addEventListener('change', reset);
    function select(x, y) {
      if (!field || !camera) return;
      const pin = pins.find(
        (p) =>
          (Math.abs(p.x - x) < p.width * 0.5 + 3 && Math.abs(p.y - y) < p.height * 0.5 + 3) ||
          Math.hypot(p.sx - x, p.sy - y) < 10,
      );
      if (pin) site = pin.id;
      else {
        const hit = M.pick(camera, field, x, y),
          [a, b, c, d] = S.HomeMap.extent;
        if (!hit || hit[0] < a || hit[0] > c || hit[1] < b || hit[1] > d) return;
        free = hit;
        site = 'free';
      }
      update();
    }
    const attr = (k, name, v) => $(k).setAttribute(name, v);
    let shape = '',
      plotY;
    function drawGraph(at, slot) {
      const count = run.current() - start.at,
        total = day.at - start.at;
      const series = (values) => values.slice(0, count + 1).map((v) => v[key][slot]);
      const id = [count, slot, key, run.override, generation].join();
      if (id !== shape) {
        shape = id;
        const a = series(run.actual),
          b = series(run.other);
        const lo = Math.min(...a, ...b),
          hi = Math.max(...a, ...b);
        const height = Math.max(hi - lo, key === 'pm' ? 1 : 20);
        const y = (v) => (44 - (74 * (v - (lo + hi) / 2)) / height).toFixed(2);
        const graph = (values) =>
          'M' + values.map((v, i) => ((310 * i) / total).toFixed(2) + ',' + y(v)).join('L');
        attr('route', 'd', graph(a));
        attr('other', 'd', graph(b));
        plotY = y;
      }
      const x = ((310 * (at - start.at)) / total).toFixed(2);
      const value = (compare ? run.other : run.actual)[at - start.at][key][slot];
      attr('tick', 'd', 'M' + x + ' 0V88');
      attr('dot', 'cx', x);
      attr('dot', 'cy', plotY(value));
      attr('dot', 'fill', compare ? '#ffbf86' : '#82f6d7');
      $('time').value = at;
      attr('time', 'aria-valuetext', clock(at) + ' · ' + format(value) + ' ' + unit());
      say('at', clock(at));
    }
    function draw(cursor) {
      if (pane.hidden) return;
      requested = cursor.at;
      waiting = requested > run.current();
      pane.setAttribute('aria-busy', String(waiting));
      if (waiting) {
        field = null;
        velocity = null;
        paths = [];
        markers = [];
        last = null;
        return;
      }
      const at = requested;
      const pick = probe(),
        slot = pick.index;
      const c = [
        at,
        slot,
        height,
        key,
        compare,
        volume,
        run.override,
        run.current(),
        generation,
        site,
      ].join();
      if (c !== last) {
        last = c;
        const f = run.frame(at, compare),
          { actual, other, shown, row } = f;
        const plan = actual[key][slot],
          alt = other[key][slot],
          delta = alt - plan;
        const scale = V.scale(run.rows, run.actual[0], key);
        const viewTag = [generation, key, at, compare, run.override, height, volume].join(',');
        field = { at, scale, values: shown[key], y: pick.y, volume, stamp: viewTag, drawn: false };
        if (velocity !== f.field) {
          velocity = f.field;
          paths = M.lines(velocity);
        }
        pressed('pm', key === 'pm');
        pressed('co2', key === 'co2');
        pressed('mode', volume);
        if (!flat) btn('mode').textContent = volume ? t('입체', 'Volume') : t('단면', 'Slice');
        pressed('plan', !compare);
        pressed('alt', compare);
        for (const n of [0, 50, 100]) pressed('set-' + n, n === run.override);
        for (const el of pane.querySelectorAll('.haf-unit')) el.textContent = unit();
        $('site').value = site;
        say('metres', pick.y.toFixed(2) + ' m');
        attr('height', 'aria-valuetext', pick.y.toFixed(2) + ' m');
        say('plan', t('계획 ', 'Plan ') + row.room.opening + '%');
        say('alt', t('비교 ', 'Alt ') + run.override + '%');
        say('plan-n', format(plan));
        say('alt-n', format(alt));
        const gap = Number(format(delta));
        say('gap', t('비교안 ', 'Alt ') + (gap > 0 ? '+' : '') + format(gap) + ' ' + unit());
        say('mean', t('집 평균 ', 'Home mean ') + format(shown.mean[key]));
        say('low', scale.low);
        say('mid', scale.mid);
        say('high', scale.high + (key === 'co2' ? '+' : '') + ' ' + unit());
        const name =
          typeof row.room.ambient === 'number'
            ? t('실외 설정', 'Outdoor input')
            : t('서울', 'Seoul') + ' ' + outdoorDate(row);
        say(
          'source',
          key === 'pm'
            ? name + ' · ' + row.outdoor.toFixed(2) + ' µg/m³'
            : t('CO₂ 배출 추정 ', 'Modelled CO₂ source ') + row.first.toFixed(2) + ' L/min',
        );
        const ach = S.HomeAir.exchange({ ...row.room, opening: f.opening });
        say(
          'budget',
          t('환기 ', 'Exchange ') +
            ach.toFixed(2) +
            t('회/시간', ' /h') +
            ' · ' +
            t('청정기 ', 'CADR ') +
            row.room.cadr +
            ' m³/h',
        );
        say(
          'origin',
          t(
            '이동 중에는 보행 1분이 누적된 위치를 사용합니다. 현재 선택한 칸의 중심은 ',
            'For walking we use the position at the minute crossing. The selected cell centre is ',
          ) +
            [pick.x, pick.y, pick.z].map((x) => x.toFixed(2)).join(', ') +
            ' m.',
        );
        drawGraph(at, slot);
        const ids = [site, ...['window', 'bed', 'bike', 'table', 'bath'].filter((k) => k !== site)];
        markers = ids.map((id) => {
          const place = probe(id);
          return {
            id,
            place,
            active: id === site,
            label: label(id, t),
            value: format(shown[key][place.index]),
          };
        });
        Object.assign(pane.dataset, {
          at,
          site,
          index: slot,
          key,
          height,
          compare,
          opening: f.opening,
          volume,
          plan,
          alt,
          mean: shown.mean[key],
          diffusion: run.diffusion,
          reverse: run.reverse,
          complete: run.current() === run.end,
        });
      }
      cursor.scene.airField = field;
      cursor.scene.breezeReverse = run.reverse;
      if (compare) {
        cursor.scene.opening = run.override;
        cursor.scene.reach = null;
      }
    }
    function outdoorDate(row) {
      return S.HomeParticles.boundary(row.room.ambient, start.start + row.at).date || '';
    }
    let lastPaint = 0;
    function refresh(now) {
      if (!surface) return;
      const { canvas, w, h, view, area, air, marks, streams } = surface;
      pins = M.paint(canvas, w, h, view, area, air, marks, streams, reduced.matches ? 0 : now * 0.001);
      lastPaint = now;
    }
    function animate(now) {
      raf = 0;
      if (!surface || !surface.streams.length || reduced.matches || pane.hidden) return;
      if (now - lastPaint >= 40) refresh(now);
      raf = requestAnimationFrame(animate);
    }
    function overlay(canvas, w, h, view, area) {
      camera = view;
      surface = { canvas, w, h, view, area, air: field, marks: markers, streams: paths };
      pane.dataset.render = field ? (field.drawn ? 'volume' : 'canvas') : 'pending';
      refresh(performance.now());
      if (!raf && paths.length && !reduced.matches) raf = requestAnimationFrame(animate);
    }
    return {
      click,
      draw,
      overlay,
      open,
      close,
      select,
      dispose: stop,
      get visible() {
        return !pane.hidden;
      },
    };
  }
  S.HomeAirViewMap = Object.freeze({ markup, create });
})(globalThis);
