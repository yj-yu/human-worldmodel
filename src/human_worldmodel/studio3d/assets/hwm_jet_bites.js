/* A reversible view of the existing bite schedule. Only clips touching
 * the selected intake and fixed specimen window are available. A bite
 * that straddles a selection is still drawn as one physical mouthful. */
(function (S) {
  'use strict';
  const choices = (t) => ({
    touch: t('한입', 'Contact'),
    teeth: t('치열', 'Teeth'),
    chew: t('씹기', 'Chew'),
    swallow: t('삼킴', 'Swallow'),
    done: t('삼킨 뒤', 'After'),
    passage: t('식도 통과', 'Esophagus'),
  });
  function series(group, from, to, pin, center) {
    const clips = [];
    let initial = null,
      distance = Infinity;
    for (const raw of group?.list ?? []) {
      const { dose } = raw;
      if (dose ? dose.to <= from + 1e-9 || dose.from >= to - 1e-9 : from > 0 || to < 1) continue;
      const p = S.MotionBite.program(raw);
      if (p.touch > pin) continue;
      clips.push(p);
      const delta = Math.abs(p.touch - center);
      if (delta < distance) {
        initial = p;
        distance = delta;
      }
    }
    const end = (p) => Math.min(p.end, pin);
    // A sorted index permits arbitrary backwards seeks through longer days.
    function at(t) {
      if (t > pin) return null;
      let lo = 0,
        hi = clips.length;
      while (lo < hi) {
        const m = (lo + hi) >>> 1;
        if (clips[m].start <= t) lo = m + 1;
        else hi = m;
      }
      const p = clips[lo - 1];
      return p && t <= p.end ? p : null;
    }
    function time(p, stage) {
      const t = {
        touch: p.touch,
        teeth: p.chew,
        chew: p.close + p.cycle * (Math.floor((p.count - 1) / 2) + 0.43),
        swallow: p.swallow + (p.handoff - p.swallow) * 0.56,
        done: p.handoff,
        passage: p.handoff,
      }[stage];
      return t <= end(p) ? t : null;
    }
    return { clips, initial, end, at, time };
  }
  function markup({ t }) {
    return {
      pick: `<select id="jt-r-bite" aria-label="${t('한입 고르기', 'Select a bite')}" hidden></select>
      <select id="jt-r-step" aria-label="${t('먹는 동작 선택', 'Jump to a phase')}" hidden>
       <option value="" disabled selected>${t('동작', 'Phase')}</option>
       ${Object.entries(choices(t))
         .map(([k, v]) => '<option value="' + k + '">' + v + '</option>')
         .join('')}
      </select>`,
      strip: `<div id="jt-r-strip" class="jf-only" hidden>
      <div id="jt-r-caption"><strong id="jt-r-status"></strong><span id="jt-r-gap"></span></div>
      <input id="jt-r-progress" type="range" min="0" max="1000" step="1" aria-label="${t('한입의 진행 시간', 'Time within this bite')}">
      <div id="jt-r-breakdown"></div>
      <span id="jt-r-sugars"></span>
     </div>`,
    };
  }
  function create(ui, l, visit) {
    const { el, set, on } = ui,
      { t } = l,
      get = (k) => el('r-' + k),
      put = (k, v) => set('r-' + k, v);
    const select = get('bite'),
      step = get('step'),
      progress = get('progress'),
      bar = get('strip');
    let current, seq;
    function reset(next) {
      seq = next;
      current = null;
      select.replaceChildren();
      if (seq.clips.length > 1) {
        for (const p of seq.clips) {
          const label = p.i + 1 + ' / ' + p.plan.count;
          const opt = new Option(label, String(p.i));
          if (p.dose?.piece) opt.title = t(p.dose.piece + '번째 조각', 'Piece ' + p.dose.piece);
          select.add(opt);
        }
      }
      select.hidden = seq.clips.length < 2;
      step.hidden = !seq.initial;
    }
    function seek(p, k) {
      if (!p) return;
      const t = seq.time(p, k);
      if (t != null)
        visit(p, t, k === 'passage' ? k : k === 'teeth' ? 'teeth' : k === 'touch' ? 'bite' : 'mouth');
    }
    on(select, 'change', () => seek(seq.clips[select.selectedIndex], 'touch'));
    on(step, 'change', () => {
      seek(current, step.value);
      step.value = '';
    });
    function move(fast) {
      if (!current) return;
      visit(
        current,
        progress.valueAsNumber === 1000
          ? seq.end(current)
          : current.start + ((seq.end(current) - current.start) * progress.valueAsNumber) / 1000,
        null,
        fast,
      );
    }
    on(progress, 'input', () => move(true));
    on(progress, 'change', () => move(false));
    const grams = (v) => (Math.abs(v) < 0.0001 ? 0 : v).toFixed(1) + ' g';
    function draw(p, at, shown) {
      if (!p) {
        bar.hidden = true;
        return;
      }
      if (current !== p) {
        current = p;
        select.value = String(p.i);
        for (const opt of step.options) opt.disabled = !opt.value || seq.time(p, opt.value) == null;
      }
      bar.hidden = !shown;
      if (!shown) return;
      const x = p.read(at);
      const stage = {
        reach: t('가져오기', 'Reach'),
        bite: t('깨물기', 'Bite'),
        chew: t('씹기', 'Chew') + ' ' + x.ordinal + ' / ' + x.count,
        swallow: t('삼킴', 'Swallow'),
        rest: t('삼킨 뒤', 'After'),
      }[x.stage];
      put('status', stage);
      put('gap', t('앞니 이동 ', 'Incisor ') + x.gap.toFixed(1) + ' mm');
      const length = seq.end(p) - p.start;
      progress.value = (1000 * x.elapsed) / length;
      progress.setAttribute(
        'aria-valuetext',
        stage + ' · ' + x.elapsed.toFixed(2) + ' / ' + length.toFixed(2) + ' s',
      );
      const d = p.dose;
      const labels = d
        ? t('손 ', 'Hand ') +
          grams(x.held) +
          t(' → 입 ', ' → Mouth ') +
          grams(x.mouth) +
          t(' → 삼킴 ', ' → Down ') +
          grams(x.taken)
        : t('한입 모의 동작', 'Illustrative bite');
      put('breakdown', labels);
      const sugar = d?.sugars == null ? '' : t('한입 당류 ', 'Sugars ') + grams(d.sugars);
      put('sugars', sugar);
      bar.title =
        labels +
        (sugar ? ' · ' + sugar : '') +
        ' · ' +
        t(
          '동작은 모형의 분 단위 섭취량에 더하지 않습니다.',
          'Motion does not add to the modeled minute doses.',
        );
      Object.assign(bar.dataset, {
        bite: p.i,
        stage: x.stage,
        gap: x.gap,
        swallowed: x.taken ?? '',
        held: x.held ?? '',
        mouth: x.mouth ?? '',
        grams: d?.grams ?? '',
        sugars: d?.sugars ?? '',
      });
    }
    return { draw, reset };
  }
  S.JetBites = Object.freeze({ markup, create, series });
})(globalThis.HWMStudio);
