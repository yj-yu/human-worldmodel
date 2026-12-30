/* Read-only comparison at the 3D tissue view. The lines are the current
 * virtual meal. The dots are available CGM changes, with no gap filling.
 * No file, sensor reading or held-out outcome enters the trajectory. */
(function (S) {
  'use strict';
  const H = S.MealHourModel;
  const times = [...H.clock, 120];
  function align(sample, age, raw, moments, outcome) {
    const visible = H.time(age);
    if (raw && raw.length > visible.length) throw new RangeError('future');
    if (outcome !== null && !(age === 120 && raw?.length === 4 && Number.isFinite(outcome)))
      throw new RangeError('outcome');
    const changes = raw ? [0, ...H.validate(raw)] : [];
    if (outcome !== null) changes.push(outcome);
    const base = sample(0);
    const path = Array.from({ length: age + 1 }, (_, at) => {
      const row = at ? sample(at) : base;
      return { at, blood: row.blood - base.blood, fluid: row.fluid - base.fluid };
    });
    const dots = changes.map((sensor, i) => {
      const tick = times[i];
      // A file reading can precede the end of its five-minute window.
      // Reveal it at the checkpoint used by the model. Anchor the premeal
      // median at zero. The endpoint is entered separately, at +120.
      const at = i > 0 && i < 4 ? (moments?.[i] ?? tick) : tick;
      if (!(Number.isFinite(at) && at > tick - 5 && at <= tick)) throw new RangeError('time');
      const a = path[Math.floor(at)],
        b = path[Math.ceil(at)];
      const value = (k) => a[k] + (b[k] - a[k]) * (at - a.at);
      const fluid = value('fluid');
      return { at, tick, sensor, blood: value('blood'), fluid, difference: sensor - fluid };
    });
    const current = dots.find((d) => d.tick === age) ?? path[age];
    return { age, path, dots, current };
  }
  function markup(t) {
    const cells = [
      ['blood', t('모의 혈액', 'Blood sim')],
      ['fluid', t('모의 조직액', 'Fluid sim')],
      ['sensor', 'CGM'],
      ['difference', t('센서 − 조직액', 'CGM − fluid')],
    ];
    return `<section id="ms-card" hidden aria-label="${t('센서와 3D 모의 비교', 'Compare CGM with 3D simulation')}">
    <div class="ms-head"><b id="ms-at"></b><span>${t('식전 대비 변화', 'Change from start')} · mg/dL</span></div>
    <div class="ms-values">${cells.map(([k, title]) => `<div><span id="ms-title-${k}">${title}</span><strong id="ms-${k}">—</strong></div>`).join('')}</div>
    <div class="ms-plot">
    <svg id="ms-chart" aria-hidden="true"></svg>
    <input type="range" id="ms-time" min="0" max="120" step="1" value="0" aria-label="${t('식후 시간, 분', 'Minutes since meal onset')}">
    <div class="ms-axis" aria-hidden="true">${[0, 30, 60, 90, 120].map((x) => `<span>${x}</span>`).join('')}</div>
    </div>
    <div class="ms-times" role="group" aria-label="${t('3D와 센서 비교 시점', '3D and sensor checkpoint')}">
     ${times.map((at) => `<button type="button" data-ms-at="${at}">${at ? '+' + at + t('분', ' min') : t('식전', 'Start')}</button>`).join('')}
    </div>
    <div id="ms-note"></div>
   </section>`;
  }
  function addForecast(row, series) {
    if (!series) return;
    const { age, path, dots } = row;
    if (age < 60 || dots.length !== 4) throw new RangeError('prefix');
    row.rolling = !!series.rolling;
    row.future = series.future;
    if (row.rolling) {
      for (const p of row.future) {
        if (p.at > age + 15 || p.from > age || !Number.isFinite(p.center) || !Number.isFinite(p.origin))
          throw new RangeError('issue');
      }
      if (series.mid) {
        const { at, sensor } = series.mid;
        if (!(at > 40 && at <= 45 && Number.isFinite(sensor))) throw new RangeError('time');
        dots.splice(3, 0, { at, tick: 45, sensor });
      }
    }
    for (const [i, at] of S.MealPathModel.steps.entries()) {
      if (at > age || !Number.isFinite(series.truth[i])) continue;
      const sensor = series.truth[i],
        dot = { ...path[at], tick: at, sensor, difference: sensor - path[at].fluid };
      dots.push(dot);
      if (at === age) row.current = dot;
    }
  }
  function chart(row, width, height) {
    const { age, path, dots } = row;
    const levels = path.flatMap((p) => [p.blood, p.fluid]).concat(dots.map((p) => p.sensor));
    const future = row.future ?? [];
    for (const p of future) levels.push(p.center);
    const low = 5 * Math.floor(Math.min(-2, ...levels) / 5),
      high = 5 * Math.ceil(Math.max(2, ...levels) / 5);
    const left = 35,
      right = width - 10,
      top = 9,
      bottom = height - 9;
    const x = (v) => (left + (v / 120) * (right - left)).toFixed(2),
      y = (v) => (top + ((high - v) / (high - low)) * (bottom - top)).toFixed(2);
    const line = (k, color) =>
      `<path fill="none" stroke="${color}" stroke-width="2" d="${path.map((p, i) => (i ? 'L' : 'M') + x(p.at) + ',' + y(p[k])).join('')}"/>`;
    const overlay = future.length
      ? `<g class="ms-future" stroke="#d6b3ff" stroke-width="1.8" fill="none">
     <path stroke-dasharray="4 3" d="${row.rolling ? future.map((p) => 'M' + x(p.from) + ' ' + y(p.origin) + ' L' + x(p.at) + ' ' + y(p.center)).join(' ') : 'M' + x(dots[3].at) + ' ' + y(dots[3].sensor) + ' ' + future.map((p) => 'L' + x(p.at) + ' ' + y(p.center)).join(' ')}"/>
     ${future.map((p) => `<circle cx="${x(p.at)}" cy="${y(p.center)}" r="5.5"/>`).join('')}</g>`
      : '';
    const labels = [high, low];
    if (y(0) - top > 14 && bottom - y(0) > 14) labels.push(0);
    return `<rect x="${x(age)}" y="${top}" width="${(right - Number(x(age))).toFixed(2)}" height="${bottom - top}" fill="#091826"/>
    <path stroke="#2b4255" d="M${left} ${top}H${right}M${left} ${bottom}H${right} ${[...times, 90].map((v) => 'M' + x(v) + ' ' + top + 'V' + bottom).join('')}"/>
    <path stroke="#63788d" stroke-dasharray="3 3" d="M${left} ${y(0)}H${right}"/>
    <g fill="#bfd1e3" text-anchor="end" font-size="11">${labels.map((v) => `<text x="29" y="${y(v)}" dy="4">${v}</text>`).join('')}</g>
    ${line('blood', '#fc9397')}${line('fluid', '#6ce0da')}
    <path stroke="#bed3df" d="M${x(age)} 2V${height - 2}"/>
    ${overlay}
    <g class="ms-dots" fill="#ffd585" stroke="#07101a" stroke-width="1.2">
     ${dots.map((p) => `<circle cx="${x(p.at)}" cy="${y(p.sensor)}" r="${p.tick === age ? 4.9 : 3.7}"/>`).join('')}
    </g>`;
  }

  function create(root, l, on, seek) {
    const { t } = l,
      q = (k) => root.querySelector('#ms-' + k);
    const text = (k, v) => (q(k).textContent = v);
    const picks = Array.from(q('card').querySelectorAll('[data-ms-at]'));
    const keys = ['blood', 'fluid', 'sensor', 'difference'];
    const time = q('time');
    const svg = q('chart');
    let active = null;
    function paint() {
      if (!active) return;
      const w = svg.clientWidth,
        h = svg.clientHeight;
      if (w > 50 && h > 20) svg.innerHTML = chart(active, w, h);
    }
    const resize = new ResizeObserver(paint);
    resize.observe(svg);
    on(time, 'input', () => seek(time.valueAsNumber));
    for (const el of picks) on(el, 'click', () => seek(Number(el.dataset.msAt)));
    function clear() {
      if (q('card').hidden) return;
      q('card').hidden = true;
      active = null;
      svg.replaceChildren();
      for (const k of keys) text(k, '—');
      for (const k of ['at', 'note', 'title-sensor']) text(k, '');
      time.value = '0';
      time.removeAttribute('aria-valuetext');
      time.style.removeProperty('--tg-value');
      for (const el of picks) el.removeAttribute('aria-pressed');
    }
    function draw(lap, age, raw, moments, outcome, origin, series = null, trajectory = false) {
      const row = align(lap.sample, age, raw, moments, outcome);
      addForecast(row, series);
      const p = row.current;
      const stamp = '+' + age + t('분', ' min');
      text('at', l.at(lap.body.start, lap.start + age) + ' · ' + stamp);
      text('title-sensor', origin);
      q('card').hidden = false;
      active = row;
      paint();
      time.value = String(age);
      time.style.setProperty('--tg-value', (100 * age) / 120 + '%');
      time.setAttribute('aria-valuetext', stamp);
      const stops = trajectory ? [60, ...S.MealPathModel.steps] : times;
      for (const [i, el] of picks.entries()) {
        const at = stops[i];
        if (Number(el.dataset.msAt) !== at) {
          el.dataset.msAt = String(at);
          el.textContent = at ? '+' + at + t('분', ' min') : t('식전', 'Start');
        }
        el.setAttribute('aria-pressed', String(at === age));
      }
      for (const k of keys) text(k, Number.isFinite(p[k]) ? S.FruitView.number(p[k]) : '—');
      const mark = '+' + Number(p.at.toFixed(3));
      const info =
        p.at !== age
          ? t(
              `${mark}분 기록에 맞춘 모의값입니다. 3D는 ${stamp}입니다.`,
              `Values aligned at ${mark} min. 3D shows ${stamp}.`,
            )
          : p.sensor === undefined
            ? age === 120
              ? t(
                  '결과 확인을 선택하면 120분 센서값과 비교합니다.',
                  'Reveal the outcome to compare the 120-min reading.',
                )
              : t('이 시각에는 적용한 센서값이 없습니다.', 'No CGM reading applied at this time.')
            : age === 0
              ? t('각 기록의 식전값을 기준으로 삼습니다.', 'Each change uses its own starting level.')
              : t(
                  '점은 센서 기록입니다. 두 선은 모의값입니다.',
                  'Dots mark CGM inputs. Both curves are simulated.',
                );
      const next = series?.future.find((v) => (series.rolling && age < 120 ? v.at > age : v.at >= age));
      text(
        'note',
        next && p.at === age
          ? t('보라색 점선 · ', 'Purple dashes · ') +
              series.label +
              ' · +' +
              next.at +
              t('분 ', ' min ') +
              S.FruitView.number(next.center) +
              ' mg/dL'
          : info,
      );
    }
    return {
      draw,
      clear,
      dispose() {
        clear();
        resize.disconnect();
      },
    };
  }
  S.MealProbe = Object.freeze({ align, markup, create });
})(globalThis.HWMStudio);
