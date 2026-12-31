/* In-place readouts for the whole-body tract view. A void is a
 * minute-boundary event. Its progress control is a view on conserved
 * amounts at that instant, independent of the simulation clock. */
(function (S) {
  'use strict';
  const { btn, icon, clock } = S.WorldView;
  const nr = (x) => x.toFixed(1).replace(/\.0$/, '');
  const ledgers = new WeakMap();
  function metabolism(run) {
    let ledger = ledgers.get(run);
    if (!ledger) {
      ledger = S.Dynamics.metabolism(run);
      ledgers.set(run, ledger);
    }
    return ledger;
  }
  function beyondMeals(run, t) {
    // Match the engine's single-meal extrapolation guard. During an
    // ongoing meal, count only what the simulated adult has actually eaten.
    return metabolism(run).rows.some(
      (r) => r.event.amount > 160 && r.consumed[t] * r.event.amount > 160 * r.available + 1e-8,
    );
  }
  function caution(t, id) {
    return `<span id="${id}" class="w-diet-limit" title="${t('한 끼 탄수화물 160 g 초과 · 혈당과 요당은 실험 범위 밖의 추정치입니다.', 'Over 160 g of carbohydrate in one meal. Blood and urine glucose are extrapolations.')} " hidden>${t('실험 범위 초과', 'Beyond study')}</span>`;
  }
  function read(run, t, fraction = 1) {
    if (!Number.isInteger(t) || t < 0 || t > run.n) throw RangeError('minute');
    const ledger = metabolism(run);
    const { renal: r } = ledger;
    const state = S.PairOrgans.during(ledger, t, fraction);
    return {
      ...state,
      minute: t,
      before: r.beforeVolume[t],
      left: r.volume[t],
      output: r.voided[t] * fraction,
      glucose: r.released[t] * fraction,
      formed: t ? r.formed[t] : null,
      incoming: t ? r.incoming[t] : null,
      transit: r.transitVolume[t],
      delay: r.settings.delay,
      bounded: state.shell !== state.volume,
    };
  }
  function markup(t) {
    const label = t('예정된 배뇨량 중 배출한 비율', 'Fraction of this void released');
    return `<section id="w-tract" hidden aria-label="${t('비뇨기 상태', 'Urinary state')}">
    <svg aria-hidden="true"><g><path/><circle r="3"/></g><g><path/><circle r="3"/></g></svg>
    <button type="button" class="wt-pin wt-kidney" data-w="tract-kidney" title="${t('콩팥 확대', 'Frame kidney')}">
      <small>${t('양쪽 소변 생성', 'Both kidneys')}</small><span><b id="wt-rate"></b> mL/min</span><em id="wt-arrival"></em>${caution(t, 'wt-caution')}
    </button>
    <button type="button" class="wt-pin wt-bladder" data-w="tract-bladder" title="${t('방광 확대', 'Frame bladder')}">
      <small id="wt-name"></small><span><b id="wt-volume"></b> mL</span>
      <em id="wt-glucose"></em><em id="wt-fraction"></em><em id="wt-limit" hidden></em>
    </button>
    <div id="wt-slice-card">
    <button type="button" id="wt-slice" data-w="tract-slice">${icon('group', 14)}<span></span></button>
    ${btn('vo-open', t('저장과 배출 과정 보기', 'Replay filling and flow'), icon('play', 14) + t('배뇨 과정', 'Void replay'), 'wt-replay')}
    ${btn('tu-open', t('근위세뇨관에서 혈액으로 돌아가는 포도당', 'Glucose return in the proximal tubule'), icon('lens',14) + t('세뇨관', 'Tubule'), 'wt-replay')}
    ${btn('kidney', t('신장 동맥 3D와 혈류', '3D renal flow'), icon('vessels',14) + t('신장 혈류', 'Arteries'), 'wt-replay wt-kb')}
    <div id="wt-areas" hidden>
      <span id="wt-section-info"></span>
      <div id="wt-section-value">
        <span>${t('방광벽', 'Wall')} <b id="wt-area-wall"></b></span>
        <span>${t('소변', 'Urine')} <b id="wt-area-fluid"></b></span>
        <span>${t('보이는 쪽', 'Kept side')} <b id="wt-held"></b></span>
      </div>
    </div></div>
    <div id="wt-jumps" hidden></div>
    <div id="wt-event" hidden>
      <div class="wt-split">${btn('tract-before', t('배뇨 전', 'Before'), '', 'wt-side')}
       <input id="wt-progress" type="range" min="0" max="100" aria-label="${label}" value="100">
       ${btn('tract-after', t('배뇨 후', 'After'), '', 'wt-side')}</div>
       <output id="wt-withdrawal" for="wt-progress"></output>
       <span id="wt-sample"></span>
    </div>
   </section>`;
  }
  function create(host, st, actions) {
    const { t } = st.l;
    const root = host.querySelector('#w-tract'),
      el = (id) => root.querySelector('#wt-' + id);
    const pins = [...root.querySelectorAll('.wt-pin')],
      links = [...root.querySelectorAll('g')];
    const progress = el('progress');
    let choice,
      sample,
      current,
      stamp = '',
      steps = '';
    const active = () =>
      st.preset === 'tract' && !st.multi && !st.organs && !st.pair && !st.sequence && !st.reach;
    function tick() {
      if (!active()) {
        root.hidden = true;
        current = choice = null;
        stamp = steps = '';
        return;
      }
      const run = st.result.current,
        m = st.minute;
      if (choice?.run !== run || choice.minute !== m || st.playing) choice = null;
      sample = run.samples.find((s) => s.at === m);
      const part = sample && choice ? choice.pct : 100;
      current = read(run, m, part / 100);
      el('caution').hidden = !beyondMeals(run, m);
      root.hidden = !!st.lens || !st.labels;
      const { section: s } = st;
      const cut = s ? S.BodyTract.split(current.volume, current.mass, s) : null;
      current.section = cut;
      const target = el('slice');
      const details = el('areas');
      details.hidden = !s;
      const show = s ? t('단면 닫기', 'Close cut') : t('방광 단면', 'Bladder cut');
      target.setAttribute('aria-label', show);
      target.setAttribute('aria-pressed', String(!!s));
      target.lastElementChild.textContent = show;
      if (s) {
        const active = cut && cut.wall + cut.fluid > 0;
        el('section-value').hidden = !active;
        el('section-info').hidden = !!active;
        if (active) {
          el('area-wall').textContent = nr(cut.wall) + ' mm²';
          el('area-fluid').textContent = nr(cut.fluid) + ' mm²';
          el('held').textContent = nr(cut.left) + ' mL';
        } else {
          el('section-info').textContent = cut
            ? t('방광 바깥 단면', 'Outside bladder')
            : t('내부 단면 생략', 'No fluid section');
        }
      }
      const { formed, incoming, volume, output, bladder, bounded, shell } = current;
      const stampNow = [m, volume, formed, incoming, bladder, part, output, sample?.mgDl, !!sample].join('/');
      if (stampNow !== stamp) {
        stamp = stampNow;
        el('rate').textContent = formed === null ? '—' : formed.toFixed(2);
        el('arrival').textContent =
          incoming === null ? t('시작 시점', 'At start') : t('도착 ', 'Arriving ') + incoming.toFixed(2);
        el('name').textContent = sample
          ? part === 0
            ? t('배뇨 전', 'Before void')
            : part === 100
              ? t('남은 양', 'After void')
              : t('배뇨 중', 'During void')
          : t('방광 속 소변', 'In bladder');
        el('volume').textContent = nr(volume);
        el('glucose').textContent =
          bladder === null ? t('비어 있음', 'Empty') : t('포도당 ', 'Glucose ') + mgDl(bladder);
        el('fraction').hidden = bladder === null;
        el('fraction').textContent = bladder === null ? '' : wv(bladder);
        el('limit').hidden = !bounded;
        el('limit').textContent = bounded ? t('형상 한계 ', 'Shape limit ') + shell + ' mL' : '';
        el('event').hidden = !sample;
        if (sample) {
          progress.value = part;
          const desc =
            part +
            '% · ' +
            nr(output) +
            ' mL ' +
            t('배출', 'out') +
            ' · ' +
            nr(volume) +
            ' mL ' +
            t('남음', 'left');
          el('withdrawal').textContent = desc;
          el('sample').textContent =
            output > 0 && sample.mgDl !== null
              ? t('배출액 포도당 ', 'Voided glucose ') + mgDl(sample.mgDl) + ' · ' + wv(sample.mgDl)
              : t('아직 배출하지 않음', 'No urine released');
          progress.setAttribute('aria-valuetext', desc);
          for (const k of ['before', 'after'])
            root
              .querySelector('[data-w=tract-' + k + ']')
              .setAttribute('aria-pressed', String(part === (k === 'before' ? 0 : 100)));
        }
      }
      const prev = run.samples.filter((s) => s.at < m).at(-1),
        next = run.samples.find((s) => s.at > m);
      const meta = [prev?.at, next?.at, st.start, !!sample].join('/');
      if (meta !== steps) {
        steps = meta;
        const buttons = [];
        for (const [e, label, a] of [
          [prev, t('이전 배뇨', 'Previous void'), true],
          [next, t('다음 배뇨', 'Next void'), false],
        ]) {
          if (!e) continue;
          const when = clock(st.start + e.at);
          const arrow = icon('right', 13);
          buttons.push(
            btn(
              'tract-jump-' + e.at,
              label + ' ' + when,
              (a ? arrow : '') + label + ' ' + when + (a ? '' : arrow),
              'wt-jump' + (a ? ' wt-prev' : ''),
            ),
          );
        }
        el('jumps').hidden = !buttons.length || !!sample;
        el('jumps').innerHTML = buttons.join('');
      }
    }
    function aim(projection, center, find) {
      if (root.hidden) return;
      const { width: w, height: h, project } = projection;
      const busy = !!(st.part || st.stride || st.section);
      root.dataset.busy = String(busy);
      root.dataset.picked = String(!!st.part);
      const compact = w < 490;
      const box = root.getBoundingClientRect();
      for (const [i, id] of ['FJ3147', 'FJ3149'].entries()) {
        const pin = pins[i],
          g = links[i];
        // A fixed readout stays usable when its anchor is outside the
        // viewport. Only draw the leader while it points into the view.
        const [x, y] = project(center(find(id)));
        const rect = pin.getBoundingClientRect();
        const u = (i ? rect.left : rect.right) - box.left,
          v = (rect.top + rect.bottom) / 2 - box.top;
        const show =
          !busy &&
          !compact &&
          st.view.zoom > 1.57 &&
          x > 0 &&
          x < w &&
          y > 0 &&
          y < h &&
          (i ? x < u - 12 : x > u + 12);
        g.style.display = show ? '' : 'none';
        if (show) {
          g.querySelector('path').setAttribute('d', `M${u},${v} H${0.6 * u + 0.4 * x} L${x},${y}`);
          g.querySelector('circle').setAttribute('cx', x);
          g.querySelector('circle').setAttribute('cy', y);
        }
      }
    }
    function choose(pct) {
      if (!active() || !sample || !Number.isInteger(pct) || pct < 0 || pct > 100) return;
      actions.play(false);
      choice = { run: st.result.current, minute: st.minute, pct };
    }
    return {
      tick,
      aim,
      choose,
      active,
      info: () => (current ? { ...current } : null),
      volume: () => current?.volume,
    };
  }
  // mg per decilitre → grams per 100 mL. Keep the same resolution
  // as the readout in the specimen panel.
  function mgDl(x) {
    return (x > 0 && x < 0.01 ? '<0.01' : x.toFixed(2)) + ' mg/dL';
  }
  function wv(x) {
    return (x > 0 && x < 0.01 ? '<0.00001' : (x / 1000).toFixed(5)) + '% w/v';
  }
  S.TractView = Object.freeze({ read, metabolism, beyondMeals, caution, markup, create });
})(globalThis.HWMStudio);
