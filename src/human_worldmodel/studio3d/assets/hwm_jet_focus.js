/* A larger inspection surface for a fixed meal path. Selecting an organ
 * changes only the camera. Pausing, seeking or playing uses JetLab's clock.
 * The gastric wall is an independent reference surface in millimetres. */
(function (S) {
  'use strict';
  const glyph = {
    follow: 'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-8-8m3 8a3 3 0 1 0-6 0a3 3 0 1 0 6 0',
    state:
      'M14.5 4.5a2.5 2.5 0 1 0-5 0a2.5 2.5 0 1 0 5 0M4 7.5l6 2-.2 4-3.5 7.7m13.7-13.7-6 2 .2 4 3.5 7.7M10 14h4',
    muscle:
      'M4 19c1.7-6.7 1-13 4-16l4 .7.6 3.1-3.5.6L10 14c1.3-2.4 4.4-4.1 7-3.5 3.8.9 4.3 6.4 1.5 8.6-3 2.4-10.3 1.9-14.5-.1ZM10 14l-1.5 2',
    skeleton:
      'M7 4c-4-2-6 2.7-3 4.5-1 2.8 2.7 4 4.6 1.7l5.3 5.3c-2.6 2.6-1 5.9 1.8 4.8 2.7 3.1 6.1-.1 4-2.9 2.1-2.8-.8-6-3.8-3.8L10.5 8C12.3 4.9 9.7 2.1 7 4Z',
    digest:
      'M9 2v5c0 2.8-4 2.8-4 6v4c0 2.2 1.8 3.5 4.2 3.5h3.2M14 2v4.5c0 2.1 5 2.1 5 5.3v4.8c0 2.1-1.3 3.4-3.1 3.6M9 11h4.7a1.7 1.7 0 0 1 0 3.4h-4a1.5 1.5 0 0 0 0 3H13',
    gastric:
      'M9 2v4c.1 2.3 1.7 2.8 3.4 1 2.6-2.6 7.7-.7 7.7 3.7C20.1 17.3 15 21 9 18c-3.1-1.6-4.1.6-4.1 3M2 21c0-6 2.6-7 6.5-6.5 3.2.4 2-3.9.3-4.5C6.8 9.3 6 8 6 6V2',
    circulation:
      'M12 21C9 18 2.7 15.1 3 9c.3-5.2 6-6.1 9-2.3C15 2.9 20.7 3.8 21 9c.3 6.1-6 9-9 12ZM2 12h6l2-3 3.1 6.1 2-3.1H22',
    tract:
      'M10 5.5C10 2 4 2 3 7c-1.9 8.2 7 8.2 6.2 3C8.6 7 7 9 10 5.5ZM14 5.5C14 2 20 2 21 7c1.9 8.2-7 8.2-6.2 3C15.4 7 17 9 14 5.5ZM9 10l2 7m4-7-2 7M9 19c0-3.1 6-3.1 6 0s-6 3.1-6 0',
    outlet:
      'M5 3l1.2 7m12.8-7-1.2 7M12 21v-3c-3.2-.3-6.6-1.8-7.9-5.5C2 5.5 22 5.5 19.9 12.5c-1.3 3.7-4.7 5.2-7.9 5.5M7 12l2 1m8-1-2 1',
    marks: 'M8 6h12M8 12h10m-10 6h12M3 6h1M3 12h1m-1 6h1',
    back: 'M20 12H4m6-6-6 6 6 6',
    expand: 'M3 9V3h6M15 3h6v6m0 6v6h-6M9 21H3v-6',
    play: 'M6 4l13 8-13 8Z',
  };
  function icon(k) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" width="19" height="19" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${glyph[k]}"/></svg>`;
  }
  const layers = (t) => ({
    follow: t('자동', 'Follow'),
    state: t('전신', 'Body'),
    muscle: t('근육', 'Muscle'),
    skeleton: t('골격', 'Skeleton'),
    digest: t('소화', 'Digestion'),
    gastric: t('위 단면', 'Stomach'),
    circulation: t('혈관', 'Blood'),
    tract: t('요로', 'Urinary tract'),
    outlet: t('방광', 'Bladder'),
  });
  const organ = (t) => ({
    ...layers(t),
    bite: t('한입', 'Bite'),
    mouth: t('입안', 'Mouth'),
    passage: t('식도 통과', 'Esophagus'),
    kidney: t('콩팥', 'Kidneys'),
    tube: t('요관', 'Ureter'),
  });
  function markup({ t }) {
    const b = (key, html, title = '', extra = '') =>
      S.JetMarkup.btn(
        'f-' + key,
        html,
        (title ? ' title="' + title + '" aria-label="' + title + '" ' : '') + extra,
      );
    const label = t('인체 크게 보기', 'Explore in 3D');
    const oral = S.JetBites.markup({ t });
    const systems = Object.entries(layers(t))
      .map(([k, x]) => b('see-' + k, icon(k) + '<span>' + x + '</span>', x, 'aria-pressed="false"'))
      .join('');
    return {
      launch: b(
        'open',
        icon('expand') + '<span>' + t('크게', 'Expand') + '</span>',
        label,
        'aria-expanded="false"',
      ),
      head: `<div id="jt-f-head" class="jf-only">
    ${b('back', icon('back') + '<span>' + t('경로', 'Path') + '</span>', t('경로와 수치로 돌아가기', 'Back to path and measurements'))}
    <strong id="jt-f-title"></strong>
    <span id="jt-f-kind"></span>
    <span class="jt-advance"></span><span id="jt-f-signals"></span>
    ${b('marks', icon('marks') + '<span>' + t('표식', 'Marks') + '</span>', t('표식과 이동 방향', 'Marks and direction of travel'), 'aria-pressed="true"')}
    ${b('compare', t('비교', 'A/B'), t('식사량을 바꿔 두 몸 비교', 'Compare two meal amounts'))}
    ${b('stats', t('수치', 'Data'), t('검체로 가는 표식의 양', 'Masses en route to the sample'), 'aria-pressed="false" aria-controls="jt-j-card"')}
    </div>`,
      stage: `<div class="jf-only" id="jt-f-layers" role="group" aria-label="${t('시계와 독립적인 인체 레이어', 'Layer at the current time')}">${systems}</div>
    ${S.JetMarkup.stage(6, t, t('위 단면과 위동맥', 'Stomach section and arteries'))}
    <div class="jf-only" id="jt-f-tools">
      ${S.JetAges.markup({ t })}
       <div class="jf-tool" id="jt-f-gut" hidden>
       ${b('wall', t('절개', 'Cut'))}${b('outer', t('외벽', 'Wall'))}
       <label id="jt-f-depth"><span>${t('깊이', 'Depth')}</span><input id="jt-f-cut" type="range" min="-24" max="28" value="3" aria-label="${t('절개 위치', 'Section plane')}"><output id="jt-f-mm" for="jt-f-cut"></output></label>
       ${b('arteries', t('위동맥', 'Arteries'), '', 'hidden')}
       </div>
       <div class="jf-tool" id="jt-f-blood" hidden>${b('kidney', t('콩팥 확대', 'Kidney detail'))}${b('tube', t('요관 단면', 'Ureter cutaway'))}</div>
       <div class="jf-tool" id="jt-f-context" hidden></div>
    </div>`,
      actions: `${oral.strip}<div class="jf-only" id="jt-f-actions">
    ${b('tour', icon('play') + '<span>' + t('여정 재생', 'Play tour') + '</span>', t('이 식사와 검체의 몸속 여정 재생', 'Follow this meal to the pinned target'), 'aria-expanded="false" aria-controls="jt-z-panel"')}
    ${oral.pick}
    ${b('bite', t('한입', 'Bite'))}${b('inside', t('입안', 'Inside'))}
    ${b('passage', t('식도', 'Transit'), t('선택한 한입의 식도 통과 보기', 'Replay this bite through the esophagus'), 'aria-pressed="false" aria-controls="jt-e-panel" hidden')}
    ${b('jet', t('분출', 'Jet'))}${b('start', t('처음부터', 'Replay'))}
    <span class="jt-advance"></span><span id="jt-f-read"></span>
    </div>${S.JetBolus.markup({ t })}${S.JetTour.markup({ t })}`,
    };
  }
  function create(ui, l, opts, act, bolus, tour) {
    const { root, el, on, set, pressed } = ui,
      { t } = l;
    const get = (k) => el('f-' + k),
      put = (k, x) => set('f-' + k, x);
    const { refresh } = opts;
    const ages = S.JetAges.create(ui, l, opts);
    const page = el('meal-page');
    const names = organ(t);
    const ids = Object.keys(layers(t));
    let enabled = false,
      lock = null,
      stats = false,
      stomach,
      mode = 'wall',
      arteries = true,
      previous;
    const initial = () => ({ mode: 'gastric', yaw: -0.19, pitch: 0.08, zoom: 1.05, x: 0, y: 0 });
    function close(returnFocus = true) {
      if (!enabled) return;
      enabled = false;
      tour.hide();
      bolus.close();
      ages.close();
      delete root.dataset.immersive;
      delete root.dataset.focus;
      delete root.dataset.stats;
      delete root.dataset.lock;
      get('open').setAttribute('aria-expanded', 'false');
      if (returnFocus) {
        el('area').scrollTop = 0;
        get('open').focus({ preventScroll: true });
        refresh();
      }
    }
    function open(whole = false) {
      enabled = true;
      previous = null;
      lock = whole ? 'state' : null;
      stats = false;
      root.dataset.immersive = 'true';
      get('open').setAttribute('aria-expanded', 'true');
      el('area').scrollTop = 0;
      get('back').focus({ preventScroll: true });
      refresh();
    }
    on(
      root,
      'keydown',
      (e) => {
        if (enabled && !root.dataset.branch && e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          if (!tour.finish(true) && !bolus.escape()) close();
        }
      },
      { capture: true },
    );
    // A resized layer rail may have changed orientation. Reveal the
    // active choice once, without fighting manual scrolling on playback.
    on(window, 'resize', () => {
      previous = null;
    });
    on(get('cut'), 'input', () => refresh(true));
    on(get('cut'), 'change', () => refresh());
    const badge = (k, x) => pressed('f-' + k, x);
    function command(k) {
      if (k === 'f-open') {
        open();
        return true;
      }
      if (!enabled) return false;
      if (k.startsWith('j-step-') || ['j-bite', 'j-jet', 'j-rewind', 'j-full', 'j-inside'].includes(k))
        lock = null;
      if (k === 'minus-6' || k === 'plus-6' || k === 'reset-6') {
        if (k === 'reset-6') stomach?.reset();
        else stomach?.change(k === 'minus-6' ? 0.8 : 1.25);
        return true;
      }
      if (!k.startsWith('f-')) return false;
      const key = k.slice(2);
      if (key === 'back') close();
      else if (key === 'marks') act('m-cues');
      else if (key === 'stats') {
        stats = !stats;
        ages.close();
      } else if (key === 'age') {
        stats = false;
        lock = 'circulation';
        ages.toggle();
      } else if (key === 'age-save') {
        ages.save();
        return true;
      } else if (key.startsWith('see-')) lock = key === 'see-follow' ? null : key.slice(4);
      else if (['kidney', 'tube'].includes(key)) lock = lock === key ? 'tract' : key;
      else if (['wall', 'outer'].includes(key)) mode = key;
      else if (key === 'arteries') arteries = !arteries;
      else if (['inside', 'jet', 'bite', 'start'].includes(key)) {
        lock = null;
        act(key === 'start' ? 'j-rewind' : 'j-' + key);
      }
      refresh();
      return true;
    }
    // Stomach tint is a fraction of this cut's available carbohydrate.
    // Never infer a fluid volume from mass or from the much smaller mark.
    function gastric(frame) {
      const div = el('view-6');
      if (!div.clientWidth || !div.clientHeight) return;
      if (!stomach) {
        stomach = S.JetStage.bind(ui, () => {}, refresh, 6, S.GastricRenderer.create, initial);
        stomach.view = initial();
      }
      const { part, n } = frame.trace.v.source;
      const i = Math.min(n, Math.floor(frame.at / 60));
      const amount = part.stomach[i],
        bowel = part.intestine[i];
      const wave = S.GastricData.motion[0],
        cut = Number(get('cut').value);
      const phase = ((frame.at * wave.cpm[0]) / 60) % 1;
      const surface = frame.journey.cue ? 'wall' : mode;
      const rim = surface === 'wall';
      const props = {
        inspect: true,
        phase,
        motion: wave,
        mode: surface,
        cut,
        arteries: arteries && !rim,
        stomach: amount / part.available,
        intestine: bowel / part.available,
      };
      const small = div.clientWidth <= 490 && div.clientHeight < 410;
      const lens = small ? { ...stomach.view, zoom: stomach.view.zoom * 0.78 } : stomach.view;
      const shot = stomach.renderer.draw(props, S.JetTour.lens(lens, frame.journey.cue), frame.moving);
      if (!shot) return;
      stomach.cam = { scale: shot.ppm };
      Object.assign(div.dataset, {
        phase,
        cut,
        mode: surface,
        amount,
        bowel,
        available: part.available,
        minute: i,
        triangles: shot.triangles,
      });
      badge('wall', rim);
      badge('outer', !rim);
      badge('arteries', arteries);
      get('depth').hidden = !rim;
      get('arteries').hidden = rim;
      put('mm', cut + ' mm');
      set('name-6', t('위에 남은 탄수화물', 'Carbs in stomach'));
      set('scene-6', amount.toFixed(2) + ' g · ' + (100 * props.stomach).toFixed(1) + '%');
      put('read', t('소장 ', 'Intestine ') + bowel.toFixed(2) + ' g');
      const hud = stomach.hud,
        w = div.clientWidth,
        h = div.clientHeight;
      const c = S.JetDraw.init(hud, w, h);
      if (w > 280 && h > 164 && el('m-cues').getAttribute('aria-pressed') === 'true') {
        const mm = [50, 20, 10, 5, 2, 1].find((x) => x * shot.ppm < w * 0.19) || 1;
        const y = w > 715 ? 44 : 67,
          x = w - 16 - mm * shot.ppm,
          end = x + mm * shot.ppm;
        c.lineWidth = 1.4;
        c.strokeStyle = '#cee7f1';
        c.beginPath();
        c.moveTo(x, y - 4);
        c.lineTo(x, y);
        c.lineTo(end, y);
        c.lineTo(end, y - 4);
        c.stroke();
        c.textAlign = 'left';
        c.font = '500 11px system-ui';
        c.fillStyle = '#deeffb';
        c.fillText(mm + ' mm', x, y - 13);
      }
    }
    function draw(frame, j, detail, mouth, table) {
      if (!enabled) return;
      const { phase, layer } = j;
      const auto = detail ? j.detail : layer === 'digest' && phase === 1 ? 'gastric' : layer;
      const target = j.cue?.layer || lock || auto;
      const lens = ['kidney', 'tube', 'outlet'].includes(target);
      const urinary = target === 'tract' || target === 'kidney' || target === 'tube';
      const gut = target === 'gastric';
      const key = j.cue ? 'follow' : lock || 'follow';
      root.dataset.focus = target;
      root.dataset.lock = key;
      page.dataset.path = gut ? 'stomach' : lens ? 'detail' : 'body';
      page.dataset.journeyLayer = target;
      j.inspect = true;
      j.title = j.dental ? t('치열', 'Teeth') : names[target];
      if (lens) j.detail = target;
      else j.layer = target;
      const current = urinary ? 'tract' : target;
      if (previous !== key) {
        for (const id of ids)
          badge('see-' + id, id === key || (!!lock && current === 'tract' && id === 'tract'));
        const node = get('see-' + (lock ? current : key));
        const row = get('layers');
        if (node && row.scrollWidth > row.clientWidth)
          row.scrollLeft = node.offsetLeft - (row.clientWidth - node.offsetWidth) / 2;
        if (node && row.scrollHeight > row.clientHeight)
          row.scrollTop = node.offsetTop - (row.clientHeight - node.offsetHeight) / 2;
        previous = key;
      }
      pressed('f-stats', stats);
      if (stats) root.dataset.stats = 'true';
      else delete root.dataset.stats;
      get('bite').hidden = el('j-bite').hidden;
      get('jet').hidden = el('j-jet').hidden;
      get('inside').hidden = !mouth || !!j.bolus;
      for (const v of ['bite', 'jet', 'inside']) {
        badge(v, el('j-' + v).getAttribute('aria-pressed') === 'true');
      }
      put('bite', el('j-bite').textContent);
      put('start', el('j-rewind').textContent);
      get('blood').hidden = !urinary;
      badge('kidney', target === 'kidney');
      badge('tube', target === 'tube');
      get('gut').hidden = !gut;
      get('context').hidden = !gut;
      if (gut)
        put('context', t('가상 수축 · 색은 잔량 비율', 'Simulated wave · color shows remaining fraction'));
      const blood = target === 'circulation' && !stats && !j.cue;
      get('tools').hidden = !!j.cue || (!urinary && !gut && !blood);
      ages.draw(blood, frame.at, j, table);
      const grams = frame.trace.v.source.part.available;
      put('title', t('탄수화물 ', 'Carbs ') + Number(grams.toFixed(2)) + '\u00a0g');
      get('title').title = t(
        '선택한 구간의 이용 가능 탄수화물',
        'Available carbohydrate in this intake interval',
      );
      put(
        'kind',
        opts.warning
          ? t('모의 · 고용량 외삽', 'Model · high-dose extrapolation')
          : t('가상 인체', 'Simulation'),
      );
      if (gut) gastric(frame);
      else
        put(
          'read',
          el('j-date').textContent + ' · ' + el('j-title').textContent + ' ' + el('j-mg').textContent,
        );
    }
    function afterBody() {
      if (!enabled) return;
      put('signals', el('m-now').textContent);
      badge('marks', el('m-cues').getAttribute('aria-pressed') === 'true');
    }
    return {
      open,
      close,
      command,
      draw,
      afterBody,
      enabled: () => enabled,
      follow(clearStats = false) {
        if (clearStats) stats = false;
        lock = null;
      },
      fixed: () => enabled && !!lock,
      keep(key) {
        lock = key;
        if (key === 'gastric') mode = 'wall';
      },
      dispose() {
        tour.hide();
        bolus.close();
        stomach?.renderer.dispose();
      },
    };
  }
  S.JetFocus = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
