/* Search the packaged public bibliography. No remote reads or storage.
 * Only reviewed record fields and finite numbers ever enter rendered markup.
 * User search text stays in the native input's value. */
(function (S) {
  'use strict';
  const { items, topics, roles, kinds } = S.SourcesData;
  const records = new Map(items.map((r) => [r.id, r]));
  const notices = items.filter((r) => r.kind === 'correction');
  const corrections = new Map();
  for (const notice of notices) {
    if (!corrections.has(notice.related)) corrections.set(notice.related, []);
    corrections.get(notice.related).push(notice);
  }
  // A deposit or a preprint is a different record, often reporting
  // the same cohort. Only follow explicit curator-provided associations.
  const companions = new Map();
  for (const r of items) {
    if (!r.related || !['dataset', 'preprint'].includes(r.kind)) continue;
    if (!companions.has(r.related)) companions.set(r.related, new Set([items.indexOf(records.get(r.related))]));
    companions.get(r.related).add(items.indexOf(r));
  }
  const groupOf = (r) => companions.get(r.id) || (r.related && companions.get(r.related));
  const roleOrder = ['compare', 'fit', 'data', 'method', 'context', 'screen', 'correction'];
  const byKey = (r) => (r.id.startsWith('pmid:') ? 'PMID ' + r.id.slice(5) : r.id);
  const cite = (r) => (r.doi && !r.site ? 'DOI ' + r.doi : byKey(r));
  const displayName = (r) =>
    r.authors ? r.authors.split('|')[0].split(',')[0] + (r.authors.includes('|') ? ' et al.' : '') : r.venue;
  const fold = (s) =>
    String(s ?? '')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[ø]/g, 'o')
      .replace(/ł/g, 'l')
      .replace(/œ/g, 'oe');
  const words = (s) => fold(s).match(/[\p{L}\p{N}]+/gu) || [];
  const cleanQuery = (s) =>
    String(s ?? '')
      .trim()
      .slice(0, 180);
  const aliases = {
    clinical: '검진 혈액 검사 바이오마커 건강검진',
    pulse: '심박수 혈압 심박출량 심혈관',
    heart: '심장 박출률 MRI CMR 좌심실',
    meal: '식후 식사 소화 위장 혈당 glucose',
    water: '물 수분 섭취 신장 콩팥 소변 방광 hydration kidney bladder',
    gait: '걷기 보행 보행주기 walking',
    stance: '기립 중심 균형 흔들림 재현 postural sway balance',
    reach: '팔 동작 물 마시기 컵 잔 손목 식사 마심 팔꿈치 drinking cup movement reach',
    walk: '걸음 걸음수 평지 보행 cadence',
    han: '한강 서울 노들섬 선유도 선유도공원 Seoul Nodeul Seonyudo',
    sleep: '잠 수면 뇌파 EEG',
    breath: '호흡 폐 환기량 ventilation lungs',
    heat: '더위 체온 발한 땀',
    cycle: '사이클 자전거',
    coffee: '카페인 caffeine',
    anatomy: '인체 아틀라스 anatomy body atlas',
  };
  const idWords = (r) => [r.id, r.pmc, r.doi, r.site, r.doi ? 'doi' : '', byKey(r)].filter(Boolean).join(' ');
  const tokens = items.map((r, i) => {
    const parent = records.get(r.related);
    const related = corrections.get(r.id) || [];
    const a = words([idWords(r), r.title, r.authors, r.year, r.venue].join(' ')).join(' ');
    const b = words(
      [
        r.ko,
        r.en,
        r.origin,
        ...topics[r.topic],
        ...roles[r.role],
        ...kinds[r.kind],
        aliases[r.topic],
        r.topic === 'walk' && /air (?:drag|speed|resistance)/i.test(r.title)
          ? '풍동 바람 맞바람 뒷바람 풍속 wind tunnel headwind tailwind'
          : '',
        ['pmid:29676998', 'pmid:30596641', 'pmid:30802240'].includes(r.id)
          ? 'PhenoAge phenotypic age 노화 표현형 나이 검진 지표'
          : '',
        /glucose|glyc[a]?emi|OGTT/i.test(r.title) ? '혈당 포도당 glucose' : '',
        /insulin/i.test(r.title) ? '인슐린 insulin' : '',
        /diabetes/i.test(r.title) ? '당뇨 당뇨병' : '',
        /cardiac|heart|ventricular/i.test(r.title) ? '심장' : '',
        /Korea/i.test(r.title) ? '한국' : '',
        r.kind === 'correction' ? 'erratum 정정 수정' : '',
        related.length ? '정정된 논문 corrected' : '',
        parent ? idWords(parent) + ' ' + parent.title + ' ' + parent.authors : '',
        ...related.map(idWords),
      ].join(' '),
    ).join(' ');
    return { row: r, i, a, b: a + ' ' + b };
  });
  function search({ query = '', topic = '', role = '', kind = '', selection = null } = {}) {
    const q = cleanQuery(query).replace(
      /^(?:https?:\/\/)?(?:dx\.)?(?:doi\.org\/|pubmed\.ncbi\.nlm\.nih\.gov\/|pmc\.ncbi\.nlm\.nih\.gov\/articles\/)/i,
      '',
    );
    const terms = words(q),
      phrase = terms.join(' ');
    const compact = phrase.replaceAll(' ', '');
    if (q && !terms.length) return [];
    const results = [];
    for (const { row: r, i, a, b } of tokens) {
      if (
        (topic && topic !== r.topic) ||
        (role && role !== r.role) ||
        (kind && kind !== r.kind) ||
        (selection && !selection.has(i))
      )
        continue;
      if (
        terms.length &&
        !terms.every((s) => b.includes(s)) &&
        (!/[\uac00-\ud7a3]/.test(compact) || !b.replaceAll(' ', '').includes(compact))
      )
        continue;
      let rank = 0;
      if (terms.length) {
        if ([r.id, r.doi, r.pmc, r.id.slice(5)].some((s) => s && words(s).join(' ') === phrase)) rank += 100;
        if (a.includes(phrase)) rank += 25;
        rank += terms.filter((s) => a.includes(s)).length * 3;
        if (fold(r.ko).includes(fold(q))) rank += 5;
      }
      results.push({ i, rank });
    }
    results.sort(
      (u, v) =>
        v.rank - u.rank ||
        items[v.i].year - items[u.i].year ||
        roleOrder.indexOf(items[u.i].role) - roleOrder.indexOf(items[v.i].role) ||
        u.i - v.i,
    );
    return results.map((m) => m.i);
  }
  function ris(rows) {
    const types = {
      article: 'JOUR',
      trial: 'DATA',
      registration: 'RPRT',
      regulatory: 'RPRT',
      chapter: 'CHAP',
      correction: 'JOUR',
      supplement: 'DATA',
      model: 'DATA',
      dataset: 'DATA',
      software: 'COMP',
      preprint: 'RPRT',
      standard: 'STAND',
    };
    const lines = [];
    for (const r of rows) {
      lines.push('TY  - ' + types[r.kind], 'TI  - ' + r.title, 'PY  - ' + r.year);
      for (const name of r.authors?.split('|') || []) lines.push('AU  - ' + name);
      const venue = types[r.kind] === 'JOUR' ? 'JO' : r.kind === 'chapter' ? 'T2' : 'PB';
      lines.push(venue + '  - ' + r.venue, 'DB  - ' + r.origin);
      if (r.doi && !r.site) lines.push('DO  - ' + r.doi);
      if (r.site) lines.push('N1  - ' + r.site);
      if (r.id.startsWith('pmid:')) lines.push('AN  - PMID ' + r.id.slice(5));
      if (r.kind === 'trial' || r.kind === 'registration') lines.push('AN  - ' + r.id);
      if (r.pmc) lines.push('N1  - ' + r.pmc);
      if (r.related) lines.push('N1  - Parent · ' + cite(records.get(r.related)));
      for (const n of corrections.get(r.id) || []) lines.push('N1  - Correction · ' + cite(n));
      lines.push('KW  - ' + topics[r.topic][1], 'N1  - Human Worldmodel · ' + r.en, 'ER  - ', '');
    }
    return lines.join('\r\n');
  }
  function create(l, initial = '') {
    const { t } = l,
      { btn, icon } = S.WorldView;
    const selected = new Set();
    const pageSize = 5,
      textCount = notices.filter((n) => n.textChecked).length;
    let query = cleanQuery(initial),
      topic = '',
      role = '',
      kind = '',
      showSet = false,
      group = null,
      previousPage = 0,
      from = null,
      page = 0;
    const matches = () =>
      search(group ? { selection: group } : showSet ? { selection: selected } : { query, topic, role, kind });
    const esc = (v) =>
      String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const count = (n) => (l.ko ? n + '건' : n + (n === 1 ? ' record' : ' records'));
    const sourceBtn = (key, title, body, cls = '', attr = '') =>
      btn('study-src-' + key, title, body, 'ws-button ' + cls, attr);
    function note(r) {
      const parent = records.get(r.related);
      const entries = corrections.get(r.id) || [];
      if (parent && r.kind === 'correction')
        return `<div class="ws-relation">
       <span>${t('원 논문', 'Original')} · ${parent.year} · ${esc(displayName(parent))}</span>
       <b>${t('원문 식별자', 'Original ID')} · ${esc(cite(parent))}</b>
       <small>${esc(parent.title)}</small></div>`;
      if (!entries.length) return '';
      return `<div class="ws-related">${entries
        .map(
          (n) => `<div>
      <span>${n.year} · ${t('정정문', 'Correction')} · ${reviewed(n)}</span>
      <p>${esc(t(n.ko, n.en))}</p><small>${esc(cite(n))}</small></div>`,
        )
        .join('')}</div>`;
    }
    function reviewed(r) {
      return r.textChecked ? t('본문 확인', 'Text checked') : t('서지정보만 확인', 'Metadata only');
    }
    function details(r, i) {
      const parent = records.get(r.related);
      return `<details class="ws-record">
       <summary>${t('저자와 식별자', 'Authors and IDs')}</summary>
       ${r.authors ? `<p>${esc(r.authors.split('|').join(' · '))}</p>` : ''}
       ${r.doi ? `<code>${r.site ? t('설명서 기재 · 연결 안 됨', 'Unresolved as printed') : 'DOI'} ${esc(r.doi)}</code>` : ''}
       ${r.id.startsWith('pmid:') ? `<code>${byKey(r)}${r.pmc ? ' · ' + r.pmc : ''}</code>` : ''}
       ${r.site ? `<code>${esc(r.site)}</code>` : ''}
       ${parent && r.kind === 'supplement' ? `<code>${t('원 논문', 'Parent')} · ${esc(cite(parent))}</code>` : ''}
       <div class="ws-controls">
       <small>${r.origin === 'EPMC' ? 'Europe PMC' : esc(r.origin)} · ${t(...kinds[r.kind])}</small>
       ${sourceBtn('copy-' + i, t('인용 정보 복사', 'Copy citation'), icon('copy', 14) + t('인용 복사', 'Copy citation'))}</div>
       <span class="ws-copy-result" role="status"></span>
     </details>`;
    }
    function pick(i) {
      const add = t('선택', 'Select'),
        remove = t('선택 해제', 'Deselect');
      return sourceBtn(
        'pick-' + i,
        (selected.has(i) ? remove : add) + ' · ' + esc(displayName(items[i])) + ' ' + items[i].year,
        icon(selected.has(i) ? 'check' : 'add', 17),
        'ws-pick',
        `aria-pressed="${selected.has(i)}"`,
      );
    }
    function row(i) {
      const r = items[i],
        related = corrections.get(r.id);
      const family = groupOf(r);
      const affects = related?.some((n) => !n.textChecked);
      return `<article class="ws-item" data-source="${i}">
       <div class="ws-role"><span>${t(...topics[r.topic])}</span><b>${t(...roles[r.role])}</b>
       ${
         r.kind === 'correction'
           ? `<strong>${reviewed(r)}</strong>`
           : related
             ? `<strong>${t('정정', 'Corrections')} ${related.length}${affects ? ' · ' + t('본문 미확인', 'Metadata only') : ''}</strong>`
             : ''
       }</div>
       <h4>${esc(r.title)}</h4>
       <small class="ws-author">${r.authors ? esc(displayName(r)) + ' · ' : ''}${r.year} · ${esc(r.venue)}</small>
       <p>${esc(t(r.ko, r.en))}</p>
       ${note(r)}
       ${family && !group ? `<div class="ws-controls">${sourceBtn('group-' + i, t('관련 논문과 공개 자료 함께 보기', 'Show associated reports and deposits'), icon('group', 14) + t('함께 보기', 'Related records') + ' · ' + family.size)}</div>` : ''}
       <div class="ws-pick-space">${pick(i)}</div>
       ${details(r, i)}
     </article>`;
    }
    function options(list, title, chosen) {
      return (
        `<option value="">${title}</option>` +
        Object.entries(list)
          .map(([k, v]) => `<option value="${k}" ${k === chosen ? 'selected' : ''}>${t(...v)}</option>`)
          .join('')
      );
    }
    function tabs() {
      return `<div class="ws-controls">
     ${sourceBtn('notices', t('정정문만 보기', 'Only corrections'), icon('alert', 14) + t('정정문', 'Notices') + ' ' + notices.length, 'ws-notices', `aria-pressed="${!showSet && role === 'correction'}"`)}
     ${sourceBtn('saved', t('선택한 문헌 보기', 'Show selection'), icon('check', 14) + t('선택', 'Selected') + ' ' + selected.size, 'ws-saved', `aria-pressed="${showSet}" ${!showSet && !selected.size ? 'disabled' : ''}`)}
     ${sourceBtn('reset', t('검색 초기화', 'Reset search'), icon('reset', 13) + t('전체', 'All'), 'ws-reset')}
     </div>`;
    }
    function pageNav(total) {
      if (total <= pageSize) return '';
      return `<div class="ws-pages">
       ${sourceBtn('prev', t('이전 결과', 'Previous results'), icon('left', 16), '', page === 0 ? 'disabled' : '')}
       <span>${page + 1} / ${Math.ceil(total / pageSize)}</span>
       ${sourceBtn('next', t('다음 결과', 'Next results'), icon('right', 16), '', (page + 1) * pageSize >= total ? 'disabled' : '')}
      </div>`;
    }
    function results() {
      const list = matches(),
        n = list.length;
      page = Math.min(page, Math.max(0, Math.ceil(n / pageSize) - 1));
      const start = page * pageSize,
        nav = pageNav(n);
      const back = group
        ? `<div class="ws-relation">
         ${sourceBtn('return', t('이전 검색 결과', 'Back to search'), icon('left', 14) + t('이전 결과', 'Back'))}
         <span>${t('관련 논문과 공개 자료', 'Related reports and datasets')}</span>
         <small>${t('검색 조건과 관계없이 연결된 자료를 표시합니다. 같은 참여자가 여러 기록에 포함될 수 있습니다.', 'This view ignores filters. Several records may describe the same participants.')}</small>
        </div>`
        : '';
      return `${back}<div class="ws-pagination"><strong role="status">${group ? t('연결된 자료', 'Related') : showSet ? t('선택', 'Selected') : t('검색 결과', 'Results')} · ${count(n)}</strong>${nav}</div>
       ${
         n
           ? list
               .slice(start, start + pageSize)
               .map(row)
               .join('')
           : `<div class="ws-empty">${icon('search', 24)}
        <p>${showSet ? t('선택한 자료가 없습니다.', 'No records selected.') : t('일치하는 자료가 없습니다. 필터를 지우거나 다른 단어를 사용해 보세요.', 'No matches. Try clearing filters or searching for fewer words.')}</p>
        ${sourceBtn('all', t('모든 문헌 보기', 'Show all records'), '')}</div>`
       }
       ${nav ? `<div class="ws-pagination ws-end"><span>${start + 1}–${Math.min(n, start + pageSize)} / ${n}</span>${nav}</div>` : ''}`;
    }
    function scope() {
      return `<details class="ws-scope"><summary>${t('확인 범위와 한계', 'Scope and limits')}</summary>
       <p>${t('저장소에서 인용한 연구와 보충자료, 공식 자료를 정리했습니다. 배경 자료, 계수 설정, 결과 비교는 증거의 쓰임이 다릅니다. 같은 표본이 중복될 수 있습니다.', 'This index covers cited studies, supporting files and official sources. Background, parameter choice and model comparisons serve different purposes. Samples can overlap.')}</p>
       <p>${t('서지정보를 대조했습니다. 모든 논문의 전문을 검토한 것은 아닙니다.', 'Bibliographic records were matched. Full text was not reviewed for every item.')}
         ${t('정정문 본문 확인', 'Correction texts checked')} ${textCount}/${notices.length} · ${t('서지정보만 확인', 'Metadata only')} ${notices.length - textCount}</p>
       <p>${t('RIS 파일은 참고문헌 관리 프로그램에서 열 수 있습니다. 선택한 항목이 없으면 검색 결과 전체를 저장합니다.', 'Open RIS files in a reference manager. With no selection the download contains every search result.')}</p>
       <small>docs/15-source-index.md · tools/evidence/SOURCES.md</small>
     </details>`;
    }
    function html() {
      return `<section id="w-sources">
      <header><h3>${t('문헌 찾기', 'Source finder')} <small>${items.length}</small></h3>${scope()}</header>
      <div class="ws-filter">
       <label>${icon('search', 17)}<input id="w-source-query" type="search" autocomplete="off" maxlength="180" spellcheck="false" aria-label="${t('논문과 공개 데이터 검색', 'Search papers and datasets')}" placeholder="${t('주제, 제목, 저자, 연도, DOI 또는 PMID', 'Topic, title, author, year, DOI or PMID')}"></label>
       <div class="ws-selects">
        <select id="w-source-topic" aria-label="${t('주제', 'Topic')}">${options(topics, t('모든 주제', 'All topics'), topic)}</select>
        <select id="w-source-role" aria-label="${t('쓰임', 'Use')}">${options(roles, t('모든 쓰임', 'All uses'), role)}</select>
        <select id="w-source-kind" aria-label="${t('자료 종류', 'Record type')}">${options(kinds, t('모든 종류', 'All types'), kind)}</select>
       </div>
      </div>
      <div class="ws-filters">${tabs()}</div>
      <div class="ws-results">${results()}</div>
     </section>`;
    }
    function footer() {
      const n = selected.size || matches().length;
      const save = t('RIS 저장', 'Save RIS');
      return (
        `<div class="ws-footer">
       ${sourceBtn('clear', t('문헌 선택 해제', 'Clear selection'), t('선택 해제', 'Clear picks'), 'ws-clear', selected.size ? '' : 'hidden')}
       ${btn('study-download', save, icon('down', 15) + (selected.size ? t('선택', 'Picked') : t('결과', 'Results')) + ' ' + n + ' · RIS', 'w-inline', n ? '' : 'disabled')}
       </div>` + btn('dismiss', t('닫기', 'Close'), '', 'w-primary')
      );
    }
    function file() {
      const list = selected.size ? [...selected] : matches();
      return [
        new Blob([ris(list.map((i) => items[i]))], { type: 'application/x-research-info-systems;charset=utf-8' }),
        'human-worldmodel-' + list.length + '.ris',
      ];
    }
    function init(dialog) {
      dialog.querySelector('#w-source-query').value = query;
    }
    function update(dialog, focus, refresh = true) {
      const root = dialog.querySelector('#w-sources');
      root.querySelector('.ws-filters').innerHTML = tabs();
      if (refresh) root.querySelector('.ws-results').innerHTML = results();
      dialog.querySelector('.w-dialog-end').innerHTML = footer();
      if (focus)
        root.querySelector('[data-w="study-src-' + focus + '"]:not(:disabled)')?.focus({ preventScroll: true });
    }
    function input(el, dialog) {
      if (el.id === 'w-source-query') query = el.value;
      else if (el.id === 'w-source-topic') topic = el.value;
      else if (el.id === 'w-source-role') role = el.value;
      else if (el.id === 'w-source-kind') kind = el.value;
      else return;
      showSet = false;
      group = null;
      page = 0;
      update(dialog);
    }
    async function copy(i, root) {
      const r = items[i],
        status = root.querySelector('[data-source="' + i + '"] .ws-copy-result');
      if (!r || !status) return;
      const citation = [r.authors?.split('|').join(' · '), r.year, r.title, r.venue, r.site || cite(r)]
        .filter(Boolean)
        .join(' · ');
      try {
        await navigator.clipboard.writeText(citation);
        status.textContent = t('인용 정보를 복사했습니다.', 'Citation copied.');
      } catch {
        const text = document.createElement('textarea');
        text.setAttribute('aria-label', t('수동 복사용 인용 정보', 'Citation for manual copying'));
        text.readOnly = true;
        text.value = citation;
        status.replaceChildren(t('선택한 문장을 복사하세요.', 'Copy the selected text.'), text);
        text.focus();
        text.select();
      }
    }
    function command(k, dialog) {
      const key = k.slice('study-src-'.length),
        root = dialog.querySelector('#w-sources');
      if (!root) return;
      if (key.startsWith('group-') || key === 'return') {
        let focus;
        if (key === 'return') {
          if (!group) return;
          group = null;
          page = previousPage;
          focus = 'group-' + from;
        } else {
          const i = Number(key.slice(6)),
            linked = items[i] && groupOf(items[i]);
          if (!linked || group) return;
          previousPage = page;
          from = i;
          page = 0;
          group = linked;
          focus = 'return';
        }
        update(dialog, focus);
        root.querySelector('[data-w="study-src-' + focus + '"]')?.scrollIntoView({ block: 'center' });
        return;
      }
      if (key.startsWith('copy-')) {
        copy(Number(key.slice(5)), root);
        return;
      }
      if (key.startsWith('pick-')) {
        const i = Number(key.slice(5));
        if (!items[i]) return;
        if (selected.has(i)) selected.delete(i);
        else selected.add(i);
        if (!showSet || group) root.querySelector('[data-source="' + i + '"] .ws-pick-space').innerHTML = pick(i);
        update(dialog, showSet && !group ? 'saved' : key, showSet && !group);
        return;
      }
      if (key === 'prev' || key === 'next') {
        page = Math.max(0, page + (key === 'next' ? 1 : -1));
        update(dialog, key);
        const block = root.querySelector('.ws-results'),
          body = dialog.querySelector('.w-dialog-body');
        if (block.getBoundingClientRect().top < body.getBoundingClientRect().top) {
          body.scrollTop += block.getBoundingClientRect().top - body.getBoundingClientRect().top - 6;
        }
        return;
      }
      page = 0;
      group = null;
      if (key === 'saved') showSet = !showSet;
      else if (key === 'clear') {
        selected.clear();
        showSet = false;
      } else {
        const only = key === 'notices' && (showSet || role !== 'correction');
        query = topic = kind = '';
        role = only ? 'correction' : '';
        showSet = false;
        init(dialog);
        root.querySelector('#w-source-role').value = role;
        root.querySelector('#w-source-topic').value = topic;
        root.querySelector('#w-source-kind').value = kind;
      }
      update(dialog, key);
      if (['reset', 'all', 'clear'].includes(key)) root.querySelector('#w-source-query').focus();
    }
    function chooseTopic(key) {
      if (!Object.hasOwn(topics, key)) return;
      page = 0;
      query = kind = role = '';
      topic = key;
      group = null;
      showSet = false;
    }
    return { html, init, input, command, file, footer, chooseTopic };
  }
  S.SourceLibrary = Object.freeze({ create, search, ris });
})(globalThis.HWMStudio);
