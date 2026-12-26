/* Optional source-grid sampling. Changing view or closing the lab cancels
 * work in flight. Even an invalid local file leaves the binned view intact. */
(function (S) {
  'use strict';
  const M = S.IsletNativeMeta;
  const amount = (M.bytes / 1048576).toFixed(1) + ' MiB';
  const online = () => !!S.isletResource;
  function markup(t) {
    return `<div class="ch-pills" id="iq-resolution" role="group" aria-label="${t('단면 해상도', 'Section resolution')}">
     <button data-ir="base" type="button" aria-pressed="true">${t('기본', 'Base')} · 392</button>
     <button data-ir="fine" type="button" aria-pressed="false"></button>
     <input type="file" hidden accept=".pack" id="ir-file">
    </div>`;
  }
  function message(t) {
    return `<p id="ir-status" role="status" hidden></p>
    <p id="ir-fine" hidden>${t('XY 0.415 µm · 8비트 단면과 국소 3D. 전체 3D와 혈관은 기본 격자입니다.', '0.415 µm XY · 8-bit sections and Local 3D. Overview and tracings use the base grid.')}</p>`;
  }
  function create(root, t, apply) {
    const el = (id) => root.querySelector('#ir-' + id);
    const button = (k) => root.querySelector('[data-ir="' + k + '"]');
    const base = button('base'),
      fine = button('fine'),
      file = el('file');
    const supported = !!(
      globalThis.crypto?.subtle &&
      globalThis.DecompressionStream &&
      globalThis.AbortController
    );
    let loaded = null,
      job = null,
      enabled = false;
    function say(text) {
      el('status').textContent = text;
      el('status').hidden = !text;
    }
    function sync() {
      const suffix = loaded ? '' : online() ? ' ↓ ' + amount : ' · ' + t('파일', 'File');
      fine.textContent = job ? t('받기 취소', 'Cancel') : t('세밀', 'Fine') + ' · 1,024' + suffix;
      fine.title = job
        ? fine.textContent
        : loaded
          ? t('원본 간격 단면', 'Sections at native spacing')
          : online()
            ? t('단면 68장 선택 다운로드', 'Optional download of 68 planes') + ' · ' + amount
            : t('islet_native.pack 파일 열기', 'Open islet_native.pack');
      fine.setAttribute('aria-pressed', String(enabled));
      base.setAttribute('aria-pressed', String(!enabled));
      el('fine').hidden = !enabled;
    }
    function change(next) {
      say('');
      if (enabled === next) return;
      enabled = next;
      apply(enabled ? loaded : S.IsletSections.grid);
      sync();
    }
    function stop() {
      if (!job) return;
      job.abort();
      job = null;
      say('');
      sync();
    }
    async function read(source) {
      const controller = new AbortController();
      job = controller;
      sync();
      let percent = -1;
      const report = (ratio) => {
        const p = Math.min(100, Math.floor(100 * ratio));
        if (job !== controller || p === percent) return;
        percent = p;
        say(
          p === 100
            ? t('표본 검증 중…', 'Verifying field…')
            : t('세밀 단면 여는 중 ', 'Reading field ') + p + '%',
        );
      };
      report(0);
      const timeout = setTimeout(() => controller.abort(), 90000);
      try {
        const value = await S.IsletNative.load(source, controller.signal, report);
        if (job !== controller) return;
        loaded = value;
        change(true);
      } catch {
        if (job !== controller) return;
        say(
          source
            ? t(
                '크기 또는 내용이 다른 파일입니다. 이 버전의 islet_native.pack을 선택하세요.',
                'File mismatch. Select islet_native.pack from this version.',
              )
            : t(
                '세밀 단면을 확인하지 못했습니다. 기본 단면을 유지합니다. 연결 후 다시 시도하세요.',
                'Could not verify the fine grid. The base view is unchanged. Reconnect and retry.',
              ),
        );
      } finally {
        clearTimeout(timeout);
        if (job === controller) {
          job = null;
          sync();
        }
      }
    }
    base.addEventListener('click', () => {
      stop();
      change(false);
    });
    fine.addEventListener('click', () => {
      if (job) return stop();
      if (loaded) return change(true);
      if (!supported)
        return say(
          t(
            '보안 연결과 gzip 압축 해제를 지원하는 브라우저에서 사용할 수 있습니다.',
            'This requires a secure context and browser gzip support.',
          ),
        );
      if (online()) read(null);
      else file.click();
    });
    file.addEventListener('change', () => {
      const source = file.files?.[0];
      file.value = '';
      if (source && !job) read(source);
    });
    sync();
    return { stop };
  }
  S.IsletResolution = Object.freeze({ markup, message, create });
})(globalThis.HWMStudio);
