/* A synthetic visit. Draws for inference are independent of the reference
 * participant, and no change is copied into an enrollment or export. */
(function (S) {
  'use strict';
  const V = S.ExposureView,
    L = S.TrialLevels,
    T = S.Trial;
  const { num } = S.TrialCharts;
  const draws = [2, 6],
    times = L.hours.slice(2);
  const key = (k) => 'vp-l-' + k;
  function bar(t) {
    return `<section class="vp-bar vp-l-bar" id="xp-vp-l-bar" hidden>
   <div class="vp-study-title"><b>${t('엠파글리플로진 · 10 mg 1회', 'Empagliflozin · Single 10 mg event')}</b><small>${t('모의 채혈 · 첫 24시간', 'Synthetic sampling · First 24 h')}</small></div>
   <div><small>${t('3D로 볼 경로', '3D trajectory')}</small>${V.group(key('display'), { example: t('추정 예시', 'Estimated example'), reference: t('가상 원본', 'Simulated reference') })}</div>
   ${V.btn(key('study'), t('실측 검증 보기 ↗', 'See study errors ↗'))}
   </section>`;
  }
  function markup(t) {
    const hdr = t('채혈 시점', 'Sample times');
    return `<section id="xp-vp-levels" class="vp-lab" hidden>
   ${S.TrialOrderUI.tabs(t)}
   <div class="vp-axes vp-l-tools">
    ${V.select(key('source'), hdr, { both: t('2시간 + 6시간', '2 h + 6 h'), latest: t('6시간만', '6 h only'), early: t('2시간만', '2 h only'), prior: t('채혈 전', 'Before sampling') })}
    ${V.select(key('noise'), t('가정한 로그 잔차 분산', 'Assumed log residual variance'), { main: t('기본 오차', 'Default noise'), wide: t('오차 크게', 'Larger noise') })}
    ${V.btn(key('reset'), t('초기화', 'Reset'))}
   </div>
   <small id="xp-vp-l-desc"></small>
   <div class="vp-l-inputs">${draws.map((h) => `<label class="vp-adjust"><span>${h} h</span><input type="range" id="xp-vp-l-${h}" autocomplete="off" min="50" max="150" step="1" value="100" aria-label="${h} h · ${t('가상 채혈값 배율', 'Simulated sample scale')} (%)"><output id="xp-vp-l-out-${h}" for="xp-vp-l-${h}"></output></label>`).join('')}</div>
   ${S.TrialOrderUI.markup(t)}
   <div id="xp-vp-l-alone"><section class="vp-l-box vp-ribbon">
    <div class="vp-ribbon-h"><div><small id="xp-vp-l-label"></small><strong id="xp-vp-l-point"></strong></div><div><small>${t('다음 측정값의 중앙 80%', 'Middle 80% of readings')}</small><b id="xp-vp-l-limit"></b></div></div>
    <div class="vp-l-lines">
    <div class="vp-l-line"><span>h</span><span>${t('예측 범위', 'Forecast range')}</span><span>${t('예측', 'Model')}</span><span>${t('가상 원본', 'Ref.')}</span></div>
    ${times.map((h) => `<button type="button" class="vp-l-line" data-xp-vp-l-time="${h}"><span>${h}</span><span id="xp-vp-l-band-${h}" aria-hidden="true"></span><b id="xp-vp-l-y-${h}"></b><em id="xp-vp-l-ref-${h}"></em></button>`).join('')}
    </div>
    <div class="vp-ribbon-key vp-l-key"><span>${t('예측', 'Forecast')}</span><span>P10–90</span><span>${t('가상 원본', 'Reference')}</span></div>
   </section>
   <small id="xp-vp-l-detail"></small><small id="xp-vp-l-info"></small></div>
   <div id="xp-vp-l-limit-alert" class="vp-alert" hidden>${t('소수의 경로에 가중치가 집중됐습니다. 이 조합에서는 난수에 따라 결과가 크게 달라질 수 있습니다.', 'A few paths carry most of the weight. Estimates can be very sensitive to the random seed here.')}</div>
   <div class="vp-alert" id="xp-vp-l-caution"></div>
   <details><summary>${t('예측값과 3D 경로가 왜 다른가요?', 'Why does the 3D example differ?')}</summary>
    <p>${t('연령·성별·BMI·eGFR·흡연 이력이 같은 4,096가지 약물 이동 경로를 만듭니다. 채혈값과 가깝게 지나가는 경로의 비중을 높입니다. 선택한 시점만 예측에 쓰고 이후의 가상 원본은 대조용으로 둡니다.', '4,096 paths share age, recorded sex, BMI, eGFR and smoking history. We favor paths close to the chosen samples. Later simulated reference values are reserved for comparison.')}</p>
    <p>${t('표는 시점별 가중 기하평균입니다. 3D 예시는 여섯 시점에서 그 평균에 가까운 하나의 경로입니다. 경로 하나를 끝까지 따라가므로 흡수 전·중심·말초·제거량의 합이 유지됩니다. 점선은 가상 원본입니다.', 'The table shows weighted geometric means. The estimated 3D example follows one path close to those means across six times. Its depot, central, peripheral and eliminated amounts sum to the initial amount. The dashed line is the synthetic reference.')}</p>
    <p>${t('범위는 모형 안의 개인차와 독립적인 로그 측정 오차를 포함합니다. 유효 경로 수는 가중치가 얼마나 고르게 나뉘었는지 나타냅니다. 이 계산으로 치료 효과나 복용량을 결정할 수 없습니다.', 'Ranges include modeled variation and independent log observation noise. Effective paths measure weight concentration. Unsuitable for treatment or dose decisions.')}</p>
   </details>
   </section>`;
  }
  function create(api) {
    const { node, bind, listen, toggle, mark, write, show, set, val, t, draw, seek, openStudy } = api;
    const pair = S.TrialOrderUI.create(api);
    let cache,
      view = 'example',
      frame = 0,
      focus = 8,
      display;
    const source = () => val('l-source');
    function clear() {
      cancelAnimationFrame(frame);
      cache = display = null;
      focus = 8;
      for (const h of draws) set('l-' + h, 100);
    }
    api.signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
    bind('l-reset', () => {
      clear();
      pair.reset();
      set('l-source', 'both');
      set('l-noise', 'main');
      view = 'example';
      draw();
    });
    bind('l-study', openStudy);
    toggle('l-display', (v) => {
      view = v;
      draw();
    });
    toggle('l-time', (v) => {
      focus = Number(v);
      set('minute', 60 * focus);
      seek();
    });
    for (const k of ['l-source', 'l-noise']) listen(k, 'change', draw);
    for (const h of draws)
      listen('l-' + h, 'input', () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (!api.signal.aborted && !node('levels').hidden && !node('individual').hidden) draw();
        });
      });
    function clock(minute) {
      if (!display) return;
      const h = times.reduce((a, b) => (Math.abs(minute - 60 * b) < Math.abs(minute - 60 * a) ? b : a));
      if (h === focus && display.active === h) return;
      focus = display.active = h;
      pair.clock(h);
      const i = times.indexOf(h);
      mark('l-time', h);
      write('l-label', h + ' h · ' + t('예측 농도', 'Predicted concentration'));
      write('l-point', num(display.estimate.point[i], 2) + ' ng/mL');
      write('l-limit', display.estimate.limits[i].map((y) => num(y, 2)).join(' – '));
      write(
        'l-detail',
        `${h} h · ${t('채혈 전 예측', 'Prior')} ${num(cache.prior.point[i], 2)} → ${t('현재', 'Current')} ${num(display.estimate.point[i], 2)} · ${t('3D 경로', '3D path')} ${num(display.curve.read(h).plasma, 2)} ng/mL`,
      );
    }
    function readings(prefix, reference, mode) {
      const levels = [];
      for (const [i, h] of draws.entries()) {
        const control = prefix + '-' + h,
          enabled = mode === 'both' || mode === (i ? 'latest' : 'early');
        const value = reference.read(h).plasma * (+val(control) / 100);
        node(control).disabled = !enabled;
        const caption = enabled ? `${num(value)} · ${val(control)}%` : t('제외', 'Omitted');
        write(prefix + '-out-' + h, caption);
        node(control).setAttribute(
          'aria-valuetext',
          enabled ? `${num(value, 2)} ng/mL · ${val(control)}%` : caption,
        );
        if (enabled) levels.push(value);
      }
      return levels;
    }
    function timeline(q, p, cfg, seed, minute) {
      pair.prepare();
      const { smoking, variable } = cfg;
      const fingerprint = [q.age, +q.female, q.bmi, q.egfr, smoking, seed].join('/');
      if (!cache || cache.key !== fingerprint) {
        const bank = L.bank(q, { smoking, seed });
        cache = { bank, key: fingerprint, prior: L.condition(bank) };
      }
      const reference = T.kinetics(p, 10, false);
      const mode = source(),
        noise = val('l-noise') === 'main' ? L.variance : L.alternative;
      const levels = readings('l', reference, mode);
      const experiment = [mode, noise, ...levels].join('/');
      if (experiment !== cache.last) {
        cache.estimate =
          mode === 'prior' && noise === L.variance
            ? cache.prior
            : L.condition(cache.bank, levels, mode, noise);
        cache.example = T.kinetics(cache.estimate.example, 10, false);
        cache.last = experiment;
      }
      const a = cache.estimate,
        curve = view === 'example' ? cache.example : reference;
      display = { estimate: a, curve };
      mark('l-display', view);
      const ref = times.map((h) => reference.read(h).plasma);
      const ceiling = Math.max(...ref, ...a.limits.map((pair) => pair[1])) * 1.04;
      const percent = (y) => num((y / ceiling) * 100, 3) + '%';
      times.forEach((h, i) => {
        const [lo, hi] = a.limits[i];
        const row = node('l-band-' + h);
        row.innerHTML = `<i style="left:${percent(lo)};width:${percent(hi - lo)}"></i><b style="left:${percent(a.point[i])}"></b><em style="left:${percent(ref[i])}"></em>`;
        write('l-y-' + h, num(a.point[i]));
        write('l-ref-' + h, num(ref[i]));
        row.parentElement.setAttribute(
          'aria-label',
          `${h} h · ${t('예측', 'Forecast')} ${num(a.point[i], 2)}, P10–90 ${num(lo, 2)}–${num(hi, 2)}, ${t('가상 원본', 'Reference')} ${num(ref[i], 2)} ng/mL`,
        );
      });
      const smoke = {
        never: t('비흡연', 'Never smoked'),
        former: t('과거 흡연', 'Former smoker'),
        current: t('흡연', 'Current smoker'),
      };
      write(
        'l-info',
        `${t('유효 경로', 'Effective paths')} ${num(a.effective, 1)} / ${L.count} · σ² ${noise} · ${smoke[smoking]}${variable ? '' : t(' · 가상 원본은 고정 효과만', ' · Fixed reference')}`,
      );
      show('l-limit-alert', !node('l-alone').hidden && a.effective < 200);
      const last = S.TrialData.levels.hours.at(-1);
      write(
        'l-caution',
        t(
          `연구용 모의실험입니다. 별도 건강인 연구에서 두 번 채혈한 모형의 24시간 범위에 실제 측정값 ${last.n}개 중 ${last.covered}개만 들었습니다.`,
          `Research only. In a separate healthy-adult study, the two-sample 24 h range covered only ${last.covered} of ${last.n} readings.`,
        ),
      );
      pair.render(cfg, noise, mode, a, levels, view, readings);
      clock(minute);
      return { curve, original: view === 'example' ? reference : null };
    }
    return {
      clear,
      timeline,
      clock,
      other: pair.other,
      release: pair.release,
      example: () => view === 'example',
    };
  }
  S.TrialLevelsUI = Object.freeze({ create, markup, bar });
})(globalThis.HWMStudio);
