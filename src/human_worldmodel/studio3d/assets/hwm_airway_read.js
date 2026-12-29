/* Keep optical and reference distances labeled separately. */
(function (S) {
  'use strict';
  const mm = (x) => (Number.isFinite(x) ? x.toFixed(1) + ' mm' : '–');
  const delta = (x) => (x > 0 ? '＋' : x < 0 ? '−' : '') + mm(Math.abs(x));
  function update({
    root,
    el,
    btn,
    t,
    l,
    lang,
    n,
    g,
    frame,
    toggle,
    say,
    option,
    title,
    running,
    updatePlayback,
  }) {
    const moving = running(),
      id = n.path.id;
    if (updatePlayback(moving)) {
      const a = btn('aw-play');
      a.innerHTML = S.WorldView.icon(moving ? 'pause' : 'play', 17);
      toggle('aw-play', moving);
      title('aw-play', moving ? lang.pause : lang.move);
    }
    const { pins, span, range, link, hints } = frame;
    const off = pins.some((p) => !p.visible),
      arc = mm(n.d);
    const modes = [
      t('모형 내부 · 합성', 'Model · synthetic'),
      t('청록 · 연결부와 인접 면', 'Teal · added seam and rim'),
      t('5 mm 거리 띠', '5 mm contours'),
    ];
    say(el('aw-source'), modes[n.mode]);
    el('aw-strip').hidden = n.mode !== 2 || n.measure;
    let value = t('정면 벽 ', 'Wall ahead ') + mm(range);
    if (n.measure) {
      value =
        span != null
          ? 'A–B  ' + mm(span) + '  (' + delta(span - n.baseline) + ')'
          : pins.length
            ? t('두 번째 점을 찍으세요', 'Pin the second point')
            : t('벽에 두 점을 찍으세요', 'Pin two wall points');
      if (off) value += ' · ' + t('가려짐', 'Hidden');
    }
    say(el('aw-read'), value);
    option('distance', n.d);
    el('distance').setAttribute('aria-valuetext', arc + ' / ' + mm(n.path.end));
    el('distance').style.setProperty('--position', (100 * n.d) / n.path.end + '%');
    if (document.activeElement !== el('mm')) option('mm', n.d.toFixed(1));
    btn('aw-prev').disabled = n.d < 0.05;
    btn('aw-next').disabled = n.d > n.path.end - 0.05;
    const endpoint = n.d >= n.path.end - 0.1;
    let text = link
      ? t('다음 갈림길까지 ', 'Next fork in ') + mm(Math.max(0, link.at.distance - n.d))
      : endpoint
        ? t('모형의 끝입니다.', 'End of reference path.')
        : t('경로 끝까지 ', 'Path ends in ') + mm(n.path.end - n.d);
    if (n.measure)
      text = t(
        '벽의 두 점을 선택하고 날숨을 재생하면 처음 잰 길이와 비교합니다.',
        'Select two wall points and play expiration to compare with the initial span.',
      );
    say(el('aw-how'), text);
    el('aw-choices').hidden = !link;
    for (let i = 0; i < 2; i++) {
      const a = link?.branches[i],
        button = btn('aw-choice-' + i),
        alt = btn('aw-alt-' + i),
        q = hints[i];
      button.hidden = !q || n.measure || n.minimal;
      alt.hidden = !a;
      if (!a) continue;
      const names = l.lobes.filter((_, j) => a.mask & (1 << j));
      const short =
        names.length === 1
          ? lang.short[31 - Math.clz32(a.mask)]
          : a.mask & 7
            ? t('오른폐', 'Right')
            : t('왼폐', 'Left');
      const name = names.length === 1 ? names[0] : short;
      const label = i + 1 + ' · ' + name + ' (' + a.count + ')';
      say(alt, label);
      toggle('aw-alt-' + i, a.on);
      if (!button.hidden) {
        title('aw-choice-' + i, label);
        say(button.querySelector('span'), short);
        toggle('aw-choice-' + i, a.on);
        button.style.left = q.x + 'px';
        button.style.top = q.y + 'px';
      }
    }
    Object.assign(root.dataset, {
      gliding: String(moving),
      arc: String(n.d),
      path: String(id),
      tip: String(n.path.tip),
      wall: String(range ?? ''),
      span: String(span ?? ''),
      pins: String(pins.length),
      insideDetail: frame.full ? 'full' : 'base',
    });
  }
  S.AirwayRead = Object.freeze({ update });
})(globalThis.HWMStudio);
