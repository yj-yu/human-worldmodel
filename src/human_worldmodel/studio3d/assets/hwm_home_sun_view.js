/* Lighting-only preview. No write to the action clock, solver or save file. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    Sun = S.HomeSun;
  function compass(value, t) {
    const labels = t(
      ['북', '북동', '동', '남동', '남', '남서', '서', '북서'],
      ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    );
    return labels[Math.round(value / 45) % 8] + ' ' + (Math.round(value) % 360) + '°';
  }
  function markup(t, day, sun) {
    return `<details id="hm-sun-panel">
     <summary>${t('햇빛과 창 방향', 'Sun and windows')}<b id="hm-sun-label">${compass(sun.facing, t)}</b></summary>
     <label>${t('첫날 날짜', 'Start date')}<input id="hm-sun-date" required type="date" min="2000-01-01" max="2099-12-31" value="${sun.date}"></label>
     <div class="hm-azimuth">
       <label for="hm-facing">${t('거실 창', 'Window')}</label>
       <input id="hm-facing" type="range" min="0" max="359" step="1" value="${sun.facing}">
       <output for="hm-facing" id="hm-bearing"></output>
     </div>
     <div class="hm-sun">
       <label for="hm-sun-time">${t('햇빛 미리 보기', 'Preview sunlight')}<output for="hm-sun-time" id="hm-sun-stamp"></output></label>
       <svg viewBox="0 0 300 84" aria-hidden="true">
        <g stroke="#d5edef" stroke-opacity=".19" stroke-width=".8">
          <path d="M10 55H290M80 10V62 M150 10V62 M220 10V62"/>
        </g>
        <path id="hm-sun-day" fill="#ffd184" fill-opacity=".14"/>
        <path id="hm-sun-arc" fill="none" stroke="#ffd184" stroke-width="1.65" stroke-linejoin="round"/>
        <path id="hm-sun-cursor" stroke="#fff3d3" stroke-width="1" stroke-dasharray="2 3"/>
        <circle r="4.8" id="hm-sun-dot" fill="#ffcf7a" stroke="#fff2d8"/>
        <g font-size="11.8" text-anchor="middle" fill="#b7ccd2">
         ${[0, 6, 12, 18, 24].map((h, i) => `<text x="${10 + i * 70}" y="80">${String(h).padStart(2, '0')}</text>`).join('')}
        </g>
       </svg>
       <input id="hm-sun-time" type="range" min="0" max="1439" step="1" value="${(day.start + day.at) % 1440}">
       <div id="hm-sun-info"></div>
     </div>
     <p>${t('서울 기준입니다. 설정을 적용하면 날짜와 창 방향이 저장되고, 햇빛은 집 시각으로 돌아갑니다.', 'Seoul time. Apply saves the date and window direction. Light returns to the home clock.')}</p>
   </details>`;
  }
  function read($) {
    const sun = { date: $('sun-date').value, facing: $('facing').valueAsNumber };
    return Sun.valid(sun) ? sun : null;
  }
  const horizontal = (minute) => 10 + (280 * minute) / 1440;
  const vertical = (altitude) => 55 - Math.max(0, altitude) * 0.58;
  function arc($, base, sun) {
    const path = $('sun-arc');
    const key = sun.date + '|' + base;
    if (path.dataset.day === key) return;
    path.dataset.day = key;
    // The window azimuth does not affect the path's altitude.
    const points = [];
    for (let i = 0; i <= 1440; i += 10) {
      const value = Sun.position(base + i, sun);
      points.push(horizontal(i).toFixed(2) + ' ' + vertical(value.altitude).toFixed(2));
    }
    const shape = 'M' + points.join('L');
    path.setAttribute('d', shape);
    $('sun-day').setAttribute('d', shape + 'Z');
  }
  function update($, day, t, fallback) {
    const sun = read($) ?? fallback;
    const current = day.start + day.at;
    const base = current - (current % 1440);
    const open = $('sun-panel').open;
    const minute = open ? $('sun-time').valueAsNumber : current % 1440;
    const { altitude, azimuth } = Sun.position(base + minute, sun);
    const label = compass(sun.facing, t);
    $('sun-label').textContent = open ? t('서울 · KST', 'Seoul · KST') : label;
    $('bearing').textContent = label;
    $('facing').setAttribute('aria-valuetext', label);
    const clock = S.WorldView.clock(minute) + (base ? ' +1' : '');
    $('sun-stamp').textContent = clock;
    const info =
      altitude > 0
        ? t('태양 고도 ', 'Altitude ') + altitude.toFixed(1) + '° · ' + compass(azimuth, t)
        : t('지평선 아래', 'Below the horizon');
    $('sun-info').textContent = info;
    $('sun-time').setAttribute('aria-valuetext', clock + ' · ' + info);
    arc($, base, sun);
    const x = horizontal(minute),
      y = vertical(altitude);
    $('sun-cursor').setAttribute('d', 'M' + x + ' 1V62');
    const dot = $('sun-dot');
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('fill', altitude > 0 ? '#ffcf7a' : '#516e84');
    return { sun, sunMinute: base + minute };
  }
  S.HomeSunView = Object.freeze({ markup, compass, read, update });
})(globalThis);
