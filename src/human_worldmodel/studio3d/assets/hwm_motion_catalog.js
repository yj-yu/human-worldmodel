/* The same local anatomy identifiers drive the picker, named prompts and
 * shareable views. Free text never becomes a renderer command. */
(function (S) {
  'use strict';
  const C = S.DepthCatalog;
  function path(hash) {
    return (
      /^#world\/motion(?:\/compare(?:\/(?:evidence|breaks|day))?)?\/layers\/(FJ\d{1,6}M?|lung-(?:left|right)-(?:upper|middle|lower))$/.exec(
        hash,
      )?.[1] ?? null
    );
  }
  const clean = (v) =>
    String(v ?? '')
      .normalize('NFC')
      .trim()
      .toLowerCase()
      .replace(/\s+/gu, '')
      .replace(/^좌측/u, '왼쪽')
      .replace(/^우측/u, '오른쪽')
      .replace(/콩팥/gu, '신장')
      .replace(/넙다리뼈/gu, '대퇴골');
  const nearby = [
    'FJ2428',
    'FJ3411',
    'lung-left-upper',
    'FJ3147',
    'FJ3149',
    'FJ2824',
    'FJ2629',
    'FJ1468',
    'FJ3365',
    'FJ1297',
  ];
  let exact;
  function index() {
    if (exact) return exact;
    const next = new Map();
    function add(word, p) {
      const k = clean(word);
      if (k && p) next.set(k, next.has(k) && next.get(k) !== p ? null : p);
    }
    const { parts, ranges } = S.Body.anatomy();
    for (const p of parts) for (const w of [p.key, p.fma, p.name, p.ko]) add(w, p);
    for (const [key, ko, en] of C.sites) {
      add(ko, ranges.get(key));
      add(en, ranges.get(key));
    }
    exact = next;
    return exact;
  }
  function rows(value) {
    const s = value.trim();
    if (!s) return nearby.map((key) => S.Body.anatomy().ranges.get(key)).filter(Boolean);
    const q = clean(s),
      first = index().get(q);
    const found = C.search(q);
    return first && found[0] !== first ? [first, ...found.filter((p) => p !== first)] : found;
  }
  function request(text) {
    const korean = clean(text).match(
      /^(?:(두전신|두몸)(?:에서|으로))?([가-힣a-z0-9-]+?)(?:을|를)?(?:단독으로|분할해서)?(?:추적해|따라가|따라가기|분리해)(?:줘|주세요)?$/u,
    );
    const en = korean
      ? null
      : text.match(
          /^(?:please )?(?:follow|track|isolate) (?:the )?([a-z0-9 -]+?)(?: (?:on|in) (both bodies))?(?: please)?$/iu,
        );
    if (!korean && !en) return null;
    const p = index().get(clean(korean?.[2] ?? en[1]));
    return p ? { key: p.key, dual: !!(korean?.[1] || en?.[2]) } : null;
  }
  function opener(t, button, ic) {
    return button(
      'split-find',
      t('움직이는 몸에서 부위 찾기', 'Find a moving structure'),
      ic('search', 16) + '<span>' + t('부위 찾기', 'Find part') + '</span>',
    );
  }
  function panel(t, button, ic) {
    const label = t('부위 찾기', 'Find a structure');
    return `<div id="wms-search" hidden role="search" aria-label="${label}">
     <header>${ic('search', 16)}<input type="search" id="wms-query" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" role="combobox" aria-controls="wms-hits" aria-autocomplete="list" aria-expanded="false" aria-label="${label}" placeholder="${t('부위 이름, FJ 또는 FMA 번호', 'Name, FJ or FMA ID')}">
      ${button('split-dismiss', t('부위 찾기 닫기', 'Close search'), ic('close', 16))}</header>
     <small id="wms-count" aria-live="polite"></small>
     <div id="wms-hits" role="listbox" aria-label="${t('해부 구조', 'Structures')}"></div>
    </div>`;
  }
  function create(root, t, select) {
    const box = root.querySelector('#wms-search'),
      input = root.querySelector('#wms-query'),
      list = root.querySelector('#wms-hits'),
      hint = root.querySelector('#wms-count');
    const open = root.querySelector('[data-w="mv-split-find"]');
    open.setAttribute('aria-controls', box.id);
    let active = 0;
    function move(i) {
      const old = list.children[active];
      if (old) old.setAttribute('aria-selected', 'false');
      active = Math.max(0, Math.min(list.children.length - 1, i));
      const el = list.children[active];
      if (!el) {
        input.removeAttribute('aria-activedescendant');
        return;
      }
      el.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', el.id);
      const y = el.offsetTop - list.offsetTop;
      if (y < list.scrollTop) list.scrollTop = y;
      else if (y + el.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = y + el.offsetHeight - list.clientHeight;
    }
    function draw() {
      const value = input.value.trim(),
        parts = rows(value),
        shown = parts.slice(0, 40);
      const count = parts.length;
      const n = S.Body.anatomy().parts.length.toLocaleString(t('ko-KR', 'en-US'));
      hint.textContent = !value
        ? t('바로 열기  ·  전체 ' + n + '개', 'Quick picks  ·  ' + n + ' structures')
        : count
          ? t('결과 ' + count + '개', 'Matches ' + count) +
            (count > shown.length ? t('  ·  상위 40개', '  ·  first 40') : '')
          : t('일치하는 구조가 없습니다. 이름을 짧게 입력해 보세요.', 'No matches. Try a shorter name.');
      list.replaceChildren();
      for (const p of shown) {
        const el = document.createElement('div');
        el.setAttribute('role', 'option');
        el.id = 'wms-result-' + p.id;
        el.dataset.key = p.key;
        const text = document.createElement('span');
        const main = document.createElement('b'),
          sub = document.createElement('small'),
          code = document.createElement('code');
        main.textContent = t(p.ko, p.name);
        sub.textContent = t(p.name, p.ko);
        code.textContent = p.key;
        if (p.fma) {
          const line = document.createElement('small');
          line.textContent = p.fma;
          code.append(line);
        }
        text.append(main, sub);
        el.append(text, code);
        list.append(el);
      }
      list.scrollTop = 0;
      move(0);
    }
    function show(value, restore = false) {
      box.hidden = !value;
      for (const el of [input, open]) el.setAttribute('aria-expanded', String(value));
      if (value) {
        input.value = '';
        draw();
        input.focus({ preventScroll: true });
      } else if (restore) open.focus({ preventScroll: true });
    }
    input.addEventListener('input', (e) => {
      e.stopPropagation();
      draw();
    });
    list.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') e.preventDefault();
    });
    list.addEventListener('click', (e) => {
      const key = e.target.closest('[data-key]')?.dataset.key;
      if (key) select(key);
    });
    box.addEventListener('keydown', (e) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') show(false, true);
      else if (e.key === 'Enter') {
        const key = list.children[active]?.dataset.key;
        if (key) select(key);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
        move(active + (e.key === 'ArrowDown' ? 1 : -1));
      else return;
      e.stopPropagation();
      e.preventDefault();
    });
    box.addEventListener('focusout', (e) => {
      if (e.relatedTarget && !box.contains(e.relatedTarget) && !open.contains(e.relatedTarget)) show(false);
    });
    show(false);
    return {
      toggle: () => show(box.hidden, true),
      close: (restore = false) => show(false, restore),
      visible: () => !box.hidden,
    };
  }
  S.MotionCatalog = Object.freeze({ path, rows, request, opener, panel, create });
})(globalThis.HWMStudio);
