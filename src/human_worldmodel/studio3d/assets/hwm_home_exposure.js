/* Matched exposure while standing outside or remaining in the room.
 * The apartment keeps ventilating in both arms. The modelled person
 * breathes one supply at a time. No deposition or health effect implied.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    P = S.HomeParticles,
    A = S.HomeAir,
    M = S.HomeMap;
  function compare(day, point, minutes = 20, ambient = day.ambient) {
    const start = H.vent(day, day.opening, day.maxAch, ambient);
    const room = H.wait(start, minutes);
    const deck = H.wait(start, minutes, point);
    if (deck.log.at(-1)?.id !== 'balcony') throw new RangeError('distance');
    const flow = deck.run.data.ventilation,
      first = P.read(day).inspired;
    const samples = [];
    let litres = 0;
    for (let i = 0; i <= minutes; i++) {
      const at = start.at + i,
        when = start.start + at;
      if (i) litres += (flow[at - 1] + flow[at]) * 0.5;
      const inside = P.read(room, at),
        outside = P.read(deck, at);
      samples.push({
        at,
        when,
        litres,
        ventilation: flow[at],
        date: outside.date,
        stations: outside.stations,
        outdoor: outside.outdoor,
        indoor: inside.indoor,
        room: inside.inspired - first,
        deck: outside.inspired - first,
        occupied: A.concentration(room, at),
        empty: A.concentration(deck, at),
      });
    }
    return { start, minutes, room, deck, samples, last: samples.at(-1) };
  }
  function csv({ start, samples }) {
    const pre = start.entry.pm ? P.prior(start) : null;
    const lines = [
      'minute,day_offset,minute_of_day,source_date,stations,opening_pct,clean_air_m3_h,air_l_min,air_l,indoor_pm25_ug_m3,outdoor_pm25_ug_m3,room_inspired_ug,balcony_inspired_ug,balcony_minus_room_ug,room_occupied_co2_ppm,room_empty_co2_ppm' +
        (pre ? ',entry_indoor_ug_m3,prior_window_or_manual,prior_minutes,prior_date_or_ug_m3' : ''),
    ];
    for (const v of samples) {
      lines.push(
        [
          v.at,
          Math.floor(v.when / 1440),
          v.when % 1440,
          v.date ?? '',
          v.stations ?? '',
          start.opening,
          start.cadr,
          ...[
            v.ventilation,
            v.litres,
            v.indoor,
            v.outdoor,
            v.room,
            v.deck,
            v.deck - v.room,
            v.occupied,
            v.empty,
          ].map((x) => x.toFixed(7)),
          ...(pre ? [pre.indoor.toFixed(7), pre.mode, pre.minutes, pre.ambient ?? ''] : []),
        ].join(','),
      );
    }
    return lines.join('\r\n') + '\r\n';
  }

  function markup(day, { t }) {
    const max = Math.min(240, 1440 - day.at);
    const fixed = typeof day.ambient === 'number';
    return `<form id="hm-exposure" class="hm-exposure">
    <div class="he-source">
      <label for="hm-ep-series">${t('실외 PM₂.₅', 'Outdoor PM₂.₅')}</label>
      <select id="hm-ep-series">
        <option value="">${t('직접 설정', 'Set a constant')}</option>
        <optgroup label="${t('서울 관측 · 시작일', 'Seoul records · start date')}">
        ${Object.keys(S.HomeOutdoor)
          .map((date) => `<option value="${date}" ${day.ambient === date ? 'selected' : ''}>${date}</option>`)
          .join('')}
        </optgroup>
      </select>
    </div>
    <div id="hm-ep-constant" ${fixed ? '' : 'hidden'}>
      <div class="he-line"><label for="hm-ep-mass">${t('농도', 'Concentration')}</label><output id="hm-ep-out" for="hm-ep-mass"></output></div>
      <input type="range" id="hm-ep-mass" min="0" max="500" step="1" value="${fixed ? day.ambient : H.defaultOutdoor}">
    </div>
    ${S.HomeParticleView.inlet(day, t)}
    <div class="he-line"><label for="hm-ep-minutes">${t('쉬는 시간', 'Rest duration')}</label><output for="hm-ep-minutes" id="hm-ep-stop"></output></div>
    <input type="range" id="hm-ep-minutes" min="1" max="${max}" step="1" value="${Math.min(20, max)}">
    <div id="hm-ep-chart"></div>
    <p class="he-note" id="hm-ep-note"></p>
    <div class="he-buttons">
      <button type="submit" value="deck" class="hm-go">${t('여기서 쉬기', 'Rest here')}</button>
      <button type="submit" value="room" class="hm-secondary">${t('돌아가서 쉬기', 'Rest inside')}</button>
    </div>
    <div class="he-footer">
      <details><summary>${t('계산과 관측 자료', 'Model and observations')}</summary>
        <p>${t('농도에 가상 인물의 분당 호흡량을 곱해 더합니다. 폐에 남는 양이나 건강 영향을 추정하지 않습니다. 실내는 한 공간에서 섞인 실외 유래 입자만 다룹니다.', 'We integrate concentration against the simulated minute ventilation. This does not estimate lung retention or health effects. A single mixed room tracks particles of outdoor origin.')}</p>
        <p>${t('두 위치의 온도, 습도, 풍속은 집 설정과 같습니다. 날씨 그림은 수치에 영향을 주지 않습니다. 밖에서는 실내에 호흡과 증발 수분을 더하지 않습니다.', 'Both places share the temperature, humidity and air speed in Settings. Weather is visual. Exhalation and evaporation outside do not enter the room.')}</p>
        <p>${t('서울을 고르면 해당 날짜의 측정소 평균을 한 시간씩 사용합니다. 실제 발코니의 현재 값은 알 수 없습니다.', 'Seoul uses the selected historical hourly station means. The current level on your balcony is unknown.')} Kim et al. · 10.17632/3nh4pb398r.2 · CC BY 4.0</p>
      </details>
      <button type="button" class="hm-secondary" data-hm="exposure-csv">CSV ↓</button>
    </div></form>`;
  }
  const mass = (v) => v.toFixed(2) + ' µg';
  function chart(result, l) {
    const { last, samples, minutes, start } = result,
      { t } = l;
    const ceiling = Math.max(last.deck, last.room, 0.01);
    const Y = (v) => 108 - (91 * v) / ceiling;
    const X = (i) => 14 + (282 * i) / minutes;
    const curve = (k) =>
      samples.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(2) + ' ' + Y(v[k]).toFixed(2)).join(' ');
    const delta = last.deck - last.room;
    const diff =
      Math.abs(delta) < 0.005
        ? t('차이 < 0.005 µg', 'Difference < 0.005 µg')
        : t('발코니에서 ', 'Balcony ') + (delta > 0 ? '+' : '−') + mass(Math.abs(delta));
    return `<section class="he-plot" aria-label="${t('들이마신 공기에 포함된 미세먼지', 'Particles in inhaled air')}">
      <div class="he-head"><strong>${t('누적 흡입량', 'Inhaled mass')}</strong><span>${diff}</span></div>
      <div class="he-values">${['room', 'deck'].map((k, i) => `<div class="he-${k}"><span>${i ? t('발코니', 'Balcony') : t('실내', 'Room')}</span><b>${mass(last[k])}</b></div>`).join('')}</div>
      <svg viewBox="0 0 310 133" aria-hidden="true">
        <path d="M14 17H296M14 62.5H296M14 108H296" stroke="currentColor" stroke-opacity=".16" fill="none"/>
        <path d="${curve('deck')} L296 108H14Z" class="he-deck" fill="currentColor" opacity=".071"/>
        ${['room', 'deck'].map((k) => `<g class="he-${k}"><path fill="none" stroke="currentColor" stroke-width="2.7" stroke-linejoin="round" ${k === 'deck' ? 'stroke-dasharray="6 3"' : ''} d="${curve(k)}"/><circle cx="296" cy="${Y(last[k])}" r="3.6" fill="currentColor"/></g>`).join('')}
        <g font-size="11.5" fill="currentColor"><text x="14" y="127">${l.at(start.start, start.at)}</text>
        <text x="296" y="127" text-anchor="end">${l.at(start.start, last.at)}</text></g>
      </svg>
      <div class="he-table"><span>${t('시작 농도', 'Initial PM₂.₅')} (µg/m³)</span><b>${samples[0].indoor.toFixed(2)}</b><b>${samples[0].outdoor.toFixed(2)}</b>
        <span>${t('종료 시 실내 CO₂', 'Final room CO₂')} (ppm)</span><b>${Math.round(last.occupied)}</b><b>${Math.round(last.empty)}</b></div>
      <small>${t('호흡', 'Breathing')} ${last.litres.toFixed(1)} L · ${t('창', 'Window')} ${start.opening}% · CADR ${start.cadr} m³/h</small>
    </section>`;
  }
  function update($, day, point, l) {
    const { t } = l;
    const source = $('ep-series').value;
    const ambient = source || $('ep-mass').valueAsNumber;
    const minutes = $('ep-minutes').valueAsNumber;
    $('ep-constant').hidden = !!source;
    $('ep-out').textContent = $('ep-mass').value + ' µg/m³';
    $('ep-stop').textContent = minutes + t('분', ' min');
    const entered = S.HomeParticleView.seed($, H.vent(day, day.opening, day.maxAch, ambient));
    if (!S.HomeParticleView.showPrior($, entered, t)) {
      $('ep-chart').replaceChildren();
      $('ep-note').textContent = '';
      const { dataset } = $('exposure');
      for (const key of Object.keys(dataset)) delete dataset[key];
      return;
    }
    const response = compare(entered, point, minutes, ambient);
    const { samples, start } = response;
    $('ep-chart').innerHTML = chart(response, l);
    const n = minutes - 1,
      counts = samples.slice(0, minutes).map((s) => s.stations);
    const range = (min, max) => (min === max ? String(min) : min + '–' + max);
    const nStations = range(Math.min(...counts), Math.max(...counts));
    const history = source
      ? t('서울 시간별 평균 · ', 'Seoul hourly mean · ') +
        nStations +
        t('곳', ' stations') +
        ' · ' +
        samples[0].date +
        (samples[n].date !== samples[0].date ? ' – ' + samples[n].date : '')
      : t('고정 농도', 'Constant level');
    const exit = M.directions(point, 'window').metres;
    const advance = day.pending + exit >= H.strideMinute;
    $('ep-note').textContent =
      history +
      '. ' +
      t('같은 시각과 온도로 미리 봅니다. ', 'Preview with matched time and temperature. ') +
      t('거실까지 ', 'Return ') +
      exit.toFixed(1) +
      ' m' +
      (advance ? t('를 걸으면 실제 복귀에 1분이 추가됩니다.', ' adds 1 min to the actual day.') : '');
    const el = $('exposure');
    Object.assign(el.dataset, {
      minutes,
      start: start.at,
      room: response.last.room.toFixed(6),
      deck: response.last.deck.toFixed(6),
      litres: response.last.litres.toFixed(3),
      advance,
    });
    return response;
  }
  S.HomeExposure = Object.freeze({ compare, csv, markup, update });
})(globalThis);
