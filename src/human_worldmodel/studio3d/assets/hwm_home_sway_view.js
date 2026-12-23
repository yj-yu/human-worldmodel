/* One reference speed drives all four conditions in a synthetic minute. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    Q = S.HomeSway;
  const tasks = ['OR', 'CR', 'OF', 'CF'];
  const names = (t) => [
    t('바닥 · 눈 뜸', 'Firm · open'),
    t('바닥 · 감음', 'Firm · closed'),
    t('폼 · 눈 뜸', 'Foam · open'),
    t('폼 · 감음', 'Foam · closed'),
  ];
  const methods = (t) => ({
    regression: [t('회귀식', 'Fit'), t('38명의 자료로 구한 회귀식', 'Regression fitted to 38 people')],
    ratio: [t('비율', 'Ratio'), t('각 조건의 평균 비율 적용', 'Apply the geometric mean ratio')],
    sample: [
      t('가상 표본', 'Sample'),
      t('세 조건에서 함께 나타난 편차 반영', 'Include correlated variation across tasks'),
    ],
  });
  const fmt = (x) => x.toFixed(1);
  function markup(t, b) {
    const label = t('평소 머리 속도', 'Baseline head speed');
    return `<div id="hm-st-profile" hidden>
    <label for="hm-st-base">${label} <span><output id="hm-st-anchor" for="hm-st-base"></output> mm/s</span></label>
    <input type="range" id="hm-st-base" min="4" max="11" value="6.7" step="0.1" aria-label="${label}"/>
    <div class="hm-st-select" role="group" aria-label="${t('예측 방식', 'Method')}">${Object.entries(
      methods(t),
    )
      .map(([mode, [title, help]]) => b('mode-' + mode, help, title))
      .join('')}</div>
    <div id="hm-st-method"></div>
    <div class="hm-st-series">
    <div><span>${t('조건', 'Task')} · mm/s</span><span>PDS</span><span>${t('모형', 'Model')}</span></div>
    ${names(t)
      .map((name, i) =>
        b(
          'task-' + tasks[i],
          name,
          `<span>${name}</span><span>${fmt(Q.preset(tasks[i]).speed)}</span><b></b>`,
        ),
      )
      .join('')}
    </div>
    <div id="hm-st-clip"><span>${t('모의 동작 · 1분 평균', 'Animation · 1 min mean')}</span><span><b id="hm-st-projected"></b> mm/s</span></div>
    <div class="hm-st-select">${b('reset', t('기본 설정 복원', 'Restore default motion'), t('기본', 'Reset'))}
    ${b('draw', t('새 가상 표본 생성', 'Draw a new sample'), t('새 표본', 'New draw'))}
    ${b('done', t('동작 보기', 'Show motion'), t('동작 보기', 'Motion'))}</div></div>`;
  }
  function create({ $, btn, t, signal, change, redraw, pause }) {
    const pane = $('profile'),
      range = $('base'),
      launcher = btn('profile'),
      labels = methods(t);
    let seed = Q.seed,
      model = null;
    const baseline = () => model?.reference ?? 6.7;
    const select = (value, condition) => {
      pause();
      change(value, condition);
    };
    function tune(value) {
      select(Q.profile(value, model?.mode ?? 'regression', model?.seed ?? Q.seed));
    }
    range.addEventListener('input', () => tune(range.valueAsNumber), { signal });
    function edit(open, focus = true) {
      if (open) pause();
      pane.hidden = !open;
      $('card').dataset.adjusting = String(open);
      launcher.setAttribute('aria-expanded', String(open));
      if (focus) {
        (open ? range : launcher).focus({ preventScroll: true });
        if (open) pane.scrollTop = 0;
        redraw();
      }
    }
    launcher.setAttribute('aria-controls', pane.id);
    function update(current, condition) {
      model = current;
      const base = fmt(baseline());
      const mode = model?.mode;
      launcher.textContent = model ? base : t('속도', 'Speed');
      launcher.title =
        t('평소 머리 속도 조절', 'Set baseline head speed') + (model ? ' · ' + base + ' mm/s' : '');
      launcher.setAttribute('aria-label', launcher.title);
      launcher.dataset.custom = String(!!model);
      range.value = base;
      range.setAttribute('aria-valuetext', base + ' mm/s');
      $('anchor').textContent = base;
      for (const m in labels) btn('mode-' + m).setAttribute('aria-pressed', String(m === mode));
      const info = $('method');
      info.textContent =
        mode === 'sample'
          ? t('가상 표본', 'Sample') +
            ' #' +
            model.seed +
            ' · ' +
            t('조건 간 편차 반영', 'Linked task variation')
          : mode
            ? labels[mode][1]
            : t('기본 동작 · 바닥에서 눈 뜰 때 기준', 'Default · baseline is eyes open on firm floor');
      const target = model?.target ?? S.SwayProfiles.expected;
      const cap = Math.max(30, ...Object.values(target));
      tasks.forEach((c, i) => {
        const b = btn('task-' + c);
        b.setAttribute('aria-pressed', String(c === condition));
        b.querySelector('b').textContent = fmt(target[c]);
        b.setAttribute(
          'aria-label',
          names(t)[i] +
            ', PDS ' +
            fmt(Q.preset(c).speed) +
            ', ' +
            t('모형', 'model') +
            ' ' +
            fmt(target[c]) +
            ' mm/s',
        );
        b.style.setProperty('--st-fill', ((target[c] * 100) / cap).toFixed(2) + '%');
      });
    }
    function command(key) {
      if (key === 'profile' || key === 'done') edit(key === 'profile');
      else if (key === 'reset') select(null);
      else if (key === 'draw') select(Q.person(++seed));
      else if (key.startsWith('mode-')) select(Q.profile(baseline(), key.slice(5), model?.seed ?? Q.seed));
      else if (key.startsWith('task-')) select(model, key.slice(5));
      else return false;
      return true;
    }
    return {
      edit,
      update,
      command,
      get active() {
        return !pane.hidden;
      },
    };
  }
  S.HomeSwayView = Object.freeze({ markup, create, tasks });
})(globalThis);
