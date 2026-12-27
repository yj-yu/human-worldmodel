/* Bilingual controls and route cards for the native apartment dialog. */
(function (S) {
  'use strict';
  const V = S.WorldView;
  const shapes = {
    stage: 'M3 19h18M5 16V11a7 7 0 0 1 14 0v5M8 15v-2m4 2V9m4 6v-4',
    ship: 'M2 20q2 3 5 0 2 3 5 0 3 3 5 0 3 3 5 0M6 17l-3-7 9-3 9 3-3 7M6 9V4h12v5M12 8v9M10 4V2h4v2',
    park: 'M8 19h8M12 19v-6M6 15a4 4 0 0 1-2-7 5 5 0 0 1 8-3 5 5 0 0 1 8 3 4 4 0 0 1-2 7h-3M12 14l-3-3m3 2 3-4',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L11.8 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.5',
    horizon: 'M2 17h20M3 13l4-5 5 5 4-4 5 4M13 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    prevView: 'M15 5l-7 7 7 7',
    nextView: 'M9 5l7 7-7 7',
    map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10v.6',
    tour: 'M6 18a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0Zm16-12a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0Zm-4.8 0H8a3 3 0 0 0 0 6h8a3 3 0 0 1 0 6H6',
    eye: 'M2 12C8-1 16-1 22 12 16 25 8 25 2 12Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
    mark: 'M12 22C8 17 4 13 4 9a8 8 0 0 1 16 0c0 4-4 8-8 13Zm3-13a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
    play: 'M6 3l14 9L6 21V3z',
    pause: 'M8 4v16m8-16v16',
    skip: 'M4 5l11 7-11 7V5zm15 0v14',
    export: 'M4 16v4h16v-4M12 3v12m-4-4 4 4 4-4',
    full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
    river: 'M3 8q4-5 9-1t9-1M3 13q4-5 9-1t9-1M3 18q4-5 9-1t9-1',
  };
  const icon = (k, n = 18) =>
    shapes[k]
      ? `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k === 'pause' ? 3.4 : 1.78}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${shapes[k]}"/></svg>`
      : V.icon(k, n);
  const button = (action, label, html, extra = '') =>
    `<button type="button" data-han="${action}" title="${label}" aria-label="${label}" ${extra}>${html || label}</button>`;
  const ib = (k, label, s, n, attr) => button(k, label, icon(s, n), attr);
  const dest = (key, t) =>
    key === 'nodeul' ? t('노들섬', 'Nodeul Island') : t('선유도공원', 'Seonyudo Park');
  const ms = (d) => {
    const n = Math.round(d / S.HomeDay.speed);
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  };
  const distance = (d, exact = false) =>
    d >= 1000 && !exact ? (d / 1000).toFixed(2) + ' km' : d.toFixed(d < 100 || exact ? 1 : 0) + ' m';
  const unit = (k) => (k === 'inspiredPM' ? 'µg' : V.unit(k));
  function markup(t) {
    const views = [
      ['orbit', t('조감', 'Orbit'), 'cube'],
      ['follow', t('따라가기', 'Follow'), 'walk'],
      ['eye', t('1인칭', 'First person'), 'eye'],
      ['map', t('지도', 'Map'), 'map'],
    ];
    return `<canvas id="han-gl" aria-hidden="true"></canvas>
 <canvas id="han-plan" aria-hidden="true"></canvas>
 <div id="han-shade"></div>
 <div id="han-touch" tabindex="0" role="group" aria-label="${t('한강 산책 장면. 방향키로 시점 조절, W와 S로 경로 이동, 스페이스바로 재생합니다.', 'Han River scene. Arrow keys change the view. W and S seek the walk. Space plays or pauses.')}"></div>
 <div id="han-names"></div>
 <div id="han-top">
   <div class="han-bar">
   ${ib('home', t('집으로 돌아가기', 'Return home'), 'home', 19)}
   <i></i>
   ${['nodeul', 'seonyudo'].map((k) => button(k, dest(k, t))).join('')}
   </div>
   <div class="han-bar" id="han-lenses">${views.map(([k, label, s]) => button(k, label, icon(s, 17) + '<span>' + label + '</span>')).join('')}</div>
   <div class="han-bar" id="han-tools">
    ${button('light', t('공원 풍경과 시간대', 'Park activity and time of day'), icon('sun') + '<span id="han-time"></span>')}
    ${ib('labels', t('장소 이름', 'Place labels'), 'mark')}
    ${ib('clean', t('장면만 보기', 'Hide controls'), 'full')}
    ${ib('about', t('조작과 출처', 'Controls and credits'), 'info')}
   </div>
 </div>
 <div id="han-place">
   <div class="han-eyebrow">${icon('river', 17)} SEOUL <b></b> HANGANG</div>
   <h2 id="han-title"></h2>
   <div id="han-subtitle"></div>
   <div id="han-title-actions">
     ${button('route', t('장소와 경로', 'Places & route'), icon('tour') + t('장소와 경로', 'Places & route'))}
     ${ib('prev-view', t('이전 전망', 'Previous view'), 'prevView', 15, 'hidden')}
     ${button('vistas', t('한강 전망', 'River views'), icon('horizon', 17) + t('한강 전망', 'River views'))}
     ${ib('next-view', t('다음 전망', 'Next view'), 'nextView', 15, 'hidden')}
     ${button('visit', t('여기로 걷기', 'Walk here'), icon('walk') + t('여기로 걷기', 'Walk here'), 'hidden')}
     ${ib('share', t('장소 링크', 'Share view'), 'link', 17)}
     ${ib('event', t('가상 야간 공연', 'Virtual evening show'), 'stage', 18, 'hidden')}
     ${ib('animate', t('풍경만 재생', 'Animate the scene'), 'play', 15, 'hidden')}
   </div>
   <div id="han-channel" class="han-bar" role="group" aria-label="${t('가상 유람선', 'Virtual cruise')}" hidden>
     ${icon('ship', 17)}
     <input id="han-sail" type="range" min="0" max="1" step="1" value="0" aria-label="${t('항로에서 위치 이동', 'Position along the cruise')}">
     <span id="han-nautical"></span>
     ${button('pace', t('유람선 재생 속도', 'Cruise playback speed'), '1×')}
   </div>
   <div id="han-service" class="han-bar" role="group" aria-label="${t('가상 버스 장면', 'Simulated bus scene')}" hidden>
     <span>${t('가상 운행', 'Simulation')}</span>
     ${button('bus-approach', t('정류장 진입 장면', 'Bus approaching the stop'), t('진입', 'Arrive'))}
     ${button('bus-berth', t('승하차 정차 장면', 'Bus at the stop'), t('정차', 'Doors'))}
     ${button('bus-leaving', t('정류장 출발 장면', 'Bus leaving the stop'), t('출발', 'Depart'))}
   </div>
 </div>
 <div id="han-nav">
   ${button('north', t('북쪽으로 맞추기', 'Point north'), '<svg viewBox="0 0 40 40" width="39" height="39" aria-hidden="true"><g id="han-compass"><path fill="#ff885c" d="M20 8 25 21H15Z"/><path fill="#ecf8ff" d="M20 32 25 21H15Z"/><text x="20" y="7" text-anchor="middle" fill="white" font-size="7">N</text></g></svg>')}
   <div class="han-bar">
   ${ib('in', t('확대', 'Zoom in'), 'add', 20)}
   ${ib('out', t('축소', 'Zoom out'), 'remove', 20)}
   ${ib('reset', t('섬 전체 보기', 'Whole island'), 'focus', 19)}
   ${ib('locate', t('내 위치', 'My position'), 'targets', 20)}
   </div>
 </div>
 <div id="han-bottom">
   <div id="han-cruise">
    ${button('inset', t('지도와 3D 전환', 'Switch map and 3D'), '<canvas id="han-mini" aria-hidden="true"></canvas>' + icon('arrow', 16))}
    <div id="han-timeline" class="han-bar">
      <div id="han-summary">
       <span id="han-name"></span>
       <span id="han-length"></span>
       <b id="han-progress"></b>
      </div>
      <div id="han-track">
       ${ib('play', t('산책 재생', 'Play walk'), 'play', 18)}
       <input id="han-seek" type="range" aria-label="${t('걸은 거리', 'Distance travelled')}" min="0" max="1000" step="1" value="0">
       ${ib('end', t('끝으로 이동', 'Jump to end'), 'skip')}
       ${button('speed', t('재생 속도', 'Playback speed'), '8×')}
      </div>
    </div>
    <div id="han-vital" class="han-bar">
     ${button('body', t('몸 상태 비교', 'Compare body state'), `<span>${icon('pulse', 19)}<strong id="han-hr"></strong> bpm</span><span>${icon('glucose', 16)}<strong id="han-sugar"></strong> mg/dL</span>`)}
     ${button('record', t('여기까지 하루에 반영하기', 'Add distance so far to the day'), t('하루에 반영', 'Add to day'))}
    </div>
   </div>
   <div id="han-foot">
    <span id="han-scale"></span>
    <span id="han-sim">${t('가상 산책 · 미리 보기', 'Simulated walk · Preview')}</span>
    <span>${button('credits', t('지도와 지형 출처', 'Map and terrain credits'), '© OpenStreetMap contributors · Overture Maps')}</span>
   </div>
 </div>
 <div id="han-pop" role="region" hidden>
  <div id="han-pop-head"><h3></h3>${ib('dismiss', t('패널 닫기', 'Close panel'), 'close', 18)}</div>
  <div id="han-card"></div>
 </div>
 <div id="han-busy" role="status" hidden><b></b>${t('섬을 그리는 중', 'Rendering island')}</div>
 <div id="han-alert" role="status" aria-live="polite" hidden></div>
 ${ib('restore', t('조작화면 표시', 'Show controls'), 'full', 19, 'hidden')}
 `;
  }

  // Use the same projection as the timeline. Selecting a checkpoint
  // seeks the trial. Saving a day remains a separate action.
  function checkpoints(g, trial, t, l, day) {
    if (!trial.arrivals.length) return '';
    const total = trial.path.length;
    const line = trial.arrivals
      .map(({ code, at }, i) => {
        const place = S.HanRoute.mark(g, code);
        const label = place ? t(place.ko, place.en) : !i ? t('출발점', 'Start') : t('지도 지점', 'Map point');
        const past = at > total + 0.001;
        const time = ms(at) + ' · ' + distance(at);
        const pressed = !past && Math.abs(at - trial.at) < 0.01;
        const value = (key, precision) => trial.reading(key, at).walk?.toFixed(precision) ?? '—';
        const stamp = trial.future && !past ? l.at(day.start, trial.minute(at)) : '';
        const info = past
          ? t('시간 한도 이후', 'Beyond time limit')
          : stamp
            ? stamp + '  ·  ' + value('hr', 0) + ' bpm  ·  ' + value('glucose', 1) + ' mg/dL'
            : '';
        return button(
          'checkpoint-' + i,
          label + ' · ' + time + ' ' + info,
          `<span>${String(i + 1).padStart(2, '0')}</span><b>${label}</b><em>${time}</em><small>${info}</small>`,
          past ? 'disabled' : 'aria-pressed="' + pressed + '"',
        );
      })
      .join('');
    return `<section id="han-stops">
      <div class="han-kicker">${t('나의 산책 경로', 'Your walk')}<span>${distance(total)} · ${ms(total)}</span></div>
      <div>${line}</div>
      <small>${t('지점을 누르면 그 위치와 몸 상태를 미리 봅니다. 수치는 분 단위 모델 추정치입니다.', 'Select a stop to preview your location and body readings. Estimates update by the minute.')}</small>
      ${button('show-route', t('경로 전체 보기', 'View full route'), icon('tour', 16) + t('경로 전체 보기', 'View full route'))}
    </section>`;
  }
  function proposal(g, result, t) {
    if (!result) return '';
    if (result.issue) {
      const note =
        result.issue === 'origin'
          ? t(
              '출발 지점을 바꾸려면 맨 처음으로 이동하고 이어 붙이기를 해제하세요.',
              'Return to the start and turn off Append to change your starting point.',
            )
          : result.issue === 'same'
            ? t('현재 위치와 같은 지점입니다.', 'Already at this stop.')
            : t('남은 시간이 없습니다.', 'No walking time left.');
      return `<small>${note}</small>`;
    }
    const names = result.visits.map(({ code }, i) => {
      const point = S.HanRoute.mark(g, code);
      return point ? t(point.ko, point.en) : t('지도 지점', 'Map point');
    });
    const d = result.path.length;
    return `<div class="han-kicker">${t('경로 미리 보기', 'Route preview')}<span>${distance(d)} · ${ms(d)}</span></div>
     <p>${names.join(' → ')}</p>
     ${result.cut ? '<small>' + t('남은 시간만큼만 경로에 반영합니다.', 'The route will be limited to remaining time.') + '</small>' : ''}
     ${button('use-plan', t('이 경로로 설정', 'Use this route'), icon('right', 15) + t('이 경로로 설정', 'Use this route'))}`;
  }
  function route(g, trial, t, l, day) {
    const select = trial.mode.endsWith('time')
      ? Math.max(1, Math.round(trial.path.length / S.HomeDay.strideMinute))
      : 20;
    let trip = '';
    if (g.shoreTrip) {
      const name = t(g.shoreTrip.ko, g.shoreTrip.en),
        meters = S.HanRoute.join(g, g.shoreTrip.tour).length;
      const selected = trial.mode.startsWith('shore');
      const summary = name + ' · ' + distance(meters) + ' · ' + ms(meters);
      trip = button(
        'shore',
        summary,
        icon('walk', 15) + name + '<small>' + distance(meters) + ' · ' + ms(meters) + '</small>',
        'aria-pressed="' + selected + '"',
      );
    }
    return `<div class="han-options">
   ${button('loop', t('섬 한 바퀴', 'Island loop'), icon('reset', 15) + t('한 바퀴', 'Loop'))}
   ${ib('undo', t('경로 되돌리기', 'Undo route edit'), 'undo', 17, trial.edits ? '' : 'disabled')}
   <form id="han-duration">
     <input required type="number" min="1" max="180" value="${select}" id="han-minutes" aria-label="${t('산책 시간(분)', 'Minutes to walk')}">
     <span>${t('분', 'min')}</span>
     <button type="submit">${t('설정', 'Set')}</button>
   </form>
 </div>
 ${checkpoints(g, trial, t, l, day)}
 ${trip}
 <div class="han-explain">${t('장소 이름을 누르면 둘러봅니다. 화살표는 현재 위치에서 그곳까지 걷는 길을 만듭니다.', 'Pick a name to look around. The arrow routes you there from your current position.')}</div>
 <div class="han-explain">${g.nodeul ? t('맹꽁이숲은 서식지 보호를 위해 밖에서 바라봅니다. 노들나루공원과 이촌 카페 내부는 가상 동선입니다.', 'View the protected habitat from outside. Paths inside Nodeulnaru Park and the Ichon café are approximate.') : t('정원 내부는 가상 동선입니다. 동편 카페는 아래 강변길, 서편은 다리 위 보도까지 걷습니다.', 'Inner garden paths are approximate. Walks end on the bank below the east café or the sidewalk at the west café.')}</div>
 <label class="han-check"><input id="han-append" type="checkbox"> ${t('현재 경로 끝에 이어 붙이기', 'Append to end of current route')}</label>
 <div class="han-find">
   <input id="han-find" type="search" autocomplete="off" spellcheck="false" maxlength="256" enterkeyhint="search" aria-label="${t('장소 검색', 'Find a place')}" placeholder="${t('장소 검색 · 한글 또는 영어', 'Find a place · 한국어 or English')}" aria-controls="han-results">
   <output id="han-count" for="han-find" aria-live="polite">${t(g.names.length + '곳', String(g.names.length))}</output>
 </div>
  <div class="han-plan-hint">${t('여러 곳은 → 로 연결하세요', 'Separate places with →')}
      ${button('route-example', t('경로 예시 입력', 'Insert route example'), t('예시', 'Example'))}</div>
  <div id="han-proposal" aria-live="polite" hidden></div>
 <div id="han-results" class="han-list">${g.names
   .map((n, i) => {
     const label = t(n.ko, n.en);
     return `<div>${button('place-' + n.code, label, '<small>' + String(i + 1).padStart(2, '0') + '</small>' + label)}
  ${button('go-' + n.code, label + ' · ' + t('여기로 걷기', 'Walk here'), '<span data-leg="' + n.code + '"></span>' + icon('right', 15))}</div>`;
   })
   .join('')}</div>
 <div class="han-explain">${t('지도의 길을 눌러서도 목적지를 정할 수 있습니다. 한 바퀴와 시간 설정은 새로 출발합니다.', 'Tap a path to choose a destination. Loop and duration start a new walk.')}</div>
 ${button('csv', t('경로 CSV 저장', 'Save route CSV'), icon('export', 15) + t('경로 CSV', 'Route CSV'))}`;
  }
  function legs(host, g, trial, append) {
    const from = append ? trial.path.last : trial.pose();
    for (const p of g.names) {
      const len = S.HanRoute.join(g, [from, p]).length;
      const cell = host.querySelector('[data-leg="' + p.code + '"]');
      cell.textContent = distance(len);
      cell.parentElement.disabled = len < 0.01;
    }
  }
  function body(trial, t, l, day) {
    if (!trial.future)
      return `<p>${t('오늘은 추가로 걸을 시간이 부족합니다.', 'There is no more walking time today.')}</p>`;
    const minute = trial.minute(),
      time = l.at(day.start, minute);
    return `<div class="han-kicker">${t('미리 보기', 'PREVIEW')} · ${time} <span>+${minute - day.at} ${t('분', 'min')}</span></div>
 <div class="han-compare"><div class="han-chart-title"><span>${t('모델 추정치', 'Estimates')}</span><span>${t('출발', 'Start')}</span><span>${t('실내 휴식', 'Rest inside')}</span><span>${t('산책', 'Walk')}</span></div>
 ${S.HanWalk.metrics
   .map(([k, ko, en, dp]) => {
     const { walk, home, base } = trial.reading(k);
     const show = (x) => (Number.isFinite(x) ? x.toFixed(dp) : '—');
     return `<div><span>${t(ko, en)}<small>${unit(k)}</small></span><span>${show(base)}</span><span>${show(home)}</span><b>${show(walk)}</b></div>`;
   })
   .join('')}</div>
 <p>${t('같은 출발 상태에서 실내에 머문 경우와 비교합니다. 75m마다 몸의 시간이 1분씩 흐릅니다.', 'Compared with staying indoors from the same start. The model advances a minute every 75 m.')}</p>
 <p>${t('경사·계단과 집에서 공원까지 이동은 계산에서 제외합니다. 공기질은 집의 실외 설정을 따릅니다.', 'Grade, stairs and travel to the park are excluded. PM₂.₅ uses the home outdoor setting.')}</p>
 ${button('vital-csv', t('전체 경로 변화량 CSV', 'Full course readings CSV'), icon('export', 16) + t('전체 경로 수치 CSV', 'Full course readings CSV'))}`;
  }
  const viewGroup = (v) =>
    v?.visitor?.vessel ? 'boat' : v?.visitor ? 'visitor' : v?.bridge ? 'bridge' : 'view';
  function views(list, current, t) {
    return (
      [
        ['boat', t('한강 유람선 · 가상 운항', 'River cruise · Simulation')],
        ['visitor', t('산책객 동행', 'Follow a visitor')],
        ['bridge', t('다리 가까이', 'Bridge details')],
        ['view', t('강과 다리', 'River & bridges')],
      ]
        .map(([group, label]) => {
          const options = list.filter((v) => viewGroup(v) === group);
          if (!options.length) return '';
          return (
            '<div class="han-kicker">' +
            label +
            '</div><div class="han-vistas">' +
            options
              .map((v, i) =>
                button(
                  'look-' + v.key,
                  t(v.ko, v.en),
                  '<span>' +
                    String(i + 1).padStart(2, '0') +
                    '</span><span><b>' +
                    t(v.ko, v.en) +
                    '</b><small>' +
                    t(v.note, v.detail) +
                    '</small></span>' +
                    icon('nextView', 16),
                  'aria-pressed="' + (current === v) + '"',
                ),
              )
              .join('') +
            '</div>'
          );
        })
        .join('') +
      '<p>' +
      t(
        '위쪽 재생 버튼으로 배를 타거나 산책객을 따라가세요. 내 산책 거리와 몸의 시간은 그대로입니다.',
        'Use the upper play button to cruise or follow a visitor. Your walking distance and body clock stay still.',
      ) +
      '</p>'
    );
  }
  function help(g, t) {
    const docs = 'github.com/yj-yu/human-worldmodel/blob/main/';
    // Keep citations readable and selectable in single-file exports and on Pages.
    const a = (address, text) => `${text}<span class="han-address" dir="ltr">${address}</span>`;
    return `<p>${t('드래그로 회전하고 휠이나 두 손가락으로 확대합니다. 우클릭 드래그나 두 손가락 이동은 화면을 옮깁니다.', 'Drag to orbit, scroll or pinch to zoom. Pan with a right drag or two fingers.')}</p>
 <p>${t('화살표로 방향 조절, W와 S로 경로 앞뒤 이동, 스페이스바로 재생, Esc로 닫기. 일시정지 중에도 막대로 거리를 조절할 수 있습니다.', 'Arrows rotate, W and S advance or rewind. Space plays or pauses. Escape closes. You can also scrub the distance bar.')}</p>
 <p>${t('걷기 속도는 4.5km/h입니다. 재생 속도와 조명은 보기만 바꿉니다. 하루에 반영하기 전까지 집의 시간과 수치는 유지됩니다.', 'Walking speed is 4.5 km/h. Playback speed and lighting only change the view. The day stays unchanged until you add the walk.')}</p>
 <p>${t('공개 지도에 기반한 가상 공간입니다. 데크 동선과 구조물, 높이, 수위, 식생, 사람과 교통은 추정해 그렸습니다. 통제 구간과 공사 현황은 현장 안내를 확인하세요.', 'Virtual reconstruction from public mapping. Boardwalk routes, structures, heights, water level, planting, people and traffic are illustrative. Check local notices for access.')}</p>
 <div id="han-attribution"><small>${g.nodeul ? a('nodeul.org/floor-guide/', t('노들섬 공식 공간안내', 'Nodeul guide')) : a('english.seoul.go.kr/seonyudo-park-2/', t('서울시 선유도공원 소개', 'Seoul City park guide'))}</small>
 <small>${a('www.openstreetmap.org/copyright', '© OpenStreetMap contributors')} ${a('opendatacommons.org/licenses/odbl/1-0/', 'ODbL 1.0')} ${button('database', t('지도 데이터 저장', 'Save map database'), icon('export', 15) + t('두 섬 지도 JSON', 'Both islands · JSON'))}</small><small>${a(docs + 'tools/atlas/HAN_PARKS.md', t('데이터와 제작 방법', 'Data & methods'))}</small>
 <small>${a('docs.overturemaps.org/attribution', '© Overture Maps Foundation · 2026-12-16.0')}
 ${a('doi.org/10.5281/zenodo.8174931', 'Qian Shi et al. (2023) · East Asian building outlines · CC BY 4.0')}
 ${t('외곽 건물은 축약한 윤곽입니다. 높이가 없으면 층수와 면적으로 추정합니다.', 'Distant buildings use simplified outlines. Missing heights are estimated from floor count or footprint.')}</small>
 <small>© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium
 ${a('doi.org/10.5281/zenodo.7254221', 'Zanaga et al. (2022) · 2021 v200 · ' + t('나무와 시가지 비율', 'Tree and urban fractions'))}
 ${a('creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}</small>
 <small>Distant terrain produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.</small></div>`;
  }
  S.HanControls = Object.freeze({
    markup,
    route,
    proposal,
    legs,
    body,
    help,
    viewGroup,
    views,
    distance,
    ms,
    icon,
    button,
    dest,
  });
})(globalThis.HWMStudio);
