/* Blend at the issue time. No values from the target clock enter this view. */
(function (S) {
  'use strict';
  const C = S.DailyContext;
  const components = ['carry', 'transition', 'future'];
  const colors = ['#62deca', '#99bfff', '#f9b36e'];
  const methods = [...components, ...C.methods];
  const labels = (t) => ({
    context: t('최근 30초', '30 s history'),
    online: t('과거 오차로 보정', 'Feedback'),
    current: t('현재 3초', 'Current 3 s'),
    fixed: t('고정 비율', 'Fixed'),
    uniform: t('같은 비율', 'Equal'),
    manual: t('직접 조절', 'Manual'),
  });
  const options = (t) => S.DailyView.options(labels(t));
  function controls(t, c) {
    return `<div class="dy-blends" id="ys-blends" hidden>
    <div class="ys-row">
     <select id="ys-blend" aria-label="${t('모델을 섞는 방식', 'Blend rule')}">${options(t)}</select>
     <button id="ys-edit" type="button">${t('비율 조절', 'Adjust')}</button>
     <button id="ys-blend-study" type="button">${t('검증', 'Results')}</button>
    </div>
    <div id="ys-weights" hidden>
     <div class="dy-fractions">
       ${components
         .map(
           (k, i) => `<label style="--tone:${colors[i]}">
         <span>${c.models[k]} <b id="ys-fraction-${i}"></b></span>
         <input type="range" min="0" max="100" step="1" id="ys-fader-${i}" aria-label="${c.models[k]} %" hidden>
       </label>`,
         )
         .join('')}
     </div>
     <div id="ys-traces" aria-hidden="true"></div>
     <div id="ys-weight-clock" class="ys-between"></div>
    </div>
    <p id="ys-weight-note" class="ys-small"></p>
   </div>`;
  }
  function report(t, c) {
    const names = { ...c.models, ...labels(t) };
    const name = t('평가할 모델', 'Model to evaluate');
    return `<details class="dy-info" id="ys-blend-report">
     <summary>${t('이력과 보정이 도움이 됐나?', 'Did history or feedback help?')}</summary>
     <p>${t(
       '같은 18명의 13,776개 구간을 다시 분석했습니다. 30초 이력 모델은 전이표보다 Brier 점수가 0.0043 높았습니다. 차이의 95% 구간은 −0.0020~+0.0104입니다. 18명 중 6명에서만 오차가 줄었습니다.',
       'We revisited 13,776 intervals in the same 18 people. The history model scored 0.0043 higher than Table on Brier. The 95% interval was −0.0020 to +0.0104. Six of 18 people improved.',
     )}</p>
     ${S.DailyView.table(
       [t('모델', 'Model'), 'Brier', t('적중률', 'Correct'), t('유지', 'Same'), t('변경', 'Changed')],
       methods.map((k) => {
         const accuracy = (key) => S.DailyView.pct(C.stats[key].methods[k].accuracy);
         return [
           names[k],
           C.stats.next.methods[k].brier.toFixed(4),
           accuracy('next'),
           accuracy('same'),
           accuracy('changed'),
         ];
       }),
       'dy-dense dy-validation',
     )}
     <h4>${t('높은 확률만 남기면?', 'What if we keep only confident calls?')}</h4>
     <div class="ys-row dy-selectors">
       <select id="ys-assess" aria-label="${name}">${S.DailyView.options(Object.fromEntries(methods.map((k) => [k, names[k]])))}</select>
       <select id="ys-cutoff" aria-label="${t('동작 확률 기준', 'Top probability threshold')}">
        <option value="0">${t('모두', 'All')}</option>
        <option value="0.6">≥ 60%</option><option value="0.8" selected>≥ 80%</option>
       </select>
     </div>
     <div id="ys-selectivity" aria-live="polite"></div>
     <p class="ys-small">${t(
       '채택률은 기준을 넘긴 구간의 비율이고, 적중률은 그 안에서 맞힌 비율입니다. 먼저 참여자마다 같은 비중을 줍니다. 변경 여부는 두 시점의 영상 판정을 보고 사후에 나눴습니다. 직접 조절한 비율은 평가에서 제외합니다.',
       'Coverage is the share reaching the cutoff. Accuracy is conditional on keeping those calls. We give people equal weight before selection. Same and changed groups use both video labels, available only in hindsight. Manual weights are unevaluated.',
     )}</p>
     <button type="button" id="ys-compare">${t('내 예측에서 비교', 'Try in forecast')}</button>
    </details>`;
  }
  function selectivity(t, key, cutoff) {
    const { pct, num, table } = S.DailyView;
    const value = (section) => {
      const group = C.stats[section],
        m = group.methods[key];
      return cutoff === '0' ? { n: group.n, coverage: 1, accuracy: m.accuracy } : m.select[cutoff];
    };
    const checks = ['next', 'same', 'changed'];
    const rowNames = [t('전체', 'All'), t('유지', 'Same'), t('변경', 'Changed')];
    const grid = table(
      [t('구간', 'Window'), t('채택 수', 'Kept'), t('채택률', 'Coverage'), t('적중률', 'Accuracy')],
      checks.map((k, i) => {
        const o = value(k);
        return [rowNames[i], num(o.n), pct(o.coverage), pct(o.accuracy)];
      }),
      'dy-validation',
    );
    const v = value('changed');
    const check = C.stats.postHocChangedAt80[key];
    let message;
    if (cutoff === '0.8' && check?.correct === 0)
      message = t(
        `동작이 바뀐 구간 중 ${v.n}개를 채택했지만, 전부 원래 동작을 고르면서 하나도 맞히지 못했습니다.`,
        `All ${v.n} retained changed windows predicted the original activity. None was correct.`,
      );
    else
      message = t(
        `동작이 달라졌을 때 ${pct(v.coverage)}를 채택하고, 그중 ${pct(v.accuracy)}를 맞혔습니다.`,
        `For changed activities, coverage was ${pct(v.coverage)} and accuracy among those calls was ${pct(v.accuracy)}.`,
      );
    return grid + `<p>${message}</p>`;
  }
  function split(weights, index, value) {
    const j = (index + 1) % 3,
      k = (index + 2) % 3;
    const left = 100 - value;
    const total = weights[j] + weights[k];
    const out = [];
    out[index] = value;
    out[j] = Math.round(left * (total > 0 ? weights[j] / total : 0.5));
    out[k] = left - out[j];
    return out;
  }
  function traces(rows) {
    return rows
      .map(
        ({ w }) =>
          `<span>${w.map((x, i) => `<i style="height:${100 * x}%;background:${colors[i]}"></i>`).join('')}</span>`,
      )
      .join('');
  }
  function setup({ t, c, q, on, click, txt, val, set, select, choose, refresh, initial }) {
    let method = Object.hasOwn(labels(t), initial) ? initial : 'context';
    let manual = [7, 35, 58];
    let latest = null;
    const read = (f) =>
      C.read(
        f,
        method,
        manual.map((x) => x / 100),
      );
    function adjust(i) {
      manual = split(manual, i, Number(q('fader-' + i).value));
      refresh();
    }
    function pick(key) {
      if (key === 'manual' && method !== 'manual' && latest) {
        // On a group, the means of the weights are a useful starting point
        // for a fixed blend. Its resulting probabilities can differ.
        manual = split(latest.w, 0, Math.round(100 * latest.w[0]));
      }
      method = key;
      val('blend', key);
      refresh();
    }
    function test() {
      set('selectivity', selectivity(t, q('assess').value, q('cutoff').value));
    }
    on(q('blend'), 'change', () => pick(q('blend').value));
    for (let i = 0; i < 3; i++) on(q('fader-' + i), 'input', () => adjust(i));
    click('edit', () => pick(method === 'manual' ? 'context' : 'manual'));
    for (const key of ['assess', 'cutoff']) on(q(key), 'change', test);
    click('blend-study', () => {
      val('assess', method === 'manual' ? 'context' : method);
      test();
      select('results', 'blend');
    });
    click('compare', () => {
      const k = q('assess').value;
      if (components.includes(k)) choose(k);
      else {
        pick(k);
        choose('blend');
      }
      select('forecast');
    });
    val('blend', method);
    val('assess', method === 'manual' ? 'context' : method);
    test();
    function show(s, visible, grouped) {
      const frame = s.issue;
      q('blends').hidden = !visible;
      q('weights').hidden = !frame;
      const editing = method === 'manual';
      const locked = editing && !frame;
      const now = frame && read(frame);
      latest = now;
      txt('edit', editing ? t('자동으로', 'Auto') : t('비율 조절', 'Adjust'));
      q('edit').disabled = !frame;
      txt('blend-study', editing ? t('모델 검증', 'Models') : t('검증', 'Results'));
      for (let i = 0; i < 3; i++) {
        txt('fraction-' + i, frame ? S.DailyView.pct(now.w[i], editing ? 0 : 1) : '—');
        val('fader-' + i, manual[i]);
        q('fader-' + i).hidden = !editing;
        q('fader-' + i).disabled = locked;
      }
      const limit = frame ? frame.end / 3 : 0;
      const source = frame ? s.frames.slice(Math.max(0, limit - 10), limit) : [];
      const strip = source.map(read);
      set('traces', traces(strip));
      set(
        'weight-clock',
        frame
          ? `<span>${source[0].end - 3} s</span><span>${t('3초별 비중', 'Weights every 3 s')}</span><span>${frame.end} s</span>`
          : '',
      );
      const notes = {
        current: t(
          '현재 3초의 동작 확률과 움직임 크기만으로 비율을 정합니다.',
          'Weights use activity estimates and movement in the current three seconds.',
        ),
        context: t(
          '최근 최대 30초에서 동작의 지속 시간과 움직임 변화를 읽어 비율을 정합니다.',
          'Weights reflect persistence and motion over the latest 30 s or less.',
        ),
        online: t(
          '18초부터 15초 전 예측을 현재 추정과 비교합니다. 잘못 인식한 동작이 보정을 흐릴 수 있습니다.',
          'From 18 s, compare forecasts made 15 s ago with current recognition. Recognition errors can bias the update.',
        ),
        fixed: t(
          '22명의 학습 자료에서 평균 확률 오차를 최소화한 고정 비율입니다.',
          'Constant weights fitted to minimize Brier score in the 22 training participants.',
        ),
        uniform: t('세 예측을 똑같은 비율로 평균냅니다.', 'The three forecasts receive equal weights.'),
        manual: t(
          '한 비율을 바꾸면 나머지 둘이 조정됩니다. 이 수동 조합은 검증 및 CSV에서 제외합니다.',
          'Changing one share rescales the other two. Manual blends are excluded from validation and CSV.',
        ),
      };
      let detail = notes[method];
      if (grouped && ['context', 'current', 'online'].includes(method))
        detail +=
          ' ' + t('비율과 예측은 각각 집단 평균입니다.', 'Weights and forecasts are averaged separately.');
      txt('weight-note', detail);
      q('blends').dataset.method = method;
      return { p: now?.p, label: labels(t)[method] };
    }
    return { show };
  }
  S.DailyBlend = Object.freeze({ controls, report, setup, split });
})(globalThis.HWMStudio);
