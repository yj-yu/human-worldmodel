(function (root) {
  'use strict';
  const studio = (root.HWMStudio = root.HWMStudio || {});

  const MathLib = studio.Math;
  const { refGroups } = studio.AtlasRenderer;
  const { language, t } = studio.Language;
  const {
    icon,
    shortName,
    STUDIO_LAYERS,
    HEART_GROUPS,
    GROUPS,
    vesselStudy,
    gutStudy,
    cardiacStudy,
    brainStudy,
    renalStudy,
    lungStudy,
    lungOpacity,
    skullStudy,
    partStudy,
    muscleStudy,
    skinDetail,
    spineStudy,
    spinePart,
    toothCode,
    eyeStudy,
    eyeLandmarks,
    airwayStudy,
    arteryScope,
    abdominalStudy,
    validStudy,
  } = studio.AnatomyBook;
  function studioControls(ctx) {
    const {
      $,
      all,
      on,
      press,
      ui,
      ref,
      catalog,
      shell,
      small,
      reduce,
      scene,
      state,
      camera,
      canvas,
      refresh,
      syncSection,
      syncLayers,
      refreshFrame,
      setSheet,
      switchTab,
      readings,
      choose,
      tap,
      visit,
      pick,
      fit,
      fly,
      restoreView,
      framePreset,
      activeCamera,
      focus,
      isolate,
      defaults,
      setScale,
      changeCut,
      setAnimationPaused,
      canUseMesh,
      syncLayerSlidersUI,
    } = ctx;
    const query = $('find'),
      list = $('matches'),
      modal = $('help-dialog');
    let cursor = -1,
      results = [],
      rowCount = 0;
    function closeSearch() {
      cursor = -1;
      list.hidden = true;
      query.setAttribute('aria-expanded', 'false');
      query.removeAttribute('aria-activedescendant');
    }
    function highlight(index) {
      const options = [...list.querySelectorAll('[role=option]')];
      if (!options.length) return;
      if (cursor >= 0 && options[cursor]) options[cursor].setAttribute('aria-selected', 'false');
      cursor = (index + options.length) % options.length;
      options[cursor].setAttribute('aria-selected', 'true');
      query.setAttribute('aria-activedescendant', options[cursor].id);
      options[cursor].scrollIntoView({ block: 'nearest' });
    }
    function resultButton(item, id) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'catalog-row';
      el.dataset.key = item.key;
      if (item.offsets) el.classList.add('concept-result');
      const caption = document.createElement('span');
      caption.textContent = language.primary(item);
      const note = document.createElement('small');
      note.textContent = renalStudy(item.key)
        ? t('Renal anatomy')
        : brainStudy(item.key)
          ? t('Brain views')
          : cardiacStudy(item.key)
            ? t('Heart views')
            : muscleStudy(item.key)
              ? t('Muscles')
              : spineStudy(item.key)
                ? t('Spine & discs')
                : item.code
                  ? t('Open this view')
                  : language.subtitle(item);
      el.append(caption, note);
      el.insertAdjacentHTML('beforeend', icon('arrow'));
      if (id !== undefined) {
        el.id = 'hit-' + id;
        el.setAttribute('role', 'option');
        el.setAttribute('aria-selected', 'false');
        el.tabIndex = -1;
      }
      el.addEventListener('click', () => {
        if (item.code ? ctx.codes.open(item.code) : visit(item.key)) {
          query.value = '';
          query.blur();
        }
      });
      return el;
    }
    function appendResults() {
      const limit = Math.min(rowCount + 32, results.length);
      const frag = document.createDocumentFragment();
      while (rowCount < limit) {
        frag.append(resultButton(results[rowCount], rowCount));
        rowCount++;
      }
      list.append(frag);
    }
    function search() {
      const code = query.value.trim();
      const preset = ctx.codes.read(code);
      if (preset) {
        const item =
          catalog.book.get(preset.part) ||
          skinDetail(preset.focus) ||
          partStudy(preset.only) ||
          eyeStudy(preset.only) ||
          catalog.concepts.get(preset.only) ||
          catalog.book.get(preset.component || 'dermal_shell');
        results = [{ ...item, code }];
      } else results = catalog.search(query.value);
      rowCount = 0;
      cursor = -1;
      const status = document.createElement('div');
      status.className = 'results-note';
      status.textContent = !query.value
        ? t('Suggested structures')
        : results.length === 0
          ? t('No matching structures')
          : results.length.toLocaleString('en') + (language.ko ? '개 결과' : ' matches');
      list.replaceChildren(status);
      query.setAttribute('aria-expanded', 'true');
      list.hidden = false;
      list.scrollTop = 0;
      appendResults();
      highlight(0);
    }
    function openSearch() {
      if (small.matches) setSheet('index');
      clearPanels(false);
      query.focus();
      query.select();
      search();
    }
    function setupSearch() {
      query.addEventListener('input', (e) => {
        if (!e.isComposing) search();
      });
      query.addEventListener('compositionend', search);
      query.addEventListener('focus', search);
      query.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (list.hidden) search();
          else {
            if (cursor === rowCount - 1 && rowCount < results.length && e.key === 'ArrowDown') appendResults();
            highlight(cursor + (e.key === 'ArrowDown' ? 1 : -1));
          }
        } else if (e.key === 'Enter' && !list.hidden && cursor >= 0) {
          e.preventDefault();
          $('hit-' + cursor)?.click();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          closeSearch();
          query.blur();
        } else if (e.key === 'Tab') closeSearch();
      });
      list.addEventListener('scroll', () => {
        if (list.scrollHeight - list.scrollTop < list.clientHeight + 75 && rowCount < results.length)
          appendResults();
      });
      document.addEventListener('pointerdown', (e) => {
        if (!e.target.closest('.search,#matches')) closeSearch();
        if (!e.target.closest('.stage-title')) $('view-menu').hidden = true;
      });
      const index = $('structure-list');
      $('catalogue').open = !ref;
      index.replaceChildren();
      const count = document.createElement('div');
      count.className = 'results-note';
      count.textContent = ref
        ? ref.parts.length.toLocaleString('en') + ' reference meshes · Search by name or ID'
        : 'Explore model components';
      index.append(count);
      const clusters = new Map();
      for (const e of catalog.entries) {
        const id = e.part
          ? e.scope
          : { L1: 'Overview', L2: 'Movement', L3: 'Organs & FEM', L4: 'Neural', L5: 'Cellular' }[e.scope];
        if (!clusters.has(id)) clusters.set(id, []);
        clusters.get(id).push(e);
      }
      if (ref)
        clusters.set(
          'FMA groups',
          [
            'FMA46565',
            'FMA13478',
            'FMA7574',
            'FMA11344',
            'FMA9713',
            'FMA54449',
            'FMA55244',
            'FMA50454',
            'FMA49893',
            'FMA7236',
            'FMA50735',
            'FMA7200',
          ].map((k) => catalog.book.get(k)),
        );
      for (const [title, items] of clusters) {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        const span = document.createElement('span');
        span.textContent = title === 'FMA groups' ? catalog.concepts.size.toLocaleString('en') : items.length;
        const name = document.createElement('b');
        name.dataset.region = title;
        name.textContent = language.region(title);
        summary.append(name, span);
        details.append(summary);
        details.addEventListener('toggle', () => {
          if (!details.open || details.children.length > 1) return;
          const frag = document.createDocumentFragment();
          if (title === 'FMA groups') {
            const note = document.createElement('div');
            note.className = 'results-note';
            note.textContent = t('Featured groups · Search all by ID');
            frag.append(note);
          }
          for (const row of items) frag.append(resultButton(row));
          details.append(frag);
        });
        index.append(details);
      }
    }
    function leaveConcept() {
      if (vesselStudy(ui.only)) {
        ui.only = null;
        ui.focus = null;
        ui.part = null;
        return;
      }
      if (
        !catalog.concepts.has(ui.only) &&
        !renalStudy(ui.only) &&
        !ref?.byKey.get(ui.only)?.renalStudy &&
        !brainStudy(ui.only) &&
        !cardiacStudy(ui.only) &&
        !gutStudy(ui.only) &&
        !skullStudy(ui.only) &&
        !spineStudy(ui.only) &&
        !muscleStudy(ui.only) &&
        !eyeStudy(ui.only)
      )
        return;
      ui.only = null;
      ui.part = null;
      ui.focus = null;
      ui.cut = false;
      ui.free = false;
      framePreset(activeCamera(), true);
    }
    function leaveSolo() {
      leaveConcept();
      if (state.activeScale === 5 || (state.subFocus && !ui.functional)) {
        const targets = { ...scene.targetLayerOpacities };
        if (state.activeScale === 5) setScale(1, true);
        else {
          setScale(state.activeScale, true);
          for (const [k, v] of Object.entries(targets)) scene.setLayerOpacity(k, v);
        }
      }
      ui.only = null;
      ui.where = null;
    }
    function bindLayers() {
      const el = $('layer-rows');
      el.replaceChildren();
      for (const [k, name, color] of STUDIO_LAYERS) {
        const row = document.createElement('div');
        row.className = 'layer';
        row.style.setProperty('--layer', color);
        row.innerHTML =
          '<button class="layer-icon" data-solo="' +
          k +
          '" title="Only ' +
          name +
          '" aria-label="Only ' +
          name +
          '">' +
          icon(k) +
          '</button>' +
          '<label for="layer-' +
          k +
          '">' +
          name +
          '</label><output id="val-layer-' +
          k +
          '"></output>' +
          '<input type="range" id="layer-' +
          k +
          '" min="0" max="100" step="1">' +
          '<button id="eye-' +
          k +
          '" aria-label="Toggle ' +
          name +
          '" title="Toggle ' +
          name +
          '"></button>';
        el.append(row);
        const input = $('layer-' + k);
        let last = 1;
        function change(v) {
          leaveSolo();
          scene.setLayerOpacity(k, v);
          if (v > 0) last = v;
          syncLayerSlidersUI();
          refresh();
        }
        on('eye-' + k, () => change(scene.targetLayerOpacities[k] > 0.005 ? 0 : last));
        input.oninput = () => change(+input.value / 100);
        row.querySelector('[data-solo]').onclick = () => {
          leaveSolo();
          for (const [l] of STUDIO_LAYERS) scene.setLayerOpacity(l, l === k ? 1 : 0);
          const next = {
            skin: 'dermal_shell',
            skeleton: 'skeleton_spine',
            muscles: 'muscle_quadriceps',
            organs: 'organ_heart',
            vasculature: 'vasculature_aorta_vc',
            nervous: 'brain_cortex',
          };
          choose(next[k]);
          syncLayerSlidersUI();
          refresh();
        };
      }
      const tissueRows = $('tissue-rows');
      tissueRows.replaceChildren();
      if (ref)
        for (const p of ref.tissue.values()) {
          const row = document.createElement('div');
          row.dataset.tissue = p.key;
          row.style.setProperty('--tint', p.color);
          const detail = document.createElement('button'),
            eye = document.createElement('button');
          detail.textContent = p.name;
          eye.setAttribute('aria-label', 'Toggle ' + p.name);
          row.append(detail, eye);
          tissueRows.append(row);
          detail.onclick = () => {
            ui.only = null;
            ui.hiddenTissues.delete(p.key);
            tap(p.key);
            setSheet(null);
          };
          eye.onclick = () => {
            ui.only = null;
            if (ui.hiddenTissues.has(p.key)) ui.hiddenTissues.delete(p.key);
            else ui.hiddenTissues.add(p.key);
            refresh();
          };
        }
      on('reset-layers', () => {
        if (ctx.lung.active()) {
          ctx.lung.change('surface', true);
          return;
        }
        if (state.activeScale === 5) {
          ctx.cell.setMode(false);
          return;
        }
        if (ui.study) {
          if (skinDetail(ui.focus)) {
            ui.cut = false;
            ui.depth = 0.5;
            ui.flip = false;
            ui.axis = 2;
            $('slice-depth').value = '50';
          }
          ui.hiddenTissues.clear();
          ui.inside = false;
          ui.splitSkin = false;
          ui.only = null;
          ui.part = null;
          ui.focus = null;
          ui.free = false;
          framePreset(activeCamera());
          refresh();
          return;
        }
        leaveConcept();
        ui.only = null;
        ui.where = null;
        scene.setScale(state.activeScale, state.subFocus, true);
        defaults(true);
        syncLayerSlidersUI();
        refresh();
      });
      all('[data-layer-preset]').forEach((btn) => {
        btn.addEventListener('click', leaveSolo, true);
        btn.addEventListener('click', () => {
          syncLayers();
          refresh();
        });
      });
      all('[data-panel]').forEach((b) => (b.onclick = () => switchTab(b.dataset.panel)));
      all('[data-read]').forEach((b) => (b.onclick = () => readings(b.dataset.read)));
      all('button[data-sheet]').forEach(
        (b) =>
          (b.onclick = (event) => {
            const id = b.dataset.sheet;
            if (id === ui.sheet) setSheet(null);
            else {
              setSheet(id);
              if (event.detail === 0) {
                const focusTarget = {
                  index: 'find',
                  inspect: 'close-inspect',
                  layers: 'reset-layers',
                  simulate: 'btn-run-simulate',
                };
                $(focusTarget[id])?.focus({ preventScroll: true });
              }
            }
          }),
      );
      all('.scale-btn,[data-subfocus]').forEach((b) =>
        b.addEventListener('click', () => {
          ui.history.splice(0);
          closeSearch();
          setSheet(null);
          readings('metrics');
          refresh();
        }),
      );
      on('shade', () => setSheet(null));
      on('close-inspect', () => {
        if (small.matches) setSheet(null);
        else {
          ui.hideRight = true;
          refresh();
        }
      });
      on('reopen', () => {
        ui.hideRight = false;
        refresh();
      });
      small.addEventListener('change', () => {
        setSheet(null);
        clearPanels(false);
      });
      on('tap-label', () => setSheet('inspect'));
      on('tap-dismiss', () => {
        $('mobile-selection').hidden = true;
      });
      on('tap-focus', focus);
      on('tap-isolate', isolate);
      on('focus', focus);
      on('isolate', isolate);
      on('restore', restoreView);
    }
    function clearPanels(value) {
      shell.classList.toggle('clear', value);
      press($('clear-view'), value);
      if (value) setSheet(null);
      refreshFrame();
    }
    function pause(value) {
      const settling = !!(camera._fly || ui.rotate || ui.motion);
      if (value) {
        // A paused mid-flight camera must settle at full detail.
        if (camera._fly) camera.update(camera._fly.duration);
        if (ui.rotate) rotate(false);
      }
      setAnimationPaused(!!value);
      press($('freeze'), value);
      $('freeze').innerHTML = icon(value ? 'play' : 'pause');
      const hint = t(value ? 'Resume simulation motion' : 'Pause simulation motion');
      $('freeze').setAttribute('aria-label', hint);
      $('freeze').title = hint + ' (Space)';
      if (!value || settling) refreshFrame();
    }
    function rotate(value) {
      ui.rotate = value;
      if (value && state.animationPaused) pause(false);
      press($('rotate'), ui.rotate);
      refreshFrame();
    }
    function reset() {
      ui.free = false;
      rotate(false);
      if (ui.focus) fit(ui.focus);
      else framePreset(activeCamera());
      if (ctx.vessels.mode()) refresh();
    }
    let settle = 0, paint = null;
    function afterPreview() {
      paint = null;
      settle = setTimeout(() => {
        ui.motion = false;
        refreshFrame();
      }, 150);
    }
    function moving() {
      ui.motion = true;
      clearTimeout(settle);
      if (paint !== null) cancelAnimationFrame(paint);
      if (state.isSoftwareRenderer && ctx.renderer.webgl2) {
        // An emulated GPU can spend longer than the idle delay drawing
        // the preview. Give it a paint before scheduling full lighting.
        paint = requestAnimationFrame(() => {
          paint = requestAnimationFrame(afterPreview);
        });
      } else afterPreview();
    }
    function zoom(factor) {
      moving();
      camera.zoom(factor);
      ui.free = true;
      refreshFrame();
    }
    function bindView() {
      on('angle', () => {
        $('view-menu').hidden = !$('view-menu').hidden;
      });
      all('[data-view]').forEach(
        (btn) =>
          (btn.onclick = () => {
            rotate(false);
            fly({
              yaw: ((Number(btn.dataset.view) || 0) * Math.PI) / 180,
              pitch: (+(btn.dataset.pitch || 0) * Math.PI) / 180,
            });
            $('view-menu').hidden = true;
          }),
      );
      on('btn-toggle-callouts', () => {
        state.showCallouts = !state.showCallouts;
        press($('btn-toggle-callouts'), state.showCallouts);
        refreshFrame();
      });
      on('clear-view', () => clearPanels(!shell.classList.contains('clear')));
      on('rotate', () => rotate(!ui.rotate));
      on('btn-reset-cam', reset);
      on('zoom-in', () => zoom(0.81));
      on('zoom-out', () => zoom(1.23));
      on('freeze', () => pause(!state.animationPaused));
      on('ctx', () => {
        ui.context = !ui.context;
        syncSection();
      });
      on('cut', () => {
        moving();
        changeCut(!ui.cut);
        refresh();
      });
      on('close-cut', () => {
        changeCut(false);
        refresh();
      });
      $('slice-depth').oninput = (e) => {
        ctx.moveCut(Number(e.target.value) / 100);
        moving();
        syncSection();
      };
      all('[data-axis]').forEach(
        (b) =>
          (b.onclick = () => {
            moving();
            ui.axis = Number(b.dataset.axis);
            syncSection();
            ctx.faceCut();
          }),
      );
      on('flip', () => {
        moving();
        ui.flip = !ui.flip;
        syncSection();
        ctx.faceCut();
      });
      on('btn-help', () => modal.showModal());
      bindPicture(ctx, pause, rotate);
      modal.querySelector('button').onclick = () => modal.close();
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.close();
      });
      let lastAspect = 0,
        lastLayout = '';
      // Fit the camera before drawing. A changed toolbar or section panel
      // may have already been laid out by the time ResizeObserver fires.
      function fitLayout() {
        const { clientWidth: w, clientHeight: h } = canvas;
        const { offsetTop: top, clientHeight: height } = ctx.frameArea;
        const layout = [w, h, top, height].join('/');
        if (layout === lastLayout) return false;
        lastLayout = layout;
        if (!w || !h || !height) return false;
        const aspect = w / height;
        if (!ui.free) ui.restoredBasis = 0;
        if (!camera._fly && ui.free && ui.restoredBasis && canUseMesh()) {
          const current = frameBasis(ctx);
          if (Math.abs(ui.restoredBasis - current) > 0.000001) camera.zoom(ui.restoredBasis / current);
          ui.restoredBasis = current;
        }
        if (!camera._fly && !ui.free && Math.abs(aspect - lastAspect) > 0.001) {
          const yaw = camera.azimuth,
            pitch = camera.elevation;
          if (ui.focus) fit(ui.focus, true);
          else framePreset(activeCamera(), true);
          camera.orbit(yaw - camera.azimuth, pitch - camera.elevation);
        }
        lastAspect = aspect;
        return true;
      }
      ctx.fitLayout = fitLayout;
      new ResizeObserver(() => {
        if (fitLayout()) refreshFrame();
      }).observe(ctx.frameArea);
    }
    function bindGestures() {
      const pointers = new Map();
      function pinch() {
        const [a, b] = pointers.values();
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: Math.max(2, Math.hypot(a.x - b.x, a.y - b.y)) };
      }
      function pan(dx, dy) {
        const k = (2 * Math.tan(camera.fovY / 2)) / (Math.max(1, ctx.frameArea.clientHeight) * 0.0022);
        camera.pan(k * dx, k * dy);
      }
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      // Accept touch from both the anatomy and its labels. Some browsers
      // deliver pointerup to the original button even after canvas capture.
      const stage = canvas.parentElement;
      $('hwm-callout-layer').addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      stage.addEventListener('pointerdown', (e) => {
        const label = e.pointerType === 'touch' && e.target.closest('.callout')?.dataset.key;
        if (e.target !== canvas && !label) return;
        const x = e.clientX,
          y = e.clientY;
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x, y, x0: x, y0: y, label, drag: false, pan: e.button !== 0 || e.shiftKey });
        if (pointers.size > 1) for (const p of pointers.values()) p.drag = true;
      });
      stage.addEventListener('pointermove', (e) => {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const x = e.clientX,
          y = e.clientY;
        if (!p.drag && Math.hypot(x - p.x0, y - p.y0) < 4) return;
        p.drag = true;
        ui.free = true;
        moving();
        if (ui.rotate) rotate(false);
        if (pointers.size === 2) {
          const before = pinch();
          p.x = x;
          p.y = y;
          const after = pinch();
          zoom(before.r / after.r);
          pan(after.x - before.x, after.y - before.y);
        } else if (pointers.size === 1) {
          if (e.shiftKey || p.pan) pan(x - p.x, y - p.y);
          else camera.orbit((p.x - x) * 0.008, (y - p.y) * 0.007);
          p.x = x;
          p.y = y;
        }
        refreshFrame();
      });
      stage.addEventListener('pointerup', (e) => {
        const p = pointers.get(e.pointerId);
        pointers.delete(e.pointerId);
        if (!p || p.drag || p.pan) return;
        if (p.label) return tap(p.label);
        const key = pick(e.clientX, e.clientY);
        if (!key) {
          $('mobile-selection').hidden = true;
          return;
        }
        const last = ui.lastPick;
        if (last && last.key === key && e.timeStamp - last.t < 450) {
          ui.lastPick = null;
          if (canUseMesh() || state.activeScale === 5) isolate();
          else focus();
        } else {
          ui.lastPick = { key, t: e.timeStamp };
          tap(key);
        }
      });
      stage.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
      canvas.addEventListener('lostpointercapture', (e) => pointers.delete(e.pointerId));
      canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const speed = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
          zoom(Math.exp(MathLib.clamp(e.deltaY * speed * (e.ctrlKey ? 0.009 : 0.0014), -0.65, 0.65)));
        },
        { passive: false },
      );
    }
    function bindKeys() {
      window.addEventListener('keydown', (e) => {
        if (
          document.getElementById('hwm-studio-root').hasAttribute('data-world') ||
          e.defaultPrevented ||
          e.isComposing ||
          e.altKey ||
          modal.open ||
          $('image-dialog').open ||
          $('view-dialog').open ||
          $('atlas-dialog').open
        )
          return;
        if (!$('hwm-assimilate-modal').classList.contains('hidden')) {
          if (e.key === 'Escape') $('btn-close-assimilate').click();
          return;
        }
        const k = e.key.toLowerCase();
        const typing = e.target.closest('input,textarea,select,[contenteditable=true]');
        if (((e.ctrlKey || e.metaKey) && k === 'k') || (!typing && k === '/')) {
          e.preventDefault();
          openSearch();
          return;
        }
        if (k === 'escape') {
          if (!$('view-menu').hidden) $('view-menu').hidden = true;
          else if (ui.sheet) setSheet(null);
          else if (ui.cut) {
            changeCut(false);
            refresh();
          } else if (shell.classList.contains('clear')) clearPanels(false);
          else if (ui.history.length) restoreView();
          return;
        }
        if (e.ctrlKey || e.metaKey || typing || (k === ' ' && e.target.closest('button,summary'))) return;
        const lookup = {
          '?': 'btn-help',
          g: 'open-atlas',
          p: 'save-image',
          0: 'btn-reset-cam',
          l: 'btn-toggle-callouts',
          i: 'isolate',
          c: 'cut',
          r: 'rotate',
          v: 'clear-view',
          f: 'focus',
          ' ': 'freeze',
          '+': 'zoom-in',
          '=': 'zoom-in',
          '-': 'zoom-out',
        };
        if (k in lookup && k !== '?' && shell.classList.contains('without-graphics')) return;
        if (k in lookup) {
          e.preventDefault();
          if (!e.repeat || '+=-'.includes(k)) $(lookup[k]).click();
        } else if (/^[1-5]$/.test(k)) {
          e.preventDefault();
          document.querySelector('[data-scale="' + k + '"]').click();
        } else if (k === 'backspace') {
          e.preventDefault();
          if (ui.history.length) restoreView();
        } else if (k.startsWith('arrow') && e.target === canvas) {
          e.preventDefault();
          ui.free = true;
          rotate(false);
          moving();
          camera.orbit(
            k === 'arrowleft' ? -0.095 : k === 'arrowright' ? 0.095 : 0,
            k === 'arrowup' ? 0.095 : k === 'arrowdown' ? -0.095 : 0,
          );
          refreshFrame();
        }
      });
    }
    function bind() {
      all('[data-icon]').forEach((el) => {
        if (!el.querySelector('.icon')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
      });
      setupSearch();
      bindLayers();
      bindView();
      bindGestures();
      bindKeys();
      setSheet(null);
      switchTab('index');
      readings('metrics');
      if (reduce.matches) pause(true);
    }
    return { bind, closeSearch, pause, moving };
  }
  function studioLabels(ctx) {
    const { $, state, scene, ui, ref, canvas, camera, canUseMesh, catalog, tap, selectedKey } = ctx;
    const heartShort = {
      FJ2417: ['Left anterior', '왼앞판막첨'],
      FJ2418: ['Lateral head', '가쪽유두근 머리'],
      FJ2419: ['Ant. papillary', '앞유두근'],
      FJ2420: ['Mitral · ant.', '승모판 앞판'],
      FJ2421: ['Tricuspid · ant.', '삼첨판 앞판'],
      FJ2422: ['Left ventricle', '좌심실'],
      FJ2423: ['Right ventricle', '우심실'],
      FJ2424: ['Right atrium', '우심방'],
      FJ2425: ['Left atrium', '좌심방'],
      FJ2426: ['Left posterior', '왼뒤판막첨'],
      FJ2427: ['Posterior cusp', '뒤판막첨'],
      FJ2428: ['Ventricular wall', '심실 벽'],
      FJ2429: ['Lat. papillary', '가쪽유두근'],
      FJ2430: ['Post. papillary', '뒤유두근'],
      FJ2431: ['Right posterior', '오른뒤판막첨'],
      FJ2432: ['Mitral · post.', '승모판 뒤판'],
      FJ2433: ['Tricuspid · post.', '삼첨판 뒤판'],
      FJ2434: ['Right anterior', '오른앞판막첨'],
      FJ2435: ['Anterior cusp', '앞판막첨'],
      FJ2436: ['Septal leaflet', '중격판'],
      FJ2437: ['Septal papillary', '중격유두근'],
      FJ2438: ['Left atrial wall', '좌심방 벽'],
      FJ2439: ['Right atrial wall', '우심방 벽'],
      FMA74912: ['LAD', '앞심실사이가지'],
      FMA3802: ['Right coronary', '우관상동맥'],
      FMA3855: ['Left main', '좌관상동맥'],
      FMA3895: ['Circumflex', '회선가지'],
      FMA3840: ['Post. descending', '뒤심실사이가지'],
      FMA3818: ['Right marginal', '우연가지'],
      FMA4706: ['Coronary sinus', '관상정맥동'],
      FMA4707: ['Great cardiac v.', '큰심장정맥'],
      FMA4713: ['Middle cardiac v.', '중간심장정맥'],
      FMA4712: ['Posterior LV v.', '좌심실뒤정맥'],
      FMA4708: ['Left marginal v.', '왼모서리정맥'],
      FMA4714: ['Small cardiac v.', '작은심장정맥'],
      FMA66403: ['Ant. IV vein', '앞심실사이정맥'],
      FMA3860: ['Diagonal', '대각가지'],
    };
    function cardiacLabel(item, fallback) {
      const titles = heartShort[item.key] || heartShort[item.part?.fma];
      return titles ? titles[language.ko ? 1 : 0] : fallback;
    }
    function neuralLabel(entry) {
      if (entry.key === 'FJ1755' || entry.key === 'FJ1803') {
        const left = entry.key === 'FJ1755';
        return language.ko
          ? left
            ? '좌 맥락얼기'
            : '우 맥락얼기'
          : left
            ? 'L choroid plexus'
            : 'R choroid plexus';
      }
      const name = language.primary(entry);
      if (language.ko)
        return name
          .replace(/^왼쪽 /, '좌 ')
          .replace(/^오른쪽 /, '우 ')
          .replace('대뇌반구 맥락얼기', '맥락얼기')
          .replace('대뇌반구 백질', '대뇌 백질')
          .replace('맥락얼기(맥락총)', '맥락얼기');
      return name
        .replace(/\b[Ll]eft /, 'L ')
        .replace(/\b[Rr]ight /, 'R ')
        .replace(/^(Anterior|Posterior) part of (.) superior temporal gyrus/, '$2 sup. temporal g.')
        .replace('Choroid plexus of cerebral hemisphere', 'Choroid plexus')
        .replace(/White matter of (.) cerebral hemisphere/, '$1 white matter')
        .replace(' of forebrain', '')
        .replace(' of thalamus', '')
        .replace('superior ', 'sup. ')
        .replace('inferior ', 'inf. ')
        .replace('parietal lobule', 'parietal lob.')
        .replace('Interventricular foramen', 'Foramen of Monro')
        .replace(' geniculate body', ' geniculate')
        .replace(' gyrus', ' g.');
    }
    let snapshot = null,
      lastKey = null,
      queued = null,
      cancelRead = null;
    function cancelVisibility() {
      if (queued !== null) clearTimeout(queued);
      queued = null;
      cancelRead?.();
      cancelRead = null;
    }
    function resetVisibility() {
      for (const element of elements.values()) element.hidden = true;
      clearPreview();
      cancelVisibility();
      snapshot = null;
      lastKey = null;
    }
    function visibility(w, h) {
      if (camera._fly || ui.rotate || ui.motion || ctx.pendingMesh() || (!state.showCallouts && !pointer))
        return null;
      const key = [
        w,
        h,
        camera.frameFraction,
        camera.frameOffset,
        ...camera.target,
        camera.azimuth,
        camera.elevation,
        camera.fovY,
        camera.radius,
        ui.cut,
        ui.flip,
        ui.depth,
        ui.axis,
        ui.only,
        catalog.concepts.has(ui.only) ? ui.part?.key : null,
        ui.focus,
        ui.where,
        ui.flow,
        ui.study,
        ui.inside,
        ui.splitSkin,
        ui.lungMode,
        ...ui.hiddenTissues,
        state.activeScale,
        state.subFocus,
        ...Object.values(scene.targetLayerOpacities),
      ].join('/');
      if (key !== lastKey || (!snapshot && queued === null && !cancelRead)) {
        cancelVisibility();
        lastKey = key;
        snapshot = null;
        const needed = () =>
          key === lastKey &&
          !camera._fly &&
          !ui.rotate &&
          !ui.motion &&
          !ctx.renderer.contextLost &&
          !ctx.pendingMesh() &&
          canUseMesh() &&
          (state.showCallouts || pointer);
        function ready(map) {
          cancelRead = null;
          if (!map || !needed()) return;
          snapshot = map;
          arrangeLabels();
          previewPointer();
        }
        queued = setTimeout(() => {
          queued = null;
          if (!needed()) return;
          cancelRead = ref.requestVisibility?.(camera, ready);
          if (!cancelRead && needed()) ready(ref.visibility(camera));
        }, 130);
      }
      return snapshot;
    }
    // A cached ID image maps hover positions without tracing a new ray or
    // blocking the GPU on every mousemove. Only a full-size map can answer clicks.
    const tip = $('cursor-label');
    let pointer = null;
    function clearPreview() {
      pointer = null;
      tip.hidden = true;
      delete canvas.dataset.over;
      if (ui.hover) {
        ui.hover = null;
        ctx.refreshFrame();
      }
    }
    function previewPointer() {
      if (!pointer || !snapshot || ui.motion || camera._fly || ui.rotate || !canUseMesh()) return;
      const box = canvas.getBoundingClientRect();
      const { x, y } = pointer;
      const part = snapshot.at(x / box.width, y / box.height);
      if (!part) {
        clearPreview();
        return;
      }
      if (ui.hover !== part) {
        const info = catalog.book.get(part.key);
        tip.firstElementChild.textContent = language.primary(info);
        tip.lastElementChild.textContent = language.secondary(info) || info.scope;
        tip.dataset.key = part.key;
        ui.hover = part;
        tip.hidden = false;
        canvas.dataset.over = 'true';
        ctx.refreshFrame();
      }
      const left = Math.max(8, Math.min(x + 16, box.width - tip.offsetWidth - 8));
      const top = y + tip.offsetHeight + 22 > box.height ? y - tip.offsetHeight - 14 : y + 22;
      tip.style.transform =
        'translate(' + Math.round(left) + 'px,' + Math.round(Math.max(0, top) + canvas.offsetTop) + 'px)';
    }
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || e.buttons !== 0 || !canUseMesh() || ui.motion || camera._fly || ui.rotate)
        return;
      const rect = canvas.getBoundingClientRect();
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (visibility(rect.width, rect.height)) previewPointer();
    });
    canvas.addEventListener('pointerleave', clearPreview);
    canvas.addEventListener('pointerdown', clearPreview);
    canvas.addEventListener('wheel', clearPreview, { passive: true });
    window.addEventListener('blur', clearPreview);
    window.addEventListener('keydown', clearPreview);
    window.addEventListener('resize', clearPreview);

    const layer = $('hwm-callout-layer');
    const elements = new Map();
    const anchors = new Map();
    const title = {
      FJ1788: 'Middle frontal gyrus',
      FJ1787: 'Middle frontal gyrus',
      FJ1789: 'Middle temporal gyrus',
      FJ1790: 'Middle temporal gyrus',
      FJ1791: 'Occipital lobe',
      FJ1792: 'Occipital lobe',
      FJ1797: 'Postcentral gyrus',
      FJ1798: 'Postcentral gyrus',
      FJ1801: 'Precentral gyrus',
      FJ1800: 'Precentral gyrus',
      FJ1836: 'Sup. parietal lobule',
      FJ1835: 'Sup. parietal lobule',
      FJ1814: 'Lateral ventricle',
      FJ1767: 'Lateral ventricle',
      FJ1782: 'Thalamus',
      FJ1827: 'Thalamus',
      FJ1739: 'Cingulate gyrus',
      FJ1740: 'Cingulate gyrus',
      FJ1806: 'White matter',
      'skin-subcutis': 'Subcutis',
      'skin-receptor': 'Lamellar corpuscle',
      'skin-sweat': 'Sweat gland',
      FJ3411: 'Aortic arch',
      FJ2428: 'Ventricular wall',
      FJ2420: 'Mitral leaflet',
      FJ2421: 'Tricuspid leaflet',
      FJ2438: 'Left atrium',
      FJ2439: 'Right atrium',
      FJ2723: 'Right coronary',
      FJ2631: 'LAD',
      FJ2074: 'Femoral artery',
      FJ2271: 'Brachial artery',
      FJ3564: 'Carotid artery',
      FJ2219: 'Brachial artery',
      FJ2086: 'Popliteal artery',
      FJ2117: 'Popliteal vein',
      FJ2103: 'Great saphenous',
      FJ2102: 'Femoral vein',
      FJ3441: 'Inferior vena cava',
      FJ2220: 'Cephalic vein',
      FJ2218: 'Basilic vein',
      FJ2242: 'Radial artery',
      FJ2258: 'Ulnar artery',
      FJ2248: 'Superficial arch',
      FJ2249: 'Venous arch',
      FJ2228: 'Dorsal network',
      FJ3479: 'Subclavian artery',
      FJ2227: 'Deep arch',
      FJ2229: 'Deep venous arch',
      FJ2338: 'Thumb artery',
      FJ2333: 'Index artery',
      FJ2336: 'Little finger artery',
      FJ2326: 'Middle finger vein',
      FJ2321: 'Little finger vein',
      FJ2324: 'Index vein',
      FJ2214: 'Ant. interosseous',
      FJ2234: 'Median forearm v.',
      FJ2080: 'Lat. sup. genicular',
      FJ2077: 'Med. inf. genicular',
      FJ2107: 'Genicular vein',
      FJ2125: 'Genicular vein',
      FJ2087: 'Posterior tibial',
      FJ2118: 'Posterior tibial v.',
      FJ2085: 'Plantar arch',
      FJ2092: 'Plantar digital',
      FJ2185: 'Dorsal digital v.',
      FJ2120: 'Plantar digital v.',
      FJ2244: 'Radial vein',
      FJ2260: 'Ulnar vein',
      FJ2073: 'Dorsalis pedis',
      FJ2059: 'Dorsal arch',
      FJ2060: 'Dorsal arch',
      FJ2082: 'Medial plantar',
      FJ2079: 'Lateral plantar',
      FJ2128: 'Plantar arch',
      FJ2065: 'Anterior tibial',
      FJ2183: 'Anterior tibial',
      FJ2121: 'Small saphenous',
      FJ1464: 'Pectoralis major',
      FJ1467M: 'Deltoid',
      FJ1478M: 'Biceps',
      FJ1394M: 'Gastrocnemius',
      FJ2450: 'Left main bronchus',
      FJ2539: 'Right main bronchus',
      FJ2566: 'Ascending colon',
      FJ2567: 'Descending colon',
      FJ2573: 'Duodenum',
      FJ3199: 'Ethmoid',
      FJ3269: 'Maxilla',
      FJ3375: 'Maxilla',
      FJ3272: 'Nasal bone',
      FJ3378: 'Nasal bone',
      FJ3274: 'Parietal bone',
      FJ3380: 'Parietal bone',
      FJ3281: 'Temporal bone',
      FJ3386: 'Temporal bone',
      FJ3287: 'Zygomatic bone',
      FJ3392: 'Zygomatic bone',
      FJ3309: 'Occipital bone',
      FJ3394: 'Sphenoid',
      FJ3395: 'Vomer',
      FJ3176: 'Atlas',
      FJ3168: 'L5 vertebra',
      FJ3289: 'Mandible',
      FJ3200: 'Frontal bone',
      FJ1282: 'Anterior chamber',
      FJ1285: 'Choroid',
      FJ1287: 'Ciliary crown',
      FJ1289: 'Cornea',
      FJ1297: 'Iris',
      FJ1305: 'Lens',
      FJ1316: 'Retina',
      FJ1317: 'Sclera',
      FJ1320: 'Lens zonule',
      FJ1331: 'Vitreous',
      FJ1313: 'Optic nerve',
      FJ1304: 'Lateral rectus',
      FJ1323: 'Superior rectus',
      FJ1295: 'Inferior rectus',
      FJ1308: 'Medial rectus',
      FJ1294: 'Inferior oblique',
      FJ1322: 'Superior oblique',
      FJ1306: 'Eyelid levator',
      FJ3259: 'Femur',
      FJ3262: 'Humerus',
      FJ3275: 'Patella',
      FJ1433: 'Rectus femoris',
      FJ3165: 'L4 vertebra',
      FJ2541: 'Trachea',
      FJ1932: 'Abdominal aorta',
      FJ3645: 'Superior vena cava',
      FJ1742: 'Corpus callosum',
      FJ1758: 'White matter',
      FJ2816: 'Caudate lobe',
      FJ2822: 'Segment VI',
      FJ2820: 'Segment IV',
      FJ2818: 'Segment II',
      FJ1654: 'Anterior cerebral',
      FJ1654M: 'Anterior cerebral',
      FJ1655: 'Anterior communicating',
      FJ1713: 'Posterior communicating',
      FJ1713M: 'Posterior communicating',
      FJ1723: 'Posterior cerebral',
      FJ1723M: 'Posterior cerebral',
      FJ1672: 'Basilar',
      FJ1844: 'Basilar',
      FJ1682: 'Internal carotid',
      FJ1682M: 'Internal carotid',
      FJ1725: 'Vertebral',
      FJ1725M: 'Vertebral',
      FJ1692: 'Middle cerebral',
      FJ1692M: 'Middle cerebral',
      FJ1853: 'Portal vein',
      FJ3082: 'Portal vein',
      FJ2414: 'Middle hepatic vein',
      FJ2416: 'R. hepatic vein',
      FJ2415: 'L. hepatic vein',
      FJ2404: 'Left portal vein',
      FJ2405: 'Right portal vein',
      FJ3081: 'Hepatic artery',
      FJ3078: 'Common hepatic',
      FJ2817: 'Gallbladder',
      FJ3080: 'Cystic duct',
      FJ3079: 'Common hepatic duct',
      FJ3096: 'Left hepatic duct',
      FJ3123: 'Right hepatic duct',
      FJ3146: 'Right ureter',
      FJ3144: 'Left ureter',
      FJ3149: 'Bladder',
      FJ3148: 'Urethra',
      FJ2038: 'R. renal artery',
      FJ2046: 'L. renal artery',
      FJ3477: 'L. renal vein',
      FJ3577: 'R. renal vein',
      FJ3145: 'Left kidney',
      FJ3147: 'Right kidney',
    };
    const shortMedical = {
      FJ2416: 'R. hepatic v.',
      FJ2415: 'L. hepatic v.',
      FJ2414: 'Middle HV',
      FJ2404: 'L. portal v.',
      FJ2405: 'R. portal v.',
      FJ3081: 'Hepatic a.',
      FJ3078: 'Common HA',
      FJ3079: 'Hepatic duct',
      FJ3096: 'L. hepatic duct',
      FJ3123: 'R. hepatic duct',
      FJ2038: 'R. renal a.',
      FJ2046: 'L. renal a.',
      FJ3577: 'R. renal v.',
      FJ3477: 'L. renal v.',
    };
    const airwayShort = {
      FJ2881: 'L. basal a.',
      FJ2900: 'Lingular a.',
      FJ2978: 'R. apical a.',
      FJ3063: 'R. sup. v.',
      FJ2926: 'L. post. v.',
      FJ2787: 'L. vocal lig.',
      FJ2805: 'R. vocal lig.',
      FJ2788: 'L. vocalis',
      FJ2806: 'R. vocalis',
      FJ2775: 'L. arytenoid',
      FJ2792: 'R. arytenoid',
      FJ2808: 'Thyroid cart.',
      FJ2769: 'Cricoid',
      FJ2772: 'Hyoid',
      FJ2450: 'L. bronchus',
      FJ2539: 'R. bronchus',
      FJ2786: 'L. membrane',
      FJ2789: 'Cricothyroid',
      FJ2924: 'L. pulm. a.',
      FJ3019: 'R. pulm. a.',
      FJ2966: 'Pulm. trunk',
      FJ2925: 'L. sup. PV',
      FJ3020: 'R. sup. PV',
      FJ3040: 'R. inf. PV',
      FJ2950: 'L. inf. PV',
    };
    const vascularShort = {
      FJ2271: 'Brachial',
      FJ2219: 'Brachial',
      FJ2220: 'Cephalic',
      FJ2218: 'Basilic',
      FJ3479: 'Subclavian',
      FJ3411: 'Arch',
      FJ3645: 'SVC',
      FJ3441: 'IVC',
      FJ2102: 'Femoral v.',
      FJ2103: 'Great saph.',
      FJ2248: 'Palm a.',
      FJ2249: 'Palm v.',
      FJ2227: 'Deep arch',
      FJ2228: 'Dorsal v.',
      FJ2229: 'Deep v.',
      FJ2338: 'Thumb a.',
      FJ2333: 'Index a.',
      FJ2336: 'Little a.',
      FJ2324: 'Index v.',
      FJ2321: 'Little v.',
      FJ2326: 'Middle v.',
      FJ2242: 'Radial a.',
      FJ2258: 'Ulnar a.',
      FJ2244: 'Radial v.',
      FJ2260: 'Ulnar v.',
      FJ2214: 'AIA',
      FJ2234: 'Median v.',
      FJ2086: 'Popliteal a.',
      FJ2117: 'Popliteal v.',
      FJ2080: 'SLGA',
      FJ2077: 'IMGA',
      FJ2107: 'Genicular',
      FJ2125: 'Genicular',
      FJ2087: 'PTA',
      FJ2118: 'PTV',
      FJ2073: 'DPA',
      FJ2085: 'Arch',
      FJ2128: 'Plantar v.',
      FJ2059: 'Dorsal v.',
      FJ2060: 'Dorsal v.',
      FJ2092: 'Digital a.',
      FJ2185: 'Digital v.',
      FJ2120: 'Digital v.',
      FJ2121: 'Small saph.',
      FJ2079: 'Lateral',
      FJ2082: 'Medial',
      FJ2065: 'ATA',
      FJ2183: 'ATV',
    };
    const vesselAbbrev = {
      FJ1654: 'ACA',
      FJ1655: 'AComA',
      FJ1672: 'Basilar',
      FJ1844: 'Basilar',
      FJ1682: 'ICA',
      FJ1692: 'MCA',
      FJ1713: 'PComA',
      FJ1723: 'PCA',
      FJ1725: 'VA',
    };
    const landmarks = (...pairs) => pairs.map(([id, side]) => ['FJ' + id, 'FJ' + id, side]);
    const cortex = landmarks(
      [1788, 1],
      [1790, 1],
      [1792, -1],
      [1801, 1],
      [1836, -1],
      [1830, -1],
      [1787, -1],
      [1789, -1],
      [1791, 1],
      [1800, -1],
      [1835, 1],
      [1781, 1],
    );
    const midline = landmarks(
      [1742, 1],
      [1730, 1],
      [1775, -1],
      [1822, -1],
      [1831, -1],
      [1769, -1],
      [1814, 1],
      [1767, 1],
      [1782, -1],
      [1827, -1],
      [1739, 1],
      [1740, 1],
      [1758, 1],
      [1806, 1],
      [1830, 1],
      [1781, 1],
    );
    const refs = {
      1: [
        ['dermal_shell', 'FJ2810', -1, [-0.237, 1.08, 0.015]],
        ['organ_heart', 'FJ2428', 1],
        ['FJ3564', 'FJ3564', -1],
        ['FJ2074', 'FJ2074', 1],
        ['FJ3200', 'FJ3200', 1],
        ['FJ3259', 'FJ3259', 1],
        ['FJ1433', 'FJ1433', -1],
        ['organ_liver', 'FJ2822', -1],
        ['brain_cortex', 'FJ1758', 1],
      ],
      2: [
        ['skeleton_spine', 'FJ3165', -1],
        ['FJ3275', 'FJ3275', 1],
        ['FJ3200', 'FJ3200', -1],
        ['FJ3262', 'FJ3262', 1],
        ['FJ1433', 'FJ1433', -1],
        ['FJ1464', 'FJ1464', -1],
        ['FJ1467M', 'FJ1467M', 1],
        ['FJ1478M', 'FJ1478M', 1],
        ['FJ1394M', 'FJ1394M', 1],
      ],
      3: [
        ['organ_heart', 'FJ2428', 1],
        ['organ_liver', 'FJ2822', -1],
        ['FJ2541', 'FJ2541', -1],
        ['FJ3145', 'FJ3145', 1],
        ['FJ3147', 'FJ3147', -1],
        ['FJ1932', 'FJ1932', 1],
      ],
      4: cortex,
      brainSection: midline,
      liver_segments: landmarks(
        [2816, -1],
        [2818, 1],
        [2819, 1],
        [2820, -1],
        [2821, -1],
        [2822, 1],
        [2409, 1],
        [2823, -1],
        [2824, -1],
        [1858, 1],
      ),
      hepatic_vessels: landmarks(
        [1853, -1],
        [3082, -1],
        [2416, -1],
        [2415, 1],
        [2404, 1],
        [2405, -1],
        [3081, 1],
        [3078, 1],
        [2414, 1],
      ),
      biliary_tree: landmarks([2817, -1], [3079, 1], [3096, 1], [3123, -1], [3080, 1]),
      renal_vessels: landmarks([2038, -1], [2046, 1], [3477, 1], [3577, -1]),
      urinary_tract: landmarks([3145, 1], [3147, -1], [3144, 1], [3146, -1], [3149, 1], [3148, -1]),
      arterial_tree: landmarks(
        [3564, -1],
        [3411, 1],
        [2074, 1],
        [2271, -1],
        [1932, -1],
        [3479, 1],
        [2219, 1],
        [2242, 1],
        [2258, -1],
        [2248, -1],
        [2065, -1],
        [2086, 1],
        [2073, 1],
        [2079, -1],
        [2082, 1],
        [2038, -1],
        [2046, 1],
        [1655, 1],
        [1725, -1],
      ),
      venous_tree: landmarks(
        [3645, -1],
        [2220, 1],
        [3441, -1],
        [2102, 1],
        [2103, -1],
        [3477, 1],
        [3577, -1],
        [2415, 1],
        [2218, -1],
        [2244, 1],
        [2260, -1],
        [2249, 1],
        [2228, -1],
        [2117, 1],
        [2183, -1],
        [2121, 1],
        [2059, 1],
        [2060, 1],
        [2128, -1],
      ),
      cerebral_arteries: landmarks(
        [1682, -1],
        ['1682M', 1],
        [1725, -1],
        ['1725M', 1],
        [1672, -1],
        [1844, -1],
        [1654, 1],
        ['1654M', 1],
        [1692, -1],
        ['1692M', 1],
        [1723, 1],
        ['1723M', 1],
        [1655, -1],
      ),
      cerebral_circle: landmarks(
        [1655, -1],
        [1713, 1],
        ['1713M', 1],
        [1723, -1],
        ['1723M', -1],
        [1672, -1],
        [1844, -1],
        [1682, 1],
        ['1682M', 1],
        [1692, -1],
        ['1692M', 1],
        [1654, 1],
        ['1654M', 1],
      ),
      skeleton_spine: [
        ['FJ3176', 'FJ3176', 1],
        ['FJ3165', 'FJ3165', -1],
        ['FJ3168', 'FJ3168', 1],
      ],
      skull_surface: landmarks(
        [3200, 1],
        [3289, -1],
        [3274, 1],
        [3380, -1],
        [3287, 1],
        [3392, -1],
        [3272, 1],
        [3378, -1],
        [3269, 1],
        [3375, -1],
        [3281, 1],
        [3386, -1],
        [3309, -1],
        [3394, 1],
        [3199, 1],
      ),
      skull_exploded: landmarks(
        [3200, 1],
        [3289, -1],
        [3380, -1],
        [3274, 1],
        [3287, 1],
        [3392, -1],
        [3394, -1],
        [3281, 1],
        [3386, -1],
        [3309, -1],
        [3269, 1],
        [3375, -1],
        [3199, 1],
      ),
      cranialBase: landmarks(
        [3309, -1],
        [3200, 1],
        [3394, 1],
        [3386, -1],
        [3281, 1],
        [3199, -1],
        [3274, 1],
        [3380, -1],
      ),
      dental_arches: landmarks(
        [1279, -1],
        [1267, 1],
        [1276, -1],
        [1254, 1],
        [1274, -1],
        [1258, 1],
        [1261, 1],
        [1268, -1],
      ),
      skeleton_cranium: [
        ['FJ3200', 'FJ3200', 1],
        ['FJ3289', 'FJ3289', -1],
      ],
      kidneys: [
        ['FJ3145', 'FJ3145', 1],
        ['FJ3147', 'FJ3147', -1],
      ],
      lungs: [
        ['lung-right-upper', -1],
        ['lung-left-upper', 1],
        ['lung-right-lower', -1],
        ['lung-left-lower', 1],
        ['lung-right-middle', -1],
        ['lung-trachea', 1],
        ['lung-bronchi', -1],
      ].map(([key, side]) => [key, key, side]),

      tract_digestive: [
        ['FJ2564', 'FJ2564', 1],
        ['FJ2566', 'FJ2566', -1],
        ['FJ2567', 'FJ2567', 1],
        ['FJ2573', 'FJ2573', -1],
        ['FJ1895', 'FJ1895', -1],
        ['FJ2822', 'FJ2822', -1],
      ],
      heart: [
        ['FJ3411', 'FJ3411', 1],
        ['FJ3645', 'FJ3645', -1],
        ['FJ2439', 'FJ2439', -1],
        ['FJ2631', 'FJ2631', 1],
        ['FJ2428', 'FJ2428', 1],
        ['FJ2723', 'FJ2723', -1],
      ],
      inside: [
        ['FJ2420', 'FJ2420', 1],
        ['FJ2421', 'FJ2421', -1],
        ['FJ2438', 'FJ2438', 1],
        ['FJ2428', 'FJ2428', -1],
      ],
      liver: [
        ['FJ2816', 'FJ2816', 1],
        ['FJ2822', 'FJ2822', -1],
        ['FJ2820', 'FJ2820', -1],
        ['FJ2818', 'FJ2818', 1],
      ],
    };
    // Prioritize the region at the focal point. Other limbs may be visible
    // in the margin of a wide display, but do not label them as local branches.
    const vascularLandmarks = {
      chest: [
        [3411, 3479, 3564, 2924, 3019, 2966, 2723, 2631],
        [3645, 3441, 2925, 3020, 3040, 2950],
      ],
      abdomen: [
        [1932, 2038, 2046, 3078, 3081],
        [3441, 3477, 3577, 1853, 3082, 2415, 2416],
      ],
      forearm: [
        [2242, 2258, 2214, 2219],
        [2220, 2218, 2244, 2260, 2234],
      ],
      hand: [
        [2248, 2338, 2336, 2333, 2227],
        [2228, 2324, 2249, 2321, 2229, 2326],
      ],
      knee: [
        [2086, 2080, 2077, 2087, 2065],
        [2117, 2103, 2107, 2125, 2118, 2121],
      ],
      foot: [
        [2073, 2085, 2092, 2079, 2082],
        [2059, 2128, 2185, 2120, 2060],
      ],
    };
    function anchorFor(p, goal) {
      const cacheKey = (goal ? goal.join('/') : 'center') + ':' + p.id;
      if (anchors.has(cacheKey)) return anchors.get(cacheKey);
      const pos = (p.geometry || ref.groups.get(p.group).geometry).positions;
      let d = Infinity,
        index = p.vertex * 3;
      const [x, y, z] = goal || p.bounds.center;
      for (let t = index; t < (p.vertex + p.n) * 3; t += 3) {
        const sq = (pos[t] - x) ** 2 + (pos[t + 1] - y) ** 2 + (pos[t + 2] - z) ** 2;
        if (sq < d) {
          d = sq;
          index = t;
        }
      }
      const v = pos.slice(index, index + 3);
      anchors.set(cacheKey, v);
      return v;
    }
    // Aim at the lateral band of cortex and the opposite shoulder of the
    // capsule in specimen space. The final tip must still hit a visible ID.
    function renalMargin(part, plane) {
      const { center, size } = part.bounds;
      const sign = part.side === 'l' ? 1 : -1;
      const cortex = part.role === 'cortex';
      const x = center[0] + sign * size[0] * (cortex ? 0.39 : -0.35);
      const y = center[1] + (cortex ? 0 : size[1] * 0.15);
      const z = center[2];
      const [a, b, c, d] = plane;
      const distance = a * x + b * y + c * z + d;
      return [x - a * distance, y - b * distance, z - c * distance];
    }
    // Choose separate target regions for the shells around the vitreous
    // body. All leader tips are still snapped to visible source IDs.
    const eyeGoals = {
      globe: { FJ1297: [25.8, 1597.9, 72.5], FJ1317: [37, 1602, 70.2], FJ1305: [30.4, 1595.5, 71.5] },
      section: {
        FJ1289: [29.6, 1599.7, 75],
        FJ1282: [29.6, 1597.3, 73.45],
        FJ1305: [29.6, 1595, 69.6],
        FJ1297: [29.6, 1592.1, 71.8],
        FJ1317: [29.6, 1603.6, 51.8],
        FJ1285: [29.6, 1599.9, 51.3],
        FJ1316: [29.6, 1594.1, 52],
        FJ1331: [29.6, 1590.8, 57.8],
      },
      layers: {
        FJ1289: [30.5, 1600.4, 75.2],
        FJ1297: [29.1, 1592, 72.6],
        FJ1305: [30.6, 1599.6, 71.1],
        FJ1287: [30.7, 1603.4, 69.3],
        FJ1320: [29.5, 1589.4, 69.3],
      },
      retina: { FJ1316: [23, 1599.5, 54], FJ1285: [39.2, 1591.2, 60.5], FJ1317: [36, 1606.5, 60.5] },
      muscles: {
        FJ1304: [43.5, 1597, 53],
        FJ1295: [30, 1584, 52],
        FJ1323: [29, 1608.2, 56],
        FJ1294: [27, 1585, 65],
        FJ1322: [14, 1611.9, 64],
        FJ1306: [20, 1610, 43],
        FJ1313: [9.4, 1606, 26],
      },
    };
    function options(w, h) {
      if (!canUseMesh()) {
        return scene
          .getProjectedCallouts(camera, w, h)
          .filter((row) => {
            const key = row.component_id;
            if (state.activeScale !== 5) return true;
            return ctx.cell.visible(key) && (ui.structure || key.startsWith('pathway_') || key === selectedKey());
          })
          .map((row) => {
            const n = scene.nodeById.get(row.component_id);
            return {
              key: row.component_id,
              x: row.screenX,
              y: row.screenY,
              label: shortName(n),
              active: row.selected,
            };
          });
      }
      let preset = ui.only?.startsWith('organ_')
        ? ui.only.slice(6)
        : refs[ui.only]
          ? ui.only
          : state.subFocus || state.activeScale;
      if (ui.cut && preset === 'heart') preset = 'inside';
      if (preset === 4 && ui.cut) preset = 'brainSection';
      let list = ui.only && !GROUPS[ui.only] ? [] : [...(refs[preset] || [])];
      const airway = airwayStudy(ui.only);
      const lung = lungStudy(ctx.lung.mode());
      if (lung?.key === 'carina') {
        list = [
          ['lung-trachea', 'lung-trachea', 1, [0.001, 1.392, -0.004]],
          ['lung-bronchi', 'lung-bronchi', -1, [-0.016, 1.365, -0.009]],
        ];
      } else if (lung?.blood) {
        // Start on different sides of the lung root. A centroid of the
        // bilateral tree often lies in the gap between thin terminal twigs.
        const goals = {
          'lung-artery': [0.028, 1.362, 0.035],
          'lung-vein': [-0.028, 1.328, 0.009],
          'lung-bronchi': [-0.057, 1.355, -0.006],
          'lung-trachea': [0, 1.431, 0.009],
        };
        const branches = [
          ['lung-artery', 'lung-artery', 1],
          ['lung-vein', 'lung-vein', -1],
        ];
        list = branches
          .concat(list)
          .filter((row) => lungOpacity(lung, ref.byKey.get(row[0])) >= 0.13)
          .map((row) => row.concat([ui.cut || ui.free ? null : goals[row[0]]]));
      }
      const cranial = skullStudy(ui.only);
      const column = spineStudy(ui.only);
      const region = muscleStudy(ui.only);
      if (region) list = region.labels.map((key, i) => [key, key, i % 2 ? -1 : 1]);
      if (column) list = column.labels.map((key, i) => [key, key, i % 2 ? -1 : 1]);
      const heart = cardiacStudy(ui.only);
      const kidney = renalStudy(ui.only);
      if (kidney) list = [];
      if (heart) list = heart.labels.map((key) => [key, key, 0]);
      const neural = brainStudy(ui.only);
      if (neural) list = neural.labels.map((key) => [key, key, 0]);
      const gut = gutStudy(ui.only);
      if (gut)
        list = gut.labels.map((key, i) => {
          const x = ref.byKey.get(key).bounds.center[0];
          return [key, key, Math.abs(x) < 0.006 ? (i % 2 ? 1 : -1) : Math.sign(x)];
        });
      if (ctx.skull.mode() === 'base') list = refs.cranialBase.slice();
      if (cranial?.dental && !cranial.offset)
        list = ref.groups
          .get('skull')
          .parts.filter(cranial.include)
          .map((p) => [p.key, p.key, 0]);
      const treeMode = ctx.vessels.mode();
      if (treeMode) {
        const pair = vascularLandmarks[ctx.vessels.region()];
        if (pair) {
          const [a, v] = pair;
          const ids =
            treeMode === 'arteries'
              ? a
              : treeMode === 'veins'
                ? v
                : a
                    .flatMap((id, i) => [id, v[i]])
                    .concat(v.slice(a.length))
                    .filter(Boolean);
          list = ids.map((id, i) => ['FJ' + id, 'FJ' + id, i % 2 ? 1 : -1]);
          if (treeMode === 'both' && pair === vascularLandmarks.chest) list.unshift(['organ_heart', 'FJ2428', 1]);
        } else if (treeMode === 'both' && camera.radius < 1.7) {
          list = [['organ_heart', 'FJ2428', 1], ...refs.arterial_tree, ...refs.venous_tree];
        }
      }
      if (eyeStudy(ui.only)) {
        const goals = eyeGoals[ctx.eye.mode()];
        list = eyeLandmarks(ui.only, ui.cut).map((key, i) => {
          const side =
            ctx.eye.mode() === 'section'
              ? ['FJ1289', 'FJ1305', 'FJ1297', 'FJ1282'].includes(key)
                ? -1
                : 1
              : i % 2
                ? 1
                : -1;
          return [key, key, side, goals[key]?.map((c) => c * 0.001)];
        });
      }
      if (airway)
        list = airway.landmarks.map((key, i) => {
          const x = ref.byKey.get(key).bounds.center[0];
          const side =
            ui.only === 'vocal_folds'
              ? Math.sign(x + 0.00068)
              : Math.abs(x) < 0.002
                ? i % 2
                  ? 1
                  : -1
                : Math.sign(x);
          return [key, key, side];
        });
      if (ui.flow) list = [];
      if (ui.study)
        list = [
          ['skin-epidermis', -1, [-0.00166, 0.00118, 0.0004]],
          ['skin-follicle', -1, [-0.00092, 0, 0.000515]],
          ['skin-sweat', 1, [0.00098, 0, 0.00057]],
          ['skin-dermis', 1, [0.00123, 0.0007, 0.00043]],
          ['skin-subcutis', -1, [-0.00106, -0.0011, 0.00048]],
          ['skin-receptor', 1, [0.00188, -0.0008, 0.00054]],
        ].map(([key, side, xyz]) => [key, key, side, xyz]);
      if (ui.study && ui.splitSkin && !ui.only)
        list = [
          ['skin-epidermis', -1, [-0.00106, 0.00118, 0.0004]],
          ['skin-dermis', 1, [0.00114, 0.00054, 0.0004]],
          ['skin-subcutis', -1, [-0.00112, -0.00113, 0.0005]],
        ].map(([key, side, xyz]) => [key, key, side, xyz]);
      if (ui.study && ui.inside && !ui.only)
        list = [
          ['skin-follicle', -1, [-0.0009, 0.00014, 0.00053]],
          ['skin-sebaceous', -1, [-0.00079, 0.00077, 0.00054]],
          ['skin-sweat', 1, [0.00098, -0.0001, 0.00057]],
          ['skin-arteriole', 1, [0.00165, -0.00027, 0.00043]],
          ['skin-ending', -1, [-0.00116, -0.00072, 0.00048]],
          ['skin-receptor', 1, [0.00188, -0.0008, 0.00054]],
        ].map(([key, side, xyz]) => [key, key, side, xyz]);
      const detail = ui.study && skinDetail(ui.focus);
      if (detail) list = detail.labels.slice();
      const choice = selectedKey();
      if (ui.part && !list.some(([key]) => key === choice)) list.unshift([choice, choice, 1]);
      const vp = camera.getViewProjMatrix(w / h);
      const seen = visibility(canvas.getBoundingClientRect().width, canvas.getBoundingClientRect().height);
      // Do not expose a projected center on the far side of a section. Wait
      // for this camera’s visible-ID pass before offering any atlas targets.
      if (!seen) return [];
      if (kidney) {
        const shown = ref.renal.parts
          .filter((p) => kidney.include(p) && seen.area(p.id) > 0)
          .sort((a, b) => seen.area(b.id) - seen.area(a.id));
        // Reserve one label per visible tissue before additional pyramids.
        const prominent = new Set(),
          more = [];
        for (const p of shown) {
          if (p === ui.part) continue;
          const group = p.side + p.role;
          const row = [p.key, p.key, kidney.side ? 0 : p.side === 'l' ? 1 : -1];
          if (prominent.has(group)) more.push(row);
          else {
            prominent.add(group);
            list.push(row);
          }
        }
        list.push(...more.slice(0, 10));
      }
      if (region || neural) {
        // A slice can miss every surface landmark. Fall back to the largest
        // visible areas after keeping the selection and named landmarks first.
        const named = new Set(list.map((row) => row[0]));
        const extra = (neural || region).ids
          .filter((k) => !named.has(k) && k !== 'FJ1735' && k !== 'FJ1736')
          .map((k) => ref.byKey.get(k))
          .filter((p) => seen.area(p.id) > 0)
          .sort((a, b) => seen.area(b.id) - seen.area(a.id));
        for (const p of extra.slice(0, 10)) list.push([p.key, p.key, 0]);
      }
      const concept = catalog.study(ui.only);
      if (concept && !ui.part) {
        list = concept.parts
          .filter((p) => seen.area(p.id) > 0)
          .sort((a, b) => seen.area(b.id) - seen.area(a.id))
          .slice(0, 16)
          .map((p) => [p.key, p.key, 0]);
      }
      const items = [];
      const renalPlane = kidney && !kidney.offset && ui.cut && ctx.plane();
      for (const [key, id, side, goal] of list) {
        const part = ref.byKey.get(id);
        if (!part || !catalog.book.has(key) || (ui.study && ui.hiddenTissues.has(key))) continue;
        if (ui.only && !concept && !GROUPS[ui.only]?.includes(part.group) && ui.only !== part.key) continue;
        const alpha = scene.targetLayerOpacities[refGroups[part.group][0]];
        if (
          !ui.study &&
          !ui.only &&
          !state.subFocus &&
          alpha < 0.05 &&
          !(HEART_GROUPS.includes(part.group) && scene.targetLayerOpacities.vasculature > 0.05)
        )
          continue;
        const border = renalPlane && (part.role === 'cortex' || part.role === 'capsule');
        const anchor = border
          ? renalMargin(part, renalPlane)
          : region && ui.cut
            ? part.bounds.center.slice()
            : goal && (detail || (eyeStudy(ui.only) && ui.cut))
              ? goal
              : anchorFor(part, goal);
        if (region && ui.cut) {
          const plane = ctx.plane();
          anchor[ui.axis] = -plane[3] / plane[ui.axis];
        }
        const shift =
          cranial?.offset?.(part) || column?.offset?.(part) || neural?.offset?.(part) || kidney?.offset?.(part);
        const [x, y, z] = shift
          ? anchor.map((v, i) => v + shift[i])
          : part.frontShift && ui.only === 'eye_optics'
            ? anchor.map((v, i) => v + part.frontShift[i])
            : (part.lungStudy && ctx.lung.separated()) ||
                (part.skinStudy && ui.splitSkin && !ui.only) ||
                (part.segmentNumber && ui.only === 'liver_segments')
              ? anchor.map((v, i) => v + part.offset[i])
              : anchor;
        const dot = (i) => vp[i] * x + vp[i + 4] * y + vp[i + 8] * z + vp[i + 12];
        const W = dot(3);
        if (W <= camera.near) continue;
        let px = ((dot(0) / W) * 0.5 + 0.5) * w,
          py = (0.5 - (dot(1) / W) * 0.5) * h;
        if (part.group !== 'skin') {
          const center =
            (lung?.blood && !goal) ||
            region ||
            (kidney && !border) ||
            neural ||
            column ||
            cranial?.dental ||
            (cranial && part.key === 'FJ3289');
          const at = seen.nearest(part.id, px / w, py / h, !!center, !!kidney || (lung?.blood && !part.isLobe));
          // A small vessel can be narrower than a screen pixel in the
          // full-body locator. Keep the projected reference marker in view.
          if (at) {
            px = at[0] * w;
            py = at[1] * h;
          } else if (!ui.where || id !== choice) continue;
          if (HEART_GROUPS.includes(part.group)) {
            const delta = (ui.beat || 0) - seen.beat;
            const dd = [(0.026 - x) * 0.047 * delta, (1.303 - y) * 0.021 * delta, (0.044 - z) * 0.046 * delta];
            const move = (i) => dd[0] * vp[i] + dd[1] * vp[i + 4] + dd[2] * vp[i + 8];
            px += w * 0.5 * ((dot(0) + move(0)) / (W + move(3)) - dot(0) / W);
            py -= h * 0.5 * ((dot(1) + move(1)) / (W + move(3)) - dot(1) / W);
          }
        }
        if (px < 10 || px > w - 10 || py < 10 || py > h - 10) continue;
        items.push({
          key,
          x: px,
          y: py,
          side,
          label: ui.only === 'liver_segments' ? part.name + part.key : title[key] || catalog.book.get(key).caption,
          active: key === choice,
          area: seen.area(part.id),
        });
      }
      // Bilateral landmarks can share a short name. Prefer the larger visible
      // surface, with an explicit selection taking precedence over area.
      const unique = new Map();
      for (const item of items) {
        const key = neural?.key === 'brain-plexus' ? item.key : item.label;
        const other = unique.get(key);
        if (!other || item.active || (!other.active && item.area > other.area)) unique.set(key, item);
      }
      return [...unique.values()];
    }
    function label(item) {
      if (!elements.has(item.key)) {
        const el = document.createElement('button');
        el.className = 'callout';
        el.dataset.key = item.key;
        el.setAttribute('aria-label', 'Inspect ' + item.label);
        el.title = item.label;
        el.innerHTML = '<span></span><i></i>';
        el.firstElementChild.textContent = item.label;
        el.onclick = () => {
          tap(item.key);
        };
        layer.append(el);
        elements.set(item.key, el);
      }
      return elements.get(item.key);
    }
    // Keep the complete anatomical names in the tooltips and inspector.
    // Vessels which share a stem still need a distinct side or branch.
    const digestiveNames = {
      FJ1252: 'Upper gingiva',
      FJ1253: 'Lower gingiva',
      FJ2629: 'Pancreas',
      FJ2630: 'Pancreatic ducts',
      FJ2765: 'L. sublingual gl.',
      FJ2766: 'L. submand. gl.',
      FJ2767: 'R. sublingual gl.',
      FJ2768: 'R. submand. gl.',
      FJ2819: 'Liver III',
      FJ2822: 'Liver VI',
      FJ3079: 'Common hepatic d.',
      FJ3396: 'Bowel mesentery',
      FJ3398: 'Transv. mesocolon',
      FJ3401: 'Ant. inf. PDA',
      FJ3409: 'Ant. sup. PDA',
      FJ3557: 'Post. sup. PDA',
      FJ3419: 'Caudal panc. a.',
      FJ3433: 'Great panc. a.',
      FJ3545: 'PD vein',
      FJ3646: 'PD vein',
      FJ3442: 'IMA',
      FJ3443: 'IMV',
      FJ3644: 'SMA trunk',
      FJ3647: 'SMV',
      FJ3501: 'L. gastroepipl. a.',
      FJ3502: 'L. gastroepipl. v.',
      FJ3596: 'R. gastroepipl. a.',
      FJ3597: 'R. gastroepipl. v.',
    };
    function digestiveLabel(item, full, width) {
      if (language.ko) return full;
      const name = item.label;
      if (name.length * 6.8 + 14 < width) return name;
      return (
        digestiveNames[item.key] ||
        name
          .replace('Proximal part of ', 'Prox. ')
          .replace('Middle part of ', 'Mid-')
          .replace('Distal part of ', 'Distal ')
          .replace('Right ', 'R. ')
          .replace('Left ', 'L. ')
          .replace('Superior ', 'Sup. ')
          .replace(' artery', ' a.')
          .replace(' vein', ' v.')
      );
    }
    // The mesh IDs stay stable through each close-up. Use the local name
    // when a label points specifically at a coil, a root or a capillary.
    function skinLabel(item, term, width) {
      const view = ui.focus;
      const key = item.key;
      if (key === 'skin-shaft' && (view === 'skin-root' || view === 'skin-bulb'))
        return language.ko ? '모근' : 'Hair root';
      if (key === 'skin-arteriole' && ['skin-barrier', 'skin-capillaries', 'skin-bulb'].includes(view))
        return language.ko ? '모세혈관' : 'Capillary';
      if (key === 'skin-sweat') {
        if (view === 'skin-duct') return language.ko ? '땀샘 도관' : 'Sweat duct';
        if (view === 'skin-coil' || view === 'skin-coil-section')
          return language.ko ? '분비부' : width < 90 ? 'Coil' : 'Secretory coil';
      }
      if (width >= 117) return term;
      const names = language.ko
        ? { 'skin-arteriole': '세동맥', 'skin-venule': '세정맥' }
        : {
            'skin-arteriole': 'Arteriole',
            'skin-venule': 'Venule',
            'skin-receptor': 'Receptor',
            'skin-sebaceous': 'Oil gland',
            'skin-ending': 'Nerve',
          };
      return names[key] || term;
    }
    function lungLabel(key, name, width) {
      if (key === 'lung-artery') return language.ko ? '폐동맥' : width < 78 ? 'Pulm. a.' : 'Pulmonary a.';
      if (key === 'lung-vein') return language.ko ? '폐정맥' : width < 78 ? 'Pulm. v.' : 'Pulmonary v.';
      if (key === 'lung-bronchi') return language.ko ? '기관지' : 'Bronchi';
      return name;
    }
    function regionalName(entry, width) {
      const full = language.primary(entry);
      if (language.ko && /[가-힣]/.test(full)) return full.replace(/^(왼쪽|오른쪽|좌측|우측) /, '');
      const simple = full
        .replace(/\b(right|left) /gi, '')
        .replace(/^(Set of )/i, '')
        .replace(/ muscles?\b/g, '')
        .replace(/ of (the )?(hand|foot)$/, '')
        .replace(/^./, (x) => x.toUpperCase());
      if (simple.length < width * 0.18) return simple;
      if (width < 95) {
        const handNames = {
          FJ1466: 'Abd. dig. min.',
          FJ1470: 'Flex. dig. min.',
          FJ1475: 'FDS',
          FJ1482: 'Opp. dig. min.',
          FJ1491: 'Ext. dig. min.',
          FJ1492: 'Ext. digitorum',
          FJ1497: 'FDP',
          FJ1498: 'FPL',
          FJ1499: 'FDS',
          FJ1502: 'Palmaris long.',
        };
        const hint = handNames[entry.key.replace(/M$/, '')];
        if (hint) return hint;
      }
      return simple
        .replace('Medial head of ', 'Med. ')
        .replace('Lateral head of ', 'Lat. ')
        .replace('Long head of ', 'Long ')
        .replace('Short head of ', 'Short ')
        .replace(' part of ', ' ')
        .replace(' artery', ' a.')
        .replace(' vein', ' v.')
        .replace('Superior ', 'Sup. ')
        .replace('Inferior ', 'Inf. ')
        .replace('Anterior ', 'Ant. ')
        .replace('Posterior ', 'Post. ');
    }
    function renalLabel(p, paired) {
      const en = {
        capsule: 'Capsule',
        cortex: 'Cortex',
        column: 'Column',
        hilum: 'Hilum',
        pyramid: 'Pyramid',
        papilla: 'Papilla',
      };
      const ko = {
        capsule: '피막',
        cortex: '겉질',
        column: '신장기둥',
        hilum: '신장문',
        pyramid: '피라미드',
        papilla: '유두',
      };
      const side = language.ko ? (p.side === 'l' ? '좌' : '우') : p.side.toUpperCase() + '.';
      const label = (language.ko ? ko : en)[p.role];
      return (paired ? side + ' ' : '') + label + (p.letter ? ' ' + p.letter.toUpperCase() : '');
    }
    function arrangeLabels() {
      layer.hidden =
        !state.showCallouts ||
        ctx.renderer.contextLost ||
        ctx.pendingMesh() ||
        (!ctx.renderer.webgl2 && !canUseMesh());
      if (layer.hidden) return;
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const tight = w < 510 || ctx.frameArea.clientHeight < 430;
      // In portrait, reserve the space above and below this wide teaching
      // model for labels instead of covering its two cut faces.
      const lung = lungStudy(ctx.lung.mode());
      const lobeLabels = !!lung && lung.key !== 'inside' && ui.focus === 'organ_lungs';
      const portraitDiagram =
        lobeLabels && ctx.lung.separated() && !ui.free && ctx.frameArea.clientHeight > w * 1.08;
      const abdominalLabels =
        ctx.abdomen.organ() &&
        ui.only !== 'liver_segments' &&
        ui.only !== 'urinary_tract' &&
        (!ui.focus || ui.focus === ui.only || ui.focus === 'organ_liver');
      const airwayLabels =
        airwayStudy(ui.only) && ui.only !== 'vocal_folds' && (!ui.focus || ui.focus === ui.only);
      const eyeView = !!eyeStudy(ui.only) && !ui.free && (!ui.focus || ui.focus === ui.only);
      const cranial = skullStudy(ui.only);
      const column = spineStudy(ui.only);
      const region = muscleStudy(ui.only);
      const toothLabels = cranial?.dental;
      const arch = toothLabels && !cranial.offset;
      const optical = eyeView && ui.only === 'eye_optics' && !ui.cut;
      const closeUp = !!skinDetail(ui.focus);
      const cardiac = cardiacStudy(ui.only);
      const neural = brainStudy(ui.only);
      const kidney = renalStudy(ui.only);
      const groupLabels =
        !!kidney ||
        !!region ||
        !!neural ||
        !!cardiac ||
        closeUp ||
        catalog.concepts.has(ui.only) ||
        !!gutStudy(ui.only) ||
        !!eyeStudy(ui.only);
      const vertical =
        !ui.free &&
        (optical ||
          ((region || closeUp) && ui.cut && ctx.frameArea.clientHeight >= 0.81 * w) ||
          (groupLabels &&
            ctx.frameArea.clientHeight > w * (cardiac || neural || kidney ? 0.8 : eyeView ? 0.88 : 1.07)) ||
          (airwayLabels && ctx.frameArea.clientHeight > w * 1.17) ||
          (abdominalLabels && ctx.frameArea.clientHeight > w * 0.94) ||
          (((ui.study && !ui.only && !ui.cut && !ui.focus) || lobeLabels) &&
            ctx.frameArea.clientHeight > w * 1.08));
      const middle = ctx.frameArea.offsetTop + ctx.frameArea.clientHeight * 0.5;
      const menu = lung
        ? $('lung-mode')
        : kidney
          ? $('renal-mode')
          : neural
            ? $('brain-mode')
            : ctx.cardiac.mode()
              ? $('heart-mode')
              : ui.study && !ui.only
                ? $('skin-mode')
                : (region || ctx.muscles.whole()) && $('muscle-mode');
      const top = Math.max(
        55,
        ctx.frameArea.offsetTop + (lobeLabels ? 26 : 18),
        menu ? menu.offsetTop + menu.offsetHeight + 20 : 0,
      );
      const bottom = ctx.frameArea.offsetTop + ctx.frameArea.clientHeight - 25;
      const lowArch = arch && ctx.frameArea.clientHeight < 225;
      const spacing = arch ? clampPos((bottom - top) / 6, lowArch ? 25 : 30, 39) : 39;
      const cap =
        bottom - top < 5
          ? 0
          : optical
            ? 5
            : Math.min(
                arch
                  ? 7
                  : portraitDiagram
                    ? 4
                    : ui.only === 'urinary_tract' && bottom - top > 284
                      ? 3
                      : tight || vertical
                        ? 2
                        : 4,
                Math.floor((bottom - top) / (arch ? spacing : 38) + 1e-6) + 1,
              );
      const valid = new Set();
      const rows = options(w, h).sort((a, b) => Number(b.active) - Number(a.active));
      if (ui.only === 'liver_segments') {
        const spots = [];
        for (const item of rows) {
          const { x, y, key } = item;
          if (x < 22 || x > w - 22 || y < top - 10 || y > bottom + 12) continue;
          if (spots.some((s) => Math.abs(s.x - x) < 54 && Math.abs(s.y - y) < 31)) continue;
          spots.push({ x, y });
          const el = label(item);
          const p = ref.byKey.get(key);
          const title = language.primary(catalog.book.get(key)) + ' · ' + key;
          el.setAttribute('aria-label', title);
          el.title = title;
          el.firstElementChild.textContent = p.segmentNumber;
          el.firstElementChild.dataset.id = key;
          el.hidden = false;
          el.classList.toggle('active', item.active);
          el.classList.remove('to-right', 'above-below');
          el.style.left = x + 'px';
          el.style.top = y + 'px';
          el.style.width = '';
          el.dataset.x = x.toFixed(2);
          el.dataset.y = y.toFixed(2);
          valid.add(key);
        }
        for (const [key, el] of elements) if (!valid.has(key)) el.hidden = true;
        return;
      }
      const vascular = !!ctx.vessels.mode();
      // Leave the vertical zoom rail reachable on small landscape screens.
      // Wide transverse sections and paired details need the far
      // margin. Keep the lines shorter on a single upright kidney.
      const narrowRenal = kidney?.side && !kidney.offset && kidney.frame[4] < 1;
      const sideInset =
        (lung || neural || kidney) && matchMedia('(max-height:560px) and (orientation:landscape)').matches
          ? 58
          : 8;
      const sides = [[], []];
      for (const item of rows) {
        const dir = column?.pair
          ? item.side || 1
          : toothLabels
            ? Math.sign(item.x - w * 0.5) || 1
            : optical
              ? ['FJ1289', 'FJ1297'].includes(item.key)
                ? -1
                : 1
              : Math.abs(item.x - w * 0.5) >
                  w * (vascular || ui.only === 'cerebral_circle' || ui.only === 'vocal_folds' ? 0.021 : 0.1)
                ? Math.sign(item.x - w * 0.5)
                : item.side || Math.sign(item.x - w * 0.5) || 1;
        const preferred = dir === 1 ? 1 : 0;
        const half = sides[preferred];
        const other = sides[1 - preferred];
        const full = half.length >= cap;
        if (valid.has(item.key) || (full && (!cardiac || tight || vertical || other.length >= cap))) continue;
        if (
          (cardiac || neural || kidney || vascular || region || (cranial && !arch)) &&
          sides.some((side) =>
            side.some(
              (s) => Math.hypot(s.x - item.x, s.y - item.y) < (cardiac || neural || kidney ? 14 : tight ? 19 : 27),
            ),
          )
        )
          continue;
        if (
          !vertical &&
          (dir === 1 ? w - item.x : item.x) < (column?.pair ? 46 : toothLabels ? 54 : Math.min(96, w * 0.225))
        )
          continue;
        if (item.y < top - 33 || item.y > bottom + 12) continue;
        if (full) {
          // Keep the shortest leader lines. A valve or coronary branch near
          // the midline can use either column, regardless of its label order.
          const distance = (row) => Math.abs(row.x - w * 0.5);
          const nearest = half.reduce((a, b) => (distance(a) < distance(b) ? a : b), item);
          if (distance(nearest) > w * 0.05) continue;
          other.push(nearest);
          if (nearest !== item) half[half.indexOf(nearest)] = item;
        } else half.push(item);
        valid.add(item.key);
      }
      for (const [key, el] of elements) {
        if (!valid.has(key)) el.hidden = true;
      }
      sides.forEach((half, i) => {
        const sign = i ? 1 : -1;
        half.sort((a, b) => a.y - b.y);
        // Align each column with the actual visible arc. At phone width
        // distribute the extra space evenly beyond the first and last crown.
        const first = half[0]?.y || middle,
          last = half.at(-1)?.y || middle;
        const extent = Math.min(bottom - top, Math.max((half.length - 1) * spacing, last - first));
        const start = clampPos((first + last - extent) * 0.5, top, bottom - extent);
        let prev = top - spacing;
        half.forEach((item, j) => {
          // The five lobe silhouettes leave two clear spaces in the middle
          // column for the airways, even on narrow portrait screens.
          const centerColumn = portraitDiagram && ['lung-trachea', 'lung-bronchi'].includes(item.key);
          const above = optical
            ? !['FJ1297', 'FJ1320'].includes(item.key)
            : half.length === 1
              ? item.y < middle
              : j === 0;
          const reach =
            neural || cardiac || kidney
              ? 0.508
              : eyeStudy(ui.only)
                ? 0.494
                : lobeLabels
                  ? 0.51
                  : airwayLabels
                    ? 0.528
                    : abdominalLabels
                      ? 0.415
                      : 0.426;
          const goal =
            arch && half.length > 1
              ? start + (extent * j) / (half.length - 1)
              : vertical
                ? middle + w * (above ? -reach : reach)
                : item.y;
          const row = portraitDiagram
            ? ({ 'lung-trachea': -0.35, 'lung-bronchi': 0.274, 'lung-right-middle': -0.135 }[item.key] ??
              (item.key.endsWith('upper') ? -0.493 : 0.495))
            : 0;
          const labelY = optical
            ? clampPos(
                item.y + (above ? -1 : 1) * Math.min(125, 0.232 * Math.min(w, ctx.frameArea.clientHeight)),
                top,
                bottom,
              )
            : portraitDiagram
              ? clampPos(middle + w * row, top, bottom)
              : clampPos(goal, prev + spacing, bottom - (half.length - j - 1) * spacing);
          prev = labelY;
          const el = label(item);
          const width =
            kidney && !vertical
              ? Math.min(126, w * (kidney.side ? 0.172 : 0.122))
              : column?.pair
                ? spinePart(item.key)?.row.disc === item.key
                  ? language.ko
                    ? 53
                    : 45
                  : item.key === 'FJ3393' && !language.ko
                    ? 66
                    : 39
                : toothLabels
                  ? arch
                    ? 32
                    : 65
                  : eyeView && !vertical
                    ? clampPos(w * 0.5 - 0.477 * ctx.frameArea.clientHeight, language.ko ? 72 : 85, 144)
                    : Math.min(
                        lobeLabels && !vertical ? 119 : groupLabels ? 175 : 145,
                        w *
                          (portraitDiagram
                            ? 0.314
                            : vertical
                              ? 0.338
                              : tight
                                ? airwayStudy(ui.only)
                                  ? 0.276
                                  : 0.237
                                : groupLabels
                                  ? 0.228
                                  : 0.2),
                      );
          const lead =
            kidney && !vertical
              ? Math.min(w * 0.5 - 14, w * (narrowRenal ? 0.37 : 0.49))
              : column?.pair
                ? Math.min(w * 0.5 - 8, 0.55 * ctx.frameArea.clientHeight + width + 8)
                : toothLabels
                  ? Math.min(w * 0.5 - 10, Math.max(w * 0.239, ctx.frameArea.clientHeight * 0.54))
                  : eyeView
                    ? w * 0.5 - 11
                    : Math.min(w * (lobeLabels ? 0.486 : 0.415), w * 0.5 - 11);
          const distance = centerColumn ? 0 : portraitDiagram ? 0.312 : 0.245;
          const textWidth = optical
            ? Math.min(item.key === 'FJ1287' ? w * 0.303 : w * 0.264, 136)
            : vertical && (abdominalLabels || airwayLabels || groupLabels)
              ? Math.min(width + 18, w * 0.43)
              : width;
          const x = optical
            ? clampPos(item.x, 8 + 0.5 * textWidth, w - 8 - 0.5 * textWidth) + sign * 0.5 * textWidth
            : vertical
              ? w * 0.5 + sign * (w * distance + textWidth * 0.5)
              : i
                ? Math.min(w - sideInset, Math.max(w * 0.5 + lead, item.x + width + 19))
                : Math.max(sideInset, Math.min(w * 0.5 - lead, item.x - width - 19));
          const avail = Math.abs(item.x - x);
          const vessel = vesselAbbrev[item.key.replace(/M$/, '')];
          const skullHint = cranial && Math.min(width, avail - 16) < 121 && title[item.key]?.replace(/ bone$/, '');
          const compact =
            skullHint ||
            (vascular &&
              Math.min(width, avail - 16) < 116 &&
              (vascularShort[item.key] || airwayShort[item.key] || shortMedical[item.key])) ||
            (vessel && (tight || Math.min(avail - 16, width) < 147) ? vessel : '') ||
            (airwayStudy(ui.only) &&
              Math.min(width, vertical ? width : avail - 16) < 127 &&
              airwayShort[item.key]) ||
            (abdominalLabels && Math.min(width, vertical ? width : avail - 16) < 124 && shortMedical[item.key]) ||
            (tight &&
              {
                FJ3564: 'Carotid',
                FJ2074: 'Femoral',
                FJ1433: 'Rectus',
                FJ3200: 'Forehead',
                FJ3165: 'L4',
                FJ2420: 'Mitral',
                FJ2421: 'Tricuspid',
                FJ2428: 'Ventricle',
                FJ1932: 'Aorta',
                FJ3147: 'R. kidney',
                FJ3145: 'L. kidney',
              }[item.key]) ||
            item.label;
          const itemEntry = catalog.book.get(item.key);
          const shortLobe =
            itemEntry.part?.isLobe && (vertical ? width : Math.min(width, avail - 16)) < (language.ko ? 86 : 116);
          const lobeHint =
            shortLobe &&
            (language.ko
              ? (item.key.includes('right') ? '우' : '좌') + itemEntry.ko.slice(-2)
              : item.label
                  .split(' ')
                  .map((word) => word[0].toUpperCase())
                  .join(''));
          const fdi = (toothLabels || gutStudy(ui.only)) && toothCode(item.key);
          const spinal = column && spinePart(item.key);
          const level = spinal && (spinal.row.disc === item.key && column.pair ? t('Disc') : t(spinal.label));
          const display = level
            ? level
            : fdi
              ? arch
                ? String(fdi)
                : 'FDI ' + fdi
              : optical && !language.ko && w < 450
                ? { FJ1287: 'Ciliary crown', FJ1320: 'Zonule' }[item.key] || item.label
                : centerColumn && item.key === 'lung-bronchi'
                  ? language.ko
                    ? '기관지'
                    : 'Bronchi'
                  : shortLobe
                    ? lobeHint
                    : ui.flow
                      ? ctx.circulation.name(ctx.circulation.current())
                      : language.hint(catalog.book.get(item.key), compact);
          const available = vertical ? textWidth : Math.min(width, avail - 16);
          el.firstElementChild.textContent = kidney
            ? renalLabel(itemEntry.part, !kidney.side)
            : lung
              ? lungLabel(item.key, display, available)
              : closeUp
                ? skinLabel(item, display, available)
                : region
                  ? regionalName(itemEntry, available)
                  : neural
                    ? neuralLabel(itemEntry)
                    : cardiac
                      ? cardiacLabel(itemEntry, display)
                      : !fdi && gutStudy(ui.only)
                        ? digestiveLabel(item, display, available)
                        : display;
          el.setAttribute(
            'aria-label',
            language.ko ? language.primary(itemEntry) + ' 살펴보기' : 'Inspect ' + item.label,
          );
          el.classList.toggle('tooth-number', !!fdi && arch);
          el.title =
            region || neural || kidney || cardiac || closeUp || column || vascular || cranial || gutStudy(ui.only)
              ? language.primary(itemEntry)
              : language.hint(itemEntry, item.label);
          const mw = available;
          el.hidden = mw < 28;
          if (el.hidden) return;
          el.classList.toggle('active', item.active);
          el.classList.toggle('to-right', !!i);
          el.style.left = Math.round(x) + 'px';
          el.style.top = Math.round(labelY) + 'px';
          el.style.width = mw + 'px';
          if (region && (el.firstElementChild.scrollHeight > 36 || el.firstElementChild.scrollWidth > mw + 1)) {
            el.hidden = true;
            return;
          }
          const offset = vertical ? mw * 0.5 : mw;
          el.classList.toggle('above-below', vertical);
          const dx = item.x - (x - sign * offset),
            dy = item.y - labelY;
          el.dataset.x = item.x.toFixed(2);
          el.dataset.y = item.y.toFixed(2);
          const line = el.lastElementChild;
          line.style.left = vertical ? (i ? mw - offset : offset) + 'px' : '';
          line.style.width = Math.hypot(dx, dy) + 'px';
          line.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
        });
      });
    }
    function clampPos(v, a, b) {
      return Math.max(a, Math.min(b, v));
    }
    // A resize or a pause during an orbit can cancel a queued ID pass
    // without changing the pose. Requeue it if necessary before printing.
    function labelsReady() {
      if (!state.showCallouts || snapshot) return true;
      if (queued === null) arrangeLabels();
      return !!snapshot;
    }
    return { arrangeLabels, resetVisibility, labelsReady };
  }
  // Save the clean template and a small, typed view description. Live controls,
  // labels, locally loaded mesh buffers and file names never enter a snapshot.
  function writeStudioSnapshot(rootTemplate, payload, view) {
    const escaped = (value) =>
      JSON.stringify(value).replace(
        /[<>&\u0085\u2028\u2029]/g,
        (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
      );
    const doc = document.documentElement.cloneNode(true);
    doc.querySelector('#hwm-studio-root').replaceWith(rootTemplate.cloneNode(true));
    const data = doc.querySelector('script[data-hwm-bootstrap]');
    const config = { standalone: true, apiBase: '', studioView: view };
    data.textContent =
      '\nwindow.__HWM_STUDIO_CONFIG__ = ' +
      escaped(config) +
      ';\n' +
      'window.__HWM_INITIAL_STATE__ = ' +
      escaped(payload) +
      ';\n';
    return '<!DOCTYPE html>\n' + doc.outerHTML;
  }
  // Compare the usable frame, excluding study tools and the lower toolbar.
  // Wide plates use more horizontal room than the tall whole-body view.
  function frameBasis({ ui, state, canvas, frameArea, vessels }, target) {
    const aspect = canvas.clientWidth / Math.max(1, frameArea.clientHeight);
    const whole =
      ui.where === 'body' ||
      (!ui.study && (!ui.only || vesselStudy(ui.only)) && !ui.focus && state.activeScale <= 2);
    const limit =
      ui.study && !ui.only && !ui.focus ? 1.22 : whole ? (vessels.mode() ? vessels.frameLimit(target) : 0.47) : 1;
    return MathLib.clamp(aspect, 0.1, limit);
  }
  function readStudioView(ctx) {
    const { ui, state, camera, scene } = ctx;
    if (scene.customMeshes.size) return null;
    return {
      language: language.ko ? 'ko' : 'en',
      scale: state.activeScale,
      subFocus: state.subFocus,
      component: scene.selectedComponentId,
      structure: ui.structure,
      context: ui.context,
      study: ui.study,
      inside: ui.inside,
      splitSkin: ui.splitSkin,
      lungMode: ctx.lung.whole() ? ui.lungMode : null,
      part: ui.part?.key || null,
      only: ui.only,
      focus: ui.focus,
      where: ui.where,
      flow: ui.flow,
      cut: ui.cut,
      axis: ui.axis,
      depth: ui.depth,
      flip: ui.flip,
      functional: ui.functional,
      labels: state.showCallouts,
      hiddenTissues: [...ui.hiddenTissues],
      layers: { ...scene.targetLayerOpacities },
      paused: state.animationPaused,
      time: state.simTime,
      camera: {
        target: [...camera.target],
        radius: camera.radius,
        yaw: camera.azimuth,
        pitch: camera.elevation,
        fovY: camera.fovY,
        basis: frameBasis(ctx),
      },
    };
  }
  function applyStudioView(ctx, view) {
    if (!view || !Number.isInteger(view.scale) || view.scale < 1 || view.scale > 5) return false;
    const {
      $,
      ui,
      ref,
      state,
      scene,
      camera,
      setScale,
      setSubFocus,
      selectComponent,
      syncLayerSlidersUI,
      press,
      showSkin,
      saveView,
      canUseMesh,
      catalog,
      refresh,
    } = ctx;
    if (view.study && ref) showSkin();
    else {
      saveView();
      if (view.scale === 3 && ['heart', 'liver', 'l4_l5_fem', 'knee_fem'].includes(view.subFocus))
        setSubFocus(view.subFocus, true);
      else setScale(view.scale, true);
    }
    if (scene.nodeById.has(view.component)) selectComponent(view.component);
    if (view.functional) ui.functional = true;
    if (view.layers)
      for (const [layer] of STUDIO_LAYERS) {
        const v = view.layers[layer];
        if (Number.isFinite(v)) scene.setLayerOpacity(layer, v);
      }
    if (state.activeScale === 5) {
      ui.structure = !!view.structure;
      if (ctx.cell.component(view.only)) ui.only = view.only;
      if (ctx.cell.component(view.focus)) ui.focus = view.focus;
    }
    if (canUseMesh()) {
      const lung =
        state.activeScale === 3 &&
        !state.subFocus &&
        (view.only === 'organ_lungs' || !!ref.byKey.get(view.only)?.lungStudy);
      const renal =
        state.activeScale === 3 &&
        !state.subFocus &&
        (!!renalStudy(view.only) || !!ref.byKey.get(view.only)?.renalStudy);
      const concept = state.activeScale === 1 && !ui.study ? catalog.study(view.only) : null;
      const filtered = partStudy(view.only);
      const eye = eyeStudy(view.only);
      const allowed = (k) =>
        validStudy(k, state.activeScale, state.subFocus) &&
        (Boolean(renalStudy(k)) || !!ref.byKey.get(k)?.renalStudy) === renal &&
        (!partStudy(k) || k === view.only) &&
        (!filtered || k === filtered.key || (ref.byKey.has(k) && filtered.include(ref.byKey.get(k)))) &&
        (!eyeStudy(k) || k === view.only) &&
        (!eye || k === eye.key || (ref.byKey.has(k) && eye.include(ref.byKey.get(k)))) &&
        (!catalog.concepts.has(k) || k === concept?.key) &&
        (!concept || k === concept.key || (ref.byKey.has(k) && concept.include(ref.byKey.get(k))));
      const accepted = (k) =>
        allowed(k) &&
        (catalog.book.has(k) ||
          partStudy(k) ||
          arteryScope(k) ||
          eyeStudy(k) ||
          airwayStudy(k) ||
          abdominalStudy(k)) &&
        !!ref.byKey.get(k)?.skinStudy === ui.study &&
        (k === 'organ_lungs' || !!ref.byKey.get(k)?.lungStudy) === lung;
      const lobar = lung && view.only === 'organ_lungs' && lungStudy(view.lungMode);
      if (lobar && lobar.key !== 'section') ui.lungMode = lobar.key;
      if (accepted(view.part)) ui.part = ref.byKey.get(view.part) || null;
      if (
        concept ||
        (!ui.study &&
          allowed(view.only) &&
          (view.only === 'organ_lungs') === lung &&
          Object.hasOwn(GROUPS, view.only)) ||
        (accepted(view.only) && ref.byKey.has(view.only))
      )
        ui.only = view.only;
      if (accepted(view.focus) || (ui.study && !view.splitSkin && !ui.only && skinDetail(view.focus)))
        ui.focus = view.focus;
      if (lung && ui.only === 'organ_lungs') {
        const study = lungStudy(ui.lungMode);
        if (ui.part && lungOpacity(study, ui.part) < 0.13) ui.part = null;
        if (ui.focus && ui.focus !== ui.only && lungOpacity(study, ref.byKey.get(ui.focus)) < 0.13)
          ui.focus = ui.only;
      }
      if (
        !ui.study &&
        !lung &&
        !renal &&
        ui.part &&
        ui.only === ui.part.key &&
        !view.cut &&
        ['near', 'body'].includes(view.where)
      )
        ui.where = view.where;
      ui.inside = ui.study && view.inside === true;
      ui.splitSkin = ui.study && !ui.inside && view.splitSkin === true;
      if (ui.study && Array.isArray(view.hiddenTissues)) {
        for (const key of view.hiddenTissues) if (ref.tissue.has(key)) ui.hiddenTissues.add(key);
      }
      ui.context = view.context !== false;
      ui.axis =
        view.axis === 3 && (cardiacStudy(ui.only) || renalStudy(ui.only))?.normal
          ? 3
          : [0, 1, 2].includes(view.axis)
            ? view.axis
            : 2;
      ui.depth = Number.isFinite(view.depth) ? MathLib.clamp(view.depth, 0, 1) : 0.5;
      ui.flip = view.flip === true;
      ui.cut = view.cut === true;
      ctx.circulation.restore(view.flow);
      $('slice-depth').value = String(Math.round(ui.depth * 100));
    }
    state.showCallouts = view.labels !== false;
    press($('btn-toggle-callouts'), state.showCallouts);
    syncLayerSlidersUI();
    refresh();
    const c = view.camera;
    if (
      c &&
      Array.isArray(c.target) &&
      c.target.length === 3 &&
      c.target.every((v) => Number.isFinite(v) && Math.abs(v) < 20) &&
      [c.radius, c.yaw, c.pitch, c.fovY].every(Number.isFinite) &&
      c.fovY > 0.1 &&
      c.fovY < 2
    ) {
      const basis = frameBasis(ctx, c.target);
      const adjust =
        canUseMesh() &&
        Number.isFinite(c.basis) &&
        c.basis >= 0.1 &&
        c.basis <= 1.22 &&
        Math.abs(c.basis - basis) > 0.000001;
      camera.flyTo(
        {
          target: c.target,
          radius: adjust ? (c.radius * c.basis) / basis : c.radius,
          yaw: c.yaw,
          pitch: c.pitch,
          fovY: c.fovY,
        },
        0,
      );
      ui.restoredBasis = basis;
      ui.free = true;
      if (ctx.vessels.mode()) refresh();
    }
    return true;
  }
  // PNG export reads only the bundled reference canvas and its labels.
  // Never rasterize the dashboard, serialize the payload or export a local mesh.
  function bindPicture(ctx, pause, rotate) {
    const { $, all, press, ui, ref, state, renderer, canvas, camera, canUseMesh, renderFrameNow } = ctx;
    const button = $('save-image'),
      dialog = $('image-dialog'),
      preview = $('image-preview');
    const transparent = $('image-transparent'),
      labels = $('image-labels');
    const save = $('download-image'),
      status = $('image-result');
    const available = () => canUseMesh() && !renderer.contextLost && canvas.clientWidth && canvas.clientHeight;
    let pixels = 1920,
      wasPaused = false,
      spinning = false,
      generation = 0,
      pending = false,
      ready = false;
    const buttons = all('[data-pixels]');
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const trim = $('image-fit');
    let silhouette = null;
    function measure() {
      // The alpha buffer includes small peripheral vessels. Use a reduced
      // copy only to find their extent, never as image data for the PNG.
      const probe = document.createElement('canvas');
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      const s = Math.min(1, 640 / Math.max(w, h));
      probe.width = Math.ceil(w * s);
      probe.height = Math.ceil(h * s);
      const g = probe.getContext('2d');
      g.drawImage(canvas, 0, 0, probe.width, probe.height);
      const alpha = g.getImageData(0, 0, probe.width, probe.height).data;
      let left = w,
        top = h,
        right = 0,
        bottom = 0;
      for (let y = 0; y < probe.height; y++)
        for (let x = 0; x < probe.width; x++) {
          if (alpha[4 * (y * probe.width + x) + 3] < 2) continue;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x + 1);
          bottom = Math.max(bottom, y + 1);
        }
      return right && bottom ? { left: left / s, right: right / s, top: top / s, bottom: bottom / s } : null;
    }
    function region() {
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!trim.checked || !silhouette || trim.disabled) return { x: 0, y: 0, w: width, h: height };
      let { left, top, right, bottom } = silhouette;
      if (labels.checked && !labels.disabled) {
        const box = canvas.getBoundingClientRect();
        for (const span of all('#hwm-callout-layer .callout:not([hidden]) span')) {
          const rect = span.getBoundingClientRect();
          left = Math.min(left, rect.left - box.left);
          top = Math.min(top, rect.top - box.top);
          right = Math.max(right, rect.right - box.left);
          bottom = Math.max(bottom, rect.bottom - box.top);
        }
      }
      const pad = Math.max(10, 0.05 * Math.min(right - left, bottom - top));
      const x = Math.max(0, left - pad),
        y = Math.max(0, top - pad);
      return { x, y, w: Math.min(width, right + pad) - x, h: Math.min(height, bottom + pad) - y };
    }
    // Map the chosen rectangle of the original perspective projection
    // onto the full destination. Keep the physical camera and lights fixed.
    function frameCamera({ x, y, w, h }) {
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (width === w && height === h) return camera;
      const framed = Object.create(camera);
      framed.getViewProjMatrix = () => {
        const m = camera.getViewProjMatrix(width / height).slice();
        for (let k = 0; k < 16; k += 4) {
          m[k] = (m[k] * width) / w + (m[k + 3] * (width - 2 * x - w)) / w;
          m[k + 1] = (m[k + 1] * height) / h + (m[k + 3] * (2 * y + h - height)) / h;
        }
        return m;
      };
      return framed;
    }
    function dimensions(edge) {
      const crop = region();
      const { w, h } = crop;
      const footer = ctx.renal.active()
        ? Math.max(30, Math.min(w, h) * 0.076)
        : Math.max(20, Math.min(w, h) * 0.052);
      const scale = edge / Math.max(w, h + footer);
      return {
        width: Math.max(1, Math.round(w * scale)),
        height: Math.max(1, Math.round(h * scale)),
        total: Math.round((h + footer) * scale),
        scale,
        crop,
      };
    }
    // Read the browser's line breaks before drawing at print resolution.
    // Balanced English names and Korean labels can wrap at different places.
    function labelRows(span, box, key) {
      const size = parseFloat(getComputedStyle(span).fontSize) || 13;
      const text = span.textContent;
      const single = { text, y: box.height * 0.5, size };
      const node = span.firstChild;
      if (!node || node.nodeType !== Node.TEXT_NODE) return [single];
      const range = document.createRange();
      range.selectNodeContents(span);
      if (ctx.ui.only === 'liver_segments' && getComputedStyle(span, '::after').content !== 'none') {
        single.y = range.getBoundingClientRect().top - box.top + size * 0.54;
        return [single, { text: key, y: box.height - 11, size: 10, id: true }];
      }
      if (range.getClientRects().length <= 1) return [single];
      const rows = [];
      let offset = 0;
      for (const char of text) {
        range.setStart(node, offset);
        offset += char.length;
        range.setEnd(node, offset);
        const r = range.getBoundingClientRect();
        if (!r.height) continue;
        const y = r.top - box.top + r.height / 2;
        const last = rows[rows.length - 1];
        if (last && Math.abs(last.y - y) < size * 0.5) last.text += char;
        else rows.push({ text: char, y, size });
      }
      return rows.length > 1 ? rows : [single];
    }
    function annotations(g) {
      const bounds = canvas.getBoundingClientRect();
      const entries = [];
      for (const el of all('#hwm-callout-layer .callout:not([hidden])')) {
        if (!ctx.catalog.book.has(el.dataset.key)) continue;
        const span = el.firstElementChild,
          b = span.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        const x = b.left - bounds.left,
          y = b.top - bounds.top;
        const active = el.classList.contains('active');
        const rows = labelRows(span, b, el.dataset.key);
        entries.push({ x, y, w: b.width, h: b.height, rows, active });
        if (ctx.ui.only === 'liver_segments') continue;
        const tx = Number(el.dataset.x),
          ty = Number(el.dataset.y);
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
        g.beginPath();
        g.moveTo(x + b.width / 2, y + b.height / 2);
        g.lineTo(tx, ty);
        g.lineWidth = 2;
        g.strokeStyle = '#02131d6e';
        g.stroke();
        g.lineWidth = 0.85;
        g.strokeStyle = active ? '#89f7dc' : '#e7f6ffb8';
        g.stroke();
        g.beginPath();
        g.arc(tx, ty, 3, 0, Math.PI * 2);
        g.fillStyle = active ? '#89f7dc' : '#e7f6ff';
        g.fill();
        g.strokeStyle = '#091d2bbf';
        g.lineWidth = 2;
        g.stroke();
      }
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const { x, y, w, h, rows, active } of entries) {
        g.fillStyle = active ? '#0d3233' : '#0b1821ee';
        g.beginPath();
        g.roundRect(x, y, w, h, Math.min(5, h * 0.25));
        g.fill();
        for (const row of rows) {
          g.font = row.id ? '10px ui-monospace, monospace' : '500 ' + row.size + 'px system-ui, sans-serif';
          g.fillStyle = row.id ? '#bdced7' : active ? '#89f7dc' : '#e8f2f8';
          g.fillText(row.text.trim(), x + w * 0.5, y + row.y, Math.max(1, w - 8));
        }
      }
    }
    function credit(g, width, height, total) {
      const h = total - height;
      const kidney = ctx.renal.active();
      const font = Math.min((kidney ? 0.19 : 0.269) * h, 0.0171 * width);
      const lines = ui.study
        ? ['Human Worldmodel   ·   ' + t('Teaching illustration')]
        : kidney
          ? [
              'Kristen Browne & Heidi Schlehlein (2024)   ·   Human Reference Atlas   ·   Kidney, Male, Left & Right v1.3',
              'HuBMAP CCF   ·   NLM Visible Human Male   ·   Adapted by Human Worldmodel   ·   CC BY 4.0',
              'doi.org/10.48539/HBM759.JKKF.434   ·   doi.org/10.48539/HBM364.QTSC.334   ·   creativecommons.org/licenses/by/4.0/',
            ]
          : [
              'BodyParts3D ' +
                (ctx.lung.active() ? '3.0' : '4.0') +
                '   © The Database Center for Life Science   ·   CC BY 4.0   ·   Adapted by Human Worldmodel',
              'dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html   ·   creativecommons.org/licenses/by/4.0/',
            ];
      g.font = font + 'px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const [i, text] of lines.entries()) {
        const y = height + h * (kidney ? 0.5 + (i - 1) * 0.272 : lines.length === 1 ? 0.5 : i ? 0.706 : 0.306);
        if (transparent.checked) {
          g.strokeStyle = '#06151acc';
          g.lineWidth = font * 0.166;
          g.lineJoin = 'round';
          g.strokeText(text, width / 2, y, width * 0.95);
        }
        g.fillStyle = i ? '#94aab7' : '#bfd0db';
        g.fillText(text, width / 2, y, width * 0.95);
      }
    }
    function compose(output, full) {
      if (!available()) throw Error('Atlas unavailable');
      const { width, height, total, scale, crop } = dimensions(full ? pixels : 900);
      output.width = width;
      output.height = total;
      const g = output.getContext('2d');
      if (!g) throw Error('Canvas unavailable');
      if (!transparent.checked) {
        const background = g.createRadialGradient(
          width * 0.5,
          height * 0.43,
          0,
          width * 0.5,
          height * 0.43,
          Math.max(width, total) * 0.69,
        );
        background.addColorStop(0, '#1a2d37');
        background.addColorStop(0.56, '#101c25');
        background.addColorStop(1, '#070d13');
        g.fillStyle = background;
        g.fillRect(0, 0, width, total);
      }
      if (full) {
        if (!ref.capture(camera, g, width, height, frameCamera(crop))) throw Error('Render failed');
      } else {
        g.imageSmoothingQuality = 'high';
        const sx = canvas.width / canvas.clientWidth,
          sy = canvas.height / canvas.clientHeight;
        g.drawImage(canvas, sx * crop.x, sy * crop.y, sx * crop.w, sy * crop.h, 0, 0, width, height);
      }
      if (labels.checked && !labels.disabled) {
        g.save();
        g.scale(scale, scale);
        g.translate(-crop.x, -crop.y);
        annotations(g);
        g.restore();
      }
      credit(g, width, height, total);
    }
    function sync() {
      for (const b of buttons) press(b, Number(b.dataset.pixels) === pixels);
      const { width, total } = dimensions(pixels);
      $('image-size').textContent = width + ' × ' + total + ' px';
      save.disabled = !ready || pending;
      if (!pending && available()) compose(preview, false);
    }
    function fail() {
      status.textContent = t('Save failed. Try a smaller size.');
    }
    async function update() {
      const token = ++generation;
      try {
        ready = false;
        labels.disabled = true;
        status.textContent = t('Preparing image…');
        save.disabled = true;
        await frame();
        if (token !== generation) return;
        if (!available()) {
          dialog.close();
          return;
        }
        renderFrameNow();
        trim.disabled = !!(ui.flow || ui.where);
        silhouette = null;
        sync();
        const started = performance.now();
        while (ui.motion || !ctx.labelsReady()) {
          if (performance.now() - started > 15000) break;
          await frame();
          if (token !== generation) return;
          if (!available()) {
            dialog.close();
            return;
          }
        }
        silhouette = measure();
        labels.disabled =
          !state.showCallouts ||
          !ctx.labelsReady() ||
          !document.querySelector('#hwm-callout-layer .callout:not([hidden])');
        if (labels.disabled) labels.checked = false;
        ready = true;
        status.textContent = '';
        sync();
      } catch {
        fail();
      }
    }
    button.onclick = () => {
      if (!available() || dialog.open) return;
      wasPaused = state.animationPaused;
      spinning = ui.rotate;
      pause(true);
      labels.checked = state.showCallouts;
      pending = false;
      dialog.showModal();
      update();
    };
    dialog.addEventListener('close', () => {
      ++generation;
      preview.width = preview.height = 1;
      if (!wasPaused) pause(false);
      if (spinning) rotate(true);
    });
    button.setAttribute('aria-controls', dialog.id);
    $('dismiss-image').onclick = () => dialog.close();
    window.addEventListener('resize', () => {
      if (dialog.open && !pending) update();
    });
    canvas.addEventListener('webglcontextlost', () => {
      if (dialog.open) dialog.close();
    });
    for (const b of buttons)
      b.onclick = () => {
        if (!pending) {
          pixels = Number(b.dataset.pixels);
          sync();
        }
      };
    trim.onchange = labels.onchange = transparent.onchange = sync;
    save.onclick = async () => {
      if (!ready || pending || !dialog.open || !available()) return;
      const token = generation;
      pending = true;
      save.disabled = true;
      status.textContent = t('Preparing image…');
      const output = document.createElement('canvas');
      try {
        await frame();
        if (token !== generation || !dialog.open) return;
        compose(output, true);
        const blob = await new Promise((resolve) => output.toBlob(resolve, 'image/png'));
        if (!blob) throw Error('PNG encoding failed');
        if (token !== generation || !dialog.open || !available()) return;
        const link = document.createElement('a');
        link.download = 'human-worldmodel-' + output.width + 'x' + output.height + '.png';
        link.href = URL.createObjectURL(blob);
        try {
          link.click();
        } finally {
          setTimeout(() => URL.revokeObjectURL(link.href), 15000);
        }
        dialog.close();
      } catch {
        if (token === generation) fail();
      } finally {
        output.width = output.height = 1;
        if (token === generation) {
          pending = false;
          save.disabled = false;
        }
      }
    };
  }
  // A fragment is a reference-camera preset, never a dashboard snapshot.
  // Enumerate public IDs and numeric display controls explicitly. Do not
  // serialize the subject, simulation state, file paths, URL or imported meshes.
  function atlasViewCodes(ctx) {
    const { $, scene, catalog, ref, canUseMesh, setSheet, closeSearch, ui } = ctx;
    const dialog = $('view-dialog'),
      field = $('view-code');
    const prefix = '#atlas/1/';
    // Only the public demo has a shareable page. Never copy query strings,
    // existing fragments, private dashboard addresses or local file paths.
    const shareBase =
      window.__HWM_STUDIO_CONFIG__?.publicDemo && /^https?:$/.test(location.protocol)
        ? location.origin + location.pathname
        : '';
    function create() {
      if (!canUseMesh()) return null;
      const s = readStudioView(ctx);
      const c = s.camera;
      const scope = ctx.lung.active()
        ? 'lungs-' + (s.lungMode || 'surface')
        : s.study
          ? s.splitSkin
            ? 'skin-split'
            : 'skin'
          : s.subFocus || 'L' + s.scale;
      const component =
        !partStudy(s.only) && !eyeStudy(s.only) && !catalog.concepts.has(s.only) && catalog.book.has(s.component)
          ? s.component
          : '-';
      const layers = STUDIO_LAYERS.map(([k]) => Math.round(100 * s.layers[k]));
      const bits = [s.context, s.inside, s.labels].map(Number).join('');
      const cut = s.cut ? [s.axis, Math.round(100 * s.depth), Number(s.flip)].join(',') : '-';
      const view = [...c.target, c.radius, c.yaw % (2 * Math.PI), c.pitch, c.fovY, c.basis].map((v) =>
        Number(v.toPrecision(8)),
      );
      const code =
        prefix +
        [
          scope,
          component,
          s.part || '-',
          s.only || '-',
          s.where || '-',
          s.focus || '-',
          s.flow || 0,
          cut,
          s.hiddenTissues.join(',') || '-',
          layers.join(','),
          bits,
          view.join(','),
        ].join('/');
      return read(code) ? code : null;
    }
    function numbers(value, count, lo, hi) {
      const list = value.split(',');
      if (list.length !== count || list.some((x) => !x || !Number.isFinite(+x) || +x < lo || +x > hi)) return null;
      return list.map(Number);
    }
    function read(value) {
      if (!ref || scene.customMeshes.size || typeof value !== 'string') return null;
      if (shareBase && value.startsWith(shareBase + prefix)) value = value.slice(shareBase.length);
      if (value.length > 512 || !value.startsWith(prefix)) return null;
      const fields = value.slice(prefix.length).split('/');
      if (fields.length !== 12 || fields.some((x) => !/^[a-zA-Z0-9,_.+-]+$/.test(x))) return null;
      const [scope, component, part, only, where, focus, step, slice, hidden, opacity, bits, pose] = fields;
      const lung = scope.startsWith('lungs-');
      const lungMode = lung ? scope.slice(6) : null;
      const lobar = lungStudy(lungMode);
      // A legacy lung section is the surface study plus its cut controls.
      if (lung ? !lobar || lungMode === 'section' : !/^(skin(?:-split)?|heart|liver|L[1-4])$/.test(scope))
        return null;
      const splitSkin = scope === 'skin-split',
        study = scope === 'skin' || splitSkin,
        subFocus = scope === 'heart' || scope === 'liver' ? scope : null;
      const scale = study ? 1 : subFocus || lung ? 3 : Number(scope[1]);
      if (component !== '-' && (!scene.nodeById.has(component) || !catalog.book.has(component))) return null;
      const renal = !!renalStudy(only) || !!ref.byKey.get(only)?.renalStudy;
      if (renal && (scope !== 'L3' || where !== '-' || !['-', 'organ_kidneys'].includes(component))) return null;
      if (renal && !renalStudy(only) && (part !== only || (focus !== '-' && focus !== only))) return null;
      const isPart = (id) =>
        ref.byKey.has(id) &&
        !!ref.byKey.get(id).renalStudy === renal &&
        !!ref.byKey.get(id).skinStudy === study &&
        !!ref.byKey.get(id).lungStudy === lung;
      const concept = catalog.study(only);
      if (
        concept &&
        (scope !== 'L1' ||
          component !== '-' ||
          where !== '-' ||
          (part !== '-' && (!isPart(part) || !concept.include(ref.byKey.get(part)))) ||
          (focus !== '-' && focus !== only && (!isPart(focus) || !concept.include(ref.byKey.get(focus)))))
      )
        return null;
      const valid = (id) =>
        id === '-' ||
        concept?.key === id ||
        isPart(id) ||
        (!study && (id === 'organ_lungs') === lung && Object.hasOwn(GROUPS, id));
      if (
        lung &&
        (component !== 'organ_lungs' ||
          where !== '-' ||
          only === '-' ||
          (only !== 'organ_lungs' && (part !== only || lungMode !== 'surface')))
      )
        return null;
      if (
        lung &&
        only === 'organ_lungs' &&
        [part, focus].some(
          (id) => id !== '-' && id !== 'organ_lungs' && lungOpacity(lobar, ref.byKey.get(id)) < 0.13,
        )
      )
        return null;
      const closeUp = scope === 'skin' && only === '-' && skinDetail(focus);
      if ((part !== '-' && !isPart(part)) || !valid(only) || (!valid(focus) && !closeUp)) return null;
      if (!validStudy(only, scale, subFocus) || !validStudy(focus, scale, subFocus)) return null;
      const filtered = partStudy(only);
      if (partStudy(focus) && focus !== only) return null;
      if (
        filtered &&
        (component !== '-' ||
          where !== '-' ||
          (part !== '-' && !filtered.include(ref.byKey.get(part))) ||
          (focus !== '-' && focus !== only && (!isPart(focus) || !filtered.include(ref.byKey.get(focus)))))
      )
        return null;
      const eye = eyeStudy(only);
      if (eyeStudy(focus) && focus !== only) return null;
      if (
        eye &&
        ((part !== '-' && !eye.include(ref.byKey.get(part))) ||
          (focus !== '-' && focus !== only && (!isPart(focus) || !eye.include(ref.byKey.get(focus)))))
      )
        return null;
      if (airwayStudy(only) && part !== '-' && !airwayStudy(only).include(ref.byKey.get(part))) return null;
      if (
        (arteryScope(only) || abdominalStudy(only)) &&
        part !== '-' &&
        !GROUPS[only].includes(ref.byKey.get(part).group)
      )
        return null;
      if (
        where !== '-' &&
        (!['near', 'body'].includes(where) || study || part === '-' || part !== only || slice !== '-')
      )
        return null;
      if (!/^(0|[1-9]|1[0-2])$/.test(step) || !/^[01]{3}$/.test(bits)) return null;
      if (step !== '0' && (scope !== 'heart' || part === '-' || only !== '-' || slice !== '-')) return null;
      const cut = slice === '-' ? null : numbers(slice, 3, 0, 100);
      if (
        slice !== '-' &&
        (!cut ||
          !([0, 1, 2].includes(cut[0]) || (cut[0] === 3 && (cardiacStudy(only) || renalStudy(only))?.normal)) ||
          ![0, 1].includes(cut[2]))
      )
        return null;
      if (lobar?.axis !== undefined && lobar.axis !== cut?.[0]) return null;
      const hiddenTissues = hidden === '-' ? [] : hidden.split(',');
      if (hiddenTissues.length && (!study || hiddenTissues.some((key) => !ref.tissue.has(key)))) return null;
      const layers = numbers(opacity, STUDIO_LAYERS.length, 0, 100),
        c = numbers(pose, 8, -19, 19);
      if (
        !layers ||
        !c ||
        c[3] < (study ? 0.00014 : 0.003) ||
        Math.abs(c[5]) > Math.PI / 2 ||
        c[6] <= 0.1 ||
        c[6] >= 2 ||
        c[7] < 0.1 ||
        c[7] > 1.22
      )
        return null;
      if (splitSkin && bits[1] === '1') return null;
      return {
        scale,
        study,
        splitSkin,
        lungMode,
        subFocus,
        component: component === '-' ? null : component,
        part: part === '-' ? null : part,
        only: only === '-' ? null : only,
        focus: focus === '-' ? null : focus,
        where: where === '-' ? null : where,
        flow: Number(step),
        context: bits[0] === '1',
        inside: study && bits[1] === '1',
        labels: bits[2] === '1',
        hiddenTissues,
        layers: Object.fromEntries(STUDIO_LAYERS.map(([id], i) => [id, layers[i] / 100])),
        cut: !!cut,
        axis: cut?.[0],
        depth: cut ? cut[1] / 100 : 0.5,
        flip: cut?.[2] === 1,
        camera: { target: c.slice(0, 3), radius: c[3], yaw: c[4], pitch: c[5], fovY: c[6], basis: c[7] },
      };
    }
    function open(code) {
      const view = read(code);
      if (!view) return false;
      closeSearch();
      setSheet(null);
      ui.hideRight = false;
      return applyStudioView(ctx, view);
    }
    function bind() {
      const format = $('view-format');
      const kind = $('copy-kind');
      let code = '',
        link = false;
      function display(asLink) {
        link = asLink && !!shareBase;
        field.value = link ? shareBase + code : code;
        $('view-result').textContent = '';
        if (!shareBase) return;
        $('view-heading').textContent = t('Share this view');
        $('view-explain').textContent = t(
          link
            ? 'Open this link in a browser to see the same view.'
            : 'Paste this code into Studio search and press Enter to open the same view.',
        );
        field.setAttribute('aria-label', t(link ? 'View link' : 'View code'));
        kind.textContent = t(link ? 'Copy link' : 'Copy code');
        ctx.press($('as-link'), link);
        ctx.press($('as-code'), !link);
      }
      format.hidden = !shareBase;
      $('as-link').onclick = () => display(true);
      $('as-code').onclick = () => display(false);
      $('show-code').onclick = () => {
        code = create();
        if (!code) {
          ctx.showToast(t('Choose a reference view first.'));
          return;
        }
        display(!!shareBase);
        $('view-subject').textContent = $('anatomy-heading').querySelector('h1').textContent;
        dialog.showModal();
        field.select();
      };
      $('dismiss-view').onclick = () => dialog.close();
      dialog.addEventListener('close', () => {
        field.value = '';
        code = '';
      });
      field.onclick = () => field.select();
      $('copy-code').onclick = async () => {
        const text = link ? shareBase + code : code;
        try {
          await navigator.clipboard.writeText(text);
          if (dialog.open && field.value === text)
            $('view-result').textContent = t(link ? 'Link copied.' : 'View code copied.');
        } catch {
          if (!dialog.open || field.value !== text) return;
          field.focus();
          field.select();
          $('view-result').textContent = t(
            link
              ? 'Copy the selected link with your device’s copy command.'
              : 'Copy the selected code with your device’s copy command.',
          );
        }
      };
    }
    return { bind, read, open, create };
  }

  studio.ExplorerControls = Object.freeze({
    studioControls,
    studioLabels,
    writeStudioSnapshot,
    applyStudioView,
    readStudioView,
    atlasViewCodes,
  });
})(typeof window !== 'undefined' ? window : globalThis);
