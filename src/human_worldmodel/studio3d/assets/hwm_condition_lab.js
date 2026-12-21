/* Condition the active world's meal forecast on a partial sensor history.
 * No saved personal data. Late physiology is never rendered as an input. */
(function (S) {
  'use strict';
  const W = S.ConditionWorld,
    C = S.ConditionChart,
    data = S.ConditionData;
  const fmt = C.num;
  const percent = (v) => fmt(v * 100) + '%';
  function create(el, l, on) {
    const { t } = l,
      min = t('분', ' min');
    const $ = (k) => el.querySelector('#cd-' + k),
      put = (k, v) => {
        $(k).textContent = v;
      };
    const btn = (k) => el.querySelector('[data-cd="' + k + '"]');
    const press = (k, b) => btn(k).setAttribute('aria-pressed', String(b));
    const width = S.PulseWidthView.create(el, t, on);
    const columns = [t('혈당', 'Glucose'), t('심박', 'Pulse')];
    // Rows in the editor, interleaved sensor pairs in the model.
    const cells = [...el.querySelectorAll('[data-cd-i]')].sort((a, b) => +a.dataset.cdI - +b.dataset.cdI);
    const custom = new Map();
    let seed = 41,
      channel = 0,
      site = 'brno',
      index = 11;
    let ctx, point, run, base, r, edited;
    const mode = () => $('mask').value;
    const policy = () => $('plan').value;
    const ongoing = () => !!r && !$('stage').hidden;
    const minute = () => 5 * (index + 1);
    const stamp = () => l.at(ctx.start, ctx.at + minute());
    function evidence() {
      if (!ongoing()) return;
      width.reflect(base, r, site, edited, point.bin.changed);
      const group = $('group');
      const brno = site === 'brno';
      press('site-0', brno);
      press('site-1', !brno);
      for (const k of [1, 2]) group.options[k].hidden = group.options[k].disabled = !brno;
      const later = S.PulseWidth.extra(r.mode);
      const bySize = group.querySelector('[value="size"]');
      bySize.disabled = bySize.hidden = later;
      if (group.selectedOptions[0]?.disabled || (later && group.value === 'size')) group.value = 'all';
      const key = group.value === 'size' ? point.bin.group : group.value;
      const results = data.sites[site][policy()][key];
      const kind = W.design(r, edited);
      const extra = later
        ? S.PulseWidthData.sites[site][policy()][{ all: 'all', activity: 'active', no_activity: 'neither' }[key]]
            .extra[r.mode]
        : null;
      const name = {
        prior: t('관측 전', 'Prior'),
        both: t('30분 · 두 센서', '30 min · both'),
        glucose: t('30분 · 혈당', '30 min · glucose'),
        pulse: t('30분 · 심박', '30 min · pulse'),
        first15: t('15분 · 두 센서', '15 min · both'),
        last: t('30분 · 마지막 쌍', '30 min · latest pair'),
        extra_pair: t('45분 두 센서', '45 min · pair'),
        extra_pulse: t('45분 심박', '45 min · pulse'),
      };
      const unit = channel ? 'bpm' : 'mg/dL';
      const size = { below_50: '<50 g', '50_to_100': '50 – <100 g', '100_or_more': '≥100 g' };
      put(
        'count',
        results.people +
          t('명 · ', ' people · ') +
          results.bins.toLocaleString('en-US') +
          t('건', ' bins') +
          (group.value === 'size' ? ' · ' + size[key] : ''),
      );
      const i = minute() === 120 ? 1 : 0,
        horizon = i ? 120 : 60;
      const ref = kind ?? (later ? r.mode : 'both');
      put('target', columns[channel] + ' +' + horizon + min + ' · ' + name[ref]);
      const banner = [
        !kind || minute() !== horizon
          ? t(
              '기준 실험을 표시합니다. 현재 설정의 검증값은 없습니다.',
              'Reference only. Current edit or horizon was not tested.',
            )
          : null,
        key === 'activity' || key === 'no_activity'
          ? t('평가용 분류에 갱신 이후 기록이 포함됩니다.', 'Activity groups use later records for scoring.')
          : null,
        !brno ? t('듀크에는 운동·수면 기록이 없습니다.', 'Duke has no activity or sleep logs.') : null,
        point.bin.changed
          ? t(
              '입력 상한을 넘은 식사의 검증값으로 볼 수 없습니다.',
              'This does not validate meals beyond the model limits.',
            )
          : null,
      ].filter(Boolean);
      put('caution', banner.join(' '));
      $('caution').hidden = !banner.length;
      if (!results.mae) {
        $('empirical').replaceChildren();
        put(
          'caption',
          t(
            '사람이 10명보다 적어 오차와 포함률을 표시하지 않습니다.',
            'Fewer than ten people. Errors and coverage omitted.',
          ),
        );
        return;
      }
      const interval = results.intervals[ref];
      const bar = (label, p) =>
        `<div class="cd-bar"><div class="ds-row"><span>${label}</span><b>${percent(p)}</b></div><i><i style="width:${percent(p)}"></i></i></div>`;
      const line = (label, a) =>
        `<div class="ds-row"><span>${label}</span><b>${fmt(a[i][channel])} ${unit}</b></div>`;
      if (extra) {
        $('empirical').innerHTML =
          bar(t('이 값 하나', 'Single endpoint'), extra.coverage[i][channel]) +
          line(t('평균 폭', 'Mean width'), extra.width) +
          line(t('평균 절대오차', 'Mean absolute error'), extra.mae) +
          line(t('추가 전 오차', 'Error before extra'), results.mae.both) +
          line(t('구간 점수', 'Interval score'), extra.score);
        put(
          'caption',
          t(
            '30분까지 두 센서를 본 뒤 45분에만 추가 관측했습니다. 누락은 그대로 두었습니다.',
            'Both through 30 min with just one extra bin at 45. Missing readings remain absent.',
          ),
        );
        return;
      }
      $('empirical').innerHTML =
        (interval
          ? bar(t('이 값 하나', 'Single endpoint'), interval.coverage[i][channel]) +
            bar(t('혈당·심박 네 값 모두', 'All four endpoints'), interval.all_four) +
            line(t('평균 폭', 'Mean width'), interval.width)
          : '') +
        line(t('평균 절대오차', 'Mean absolute error'), results.mae[ref]) +
        (ref === 'both'
          ? line(t('GRU 재실행 오차', 'Rerun GRU error'), results.mae.rerun)
          : line(t('첫 GRU 오차', 'First GRU error'), results.mae.first));
      put(
        'caption',
        interval
          ? t(
              '네 값은 60·120분의 혈당과 심박입니다. 90%는 시점별 기준입니다.',
              'All four combines both sensors at 60 and 120 min. The 90% level is pointwise.',
            )
          : t('이 조합은 오차만 평가했습니다.', 'Only errors were scored for this mask.'),
      );
    }

    function chart() {
      if (!ongoing()) return;
      const show = $('samples').checked;
      const graph = C.graph(r, base.history.at(-1), index, channel, show, t);
      const axis = $('axis');
      axis.innerHTML = graph.html;
      const values = { min: 5 * (r.n + 1), max: r.limit * 5, now: minute(), text: graph.description };
      for (const [k, v] of Object.entries(values)) axis.setAttribute('aria-value' + k, String(v));
      for (const j of [0, 1]) press('metric-' + j, channel === j);
      for (const k of [60, 120]) press('lead-' + k, minute() === k);
      btn('lead-120').disabled = r.limit < 24;
      btn('seed').disabled = !show;
      put('unit', channel ? 'bpm' : 'mg/dL');
      put('seed', show ? '#' + seed : '');
      put('pick', stamp() + ' · +' + minute() + min);
      $('table').innerHTML = C.table(r, index, t);
      const note = [
        t(
          '각 수치 옆 변화량은 갱신 전 평균 대비입니다. 전체 경로가 음영 안에 들어올 확률은 90%가 아닙니다.',
          'Changes use the prior mean. The 90% bands apply to individual points.',
        ),
        r.out
          ? t(
              '일부 입력이나 모의 경로가 센서 범위를 벗어납니다. 값을 잘라내지 않았습니다.',
              'Some inputs or paths exceed sensor bounds. Values are shown without clipping.',
            )
          : null,
        point.bin.changed
          ? t(
              '영양소 상한 적용. 이 양의 반응은 검증되지 않았습니다.',
              'Nutrient limits applied. This quantity is unvalidated.',
            )
          : null,
        ctx.at < 120
          ? t('시작 전 이력은 초기값으로 채웠습니다.', 'Pre-start history uses baseline values.')
          : null,
        edited ? t('편집한 값은 이 그래프에만 적용됩니다.', 'Edited values apply to this forecast alone.') : null,
        t('모의 센서값으로 진료에 사용할 수 없습니다.', 'Simulated sensors only. No clinical use.'),
      ].filter(Boolean);
      put('note', note.join(' '));
      evidence();
    }
    function compute() {
      if (!base) return;
      const later = S.PulseWidth.extra(mode());
      if (later) $('arrive').value = 6;
      const n = $('arrive').valueAsNumber;
      const arrivals = W.arrive(run, ctx.at, n);
      edited = false;
      for (const [i, cell] of cells.entries()) {
        const j = i % 2,
          b = Math.floor(i / 2);
        const active = W.allowed(i, n, mode());
        cell.disabled = !active;
        cell.dataset.edited = String(custom.has(i) && active);
        if (active && custom.has(i)) {
          arrivals[b][j] = custom.get(i);
          edited = true;
        }
        const v = active ? arrivals[b][j] : null;
        cell.value = v === null ? '' : Number(v.toFixed(2));
      }
      const extra = later ? S.PulseWidth.query(run, ctx.at, mode()) : null;
      r = W.update(base, arrivals, mode(), seed, extra);
      index = Math.max(r.n, Math.min(index, r.limit - 1));
      $('later').hidden = !later;
      if (extra)
        put(
          'later',
          t('30분까지 두 센서 · 35·40분 생략 · 45분 추가 ', 'Both to 30 min · skip 35 and 40 · add at 45 ') +
            (extra[0] === null ? '' : fmt(extra[0]) + ' mg/dL · ') +
            fmt(extra[1]) +
            ' bpm',
        );
      put('time', '+' + r.n * 5 + min);
      $('arrive').setAttribute(
        'aria-valuetext',
        later
          ? t(
              '30분까지 두 센서, 45분 추가 관측 중. 움직이면 추가 관측을 끕니다.',
              'Both through 30 minutes, extra reading at 45. Moving this turns the extra reading off.',
            )
          : '+' + n * 5 + min,
      );
      put(
        'used',
        (edited ? t('직접 편집', 'Edited') : t('전신 모의', 'Simulated')) + ' · ' + r.used + t('개 반영', ' used'),
      );
      btn('reset').disabled = !custom.size;
      chart();
    }
    function reflect(context, value, visible) {
      const live = !!value && visible;
      $('stage').hidden = $('results').hidden = !live;
      if (!live) {
        if (value !== point || context !== ctx) clear();
        return;
      }
      if (value !== point || context !== ctx) {
        clear();
        ctx = context;
        point = value;
        run = ctx.plan(point.g);
        base = W.start(run, ctx.at, policy());
      }
      compute();
    }
    function clear() {
      custom.clear();
      width.clear();
      $('later').textContent = '';
      r = base = ctx = point = run = null;
      $('issue').hidden = true;
      for (const cell of cells) cell.value = '';
    }
    function setTarget(i) {
      const next = Math.max(r.n, Math.min(i, r.limit - 1));
      if (next === index) return;
      index = next;
      chart();
    }
    function locate(e) {
      const box = $('axis').getBoundingClientRect();
      setTarget(Math.round((r.limit * (e.clientX - box.left)) / box.width) - 1);
    }
    on($('axis'), 'pointerdown', (e) => {
      if (!ongoing() || !e.isPrimary || e.button !== 0) return;
      $('axis').setPointerCapture(e.pointerId);
      locate(e);
    });
    on($('axis'), 'pointermove', (e) => {
      if (ongoing() && $('axis').hasPointerCapture(e.pointerId)) locate(e);
    });
    on($('axis'), 'keydown', (e) => {
      if (!ongoing()) return;
      const map = {
        Home: 0,
        End: r.limit,
        ArrowLeft: index - 1,
        ArrowRight: index + 1,
        ArrowUp: index + 1,
        ArrowDown: index - 1,
        PageUp: index + 6,
        PageDown: index - 6,
      };
      if (Object.hasOwn(map, e.key)) {
        e.preventDefault();
        e.stopPropagation();
        setTarget(map[e.key]);
      }
    });
    on($('arrive'), 'input', () => {
      if (S.PulseWidth.extra(mode())) $('mask').value = 'both';
      compute();
    });
    on($('plan'), 'change', () => {
      if (!ongoing()) return;
      base = W.start(run, ctx.at, policy());
      compute();
    });
    on($('mask'), 'change', compute);
    on($('group'), 'change', evidence);
    on($('samples'), 'change', chart);
    on($('cells'), 'change', (e) => {
      const cell = e.target;
      if (!ongoing() || cell.disabled || !cell.hasAttribute('data-cd-i')) return;
      const i = +cell.dataset.cdI;
      const v = cell.value === '' ? null : cell.valueAsNumber;
      const ok = cell.checkValidity() && (v === null || (Number.isFinite(v) && v >= 1 && v <= 1000));
      $('issue').hidden = ok;
      if (ok) custom.set(i, v);
      else
        put(
          'issue',
          t(
            '1부터 1000 사이의 모의값이나 빈칸을 입력하세요.',
            'Enter a simulated value from 1 to 1000, or leave blank.',
          ),
        );
      compute();
    });
    on($('cells'), 'keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.target.blur();
      }
    });
    on(el, 'click', (e) => {
      const b = e.target.closest('button[data-cd]');
      if (!b || b.disabled || !ongoing()) return;
      const [kind, v] = b.dataset.cd.split('-');
      if (kind === 'save') return width.save();
      if (kind === 'width') {
        custom.clear();
        $('issue').hidden = true;
        $('arrive').value = 6;
        $('mask').value = 'both';
        channel = 1;
        index = 11;
        compute();
        el.querySelector('#pw-panel summary').focus({ preventScroll: true });
        return;
      }
      if (kind === 'edit') {
        $('editor').hidden = !$('editor').hidden;
        b.setAttribute('aria-expanded', String(!$('editor').hidden));
        return;
      }
      if (kind === 'metric') {
        channel = +v;
        return chart();
      }
      if (kind === 'lead') return setTarget(+v / 5 - 1);
      if (kind === 'site') {
        site = +v ? 'duke' : 'brno';
        return evidence();
      }
      if (kind === 'seed') seed = (seed + 1) >>> 0;
      if (kind === 'reset') {
        custom.clear();
        $('issue').hidden = true;
      }
      compute();
    });
    btn('edit').setAttribute('aria-controls', 'cd-editor');
    btn('edit').setAttribute('aria-expanded', 'false');
    function records() {
      if (!ongoing()) return null;
      return {
        name: 'trajectory-intervals.csv',
        blob: new Blob([W.csv(r, point.g, edited)], { type: 'text/csv;charset=utf-8' }),
      };
    }
    function pair(reference, assumed) {
      if (!ongoing()) throw new RangeError('target');
      return W.pair(ctx, point.g, reference, assumed, r, edited, minute(), channel);
    }
    return { reflect, records, clear, pair };
  }
  S.ConditionLab = Object.freeze({ create });
})(globalThis.HWMStudio);
