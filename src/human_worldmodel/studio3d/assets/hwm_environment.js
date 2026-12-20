/* A short environmental intervention on the current timeline. A preview
 * is a complete branch of the solver. It never mutates the active run. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    W = S.WorldSession,
    V = S.WorldView;
  const keys = ['oxygen', 'hr', 'evap', 'ceiling', 'sweatRate', 'stepRate', 'energy', 'breaths', 'glucose'];
  function markup({ t, name }) {
    const field = (
      id,
      label,
      unit,
      min,
      max,
      step,
      value,
    ) => `<label class="we-input" for="we-${id}"><span>${label}</span>
 <input type="number" required min="${min}" max="${max}" step="${step}" id="we-${id}" value="${value}"><small>${unit}</small></label>`;
    const toggle = (id, label, on = false) =>
      `<label class="we-toggle"><input id="we-${id}" type="checkbox" ${on ? 'checked' : ''}>${label}</label>`;
    const button = (id, text) => `<button type="button" id="we-${id}">${text}</button>`;
    return `<div class="we-top">
<h2>${t('환경 바꾸기', 'Change environment')}</h2>
${button('undo', V.icon('undo', 15) + t('실행 취소', 'Undo'))}</div>
<div id="we-current"></div>
<div id="we-setup">
 <div class="we-duration">${field('duration', t('적용 시간', 'Duration'), t('분', 'min'), 1, 480, 1, 15)}<span id="we-clock"></span></div>
 <section class="we-controls">
  <div class="we-wind">${toggle('flow', t('몸 기준 풍속', 'Relative wind'), true)}${V.icon('wind', 24)}</div>
  <div id="we-breeze">
   <div id="we-mode" role="group" aria-label="${t('바람 방향', 'Direction')}">
   ${[t('맞바람', 'Headwind'), t('무풍', 'Still'), t('뒷바람', 'Tailwind')].map((label, i) => `<button type="button" data-we-dir="${1 - i}" aria-pressed="${!i}">${label}</button>`).join('')}
   </div>
   <div id="we-velocity"><input type="range" min=".1" max="12.5" step=".1" value="6" aria-label="${t('풍속 조절', 'Adjust wind speed')}" id="we-range">
     ${field('speed', t('풍속', 'Speed'), 'm/s', 0.1, 12.5, 0.1, 6)}</div>
  </div>
  <div class="we-pair">${toggle('temp', t('기온', 'Temperature'))}${field('temperature', t('섭씨 온도', 'Celsius'), '°C', 20, 42, 0.1, 32)}</div>
  <div class="we-pair">${toggle('rh', t('상대습도', 'Humidity'))}${field('humidity', t('상대습도 비율', 'Relative humidity'), '%', 0, 100, 1, 70)}</div>
 </section>
</div>
<div class="we-heading"><h3 id="we-title"></h3><select id="we-key" aria-label="${t('비교 지표', 'Outcome')}">${keys.map((k) => `<option value="${k}">${name(k)}</option>`).join('')}</select></div>
<div id="we-note" role="status" hidden></div>
<div id="we-readout"></div>
<button type="button" class="w-primary" id="we-apply">${V.icon('pair', 16)}${t('적용하고 두 몸 비교', 'Apply and compare')}</button>
<button type="button" class="w-primary" id="we-next" hidden>${V.icon('sliders', 16)}${t('여기서 다시 바꾸기', 'Edit from here')}</button>
<p id="we-detail" class="we-detail"></p>
<details id="we-source">
<summary>${t('어떤 자료로 학습했나요?', 'Training and limits')}</summary>
<p>${t('Luciano 등은 남성 8명이 풍동에서 걷거나 뛸 때 에너지 비용과 항력, 걸음 주기를 측정했습니다. 이 자료로 무풍 대비 변화를 학습했습니다.', 'We fitted changes in energy cost, drag and stride relative to still air from eight men in a wind tunnel (Luciano et al.).')}</p>
<p>${t('평지 걷기 5.4 km/h, 달리기 14.4 km/h에서 학습했습니다. 다른 속도와 경사에는 같은 관계를 가정합니다. 방향별 산소 섭취량 차이는 별도 연구에서 2 m/s일 때 바람을 무시한 경우보다 오차가 컸습니다.', 'Training speeds were 5.4 km/h walking and 14.4 km/h running on level ground. Other speeds and slopes assume transfer. At 2 m/s, errors for the head–tail difference in oxygen uptake were larger than ignoring wind in a separate study.')}</p>
<p>${t('흐름선은 3D 자세에 맞춘 방향 예시입니다. 실제 유체의 속도장이나 피부 압력을 측정하지 않습니다.', 'Tracers illustrate direction around the pose. They do not measure the velocity field or skin pressure.')}</p>
${button('papers', t('풍동 연구 원문 찾기', 'Find the studies') + V.icon('right', 14))}</details>`;
  }
  function graph({ at, end, before, after }, tick, k, l) {
    const span = end - at,
      margin = Math.max(3, Math.round(span * 0.32));
    const start = Math.max(0, at - margin),
      last = Math.min(before.n, end + margin);
    const a = before.data[k],
      b = after.data[k],
      series = [...a.slice(start, last + 1), ...b.slice(start, last + 1)];
    const hi = Math.max(...series),
      lo = Math.min(...series);
    const spanY = Math.max(hi - lo, k === 'oxygen' ? 0.1 : 1);
    const x = (m) => +(8 + (264 * (m - start)) / (last - start)).toFixed(2);
    const y = (v) => +(36 - (53 * (v - (hi + lo) / 2)) / spanY).toFixed(2);
    const line = (values) => {
      let d = 'M' + x(start) + ' ' + y(values[start]);
      for (let i = start + 1; i <= last; i++) {
        if (['evap', 'ceiling'].includes(k)) d += 'H' + x(i);
        d += 'L' + x(i) + ' ' + y(values[i]);
      }
      return d;
    };
    const stamp = (m) => l.at(before.start, m);
    const pair = V.pairedValues(k, a[tick], b[tick]);
    return `<div class="we-label"><span>A · ${l.t('원래', 'Prior')} <b>${pair.before}</b></span><span>B · ${l.t('변경', 'Edit')} <b>${pair.after}</b></span></div>
 <svg viewBox="0 0 280 90" role="img" aria-label="${l.name(k)} · ${stamp(at)} – ${stamp(end)}">
  <rect x="${x(at)}" y="1" height="68" width="${x(end) - x(at)}" fill="#5cdac2" opacity=".08"/>
  <path d="M8 35H272M8 69H272" stroke="#293e50"/>
  <path d="M${x(at)} 1V69M${x(end)} 1V69" stroke="#456476" stroke-dasharray="3 3"/>
  <path d="${line(a)}" fill="none" stroke="#a7c6ff" stroke-dasharray="4 3" stroke-linejoin="round" stroke-width="2"/>
  <path d="${line(b)}" fill="none" stroke="#68e6cb" stroke-linejoin="round" stroke-width="2"/>
  <path d="M${x(tick)} 2V69" stroke="#add3d9" opacity=".52"/>
  <circle cx="${x(tick)}" cy="${y(a[tick])}" r="3.3" fill="#a7c6ff" stroke="#071524"/>
  <circle cx="${x(tick)}" cy="${y(b[tick])}" r="3.3" fill="#68e6cb" stroke="#071524"/>
  <text x="8" y="84">${stamp(start)}</text>
  ${x(tick) >= 80 && x(tick) <= 200 ? `<text x="${x(tick)}" y="84" text-anchor="middle">${stamp(tick)}</text>` : ''}
  <text x="272" y="84" text-anchor="end">${stamp(last)}</text>
 </svg>
 <div class="we-delta"><span>${l.t('두 조건의 차이', 'B minus A')} · ${stamp(tick)}</span>
 <span><b>${pair.delta}</b> ${V.unit(k)}</span></div>`;
  }
  function create(host, st, actions) {
    const { l } = st,
      { t } = l;
    const area = host.querySelector('#w-environment');
    area.innerHTML = markup(l);
    const $ = (key) => area.querySelector('#we-' + key);
    const stamp = (m) => l.at(st.start, m);
    const number = (k) => $(k).valueAsNumber;
    let direction = 1,
      applied = null,
      preview = null,
      tick,
      source,
      last = -1,
      chosen = false;
    const describe = (wind) =>
      !wind
        ? ''
        : (wind.u > 0
            ? t('맞바람 ', 'Headwind ')
            : wind.u < 0
              ? t('뒷바람 ', 'Tailwind ')
              : t('무풍 ', 'Still ')) +
          Math.abs(wind.u) +
          ' m/s';
    function present() {
      const current = st.result.current,
        at = st.minute;
      const climate = D.thermalAt(current, at);
      const bout = current.events.find((e) => D.events[e.kind].exercise && W.ongoing(e, at));
      const { temperature, humidity, wind } = climate;
      const label = bout
        ? l.eventName(bout.kind) + ' · ' + bout.amount + ' ' + l.eUnit(bout.kind)
        : t('휴식', 'Rest');
      $('current').innerHTML = `<div><strong>${stamp(at)}</strong><span>${label}</span></div>
      <div><span>${temperature} °C · ${humidity}% RH</span><span>${describe(wind) || t('냉각 ', 'Cooling ') + climate.air + ' m/s'}</span></div>`;
      $('undo').disabled = !st.history.length;
    }
    function clear(reason) {
      preview = null;
      $('apply').disabled = true;
      $('note').hidden = false;
      $('note').textContent = reason;
      $('readout').hidden = true;
      $('detail').textContent = '';
    }
    function show() {
      if (!preview) return;
      const { at, end, after } = preview;
      const key = $('key').value;
      const heat = D.thermalAt(after, tick);
      const { wind } = heat;
      const effect = wind?.effect;
      $('note').hidden = true;
      $('readout').hidden = false;
      $('readout').innerHTML = graph(preview, tick, key, l);
      const notes = [];
      if (applied) {
        notes.push(
          stamp(at) +
            ' – ' +
            stamp(end) +
            ' · ' +
            t('변경 구간 안의 두 조건을 비교합니다.', 'Comparing the original and edited interval.'),
        );
      } else {
        notes.push(
          t('선택한 구간이 끝나면 원래 환경으로 돌아갑니다.', 'The original weather resumes after this interval.'),
        );
      }
      if (effect && wind.u) {
        const force = Number((effect.drag * after.person.mass).toFixed(1));
        const drag = (force > 0 ? '+' : '') + force.toFixed(1).replace('-', '−');
        const oxygen = V.difference('oxygen', effect.oxygen, 2);
        notes.push(
          t('무풍 대비 산소 요구량 ', 'Oxygen demand vs still air ') +
            oxygen +
            ' mL/kg/min · ' +
            t('항력 ', 'drag ') +
            drag +
            ' N.',
        );
        if (!effect.atFitSpeed || wind.grade)
          notes.push(t('학습한 속도·경사를 벗어난 추정입니다.', 'Outside the fitted speed or slope.'));
      } else if (!effect && wind?.u)
        notes.push(
          t(
            '걷기·달리기 외에는 바람을 열 교환에만 적용합니다.',
            'Wind changes heat exchange only outside walking or running.',
          ),
        );
      if (wind?.limited)
        notes.push(t('냉각 계산에는 ' + heat.air + ' m/s를 씁니다.', 'Cooling uses ' + heat.air + ' m/s.'));
      if (heat.capped)
        notes.push(t('산소 요구량이 설정한 운동 한도를 넘습니다.', 'Oxygen demand exceeds the profile limit.'));
      if (heat.required > heat.capacity)
        notes.push(
          t('필요한 증발 냉각이 이론상 한도를 초과합니다.', 'Cooling demand exceeds evaporation capacity.'),
        );
      if (!after.person.thermalSweat && ['evap', 'sweatRate', 'ceiling'].includes(key))
        notes.push(
          t('기본 발한식은 습도를 직접 쓰지 않습니다.', 'The default sweat formula has no direct humidity term.'),
        );
      $('detail').textContent = notes.join(' ');
      $('apply').disabled = false;
    }
    function update(force = false) {
      const run = st.result.current,
        at = st.minute;
      if (!force && source === run && at === last) return;
      source = run;
      last = at;
      present();
      if (applied !== run) applied = null;
      $('setup').hidden = !!applied;
      $('next').hidden = !applied;
      $('apply').hidden = !!applied;
      $('title').textContent = applied ? t('적용 결과', 'Applied') : t('미리보기', 'Preview');
      if (applied) {
        tick = Math.max(preview.at, Math.min(preview.end - 1, st.minute));
        return show();
      }
      const air = $('flow').checked,
        temp = $('temp').checked,
        rh = $('rh').checked;
      $('temperature').disabled = !temp;
      $('humidity').disabled = !rh;
      $('speed').disabled = !air || !direction;
      $('breeze').hidden = !air;
      $('velocity').hidden = !direction;
      for (const el of area.querySelectorAll('[data-we-dir]'))
        el.setAttribute('aria-pressed', String(+el.dataset.weDir === direction));
      const max = Math.min(480, 1440 - at);
      $('duration').max = String(Math.max(1, max));
      const duration = number('duration');
      $('clock').textContent =
        duration > 0 && duration <= max && Number.isInteger(duration)
          ? stamp(at) + ' – ' + stamp(at + duration)
          : '';
      if (!max)
        return clear(t('마지막 시점입니다. 시간축을 앞으로 옮기세요.', 'End of day. Move the clock earlier.'));
      if (!air && !temp && !rh)
        return clear(t('바꿀 조건을 하나 이상 고르세요.', 'Select at least one condition.'));
      for (const k of ['duration', 'speed', 'temperature', 'humidity']) {
        const el = $(k);
        if (!el.disabled && !el.validity.valid)
          return clear(
            el.min +
              ' – ' +
              el.max +
              ' ' +
              el.parentElement.querySelector('small').textContent +
              ' · ' +
              t('간격 ', 'step ') +
              el.step,
          );
      }
      try {
        preview = W.expose(run, at, {
          duration,
          wind: air ? (direction ? number('speed') * direction : 0) : undefined,
          temperature: temp ? number('temperature') : undefined,
          humidity: rh ? number('humidity') : undefined,
          history: run.events.map((_, i) => st.assumed[i] || []),
        });
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        return clear(
          err.message === 'unchanged'
            ? t(
                '이미 같은 조건입니다. 시간이나 수치를 바꿔 보세요.',
                'Same conditions. Change the time or values.',
              )
            : err.message === 'count'
              ? t(
                  '구간을 나누면 조건이 16개를 넘습니다. 구간이나 일정을 조정하세요.',
                  'Splitting the interval exceeds 16 events. Adjust the time or schedule.',
                )
              : actions.errorText(err.message, l),
        );
      }
      // Show a point inside the longest overlapping walk or run. Vitals
      // lag the inputs and continue changing after conditions revert.
      const { end } = preview;
      let best = 0;
      tick = Math.floor((at + end) / 2);
      if (air)
        for (const e of run.events) {
          if (e.kind !== 'walk' && e.kind !== 'run') continue;
          const a = Math.max(at, e.at),
            b = Math.min(end, e.at + e.duration);
          if (b - a > best) {
            best = b - a;
            tick = Math.floor((a + b) / 2);
          }
        }
      if (!chosen) {
        const change = preview.differences;
        $('key').value = ['oxygen', 'evap', 'ceiling', 'hr'].find((k) => Math.abs(change[k].max) > 1e-6) ?? 'evap';
      }
      show();
    }
    function edit() {
      actions.play(false);
      update(true);
    }
    area.addEventListener('input', (e) => {
      if (e.target === $('key')) {
        chosen = true;
        show();
        return;
      }
      if (e.target === $('range')) $('speed').value = e.target.value;
      if (e.target === $('speed') && e.target.validity.valid) $('range').value = e.target.value;
      edit();
    });
    $('mode').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-we-dir]');
      if (!btn) return;
      direction = +btn.dataset.weDir;
      edit();
    });
    $('apply').addEventListener('click', () => {
      if (!preview || applied || source !== st.result.current || last !== st.minute) return;
      const result = preview,
        selected = $('key').value;
      actions.applyFuture({ preview: result, tick, key: $('key').value, source: null, climate: true });
      applied = st.result.current;
      $('key').value = selected;
      preview = result;
      update(true);
      area.closest('.w-left').scrollTop = 0;
    });
    $('next').addEventListener('click', () => {
      applied = null;
      edit();
      $('duration').focus({ preventScroll: true });
    });
    $('papers').addEventListener('click', actions.papers);
    $('undo').addEventListener('click', actions.undo);
    return { update };
  }
  S.Environment = Object.freeze({ create });
})(globalThis);
