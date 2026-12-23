/* Apartment pulse history. The graph, dial and CSV share one cursor and
 * one motion assumption. The apartment clock never follows this cursor. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeWatchHistory;
  function markup(t, b) {
    return `<section id="hm-wrist-review" hidden>
  <div class="hm-wrist-traces">
   <span>${t('심박', 'Body')}</span><span>${t('시계', 'Watch')}</span><span>${t('걸음·페달', 'Step / crank')}</span>
   <small id="hm-wrist-unit">bpm</small>
  </div>
  <canvas width="728" height="202" id="hm-wrist-day" role="img"></canvas>
  <input type="range" min="0" max="1" step="1" id="hm-wrist-moment" aria-label="${t('생활 기록에서 1분씩 탐색', 'Explore one recorded minute at a time')}"/>
  <div id="hm-wrist-ticks" class="hm-wrist-ruler"><span></span><span></span><span></span></div>
  <div class="hm-wrist-period"><strong id="hm-wrist-work"></strong><span id="hm-wrist-pace"></span></div>
  <div class="hm-wrist-motion">
   <label for="hm-wrist-force">${t('운동 중 흔들림', 'Motion in exercise')}</label>
   <input type="range" id="hm-wrist-force" min="0" max="200" step="1" value="120"/>
   <output for="hm-wrist-force" id="hm-wrist-force-v"></output>
  </div>
  <div class="hm-wrist-scan">
   ${b('sweep', t('시간순으로 재생 (스페이스바)', 'Play timeline (Space)'), t('재생', 'Play'), 'aria-pressed="false"')}
   ${b('peak', t('가상 심박이 가장 높을 때', 'Highest body heart rate'), t('최고 심박', 'Peak HR'))}
   ${b('worst', t('시계와 차이가 가장 클 때', 'Largest watch difference'), t('최대 차이', 'Max gap'))}
  </div>
  <p id="hm-wrist-totals" aria-live="polite" aria-atomic="true"></p>
  <p id="hm-wrist-explain"></p>
 </section>`;
  }
  function bounds(rows, key) {
    let low = Infinity,
      high = -Infinity;
    for (const r of rows) {
      low = Math.min(low, r.hr, r[key]);
      high = Math.max(high, r.hr, r[key]);
    }
    if (high - low < 26) {
      const m = (high + low) / 2;
      low = m - 13;
      high = m + 13;
    }
    return [Math.max(0, 10 * Math.floor((low - 2) / 10)), 10 * Math.ceil((high + 2) / 10)];
  }
  const mint = '#7af3d0',
    red = '#ff9090',
    gold = '#ffc478';
  function trace(g, rows, at, key, left, top, width, height, small) {
    const [lo, hi] = bounds(rows, key),
      n = Math.max(1, rows.length - 1);
    const x = (i) => left + (i * width) / n;
    const y = (v) => top + (height * (hi - v)) / (hi - lo);
    g.save();
    g.lineJoin = 'round';
    g.lineCap = 'round';
    if (!small) {
      g.font = '22px system-ui,sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      for (const frac of [0, 0.5, 1]) {
        const v = hi - frac * (hi - lo);
        g.fillStyle = '#91aeb2';
        g.fillText(String(v), 0, y(v));
        g.fillStyle = '#87a3b12b';
        g.fillRect(left, y(v), width, 1.6);
      }
      for (let j = 1; j <= 3; j++) g.fillRect(x((j * n) / 4) - 0.7, top, 1.4, height);
      for (const row of rows)
        if (row.rhythm !== null) {
          g.fillStyle = '#fabc6324';
          g.fillRect(x(row.i - 1), top, width / n, height);
          g.fillStyle = gold;
          g.fillRect(x(row.i - 1), top + height + 8, Math.max(1, width / n), 4);
        }
    }
    const cursor = x(at);
    g.strokeStyle = '#e6fcff8c';
    g.lineWidth = small ? 2.5 : 2;
    g.beginPath();
    g.moveTo(cursor, top - 6);
    g.lineTo(cursor, top + height + 6);
    g.stroke();
    function curve(metric, color, weight, dashed) {
      g.strokeStyle = color;
      g.setLineDash(dashed ? [7, 6] : []);
      g.lineWidth = weight;
      g.beginPath();
      for (const row of rows) g.lineTo(x(row.i), y(row[metric]));
      g.stroke();
      g.setLineDash([]);
    }
    function point(metric, color, radius) {
      g.fillStyle = color;
      g.strokeStyle = '#0d202b';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cursor, y(rows[at][metric]), radius, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    curve('hr', red, small ? 4 : 7, false);
    curve(key, mint, small ? 3.4 : 4.3, !small);
    point('hr', red, small ? 6 : 9);
    point(key, mint, small ? 5 : 6.5);
    g.restore();
  }
  function chart(canvas, rows, index, key) {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (rows) trace(g, rows, index, key, 55, 16, 660, 161, false);
  }
  function clock(minutes) {
    return S.WorldView.clock(minutes) + (minutes >= 1440 ? ' +1' : '');
  }
  function create({ $, b, t, signal, change, redraw }) {
    const area = $('review'),
      canvas = $('day'),
      cursor = $('moment'),
      power = $('force');
    let session = null,
      rows = null,
      current = null,
      method = 'optical',
      summary = null;
    let next = 0,
      transport = false,
      accumulator = 0,
      index = 0,
      touch = null;
    function controls() {
      const ok = !!rows;
      b('csv').disabled = !ok;
      for (const k of ['sweep', 'peak', 'worst']) b(k).disabled = !ok || rows.length < 2;
    }
    function play(value) {
      transport = !!value && rows?.length > 1;
      if (transport && index === rows.length - 1) seek(0, false);
      b('sweep').setAttribute('aria-pressed', String(!!transport));
      b('sweep').textContent = transport ? t('일시정지', 'Pause') : t('재생', 'Play');
      accumulator = 0;
    }
    function progress() {
      const pc = Math.floor(session.progress * 100);
      $('totals').textContent = t(`맥파 계산 중 ${pc}%`, `Calculating signals ${pc}%`);
    }
    function tick() {
      next = 0;
      if (!session || signal.aborted) return;
      if (session.fill(72, 8)) {
        rows = session.rows();
        current = null;
        controls();
        update(method);
        change(index, null);
      } else {
        progress();
        // A slow software rasterizer must not throttle this CPU-only scan.
        next = setTimeout(tick, 0);
      }
    }
    function seek(minute, stop = true) {
      if (!session) return;
      if (stop) play(false);
      index = Math.max(0, Math.min(session.points.length - 1, Math.round(minute)));
      cursor.value = String(index);
      change(index, session.sample(index));
    }
    function rescan() {
      clearTimeout(next);
      rows = summary = current = null;
      controls();
      session.change(power.valueAsNumber);
      $('force-v').textContent = session.strength + '%';
      power.setAttribute('aria-valuetext', session.strength + '%');
      progress();
      seek(index);
      tick();
    }
    function show(day, at) {
      session = H.create(day);
      area.hidden = false;
      index = at;
      const n = day.at;
      cursor.max = String(n);
      cursor.disabled = !n;
      const rhythmic = session.points.some((row) => row.rhythm !== null);
      power.disabled = !rhythmic;
      const ticks = [$('ticks').children[0], $('ticks').children[1], $('ticks').children[2]];
      const first = day.start;
      ticks[0].textContent = clock(first);
      ticks[1].textContent = n ? t(`${n}분`, `${n} min`) : '';
      ticks[2].textContent = n ? clock(first + n) : '';
      $('explain').textContent = n
        ? rhythmic
          ? t(
              '지난 1분의 걸음·페달 주기에만 흔들림을 가정합니다. 각 시각의 8초 파형은 따로 합성합니다.',
              'Motion follows the preceding minute’s step or crank rate only. Each eight-second sample is simulated separately.',
            )
          : t(
              '걸음·페달 주기가 없어 흔들림은 0%입니다. 시각마다 8초씩 따로 합성합니다.',
              'No recorded step or crank rate. Each snapshot uses eight simulated seconds with no added motion.',
            )
        : t(
            '자전거를 타고 쉬어 보세요. 시간이 지나면 운동과 회복을 분 단위로 볼 수 있습니다.',
            'Ride the bike and rest. Watch exercise and recovery here one minute at a time.',
          );
      rescan();
    }
    function hide() {
      clearTimeout(next);
      next = 0;
      play(false);
      session = rows = summary = current = touch = null;
      area.hidden = true;
      b('csv').disabled = false;
    }
    function update(key) {
      method = key;
      if (!session) return;
      const point = session.points[index];
      const label = H.label(point.action, t);
      const value = clock(point.minute);
      $('work').textContent = value + ' · ' + label + (point.watts !== null ? ' ' + point.watts + ' W' : '');
      let pace = t('추가 흔들림 없음', 'No added motion');
      if (point.source === 'step_rate') pace = point.rhythm.toFixed(1) + t('걸음/분', ' steps/min');
      if (point.source === 'rpm' || point.source === 'default_rpm')
        pace = point.rhythm + ' rpm' + (point.source === 'default_rpm' ? t(' 가정', ' assumed') : '');
      $('pace').textContent = pace;
      canvas.setAttribute(
        'aria-label',
        t('가상 심박과 시계 추정치', 'Body and estimated rate') + ' · ' + value + ' · ' + label,
      );
      cursor.setAttribute('aria-valuetext', value + ' · ' + label + ' · ' + pace);
      chart(canvas, rows, index, method);
      if (rows && current !== method) {
        current = method;
        summary = H.summary(rows, current);
        const s = summary;
        $('totals').textContent =
          s.mae === null
            ? t('시작 시각 · 모의 기록', 'Initial time · simulated')
            : t(
                `운동 ${s.count}분 · 전체 ${rows.length - 1}분의 평균 절대오차 ${s.mae.toFixed(1)} bpm`,
                `${s.count} min with rhythm · mean absolute error over ${rows.length - 1} min ${s.mae.toFixed(1)} bpm`,
              );
      }
    }
    function command(k) {
      if (!session) return false;
      if (k === 'play' || k === 'sweep') {
        play(!transport);
        redraw();
        return true;
      }
      if (k === 'peak' || k === 'worst') {
        if (summary) seek(summary[k]);
        return true;
      }
      return false;
    }
    function advance(dt, blocked) {
      if (blocked && transport) play(false);
      if (!transport) return false;
      const step = Math.max(0.001, Math.min(0.32, 12 / (rows.length - 1)));
      accumulator += Math.max(0, Math.min(dt, 0.35));
      if (accumulator >= step) {
        const inc = Math.floor(accumulator / step);
        accumulator -= inc * step;
        seek(index + inc, false);
        if (index >= rows.length - 1) play(false);
      }
      return !!transport;
    }
    function drag(e) {
      if (!session || e.pointerId !== touch) return;
      const r = canvas.getBoundingClientRect();
      const frac = (((e.clientX - r.left) * canvas.width) / r.width - 55) / 660;
      const at = Math.max(0, Math.min(1, frac)) * (session.points.length - 1);
      if (Math.round(at) !== index || transport) seek(at);
    }
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!session || e.button !== 0 || !e.isPrimary || touch !== null) return;
        touch = e.pointerId;
        canvas.setPointerCapture(touch);
        drag(e);
      },
      { signal },
    );
    canvas.addEventListener('pointermove', drag, { signal });
    const release = (e) => {
      if (e.pointerId === touch) touch = null;
    };
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(k, release, { signal });
    cursor.addEventListener('input', () => seek(cursor.valueAsNumber), { signal });
    power.addEventListener(
      'input',
      () => {
        if (session) rescan();
      },
      { signal },
    );
    signal.addEventListener('abort', hide, { once: true });
    return {
      show,
      hide,
      command,
      advance,
      update,
      play,
      download() {
        return session?.ready() ? H.csv(session, method) : null;
      },
      get active() {
        return !!session;
      },
      get dial() {
        return rows && rows.length > 1 ? { rows, index } : null;
      },
    };
  }
  S.HomeWatchReview = Object.freeze({ markup, create, trace });
})(globalThis);
