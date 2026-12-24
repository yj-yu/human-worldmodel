/* A moisture comparison attached to the real windows, with a pressure
 * cross-section when WebGL isn't available. Scrubbing cannot commit a visit. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    L = S.HomeDew,
    W = S.HomeMoisture;
  const rooms = [
    ['거실', 'Living'],
    ['주방', 'Kitchen'],
    ['침실', 'Bedroom'],
    ['욕실', 'Bath'],
  ];
  const controls = {
    glass: [0, 40, 0.1, '°C', '유리 온도', 'Glass temperature'],
    after: [0, 1440, 1, 'min', 'B 적용 시점', 'Start B at'],
    opening: [0, 100, 1, '%', 'B 거실 창 열기', 'B living window'],
    supply: [0, 100, 1, '%', '유입 습도 · 실온 기준', 'Supply RH at room temperature'],
    mixing: [0, 3, 0.1, '×', '방 사이 공기 교환', 'Mixing between rooms'],
    temperature: [20, 36, 1, '°C', '실내 온도', 'Room temperature'],
    humidity: [0, 100, 1, '%', '시작 습도', 'Initial humidity'],
    watts: [50, 200, 5, 'W', '자전거 출력', 'Bike power'],
    work: [0, 60, 1, 'min', '자전거 시간', 'Cycling time'],
    rest: [1, 120, 1, 'min', '소파에서 쉬기', 'Rest on sofa'],
  };
  const settings = Object.keys(controls);
  const modes = ['history', 'trial', 'route'],
    sides = ['a', 'b'];
  const wet = (r) => r.depth > 1e-9;
  const clock = (day, t) => S.WorldView.clock((day.start + t) % 1440);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const tone = { a: '#ffc592', b: '#87e5e2' };
  const degrees = (value) => (value == null ? '—' : value.toFixed(1) + '°');
  const depth = (r) => (wet(r) && r.depth < 0.005 ? '<0.01' : r.depth.toFixed(2));
  const layers = ['pane', 'rh', 'body'];
  function markup(t) {
    const title = t('창에 맺힌 물', 'Window condensation');
    const icon = S.WorldView.icon;
    const button = (id, label, body = label, extra = '') =>
      `<button id="hd-${id}" data-hm="dew-${id}" type="button" aria-label="${label}" title="${label}" ${extra}>${body}</button>`;
    const range = (key) => {
      const [min, max, step, , ko, en] = controls[key];
      return `<label class="hd-range" for="hd-${key}"><span>${t(ko, en)}</span><output id="hd-${key}-value" for="hd-${key}"></output>
      <input id="hd-${key}" type="range" min="${min}" max="${max}" step="${step}" value="${L.defaults[key]}"></label>`;
    };
    const card = (k) =>
      button(
        k,
        t('조건 ' + k.toUpperCase() + ' 보기', 'View ' + k.toUpperCase()),
        `<span><i>${k.toUpperCase()}</i><span id="hd-${k}-gap"></span></span>
    <strong><b id="hd-${k}-amount"></b> <span id="hd-${k}-unit"></span></strong>
    <small id="hd-${k}-dew"></small>`,
        'aria-pressed="false"',
      );
    const advance = (id, label, glyph) => button(id, label, glyph, 'class="hd-skip"');
    return `
      <div id="hm-dew-window" hidden>
        <nav aria-label="${t('관찰할 창', 'Window to inspect')}">
          ${rooms
            .slice(0, 3)
            .map(([ko, en], i) => button('room' + i, t(ko, en)))
            .join('')}
          ${button('zoom', t('유리 확대 또는 복원', 'Zoom glass or reset'), icon('lens', 17), 'aria-pressed="false"')}
          ${S.HomeWipeView.option(t, button)}
        </nav>
        ${S.HomeWipeView.cursor()}
        <div id="hd-overlay"><div id="hd-label"></div><b id="hd-phase"></b><small id="hd-pressure"></small><small id="hd-cloth" hidden></small></div>
      </div>
      <aside id="hm-dew" class="hm-glass" hidden aria-label="${title}">
       <header>${icon('water', 19)}<strong>${title}</strong>
         ${button('save', t('두 조건의 수분 수지 저장', 'Export both moisture histories'), 'CSV')}
         ${button('close', t('창문 비교 닫기', 'Close window comparison'), icon('close', 17))}
       </header>
       <div id="hd-modes">
         ${button('history', t('생활 기록', 'History'))}
         ${button('trial', t('조건 실험', 'Experiment'))}
         ${button('route', t('내 문장', 'My plan'))}
       </div>
       <p id="hd-error" role="status" hidden></p>
       <div id="hd-readings">
         <div id="hd-caption"></div>
         <div id="hd-layers" role="group" aria-label="${t('비교할 양', 'Compare')}">
           ${button('pane', t('유리', 'Glass'))}${button('rh', t('습도', 'Humidity'))}${button('body', t('몸 → 공기', 'Body → air'))}
         </div>
         ${S.HomeWipeView.tools(t, button)}
         <div id="hd-cards">${sides.map(card).join('')}</div>
         <div id="hd-person" hidden><b id="hd-breath"></b><span id="hd-vitals"></span><small id="hd-skin"></small></div>
         <div id="hd-axis"><span id="hd-quantity"></span><output id="hd-delta"></output></div>
         <div id="hd-chart">
           <svg viewBox="0 0 320 73" preserveAspectRatio="none" aria-hidden="true">
             <g id="hd-graph"></g>
             <path id="hd-cursor" stroke="#ffffffaa" stroke-dasharray="2 2" fill="none"/>
             <circle id="hd-dot-a" r="3.3" fill="${tone.a}" stroke="#0d1e29"/>
             <circle id="hd-dot-b" r="3.3" fill="${tone.b}" stroke="#0d1e29"/>
           </svg>
           <input type="range" id="hd-seek" aria-label="${t('비교 시각', 'Comparison time')}" min="0" max="1" value="0" step="1">
         </div>
         <div id="hd-timeline">
           ${advance('back', t('1분 전', 'Previous minute'), '−1')}
           ${button('play', t('비교 재생', 'Play comparison'), icon('play', 16))}
           <output id="hd-time" for="hd-seek"></output>
           ${advance('next', t('1분 후', 'Next minute'), '+1')}
           ${advance('end', t('마지막 시각', 'Last minute'), t('끝', 'End'))}
         </div>
         <div id="hd-jumps">${button('peak', t('차이가 가장 클 때', 'Largest difference'))}${button('dry', t('B가 마른 시각', 'B dries'))}</div>
       </div>
       <div id="hd-main">
         ${['glass', 'opening', 'after'].map(range).join('')}
       </div>
       <details id="hd-air">
         <summary>${t('유입 공기와 방 사이 흐름', 'Supply air and mixing')}<b id="hd-supply-label"></b></summary>
         ${range('supply')}${range('mixing')}
         <p>${t('들어오는 공기를 실내 온도로 맞춘 상대습도입니다. 더 습한 공기가 들어오면 창을 열어도 물이 더 맺힐 수 있습니다.', 'Supply RH is measured at room temperature. More humid supply air can increase condensation when the window opens.')}</p>
       </details>
       <details id="hd-plan">
         <summary>${t('조리·운동·휴식 설정', 'Cooking, cycling and rest')}</summary>
         ${range('temperature')}${range('humidity')}
         <div id="hd-pot"><label for="hd-dish">${t('조리만', 'Cook only')}</label>
          <select id="hd-dish">
           <option value="ramyeon">${t('라면', 'Ramyeon')}</option>
           <option value="water">${t('물 750 mL', '750 mL water')}</option>
           <option value="none">${t('건너뛰기', 'Skip')}</option>
          </select>
          <label for="hd-cover"><input type="checkbox" id="hd-cover">${t('뚜껑', 'Lid')}</label>
         </div>
         ${range('work')}${range('watts')}${range('rest')}
         <p>${t('지금 몸 상태에서 실험을 시작합니다. 옷과 이마, 유리는 마른 상태입니다. 걷는 시간과 식사는 포함하지 않습니다.', 'Uses the current body state, starting with dry clothing, forehead and glass. Walking time and eating are excluded.')}</p>
       </details>
       <details id="hd-balance">
        <summary>${t('방별 습도와 물의 이동', 'Humidity and water balance')}</summary>
        <div id="hd-ledger"></div>
       </details>
       <details id="hd-method">
        <summary>${t('가정과 한계', 'Assumptions and limits')}</summary>
        <p>${t('닦기는 해당 시각에 B 유리의 물을 마른 천으로 옮기는 이상화한 실험입니다. 같은 자리를 닦으면 새로 남은 물만 옮깁니다. 천에서 다시 증발하거나 손이 움직이는 시간은 포함하지 않습니다.', 'Wiping moves liquid from glass B to a dry cloth at the chosen minute. Passing over the same area picks up only the water present. Cloth evaporation and wiping time are excluded.')}</p>
        <p>${t('몸 → 공기는 호흡으로 나온 수증기와 면 셔츠·이마에서 증발한 추가 땀을 합친 누적량입니다. 각 시각의 심박수·환기량·혈당은 두 조건이 공유하는 몸 상태입니다.', 'Body → air adds up respiratory vapour and extra sweat evaporating from a cotton shirt and forehead. Both branches share heart rate, breathing volume and glucose.')}</p>
        <p>${t('A는 생활 기록 또는 선택한 실험을 따릅니다. B는 거실 창 개방률을 바꾸거나 유리를 닦아 봅니다. 온도, 활동, 땀 분비는 같습니다. 습도가 달라지면 옷과 이마에서 증발하는 양도 바뀝니다.', 'A follows the diary or experiment. B can change the living window opening or wipe the glass. Temperature, activity and sweat production stay fixed. Evaporation from the shirt and forehead follows local humidity.')}</p>
        <p>${t('실내 습도를 바꾸면 공기 중 수분을 새 값으로 맞춥니다. 유리에 남은 물은 유지합니다. 한 방 안은 고르게 섞이고, 창을 닫아도 시간당 0.5회 환기됩니다. 유리 온도는 직접 정한 가정입니다.', 'A humidity change resets the air, preserving liquid on glass. Each zone is well mixed. The closed home exchanges air 0.5 times per hour. Glass temperature is an assumption.')}</p>
        <p>${t('이슬점보다 유리가 차면 물이 맺힐 수 있습니다. 유리가 따뜻해진 뒤에도 마를 시간이 필요합니다. 물방울 모양과 흐른 자국은 모의 표현입니다. 실제 주거·건강 판단에 쓰지 마세요.', 'Water can collect when glass is cooler than the dew point. A warmer surface takes time to dry. Drop shapes and trails are illustrative. Do not use for building or health decisions.')}</p>
       </details>
       <p id="hd-foot">${t('모의 계산 · 생활 기록과 시계는 유지됩니다.', 'Simulation · Your clock and diary stay unchanged.')}</p>
      </aside>`;
  }
  function create({ scope, t, signal, redraw, interactive, save }) {
    const $ = (id) => scope.querySelector('#hd-' + id),
      panel = scope.querySelector('#hm-dew'),
      overlay = scope.querySelector('#hm-dew-window');
    const set = (k, n) => {
      $(k).textContent = n;
    };
    const pressed = (k, on) => $(k).setAttribute('aria-pressed', String(on));
    const on = (key, type, fn) => $(key).addEventListener(type, fn, { signal });
    const saved = new Map();
    let home,
      mode,
      flat,
      trial,
      route,
      base,
      pair,
      point,
      zone = 0,
      key = 'a',
      layer = 'pane',
      peak,
      dry,
      at,
      playing = false,
      elapsed = 0,
      limit = 1;
    const stamp = (t) => clock(pair.day, t);
    const roomName = (i) => t(...rooms[i]);
    const x = (m) => 5 + (310 * (m - pair.begin)) / Math.max(1, pair.end - pair.begin);
    const measure = (p, k) =>
      layer === 'body' ? L.fromBody(p[k]) : sample(p, k)[layer === 'pane' ? 'depth' : 'humidity'];
    const y = (value) => 67 - (59 * value) / limit;
    const unit = () => (layer === 'body' ? 'g' : layer === 'rh' ? '%' : 'µm');
    const sample = (p, k = key) => p[k].rooms[zone];
    const pressLabel = (id, text) => {
      $(id).title = text;
      $(id).setAttribute('aria-label', text);
    };
    const wipe = S.HomeWipeView.create({
      scope,
      t,
      $,
      signal,
      redraw,
      refresh,
      selectB: () => {
        key = 'b';
        layer = 'pane';
      },
      stop: () => play(false),
    });
    function play(on) {
      playing = on;
      if (point && pair && home) wipe.status(point, zone, key, flat, playing);
      pressed('play', on);
      elapsed = 0;
      $('play').innerHTML = S.WorldView.icon(on ? 'pause' : 'play', 14);
      pressLabel('play', on ? t('일시 정지', 'Pause') : t('비교 재생', 'Play comparison'));
    }
    function settingsNow() {
      const values = Object.fromEntries(settings.map((k) => [k, $(k).valueAsNumber]));
      return { ...values, ...wipe.config(), mode, dish: $('dish').value, cover: $('cover').checked };
    }
    function labels() {
      for (const k of settings) {
        const n = $(k).valueAsNumber;
        const unit = controls[k][3] === 'min' ? t('분', ' min') : controls[k][3];
        const value = k === 'after' && pair ? stamp(pair.switchAt) + ' · +' + n + unit : n + unit;
        set(k + '-value', value);
        $(k).setAttribute('aria-valuetext', value);
      }
      set('supply-label', $('supply').value + '% · ' + $('mixing').value + '×');
      $('cover').disabled = $('dish').value === 'none';
      $('watts').disabled = !$('work').valueAsNumber;
    }
    function ledger() {
      if (!$('balance').open || !point) return;
      const row = (k, a, b) => `<tr><th scope="row">${k}</th><td>${a}</td><td>${b}</td></tr>`;
      const metrics = [
        ['cooking', '냄비에서', 'From pot'],
        ['breath', '호흡에서', 'From breath'],
        ['shirt', '옷에서 증발', 'From shirt'],
        ['forehead', '이마에서 증발', 'From forehead'],
        ['inlet', '유입 공기', 'Outdoor in'],
        ['outlet', '배출 공기', 'Outdoor out'],
        ['control', '습도 재설정', 'RH adjustment'],
        ['initial', '처음 공기', 'Initial air'],
        ['water', '현재 공기', 'Air now'],
        ['film', '유리에 남음', 'On all glass'],
        ['returned', '유리에서 증발', 'From glass'],
        ['drained', '유리에서 흘러내림', 'Glass runoff'],
        ['wiped', '천으로 옮김', 'On towel'],
        ['bulk', '공기 포화 초과', 'Bulk excess'],
        ['sweat', '추가 땀 분비', 'Extra sweat'],
        ['cloth', '옷에 남음', 'In shirt'],
        ['face', '이마에 남음', 'On forehead'],
        ['runoff', '옷·이마에서 흐름', 'Sweat runoff'],
        ['unassigned', '다른 부위 땀', 'Other sweat'],
      ];
      const f = (k, m) => point[k][m].toFixed(m === 'forehead' || m === 'face' ? 3 : 2);
      $('ledger').innerHTML =
        `<table><thead><tr><th>${t('상대습도', 'Humidity')}</th><th>A</th><th>B</th></tr></thead><tbody>
      ${rooms.map((r, i) => row(t(...r), ...sides.map((k) => point[k].rooms[i].humidity.toFixed(1) + '%'))).join('')}
      ${row(t('현재 창의 물', 'Selected pane'), ...sides.map((k) => sample(point, k).film.toFixed(2) + ' g'))}
      <tr><th colspan="3">${t('수분 수지 · g', 'Water balance · g')}</th></tr>
      ${metrics.map(([m, ko, en]) => row(t(ko, en), f('a', m), f('b', m))).join('')}
      </tbody></table>
      <p>${t(
        '공기와 표면에 남은 값은 현재량입니다. 유입·유출·증발은 입장 또는 실험 시작부터 누적합니다. 추가 땀 중 옷과 이마에서 증발한 양만 실내 공기에 더합니다.',
        'Air and surface stores are current. Flows accumulate from entry or trial start. Only the evaporated share of sweat on shirt and forehead enters the air balance.',
      )}</p>`;
    }
    function graph() {
      panel.dataset.layer = layer;
      for (const name of layers) pressed(name, name === layer);
      set(
        'quantity',
        layer === 'body'
          ? t('호흡 + 옷 + 이마', 'Breath + shirt + brow')
          : layer === 'rh'
            ? roomName(zone) + ' · ' + t('상대습도', 'RH')
            : t('유리의 평균 물 두께', 'Mean film depth'),
      );
      $('person').hidden = layer !== 'body';
      let max = 0,
        diff = 0;
      peak = dry = null;
      let previous = false;
      for (const p of pair.values) {
        const a = measure(p, 'a'),
          b = measure(p, 'b');
        max = Math.max(max, a, b);
        if (Math.abs(b - a) > diff) {
          diff = Math.abs(b - a);
          peak = p.at;
        }
        const damp = wet(sample(p, 'b'));
        if (previous && !damp && p.at > (pair.config.sameWindow ? pair.begin : pair.switchAt) && dry === null)
          dry = p.at;
        previous = damp;
      }
      limit = layer === 'rh' ? 100 : Math.max(0.1, max * 1.05);
      for (const [k, v, label] of [
        ['peak', diff >= 0.005 ? peak : null, t('최대 차이', 'Max gap')],
        ['dry', layer === 'pane' ? dry : null, t('B 마름', 'B dry')],
      ]) {
        $(k).hidden = v === null;
        if (v === null) set(k, '');
        if (v !== null) {
          const title = label + ' · ' + stamp(v);
          set(k, title);
          pressLabel(k, title);
        }
      }
      $('jumps').hidden = $('peak').hidden && $('dry').hidden;
      const line = (k) =>
        pair.values
          .map((p, i) => (i ? 'L' : 'M') + x(p.at).toFixed(2) + ' ' + y(measure(p, k)).toFixed(2))
          .join('');
      $('graph').innerHTML = `<path d="M5 8H315M5 37.5H315M5 67H315" stroke="#f4fdff21" fill="none"/>
      ${pair.config.sameWindow ? '' : `<path d="M${x(pair.switchAt)} 3V68" stroke="${tone.b}" stroke-dasharray="3 3" opacity=".65"/>`}
      ${(pair.config.wipes?.actions ?? [])
        .filter((e) => e.at >= pair.begin && e.at <= pair.end)
        .map(
          (e) =>
            `<path d="M${x(e.at)} 2V68" stroke="#a6efe6" opacity=".32"/><circle cx="${x(e.at)}" cy="4" r="2.6" fill="#baf2f9"/>`,
        )
        .join('')}
      ${sides.map((k) => `<path d="${line(k)}" stroke-width="2.1" stroke="${tone[k]}" fill="none" vector-effect="non-scaling-stroke" stroke-linecap="round"/>`).join('')}`;
    }
    function showTime(minute) {
      if (!pair) return;
      at = clamp(minute, pair.begin, pair.end);
      point = pair.read(at);
      const room = sample(point);
      const prev = at > pair.begin ? sample(pair.read(at - 1)) : null;
      const justWiped = point[key].patches?.[zone]?.some((p) => p.at === at);
      const state = justWiped
        ? t('닦은 직후', 'Just wiped')
        : wet(room)
          ? prev && room.depth + 1e-5 < prev.depth
            ? t('마르는 중', 'Drying')
            : prev && room.depth > prev.depth + 1e-5
              ? t('물 맺히는 중', 'Condensing')
              : t('젖은 유리', 'Wet glass')
          : t('마른 유리', 'Dry glass');
      panel.dataset.at = String(at);
      panel.dataset.branch = key;
      panel.dataset.room = W.names[zone];
      overlay.dataset.branch = key;
      const time = stamp(at);
      set('time', time + ' · +' + (at - pair.begin) + t('분', ' min'));
      $('seek').value = String(at);
      $('seek').setAttribute('aria-valuetext', $('time').textContent);
      $('back').disabled = at === pair.begin;
      $('end').disabled = $('next').disabled = at === pair.end;
      $('cursor').setAttribute('d', 'M' + x(at) + ' 2V69');
      set('label', key.toUpperCase() + ' · ' + roomName(zone) + ' · ' + time);
      set('phase', state + ' · ' + depth(room) + ' µm');
      set(
        'pressure',
        t('이슬점 ', 'Dew point ') +
          degrees(room.dew) +
          ' / ' +
          t('유리 ', 'Glass ') +
          degrees(point[key].glass),
      );
      for (const side of sides) {
        const p = point[side],
          r = sample(point, side);
        const gap =
          (zone || layer === 'body' ? t('거실 ', 'Living ') : '') +
          (p.opening ? p.opening + '% ' + t('열림', 'open') : t('닫힘', 'Closed'));
        const amount = layer === 'pane' ? depth(r) : measure(point, side).toFixed(2);
        const status =
          layer === 'body'
            ? t('호흡 ', 'Breath ') + p.breath.toFixed(2) + ' g'
            : t('이슬점 ', 'Dew ') +
              degrees(r.dew) +
              ' · ' +
              (layer === 'rh' ? depth(r) + ' µm' : r.humidity.toFixed(1) + '%');
        set(side + '-gap', gap);
        set(side + '-amount', amount);
        set(side + '-unit', unit());
        set(side + '-dew', status);
        pressed(side, side === key);
        pressLabel(side, side.toUpperCase() + ' · ' + gap + ' · ' + amount + ' ' + unit() + ' · ' + status);
        $('dot-' + side).setAttribute('cx', x(at));
        $('dot-' + side).setAttribute('cy', y(measure(point, side)));
      }
      if (layer === 'body') {
        const d = pair.day.run.data;
        const p = point[key];
        const where = at === pair.begin ? t('시작', 'Start') : roomName(p.where);
        set(
          'breath',
          where + ' · ' + Math.round(d.hr[at]) + ' bpm · ' + d.ventilation[at].toFixed(1) + ' L/min',
        );
        set(
          'vitals',
          t('혈당 ', 'Glucose ') +
            Math.round(d.glucose[at]) +
            ' mg/dL · ' +
            t('추가 땀 ', 'Extra sweat ') +
            p.sweat.toFixed(1) +
            ' g',
        );
        set(
          'skin',
          key.toUpperCase() +
            ' · ' +
            t('옷에서 증발 ', 'Shirt ') +
            p.shirt.toFixed(2) +
            ' g · ' +
            t('이마에서 ', 'Brow ') +
            p.forehead.toFixed(3) +
            ' g',
        );
      }
      const delta = measure(point, 'b') - measure(point, 'a');
      set(
        'delta',
        'B − A  ' +
          (Math.abs(delta) < 0.005 ? '0.00' : (delta > 0 ? '+' : '') + delta.toFixed(2)) +
          ' ' +
          (layer === 'rh' ? t('%p', 'pp') : unit()),
      );
      wipe.status(point, zone, key, flat, playing);
      ledger();
      redraw();
    }
    function caption() {
      if (mode === 'history') {
        return pair.begin === pair.end
          ? t(
              '아직 지난 시간이 없습니다. 조건 실험으로 시작해 보세요.',
              'No elapsed minutes yet. Try the experiment.',
            )
          : t('A는 입장부터 지금까지의 기록입니다.', 'A follows your recorded day from entry.');
      }
      if (mode === 'route')
        return (
          t('내 문장 · ', 'My plan · ') +
          (pair.end - pair.begin) +
          t('분 · 이동 포함', ' min including travel')
        );
      const c = pair.config;
      const cook = pair.day.log.find((r) => r.id === 'hob');
      return [
        c.temperature + '°C · ' + c.humidity + '%',
        cook
          ? (c.dish === 'water' ? t('물', 'Water') : t('라면', 'Ramyeon')) +
            ' ' +
            (cook.end - cook.at) +
            t('분', ' min')
          : '',
        c.work ? c.watts + 'W ' + c.work + t('분', ' min') : '',
        t('휴식 ', 'Rest ') + c.rest + t('분', ' min'),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    function refresh(initial = false, rebuild = false) {
      wipe.cancel();
      play(false);
      const c = settingsNow();
      let next;
      try {
        if (!base || rebuild) base = L.setup(home, c, route?.track);
        $('after').max = String(base.day.at - base.begin);
        c.after = $('after').valueAsNumber;
        next = L.paired(base, c);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        pair = point = base = null;
        $('error').hidden = false;
        set(
          'error',
          t(
            '현재 일정에 남은 시간이나 활동 수가 부족합니다. 운동·휴식을 줄이거나 생활 기록을 보세요.',
            'The trial exceeds the remaining time or activity limit. Shorten it or switch to History.',
          ),
        );
        $('readings').hidden = $('save').disabled = overlay.hidden = true;
        labels();
        redraw();
        return;
      }
      pair = next;
      $('error').hidden = true;
      $('readings').hidden = $('save').disabled = overlay.hidden = false;
      $('seek').min = String(pair.begin);
      $('seek').max = String(pair.end);
      $('seek').disabled = $('play').disabled = $('after').disabled = pair.end === pair.begin;
      set('caption', caption());
      labels();
      graph();
      const onset = pair.day.log.find((r) => r.id === 'sofa' && r.at >= pair.begin);
      const focus = mode === 'trial' && onset?.at > pair.begin ? onset.at : pair.end;
      showTime(initial ? focus : (at ?? pair.begin));
    }
    function select(cfg) {
      mode = cfg.mode;
      base = pair = point = null;
      const savedMode = saved.get(mode);
      const visits = cfg.track?.stops.filter((s) => s.step.job.wipe).map((s) => s.step.at) ?? [];
      wipe.use(mode, visits, cfg.wipe);
      key = savedMode?.key ?? (visits.length || cfg.wipe ? 'b' : 'a');
      layer = savedMode?.layer ?? 'pane';
      if (savedMode) cfg = savedMode.cfg;
      panel.dataset.mode = mode;
      for (const k of modes) pressed(k, k === mode);
      $('route').hidden = !route;
      $('plan').hidden = mode !== 'trial';
      const first = { ...L.defaults, ...(mode === 'history' ? W.defaults : {}), ...cfg };
      if (mode === 'history' && cfg.after == null) first.after = 0;
      if (mode !== 'trial' && cfg.opening == null) {
        const opening = (mode === 'route' ? route.track.day : home).opening;
        first.opening = opening >= 50 ? 0 : 100;
      }
      $('after').max = '1440';
      for (const k of settings) $(k).value = String(first[k]);
      $('dish').value = first.dish;
      $('cover').checked = first.cover;
      for (const name of ['plan', 'air', 'balance', 'method']) $(name).open = false;
      panel.scrollTop = 0;
      refresh(true, true);
      const time = savedMode?.at ?? visits[0];
      if (pair && time != null) showTime(time);
    }
    function switchRoom(i) {
      zone = i;
      for (let j = 0; j < 3; j++) pressed('room' + j, j === i);
      if (pair) {
        graph();
        showTime(at);
      }
    }
    function show(scene, opts = {}, reduced, plan) {
      home = scene.shown;
      route = opts.track ? opts : null;
      trial = { ...L.defaults, ...(opts.mode === 'trial' ? opts : {}) };
      key = 'a';
      zone = 0;
      layer = 'pane';
      flat = plan;
      scope.dataset.dew = 'true';
      panel.hidden = false;
      $('zoom').hidden = flat;
      const mode = opts.mode ?? (home.at === home.entry.at ? 'trial' : 'history');
      select(mode === 'trial' ? trial : { ...opts, mode });
      switchRoom(0);
    }
    function hide() {
      if (panel.hidden) return;
      play(false);
      wipe.reset();
      saved.clear();
      panel.hidden = overlay.hidden = true;
      delete scope.dataset.dew;
      home = pair = point = base = trial = route = null;
      if (panel.contains(document.activeElement) || overlay.contains(document.activeElement))
        scope.querySelector('#hm-surface').focus({ preventScroll: true });
    }
    function update(day) {
      if (panel.hidden || day === home) return;
      home = day;
      wipe.reset();
      saved.clear();
      route = null;
      select({ mode: 'history' });
    }
    function command(k) {
      if (panel.hidden) return;
      if (modes.includes(k)) {
        if (k === mode || (!route && k === 'route')) return;
        saved.set(mode, { cfg: settingsNow(), at, key, layer });
        select(k === 'trial' ? trial : k === 'route' ? route : { mode: 'history' });
      } else if (k.startsWith('room') && /^room[0-2]$/.test(k)) switchRoom(Number(k.at(-1)));
      else if (!pair) return;
      else if (wipe.command(k)) return;
      else if (layers.includes(k)) {
        layer = k;
        graph();
        showTime(at);
      } else if (sides.includes(k)) {
        key = k;
        showTime(at);
      } else if (k === 'play') {
        if (!playing && at >= pair.end) showTime(pair.begin);
        play(!playing);
        redraw();
      } else if (k === 'save') save(L.csv(pair), 'window-moisture.csv');
      else if (k === 'view') redraw();
      else {
        const m = { back: at - 1, next: at + 1, end: pair.end, dry, peak }[k];
        if (Number.isInteger(m)) {
          if (k === 'dry') key = 'b';
          play(false);
          showTime(m);
        }
      }
    }
    function advance(dt, reduced, blocked) {
      if (!playing) return false;
      if (blocked || !pair) {
        play(false);
        return false;
      }
      elapsed += Math.min(0.35, dt);
      const step = clamp(12 / (pair.end - pair.begin), 0.07, 0.52);
      if (elapsed >= step) {
        const n = Math.floor(elapsed / step);
        elapsed -= n * step;
        showTime(at + n);
        if (at >= pair.end) play(false);
      }
      return playing;
    }
    on('seek', 'input', () => {
      play(false);
      showTime($('seek').valueAsNumber);
      interactive();
    });
    on('balance', 'toggle', ledger);
    for (const k of [...settings, 'dish', 'cover']) {
      on(k, 'input', () => {
        refresh(false, ['temperature', 'humidity', 'work', 'watts', 'rest', 'dish', 'cover'].includes(k));
        interactive();
      });
    }
    function place(scene, pose, w, h) {
      const r = panel.getBoundingClientRect(),
        host = scope.getBoundingClientRect();
      const side = r.left - host.left > w * 0.4;
      const top = scope.querySelector('.hm-top').getBoundingClientRect().bottom - host.top + 7;
      const width = Math.max(80, side ? r.left - host.left - 5 : w);
      const height = Math.max(72, (side ? h : r.top - host.top - 4) - top);
      const rect = { x: 0, y: top, width, height };
      Object.assign(overlay.style, { width: width + 'px', top: top + 'px', height: height + 'px' });
      pressed('zoom', pose.zoom > 1.5);
      if (!pair || !point) return;
      const record = point[key];
      const viewDay = { ...pair.day, at };
      const minute = pair.day.start + at;
      Object.assign(scene, {
        shown: viewDay,
        at,
        minute,
        sunMinute: minute,
        data: viewDay.run.data,
        temperature: record.temperature,
        humidity: record.rooms[record.where].humidity,
        opening: record.opening,
        curtains: 0,
        highlight: null,
        dewdrops: record.rooms.slice(0, 3).map((r) => r.depth),
      });
      if (mode === 'route' && route?.setup) {
        scene.sky = route.setup.sky ?? scene.sky;
        scene.lights = route.setup.lights ?? scene.lights;
      }
      wipe.place(scene, rect);
      if (flat) {
        scene.dewDiagram = (ctx) =>
          S.HomeGlassPlan.draw(ctx, rect, zone, point, key, tone, wipe.armed, scene.wipeMask, minute);
        return;
      }
      scene.plan = false;
      scene.follow = false;
      scene.mapFrame = rect;
      // Centre each lens in the free part of the canvas. When zooming
      // onto the open north window, aim at glass beside the clear gap.
      const close = clamp((pose.zoom - 1) / 0.96, 0, 1);
      const angle = 0.49 * Math.tanh(pose.azimuth * 1.7);
      const tilt = clamp(pose.tilt, -0.44, 0.55);
      const shots = [
        [[-1.14 + close * 0.83, 1.47, -2.53], [-0.93 + close * 1.52, 1.416, -3.791], 1.04],
        [[-3.95, 1.57, 0.34], [-4.84, 1.474, 0.415 + close * 0.274], 1.04],
        [[3.81, 1.72, -2.45], [3.43 + close * 0.51, 1.65, -3.791], 1.04],
      ];
      const [from, target, initial] = shots[zone];
      const v = S.HomeMesh.sub(from, target);
      const yaw = Math.atan2(v[0], v[2]) + angle;
      const distance = Math.hypot(v[0], v[2]) * (1 - 0.295 * close);
      const eye = [
        target[0] + distance * Math.sin(yaw),
        from[1] + 0.54 * tilt,
        target[2] + distance * Math.cos(yaw),
      ];
      const aspect = width / height;
      const span =
        (Math.tan(0.5 * initial) * clamp(h / height, 1, 1.24) * clamp(1.075 / aspect, 0.92, 1.33)) /
        pose.zoom;
      scene.windowShot = { eye, target, fov: 2 * Math.atan((span * h) / height) };
    }
    return {
      show,
      hide,
      command,
      update,
      advance,
      place,
      wipe,
      get active() {
        return !panel.hidden;
      },
    };
  }
  S.HomeDewView = Object.freeze({ create, markup });
})(globalThis);
