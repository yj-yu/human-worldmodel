/* Conditional plasma response and aggregate experiments have separate
 * clocks. No timer can advance the world behind a modal. */
(function (S) {
  'use strict';
  const R = S.NeuroResponse,
    Plot = S.NeuroPlot,
    Files = S.NeuroFiles;
  const fmt = (n, d = 3) => n.toFixed(d).replace('-', '−');
  const delta = (n, d = 3) => (n >= 0.5 * 10 ** -d ? '+' : '') + fmt(Math.abs(n) < 0.5 * 10 ** -d ? 0 : n, d);
  const peak = (a) => a.indexOf(Math.max(...a));
  function create({ labels, t, at, root, el, btn, txt, pressed, signal, save }, st, start) {
    const run = st.result.current,
      original = run.data.glucose;
    const reference = st.result.base,
      ref = reference?.data.glucose;
    const paired =
      ref?.length === original.length &&
      reference.start === run.start &&
      ref.some((v, i) => Math.abs(v - original[i]) > 0.005);
    const clock = (i) => at(run.start, i),
      last = run.n,
      peakP = peak(original);
    const locked = R.params('lag', 'windows');
    let p = start.fit ? { ...start.fit } : { ...locked },
      minute = start.minute ?? st.minute,
      tab = '',
      day,
      base = null,
      peakB,
      showBase = !!start.showBase && paired,
      selected = 'lag',
      index = 5,
      study,
      playTimer = 0,
      readChart = () => 0;
    function compute() {
      day = R.day(original, p);
      if (paired) base = R.day(ref, p);
      peakB = peak(day.lag);
    }
    function stop() {
      clearInterval(playTimer);
      playTimer = 0;
      const label = t('시간 재생', 'Play timeline');
      btn('play').textContent = '▶';
      btn('play').title = label;
      btn('play').setAttribute('aria-label', label);
      pressed('play', false);
    }
    function playback() {
      if (playTimer) return stop();
      if (minute === last) minute = 0;
      const label = t('시간 멈춤', 'Pause timeline');
      btn('play').textContent = 'Ⅱ';
      btn('play').title = label;
      btn('play').setAttribute('aria-label', label);
      pressed('play', true);
      const step = Math.max(1, Math.ceil(last / 460));
      drawDay();
      playTimer = setInterval(() => {
        if (document.hidden) return;
        minute = Math.min(last, minute + step);
        if (minute === last) stop();
        drawDay();
      }, 100);
    }
    function drawChart() {
      if (tab === 'day') readChart = Plot.day(el('day-chart'), day, minute, clock, showBase ? base : null);
      if (tab === 'study') readChart = Plot.study(el('study-chart'), study, index, selected);
    }
    function drawDay() {
      const custom = p.gain !== locked.gain || p.minutes !== locked.minutes;
      const when = clock(minute),
        mg = fmt(original[minute], 1),
        change = delta(day.lag[minute]);
      el('minute').max = last;
      el('minute').value = minute;
      el('minute').setAttribute('aria-valuetext', when);
      txt('time', when);
      txt('elapsed', '+' + minute + t('분', ' min') + '  ·  ' + fmt(day.plasma[minute], 2) + ' mmol/L');
      txt('mg', mg);
      txt('change', change);
      txt('compare', delta(showBase ? base.lag[minute] : day.instant[minute]));
      el('compare').previousElementSibling.textContent = showBase
        ? t('기준 변화', 'Reference Δ')
        : t('즉시 반응', 'Instant Δ');
      btn('base').hidden = !paired;
      pressed('base', showBase);
      btn('prev').disabled = minute === 0;
      btn('next').disabled = minute === last;
      btn('play').disabled = !last;
      const lag = peakB - peakP;
      let timing = '';
      if (peakP > 0 && peakP < last && peakB > 0 && peakB < last) {
        timing =
          lag === 0
            ? t('두 최고 시각이 같습니다.', 'Both maxima coincide.')
            : t(
                '뇌 추정 최고점이 혈당 최고점보다 ' +
                  Math.abs(lag) +
                  '분 ' +
                  (lag > 0 ? '늦습니다.' : '빠릅니다.'),
                'Brain estimate peaks ' +
                  Math.abs(lag) +
                  ' min ' +
                  (lag > 0 ? 'after' : 'before') +
                  ' blood glucose.',
              );
      } else
        timing = t(
          '최고점이 기록 경계에 있어 시차를 해석하기 어렵습니다.',
          'A maximum lies on the recording boundary. Timing is uncertain.',
        );
      txt(
        'latency',
        t('혈당 ', 'Blood ') + clock(peakP) + t(' · 뇌 추정 ', ' · Brain ') + clock(peakB) + '\n' + timing,
      );
      txt('day-model', '━ ' + t('뇌 Δ', 'Brain Δ'));
      txt('day-other', '┅ ' + (showBase ? t('기준', 'Reference') : t('즉시', 'Instant')));
      el('day-chart').setAttribute(
        'aria-label',
        when + ' · ' + mg + ' mg/dL · ' + t('뇌 변화 추정 ', 'Estimated brain change ') + change + ' mmol/L',
      );
      el('tau').value = p.minutes;
      el('gain').value = p.gain;
      txt('tau-value', fmt(p.minutes, 2) + '′');
      txt('gain-value', fmt(p.gain, 4));
      txt(
        'fitted',
        custom
          ? t('직접 조정한 가정', 'Manual scenario')
          : t('2017년 9명 평균에서 학습', 'Fit to the 2017 mean of 9'),
      );
      btn('restore').disabled = !custom;
      drawChart();
    }
    function setMinute(m) {
      stop();
      minute = Math.max(0, Math.min(last, Math.round(m)));
      drawDay();
    }
    function resetStudy() {
      study = R.study(el('group').value, el('clock').value, el('scale').value, el('match').value);
      const d = study,
        k = d.key;
      const notes = {
        lean: t(
          '2017년 학습 집단입니다. 적합에 사용한 평균과 비교합니다.',
          'Training group. The mean shown was used to fit the models.',
        ),
        obesity: t('학습과 같은 연구의 다른 집단입니다.', 'Different group in the training study.'),
        t2d: t(
          '같은 연구의 다른 집단입니다. 가려진 혈장 60·70분은 50~80분 사이를 직선으로 이었습니다.',
          'Same study. Obscured plasma points at 60 and 70 min use a straight line from 50 to 80 min.',
        ),
        t1d: t(
          '같은 연구진의 추가 비교입니다. 2017년과 겹치는 대조군은 제외했습니다.',
          'Supplementary comparison by the same team. Shared 2017 controls excluded.',
        ),
      };
      txt(
        'cohort',
        notes[k] ||
          t(
            '2022년 별도 연구에서 두 방문을 따로 비교합니다.',
            'Separate comparison for each visit in the 2022 study.',
          ),
      );
      el('visit').hidden = !d.visit;
      const mis = {
        ticks: t(
          '관측 13점 중 5분을 빼고 눈금에 맞는 12점을 비교합니다.',
          'Compare 12 matching times, omitting 5 min.',
        ),
        ordinal: t(
          '120분을 제외합니다. 관측보다 뒤의 혈장값을 쓰므로 예측으로 해석할 수 없습니다.',
          'Omits 120 min and uses plasma after the observations. Unsuitable for forecasting.',
        ),
        first: t(
          '첫 구간은 5분과 비교해 뒤의 혈장값도 쓰게 됩니다. 10분은 제외합니다.',
          'Pairs the first window with 5 min and uses later plasma. Omits 10 min.',
        ),
        split: t(
          '5분과 10분 평균을 첫 구간과 비교합니다. 두 점의 시간 해석이 불확실합니다.',
          'Average the first two readings. Their timing is uncertain.',
        ),
      };
      txt('mismatch', mis[d.align]);
      const source = d.visit
        ? 'Sanchez-Rangel et al. (2022) · Fig. 3a,b · CC BY 4.0'
        : k === 't1d'
          ? 'Hwang et al. (2019) · Fig. 1A,C'
          : 'Hwang et al. (2017) · Fig. 1A,C';
      txt('study-id', source + '\nDOI ' + d.source.doi);
      for (const model of R.names) {
        const cells = el('row-' + model).querySelectorAll('td');
        ['mae', 'early', 'late'].forEach((key, i) => (cells[i].textContent = fmt(d.rows[model][key], 4)));
      }
      drawStudy();
    }
    function drawStudy() {
      const d = study,
        j = index,
        m = d.times[j],
        row = d.rows[selected],
        obs = d.observed[j];
      const compare = selected === 'instant' ? 'lag' : 'instant';
      const time = d.clock === 'windows' ? m - 10 + '–' + m + '′' : m + '′';
      const source = d.observations[j].join(' + ') + '′';
      txt('study-model', '━ ' + labels.variants[selected]);
      txt('study-other', '┅ ' + labels.variants[compare]);
      txt('observation', fmt(obs));
      txt('prediction', fmt(row.curve[j]));
      txt('residual', delta(row.curve[j] - obs));
      txt(
        'window',
        time +
          '  ·  ' +
          t('관측 ', 'MRS ') +
          source +
          '  ·  ' +
          t('혈장 ', 'Plasma ') +
          fmt(d.plasma[j], 2) +
          ' mmol/L',
      );
      el('sample').value = j;
      el('sample').setAttribute('aria-valuetext', el('window').textContent);
      el('study-chart').setAttribute(
        'aria-label',
        time +
          ' ' +
          labels.variants[selected] +
          ' ' +
          fmt(row.curve[j]) +
          ' mmol/L · ' +
          t('관측 ', 'Observed ') +
          fmt(obs) +
          ' mmol/L',
      );
      btn('earlier').disabled = !j;
      btn('later').disabled = j === 11;
      for (const key of R.names) {
        pressed('variant-' + key, key === selected);
        el('row-' + key).classList.toggle('nr-selected', key === selected);
      }
      txt(
        'params',
        'g ' +
          fmt(row.gain, 4) +
          (row.minutes
            ? '  ·  ' + (selected === 'shift' ? t('지연 ', 'Delay ') : 'τ ') + fmt(row.minutes, 2) + '′'
            : ''),
      );
      drawChart();
    }
    function setIndex(j) {
      index = Math.min(11, Math.max(0, Math.round(j)));
      drawStudy();
    }
    function setTab(next) {
      if (tab === next) return;
      stop();
      tab = next;
      for (const key of ['day', 'study', 'anatomy']) {
        el(key).hidden = key !== tab;
        pressed(key, key === tab);
      }
      root.dataset.tab = tab;
      root.querySelector('.nr-scroll').scrollTop = 0;
      if (tab === 'day') drawDay();
      if (tab === 'study') resetStudy();
    }
    function click(k) {
      if (['day', 'study', 'anatomy'].includes(k)) return setTab(k);
      if (k === 'play') return playback();
      if (k === 'day-csv') return save(...Files.day(run.start, day, base, p, minute));
      if (k === 'study-csv') return save(...Files.study(study));
      if (k === 'high-p') return setMinute(peakP);
      if (k === 'high-b') return setMinute(peakB);
      if (k === 'base') {
        showBase = !showBase;
        return drawDay();
      }
      if (k === 'prev' || k === 'next') return setMinute(minute + (k === 'prev' ? -1 : 1));
      if (k === 'restore') {
        stop();
        p = { ...locked };
        compute();
        return drawDay();
      }
      if (k === 'earlier' || k === 'later') return setIndex(index + (k === 'earlier' ? -1 : 1));
      if (k.startsWith('variant-')) {
        selected = k.slice(8);
        drawStudy();
      }
    }
    function input(k, v) {
      if (k === 'minute') return setMinute(v);
      if (k === 'sample') return setIndex(v);
      if (k === 'tau' || k === 'gain') {
        stop();
        if (k === 'tau') p.minutes = v;
        else p.gain = v;
        compute();
        drawDay();
      }
    }
    for (const id of ['group', 'match', 'scale', 'clock'])
      el(id).addEventListener('change', resetStudy, { signal });
    const observer = new ResizeObserver(drawChart);
    for (const id of ['day-chart', 'study-chart']) {
      const canvas = el(id);
      function seek(e) {
        const rect = canvas.getBoundingClientRect();
        const m = readChart((e.clientX - rect.left) / rect.width);
        if (tab === 'day') setMinute(m);
        if (tab === 'study') setIndex(m / 10 - 1);
      }
      canvas.addEventListener(
        'pointerdown',
        (e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          canvas.setPointerCapture(e.pointerId);
          seek(e);
        },
        { signal },
      );
      canvas.addEventListener(
        'pointermove',
        (e) => {
          if (canvas.hasPointerCapture(e.pointerId)) seek(e);
        },
        { signal },
      );
      observer.observe(canvas);
    }
    compute();
    el('group').value = 't1d';
    el('fit').open = !!start.edited;
    setTab(start.review ? 'study' : 'day');
    return {
      click,
      input,
      stop,
      minute: () => minute,
      snapshot: () => ({ minute, fit: { ...p }, showBase, edited: el('fit').open }),
      dispose() {
        stop();
        observer.disconnect();
      },
    };
  }
  S.NeuroSignals = Object.freeze({ create });
})(globalThis.HWMStudio);
