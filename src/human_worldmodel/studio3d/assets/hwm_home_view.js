/* Bilingual HUD, location-specific controls and a scaled, keyboard-accessible
 * floor plan. Input text never becomes HTML or part of the action log. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap,
    H = S.HomeDay,
    V = S.WorldView,
    { icon } = V;
  const keyMetric = {
    water: 'water',
    coffee: 'caffeine',
    meal: 'glucose',
    stress: 'hr',
    ergometer: 'hr',
    rest: 'glucose',
    asleep: 'pressure',
    walk: 'hr',
    void: 'bladder',
    wash: 'energy',
    dishes: 'energy',
    cook: 'energy',
  };
  const keys = ['hr', 'glucose', 'gut', 'bladder'];
  const walkName = (area, t) =>
    area === 'custom'
      ? t('직접 정한 산책', 'Custom walk')
      : area === 'deck'
        ? t('발코니 산책', 'Balcony walk')
        : area === 'both'
          ? t('실내외 왕복', 'Indoor & outdoor')
          : t('집 안 산책', 'Indoor walk');
  const place = (id, t) =>
    id === 'walk' ? t('산책', 'Walk') : id === 'inside' ? t('거실로', 'Back inside') : t(...M.station(id)[2]);
  const iconAt = {
    walk: 'walk',
    window: 'wind',
    balcony: 'wind',
    sofa: 'clock',
    coffee: 'coffee',
    table: 'meal',
    fridge: 'meal',
    bed: 'sleep',
    desk: 'stress',
    toilet: 'void',
    basin: 'wash',
    sink: 'water',
    hob: 'cook',
    bike: 'cycle',
  };
  const placeName = (p, t) => t(...M.roomNames(p));
  function btn(id, title, contents = '', cls = '', extra = '') {
    return `<button type="button" aria-label="${title}" title="${title}" data-hm="${id}" class="${cls}" ${extra}>${contents || title}</button>`;
  }
  function action(id, name, symbol, cls = '') {
    return btn(id, name, icon(symbol, 17) + `<span>${name}</span>`, cls);
  }
  function map() {
    return `<span class="hm-tile"><canvas id="hm-inset" width="392" height="300" aria-hidden="true"></canvas>
   <svg viewBox="-4.8 -3.75 9.8 7.5" aria-hidden="true">
    <path id="hm-path-hint" fill="none" stroke="#163e40" stroke-linecap="round" stroke-width=".135" stroke-dasharray=".14 .19"/>
    <path id="hm-route" fill="none" stroke="#123639" stroke-linecap="round" stroke-width=".17"/>
    <g id="hm-me"><circle r=".36" fill="#0d5154" stroke="#fff" stroke-width=".105"/><path d="M0-.87.27-.413Q0-.56-.27-.413Z" fill="#b5ffe2" stroke="#123d42" stroke-width=".064"/></g></svg></span>`;
  }
  function shelfButtons(t) {
    const names = {
      pie: ['초코파이', 'Pie'],
      juice: ['주스', 'Juice'],
      rice: ['밥', 'Rice'],
      gimbap: ['김밥', 'Gimbap'],
      ramyeon: ['라면', 'Noodles'],
      potato: ['고구마', 'Sweet potato'],
      bread: ['식빵', 'Bread'],
      egg: ['달걀', 'Egg'],
      water: ['물', 'Water'],
    };
    return S.HomePantry.items
      .map(({ id }) => {
        const name = id === 'water' ? t(...names.water) : t(...S.Foods.record(id).name);
        const short = names[id] ? t(...names[id]) : name;
        return btn('pick-' + id, name, `<span>${short}</span>`, '', 'aria-pressed="false"');
      })
      .join('');
  }
  function plate(foods, t) {
    const chosen = foods.rows.map(({ id, count, valid }) => {
      const label = t(...S.Foods.record(id).name);
      const name = label + ' × ' + (valid ? count : '?');
      const edit = btn('edit-' + id, name, '', '', `aria-pressed="${foods.active === id}"`);
      const remove = btn('drop-' + id, label + t(' 빼기', ' · Remove'), icon('close', 13));
      return `<span data-selected="${foods.active === id}" data-invalid="${!valid}">${edit}${remove}</span>`;
    });
    if (foods.active && foods.size < S.Foods.limit) chosen.push(btn('food-add', t('＋ 더 담기', '＋ Add food')));
    return chosen.join('');
  }
  function nutrition(summary, active, t) {
    const { weight, kcal, numeric: f, missing } = summary;
    const box = active && S.Foods.record(active).box;
    const facts = [
      ['amount', t('탄수화물', 'Carbs')],
      ['sugars', t('당류', 'Sugars')],
      ['protein', t('단백질', 'Protein')],
      ['fat', t('지방', 'Fat')],
    ].map(([k, name]) => `<span>${name}<b>${f[k] == null ? '—' : f[k] + ' g'}</b></span>`);
    const details = [
      box ? btn('box', t('한 상자', 'One box') + ' · ' + box) : '',
      missing.length
        ? `<small>${t('일부 자료 누락 · ', 'Missing values · ')}${missing.map((k) => ({ fiber: t('식이섬유', 'fiber'), moisture: t('수분', 'water') })[k] || k).join(', ')}</small>`
        : '',
      f.amount > 150
        ? `<p>${t('큰 섭취량은 자료 범위 밖의 가정입니다.', 'Large portions exceed the evidence range.')}</p>`
        : '',
    ];
    const activePart = summary.items.find((x) => x.id === active);
    const line =
      activePart && summary.items.length > 1
        ? `<small>${t(...S.Foods.record(active).name)} · ${activePart.grams} g</small>`
        : '';
    return `<div class="hm-total"><b>${weight} g</b> · ${kcal} kcal</div>${line}<div class="hm-nutrients">${facts.join('')}</div>${details.join('')}`;
  }
  function markup({ t }) {
    const help = t(
      '이동 키나 바닥을 눌러 걷고, 드래그해 시선을 돌리세요.',
      'Walk with the keys or tap the floor. Drag to look.',
    );
    return `<section id="hm-root" aria-label="${t('집에서 생활하기', 'Life at home')}">
 <canvas id="hm-surface" tabindex="0" aria-label="${help}"></canvas>
 <div id="hm-shelves" role="group" aria-label="${t('냉장고 선반', 'Fridge shelves')}" hidden>${shelfButtons(t)}</div>
 <canvas id="hm-footpath" width="1" height="1" aria-hidden="true" hidden></canvas>
 <div id="hm-markers"></div>
 <div id="hm-sun-inset" aria-hidden="true" class="hm-glass"></div>
 <div id="hm-hint" aria-hidden="true" class="hm-glass" hidden></div>
 <div class="hm-top">
 <div class="hm-timebox">${btn('time', t('시간과 환경', 'Time and climate'), `<i>${icon('clock', 19)}</i><strong id="hm-clock"></strong><span id="hm-room"></span><small id="hm-deg"></small>`, 'hm-glass hm-time')}
 ${btn('flow', t('대기 중 시간 재생', 'Run time at rest'), icon('play', 14), 'hm-glass', 'id="hm-flow" aria-pressed="false"')}
 ${S.HomeWatch.trigger(t, btn)}</div>
 ${btn('glance', t('발밑 보기 (L)', 'Look down (L)'), icon('down', 17) + '<span id="hm-look">' + t('발밑', 'Feet') + '</span><kbd>L</kbd>', 'hm-glass', 'id="hm-glance" hidden aria-keyshortcuts="L"')}
 <div class="hm-tools hm-glass">
 ${btn('undo', t('직전 행동 되돌리기', 'Undo action'), icon('undo', 18))}
 ${btn('inspect', t('행동 확대 (Z)', 'Action close-up (Z)'), icon('search', 18) + '<span>' + t('확대', 'Close-up') + '</span>', '', 'id="hm-inspect" hidden aria-pressed="false"')}
 ${S.HomeShirt.trigger(t, btn)}
 ${btn('portrait', t('얼굴 따라가기 (B)', 'Follow face (B)'), icon('portrait', 18) + '<span>' + t('얼굴', 'Face') + '</span>', '', 'id="hm-portrait" aria-pressed="false"')}
 ${btn('camera', t('캐릭터 따라가기 (C)', 'Follow character (C)'), icon('profile', 17) + `<span id="hm-camera"></span>`)}
 ${btn('view', t('집 전체 보기 전환 (V)', 'Toggle overview (V)'), icon('cube', 17) + `<span id="hm-view"></span>`)}
 ${btn('inside', t('몸속 보기 (O)', 'Inside the body (O)'), icon('group', 18) + '<span>' + t('몸속', 'Organs') + '</span>', '', 'aria-expanded="false" aria-controls="hm-organs"')}
 ${btn('section', t('인물에 장기 겹쳐 보기 (X)', 'Overlay anatomy (X)'), icon('focus', 18) + '<span>' + t('겹쳐 보기', 'Overlay') + '</span>', '', 'id="hm-section-start" aria-controls="hm-section" aria-pressed="false"')}
 ${btn('time', t('집 설정', 'Home settings'), icon('sliders', 18))}
 ${btn('help', t('조작 방법', 'Controls'), icon('info', 18))}
 </div></div>
 ${btn('journal', t('몸 상태와 활동 기록', 'Body and activity'), `<div id="hm-vitals"></div><div class="hm-sub">${icon('pulse', 16)}${t('가상 신체', 'Simulation')}<i id="hm-gas"></i><span>${t('기록', 'Log')} ${icon('more', 13)}</span></div>`, 'hm-glass hm-readout')}
 ${btn('view', t('평면도와 3D 시점 전환', 'Toggle overview'), map(), 'hm-glass hm-mini')}
 ${S.HomeWatch.markup(t, btn)}
 ${S.HomeNightView.markup(t, btn)}
 ${S.HomeShirt.markup(t, btn)}
 ${S.HomeBalance.markup(t, btn)}
 ${S.HomePupil.markup(t, btn)}
 ${S.HomeForeheadView.markup(t, btn)}
 ${S.HomeDewView.markup(t)}
 ${S.HomeInside.markup(t)}
 ${S.HomeSectionView.markup(t)}
 ${S.HomeChairLens.markup(t, btn)}
 ${S.HomeSwallowView.markup(t, btn)}
 <div id="hm-motion" class="hm-glass" hidden>
 ${S.HomeChew.markup(t, btn)}
 ${S.HomeKeys.markup(t, btn)}
 <div class="hm-caption"><small id="hm-live-note" hidden></small><small id="hm-during"></small><span id="hm-stroll-distance" hidden><span>${t('실내', 'In')} <b id="hm-stroll-indoor"></b></span><span>${t('실외', 'Out')} <b id="hm-stroll-outdoor"></b></span></span><span id="hm-going"></span><span id="hm-stroll-bar" hidden aria-hidden="true"><span id="hm-stroll-fill"></span></span>
 ${S.HomeKeys.entry(t, btn)}
 ${btn('sw-open', t('삼킴 · 식도에서 위까지', 'Swallow · Esophagus to stomach'), t('삼킴', 'Swallow'), '', 'hidden aria-controls="hm-sw"')}
 ${btn('bp-toggle', t('수면 맥박 비교', 'Compare sleep pulse'), icon('pulse', 14) + '<span>' + t('맥박 비교', 'Pulse') + '</span>', '', 'id="hm-bp-toggle" hidden aria-controls="hm-bp" aria-expanded="false"')}
 ${btn('chair-open', t('앉기와 일어서기 확대', 'Inspect sitting and rising'), icon('pulse', 15) + t('동작 보기', 'Motion'), '', 'hidden aria-controls="hm-chair"')}</div>
 ${btn('stroll-speed', t('산책 재생 속도', 'Walk playback speed'), '1×', '', 'id="hm-stroll-speed" hidden')}
 ${btn('freeze', t('일시 정지', 'Pause'), icon('pause', 18), '', 'id="hm-freeze" hidden')}
 ${btn('stop', t('중지', 'Stop'), icon('close', 16) + '<span id="hm-stop">' + t('중지', 'Stop') + '</span>', '', 'id="hm-cancel"')}
 ${S.HomeBedView.markup(t, btn)}
 <div id="hm-serving" hidden>
  <div class="hm-plate-info"><b id="hm-eaten"></b><span id="hm-left"></span></div>
  <div id="hm-plate-track" aria-hidden="true"></div>
  <div class="hm-plate-info"><span id="hm-macros"></span>
   <div id="hm-bite" hidden>
    ${btn('bite-prev', t('이전 한입', 'Previous bite'), '−', '', 'id="hm-bite-prev"')}
    <span>${t('한입', 'Bite')}</span>
    ${btn('chew-open', t('한입 천천히 보기', 'A bite in slow motion'), icon('portrait', 14) + t('한입', 'Bite'), '', 'aria-controls="hm-chew"')}
    ${btn('bite-next', t('다음 한입', 'Next bite'), '+', '', 'id="hm-bite-next"')}
   </div>
  </div>
 </div>
 <div id="hm-part" hidden><span><strong id="hm-taken"></strong><small id="hm-remaining"></small></span>
 ${btn('until', t('여기까지만 적용', 'Keep up to here'), '', '', 'id="hm-until"')}</div>
 <div id="hm-step-tools" hidden>
 <output id="hm-support" for="hm-stride"></output>
 <input type="range" min="0" max="100" step="1" value="0" id="hm-stride" aria-label="${t('보행 한 주기 미리 보기', 'Preview one stride')}"/>
 ${btn('shoes', t('발 가까이 보기', 'See foot contact'), t('발밑', 'Feet'), '', 'id="hm-shoes" aria-pressed="false"')}
 </div>
 <div id="hm-slider" hidden>
 ${btn('earlier', t('1분 전', 'Back one minute'), '−1', 'hm-minute', 'id="hm-earlier"')}
 <input type="range" min="0" value="0" step="1" id="hm-seek" aria-label="${t('행동 시간 탐색', 'Seek through action')}"/>${btn('later', t('1분 후', 'Forward one minute'), '+1', 'hm-minute', 'id="hm-later"')}<output id="hm-elapsed" for="hm-seek"></output></div>
 </div>
 <div id="hm-feedback" role="status" hidden></div>
 <div id="hm-near" hidden></div>
 <div id="hm-pad" aria-hidden="true"><span></span></div>
 <div class="hm-bottom">
 <div id="hm-guide"><kbd>WASD</kbd> ${t('이동', 'walk')} <kbd>${t('드래그', 'drag')}</kbd> ${t('둘러보기', 'look')} <kbd>E</kbd> ${t('사용', 'use')} <kbd>C</kbd> ${t('시점', 'camera')} ${btn('stance', t('서 있는 자세 (Q)', 'Quiet standing (Q)'), '<kbd>Q</kbd> ' + t('자세', 'sway'))} <em>${t('가구나 바닥을 눌러 이동', 'Tap furniture or floor to walk')}</em></div>
 <form class="hm-glass hm-dock" id="hm-dock">
 ${action('places', t('목적지', 'Places'), 'pin')}
 ${btn('compose', t('일정 만들기', 'Plan my day'), icon('add', 17) + '<span>' + t('계획', 'Plan') + '</span>', 'hm-compose-start', 'aria-controls="hm-sheet"')}
 <input id="hm-input" aria-label="${t('행동이나 목적지 말하기', 'Action or destination')}" placeholder="${t('물 300mL 마시고 30분 뒤 소변', 'Water 300 mL, void in 30 min')}" autocomplete="off" maxlength="480"/>
 <button type="submit" id="hm-send" title="${t('동선 확인', 'Preview route')}" aria-label="${t('동선 확인', 'Preview route')}">${icon('send', 17)}</button>
 ${btn('wait', t('시간 보내기', 'Pass time'), icon('clock', 17) + `<span>${t('시간', 'Wait')}</span>`)}
 ${action('body', t('전신 보기', 'Body'), 'profile', 'hm-gold')}
 </form></div>
 <aside id="hm-sheet" class="hm-glass" hidden aria-labelledby="hm-heading">
 <div class="hm-heading"><h3 id="hm-heading"></h3>${btn('device', t('공기청정기', 'Air purifier'), icon('wind', 16) + t('공기청정기', 'Air purifier'), '', 'id="hm-place-air"')}${btn('back', t('돌아가기', 'Back'), icon('close', 18))}</div>
 <div id="hm-content"></div>
 <div id="hm-error" role="alert" hidden></div>
 </aside></section>`;
  }
  function spark(d, k) {
    const a = d.run.data[k].slice(Math.max(0, d.at - 60), d.at + 1);
    if (k === 'bladder' && d.drain) a[a.length - 1] = d.drain.left;
    const lo = Math.min(...a),
      hi = Math.max(...a),
      minSpan = k === 'energy' ? 2 : k === 'pressure' ? 3 : k === 'hr' ? 5 : k === 'glucose' ? 8 : 20;
    const y = (v) => 13 - ((v - (hi + lo) / 2) * 21) / Math.max(minSpan, hi - lo);
    const line = Array.from(a, (v, i) => 'L' + (60 - a.length + 1 + i) + ' ' + y(v).toFixed(2)).join('');
    return `<svg class="hm-trace" viewBox="0 0 62 26" aria-hidden="true"><path d="M0 ${y(a[0])}${line}" stroke-width="1.55" stroke="currentColor" fill="none"/><circle cx="60" cy="${y(a.at(-1))}" r="2" fill="currentColor"/></svg>`;
  }
  function vitals(d, { t, name }) {
    const kind = (d.visit || d.log.at(-1))?.action?.kind;
    const alternate = {
      asleep: 'pressure',
      ergometer: 'sweat',
      wash: 'energy',
      dishes: 'energy',
      cook: 'energy',
    }[kind];
    const readings = alternate ? ['hr', 'glucose', alternate, 'bladder'] : keys;
    return readings
      .map(
        (
          k,
          i,
        ) => `<div data-signal="${k}">${icon(k === 'energy' ? (kind === 'cook' ? 'cook' : kind === 'dishes' ? 'dishes' : 'wash') : k === 'pressure' ? 'sleep' : k === 'sweat' ? 'water' : ['pulse', 'glucose', 'stomach', 'void'][i], 17)}
 <span>${k === 'gut' ? t('위장 탄수화물', 'Gut carbs') : k === 'bladder' ? t('방광', 'Bladder') : name(k)}</span><b>${V.value(k, k === 'bladder' && d.drain ? d.drain.left : H.value(d, k), k === 'energy' ? 1 : undefined)}</b><small>${V.unit(k)}</small>${spark(d, k)}</div>`,
      )
      .join('');
  }
  function field(k, label, val, lo, hi, unit = '', step = 1) {
    return `<label><span>${label}</span><span class="hm-number"><input id="hm-${k}" type="number" required value="${val}" min="${lo}" max="${hi}" step="${step}"/>${unit}</span></label>`;
  }
  function select(k, label, pairs, value) {
    return `<label><span>${label}</span><select id="hm-${k}">${pairs.map(([id, text]) => `<option value="${id}" ${value === id ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`;
  }
  function servingLabel(source, dt, t) {
    const labels = source.items.map(({ id }) => t(...S.Foods.record(id).name)).join(' + ');
    const p = S.HomeServing.plan(source);
    const mass = S.HomeServing.weight(p, dt / source.duration);
    const g = (x) => Number(x.toFixed(2)) + ' g';
    const grams = g(mass.grams);
    const pieces = p.bites ? Number(((p.count * dt) / source.duration).toFixed(2)) + t('개 · ', ' pcs · ') : '';
    const nutrients =
      t('탄수화물 ', 'Carbs ') +
      g(mass.carbs) +
      (mass.sugars == null ? '' : ' · ' + t('당류 ', 'Sugars ') + g(mass.sugars));
    return { labels, amount: pieces + grams, nutrients };
  }
  function leftovers(d, l, newMeal = false) {
    const list = H.leftovers(d);
    if (!list.length) return '';
    const { t } = l;
    const cards = list.reverse().map(({ at, source, left }) => {
      const time = l.at(d.start, at);
      const { labels, amount, nutrients } = servingLabel(source, left, t);
      const b = S.HomeHob?.bowl(d, at);
      const info = nutrients + (b ? ' · ' + t('그릇 ', 'Bowl ') + b.temp.toFixed(1) + ' °C' : '');
      const title = t('이어서 먹기', 'Resume meal');
      return btn(
        'resume-' + at,
        [title, time, labels, amount, info].join(' · '),
        `<span><b><time>${time}</time> ${labels}</b><strong>${amount}</strong>
        <small>${info}</small><em>${icon('meal', 15)}${title} · ${left}${t('분', ' min')} ${icon('more', 13)}</em></span>`,
        'hm-left-card',
        `data-minutes="${left}"`,
      );
    });
    return `<section id="hm-leftovers"><h4>${t('식탁에 남은 음식', 'Left at the table')}</h4>
       ${cards.join('')}</section>${newMeal ? '<h4>' + t('새로 차리기', 'New meal') + '</h4>' : ''}`;
  }
  function actionName(e, l) {
    if (e?.kind === 'walk' && e.area)
      return (
        walkName(e.area, l.t) +
        ' · ' +
        e.duration +
        l.t('분', ' min') +
        ' · ' +
        e.duration * H.strideMinute +
        ' m'
      );
    if (e?.kind === 'cook') return S.HomeHobView.name(e, l.t);
    if (e?.kind === 'window')
      return e.opening
        ? l.t('거실 창 ' + e.opening + '% 열기', 'Open window ' + e.opening + '%')
        : l.t('거실 창 닫기', 'Close window');
    if (!e || e.kind === 'rest') return l.t('휴식', 'Rest');
    if (e.resumeAt !== undefined) {
      const { labels, amount, nutrients } = servingLabel(S.Dynamics.offered(e), e.duration, l.t);
      return [l.t('이어서 먹기', 'Resume meal'), labels, amount, nutrients].join(' · ');
    }
    const kind = e.kind === 'meal' ? l.t('식사', 'Meal') : l.eventName(e.kind);
    return kind + ' · ' + l.eventLine(e);
  }
  function manual(t, multiple = false) {
    const label = multiple
      ? t('각 행동을 시작할 때 일시 정지', 'Pause before each action')
      : t('일시 정지 상태로 시작', 'Start paused');
    return `<label class="hm-manual"><input type="checkbox" id="hm-manual"/>${label}</label>`;
  }
  function sinkSummary(day, t, always = false) {
    const { count, minutes } = H.sinkLoad(day);
    if (!count && !always) return '';
    const caption = count
      ? t(
          '다 먹은 접시 ' + count + '장 · 남은 설거지 ' + minutes + '분',
          count + ' used ' + (count === 1 ? 'plate' : 'plates') + ' · ' + minutes + ' min left to wash',
        )
      : t('집에서 다 먹은 접시가 없습니다.', 'No finished plates from this visit.');
    return `<p class="hm-dish-load" data-count="${count}" data-minutes="${minutes}">${icon('dishes', 17)} ${caption}</p>`;
  }
  function form(id, mode, day, l, flat = false) {
    const { t } = l;
    const kind = mode || M.stations[id]?.[3][0] || 'rest';
    const options = M.stations[id]?.[3] || [];
    const minutes = (n, hi = 120) => field('minutes', t('시간', 'Duration'), n, 1, hi, t('분', 'min'));
    let content = '',
      label = '';
    if (kind === 'cook') content = S.HomeHobView.form(day, t, select, field);
    else if (kind === 'meal') {
      label = t('먹기', 'Eat');
      content =
        `<div id="hm-plate" role="group" aria-label="${t('담은 음식', 'Selected foods')}"></div>` +
        select(
          'food',
          t('음식', 'Food'),
          [['', t('음식 선택', 'Choose food')], ...S.Foods.labels.map((k) => [k, t(...S.Foods.record(k).name)])],
          id === 'table' ? 'pie' : '',
        ) +
        `<div class="hm-portions">${field('amount', t('수량', 'Servings'), 1, 0.1, 20, '<span id="hm-unit"></span>', 0.1)}
        ${btn('food-less', t('하나 줄이기', 'One less'), '−')}${btn('food-more', t('하나 늘리기', 'One more'), '+')}</div>` +
        `<div id="hm-recipe" aria-live="polite"></div>` +
        minutes(5);
    } else if (kind === 'coffee') {
      label = t('커피 마시기', 'Drink coffee');
      content =
        field('amount', t('카페인', 'Caffeine'), 90, 1, 300, 'mg') +
        minutes(5) +
        `<p>${t('카페인만 계산합니다. 물과 우유는 따로 추가하세요.', 'Caffeine only. Add water and milk separately.')}</p>`;
    } else if (kind === 'water') {
      label = t('물 마시기', 'Drink water');
      content =
        (id === 'fridge'
          ? `<p>${t('물만 기록합니다. 담아둔 음식은 식사에서 확인하세요.', 'Records water only. Return to Meal to see the selected food.')}</p>`
          : '') +
        field('amount', t('물', 'Water'), 300, 10, 1500, 'mL') +
        minutes(2, 240) +
        (id === 'sink' ? sinkSummary(day, t) : '');
    } else if (kind === 'ergometer') {
      label = t('자전거 타기', 'Pedal');
      content =
        field('amount', t('출력', 'Power'), 80, 50, 200, 'W') +
        field('rpm', t('회전수', 'Cadence'), 70, 50, 110, 'rpm') +
        minutes(15, 180);
    } else if (kind === 'stress') {
      label = t('긴장 상태로 작업', 'Work under stress');
      content =
        field('amount', t('긴장 강도', 'Stress level'), 4, 1, 10, '/10') +
        minutes(30, 180) +
        `<p>${t('정신적 긴장의 가정값입니다.', 'Assumed mental stress.')}</p>`;
    } else if (kind === 'asleep') {
      label = t('잠자기', 'Sleep');
      content =
        minutes(30, S.Dynamics.maxDuration('asleep')) +
        `<div class="hm-short">${[20, 90, 360, 480].map((n) => btn('min-' + n, n >= 360 ? n / 60 + t('시간', ' h') : n + t('분', ' min'))).join('')}</div>
      <p>${t('수면 압력이 내려갑니다. 맥박 비교에서 두 조건을 확인하세요. 수면 단계는 수면 실험에서 따로 생성합니다.', 'Sleep pressure falls. Compare both pulse settings during the visit. Stages are generated in the separate sleep lab.') + ' ' + (day.person.sleepPulse ? t('수면 맥박 효과 켜짐', 'Sleep pulse on') : t('기본 맥박 유지', 'Default pulse'))}</p>`;
    } else if (kind === 'dishes') {
      label = t('설거지하기', 'Wash dishes');
      const cap = S.Dynamics.maxDuration(kind);
      const work = H.sinkLoad(day).minutes;
      content =
        sinkSummary(day, t, true) +
        minutes(Math.min(cap, work || S.Dynamics.events.dishes.duration), cap) +
        `<div class="hm-short">${[3, 5, 10, 20].map((n) => btn('min-' + n, n + t('분', ' min'))).join('')}</div>
       <p>${t('게임에서는 다 먹은 식탁 접시 한 장에 3분을 잡습니다. 더 긴 시간은 그 밖의 식기를 씻는 시간으로 계산합니다.', 'The game allows 3 min per finished table setting. Extra time covers other dishes.')}</p>
       <p>${t('19~59세 성인이 서서 설거지할 때의 기준인 2.0 MET를 적용합니다. 수돗물은 마신 물로 기록하지 않습니다.', 'Standing dishwashing uses 2.0 MET for adults aged 19–59. Tap water does not count as intake.')}</p>`;
    } else if (kind === 'wash') {
      label = t('손 씻기', 'Wash hands');
      content =
        minutes(1, S.Dynamics.maxDuration('wash')) +
        `<div class="hm-short">${[1, 2, 3, 5].map((n) => btn('min-' + n, n + t('분', ' min'))).join('')}</div>
        <p>${t('19~59세의 세면 활동을 기준으로 2.0 MET를 가정합니다. 준비와 마무리까지 포함한 시간입니다. 마신 물이나 걸음 수는 늘지 않습니다.', 'Assumes 2.0 MET for grooming, ages 19–59, including setup and finishing time. No water intake or steps are added.')}</p>`;
    } else if (kind === 'void') {
      label = t('소변 보기', 'Void');
      content =
        `<p>${t('현재 방광', 'Bladder now')} <strong>${H.value(day, 'bladder').toFixed(1)} mL</strong></p>` +
        field('amount', t('비울 비율', 'Fraction voided'), 100, 1, 100, '%') +
        `<p>${t('현재 시각에 채취하고 1분이 지납니다.', 'Sample at the current clock time, then advance one minute.')}</p>`;
    } else {
      label =
        id === 'sofa'
          ? t('소파에서 쉬기', 'Rest on sofa')
          : id === 'desk'
            ? t('타이핑 시작', 'Start typing')
            : t('시간 보내기', 'Pass time');
      content =
        minutes(id === 'desk' ? 30 : 15, 240) +
        `<div class="hm-short">${[5, 15, 30, 60].map((n) => btn('min-' + n, n + t('분', ' min'))).join('')}</div>
 <p>${t('깨어 있는 휴식으로 계산합니다. 수면 단계와 자세별 변화는 포함하지 않습니다.', 'Awake rest. No sleep stages or posture-specific effects.')}</p>`;
    }
    if (id === 'desk')
      content += `<p>${t('책상에 앉는 순간의 모의 심박수와 혈당을 입력합니다. 몇 초의 손동작으로 작업 시간을 압축해 보여줍니다.', 'The character types the simulated pulse and glucose at the start of the visit. A few seconds of hand motion represent the work period.')}${flat ? '' : t(' 일시 정지한 뒤 확대(Z)로 손을 살펴보세요.', ' Pause and zoom (Z) to see the hands.')}</p>`;
    if (id === 'sofa' && !flat)
      content += action(
        'study',
        t('시간을 멈추고 앉기·일어서기 보기', 'Pause to inspect sitting and rising'),
        'pulse',
        'hm-secondary',
      );
    const finish =
      kind === 'cook'
        ? S.HomeHobView.finish(t)
        : id === 'fridge' && kind === 'meal'
          ? `<div class="hm-serve-actions"><button type="submit" class="hm-secondary">${t('여기서 먹기', 'Eat here')}</button>
        ${btn('serve', t('식탁에서 먹기', 'Eat at table'), icon('meal', 16) + t('식탁에서 먹기', 'Eat at table'), 'hm-go', 'id="hm-serve" disabled')}</div>`
          : `<button type="submit" class="hm-go">${icon(kind === 'dishes' ? 'dishes' : iconAt[id] || 'clock', 17)}${label}</button>`;
    return `${options.length > 1 ? ' <div class="hm-short">' + options.map((k) => btn('mode-' + k, k === 'meal' ? t('식사', 'Meal') : k === 'rest' ? (id === 'desk' ? t('타이핑', 'Type') : t('휴식', 'Rest')) : l.eventName(k), '', '', `aria-pressed="${k === kind}"`)).join('') + '</div>' : ''}
 ${id === 'table' ? action('bite-preview', t('초코파이 한입 확대', 'A bite up close'), 'portrait', 'hm-secondary') : ''}
 ${id === 'table' ? action('meal-time', t('식사 시각과 요당 비교', 'Meal time and urine glucose'), 'meal', 'hm-secondary') : ''}
 ${id === 'table' || id === 'wait' ? action('dinner', t('저녁부터 아침까지', 'Dinner to morning'), 'meal', 'hm-secondary') : ''}
 ${id === 'bed' || id === 'wait' ? action('overnight', t('밤중 화장실과 기상 알람', 'Overnight alarm'), 'sleep', 'hm-secondary') : ''}
 ${id === 'bed' ? action('night-start', t('6시간 수면 실험 (N)', 'Six-hour sleep lab (N)'), 'sleep', 'hm-secondary') : ''}
 ${id === 'wait' ? action('watch', t('몸과 집의 상태로 시간 정하기', 'Wait for a body or room signal'), 'pulse', 'hm-secondary hm-watch') : ''}
 ${id === 'wait' ? action('live', t('스스로 생활 · 게임 목표 설정', 'Autoplay · game targets'), 'flag', 'hm-secondary hm-live') : ''}
 ${id === 'wait' || id === 'hob' ? action('tasks', t('시간 안에 여러 목표 끝내기', 'Plan several goals by a deadline'), 'clock', 'hm-secondary hm-live') : ''}
 ${id === 'table' && kind === 'meal' ? leftovers(day, l, true) : ''}
 <form id="hm-use" data-kind="${kind}">${content}<div id="hm-preview"></div>${manual(t)}${finish}</form>`;
  }
  function places(player, { t }, opening = 0) {
    const full = M.showDeck({ p: player.p, opening });
    const [a, b, c, d] = M.inset(full);
    const cap = (v) => Math.min(93.7, Math.max(6.3, v * 100)).toFixed(2) + '%';
    const pins = [],
      list = [];
    for (const [id, [, [x, , z]]] of Object.entries(M.stations)) {
      const name = place(id, t),
        glyph = icon(iconAt[id], 16);
      const route = M.directions(player.p, id);
      const distance = route ? route.metres.toFixed(1) + ' m' : '—';
      const label = name + ' · ' + distance;
      const disabled = route ? '' : 'disabled';
      const pos = `style="left:${cap((x - a) / (c - a))};top:${cap((z - b) / (d - b))}"`;
      pins.push(btn('pin-' + id, label, glyph, 'hm-pin', `${pos} ${disabled} data-place="${id}" tabindex="-1"`));
      list.push(
        btn(
          'go-' + id,
          label,
          glyph + `<b>${name}</b><small>${distance}</small>`,
          '',
          `${disabled} data-place="${id}" data-line="${route?.line || ''}"`,
        ),
      );
    }
    const [x, z] = player.p;
    const turn = (player.heading * 180) / Math.PI;
    return `<div id="hm-locations">
      <div class="hm-map-frame"><div class="hm-tile">
        <canvas id="hm-locator" data-deck="${full}" width="784" height="600" aria-hidden="true"></canvas>
        <svg viewBox="${a} ${b} ${c - a} ${d - b}" aria-hidden="true">
          <g fill="none" stroke-linejoin="round" stroke-linecap="round">
            <path id="hm-track" stroke="#163c3c" stroke-width=".158"/>
            <path id="hm-trail" stroke="#aaffdf" stroke-width=".072" stroke-dasharray=".104 .183"/>
          </g>
          <g transform="translate(${x} ${z}) rotate(${turn})">
            <circle r=".233" fill="#0d5154" stroke="#fff" stroke-width=".06"/>
            <path d="M0-.575.174-.25Q0-.363-.174-.25Z" fill="#b5ffe2" stroke="#123d42" stroke-width=".05"/>
          </g>
        </svg>
        ${pins.join('')}
      </div></div>
      <div class="hm-map-info">
        <div id="hm-distance">${t('목적지 선택 · 거리', 'Preview distance')}</div>
        ${btn('stroll', t('경로와 시간을 정해 산책하기', 'Choose a route and duration'), t('산책', 'Walk'), 'hm-balcony hm-route-link')}
        ${M.outside(player.p) ? btn('exposure', t('실내와 발코니의 미세먼지 비교', 'Compare indoor and balcony exposure'), t('들숨 비교', 'Compare air'), 'hm-balcony') : btn('go-balcony', full ? t('발코니로 걷기', 'Walk to the balcony') : t('거실 창을 열고 발코니로 나가기', 'Open the living room window and step onto the balcony'), full ? place('balcony', t) : t('열고 발코니로', 'Open · Balcony'), 'hm-balcony')}
      </div>
      <div class="hm-locations">${list.join('')}</div>
    </div>`;
  }
  function stroll(t) {
    const [x, y, right, bottom] = M.inset(true);
    return `<section id="hm-stroll">
      <div class="hm-courses" role="radiogroup" aria-label="${t('산책 경로', 'Walking route')}">
        ${['home', 'deck', 'both', 'custom'].map((area) => `<label><input type="radio" name="hm-course" value="${area}" ${area === 'home' ? 'checked' : ''}><span>${area === 'custom' ? t('직접 지정', 'Custom') : area === 'deck' ? t('발코니', 'Balcony') : area === 'both' ? t('왕복', 'In & out') : t('집 안', 'Indoors')}</span></label>`).join('')}
      </div>
      <div class="hm-tile">
        <canvas id="hm-locator" data-deck="true" width="784" height="600" aria-hidden="true"></canvas>
        <svg viewBox="${x} ${y} ${right - x} ${bottom - y}" aria-hidden="true" id="hm-course-line"></svg>
        <svg viewBox="${x} ${y} ${right - x} ${bottom - y}" aria-hidden="true" id="hm-course-pins"></svg>
        <button id="hm-course-board" type="button" aria-label="${t('지도에서 경유지 추가. 방향키로 이동하고 Enter로 추가하세요.', 'Add a waypoint on the map. Move with the arrow keys and press Enter to add.')}" aria-describedby="hm-course-help" hidden></button>
        <small id="hm-course-key">${t('● 출발　◆ 도착', '● Start　◆ End')}</small>
      </div>
      <div id="hm-course-tools" hidden>
        <div>
          <strong id="hm-course-count"></strong>
          <button type="button" id="hm-pin-undo">${icon('undo', 14)} ${t('하나 지우기', 'Undo')}</button>
          <button type="button" id="hm-pin-clear">${t('처음부터', 'Clear')}</button>
        </div>
        <p id="hm-course-help" role="status"></p>
      </div>
      <div class="hm-legs" aria-live="polite">
        <span>${t('실내', 'Inside')} <b id="hm-course-home"></b></span>
        <span>${t('실외', 'Outside')} <b id="hm-course-deck"></b></span>
      </div>
      <svg id="hm-course-steps" viewBox="0 0 1000 10" preserveAspectRatio="none" aria-hidden="true"></svg>
      <div class="hm-course-time">
        <label for="hm-course-min">${t('산책 시간', 'Walk for')}</label>
        <input type="range" min="1" max="30" value="2" step="1" id="hm-course-min">
        <output id="hm-course-value" for="hm-course-min"></output>
      </div>
      <div id="hm-course-note"></div>
      ${manual(t)}
    </section>`;
  }
  // Keep draft pins with the planner. A preview receives its own copy,
  // and the editable route remains in place on return from the preview.
  function courseEditor(panel, t, change) {
    const get = (id) => panel.querySelector('#hm-' + id);
    const board = get('course-board'),
      pins = get('course-pins'),
      help = get('course-help');
    const points = [];
    const [x0, z0, x1, z1] = M.inset(true);
    let cursor = M.spawn.slice(),
      aim = false,
      invalid = false;
    function floor(p) {
      return M.free(p, M.radius, 100);
    }
    function cue(problem = '') {
      const n = points.length;
      get('course-count').textContent = t('경유지 ', 'Pins ') + n + ' / ' + M.waypointLimit;
      get('pin-undo').disabled = get('pin-clear').disabled = n === 0;
      const hint =
        n < 2
          ? n === 0
            ? t('지도의 빈 바닥을 두 곳 이상 누르세요.', 'Tap two or more clear spots on the floor.')
            : t('두 번째 지점을 누르면 경로가 보입니다.', 'Tap a second point to see the route.')
          : t('표시한 순서대로 반복해서 걷습니다.', 'Walk the points in order, then repeat.');
      help.textContent = problem || hint;
      help.dataset.invalid = String(!!problem);
      pins.innerHTML =
        points
          .map(
            ([x, z], i) =>
              `<g transform="translate(${x} ${z})">
        <circle r=".345" stroke="#102631" stroke-width=".115" fill="${M.outside([x, z]) ? '#ffd082' : '#90ffdf'}"/>
        <text x="0" y=".135" font-size=".41" font-weight="800" text-anchor="middle" fill="#102631">${i + 1}</text>
        </g>`,
          )
          .join('') +
        (aim || invalid
          ? `<g transform="translate(${cursor[0]} ${cursor[1]})" stroke-linecap="round" fill="none">
          <path d="M-.27 0h.54M0 -.27v.54" stroke="#11242f" stroke-width=".18"/>
          <path d="M-.27 0h.54M0 -.27v.54" stroke="${floor(cursor) && !invalid ? '#f7fffd' : '#ff8870'}" stroke-width=".091"/>
        </g>`
          : '');
    }
    function add(q) {
      q = q.map((v) => Math.round(v * 1000) / 1000);
      cursor = q;
      invalid = true;
      if (points.length === M.waypointLimit)
        return cue(
          t(
            '여덟 곳까지 정할 수 있습니다. 먼저 하나를 지우세요.',
            'Eight pins fit. Remove one before adding another.',
          ),
        );
      if (!floor(q))
        return cue(
          t(
            '가구, 벽, 난간을 피해 빈 바닥을 누르세요.',
            'Pick clear floor away from furniture, walls and the railing.',
          ),
        );
      if (points.some((p) => M.dist(q, p) < 0.65))
        return cue(
          t(
            '다른 점과 65 cm 이상 띄워 주세요. 마지막 점은 처음과 자동으로 이어집니다.',
            'Leave 65 cm between pins. The last one connects back to the first.',
          ),
        );
      points.push(q);
      invalid = aim = false;
      change();
    }
    board.addEventListener('click', (e) => {
      if (!e.detail) return add(cursor);
      // SVG and the rendered canvas can be scaled independently on mobile.
      const matrix = pins.getScreenCTM();
      if (!matrix) return;
      const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      add([q.x, q.y]);
    });
    board.addEventListener('keydown', (e) => {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (!Object.hasOwn(delta, e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const d = delta[e.key],
        step = e.shiftKey ? 0.05 : 0.25;
      cursor = [
        Math.max(x0, Math.min(x1, cursor[0] + d[0] * step)),
        Math.max(z0, Math.min(z1, cursor[1] + d[1] * step)),
      ];
      aim = true;
      invalid = false;
      cue();
      help.textContent =
        (floor(cursor)
          ? placeName(cursor, t) + t(' · Enter로 추가', ' · Enter to add')
          : t('막힌 위치', 'Blocked')) +
        ' · ' +
        cursor.map((v) => v.toFixed(2)).join(', ') +
        ' m';
    });
    for (const clear of [true, false])
      get(clear ? 'pin-clear' : 'pin-undo').addEventListener('click', () => {
        points.splice(clear ? 0 : -1);
        invalid = aim = false;
        change();
      });
    return (active) => {
      get('course-key').hidden = active;
      board.hidden = pins.hidden = get('course-tools').hidden = !active;
      if (!active) return null;
      cue();
      return points.map((p) => p.slice());
    };
  }
  function courseLine(start, walk, approach) {
    const format = (p) => p.map((v) => v.toFixed(3)).join(' ');
    // A longer walk retraces portions of the same floor. Draw each
    // stretch once for an even line and keep the *order* on the strip.
    const edges = new Map();
    let p = start;
    for (const line of walk.paths) {
      for (const q of line) {
        const ends = [format(p), format(q)].sort().join('L');
        edges.set(ends, 'M' + ends);
        p = q;
      }
    }
    const [x, y] = walk.position;
    const t = M.balcony.threshold;
    return `<defs><linearGradient id="hm-course-dye" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${t - 0.01}" y2="${t + 0.01}">
      <stop stop-color="#ffd080"/><stop offset="1" stop-color="#83ffdc"/>
      </linearGradient></defs>
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        ${approach.length ? `<path d="M${approach.map(format).join('L')}" stroke="#fff" stroke-width=".11" stroke-dasharray=".05 .18"/>` : ''}
        <path d="${[...edges.values()].join('')}" stroke="#112735" stroke-width=".19"/>
        <path d="${[...edges.values()].join('')}" stroke="url(#hm-course-dye)" stroke-width=".095"/>
      </g>
      <circle cx="${start[0]}" cy="${start[1]}" r=".21" stroke="#92ffe2" stroke-width=".1" fill="#064846"/>
      <path d="M${x} ${y - 0.29}l.29 .29-.29 .29-.29-.29z" stroke="#112735" stroke-width=".065" fill="#fff"/>
    `;
  }
  function courseSteps(walk, length) {
    let offset = 0,
      outside = 0,
      line = '';
    for (const [i, leg] of walk.legs.entries()) {
      const steps = walk.outdoor?.[i] || [];
      for (let j = 0; j < steps.length; j += 2) {
        const distance = steps[j + 1] - steps[j];
        line += `M${((1000 * (offset + steps[j])) / length).toFixed(4)} 5h${((1000 * distance) / length).toFixed(4)}`;
        outside += distance;
      }
      offset += leg;
    }
    return { outside, strip: line ? `<path d="${line}" stroke="#ffcd89" stroke-width="10"/>` : '' };
  }
  function steps(list, d, l) {
    const { t } = l;
    return `<ol class="hm-log">${list
      .map(({ id, input, at, end, visit, replay, pickup, outdoorWalk }) => {
        if (input?.kind === 'walk' && input.area)
          return `<li><time>${l.at(d.start, at)}</time><div><b>${walkName(input.area, t)} · ${input.duration}${t('분', ' min')}</b><small>${input.duration * H.strideMinute} m · ${H.speed * 3.6} km/h</small></div></li>`;
        if (visit)
          return `<li><time>${l.at(d.start, at)}</time><div><b>${place(id, t)}</b><small>${t('도착해서 직접 선택', 'Choose on arrival')}</small></div></li>`;
        if (input?.kind === 'window')
          return `<li><time>${l.at(d.start, at)}</time><div><b>${actionName(input, l)}</b><small>${t('창가까지 걸어가서 조절', 'Walk to the window and slide it')}</small></div></li>`;
        const kind = input?.kind || 'rest';
        return `<li><time>${l.at(d.start, at)}</time><div><b>${pickup ? place(pickup, t) + ' → ' : ''}${M.station(id) ? place(id, t) : kind === 'walk' ? (outdoorWalk ? t('걸어서 이동', 'Walk') + ' · ' + t('실외 ', 'Outside ') + H.outdoorMetres(outdoorWalk).toFixed(1) + ' m' : t('실내 이동', 'Indoor walk')) : t('시간 보내기', 'Wait')} · ${end - at}${t('분', ' min')}</b><small>${input?.resumeAt === undefined ? '' : l.at(d.start, input.resumeAt) + ' · '}${id === 'desk' && kind === 'rest' ? t('타이핑 · 몸은 휴식으로 계산', 'Typing · modelled as rest') : actionName(input, l)}</small>${replay == null ? '' : action('replay-' + replay, t('다시 보기', 'Replay'), 'play', 'hm-repeat')}</div></li>`;
      })
      .join('')}</ol>`;
  }
  function sample(row, t) {
    if (!row || row.mgDl == null) return t('배출할 소변이 없습니다.', 'Empty bladder.');
    return `${row.ml.toFixed(1)} mL · ${t('포도당', 'glucose')} ${Number(row.mg.toPrecision(3))} mg<br>${row.mgDl.toFixed(2)} mg/dL · ${row.weightVolumePct.toFixed(5)}% w/v`;
  }
  function trail(d, l) {
    const { t } = l;
    const rows = d.log.filter((x) => x.id === 'walk');
    const last = rows.findLast((x) => x.outdoorWalk);
    if (!d.pendingOutdoor && !last) return '';
    const pendingOutside = H.outdoorMetres(d.pendingOutdoor);
    let metres = pendingOutside,
      air = 0,
      dust = 0,
      roomAir = 0,
      roomDust = 0;
    for (const row of rows) {
      const w = S.HomeParticles.walking(d, row);
      metres += H.outdoorMetres(row.outdoorWalk);
      air += w.deckAir;
      dust += w.deckMass;
      roomAir += w.roomAir;
      roomDust += w.roomMass;
    }
    const pct = (x) => ((100 * x) / H.strideMinute).toFixed(6) + '%';
    function strip(name, length, bands) {
      const mark = [];
      if (bands)
        for (let i = 0; i < bands.length; i += 2) {
          mark.push(`<i style="left:${pct(bands[i])};width:${pct(bands[i + 1] - bands[i])}"></i>`);
        }
      return `<div>${name} <b>${t('실외', 'Outside')} ${H.outdoorMetres(bands).toFixed(2)} m</b></div>
       <span aria-hidden="true" style="--walk:${pct(length)}">${mark.join('')}</span>`;
    }
    const line = (side, litres, mass, room = false) =>
      `<div class="${room ? 'hm-trail-room' : ''}">${side} <b>${litres.toFixed(2)} L   ·   ${mass.toFixed(4)} µg</b></div>`;
    return `<section class="hm-trail" data-outdoor="${metres.toFixed(4)}">
       <div><strong>${t('걸어서 이동한 구간', 'Walking route')}</strong><b>${t('실외 총', 'Total outside')} ${metres.toFixed(2)} m</b></div>
       ${last ? strip(l.at(d.start, last.at) + ' – ' + l.at(d.start, last.end), H.strideMinute, last.outdoorWalk) : ''}
       ${d.pending ? strip(t('누적 중', 'In progress') + ' · ' + d.pending.toFixed(1) + ' m', d.pending, d.pendingOutdoor) : ''}
       <small>${t('75 m마다 보행 1분을 계산합니다. 누적 중인 구간은 다음 1분에 반영됩니다.', 'Each 75 m adds a minute. Distance in progress counts toward the next minute.')}</small>
       ${
         last
           ? `<strong>${t('보행 중 들숨과 PM₂.₅', 'Breathed air and PM₂.₅')} · ${rows.length}${t('분 누적', ' min total')}</strong>
       ${line(t('실내', 'Indoors'), roomAir, roomDust, true)}
       ${line(t('실외', 'Outside'), air, dust)}`
           : ''
       }
     </section>`;
  }
  function journal(d, l, outside = false) {
    const { t } = l;
    const a = d.log.at(-1)?.at ?? 0;
    const readings = [
      'hr',
      'glucose',
      'gut',
      'bladder',
      'voided',
      'insulin',
      'sweat',
      'energy',
      'breaths',
      'water',
      'caffeine',
      'pressure',
      'steps',
    ];
    return `<div class="hm-stat">${t('이동 거리', 'Distance')} <b>${d.metres.toFixed(1)} m</b> · ${t('다음 보행 1분까지', 'Until next walking minute')} ${(H.strideMinute - d.pending).toFixed(1)} m</div>
 ${trail(d, l)}
 ${leftovers(d, l)}
 ${sinkSummary(d, t)}
 <h4>${l.at(d.start, a)} → ${l.at(d.start, d.at)}</h4>
 <div class="hm-values">${readings
   .map((k) => {
     const { after, delta } = V.pairedValues(k, H.value(d, k, a), H.value(d, k));
     return `<div><span>${l.name(k)}</span><b>${after} <small>${V.unit(k)}</small></b><em>${delta}</em></div>`;
   })
   .join('')}</div>
 ${d.events.some((e) => e.kind === 'asleep') ? '<p>' + (d.person.sleepPulse ? t('수면 압력과 맥박 실험이 반영됩니다. 다른 과정은 휴식으로 계산합니다.', 'Sleep pressure and the pulse experiment are active. Other processes assume rest.') : t('잠자는 동안 수면 압력만 수면을 반영합니다. 다른 수치는 깨어 있는 휴식을 가정했습니다.', 'Scheduled sleep changes sleep pressure only. All other signals assume awake rest.')) + '</p>' + action('night-start', t('최근 잠자리에서 수면 실험', 'Sleep lab from last bedtime'), 'sleep', 'hm-secondary') : action('night-start', t('6시간 수면 실험 (N)', 'Six-hour sleep lab (N)'), 'sleep', 'hm-secondary')}
 ${d.run.samples
   .slice()
   .reverse()
   .map(
     (s) =>
       `<div class="hm-spot"><strong>${t('모의 소변', 'Simulated void')} · ${l.at(d.start, s.at)}</strong><br>${sample(s, t)}${S.HomeUroView?.trigger(t, s.at) ?? ''}</div>`,
   )
   .join('')}
 <p>${t('가상 인체의 추정치입니다. 과량 섭취는 자료 범위를 벗어나며 소변 농도는 실제 검사에 쓸 수 없습니다.', 'Simulated estimates. Large portions extrapolate beyond available evidence. Urine results are unsuitable for clinical use.')}</p>
 ${d.run.samples.length ? `<details class="hm-urine-evidence"><summary>${t('요당 수치를 어디까지 믿을 수 있나?', 'How reliable are the urine estimates?')}</summary>${V.urineEvidence(t)}</details>` : ''}
 ${d.log.some((x) => x.action?.kind === 'ergometer' || H.exposed(x)) ? '<p>' + t('발한 계산', 'Sweat model') + ' · ' + (d.person.thermalSweat ? t('열수지', 'Heat balance') : t('활동과 온도', 'Activity and temperature')) + '</p>' : ''}
 <div class="hm-stat">${t('실내 CO₂', 'Room CO₂')} <b>${S.HomeAirView.ppm(S.HomeAir.read(d).ppm)}</b> · ${t('거실 창', 'Window')} ${S.HomeAirView.pct(d.opening, t)}</div>
 ${S.HomeParticleView.stats(d, t, outside)}
 ${S.HomeHobView?.status(d, t) ?? ''}
 <h4>${t('집에서 한 일', 'Home history')} · ${d.log.length}</h4>
 ${steps(
   d.log
     .slice()
     .reverse()
     .map((x, i) => ({
       ...x,
       input: x.resumeAt === undefined ? x.action : { ...x.action, resumeAt: x.resumeAt },
       replay: x.place ? d.log.length - i - 1 : null,
     })),
   d,
   l,
 )}
 ${action('save', t('활동과 수치 CSV', 'Activity and metrics CSV'), 'folder', 'hm-go')}<hr>${files(t)}`;
  }
  function files(t) {
    const choose = t('집 파일 열기', 'Open saved day');
    return `<h4>${t('집에서 이어 하기', 'Continue at home')}</h4>
    <div class="hm-files">
    ${action('checkpoint', t('집 저장', 'Save day'), 'folder', 'hm-secondary')}
    ${action('load', choose, 'import', 'hm-secondary')}
    <input hidden type="file" accept=".json,application/json" id="hm-file" aria-label="${choose}"></div>
    <p>${t('가상 신체 기준과 행동이 포함된 파일입니다. 비공개로 보관하세요. 브라우저에서만 읽습니다.', 'The file includes the simulated profile and actions. Keep it private. Processed locally in your browser.')}</p>`;
  }
  function preview(state, l, changed) {
    const { t } = l,
      { day: d, player, lights } = state;
    const rows = [
      [t('현재 시각', 'Time'), l.at(d.start, d.at)],
      [t('위치', 'Room'), placeName(player.p, t)],
      ...(state.relocated
        ? [
            [
              t('위치 조정', 'Adjusted position'),
              t('청정기 자리에서 바로 앞으로 이동', 'Moved clear of the new purifier'),
            ],
          ]
        : []),
      [t('실내 온도', 'Temperature'), d.temperature + ' °C'],
      [t('습도와 바람', 'Humidity and air'), climateText(d)],
      [
        t('거실 창', 'Window'),
        S.HomeAirView.pct(d.opening, t) + ' · ' + S.HomeAirView.ppm(S.HomeAir.read(d).ppm),
      ],
      ...(H.hasParticles(d)
        ? [
            [t('실외 PM₂.₅', 'Outdoor PM₂.₅'), S.HomeParticleView.source(d, t)],
            [t('청정 공기', 'Clean air'), S.HomeParticleView.air(d.cadr)],
          ]
        : []),
      [
        t('발한 계산', 'Sweat model'),
        d.person.thermalSweat ? t('열수지', 'Heat balance') : t('기본', 'Standard'),
      ],
      [t('조명', 'Lights'), { auto: t('자동', 'Auto'), on: t('켜짐', 'On'), off: t('꺼짐', 'Off') }[lights]],
      [t('창밖 날씨', 'Weather outside'), weatherName(state.sky || 'clear', t)],
      ...(state.sun && !S.HomeSun.same(state.sun, S.HomeSun.standard)
        ? [
            [
              t('첫날과 창 방향', 'Date and view'),
              state.sun.date + ' · ' + S.HomeSunView.compass(state.sun.facing, t),
            ],
          ]
        : []),
      [t('거리', 'Distance'), d.metres.toFixed(1) + ' m'],
      [t('완료한 행동', 'Completed'), String(d.log.length)],
      [l.name('hr'), H.value(d, 'hr').toFixed(0) + ' bpm'],
      [l.name('glucose'), H.value(d, 'glucose').toFixed(1) + ' mg/dL'],
      [l.name('pressure'), H.value(d, 'pressure').toFixed(1) + ' %'],
    ];
    return `<dl class="hm-load">${rows.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('')}</dl>
    ${changed ? '<p class="hm-spot">' + t('파일의 가상 신체 기준이 현재 전신과 다릅니다. 전신에 적용하기 전에는 집 안의 기준만 바뀝니다.', 'This simulated profile differs from the body view. It stays in the home until you apply it.') + '</p>' : ''}
    <p>${t('저장한 위치에서 이어집니다. 바로 전 상태로 되돌릴 수 있습니다.', 'Resume here and keep the previous day in Undo.')}</p>
    ${action('resume', t('이어서 하기', 'Resume day'), 'play', 'hm-go')}
    ${btn('back', t('취소', 'Cancel'), '', 'hm-secondary')}`;
  }
  // The room preset and the active bout share the solver's thermal balance.
  // Use one watt scale for both bars and describe the preceding/next minute.
  function balance(heat, t, heading = '', thermal = false) {
    const { required, capacity } = heat;
    const scale = Math.max(100, Math.ceil(Math.max(required, capacity) / 100) * 100);
    const over = required > capacity;
    const clipped = thermal && S.Dynamics.sweatTarget(heat) >= S.Dynamics.sweatLimit(heat.area);
    const reading = (k, label, w) => `<div data-heat="${k}"><span>${label}</span><b>${w.toFixed(1)} W</b>
      <i><i style="width:${((100 * w) / scale).toFixed(3)}%"></i></i></div>`;
    const delta = Math.abs(required - capacity);
    const limit = clipped ? ' · ' + t('발한 상한 적용', 'Sweat cap applied') : '';
    return `<section class="hm-balance" data-over="${over}">
    ${heading ? '<strong>' + heading + '</strong>' : ''}
    ${reading('required', t('필요한 증발 냉각', 'Cooling needed'), required)}
    ${reading('capacity', t('최대 증발 냉각', 'Evaporation limit'), capacity)}
    <small>${over ? t('증발 한계 초과', 'Above limit') : t('증발 여유', 'Capacity left')} · ${delta > 0 && delta < 1 ? '&lt;1' : Math.round(delta)} W${limit}</small>
    </section>`;
  }
  function climateText(d) {
    return d.humidity + '% · ' + d.air + ' m/s';
  }
  function environment(d, t) {
    const inputs = `<details id="hm-air-panel">
      <summary>${t('습도와 바람', 'Humidity and air')}<b id="hm-air-label">${climateText(d)}</b></summary>
      ${field('humidity', t('상대습도', 'Humidity'), d.humidity, 0, 100, '%', 1)}
      ${field('air', t('풍속', 'Air speed'), d.air, 0.1, 4, 'm/s', 0.1)}
      ${select(
        'work',
        t('미리 보기', 'Preview'),
        [
          ['0', t('휴식', 'Rest')],
          ...[50, 100, 150, 200].map((w) => [String(w), t('자전거 ', 'Bike ') + w + ' W']),
        ],
        '100',
      )}
      <div id="hm-heat-preview" aria-live="polite"></div>
      <p>${t('미리 보기는 시간을 진행하지 않습니다. 이 값으로 체온이나 안전한 운동 시간을 판단할 수 없습니다.', 'Preview leaves the clock alone. These estimates cannot determine body temperature or safe exercise time.')}</p>
      <label class="hm-manual"><input type="checkbox" id="hm-thermal" ${d.person.thermalSweat ? 'checked' : ''}/>${t('하루 전체의 발한량을 열수지로 계산', 'Use heat balance for the whole day’s sweat')}</label>
      <p>${t('켜면 지난 기록도 당시 환경으로 다시 계산합니다. 끄면 발한량에 활동과 온도만 반영합니다.', 'Switching models recalculates past readings under their original conditions. With this off, activity and temperature alone drive sweating.')}</p>
    </details>`;
    return inputs;
  }
  // Only packaged names and validated values reach this preview.
  function roomPreview(setup, current, l) {
    const { t } = l,
      { day: d, minutes, rebased, lights, sky } = setup;
    const stamp = l.at(d.start, d.at);
    const nextDay = d.start + d.at >= 1440 && current.day.start + current.day.at < 1440;
    const lamp = { auto: t('자동', 'Auto'), on: t('켜짐', 'On'), off: t('꺼짐', 'Off') };
    const fields = [
      [t('시각', 'Clock'), l.at(current.day.start, current.day.at), stamp],
      [t('실내 온도', 'Temperature'), current.day.temperature + '°C', d.temperature + '°C'],
      [t('습도', 'Humidity'), current.day.humidity + '%', d.humidity + '%'],
      [t('풍속', 'Air speed'), current.day.air + ' m/s', d.air + ' m/s'],
      [t('거실 창', 'Window'), S.HomeAirView.pct(current.day.opening, t), S.HomeAirView.pct(d.opening, t)],
      ...(d.maxAch === current.day.maxAch
        ? []
        : [[t('최대 환기', 'Max exchange'), current.day.maxAch + ' /h', d.maxAch + ' /h']]),
      ...(d.entry.pm || current.day.entry.pm
        ? [
            [
              t('입장 시 실내 PM₂.₅', 'Initial indoor PM₂.₅'),
              ...[current.day, d].map((x) => S.HomeParticles.prior(x).indoor.toFixed(2) + ' µg/m³'),
            ],
          ]
        : []),
      ...(d.ambient !== current.day.ambient
        ? [
            [
              t('실외 PM₂.₅', 'Outdoor PM₂.₅'),
              S.HomeParticleView.source(current.day, t),
              S.HomeParticleView.source(d, t),
            ],
          ]
        : []),
      ...(d.cadr !== current.day.cadr
        ? [
            [
              t('청정 공기', 'Clean air'),
              S.HomeParticleView.air(current.day.cadr),
              S.HomeParticleView.air(d.cadr),
            ],
          ]
        : []),
      [t('창밖', 'Outside'), weatherName(current.sky, t), weatherName(sky, t)],
      [t('조명', 'Lights'), lamp[current.lights], lamp[lights]],
    ];
    const info = rebased
      ? t(
          '아직 일정이 없어 이 시각부터 시작합니다. 시간은 흐르지 않습니다.',
          'This empty day will start at the new time. No time elapses.',
        )
      : minutes
        ? t(
            `현재 위치에서 ${minutes}분간 깨어 쉬고 나서 새 설정을 적용합니다.${nextDay ? ' 다음 날로 넘어갑니다.' : ''}`,
            `Rest awake for ${minutes} min at your current location before applying the new settings.${nextDay ? ' This crosses midnight.' : ''}`,
          )
        : t('기존 기록은 유지하고 이후 시간에 적용합니다.', 'Only the time ahead uses these settings.');
    return `<section id="hm-room-preview"><div class="hm-setting-grid">
       <small>${t('집 설정', 'Room')}</small><small>${t('현재', 'Now')}</small><small>${t('적용 후', 'Proposed')}</small>
       ${fields.map(([name, old, val]) => `<span>${name}</span><span>${old}</span><b data-diff="${val !== old}">${val}</b>`).join('')}
       </div><p>${info}</p></section>`;
  }
  function weatherName(key, t) {
    return {
      clear: t('맑음', 'Clear'),
      cloudy: t('흐림', 'Cloudy'),
      rain: t('비', 'Rain'),
      snow: t('눈', 'Snow'),
    }[key];
  }
  function weatherIcon(k) {
    const cloud = 'M8 16H6a4.5 4.5 0 0 1-.25-8.99A6.5 6.5 0 0 1 18.2 8.1 4 4 0 0 1 18 16h-2';
    const outline = {
      clear:
        '<circle cx="12" cy="12" r="4.8"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2.4 2.4m11.2 11.2L20 20m0-16-2.4 2.4M6.4 17.6 4 20"/>',
      cloudy: '<path d="' + cloud + 'H8M6 20h12"/>',
      rain: '<path d="' + cloud + 'H8m-1 3-1 2m6-2-1.4 3m6.4-3-1 2"/>',
      snow: '<path d="M12 1v22M8 3l4 3 4-3M8 21l4-3 4 3M2.5 6.5l19 11M3 11l3.8-2-.3-4M17.5 19l-.3-4 3.8-2M2.5 17.5l19-11M3 13l3.8 2-.3 4M17.5 5l-.3 4 3.8 2"/>',
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" fill="none">${outline[k]}</svg>`;
  }
  const nextSky = (sky) => M.skies[(M.skies.indexOf(sky) + 1) % M.skies.length];
  function weatherPanel(active, t) {
    const options = M.skies
      .map(
        (k) => `<label>
      <input type="radio" name="hm-sky" value="${k}" ${k === active ? 'checked' : ''}>
      <span>${weatherIcon(k)}${weatherName(k, t)}</span>
      </label>`,
      )
      .join('');
    return `<fieldset id="hm-sky"><legend>${t('창밖 날씨', 'Weather outside')}</legend><div>${options}</div></fieldset>`;
  }
  function loudness(t, level) {
    return level ? level + '%' : t('무음', 'Off');
  }
  function setup(
    d,
    st,
    lights,
    rate = 0,
    sky = 'clear',
    sound = null,
    sun = S.HomeSun.standard,
    idleMode = null,
  ) {
    const previous = d.entry.events.find((e) => e.kind === 'sleep');
    const { l } = st,
      { t } = l;
    return `<form id="hm-settings">
 ${select(
   'rate',
   t('대기 중 시계', 'Time at rest'),
   S.HomeClock.speeds.map((n) => [
     String(n),
     n === 0
       ? t('정지', 'Off')
       : n === 1
         ? t('실시간', 'Real time')
         : n + '× · ' + 60 / n + t('초에 1분', ' s per min'),
   ]),
   String(rate),
 )}
 <label class="hm-manual"><input id="hm-fixed-insulin-clock" type="checkbox" ${d.person.fixedInsulinClock ? 'checked' : ''}/>${t('인슐린 작용의 시각 배율 1×로 고정 · 하루 전체', 'Fix the time multiplier for insulin action at 1× all day')}</label>
 <label class="hm-manual"><input id="hm-sleep-pulse" type="checkbox" ${d.person.sleepPulse ? 'checked' : ''}/>${t('수면 맥박 실험 · 하루 전체', 'Sleep pulse experiment · full day')}</label>
 <p class="hm-bp-source">${S.HomeBedView.notes(t)} ${S.HomeBedView.credit(t)}</p>
 ${action('bite-preview', t('초코파이 한입 확대', 'A bite up close'), 'portrait', 'hm-secondary')}
 ${action('meal-time', t('식사 시각과 요당 비교', 'Meal time and urine glucose'), 'meal', 'hm-secondary')}
 ${action('dinner', t('저녁부터 아침까지', 'Dinner to morning'), 'meal', 'hm-secondary')}
 ${action('overnight', t('밤중 화장실과 기상 알람', 'Overnight alarm'), 'sleep', 'hm-secondary')}
 ${action('bed-preview', t('수면 맥박과 침대 동작 미리 보기', 'Preview pulse and bed motion'), 'pulse', 'hm-secondary')}
 <p>${t('N을 누르거나 “수면 실험 2시간 35분 뒤 5분 깨우기”를 입력하세요. 128쌍을 다시 뽑아도 생활 기록은 그대로입니다.', 'Press N or enter “sleep lab wake after 155 min for 5 min”. Draw 128 pairs without changing the day.')} ${V.research(t, 'night')}</p>
 <p>${t('H 또는 시계 단추로 합성 맥파를 보세요. “손목시계 분당 114회 흔들림 120%”로도 열 수 있습니다.', 'Use H or the watch button to inspect a simulated wrist pulse. Try “wristwatch 114 rpm motion 120%”.')}</p>
  <p>${t('Y 또는 “창문 결로”로 네 방의 습도와 유리에 남은 물을 확인하세요. “실내 22도, 습도 70%, 실내 자전거 100W 12분 타고 소파에서 20분 쉬기, 창문 결로”처럼 일정도 비교할 수 있어요.', 'Press Y or enter “window condensation” to inspect four rooms. Try “bike at 100W for 12 minutes and rest on the sofa for 20 minutes, window condensation”.')}</p>
  <p>${t('J 또는 얼굴의 이마 땀 단추로 추가 발한과 증발을 보세요. “이마 땀 비교 100W 12분 20분 3m/s”는 12분 운동 뒤 20분 동안 풍속에 따른 차이를 보여 줍니다.', 'Press J or select Sweat in Face view. Try “compare forehead sweat 100W 12 min 20 min 3m/s” to vary airflow during 20 minutes of rest after a 12-minute ride.')}</p>
  <p>${t('G 또는 셔츠 단추로 면과 폴리에스터의 수분량을 비교하세요. “옷이 얼마나 젖었어?”나 “면 셔츠 수분 지도”라고 입력해도 됩니다.', 'Press G or use the shirt button to compare cotton and polyester. Try “how wet is my shirt?” or “cotton shirt moisture map”.')}</p>
 <p>${t('걸으면 이동 거리로 계산합니다. 메뉴와 입력창을 쓰거나 다른 창을 볼 때는 멈춥니다.', 'Steps count by distance. Menus, typing and switching windows pause this clock.')}</p>
 ${
   !idleMode
     ? ''
     : select(
         'idle-mode',
         t('시계 정지 중 움직임', 'Motion with clock off'),
         [
           ['auto', t('자동 · 그래픽 가속 시', 'Auto · with graphics acceleration')],
           ['on', t('호흡·시선·바람 재생', 'Animate breath, gaze and breeze')],
           ['off', t('정지', 'Still')],
         ],
         idleMode,
       ) +
       `<p>${t('3인칭, 얼굴, 발밑 보기에서 인물이 움직입니다. 창을 열면 눈높이 시점에서도 커튼과 잎이 흔들립니다. 동작 줄이기를 켜면 멈춥니다.', 'The figure moves in third person, face view and when looking down. With the window open, curtains and leaves also move in first person. Reduced motion keeps them still.')}</p>`
 }
 ${field('temp', t('실내 온도', 'Room temperature'), d.temperature, 20, 36, '°C', 0.5)}
 ${select(
   'lights',
   t('실내 조명', 'Lights'),
   [
     ['auto', t('시간에 맞게', 'Automatic')],
     ['on', t('켜기', 'On')],
     ['off', t('끄기', 'Off')],
   ],
   lights,
 )}
 ${weatherPanel(sky, t)}
 ${S.HomeAirView.markup(d, t)}
 ${S.HomeSunView.markup(t, d, sun)}
 ${
   sound?.available
     ? `<div class="hm-volume"><label for="hm-volume">${t('생활 소리', 'Room sound')}</label>
 <input type="range" id="hm-volume" min="0" max="100" step="5" value="${sound.level}" aria-valuetext="${loudness(t, sound.level)}">
 <output id="hm-volume-label" for="hm-volume">${loudness(t, sound.level)}</output></div>`
     : ''
 }
 ${environment(d, t)}
 <p>${t('실내 온도·습도·바람은 이후 시간에 적용됩니다. 창밖 날씨와 조명은 몸에 영향을 주지 않습니다.', 'Indoor conditions apply to future minutes. Weather and lights have no effect on the body.')}</p>
 <button type="submit" class="hm-go">${t('설정 적용', 'Apply')}</button></form>
 <hr>${files(t)}<hr><h4>${t('집 안 기록을 초기화하고 시작', 'Replace home history')}</h4>
 <form id="hm-new">
 <label>${t('시작 시각', 'Start time')}<input type="time" required id="hm-start" value="${V.clock(d.start)}"></label>
 <label>${t('마지막으로 깬 시각', 'Last wake time')}<input type="time" id="hm-wake" value="${previous?.awake ? V.clock(d.start - previous.awake) : ''}"></label>
 ${field('prior', t('전날 수면', 'Prior sleep'), previous?.amount ?? 8, 0, 12, t('시간', 'h'), 0.1)}
 <p>${t('깬 시각을 비우면 시작할 때 일어납니다. 시작보다 늦은 시각은 전날로 봅니다. 깨어 있던 시간은 수면 압력에 반영됩니다.', 'Leave wake time blank to wake at the start. A later time means the previous day. Time awake sets initial sleep pressure.')}</p>
 <button type="submit" class="hm-secondary">${t('빈 일정으로 시작', 'Start a fresh day')}</button></form>
 ${action('continue', l.at(st.start, st.minute) + ' · ' + t('현재 몸에서 이어가기', 'From body cursor'), 'fork', 'hm-secondary')}
 <p>${t('전신 화면의 과거와 이미 시작한 섭취를 유지합니다. 진행 중인 수면, 운동과 환경 노출은 입장할 때 끝납니다.', 'Keep the body’s past and intake underway. Ongoing sleep, exercise and exposures end on entry. Future plans stay outside.')}</p>
 ${action('help', t('조작 방법', 'Controls'), 'info', 'hm-secondary')}`;
  }
  function help({ t }, fallback) {
    return `<p>${t('물건을 눌러 다가가거나 바닥을 눌러 이동하세요. 목적지에서 먹고 마시거나 운동하고 쉴 수 있습니다.', 'Tap an object to approach it or tap a floor spot to walk. Eat, drink, exercise or rest when you arrive.')}</p>
 ${!fallback ? `<p>${t('C나 사람 아이콘으로 눈높이와 3인칭을 전환합니다. 드래그해 둘러보고, 두 손가락이나 휠로 확대합니다. 눈높이에서 발밑이나 L을 누르면 내 발과 손이 보입니다. 정면이나 L로 돌아갑니다. F와 R로 시선 높이를 조절합니다. V로 집 전체를 봅니다. 벽에 붙으면 카메라가 잠시 가까워집니다.', 'Press C or tap the person to switch between first person and following your character. Drag to look, pinch or scroll to zoom. In first person, tap Feet or press L to see your own steps. Tap Ahead or press L to look up again. F and R tilt your gaze. V toggles the overview. The camera pulls in near walls.')}</p>` : `<p>${t('이 기기에서는 평면도로 이동합니다. 신체 계산과 행동은 같습니다.', 'Using the floor plan on this device. Actions and physiology are identical.')}</p>`}
 <p>${t('멈춘 상태에서 인물의 몸통을 누르거나 Q를 누르면 1분간의 서 있는 자세를 볼 수 있습니다. 그래프를 누르면 머리의 0.25초 이동과 예측을 확대합니다.', 'At rest, tap the character’s torso or press Q for one minute of simulated standing. Tap the chart to inspect head motion and forecasts over a quarter of a second.')}</p>
 ${!fallback ? '<p>' + t('X나 몸속 창의 겹쳐 보기로 인물에 장기를 표시합니다. 끌어서 회전하고 휠 또는 두 손가락으로 확대합니다. 단면 깊이를 올리면 보는 방향의 앞쪽부터 걷어냅니다. 행동을 멈춘 뒤 심폐에서 한 호흡을 누르세요. 그래프로 폐와 심장 움직임을 되짚고 1×로 속도를 바꿉니다. 자세와 모양은 설명용입니다.', 'Press X or choose Overlay in Organs. Drag to orbit and pinch or scroll to zoom. Increase Slice depth to peel away the nearest surfaces. While paused, select Chest and One breath. Scrub the curves or tap 1× to slow down. Alignment and shape are illustrative.') + '</p>' : ''}
 <p>${t('서 있을 때 인물의 몸통을 누르거나 Q를 누르면 미세한 움직임을 볼 수 있습니다. 머리, 어깨, 골반의 가상 궤적과 머리 위치 예측을 0.05초씩 살펴보세요. 하루 기록은 멈춰 있습니다.', 'Press Q while stationary or tap the torso in 3D. Step through simulated head, shoulder and hip motion in 0.05 s increments, with head position forecasts. The day stays paused.')}</p>
 ${!fallback ? '<p>' + t('B를 누르면 움직이는 얼굴을 따라갑니다. 컵과 음식에 시선이 가는 모습을 돌려 보세요. B나 Esc로 돌아갑니다.', 'Press B to follow the face. Orbit to see the eyes track a cup or food. Press B or Esc to return.') + '</p>' + action('portrait', t('얼굴 따라가기', 'Follow face'), 'portrait', 'hm-secondary') : ''}
 ${!fallback ? '<p>' + t('행동 중 Z나 돋보기를 누르면 잠시 멈추고 가까이 봅니다. 드래그나 방향키로 돌리고 휠, 두 손가락 또는 +와 −로 확대율을 바꿉니다. Z를 다시 누르면 원래 시점으로 돌아갑니다.', 'During an action, press Z or tap the magnifier to pause for a close-up. Drag or use the arrow keys to orbit. Scroll, pinch or press + and − to zoom. Press Z again to return.') + '</p>' : ''}
 ${!fallback ? '<p>' + t('가구에 마우스를 올리면 이동 거리와 경로를 확인합니다. 식탁 옆 벽의 냉방기나 작은 조절기를 누르면 온도, 습도, 바람을 바꿀 수 있습니다.', 'Hover over furniture to check walking distance and route. Tap the wall unit or the controller beside the dining table to adjust temperature, humidity and air speed.') + '</p>' : ''}
 <p>${t('“초미세먼지”로 실외 농도와 필터를 바꿉니다. “서울 초미세먼지 2021-12-07, 창문 열고 실내 자전거 100W 30분 타기”로 두 변화를 함께 볼 수 있습니다.', 'Enter “PM2.5” for outdoor levels and filtration. Try “Seoul PM2.5 2021-12-07, open the window and bike at 100W for 30 minutes”.')}</p>
 <p>${t('목적지에서 거실 창을 골라 환기 전후의 실내 CO₂를 비교하세요. “20분 환기해 줘”라고 써도 됩니다.', 'Choose Window under Places to compare indoor CO₂. You can also type “ventilate for 20 minutes”.')}${fallback ? '' : t(' 눈높이에서 창 가까이 다가가 황동 손잡이를 좌우로 밀어 보세요. 놓기 전에 Esc를 누르면 취소합니다.', ' In first person, approach the glass and drag the brass handle sideways. Press Esc before releasing to cancel.')}</p>
 <p>${t('O나 몸속 아이콘으로 장기를 열고, 위·장과 순환, 요로를 번갈아 보세요. 드래그해 돌리거나 장기를 눌러 이름을 확인합니다.', 'Press O or tap Organs to explore digestion, circulation and the urinary tract. Drag to turn and tap a structure for its name.')}</p>
 <p>${t('WASD 이동 · 방향키 전진과 회전 · E 사용 · Esc 중단. 휴대폰은 왼쪽 원을 밉니다.', 'WASD to move, arrows for forward and turn, E to use, Esc to cancel. Slide the left pad on a phone.')}</p>
 <p>${t('시계에서 조명과 창밖 날씨를 바꿀 수 있습니다. 생활 소리의 음량을 높이면 발걸음과 빗소리가 들립니다. “비 오게 해 줘” 또는 “창밖에 눈 내려 줘”라고 입력해 보세요.', 'Change lighting and weather from the clock. Raise Room sound to hear footsteps and rain. Try “make it rain” or “let it snow”.')}</p>
 <p>${t('냉장고에서 음식을 고르고 식탁에서 먹기를 누르면 쟁반을 들고 걸어갑니다. 스페이스바로 걸음을 멈추거나 다시 걷습니다. 도착 전에 중지하면 걸은 거리만 남습니다.', 'Choose food at the fridge and select Eat at table to carry a tray there. Press Space to pause or resume a walk. Stopping before arrival keeps only the distance walked.')}</p>
 <p>${t('“저녁 8시 반, 비 오게 하고 실내 25도, 조명 켜고 커피 한 잔”처럼 시각과 환경을 앞에 쓰고 확인하세요. “에어컨”으로 세부 설정을 엽니다.', 'Put settings first, as in “8:30 pm, make it rain, 25°C, lights on, drink coffee”. Type “air conditioner” to open the controls.')}</p>
 <p>${t('“초코파이 한 상자 먹고 한 시간 뒤 소변, 요당 추적”처럼 행동 뒤에 “요당 추적”을 붙이세요. 계획에서 물방울을 눌러도 됩니다. 콩팥에서 만들어진 1분치를 표시한 뒤 방광과 검체에 나뉜 양을 확인하세요.', 'Append “, trace urine glucose” to a plan, or choose the droplet in its preview. Try “Drink a glass of water, pee after 30 minutes, trace urine glucose”. Follow a minute of kidney output into the bladder and sample.')}</p>
 <p>${t('소변을 본 뒤 “배뇨 과정”을 입력하거나 기록의 검체를 누르세요. 요속과 중간 정지를 바꾸며 방광 단면과 포도당량을 초 단위로 확인합니다.', 'After a visit to the toilet, type “urine flow” or use a sample in the journal. Adjust the speed and pause to follow the bladder section and glucose mass in seconds.')}</p>
 <p>${t('“물 400mL 마시고 방광이 200mL 차면 소변 보고 손 씻기”처럼 몸 상태로 시각을 정할 수 있습니다. 시간 버튼을 눌러 기준과 목적지를 직접 골라도 됩니다.', 'Try “Drink 400 mL of water, when bladder reaches 200 mL then void and wash hands”. The Wait button also lets you choose a threshold and destination.')}</p>
 <p>${t('동선과 몸 상태 미리 보기에서 시각을 고르고 여기서 바꾸기(A/B)를 누르세요. 새 행동을 입력하면 두 경로를 같은 시각에 비교할 수 있습니다. B 실행을 눌러야 집에 반영됩니다.', 'In the route preview, choose a time and press What if? (A/B). Enter a new continuation to compare both at the same time. Start B applies the choice.')}</p>
 <p>${t('실행 전에 “대신 쉬면 어떻게 될까?”를 펼치면 한 가지 행동만 휴식으로 바꿔 다음 두 시간을 비교합니다. 이동 시간은 제외합니다.', 'Before starting, open “What if I rest instead?” to compare two hours with a single action replaced by rest. Travel time is excluded.')}</p>
 <p>${t('행동 중 스페이스바나 일시 정지를 누르면 막대와 ±1분 버튼으로 시간을 조절할 수 있습니다. 여기까지만 적용을 누르면 지난 분량만 남고 남은 동선이 취소됩니다. 기록에서 장소별 행동을 다시 볼 수 있습니다.', 'Pause with Space or the pause button. Drag the timeline or step one minute at a time. Keep up to here saves whole minutes and cancels the remaining route. Replay completed visits in the activity log.')}</p>
 <p>${t('“한 시간 알아서 생활해” 또는 시간 → 스스로 생활에서 게임 목표를 조절해 보세요. 움직일 때마다 여러 행동을 비교하고 하나씩 고릅니다.', 'Try “autoplay for an hour” or Wait → Autoplay. Edit the game targets and see the alternatives behind each choice.')}</p>
 <p>${t('기본은 행동할 때만 시간이 흐릅니다. 시계 옆 재생 버튼이나 P로 가만히 있을 때도 시간을 보냅니다. 시계에서 속도를 정합니다. 1.25 m/s로 걸은 거리 75 m마다 걷기 1분을 더합니다. 짧은 거리는 누적됩니다.', 'Time follows actions by default. Play beside the clock or P also advances time at rest. Set the speed in the clock. At 1.25 m/s each 75 m travelled adds one minute of walking. Shorter trips accumulate.')}</p>
 <p>${t('24시간 동안 조건 16개까지 가능합니다. 기본 실내 온도는 22°C입니다. 수치, 소변 성분, 움직임은 연구용 가정입니다.', 'Up to 16 events over 24 hours. Default temperature is 22°C. Readings, urine and movement are simulated research assumptions.')}</p>
 ${V.research(t)}
 ${btn('places', t('목적지 고르기', 'Choose destination'), '', 'hm-go')}`;
  }
  S.HomeView = Object.freeze({
    markup,
    climateText,
    weatherName,
    weatherIcon,
    nextSky,
    roomPreview,
    loudness,
    balance,
    btn,
    plate,
    nutrition,
    place,
    walkName,
    stroll,
    courseEditor,
    courseLine,
    courseSteps,
    placeName,
    form,
    manual,
    field,
    select,
    vitals,
    places,
    journal,
    preview,
    files,
    steps,
    setup,
    help,
    sample,
    keyMetric,
    iconAt,
    actionName,
    action,
  });
})(globalThis);
