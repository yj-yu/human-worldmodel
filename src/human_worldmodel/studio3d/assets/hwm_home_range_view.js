/* Pause the home during the Seoul game. The same readings and bands drive
 * the numeric controls, vector chart and textured 3D panel. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.HomeRanges;
  const f = (x) => x.toFixed(2);
  const span = (b) => f(b.low) + ' – ' + f(b.high);
  const clock = (q, back = 0) => String((+q.stamp.slice(11) + 24 - back) % 24).padStart(2, '0') + ':00';
  function slider(id, label, min, max, step, value) {
    const control =
      step === 0.01
        ? `<input type="number" data-paired="${id}" aria-label="${label} (µg/m³)" inputmode="decimal" id="hm-${id}-out" min="${min}" max="${max}" step="${step}" value="${f(value)}" required>`
        : `<output id="hm-${id}-out" for="hm-${id}"></output>`;
    return `<div class="hm-air-row"><label for="hm-${id}">${label}</label>${control}</div>
      <input id="hm-${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;
  }
  function form(study, t, flat) {
    const { game, room } = study,
      q = game.current,
      done = game.result;
    const more = game.index + 1 < R.rounds;
    return `<form id="hm-cleaner"><div id="hm-range">
     <div id="hm-vent">
     <div class="hm-air-row"><span>${t('서울 실외', 'Seoul outdoors')} PM₂.₅</span><b>${q.stamp.slice(0, 10)} · ${clock(q)}</b></div>
     <div id="hm-range-graph"></div>
     <div id="hm-range-hint">${t('자치구', 'Districts')} ${q.stations}/25　·　${t('표준편차', 'SD')} ${f(q.spread)} µg/m³</div>
     ${
       done
         ? scorecard(game, t)
         : `<div id="hm-guess">
      <div class="hm-air-row"><span>${t('내 예측 범위', 'My range')}</span><b id="hm-range-band"></b></div>
      ${slider('range-center', t('예상 농도', 'Centre'), Math.max(0, q.mean - 12).toFixed(2), (q.mean + 12).toFixed(2), 0.01, q.mean)}
      ${slider('range-radius', t('예측 반경 ±', 'Radius ±'), 0, 15, 0.01, 2)}
     </div>`
     }
     <button class="hm-go" id="hm-range-action" type="button" data-hm="${!done ? 'range-check' : more ? 'range-next' : 'range-play'}">
        ${!done ? t('실측값 열기', 'Reveal reading') : more ? t('다음 문제', 'Next hour') : t('다시 5회 도전', 'Play five more')}</button>
     ${done ? `<button class="hm-secondary" type="button" data-hm="range-csv">${t(game.log.length + '회 결과 저장', 'Save results (' + game.log.length + ')')} · CSV</button>` : ''}
     <p>${t('목표는 5번 중 4번 포함입니다. 점수는 구간 폭에 빗나간 거리의 10배를 더합니다. 낮을수록 좋습니다.', 'Aim to cover four of five readings. Score is width plus ten times the distance outside. Lower is better.')}</p>
     <div class="hm-range-room">
       <b>${t('지금 이 집에서 60분이라면', 'One hour in this home')}</b>
       <p>${t('현재 실내', 'Indoor now')} ${f(room.indoor)} µg/m³　·　${t('호흡', 'Breathing')} ${f(room.ventilation)} L/min</p>
       <div id="hm-range-effect"></div>
       ${slider('range-window', t('창문 열림', 'Window'), 0, 100, 1, room.opening)}
       ${slider('cadr', t('청정 공기', 'Clean air'), 0, 600, 1, room.cadr)}
       <div class="hm-air-choice">
       ${[0, 150, 300, 600].map((v) => `<button type="button" data-hm="filter-preset" data-cadr="${v}">${v || t('끄기', 'Off')}</button>`).join('')}</div>
       ${S.HomeParticleView.lenses(t, flat)}
       <button type="submit" class="hm-secondary">${t('창문과 청정기만 집에 적용', 'Apply window and filter only')}</button>
       <p>${t('외기와 호흡량이 한 시간 일정하다고 가정한 계산입니다. 들숨은 침착량과 다릅니다. 집의 시각과 실외 설정은 바뀌지 않습니다.', 'Simulation with constant outdoor air and breathing. Inhaled mass excludes any estimate of deposition. The clock and outdoor setting stay unchanged.')}</p>
     </div>
     <p>${t('서울 2020~23년 평가 자료 1,237시간 중 서로 다른 날짜 5개를 고릅니다. 모형은 2018년 자료로 학습하고 2019년에 폭을 맞췄습니다. 실측값은 실외 농도뿐입니다.', 'Five separate dates from 1,237 held-out Seoul hours in 2020–23. The model was fitted in 2018 and calibrated in 2019. Only outdoor readings are observed.')}</p>
     <button type="button" class="hm-game-link" data-hm="device">${t('게임 종료 · 청정기 설정으로', 'End game · Back to purifier')}</button>
     <p class="hm-range-links">${S.WorldView.research(t, 'outdoor')}
       ${t('서울 구별 관측을 시간별로 집계했습니다.', 'Hourly aggregates of district readings.')} Kim et al. (2026) · DOI 10.17632/3nh4pb398r.2 · CC BY 4.0 (creativecommons.org/licenses/by/4.0/).</p>
    </div></div></form>`;
  }
  function scorecard(game, t) {
    const { actual, user, model } = game.result;
    const players = [
      ['user', t('나', 'You')],
      ['model', t('모형', 'Model')],
    ];
    const sum = (key) => game.log.reduce((v, r) => v + r[key].score, 0);
    const inside = (key) => game.log.filter((r) => r.actual >= r[key].low && r.actual <= r[key].high).length;
    return `<div id="hm-range-score" role="status" tabindex="-1">
     <div class="hm-air-row"><strong>${t('실측', 'Observed')} ${f(actual)} µg/m³</strong>
     <b>${Math.abs(user.score - model.score) < 1e-8 ? t('무승부', 'Tie') : user.score < model.score ? t('내가 이김', 'You win') : t('모형이 이김', 'Model wins')}</b></div>
     <table><thead><tr><th></th><th>${t('범위', 'Range')}</th><th>${t('점수', 'Score')}</th><th>${t('누적', 'Total')}</th></tr></thead>
     <tbody>${players.map(([key, name]) => `<tr><th scope="row">${name}</th><td>${span(game.result[key])}</td><td>${f(game.result[key].score)}</td><td>${f(sum(key))}</td></tr>`).join('')}</tbody></table>
     <div class="hm-air-row"><span>${t('누적 포함', 'Inside')}</span>
       ${players.map(([key, name]) => `<b>${name} ${inside(key)}/${game.log.length}</b>`).join('')}</div>
    ${game.log.length === R.rounds ? `<strong class="hm-range-final">${t('최종 결과', 'Final')} · ${Math.abs(sum('model') - sum('user')) < 1e-8 ? t('무승부', 'Tie') : sum('model') > sum('user') ? t('나의 승리', 'You win') : t('모형의 승리', 'Model wins')}</strong>` : ''}
    </div>`;
  }
  function graph(q, user, done, t) {
    const lo = Math.min(q.previous, q.mean, user.low, done?.actual ?? q.mean, done?.model.low ?? q.mean) - 1;
    const hi =
      Math.max(q.previous, q.mean, user.high, done?.actual ?? q.mean, done?.model.high ?? q.mean) + 1;
    const y = (x) => 56 - (48 * (x - lo)) / (hi - lo);
    const a = y(q.previous),
      b = y(q.mean),
      c = y(user.high),
      h = y(user.low) - c;
    const bar = (x, band, color) =>
      `<rect x="${x - 14}" width="28" y="${y(band.high)}" height="${Math.max(1, y(band.low) - y(band.high))}" rx="3" fill="${color}" fill-opacity=".26" stroke="${color}"/>`;
    const recent = done ? f(done.actual) : '?';
    const values = [f(q.previous), f(q.mean), recent];
    return `<div class="hm-range-values">${values.map((v, i) => `<div>${clock(q, 2 - i)}<strong>${v}</strong></div>`).join('')}</div>
    <svg viewBox="0 0 300 64" aria-hidden="true">
    <path d="M0 16H300 M0 32H300 M0 48H300" stroke="#acc9ce" opacity=".16" stroke-dasharray="3 4"/>
    <path d="M50 ${a}L150 ${b}" stroke="#d5e9eb" stroke-width="2"/>
    <path d="M150 ${b}L250 ${done ? y(done.actual) : c + h / 2}" stroke="#ffd393" stroke-width="2" stroke-dasharray="4 4"/>
    <circle cx="50" cy="${a}" r="4" fill="#d5e9eb"/><circle cx="150" cy="${b}" r="4" fill="#d5e9eb"/>
    ${bar(done ? 233 : 250, user, '#8bf6d5')}
    ${done ? bar(267, done.model, '#83bffe') + `<path stroke="#ffd393" stroke-width="2.5" d="M212 ${y(done.actual)}h76"/><circle cx="250" cy="${y(done.actual)}" r="4" fill="#ffd393"/>` : ''}</svg>
    ${done ? `<div class="hm-range-key"><span>▥ ${t('내 범위', 'Your band')}</span><span>▥ ${t('모형', 'Model')}</span><span>● ${t('실측', 'Observed')}</span></div>` : ''}`;
  }
  function effect(room, band, done, t) {
    const pair = (name, a, b, fmt, u) =>
      `<div class="hm-air-row"><span>${name}</span><b>${fmt(a)}${b === null ? '' : ' – ' + fmt(b)} ${u}</b></div>`;
    const a = R.replay(room, done ? done.actual : band.low),
      b = done ? null : R.replay(room, band.high);
    const alt = room.cadr ? 0 : 300;
    return (
      `<small>${done ? t('실측 외기로 계산', 'Using observed outdoors') : t('내 예측 범위로 계산', 'Using your band')}</small>` +
      pair(t('실내 농도', 'Indoor'), a.indoor, b?.indoor ?? null, f, 'µg/m³') +
      pair(t('들숨 누적', 'Inhaled'), a.inspired, b?.inspired ?? null, (x) => x.toFixed(3), 'µg') +
      (done
        ? pair(
            alt ? '300 m³/h' : t('끌 때', 'Filter off'),
            R.replay({ ...room, cadr: alt }, done.actual).inspired,
            null,
            (x) => x.toFixed(3),
            'µg',
          )
        : '')
    );
  }
  function start(day, stamp, cadr) {
    const game = R.create(stamp);
    return {
      game,
      room: {
        indoor: S.HomeParticles.read(day).indoor,
        ventilation: day.run.data.ventilation[day.at],
        maxAch: day.maxAch,
        opening: day.opening,
        cadr: cadr ?? day.cadr,
      },
    };
  }
  function connect($) {
    const guess = $('guess');
    if (!guess) return;
    for (const value of guess.querySelectorAll('[data-paired]')) {
      const slider = $(value.dataset.paired);
      slider.addEventListener('input', () => (value.value = f(slider.valueAsNumber)));
      value.addEventListener('input', () => {
        if (value.validity.valid) slider.value = value.value;
      });
      // Enter in a numeric guess must not submit the home settings form.
      value.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          value.reportValidity();
        }
      });
    }
  }
  function update($, study, t) {
    const { game, room } = study;
    function read(id, fmt, unit) {
      const el = $(id),
        v = el.valueAsNumber,
        msg = fmt(v) + unit;
      const out = $(id + '-out');
      if (!out.dataset.paired) out.textContent = msg;
      el.setAttribute('aria-valuetext', msg);
      return v;
    }
    room.opening = read('range-window', String, '%');
    room.cadr = read('cadr', String, ' m³/h');
    const q = game.current,
      done = game.result;
    if (done) done.room = { ...room };
    const band = done?.user ?? R.range(read('range-center', f, ''), read('range-radius', f, ''));
    study.band = band;
    if (!done) $('range-band').textContent = span(band);
    for (const el of $('range').querySelectorAll('[data-cadr]'))
      el.setAttribute('aria-pressed', String(+el.dataset.cadr === room.cadr));
    $('range-graph').innerHTML = graph(q, band, done, t);
    $('range-effect').innerHTML = effect(room, band, done, t);
    return {
      cadr: room.cadr,
      indoor: room.indoor,
      range: [clock(q), q.previous, q.mean, band.low, band.high, done?.actual, room.cadr],
    };
  }
  // Draw directly into the instrument's texture. The unobserved value stays
  // out of all scales until the user locks in the answer.
  function draw(data, { g, text, dot, rect, mint, amber, slate, snow }) {
    const [label, previous, mean, low, high, actual, cadr] = data;
    const lo = Math.min(previous, mean, low, actual ?? mean) - 1;
    const hi = Math.max(previous, mean, high, actual ?? mean) + 1;
    const y = (x) => 733 - (119 * (x - lo)) / (hi - lo);
    g.save();
    rect(0, 512, 512, 288, '#0b1920');
    text('SEOUL  /  PM₂.₅', 27, 589, 25, slate);
    text(cadr ? String(cadr) : 'OFF', 334, 589, 23, cadr ? mint : slate, 600, 'right');
    text(label, 484, 589, 30, amber, 500, 'right');
    for (const row of [624, 669, 714]) rect(29, row, 454, 2, '#273e47');
    rect(371, y(high), 95, Math.max(3, y(low) - y(high)), '#205851');
    rect(371, y(high), 95, 3, mint);
    rect(371, y(low), 95, 3, mint);
    g.lineWidth = 5;
    g.strokeStyle = snow;
    g.beginPath();
    g.moveTo(82, y(previous));
    g.lineTo(249, y(mean));
    g.stroke();
    dot(82, y(previous), 9, snow);
    dot(249, y(mean), 9, snow);
    if (actual != null) {
      g.strokeStyle = amber;
      g.setLineDash([9, 8]);
      g.beginPath();
      g.moveTo(249, y(mean));
      g.lineTo(417, y(actual));
      g.stroke();
      dot(417, y(actual), 11, amber);
    } else text('?', 417, y((low + high) / 2) + 14, 42, amber, 700, 'center');
    [previous, mean, actual].forEach((v, i) =>
      text(v == null ? 'NEXT' : f(v), 82 + 167 * i, 773, 34, i === 2 ? amber : snow, 600, 'center'),
    );
    g.restore();
  }
  S.HomeRangeView = Object.freeze({ form, update, start, draw, connect });
})(globalThis);
