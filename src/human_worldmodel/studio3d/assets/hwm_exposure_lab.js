/* A bounded research panel. It never installs an event in the person's
 * schedule. Optional day glucose is a read-only forcing signal. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    D = S.ExposureData,
    E = S.Exposure,
    F = S.ExposureFlow,
    G = S.ExposureGraph;
  const { compact: x, number: f } = G;
  const { row: line, link, table } = V;
  const { max, min, abs, round } = Math;
  const pc = (a, d = 1) => f(100 * a, d) + '%';
  const clock = (m) => Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min';
  const bloodNames = ['vein', 'artery', 'portal'];
  const targets = ['complex', 'pocket', 'drug'];
  function request(text) {
    const z = String(text)
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[.?!]$/, '');
    const virtual = S.Trial?.request(z);
    if (virtual) return virtual;
    const o =
      /^(?:약물\s*(?:실험실|실험|분포|동태|동력학|연구)|(?:drug|pk) (?:lab|distribution|study)|pharmacokinetics)(?:\s+|$)/.exec(
        z,
      );
    const a = /^(?:엠파글리플로진|empagliflozin)(?:\s+|$)/.exec(z);
    const ddi = /^(?:약물\s*상호작용|drug interactions?)(?:\s+|$)/.exec(z);
    if (!o && !a && !ddi) return null;
    let tail = z.slice((o || a || ddi)[0].length);
    const clean = (s) => s.replace(/\s*(보여\s*줘|열어\s*줘|분석해\s*줘|시뮬레이션)$/, '').trim();
    if (
      o &&
      /^(?:(?:글리부리드|글리벤클라미드|glyburide|glibenclamide)\s*)?(?:pet|장기별\s*노출|조직\s*분포|organ exposure)(?: (?:혈액|혈액 공개|blood))?$/.test(
        clean(tail),
      )
    )
      return { tab: 'pet', given: /(?:혈액(?: 공개)?|blood)$/.test(clean(tail)) };
    const compare = /^(?:병용\s*비교|단독\s*[·와과]?\s*병용|paired(?: studies)?|compare)(?:\s+|$)/.exec(tail);
    if (compare) {
      const label = clean(tail.slice(compare[0].length));
      const names = {
        겜피브로질: 'gemfibrozil',
        리팜피신: 'rifampicin',
        리팜핀: 'rifampicin',
        프로베네시드: 'probenecid',
        베라파밀: 'verapamil',
      };
      const pair = (Object.hasOwn(names, label) ? names[label] : label) || 'gemfibrozil';
      return Object.values(names).includes(pair) ? { tab: 'paired', pair } : { invalid: true };
    }
    if (ddi || /^(?:상호작용|interactions?)(?:\s+|$)/.test(tail)) {
      tail = clean(tail.replace(/^(?:상호작용|interactions?)\s*/, ''));
      const pairs = {
        리팜피신: 'rifampicin',
        리팜핀: 'rifampicin',
        프로베네시드: 'probenecid',
        겜피브로질: 'gemfibrozil',
        와파린: 'warfarin',
        베라파밀: 'verapamil',
      };
      const p = Object.hasOwn(pairs, tail) ? pairs[tail] : tail;
      return !p || Object.hasOwn(D.pairs, p)
        ? { tab: 'interactions', pair: p || 'rifampicin' }
        : { invalid: true };
    }
    if (o) tail = tail.replace(/^(?:엠파글리플로진|empagliflozin)(?:\s+|$)/, '');
    const start = clean(tail);
    if (o || a) {
      if (/^(?:제형 비교|시험약 대조약|formulations?|reference)$/.test(start))
        return { tab: 'course', course: 'chen' };
      if (/^(?:채혈 시점|채혈 비교|sampling)$/.test(start))
        return { tab: 'course', course: 'seman25' };
      if (/^(?:소변 배출 검증|소변 회수율|urinary recovery|urine trials)$/.test(start))
        return { tab: 'course', course: 'reg15_25' };
      if (
        /^(?:반복 복용|5일째|복용 이력|어제 먹은 약|예측 검증|carryover|day five|repeated exposure)$/.test(
          start,
        )
      )
        return { tab: 'course', course: 'daily' };
      if (/^(?:단회 병용|초기 농도비|치글리타자르|two hours|single dose|chiglitazar)$/.test(start))
        return { tab: 'course', course: 'sheng' };
    }
    const flow = /^(?:혈중\s*(?:이동|분포)|전신\s*(?:모형|순환)|pbpk|circulation)(?:\s+|$)/.exec(start);
    if (flow) {
      const opt = start.slice(flow[0].length);
      const targets = {
        '': 'rif',
        리팜피신: 'rif',
        리팜핀: 'rif',
        프로베네시드: 'prob',
        겜피브로질: 'gem',
        젬피브로질: 'gem',
        베라파밀: 'vera',
        신장: 'jp_severe',
        '신기능 저하': 'jp_severe',
        renal: 'jp_severe',
        kidney: 'jp_severe',
        ...Object.fromEntries(Object.entries(S.ExposureCirculation.partners).map(([k, v]) => [v, k])),
      };
      return Object.hasOwn(targets, opt)
        ? { tab: 'circulation', circulation: targets[opt] }
        : { invalid: true };
    }
    for (const [response, pattern] of [
      ['median', /^(?:혈당\s*(?:반응|예측)|임상\s*예측|glucose (?:response|forecast))$/],
      ['change', /^(?:전후\s*(?:변화|비교)|혈당\s*차이|visit changes|glucose change)$/],
      ['update', /^(?:150분\s*(?:보정|갱신)|혈당\s*(?:갱신|보정)|150 min update|glucose update)$/],
      ['external', /^(?:외부\s*(?:검증|연구)|external (?:validation|trial))$/],
      ['ogtt', /^(?:당부하(?:\s*검사)?|경구\s*당부하|병용\s*효과|ogtt|oral challenge)$/],
      ['clamp', /^(?:요당\s*(?:검증|실험)|신장\s*여과|glucose clamp|clamp)$/],
      ['visit', /^(?:14일째|장기\s*요당|day 14|glucose visits)$/],
    ])
      if (pattern.test(start)) return { tab: 'response', response };
    if (/^(?:배출\s*경로|배설\s*경로|신장\s*배출|excretion|routes?)$/.test(start)) return { tab: 'routes' };
    if (/^(?:소변\s*채취|채취\s*시점|urine collection)$/.test(start))
      return { tab: 'routes', routePreset: 'early' };
    if (/^(?:배출\s*오차|악화\s*사례|excretion miss)$/.test(start))
      return { tab: 'routes', routePreset: 'miss' };
    const m =
      /^(?:(공복|식후|fed|fasted)\s+)?(?:(10|25)\s*mg(?:\s+|$))?(?:(\d{1,2})\s*(?:시간|hours?|h)(?:\s*(?:뒤|후))?(?:\s+|$))?(.*)$/.exec(
        start,
      );
    if (!m) return { invalid: true };
    const [, meal, mg, h, what] = m;
    const r = {};
    if (meal) r.meal = /^(?:식후|fed)$/.test(meal) ? 'fed' : 'fast';
    if (mg) r.mg = Number(mg);
    if (h) {
      if (+h > 72) return { invalid: true };
      r.minute = +h * 60;
      if (+h > 24) r.hours = 72;
    }
    if (!what || /^(?:전신|약물\s*분포|분포|실험|body|distribution)$/.test(what)) {
      if (a && !what) return null;
      return r;
    }
    if (/^(?:혈액|혈관|혈(?:장|중)\s*농도|혈중|blood|plasma|concentration)$/.test(what))
      return { ...r, tab: 'blood', layer: 'blood' };
    if (/^(?:신장|요당|kidney|glycosuria)$/.test(what)) return { ...r, tab: 'kidney', layer: 'abdomen' };
    if (/^(?:결합|결합부|구조|표적|target|structure|binding)$/.test(what) && !h && !mg && !meal)
      return { tab: 'kidney', layer: 'pocket' };
    if (/^(?:보정|예측|forecast|update)$/.test(what) && !mg && !h && !meal) return { tab: 'forecast' };
    if (/^(?:사례|사례 분석|오차 사례|cases?)$/.test(what) && !mg && !h && !meal) return { tab: 'cases' };
    if (/^(?:오차|오차 분석|검증|evidence|errors?)$/.test(what) && !mg && !h && !meal)
      return { tab: 'evidence' };
    if (/^(?:가상 물질|추적 물질|tracer)$/.test(what) && !mg && !h && !meal && !a) return { tab: 'tracer' };
    return a ? null : { invalid: true };
  }
  function create(dialog, l, st, initial, save, software) {
    const { t } = l,
      root = dialog.querySelector('#xp-shell');
    const abort = new AbortController(),
      { signal } = abort;
    const q = (k) => (k === 'shell' ? root : root.querySelector('#xp-' + k));
    const on = (el, evt, fn) => el.addEventListener(evt, fn, { signal });
    const click = (k, fn) => on(q(k), 'click', fn);
    const all = (k) => Array.from(root.querySelectorAll('[data-xp-' + k + ']'));
    const attr = (el, k) => el.getAttribute('data-xp-' + k);
    const group = (k, fn) => all(k).forEach((el) => on(el, 'click', () => fn(attr(el, k))));
    const press = (k, v) =>
      all(k).forEach((el) => el.setAttribute('aria-pressed', String(attr(el, k) === String(v))));
    const text = (k, v) => {
      const a = q(k);
      if (a.textContent !== String(v)) a.textContent = v;
    };
    const html = (k, v) => {
      q(k).innerHTML = v;
    };
    const download = (s, k) => save(new Blob([s], { type: 'text/csv;charset=utf-8' }), k);
    const warn = (message = '') => {
      text('alert', message);
      q('alert').hidden = !message;
    };
    const names = V.organs(t),
      layerNames = V.layers(t),
      flowKeys = Object.keys(V.flowFields(t));
    const fixed = t('정맥 혈장', 'Venous plasma'),
      free = t('비결합', 'Unbound'),
      whole = t('전혈', 'Whole blood');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const reference = () => ({ ...E.standard });
    const solver = G.graph(q('plot'), signal, seek);
    const scene = S.ExposureScene.create(root, t, names, signal, software, pick);
    const lab = S.ExposureStudies.create(
      { q, click, signal, group, press, text, on, go, save, download, t },
      initial,
    );
    const pet = S.ExposurePetUI.create({ q, click, group, press, text, on, go, download, t }, scene, initial);
    const course = S.ExposureCourseUI.create(
      { q, click, signal, group, press, text, on, go, download, t },
      scene,
      initial,
    );
    const circulation = S.ExposureCirculationUI.create(
      { q, click, signal, group, press, text, on, go, download, t },
      scene,
      initial,
    );
    const paired = S.ExposurePairedUI.create(
      { q, click, signal, group, press, text, on, go, download, t },
      scene,
      initial,
    );
    const response = S.ExposureResponseUI.create(
      { q, click, signal, group, press, text, on, download, t },
      scene,
      initial,
    );
    const trial = S.TrialUI.create({ q, click, signal, group, press, on, go, download, t }, scene, initial);
    const routes = S.ExposureRoutesUI.create(
      { q, click, signal, group, press, text, on, go, download, t },
      scene,
      initial,
    );
    let c = reference(),
      models,
      model,
      minute = initial.minute ?? 120,
      focus = 'liver',
      site = 'muscle',
      vial = 'vein';
    let tab = 'map',
      layer = 'body',
      curve = 'blood',
      filter = 'all',
      day = false;
    let playing = false,
      elapsed = 0,
      previous = 0,
      validScene = true,
      frame = 0,
      last = 0,
      seconds = 0;
    const current = st.result?.current;
    const available = !!current?.data?.glucose;
    let tape;
    function glucoseDay() {
      if (tape) return tape;
      if (!available) throw new RangeError('Missing body state');
      const day =
        current.data.glucose.length === 1441
          ? current
          : S.Dynamics.plan(current.person, current.events, 1440, current.start);
      tape = day.data.glucose;
      return tape;
    }
    q('sugar').options[1].disabled = !available;
    q('speed').value = '30';
    const studies = [
      'interactions',
      'circulation',
      'course',
      'pet',
      'paired',
      'cohort',
      'response',
      'forecast',
      'cases',
      'routes',
      'evidence',
    ];
    const inStudy = () => studies.includes(tab);
    function series() {
      const p = model.rows;
      const a = curve === 'blood',
        b = curve === 'organs',
        u = curve === 'urine';
      const labels = a
        ? [names[vial] + ' ' + t('혈장', 'plasma'), free, whole, t('결합', 'Bound')]
        : b
          ? [names.liver, names.kidney, names.muscle, names.fat]
          : u
            ? [t('여과량', 'Filtered'), t('추가 요당', 'Extra urine glucose')]
            : [t('체내', 'Retained'), t('흡수 전', 'Oral'), t('제거·미유입', 'Removed & excluded')];
      const colors = a ? [2, 0, 3, 1] : [0, 1, 2, 3];
      const ys = labels.map(() => []);
      for (const r of p) {
        const s = vial === 'vein' ? r.sample : F.sample(r.mass, model.flow.B, model.p, vial);
        const values = a
          ? [s.plasma, s.free, s.whole, s.bound]
          : b
            ? ['liver', 'kidney', 'muscle', 'fat'].map((k) => (1000 * r.mass[k]) / D.volume[k])
            : u
              ? [r.response.load, r.response.cumulative]
              : [r.retained, r.mass.oral, r.removed];
        for (let j = 0; j < ys.length; j++) ys[j].push(values[j]);
      }
      solver.set(
        {
          hours: p.map((r) => r.minute / 60),
          lines: labels.map((label, i) => ({ label, c: colors[i], y: ys[i] })),
        },
        minute,
      );
      text(
        'y',
        a
          ? 'ng/mL · ' + names[vial]
          : b
            ? 'ng/mL · ' + t('모의 조직 평균', 'Modeled tissue mean')
            : u
              ? 'g · ' + t('누적', 'Cumulative')
              : 'mg · ' + t('전체 입력', 'All inputs'),
      );
      html('legend', V.legend(labels.map((name, i) => [colors[i], name])));
      text(
        'peak-value',
        t('정맥 정점 ', 'Venous peak ') + x(model.peak.sample.plasma) + ' · ' + clock(model.peak.minute),
      );
    }
    function details(r) {
      const p = model.p,
        flow = model.flow,
        a = E.point(model, r, focus),
        sample = a.sample;
      const cls = sample ? t('혈장', 'plasma') : t('조직 평균', 'tissue mean');
      html(
        'local',
        line(
          names[focus] + ' · ' + cls,
          x(sample?.plasma ?? a.mean) + ' ng/mL · ' + x(a.nmol) + ' nmol/L',
          'xp-mint',
        ) + line(t('구획 내 질량', 'Compartment mass'), x(a.amount) + ' mg / ' + D.volume[focus] + ' L'),
      );
      const left = models.muscle.rows[minute],
        right = models.fat.rows[minute];
      function summary(k, row, name) {
        const v = row.mass;
        return `<div class="xp-mini" data-active="${k === site}"><b>${name}</b>
     ${line(t('혈장', 'Plasma'), x(row.sample.plasma) + ' ng/mL')}
     ${line(names.muscle, f(v.muscle, 3) + ' mg')}
     ${line(names.fat, f(v.fat, 3) + ' mg')}</div>`;
      }
      html(
        'split',
        summary('muscle', left, t('A · 근육에 저장', 'A · muscle store')) +
          summary('fat', right, t('B · 지방에 저장', 'B · fat store')),
      );
      text(
        'site-note',
        p.work === 1
          ? t(
              '저장 위치를 바꿔도 혈장과 소변 값은 같습니다. 두 조직의 실제 농도는 이 자료만으로 결정할 수 없습니다.',
              'The storage site changes while plasma and urine stay identical. These data cannot determine the true tissue concentrations.',
            )
          : t(
              '근육 혈류가 달라져 두 가정의 혈장 값도 달라집니다. 모형 간의 차이는 측정 오차보다 작을 수 있습니다.',
              'Changed muscle flow separates the plasma predictions. The difference can be smaller than measurement error.',
            ),
      );
      if (q('ledger').parentElement.open) {
        const names2 = {
          ...names,
          oral: t('흡수 전', 'Oral depot'),
          excluded: t('미유입', 'Excluded'),
          first_loss: t('간 초회 제거', 'First-pass loss'),
          other_loss: t('간 후속 제거', 'Later hepatic loss'),
          urine: t('소변 미변화체', 'Urinary parent'),
        };
        html(
          'ledger',
          table(
            [t('구획', 'Pool'), 'mg', 'ng/mL'],
            E.ledger.map((k) => [
              names2[k],
              x(r.mass[k]),
              D.volume[k] ? x((1000 * r.mass[k]) / D.volume[k]) : '—',
            ]),
          ) +
            line(t('전체 입력', 'Total input'), model.total + ' mg') +
            `<small>${t('혈관 열은 전혈 농도입니다. 제거된 양은 첫 투입부터 누적했습니다. 약물의 대사산물은 구분하지 않았습니다.', 'Blood entries use whole-blood concentration. Losses accumulate since first input. No separate metabolites.')}</small>`,
        );
      }
      if (q('flows').open)
        html(
          'circuit',
          line(t('총혈류', 'Cardiac output'), x(flow.total / 60) + ' L/min') +
            line(
              t('간문맥 / 간 유량', 'Portal / hepatic flow'),
              x(flow.portal) + ' / ' + x(flow.liver) + ' L/h',
            ) +
            line(t('전신 도달률', 'Systemic availability'), pc(flow.F)) +
            line(
              t('신장 / 간 청소율', 'Renal / hepatic clearance'),
              x(flow.cr) + ' / ' + x(flow.ch) + ' L/h',
            ),
        );
    }
    function specimen(r, s) {
      const plasma = (1 - c.hct) * s.plasma,
        cells = c.hct * s.cells;
      html(
        'vial-data',
        line(t('전혈 농도', 'Whole blood'), x(s.whole) + ' ng/mL') +
          line(
            t('혈장 · 비결합 + 결합', 'Plasma · free + bound'),
            x(s.free) + ' + ' + x(s.bound) + ' ng/mL',
          ) +
          line(t('혈구 내 농도', 'In blood cells'), x(s.cells) + ' ng/mL') +
          `<div class="xp-track" aria-hidden="true"><i style="width:${pc(s.plasmaShare, 4)}"></i></div>` +
          line(
            t('전혈 1 mL 중 혈장 기여량', 'Plasma in 1 mL blood'),
            x(plasma) + ' ng · ' + pc(s.plasmaShare),
            'xp-blue',
          ) +
          line(
            t('같은 검체의 혈구 기여량', 'Cells in this sample'),
            x(cells) + ' ng · ' + pc(s.cellShare),
            'xp-purple',
          ) +
          `<small>${t('혈구용적률', 'Hematocrit')} ${pc(c.hct)} · ${t('전혈 / 혈장', 'Blood / plasma')} ${f(model.flow.B, 3)} · ${t('혈장 비결합률', 'Unbound in plasma')} ${pc(model.p.unbound)}</small>`,
      );
    }
    function renal(r) {
      const a = r.response;
      html(
        'renal-data',
        line(t('신장 내 약물', 'Drug in kidneys'), x(r.mass.kidney) + ' mg') +
          line(t('소변 미변화체 · 현재 속도', 'Urinary parent · now'), x(r.urineRate) + ' mg/h') +
          line(
            t('소변 미변화체 · 구간 합', 'Urinary parent · interval'),
            x(r.intervalUrine) + ' mg',
            'xp-mint',
          ) +
          line(
            t('혈당 · 여과 포도당', 'Glucose · filtered load'),
            f(a.glucose) + ' mg/dL · ' + x(a.filtered) + ' g/h',
          ) +
          line(t('추가 요당 · 현재 속도', 'Extra urine glucose · now'), x(a.extra) + ' g/h') +
          line(
            t('추가 요당 · 구간 합', 'Extra urine glucose · interval'),
            x(a.cumulative) + ' g',
            'xp-gold',
          ) +
          `<small>${day ? t('현재 전신 모형의 하루 혈당', 'Current body trace') : t('고정 혈당', 'Fixed glucose')} · ${c.filtration} mL/min · ${c.mode === 'unchanged' ? t('기준 청소율', 'Reference clearance') : 'eGFR ' + c.egfr + ' · ' + (c.mode === 'renal' ? t('신장만', 'renal only') : t('세제곱근', 'cube root'))}</small>`,
      );
    }
    function paint() {
      if (inStudy()) return;
      const r = model.rows[minute],
        s = vial === 'vein' ? r.sample : F.sample(r.mass, model.flow.B, model.p, vial);
      text('plasma', x(r.sample.plasma));
      text('free', x(r.sample.free));
      text('area', x(r.auc));
      text('time-value', clock(minute));
      q('time').value = minute;
      q('time').setAttribute('aria-valuetext', clock(minute));
      if (tab === 'blood') specimen(r, s);
      if (tab === 'kidney') renal(r);
      if (tab === 'map') details(r);
      solver.cursor(minute);
      scene.set({ model, row: r, sample: s, seconds, focus, filter, moving: playing }, validScene);
    }
    function tick(time) {
      frame = 0;
      if (!playing || document.hidden || inStudy()) return;
      if (!previous) previous = last = time;
      elapsed += min(360, time - previous) / 1000;
      previous = time;
      if (time - last >= (software ? 80 : 35)) {
        const diff = Math.floor(elapsed * Number(q('speed').value));
        if (diff > 0) {
          elapsed -= diff / Number(q('speed').value);
          minute = min(model.minutes, minute + diff);
        }
        seconds += min(0.32, (time - last) / 1000);
        last = time;
        if (minute === model.minutes) {
          pause();
          return;
        }
        paint();
      }
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      frame = previous = last = 0;
      if (playing && !document.hidden && !inStudy()) frame = requestAnimationFrame(tick);
    }
    function pause() {
      playing = false;
      sync();
      text('play', t('재생', 'Play'));
      paint();
    }
    function seek(m) {
      minute = min(model.minutes, max(round(m), 0));
      pause();
    }
    function showLayer(k) {
      layer = k;
      if (c.custom && targets.includes(layer)) layer = 'blood';
      press('layer', layer);
      scene.switchMode(layer);
      const target = targets.includes(layer);
      const micro = layer === 'blood';
      text(
        'scene-title',
        target
          ? 'SGLT2–MAP17 · 7VSI'
          : micro
            ? names[vial] + ' · ' + t('모의 단면', 'Illustration')
            : t('모의 농도 · ng/mL', 'Simulated · ng/mL'),
      );
      text(
        'scene-name',
        target
          ? layerNames[layer] + ' · 2.95 Å'
          : micro
            ? t('혈액 속 이동', 'Blood transit')
            : t('조직과 순환', 'Tissue & circulation'),
      );
      text('stamp', target ? 'cryo-EM' : micro ? 'Ø 21 µm' : 'BodyParts3D');
      const guide = target
        ? V.legend([[1, 'C']]).replace(S.ExposureGraph.palette[1], '#ffba4d') +
          `<span class="xp-oxygen">O</span> <span class="xp-chlorine">Cl</span> · ${link('POSE', '7VSI')} · ${t('고정된 결합 구조', 'Static bound pose')}${layer === 'pocket' ? t(' · 단면', ' · cut') : ''}`
        : micro
          ? V.legend([
              [0, free],
              [1, t('단백질 결합', 'Protein-bound')],
            ]) + `<span>${t('표식 확대 · 속도 예시', 'Enlarged symbols · illustrative speed')}</span>`
          : `<span class="xp-range">0 <i></i> ≥200</span> <span>${t('장기 색상 · 로그 눈금 / 혈관은 혈장 수치', 'Tissue tints · log scale / blood labels use plasma')}</span>`;
      html('key', guide);
      text(
        'day-note',
        available
          ? t(
              '전신 일정 시작을 마지막 투입 시점으로 놓고, 같은 일정으로 24시간 혈당을 계산합니다. 약물은 이 혈당을 바꾸지 않습니다.',
              'The last input aligns with the start of the body schedule. We replay 24 h of glucose on that schedule without drug feedback.',
            )
          : t('현재 하루 혈당 기록을 사용할 수 없습니다.', 'No valid full-day trace available.'),
      );
    }
    function pick(k) {
      if (tab === 'cohort') return trial.focus(k);
      if (tab === 'response') return response.focus(k);
      if (tab === 'course') return course.focus(k);
      if (tab === 'pet') return pet.focus(k);
      if (tab === 'circulation') return circulation.focus(k);
      if (tab === 'paired') return paired.focus(k);
      if (tab === 'routes') {
        routes.focus(k);
        return;
      }
      if (bloodNames.includes(k)) {
        vial = k;
        q('vial').value = k;
        series();
      }
      focus = k;
      q('organ').value = k;
      if (tab !== 'map') go('map', layer);
      else paint();
    }
    function fill(keys) {
      for (const k of keys) q(k).value = Number(c[k].toPrecision(10));
    }
    function updateInputs() {
      const custom = !!c.custom;
      q('protocol').hidden = custom;
      q('synthetic').hidden = !custom;
      for (const k of ['meal', 'mg', 'hours', 'events', 'mode']) q(k).value = c[k];
      q('hours').options[1].disabled = c.events === 5 || day;
      q('time').max = model.minutes;
      q('sugar').value = day ? 'day' : 'fixed';
      q('glucose').disabled = day;
      q('curve').options[3].disabled = custom;
      for (const button of all('layer')) button.hidden = custom && targets.includes(attr(button, 'layer'));
      if (custom && curve === 'urine') curve = 'mass';
      q('curve').value = curve;
      q('organ').value = focus;
      q('vial').value = vial;
      fill([...flowKeys, 'cells', 'hct', 'glucose', 'filtration', 'egfr']);
      q('ratio').value =
        abs(c.hct - 0.45) > 1e-6
          ? 'manual'
          : abs(c.cells - 0.37) < 1e-5
            ? 'ema'
            : abs(model.flow.B - 0.66) < 1e-5
              ? 'whole'
              : abs(model.rows[0].sample.cellShare - 0.368) < 1e-5
                ? 'mass'
                : 'manual';
      for (const [k, v] of Object.entries(c.custom || E.tracer)) q('tr-' + k).value = v;
      press('site', site);
      press('filter', filter);
      const m = custom
        ? x(model.mg) + ' mg · ' + x(model.mw) + ' g/mol'
        : c.events === 1
          ? t('단회 경구 모형', 'Single oral input')
          : t('24시간 간격 5회 · 마지막 투입 후', '5 inputs 24 h apart · after last input');
      text('history', m + ' · ' + t('전신 도달률 가정 ', 'Assumed availability ') + pc(model.flow.F));
      text('check', t('최대 질량 오차 ', 'Max imbalance ') + model.residual.toExponential(1) + ' mg');
      text('end', c.hours + ' h');
    }
    function run(patch = {}, useDay = day) {
      const next = { ...c, ...patch };
      if (next.events === 5 || useDay) next.hours = 24;
      let result;
      try {
        result = E.pair(next, useDay ? glucoseDay() : null);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        warn(
          t(
            '물성이나 혈류 입력을 확인하세요. 두 제거 계수의 합은 0.01 L/h 이상이어야 합니다. 마지막 계산을 유지합니다.',
            'Check inputs. Combined removal coefficients must be at least 0.01 L/h. Showing the last valid result.',
          ),
        );
        return false;
      }
      warn();
      c = next;
      day = useDay;
      models = result;
      model = models[site];
      minute = min(model.minutes, minute);
      updateInputs();
      series();
      showLayer(layer);
      pause();
      return true;
    }
    function useTracer(first = false) {
      const m = {};
      for (const k of Object.keys(E.ranges)) {
        const n = q('tr-' + k);
        if (!first && !n.reportValidity()) return false;
        m[k] = first ? E.tracer[k] : n.valueAsNumber;
      }
      return run({ custom: m, events: 1, meal: 'fast', mode: 'unchanged', hours: 24 }, false);
    }
    function go(k, aim) {
      warn();
      tab = k;
      press('tab', ['pet', 'course'].includes(tab) ? 'circulation' : tab);
      root.dataset.tab = tab;
      const research = inStudy();
      q('pairing').hidden = research;
      for (const name of studies) q(name).hidden = name !== k;
      if (k !== 'cohort') trial.set(false);
      if (k !== 'course') course.set(false);
      if (k !== 'pet') pet.set(false);
      if (k !== 'circulation') circulation.set(false);
      if (k !== 'paired') paired.set(false);
      if (k !== 'response') response.set(false);
      routes.set(k === 'routes', aim);
      if (k === 'course') course.set(true, aim);
      if (k === 'pet') pet.set(true);
      if (k === 'circulation') circulation.set(true, aim);
      if (k === 'paired') paired.set(true, aim);
      if (k === 'response') response.set(true);
      if (k === 'cohort') trial.set(true);
      for (const name of ['blood', 'kidney', 'tracer']) q(name).hidden = name !== k;
      q('sites').hidden = k !== 'map';
      lab.set(k === 'forecast');
      root.closest('.w-dialog-body').scrollTop = 0;
      if (research) {
        pause();
        return;
      }
      if (k === 'tracer' && !c.custom) useTracer(true);
      if (k === 'kidney' && c.custom) {
        run(reference(), false);
        warn(
          t(
            '가상 물질에는 요당 모형이 없어 기준 약물로 복원했습니다.',
            'The tracer has no urine glucose model. Restored the reference drug.',
          ),
        );
      }
      curve = k === 'kidney' ? 'urine' : k === 'tracer' ? 'mass' : 'blood';
      q('curve').value = curve;
      const mode = k === 'blood' ? 'blood' : k === 'kidney' ? 'abdomen' : 'body';
      showLayer(aim || mode);
      series();
      pause();
    }
    function values(keys) {
      const out = {};
      for (const k of keys) {
        const el = q(k);
        if (el.disabled) continue;
        if (!el.reportValidity()) return null;
        out[k] = el.valueAsNumber;
      }
      return out;
    }
    function defaults(keys) {
      return Object.fromEntries(keys.map((k) => [k, E.standard[k]]));
    }
    function restore() {
      site = 'muscle';
      focus = 'liver';
      vial = 'vein';
      filter = 'all';
      curve = 'blood';
      minute = 120;
      seconds = 0;
      tab = 'map';
      run(reference(), false);
      go('map');
      scene.reset();
    }
    group('tab', (k) => go(k));
    group('layer', (k) => {
      if (k === 'blood' && tab !== 'blood') go('blood', k);
      else if (targets.includes(k) && tab !== 'kidney') go('kidney', k);
      else if (!targets.includes(k) && k !== 'blood' && tab === 'blood') go('map', k);
      else {
        showLayer(k);
        paint();
      }
    });
    group('site', (k) => {
      site = k;
      model = models[k];
      press('site', k);
      series();
      pause();
    });
    group('filter', (k) => {
      filter = k;
      press('filter', k);
      paint();
    });
    for (const k of ['meal', 'mg', 'events', 'hours'])
      on(q(k), 'change', () => {
        const v = q(k).value;
        run({ [k]: k === 'meal' ? v : Number(v) });
      });
    on(q('organ'), 'change', () => pick(q('organ').value));
    on(q('vial'), 'change', () => {
      vial = q('vial').value;
      showLayer(layer);
      curve = 'blood';
      q('curve').value = curve;
      series();
      paint();
    });
    on(q('curve'), 'change', () => {
      curve = q('curve').value;
      series();
    });
    on(q('time'), 'input', () => seek(q('time').valueAsNumber));
    click('play', () => {
      if (playing) return pause();
      if (minute >= model.minutes) minute = 0;
      playing = true;
      elapsed = 0;
      text('play', t('일시 정지', 'Pause'));
      paint();
      sync();
    });
    for (const [id, time] of Object.entries({ zero: 0, two: 120, eight: 480 })) click(id, () => seek(time));
    click('peak', () => seek(model.peak.minute));
    click('end', () => seek(model.minutes));
    click('out', () => scene.zoom(1 / 1.2));
    click('in', () => scene.zoom(1.2));
    click('home', scene.reset);
    click('target', () => {
      showLayer('pocket');
      paint();
    });
    click('save', () =>
      download(
        E.csv(model),
        'hwm-' + (c.custom ? 'tracer' : 'empagliflozin') + '-' + site + '-' + c.hours + 'h.csv',
      ),
    );
    for (const k of ['standard', 'real', 'reset']) click(k, restore);
    for (const el of [q('ledger').parentElement, q('flows')]) on(el, 'toggle', paint);
    on(q('ratio'), 'change', () => {
      const mode = q('ratio').value;
      if (mode === 'manual') return;
      const H = 0.45;
      q('hct').value = H;
      q('cells').value =
        mode === 'ema'
          ? 0.37
          : mode === 'whole'
            ? (0.66 - (1 - H)) / H
            : (0.368 * (1 - H)) / ((1 - 0.368) * H);
    });
    for (const k of ['hct', 'cells']) on(q(k), 'input', () => (q('ratio').value = 'manual'));
    on(q('sugar'), 'change', () => {
      q('glucose').disabled = q('sugar').value === 'day';
    });
    for (const [id, keys] of [
      ['flow', flowKeys],
      ['sample', ['hct', 'cells']],
      ['pd', ['filtration', 'glucose']],
      ['renal', ['egfr', 'mode']],
    ]) {
      click(id + '-reset', () => run(defaults(keys), id === 'pd' ? false : day));
      click(id + '-apply', () => {
        const patch = values(keys.filter((k) => k !== 'mode'));
        if (!patch) return;
        if (id === 'renal') patch.mode = q('mode').value;
        run(patch, id === 'pd' ? q('sugar').value === 'day' : day);
      });
    }
    click('tracer-apply', () => useTracer());
    click('tracer-reset', () => useTracer(true));
    on(document, 'visibilitychange', () => {
      if (document.hidden) pause();
      else paint();
    });
    on(reduced, 'change', () => {
      if (reduced.matches) pause();
    });
    const observer = new IntersectionObserver((entries) => {
      validScene = entries.at(-1).isIntersecting;
      if (tab === 'cohort') return trial.visible(validScene);
      if (tab === 'response') return response.visible(validScene);
      if (tab === 'course') return course.visible(validScene);
      if (tab === 'pet') return pet.visible(validScene);
      if (tab === 'circulation') return circulation.visible(validScene);
      if (tab === 'paired') return paired.visible(validScene);
      if (tab === 'routes') {
        routes.visible(validScene);
        return;
      }
      if (validScene) paint();
      else if (!inStudy()) scene.set({}, false);
    });
    observer.observe(q('stage'));
    // Keep the clock and graph working when the visual is above the
    // viewport on small screens. Rendering pauses, not the experiment.
    for (const key of ['meal', 'mg', 'hours', 'events']) if (initial[key] != null) c[key] = initial[key];
    if (!run({}, initial.day === true && available)) run(reference(), false);
    go(initial.tab || 'map', initial.layer);
    return {
      dispose() {
        abort.abort();
        cancelAnimationFrame(frame);
        observer.disconnect();
        pet.set(false);
        trial.dispose();
        course.dispose();
        circulation.dispose();
        paired.dispose();
        response.dispose();
        routes.dispose();
        scene.dispose();
        lab.dispose();
        solver.dispose();
      },
    };
  }
  S.ExposureLab = Object.freeze({ request, markup: V.markup, create });
})(globalThis.HWMStudio);
