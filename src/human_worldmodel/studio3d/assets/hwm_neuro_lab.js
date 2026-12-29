(function (S) {
  'use strict';
  const M = S.NeuroMRI,
    I = S.NeuroInput,
    UI = S.NeuroMarkup;
  function create(root, { t, at }, st, config) {
    const { save, onFrame, onApply, onPlasma, start = {} } = config;
    const labels = UI.labels(t);
    const query = (k) => root.querySelector(k),
      el = (k) => query('#nr-' + k),
      btn = (k) => query(`[data-nr="${k}"]`);
    const pressed = (k, v) => btn(k).setAttribute('aria-pressed', String(v));
    const txt = (k, s) => {
      const x = el(k);
      if (x.textContent !== s) x.textContent = s;
    };
    const abort = new AbortController(),
      { signal } = abort;
    const v = start.visual || I.initial(start.slices);
    const controls = S.NeuroSignals.create(
      { labels, t, at, root, el, btn, txt, pressed, signal, save },
      st,
      start,
    );
    const screens = Array.from({ length: 4 }, (_, i) => query(`[data-nr-view="${i}"]`));
    const layers = Object.keys(labels.layers);
    let failed = false,
      busy = false,
      fresh = false,
      expanded = false;
    function stateDetails(s) {
      root.dataset.render = s.backend;
      root.dataset.worker = String(s.worker);
      root.dataset.quality = s.ready ? (s.detailed ? 'full' : 'preview') : 'loading';
      root.dataset.faces = s.triangles;
      fresh = s.detailed;
      el('progress').hidden = s.ready;
      txt('render', s.ready ? (s.detailed ? '1 mm' : t('미리보기', 'Preview')) : '');
      txt(
        'engine',
        s.backend + ' · ' + s.triangles.toLocaleString('en-US') + ' △' + (s.worker ? ' · Worker' : ''),
      );
      btn('png').disabled = !fresh || busy;
      const values = s.codes;
      if (!values) return;
      const code = values[layers.indexOf(v.layer)];
      const phrase = !s.inside
        ? t('마스크 밖', 'Outside mask')
        : v.layer === 't1'
          ? 'T1  ' + code
          : t('확률 ', 'P ') + Math.round(code / 17) + '/15';
      txt('signal', phrase);
      txt(
        'values',
        (s.inside ? t('마스크 안', 'Inside mask') + ' · T1  ' + values[0] : t('마스크 밖', 'Outside mask')) +
          '   /   ' +
          (M.contains(v.point) ? t('상자 안', 'Inside box') : t('상자 밖', 'Outside box')),
      );
      for (let i = 1; i < 4; i++) {
        const k = layers[i],
          q = values[i] / 255;
        el('p-' + k).style.width = 100 * q + '%';
        txt('v-' + k, s.inside ? Math.round(q * 15) + '/15' : '—');
      }
    }
    el('support').innerHTML = layers
      .slice(1)
      .map(
        (k) =>
          `<div><span>${labels.layers[k]}</span><i><i id="nr-p-${k}" class="nr-${k}"></i></i><b id="nr-v-${k}"></b></div>`,
      )
      .join('');
    function onError() {
      failed = true;
      el('progress').hidden = false;
      txt(
        'progress',
        t(
          '표면을 불러오지 못했습니다. 최신 브라우저에서 다시 열어 주세요.',
          'Could not build the surface. Retry with an up-to-date browser.',
        ),
      );
      root.dataset.quality = 'error';
    }
    const view = S.NeuroView.create(root, v, {
      onFrame,
      onStatus: (s) => {
        if (!failed) stateDetails(s);
      },
      onError,
    });
    function update(fast = false) {
      const { layer, primary, axis, point, cut } = v;
      root.dataset.layer = layer;
      root.dataset.axis = axis;
      root.dataset.primary = primary;
      root.dataset.point = point.join(',');
      root.dataset.cut = String(cut);
      root.dataset.side = v.side;
      for (const k of layers) pressed('layer-' + k, k === layer);
      for (const k of ['cross', 'guide', 'cut']) pressed(k, v[k]);
      btn('flip').disabled = !cut;
      const level = el('coord');
      level.min = M.origin[axis];
      level.max = M.last[axis];
      level.value = point[axis];
      const label = 'XYZ'[axis] + ' ' + point[axis] + ' mm';
      level.setAttribute('aria-valuetext', label);
      txt('level', label);
      txt('locator', 'RAS  ' + point.join('  ') + ' mm');
      const activeHelp = t('3D로 돌아가기', 'Back to 3D'),
        openHelp = t('크게 보기', 'Enlarge');
      for (let i = 0; i < 4; i++) {
        const large = i === primary,
          swap = btn('large-' + i);
        screens[i].classList.toggle('nr-main', large);
        screens[i].classList.toggle('nr-on', i === axis);
        swap.querySelector('b').textContent = large ? (i === 3 ? '' : '↙') : '↗';
        const title = large ? (i === 3 ? t('시점 초기화', 'Reset camera') : activeHelp) : openHelp;
        swap.title = labels.axes[i] + ' · ' + title;
        swap.setAttribute('aria-label', swap.title);
        if (i === 3) continue;
        pressed('axis-' + i, i === axis);
        txt('pos-' + i, 'XYZ'[i] + ' ' + point[i]);
        if (document.activeElement !== el('x' + i)) el('x' + i).value = point[i];
      }
      view.request(fast);
    }
    I.bind(root, v, view, update, signal);
    function exportImage() {
      if (busy || !fresh) return;
      const data = view.capture();
      if (!data) return;
      busy = true;
      btn('png').disabled = true;
      const stem = 'mni152-' + v.layer + '-' + v.point.join('_') + '.png';
      const image = S.NeuroFiles.plate(data, v, t, labels.axes, labels.layers);
      image.toBlob((blob) => {
        if (signal.aborted) return;
        busy = false;
        btn('png').disabled = !fresh;
        if (blob) save(blob, stem);
      }, 'image/png');
    }
    function expand() {
      expanded = !expanded;
      if (expanded) controls.stop();
      pressed('expand', expanded);
      btn('expand').title = expanded
        ? t('수치 함께 보기', 'Show readings')
        : t('화면 확장', 'Expand viewport');
      btn('expand').setAttribute('aria-label', btn('expand').title);
      root.classList.toggle('nr-expanded', expanded);
      query('.nr-inspect').hidden = expanded;
      view.request();
    }
    root.addEventListener(
      'click',
      (e) => {
        const k = e.target.closest('[data-nr]')?.dataset.nr;
        if (!k) return;
        if (k === 'png') return exportImage();
        if (k === 'expand') return expand();
        if (k === 'apply') return onApply(controls.minute());
        if (k === 'motor') {
          controls.stop();
          return config.onMotor({ ...controls.snapshot(), visual: { ...v, point: v.point.slice() } });
        }
        if (k === 'plasma' || k === 'glut3') {
          controls.stop();
          return onPlasma(
            { ...controls.snapshot(), visual: { ...v, point: v.point.slice() } },
            k === 'glut3',
          );
        }
        if (k.startsWith('layer-')) {
          const id = k.slice(6);
          if (id === v.layer) return;
          root.dataset.quality = 'loading';
          fresh = false;
          btn('png').disabled = true;
          if (!failed) el('progress').hidden = false;
          view.select(id);
        } else if (k.startsWith('large-')) {
          const i = Number(k.slice(6));
          if (i === 3 && v.primary === 3) I.move(v, 'home');
          else I.move(v, 'primary', v.primary === i ? 3 : i);
        } else if (k.startsWith('axis-')) I.move(v, 'axis', Number(k.slice(5)));
        else if (k === 'in' || k === 'out') {
          v.primary = 3;
          I.move(v, 'zoom', k === 'in' ? 1.22 : 1 / 1.22);
        } else if (!I.move(v, k)) return controls.click(k);
        update();
      },
      { signal },
    );
    root.addEventListener(
      'input',
      (e) => {
        const k = e.target.id.slice(3),
          n = e.target.valueAsNumber;
        if (k === 'coord') {
          I.move(v, k, n);
          update(true);
        } else if (Number.isFinite(n)) controls.input(k, n);
      },
      { signal },
    );
    for (let i = 0; i < 3; i++) {
      const box = el('x' + i);
      const apply = () => {
        if (Number.isFinite(box.valueAsNumber)) {
          const p = v.point.slice();
          p[i] = box.valueAsNumber;
          v.point = M.snap(p);
          v.cross = true;
          update();
        }
        box.value = v.point[i];
      };
      box.addEventListener('change', apply, { signal });
      box.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            apply();
          }
        },
        { signal },
      );
    }
    pressed('expand', false);
    update();
    return {
      minute: controls.minute,
      dispose() {
        abort.abort();
        controls.dispose();
        view.dispose();
      },
    };
  }
  S.NeuroLab = Object.freeze({ create, markup: UI.markup });
})(globalThis.HWMStudio);
