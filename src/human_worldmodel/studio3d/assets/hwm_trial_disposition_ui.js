/* Study-day plasma kinetics and the corresponding mass balance. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    C = S.TrialCharts,
    D = S.TrialDisposition,
    { chart, ink } = S.TrialDispositionPlot,
    { num, signed } = C;
  const { min, max, abs, round } = Math;
  const pLabel = (t) => t('다파글리플로진', 'Dapagliflozin');
  const mLabel = (t) => t('대사체 D3OG', 'D3OG metabolite');
  const pkSeries = (path, k, options = {}) => ({
    color: ink[k],
    points: path.points.map((v) => [v.t, v[k]]),
    ...options,
  });
  const site = (t) => t('혈장 추적', 'Plasma kinetics');
  const cap = (k, label) =>
    `<button type="button" data-xp-vp-rv-drug="${k}" class="pk-level pk-${k}"><span>${label}</span><strong id="xp-vp-rv-live-${k}"></strong> <small>ng/mL</small></button>`;
  function markup(t, { btn, tabs, field, plot, strip, tag }) {
    return `<div id="xp-vp-rv-transport" class="rv-stack" hidden>
   <div id="xp-vp-rv-size-error" role="alert" hidden>${t('혈장 모형은 체중 40–160 kg을 지원합니다. 조건을 편집하거나 다른 가상 인물을 선택하세요.', 'The plasma model accepts 40–160 kg. Edit weight or choose another virtual participant.')}</div>
   <div id="xp-vp-rv-course" class="rv-stack">
    <div class="rv-inline pk-daily"><b>${t('가상 혈장 농도', 'Simulated plasma')}</b><span>${pLabel(t)} · 10 mg / 24 h</span></div>
    <div class="pk-pair">${cap('plasma', pLabel(t))}${cap('metabolite', mLabel(t))}</div>
    <div class="rv-chart pk-chart">
     <div class="rv-inline">
      <div class="rv-legend"><span id="xp-vp-rv-species"></span><span class="rv-key lilac" id="xp-vp-rv-ref-title" hidden></span></div>
      ${tabs('span', { 24: '24 h', 6: '6 h' })}
     </div>
     ${plot('route')}
     <div id="xp-vp-rv-route-time" class="pk-time">
     ${btn('run', t('재생', 'Play'), 'aria-pressed="false"')}${strip('elapsed', t('복용 후', 'Elapsed'), 0, 1440)}
     </div>
     <div class="rv-inline">
      <small id="xp-vp-rv-route-focus"></small>
      <div class="xp-tools">${btn('begin', '0 h')}${btn('crest', t('정점', 'Peak'))}${btn('last', '24 h')}</div>
     </div>
    </div>
    <div class="rv-controls">
     <div class="rv-inline pk-switch">${tabs('days', { 1: t('1일차', 'Day 1'), 5: t('5일차', 'Day 5'), 42: t('42일차', 'Day 42'), 84: t('84일차', 'Day 84') })}${btn('freeze', t('비교 기준 고정', 'Pin as reference'))}</div>
     <div class="rv-base pk-base">
      ${field('crcl', t('청소율 · CrCl', 'CrCl'), 15, 140, 'any', 'mL/min')}
      ${strip('renal-slide', t('신장 기능', 'Clearance'), 15, 140, 0.1)}
     </div>
     <small>${t('이상체중 기준 크레아티닌 청소율입니다. 초기 가정은 100 mL/min이고 eGFR와 단위가 다릅니다.', 'Absolute creatinine clearance at ideal body weight. Assumed 100 mL/min initially. Indexed eGFR uses different units.')}</small>
     <div class="rv-inline"><span id="xp-vp-rv-reference"></span><div class="xp-tools">${btn('both', '')}${btn('unpin', t('고정 해제', 'Unpin'))}</div></div>
     <div class="rv-inline pk-reference" id="xp-vp-rv-diff" hidden><span id="xp-vp-rv-instant"></span><b id="xp-vp-rv-change-auc"></b></div>
     <details id="xp-vp-rv-factors" hidden>
      <summary>${t('어떤 조건이 차이를 만들었나?', 'Which inputs explain the gap?')}</summary>
      ${tabs('explain-pk', { now: t('현재 농도', 'Current level'), auc: t('원약 하루 노출량', 'Parent 24 h AUC') })}
      <div id="xp-vp-rv-impact"></div>
      <small>${t('나이·체중·기록된 성별·CrCl을 바꾸는 순서 24가지를 모두 계산해 항목별 변화를 평균했습니다. 상호작용은 항목 사이에 나눴습니다. 모형 안의 차이만 설명하며 실제 개인의 원인은 확인할 수 없습니다.', 'Average changes across all 24 orders of switching age, weight, recorded sex and CrCl. Interactions are shared among the inputs. This explains a model difference and cannot establish personal causes.')}</small>
     </details>
    </div>
    <div class="rv-stats">
     ${tag('crest-time', t('정점 시각', 'Time to peak'), 'blue')}${tag('crest-c', t('정점 · ng/mL', 'Peak · ng/mL'))}${tag('level-end', t('24시간 · ng/mL', '24 h · ng/mL'), 'peach')}
    </div>
    <div class="rv-anchor">
     <div class="rv-inline"><b>${t('약물이 지금 어디에 있을까?', 'Where is the dose now?')}</b><span class="rv-eyebrow" id="xp-vp-rv-initial"></span></div>
     <div id="xp-vp-rv-balance"></div>
     <small>${t('오늘의 10 mg과 전날까지 남은 양을 합쳐 추적합니다. 수지는 원약 환산 mg, 혈장 농도는 각 분자의 실제 분자량을 사용합니다.', 'Tracks today’s 10 mg plus carryover. The balance uses parent-equivalent mg. Concentrations use each molecule’s mass.')}</small>
     <details id="xp-vp-rv-flux"><summary>${t('8개 항목과 청소율', 'Eight amounts and clearance')}</summary>
       <div id="xp-vp-rv-accounts"></div>
       <small>${t('D3OG는 다파글리플로진 3-O-글루쿠로니드입니다. 말초 구획은 여러 조직을 묶은 수학적 공간입니다.', 'D3OG is dapagliflozin 3-O-glucuronide. The peripheral compartment represents many tissues together.')}</small>
     </details>
    </div>
    <small>${t('간기능이 정상인 성인을 가정합니다. 나이·체중·기록된 성별·CrCl을 사용하고 집단명과 HbA1c는 쓰지 않습니다. 개인차의 일부만 계산합니다. 장기별 농도와 실제 투약 결과는 알 수 없습니다.', 'Assumes normal liver function. Age, weight, recorded sex and CrCl affect this typical profile. Survey label and HbA1c do not. Individual variation, organ concentrations and treatment outcomes remain uncertain.')}</small>
    <div class="rv-inline"><div class="rv-credit">${V.link('pmid:23887724', 'van der Walt et al. · 2013')}</div>${btn('to-oral', t('별도 모형으로 12주 HbA1c 보기 →', 'Separate 12-week HbA1c model →'))}</div>
    <small>${t('연구용 모의실험입니다. 진단·처방에는 사용할 수 없습니다.', 'Research simulation only. Unsuitable for diagnosis or dosing.')}</small>
   </div>
  </div>`;
  }

  function impact(t, { before, after, terms }, unit) {
    const names = {
      age: t('나이', 'Age'),
      weight: t('체중', 'Weight'),
      female: t('기록된 성별', 'Recorded sex'),
      crcl: 'CrCl',
    };
    const scale = max(1e-10, ...Object.values(terms).map(abs));
    const rows = Object.entries(terms).map(
      ([key, v]) =>
        `<div class="rv-term"><span>${names[key]}</span><i><span class="${v > 0 ? 'pos' : 'neg'}" style="width:${num((abs(v) / scale) * 50, 3)}%"></span></i><b>${signed(v, 2)}</b></div>`,
    );
    return (
      V.row(t('기준 → 현재', 'Reference → current'), num(before, 2) + ' → ' + num(after, 2) + ' ' + unit) +
      rows.join('') +
      V.row(t('전체 차이', 'Total change'), signed(after - before, 2) + ' ' + unit)
    );
  }
  const amount = (x) => num(x, 3) + ' mg',
    concentration = (x) => num(x, 2) + ' ng/mL';
  const sequence = (t, day) => t(day + '일차', 'Day ' + day);
  const form = (t, x) =>
    t(x.age + '세', x.age + 'y') +
    ' · ' +
    (x.female ? t('여', 'F') : t('남', 'M')) +
    ' · ' +
    num(x.weight, 1) +
    ' kg · ' +
    x.crcl +
    ' mL/min';
  function accountNames(t) {
    return {
      gut: t('흡수 대기', 'Awaiting absorption'),
      unavailable: t('이용되지 않은 양', 'Unavailable'),
      central: t('원약 · 중심', 'Parent · central'),
      tissue: t('원약 · 말초', 'Parent · peripheral'),
      d3og: t('체내 D3OG', 'D3OG in body'),
      urine: t('원약의 소변 배설', 'Urine · parent'),
      urineMet: t('D3OG의 소변 배설', 'Urine · D3OG'),
      other: t('기타 제거', 'Other loss'),
    };
  }
  function balance(t, names, z, initial) {
    const rows = [
      [names.gut, z.gut, '#91bfff'],
      [t('체내 원약', 'Parent in body'), z.central + z.tissue, ink.plasma],
      [names.d3og, z.d3og, ink.metabolite],
      [t('소변으로 배설', 'Excreted in urine'), z.urine + z.urineMet, '#cbb7ff'],
      [t('기타 제거·미이용', 'Other loss + unavailable'), z.other + z.unavailable, '#98afc2'],
    ];
    const strip = rows
      .map(([, v, c]) => `<i style="background:${c};flex:${num(v / initial, 7)}"></i>`)
      .join('');
    const list = rows
      .map(
        ([name, v, c]) =>
          `<div class="pk-line"><span style="color:${c}">${name}</span><b>${amount(v)}</b><em>${num((100 * v) / initial, 1)}%</em></div>`,
      )
      .join('');
    return `<div class="pk-strip" aria-hidden="true">${strip}</div>${list}`;
  }
  function details(t, names, z, p, end) {
    const speed = (x) => num(x, 3) + ' L/h';
    return (
      Object.entries(names)
        .map(([k, label]) => V.row(label, amount(z[k])))
        .join('') +
      V.row(t('원약의 총 청소율', 'Total parent clearance'), speed(p.clearance)) +
      V.row(t('D3OG 형성 청소율', 'Formation clearance'), speed(p.formation)) +
      V.row(t('D3OG 제거 청소율', 'D3OG clearance'), speed(p.metaboliteCL)) +
      V.row(t('현재까지 원약 AUC', 'Parent AUC so far'), num(z.auc, 1) + ' ng·h/mL') +
      V.row(t('24시간 원약 AUC', 'Parent AUC over 24 h'), num(end.auc, 1) + ' ng·h/mL')
    );
  }
  function scene(t, q, cycle, z, minute, k, focus, playing) {
    const metabolite = k === 'metabolite';
    const base = C.overlay(t, q, { plasma: z[k], depot: z.gut });
    const name = metabolite ? 'D3OG' : t('원약', 'Parent');
    const overlay = {
      ...base,
      key: 'vp-transport-' + k,
      names: { ...base.names, vein: name, kidney: t('배설 누계', 'Urine total') },
      label(id) {
        if (id === 'kidney') return num(z.urine + z.urineMet, 2) + ' mg';
        return base.label(id);
      },
      tints(f, mode) {
        const tint = base.tints(f, mode);
        const { rgba } = tint;
        const scale = min(1, Math.log1p(z[k] / 8) / Math.log1p((metabolite ? 500 : 200) / 8));
        const dye = metabolite ? [1, 0.58, 0.29] : [0.18, 1, 0.77];
        const dark = [0.24, 0.41, 0.58];
        for (let i = 0; i < 3; i++) rgba[i] = dark[i] + (dye[i] - dark[i]) * scale;
        rgba[3] = f === 'vein' ? 1 : 0.88;
        rgba.set([0.32, 0.62, 1, f === 'gut' ? 1 : 0.24 + 0.7 * min(1, z.gut / 10)], 4);
        rgba.set([0.74, 0.53, 1, f === 'kidney' ? 1 : 0.76], 8);
        return tint;
      },
    };
    return { overlay, minute, focus, moving: playing, stamp: sequence(t, cycle.day) + ' · ' + name };
  }

  function create({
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
    listen,
    draw,
    paint,
    go,
    clock,
  }) {
    const names = accountNames(t);
    const current = (k) => (k === 'metabolite' ? mLabel(t) : pLabel(t));
    const example = t(
      '58세 여성, 체중 69 kg, CrCl 46 mL/min',
      'Female, age 58, weight 69 kg, CrCl 46 mL/min',
    );
    const profile = (q, crcl) => ({ age: q.age, weight: q.weight, female: q.female, crcl });
    const key = (q, day) => [day, q.age, q.weight, q.female, q.crcl].join('/');
    let day = 1,
      minute = 90,
      crcl = 100,
      k = 'plasma',
      span = 24,
      pinned;
    let reference, model, path, refPath, refModel, person, point, graph, cache, refKey, lastGraph;
    let frame = 0,
      playing = false,
      drag = null;
    let contribution,
      breakdown = 'now',
      compare = true;
    const different = () => !!refModel && refKey !== cache;
    const hasRef = () => compare && different();
    const peak = () => (k === 'plasma' ? path.peak : path.metPeak);
    function update() {
      if (!model) return;
      const z = (point = model.read(minute / 60));
      const tag = clock(minute);
      for (const molecule of ['plasma', 'metabolite']) write('live-' + molecule, num(z[molecule], 2));
      const dots = [];
      if (different() && node('factors').open && contribution) {
        const isAuc = breakdown === 'auc';
        html(
          'impact',
          impact(t, isAuc ? contribution.auc : contribution.at(z.t, k), isAuc ? 'ng·h/mL' : 'ng/mL'),
        );
      }
      if (different()) {
        const r = refModel.read(minute / 60);
        if (hasRef()) dots.push([r[k], ink.reference]);
        write(
          'instant',
          (k === 'plasma' ? t('원약', 'Parent') : 'D3OG') +
            ' · ' +
            tag +
            ' ' +
            signed(z[k] - r[k], 2) +
            ' ng/mL',
        );
      }
      if (!hasRef()) {
        const other = k === 'plasma' ? 'metabolite' : 'plasma';
        dots.push([z[other], ink[other]]);
      }
      dots.push([z[k], ink[k]]);
      graph.update(z.t, tag, dots);
      range('elapsed', minute, tag);
      write('route-focus', current(k) + ' · ' + concentration(z[k]));
      html('balance', balance(t, names, z, model.initial));
      if (node('flux').open) html('accounts', details(t, names, z, model.p, path.end));
      write('phase', current(k));
      write('assay', num(z[k], 2));
      write('cell-tag', t('혈장 · ng/mL', 'Plasma · ng/mL'));
      write('clock', sequence(t, day) + ' · ' + tag);
      write('ng', t('배설 ', 'Urine ') + amount(z.urine + z.urineMet));
    }
    function playLabel() {
      node('run').setAttribute('aria-pressed', String(playing));
      write('run', playing ? t('정지', 'Pause') : t('재생', 'Play'));
    }
    function stop() {
      if (!playing) return;
      cancelAnimationFrame(frame);
      playing = false;
      playLabel();
    }
    function clear() {
      stop();
      pinned =
        reference =
        model =
        path =
        refModel =
        refPath =
        person =
        point =
        graph =
        cache =
        refKey =
        lastGraph =
        drag =
          null;
      contribution = null;
      compare = true;
      crcl = 100;
    }
    function seek(v) {
      stop();
      minute = min(1440, max(0, round(v)));
      if (minute > span * 60) {
        span = 24;
        draw();
        return;
      }
      update();
      paint();
    }
    function edit(fn) {
      stop();
      fn();
      draw();
    }
    bind('run', () => {
      if (playing) {
        stop();
        paint();
        return;
      }
      if (!model) return;
      playing = true;
      playLabel();
      const end = span * 60;
      if (minute >= end) minute = 0;
      // Play once. Slow down the first two hours to show the peaks.
      const duration = span === 24 ? 14500 : 10000;
      const ease = (x) => 0.28 * x + 0.72 * x * x;
      const initial = (Math.sqrt(0.28 ** 2 + (4 * 0.72 * minute) / end) - 0.28) / (2 * 0.72);
      const start = performance.now() - duration * initial;
      let last = 0;
      function step(now) {
        if (!playing) return;
        if (document.hidden || !model) {
          stop();
          return;
        }
        if (now - last > 68) {
          last = now;
          minute = round(end * ease(max(0, min(1, (now - start) / duration))));
          if (minute === end) stop();
          update();
          paint();
        }
        if (playing) frame = requestAnimationFrame(step);
      }
      frame = requestAnimationFrame(step);
    });
    listen('route', 'pointerdown', (e) => {
      if (e.button !== 0 || !graph || !model) return;
      drag = e.pointerId;
      node('route').setPointerCapture(drag);
      seek(graph.time(e.clientX) * 60);
    });
    listen('route', 'pointermove', (e) => {
      if (drag === e.pointerId) seek(graph.time(e.clientX) * 60);
    });
    listen('route', 'lostpointercapture', () => {
      drag = null;
    });
    slide('elapsed', seek);
    slide('renal-slide', (v) =>
      edit(() => {
        crcl = v;
      }),
    );
    listen('crcl', 'change', () => {
      const input = node('crcl');
      if (!input.checkValidity()) {
        set('crcl', crcl);
        write('problem', t('CrCl 입력 범위는 15–140 mL/min입니다.', 'CrCl range is 15–140 mL/min.'));
        show('problem', true);
        return;
      }
      edit(() => {
        crcl = input.valueAsNumber;
      });
    });
    listen('flux', 'toggle', () => {
      if (node('flux').open && model) update();
    });
    toggle('span', (v) =>
      edit(() => {
        span = +v;
        minute = min(minute, span * 60);
      }),
    );
    toggle('days', (v) =>
      edit(() => {
        day = +v;
      }),
    );
    toggle('drug', (v) =>
      edit(() => {
        k = v;
      }),
    );
    bind('begin', () => seek(0));
    bind('last', () => seek(1440));
    bind('crest', () => seek(peak().t * 60));
    bind('freeze', () =>
      edit(() => {
        pinned = profile(person, crcl);
        compare = true;
      }),
    );
    bind('both', () =>
      edit(() => {
        compare = !compare;
      }),
    );
    listen('factors', 'toggle', () => {
      if (node('factors').open && model) update();
    });
    toggle('explain-pk', (v) =>
      edit(() => {
        breakdown = v;
      }),
    );
    bind('unpin', () =>
      edit(() => {
        pinned = null;
        compare = true;
      }),
    );
    bind('to-oral', () => go('oral'));

    function render(q, source) {
      const ok = D.accepts(q);
      show('size-error', !ok);
      show('course', ok);
      person = q;
      if (!ok) {
        stop();
        model = path = cache = graph = point = lastGraph = null;
        return false;
      }
      const next = key(profile(q, crcl), day);
      if (next !== cache) {
        stop();
        cache = next;
        model = D.cycle(q, crcl, day);
        path = D.series(model);
      }
      reference = pinned || (D.accepts(source) ? profile(source, 100) : null);
      const before = reference ? key(reference, day) : null;
      if (before !== refKey) {
        refKey = before;
        refModel = reference ? D.cycle(reference, reference.crcl, day) : null;
        refPath = refModel ? D.series(refModel) : null;
      }
      mark('explain-pk', breakdown);
      mark('days', String(day));
      mark('span', String(span));
      mark('drug', k);
      set('crcl', crcl);
      range('renal-slide', crcl, num(crcl, 1));
      node('elapsed').max = span * 60;
      show('ref-title', hasRef());
      show('unpin', !!pinned);
      show('diff', different());
      show('factors', different());
      show('both', different());
      write(
        'both',
        compare ? t('원약과 D3OG', 'View both molecules') : t('기준과 비교', 'Compare reference'),
      );
      write(
        'reference',
        reference
          ? (pinned ? t('고정 ', 'Pinned ') : t('원본 ', 'Original ')) + form(t, reference)
          : t('원본은 계산 범위 밖입니다.', 'Original profile outside range.'),
      );
      if (different()) {
        write('ref-title', pinned ? t('고정 조건', 'Pinned') : t('원본', 'Original'));
        const diff = path.end.auc - refPath.end.auc;
        write(
          'change-auc',
          t('원약 24 h AUC ', 'Parent 24 h AUC ') + signed((100 * diff) / refPath.end.auc, 1) + '%',
        );
      }
      const drug = t('원약', 'Parent');
      const selected = k === 'plasma' ? drug : 'D3OG';
      html(
        'species',
        hasRef()
          ? `<span class="rv-key ${k === 'plasma' ? '' : 'peach'}">${selected}</span>`
          : `<span class="rv-key">${drug}</span><span class="rv-key peach">D3OG</span>`,
      );
      const plotKey = [cache, refKey, node('route').clientWidth, span, k, compare].join(':');
      if (plotKey !== lastGraph) {
        lastGraph = plotKey;
        contribution = different() ? D.decompose(reference, profile(q, crcl), day) : null;
        const lines = [
          hasRef()
            ? pkSeries(refPath, k, { color: ink.reference, dashed: true })
            : pkSeries(path, k === 'plasma' ? 'metabolite' : 'plasma', { fill: true }),
          pkSeries(path, k, { fill: true }),
        ];
        graph = chart(node('route'), {
          id: 'transport',
          lines,
          end: span,
          ticks: span === 24 ? [0, 6, 12, 18, 24] : [0, 1, 2, 3, 4, 5, 6],
          title:
            site(t) +
            ' · ' +
            (hasRef() ? current(k) + t('와 기준', ' and reference') : drug + ' + D3OG') +
            ' · ' +
            span +
            ' h',
        });
      }
      write('crest-time', clock(round(peak().t * 60)));
      write('crest-c', num(peak()[k], 2));
      write('level-end', num(path.end[k], 2));
      write('initial', sequence(t, day) + ' · ' + amount(model.initial));
      write(
        'explain',
        t(
          '혈관은 선택한 물질의 혈장 농도를, 신장은 오늘 소변으로 나간 원약과 D3OG의 합계(원약 환산)를 표시합니다.',
          'Vessels show the selected plasma level. Kidneys mark today’s combined urinary loss in parent-equivalent mg.',
        ),
      );
      update();
      return true;
    }
    return {
      render,
      clear,
      stop,
      example,
      editCrcl(x) {
        const previous = crcl;
        if (x !== undefined) crcl = x;
        return previous;
      },
      scene(focus) {
        return model ? scene(t, person, model, point, minute, k, focus, playing) : null;
      },
    };
  }
  S.TrialDispositionUI = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
