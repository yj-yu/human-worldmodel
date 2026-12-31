/* One private series, one blinded group replay, a shared motion clock.
 * The only handoff to the day editor is an existing public workload. */
(function (S) {
  'use strict';
  const R = S.CooldownRun,
    M = S.CooldownModel,
    V = S.CooldownView,
    P = S.CooldownPlot;
  const { show, signed } = P,
    { icon } = S.WorldView;
  const editable = [...M.earlyKeys, 'F', 'Q'];
  const sample = { R: 68, E: 151, F: 132, P: 162, Q: 158 };
  function create(root, l, st, options, save, software) {
    const { t } = l,
      c = V.words(t);
    const owner = new AbortController(),
      { signal } = owner;
    const q = (id) => root.querySelector('#ys-' + id);
    const on = (el, k, fn) => el.addEventListener(k, fn, { signal });
    const click = (id, fn) => on(q(id), 'click', fn);
    const buttons = (k) => [...root.querySelectorAll('[data-cd-' + k + ']')];
    const select = (k, fn) =>
      buttons(k).forEach((el) => on(el, 'click', () => fn(el.getAttribute('data-cd-' + k))));
    const pressed = (el, yes) => el.setAttribute('aria-pressed', String(!!yes));
    const pick = (k, v) =>
      buttons(k).forEach((el) => pressed(el, el.getAttribute('data-cd-' + k) === String(v)));
    const text = (id, x) => {
      if (q(id).textContent !== x) q(id).textContent = x;
    };
    const val = (id) => q(id).valueAsNumber;
    const put = (id, v) => {
      q(id).value = String(v);
    };
    const shell = q('shell'),
      board = root.querySelector('.ys-board');
    const day = st.result.current;

    const inDay = R.fromDay(day, st.minute);
    const scene = S.CooldownScene.create(root, l, signal, software, draw, focus);
    let local,
      replay = false,
      replayMode = 'update',
      group = 4,
      step = 0,
      tab = 'setup',
      layer = 'body';
    let ctx,
      state,
      bands,
      clock,
      motion,
      path = 'before',
      metric = 'hr',
      rule = 'fixed',
      joint = null;
    let seconds = 17,
      start = 0,
      playing = false,
      request = 0,
      last = null,
      scanning = false,
      restore = 0,
      narrow = false;
    let draft = false,
      unscored = false;
    const side = () => Number(q('side').value);
    const canPair = () =>
      state.after?.hr.key === 'update' && state.after?.sbp?.key === 'pressureBoth' && !replay;
    function notice(v = '') {
      text('alert', v);
      q('alert').hidden = !v;
    }
    function topOfBoard() {
      board.scrollTop = 0;
      // On a phone the entire dialog, including the stage, scrolls.
      const scroller = shell.closest('.w-dialog-body');
      const nav = shell.querySelector('.ys-nav');
      if (
        scroller &&
        board.clientHeight >= board.scrollHeight &&
        scroller.scrollTop > 0 &&
        getComputedStyle(nav).position === 'sticky'
      ) {
        const rect = scroller.getBoundingClientRect(),
          start = nav.parentElement.getBoundingClientRect().top;
        if (start < rect.top || start > rect.bottom - 156) scroller.scrollTop += start - rect.top;
      }
    }

    function warning(v) {
      notice(v);
      topOfBoard();
    }
    function press(id) {
      const name = playing
        ? t('일시 정지', 'Pause')
        : seconds >= R.end
          ? t('다시 재생', 'Replay')
          : t('재생', 'Play');
      id.setAttribute('aria-label', name);
      id.title = name;
      id.innerHTML = icon(playing ? 'pause' : 'play', 18);
      pressed(id, playing);
    }
    function stop() {
      playing = false;
      last = null;
      press(q('play'));
    }
    function draw(quick = false) {
      if (signal.aborted) return;
      scanning = quick;
      clearTimeout(restore);
      if (quick && !playing) restore = setTimeout(() => draw(), 190);
      if (!request) request = requestAnimationFrame(paint);
    }

    function seek(s, quick = false) {
      seconds = s;
      if (seconds < start) setSpan(R.start);
      stop();
      draw(quick);
    }
    function setSpan(next) {
      start = next;
      q('time').min = String(start);
      pick('span', start < 0 ? 'full' : 'recovery');
      q('ticks').innerHTML = (start < 0 ? ['−8 m', '−3 m', '+110 s'] : ['0', '+55', '+110 s'])
        .map((v) => '<i>' + v + '</i>')
        .join('');
      if (clock) plot();
    }
    function slice() {
      const h = val('height'),
        gap = val('gap');
      text('level', h + ' mm');
      text('gap-val', gap + '%');
      const m = S.CooldownArm.forSide(side()).section(h).metrics;
      text(
        'area',
        t('둘레 ', 'Girth ') +
          show(m.perimeter, 0) +
          ' mm · ' +
          t('동맥 ', 'Artery ') +
          show(m.area, 2) +
          ' mm²',
      );
    }
    function focus(next) {
      if (Object.hasOwn(c.focus, next)) {
        put('focus', next);
        scene.reset('section', side());
        return;
      }
      layer = next;
      pick('layer', layer);
      q('cuff').hidden = layer !== 'cuff';
      q('side').hidden = !['section', 'cuff'].includes(layer);
      q('skin').hidden = !['body', 'stride'].includes(layer);
      q('slice').hidden = layer !== 'section';
      if (layer === 'section') slice();
      scene.reset(layer, side());
    }
    function paint(ms) {
      request = 0;
      if (signal.aborted || !clock) return;
      if (playing) {
        if (last != null)
          seconds = Math.min(R.end, seconds + Math.max(0, ms - last) * 0.001 * Number(q('speed').value));
        last = ms;
        if (seconds >= R.end) stop();
      }
      const f = clock.sample(seconds, path);
      const kin = layer === 'section' ? motion.settings(seconds) : motion.pose(seconds);
      const { row, j } = kin;
      const src = seconds < 0 || path === 'body' ? 'body' : f.adjusted ? 'after' : 'before';
      shell.dataset.path = src;
      shell.dataset.signal = metric;
      const stamp = (seconds === 0 ? '' : seconds > 0 ? '+' : '−') + show(Math.abs(seconds)) + ' s';
      put('time', seconds);
      text('seconds', stamp);
      q('time').setAttribute('aria-valuetext', stamp);
      text('badge', seconds < 0 ? c.stage[j] : c.path[src]);
      text('bpm', show(f.hr, 0) + ' bpm');
      text(
        'pressure-name',
        state.row.P == null ? t('모의 수축기압', 'Model SBP') : t('수축기압', 'Systolic'),
      );
      text('pressure', show(f.sbp, 0) + ' mmHg');
      text('stroke', show(f.stroke) + ' mL');
      text('air', show(f.breaths) + ' /min');
      text('current', show(f[metric]) + ' ' + c.unit[metric]);
      const warning = row.limited
        ? t(' 동작 기준 속도 ', ' Reference motion ') + show(row.speed * 3.6, 2) + ' km/h.'
        : '';
      text('hint', c.facts[layer] + warning);
      text('effort', show(row.setting, 2) + ' km/h · ' + ctx.protocol.grades[j] + '%');
      if (layer === 'cuff') {
        const fraction = R.cuffFill(seconds);
        q('cuff').firstElementChild.style.transform = 'scaleX(' + fraction + ')';
        q('cuff').lastElementChild.textContent =
          t('모의 팽창 ', 'Inflation ') + show(100 * fraction, 0) + '%';
      }
      P.beats(q('beats'), clock, seconds, path);
      if (tab !== 'score') P.cursor(q('plot'), seconds, start);
      for (const el of buttons('window')) pressed(el, Number(el.dataset.cdWindow) === j);
      for (const el of buttons('time')) pressed(el, Number(el.dataset.cdTime) === seconds);
      scene.paint(
        f,
        kin,
        { skin: q('skin').value, h: val('height'), gap: val('gap') / 100, focus: q('focus').value },
        scanning || playing,
      );
      if (playing) draw();
    }

    function plot() {
      narrow = board.clientWidth < 465;
      q('plot').innerHTML = P.trace(clock, metric, bands, start, narrow);
      P.cursor(q('plot'), seconds, start);
      q('plot').setAttribute(
        'aria-label',
        c.signals[metric] +
          t(
            ' 변화와 +110초 예측. 아래 표에서 값을 확인하세요.',
            ' and +110 s forecast. Values follow in the table.',
          ),
      );
    }
    function caution() {
      const x = state.row,
        notes = [];
      if (!replay && x.RIDAGEYR > 49) notes.push(t('검증 대상은 18–49세입니다.', 'Test ages were 18–49.'));
      if (x.F > x.E)
        notes.push(
          t(
            '첫 맥박이 오른 사례는 25명뿐입니다. 맥박 세 번을 쓴 회귀의 고정 폭은 15명만 포함했습니다.',
            'Pulse rose in only 25 tests. Fixed ranges from three-pulse ridge covered just 15.',
          ),
        );
      if (
        !replay &&
        [...Object.values(state.before), ...Object.values(state.after ?? {})].some(
          (p) => p && (p.value < 40 || p.value > 220),
        )
      )
        notes.push(
          t(
            '극단적인 추정값입니다. 수치와 입력 순서를 확인하세요.',
            'Extreme estimate. Check values and their order.',
          ),
        );
      if (state.mode === 'context' && !replay) {
        notes.push(
          t(
            '이력 모델은 준비 및 1단계 맥박과 체력, 나이, 부하를 추가합니다. 관측 보정 탭에서 모의값을 바꿀 수 있습니다.',
            'History adds warm-up and stage 1 pulse, fitness, age and workload. Edit simulated inputs in Update.',
          ),
        );
      }
      q('risk').hidden = notes.length === 0;
      text('risk', notes.join(' '));
    }
    function chart() {
      const x = state.row;
      const p = state.before[metric],
        change = state.after?.[metric] && state.after[metric] !== p;
      pick('signal', metric);
      pick('path', path);
      buttons('path').at(-1).hidden = !state.after;
      const seen =
        x[metric === 'hr' ? 'F' : 'Q'] != null || state.answer?.[metric === 'hr' ? 'Y' : 'Z'] != null;
      const keys = ['body', 'before', ...(change ? ['after'] : []), ...(seen ? ['reading'] : [])];
      q('key').innerHTML = keys
        .map(
          (k) =>
            `<span data-key="${k}">${c.path[k] ?? (replay ? t('실측', 'Observed') : t('입력', 'Entered'))}</span>`,
        )
        .join('');
      const memo = t(
        '말기 측정은 속도를 낮추기 약 10–20초 전이며 그림에서는 0초에 둡니다. 중간 선은 보간입니다.',
        'Late readings were taken roughly 10–20 s before slowing and are drawn at zero. Lines interpolate between points.',
      );
      text('path-info', memo);
      const isHR = metric === 'hr';
      const seed = show(x.R) + ' → ' + show(x.E) + (x.F != null ? ' → ' + show(x.F) : '') + ' bpm';
      text(
        'seed',
        isHR
          ? t('앉은 맥박부터 ', 'From seated pulse ') + seed
          : t('운동 말기부터 ', 'From late exercise ') +
              show(x.P) +
              (x.Q != null ? ' → ' + show(x.Q) : '') +
              ' mmHg',
      );
      plot();
      q('points').innerHTML = V.records(t, c, state, bands, metric);
      const support = V.comparison(t, c, state, metric);
      q('support').hidden = !support;
      q('support').dataset.unusual = String(!!support?.unusual);
      q('support').innerHTML = support?.html ?? '';
      if (!replay) {
        const row = V.coverage(t, state, bands, rule, metric, joint);
        text('cover', row.covered);
        text('conditional', row.text);
        const paired = joint && joint !== 'marginal';
        q('single').hidden = !!paired || x.F == null || metric !== 'hr';
        const label = paired ? c.joint[joint] : c.signals[metric];
        text('method', q('single').hidden ? label : '');
        q('method').hidden = !q('single').hidden;
        q('pair-none').hidden = !!bands.joint;
        q('both').hidden = !canPair();
        q('rectangle').innerHTML = V.jointResult(t, state, bands);
        put('joint', joint ?? 'marginal');
        put('band', rule);
      }
    }
    function results() {
      if (!state.row.P) metric = 'hr';
      if (!replay) {
        if (!canPair()) joint = null;
        if (!state.row.F) rule = 'fixed';
      }
      bands = M.ranges(state, rule, joint);
      const forecast = state.after ?? state.before;
      text(
        'target',
        replay
          ? t('+110초 평균', 'Mean at +110 s')
          : state.after
            ? t('110초 재예측', 'Revised at +110 s')
            : t('110초 예측', 'At +110 s'),
      );
      for (const k of ['hr', 'sbp']) {
        const out = forecast[k],
          prev = state.before[k];
        const btn = q('value-' + k).closest('button');
        btn.disabled = !out;
        btn.dataset.unusual = String(!!out && !replay && M.support(out.key, state.row).unusual);
        const both = prev && out !== prev;
        const shown = out ? (both ? show(prev.value) + ' → ' : '') + show(out.value) : '—';
        text('value-' + k, shown);
        const answer = state.answer?.[k === 'hr' ? 'Y' : 'Z'];
        let note = out
          ? replay
            ? t('평균 예측', 'Mean forecast')
            : V.band((bands.after ?? bands.before)[k])
          : t('말기 혈압 필요', 'Add late BP');
        if (answer != null)
          note =
            (replay ? t('실측 평균 ', 'Observed mean ') : t('입력 ', 'Entered ')) +
            show(answer) +
            ' ' +
            c.unit[k];
        text('span-' + k, note);
      }
      q('bands').hidden = replay;
      const msg = state.after
        ? t(
            '갱신은 50초부터 반영합니다. 박출량과 호흡, 연속 곡선은 모의값입니다.',
            'Updates start at +50 s. Beat volumes, breathing and continuous curves are simulated.',
          )
        : t(
            '50초 값을 추가하면 남은 1분을 다시 예측합니다. 회복 중에도 평지를 계속 걷습니다.',
            'Add +50 s readings to update the remaining minute. Recovery is level walking.',
          );
      const note = replay
        ? ''
        : t(
            ' 범위는 집단에서 검증했습니다. 개인의 확률을 뜻하지 않습니다.',
            ' Ranges describe group performance. Individual coverage can differ.',
          );
      const networks =
        state.mode === 'netUpdate'
          ? t(
              ' 110초 첫 예측과 보정에 각각 별도의 신경망 3개를 평균합니다.',
              ' Initial and updated 110 s forecasts average separate sets of three networks.',
            )
          : '';
      text('model-note', msg + networks + note);
      caution();
      chart();
      draw();
    }
    function report() {
      q('report').innerHTML = V.report(t, c, q('study').value, state.mode);
    }
    function status() {
      shell.dataset.tab = tab;
      shell.dataset.origin = replay ? 'replay' : local.origin;
      shell.dataset.step = String(state.answer ? 2 : state.after ? 1 : 0);
      shell.dataset.model = state.mode;
      shell.dataset.protocol = String(ctx.id);
      const pending = !replay && (draft || unscored);
      q('apply').disabled = q('csv').disabled = pending;
      q('model').disabled = pending;
      q('reveal').disabled = draft;
      q('hide').disabled = draft || (!unscored && !state.answer);
      q('restore').disabled = !pending;
      q('output').hidden = tab === 'score' || (!replay && draft);
      q('check').hidden = tab !== 'input';
      q('run').hidden = tab === 'score';
      q('check').classList.toggle('cd-draft', unscored);
      text(
        'dirty',
        draft
          ? t(
              '입력한 값을 반영하거나 되돌리세요. 3D는 직전 계산입니다.',
              'Apply readings or revert. The 3D view keeps the last estimate.',
            )
          : unscored
            ? t(
                '수정한 결과를 대조하거나 지우세요. 표는 직전 대조입니다.',
                'Compare or clear edits. The table retains the previous comparison.',
              )
            : '',
      );
      q('dirty').hidden = !pending;
    }
    function refresh(resetPath = false) {
      ctx = replay ? R.group(group) : local.ctx;
      state = replay ? M.replay(group, replayMode, step) : local.state;
      clock = R.clock(ctx, state);
      motion = R.motion(ctx);
      if (resetPath || !clock.paths.includes(path)) path = clock.paths.at(-1);
      const title = {
        profile: t('현재 몸 · 모의 검사', 'Simulated from profile'),
        day: t('하루의 검사', 'Test from day'),
        example: t('가상 관측 예시', 'Example readings'),
        manual: t('직접 입력', 'Local entries'),
      };
      text('source', title[local.origin]);
      put('protocol', local.ctx.id);
      put('group-id', group);
      put('model', state.mode);
      if (replay) text('group', state.group + t('명 · 평지 회복', ' people · active recovery'));
      q(replay ? 'group-row' : 'protocol-row').innerHTML = V.stages(t, c, ctx);
      pick('open', step);
      pick('tab', tab);
      for (const key of Object.keys(c.tabs)) q(key).hidden = key !== tab;
      status();
      if (tab === 'score') report();
      results();
    }
    function changeTab(next) {
      const old = replay;
      tab = next;
      if (tab !== 'score') replay = tab === 'replay';
      notice();
      refresh(old !== replay);
      topOfBoard();
    }

    function populate(keys, values) {
      for (const k of keys) {
        const el = q('val-' + k),
          value = values?.[k];
        el.value = value == null ? '' : String(+value.toFixed(3));
        el.removeAttribute('aria-invalid');
      }
    }
    function sync() {
      populate(editable, local.state.row);
      populate(['Y', 'Z'], local.state.answer);
      draft = unscored = false;
      notice();
    }
    function commit(ctx, state, origin, reset = true) {
      local = { ctx, state, origin };
      replay = false;
      if (!['setup', 'input'].includes(tab)) tab = 'setup';
      sync();
      refresh(reset);
    }
    function attempt(fn) {
      try {
        return fn();
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        let reason = e.message;
        const notes = {
          observation: t('50초 시점의 맥박이나 수축기압이 필요합니다.', 'Enter pulse or pressure at +50 s.'),
          answer: t('110초 시점의 맥박이나 수축기압이 필요합니다.', 'Enter pulse or pressure at +110 s.'),
          extrapolation: t(
            '입력 조합에서 양의 예측을 구할 수 없습니다. 수치와 순서를 확인하세요.',
            'No positive forecast for these inputs. Check values and order.',
          ),
        };
        if (Object.hasOwn(M.limits, reason)) {
          const el = q('val-' + reason);
          el.setAttribute('aria-invalid', 'true');
          if (q('more').contains(el)) q('more').open = true;
          warning(c.fields[reason] + ' · ' + t('허용 입력 ', 'Input range ') + M.limits[reason].join(' – '));
          if (tab === 'input') el.focus({ preventScroll: true });
        } else warning(notes[reason] ?? t('수치와 시점을 확인하세요.', 'Check the values and timings.'));
        return false;
      }
    }
    function read(keys) {
      const values = {};
      for (const k of keys) {
        const el = q('val-' + k),
          v = el.valueAsNumber;
        if (!el.validity.valid) throw new RangeError(k);
        if (el.value === '') {
          if (k === 'R' || k === 'E') throw new RangeError(k);
          continue;
        }
        if (!M.allowed(k, v)) throw new RangeError(k);
        // Preserve full precision for simulated fields that were not edited.
        const prev = local.state.row[k] ?? local.state.answer?.[k];
        values[k] = prev != null && +prev.toFixed(3) === v ? prev : v;
      }
      return values;
    }
    function apply(useEarly) {
      attempt(() => {
        const source = read(M.earlyKeys);
        const prior = local.state;
        const same = M.earlyKeys.every((k) => source[k] === prior.row[k]);
        const base = same ? M.restart(prior) : M.issue(local.ctx.id, source, prior.mode);
        const next = useEarly ? M.advance(base, read(['F', 'Q'])) : base;
        commit(local.ctx, next, 'manual');
        seek(useEarly ? 77 : 17);
      });
    }
    function compare(clear = false) {
      if (draft) return;
      attempt(() => {
        const base = Object.freeze({ ...local.state, answer: null });
        const next = clear ? base : M.reveal(base, read(['Y', 'Z']));
        commit(local.ctx, next, local.origin, false);
        if (!clear) seek(R.end);
      });
    }
    function model() {
      const mode = q('model').value;
      if (replay) {
        replayMode = mode;
        refresh();
        return;
      }
      if (
        !attempt(() => {
          const { ctx, state: a, origin } = local;
          let next = M.issue(ctx.id, a.row, mode);
          if (a.after) next = M.advance(next, a.row);
          if (a.answer) next = M.reveal(next, a.answer);
          local = { ctx, state: next, origin };
          notice();
          refresh();
          return true;
        })
      )
        put('model', local.state.mode);
    }
    function use(ctx, values = null, mode = local.state.mode, origin = values ? 'manual' : ctx.source) {
      attempt(() => {
        const next = R.issue(ctx, values, mode);
        commit(ctx, next, origin);
        seek(next.after ? 77 : 17);
      });
    }
    function openGroup(id, next) {
      group = id;
      step = next;
      tab = 'replay';
      replay = true;
      notice();
      refresh(true);
      seek(step === 0 ? 17 : step === 1 ? 77 : R.end);
    }
    function command() {
      const result = M.request(q('command').value);
      if (!result || result.invalid)
        return warning(
          t(
            '예시처럼 입력하세요. 회복 보행 AI 맥박 68 151 132 혈압 162 158',
            'Try “Cooldown AI pulse 68 151 132 SBP 162 158”.',
          ),
        );
      const id = result.id ?? local.ctx.id;
      if (result.step != null) {
        replayMode = result.mode ?? local.state.mode;
        openGroup(id, result.step);
      } else use(R.generated(day.person, id), result.values, result.mode);
    }

    select('layer', focus);
    select('tab', changeTab);
    select('time', (v) => seek(Number(v)));
    select('span', (v) => {
      setSpan(v === 'full' ? R.start : 0);
      seek(v === 'full' ? R.start : Math.max(0, seconds));
    });
    select('open', (v) => openGroup(group, Number(v)));
    select('signal', (v) => {
      metric = v;
      chart();
      draw();
    });
    select('path', (v) => {
      path = v;
      pick('path', v);
      draw();
    });
    on(shell, 'click', (e) => {
      const button = e.target.closest('[data-cd-window]');
      if (button) seek([-475, -355, -175, 0][Number(button.dataset.cdWindow)]);
    });
    on(q('skin'), 'change', () => draw());
    on(q('side'), 'change', () => focus(layer));
    on(q('focus'), 'change', () => focus('section'));
    for (const key of ['height', 'gap']) {
      on(q(key), 'input', () => {
        slice();
        draw(true);
      });
      on(q(key), 'change', () => draw());
    }
    click('play', () => {
      if (playing) stop();
      else {
        if (seconds >= R.end) seconds = start;
        last = null;
        playing = true;
        press(q('play'));
      }
      draw();
    });
    on(q('speed'), 'change', () => {
      last = null;
      draw();
    });
    on(q('time'), 'input', () => seek(val('time'), true));
    on(q('time'), 'change', () => draw());
    on(q('plot'), 'click', (e) => seek(P.seek(q('plot'), e.clientX, start)));
    on(document, 'visibilitychange', () => {
      if (document.hidden && playing) {
        stop();
        draw();
      }
    });
    on(q('study'), 'change', report);
    on(q('model'), 'change', model);
    on(q('protocol'), 'change', () => use(R.generated(day.person, Number(q('protocol').value))));
    on(q('group-id'), 'change', () => openGroup(Number(q('group-id').value), 0));
    on(q('band'), 'change', () => {
      rule = q('band').value;
      joint = null;
      if (rule !== 'fixed') q('both').open = false;
      results();
    });
    on(q('joint'), 'change', () => {
      rule = 'fixed';
      joint = q('joint').value;
      results();
    });
    click('marginal', () => {
      rule = 'fixed';
      joint = null;
      results();
    });
    click('submit', command);
    on(q('command'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        command();
      }
    });
    for (const el of buttons('reading'))
      on(el, 'input', () => {
        el.removeAttribute('aria-invalid');
        if (['Y', 'Z'].includes(el.dataset.cdReading)) unscored = true;
        else draft = true;
        notice();
        status();
      });
    click('profile', () => use(R.generated(day.person, local.ctx.id)));
    q('day').disabled = !inDay;
    q('day').title = inDay
      ? t('일정에 있는 검사로 이동', 'Use the test in your day')
      : t('같은 부하가 있는 하루에서만 불러올 수 있습니다.', 'Requires a day with a matching workload.');
    click('day', () => {
      if (inDay) use(inDay);
    });
    for (const id of ['example', 'demo'])
      click(id, () => use(local.ctx, sample, local.state.mode, 'example'));
    click('restore', () => {
      sync();
      refresh();
    });
    click('first', () => apply(false));
    click('revise', () => apply(true));
    click('reveal', () => compare());
    click('hide', () => compare(true));
    click('csv', () => {
      if (!q('csv').disabled)
        save(new Blob([R.csv(state, rule, joint)], { type: 'text/csv;charset=utf-8' }), 'hwm-cooldown.csv');
    });
    click('get', () => {
      const data = M.exportModel();
      save(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'hwm-cooldown-model.json');
    });
    const resize = new ResizeObserver(() => {
      if (clock && narrow !== board.clientWidth < 465 && tab !== 'score') plot();
    });
    resize.observe(board);
    put('side', -1);
    put('height', 64);
    put('gap', 45);
    put('speed', '.5');
    setSpan(0);
    const id = options.id ?? 4;
    const initial = (options.day && inDay) || R.generated(day.person, id);
    const mode = options.mode ?? 'update';
    const seed = R.issue(initial, null, mode);
    let bad = false;
    local = { ctx: initial, state: seed, origin: initial.source };
    if (options.values) {
      try {
        const entered = R.issue(initial, options.values, mode);
        local = { ctx: initial, state: entered, origin: 'manual' };
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        bad = true;
      }
    }
    sync();
    replayMode = mode;
    if (options.step != null) {
      replay = true;
      tab = 'replay';
      group = id;
      step = options.step;
    } else if (options.results) tab = 'score';
    if (options.metric === 'sbp') metric = 'sbp';
    seconds = step === 2 ? R.end : step === 1 || local.state.after ? 77 : 17;
    stop();
    focus(S.CooldownScene.modes.includes(options.layer) ? options.layer : 'body');
    refresh(true);
    if (options.day && !inDay)
      notice(
        t(
          '일정에 일치하는 10분 검사가 없어 현재 프로필로 모의 검사를 열었습니다.',
          'No matching ten-minute walk. Showing a test with the current profile.',
        ),
      );
    if (bad)
      notice(
        t(
          '입력값으로 계산하지 못해 프로필 예시를 보여줍니다. 입력 조합을 확인하세요.',
          'Cannot compute this combination. Showing a profile example.',
        ),
      );
    return {
      trial: () => (q('apply').disabled ? null : { ...R.scenario(ctx), signal: metric }),
      dispose() {
        owner.abort();
        resize.disconnect();
        cancelAnimationFrame(request);
        clearTimeout(restore);
        local = state = ctx = motion = clock = bands = null;
        for (const el of shell.querySelectorAll('input[type="text"],input[type="number"]')) el.value = '';
        shell.remove();
      },
    };
  }
  S.CooldownLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
