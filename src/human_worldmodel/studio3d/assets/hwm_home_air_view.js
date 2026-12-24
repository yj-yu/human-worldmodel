/* One local control shared by the window and the clock. Preview the
 * committed clock boundary and a quiet future without adding a visit. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    A = S.HomeAir;
  const ppm = (value) => Math.round(value) + ' ppm';
  const pct = (value, t) => (value ? value + '%' : t('닫힘', 'Closed'));
  function read($, day) {
    const ambient = $('pm-trace').value || $('ambient').valueAsNumber;
    return S.HomeParticleView.seed(
      $,
      S.HomeDay.vent(
        day,
        $('opening').valueAsNumber,
        $('max-ach').valueAsNumber,
        ambient,
        $('cadr').valueAsNumber,
      ),
    );
  }
  function plot(selected, other, minimum, at = null, target = null) {
    const n = selected.length - 1;
    const lo = Math.min(...selected, ...other),
      hi = Math.max(...selected, ...other);
    const y = (v) => (38 - ((v - (hi + lo) / 2) * 58) / Math.max(minimum, hi - lo)).toFixed(2);
    function line(values, colour, dashed = false) {
      const p = values.map((v, i) => (i ? 'L' : 'M') + (6 + (284 * i) / n).toFixed(2) + ' ' + y(v)).join(' ');
      return `<path d="${p}" stroke="${colour}" ${dashed ? 'stroke-dasharray="4 4"' : ''}/>
        <circle cx="290" cy="${y(values.at(-1))}" r="3.4" fill="${colour}"/>`;
    }
    return `<svg viewBox="0 0 296 76" fill="none" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true">
      <path d="M6 9H290M6 38H290M6 67H290" stroke="#ffffff20" stroke-width="1"/>
      ${target !== null && target >= lo && target <= hi ? `<path d="M6 ${y(target)}h284" stroke="white" stroke-width="1.5" stroke-dasharray="1 4" opacity=".8"/>` : ''}
      ${line(other, 'var(--hm-warm)', true)}${line(selected, 'var(--hm-accent)')}
      <circle cx="6" cy="${y(selected[0])}" r="3.4" fill="#fff"/>
      ${
        at === null
          ? ''
          : `<g transform="translate(${6 + (284 * at) / n},0)">
        <path d="M0 2V74" stroke="#fff" stroke-width="1.4" opacity=".8"/>
        <circle cy="${y(selected[at])}" r="4" fill="var(--hm-accent)" stroke="#fff" stroke-width="1.5"/>
      </g>`
      }
    </svg>`;
  }
  function chart(day, room, t, { ref, selected, other }) {
    const now = A.read(day);
    const n = selected.length - 1;
    if (!n) return `<p>${t('하루가 끝났습니다.', 'End of this day.')}</p>`;
    return `<div class="hm-air-row"><span>${t('지금', 'Now')} · ${ppm(now.ppm)}</span>
      <b>${t(n + '분 쉬면', 'After ' + n + ' min at rest')}</b></div>
    ${plot(selected, other, 20)}
    <div class="hm-air-legends">
      <div>${pct(room.opening, t)}<b id="hm-air-later">${ppm(selected.at(-1))}</b></div>
      <div>${pct(ref, t)}<b id="hm-air-other">${ppm(other.at(-1))}</b></div>
    </div>`;
  }
  function update($, day, t) {
    const room = read($, day);
    if ($('window-label')) $('window-label').textContent = pct(room.opening, t) + ' · ' + ppm(A.read(day).ppm);
    $('output').textContent = A.read(room).litres.toFixed(2) + ' L/min';
    $('gap').textContent = room.opening + '%';
    $('opening').setAttribute('aria-valuetext', pct(room.opening, t));
    $('ach').textContent = Number(A.exchange(room).toFixed(3)) + t(' 회/시간', ' /h');
    $('drape-label').textContent = $('drape').value + '%';
    $('drape').setAttribute('aria-valuetext', $('drape-label').textContent);
    $('ach-label').textContent = room.maxAch + t(' 회/시간', ' /h');
    for (const b of $('vent').querySelectorAll('[data-open]'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.open) === room.opening));
    const ref = room.opening ? 0 : 100;
    const gas = { ref, selected: A.project(day, room), other: A.project(day, { ...room, opening: ref }) };
    $('air-lines').innerHTML = chart(day, room, t, gas);
    S.HomeParticleView.update($, day, room, t, gas);
    if ($('vent-watch'))
      $('vent-watch').textContent = room.opening
        ? t('CO₂가 내려가면 닫기', 'Close when CO₂ falls')
        : t('CO₂가 올라가면 열기', 'Open when CO₂ rises');
  }
  function markup(day, t, standalone = false) {
    const a = A.read(day);
    const slider = t('창 열기', 'Opening');
    const opening = `<div id="hm-vent">
      <div class="hm-air-row"><label for="hm-opening">${slider}<b id="hm-gap">${day.opening}%</b></label>
        <span>${t('환기', 'Air exchange')} <b id="hm-ach"></b></span></div>
      <input type="range" id="hm-opening" min="0" max="100" step="1" value="${day.opening}">
      <div class="hm-air-choice">${[t('닫기', 'Close'), t('절반', 'Half'), t('활짝', 'Open wide')]
        .map((name, i) => `<button type="button" data-hm="window-preset" data-open="${i * 50}">${name}</button>`)
        .join('')}</div>
      <div id="hm-air-lines"></div>
      <div class="hm-air-row hm-air-source"><span>${t('인체 CO₂ 배출 추정', 'Modelled CO₂ output')}</span>
        <b id="hm-output">${a.litres.toFixed(2)} L/min</b></div>
      ${S.HomeParticleView.controls(day, t, standalone)}
      <label for="hm-drape">${t('가운데 커튼 펼침', 'Inner curtain spread')} <output id="hm-drape-label"></output></label>
      <input type="range" id="hm-drape" min="0" max="100" step="1" value="0">
      <button type="button" data-hm="dew" class="hm-secondary">${S.WorldView.icon('water', 17)} ${t('창에 맺힌 물 · 습도 비교 (Y)', 'Window condensation · Compare RH (Y)')}</button>
      <button type="button" data-hm="breeze-open" class="hm-secondary">${S.WorldView.icon('wind', 17)} ${t('창가 바람 보기', 'Preview the breeze')}</button>
      <details class="hm-air-details">
        <summary>${t('환기 가정', 'Air model')}<b id="hm-ach-label"></b></summary>
        <label for="hm-max-ach">${t('활짝 열었을 때 시간당 공기 교환 횟수', 'Air changes per hour when wide open')}</label>
        <input type="range" id="hm-max-ach" min="1" max="10" step="0.5" value="${day.maxAch}">
        <p>${t('집 전체 199.92 m³의 공기가 고르게 섞인다고 가정합니다. 입장 시 460 ppm, 실외 420 ppm, 닫으면 시간당 0.5회입니다.', 'Assumes uniform mixing in 199.92 m³. Starts at 460 ppm, with 420 ppm outdoors and 0.5 air changes per hour when shut.')}</p>
        <p>${t('모의 산소 섭취량과 호흡지수 0.85로 계산합니다. 창을 열어도 온도와 선풍기 설정은 그대로입니다. 바깥 날씨는 환기량을 바꾸지 않습니다. 실제 환기나 안전 판단에 쓸 수 없습니다.', 'Uses simulated oxygen uptake and a respiratory quotient of 0.85. Outdoor weather and the room fan have independent controls. This simulation cannot assess actual ventilation or safety.')}</p>
      </details>
    </div>`;
    if (!standalone)
      return `<details id="hm-window-panel">
      <summary>${t('거실 창 · PM₂.₅', 'Window · PM₂.₅')}<b id="hm-window-label"></b></summary>${opening}</details>`;
    return `<form id="hm-window-form">
      <div class="hm-air-hero">${S.WorldView.icon('wind', 25)}
        <span>${t('모의 실내 CO₂', 'Simulated room CO₂')}</span><b>${ppm(a.ppm)}</b></div>
      ${opening}
      <button class="hm-go" type="submit">${t('창문 설정 적용', 'Apply window setting')}</button>
      <button class="hm-secondary" type="submit" value="balcony">${t('열고 발코니로 나가기 · 65% 미만이면 활짝', 'Step onto balcony · open fully if below 65%')}</button>
      ${day.at <= 1410 ? `<button type="submit" class="hm-secondary" value="wait">${t('적용하고 30분 쉬기', 'Apply and rest for 30 min')}</button>` : ''}
      ${day.at < 1440 ? '<button type="button" class="hm-secondary" id="hm-vent-watch" data-hm="vent-watch"></button>' : ''}
    </form>`;
  }
  S.HomeAirView = Object.freeze({ read, update, markup, pct, ppm, plot });
})(globalThis);
