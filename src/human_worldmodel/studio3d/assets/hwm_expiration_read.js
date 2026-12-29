(function (S) {
  'use strict';
  const D = S.ExpirationData,
    M = S.ExpirationModel,
    V = S.WorldView;
  const text = (el, v) => {
    if (el.textContent !== v) el.textContent = v;
  };
  function labels(t) {
    return {
      joint: t(
        '두 날숨의 차이를 직접 학습합니다. 직전 1초의 10개 구간, 이후 여섯 시점, 이번 10개 구간의 변화를 함께 씁니다.',
        'Learn the change using ten previous bins, six previous landmarks and ten bin differences.',
      ),
      history: t(
        '이번 첫 1초의 유량 분포 전체를 이용합니다.',
        'Uses the full distribution of the current first second.',
      ),
      summary: t(
        '첫 1초 합계, 가장 큰 구간, 마지막 두 구간만 씁니다.',
        'Uses the first-second total, largest bin and final two bins.',
      ),
      memory: t(
        '직전 날숨에서 틀린 만큼 이번 예측을 조정합니다.',
        'Correct the current forecast using the previous forecast error.',
      ),
      replay: t(
        '직전의 추가 배출량을 다시 씁니다. 이번 기록은 이후 곡선에 영향을 주지 않습니다.',
        'Reuse the previous additional volumes. The current input has no effect on this tail.',
      ),
      blend: t(
        '직전 추가량과 이번 예측의 가중평균을 씁니다.',
        'Blend the previous additional volumes with the current prediction.',
      ),
      volume: t('첫 1초의 총량 차이 한 가지만 씁니다.', 'Use only the change in first-second volume.'),
      last: t('입력 마지막 0.1초의 변화만 씁니다.', 'Use only the change in the last 100 ms of the input.'),
      two: t(
        '첫 1초의 총량과 마지막 0.1초의 차이를 씁니다.',
        'Combine changes in total volume and the final 100 ms.',
      ),
      profile: t('대응하는 열 구간의 차이를 씁니다.', 'Use changes in all ten matched bins.'),
      prior: t('직전 5초 곡선에서 여섯 시점을 추립니다.', 'Use six values of the previous five-second tail.'),
    };
  }
  function create({ root, el, btn, t, l, c }) {
    const say = (id, v) => text(el(id), v);
    const pressed = (k, ok) => btn(k).setAttribute('aria-pressed', String(!!ok));
    const set = (id, v) => {
      const r = el(id);
      if (r.value !== String(v)) r.value = String(v);
    };
    const guidance = labels(t);
    const daily = c.daily ? S.TidalRead.create({ c, t, el, root }) : null;
    const review = daily ? null : S.ExpirationReview.create({ c, t, l, el, btn });
    const input = Array.from(root.querySelectorAll('[data-bin]')),
      num = Array.from(root.querySelectorAll('[data-ml]'));
    function field(node, k, v) {
      node.innerHTML = '';
      for (const [a, b] of [k, v]) {
        const row = document.createElement('div'),
          title = document.createElement('span'),
          value = document.createElement('b');
        title.textContent = a;
        value.textContent = b;
        row.append(title, value);
        node.append(row);
      }
    }
    function displays() {
      if (daily) return daily.displays();
      const { run, method, state } = c;
      const { inputs, source, profile, step } = state;
      say('step', t('시도 ' + step, 'Effort ' + step) + '  ·  ' + t('합성', 'Synthetic'));
      say(
        'source',
        l.before + ' · ' + l.source[source] + (source === 'group' ? '  n=' + D.profiles[profile].n : ''),
      );
      say('early', run.trace[10].toFixed(3));
      say('late', run.estimate[49].toFixed(3));
      say('total', run.trace[60].toFixed(3));
      const diff = Math.round(1000 * (run.trace[60] - run.prior[60]));
      say('change', 'Δ ' + (diff > 0 ? '+' : '') + diff + ' mL');
      el('change').title = t('직전과의 6초 합계 차이', 'Difference in six-second totals');
      el('warning').hidden = !run.support.any;
      set('profile', profile);
      set('method', method);
      set('previous', run.prior[10].toFixed(3));
      set('current', run.trace[10].toFixed(3));
      set('shape', Math.round(100 * state.tilt));
      const ceil = Math.max(1000, Math.ceil(Math.max(...inputs.x, ...inputs.priorX) * 10) * 100);
      for (let i = 0; i < 10; i++) {
        const u = Math.round(1000 * inputs.x[i]),
          h = input[i],
          p = h.parentElement;
        h.max = ceil;
        h.value = num[i].value = String(u);
        say('bar' + i, String(u));
        p.style.setProperty('--bar', (100 * u) / ceil + '%');
        p.style.setProperty('--prior', (100000 * inputs.priorX[i]) / ceil + '%');
      }
      const { config } = c,
        kind = c.kind(),
        m = D.training[kind];
      const mix = method === 'memory' || method === 'blend';
      el('reg').hidden = btn('fit').hidden = btn('defaults').hidden = !m;
      el('mix-label').hidden = !mix;
      const key = method === 'memory' ? 'alpha' : 'blend';
      const factor = config[key] ?? D[key];
      set('mix', Math.round(factor * 100));
      say('mix-amount', Math.round(factor * 100) + '%');
      say('train-name', l.methods[method]);
      say('explanation', guidance[method]);
      el('coefficients').hidden = !m;
      if (m) {
        set('lambda', config.penalty[kind] ?? m.penalty);
        field(
          el('coefficients'),
          [
            t('학습 표본', 'Training sample'),
            (kind === 'summary' || kind === 'history' ? '3,954' : '3,527') + t('명', ' adults'),
          ],
          [t('입력 열 × 예측 시점', 'Features × horizons'), m.mean.length + ' × 50'],
        );
      }
      Object.assign(root.dataset, {
        method,
        source,
        step: String(step),
        first: run.trace[10],
        end: run.trace[60],
        last: run.estimate[49],
        baseline: run.prior[60],
        warning: String(run.support.any),
        edited: String(c.custom()),
      });
    }
    function layers() {
      const { view: v } = c;
      const stream = ['stream', 'tree'].includes(v.layer);
      Object.keys(l.layers).forEach((k) => pressed('layer-' + k, k === v.layer));
      set('opacity', Math.round(100 * v.opacity));
      set('lobe', v.selected);
      el('opacity-label').hidden = !['stream', 'surface', 'vessels'].includes(v.layer);
      btn('fine').hidden = !!daily || !stream;
      pressed('fine', v.fine);
      say(
        'origin',
        stream && v.fine ? t('가는 선 · 추정', 'Fine branches · synthetic') : t('참조 해부', 'Atlas anatomy'),
      );
      say('tip', stream ? l.marker : l.range);
      for (let i = 0; i < 5; i++) pressed('lobe-' + i, v.selected === i);
      pressed('clean', c.large);
      text(btn('clean'), c.large ? t('돌아가기', 'Restore') : t('크게 보기', 'Enlarge'));
      Object.assign(root.dataset, {
        layer: v.layer,
        large: String(c.large),
        fine: String(stream && v.fine),
        selected: v.selected,
      });
    }
    function chart() {
      if (daily) return daily.chart();
      pressed('volume', !c.rate);
      pressed('flow', c.rate);
      el('chart').setAttribute(
        'aria-label',
        c.rate
          ? t('이번과 직전 유량 곡선, 초당 리터', 'Current and prior flow in litres per second')
          : t('이번과 직전 누적 배출량, 리터', 'Current and prior cumulative volume in litres'),
      );
    }
    function clock(result) {
      const { sample: s, focus: f, markers, cal } = result;
      const active = !!f;
      say('time-label', s.seconds.toFixed(2) + ' s');
      if (!daily) {
        set('time', Math.round(s.seconds * 1000));
        el('time').setAttribute('aria-valuetext', s.seconds.toFixed(3) + ' s');
        say('phase', s.predicted ? l.late : l.early);
      }
      say('flow', s.flow.toFixed(2));
      say('volume', s.volume.toFixed(3));
      Object.assign(root.dataset, {
        time: s.seconds,
        forecast: String(!!s.predicted),
        flow: s.flow,
        volume: s.volume,
        markers,
        route: String(active),
        node: f?.id || 0,
      });
      el('inspector').hidden = !f || !!result.inside;
      el('node').hidden = !f;
      if (f) {
        const tag =
          f.id >= S.AirwayData.nodes
            ? t('추정 가지', 'Synthetic')
            : f.mask === 31
              ? t('기관', 'Trachea')
              : f.mask === 7
                ? t('오른쪽 주기관지', 'Right main bronchus')
                : f.mask === 24
                  ? t('왼쪽 주기관지', 'Left main bronchus')
                  : t('기관지', 'Airway');
        const lobes = l.lobes.filter((_, i) => f.mask & (1 << i));
        const id = lobes.length === 1 ? lobes[0] + ' · ' + tag : tag;
        say('route-label', id);
        say('node-title', id);
        const weight = daily ? c.run.station(result).weight : f.weight;
        const q = s.flow * weight * 1000;
        const distance = result.inside?.cam.d ?? f.distance;
        say('path', Math.round(distance) + ' mm  ·  ' + q.toFixed(1) + ' mL/s');
        if (c.tab === 'route')
          field(
            el('node'),
            [t('입구에서 경로 길이', 'Route from inlet'), distance.toFixed(1) + ' mm'],
            [t('모의 지류 비율', 'Model share'), (weight * 100).toFixed(3) + '%'],
          );
      } else say('node-title', l.marker);
      if (c.tab === 'route') {
        const shares = daily ? c.run.shares : cal.shares;
        for (let i = 0; i < 5; i++) say('share-' + i, (shares[i] * s.flow).toFixed(3) + ' L/s');
      }
      if (daily) return daily.clock(result);
      review.redraw();
      if (!c.large) S.ExpirationChart.render(el('chart'), c.run, c.time, c.rate);
    }
    function tab(id) {
      c.tab = id;
      root.dataset.tab = id;
      for (const p of root.querySelectorAll('[data-pane]')) {
        p.hidden = p.dataset.pane !== id;
        pressed('tab-' + p.dataset.pane, !p.hidden);
      }
      el('controls').scrollTop = 0;
      if (daily && c.run && id === 'day') daily.day();
    }
    function play() {
      root.dataset.playing = String(c.playing);
      const text = c.playing ? l.pause : l.play,
        button = btn('play');
      button.innerHTML = V.icon(c.playing ? 'pause' : 'play', 17);
      button.setAttribute('aria-label', text);
      button.title = text;
    }
    return { displays, layers, chart, clock, tab, play, pressed, review: review?.redraw, day: daily?.day };
  }
  S.ExpirationRead = Object.freeze({ create });
})(globalThis.HWMStudio);
