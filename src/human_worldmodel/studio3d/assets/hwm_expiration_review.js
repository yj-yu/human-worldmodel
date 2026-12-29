/* Display only frozen, weighted survey results. Changing the review sample or
 * error summary never changes the fitted model or the synthetic effort. */
(function (S) {
  'use strict';
  const data = S.ExpirationScores;
  const methods = ['history', 'memory', 'replay', 'blend', 'two', 'joint'];
  const n = (a) => a.toLocaleString('en-US');
  const ml = (a) => a.toFixed(2) + ' mL';
  function markup(t, l, b) {
    const link = S.WorldView.research(t, 'expiration');
    return `<div id="xp-review" data-pane="study" hidden>
 <div class="xp-row">
   <h3>NHANES · 2011–12</h3>
   ${link || '<code>EXPIRATION.md</code>'}
 </div>
 <div class="xp-row xp-review-input">
   <label for="xp-following">${t('평가 표본', 'Sample')}</label>
   <select id="xp-following">
     <option value="original">${t('두 번째 적격 시도', 'Second eligible effort')}</option>
     <option value="following">${t('바로 다음 시도 · 사후', 'Next attempt · post hoc')}</option>
   </select>
 </div>
 <div class="xp-audit-plot">
   <div class="xp-row"><b id="xp-audit-title"></b><span id="xp-audit-n"></span></div>
   <div class="xp-audit-shape">
    <svg viewBox="0 0 336 82" width="336" height="82" aria-hidden="true" preserveAspectRatio="none">
     <path d="M0 9H336M0 42H336M0 75H336" stroke="#314b5d" fill="none" />
     <path id="xp-audit-band" fill="var(--xp-accent)" opacity=".09" />
     <path id="xp-audit-reference" fill="none" stroke="var(--xp-warm)" stroke-width="1.5" stroke-dasharray="4 3"/>
     <path id="xp-audit-selected" fill="none" stroke="var(--xp-accent)" stroke-width="2"/>
     <path id="xp-audit-tick" fill="none" stroke="#9cb9c7" stroke-width="1"/>
     <circle id="xp-audit-pin" r="3.7" fill="var(--xp-accent)" stroke="#dffdf6" stroke-width="1.4" />
    </svg>
    <span id="xp-audit-max"></span><span>0</span>
   </div>
   <input type="range" min="1" max="50" value="1" step="1" id="xp-horizon" aria-label="${t('예측 시작 후 경과 시간', 'Horizon after the input')}">
   <div class="xp-row xp-audit-time">
     <span id="xp-audit-at"></span><strong id="xp-audit-value"></strong>
     <span id="xp-audit-compare"></span>
   </div>
   <p id="xp-audit-status"></p>
 </div>
 <div class="xp-row xp-review-input">
  <label for="xp-stat"><b id="xp-audit-complete"></b></label>
  <select id="xp-stat">
   <option value="mean">${t('평균', 'Mean')}</option>
   <option value="median">${t('중앙값', 'Median')}</option>
   <option value="p90">${t('90백분위수', '90th percentile')}</option>
  </select>
 </div>
 <div id="xp-scores">${methods.map((k) => b('test-' + k, `<span>${l.methods[k]}</span><i></i><b></b>`)).join('')}</div>
 <p>${t(
   '한 사람의 50개 시점 절대 오차를 먼저 평균했습니다. 위 목록은 이 값의 가중 통계로, 낮을수록 좋습니다. 방법을 누르면 3D 예시에도 적용됩니다.',
   'First average 50 absolute errors per person. The list summarizes those averages with survey weights. Lower is better. Select a method to apply it to the 3D example.',
 )}</p>
 <div class="xp-guard"><h3 id="xp-check-title"></h3>
  <div class="xp-mini"><div><span id="xp-flagged-n"></span><b id="xp-flagged"></b></div><div><span id="xp-unflagged-n"></span><b id="xp-unflagged"></b></div></div>
  <p id="xp-missing"></p>
 </div>
 <p>${t('입력 중 하나라도 훈련 자료의 가중 1~99백분위 범위를 벗어나면 경고가 뜹니다. 질환이나 개인 오차를 판정할 수 없습니다.', 'A warning appears if any checked input is outside its weighted training range (1st–99th percentiles). It cannot identify disease or estimate personal error.')}</p>
 <p id="xp-design"></p>
 <p>${t('원 분석에서 직전 오차를 반영하면 이번 기록만 쓸 때보다 32.99 mL 줄었습니다. 직전 곡선을 재사용하는 방법에는 못 미쳤습니다.', 'In the original sample the residual update saved 32.99 mL versus current history alone. Direct replay did better.')}</p>
 <p>${t('두 시도의 변화를 학습한 모형은 탐색 분석입니다. 검증 수치는 고정한 모형의 결과입니다. 편집한 입력이나 재학습한 설정의 정확도는 알 수 없습니다.', 'Change models are exploratory. These results describe frozen study models. They do not score edited inputs or refitted settings.')}</p>
 <p>${t('장비 기록의 처음 0.4초를 건너뜁니다. 임상 FEV₁이나 FVC로 해석할 수 없습니다.', 'The clock skips the first 0.4 s of the record. Values cannot be read as FEV₁ or FVC.')}</p>
 <code id="xp-paper">EXPIRATION.md · ${S.ExpirationData.evidence.results.slice(0, 8)}<br>EXPIRATION_CUTOFF.md · ${data.plan.slice(0, 8)}</code>
</div>`;
  }

  // Only the cursor, labels and denominator change with the clock.
  function create({ c, el, btn, l, t }) {
    const say = (id, a) => {
      const node = el(id);
      if (node.textContent !== a) node.textContent = a;
    };
    const node = el('review');
    let cache = '',
      last = -1;
    const input = el('horizon');
    const x = (i) => 4 + (328 * i) / 49;
    let y;
    function timeline(first, second) {
      const max = Math.ceil(Math.max(...first, ...second) / 20) * 20;
      y = (z) => 75 - (66 * z) / max;
      say('audit-max', max + ' mL');
      const path = (a) => 'M' + a.map((z, i) => x(i).toFixed(2) + ' ' + y(z).toFixed(2)).join('L');
      const line = path(first);
      el('audit-band').setAttribute('d', line + 'L332 75H4Z');
      el('audit-selected').setAttribute('d', line);
      el('audit-reference').setAttribute('d', path(second));
    }
    function redraw() {
      if (c.tab !== 'study' || c.large) return;
      const group = el('following').value,
        stat = el('stat').value;
      const following = group === 'following',
        sample = data[group];
      const scores = sample.scores,
        chosen = methods.includes(c.method) ? c.method : 'joint';
      const ref = chosen === 'replay' ? 'blend' : 'replay';
      const row = scores[chosen],
        comparison = scores[ref];
      const i = Math.min(49, Math.max(0, Math.round((c.time - 1) * 10) - 1));
      const key = [group, stat, c.method, c.custom()].join('/');
      if (key !== cache) {
        last = -1;
        cache = key;
        node.dataset.sample = group;
        node.dataset.scored = chosen;
        say('audit-title', l.methods[chosen]);
        say('audit-complete', t('5초 완료 ', 'Complete · ') + n(sample.n) + t('명', ''));
        const ceiling = Math.max(...methods.map((k) => scores[k][stat]));
        for (const k of methods) {
          const b = btn('test-' + k);
          b.setAttribute('aria-pressed', String(c.method === k));
          b.querySelector('b').textContent = ml(scores[k][stat]);
          b.style.setProperty('--xp-score', ((100 * scores[k][stat]) / ceiling).toFixed(2) + '%');
        }
        timeline(row.byTime, comparison.byTime);
        say('check-title', t('경고별 평균 오차 · ', 'Mean by warning · ') + l.methods[chosen]);
        say('flagged-n', t('범위 밖 ', 'Outside · ') + n(sample.warned) + t('명', ''));
        say('unflagged-n', t('범위 안 ', 'Inside · ') + n(sample.n - sample.warned) + t('명', ''));
        say('flagged', ml(row.flagged));
        say('unflagged', ml(row.unflagged));
        const missing = (count, total) =>
          n(total - count) + '/' + n(total) + ' (' + ((100 * (total - count)) / total).toFixed(2) + '%)';
        el('missing').hidden = !following;
        if (following) {
          const a = missing(sample.warned, sample.warnings);
          const b = missing(sample.n - sample.warned, sample.inputs - sample.warnings);
          say(
            'missing',
            t(
              '5초 기록 누락은 경고가 있으면 ' +
                a +
                ', 없으면 ' +
                b +
                '였습니다. 비가중 인원으로 계산했습니다.',
              'Incomplete records, unweighted. With a warning ' + a + ', without one ' + b + '.',
            ),
          );
        }
        say(
          'design',
          following
            ? t(
                '첫 적격 기록 다음의 기립 시도에서 첫 1초를 쓸 수 있던 ' +
                  n(sample.inputs) +
                  '명을 포함했습니다. 다음 날숨의 등급과 종료 시점을 미리 쓰지 않았습니다. 같은 평가 자료를 다시 분석했습니다.',
                'A usable first second was available in ' +
                  n(sample.inputs) +
                  ' next standing efforts. Selection did not use their final grade or duration. This audit reuses the assessment cycle.',
              )
            : t(
                '같은 검사에서 두 번째 적격 날숨을 분석했습니다. 검사 후 판정한 노력 등급과 평탄화 여부로 선별해, 중간에 다른 시도가 있을 수 있습니다.',
                'We used the second eligible effort in one examination. Effort grade and plateau were checked after recording. Other efforts could intervene.',
              ),
        );
      }
      const before = c.time < 1;
      if (last === i && node.dataset.before === String(before)) return;
      last = i;
      node.dataset.before = String(before);
      node.dataset.horizon = String(i + 1);
      const people = following ? sample.people[i] : sample.n;
      const time = '+' + ((i + 1) / 10).toFixed(1) + ' s';
      say('audit-n', 'n = ' + n(people));
      say('audit-value', ml(row.byTime[i]));
      say('audit-at', time);
      say(
        'audit-compare',
        (ref === 'blend' ? t('혼합', 'Blend') : t('재사용', 'Replay')) + ' ' + ml(comparison.byTime[i]),
      );
      const percent = following ? sample.weightedPct[i].toFixed(2) + '%' : '100%';
      const detail = before ? t('첫 예측 표시 · ', 'First horizon · ') : '';
      const note =
        c.method !== chosen
          ? t(
              '선택한 방법의 집계가 없어 함께 학습한 모형을 표시합니다. ',
              'No audit for this method. Showing the joint model. ',
            )
          : c.custom()
            ? t('재학습 전 설정입니다. ', 'Frozen settings. ')
            : '';
      say(
        'audit-status',
        note +
          detail +
          t('시점별 평균 절대 오차 · 가중 관측률 ', 'Mean absolute error at horizon · weighted coverage ') +
          percent,
      );
      input.value = String(i + 1);
      input.setAttribute(
        'aria-valuetext',
        time + ' · ' + l.methods[chosen] + ' ' + ml(row.byTime[i]) + ', n=' + n(people),
      );
      const screen = x(i);
      el('audit-tick').setAttribute('d', 'M' + screen + ' 4V75');
      const pin = el('audit-pin');
      pin.setAttribute('cx', screen);
      pin.setAttribute('cy', y(row.byTime[i]));
    }
    return { redraw };
  }
  S.ExpirationReview = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
