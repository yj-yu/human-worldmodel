/* Compare the registered urinary tracts without changing the day solver.
 * A minute contains an instantaneous withdrawal. To inspect that withdrawal
 * alone, freeze the minute and expand the same aliquot onto a second clock. */
(function (S) {
  'use strict';
  const clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const scales = Object.freeze(['tract', 'bladder']);
  const routes = Object.freeze(
    [
      'motion',
      'motion/compare',
      'motion/compare/day',
      'motion/compare/breaks',
      'motion/compare/evidence',
    ].flatMap((path) => scales.map((scale) => '#world/' + path + '/' + scale)),
  );
  const clocks = Object.freeze([0.25, 0.5, 1, 2]);
  const settings = Object.freeze({ clock: 'root', shape: 'pooled' });
  const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');
  function matched(runs, lo, hi) {
    if (!runs.length || runs.some((d) => d.n !== runs[0].n || d.start !== runs[0].start))
      throw RangeError('timeline');
    return runs[0].samples
      .map((s) => s.at)
      .filter(
        (at) =>
          lo <= 60 * at &&
          60 * at <= hi &&
          runs.every((d) => d.samples.some((x) => x.at === at)) &&
          runs.some((d) => d.samples.find((x) => x.at === at).ml > 0),
      );
  }
  function program(runs, at) {
    if (!matched(runs, at * 60, at * 60).includes(at)) throw RangeError('no shared withdrawal');
    const models = runs.map((r) =>
      S.VoidClock.profile(
        r.samples.find((s) => s.at === at),
        settings,
      ),
    );
    const total = Math.max(...models.map((p) => p.total));
    return { at, models, total, outside: models.some((m) => m.outside) };
  }
  function replay(p, t) {
    if (!Number.isFinite(t)) throw RangeError('clock');
    return p.models.map((m) => S.VoidClock.frame(m, clip(t, 0, m.total)));
  }
  const shapes = new WeakMap();
  function reference(runs) {
    return S.BodyTract.shape(
      Math.max(
        128,
        ...runs.map((day) => {
          if (!shapes.has(day))
            shapes.set(day, Math.max(...day.data.bladder, ...day.samples.map((s) => s.ml + s.remaining)));
          return shapes.get(day);
        }),
      ),
    );
  }
  function content(run, minute) {
    const r = S.WalkDay.storage(run, minute);
    return { left: r.ml, mass: r.mg, bladder: r.mgDl, out: 0, glucose: 0, rate: 0, fraction: 0 };
  }
  function times(p) {
    const series = new Set([0, p.total]);
    for (let i = 1; i < 10 * p.total; i++) series.add(i / 10);
    for (const m of p.models) for (const s of [m.start, m.peak, m.end, m.total]) series.add(s);
    return Array.from(series).sort((a, b) => a - b);
  }
  function csv(p) {
    const rows = [
      'source,void_min,side,seconds,duration_s,remaining_ml,remaining_glucose_mg,voided_ml,voided_glucose_mg,flow_ml_s,glucose_mg_s,bladder_mg_dl,sample_mg_dl,geometry_ml',
    ];
    for (const t of times(p)) {
      replay(p, t).forEach((r, i) =>
        rows.push(
          [
            'simulation',
            p.at,
            i ? 'B' : 'A',
            t,
            p.models[i].total,
            r.left,
            r.mass,
            r.out,
            r.glucose,
            r.rate,
            r.mgSec,
            r.bladder,
            r.cup,
            clip(r.left, S.Urinary.low, S.Urinary.high),
          ].join(','),
        ),
      );
    }
    return rows.join('\n') + '\n';
  }
  const button = (key, help, label = help) => S.WorldView.btn('mv-drain-' + key, help, label);
  function markup(t) {
    const lane = (k) => `<section id="wdr-${k}" class="wdr-lane">
    <small id="wdr-${k}-limit"></small>
    <strong id="wdr-${k}-volume"></strong>
    <div id="wdr-${k}-concentration"></div>
    <div class="wdr-flow"><span id="wdr-${k}-flow"></span><i><b id="wdr-${k}-fill"></b></i></div>
   </section>`;
    return `<div id="wmv-tract">
      <div class="wdr-values">${lane('a')}${lane('b')}</div>
      <div class="wdr-buttons">
       ${button('tract', t('콩팥·요관·방광', 'Kidneys, ureters and bladder'), t('요로', 'Tract'))}
       ${button('bladder', t('방광 단면 직접 보기', 'View inside the bladder'), t('방광 단면', 'Cutaway'))}
       ${button('begin', t('한 번의 배뇨를 별도로 재생', 'Replay a single void'), t('배뇨 재생', 'Replay void'))}
       ${button('end', t('같은 시각으로 복귀', 'Return to the same minute'), t('일정 복귀', 'Back to day'))}
      </div>
    </div>`;
  }
  function details(t) {
    return `<section id="wdr-info">
    <div><b>${t('방광과 소변', 'Bladder contents')}</b><span>${t('모의값', 'Simulation')}</span></div>
    <p id="wdr-explain"></p>
    <div id="wdr-plot" hidden>
     <div class="wdr-key">
      ${button('mgSec', t('초당 포도당 배출량', 'Glucose excreted each second'), t('포도당 배출', 'Glucose'))}
      ${button('rate', t('초당 소변 배출량', 'Urine volume each second'), t('소변 유량', 'Flow'))}
     </div>
     <div class="wdr-axis"><span id="wdr-peak"></span><span id="wdr-span"></span></div>
     <svg id="wdr-waves" viewBox="0 0 244 67" aria-hidden="true" preserveAspectRatio="none"></svg>
     <div class="wdr-axis" role="group" aria-label="${t('현재 배출 속도', 'Current rates')}"><span id="wdr-out-a"></span><span id="wdr-out-b"></span></div>
    </div>
    <p id="wdr-totals"></p>
    ${button('csv', t('배뇨 재생 수치 저장', 'Export the reconstructed withdrawal'), t('재생 구간 CSV', 'Replay CSV'))}
    <details>
      <summary>${t('배율과 시간의 근거', 'Scale and timing')}</summary>
      <p>${t('두 몸에는 같은 배율을 씁니다. 방광 모양은 40~550 mL에서만 변합니다. 수치는 계산한 양을 그대로 표시합니다.', 'Both views share a scale. The bladder mesh is bounded at 40 and 550 mL. The readings retain the calculated volumes.')}</p>
      <p>${t('배뇨 재생은 일정 시계를 멈추고 한 번 배출할 양만 시간에 따라 나눕니다. 이때 새 유입은 없습니다. 포도당은 균일하게 섞였다고 가정합니다.', 'Replay freezes the daily clock and spreads one withdrawal over time. There is no new inflow. Glucose is assumed to be uniformly mixed.')}</p>
      <p>${t('공개 연구의 한 사람, 9회 기록에서 시간 곡선을 추정했습니다. 5~95% 배출 시간은 0.8874 × √배출량(mL)초입니다. 개인의 실제 시간이나 질환을 판정할 수 없습니다.', 'Timing and shape use nine sessions in one person. The middle 90% takes 0.8874 × √volume (mL) seconds. This does not estimate a personal diagnosis or measured duration.')}</p>
      <small>Almas, Dasdelen et al. · 2024 · Fig. 5 · CC BY 4.0</small>
      ${S.WorldView.research(t, 'void')}
    </details>
   </section>`;
  }
  function create(host, root, t) {
    const get = (k) => host.querySelector('#wdr-' + k);
    const by = (k) => root.querySelector('[data-w="mv-drain-' + k + '"]');
    function text(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }
    let cut = false,
      session = null,
      ledger = [],
      ref = null,
      elapsed = 0,
      speed = 1;
    let at = 0,
      allowed = [],
      stops = [],
      hits = [];
    const scrub = root.querySelector('#wmv-drain');
    const cache = [];
    // Each lane has its own emptying time. Keep both axes fixed for the whole replay.
    let flux = 'mgSec',
      graph = null;
    function plot(session, ledger, seconds) {
      const el = get('plot');
      el.hidden = !session;
      if (!session) {
        graph = null;
        return;
      }
      const digits = flux === 'mgSec' ? 3 : 1;
      const unit = flux === 'mgSec' ? ' mg/s' : ' mL/s';
      if (session !== graph?.session || graph.el !== el || graph.flux !== flux) {
        const ts = times(session);
        const points = ts.map((s) => replay(session, s).map((r) => r[flux]));
        const max = Math.max(...points.flat());
        const x = (s) => 4 + (236 * s) / session.total;
        const y = (v) => 61 - (max ? (55 * v) / max : 0);
        graph = { session, el, flux, x, y };
        for (const key of ['rate', 'mgSec'])
          el.querySelector('[data-w=mv-drain-' + key + ']').setAttribute(
            'aria-pressed',
            String(flux === key),
          );
        const paths = ledger.map((_, i) =>
          ts.map((s, j) => (j ? 'L' : 'M') + x(s).toFixed(3) + ' ' + y(points[j][i]).toFixed(3)).join(''),
        );
        get('waves').innerHTML =
          `<path stroke="#2e4c60" d="M4 6H240M4 33.5H240M4 61H240M122 6V61" fill="none"/>
         ${paths.map((d, i) => `<path fill="none" stroke="${i ? '#ffb976' : '#7bedde'}" stroke-width="1.9" ${i ? 'stroke-dasharray="5 3"' : ''} d="${d}"/>`).join('')}
         <path id="wdr-cursor" stroke="#eef8ff" stroke-opacity=".7" stroke-dasharray="2 3" d="M0 2V65"/>
         ${paths.map((_, i) => `<circle id="wdr-dot-${i}" r="${i ? 2.2 : 3.7}" fill="${i ? '#ffb976' : '#7bedde'}" stroke="#071623" stroke-width="0.8"/>`).join('')}`;
        text(get('peak'), (max > 0 ? fmt(max, digits) : '0') + unit);
        text(get('span'), fmt(session.total) + ' s');
        get('out-b').hidden = ledger.length === 1;
      }
      const x = graph.x(seconds);
      get('cursor').setAttribute('transform', 'translate(' + x + ' 0)');
      ledger.forEach((r, i) => {
        get('dot-' + i).setAttribute('cx', String(x));
        get('dot-' + i).setAttribute('cy', String(graph.y(r[flux])));
        const prefix = ledger.length === 1 ? '' : i ? 'B ┄ ' : 'A ━ ';
        text(get(i ? 'out-b' : 'out-a'), prefix + fmt(r[flux], digits) + unit);
      });
    }
    function release() {
      graph = null;
      session = null;
      elapsed = 0;
      root.dataset.draining = 'false';
    }
    function close() {
      release();
      cut = false;
      flux = 'mgSec';
      allowed = [];
      ledger = [];
      ref = null;
      stops = [];
      hits = [];
    }
    function setCut(on) {
      cut = on;
    }
    function selected() {
      const planned = host.querySelector('#wmv-break-sample')?.value;
      if (planned && planned !== 'live' && root.dataset.walkDay === 'true')
        return allowed.includes(Number(planned)) ? Number(planned) : undefined;
      return allowed.find((t) => t >= at) ?? allowed.at(-1);
    }
    function begin(days, range, seconds, when) {
      const slots = matched(days, range.from, range.to);
      const moment = when ?? slots.find((i) => 60 * i >= seconds) ?? slots.at(-1);
      if (!slots.includes(moment)) return null;
      session = program(days, moment);
      cut = true;
      speed = 1;
      elapsed = 0;
      return 60 * moment;
    }
    function restore(data) {
      close();
      if (data) {
        cut = data.cut;
        flux = data.flux === 'rate' ? 'rate' : 'mgSec';
        stops = data.play ? [data.play] : [];
      }
    }
    const snapshot = () => ({
      cut,
      flux,
      play: session ? { at: session.at, seconds: elapsed, speed } : null,
    });
    function frame(days, range, second) {
      at = Math.floor(second / 60);
      ref = reference(days);
      allowed = matched(days, range.from, range.to);
      if (stops.length) {
        const d = stops.pop();
        if (d.at === at && allowed.includes(at)) {
          session = program(days, at);
          elapsed = clip(d.seconds, 0, session.total);
          speed = d.speed;
        }
      }
      if (session && session.at !== at) release();
      ledger = session ? replay(session, elapsed) : days.map((d) => content(d, at));
      hits = [];
      root.dataset.draining = String(!!session);
      root.dataset.cutaway = String(cut);
      for (const key of scales) by(key).setAttribute('aria-pressed', String((key === 'bladder') === cut));
      const target = selected();
      by('end').hidden = !session;
      by('begin').hidden = !!session || target === undefined;
      if (target !== undefined)
        text(by('begin'), S.LiveMotionPlot.time(days[0], target * 60).slice(0, 5) + t(' 배뇨', ' void'));
      const info = get('info');
      if (info) {
        plot(session, ledger, elapsed);
        const msg = session
          ? t('일정 시각 고정 · 추가 유입 없는 모의 배출', 'Day paused · one withdrawal without inflow')
          : t(
              '일정의 각 분이 끝날 때 방광에 남은 양과 소변 포도당 농도입니다.',
              'Volume and urine glucose remaining at each minute boundary.',
            );
        text(
          get('explain'),
          msg +
            (session?.outside
              ? t(' 배출량이 연구 범위를 벗어납니다.', ' Volume outside the source range.')
              : ''),
        );
        text(
          get('totals'),
          session
            ? ledger
                .map(
                  (r, i) =>
                    (ledger.length === 2 ? (i ? 'B · ' : 'A · ') : '') +
                    t('배출 ', 'Out ') +
                    fmt(r.out) +
                    ' mL · ' +
                    fmt(r.glucose, 3) +
                    ' mg',
                )
                .join('\n')
            : '',
        );
        info.querySelector('[data-w=mv-drain-csv]').hidden = !session;
      }
      ledger.forEach((r, i) => {
        const k = i ? 'b-' : 'a-';
        const edge = r.left < S.Urinary.low ? S.Urinary.low : r.left > S.Urinary.high ? S.Urinary.high : 0;
        text(get(k + 'limit'), edge ? t('모양 ', 'Mesh ') + edge + ' mL' : '');
        text(get(k + 'volume'), t('방광 ', 'Bladder ') + fmt(r.left) + ' mL');
        text(get(k + 'concentration'), t('요당 ', 'Urine ') + fmt(r.bladder, 2) + ' mg/dL');
        if (session) {
          text(get(k + 'flow'), fmt(r.rate) + ' mL/s · ' + fmt(r.mass, 2) + ' mg ' + t('남음', 'left'));
          get(k + 'fill').style.transform = 'scaleX(' + (r.left > 0 ? r.left / (r.left + r.out) : 0) + ')';
        }
      });
      if (session) {
        const label = fmt(elapsed) + ' / ' + fmt(session.total) + ' s';
        text(host.querySelector('#wmv-time'), label);
        text(
          host.querySelector('#wmv-phase'),
          S.LiveMotionPlot.time(days[0], second).slice(0, 5) + t(' 배뇨', ' void'),
        );
        text(host.querySelector('#wmv-delta'), t('모의', 'Model'));
        scrub.max = String(session.total);
        scrub.value = String(elapsed);
        scrub.setAttribute('aria-valuetext', label);
      }
    }
    function geometry(i) {
      const r = ledger[i];
      if (!r) return {};
      if (!cut) return { bladder: r.left, tractOnly: true };
      const mesh = (cache[i] ??= S.VoidMesh.geometry());
      const voidFrame = (hits[i] ??= mesh.update(r.left, r.fraction, r.rate, !!session));
      return {
        voidFrame,
        bladder: r.left,
        pose: null,
        levels: [0, 0, 0, 0, 1, 0, 0, 0],
        tractOnly: true,
        beat: 0,
        breath: 0,
        tidal: 0,
        playback: null,
        plane: [0, 0, 0, 1],
        cut: 0,
      };
    }
    function inspect() {
      if (!ledger.length) return null;
      return {
        cut,
        at,
        choices: allowed.slice(),
        playingTime: !!session,
        flux,
        elapsed,
        speed,
        duration: session?.total ?? 0,
        outside: session?.outside ?? false,
        rows: ledger.map((r) => ({ ...r, shown: clip(r.left, S.Urinary.low, S.Urinary.high) })),
      };
    }
    function camera(dual, height) {
      const anchor = ref ?? S.BodyTract.shape(220);
      const center = anchor.center.map((x) => x * 0.001);
      center[1] -= anchor.size[1] * 0.00016;
      const gap = dual ? clip(height * 0.1, 30, 46) : 7;
      const bottom = Math.min(height * 0.43, session ? 129 : 99);
      return {
        gap,
        bottom,
        center: cut ? center : null,
        span: cut ? anchor.size[0] * 0.001245 : 0.31,
        height: cut ? Math.max(0.107, anchor.size[1] * 0.00155) : 0.464,
      };
    }
    function advance(dt) {
      elapsed = clip(elapsed + dt * speed, 0, session.total);
      return elapsed >= session.total;
    }
    function seek(seconds) {
      if (session) elapsed = clip(seconds, 0, session.total);
    }
    function exportData() {
      if (session)
        S.WorldPanels.save(new Blob([csv(session)], { type: 'text/csv;charset=utf-8' }), 'void-replay.csv');
    }
    return {
      begin,
      close,
      release,
      snapshot,
      restore,
      frame,
      geometry,
      inspect,
      camera,
      advance,
      seek,
      setCut,
      exportData,
      speed: () => speed,
      cycle: () => {
        speed = clocks[(clocks.indexOf(speed) + 1) % clocks.length];
      },
      restart: () => {
        if (session && elapsed >= session.total) elapsed = 0;
      },
      metric: (k) => {
        if (k === 'rate' || k === 'mgSec') flux = k;
      },
      playing: () => !!session,
      stamp: () => [cut, !!session, elapsed, flux].join('-'),
    };
  }
  S.MotionTract = Object.freeze({
    routes,
    matched,
    program,
    replay,
    reference,
    content,
    csv,
    markup,
    details,
    create,
  });
})(globalThis.HWMStudio);
