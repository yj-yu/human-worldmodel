/* Replay one sampled mouthful while the actual meal stays paused.
 * This independent display clock never calls update, finish or seek on
 * the action controller. It is clamped to the retained part of the bite. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const J = S.HomeJaw,
    P = S.HomeServing;
  const untilChew = J.chewStart,
    transfer = 2.4;
  const seconds = (t) =>
    t <= untilChew
      ? t * (transfer / untilChew)
      : transfer + ((t - untilChew) * J.reference.seconds) / (1 - untilChew);
  const phase = (s) =>
    s <= transfer
      ? s * (untilChew / transfer)
      : untilChew + ((s - transfer) * (1 - untilChew)) / J.reference.seconds;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function focus(cfg, fraction) {
    const p = cfg?.plate,
      n = p?.bites || p?.portions;
    if (!n || cfg.kind !== 'meal') return null;
    const timeline = P.timeline(p);
    const value = clamp(fraction, 0, timeline.end);
    // A complete final bite belongs to this plate. Do not select a bite
    // from the original offer that was never consumed on a saved visit.
    const i = Math.min(P.state(p, value).i, Math.ceil(P.index(p, 1)) - 1);
    const stop = clamp(n * timeline.end - i, 0, 1);
    const end = seconds(stop);
    const grams = (f) => P.weight(p, timeline.read(f)).grams;
    const before = grams(i / n);
    const full = grams((i + stop) / n) - before;
    const time = seconds(clamp(n * value - i, 0, stop));
    function read(at) {
      const t = clamp(at, 0, end);
      const u = clamp(phase(t), 0, stop);
      const f = Math.min(timeline.end, (i + u) / n);
      const dish = S.HomeKitchen.describe({ ...cfg, phase: f });
      const jaw = J.pose(dish);
      const { part } = dish.frame || dish.state;
      const stage = t >= transfer ? jaw.stage : part <= 0 ? 'lift' : part < 1 ? 'bite' : 'withdraw';
      const { grams: total, carbs, sugars } = P.weight(p, timeline.read(f));
      return {
        elapsed: t,
        phase: f,
        stage,
        jaw,
        total,
        carbs,
        sugars,
        portion: total - before,
        temperature: dish.thermal?.temp,
      };
    }
    return { i, n, end, time, full, read, cake: !!p.bites };
  }
  function csv(bite) {
    const rows = [
      'simulated_bite,clip_s,meal_phase,bite_stage,jaw_stage,lower_incisor_down_mm,lower_incisor_x_mm,hinge_deg,lip_open_fraction,bite_g,eaten_g,bowl_temperature_c,eaten_carbs_g,eaten_sugars_g',
    ];
    const precision = (x) => +x.toFixed(7);
    for (let j = 0; j <= Math.ceil(bite.end * 100 - 1e-9); j++) {
      const { elapsed, phase, stage, jaw, total, portion, temperature, carbs, sugars } = bite.read(
        Math.min(j / 100, bite.end),
      );
      const angle = (Math.asin(J.joint(jaw).s) * 180) / Math.PI;
      rows.push(
        [
          bite.i + 1,
          precision(elapsed),
          precision(phase),
          stage,
          jaw.stage,
          precision(jaw.gap),
          precision(jaw.lateral),
          precision(angle),
          precision(jaw.parted),
          precision(portion),
          precision(total),
          temperature == null ? '' : precision(temperature),
          precision(carbs),
          sugars == null ? '' : precision(sugars),
        ].join(','),
      );
    }
    return new Blob([rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  function markup(t, btn) {
    const b = (k, caption, body = caption) => btn('chew-' + k, caption, body);
    const label = t('한입 천천히 보기', 'A bite in slow motion');
    return `<section id="hm-chew" hidden aria-label="${label}">
    <header><strong id="hm-chew-title"></strong><span id="hm-chew-amount"></span>
    ${b('macro', t('손에 든 음식 확대', 'Follow the food close up'), t('단면', 'Detail'))}
    ${b('csv', t('한입 동작 저장', 'Save bite motion'), 'CSV')}
    ${b('close', t('멈춘 식사로 돌아가기', 'Back to paused meal'), S.WorldView.icon('close', 16))}</header>
    <div id="hm-chew-info">
    <svg viewBox="0 0 62 84" role="img" aria-label="${t('아래 앞니 모의 궤적', 'Simulated lower incisor path')}">
      <path stroke="#b1cbda44" d="M31 3V82 M5 7H57 M5 68.6H57" stroke-dasharray="3 3"/>
      <path fill="none" stroke="#80d3f8" stroke-width="1.8" id="hm-chew-path"/>
      <circle id="hm-chew-cursor" r="4" stroke="#182a32" stroke-width="1.5" fill="#ffe0aa"/>
    </svg>
    <div><span id="hm-chew-stage"></span><output id="hm-chew-gap" for="hm-chew-scrub"></output>
      <span id="hm-chew-intake"></span>
      <small>${t('신체 수치 정지 · 1분 단위', 'Body paused · 1 min steps')}</small></div>
    </div>
    <div id="hm-chew-tools">
     ${b('play', t('느리게 재생', 'Slow motion'), S.WorldView.icon('play', 16))}
     ${b('lift', t('집기', 'Lift'))}${b('bite', t('한입', 'Bite'))}${b('chewing', t('씹기', 'Chew'))}
     ${btn('sw-bite', t('삼킴 · 식도에서 위까지', 'Swallow · Esophagus to stomach'), t('삼킴', 'Swallow'), '', 'aria-controls="hm-sw"')}
      <output id="hm-chew-elapsed" for="hm-chew-scrub"></output>
    </div>
    <input id="hm-chew-scrub" type="range" min="0" max="1000" step="1" value="0" aria-label="${label}"/>
    </section>`;
  }
  function create({ scope, t, signal, redraw, begin, restore, closeUp, save }) {
    const $ = (id) => scope.querySelector('#hm-chew' + (id ? '-' + id : ''));
    const btn = (k) => scope.querySelector('[data-hm="chew-' + k + '"]');
    const on = (target, event, fn) => target.addEventListener(event, fn, { signal });
    const panel = $(''),
      scrub = $('scrub'),
      play = btn('play');
    const stage = {
      lift: t('입으로 가져가기', 'Lifting'),
      bite: t('입에 닿음', 'At the lips'),
      withdraw: t('손 내리기', 'Withdrawing'),
      closed: t('다물기', 'Closed'),
      open: t('턱 내리기', 'Opening'),
      return: t('턱 올리기', 'Closing'),
    };
    let bite = null,
      reading = null,
      running = false;
    const active = () => !!bite;
    const xy = (jaw) => [31 + 3.95 * jaw.lateral, 7 + 3.95 * jaw.gap];
    const fixed = (x, d = 1) => Number(x.toFixed(d));
    function animate(value) {
      running = value;
      const label = value ? t('일시 정지', 'Pause') : t('느리게 재생', 'Play slowly');
      play.setAttribute('aria-pressed', String(value));
      play.setAttribute('aria-label', label);
      play.title = label;
      play.innerHTML = S.WorldView.icon(value ? 'pause' : 'play', 15) + '<span>½×</span>';
    }
    function set(time) {
      reading = bite.read(time);
      const { elapsed, jaw, portion } = reading;
      const point = xy(jaw);
      $('cursor').setAttribute('cx', point[0]);
      $('cursor').setAttribute('cy', point[1]);
      const key = reading.stage;
      const caption = stage[key];
      const mm = fixed(jaw.lateral);
      const amount = fixed(portion, 2) + ' / ' + fixed(bite.full, 2) + ' g';
      const gap =
        t('아래 ', 'Down ') +
        fixed(jaw.gap) +
        ' mm · ' +
        t('좌우 ', 'Side ') +
        (mm > 0 ? '+' : '') +
        mm +
        ' mm';
      const stamp = elapsed.toFixed(2) + ' s';
      $('stage').textContent = caption;
      $('gap').textContent = gap;
      const intake =
        t('누적 ', 'Total ') +
        fixed(reading.total, 2) +
        ' g' +
        (reading.sugars == null ? '' : t(' · 당류 ', ' · Sugars ') + fixed(reading.sugars, 2) + ' g');
      $('amount').textContent = amount;
      $('intake').textContent = intake;
      $('elapsed').textContent = stamp;
      scrub.value = Math.round((1000 * elapsed) / bite.end);
      scrub.setAttribute('aria-valuetext', [stamp, caption, gap, amount, intake].join(' · '));
      Object.assign(panel.dataset, {
        at: elapsed.toFixed(6),
        phase: reading.phase.toFixed(7),
        stage: key,
        gap: jaw.gap.toFixed(5),
        grams: reading.total.toFixed(5),
      });
    }
    function reset(focus = false) {
      if (!bite) return;
      bite = reading = null;
      running = false;
      panel.hidden = true;
      delete scope.dataset.chewing;
      if (focus) {
        restore();
        btn('open').focus({ preventScroll: true });
        redraw();
      }
    }
    function toggle() {
      if (!bite) return;
      if (!running && reading.elapsed >= bite.end) set(0);
      animate(!running);
      redraw();
    }
    function choose(at) {
      if (!bite) return;
      animate(false);
      set(at);
      redraw();
    }
    function detail(value) {
      if (!bite?.cake) return;
      btn('macro').setAttribute('aria-pressed', String(value));
      closeUp(value);
    }
    function start(macro = false) {
      if (bite) return;
      bite = begin();
      if (!bite) return;
      scope.dataset.chewing = 'true';
      btn('macro').hidden = !bite.cake;
      btn('macro').setAttribute('aria-pressed', 'false');
      panel.hidden = false;
      $('title').textContent = t('한입 ', 'Bite ') + (bite.i + 1) + ' / ' + bite.n;
      btn('chewing').disabled = bite.end <= transfer;
      btn('bite').disabled = !bite.full;
      // Never trace a segment beyond a shortened, archived last mouthful.
      const path = Array.from({ length: 121 }, (_, i) => {
        const { jaw } = bite.read((bite.end * i) / 120);
        return (
          (i ? 'L' : 'M') +
          xy(jaw)
            .map((x) => x.toFixed(2))
            .join(' ')
        );
      });
      $('path').setAttribute('d', path.join(''));
      choose(macro ? seconds(0.112) : bite.time);
      if (macro) detail(true);
      scrub.focus({ preventScroll: true });
    }
    function advance(dt) {
      if (!running) return false;
      set(reading.elapsed + Math.min(dt, 0.16) * 0.5);
      if (reading.elapsed >= bite.end) animate(false);
      return running;
    }
    on(btn('open'), 'click', () => start());
    on(btn('close'), 'click', () => reset(true));
    on(btn('csv'), 'click', () => {
      if (bite) save(csv(bite), 'home-bite.csv');
    });
    on(play, 'click', toggle);
    on(btn('macro'), 'click', () => {
      detail(btn('macro').getAttribute('aria-pressed') !== 'true');
    });
    on(btn('lift'), 'click', () => choose(seconds(0.19)));
    on(btn('bite'), 'click', () => choose(seconds(0.49)));
    on(btn('chewing'), 'click', () => choose(transfer + 0.43 * J.reference.seconds));
    on(scrub, 'input', () => {
      if (bite) choose((bite.end * scrub.valueAsNumber) / 1000);
    });
    const stop = () => {
      if (running) animate(false);
    };
    on(document, 'visibilitychange', stop);
    on(root, 'blur', stop);
    return { active, start, reset, toggle, advance, stop, phase: () => reading?.phase };
  }
  S.HomeChew = Object.freeze({ focus, csv, markup, create });
})(globalThis);
