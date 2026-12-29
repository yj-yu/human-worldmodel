(function (S) {
  'use strict';
  const say = (n, v) => {
    if (n.textContent !== v) n.textContent = v;
  };
  const set = (n, v) => {
    if (n.value !== String(v)) n.value = v;
  };
  const origin = ({ run, minute, phase, ...other }) => {
    const max = S.TidalCycle.peak(run);
    return {
      ...other,
      run,
      minute,
      initial: minute,
      phase,
      reference: minute === 0 ? max : 0,
      options: S.AirwayTag.options(other.tag),
      key: 'volume',
      max,
    };
  };
  function create({ root, el, btn, c, t }) {
    const state = c.daily;
    const $ = (id) => el('td-' + id);
    const write = (id, v) => say($(id), v);
    const stamp = state.time;
    const held = (key, on) => {
      for (const node of root.querySelectorAll('[data-xp="' + key + '"]'))
        node.setAttribute('aria-pressed', String(!!on));
    };
    const litres = (v) => v.toFixed(2) + ' L/min';
    const amount = (v) => v.toFixed(1) + ' mL';
    const pct = (x) => (100 * x).toFixed(1) + '%';
    const labels = {
      volume: t('날숨 끝에서 달라진 부피, 리터', 'Volume above end expiration, L'),
      flow: t('유량, 들숨은 양수, 초당 리터', 'Flow, positive inward, L/s'),
      out: t('입구를 빠져나간 표식 누적량, 밀리리터', 'Cumulative tag returned through inlet, mL'),
    };
    function chart() {
      for (const k of ['volume', 'flow', 'out']) held(k === 'out' ? 'td-trace' : k, state.key === k);
      el('chart').setAttribute(
        'aria-label',
        labels[state.key] + t(' · 호흡 주기 비교', ' · aligned by phase'),
      );
    }
    function day() {
      S.TidalPlot.day($('day'), state);
    }
    function displays() {
      const { minute, reference, options: o, run } = state;
      const { current: a, prior: b } = c.run;
      const q = a.gas,
        ref = b.gas;
      const now = stamp(minute),
        at = stamp(reference);
      const diff = q.ve - ref.ve;
      const final = a.at(1).tag;
      write('title', now + ' · ' + t('한 호흡', 'One breath'));
      write('length', q.breath.seconds.toFixed(2) + ' s');
      write('rr', q.rr.toFixed(1));
      write('vt', (q.tidal / 1000).toFixed(3));
      write('ve', q.ve.toFixed(1));
      write('a', at);
      write('b', now);
      write('now', now + ' · ' + t('분당 환기량', 'Ventilation'));
      write('delta', (diff > 0 ? '+' : '') + litres(diff));
      $('minute').max = run.n;
      set($('minute'), minute);
      $('minute').setAttribute('aria-valuetext', now);
      write('prior', at + ' · ' + litres(ref.ve));
      write('intake', Math.round(q.u) + ' mL/min');
      write('export', q.flow ? Math.round(q.c) + ' mL/min' : '—');
      const warn = [];
      if (!q.flow)
        warn.push(
          t(
            '기체 수지가 맞지 않아 이산화탄소 수치는 숨깁니다.',
            'Gas balance is invalid. CO₂ output is hidden.',
          ),
        );
      if (q.outside.length) warn.push(t('기체 교환 예시 범위 밖', 'Outside gas example range'));
      if ([q, ref].some((r) => r.tidal > S.Lung.LIMIT))
        warn.push(t('형상만 3 L까지 표시', 'Shape limited to 3 L'));
      write('flag', warn.join(' · '));
      $('flag').hidden = !warn.length;
      held('td-share', !o.fixed);
      held('td-fixed', !!o.fixed);
      held('td-head', !o.tail);
      held('td-tail', o.tail);
      $('relative').hidden = !!o.fixed;
      $('absolute').hidden = !o.fixed;
      const cuts = [a, b]
        .filter((r) => r.tag.clipped)
        .map((r) => stamp(r.minute) + '  ' + amount(r.tag.dose));
      $('limit').hidden = !cuts.length;
      write(
        'limit',
        cuts.length
          ? t('들숨량까지만 표시합니다. ', 'Limited by intake. ') + [...new Set(cuts)].join(' · ')
          : '',
      );
      $('start').max = o.end - 1;
      $('end').min = o.start + 1;
      for (const k of ['start', 'end', 'capacity', 'pool']) {
        set($(k), o[k]);
        write(k + '-value', String(o[k]));
        $(k).setAttribute('aria-valuetext', o[k] + (k === 'pool' ? ' mL' : '%'));
      }
      for (const [name, start, end] of [
        ['all', 0, 100],
        ['first', 0, 20],
        ['last', 80, 100],
      ])
        held('td-' + name, o.start === start && o.end === end);
      write('dose', amount(a.tag.dose));
      write('prior-dose', amount(b.tag.dose));
      write('recovered', pct(final.out / a.tag.dose));
      write('previous', pct(b.at(1).tag.out / b.tag.dose));
      write('space', amount(a.tag.capacity));
      write('peakdistal', amount(a.at(a.breath.inspiratory).tag.distal));
      Object.assign(root.dataset, {
        minute,
        reference,
        rr: q.rr,
        tidal: q.tidal,
        ve: q.ve,
        cycle: q.breath.seconds,
        tagStart: a.tag.start,
        tagEnd: a.tag.end,
        tagFixed: o.fixed,
        tagTail: o.tail,
        tagClipped: a.tag.clipped,
        refClipped: b.tag.clipped,
        refDose: b.tag.dose,
        pool: o.pool,
        capacity: o.capacity,
        tagDose: a.tag.dose,
        returned: final.out,
      });
      day();
      chart();
    }
    function clock(result) {
      const { sample: s, phase } = result,
        tag = s.tag;
      const name =
        phase === 0
          ? t('시작', 'Start')
          : phase === 1
            ? t('날숨 끝', 'End exhale')
            : Math.abs(phase - c.run.inspiratory) < 1e-7
              ? t('들숨 끝', 'End inhale')
              : s.rising
                ? t('들숨', 'Inhale')
                : t('날숨', 'Exhale');
      say(el('phase'), name);
      set(el('time'), Math.round(1000 * phase));
      el('time').setAttribute(
        'aria-valuetext',
        name + ' · ' + pct(phase) + ' · ' + s.seconds.toFixed(3) + ' s',
      );
      write('in', amount(tag.put));
      write('offset', t('남은 양 ', 'Retained ') + amount(tag.central + tag.distal));
      const dose = c.run.current.tag.dose;
      for (const k of ['central', 'distal', 'out']) {
        write(k, amount(tag[k]));
        $('track-' + k).style.width = ((100 * tag[k]) / dose).toFixed(4) + '%';
      }
      write('balance', Math.abs(tag.residual) < 0.0005 ? '< 0.001 mL' : amount(Math.abs(tag.residual)));
      const station = c.run.station(result);
      $('probe').hidden = !station;
      if (station) {
        write('local', (1000 * station.flow).toFixed(1) + ' mL/s');
        write('fraction', pct(station.fraction));
      }
      Object.assign(root.dataset, {
        phase,
        inspired: s.rising,
        tagged: tag.put,
        central: tag.central,
        distal: tag.distal,
        out: tag.out,
        station: station?.fraction ?? '',
        balance: tag.residual,
        key: state.key,
      });
      if (!c.large) S.TidalPlot.render(el('chart'), c.run, result, state.key, t);
    }
    return { clock, chart, day, displays };
  }
  S.TidalRead = Object.freeze({ origin, create });
})(globalThis.HWMStudio);
