/* Edit a hypothetical declaration at the replay clock. Corrections and
 * cancellations append a version, so they cannot change a prior issuance. */
(function (S) {
  'use strict';
  const L = S.PlanLedger,
    P = S.Proposals,
    V = S.WorldView;
  const action = (id, label, attrs = '') => `<button type="button" id="pn-${id}" ${attrs}>${label}</button>`;
  function modes(t) {
    return `<div id="pn-modes" class="pp-pills" role="group" aria-label="${t('학습 방법', 'Learning task')}">
     <button type="button" data-pn-mode="base" aria-pressed="true">${t('오차 보정', 'Adapt')}</button>
     <button type="button" data-pn-mode="plans" aria-pressed="false">${t('행동 예고', 'Plans')}</button>
    </div>`;
  }
  function controls(t) {
    const save = t('현재까지 CSV', 'CSV to now');
    return `<div id="pn-panel" hidden>
   <div class="pp-row"><h3>${t('행동을 미리 알리기', 'Propose a plan')}</h3><small id="pn-date"></small></div>
   <div class="pp-box pn-compose">
    <div class="pn-step">
      ${action('first', t('처음으로', 'First'))}
      ${action('prev', t('−30분', '−30 min'))}
      ${action('next', t('+30분', '+30 min'))}
    </div>
    <select id="pn-target" aria-label="${t('추가하거나 수정할 예고', 'Add or revise a proposal')}"></select>
    <textarea id="pn-input" maxlength="420" rows="2" autocomplete="off" placeholder="${t('예시 · 45분 뒤 20분 걷기', 'Example · In 45 minutes walk for 20 minutes')}" aria-label="${t('예고할 식사나 운동', 'Proposed meals or exercise')}"></textarea>
    <div id="pn-preview" role="status"></div>
    <div class="pn-actions">
     ${action('add', t('이 시각에 예고', 'Announce now'), 'class="w-primary" disabled')}
     ${action('cancel', t('취소 기록', 'Withdraw'), 'hidden')}
    </div>
    <p id="pn-message" role="status" hidden></p>
   </div>
   <div id="pn-snapshot"></div>
   <details id="pn-journal" class="pp-spec">
    <summary>${t('이 시각까지의 변경 기록', 'Changes through this time')} <span id="pn-total"></span></summary>
    <div id="pn-releases"></div>
   </details>
   <details id="pn-data" class="pp-spec">
    <summary>${t('계획 CSV와 삭제', 'Plan CSV and clearing')}</summary>
    <p>${t('센서와 같은 0분을 기준으로 한 계획만 사용하세요. 파일에 이름이나 원문은 넣지 마세요. 불러오면 이 창의 기존 예고를 교체합니다.', 'Use the same zero as your sensors. Omit names and raw text. Loading replaces all proposals in this window.')}</p>
    <code>${L.CSV}<br>-180,1,1,-120,walk,20,,,<br>-145,1,2,-90,walk,20,,,<br>-86,1,3,,cancel,,,,</code>
    <p>${t('첫 열은 예고가 도착한 분입니다. 같은 번호의 수정은 버전을 하나씩 올립니다. 문장으로 직접 입력한 예고는 가정입니다. 실제 수행 여부는 알 수 없습니다.', 'Column one is the arrival minute. Increment the version for the same plan ID. Typed plans are hypothetical. Execution is unknown.')}</p>
    <div class="pp-files">
     ${action('open', t('계획 읽기', 'Load plans'))}
     <input type="file" id="pn-file" accept=".csv,text/csv" hidden>
     ${V.btn('roll-plans', save, V.icon('cloud', 14) + save)}
     ${action('clear', t('예고 전체 삭제', 'Clear all plans'))}
    </div>
    <small>${t('현재 재생 시각까지의 예고만 저장합니다. 기록이 없으면 빈 양식입니다. 저장한 일정은 민감할 수 있습니다.', 'Saves releases through this time only, or a blank template. Saved plans may be sensitive.')}</small>
   </details>
  </div>`;
  }
  function help(t) {
    return `<details id="pn-help" class="pp-spec" hidden>
   <summary>${t('반영률은 어떻게 정하나요?', 'How is the weight learned?')}</summary>
   <p>${t('A는 센서와 시각으로 예측합니다. B는 알려진 식사와 운동도 사용합니다. 두 예측에 같은 개인 보정을 더합니다. 예고가 없는 구간은 정보를 가립니다.', 'A uses sensors and time. B also uses available plans. Both get the same personal correction. Unannounced actions stay unknown.')}</p>
   <p>${t('C는 A에서 B로 얼마나 이동할지 이전 오차로 학습합니다. 처음에는 0%입니다. B가 달라졌고 정답이 도착한 예측만 이 학습에 영향을 줍니다.', 'C learns how far to move from A toward B. It starts at zero. Only resolved forecasts where B differs can update the weight.')}</p>
   <p>${t('각 시점의 반영률은 센서와 예측 간격별로 다릅니다. 계획을 지킬 확률이나 운동의 인과 효과를 나타내지 않습니다.', 'Weights vary by sensor and forecast horizon. They cannot tell us compliance probabilities or causal effects.')}</p>
   <p>${t('식사 시각과 영양소, 운동 종류와 지속 시간만 사용합니다. 속도와 기온은 입력에서 빠집니다. 상한은 5분당 탄수화물 150 g, 지방 60 g, 단백질 75 g입니다.', 'Meal timing, nutrient totals, activity type and duration enter the model. Speed and weather do not. Caps per five minutes are 150 g carb, 60 g fat and 75 g protein.')}</p>
   <small>${t('전날 기록을 반복한 공개 분석에서는 두 자료 모두 A의 평균 오차가 가장 작았습니다.', 'In two public datasets, history alone had the lowest mean error when copying yesterday.')} · tools/evidence/PROPOSALS.md</small>
  </details>`;
  }
  function create(el, l, on, signal, stamp, height, nav) {
    const $ = (id) => el.querySelector('#pn-' + id);
    const { t } = l;
    const modes = el.querySelectorAll('[data-pn-mode]');
    const section = el.querySelector('#pp-train');
    let rows = L.ledger([]),
      log = null,
      pos = 0,
      run = null,
      active = false;
    let serial = 0,
      busy = false,
      draft = null,
      lastFrame = null;
    const current = () => log.timeline[pos].at;
    const time = (m) => stamp(m, log.now);
    const errorText = (k) =>
      ({
        revision: t(
          '예고가 유효한 동안 다음 시각에서 한 행동씩 수정하세요.',
          'Choose a later time while the plan is still active. Revise one action at a time.',
        ),
        overlap: t(
          '예고한 운동이나 수면이 겹칩니다. 기존 예고를 수정하거나 시간을 바꾸세요.',
          'Exercise or sleep overlaps a plan. Edit it or change the time.',
        ),
        format: t('계획 양식, 열 개수와 크기를 확인하세요.', 'Check the plan template, columns and size.'),
        file: t('이 기록 기간에 맞는 계획 CSV를 선택하세요.', 'Choose a plan CSV aligned with this recording.'),
        time: t('예고 이후 24시간 안에 시작하도록 입력하세요.', 'Start within 24 hours of the notice.'),
        dose: t(
          '식사의 영양소 세 칸은 함께 쓰거나 모두 비워주세요.',
          'Give all three meal totals or leave all three blank.',
        ),
        negative: t(
          '취소하려면 기존 예고를 선택한 뒤 취소를 기록하세요.',
          'To withdraw, choose a proposal and use Withdraw.',
        ),
      })[k] || t('식사나 운동과 시간을 입력하세요.', 'Enter a meal or exercise and its timing.');
    const description = (e) => {
      if (e.kind === 'cancel') return t('취소', 'Withdrawn');
      const kind =
        e.kind === 'other'
          ? t('기타 활동', 'Other activity')
          : l.eventName(e.kind === 'strength' ? 'lift' : e.kind);
      const tail =
        e.kind === 'meal'
          ? e.carb === null
            ? t('양 미상', 'Amount unknown')
            : t('탄·지·단 ', 'C / F / P ') +
              [e.carb, e.fat, e.protein].map((v) => Number(v.toFixed(2))).join(' / ') +
              ' g'
          : e.duration + t('분', ' min');
      return time(e.start) + ' · ' + kind + ' ' + tail;
    };
    function message(text = '', bad = false) {
      $('message').textContent = text;
      $('message').hidden = !text;
      $('message').classList.toggle('pn-error', bad);
    }
    function preview() {
      draft = null;
      const field = $('input');
      const input = field.value.trim(),
        id = +$('target').value || null;
      const editing = !!id;
      $('cancel').hidden = !editing;
      $('cancel').disabled = busy;
      $('add').disabled = true;
      $('add').textContent = editing ? t('수정 기록', 'Revise plan') : t('이 시각에 예고', 'Announce now');
      const info = $('preview');
      info.classList.remove('pn-error');
      if (!log || busy) return;
      if (!input) {
        info.textContent = editing
          ? t(
              '수정할 행동 한 가지를 적거나 기존 예고의 취소를 기록하세요.',
              'Describe one revised action or withdraw the plan.',
            )
          : t(
              '선택한 시각에 식사나 운동을 예고하세요. 센서 기록과 전신 일정은 그대로입니다.',
              'Propose a meal or exercise at the selected time. Sensor values and the body schedule stay fixed.',
            );
        return;
      }
      try {
        const start = (((log.now + current()) % 1440) + 1440) % 1440;
        const parsed = S.ScenarioPrompt.parse(input, { start, height });
        if (!parsed.ok || parsed.keep || parsed.view || parsed.start !== start)
          throw new RangeError(parsed.error || (parsed.start !== start ? 'time' : 'kind'));
        const events = L.fromWorld(parsed.events, current());
        draft = L.changes(rows, current(), events, id);
        const lines = events.map(description);
        if (parsed.events.some((e) => e.kind === 'meal' && (e.fat == null || e.protein == null)))
          lines.push(t('미입력 지방·단백질은 0 g으로 가정', 'Missing fat or protein set to 0 g'));
        if (parsed.assumptions?.some((a, i) => a?.includes('amount') && parsed.events[i].kind === 'meal'))
          lines.push(t('생략한 양은 기본값으로 가정', 'Unspecified amount defaults to the world value'));
        if (events.some((e) => e.start >= current() + 120))
          lines.push(t('일부 행동은 2시간 뒤에 시작합니다.', 'Some actions start beyond two hours.'));
        if (L.capped(L.schedule(draft, current())))
          lines.push(t('5분 영양소 입력 상한 적용', 'Nutrient caps applied per bin'));
        info.textContent = lines.join('\n');
        $('add').disabled = false;
      } catch (error) {
        info.textContent = errorText(error.message);
        info.classList.add('pn-error');
      }
    }
    function journal() {
      const at = current(),
        { released, current: plans } = L.visible(rows, at);
      $('date').textContent = time(at);
      $('total').textContent = String(released.length);
      const edit = plans.filter((e) => e.known < at);
      const select = $('target'),
        value = select.value;
      select.innerHTML =
        `<option value="">${t('새 예고 추가', 'New proposal')}</option>` +
        edit.map((e) => `<option value="${e.id}">#${e.id} · ${description(e)}</option>`).join('');
      if (edit.some((e) => e.id === +value)) select.value = value;
      const entries = plans
        .slice(0, 8)
        .map((e) => `<div><small>#${e.id} v${e.version}</small><span>${description(e)}</span></div>`);
      if (plans.length > 8) entries.push(`<small>+${plans.length - 8}</small>`);
      $('snapshot').innerHTML = entries.length
        ? `<b>${t('지금 알려진 계획', 'Current plans')}</b>${entries.join('')}`
        : '';
      $('snapshot').hidden = !entries.length;
      const recent = released.slice(-60).reverse();
      $('releases').innerHTML =
        recent
          .map(
            (e) =>
              `<div><small>${time(e.known)} · #${e.id} v${e.version}</small><span>${description(e)}</span></div>`,
          )
          .join('') || `<small>${t('이 시각까지 예고가 없습니다.', 'No announcements yet.')}</small>`;
      if (released.length > recent.length)
        $('releases').insertAdjacentHTML(
          'beforeend',
          `<small>${t('최근 60건을 표시합니다.', 'Showing the last 60.')}</small>`,
        );
      $('summary').textContent = plans.some((e) => e.start < at + 120)
        ? plans
            .filter((e) => e.start < at + 120)
            .map(description)
            .slice(0, 3)
            .join(' · ') + (L.capped(L.schedule(rows, at)) ? t(' · 영양량 상한 적용', ' · Doses capped') : '')
        : t('2시간 내 예고 없음 · 식사나 운동 입력', 'No plan in the next two hours · Add a plan');
    }
    function gate() {
      for (const id of ['open', 'input', 'target']) $(id).disabled = busy;
      $('prev').disabled = $('first').disabled = busy || !pos;
      $('next').disabled = busy || !log || pos >= log.timeline.length - 1;
      $('clear').disabled = !rows.length && !busy;
      el.querySelector('[data-w="roll-plans"]').disabled = busy;
      $('panel').setAttribute('aria-busy', String(busy));
      preview();
    }
    async function change(next, file = null) {
      nav.pause();
      const token = ++serial;
      const stop = () => signal.aborted || token !== serial;
      busy = true;
      gate();
      nav.update();
      message(t('계산 중…', 'Computing…'));
      try {
        if (file) {
          if (file.size > L.MAX_BYTES) throw new RangeError('format');
          const src = await file.text();
          if (stop()) return;
          next = L.parse(src);
          if (next[0].known < log.start) throw new RangeError('file');
        }
        const result = next.length
          ? await P.runAsync(log, (at) => L.schedule(next, at), {
              stop,
              progress: (q) => message(t('시간순 학습 중 ', 'Replaying ') + Math.floor(q * 100) + '%'),
            })
          : null;
        if (stop()) return;
        rows = next;
        run = result;
        lastFrame = null;
        $('input').value = '';
        $('target').value = '';
        message(
          !next.length
            ? t('예고를 모두 지웠습니다.', 'Plans cleared.')
            : file
              ? t(
                  '예고를 불러왔습니다. 시계를 움직여 변경 시점을 확인하세요.',
                  'Plans loaded. Move the clock to review changes.',
                )
              : t('이후 예측에 반영했습니다.', 'Updated forecasts from this time.'),
        );
      } catch (err) {
        if (!stop())
          message(errorText(err.message) + ' ' + t('기존 예고를 유지했습니다.', 'Previous plans kept.'), true);
      } finally {
        if (!stop()) {
          busy = false;
          nav.update();
        }
      }
    }
    function choose(value) {
      active = value;
      for (const node of modes)
        node.setAttribute('aria-pressed', String(node.dataset.pnMode === (active ? 'plans' : 'base')));
      section.classList.toggle('pn-planning', active);
      $('panel').hidden = $('help').hidden = $('summary').hidden = !active;
      el.querySelector('#pr-headline').textContent = active
        ? t('계획이 바뀌면', 'When plans change')
        : t('도착한 기록으로 다시 예측', 'Learn as readings arrive');
    }
    for (const node of modes)
      on(node, 'click', () => {
        if (busy || node.disabled) return;
        const start = node.dataset.pnMode === 'plans';
        if (start === active) return;
        nav.pause();
        choose(start);
        el.querySelector('.pp-scroll').scrollTop = 0;
        if (start && !rows.length && pos === log.timeline.length - 1) nav.seek(0);
        else nav.update();
      });
    for (const id of ['first', 'prev', 'next'])
      on($(id), 'click', () => {
        if (busy || $(id).disabled) return;
        nav.pause();
        nav.seek(id === 'first' ? 0 : pos + (id === 'prev' ? -1 : 1));
      });
    on($('target'), 'change', () => {
      nav.pause();
      message();
      preview();
    });
    on($('input'), 'focus', nav.pause);
    on($('input'), 'input', () => {
      nav.pause();
      message();
      preview();
    });
    on($('add'), 'click', () => {
      if (!busy && draft && !$('add').disabled) change(draft);
    });
    on($('cancel'), 'click', () => {
      if (busy || !+$('target').value) return;
      try {
        const next = L.changes(rows, current(), [{ kind: 'cancel' }], +$('target').value);
        change(next);
      } catch (err) {
        message(errorText(err.message), true);
      }
    });
    on($('clear'), 'click', () => change(L.ledger([])));
    on($('open'), 'click', () => {
      nav.pause();
      $('file').click();
    });
    on($('file'), 'change', () => {
      const file = $('file').files[0];
      $('file').value = '';
      if (file && !busy) change(null, file);
    });
    on($('summary'), 'click', () => {
      nav.pause();
      if (el.clientWidth < 850) $('panel').scrollIntoView({ block: 'center' });
      else el.querySelector('.pp-scroll').scrollTop = 0;
      $('input').focus({ preventScroll: true });
    });
    function reset() {
      serial++;
      busy = false;
      pos = 0;
      log = run = lastFrame = draft = null;
      rows = L.ledger([]);
      choose(false);
      for (const id of ['preview', 'target', 'date', 'summary', 'snapshot', 'releases', 'total'])
        $(id).replaceChildren();
      $('input').value = $('file').value = '';
      message();
    }
    return {
      get active() {
        return active;
      },
      get busy() {
        return busy;
      },
      update(value, index, loading) {
        for (const b of modes) b.disabled = !value || loading || busy;
        log = value;
        pos = index;
        if (!active || !log) return;
        const frame = log.timeline[pos];
        if (lastFrame !== frame) {
          if (lastFrame) {
            message();
            $('target').value = '';
            $('input').value = '';
          }
          lastFrame = frame;
          journal();
        }
        gate();
      },
      forecast(f) {
        return run?.byTime.get(f.at) ?? { history: f.linear, literal: f.linear, weighted: f.linear, first: -1 };
      },
      evaluations(h, k) {
        if (run) return P.evaluations(log, run, h, k, current());
        return S.SensorReplay.evaluations(log, h, k, current()).map((v) => ({
          ...v,
          history: v.linear,
          literal: v.linear,
          weighted: v.linear,
          affected: false,
        }));
      },
      records() {
        if (!log || busy || !active) return null;
        return {
          name: 'hwm-plans.csv',
          blob: new Blob([L.csv(rows, current())], { type: 'text/csv;charset=utf-8' }),
        };
      },
      reset,
    };
  }
  S.PlanView = Object.freeze({ controls, modes, help, create });
})(globalThis.HWMStudio);
