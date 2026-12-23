/* Forecast-only meal labels on the same absolute clock as the house.
 * Jump and compare whole minutes without changing the proposed actions. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    I = S.HomeIntake,
    J = S.HomeJourney;
  const f = (x, d = 2) => Number(x.toFixed(d));
  function markup(t, btn, flat) {
    const icon = S.WorldView.icon,
      b = (id, label, body = label, extra = '') => btn('food-' + id, label, body, extra);
    return `<aside id="hm-journey-food" hidden aria-label="${t('섭취량 추적', 'Intake trace')}">
      <div class="hi-ribbon">
        <b>${t('한입의 이동', 'Follow a bite')}</b><span id="hi-clock"></span>
        ${b('more', t('흡수량 비교와 세부 수치 보기', 'Show comparison and details'), icon('down', 16), 'hidden')}
        ${b('save', t('선택한 섭취량 기록 저장', 'Export portion history'), 'CSV')}
        ${b('close', t('섭취량 추적 닫기', 'Close intake trace'), icon('close', 15))}
      </div>
      <div class="hi-choose">
        <select id="hi-dish" aria-label="${t('섭취 시각과 음식', 'Intake time and food')}"></select>
        <select id="hi-unit" aria-label="${t('한입 또는 섭취한 1분 선택', 'Select bite or intake minute')}"></select>
      </div>
      <div id="hi-sum"></div>
      <div class="hi-places" role="group" aria-label="${t('선택한 가용 탄수화물의 위치', 'Selected available carbohydrate')}">
      ${[t('위', 'Stomach'), t('소장', 'Intestine'), t('누적 흡수', 'Absorbed')].map((label, i) => `<div><span><i></i>${label}</span><strong id="hi-qty-${i}"></strong></div>`).join('')}
      </div>
      <div id="hi-plot">
        <svg viewBox="0 0 300 88" preserveAspectRatio="none" aria-hidden="true">
          <path id="hi-gastric"/><path id="hi-small"/><path id="hi-absorbed"/>
          <path class="hi-axis" d="M0 22H300M0 44H300M0 66H300"/>
          <path id="hi-curve"/><path id="hi-other"/>
          <path id="hi-at"/><circle id="hi-dot" r="3.3"/>
        </svg>
        <input id="hi-t" type="range" min="0" step="1" aria-label="${t('소화 시각으로 이동', 'Seek a digestion minute')}">
      </div>
      <div class="hi-scale"><span id="hi-begin"></span><span id="hi-pending"></span><span id="hi-end"></span></div>
      <div id="hi-match">
        <div class="hi-versus"><label for="hi-compare">${t('흡수량 비교', 'Compare uptake')}</label><select id="hi-compare"></select>
          ${b('swap', t('두 구간 바꾸기', 'Swap selections'), icon('swap', 15))}</div>
        <div id="hi-delta"></div>
      </div>
      <div class="hi-jumps">
       ${b('start', t('이 부분을 먹기 시작한 시각', 'Start of this portion'), t('섭취 시작', 'Start'))}
       ${b('peak', t('계획 안에서 유입 속도가 가장 높을 때', 'Peak appearance in the plan'), t('최대 유입', 'Peak rate'))}
       ${b('hour', t('식사를 마친 지 한 시간', 'One hour after the meal'), t('식후 1시간', 'Meal +1 h'))}
       ${b('void', t('식사 후 첫 검체를 별도로 열기', 'First sample after the meal'), icon('water', 14) + t('검체', 'Sample'))}
      </div>
      ${b('gas-open', t('위 수축 연구 재생', 'Play the gastric motion study'), icon('play', 14) + t('위 수축 · 세 단면', 'Stomach wave · 3 slices') + icon('right', 14), 'aria-controls="hg-study"')}
      <div class="hi-detail">
        <div><span>${t('위 · 고형 / 액상', 'Stomach · Solid / liquid')}</span><strong id="hi-pools"></strong></div>
        <div><span>${t('누적 전신 순환 유입', 'Cumulative appearance')}</span><strong id="hi-systemic"></strong></div>
        <div><span>${t('현재 유입 속도', 'Appearance rate')}</span><strong id="hi-rate"></strong></div>
      </div>
      <small id="hi-note">${t('1분 간격으로 모의한 가용 탄수화물입니다. 흡수량의 80%가 전신 순환에 들어간다고 가정합니다. 혈당과 요당은 전신 기준입니다.', 'One-minute model of available carbs. Assumes 80% of uptake enters circulation. Blood and urine glucose describe the whole body.')}</small>
      ${S.HomeGastricView.markup(t, b, icon, flat)}
    </aside>`;
  }
  function create({
    track,
    items,
    el,
    panel,
    button,
    t,
    save,
    flat,
    seek,
    layer,
    clock,
    pause,
    redraw,
    urine,
  }) {
    if (!items.length) return null;
    const pane = el('food');
    const $ = (k) => pane.querySelector('#hi-' + k),
      b = (k) => button('food-' + k);
    const first = track.start.at,
      last = track.day.at;
    const slider = $('t'),
      menu = $('dish'),
      unit = $('unit'),
      compare = $('compare');
    let meal,
      main,
      other,
      sample,
      previous = -1;
    const rows = new Map();
    const gastric = S.HomeGastricView.create({
      pane,
      b,
      t,
      flat,
      pause,
      redraw,
      save,
      icon: S.WorldView.icon,
    });
    // Leave the title and a way back in reach when the panel scrolls.
    function measure() {
      if (pane.hidden || gastric.active) return;
      const more = b('more');
      const end = pane.scrollHeight - pane.clientHeight;
      more.hidden = end < 2;
      const back = end > 1 && pane.scrollTop >= end - 1;
      const label = back
        ? t('그래프로 돌아가기', 'Back to chart')
        : t('흡수량 비교와 세부 수치 보기', 'Show comparison and details');
      more.dataset.back = back;
      more.title = label;
      more.setAttribute('aria-label', label);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    observer.observe($('match'));
    observer.observe($('sum'));
    pane.addEventListener('scroll', measure);
    function name(m) {
      const foods =
        m.source.items?.map((x) => t(...S.Foods.record(x.id).name)).join(' + ') || t('탄수화물', 'Carbs');
      return clock(m.start) + ' · ' + foods + (m.resumed ? t(' · 이어 먹기', ' · Resumed') : '');
    }
    items.forEach((m, i) => menu.add(new Option(name(m), String(i))));
    slider.min = first;
    slider.max = last;
    $('begin').textContent = clock(first);
    $('end').textContent = clock(last);
    const gram = (x) => f(x) + ' g';
    const position = (n) => (300 * (n - first)) / (last - first);
    const moment = (n) => J.seek(track, Math.min(last, Math.max(first, n)));
    const say = (k, s) => {
      if ($(k).textContent !== s) $(k).textContent = s;
    };
    const limit = () => Math.max(main.mass, other?.mass || 0);
    const line = (key, row) =>
      Array.from({ length: last - first + 1 }, (_, i) => {
        const at = i + first;
        return f(position(at), 3) + ',' + f(88 * (1 - key(row.row, at) / limit()), 3);
      }).join('L');
    function chart() {
      const absorbed = (r, i) => r.absorbed[i];
      const fill = (key, path) => $(key).setAttribute('d', 'M' + line(path, main) + 'L300,88H0Z');
      fill('gastric', (r, i) => r.consumed[i]);
      fill('small', (r, i) => r.absorbed[i] + r.intestine[i]);
      fill('absorbed', absorbed);
      $('curve').setAttribute('d', 'M' + line(absorbed, main));
      $('other').setAttribute('d', other ? 'M' + line(absorbed, other) : '');
    }
    function row(i) {
      if (!rows.has(i)) {
        if (rows.size >= 5) rows.delete(rows.keys().next().value);
        rows.set(i, I.inspect(track, meal, i));
      }
      return rows.get(i);
    }
    const label = (i) => (meal.pieces ? t('한입 ', 'Bite ') + i : i + t('분째', ' min'));

    function select(a, both) {
      main = row(a);
      other = meal.count > 1 ? row(both === a ? (a === 1 ? meal.count : 1) : both) : null;
      unit.value = a;
      compare.value = other?.number ?? 1;
      for (const opt of compare.options) opt.disabled = +opt.value === a;
      $('match').hidden = !other;
      Object.assign(pane.dataset, {
        meal: meal.index + 1,
        number: a,
        total: meal.count,
        comparison: other?.number ?? '',
        available: main.mass,
        peak: main.peak,
      });
      say(
        'sum',
        [
          main.amount == null ? '' : gram(main.amount),
          main.sugars == null ? '' : t('당류 ', 'Sugars ') + gram(main.sugars),
          t('가용 탄수화물 ', 'Available carbs ') + gram(main.mass),
        ]
          .filter(Boolean)
          .join(' · '),
      );
      sample = track.day.run.samples.find((s) => s.at >= Math.max(meal.end, first) && s.at < last);
      b('void').hidden = !sample;
      b('hour').disabled = meal.end + 60 > last || meal.end + 60 < first;
      b('start').disabled = main.begins < first;
      b('peak').disabled = main.peak < first;
      chart();
      previous = -1;
      measure();
      pause();
      redraw();
    }
    function pick(index, which = 1) {
      rows.clear();
      meal = items[index];
      menu.value = index;
      unit.replaceChildren();
      compare.replaceChildren();
      pane.querySelector('.hi-ribbon b').textContent = meal.pieces
        ? t('한입 추적', 'Follow a bite')
        : t('1분 섭취량', 'One minute of intake');
      for (let i = 1; i <= meal.count; i++) {
        const text = label(i) + (meal.pieces ? ' / ' + meal.count : '');
        unit.add(new Option(text, String(i)));
        compare.add(new Option(text, String(i)));
      }
      select(which, which === 1 ? meal.count : 1);
    }
    function draw(frame) {
      if (pane.hidden) return;
      gastric.draw();
      if (previous === frame.at) return;
      const at = frame.at;
      previous = at;
      const q = main.read(at);
      Object.assign(pane.dataset, {
        at,
        stomach: q.stomach,
        intestine: q.intestine,
        absorbed: q.absorbed,
        systemic: q.systemic,
        rate: q.rate,
      });
      slider.value = at;
      say('clock', clock(at));
      say(
        'pending',
        q.pending > 1e-8 ? t('섭취 전 ', 'To eat ') + gram(q.pending) : t('섭취 완료', 'Intake complete'),
      );
      for (const [i, v] of [q.stomach, q.intestine, q.absorbed].entries())
        say('qty-' + i, v.toFixed(2) + ' g');
      say('pools', f(q.solid) + ' / ' + gram(q.liquid));
      say('systemic', gram(q.systemic));
      say('rate', f(q.rate, 1) + ' mg/min');
      const x = f(position(at), 3);
      $('at').setAttribute('d', 'M' + x + ' 0V88');
      $('dot').setAttribute('cx', x);
      $('dot').setAttribute('cy', 88 * (1 - q.absorbed / limit()));
      slider.setAttribute(
        'aria-valuetext',
        clock(at) +
          t(' · 위 ', ' · Stomach ') +
          gram(q.stomach) +
          t(' · 소장 ', ' · Intestine ') +
          gram(q.intestine) +
          t(' · 흡수 ', ' · Uptake ') +
          gram(q.absorbed),
      );
      if (other) {
        const value = other.read(at).absorbed;
        const delta = f(q.absorbed - value);
        say(
          'delta',
          t('비교 ', 'Other ') +
            gram(value) +
            t(' · 흡수량 차이 ', ' · Difference ') +
            (delta > 0 ? '+' : '') +
            gram(delta),
        );
      }
    }
    function close(focus = false) {
      if (pane.hidden) return;
      gastric.close();
      pane.hidden = true;
      panel.dataset.tracing = 'false';
      delete panel.dataset.intake;
      b('open').setAttribute('aria-expanded', 'false');
      if (focus) b('open').focus({ preventScroll: true });
      redraw();
    }
    function open(which) {
      pane.hidden = false;
      pane.scrollTop = 0;
      panel.dataset.tracing = 'true';
      panel.dataset.intake = 'true';
      b('open').setAttribute('aria-expanded', 'true');
      if (!main) {
        const { index, number } = which ?? I.selection(items, first);
        pick(index, number);
      }
      if (!flat) layer('3');
      if (which) {
        const at = Math.min(last, Math.max(first, meal.end + 60));
        seek(moment(at));
      } else pause();
      previous = -1;
      unit.focus({ preventScroll: true });
      redraw();
    }
    function click(key) {
      if (key === 'food-open') return pane.hidden ? open() : close(true);
      if (pane.hidden) return;
      if (key.startsWith('food-gas-')) return gastric.click(key.slice('food-gas-'.length));
      switch (key) {
        case 'food-more':
          pane.scrollTop = b('more').dataset.back === 'true' ? 0 : pane.scrollHeight;
          break;
        case 'food-close':
          close(true);
          break;
        case 'food-start':
          seek(moment(main.begins));
          break;
        case 'food-peak':
          seek(moment(main.peak));
          break;
        case 'food-hour':
          seek(moment(meal.end + 60));
          break;
        case 'food-save':
          save(I.csv(track, main, other, clock), 'home-intake.csv');
          break;
        case 'food-swap':
          if (other) select(other.number, main.number);
          break;
        case 'food-void':
          if (sample) {
            close();
            urine(sample.at);
          }
          break;
      }
    }
    function apply(section) {
      if (pane.hidden || section.mode !== 3) return;
      if (gastric.active) return gastric.apply(section);
      section.transit = main.read(previous).signal;
      section.intake = true;
    }
    menu.addEventListener('change', () => pick(+menu.value));
    unit.addEventListener('change', () => select(+unit.value, other?.number ?? 1));
    compare.addEventListener('change', () => select(main.number, +compare.value));
    slider.addEventListener('input', () => seek(moment(slider.valueAsNumber)));
    return {
      draw,
      open,
      close,
      click,
      apply,
      gastric,
      dispose: () => observer.disconnect(),
      get visible() {
        return !pane.hidden;
      },
    };
  }
  S.HomeIntakeView = Object.freeze({ markup, create });
})(globalThis);
