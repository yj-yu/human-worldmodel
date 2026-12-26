(function (S) {
  'use strict';
  const D = S.BloodCurveData,
    C = S.BloodCurve,
    Q = S.BloodCurveChart;
  const { names, options, minute, fmt, delta } = S.BloodCurveView;
  // Synthetic example in working assay units, independent of all participant rows.
  const example = () =>
    [
      [97, 6, 12],
      [99, 7, 11],
      [101, 8, 10],
      [176, 53, 35],
      [193, 109, 24],
      [154, 68, 17],
      [137, 51, 15],
    ].map((row) => row.map(String));
  function create(root, t, params, download) {
    const view = root.querySelector('#br-curve');
    const el = (id) => view.querySelector('#bc-' + id);
    const button = (key) => view.querySelector('[data-bc="' + key + '"]');
    const labels = names(t),
      choices = options(t);
    const unit = (x, j) => fmt(x) + ' ' + D.units[j];
    const stamp = (x) => minute(t, x);
    const slide = el('slide'),
      base = el('baseline'),
      compare = el('compare'),
      band = el('band'),
      reveal = el('reveal'),
      svg = el('plot');
    const inputs = Array.from(view.querySelectorAll('[data-draw]'));
    const edits = inputs.map((field) => [field, +field.dataset.draw, +field.dataset.marker]);
    const stampNow = () => D.times[last];
    const csv = root.querySelector('[data-br="csv"]');
    let last = [30, 60, 90].includes(params.curve) ? D.times.indexOf(params.curve) : 4,
      target = 120;
    let readings = example(),
      row = last,
      selected = 0,
      marker = 0,
      state,
      disposed = false;
    let promptIssue = !!params.badCurve,
      showBands = !!params.bands;
    const bx = (id) => view.querySelector('#bx-' + id);
    const calibrated = S.BloodBandsView.create(view, t, update);
    function csvLabel() {
      return showBands ? t('혈액 범위 CSV', 'Blood interval CSV') : t('혈액 곡선 CSV', 'Blood curve CSV');
    }
    const value = (s) => {
      const n = /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s.trim()) ? Number(s) : NaN;
      return n >= 0.01 && n <= 10000 ? n : NaN;
    };
    function used(i) {
      return i >= (base.value === 'mean' ? 0 : 2) && i <= last;
    }
    function shown(i) {
      return used(i) || (reveal.checked && i > last);
    }
    const limits = (i, j) => (showBands ? S.BloodBandsData : D).cuts.map((table) => table[i][j]);
    // Round slider endpoints inwards at the same precision as edits. Keep
    // the unrounded training quantiles for checking a manually entered value.
    function track(i, j) {
      const [lo, hi] = limits(i, j);
      return [Math.ceil(lo * 100) / 100, Math.floor(hi * 100) / 100];
    }
    function focus(i, j) {
      row = i;
      selected = j;
      const active = el('in' + i + j);
      for (const input of inputs) input.classList.toggle('bc-focus', input === active);
      const [lo, hi] = track(i, j);
      const n = value(readings[i][j]);
      el('label').textContent = stamp(D.times[i]) + ' · ' + labels[j];
      el('span').textContent = lo + ' – ' + hi + ' ' + D.units[j];
      slide.value = String(Number.isFinite(n) ? Math.round((1000 * (n - lo)) / (hi - lo)) : 500);
      slide.setAttribute('aria-valuetext', Number.isFinite(n) ? unit(n, j) : '—');
    }
    function arrange() {
      view.dataset.bands = String(showBands);
      bx('view').hidden = !showBands;
      button('standard').setAttribute('aria-pressed', String(!showBands));
      button('bands').setAttribute('aria-pressed', String(showBands));
      const q = S.BloodBandsData;
      bx('count').textContent = showBands
        ? t('학습 ' + q.train + '명 · 보정 ' + q.cal + '명', 'Fit ' + q.train + ' · calibrate ' + q.cal)
        : t('학습 ' + D.n + '명', 'Fit ' + D.n);
      if (!view.hidden) csv.setAttribute('aria-label', csvLabel());
      for (const i of D.times.keys()) {
        el('row' + i).hidden = !shown(i);
        el('row' + i).dataset.kind = i > last ? 'test' : i === last ? 'last' : 'seen';
      }
      for (const [field, i, j] of edits) {
        field.disabled = !shown(i);
        const text = shown(i) ? readings[i][j] : '';
        if (field.value !== text) field.value = text;
      }
      el('average').hidden = base.value !== 'mean';
      if (!shown(row)) row = last;
      el('later').hidden = !reveal.checked;
      if (target <= stampNow()) target = 120;
      for (const n of [30, 60, 90]) button('at' + n).setAttribute('aria-pressed', String(n === stampNow()));
      for (const n of [60, 90, 120]) {
        button('to' + n).disabled = n <= stampNow();
        button('to' + n).setAttribute('aria-pressed', String(n === target));
      }
      for (const j of labels.keys()) button('look' + j).setAttribute('aria-pressed', String(j === marker));
      view.dataset.origin = String(stampNow());
      view.dataset.target = String(target);
      view.dataset.marker = D.markers[marker];
      focus(row, selected);
    }
    function redraw() {
      if (disposed || view.hidden || showBands || !state || root.dataset.mode !== '3') return;
      Q.plot(svg, t, state.h, marker, target, compare.value, band.checked, state.answers);
    }
    const watch = new ResizeObserver(redraw);
    watch.observe(svg);
    function why(h) {
      const q = C.terms(h, target, marker);
      const newValue = C.point(h.current, 'joint', target, marker).level;
      const change = newValue - q.reference;
      const time = h.earlier ? stamp(h.earlier.origin) : t('집단 기하평균', 'Training mean');
      el('change').textContent = h.earlier
        ? t(time + ' 예측에서 달라진 값', 'Revision since ' + time)
        : t('기하평균과의 차이', 'From geometric mean');
      el('revised').textContent = delta(change) + ' ' + D.units[marker];
      const range = Math.max(...q.parts.map(Math.abs), 0.0001);
      el('bars').innerHTML = labels
        .map((name, k) => {
          const v = q.parts[k],
            width = (49 * Math.abs(v)) / range;
          const value = Math.abs(v) < 0.00005 ? '0' : (v < 0 ? '−' : '+') + Math.abs(v).toFixed(4);
          return `<div><span>${name}</span><div><i style="${v < 0 ? 'right' : 'left'}:50%;width:${width}%" data-negative="${v < 0}"></i></div><b>${value}</b></div>`;
        })
        .join('');
      if (h.earlier) {
        const k = q.parts.map(Math.abs).indexOf(Math.max(...q.parts.map(Math.abs)));
        const q0 = fmt(h.earlier.predictions.joint[0][k]),
          q1 = unit(h.current.seen.at(-1)[k], k);
        el('insight').textContent =
          range <= 0.0001
            ? t('새 입력이 예측을 거의 바꾸지 않았습니다.', 'The new draw hardly changed the forecast.')
            : t(
                `로그 변화에 가장 크게 반영된 값은 ${stamp(stampNow())} ${labels[k]}입니다. 예상 ${q0} → 입력 ${q1}.`,
                `Largest log term · ${labels[k]} at ${stamp(stampNow())}. Expected ${q0} → entered ${q1}.`,
              );
      } else
        el('insight').textContent = t(
          '공복과 30분 입력이 기하평균에서 예측을 움직인 양입니다. 단위는 로그 비율입니다.',
          'Log-ratio terms from fasting and 30 min, relative to the training geometric mean.',
        );
    }
    function cards(h) {
      for (const j of labels.keys()) {
        const x = h ? C.point(h.current, 'joint', target, j) : null;
        el('level' + j).textContent = x ? fmt(x.level) : '—';
        el('mini' + j).innerHTML = h ? Q.shape(h.current, j) : '';
        button('look' + j).setAttribute(
          'aria-label',
          labels[j] + ' · ' + stamp(target) + ' · ' + (x ? unit(x.level, j) : '—'),
        );
      }
    }
    function result() {
      const { h, answers } = state;
      const { current, earlier } = h;
      const key = compare.value;
      const a = C.point(current, 'joint', target, marker),
        b = C.point(current, key, target, marker);
      const ref = C.terms(h, target, marker).reference;
      const origin = earlier
        ? stamp(earlier.origin) + t(' 예측', ' forecast')
        : t('기하평균', 'Train geo. mean');
      el('metric').textContent = labels[marker] + ' · ' + D.units[marker];
      el('joint').textContent = fmt(a.level);
      el('other').textContent = choices[key];
      el('comp').textContent = fmt(b.level);
      el('prev').textContent = fmt(ref);
      el('reference').textContent = origin;
      el('key').textContent = choices[key];
      el('past').hidden = !earlier;
      el('past').textContent = origin;
      const score = fmt(a.mae) + ' / ' + unit(b.mae, marker);
      el('mae').textContent =
        t('평균 절대 오차 · 세 지표 / 비교', 'MAE · joint / comparison') + '   ' + score;
      el('bound').hidden = !band.checked;
      if (band.checked)
        el('bound').textContent =
          t('세 지표 · 로그 잔차 10~90백분위', 'Joint · log residuals p10–90') +
          '   ' +
          fmt(a.band[0]) +
          ' – ' +
          unit(a.band[1], marker);
      for (const id of ['truth', 'diff', 'answer']) el(id).hidden = !answers.length;
      if (answers.length) {
        const held = answers[D.times.indexOf(target) - last - 1][marker];
        el('actual').textContent = fmt(held);
        el('diff').textContent =
          t('가상 예시 절대 오차 · 세 지표 / 비교', 'Example absolute error · joint / comparison') +
          '   ' +
          fmt(Math.abs(a.level - held)) +
          ' / ' +
          unit(Math.abs(b.level - held), marker);
      } else for (const id of ['actual', 'diff']) el(id).textContent = '';
      why(h);
      redraw();
    }
    function update() {
      arrange();
      state = null;
      let bad = false,
        outsiders = 0;
      const values = readings.map((row) => row.map(value));
      for (const [field, i, j] of edits) {
        const n = values[i][j],
          invalid = shown(i) && !Number.isFinite(n);
        const [lo, hi] = limits(i, j);
        const outside = used(i) && (n < lo || n > hi);
        field.setAttribute('aria-invalid', String(invalid));
        field.dataset.far = String(outside);
        if (invalid) bad = true;
        if (outside) outsiders++;
      }
      if (!bad) {
        const raw = values.slice(0, last + 1);
        const answers = reveal.checked ? values.slice(last + 1) : [];
        const h = showBands ? null : C.history(raw, base.value);
        state = { h, raw, answers };
      }
      for (const j of labels.keys())
        el('b' + j).textContent = state
          ? fmt(base.value === 'mean' ? (values[0][j] + values[1][j] + values[2][j]) / 3 : values[2][j])
          : '—';
      if (!showBands) cards(state?.h);
      el('invalid').hidden = !bad;
      el('invalid').textContent = bad
        ? t(
            '표시된 수치를 0.01~10,000 사이로 입력하세요. 계산과 CSV가 일시 중지되었습니다.',
            'Enter values between 0.01 and 10,000. Estimates and CSV are paused.',
          )
        : '';
      el('display').hidden = bad;
      el('why').hidden = bad;
      if (!view.hidden) csv.disabled = bad;
      view.dataset.ready = String(!bad);
      el('note').dataset.warn = String(outsiders > 0 || promptIssue || bad);
      el('note').textContent = bad
        ? t(
            '잘못된 칸을 확인하세요. 단위는 표 위에 있습니다.',
            'Check highlighted cells and the units above.',
          )
        : promptIssue && showBands
          ? t(
              '시간을 30분, 60분, 90분 중에서 고르세요. 예시로 엽니다.',
              'Try “blood bands 60 min”. Showing an example.',
            )
          : promptIssue
            ? t(
                '“혈액 곡선 60분”처럼 입력하세요. 가상 예시를 엽니다.',
                'Try “blood curve 60 min”. Showing an example.',
              )
            : outsiders
              ? t(
                  `입력 ${outsiders}개가 학습 자료의 5~95백분위 밖입니다. 해석에 주의하세요.`,
                  `${outsiders} reading(s) outside training percentiles 5–95. Interpret with care.`,
                )
              : t(
                  '숫자를 눌러 입력하거나 조절하세요. 슬라이더는 학습 자료의 5~95백분위입니다.',
                  'Edit any value. Slider limits are training percentiles 5–95.',
                );
      if (showBands) calibrated.render(state, base.value, marker, el('invalid').textContent);
      else if (state) result();
    }
    view.addEventListener('click', (e) => {
      const key = e.target.closest('[data-bc]')?.dataset.bc;
      const when = e.target.closest('[data-target]')?.dataset.target;
      const focusMarker = e.target.closest('[data-bx-marker]')?.dataset.bxMarker;
      if (when && e.target.closest('#bc-plot')) target = +when;
      else if (focusMarker != null) {
        marker = selected = Number(focusMarker);
        row = last;
      } else if (!key) return;
      else if (key === 'bands' || key === 'standard') showBands = key === 'bands';
      else if (key === 'reset') {
        calibrated.reset();
        readings = example();
        last = row = 4;
        marker = selected = 0;
        target = 120;
        base.value = 'mean';
        compare.value = 'own';
        reveal.checked = band.checked = false;
      } else if (key.startsWith('at')) last = row = D.times.indexOf(+key.slice(2));
      else if (key.startsWith('to')) target = +key.slice(2);
      else if (key.startsWith('look')) {
        marker = selected = +key.slice(4);
        row = last;
      }
      promptIssue = false;
      update();
    });
    for (const [field, i, j] of edits) {
      field.addEventListener('focus', () => focus(i, j));
      field.addEventListener('input', () => {
        promptIssue = false;
        readings[i][j] = field.value;
        focus(i, j);
        update();
      });
    }
    slide.addEventListener('input', () => {
      const [a, b] = track(row, selected);
      readings[row][selected] = String(Math.round(100 * (a + ((b - a) * Number(slide.value)) / 1000)) / 100);
      promptIssue = false;
      update();
    });
    for (const control of [base, compare, band, reveal]) control.addEventListener('change', update);
    return {
      show: update,
      csvLabel,
      dispose() {
        disposed = true;
        calibrated.dispose();
        watch.disconnect();
      },
      exportCSV() {
        if (!state || view.hidden) return;
        if (showBands)
          return download(calibrated.csv(state, base.value), 'blood-bands-' + stampNow() + 'min.csv');
        download(C.csv(state.raw, base.value, state.answers), 'blood-curve-' + stampNow() + 'min.csv');
      },
    };
  }
  S.BloodCurveLab = Object.freeze({ create });
})(globalThis.HWMStudio);
