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
     <summary>${t('햇빛과 야경', 'Sun and skyline')}<b id="hm-sun-label">${compass(sun.facing, t)}</b></summary>
     <label>${t('첫날 날짜', 'Start date')}<input id="hm-sun-date" required type="date" min="2000-01-01" max="2099-12-31" value="${sun.date}"></label>
     <div class="hm-azimuth">
       <label for="hm-facing">${t('거실 창', 'Window')}</label>
       <input id="hm-facing" type="range" min="0" max="359" step="1" value="${sun.facing}">
       <output for="hm-facing" id="hm-bearing"></output>
     </div>
     <label class="hm-night-lens">${t('미리 보기 시점', 'Preview from')}
       <select id="hm-outlook">
         <option value="">${t('현재 시점', 'Current view')}</option>
         <option value="living">${t('거실 발코니', 'Living room balcony')}</option>
         <option value="bed">${t('침실 창밖', 'Outside the bedroom')}</option>
       </select>
     </label>
     <div class="hm-sun">
       <label for="hm-sun-time">${t('창밖 시간 미리 보기', 'Preview time outside')}<output for="hm-sun-time" id="hm-sun-stamp"></output></label>
       <svg viewBox="0 0 300 101" aria-hidden="true">
        <g stroke="#d5edef" stroke-opacity=".19" stroke-width=".8">
          <path d="M10 55H290M80 10V62 M150 10V62 M220 10V62"/>
        </g>
        <path id="hm-sun-day" fill="#ffd184" fill-opacity=".14"/>
        <path id="hm-sun-arc" fill="none" stroke="#ffd184" stroke-width="1.65" stroke-linejoin="round"/>
        <path id="hm-neighbourhood" fill="none" stroke="#67dace" stroke-width="1.96" stroke-linecap="round"/>
        <path id="hm-sun-cursor" stroke="#fff3d3" stroke-width="1" stroke-dasharray="2 3"/>
        <circle r="4.8" id="hm-sun-dot" fill="#ffcf7a" stroke="#fff2d8"/>
        <g font-size="11.8" text-anchor="middle" fill="#b7ccd2">
         ${[0, 6, 12, 18, 24].map((h, i) => `<text x="${10 + i * 70}" y="97">${String(h).padStart(2, '0')}</text>`).join('')}
        </g>
       </svg>
       <input id="hm-sun-time" type="range" min="0" max="1439" step="1" value="${(day.start + day.at) % 1440}">
       <div id="hm-sun-info"></div>
       <div class="hm-home-share">
         <span>${t('집·마당 활동', 'Home & yard activities')}</span>
         <b id="hm-home-rate"></b>
       </div>
       <details id="hm-night-source">
         <summary>${t('야경에 쓰인 미국 생활시간조사', 'US time diaries and the night view')}</summary>
         <p>${t('미국 성인 생활시간조사(ATUS 2022–24)에서 집이나 마당에서 식사, 가사, 일·학업, 여가, 운동을 하는 비율을 시각별로 추정했습니다. 이 값으로 창밖 불빛을 연출합니다. 서울의 실제 점등률은 알 수 없습니다.', 'These estimates use US adult diaries (ATUS 2022–24) for eating, chores, work or study, leisure and exercise at home or in the yard. We use this share to vary fictional window lights. The survey did not measure lighting in Seoul.')}</p>
         <p>${t('평일과 주말을 나눠 15분 사이의 값은 직선으로 이었습니다. 새벽 4시에 조사일이 바뀝니다. 03:45부터 04:15 사이에는 각 조사일의 가장 가까운 값을 씁니다.', 'We interpolate between 15-minute estimates for weekdays and weekends. Diary days change at 04:00. From 03:45 to 04:15 we hold each day’s nearest estimate.')}</p>
       </details>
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
    // One 15-minute bar per interval, sharing the solar plot's time axis.
    const bars = [];
    for (let x = 0; x < 1440; x += 15) {
      const { share } = Sun.neighbourhood(base + x, sun);
      const y = 80 - 24 * share;
      bars.push('M' + horizontal(x + 7.5).toFixed(2) + ' 80V' + y.toFixed(2));
    }
    $('neighbourhood').setAttribute('d', bars.join(''));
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
    $('sun-inset').textContent = t('미리 보기', 'Preview') + ' · ' + clock;
    const info =
      altitude > 0
        ? t('태양 고도 ', 'Altitude ') + altitude.toFixed(1) + '° · ' + compass(azimuth, t)
        : t('지평선 아래', 'Below the horizon');
    $('sun-info').textContent = info;
    const { share, weekend, held } = Sun.neighbourhood(base + minute, sun);
    const rate = (share * 100).toFixed(1) + '%';
    const context = weekend ? t('주말', 'Weekend') : t('평일', 'Weekday');
    $('home-rate').textContent = context + ' ' + rate + (held ? t(' · 인접값', ' · held') : '');
    $('home-rate').dataset.share = String(share);
    $('sun-time').setAttribute(
      'aria-valuetext',
      clock + ' · ' + info + ' · ' + t('집·마당 활동 ', 'Home & yard activities ') + context + ' ' + rate,
    );
    arc($, base, sun);
    const x = horizontal(minute),
      y = vertical(altitude);
    $('sun-cursor').setAttribute('d', 'M' + x + ' 1V81');
    const dot = $('sun-dot');
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('fill', altitude > 0 ? '#ffcf7a' : '#516e84');
    return { sun, sunMinute: base + minute, outlook: open ? $('outlook').value : '' };
  }
  // Fixed virtual lenses at the windows. They never write the actor pose.
  function lens(view) {
    if (view === 'living')
      return { fixedLens: true, p: [-0.715, -4.27], yaw: 0.09, pitch: -0.098, zoom: 1.19 };
    if (view === 'bed') return { fixedLens: true, p: [3.6, -4.27], yaw: 0.52, pitch: -0.08, zoom: 1.13 };
    return null;
  }
  S.HomeSunView = Object.freeze({ markup, compass, read, update, lens });
})(globalThis);
