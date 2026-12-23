/* Bilingual stove controls. Only committed visits can be plated.
 * The chart and the transport both sample the same heat balance. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    K = S.HomeHob;
  const seconds = (value) => {
    const n = Math.round(value);
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  };
  const label = (pot, t) =>
    pot.dish === 'ramyeon'
      ? t('라면 한 그릇', 'One bowl of ramyeon')
      : t('물', 'Water') + ' ' + pot.fill + ' mL';
  const cover = (lid, t) => (lid ? t('뚜껑 덮음', 'Lid on') : t('뚜껑 열림', 'Lid off'));
  function name(input, t) {
    const { pot } = input;
    return [
      label(pot, t),
      pot.watts + ' W',
      cover(pot.cover, t),
      (pot.simmer ?? 4)
        ? t('끓고 나서 ' + (pot.simmer ?? 4) + '분', 'Simmer ' + (pot.simmer ?? 4) + ' min')
        : t('끓으면 끄기', 'Stop at boil'),
    ].join(' · ');
  }
  function thermal(day, t) {
    const rows = K.bowlHistory(day);
    if (rows.length < 2) return '';
    const last = rows.at(-1),
      elapsed = rows.length - 1;
    const x = (i) => (40 + (237 * i) / elapsed).toFixed(2);
    const path = (key, max, base) =>
      rows.map((s, i) => (i ? 'L' : 'M') + x(i) + ' ' + (base - (37 * s[key]) / max).toFixed(2)).join('');
    const duration = elapsed + t('분', ' min');
    const now = last.remaining
      ? Math.round(last.remaining) + ' g · ' + last.temp.toFixed(1) + ' °C'
      : t('다 먹음', 'Finished');
    const caption = t('최근 그릇의 온도와 잔량', 'Latest bowl temperature and amount left');
    const temperature = t('그릇 온도', 'Bowl temperature');
    const mass = t('남은 양', 'Remaining');
    return `<details class="hm-cooling" data-elapsed="${elapsed}" data-left="${Math.round(last.remaining)}">
     <summary>${caption} · ${now}</summary>
     <div class="hm-hob-set"><b>${temperature}</b><span>${last.initial.toFixed(1)} → ${last.temp.toFixed(1)} °C</span></div>
     <div class="hm-hob-alt"><b>${mass}</b><span>${Math.round(last.grams)} → ${Math.round(last.remaining)} g</span></div>
     <svg viewBox="0 0 288 122" role="img" aria-label="${caption}">
      <path d="M40 9H277 M40 46H277 M40 63H277 M40 100H277" stroke="#c1d7df" opacity=".23"/>
      <path d="${path('temp', 100, 46)}" fill="none" stroke="#ffbe76" stroke-width="2.3"/>
      <path d="${path('remaining', last.grams, 100)}" fill="none" stroke="#80d9cc" stroke-dasharray="4 2" stroke-width="2"/>
      <g fill="currentColor" font-size="11">
       <text y="13">100°C</text><text y="49">0°C</text>
       <text y="67">${Math.round(last.grams)} g</text><text y="103">0 g</text>
       <text x="39" y="118">0</text><text x="277" y="118" text-anchor="end">${duration}</text>
      </g>
     </svg>
     <div class="hm-hob-foot">${t('먹은 양의 평균 온도', 'Average temperature of food eaten')} ${last.mean.toFixed(1)} °C · ${t('방으로 간 열', 'Heat into room')} ${(last.exchanged / 1000).toFixed(1)} kJ</div>
     <small>${t('그릇은 예열했고 뚜껑을 연 냄비와 열 특성이 같다고 가정합니다. 실측하지 않은 가상 실험입니다. 음식의 안전을 판단하는 데 쓸 수 없습니다.', 'The model assumes a preheated bowl with the thermal properties of the open pan. These uncalibrated estimates cannot determine food safety.')}</small>
     </details>`;
  }
  function status(day, t, canServe = true) {
    const p = K.state(day);
    if (!p && !day.log.some((r) => r.action?.kind === 'cook')) return '';
    const v = K.vapour(day);
    const phase = p?.ready
      ? t('한 그릇 준비됨', 'One bowl ready')
      : p?.phase === 'stopped'
        ? t('조리 중단', 'Interrupted')
        : t('전원 꺼짐', 'Switched off');
    return `<div class="hm-hob-state">
      ${
        p
          ? `<strong>${phase} · ${label(p.pot, t)}</strong>
        <div>${p.temp.toFixed(1)} °C · ${t('수분', 'Water')} ${p.water.toFixed(1)} g · ${p.wh.toFixed(1)} Wh</div>`
          : ''
      }
      <small>${t('하루 증발', 'Evaporated today')} ${v.emitted.toFixed(1)} g · ${t('실내에 남음', 'Still indoors')} +${v.density.toFixed(3)} g/m³</small>
      ${canServe ? thermal(day, t) : ''}
      ${canServe && p?.ready ? S.HomeView.action('serve-hob', t('식탁으로 가져가 먹기', 'Take to the table and eat'), 'meal', 'hm-go') : ''}
    </div>`;
  }
  function form(day, t, select, field) {
    const { watts, fill, simmer } = K.bounds;
    return (
      status(day, t) +
      (K.state(day)
        ? `<p class="hm-replace">${t('새로 시작하면 냄비를 비웁니다.', 'Starting again empties this pot.')}</p>`
        : '') +
      select(
        'hob-dish',
        t('냄비에 담기', 'New pot'),
        [
          ['ramyeon', label(K.standard, t)],
          ['water', t('물만', 'Water only')],
        ],
        'ramyeon',
      ) +
      `<div id="hm-hob-water" hidden>${field('hob-fill', t('물', 'Water'), 500, ...fill, 'mL')}
        ${field('hob-simmer', t('끓고 나서', 'Hold at boil'), 0, ...simmer, t('분', 'min'))}</div>` +
      field('hob-power', t('가열 출력', 'Input power'), K.standard.watts, ...watts, 'W') +
      `<div class="hm-hob-controls"><input id="hm-hob-level" type="range" aria-label="${t('출력 조절', 'Adjust power')}" min="${watts[0]}" max="${watts[1]}" value="${K.standard.watts}"/>
        <label class="hm-manual"><input type="checkbox" id="hm-hob-cover"/>${t('뚜껑 덮기', 'Use lid')}</label>
      </div>`
    );
  }
  function finish(t) {
    return `<div id="hm-hob-actions" class="hm-serve-actions">
    <button class="hm-secondary" type="submit">${t('조리만', 'Cook only')}</button>
    ${S.HomeView.action('cook-serve', t('끓여 먹기', 'Cook and eat'), 'meal', 'hm-go')}</div>`;
  }
  function sync($, changed, t) {
    const water = $('hob-dish').value === 'water';
    $('hob-water').hidden = !water;
    for (const i of ['hob-fill', 'hob-simmer']) $(i).disabled = !water;
    const group = $('hob-actions');
    const button = group.querySelector('button[type=submit]');
    button.textContent = water ? t('물 끓이기', 'Boil water') : t('조리만', 'Cook only');
    group.classList.toggle('hm-single', water);
    group.querySelector('[data-hm="cook-serve"]').hidden = water;
    const level = $('hob-level'),
      power = $('hob-power');
    if (changed === level.id) power.value = level.value;
    else if (power.validity.valid) level.value = power.value;
    level.setAttribute('aria-valuetext', level.value + ' W');
    level.style.setProperty('--fill', ((level.value - level.min) / (level.max - level.min)) * 100 + '%');
  }
  function input(day, $) {
    const pot = {
      dish: $('hob-dish').value,
      cover: $('hob-cover').checked,
      watts: $('hob-power').valueAsNumber,
    };
    if (pot.dish === 'water')
      Object.assign(pot, { fill: $('hob-fill').valueAsNumber, simmer: $('hob-simmer').valueAsNumber });
    return K.cook(day, pot);
  }
  function preview(day, next, pot, t) {
    const plan = K.schedule(day, pot);
    const alt = K.schedule(day, { ...pot, cover: !pot.cover });
    const latest = K.sample(plan, plan.stop),
      other = K.sample(alt, alt.stop);
    const last = Math.ceil(Math.max(plan.stop, alt.stop) / 60) * 60;
    const x = (s) => (34 + (245 * s) / last).toFixed(2);
    const y = (temp) => (12 + (62 * (100 - temp)) / (100 - plan.ambient)).toFixed(2);
    const line = (q) => {
      const times = [...Array.from({ length: 65 }, (_, i) => (last * i) / 64), q.first, q.stop];
      return times
        .sort((a, b) => a - b)
        .map((s, i) => (i ? 'L' : 'M') + x(s) + ' ' + y(K.sample(q, s).temp))
        .join('');
    };
    const total = K.vapour(next);
    const water = pot.dish === 'water';
    const boiling = t('끓기 시작', 'Boils');
    const power = t('자동 꺼짐', 'Auto off');
    const head = `${boiling} ${seconds(plan.first)} · ${power} ${seconds(plan.stop)}`;
    const base = plan.ambient;
    const hold = plan.simmer ? Math.round(plan.hold / K.efficiency) + ' W' : '—';
    return `<div class="hm-kettle" id="hm-kettle" data-time="${plan.first.toFixed(3)}" data-wh="${latest.wh.toFixed(3)}">
    <div class="hm-hob-head"><b>${plan.duration}${t('분', ' min')} · 2.0 MET</b>
    <strong>${latest.wh.toFixed(1)} Wh</strong></div>
    <svg viewBox="0 0 288 98" role="img" aria-label="${head}">
      <defs><linearGradient id="hm-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffae66" stop-opacity=".28"/><stop offset="1" stop-color="#ee8338" stop-opacity=".015"/>
      </linearGradient></defs>
      <path d="M34 12H279 M34 74H279" stroke="#aad5d9" opacity=".23"/>
      <path fill="url(#hm-fill)" d="${line(plan)} L279 74H34Z"/>
      <path fill="none" stroke="#80d9cc" stroke-dasharray="2 3" stroke-width="2" d="${line(alt)}"/>
      <path fill="none" stroke="#ffbe76" stroke-linecap="round" stroke-width="2" d="${line(plan)}"/>
      <path stroke="#ffc793" stroke-dasharray="2 2" d="M${x(plan.first)} 12V75" opacity=".7"/>
      <circle cx="${x(plan.first)}" cy="12" r="3.6" fill="#ffce90"/>
      <circle cx="${x(plan.stop)}" cy="12" r="3.4" fill="#0a151d" stroke="#ffbe76" stroke-width="2"/>
      <g fill="currentColor" font-size="11">
       <text y="16">100°</text><text y="78">${base}°</text>
       <text x="33" y="92">0</text><text x="279" y="92" text-anchor="end">${seconds(last)}</text>
      </g>
    </svg>
    <div class="hm-hob-set"><b>${cover(pot.cover, t)}</b><span>${head}</span></div>
    <div class="hm-hob-alt"><b>${cover(!pot.cover, t)}</b><span>${boiling} ${seconds(alt.first)} · ${other.wh.toFixed(1)} Wh</span></div>
    <div class="hm-hob-foot">${t('물', 'Water')} ${plan.fill.toFixed(1)} → ${latest.water.toFixed(1)} g · ${t('증발', 'Evaporated')} ${latest.vapour.toFixed(1)} g</div>
    <details><summary>${t('물과 열은 어디로 갈까?', 'Where do the heat and water go?')}</summary>
    <p>${t('전력의 84%가 냄비와 내용물을 가열합니다. 가열 시작은 실온, 끓는점은 100°C로 가정합니다.', '84% of electrical input heats the pan and its contents, starting at room temperature. The assumed boiling point is 100°C.')}
    ${plan.simmer ? t('끓는 동안 유지 출력은 ' + hold + '입니다.', 'Simmer power is ' + hold + '.') : ''}</p>
    <p>${water ? t('냄비의 물은 음수량에 더하지 않습니다.', 'Water stays in the pot. It does not count as a drink.') : t('국물을 포함한 식약처 조리식 550g 기준으로 물의 시작량을 역산합니다. 식탁에서 먹을 때 한 번만 몸에 반영됩니다.', 'Initial water is back-calculated for the 550 g cooked MFDS bowl, including broth. Nutrients enter the body once, when eaten.')}</p>
    <p>${t('환기 후 실내에 남는 조리 수증기', 'Cooking vapour after ventilation')} +${total.density.toFixed(3)} g/m³.
    ${t('상대습도 설정은 그대로입니다. 열과 증발은 게임용 가정이며 조리 지침으로 쓸 수 없습니다.', 'Relative humidity stays at your setting. This illustrative heat model is unsuitable for cooking instructions.')}</p></details>
    </div>`;
  }
  S.HomeHobView = Object.freeze({ form, finish, preview, sync, input, name, status });
})(globalThis);
