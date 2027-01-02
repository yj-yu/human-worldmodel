/* Cohort editor integration. Only aggregate scores and fixed example
 * coefficients come from trial records. No personal profile is saved. */
(function (S) {
  'use strict';
  const T = S.Trial,
    C = S.TrialCharts,
    V = S.ExposureView,
    B = S.TrialRecordView,
    R = S.TrialRecord,
    G = S.TrialRecordPlot;
  const { num, signed } = C,
    { care, drug } = S.TrialRecordData;
  const { round, min, max, floor } = Math;
  const pct = (x, n = 2) => num(x, n) + '%';
  const digits = (x) => String(x).padStart(2, '0');
  const clock = (m) => digits(floor(m / 60)) + ':' + digits(m % 60);
  const pkPages = ['transport', 'blood-draw', 'plasma-check', 'sampling-check'];
  const sections = ['visits', 'equity', 'linkage', ...pkPages, 'oral', 'pilot'];
  function create(a) {
    const { t, draw, on, patch, restore } = a;
    const node = (k) => a.node('rv-' + k),
      write = (k, v) => a.write('rv-' + k, v),
      html = (k, v) => a.html('rv-' + k, v);
    const show = (k, v) => a.show('rv-' + k, v),
      set = (k, v) => a.set('rv-' + k, v),
      mark = (k, v) => a.mark('rv-' + k, v);
    const bind = (k, fn) => a.bind('rv-' + k, fn),
      toggle = (k, fn) => a.toggle('rv-' + k, fn);
    const read = (k, fn, type = 'change') => a.listen('rv-' + k, type, (e) => fn(e.target.value));
    const slide = (k, fn) => read(k, (v) => fn(+v), 'input');
    const pp = t(' %p', ' pp');
    const figure = (k, fn, ...data) => html(k, fn(t, node(k).clientWidth, ...data));
    const range = (k, v, txt) => {
      set(k, v);
      write(k + '-value', txt);
      node(k).setAttribute('aria-valuetext', txt);
    };
    const block = (k, title, value) => {
      write(k + '-name', title);
      node(k).setAttribute('aria-label', title);
      write(k + '-value', value);
    };

    const approved = t('가상 기록에 반영했습니다.', 'Synthetic profile updated.');
    const invalid = t(
      '수치와 단위를 확인해 주세요. BMI는 18–48, 유병기간은 나이에서 20을 뺀 값 이하여야 합니다.',
      'Check values and units. BMI must be 18–48. Duration cannot exceed age minus 20.',
    );
    const entryFields = ['age', 'height', 'weight', 'bmi', 'duration', 'start'];
    const habitFields = ['adherence', 'diet', 'exercise'];
    const labels = { report: B.identity(t), sex: B.sex(t), band: B.age(t) };
    const month = (m) => t(m + '개월', 'Month ' + m);
    const year = (y) => care['year' + y];
    const ci = ([d, lo, hi], n = 3) => signed(d, n) + ' [' + signed(lo, n) + ', ' + signed(hi, n) + ']';
    const audit = { year: 2, report: 'all', sex: 'all', band: 'all', strata: 'report' };
    const pilot = { key: 'a1c', arm: 'dapagliflozin', model: 'kinetics', m: 12 };
    let section = sections.includes(a.section) ? a.section : 'visits',
      cfg = { ...R.defaults };
    let person,
      source,
      h,
      protocol,
      sample,
      phase = 2,
      minute = 90,
      day = 1;
    let cells,
      expanded = false,
      moving = false,
      active = false;
    let width = 0;
    const sampling = () => section === 'blood-draw';
    const transport = () => section === 'transport' || sampling();
    const personal = () => section === 'visits' || section === 'oral' || transport();
    const description = node('prompt').placeholder;
    const common = {
      t,
      bind,
      slide,
      toggle,
      node,
      write,
      show,
      mark,
      html,
      set,
      range,
      listen: (k, e, f) => a.listen('rv-' + k, e, f),
      draw,
      read,
      download: a.download,
    };
    const plasma = S.TrialDispositionUI.create({ ...common, paint: a.paint, go, clock });
    const lab = S.TrialDrawUI.create({ ...common, plasma, go, clock });
    const pkCheck = S.TrialPKCheckUI.create(common);
    function stop() {
      plasma.stop();
      cells?.play(false);
      moving = false;
      node('flow').setAttribute('aria-pressed', 'false');
      write('flow', t('흐름 재생', 'Play flow'));
    }
    function clear() {
      stop();
      expanded = false;
      plasma.clear();
      lab.clear();
      cells?.render(false, false);
      person = source = h = protocol = sample = null;
      cfg = { ...R.defaults, program: cfg.program, year: cfg.year };
      phase = 2;
      set('prompt', '');
      write('status', '');
      show('problem', false);
    }
    function leave() {
      lab.abort();
      if (!active) return;
      stop();
      active = false;
      cells?.render(false, false);
      a.node('view').removeAttribute('data-cell');
    }
    function go(k) {
      if (!sections.includes(k)) return;
      stop();
      if (k !== 'blood-draw') lab.abort();
      section = k;
      draw();
      node('bar').scrollIntoView({ block: 'nearest' });
    }
    toggle('section', go);
    toggle('kinetics', go);
    bind('groups', () => {
      audit.year = cfg.year;
      go('equity');
    });
    bind('calibrate', () => {
      Object.assign(pilot, { arm: 'dapagliflozin', key: 'a1c', model: 'kinetics' });
      go('pilot');
    });
    bind('to-plasma', () => go('transport'));
    bind('to-d3og', () => go('transport'));
    bind('to-time', () =>
      node(sampling() ? 'lab-config' : transport() ? 'route' : 'position').scrollIntoView({
        block: 'center',
      }),
    );
    bind('go-body', () => a.node('view').scrollIntoView({ block: 'start' }));
    bind('cell', () => {
      expanded = !expanded;
      stop();
      draw();
    });
    bind('turn', () => {
      cells?.turn(0.54);
    });
    bind('flow', () => {
      if (moving) return stop();
      moving = true;
      cells?.play(true);
      node('flow').setAttribute('aria-pressed', 'true');
      write('flow', t('일시 정지', 'Pause'));
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    function change(inputs = {}, values = {}) {
      const before = cfg;
      const next = { ...before, ...values };
      try {
        R.visits(person, next);
        cfg = next;
        if (Object.keys(inputs).length) patch(inputs);
        else draw();
      } catch (error) {
        cfg = before;
        if (!(error instanceof RangeError)) throw error;
        draw();
        write('problem', invalid);
        show('problem', true);
        return false;
      }
      return true;
    }
    for (const k of entryFields) {
      read(k, () => change({ [k === 'start' ? 'a1c' : k]: node(k).valueAsNumber }));
    }
    read('category', (v) => change({ group: T.groups.indexOf(v) }));
    read('female', (v) => change({ female: v === 'f' }));
    slide('start-slide', (v) => change({ a1c: v }));
    read('mid', (v) => {
      if (node('mid').validity.badInput || (v && !node('mid').checkValidity())) {
        write('problem', t('중간 검사는 5–14% 범위입니다.', 'Midpoint range is 5–14%.'));
        show('problem', true);
        set('mid', h.mid === null ? '' : +h.mid.toFixed(3));
        return;
      }
      change({}, { mid: v ? +v : null });
    });
    slide('mid-slide', (v) => change({}, { mid: v }));
    bind('empty', () => change({}, { mid: null }));
    bind('auto', () => change({}, { mid: 'example' }));
    bind('example', () => {
      set('prompt', node('prompt').placeholder);
      node('prompt').focus();
    });
    bind('undo', restore);
    bind('apply', () => {
      let parsed;
      write('status', '');
      try {
        parsed = (transport() ? S.TrialDisposition : R).parse(node('prompt').value);
      } catch {
        write(
          'status',
          t(
            '적용하지 않았습니다. 예시의 항목명·단위·중복을 확인해 주세요.',
            'No changes. Check labels, units and duplicate fields against the example.',
          ),
        );
        return;
      }
      const old = plasma.editCrcl(parsed.crcl);
      if (!change(parsed.profile, parsed.values)) {
        if (parsed.crcl !== undefined) {
          plasma.editCrcl(old);
          draw();
          write('problem', invalid);
          show('problem', true);
        }
        return;
      }
      set('prompt', '');
      if (habitFields.some((k) => Object.hasOwn(parsed.values, k))) node('context').open = true;
      write('status', approved);
    });
    function profile() {
      const q = person;
      write(
        'summary',
        t(q.age + '세', q.age + 'y') +
          ' · ' +
          (q.female ? labels.sex.female : labels.sex.male) +
          ' · ' +
          num(q.weight, 1) +
          ' kg · BMI ' +
          num(q.bmi, 1),
      );
      for (const k of entryFields) set(k, +(k === 'start' ? q.a1c : q[k]).toFixed(3));
      set('female', q.female ? 'f' : 'm');
      set('category', T.groups[q.group]);
      range('start-slide', q.a1c, pct(q.a1c));
      node('prompt').placeholder = transport() ? plasma.example : description;
      const outside = section === 'visits' ? h.outside : section === 'oral' && protocol.outside;
      show('outside', outside);
      if (outside)
        write(
          'outside',
          section === 'visits'
            ? t(
                '연구의 등록 나이 범위 27–75세를 벗어난 예시입니다.',
                'Extrapolating beyond trial enrollment ages 27–75.',
              )
            : t(
                '일본 약물 모형의 관찰 범위 밖입니다. 체중 49–118 kg, 시작 HbA1c 5.6–8.8%.',
                'Outside the Japanese model sample of 49–118 kg and baseline HbA1c 5.6–8.8%.',
              ),
        );
    }

    toggle('phase', (v) => {
      phase = +v;
      draw();
    });
    toggle('year', (v) => change({}, { year: +v }));
    toggle('program', (v) => change({}, { program: v === 'active' }));
    for (const k of habitFields) slide(k, (v) => change({}, { [k]: v }));
    function explain(d) {
      const e = R.changes(person, source, cfg);
      const selected = h.source === 'example' ? 'example' : h.mid === null ? 'entry' : 'update';
      const outcome = d.illustration[selected];
      const tags = {
        entry: t('시작 정보', 'Entry'),
        example: t('모형 예시', 'Simulated'),
        update: t('실제 재검', 'Actual lab'),
      };
      write(
        'quality',
        tags[selected] +
          ' · ' +
          t('검증에서 ±0.5%p 이내 ', 'within ±0.5 pp in the trial ') +
          outcome.within +
          '/' +
          d.n,
      );
      write('change-name', t('원래 조건 대비 ', 'Compared with initial profile ') + signed(e.total, 3) + pp);
      const total = t('합계', 'Total');
      const fields = {
        start: t('시작 HbA1c', 'Starting HbA1c'),
        age: t('나이', 'Age'),
        sex: t('기록된 성별', 'Recorded sex'),
        bmi: 'BMI',
        duration: t('유병기간', 'Duration'),
        midpoint: t('중간 검사', 'Midpoint'),
      };
      const rows = Object.entries(e.delta)
        .filter(([, v]) => Math.abs(v) > 1e-9)
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
      const scale = Math.max(0.02, ...rows.map(([, v]) => Math.abs(v)));
      const bars = rows.map(
        ([k, v]) =>
          `<div class="rv-term"><span>${fields[k]}</span><i><span class="${v > 0 ? 'pos' : 'neg'}" style="width:${num((Math.abs(v) / scale) * 50, 2)}%"></span></i><b>${signed(v, 3)}${pp}</b></div>`,
      );
      html(
        'changes',
        V.row(t('원래 예측 → 현재', 'Reference → current'), pct(e.ref.current) + ' → ' + pct(h.current)) +
          (rows.length ? bars.join('') + V.row(total, signed(e.total, 3) + pp) : ''),
      );
      for (const k of ['entry', 'example', 'update']) {
        write('mae-' + k, num(d.illustration[k].mae, 3));
        node('mae-' + k).parentElement.classList.toggle('rv-current', selected === k);
      }
      write(
        'compare',
        t('예시를 실측으로 바꿨을 때 오차 차이 ', 'Actual minus simulated lab error ') +
          ci(d.simulated['update-example']) +
          pp +
          t('입니다. 대괄호는 95% 구간입니다.', ' (95% interval).'),
      );
      write('tails', t('오차의 중앙값과 90백분위수', 'Median and 90th percentile of absolute error'));
      html(
        'distribution',
        Object.entries(d.illustration)
          .map(([k, x]) => V.row(tags[k], num(x.median, 2) + ' / ' + num(x.p90, 2) + pp))
          .join('') +
          V.row(t('예시 − 시작 정보 · MAE', 'Simulated − entry MAE'), ci(d.simulated['example-entry']) + pp) +
          V.row(t('최근 검사값 유지 · MAE', 'Carry latest lab · MAE'), num(d.mae.latest, 3) + pp) +
          V.row(
            t('실제 재검 모형 − 최근값 유지', 'Update − carry latest'),
            ci(d.relative['update-latest']) + pp,
          ),
      );
    }
    function visits() {
      h = R.visits(person, cfg);
      if (h.mid === null && phase === 1) phase = 2;
      const d = year(h.year),
        m = 12 * h.year,
        start = month(m - 12),
        mid = month(m - 6),
        end = month(m);
      mark('phase', phase);
      mark('program', h.program ? 'active' : 'usual');
      mark('year', h.year);
      write('horizon', end + ' · HbA1c ' + t('예측', 'forecast'));
      write('result', pct(h.current));
      write('before', t('시작 시 예측 ', 'Entry forecast ') + pct(h.entry));
      write(
        'shift',
        h.mid === null
          ? t('검사 1회', 'One reading')
          : t('예측 수정 ', 'Revision ') + signed(h.current - h.entry) + pp,
      );
      figure('timeline', G.timeline, h, phase);
      block('start-slide', start, pct(h.start));
      set('mid', h.mid === null ? '' : +h.mid.toFixed(3));
      range('mid-slide', h.mid ?? h.example, h.mid === null ? '—' : pct(h.mid));
      block('mid-slide', mid, h.mid === null ? '—' : pct(h.mid));
      write(
        'method',
        {
          absent: t('미입력', 'Absent'),
          example: t('학습 예시', 'Example'),
          edited: t('직접 입력', 'Entered'),
        }[h.source],
      );
      write(
        'note',
        h.source === 'example'
          ? t(
              '중간값은 첫해 자료로 만든 가상 검사입니다. 슬라이더로 바꾸면 이 사람의 예측만 달라집니다.',
              'The midpoint is simulated from first-year data. Drag to change this person’s forecast.',
            )
          : h.mid === null
            ? t('시작 검사와 등록 조건으로만 예측합니다.', 'Forecast uses entry information alone.')
            : t(
                '중간 검사를 고정했습니다. 예시를 누르면 조건에 따라 다시 계산합니다.',
                'Midpoint held fixed. Choose Example to recompute it with the profile.',
              ),
      );
      write('count', 'n = ' + d.n + ' · ' + pp.trim());
      explain(d);
      for (const k of habitFields) {
        range(k, cfg[k], +cfg[k].toFixed(2) + (k === 'adherence' ? '%' : t('일/주', ' d/w')));
        node(k).disabled = h.mid === null;
      }
      for (const [k, z] of [
        ['labs-only', h.twoLabs],
        ['with-profile', h.update],
        ['with-context', h.context],
      ])
        write(k, z === null ? '—' : pct(z));
      write(
        'habits',
        h.mid === null
          ? t('먼저 중간 검사를 입력하세요.', 'Enter a midpoint lab first.')
          : t(
              '등록 당시 자기보고를 더한 별도 모형입니다. 생활습관을 바꿨을 때의 효과를 뜻하지 않습니다. 오차 변화 ',
              'Separate model with enrollment self-reports. This cannot estimate the effect of behavior change. Error difference ',
            ) +
              ci(d.relative['context-update']) +
              pp +
              ' (95%).',
      );
      for (const [i, b] of node('phases').querySelectorAll('button').entries()) {
        b.textContent = [start, mid, end][i];
        b.disabled = i === 1 && h.mid === null;
      }
      write('phase', [start, mid, end][phase] + ' · HbA1c');
      write('assay', pct([h.start, h.mid, h.current][phase]));
      write(
        'cell-tag',
        [
          t('시작 검사', 'Starting lab'),
          h.source === 'example' ? t('중간 예시', 'Example midpoint') : t('중간 입력', 'Midpoint lab'),
          t('모형 예측', 'Forecast'),
        ][phase],
      );
      write(
        'explain',
        t(
          '같은 가상 인물의 검사 시점을 고르세요. 세포의 모습은 설명용입니다.',
          'Choose a visit. Red cell geometry is illustrative.',
        ),
      );
    }
    toggle('audit-year', (v) => {
      audit.year = +v;
      draw();
    });
    toggle('strata', (v) => {
      audit.strata = v;
      draw();
    });
    const filters = ['report', 'sex', 'band'];
    for (const k of filters)
      read(k, (v) => {
        audit[k] = v;
        draw();
      });
    bind('clear-groups', () => {
      for (const k of filters) audit[k] = 'all';
      draw();
    });
    let estimator = 'update',
      rule = 'combined',
      percent = 100;
    const captions = {
      care: t('진료만', 'Care only'),
      demographic: t('진료 + 인구 특성', 'Care + demographics'),
      start: t('진료 + 시작 검사', 'Care + starting lab'),
      combined: t('세 조건 모두', 'All three'),
    };
    toggle('experiment', go);
    toggle('estimator', (k) => {
      estimator = k;
      draw();
    });
    read('blocks', (k) => {
      rule = k;
      draw();
    });
    slide('mix', (v) => {
      percent = v;
      draw();
    });
    function linkage() {
      const row = R.linkage(estimator, rule, percent);
      mark('estimator', estimator);
      set('blocks', rule);
      range('mix', percent, percent + '%');
      write('random', num(row.loss, 3) + pp);
      write('extra', signed(row.extra, 3) + pp);
      write('own', num(row.correct, 3) + pp);
      write('block-n', row.blocks);
      write('fraction', pct(100 * row.moved, 1));
      html(
        'terms',
        V.row(t('본인 → 묶음 평균', 'Own → block mean'), signed(row.link, 3) + pp) +
          V.row(t('묶음 평균 → 임의 배정', 'Block mean → shuffled'), signed(row.dispersion, 3) + pp),
      );
      html(
        'bounds',
        V.row(
          t('예상 추가 오차', 'Expected excess error'),
          signed(row.lo, 3) + ' ~ ' + signed(row.hi, 3) + pp,
        ),
      );
      html(
        'blocks-plot',
        Object.entries(captions)
          .map(([k, label]) => {
            const d = R.linkage(estimator, k, percent);
            return `<div class="rv-block ${k === rule ? 'rv-active' : ''}">
           <div class="rv-inline"><span>${label} · ${d.blocks}</span><b>${num(d.loss, 3)}</b></div>
           <div aria-hidden="true"><i style="width:${num(d.correct * 50, 4)}%"></i><em style="width:${num(d.extra * 50, 4)}%"></em></div>
          </div>`;
          })
          .join(''),
      );
    }
    function equity() {
      const y = audit.year,
        d = year(y);
      mark('audit-year', y);
      mark('strata', audit.strata);
      for (const k of filters) set(k, audit[k]);
      const select = (o) => R.stratum(y, ...filters.map((k) => o[k]));
      const row = select(audit),
        dim = audit.strata;
      const base = filters.filter((k) => k !== dim && audit[k] !== 'all').map((k) => labels[k][audit[k]]);
      write('fixed', t('고정 조건 · ', 'Held fixed · ') + (base.join(' / ') || t('전체', 'All')));
      show('audit-stats', !!row);
      show('coverage', !!row);
      write('difference', row ? signed(row.diff, 3) + pp : '—');
      node('difference').classList.toggle('peach', !!row && row.diff > 0);
      write('complete', row ? row.n + ' / ' + row.total : '—');
      write(
        'ci',
        row
          ? '95% ' + t('구간 ', 'interval ') + signed(row.low, 3) + ' ~ ' + signed(row.high, 3) + pp
          : t(
              '완전 사례 15명 미만입니다. 조건을 넓혀 주세요.',
              'Fewer than 15 complete records. Broaden the selection.',
            ),
      );
      if (row) {
        for (const k of ['entry', 'update', 'latest', 'bias'])
          write('g-' + k, (k === 'bias' ? signed(row[k], 3) : num(row[k], 3)) + pp);
        write('g-valid', pct((100 * row.n) / row.total, 1));
        write('g-cover', pct(100 * row.coverage, 1));
        write(
          'coverage',
          t(
            '편향은 예측에서 관측을 뺀 값입니다. 1년차 오차로 만든 범위의 연도 전체 평균 반폭은 ±',
            'Bias is forecast minus observed. The year-wide mean half-width from first-year errors was ±',
          ) +
            num(d.radius, 2) +
            pp +
            t('입니다. 개인별 정확도를 보장하지 않습니다.', '. Coverage is descriptive.'),
        );
      }
      const rows = [
        { title: t('선택 조건 전체', 'All in slice'), row: select({ ...audit, [dim]: 'all' }) },
        ...Object.entries(labels[dim]).map(([v, title]) => ({ title, row: select({ ...audit, [dim]: v }) })),
      ];
      figure('interval', G.interval, rows);
      html(
        'ci-rows',
        rows
          .filter((r) => r.row)
          .map(({ row: r, title }) =>
            V.row(title + ' · n=' + r.n, signed(r.low, 3) + ' ~ ' + signed(r.high, 3)),
          )
          .join(''),
      );
      html(
        'gaps',
        [
          [t('라틴계 − 아프리카계', 'Latino − African American'), 'latino_hispanic-african_american'],
          [t('여성 − 남성', 'Female − male'), 'female-male'],
          [t('60세 이상 − 미만', '60+ − under 60'), 'age_ge60-age_lt60'],
        ]
          .map(([label, k]) => V.row(label, ci(d.gaps[k], 2) + pp))
          .join(''),
      );
    }

    slide('day', (v) => {
      day = v;
      draw();
    });
    slide('hour', (v) => {
      minute = v;
      draw();
    });
    bind('peak', () => {
      minute = round(protocol.days[day].peak.hour * 60);
      draw();
    });
    bind('trough', () => {
      minute = 1440;
      draw();
    });
    let curve, windowDay;
    function oral() {
      const q = person;
      if (!protocol || protocol.start !== q.a1c || protocol.weight !== q.weight) {
        protocol = R.oral(q);
        windowDay = 0;
      }
      if (day !== windowDay) {
        curve = Array.from({ length: 145 }, (_, i) => {
          const x = i / 6;
          return [x, protocol.read(day, x).plasma];
        });
        windowDay = day;
      }
      sample = protocol.read(day, minute / 60);
      const d = protocol.days[day];
      const tag = t(day + '일차', 'Day ' + day);
      write('end', pct(protocol.end));
      write('delta', signed(protocol.end - protocol.start) + pp);
      block('start-slide', t('투여 전', 'Baseline'), pct(q.a1c));
      range('day', day, tag);
      range('hour', minute, clock(minute));
      write('weight-tag', num(q.weight, 1) + ' kg · CL/F ' + num(protocol.clearance / 24, 2) + ' L/h');
      write('pk-value', num(sample.plasma, 2) + ' ng/mL');
      write('pd-value', pct(sample.hba, 3));
      figure('pk', G.trace, curve, 24, sample.hour, sample.plasma, 'pk');
      figure(
        'pd',
        G.trace,
        protocol.days.map((z) => [z.day, z.hba]),
        84,
        day - 1 + minute / 1440,
        sample.hba,
        'pd',
      );
      for (const k of ['depot', 'central', 'removed']) write(k, num(sample[k], 3) + ' mg');
      html(
        'mass',
        [
          V.row(t('하루 시작량', 'Start of day'), num(sample.initial, 3) + ' mg'),
          V.row('AUC · 0–' + clock(minute), num(sample.auc, 1) + ' ng·h/mL'),
          V.row(t('하루 노출량', '24 h AUC'), num(d.trough.auc, 1) + ' ng·h/mL'),
          V.row(t('최고 농도', 'Peak'), num(d.peak.plasma, 1) + ' ng/mL · ' + clock(round(d.peak.hour * 60))),
          V.row(t('24시간 뒤', '24 h trough'), num(d.trough.plasma, 2) + ' ng/mL'),
        ].join(''),
      );
      const ref = drug.reference.a1c.dapagliflozin;
      html(
        'validation',
        V.row(t('모두 같은 변화량 · MAE', 'Common change · MAE'), num(ref.methods.common[1], 3) + pp) +
          V.row(t('약물 모형 · MAE', 'Drug model · MAE'), num(ref.methods.kinetics[1], 3) + pp) +
          V.row(
            t('오차 차이 · 95% 구간', 'Difference · 95% interval'),
            ci(ref.paired['kinetics-common']) + pp,
          ),
      );
      write('phase', tag + ' · HbA1c');
      write('assay', pct(sample.hba, 3));
      write('cell-tag', t('모형 예측', 'Forecast'));
      write('clock', tag + ' · ' + clock(minute));
      write('ng', num(sample.plasma, 2) + ' ng/mL');
      write(
        'explain',
        t(
          '혈장 농도와 당화혈색소를 서로 다른 시간 척도로 계산합니다.',
          'Plasma and HbA1c evolve on different time scales.',
        ),
      );
    }
    toggle('outcome', (v) => {
      pilot.key = v;
      draw();
    });
    for (const k of ['arm', 'model'])
      read(k, (v) => {
        pilot[k] = v;
        draw();
      });
    slide('size', (m) => {
      pilot.m = m;
      draw();
    });
    function calibrate() {
      const { key, arm } = pilot,
        d = drug.reference[key][arm];
      const enabled = !!d.methods.kinetics;
      const option = node('model').querySelector('option[value="kinetics"]');
      option.disabled = option.hidden = !enabled;
      if (!enabled && pilot.model === 'kinetics') pilot.model = 'baseline';
      node('size').max = d.n - 1;
      pilot.m = min(d.n - 1, pilot.m);
      const p = R.pilot(key, arm, pilot.model, pilot.m);
      const places = key === 'a1c' ? 3 : 1;
      const u = key === 'a1c' ? pp : ' mg/dL';
      const fmt = (x, delta = false) => (delta ? signed(x, places) : num(x, places)) + u;
      mark('outcome', key);
      set('arm', arm);
      set('model', pilot.model);
      range('size', p.m, p.m + ' / ' + p.n);
      write('expected', fmt(p.expected));
      write('rmse', fmt(p.rmse));
      figure('loss', G.pilot, p);
      write(
        'pilot-note',
        t(
          p.m + '명으로 평균 오차를 추정하고, 겹치지 않는 ' + (p.n - p.m) + '명에서 평가하는 경우입니다.',
          'Estimate mean error from ' + p.m + ' people and test on the remaining ' + (p.n - p.m) + '.',
        ),
      );
      const k = pilot.model;
      const ref =
        k === 'common' ? 'unchanged' : k === 'labs' ? 'baseline' : k === 'profile' ? 'labs' : 'common';
      html(
        'comparison',
        V.row(t('관측 평균', 'Observed mean'), fmt(p.measured, true)) +
          V.row(t('예측 평균', 'Forecast mean'), fmt(p.predicted, true)) +
          V.row(t('평균 편향', 'Mean bias'), fmt(p.predicted - p.measured, true)) +
          V.row(t('원래 평균 절대오차', 'Original MAE'), fmt(p.mae)) +
          V.row(t('나머지 전원으로 보정한 MAE', 'MAE with all others for calibration'), fmt(p.leaveOne)) +
          V.row(
            t('비교 기준 · MAE', 'Reference · MAE'),
            {
              common: t('공통 변화량', 'Common change'),
              unchanged: t('변화 없음', 'No change'),
              baseline: t('시작 검사', 'One lab'),
              labs: t('두 검사', 'Both labs'),
            }[ref] +
              ' · ' +
              fmt(d.methods[ref][1]),
          ) +
          (k !== 'common'
            ? V.row(
                t('오차 차이 · 95% 구간', 'MAE difference · 95% interval'),
                ci(d.paired[k + '-' + ref], places) + u,
              )
            : ''),
      );
      write(
        'model-note',
        {
          kinetics: t(
            '체중과 시작 HbA1c를 반영한 약물 모형입니다.',
            'The drug model uses weight and starting HbA1c.',
          ),
          common: t(
            '군 내 모든 참여자에게 같은 변화량을 적용합니다.',
            'A common change for everyone in this arm.',
          ),
          baseline: t(
            'SAFE-PAK에서 학습한 시작 검사 기울기를 적용합니다.',
            'Baseline slope learned in SAFE-PAK.',
          ),
          labs: t(
            'SAFE-PAK에서 두 시작 검사로 학습했습니다.',
            'Forecast slopes for both starting labs from SAFE-PAK.',
          ),
          profile: t(
            '두 검사에 나이, 기록된 성별, BMI, 유병기간을 더했습니다. 기울기는 SAFE-PAK에서 학습했습니다.',
            'SAFE-PAK slopes for both labs, age, recorded sex, BMI and duration.',
          ),
        }[k],
      );
    }

    function render(q, original) {
      active = true;
      person = q;
      source = original;
      show('problem', false);
      const kinetic = pkPages.includes(section);
      mark('section', kinetic ? 'transport' : section === 'linkage' ? 'equity' : section);
      show('kinetics', kinetic);
      mark('kinetics', section);
      show('experiment', section === 'linkage' || section === 'equity');
      mark('experiment', section);
      for (const k of sections) show(k, k === section);
      const one = personal();
      a.show('view', one);
      a.node('records').dataset.kind = section;
      show('side', one);
      show('shared', one);
      show('bottom', one);
      show('starting', !transport());
      show('time', section === 'oral' || transport());
      show('phases', section === 'visits');
      if (!one) {
        cells?.render(false, false);
        if (section === 'equity') equity();
        else if (section === 'linkage') linkage();
        else if (section === 'plasma-check') pkCheck.studiesView();
        else if (section === 'sampling-check') pkCheck.samplingView();
        else calibrate();
        return;
      }
      if (transport() && !(sampling() ? lab.render(q) : plasma.render(q, original))) {
        cells?.render(false, false);
        a.node('view').classList.add('vp-z-outside');
        show('side', false);
        show('bottom', false);
        profile();
        return;
      }
      a.node('view').dataset.cell = expanded ? 'zoom' : 'strip';
      show('cell-nav', expanded);
      show('detail', expanded);
      node('cell').setAttribute('aria-expanded', String(expanded));
      write('cell', expanded ? t('전신 보기', 'Back to body') : t('적혈구 확대', 'Red cells'));
      if (section === 'oral') oral();
      else if (section === 'visits') visits();
      profile();
    }
    // The atlas is hidden in the zoomed view. Its intersection signal
    // must never suppress a visible red-cell canvas.
    function paint(shown, focus) {
      if (!personal()) return null;
      if (transport() && !S.TrialDisposition.accepts(person)) return null;
      cells ??= S.TrialRecordBlood.create(node('disc'));
      cells.render(true, expanded);
      if (!shown || expanded) return null;
      if (transport()) return sampling() ? lab.scene() : plasma.scene(focus);
      const medication = section === 'oral';
      const base = C.overlay(t, person, medication ? sample : { plasma: 0, depot: 0 });
      const value = medication ? sample.hba : [h.start, h.mid, h.current][phase];
      const pin = medication ? [['vein'], ['gut']] : [['vein'], []];
      const overlay = {
        ...base,
        key: 'vp-' + section,
        parts: { body: pin, trunk: pin, abdomen: [medication ? ['gut'] : [], []] },
        names: medication ? base.names : { vein: 'HbA1c' },
        label: medication ? base.label : () => pct(value),
        tints(f, mode) {
          const result = base.tints(f, mode);
          if (!medication) result.rgba.set([0.91, 0.38, 0.43, 1]);
          // Filtration is not a covariate in these two models.
          result.rgba[11] = 0.08;
          if (!medication) result.rgba[7] = 0.08;
          return result;
        },
      };
      return {
        overlay,
        minute: medication ? minute : 0,
        focus: medication && focus === 'gut' ? 'gut' : 'vein',
        stamp: medication ? t(day + '일차', 'DAY ' + day) : month(12 * h.year - 12 + phase * 6),
      };
    }
    const fieldObserver = new IntersectionObserver((entries) => {
      if (!entries.at(-1).isIntersecting && moving) stop();
    });
    fieldObserver.observe(node('disc'));
    let drag;
    a.listen('rv-disc', 'pointerdown', (e) => {
      if (!expanded || e.button !== 0) return;
      stop();
      drag = { id: e.pointerId, x: e.clientX };
      node('disc').setPointerCapture(e.pointerId);
    });
    a.listen('rv-disc', 'pointermove', (e) => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) < 2) return;
      cells?.turn(dx * 0.016);
      drag.x = e.clientX;
    });
    a.listen('rv-disc', 'lostpointercapture', () => {
      drag = null;
    });
    const observer = new ResizeObserver(([entry]) => {
      if (!active || !entry.contentRect.width || round(entry.contentRect.width) === width) return;
      width = round(entry.contentRect.width);
      draw();
    });
    observer.observe(a.node('records'));
    return {
      render,
      paint,
      clear,
      leave,
      dispose() {
        clear();
        cells?.dispose();
        observer.disconnect();
        fieldObserver.disconnect();
        active = false;
      },
    };
  }
  S.TrialRecordUI = Object.freeze({ create });
})(globalThis.HWMStudio);
