/* Compare air exchange under two window positions at the same minute.
 * All controls are drafts until their enclosing form is accepted.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    B = S.HomeParticles;
  const mass = (v) => v.toFixed(2) + ' µg';
  const level = (v) => v.toFixed(1) + ' µg/m³';
  const air = (v) => v + ' m³/h';
  const source = (day, t) =>
    typeof day.ambient === 'number' ? level(day.ambient) : t('서울 ', 'Seoul ') + day.ambient;
  function describe(day, t) {
    const { minutes, mode, ambient } = B.prior(day);
    const source = typeof ambient === 'string' ? t('서울 ', 'Seoul ') + ambient : ambient + ' µg/m³';
    if (mode === 'manual') return t('직접 입력', 'Entered level');
    if (mode === 'default') return t('기본 배경 농도', 'Default background');
    if (!minutes) return t('앞선 관측 없음 · 기본값', 'No earlier observations · default');
    const elapsed = minutes % 60 ? minutes + t('분', ' min') : minutes / 60 + t('시간', ' h');
    return (
      source +
      ' · ' +
      elapsed +
      ' · ' +
      (mode === 'open' ? t('창 활짝', 'Fully open') : t('창 닫힘', 'Closed'))
    );
  }
  function inlet(day, t) {
    const prior = B.prior(day),
      edit = B.canStart(day);
    const caption = t('입장 시 실내 PM₂.₅', 'Initial indoor PM₂.₅');
    const label = prior.indoor.toFixed(2) + ' µg/m³';
    if (!edit)
      return `<div class="hm-pre-lock">${caption} · ${label}<small>${describe(day, t)} · ${t('기록 보존', 'History retained')}</small></div>`;
    return `<details class="hm-pre" id="hm-pre">
      <summary>${caption}<b id="hm-pre-label">${label}</b></summary>
      <select id="hm-pre-mode" aria-label="${caption}">
        ${day.entry.pm ? `<option value="keep">${t('입장 조건 유지', 'Keep entry setting')}</option>` : ''}
        <option value="default">${t('기본값 · 8.87 µg/m³', 'Default · 8.87 µg/m³')}</option>
        <option value="closed">${t('앞선 시간 · 창 닫힘', 'Prior hours · window closed')}</option>
        <option value="open">${t('앞선 시간 · 창 활짝', 'Prior hours · window open')}</option>
        <option value="manual">${t('직접 입력', 'Enter concentration')}</option>
      </select>
      <label id="hm-pre-manual" hidden>${t('입장 농도', 'Entry level')} (µg/m³)
      <input id="hm-pre-mass" type="number" min="0" max="500" step="0.1" value="${prior.indoor.toFixed(1)}" disabled required></label>
      <b id="hm-pre-state" role="status">${describe(day, t)}</b>
      <p>${t('같은 실외 농도 또는 선택한 관측일의 앞선 자료로 최대 24시간 환기합니다. 앞선 시간이 없으면 8.87로 시작합니다. 이때 빈집의 시간당 공기 교환은 닫힘 0.5회, 활짝 3회이고 청정기는 끕니다.', 'Use the selected constant or up to 24 available hours before entry. With no earlier hours, start at 8.87. Empty room, purifier off, 0.5 air changes/h closed or 3 open.')}</p>
    </details>`;
  }
  function validPrior($) {
    if (!$('pre')) return true;
    const manual = $('pre-mode').value === 'manual';
    $('pre-manual').hidden = !manual;
    $('pre-mass').disabled = !manual;
    return !manual || $('pre-mass').validity.valid;
  }
  function seed($, room) {
    const node = $('pre-mode');
    if (!node || !validPrior($) || node.value === 'keep') return room;
    const mode = node.value;
    if (mode === 'manual') return B.prime(room, { level: $('pre-mass').valueAsNumber });
    return B.prime(
      room,
      mode === 'default' ? undefined : { ambient: room.ambient, opening: mode === 'open' ? 100 : 0 },
    );
  }
  function showPrior($, room, t) {
    if (!$('pre')) return true;
    const valid = validPrior($);
    $('pre-label').textContent = valid ? B.prior(room).indoor.toFixed(2) + ' µg/m³' : '–';
    $('pre-state').textContent = valid
      ? describe(room, t)
      : t('0~500 사이를 0.1 단위로 입력하세요.', 'Use 0–500 in steps of 0.1.');
    return valid;
  }
  function controls(day, t, standalone) {
    const selected = typeof day.ambient === 'string' ? day.ambient : '';
    const outdoor = selected ? H.defaultOutdoor : day.ambient;
    return `<details id="hm-pm" ${standalone && H.hasParticles(day) ? 'open' : ''}>
     <summary>${t('초미세먼지 · PM₂.₅', 'Fine particles · PM₂.₅')}<b id="hm-pm-now"></b></summary>
     <div class="hm-pm-fields">
       <label for="hm-pm-trace">${t('실외 농도', 'Outdoor level')}</label>
       <select id="hm-pm-trace">
        <option value="">${t('직접 설정', 'Set a constant')}</option>
        <optgroup label="${t('서울 관측 · 시작일', 'Seoul observations · start date')}">
        ${Object.keys(S.HomeOutdoor)
          .map(
            (d) =>
              `<option value="${d}" ${selected === d ? 'selected' : ''}>${t('서울', 'Seoul')} ${d}</option>`,
          )
          .join('')}
        </optgroup>
       </select>
     </div>
     <div id="hm-pm-constant">
       <div class="hm-air-row"><label for="hm-ambient">${t('실외 PM₂.₅', 'Outdoor PM₂.₅')}</label><output id="hm-pm-level" for="hm-ambient"></output></div>
       <input id="hm-ambient" type="range" min="0" max="500" step="1" value="${outdoor}">
     </div>
     <div id="hm-pm-record"></div>
      ${inlet(day, t)}
     <div class="hm-air-row"><label for="hm-cadr">${t('청정 공기 공급률', 'Clean air delivery rate')}</label><output id="hm-pm-cadr" for="hm-cadr"></output></div>
     <input type="range" id="hm-cadr" min="0" max="600" step="1" value="${day.cadr}">
     <div class="hm-air-choice">
       ${[0, 150, 300].map((v) => `<button type="button" data-hm="filter-preset" data-cadr="${v}">${v ? air(v) : t('끄기', 'Off')}</button>`).join('')}
     </div>
     <div id="hm-pm-projection"></div>
     <details class="hm-pm-about">
       <summary>${t('실외 자료와 계산 가정', 'Sources and assumptions')}</summary>
       <p>${t(
         '창과 틈으로 들어온 초미세먼지만 추적합니다. 필터는 입자를 걸러도 CO₂를 제거하지 않습니다. 조리, 실내 발생원, 방별 차이와 폐 침착은 계산에서 뺐습니다.',
         'We track particles entering from outdoors. The filter removes particles and leaves CO₂ unchanged. We omit cooking emissions, other indoor sources, room differences and lung deposition.',
       )}</p>
       <p>${t(
         '기본 입장 농도는 8.87 µg/m³입니다. 건물 틈 통과율 84%, 열린 창 100%, 시간당 표면 손실 계수 0.21과 일정한 필터 유량을 가정합니다.',
         'Default entry concentration 8.87 µg/m³. Assume 84% penetration through gaps, 100% through the open sash, surface loss of 0.21 per hour and steady filtration.',
       )}</p>
       <p>${t(
         '서울 25개 구 중 매시간 20개 구 이상이 관측된 연속 이틀을 골랐습니다. 선택한 날짜의 자료를 집 시계에 맞춰 재생합니다. 햇빛 날짜와 별개이며 실시간 예보는 제공하지 않습니다.',
         'Seoul traces cover two complete days with at least 20 of 25 districts per hour. We replay a recorded sequence by the home clock, independently of the solar date. No live forecast.',
       )}</p>
       <p>${t('Kim 외 (2026) 서울 관측값을 선별해 시간별 평균을 다시 계산했습니다.', 'Filtered and averaged from Seoul observations by Kim et al. (2026).')}
       Mendeley Data v2 · DOI 10.17632/3nh4pb398r.2 · CC BY 4.0 (creativecommons.org/licenses/by/4.0/).</p>
     </details>
    </details>`;
  }
  function trace(day, t, now) {
    // The staircase follows the exact intervals used by the solver, including
    // the first partial hour and a possible change of date.
    const start = day.start + day.at,
      end = day.start + 1440;
    const stamps = [start];
    for (let m = start + 60 - (start % 60); m < end; m += 60) stamps.push(m);
    const levels = stamps.map((m) => B.boundary(day.ambient, m).outdoor);
    const high = Math.max(...levels, 1);
    const x = (m) => 8 + (280 * (m - start)) / Math.max(1, end - start);
    const steps = levels
      .map((v, i) => 'V' + (47 - (38 * v) / high).toFixed(1) + 'H' + x(stamps[i + 1] ?? end).toFixed(1))
      .join('');
    return `<div class="hm-air-row"><span>${now.date} · ${t(now.stations + '개 구', now.stations + ' districts')}</span><b>${level(now.outdoor)}</b></div>
   ${
     start < end
       ? `<svg viewBox="0 0 296 65" aria-hidden="true">
      <path d="M8 47${steps}V47Z" stroke="none" fill="#ffc58922"/>
      <path d="M8 47${steps}" fill="none" stroke="#ffbe73" stroke-width="1.7"/>
      <g fill="#c4d6df" font-size="11.6">
         <text x="6" y="62">${S.WorldView.clock(start)}</text>
         <text x="290" y="62" text-anchor="end">${S.WorldView.clock(end)} +1</text>
      </g>
   </svg>`
       : ''
   }
   <small>${t('과거 관측 · 남은 시간 최고 ', 'Archive · remaining peak ')}${level(Math.max(...levels))}</small>`;
  }
  function projection(day, room, t, gas) {
    const R = S.HomeAirView;
    const { ref } = gas;
    const selected = B.project(day, room);
    const other = B.project(day, { ...room, opening: ref });
    const n = selected.length - 1;
    if (!n) return `<p>${t('하루가 끝났습니다.', 'End of this day.')}</p>`;
    const first = selected[0],
      last = selected.at(-1),
      alt = other.at(-1);
    const values = (a) => a.map((v) => v.indoor);
    return `<div class="hm-air-row"><span>${t('실내 PM₂.₅', 'Indoor PM₂.₅')}</span>
     <b>${t(n + '분 쉬면', 'After ' + n + ' min at rest')}</b></div>
     ${R.plot(values(selected), values(other), 1)}
     <table class="hm-pm-summary">
       <thead><tr><th scope="col">${t('거실 창', 'Window')}</th><th scope="col">${R.pct(room.opening, t)}</th><th scope="col">${R.pct(ref, t)}</th></tr></thead>
       <tbody>
       <tr><th scope="row">PM₂.₅<small>µg/m³</small></th><td id="hm-pm-later">${last.indoor.toFixed(1)}</td><td id="hm-pm-other">${alt.indoor.toFixed(1)}</td></tr>
       <tr><th scope="row">${t('들숨', 'Inhaled')}<small>µg</small></th><td>${(last.inspired - first.inspired).toFixed(2)}</td><td>${(alt.inspired - first.inspired).toFixed(2)}</td></tr>
       <tr><th scope="row">CO₂<small>ppm</small></th><td>${Math.round(gas.selected.at(-1))}</td><td>${Math.round(gas.other.at(-1))}</td></tr>
       </tbody>
     </table>
     <div class="hm-air-row hm-pm-trap"><span>${t('그동안 필터에서 제거', 'Captured by filter')}</span><b id="hm-pm-filtered">${mass(last.filtered - first.filtered)}</b></div>
     <p>${t('입장에서 지금까지의 양은 활동 기록에서 볼 수 있습니다. 폐에 남는 양은 알 수 없습니다.', 'See the log for total mass breathed in. Lung retention is unknown.')}</p>`;
  }
  function update($, day, room, t, gas) {
    const valid = showPrior($, room, t);
    const now = B.read(room);
    $('pm-now').textContent = valid ? level(now.indoor) : '–';
    const series = typeof room.ambient === 'string';
    $('pm-constant').hidden = series;
    $('pm-record').hidden = !series;
    $('pm-record').innerHTML = series ? trace(room, t, now) : '';
    $('pm-level').textContent = level(now.outdoor);
    $('ambient').setAttribute('aria-valuetext', level(now.outdoor));
    $('pm-cadr').textContent = air(room.cadr);
    $('cadr').setAttribute('aria-valuetext', air(room.cadr));
    for (const b of $('pm').querySelectorAll('[data-cadr]'))
      b.setAttribute('aria-pressed', String(+b.dataset.cadr === room.cadr));
    $('pm-projection').innerHTML = valid ? projection(room, room, t, gas) : '';
  }
  const labelRate = (v, t) => (v ? air(v) : t('끄기', 'Off'));
  function lens(shot, w, h) {
    const f = S.HomeMap.cleaner;
    const [x, y, z, level, front, vertical, horizontal] = {
      face: [0.618, 0.695, 0.059, f.level, f.face, 0.288, 0.357],
      top: [0.279, 1.26, 0.119, 0.762, 0, 0.501, 0.523],
      full: [0.988, 0.872, 0.285, 0.405, 0, 1.012, 0.661],
    }[shot];
    const range = Math.hypot(x - front, z);
    const angle = Math.max(0.87, Math.min(1.46, 1.115 * Math.pow((1.55 * h) / w, 0.45)));
    const span = Math.max(vertical, (horizontal * h) / w);
    return {
      fixedLens: true,
      p: [f.x + x, f.z + z],
      height: y,
      yaw: Math.atan2(front - x, z),
      pitch: Math.atan2(level - y, range),
      zoom: angle / (2 * Math.atan((0.5 * span) / Math.hypot(range, level - y))),
    };
  }
  function lenses(t, flat) {
    return `<div class="hm-cleaner-lenses" ${flat ? 'hidden' : ''}>
     ${[
       ['full', '전체', 'Full'],
       ['face', '표시창', 'Display'],
       ['top', '송풍구', 'Outlet'],
     ]
       .map(
         ([k, a, b]) =>
           `<button type="button" data-hm="filter-lens" data-lens="${k}" aria-pressed="${k === 'full'}">${t(a, b)}</button>`,
       )
       .join('')}</div>
     <p id="hm-filter-tip" ${flat ? 'hidden' : ''}></p>`;
  }
  function device(day, t, comparison, flat) {
    const { n, limited } = comparison;
    return `<form id="hm-cleaner">
     ${lenses(t, flat)}
     <button type="button" data-hm="range-play" class="hm-game-link">${t('다음 한 시간 · 초미세먼지 맞히기', 'Next hour · PM₂.₅ challenge')} →</button>
     <div id="hm-vent">
       <div class="hm-air-row"><label for="hm-cadr">${t('청정 공기 공급률', 'Clean air delivery rate')}</label><output id="hm-pm-cadr" for="hm-cadr"></output></div>
       <input type="range" id="hm-cadr" min="0" max="600" step="1" value="${day.cadr}">
       <div class="hm-air-choice">
        ${[0, 150, 300, 600].map((v) => `<button type="button" data-hm="filter-preset" data-cadr="${v}">${v || t('끄기', 'Off')}</button>`).join('')}
       </div>
       <div class="hm-cleaner-chart">
        <div class="hm-air-row"><label for="hm-filter-minute">${t('휴식 미리 보기', 'Rest preview')}</label><output id="hm-filter-clock" for="hm-filter-minute"></output></div>
        <div id="hm-filter-plot"></div>
        <input id="hm-filter-minute" type="range" min="0" max="${n}" step="1" value="${n}" ${!n ? 'disabled hidden' : ''}>
        <div id="hm-filter-comparison"></div>
       </div>
       <button type="submit" class="hm-go">${t('현재 시각에 적용', 'Apply now')}</button>
       ${n ? `<button class="hm-secondary" type="submit" value="wait">${t('적용하고 ' + n + '분 쉬기', 'Apply and rest for ' + n + ' min')}</button>` : ''}
       <p>${t('거실 창', 'Window')} ${S.HomeAirView.pct(day.opening, t)} · ${source(day, t)}</p>
       <p>${
         limited
           ? t(
               '활동 기록에 여유가 없어 현재 상태만 표시합니다.',
               'At the event limit. Showing the current state only.',
             )
           : t(
               '외기 유래 PM₂.₅만 비교합니다. 청정기는 CO₂를 줄이지 않습니다. 미리 보기 동안 집의 시계는 멈춥니다.',
               'Only PM₂.₅ from outside is modelled. Filtration leaves CO₂ unchanged. Previewing keeps the home clock paused.',
             )
       }</p>
      </div>
    </form>`;
  }
  function deviceUpdate($, day, t, comparison) {
    const { n } = comparison,
      ahead = $('filter-minute').valueAsNumber,
      cadr = $('cadr').valueAsNumber;
    const { selected, alternate, altCadr } = comparison.preview(cadr);
    const primary = selected[ahead],
      alt = alternate[ahead],
      first = selected[0];
    const title = S.WorldView.clock(day.start + day.at + ahead) + ' · +' + ahead + t('분', ' min');
    const levels = (arr) => arr.map((row) => row.indoor);
    $('filter-clock').textContent = title;
    $('filter-minute').setAttribute('aria-valuetext', title);
    $('pm-cadr').textContent = air(cadr);
    $('cadr').setAttribute('aria-valuetext', air(cadr));
    for (const b of $('cleaner').querySelectorAll('[data-cadr]'))
      b.setAttribute('aria-pressed', String(+b.dataset.cadr === cadr));
    $('filter-plot').innerHTML = n ? S.HomeAirView.plot(levels(selected), levels(alternate), 1, ahead) : '';
    $('filter-comparison').innerHTML = `<table class="hm-pm-summary">
      <thead><tr><th scope="col">${t('비교', 'Compare')}</th><th scope="col">${labelRate(cadr, t)}</th><th scope="col">${labelRate(altCadr, t)}</th></tr></thead>
      <tbody>
      <tr><th scope="row">PM₂.₅<small>µg/m³</small></th><td id="hm-filter-room">${primary.indoor.toFixed(2)}</td><td id="hm-filter-other">${alt.indoor.toFixed(2)}</td></tr>
      <tr><th scope="row">${t('들숨', 'Inhaled')}<small>µg</small></th><td id="hm-filter-in">${(primary.inspired - first.inspired).toFixed(3)}</td><td>${(alt.inspired - first.inspired).toFixed(3)}</td></tr>
      <tr><th scope="row">${t('필터 포집', 'Filtered')}<small>µg</small></th><td id="hm-filter-caught">${(primary.filtered - first.filtered).toFixed(1)}</td><td>${(alt.filtered - first.filtered).toFixed(1)}</td></tr>
      </tbody></table>`;
    return { cadr, ahead, indoor: primary.indoor };
  }
  function stats(day, t, outside = false) {
    const row = B.read(day, day.at, outside ? { ...day, id: 'balcony' } : day);
    const visits = day.log
      .map((v) => ({
        at: v.at,
        end: v.end,
        id: v.id,
        carried: B.read(day, v.end).inspired - B.read(day, v.at).inspired,
      }))
      .sort((a, b) => b.carried - a.carried);
    const top = visits.slice(0, 5);
    return `<details class="hm-pm-history" ${H.hasParticles(day) ? 'open' : ''}>
    <summary>${t('실외 유래 PM₂.₅', 'PM₂.₅ from outdoors')} · <b>${mass(row.inspired)}</b></summary>
    <div class="hm-pm-history-grid">
    ${[
      [t('실외', 'Outside'), level(row.outdoor)],
      [t('실내', 'Room'), level(row.indoor)],
      [t('한 번 들이쉴 때', 'Per breath'), row.perBreath.toFixed(2) + ' ng'],
      [t('필터로 제거', 'Filtered'), mass(row.filtered)],
    ]
      .map(([k, v]) => `<div class="hm-pm-read"><small>${k}</small><strong>${v}</strong></div>`)
      .join('')}
    </div>
    <p>${t('입장 후 들이마신 공기에 실린 추정량입니다. 폐에 남은 양은 알 수 없습니다.', 'Estimated mass in air breathed since entry. Lung retention is unknown.')}</p>
    ${
      top.length
        ? `<h5>${t('들이마신 양이 많은 활동', 'Largest contributions')}</h5>
     ${top
       .map(
         (v) => `<div class="hm-pm-visit">
        <time>${S.WorldView.clock(day.start + v.at)}</time>
        <span>${v.id === 'wait' ? t('대기', 'Wait') : v.id === 'walk' ? t('걷기', 'Walk') : S.HomeView.place(v.id, t)}
        · ${v.end - v.at}${t('분', ' min')}</span>
        <b>${mass(v.carried)}</b>
        <i style="width:${((100 * v.carried) / Math.max(0.000001, top[0].carried)).toFixed(2)}%"></i>
     </div>`,
       )
       .join('')}`
        : ''
    }
    </details>`;
  }
  function effect(day, next, t) {
    const start = B.read(day),
      end = B.read(next);
    return `<div class="hm-pm-impact"><span>${t('활동 중 들이마실 실외 유래 PM₂.₅', 'Outdoor PM₂.₅ breathed during activity')}</span>
     <b>${mass(end.inspired - start.inspired)}</b></div>`;
  }
  S.HomeParticleView = Object.freeze({
    validPrior,
    inlet,
    seed,
    showPrior,
    controls,
    update,
    stats,
    effect,
    level,
    air,
    source,
    device,
    lenses,
    deviceUpdate,
    lens,
  });
})(globalThis);
