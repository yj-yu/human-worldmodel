(function (S) {
  'use strict';
  const M = S.MotorSequence,
    R = S.MotorSequenceScene;
  const { fmt, names, targets, badge, palette } = S.MotorSequenceMarkup;
  const layers = ['skin', 'deep', 'bone', 'blood'];
  function create(root, { t }, { save, onFrame, onTime, onAtlas, start = {} }) {
    const by = (id) => root.querySelector('#msq-' + id);
    const btn = (key) => root.querySelector('[data-sq="' + key + '"]');
    const guard = new AbortController(),
      { signal } = guard;
    const on = (node, event, fn) => node.addEventListener(event, fn, { signal });
    const input = (id, fn) => on(by(id), 'input', fn);
    function set(id, value) {
      const el = by(id);
      if (el.textContent !== value) el.textContent = value;
    }
    const press = (key, on) => btn(key).setAttribute('aria-pressed', String(on));
    const cues = names(t),
      fields = targets(t);
    const layerNames = t(['피부', '근육', '골격', '혈관'], ['Skin', 'Muscle', 'Bone', 'Vessels']);
    const mouthNames = t(['구강', '치아', '혀'], ['Mouth', 'Teeth', 'Tongue']);
    const example = t('오른손 12번, 휴식 5초, 왼발 8번', 'Right hand 12 reps, rest 5s, left foot 8 reps');
    const s = {
      tick: 181,
      at: 8,
      index: 0,
      target: 5,
      area: 0,
      follow: true,
      side: 1,
      layer: 'skin',
      source: 0,
      edit: false,
      study: false,
      playing: false,
      method: 'learned',
      filter: 'learned',
      alpha: M.T.lambda,
      rev: 0,
      observed: null,
      beta: M.train(M.T.lambda),
      hand: M.handFilter(M.T.lambda),
    };
    let timer = 0,
      last = 0,
      fraction = 0,
      orderRequest = 0,
      showLayer = '',
      lastSide = 0,
      edited = null;
    let editTick = 71,
      replayTick = s.tick,
      editSource = 1,
      replaySource = 0;
    const scene = R.create(root, s, signal, { t, onFrame, region, scrub });
    const updateLayer = () => {
      const tongue = s.side === 5;
      if (tongue && s.layer === 'blood') s.layer = 'skin';
      const signature = [s.side, s.layer].join('-');
      if (signature === showLayer) return;
      showLayer = signature;
      for (const [j, layer] of layers.entries()) {
        const b = btn(layer);
        b.hidden = tongue && j === 3;
        b.textContent = (tongue ? mouthNames : layerNames)[j] || '';
        press(layer, layer === s.layer);
      }
      set('pick', t('회전 · 확대 · 구조 선택', 'Rotate · zoom · pick a structure'));
    };
    function region(k) {
      s.area = k;
      for (let i = 0; i < 4; i++) press('area' + i, k === i);
      const v = s.field?.[k];
      set('mapTitle', cues[k + 1] + '   ' + (v == null ? '—' : fmt(v) + '%'));
      set(
        'mapDetail',
        t('과제 영역', 'Task region') + '  ·  ' + ((s.at * M.step) / 10).toFixed(1) + t('초', ' s'),
      );
    }
    function history() {
      const list = s.counts;
      for (let j = 0; j < M.T.window; j++) {
        const i = s.at + j - M.T.window + 1,
          b = btn('lag' + j),
          k = s.cues[i] || 0;
        const tag = i < 0 ? t('촬영 전', 'Before scan') : M.clock(i * M.step) + '  ·  ' + cues[k];
        b.style.setProperty('--sq-cue', palette[k]);
        b.title = tag;
        b.disabled = i < 0;
        b.setAttribute('aria-label', tag);
      }
      const n = list[s.at];
      by('count').classList.toggle('sq-warn', n === 0);
      root.dataset.matches = String(n);
      set(
        'count',
        t(
          '같은 12개 지시 이력이 전체 학습 자료에 ' + n + '회 있습니다.',
          'Exact 12-step histories in all training data · ' + n,
        ) +
          (s.edit && s.unseen
            ? t(
                ' 주황색 밑줄은 처음 보는 이력 ' + s.unseen + '개입니다.',
                ' Orange marks ' + s.unseen + ' new histories.',
              )
            : ''),
      );
    }
    function measure() {
      const { at: i, target: k, area, edit } = s;
      const a = s.a[i]?.[k],
        b = s.b[i]?.[k],
        n = s.observed?.[i]?.n;
      const first = edit ? t('기준', 'Reference') : t('관측', 'Observed');
      const second = edit ? t('편집', 'Edited') : t('예측', 'Predicted');
      const sign = s.source ? second : first;
      s.field = (s.source ? s.b : s.a)[i];
      by('gap').hidden = !!s.field;
      set(
        'gap',
        edit
          ? t('혀 동작과 이후 35초는 제외됩니다.', 'Tongue and the following 35 s are excluded.')
          : t('이 시점의 관측은 5명 미만입니다.', 'Fewer than five people here.'),
      );
      set('fieldLabel', sign + '  ·  % BOLD');
      set('title', fields[k - 4] + '  ·  pp');
      set('first', first);
      set('second', second);
      set('a', fmt(a));
      set('b', fmt(b));
      const val = a == null || b == null ? '—' : fmt(b - a) + ' pp';
      set('read', (edit ? 'Δ ' : t('오차 ', 'Error ')) + val);
      set(
        'support',
        edit
          ? t('같은 모델에서 편집 − 기준  ', 'Same model · edited − reference  ') + val
          : n
            ? t('관측 중앙값 · ' + n + '명', 'Observed median · ' + n + ' people') +
              '   /   ' +
              t('중간 50%', 'IQR') +
              '  ' +
              fmt(s.q1[i][k - 4], 2) +
              ' … ' +
              fmt(s.q3[i][k - 4], 2) +
              ' pp'
            : t('5명 미만인 시점은 공개하지 않습니다.', 'At least five observations required.'),
      );
      for (let j = 0; j < 4; j++) set('value' + j, s.field ? fmt(s.field[j]) + '%' : '—');
      region(area);
      by('signed').hidden = !edit || k !== 5 || s.method !== 'learned';
      if (!by('signed').hidden)
        set(
          'signed',
          t('좌우 대칭 모델 ', 'Symmetric model  ') +
            fmt(s.signed[i]) +
            ' pp · ' +
            t('편집값과 차이 ', 'vs edit  ') +
            fmt(s.signed[i] - b) +
            ' pp',
        );
      history();
    }

    function clock(tick, force = false, quick = false) {
      const prev = s.at;
      s.tick = Math.max(0, Math.min(M.end - 1, Math.round(tick)));
      s.at = Math.floor(s.tick / M.step);
      s.move = M.motion(s.blocks, s.tick);
      const { code, count, index } = s.move;
      if (s.follow) {
        if (code) s.side = code;
        else
          s.side =
            s.blocks.findLast(([a, , k]) => a < s.tick && k)?.[2] || s.blocks.find((b) => b[2])?.[2] || 1;
      }
      updateLayer();
      const changed = lastSide !== s.side;
      if (changed && s.side < 5) {
        s.area = s.side - 1;
        scene.clearSelection();
      }
      if (changed || force) {
        lastSide = s.side;
        for (let k = 1; k < 6; k++) press('body' + k, k === s.side);
        press('auto', s.follow);
      }
      const selected = code !== s.side && code;
      set('cue', (selected ? cues[s.side] + '  ·  ' : code ? '' : cues[s.side] + '  ·  ') + cues[code]);
      const reps = code ? Math.ceil((s.blocks[index][1] - M.step) / 11) : 0;
      set(
        'repeat',
        code
          ? count
            ? t('동작 ', 'Motion ') + String(count).padStart(2, '0') + ' / ' + reps
            : t('준비 중', 'Get ready')
          : t('다음 지시 대기', 'Waiting for cue'),
      );
      by('cue').style.color = palette[code || s.side];
      if (force || changed || prev !== s.at) measure();
      set('clock', M.clock(s.tick));
      by('cursor').value = s.tick;
      by('cursor').setAttribute('aria-valuetext', M.clock(s.tick) + ' · ' + cues[code]);
      root.dataset.tick = s.tick;
      root.dataset.frame = s.at;
      root.dataset.side = s.side;
      root.dataset.code = code;
      scene.schedule(quick);
    }
    function scrub(tick) {
      if (!s.a) return;
      stop();
      clock(tick, false, true);
    }
    function announce() {
      const play = btn('play'),
        msg = s.playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      play.title = msg;
      play.setAttribute('aria-label', msg);
      play.textContent = s.playing ? 'Ⅱ' : '▶';
      root.dataset.playing = String(s.playing);
    }
    function stop() {
      if (!s.playing) return;
      cancelAnimationFrame(timer);
      s.playing = false;
      announce();
      scene.schedule();
    }
    function animate(now) {
      if (!s.playing || signal.aborted) return;
      fraction += (Math.min(250, Math.max(0, now - last)) * Number(by('rate').value)) / 100;
      last = now;
      const count = Math.floor(fraction);
      fraction -= count;
      if (count) clock(s.tick + count);
      if (s.tick === M.end - 1) {
        stop();
        return;
      }
      timer = requestAnimationFrame(animate);
    }
    function play() {
      if (s.playing) return stop();
      if (s.tick === M.end - 1) clock(0);
      last = performance.now();
      fraction = 0;
      s.playing = true;
      announce();
      timer = requestAnimationFrame(animate);
    }
    function jump(direction) {
      const hits = s.blocks.filter((b) => b[2]);
      if (!hits.length) return;
      const next =
        direction > 0
          ? hits.find(([a]) => a > s.tick) || hits[0]
          : hits.findLast(([a, n]) => a + n <= s.tick) || hits.at(-1);
      stop();
      s.follow = true;
      clock(next[0] + Math.min(next[1] - 1, M.step + 5), true);
    }
    function source(which) {
      s.source = which;
      press('actual', which === 0);
      press('predict', which === 1);
      if (s.a) clock(s.tick, true);
    }
    function recompute() {
      if (!s.observed && !s.edit) return;
      s.rev++;
      s.blocks = s.edit ? edited : M.preset(s.index);
      s.cues = M.commands(s.blocks);
      s.counts = M.support(s.cues);
      s.unseen = s.counts.filter((n) => !n).length;
      root.dataset.unseen = String(s.unseen);
      root.dataset.order = String(s.index);
      root.dataset.method = s.edit ? s.method : s.filter;
      const a = s.edit ? t('기준', 'Reference') : t('관측', 'Observed');
      const b = s.edit ? t('편집', 'Edited') : t('예측', 'Predicted');
      btn('actual').textContent = a;
      btn('predict').textContent = b;
      by('real-key').innerHTML = badge(R.real, a);
      by('est-key').innerHTML = badge(R.est, b);
      if (s.edit) {
        s.a = M.run(M.preset(s.index), s.method, s.beta);
        s.b = M.run(s.blocks, s.method, s.beta);
        s.q1 = s.q3 = null;
        s.signed = M.signed(s.blocks, s.hand);
      } else {
        s.a = s.observed.map((r) => r?.observed);
        s.b = s.observed.map((r) => r?.[s.filter]);
        s.q1 = s.observed.map((r) => r?.q1);
        s.q3 = s.observed.map((r) => r?.q3);
      }
      set(
        'explain',
        s.edit
          ? t(
              s.method === 'frozen'
                ? '이전 실험 모델로 계산한 모의값입니다.'
                : '199개 촬영으로 맞춘 집단 모델입니다. 편집한 동작의 실제 관측은 없습니다.',
              s.method === 'frozen'
                ? 'Simulated values from the prior study.'
                : 'Population model fitted to 199 scans. No observations exist for this edit.',
            )
          : t(
              '같은 사람과 시간표를 학습에서 뺐습니다. 차이는 개인별로 계산해 중앙값을 냈습니다.',
              'Training excludes both the person and schedule. Differences are computed per person before taking medians.',
            ),
      );
      by('train').hidden = s.method !== 'learned';
      set(
        'fit',
        s.method === 'learned'
          ? t('학습 시점 20,275개', '20,275 training frames') + ' · λ ' + s.alpha
          : s.method === 'frozen'
            ? t(
                '이전 과제의 계수로 예측합니다. 좌우를 구분하지 않습니다.',
                'Earlier task weights ignore hand and foot side.',
              )
            : '',
      );
      source(s.source);
    }
    function interpret(raw, mirror = false, keep = false) {
      const parsed = M.parse(raw);
      const why = {
        count: t(
          '동작 횟수는 양의 정수입니다. 휴식은 초로 적으세요.',
          'Use whole positive counts and specify rest in seconds.',
        ),
        span: t('모든 동작을 합쳐 228.8초 이내로 적으세요.', 'Use at most 228.8 s.'),
        syntax: t(
          '부위와 시간을 적으세요. 예) 왼손 8회, 휴식 4초',
          'Give a part and duration, e.g. left hand 8 reps, rest 4s.',
        ),
        short: t(
          '0.1초 단위로 적으세요. 동작은 준비를 포함해 2.3초 이상입니다.',
          'Use tenths of seconds. Include at least 2.3 s per movement.',
        ),
      };
      by('note').classList.toggle('sq-warn', !!parsed.error);
      if (parsed.error) {
        set('note', why[parsed.error]);
        return false;
      }
      stop();
      edited = mirror ? M.mirror(parsed.blocks) : parsed.blocks;
      if (mirror) by('text').value = M.describe(edited, cues, t('초', 's'));
      set('note', t('적용됨 · ', 'Applied · ') + M.clock(parsed.end) + ' / ' + M.clock(M.end));
      const first = edited.find(([, , code]) => code);
      if (!keep) s.tick = first ? first[0] + Math.min(first[1] - 1, M.step + 5) : 0;
      s.follow = true;
      s.source = 1;
      recompute();
      return true;
    }

    function tab(name) {
      stop();
      const edit = name === 'edit';
      if (edit !== s.edit) {
        if (edit) {
          replayTick = s.tick;
          replaySource = s.source;
          s.tick = editTick;
          s.source = editSource;
        } else {
          editTick = s.tick;
          editSource = s.source;
          s.tick = replayTick;
          s.source = replaySource;
        }
        s.follow = true;
      }
      s.edit = edit;
      s.study = name === 'study';
      root.dataset.mode = name;
      root.dataset.edit = String(edit);
      for (const k of ['edit', 'study', 'replay']) {
        press(k, k === name);
        by(k).hidden = k !== name;
      }
      by('detail').hidden = s.study;
      root.querySelector('.sq-side').scrollTop = 0;
      recompute();
    }
    async function order(index) {
      stop();
      const id = ++orderRequest;
      root.setAttribute('aria-busy', 'true');
      try {
        const result = await M.series(index);
        if (signal.aborted || id !== orderRequest) return;
        s.observed = result;
        s.index = index;
        recompute();
        root.setAttribute('aria-busy', 'false');
      } catch {
        if (id === orderRequest) scene.error();
      }
    }
    function pin(k) {
      stop();
      s.follow = false;
      s.side = k;
      const hits = s.blocks.filter((a) => a[2] === k);
      const block = hits.find((b) => b[0] > s.tick) || hits[0];
      let where = s.tick;
      if (s.move.code !== k && block) where = block[0] + Math.min(block[1] - 1, M.step + 5);
      clock(where, true);
    }
    function refit() {
      const alpha = Number(by('alpha').value);
      s.beta = M.train(alpha);
      s.hand = M.handFilter(alpha);
      s.alpha = alpha;
      btn('fit').disabled = true;
      recompute();
      set(
        'fit',
        t('기기에서 다시 학습함 · 20,275개 시점', 'Refit on device · 20,275 frames') + ' · λ ' + alpha,
      );
    }
    const actions = {
      time: onTime,
      atlas: () => onAtlas(s.area),
      play,
      prev: () => jump(-1),
      next: () => jump(1),
      home: scene.home,
      reset: scene.orbit,
      actual: () => source(0),
      predict: () => source(1),
      auto: () => {
        s.follow = true;
        clock(s.tick, true);
      },
      apply: () => {
        if (interpret(by('text').value)) root.scrollTop = 0;
      },
      mirror: () => interpret(by('text').value, true, true),
      copy: () => {
        by('text').value = M.describe(M.preset(s.index), cues, t('초', 's'));
        interpret(by('text').value, false, true);
      },
      example: () => {
        by('text').value = example;
        interpret(example);
      },
      fit: refit,
    };
    on(root, 'click', (e) => {
      const b = e.target.closest('[data-sq]');
      if (!b) return;
      const k = b.dataset.sq;
      if (k === 'time') return onTime();
      if (!s.observed || root.getAttribute('aria-busy') === 'true') return;
      if (['edit', 'study', 'replay'].includes(k)) {
        tab(k);
        const side = root.querySelector('.sq-side');
        if (root.scrollHeight > root.clientHeight) {
          root.scrollTop =
            k === 'replay'
              ? 0
              : Math.max(
                  0,
                  side.getBoundingClientRect().top -
                    root.getBoundingClientRect().top +
                    root.scrollTop -
                    root.querySelector('.sq-bar').offsetHeight -
                    4,
                );
        }
        return;
      }
      if (['csv', 'model', 'audit'].includes(k)) return S.MotorSequenceFiles.saveFile(save, s, k);
      if (layers.includes(k)) {
        s.layer = k;
        updateLayer();
        scene.schedule();
        return;
      }
      if (k.startsWith('body')) return pin(Number(k.slice(4)));
      if (k.startsWith('area')) {
        const j = Number(k.slice(4));
        region(j);
        scene.select(j);
        return;
      }
      if (k.startsWith('lag')) return scrub((s.at - M.T.window + 1 + Number(k.slice(3))) * M.step);
      actions[k]?.();
    });
    input('cursor', () => scrub(Number(by('cursor').value)));
    input('target', () => {
      s.target = Number(by('target').value);
      clock(s.tick, true);
    });
    input('method', () => {
      s.method = by('method').value;
      recompute();
    });
    input('filter', () => {
      s.filter = by('filter').value;
      recompute();
    });
    input('order', () => order(Number(by('order').value)));
    input('alpha', () => {
      btn('fit').disabled = Number(by('alpha').value) === s.alpha;
    });
    input('text', () => {
      set('note', t('아직 적용하지 않은 편집', 'Edits not yet applied'));
      by('note').classList.remove('sq-warn');
    });
    on(by('text'), 'keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        actions.apply();
      }
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    by('target').value = s.target;
    by('alpha').value = s.alpha;
    btn('fit').disabled = true;
    by('text').value = start.text || example;
    by('rate').value = '1';
    edited = M.parse(example).blocks;
    announce();
    tab(start.study ? 'study' : start.edit ? 'edit' : 'replay');
    if (s.edit && start.text) interpret(start.text);
    else set('note', t('예시 동작 · ', 'Example · ') + M.clock(M.parse(example).end));
    order(0);
    return {
      dispose() {
        stop();
        guard.abort();
        scene.dispose();
      },
    };
  }
  S.MotorSequenceLab = Object.freeze({ create, markup: S.MotorSequenceMarkup.markup });
})(globalThis.HWMStudio);
