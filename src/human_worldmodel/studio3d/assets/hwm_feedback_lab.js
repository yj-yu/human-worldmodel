/* Inspect a reserved window locally. Nothing submitted here reaches
 * the body clock, the training process, the URL or persistent storage. */
(function (S) {
  'use strict';
  const Step = S.SensorStep,
    F = S.Feedback,
    V = S.FeedbackView,
    Plot = S.FeedbackPlot;
  const { value, signed } = V;
  const { icon, clock } = S.WorldView;
  function create(root, l, ui, signal) {
    const { t } = l;
    const box = root.querySelector('#fb-root');
    const $ = (id) => box.querySelector('#fb-' + id),
      btn = (k) => box.querySelector('[data-fb="' + k + '"]');
    const set = (k, v) => {
      $(k).textContent = v;
    };
    const on = (node, k, fn) => node.addEventListener(k, fn, { signal });
    const count = S.DynamicsExample.origins.length;
    let enabled = false,
      index = 61,
      record = null,
      custom = false,
      model = null,
      example = null,
      provided = null;
    let phase = null,
      out = null,
      series = null,
      task = 0,
      timer = 0,
      resize = 0,
      loading = false;
    let n = 6,
      end = 12,
      key = 'glucose',
      mask = 'both',
      policy = 'plan',
      peek = false,
      band = false;

    function tell(text = '') {
      set('message', text);
      $('message').hidden = !text;
    }
    function stop() {
      clearInterval(timer);
      timer = 0;
      btn('play').innerHTML = icon('play', 16);
      btn('play').setAttribute('aria-pressed', 'false');
      btn('play').title = t('한 칸씩 재생', 'Play arrivals');
      btn('play').setAttribute('aria-label', btn('play').title);
    }
    function advance(i) {
      const prev = n;
      n = Math.min(end - 1, Math.max(0, i));
      if (n !== prev) series = null;
      if (n === end - 1) stop();
      render();
    }
    function play() {
      if (timer) return stop();
      if (n === end - 1) advance(0);
      btn('play').title = t('일시 정지', 'Pause');
      btn('play').setAttribute('aria-label', btn('play').title);
      btn('play').setAttribute('aria-pressed', 'true');
      btn('play').innerHTML = icon('pause', 16);
      timer = setInterval(() => advance(n + 1), 980);
    }
    function reset() {
      stop();
      series = phase = out = null;
      n = 6;
      peek = false;
    }
    function select(i) {
      reset();
      custom = false;
      index = Math.max(1, Math.min(count, Number.isInteger(i) ? i : index));
      record = F.example(index);
    }
    function compare() {
      const arrived = record.outcomes.slice(0, n);
      phase ??= F.prepare(record, { model, policy });
      series ??= F.compare(phase, arrived);
      const origin = record.start_minute + 120;
      const answerPair = peek ? record.outcomes[end - 1] : null;
      const answer = answerPair?.[key === 'glucose' ? 0 : 1] ?? null;
      return {
        t,
        series,
        history: record.history,
        diary: record.actions.map((a, i) => (policy === 'plan' || (i < 24 && policy === 'unplanned') ? a : null)),
        arrived,
        end,
        clock,
        key,
        mask,
        showBand: band,
        origin,
        answerPair,
        answer,
        model: model?.pin || S.ArrivalData.pin,
        policy,
        source: custom ? 'imported' : 'synthetic',
      };
    }
    function render() {
      if (!enabled || loading || !record) return;
      const x = (out = compare());
      const unit = key === 'glucose' ? 'mg/dL' : 'bpm';
      const final = x.series[mask][end - 1],
        target = final[key],
        prior = x.series.none[end - 1][key];
      const current = x.origin + 5 * n,
        until = x.origin + end * 5;
      const source =
        model === provided && provided
          ? t('내 모델', 'Imported weights')
          : model
            ? t('합성 학습', 'Synthetic fit')
            : t('공개 모델', 'Public model');
      set(
        'caption',
        source +
          '  ·  ' +
          (custom ? t('가져온 기록', 'Imported data') : t('합성 평가 구간', 'Synthetic test')) +
          '  ·  ' +
          clock(x.origin - 120) +
          ' – ' +
          clock(x.origin) +
          t(' 이력', ' history'),
      );
      $('engine').value = model === example && model ? 'example' : model ? 'local' : 'public';
      $('local').disabled = !provided;
      set('pin', source + ' · SHA-256 ' + x.model.slice(0, 16) + '…');
      $('index').value = index;
      $('picker').hidden = custom;
      $('private').hidden = !custom;
      btn('prev').disabled = index === 1;
      btn('next').disabled = index === count;
      btn('sample').disabled = !custom;
      btn('download').disabled = custom;
      btn('clear').disabled = !custom && !provided;
      for (const id of ['pulse', 'glucose', 'band']) {
        btn(id).setAttribute('aria-pressed', String(id === 'band' ? band : key === id));
      }
      $('step').max = end - 1;
      $('step').value = n;
      $('step').setAttribute('aria-valuetext', clock(current) + ' +' + 5 * n + t('분', ' min'));
      for (const k of ['first', 'back']) btn(k).disabled = n === 0;
      btn('forward').disabled = n === end - 1;
      const pair = n ? x.arrived.at(-1) : record.history.at(-1);
      $('now').innerHTML =
        `<b>${clock(current)} · +${5 * n}${t('분', ' min')}</b> <span>CGM <b>${value(pair[0])}</b> mg/dL</span> <span>${t('맥박', 'Pulse')} <b>${value(pair[1])}</b> bpm</span>`;
      const activity = x.diary[23 + n];
      set('activity', clock(current - 5) + ' – ' + clock(current) + ' · ' + V.activity(activity, t));
      set('unit', unit);
      set('target', clock(until) + ' · +' + end * 5 + t('분', ' min'));
      set('actual', x.answer === null ? t('관측 숨김', 'Hidden') : t('관측 ', 'Observed ') + value(x.answer));
      set('legend', V.label(t, mask) + (mask === 'none' ? '' : t(' 갱신', ' updated')));
      const radius = final[key + '_radius'];
      $('outlook').innerHTML =
        `<strong>${value(target)}</strong> ${unit} <small>${V.label(t, mask)}</small>` +
        (band ? `<div>90% · ${value(target - radius)} – ${value(target + radius)} ${unit}</div>` : '');
      const focus =
        box.contains(document.activeElement) && $('compare').contains(document.activeElement)
          ? document.activeElement.dataset.fb
          : null;
      $('compare').innerHTML = V.changes(x);
      if (focus) btn(focus)?.focus({ preventScroll: true });
      const message =
        x.answer === null ? t('목표 시각의 값 보기', 'Reveal target') : t('관측 다시 숨기기', 'Hide target');
      btn('peek').textContent = message;
      btn('peek').setAttribute('aria-label', message);
      btn('peek').title = message;
      btn('peek').setAttribute('aria-pressed', String(peek));
      const diff = x.answer === null ? target - prior : Math.abs(target - x.answer) - Math.abs(prior - x.answer);
      set(
        'change',
        (x.answer === null
          ? t('최초 예측에서 변화 ', 'Change from original ')
          : t('최초 예측 대비 절대오차 변화 ', 'Change in absolute error ')) +
          signed(diff) +
          ' ' +
          unit +
          '. ' +
          (x.answer === null
            ? t('목표값을 공개해도 모델에는 넣지 않습니다.', 'Revealing the target keeps it out of the model.')
            : t('음수이면 오차가 줄었습니다.', 'Negative means smaller error.')),
      );
      const note =
        policy === 'plan'
          ? t('이후 일지는 나중에 알려진 기록입니다.', 'Future diary entries use hindsight.')
          : policy === 'unplanned'
            ? t('이미 시작한 식사만 마저 반영합니다.', 'Only earlier meals finish.')
            : t('과거와 이후의 일지를 모두 가렸습니다.', 'All diaries are hidden.');
      const warning =
        custom || provided || !model
          ? t(
              '입력 자료가 학습에 쓰였는지는 확인할 수 없습니다.',
              'The app cannot verify independence from training.',
            )
          : t(
              '합성 12명 중 학습에서 제외한 3명의 예제입니다.',
              'Examples from 3 of 12 synthetic people held out from training.',
            );
      set(
        'limit',
        [
          warning,
          note,
          t(
            '새 측정은 다음 5분부터 예측에 반영합니다. 선은 모델 추정, 흰 점은 공개한 관측입니다. 90% 범위는 개인별로 검증되지 않았습니다.',
            'Readings affect predictions from the next five minutes. Lines are predictions, white dots show released readings. The 90% band lacks individual calibration.',
          ),
        ].join(' '),
      );
      Object.assign(box.dataset, {
        index: custom ? 'private' : String(index),
        minute: String(n * 5),
        end: String(end * 5),
        signal: key,
        mask,
        policy,
        peek: String(peek),
        engine: $('engine').value,
      });
      Plot.draw($('chart'), x);
      if ($('more').open) $('table').innerHTML = V.table(x);
      else $('table').replaceChildren();
    }
    function lock(b) {
      loading = b;
      box.setAttribute('aria-busy', String(b));
      for (const el of box.querySelectorAll('button,input,select')) el.disabled = b;
    }
    async function load(kind, file = null) {
      const id = ++task;
      stop();
      lock(true);
      tell(t('파일 확인 중…', 'Checking file…'));
      const valid = () => enabled && !signal.aborted && task === id;
      try {
        let raw;
        if (file) {
          if (!file.size || file.size > (kind === 'window' ? F.limit : Step.limit)) throw new RangeError('file');
          raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
          if (!valid()) return;
        }
        if (kind === 'window') {
          const next = F.load(raw);
          if (!valid()) return;
          reset();
          record = next;
          custom = true;
        } else {
          let next = null;
          if (kind === 'example') {
            next = example ?? (await Step.load(S.DynamicsExample.weights));
            if (next.pin !== S.DynamicsExample.pin) throw new RangeError('model');
          } else if (file) next = await Step.load(raw);
          else if (kind === 'local') next = provided;
          if (!valid()) return;
          if (kind === 'example') example = next;
          if (file) provided = next;
          model = next;
          series = phase = null;
        }
        tell();
      } catch (error) {
        if (!valid()) return;
        tell(
          error.message === 'dynamics_context'
            ? t('가중치 확인은 HTTPS 또는 localhost에서 가능합니다.', 'Use HTTPS or localhost to verify weights.')
            : kind === 'window'
              ? t(
                  '구간을 열 수 없습니다. 도구가 만든 64 KiB 이하의 .hwm-window.json을 선택하세요.',
                  'Choose a valid .hwm-window.json from the training tool, up to 64 KiB.',
                )
              : t(
                  '모델을 열 수 없습니다. 도구가 만든 1 MiB 이하의 .hwm-dynamics.json을 선택하세요.',
                  'Choose a valid .hwm-dynamics.json from the training tool, up to 1 MiB.',
                ),
        );
      } finally {
        if (valid()) {
          lock(false);
          render();
        }
      }
    }
    function command(k) {
      if (k === 'play') return play();
      stop();
      if (k === 'settings') {
        $('settings').hidden = !$('settings').hidden;
        btn(k).setAttribute('aria-expanded', String(!$('settings').hidden));
        return;
      }
      if (k === 'records') return $('archive').click();
      if (k === 'model') return $('weights').click();
      if (!out) return;
      if (k === 'save')
        return ui.save(new Blob([Plot.csv(out)], { type: 'text/csv;charset=utf-8' }), 'visible.hwm-feedback.csv');
      if (k === 'download' && !custom)
        return ui.save(
          new Blob([JSON.stringify(record) + '\n'], { type: 'application/json' }),
          'demo.hwm-window.json',
        );
      if (k === 'clear') {
        model = provided = null;
        select(index);
        return load('example');
      }
      if (k === 'sample') select(index);
      if (k === 'prev' || k === 'next') select(index + (k === 'next' ? 1 : -1));
      if (k === 'glucose' || k === 'pulse') key = k;
      if (k === 'band') band = !band;
      if (k === 'first') return advance(0);
      if (k === 'back') return advance(n - 1);
      if (k === 'forward') return advance(n + 1);
      if (k === 'peek') peek = !peek;
      if (k.startsWith('mask-')) mask = k.slice(5);
      tell();
      render();
    }
    on(box, 'click', (ev) => {
      const b = ev.target.closest('[data-fb]');
      if (enabled && !loading && b && !b.disabled) command(b.dataset.fb);
    });
    on($('chart'), 'click', (ev) => {
      if (!out || loading || !enabled) return;
      stop();
      advance(Plot.stepAt($('chart'), ev.clientX, end));
    });
    on(box, 'input', (ev) => {
      if (enabled && !loading && ev.target === $('step')) {
        stop();
        advance(ev.target.valueAsNumber);
      }
    });
    on(box, 'change', (ev) => {
      if (!enabled || loading) return;
      const el = ev.target;
      stop();
      tell();
      if (el === $('archive') || el === $('weights')) {
        const file = el.files?.[0];
        el.value = '';
        if (file) load(el === $('archive') ? 'window' : 'local', file);
        return;
      }
      if (el === $('engine')) return load(el.value);
      if (el === $('policy')) {
        policy = el.value;
        series = phase = null;
      }
      if (el === $('horizon')) {
        end = Number(el.value);
        peek = false;
        return advance(n);
      }
      if (el === $('index')) select(el.valueAsNumber);
      render();
    });
    on($('index'), 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        e.target.blur();
      }
    });
    on($('more'), 'toggle', () => {
      if (out && enabled) $('table').innerHTML = $('more').open ? V.table(out) : '';
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    const size = new ResizeObserver(() => {
      cancelAnimationFrame(resize);
      if (enabled)
        resize = requestAnimationFrame(() => {
          if (enabled && out && !signal.aborted) Plot.draw($('chart'), out);
        });
    });
    size.observe($('chart'));
    on(signal, 'abort', () => {
      task++;
      stop();
      size.disconnect();
      cancelAnimationFrame(resize);
      out = phase = record = model = provided = series = example = null;
    });
    function show(visible) {
      if (visible === enabled) return;
      enabled = visible;
      box.hidden = !visible;
      if (!visible) {
        if (loading) {
          task++;
          lock(false);
          tell();
        }
        stop();
        return;
      }
      if (!record) {
        select(index);
        $('results').innerHTML = V.evidence(t);
        load('example');
      } else render();
    }
    return Object.freeze({ show });
  }
  S.FeedbackLab = Object.freeze({ create });
})(globalThis.HWMStudio);
