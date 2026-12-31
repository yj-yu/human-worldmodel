/* Explicit requests for the single-kidney model. Never parse numbers from
 * meal schedules, medical questions or shared links as vascular settings. */
(function (S) {
  'use strict';
  function request(text) {
    if (typeof text !== 'string' || text.length > 300) return null;
    let s = text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ').replace(/[–−]/g, '-');
    const subject = /(?:신동맥|콩팥|신장|\brenal\b|\bkidneys?\b)/.test(s);
    const direct = /신동맥|\b(?:kidney|renal) arter(?:y|ies|ial)|콩팥 동맥|신장 동맥/.test(s);
    const intent =
      /혈류|혈관망|동맥망|관류|표식|이동 시간|mri|도플러|여과 한계|혈장 공급|헤마토크릿|hematocrit|perfusion|blood flow|arterial tree|tracer|doppler|supply|filtration limit/.test(
        s,
      );
    if (!subject || !(intent || direct)) return null;
    if (
      /하지 ?마|아니|말고|빼고|싫|원하지|열지|보지|열면 안|열지마|보여주지|보지 말|안 (?:봐|열|보)|\b(?:not|never|avoid|without|cancel|exclude|skip|don['’]t)\b/.test(
        s,
      )
    )
      return null;
    if (
      /이상|낮으면|높으면|느리면|맥파|맥박|부신|저하|질병|막히|내 (?:신장|콩팥)|\badrenal\b|abnormal|clinical|\bif\b|\bpulse\b|진단|증상|질환|통증|병원|아파|복용|약물|혈당|소변|당뇨|먹[고으는었]|마[셔시신]|물 \d|걷|산책|수면|달리|자전거|배뇨|일정|계획|신장 역치|운동|혈압약|diagnos|symptom|disease|pain|medicine|medicat|urine|pee\b|glucose|\b(?:drink|ate|eat|walk|run|exercise|bike|sleep|plan|schedule)/.test(
        s,
      )
    )
      return null;
    if (/\d\s*(?:시간|분|시(?!점)|kg|mg|mL|ml|kcal|min(?:utes?)?\b|hours?\b|h\b)/.test(s)) return null;
    const bad = { invalid: true },
      result = {};
    const linked =
      /전신 ?(?:연결|순환|혈류|모드|신동맥|신장|콩팥)|전신과 ?연결|심박출량|whole[ -]?body|systemic (?:flow|link|circulation)|cardiac output/.test(
        s,
      );
    const left = /(?:왼쪽|좌측|왼콩팥)|\bleft\b/.test(s);
    const right = /(?:오른쪽|우측|오른콩팥)|\bright\b/.test(s);
    if (linked || left || right) {
      if (
        (left && right) ||
        /양쪽|양측|모두|\bboth\b|mri|실측|도플러|스트레스|단백질|protein|stress|doppler|human studies/.test(s)
      )
        return bad;
      result.connected = true;
      result.side = right ? 1 : 0;
      if (/최고점|최대 심박출량|심박출량 최대|peak(?: cardiac)? output/.test(s)) result.peak = true;
    }
    if (/mri|실측|도플러|스트레스|단백질|protein|stress|doppler|human studies/.test(s)) {
      if (/\d/.test(s.replace(/\b3d\b/, ''))) return bad;
      const study = /도플러|doppler/.test(s)
        ? 'velocity'
        : /단백질|참치|두부|tofu|tuna|protein/.test(s)
          ? 'meal'
          : 'stress';
      return { tab: 'people', study };
    }
    if (/표식|표지|이동 ?시간|도착|통과|추적자|이동 속도|tracer|transit|time of flight|arrival/.test(s))
      result.tab = 'time';
    if (/한계|공급|여과|혈장|헤마토크릿|혈구|supply|filtration|plasma|hematocrit|\bhct\b/.test(s)) {
      if (result.tab) return bad;
      result.tab = 'supply';
    }
    const modes = [
      ['flow', /(?:유량|혈류량|혈류 지도|flow map)/],
      ['change', /변화|증감|차이|change|redistribution/],
      ['pressure', /압력 ?(?:지도|분포)|pressure map/],
    ].filter(([, re]) => re.test(s));
    if (modes.length) result.mode = modes.at(-1)[0];
    let failed = false;
    function take(pattern, k, lo, hi, divisor = 1) {
      s = s.replace(pattern, (_, a) => {
        const x = Number(a);
        if (k in result || !Number.isFinite(x) || x < lo || x > hi) failed = true;
        if (k === 'vessel' && !Number.isInteger(x)) failed = true;
        result[k] = x / divisor;
        return ' ';
      });
    }
    s = s.replace(/3d\b/g, ' ');
    take(
      /(?:가지|동맥|혈관|branch|vessel|artery)\s*#?\s*([+-]?\d+(?:\.\d+)?)\s*(?:번|(?=\s|$|,))(?!\s*(?:mmhg|%|밀리|m?s\b|초))/g,
      'vessel',
      1,
      S.KidneyData.edges,
    );
    take(/#\s*([+-]?\d+(?:\.\d+)?)/g, 'vessel', 1, S.KidneyData.edges);
    take(/([+-]?\d+(?:\.\d+)?)\s*번/g, 'vessel', 1, S.KidneyData.edges);
    take(/([+-]?\d+(?:\.\d+)?)\s*mm\s*hg/g, 'inlet', 85, 135);
    take(/(?:입구 ?압력|유입 ?압력|inlet(?: pressure)?)\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)/g, 'inlet', 85, 135);
    take(
      /(?:헤마토크릿|혈구 ?용적률|적혈구 ?용적률|hematocrit|hct)\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)\s*%/g,
      'hct',
      35,
      50,
    );
    take(/(?:단면|절단|cut|slice)\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)\s*%/g, 'cut', 0, 88);
    take(/([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:밀리초|ms\b)/g, 'time', 0, 60000, 1000);
    take(/([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:초|s(?:ec(?:onds?)?)?\b)/g, 'time', 0, 60);
    if (
      /\bby\b|(?:반지름|면적|협착|직경비|radius|area|stenosis)|%\s*(?:감소|증가|낮|축소|줄|확대|작게|크게)/.test(
        s,
      )
    )
      return bad;
    take(
      /(?:지름|직경|diameter)(?:을|를|은|는| to| at| remaining)?\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)\s*%/g,
      'scale',
      30,
      130,
      100,
    );
    if (/지름[을이]? ?절반|직경[을이]? ?절반|half (?:the )?diameter/.test(s)) {
      if (result.scale != null) return bad;
      result.scale = 0.5;
    }
    if (
      failed ||
      /[\d%]|mm\s*hg|지름|직경|diameter|hct\b|적혈구 용적률/.test(
        s.replace(/지름[을이]? ?절반|직경[을이]? ?절반|half (?:the )?diameter/, ''),
      )
    )
      return bad;
    if (result.time != null) {
      if (result.tab === 'supply') return bad;
      result.tab = 'time';
    }
    if (result.tab === 'time' && result.hct != null) return bad;
    if (result.connected) {
      if (result.inlet != null) return { invalid: 'linked' };
      result.tab ??= 'body';
    }
    if (result.scale != null && !result.mode) result.mode = 'change';
    if (!result.tab && !result.mode && /압력|pressure/.test(s)) result.mode = 'pressure';
    if (/단면|절단|section|slice/.test(s)) result.cut ??= 43;
    if (/집중|확대|zoom|focus/.test(s)) result.focus = true;
    return result;
  }
  S.KidneyInput = Object.freeze({ request });
})(globalThis.HWMStudio);
