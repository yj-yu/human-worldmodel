/* Local, bounded scenario grammar. It emits structured activities, never the
 * original utterance. Unknown medical situations do not run a partial plan.
 */
(function (root) {
  'use strict';
  const H = root.HWMStudio;
  const D = H.Dynamics;
  const MAX_LENGTH = 480;
  const numberWords = {
    한: 1,
    하나: 1,
    두: 2,
    둘: 2,
    세: 3,
    셋: 3,
    네: 4,
    넷: 4,
    다섯: 5,
    여섯: 6,
    일곱: 7,
    여덟: 8,
    아홉: 9,
    열: 10,
    열한: 11,
    열두: 12,
    스무: 20,
    서른: 30,
    마흔: 40,
    쉰: 50,
    a: 1,
    an: 1,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    fifteen: 15,
    twenty: 20,
    thirty: 30,
    forty: 40,
    sixty: 60,
  };
  const units =
    '시간|분|잔|컵|공기|접시|개|인분|그릇|장|봉지|줄|상자|박스|시(?!간|속)|킬로|리터|hours?|hrs?|minutes?|mins?|cups?|glass(?:es)?|bowls?|box(?:es)?|packs?|pieces?|slices?|rolls?|bananas?|oranges?|apples?|eggs?|choco[ -]?pie';
  const names = Object.keys(numberWords)
    .sort((a, b) => b.length - a.length)
    .join('|');
  const numeral = new RegExp('(' + names + ')\\s*(?=' + units + ')', 'gu');
  // "아홉 시 이십 분" and "9시 20분" need the same clock. Restrict
  // Sino-Korean numerals to the minute immediately following an hour.
  const digit = '영일이삼사오육칠팔구';
  function spokenMinutes(text) {
    return text.replace(
      /((?:\d{1,2}|[한두세네]|다섯|여섯|일곱|여덟|아홉|열[한두]?)\s*시\s*)(?:([이삼사오육칠팔구]?십)([일이삼사오육칠팔구])?|([일이삼사오육칠팔구]))(?=\s*분)/gu,
      (_, prefix, tens, ones, single) => {
        const value = single
          ? digit.indexOf(single)
          : 10 * (tens.length === 1 ? 1 : digit.indexOf(tens[0])) + (ones ? digit.indexOf(ones) : 0);
        return prefix + value;
      },
    );
  }
  // A duration may have two spoken parts but it is one elapsed interval.
  // Keep offsets in the original string so changing it leaves neighbouring
  // commands, clock times and punctuation intact.
  const durationCount = `(?:${names}|반|half(?:\\s+an?)?|(?:\\d{1,3},\\d{3}|\\d+)(?:\\.\\d+)?)`;
  const sino = '[이삼사오육칠팔구]?십[일이삼사오육칠팔구]?|[일이삼사오육칠팔구]';
  const minuteUnit = '분(?![량당해의])|min(?:ute)?s?\\b';
  // "Rest for an hour and 20 minutes of cycling" has two activities.
  // Combine an English conjunction only at the end of the duration.
  const stop = '(?=\\s*(?:$|[.,!?;]|(?:and|then|on|at|in|before|after|later|of\\s+(?:rest|sleep))\\b))';
  const elapsed = new RegExp(
    `(?<![\\w.])(${durationCount})(\\s*|[-‐‑–])(?:(시간|hours?\\b|hrs?\\b|h\\b)` +
      `(?:(\\s*반(?!\\s*(?:개|상자|잔|컵|공기|시간))|\\s+and\\s+a\\s+half${stop})` +
      `|\\s*(${durationCount}|${sino})\\s*(?:${minuteUnit})` +
      `|\\s+and\\s+(${durationCount})\\s*min(?:ute)?s?\\b${stop})?|(?:${minuteUnit}))`,
    'giu',
  );
  const precedingHour = new RegExp(`(?:\\d+|${names})\\s*시\\s*$`, 'iu');
  function quantity(word) {
    if (!word) return 0;
    const lower = word.toLowerCase();
    if (lower === '반' || lower.startsWith('half')) return 0.5;
    if (numberWords[lower] != null) return numberWords[lower];
    if (lower.includes('십')) {
      const [ten, one] = lower.split('십');
      return (ten ? digit.indexOf(ten) : 1) * 10 + (one ? digit.indexOf(one) : 0);
    }
    return /^[일이삼사오육칠팔구]$/u.test(lower) ? digit.indexOf(lower) : Number(lower.replace(',', ''));
  }
  function durations(text) {
    const list = [];
    for (const m of text.matchAll(elapsed)) {
      const [raw, n, space, hour, half, adjacent, conjoined] = m;
      const extra = adjacent || conjoined;
      if (!hour && raw.endsWith('분') && precedingHour.test(text.slice(0, m.index))) continue;
      const value = quantity(n) * (hour ? 60 : 1) + (half ? 30 : quantity(extra));
      if (!Number.isFinite(value) || value > 10000) continue;
      const korean = /시간|분/.test(raw);
      const dashed = /[-‐‑–]/.test(space);
      const format = (x) =>
        korean ? x + '분' : dashed ? x + space + 'minute' : x + (x === 1 ? ' minute' : ' minutes');
      list.push({
        start: m.index,
        end: m.index + raw.length,
        raw,
        value,
        kind: 'minutes',
        format,
        joined: !!(
          extra ||
          half ||
          dashed ||
          (hour && (quantity(n) % 1 !== 0 || /^(?:h|hrs?)$/i.test(hour)))
        ),
      });
    }
    return list;
  }
  function joinDurations(text) {
    for (const d of durations(text).reverse()) {
      if (!d.joined) continue;
      const suffix = /시간|분/.test(d.raw) ? '분' : ' minutes';
      text = text.slice(0, d.start) + d.value + suffix + text.slice(d.end);
    }
    return text;
  }
  function normalize(input) {
    return (
      spokenMinutes(input.normalize('NFKC'))
        .toLowerCase()
        // Bind "20분간 먹다" like "20분 동안 먹다", preserving other
        // intervals and nouns starting with the same syllable.
        .replace(/(\d+\s*(?:분|시간))간(?=\s*(?:천천히\s*)?(?:먹|섭취|식사|마[시신셔실]))/g, '$1 동안')
        // A verb and its exercise machine describe the same bout.
        // Keep conjunctions and a separate second duration as fresh events.
        .replace(
          /\b(?:cycl(?:e|ing)|bik(?:e|ing))\s+((?:(?:at|for)\s+\d+(?:\.\d+)?\s*(?:w|watts?|rpm|min(?:ute)?s?|hours?)\s+){0,2})on\s+(?:(?:an?|the|my)\s+)?((?:exercise|stationary|indoor)\s+(?:bike|bicycle|cycle)|(?:cycle\s+)?ergometer)\b/g,
          '$2 $1',
        )
        .replace(
          /(실내\s*자전거)(?:로|에서|를\s*이용해)\s*((?:\d+(?:\.\d+)?\s*(?:w|와트|rpm|분|시간)(?:으로|로|간)?\s*){1,4})(?:동안\s*)?자전거(?:를)?\s*(?=타)/g,
          '$1 $2 ',
        )
        .replace(/\b(?:no wind|without wind|windless)\b/g, 'still air')
        .replace(/바람(?:이)?\s*없(?:이|는)/g, '무풍')
        .replace(/(?<![\d.])1\s*회\s*(?:심)?박출량/g, '일회박출량')
        .replace(/\bo2\s*pulse\b/g, 'oxygen pulse')
        .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
        .replace(
          /(?<![\d.가-힣])(\d+(?:\.\d+)?)?\s*(천|만)\s*(?=걸음|보(?:$|[^\p{L}]|를|는|씩|걷|걸))/gu,
          (_, n, unit) => ' ' + Math.round(Number(n ?? 1) * (unit === '천' ? 1000 : 10000)) + ' ',
        )
        .replace(
          /(?<![\d.])(\d+(?:\.\d+)?)\s*k\s*(?=steps?\b)/g,
          (_, n) => String(Math.round(Number(n) * 1000)) + ' ',
        )
        .replace(/(\d)[‐‑–-](?=min|hour|km)/g, '$1 ')
        .replace(/반\s*시간|half an hour/g, '30분')
        .replace(
          /반\s*(?=공기|그릇|개|상자|박스|줄|잔|컵|장)|\bhalf (?:a |an )?(?=box|cup|glass|slice|banana|apple|egg|orange)/g,
          '0.5 ',
        )
        .replace(/방광(?:을)?\s*(?:절반|반)(?:만)?\s*비(?:우|워)/g, '배뇨 50%')
        .replace(/방광(?:을)?\s*(?:(\d+(?:\.\d+)?\s*%)\s*(?:만\s*)?)?비(?:우|워)/g, '배뇨 $1')
        .replace(numeral, (word, key, pos, str) =>
          /[a-z]/.test(key) && /[a-z]/.test(str[pos - 1] || '') ? word : numberWords[key] + ' ',
        )
        .replace(/(\d+)\s*시간\s*반/g, '$1시간 30분')
        .replace(/(\d+)\s*시\s*반/g, '$1시 30분')
        .replace(/(?<![\d.])1\s*회\s*(?:호흡량|환기량)/g, '일회호흡량')
        .replace(/한숨도\s*(?:못|안)\s*(?:잤|자)|밤(?:을\s*)?새(?:웠|고|면|서)|밤샘/g, '수면 0시간')
        // An explicit wait introduces the next event, including a
        // bare Korean "소변" at the end of a short schedule.
        .replace(/(\d+(?:\.\d+)?\s*(?:분|시간))\s*(?:동안\s*)?기다(?:렸다가|리고|린\s*(?:뒤|후)(?:에)?)/g, '$1 뒤 ')
        // An explicit time followed by the bare noun is common in terse
        // schedules. Do not reinterpret "소변량" or the rest verb "쉬다".
        .replace(/(\d+(?:\.\d+)?\s*(?:분|시간)\s*(?:후|뒤)(?:에)?\s*)소변(?=\s*(?:[?!.,]|$))/g, '$1배뇨')
        .replace(/(\d+)\s*시\s*경(?!간)/g, '$1시')
        .replace(voidAfterClock, '$1배뇨')
        .replace(/\s+/g, ' ')
        .trim()
    );
  }

  const voidWords =
    /쉬(?:를\s*|(?=하|할|했|한|해))(?:(?:하|할|한|해|했)|(?:누|눌|보|볼))?|소변(?:을|이)?\s*(?:보(?:기|고|면|는|다|자)?|봐|봤|볼|눈|누|눌|눴|배출|가리)|배뇨(?!\s*(?:연구|논문|실측|실험실|량))|\b(?:void(?:ed|ing)?|pee(?:d|ing)?|urinat(?:e|ed|ing))\b/g;
  const stairNoun = /계단|\b(?:stairs?|staircase|upstairs|downstairs)\b/;
  // Expand only an explicit second direction governed by the same
  // staircase. A bare "내려" elsewhere can mean getting off a bus.
  function stairPhrases(text) {
    let last = -1;
    return text
      .replace(
        /\b(?:walking|walk|go|going|climb(?:ing)?)\s+(up(?:\s+and\s+down)?|down)\s+(?:the\s+)?stairs?\b/g,
        '$1 stairs',
      )
      .replace(/\b(?:walk(?:ing)?|go(?:ing)?)\s+(upstairs|downstairs)\b/g, '$1')
      .replace(
        /\b((?:and\s+)?then\s+)(ascend|descend|climb)(?!\w|\s+(?:the\s+)?(?:stairs?|staircase))(?=\s+(?:for|at|\d)|[,.!?]|$)/g,
        '$1$2 stairs',
      )
      .replace(/\b(?:stair|stairs)\s+climb(?:ing)?\b/g, 'climb stairs')
      .replace(
        /계단(?:을|에서)?\s*((?:\d+\s*(?:시간|분)(?:간|동안)?\s*){0,2})(?:걷기|걷고|걸어)(?=\s|$|[.?!,]|올라|내려)/g,
        '계단 $1 ',
      )
      .replace(/계단|오르내[리려]?|오르(?!막)|오를|내리(?!막)|올라|내려|올랐|내렸/g, (verb, i, line) => {
        if (verb === '계단') {
          last = -1;
          return verb;
        }
        const before = line.slice(0, i);
        if (!before.includes('계단')) return verb;
        const bridge = last < 0 ? '' : before.slice(last);
        last = i + verb.length;
        return bridge &&
          /고|다가|쉬|[,;]|다음|뒤|후|분|시간|이어서/.test(bridge) &&
          !/달리|뛰|자전거|혈당|심박|버스|기온|온도|수치/.test(bridge) &&
          !/^(?:가는|오는|갈|올)?\s*계단/.test(line.slice(last))
          ? '계단 ' + verb
          : verb;
      });
  }
  function stairWay(context, assumptions) {
    if (
      /왕복|오르내|올라갔다\s*내려|오르고\s*내리|\b(?:both|round trip|up and down|down and up)\b/.test(
        context,
      )
    )
      return 'both';
    if (/하행|하강|내려|내리|내렸|내림|\b(?:down(?:stairs)?|descend\w*|descent)\b/.test(context))
      return 'down';
    if (!/상행|상승|오르|오를|올라|올랐|오름|\b(?:up(?:stairs)?|ascend\w*|ascent|climb\w*)\b/.test(context))
      assumptions.push('direction');
    return 'up';
  }
  const actions = [
    ['void', voidWords],
    [
      'sleep',
      /숙면|수면(?:을|시간)?|잠(?:을|이)?\s*(?:못\s*)?(?:잤|자|잔|잔다)|잤|잔다|(?:시간|분|밖에|만|정도|쯤|딱)\s*(?:못\s*)?(?:자고|자면|자서|잔|자기|잔다)|\b(?:slept|sleep(?:ing)?|last night)\b/g,
    ],
    [
      'coffee',
      /아이스\s*아메리카노|아메리카노|아아(?=\s|를|가|한|$)|에스프레소|커피|카페인|\b(?:espresso|americano|coffee|caffeine)s?\b/g,
    ],
    [
      'water',
      /(?<![화동식국])물(?=$|[ .,?!0-9을를이만한두세네마섭과도은는한])|생수|수분\s*(?:섭취|보충)|\b(?:water|hydrate)\b/g,
    ],
    [
      'meal',
      /포도당\s*(?:음료|용액|물)|탄수화물\s*(?:음료|용액)|\b(?:glucose|carb(?:ohydrate)?)\s+(?:drink|solution)\b|탄수화물|탄수(?:를|[\s0-9])|간식|\bsnacks?\b|식사|식후|밥|공기밥|아침\s*(?:밥|먹|을\s*먹)|점심(?!\s*\d+\s*시)|저녁\s*(?:밥|먹|을\s*먹)|바나나|식빵|라면|김밥|샌드위치|고구마|\b(?:carb(?:ohydrate)?s?|rice|meal|breakfast|lunch|dinner|banana|sandwich|toast)\b/g,
    ],
    [
      'stairs',
      /계단|\b(?:(?:up and down|down and up|climb(?:ing)?(?: down)?|descend(?:ing)?|ascend(?:ing)?|up|down)\s+(?:the\s+)?)?(?:stairs?|staircase|downstairs|upstairs)\b/g,
    ],
    [
      'walk',
      /걷기|걷는|걷|걸어|걸었|걸은|걸으|도보|산책|속보|워킹|\b(?:walk(?:ed|ing|s)?|stroll(?:ed|ing)?)\b/g,
    ],
    [
      'run',
      /달리|달려|달린|달렸|(?:러닝|런닝)(?!\s*머신)|조깅|뛰(?:기|면|는|고|어|었|었어|었을|자|다|다가|자마자|어서|면서)|뛴|뛰$|\b(?:run(?:ning|s)?|ran|jog(?:ged|ging)?)\b/g,
    ],
    [
      'cycle',
      /자전거|사이클|라이딩|싸이클|바이크|에르고미터|에르고메터|\b(?:bik(?:e|ing)|cycl(?:e|ing)|bicycle|ergometer)\b/g,
    ],
    [
      'lift',
      /근력|웨이트|스쿼트|헬스|근육\s*운동|저항\s*운동|\b(?:lift(?:ing)?|strength|weights?|resistance training)\b/g,
    ],
    ['stress', /스트레스|긴장|불안감|초조|면접|발표|시험|\b(?:stress(?:ed|ful)?|anxiety|nervous|presentation)\b/g],
    ['heat', /더운|더위|더워|폭염|무더운|땡볕|덥고|고온|\b(?:hot|heat|heatwave)\b/g],
  ];
  const cut =
    /[,!?+;\n]|(?<!\d)\.|\.(?!\d)|그리고|이후|나서|먹고|마시고|(?:했|받|뛰|하|걷|가|자|먹|있)고|다음|뒤|후(?!식)|\b(?:and|then|next|after|later|before|followed by)\b/;
  const timing = /후에?|뒤에?|있다가|지나서|later|after(?:wards)?\b|from now/;
  const concurrent = /동안에|하면서|동시에|도중|중에|while|during|together|같이/;
  const stopped =
    /인슐린\s*(?:맞|투|주|용|처|\d)|약물|약\s*(?:복용|먹|투여|처방)|복용|처방|약효|주사|투약|진단|치료|아프|아파|통증|실신|흉통|가슴이\s*(?:두근|뛰)|호흡\s*곤란|심장병|당뇨|혈압약|수술|임신|질환|맥주|소주|음주|(?<![가-힣])술|에너지\s*(?:드링크|음료)|낮잠|수영|등산|감기|약을\s*먹|담배|흡연|마약|코카인|\b(?:dose|medication|medicine|drugs?|alcohol|beer|wine|nicotine|smok\w*|diabet\w*|pregnan\w*|diagnos\w*|pain\w*|hurts?|aching|nap|swim\w*|energy drink|hiking|faint\w*)\b/;
  const negative =
    /(?<!동)안\s*(?:먹|마|하|걷|뛰|달리|잔|자)|(?:먹|마시|걷|뛰|하|달리|자)지\s*(?:않|말)|(?<!정신)없(?:이|는)|빼고|제외|건너뛰|말고|대신|안\s*했|못\s*(?:먹|마|하|걷|뛰|달리)|\b(?:without|don't|skip(?:ped)?|never|except|instead|didn't|not|no)\b/;
  const alternatives = /[~≈～]|또는|아니면|혹은|비교|(?:\d+)\s*[-–]\s*(?:\d+)|\b(?:or|vs|versus|compare)\b/;
  const lungView =
    /(?:3d\s*폐|폐\s*3d|폐엽|폐(?:가|의|를|는)?\s*(?:어떻게\s*)?(?:움직|팽창|호흡|부풀|늘어|변하|변해|확대|보여|속\s*보여|어떻게\s*돼)|숨\s*쉬는\s*(?:폐|모습)|기관지(?:를|가)?\s*(?:3d|보여|구조)|\b(?:3d lungs?|lungs? in 3d|show (?:me )?(?:(?:the|my) )?lungs?|lung (?:motion|expansion|lobes?)|breathing lungs?|how (?:my |the )?lungs? (?:expand|work|move))\b)/;
  const sleepView =
    /뇌파|수면\s*(?:단계|실험실|3d)|뇌\s*3d|3d\s*(?:뇌|수면)|\b(?:eeg|brain\s*waves?|sleep (?:stages?|lab)|brain in 3d|3d (?:brain|sleep))\b/;
  const renalStudy =
    /(?:물|수분|소변|배뇨)\s*(?:섭취\s*)?(?:연구|논문|실험실|실측)|\b(?:water|hydration|urine) (?:study|studies|lab|trials?)\b/;
  const renalView =
    /방광|콩팥|신장(?:을|의|과|이)?\s*(?:혈관|동맥|정맥|모형|단면|투시|3d|보여|구조)|(?:3d|왼쪽|오른쪽)\s*신장|^신장[?.! ]*$|요관|요로(?:계|의|를|가|\s*(?:단면|전체|구조|보여|3d|실험실|$))|수분\s*실험실|\b(?:kidneys?|renal (?:pelvis|arter(?:y|ies)|veins?|vessels?|lab|anatomy)|bladder|urinary tract|ureters?|ureteric jets?)\b/;
  function renalOptions(text, keep) {
    if (renalStudy.test(text)) return { mode: 2, tab: 2 };
    const jet = /요관\s*(?:분출|제트)|\bureter(?:ic|al)? jet/.test(text);
    const mode = jet
      ? 2
      : /시상|측면|옆면|앞벽|벽\s*두께|sagittal|wall thickness/.test(text)
        ? 3
        : /요로|urinary tract|(?:신장|콩팥).{0,10}방광|kidneys?.{0,12}bladder/.test(text)
          ? 0
          : /방광|bladder/.test(text)
            ? 2
            : /요관|ureters?/.test(text)
              ? 0
              : 1;
    return { mode, tab: keep && mode >= 2 ? 1 : 0, jet };
  }
  const gaitView =
    /걸음걸이|보행로(?:에서|의)?\s*(?:걷|보행|걸음)|(?:걷기?|보행|걸을\s*때)\s*(?:중\s*)?(?:제동|추진)(?:력|하는|할)|\b(?:grf|walking (?:braking|propulsion))\b|보행\s*(?:주기|동작|자세|실험실|3d)|3d\s*(?:보행|걷기?)|걷(?:는|기)\s*(?:모습|동작|자세|애니메이션|3d)|근전도|지면\s*반력|(?:발목|고관절|무릎)\s*(?:각도|굽힘)|\b(?:gait(?: cycle| lab)?|walking (?:cycle|motion|animation)|walk(?:ing)? in 3d|3d walk(?:ing)?|emg|ground reaction forces?|(?:knee|ankle|hip) (?:angles?|flexion))\b/;
  // Leave ordinary cycling on the world clock. A mechanics query can
  // open a second laboratory with wider power coverage and no clock edit.
  function pedalingView(text) {
    const explicit =
      /페달(?:링)?\s*(?:동작|운동|실험실|모션|궤적|분석)|\bpedal(?:l?ing)? (?:lab|experiment|mechanics|motion|trajectory)\b/.test(
        text,
      );
    const bike =
      /자전거|사이클|바이크|에르고미터|에르고메터|페달|\b(?:bik(?:e|ing)|bicycle|cycling|stationary cycle|cycle ergometer|ergometer|pedal(?:l?ing)?)\b/.test(
        text,
      );
    if (
      !explicit &&
      (!bike ||
        !/무릎|모멘트|토크|페달\s*궤적|(?:자전거|사이클|바이크|에르고미터)\s*(?:실험실|동작|모션|자세)|\b(?:knee|torque|crank|pedal motion|cycling (?:lab|mechanics|motion)|bike lab)\b/.test(
          text,
        ))
    )
      return null;
    const side = /오른|우측|\bright\b/.test(text) ? 0 : 1;
    if (
      /통증|아프|아파|다치|다쳤|다침|손상|찢어|염증|관절\s*힘|접촉력|반력|근전도|저항력|부하량|내부\s*모멘트|internal moment|외전|내전|무릎\s*회전|(?:고관절|발목)\s*각도|서서|\b(?:hurt\w*|pain\w*|force\w*|contact|emg|standing|rotation|abduction|adduction|injur\w*|(?:ankle|hip) angles?)\b/.test(
        text,
      )
    )
      return false;
    if (!side && /모멘트|토크|\b(?:torque|moment)\b/.test(text)) return false;
    return { side };
  }
  const runAction = new RegExp(actions.find(([kind]) => kind === 'run')[1].source);
  function runningOptions(text, speed, wind) {
    return {
      speed,
      wind,
      joint: /고관절|\bhip\b/.test(text) ? 0 : /발목|\bankle\b/.test(text) ? 2 : 1,
      side: /왼(?:쪽|발|다리)|좌측|\bleft\b/.test(text) ? 1 : 0,
      tab: /관절각\s*(?:입력|파일)|\b(?:csv|observations?)\b/.test(text) ? 1 : 0,
    };
  }
  function gaitOptions(text, speed) {
    const angle = /관절각|무릎|발목|고관절|angles?|\b(?:knee|ankle|hip) (?:angles?|flexion)\b/.test(text);
    const side = /왼(?:쪽|발|다리)|좌측|\bleft\b/.test(text) ? 1 : 0;
    const axis =
      /제동|추진|앞뒤|전후(?:방)?\s*(?:힘|지면)|\b(?:braking|propulsion|fore[- ]?aft|anteroposterior)\b/.test(text)
        ? 1
        : /좌우|안팎|내외측|\b(?:medio[- ]?lateral|lateral force|lateral ground)\b/.test(text)
          ? 2
          : 0;
    const tab = /지면\s*반력|ground reaction|\bgrf\b/.test(text) || axis ? 2 : angle ? 1 : 0;
    const site = /가자미근|넙치근|\bsoleus\b/.test(text)
      ? 'FJ1437'
      : /내측광근|안쪽넓은근|vastus medialis/.test(text)
        ? 'FJ1443'
        : /대둔근|큰볼기근|gluteus maximus/.test(text)
          ? 'FJ1418'
          : /중둔근|중간볼기근|gluteus medius/.test(text)
            ? 'FJ1419'
            : null;
    const treadmill = /트레드밀|러닝머신|런닝머신|\btreadmill\b/.test(text);
    const overground = /보행로|평지\s*통로|\boverground\b|\bwalkway\b/.test(text);
    const fast = /빠르|빠른|빨리|\b(?:fast|brisk)\b/.test(text);
    const normal = /보통\s*걸음|편한\s*속도|편하게|\bcomfortable\b/.test(text);
    const needsWalkway = !!(axis || site || overground);
    const needsBelt =
      treadmill ||
      (tab === 0 && (side === 1 || /외측광근|가쪽넓은근|vastus lateralis|외측두|lateral gastro/.test(text)));
    if (needsWalkway && needsBelt) return null;
    const pace = needsBelt || speed != null ? null : fast ? 'C5' : normal ? 'C4' : null;
    const source = needsBelt ? 'belt' : needsWalkway || pace ? 'walkway' : null;
    return {
      speed,
      tab,
      axis,
      side,
      source,
      site,
      pace,
      joint: /발목|ankle/.test(text) ? 2 : /고관절|\bhip\b/.test(text) ? 0 : 1,
      muscle: /전경골|앞정강|tibialis/.test(text)
        ? 0
        : /대퇴직|rectus femoris/.test(text)
          ? 2
          : /외측두|lateral gastro/.test(text)
            ? 5
            : /비복|장딴지|gastrocnemius/.test(text)
              ? 3
              : /반건양|semitendinosus/.test(text)
                ? 4
                : 1,
    };
  }
  const gastricView =
    /(?:3d\s*(?:위장?|소화)|위장?\s*3d|(?<![가-힣])위(?:가|의|를|는|장|에서)?\s*(?:어떻게\s*)?(?:소화|움직|팽창|수축|배출|단면|속\s*보여|보여)|소화\s*(?:과정|모습|3d)|연동\s*운동|\b(?:stomach in 3d|3d stomach|stomach (?:contraction|motion|section)|gastric (?:emptying|motility)|show (?:me )?(?:(?:the|my) )?(?:stomach|digestion)|digestion in 3d)\b)/;
  const solution =
    /포도당\s*(?:음료|용액|물)|탄수화물\s*(?:음료|용액)|\b(?:glucose|carb(?:ohydrate)?)\s+(?:drink|solution)\b/;
  const beatView =
    /좌\s*심실|심장(?:의)?\s*(?:한\s*번의\s*)?(?:단면|박동|움직임)|(?:3d\s*심장|심장\s*3d)|\b(?:left ventricle|left ventricular (?:section|motion|volume)|beating heart|heart(?:\s*beat| in 3d| section)|3d heart|how (?:my |the )?heart beats)\b/;
  const focusWords = [
    ['stroke', beatView],
    ['tidal', lungView],
    ['gut', gastricView],
    ['gut', /위장?\s*(?:탄수화물\s*잔량|잔량)|남은\s*탄수화물|\bgut carbohydrate\b/],
    ['glucose', /혈당|포도당(?!\s*(?:음료|용액|물))|\b(?:glucose(?!\s+(?:drink|solution))|blood sugar)\b/],
    ['sbp', /수축기\s*(?:혈?압)?|최고\s*혈압|혈압|\b(?:sbp|bp|blood pressure|systolic pressure)\b/],
    ['stroke', /(?:1|일)\s*회\s*(?:심)?박출량|\bstroke volume\b/],
    ['o2Pulse', /산소\s*맥|산소\s*펄스|\b(?:oxygen|o2)\s*pulse\b/],
    ['hr', /심박(?!출량)|맥박|심장|heart rate|pulse|bpm/],
    [
      'tidal',
      /(?:일\s*회|한\s*번(?:의)?)\s*(?:호흡량|환기량)|호흡\s*깊이|숨(?:의)?\s*깊이|\b(?:tidal volume|breath depth|air per breath)\b/,
    ],
    ['ventilation', /(?:분당\s*)?(?:환기량|호흡량)|\b(?:minute ventilation|ventilation)\b/],
    ['breaths', /호흡|숨|breath/],
    ['retained', renalView],
    ['diuresis', /요당|당분\s*비율|소변|배뇨|이뇨|쉬를|\b(?:urine|diuresis)\b/],
    ['retained', /수분\s*(?:순변화|잔량)|남은\s*(?:물|수분)|net water|retained water/],
    ['water', /수분|탈수|hydration|fluid balance/],
    ['sweatRate', /발한(?:율|률|\s*속도)|땀(?:이)?\s*(?:나는\s*)?속도|시간당\s*땀|sweat(?:ing)?\s*rate/],
    ['sweat', /발한량|땀|sweat/],
    ['evap', /열\s*균형|증발\s*(?:필요|요구)|냉각\s*필요|heat balance|cooling demand/],
    ['ceiling', /증발\s*(?:한도|한계)|냉각\s*한도|cooling limit|evaporative capacity/],
    ['insulin', /인슐린|insulin/],
    ['flow', /심박출량|cardiac output/],
    ['energy', /칼로리|소모|열량|kcal|calories/],
    ['pressure', /졸림|졸려|피로|수면압|tired|sleep pressure/],
    ['caffeine', /카페인.*(?:남|농도)|caffeine level/],
    ['oxygen', /산소|oxygen|vo2/],
    [
      'stepRate',
      /분당\s*(?:몇\s*)?(?:보|걸음)|(?:달리기|보행)\s*(?:빈도|케이던스)|\b(?:step rate|(?:walking|running) cadence|steps (?:a|per) min(?:ute)?)\b/,
    ],
    ['steps', /걸음(?:\s*수)?|몇\s*보(?!여)|\bstep(?:s| count)\b/],
  ];
  function fail(error) {
    return { ok: false, error, events: [] };
  }
  const clockPattern = /(?<!\d)(오전|오후|아침|저녁|밤|새벽|점심)?\s*(\d{1,2})\s*(?::(\d{2})|시(?!간|속)(?:\s*(\d{1,2})\s*분)?|(?=\s*(?:am|pm)\b))\s*(am|pm)?/g;
  // Home can put an explicit wall clock before a route. Match the same
  // Korean and English hours as the body, without advancing the global lexer.
  const clockPrefix = new RegExp('^' + clockPattern.source);
  const voidAfterClock = new RegExp(
    '((?:' + clockPattern.source + '|정오|자정)\\s*(?:에\\s*)?)소변(?=\\s*(?:[?!.,]|$))',
    'gu',
  );
  function leadingTime(text) {
    const m = clockPrefix.exec(text);
    if (m) {
      if (m[1] && m[5]) throw new RangeError('time');
      return { at: clock(m), length: m[0].trimEnd().length };
    }
    const word = /^(정오|자정|noon\b|midnight\b)/.exec(text);
    return word ? { at: /자정|midnight/.test(word[0]) ? 0 : 720, length: word[0].length } : null;
  }
  function clock(m) {
    const ap = m[1] || m[5] || '',
      hr = Number(m[2]),
      min = Number(m[3] || m[4] || 0);
    if (hr > 23 || min > 59 || (ap && (hr > 12 || !hr))) throw new RangeError('time');
    const h = ap ? (hr % 12) + (/오후|저녁|밤|pm|점심/.test(ap) && !(hr === 12 && ap === '밤') ? 12 : 0) : hr;
    return h * 60 + min;
  }
  const exposure = (kind) => kind === 'heat' || kind === 'wind';
  function directedFlow(text, values) {
    if (/옆\s*바람|측풍|횡풍|\bcross[- ]?winds?\b/.test(text)) throw new RangeError('windSpeed');
    const conditions = /(?:맞|앞|뒷|뒤)\s*바람|역풍|순풍|무풍|\b(?:head[- ]?winds?|tail[- ]?winds?|still air)\b/g;
    for (const m of text.matchAll(conditions)) {
      const i = m.index,
        j = i + m[0].length;
      if (/무풍|still/.test(m[0])) {
        values.push({ type: 'wind', value: 0, i, j });
        continue;
      }
      // One adjacent air-speed quantity, in either language and order.
      const candidates = values.filter(
        (q) =>
          q.type === 'air' &&
          ((q.j <= i && /^\s*(?:의\s*)?$/.test(text.slice(q.j, i))) ||
            (q.i >= j && /^\s*(?:이|은|는|의|으로|강도|풍속|of|at|speed)?\s*[:=]?\s*$/.test(text.slice(j, q.i)))),
      );
      if (candidates.length !== 1) throw new RangeError('windSpeed');
      const q = candidates[0];
      q.i = Math.min(i, q.i);
      q.j = Math.max(j, q.j);
      q.type = 'wind';
      if (/뒷|뒤|순풍|tail/.test(m[0]) && q.value) q.value = -q.value;
    }
    if (values.some((q) => q.type === 'wind') && values.some((q) => q.type === 'air'))
      throw new RangeError('windSpeed');
    return values.sort((a, b) => a.i - b.i);
  }
  function quantities(text) {
    const values = [];
    function claim(re, type, read) {
      for (const m of text.matchAll(re)) {
        const i = m.index,
          j = i + m[0].length;
        if (values.some((q) => q.i < j && q.j > i)) continue;
        const value = read(m);
        values.push({ i, j, type, value });
      }
    }
    const n = (m) => Number(m[1]);
    if (stairNoun.test(text)) {
      claim(
        /(\d+(?:\.\d+)?)\s*(?:spm\b|(?:걸음|보|단|칸|steps?)\s*(?:\/\s*(?:분|min(?:ute)?s?\b)|(?:per|a)\s+min(?:ute)?\b))|분당\s*(\d+(?:\.\d+)?)\s*(?:걸음|보|단|칸)/g,
        'spm',
        (m) => Number(m[1] || m[2]),
      );
      claim(
        /(\d+(?:\.\d+)?)\s*(mm\b|cm\b|밀리미터|센티미터)/g,
        'rise',
        (m) => Number(m[1]) * (/cm|센티/.test(m[2]) ? 10 : 1),
      );
    }
    claim(
      /(\d+(?:\.\d+)?)\s*(?:steps?\b|걸음(?!걸이)|보(?=$|[^\p{L}]|를|는|씩|걷|걸|까지|이상|만큼))/gu,
      'steps',
      n,
    );
    claim(
      /(?:상대\s*습도|습도|(?:relative\s+)?humidity|rh)\s*(?:of\s*|[:=]\s*)?(\d+(?:\.\d+)?)\s*%|(\d+(?:\.\d+)?)\s*%\s*(?:상대\s*습도|습도|(?:relative\s+)?humidity|rh)/g,
      'humidity',
      (m) => Number(m[1] || m[2]),
    );
    claim(
      /(?:풍속\s*)?초속\s*(\d+(?:\.\d+)?)\s*(?:미터|m(?![a-z]))?|(\d+(?:\.\d+)?)\s*(?:m\s*\/\s*s(?:ec)?(?![a-z])|미터\s*\/\s*초)/g,
      'air',
      (m) => Number(m[1] || m[2]),
    );
    claim(clockPattern, 'clock', clock);
    claim(/정오|한낮|자정|\b(?:noon|midnight)\b/g, 'clock', (m) => (/자정|midnight/.test(m[0]) ? 0 : 720));
    claim(
      /시속\s*(\d+(?:\.\d+)?)\s*(?:km|킬로(?:미터)?)?|(\d+(?:\.\d+)?)\s*(?:km\s*\/\s*h(?:r)?|kph|kmh|킬로미터\s*매시)/g,
      'speed',
      (m) => Number(m[1] || m[2]),
    );
    claim(/(\d+(?:\.\d+)?)\s*(?:와트|watts?\b|w(?![a-z]))/g, 'watts', n);
    claim(/(\d+(?:\.\d+)?)\s*(?:rpm(?![a-z])|알피엠|회전\s*\/\s*분)|분당\s*(\d+(?:\.\d+)?)\s*회전/g, 'rpm', (m) =>
      Number(m[1] || m[2]),
    );
    claim(
      /(?:경사(?:도)?|오르막|incline|grade|slope)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*%|(\d+(?:\.\d+)?)\s*%\s*(?:경사(?:도)?|오르막|incline|grade|slope|uphill)/g,
      'grade',
      (m) => Number(m[1] || m[2]),
    );
    claim(/(\d+(?:\.\d+)?)\s*(?:km|킬로(?:미터)?)(?!\s*\/|그램)/g, 'km', n);
    claim(
      /(\d+(?:\.\d+)?)\s*(시간|hours?\b|hrs?\b|h\b)(?:\s*(\d+)\s*(?:분|minutes?\b|mins?\b))?|(\d+(?:\.\d+)?)\s*(?:분(?!의|당)|minutes?\b|mins?\b)/g,
      'minutes',
      (m) => (m[4] ? Number(m[4]) : Number(m[1]) * 60 + Number(m[3] || 0)),
    );
    claim(/(\d+(?:\.\d+)?)\s*(?:°\s*c?|도(?!로\s*걷)|celsius|degrees?(?:\s*c)?)\s*/g, 'temp', n);
    claim(
      /(\d+(?:\.\d+)?)\s*(mg|밀리그램|grams?\b|g(?![a-z])|그램|그람|ml|밀리리터|미리|cc|리터|lit(?:er|re)s?|l(?![a-z]))/g,
      'dose',
      (m) => {
        const u = m[2];
        return /^(mg|밀리그램)$/.test(u)
          ? ['mg', n(m)]
          : /^(grams?|g|그램|그람)$/.test(u)
            ? ['g', n(m)]
            : ['ml', n(m) * (/^(리터|lit(?:er|re)s?|l)$/.test(u) ? 1000 : 1)];
      },
    );
    claim(/(\d+(?:\.\d+)?)\s*(?:상자|박스|box(?:es)?\b|packs?\b)/g, 'boxes', n);
    claim(
      /(\d+(?:\.\d+)?)\s*(?=(?:choco[ -]?pies?|bananas?|apples?|oranges?|eggs?|boiled\s+eggs?)\b)/g,
      'pieces',
      n,
    );
    claim(
      /(\d+(?:\.\d+)?)\s*%\s*(?=배뇨|비우|비워|만\s*비|void|pee)|(?:배뇨|방광|void|pee)\s*(?:의\s*)?(\d+(?:\.\d+)?)\s*%/g,
      'fraction',
      (m) => Number(m[1] || m[2]),
    );
    claim(
      /(\d+(?:\.\d+)?)\s*(잔|컵|공기|접시|개|인분|그릇|장|봉지|줄|cups?|bowls?|glass(?:es)?|servings?|slices?|pieces?|rolls?)/g,
      'servings',
      (m) => [m[2], n(m)],
    );
    claim(
      /(?:강도\s*|stress\s*(?:level\s*)?)(\d+(?:\.\d+)?)\s*(?:\/\s*10)?|(\d+(?:\.\d+)?)\s*\/\s*10/g,
      'effort',
      (m) => Number(m[1] || m[2]),
    );
    claim(/(\d+(?:\.\d+)?)\s*mets?\b/g, 'met', n);
    claim(/(?:gi|혈당지수)\s*(\d+(?:\.\d+)?)/g, 'gi', (m) => (n(m) > 1 ? n(m) / 100 : n(m)));
    for (const q of values) {
      if (q.type === 'dose') [q.type, q.value] = q.value;
      if (q.type === 'servings') {
        const [unit, count] = q.value;
        q.type = /잔|컵|cups?|glass(?:es)?/.test(unit) ? 'cups' : 'plates';
        q.value = count;
      }
      if (q.type === 'minutes') {
        const tail = text.slice(q.j);
        const before = text.slice(0, q.i);
        if (
          /^\s*(?:정도\s*)?(?:이?후|뒤|있다가|지나서|later|after\b|from now)/.test(tail) ||
          (/\b(?:after|in|wait(?:\s+for)?)\s*$/.test(before) && !/^\s*(?:of|동안)/.test(tail))
        )
          q.type = 'delay';
      }
    }
    values.sort((a, b) => a.i - b.i);
    // Match each nutrient label at most once. This also handles unpunctuated
    // lists in either order, e.g. '60g carbs 15g fat' or '탄수 60g 지방 15g'.
    const nutrients = Array.from(
      text.matchAll(
        /탄수(?:화물)?|단백질|지방|식이\s*섬유|당류|식품\s*수분|\b(?:carb(?:ohydrate)?s?|protein|fat|sugars?|moisture|(?:dietary\s+)?fib(?:er|re))\b/g,
      ),
    );
    const taken = new Set();
    for (const q of values) {
      if (q.type !== 'g') continue;
      const label = nutrients.find((m) => {
        if (taken.has(m)) return false;
        const end = m.index + m[0].length;
        return end <= q.i
          ? /^\s*[:=]?\s*$/.test(text.slice(end, q.i))
          : m.index >= q.j && /^\s*(?:of\s+)?$/.test(text.slice(q.j, m.index));
      });
      if (!label) continue;
      taken.add(label);
      const key = label[0];
      if (/단백|protein/.test(key)) q.type = 'protein';
      else if (/지방|fat/.test(key)) q.type = 'fat';
      else if (/섬유|fib/.test(key)) q.type = 'fiber';
      else if (/당류|sugar/.test(key)) q.type = 'sugars';
      else if (/수분|moisture/.test(key)) q.type = 'moisture';
    }
    return directedFlow(text, values);
  }

  // Resolve noun phrases before binding time, intensity and named nutrients.
  // A product id selects just the facts. The same mixture can be supplied
  // numerically. Reject ambiguous measures rather than silently choosing one.
  const aliases = [
    ['pie', /(?:오리온\s*)?초코\s*파이(?:\s*정(?=\s|$))?|\b(?:orion\s+)?choco[ -]?pies?\b/g],
    ['rice', /쌀밥|흰\s*밥|백미밥|\b(?:cooked\s+)?(?:white\s+)?rice\b/g],
    ['gimbap', /김밥|\b[kg]im(?:bap|pap)\b/g],
    ['bibimbap', /비빔밥|\bbibimbap\b/g],
    ['ramyeon', /라면|\b(?:ramyeon|ramen|ramyun)\b/g],
    ['potato', /(?:찐\s*)?고구마|\b(?:steamed\s+)?sweet\s+potato(?:es)?\b/g],
    ['bread', /(?:우유\s*)?식빵|\b(?:milk\s+bread|sliced\s+bread|toast)\b/g],
    ['banana', /바나나|\bbananas?\b/g],
    ['apple', /사과|\bapples?\b/g],
    ['juice', /오렌지\s*[쥬주]스|\borange\s+juice\b/g],
    ['orange', /오렌지|\boranges?\b/g],
    ['egg', /(?:삶은\s*)?(?:달걀|계란)|\b(?:boiled\s+)?eggs?\b/g],
    ['milk', /우유|\bmilk\b/g],
    ['cola', /(?:코카\s*)?콜라|\bcola\b/g],
  ];
  const matchFood = (text) =>
    aliases
      .flatMap(([id, re]) =>
        [...text.matchAll(re)].map((m) => ({ id, i: m.index, j: m.index + m[0].length, word: m[0] })),
      )
      .sort((a, b) => a.i - b.i || b.j - a.j);
  // An exact product name can identify an existing plate without
  // implying a new default serving or accepting an ignored qualifier.
  function foodId(name) {
    return matchFood(name).find((hit) => hit.i === 0 && hit.j === name.length)?.id;
  }
  function foodPrefix(text) {
    const hit = matchFood(text)[0];
    return hit?.i === 0 ? hit : null;
  }
  function ingredientsIn(text, values) {
    if (!H.Foods) return [];
    const food = [];
    for (const hit of matchFood(text)) {
      if (hit.i < (food.at(-1)?.j ?? 0)) continue;
      food.push(hit);
    }
    if (!food.length) return [];
    if (
      /무가당|저지방|무지방|제로\s*(?:콜라|음료)|콜라\s*제로|저칼로리|라면\s*(?:사리|면만)|(?:참치|치즈)\s*김밥|(?:딸기|초코|바나나)\s*우유|사과\s*주스|현미\s*쌀밥|\b(?:brown\s+rice|(?:diet|zero)\s+cola|cola\s+zero|(?:low[- ]fat|skim|chocolate|soy|oat|almond)\s+milk|apple\s+juice|fried\s+eggs?)\b/.test(
        text,
      )
    )
      throw new RangeError('food');
    for (const q of values) {
      if (!['g', 'ml', 'cups', 'plates', 'boxes', 'pieces'].includes(q.type)) continue;
      const choices = [];
      for (const foodWord of food) {
        const ahead = q.j <= foodWord.i;
        const gap = ahead ? text.slice(q.j, foodWord.i) : text.slice(foodWord.j, q.i);
        if (ahead ? !/^\s*(?:of\s+)?$/.test(gap) : !/^\s*(?:(?:를|을|은|는|=|:)\s*)?$/.test(gap)) continue;
        const liquid = H.Foods.record(foodWord.id).unit[1] === 'glass';
        if ((q.type === 'cups' || q.type === 'ml') && !liquid) continue;
        const cost = gap.trim() ? 1 : 0;
        const english = /[a-z]/.test(foodWord.word);
        choices.push({ foodWord, cost: cost + (ahead === english ? 0 : 2) });
      }
      choices.sort((a, b) => a.cost - b.cost);
      const item = choices[0]?.foodWord;
      if (!item) continue;
      if (item.value) throw new RangeError('quantity');
      const unit = q.type === 'g' ? 'grams' : q.type === 'ml' ? 'ml' : q.type === 'boxes' ? 'box' : 'portion';
      item.value = H.Foods.entry(item.id, q.value, unit);
      item.assumed = unit !== 'grams' && unit !== 'box';
      item.i = Math.min(q.i, item.i);
      item.j = Math.max(q.j, item.j);
      q.type = 'label';
    }
    return food.map((x) => ({
      i: x.i,
      j: x.j,
      kind: 'meal',
      word: x.word,
      fields: {},
      items: [x.value ?? H.Foods.entry(x.id)],
      assumed: x.assumed ?? true,
    }));
  }
  function mentions(text, values) {
    const candidates = ingredientsIn(text, values);
    for (const [kind, pattern] of actions) {
      for (const m of text.matchAll(pattern)) {
        const i = m.index,
          j = i + m[0].length;
        if (
          kind === 'meal' &&
          /점심/.test(m[0]) &&
          /^(?:에|때)?\s*(?:\d+\s*)?(?:걷|조깅|산책|뛰|달리)/.test(text.slice(j))
        )
          continue;
        if (
          kind === 'coffee' &&
          /카페인|caffeine/.test(m[0]) &&
          /^\s*(?:농도|이\s*(?:얼마|남)|level)/.test(text.slice(j))
        )
          continue;
        if (
          kind === 'meal' &&
          /탄수화물/.test(m[0]) &&
          (/남은\s*$/.test(text.slice(0, i)) || /^\s*잔량/.test(text.slice(j)))
        )
          continue;
        if (kind === 'water' && /수분/.test(m[0]) && /량/.test(text.slice(j, j + 1))) continue;
        candidates.push({ i, j, kind, word: m[0], fields: {} });
      }
    }
    for (const q of values) {
      if (q.type === 'wind')
        candidates.push({ i: q.i, j: q.j, kind: 'wind', word: '', fields: { wind: q.value } });
      if (q.type === 'temp') candidates.push({ i: q.i, j: q.j, kind: 'heat', word: '', fields: {} });
    }
    // A bare step target also describes a level walk, unless the user
    // supplied a different form of exercise.
    const goal = values.find((q) => q.type === 'steps');
    if (goal && !candidates.some((a) => D.events[a.kind].exercise))
      candidates.push({ i: goal.i, j: goal.j, kind: 'walk', word: '', fields: {} });
    candidates.sort((a, b) => a.i - b.i || b.j - a.j);
    const result = [];
    for (const a of candidates) {
      const prev = result.at(-1);
      if (prev && a.i < prev.j) continue;
      if (
        prev?.items &&
        a.items &&
        /^\s*(?:(?:과|와|랑|이랑|하고|에|과\s*함께|와\s*함께|and|plus|with|,|\+)\s*)?$/.test(
          text.slice(prev.j, a.i),
        )
      ) {
        prev.items.push(...a.items);
        prev.assumed ||= a.assumed;
        prev.j = a.j;
        continue;
      }
      if (
        prev &&
        prev.kind === a.kind &&
        a.kind !== 'wind' &&
        !cut.test(text.slice(prev.j, a.i)) &&
        (['meal', 'sleep', 'coffee', 'stress', 'heat', 'lift'].includes(a.kind) || a.i - prev.j < 4)
      ) {
        if (prev.items && a.items) throw new RangeError('quantity');
        if (a.items) {
          prev.items = a.items;
          prev.assumed = a.assumed;
        }
        prev.word += ' ' + a.word;
        prev.j = a.j;
      } else result.push(a);
    }
    return result;
  }
  // A time that introduces another event is a delay. At the end of a
  // question about a metric it can instead specify when to read the trace.
  function readout(text, tokens, values, inspectBody) {
    const last = tokens.at(-1);
    if (!last || last.kind === 'sleep') return null;
    // A trailing rest/readout after eating is measured from completion.
    // Bare "쉬" means rest here. "쉬를 하다" creates a separate void.
    const tailDelay = values.findLast((q) => q.type === 'delay' && q.i >= last.j);
    // A delay attached directly to an English void verb schedules
    // that void even if a camera or metric follows. Keep a separate
    // clause ("pee, then 30 minutes later ...") as an observation.
    if (
      last.kind === 'void' &&
      tailDelay &&
      /^(?:void(?:ed|ing)?|pee(?:d|ing)?|urinat(?:e|ed|ing))$/.test(last.word) &&
      /^\s*(?:\d+(?:\.\d+)?\s*%\s*)?(?:after|in)?\s*$/.test(text.slice(last.j, tailDelay.i)) &&
      (/\b(?:after|in)\s*$/.test(text.slice(0, tailDelay.i)) ||
        /^\s*(?:later|from now)\b/.test(text.slice(tailDelay.j)))
    )
      return null;
    const restAfterIntake =
      ['meal', 'water', 'coffee'].includes(last.kind) &&
      tailDelay &&
      /^\s*(?:(?:이?후|뒤)(?:에)?\s*(?:쉬(?:기|고|다|어|었(?:다가|어)?)?|휴식|(?:몸의?\s*)?상태|어떻게\s*(?:돼|되나|될까))|later\s+(?:rest|at rest))\s*[.!?]*$/u.test(
        text.slice(tailDelay.j),
      );
    // The body camera is an observation too. A final delay belongs
    // to this readout even if no numeric metric was named.
    const wait = tailDelay && /\bwait(?:\s+for)?\s*$/.test(text.slice(0, tailDelay.i));
    if (!inspectBody && !wait && !restAfterIntake && !focusWords.some(([, pattern]) => pattern.test(text)))
      return null;
    const asksMetric = (s) => focusWords.some(([, pattern]) => pattern.test(s));
    // A reading after a completed clause has its own clock. In
    // "물을 마시고 9시에 소변량", moving the drink to 9 changes both
    // its timing and the answer. "물을 9시에 마시면" still times the drink.
    const wall = values.findLast((v) => v.type === 'clock' && v.i >= last.j);
    if (
      wall &&
      /(?:고|후에?|뒤에?|다음에?|[;,]|\bthen)\s*$/.test(text.slice(0, wall.i)) &&
      (inspectBody || asksMetric(text.slice(wall.j)))
    ) {
      if (values.some((v) => v !== wall && (v.type === 'clock' || v.type === 'delay') && v.i > wall.i))
        throw new RangeError('time');
      values.splice(values.indexOf(wall), 1);
      return { clock: wall.value };
    }
    const first = values.find((v) => v.type === 'delay');
    const leading =
      first &&
      first.j <= last.i &&
      tokens.length === 1 &&
      asksMetric(text.slice(0, first.i)) &&
      /^\s*after\b/.test(text.slice(first.j));
    const q = leading ? first : values.findLast((v) => v.type === 'delay' || v.type === 'minutes');
    if (!q) return null;
    const before = text.slice(0, q.i),
      tail = text.slice(q.j);
    const exercise = D.events[last.kind].exercise || exposure(last.kind) || last.kind === 'stress';
    if (
      exercise &&
      q.type === 'minutes' &&
      ((/\bafter\s*$/.test(before) && /^\s*of\b/.test(tail)) ||
        (/^\s*(?:이?후|뒤)/.test(text.slice(last.j)) && q.j <= last.i))
    )
      return { extra: 0 };
    const postMeal = last.word.includes('식후') && q.i >= last.j && q.type === 'minutes';
    if (!leading && !(q.i >= last.j && (q.type === 'delay' || postMeal))) return null;
    if (values.some((v) => v !== q && v.type === 'delay' && v.i > last.j)) throw new RangeError('time');
    if (!Number.isInteger(q.value) || q.value < 0 || q.value > 1440) throw new RangeError('time');
    const earlier = values.some((v) => v !== q && v.type === 'minutes' && v.i >= (tokens.at(-2)?.j ?? 0));
    if (exercise && !earlier && !leading) {
      q.type = 'minutes';
      return { extra: 0 };
    }
    values.splice(values.indexOf(q), 1);
    return { extra: q.value, origin: q.origin };
  }
  function bind(text, tokens, values) {
    const accepts = {
      g: ['meal'],
      gi: ['meal'],
      protein: ['meal'],
      fat: ['meal'],
      fiber: ['meal'],
      sugars: ['meal'],
      moisture: ['meal'],
      fraction: ['void'],
      boxes: [],
      pieces: [],
      plates: ['meal'],
      cups: ['coffee', 'water'],
      ml: ['water'],
      mg: ['coffee'],
      sip: ['coffee', 'water'],
      eating: ['meal'],
      spm: ['stairs'],
      rise: ['stairs'],
      steps: ['walk', 'run', 'stairs'],
      speed: ['walk', 'run', 'cycle'],
      watts: ['cycle'],
      rpm: ['cycle'],
      grade: ['walk', 'run'],
      km: ['walk', 'run', 'cycle'],
      effort: ['stress'],
      met: ['lift'],
      temp: ['heat'],
      humidity: ['heat'],
      air: ['heat'],
      minutes: ['walk', 'run', 'cycle', 'stairs', 'lift', 'stress', 'sleep', 'heat', 'wind'],
    };
    for (const q of values) {
      if (q.type === 'label' || q.type === 'wind') continue;
      if (
        q.type === 'minutes' &&
        (/^\s*(?:쉬고|쉬었다|휴식|rest)/.test(text.slice(q.j)) ||
          /(?:휴식|rest(?: for)?)\s*$/.test(text.slice(0, q.i)))
      ) {
        const next = tokens.find((a) => a.i >= q.j);
        if (next) {
          if (next.fields.delay != null) throw new RangeError('time');
          next.fields.delay = q.value;
        }
        continue;
      }
      // Bare intervals can belong to a later activity. Bind only explicit
      // eating / drinking windows and leave "after" and "later" intact.
      const preceding = tokens.findLast((a) => a.j <= q.i);
      const consumption =
        /^\s*(?:에\s*걸쳐|동안\s*(?:천천히\s*)?(?:먹|섭취|식사|마[시신셔실]))/.test(text.slice(q.j)) ||
        /(?:먹는\s*시간|식사\s*시간|meal duration|\bover)\s*$/.test(text.slice(0, q.i));
      if (q.type === 'minutes' && preceding?.kind === 'meal' && consumption) q.type = 'eating';
      if (
        q.type === 'minutes' &&
        tokens.some((a) => a.items && a.i >= q.j && /^\s*(?:동안|에\s*걸쳐)\s*$/.test(text.slice(q.j, a.i)))
      )
        q.type = 'eating';
      if (q.type === 'minutes') {
        const next = tokens.find((a) => a.i >= q.j);
        const before = text.slice(0, q.i),
          after = text.slice(q.j);
        const prefix = /^\s*(?:에\s*걸쳐|동안)\s*(?:천천히\s*)?$/.test(text.slice(q.j, next?.i));
        if (next && accepts.sip.includes(next.kind) && prefix) q.drink = next;
        else if (
          accepts.sip.includes(preceding?.kind) &&
          (/^\s*(?:에\s*걸쳐|동안\s*(?:(?:나눠(?:서)?|나누어|천천히)\s*)*마[시신셔실])/.test(after) ||
            /\bover\s*$/.test(before) ||
            (/\bfor\s*$/.test(before) && !next && /^\s*(?:$|[.,?]|and then|then)/.test(after)))
        )
          q.drink = preceding;
        if (q.drink) q.type = 'sip';
      }
      if (q.type === 'delay') {
        const prior = tokens.findLast((a) => a.j <= q.i);
        if (
          prior &&
          (D.events[prior.kind].duration || prior.kind === 'sleep') &&
          prior.fields.minutes == null &&
          /^\s*(?:(?:기|다|다가|운동|운동을|를|을)\s*)?$/.test(text.slice(prior.j, q.i))
        ) {
          q.type = 'minutes';
        }
      }
      const time = q.type === 'clock' || q.type === 'delay';
      const options = [];
      for (const a of tokens) {
        if (q.drink && q.drink !== a) continue;
        if (time ? a.kind === 'sleep' : !accepts[q.type]?.includes(a.kind)) continue;
        const behind = a.j <= q.i;
        const gap = behind ? text.slice(a.j, q.i) : text.slice(q.j, a.i);
        let cost = gap.length + (cut.test(gap) ? 100 : 0);
        if (time) {
          // A determinate clock or delay normally introduces the next action.
          cost += behind ? 50 : 0;
          if (!behind && q.type === 'delay') cost -= 100;
          if (exposure(a.kind) && !behind && /^\s*(?:뒤|후)?\s*$/.test(gap)) cost -= 1;
        } else {
          if (Object.hasOwn(a.fields, q.type)) cost += 35;
          if (
            a.kind === 'stairs' &&
            behind &&
            q.type === 'minutes' &&
            /(?:오르기|올라가기|내리기|내려가기|상행|하행)\s*$/.test(gap) &&
            !cut.test(gap)
          )
            cost -= 14;
          if (
            behind &&
            q.type === 'minutes' &&
            (/^\s*for\s*$/.test(gap) ||
              (D.events[a.kind].exercise && /\bfor\s*$/.test(gap) && !cut.test(gap)))
          )
            cost -= 24;
          if (
            a.kind === 'wind' &&
            q.type === 'minutes' &&
            !behind &&
            !cut.test(gap) &&
            tokens.some((b) => D.events[b.kind].exercise && b.j <= q.i && !cut.test(text.slice(b.j, q.i)))
          )
            cost += 24;
          if (
            exposure(a.kind) &&
            q.type === 'minutes' &&
            tokens.some((b) => D.events[b.kind].exercise && b.i >= q.j && b.i - q.j < 12)
          )
            cost += 20;
          if (
            behind &&
            /(?:하고|후|다음|며|뒤|자고|고|나서|이어서|서)\s*$/.test(text.slice(Math.max(0, a.j - 2), q.i))
          )
            cost += 35;
          if (!behind && q.type === 'minutes' && timing.test(gap)) cost += 30;
        }
        options.push({ a, cost });
      }
      options.sort((a, b) => a.cost - b.cost);
      let token = options[0]?.a;
      if (!token) throw new RangeError('quantity');
      if (Object.hasOwn(token.fields, q.type)) throw new RangeError('quantity');
      token.fields[q.type] = q.value;
      if (q.origin) token.origin = q.origin;
    }
  }

  function build(a, at, context, height) {
    const { fields: f, word } = a;
    const stationary =
      /실내|스피닝|stationary|exercise bike|indoor/.test(context) && f.speed == null && f.km == null;
    const power =
      a.kind === 'cycle' && (f.watts != null || stationary || /에르고미터|에르고메터|ergometer/.test(word));
    if (f.rpm != null && f.watts == null) throw new RangeError('wattsRequired');
    if (power && (f.speed != null || f.km != null)) throw new RangeError('cycleUnits');
    const kind = power ? 'ergometer' : a.kind,
      spec = D.events[kind];
    const assumptions = [];
    const drink = kind === 'meal' && solution.test(word);
    let duration = f.minutes,
      amount;
    const hard = /격렬|세게|강하|고강도|빡세|전력|빠르|빠른|빨리|속보|brisk|fast|intense|hard|vigorous/.test(
      context,
    );
    const easy = /느리|천천히|가볍|가벼|살살|저강도|산책|조깅|easy|slow|stroll|jog|light/.test(context);
    if (kind === 'stairs') {
      const direction = stairWay(context, assumptions);
      if (f.rise == null) assumptions.push('rise');
      amount = f.spm ?? (f.steps != null && duration ? f.steps / duration : undefined);
      if (amount == null) {
        assumptions.push('amount');
        amount = hard ? 120 : easy ? 60 : spec.value;
      }
      if (f.steps != null) {
        if (duration == null) duration = f.steps / amount;
        if (f.steps !== amount * duration || !Number.isInteger(duration)) throw new RangeError('stairs');
      }
      if (duration == null) assumptions.push('duration');
      return { event: D.makeEvent(kind, at, { amount, duration, rise: f.rise, direction }), assumptions };
    }
    if (spec.exercise) {
      amount = f.watts ?? f.speed ?? f.met;
      if (f.km != null) {
        if (kind === 'lift' || f.km <= 0) throw new RangeError('quantity');
        if (duration != null) {
          const derived = (60 * f.km) / duration;
          if (amount != null && Math.abs(amount - derived) > 0.1) throw new RangeError('quantity');
          amount = derived;
        }
      }
      if (amount == null) {
        assumptions.push('amount');
        const speeds = { walk: [3.6, 6], run: [7.5, 12], cycle: [14, 25], ergometer: [60, 150], lift: [3.5, 7] };
        amount = hard ? speeds[kind][1] : easy ? speeds[kind][0] : spec.value;
      }
      if (f.steps != null) {
        if (f.minutes != null || f.km != null || f.grade) throw new RangeError('stepGoal');
        duration = D.stepMinutes(kind, f.steps, amount, height);
      }
      if (duration == null && f.km != null) duration = Math.round((60 * f.km) / amount);
    } else if (kind === 'void') {
      amount = f.fraction;
    } else if (kind === 'meal' && a.items) {
      if (['g', 'plates', 'protein', 'fat', 'fiber', 'moisture', 'sugars'].some((k) => f[k] != null))
        throw new RangeError('recipe');
      if (a.assumed) assumptions.push('portion');
      if (f.eating == null) assumptions.push('duration');
      if (f.gi == null) assumptions.push('gi');
      return { event: D.makeEvent(kind, at, H.Foods.meal(a.items, f.eating, f.gi)), assumptions };
    } else if (kind === 'meal') {
      if (
        f.g == null &&
        f.plates == null &&
        [...Object.keys(D.ingredients), 'sugars', 'moisture'].some((k) => f[k] != null) &&
        !/바나나|식빵|샌드위치|고구마|라면|김밥|밥|rice|banana|toast|sandwich/.test(word)
      )
        throw new RangeError('carbs');
      if (f.g == null && /^(?:간식|snacks?)$/.test(word)) throw new RangeError('carbs');
      let portion = 60;
      if (/바나나|banana/.test(word)) portion = 25;
      else if (/식빵|toast/.test(word)) portion = 15;
      else if (/샌드위치|sandwich/.test(word)) portion = 40;
      else if (/고구마/.test(word)) portion = 30;
      else if (/라면/.test(word)) portion = 80;
      else if (/김밥/.test(word)) portion = 65;
      if (f.g != null && f.plates != null) throw new RangeError('quantity');
      if (drink && f.g == null) throw new RangeError('drink');
      if (f.g != null && !drink && !/탄수|carb/.test(word)) throw new RangeError('carbs');
      amount = f.g ?? (f.plates ?? 1) * portion;
      if (f.g == null) assumptions.push('portion');
      if (!drink && f.gi == null) assumptions.push('gi');
      duration = f.eating;
      if (drink && duration == null) assumptions.push('duration');
    } else if (kind === 'sleep') {
      if (f.minutes == null) throw new RangeError('sleepHours');
      amount = f.minutes / 60;
      duration = undefined;
    } else if (kind === 'coffee' || kind === 'water') {
      duration = f.sip;
      if (f.cups != null && (f.mg != null || f.ml != null)) throw new RangeError('quantity');
      amount = f.mg ?? f.ml;
      if (amount == null) {
        amount = (f.cups ?? 1) * (kind === 'water' ? 250 : /espresso|에스프레소/.test(word) ? 65 : 100);
        assumptions.push('portion');
      }
    } else if (kind === 'heat') amount = f.temp;
    else if (kind === 'wind') amount = f.wind;
    else if (kind === 'stress')
      amount = f.effort ?? (/극심|매우|심한|강한|심하게|severe|very/.test(context) ? 8 : undefined);
    if (amount == null) assumptions.push('amount');
    if (spec.duration && duration == null) assumptions.push('duration');
    const event = D.makeEvent(kind, at, {
      amount,
      duration,
      gi: f.gi,
      drinkRate: drink ? D.drinkRate.value : undefined,
      grade: f.grade,
      rpm: f.rpm,
      humidity: f.humidity,
      air: f.air,
      protein: f.protein,
      fat: f.fat,
      fiber: f.fiber,
      sugars: f.sugars,
      moisture: f.moisture,
    });
    return { event, assumptions };
  }

  // Recognize bounded sequences before quantity binding, and hand the
  // final night back to the ordinary grammar as a single duration. All
  // numeric input outside this clause is still checked by the parser.
  function nightsClause(text) {
    let count = 0,
      earlier,
      last;
    const build = (values) => {
      if (++count > 1) throw new RangeError('sleepCount');
      D.sleepSeries(values);
      last = values.at(-1);
      if (values.length > 1) earlier = values.slice(0, -1);
      return ' 수면 ' + values.at(-1) + '시간, ';
    };
    const repeat = (n, h) => {
      const days = Number(n);
      if (!Number.isInteger(days) || days < 1 || days > D.maxNights) throw new RangeError('sleepLog');
      return build(Array(days).fill(Number(h)));
    };
    text = text.replace(
      /(?:수면\s*기록|\bsleep\s*log)\s*[:=]?\s*(\d+(?:\.\d+)?(?:\s*[,/]\s*\d+(?:\.\d+)?)+)\s*(?:시간|h(?:ours?)?\b)/g,
      (_, series) => build(series.split(/[,/]/).map(Number)),
    );
    text = text.replace(/(?<![가-힣])(?:일주일|한\s*주)(?:간|\s*동안)?(?=\s*(?:매일|하루|\d))/g, '7일간 ');
    text = text.replace(
      /(?<![\d.])(?:매일\s*)?(\d+(?:\.\d+)?)\s*시간씩\s*(\d+)\s*(?:일(?:간|\s*동안|\s*연속)?|밤|박)\s*(?:잠을\s*)?(?:잤|잔다|자고|자면|자서|잔|수면)/g,
      (_, hours, days) => repeat(days, hours),
    );
    text = text.replace(
      /(?<![\d.])(?:지난\s*|최근\s*)?(\d+)\s*(?:일(?:간|\s*동안|\s*연속)|밤(?:\s*동안)?|박(?:\s*동안)?)\s*(?:매일\s*밤|매일|매번|하루(?:에)?)?\s*(?:수면\s*)?(\d+(?:\.\d+)?)\s*시간\s*(?:(\d+)\s*분\s*)?(?:씩\s*)?(?:잠을\s*)?(?:잤|잔다|자고|자면|자서|잔|수면)/g,
      (_, days, hours, minutes = '0') => {
        if (+minutes >= 60 || (+minutes > 0 && hours.includes('.'))) throw new RangeError('sleepLog');
        return repeat(days, +hours + +minutes / 60);
      },
    );
    text = text.replace(
      /\b(?:sleep|slept|sleeping)\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\s+(?:(?:a night|per night|each night|nightly)\s+)?for\s+(?:the (?:last|past) )?(\d+)\s+(?:nights?|days?)\b/g,
      (_, hours, days) => repeat(days, hours),
    );
    text = text.replace(
      /\b(?:for\s+)?(?:the (?:past|last) )?(\d+)\s+nights?,?\s+(?:i\s+)?(?:slept|sleep|sleeping)\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/g,
      (_, days, hours) => repeat(days, hours),
    );
    return { text, earlier, last };
  }

  // A requested view is independent of the action stream. Remove the view
  // phrase before scanning tokens so "meal model" does not invent a meal.
  function pathwayView(text) {
    const specimen =
      /(?:(?:소변|요당)\s*)?검체\s*추적|(?:소변|요당)\s*(?:생성\s*)?추적|사구체\s*(?:확대|보기|3d)|\b(?:trace (?:a |the |my )?(?:urine )?(?:sample|specimen)|specimen (?:trace|tracing)|3d glomerulus)\b/;
    if (specimen.test(text))
      return { cleaned: text.replace(specimen, ' ').replace(/3d/g, ' '), panel: { key: 'bladder', trace: true } };
    const views = [
      [
        2,
        /(?:식후\s*)?(?:포도당|혈당|식사)\s*(?:센서\s*)?(?:학습|예측)\s*(?:모델|모형|실험|성능|비교)|(?:식후\s*)?혈당\s*학습|\b(?:meal|glucose) (?:model|learning|forecast|prediction)(?: comparison| study)?\b/,
      ],
      [
        3,
        /(?:표지\s*포도당|포도당\s*(?:음료\s*)?추적자|포도당\s*(?:혈중\s*)?유입\s*실험)(?:\s*(?:실험|연구))?|\b(?:glucose tracer|tracer experiment|glucose appearance study)\b/,
      ],
      [1, /(?:신장|콩팥|요당)\s*(?:초기\s*)?설정|\b(?:kidney|urine glucose|renal) settings\b/],
      [
        0,
        /요당(?:의)?\s*(?:농도|시뮬(?:레이션)?|실험실|경로|변화)|소변\s*속\s*(?:포도당|당분)|\b(?:urinary glucose|glucose in (?:the )?urine|urine glucose)(?: lab| concentration)?\b/,
        'bladder',
      ],
      [
        0,
        /(?:포도당|혈당)(?:이|의)?\s*(?:이동(?:하는)?\s*)?(?:경로|흐름|이동|3d|실험실)|3d(?:로)?\s*(?:포도당|혈당)\s*(?:변화|이동)?|(?:몸속|내부)\s*시뮬(?:레이션)?|\b(?:glucose pathways?|glucose transport|trace glucose|glucose flow|3d glucose)\b/,
      ],
    ];
    for (const [tab, pattern, key] of views)
      if (pattern.test(text))
        return {
          cleaned: text.replace(pattern, ' ').replace(/3d/g, ' '),
          panel: key ? { tab, key } : { tab },
        };
    return null;
  }

  // Consume only an explicit sensor request. Parse the remaining meal with
  // the normal nutrition grammar, never using glucose numbers as a dose.
  function sensorRequest(input, options) {
    input = input.replace(/\s+/g, ' ');
    const view =
      /(?:식후\s*)?(?:(?:연속\s*)?혈당\s*(?:센서)?|센서|cgm)\s*(?:변화\s*)?(?:예측|전망)(?:\s*비교)?(?:을|를)?\s*(?:보여\s*줘|해\s*줘|열어\s*줘|해봐)?|\b(?:post[- ]?meal\s+)?(?:cgm|sensor|glucose)\s+(?:forecast|prediction)s?\b|\b(?:predict|forecast)\s+(?:my\s+)?(?:post[- ]?meal\s+)?(?:glucose|cgm)\b/giu;
    if (options.sensorParsed || !view.test(input)) return null;
    let cleaned = input.toLowerCase().replace(view, ' ');
    if (/mmol|(?:mg|밀리그램)\s*(?:\/|per\s+)(?!\s*dl\b)/i.test(cleaned)) return fail('sensor');
    let baseline,
      trouble = false;
    const observations = [];
    const badSuffix = (tail) =>
      /^[a-z]|^\.\d|^\s*(?:%|‰|그램|밀리|kg\b|kcal\b|mg\b|m[mgl]\b|g\b|mol|µ|μ)/i.test(tail);
    const add = (at, y) => {
      if (at < 0 || at > 30 || y < 20 || y > 600 || observations.some((p) => p.minute === at)) trouble = true;
      else observations.push({ minute: at, glucose: y });
      return ' ';
    };
    cleaned = cleaned.replace(
      /(?:식전|공복|기준|pre-?meal|baseline)\s*(?:혈당|센서|glucose|cgm)?\s*[:=]?\s*(\d+(?:\.\d+)?)(?:\s*mg\s*\/\s*dl)?/giu,
      (match, s, offset, src) => {
        if (badSuffix(src.slice(offset + match.length))) trouble = true;
        if (baseline !== undefined || Number(s) < 20 || Number(s) > 600) trouble = true;
        baseline = Number(s);
        return ' ';
      },
    );
    cleaned = cleaned.replace(
      /(?<![-.0-9])(?:식후|at|\+)?\s*(\d+(?:\.\d+)?)\s*(?:분|minutes?|mins?)\s*(?:후|째|뒤)?\s*(?:센서|혈당|cgm|glucose)?\s*[:=]?\s*(\d+(?:\.\d+)?)(?:\s*mg\s*\/\s*dl)?/giu,
      (match, at, y, offset, src) => {
        if (badSuffix(src.slice(offset + match.length))) trouble = true;
        return add(Number(at), Number(y));
      },
    );
    observations.sort((a, b) => a.minute - b.minute);
    const points = observations.filter((p) => p.minute > 0);
    if (observations[0]?.minute === 0) {
      if (baseline !== undefined) trouble = true;
      baseline = observations[0].glucose;
    }
    if (
      trouble ||
      /식전|기준|공복|센서|혈당|cgm|baseline|mg\s*\/|glucose|(?:분|minutes?|mins?)\s*(?:후|째|뒤)?\s*[:=]?\s*[+−-]?\s*\d/.test(
        cleaned,
      )
    )
      return fail('sensor');
    cleaned = cleaned
      .replace(/^[\s,:/·]+|[\s,:!?/·.]+$/gu, '')
      .replace(/\b(?:for|show|me|open|with)\b/g, ' ')
      .trim();
    const p = cleaned
      ? parse(cleaned, { ...options, sensorParsed: true })
      : { ok: true, start: options.start ?? 480, events: [], assumptions: [], keep: true };
    if (
      !p.ok ||
      (cleaned && (p.events.length !== 1 || p.events[0].kind !== 'meal' || p.events[0].drinkRate !== undefined))
    )
      return fail('sensor');
    return { ...p, view: 'sensor-lab', focus: 'glucose', panel: { baseline, points, explicit: !!cleaned } };
  }

  const revisionForecast =
    /^(?:예측\s*갱신(?:\s*비교)?|센서\s*(?:복구|재연결)(?:\s*실험)?|forecast revisions?|sensor recovery)(?:[,:.!? ]+|$)/iu;
  const personalForecast =
    /^(?:개인(?:별)?\s*(?:예측\s*)?(?:보정|학습)(?:\s*비교)?|personal (?:learning|correction|forecast))(?:[,:.!? ]+|$)/iu;
  const memoryForecast =
    /^(?:기억\s*예측|장기\s*기억\s*(?:실험|예측)|연속\s*상태\s*예측|memory forecast|stream forecast)(?:[,:.!? ]+|$)/iu;
  const combine =
    /^(?:행동\s*조합|식사(?:와|와의)?\s*운동\s*조합|조합\s*예측|combine actions|action composition)(?:[,:.!? ]+|$)/iu;
  // A suffix may include a new schedule. Preview it in the joint forecast
  // editor, where the actual actions re-enter the ordinary bounded parser.
  function rolloutRequest(input) {
    if (typeof input !== 'string' || input.length > MAX_LENGTH) return null;
    const raw = input.normalize('NFKC').trim();
    for (const prefix of [revisionForecast, personalForecast])
      if (prefix.test(raw)) return raw.replace(prefix, '').trim();
    if (memoryForecast.test(raw)) return raw.replace(memoryForecast, '').trim();
    if (combine.test(raw)) return raw.replace(combine, '').trim();
    if (/^(?:공동\s*|센서\s*)?학습\s*(?:모델|모형)(?:을|를)?\s*(?:열어\s*줘|보여\s*줘|열기)?[.?! ]*$/u.test(raw))
      return '';
    const suffix =
      /(?:^|[\s,，.?!])(?:(?:향후\s*)?(?:2\s*시간\s*)?(?:혈당\s*(?:과|및|·|,|\/)?\s*심박(?:수)?|심박(?:수)?\s*(?:과|와|및|·|,|\/)?\s*혈당)\s*(?:동시\s*)?예측|2\s*시간\s*(?:센서\s*)?예측|(?:two|2)[ -]?hour (?:sensor )?forecast|joint (?:sensor )?forecast|(?:forecast|predict) (?:my )?glucose and (?:heart rate|pulse)|glucose and (?:heart rate|pulse) forecast)(?:을|를)?\s*(?:열어\s*줘|보여\s*줘|해\s*줘|해봐|열기)?[.?! ]*$/iu;
    const m = suffix.exec(raw);
    return m ? raw.slice(0, m.index).replace(/[\s,，.?!]+$/u, '') : null;
  }
  // The prompt supplies absolute concentrations in mg/dL. Retain only
  // changes from time zero and reject partial, mixed-unit or timed plans.
  function drinkUpdate(line) {
    const head =
      /^(?:((?:30\s*분\s*)?)(?:혈당|포도당)\s*(?:(?:관측|측정)(?:값)?\s*)?(?:으?로\s*)?(?:예측\s*)?갱신|(?:update (?:the )?glucose forecast|glucose (?:observation|forecast) update))(?:\s*(?:실험|보기|보여\s*줘|열어\s*줘|해\s*줘))?/iu.exec(
        line,
      );
    if (!head) return null;
    const text = line.slice(head[0].length).replace(/^[\s,:]+|[.?!\s]+$/gu, '');
    if (!text) return head[1] ? [[30, 60]] : undefined;
    if (head[1]) return false;
    const items = text.split(/\s*(?:,|;|\n)\s*/u);
    if (items.length < 2 || items.length > 7) return false;
    const times = new Set(),
      changes = [];
    let zero;
    for (const [i, item] of items.entries()) {
      const pair =
        /^(?:(\d{1,3})\s*(?:분(?:에|은)?|min(?:utes?)?)|시작(?:할 때)?|기준|baseline)(?:\s*[:=]\s*|\s+)(\d{2,3}(?:\.\d)?)\s*(?:mg\s*\/\s*dl)?$/iu.exec(
          item,
        );
      if (!pair) return false;
      const m = Number(pair[1] || 0),
        v = Math.round(10 * Number(pair[2]));
      if (v < 400 || v > 4000 || m >= 120 || times.has(m) || (!i && m !== 0)) return false;
      times.add(m);
      if (!i) zero = v;
      else {
        const delta = (v - zero) / 10;
        if (delta < -60 || delta > 200) return false;
        changes.push([m, delta]);
      }
    }
    return changes;
  }
  // Parse each side of a completed interruption on its own clock. The
  // suffix starts at the last bite, even when a longer meal was offered.
  // Ongoing commands ("stop eating") are handled by WorldSession.
  function finishedIntake(line, options) {
    const ko =
      /(먹|마시)(?:다가|으?려다(?:가)?|는\s*중)[,\s]*(\d{1,3})\s*분\s*(?:만에|후에?|뒤에?|에|째에?)\s*(?:멈(?:추고|췄(?:어|다)?|춤)|그만(?:\s*(?:먹고|마시고|먹었(?:어|다)?|마셨(?:어|다)?|두고|하고))?|중단(?:하고|했(?:어|다)?)?)(?=$|[\s,.!?])/iu;
    const en =
      /(?:\s+|,\s*)(?:but\s+|then\s+|and\s+)?stop(?:ped)?(?:\s+(eating|drinking))?\s+after\s+(\d{1,3})\s*min(?:ute)?s?\b/iu;
    const hit = ko.exec(line) || en.exec(line);
    if (!hit) return null;
    const drinking = /^(?:마시|drinking)$/iu.test(hit[1] || '');
    const korean = ['마시', '먹'].includes(hit[1]);
    const minutes = +hit[2];
    const left = line.slice(0, hit.index).trim() + (korean ? ' ' + hit[1] + '기' : '');
    const right = line
      .slice(hit.index + hit[0].length)
      .replace(/^[\s,.!?]+/, '')
      .replace(/^(?:그리고\s*|(?:and\s+then|then|and)\s+)/iu, '')
      .trim();
    const before = parsePlain(left, options);
    if (!before.ok) return before;
    const e = before.events?.at(-1);
    if (
      !e ||
      before.keep ||
      before.view ||
      before.inspect != null ||
      !['water', 'coffee', 'meal'].includes(e.kind) ||
      !e.duration ||
      !minutes ||
      minutes >= e.duration ||
      (hit[1] && drinking !== (e.kind !== 'meal' || !!e.drinkRate))
    )
      return fail('portion');
    const at = e.at + minutes;
    try {
      const part = D.serve(e, minutes);
      const result = { ...before, events: [...before.events.slice(0, -1), part], inspect: at };
      if (right) {
        const next = parsePlain(right, { ...options, start: before.start, after: at });
        if (!next.ok) return next;
        if (
          next.keep ||
          next.view ||
          !next.events?.length ||
          next.start !== before.start ||
          next.events.some((row) => row.at < at || row.kind === 'sleep')
        )
          return fail('portion');
        result.events.push(...next.events);
        result.assumptions = result.assumptions.concat(next.assumptions);
        result.focus = next.focus;
        if (next.inspect != null) result.inspect = next.inspect;
        else delete result.inspect;
      }
      result.events = D.check(result.events);
      return result;
    } catch (err) {
      if (err instanceof RangeError) return fail(err.message);
      throw err;
    }
  }
  function parse(input, options = {}) {
    if (typeof input !== 'string' || !input.trim()) return fail('empty');
    if (input.length > MAX_LENGTH) return fail('long');
    const line = input.normalize('NFKC').trim();
    if (H.ResponseLanguage?.matches(line)) return fail('rule');
    // A local research visit. Reuse the ordinary quantity and duration
    // parser, but do not install these experimental loads in the body.
    const serial = line.match(
      /^(?:(?:위와\s*소장|위\s*·\s*소장|위장과\s*소장)\s*(?:속도\s*)?(?:학습|비교)|liquid (?:order|rates)|compare (?:the )?stomach and intestine)(?:[,:.!? ]+|$)/iu,
    );
    if (serial) {
      const body = line.slice(serial[0].length).trim();
      const visit = {
        ok: true,
        start: options.start ?? 480,
        events: [],
        assumptions: [],
        focus: 'gut',
        view: 'liquid-lab',
        keep: true,
      };
      if (!body || /^(?:열어\s*줘|열기|보여\s*줘|보기)[.!? ]*$/u.test(body)) return visit;
      const p = parsePlain(body, { ...options, start: 480 });
      if (!p.ok) return p;
      if (
        p.start !== 480 ||
        !['glucose', 'insulin', 'gut'].includes(p.focus) ||
        !p.events?.length ||
        p.events.some((e) => !e.drinkRate || !e.duration || e.offer) ||
        p.events.reduce((s, e) => s + e.amount, 0) > 360 + 1e-9
      )
        return fail('liquid');
      return {
        ...visit,
        panel: { drinks: p.events, minute: p.inspect, metric: p.focus === 'gut' ? 'stomach' : p.focus },
      };
    }
    // Presentation only. Preserve the original meal parser, timing and errors.
    const villus = line.match(
      /^(?:소장\s*(?:융모|흡수)|십이지장\s*융모|(?:intestinal\s+)?(?:villus|villi)|intestinal\s+uptake)(?:[,:.!? ]+|$)/iu,
    );
    if (villus) {
      const body = line.slice(villus[0].length).trim();
      if (!body || /^(?:열어\s*줘|열기|보여\s*줘|보기)[.!? ]*$/u.test(body))
        return {
          ok: true,
          start: options.start ?? 480,
          events: [],
          assumptions: [],
          focus: 'gut',
          view: 'absorption-lab',
          keep: true,
        };
      const plan = finishedIntake(body, options) || parsePlain(body, options);
      if (!plan.ok || plan.keep || !plan.events?.length) return plan;
      return { ...plan, view: 'absorption-lab', focus: 'gut', panel: undefined };
    }
    // Treat presentation as an outer command. The schedule, validation
    // and assumed quantities are exactly those of the enclosed prompt.
    const prefix =
      /^(?:(?:일정|전신|전체|연속)\s*)?(?:동작|모션)\s*(?:으로\s*)?(?:이어\s*)?재생(?:해\s*줘)?(?:[,:.!? ]+|$)|^(?:play|animate) (?:the )?(?:actions|schedule|timeline)(?:[,:.!? ]+|$)/iu;
    const suffix =
      /(?:^|[,:.!? ]+)(?:(?:일정|전신|전체|연속)\s*)?(?:동작|모션)\s*(?:으로\s*)?(?:이어\s*)?재생(?:해\s*줘)?[.!? ]*$|(?:^|[,:.!? ]+)(?:play|animate) (?:the )?(?:actions|schedule|timeline)[.!? ]*$/iu;
    const schedule = line.replace(prefix, '').replace(suffix, '').trim();
    const stoppedIntake = finishedIntake(schedule, options);
    if (schedule === line) return stoppedIntake || parsePlain(line, options);
    if (!schedule)
      return { ok: true, start: options.start ?? 480, events: [], assumptions: [], keep: true, view: 'sequence' };
    const parsed = stoppedIntake || parsePlain(schedule, options);
    if (!parsed.ok || parsed.keep || !parsed.events?.length) return parsed;
    return { ...parsed, view: 'sequence' };
  }
  // A library lookup is a local navigation command. Its text never becomes an event.
  function parsePlain(line, options) {
    if (
      /^(?:바람\s*실험|풍동|환경\s*(?:바꾸기|변경|설정|탭|실험)|wind\s*tunnel|wind experiment|climate controls?)(?:\s*(?:열어\s*줘|열기|보여\s*줘))?[.?! ]*$/iu.test(
        line,
      )
    )
      return {
        ok: true,
        start: options.start ?? 480,
        events: [],
        assumptions: [],
        view: 'environment',
        keep: true,
      };
    const lookup = line.match(
      /^(?:(?:문헌|논문)\s*(?:찾기|검색|목록)|참고\s*문헌|연구\s*출처|(?:find|search|show)(?:\s+me)?\s+(?:sources|papers|references)(?:\s+(?:for|on|about))?|source finder|references)(?:[\s:]+(.+?))?$/iu,
    );
    const subject = line.match(
      /^(.{1,110}?)\s*(?:관련\s*)?(?:논문|문헌|연구\s*출처)(?:을|를)?\s*(?:(?:보여|찾아|알려)\s*줘|보기|찾기|검색)?[.?! ]*$/u,
    );
    if (lookup || subject || /^(?:논문|문헌|papers|sources)$/iu.test(line))
      return {
        ok: true,
        start: options.start ?? 480,
        events: [],
        assumptions: [],
        view: 'evidence',
        panel: { topic: 'sources', query: (lookup ? lookup[1] || '' : subject?.[1] || '').trim().slice(0, 180) },
        keep: true,
      };
    let text = normalize(line);
    const stairText = stairNoun.test(text);
    if (stairText) {
      if (
        /(?:안|못)\s*(?:계단|오르|올라|내려|내리)|(?:계단|오르|내리|내려가|올라가)(?:지|를)?\s*(?:않|말|안\s*가|못)|포기/.test(
          text,
        )
      )
        return fail('negative');
      if (
        /에스컬레이터|계단식|넘어지|넘어짐|넘어졌|굴러|추락|낙상|미끄러|점프|두\s*(?:칸|단|계단)씩|뛰어?\s*(?:올라|내려)|재활|부상|골절|관절염|\b(?:escalator|fall\w*|fell|jump\w*|skip\w*|injur\w*|rehab\w*|arthritis|fracture\w*)\b/.test(
          text,
        )
      )
        return fail('unsupported');
      text = stairPhrases(text);
    }
    if (
      stopped.test(text) ||
      /신부전|신장\s*(?:질환|기능|결석|손상|암)|방광(?:염|암)|요로\s*(?:결석|감염)|요실금|혈뇨|배뇨통|투석|이뇨제|신장병|요폐|사구체\s*여과|\b(?:kidney (?:disease|stones?|failure|injury|function)|bladder (?:pain|cancer|infection)|uti|ckd|dialysis|diuretics?|renal (?:failure|disease)|urinary (?:retention|infection|tract infection)|blood in (?:the )?urine|egfr|gfr)\b/.test(
        text,
      ) ||
      /불면증?|수면\s*(?:장애|무호흡)|뇌전증|발작|뇌졸중|\b(?:insomnia|sleep (?:apn[oe]+a|disorder)|epilepsy|seizures?|stroke symptoms)\b/.test(
        text,
      ) ||
      /위(?:장염|염|암|통|궤양|경련|마비)|속\s*쓰[리림려]|복통|구토|메스꺼|소화\s*불량|역류성|\b(?:gastritis|gastroparesis|indigestion|ulcers?|heartburn|nausea|vomit\w*|reflux|stomach(?:ache| (?:cancer|pain|ache)))\b/.test(
        text,
      ) ||
      /폐\s*(?:질환|렴|암|색전|기종|결핵)|천식|기침|쌕쌕|숨(?:이|을)?\s*(?:(?:너무|계속)\s*)?(?:찬|차|참(?:이|$)|막|가쁘|가빠|쉬기(?:가)?\s*(?:힘|어려))|호흡\s*(?:정지|부전)|\b(?:asthma|copd|dyspnea|pneumonia|breathless|wheez\w*|cough\w*|short(?:ness)? of breath|out of breath|trouble breathing|lung (?:disease|cancer))\b/.test(
        text,
      ) ||
      /심부전|부정맥|두근거|심근경색|심장마비|(?:심장|맥박|심박)(?:이|은|가|수)?\s*(?:갑자기|너무|빠르|빨리|천천히|불규칙|세게|멎|안\s*뛰|뛰어|뛴다)|박출[률율]|\b(?:arrhythmia|cardiac arrest|palpitations?|heart (?:attack|failure|disease)|ejection fraction|lvef|irregular heartbeat|heart (?:is )?(?:racing|pounding)|heart beats (?:fast|slow))\b/.test(
        text,
      ) ||
      /고혈압|저혈압|혈압(?:이|은)?\s*(?:높|낮)|\b(?:(?:high|low) blood pressure|hyp(?:er|o)tension)\b/.test(text)
    )
      return fail('unsupported');
    if (
      /^(?:(?:건강\s*)?검진\s*(?:지표|자료|통계|데이터|분포|연구)|혈액\s*검사\s*(?:지표|자료|통계|분포)|(?:미국\s*)?(?:nhanes\s*)?pheno\s*age(?:\s*(?:검진|연구|통계))?)(?:을|를)?\s*(?:보여\s*줘|열어\s*줘|보기)?[?.! ]*$/.test(
        text,
      ) ||
      /^(?:show (?:me )?|open )?(?:nhanes )?(?:pheno\s*age|(?:exam|blood test|checkup) (?:statistics|markers|study|data)|phenotypic age study)[?.! ]*$/.test(
        text,
      )
    )
      return {
        ok: true,
        start: options.start ?? 480,
        events: [],
        assumptions: [],
        view: 'evidence',
        panel: { topic: 'exam' },
        keep: true,
      };
    if (
      /검진|혈액\s*검사|사망|수명|기대\s*여명|생물학적\s*나이|\b(?:pheno\s*age|phenotypic age|blood tests?|checkups?|life expectancy|mortality|lifespan)\b/.test(
        text,
      )
    )
      return fail('unsupported');
    // A meal comparison is local. Parse each schedule independently
    // without replacing the whole-body timeline or retaining free text.
    const meals =
      /^(?:식사\s*(?:기록\s*)?(비교|학습|연속\s*예측)|연속\s*식사\s*예측|두\s*식사\s*비교|새\s*음식\s*비교|compare meals|meal comparison|forecast meals|meal forecast|learn from meals|train meal model)(?=$|[\s,:.?!])/iu.exec(
        line,
      );
    if (meals && !options.mealParsed && !/^식사\s*학습\s*(?:모델|모형|실험|성능|비교)/u.test(line)) {
      const start = options.start ?? 480;
      const rest = line
        .slice(meals[0].length)
        .trim()
        .replace(/^(?:해\s*줘|열어\s*줘|보여\s*줘|보기|열기)(?=[.?!\s]*$)/u, '')
        .replace(/^[\s:,.?!]+|[\s,.?!]+$/gu, '');
      const panel = { learn: /학습|learn|train/iu.test(meals[0]) };
      if (/예측|forecast/iu.test(meals[0])) panel.forecast = true;
      if (rest) {
        const pair = rest.split(/\s*(?:↔|\bvs\b\.?|\bversus\b|\s대\s)\s*/iu);
        if (!H.MealWorld || pair.length > 2 || pair.some((v) => !v.trim())) return fail('mealPair');
        try {
          const parseOne = (v) => H.MealWorld.enter(v.trim(), { start, height: options.height });
          panel.a = parseOne(pair[0]);
          if (pair.length === 2) panel.b = parseOne(pair[1]);
          if (![...panel.a.events, ...(panel.b?.events || [])].some(H.MealWorld.isSolid)) return fail('mealPair');
        } catch (err) {
          return fail(err.message === 'unsupported' ? 'unsupported' : 'mealPair');
        }
      }
      return {
        ok: true,
        start,
        events: [],
        assumptions: [],
        focus: 'glucose',
        keep: true,
        view: 'meal-lab',
        panel,
      };
    }
    // These standalone commands open a separate research clock. A reference
    // to a 75 g test never becomes a new intake on the body timeline.
    const collectionStudy =
      /^(?:(?:같은|똑같은)\s*혈당[,\s]*(?:다른|서로\s*다른)\s*요당|요당\s*(?:수집|채취)\s*실험|(?:show (?:me )?)?(?:same (?:glucose|readings)[,]?\s*different urine glucose|timed urine collection|urine glucose study))(?:\s*(?:실험|보기|보여\s*줘|열어\s*줘))?[.?! ]*$/iu.test(
        line,
      );
    const transfer = /^(?:혈당\s*관측(?:으?로)?\s*행동\s*비교|glucose action comparison)(?=$|[\s,:.?!])/iu.exec(
      line,
    );
    const readings = drinkUpdate(transfer ? '혈당 관측 갱신 ' + line.slice(transfer[0].length) : line);
    if (readings === false) return fail('drinkUpdate');
    const updateStudy = readings !== null;
    const scaleStudy =
      /^(?:(?:같은|똑같은)\s*혈당[,\s]*(?:다른|서로\s*다른)\s*(?:포도당\s*)?유입량?|(?:show (?:me )?)?same glucose[,]? different (?:flow|appearance))(?:\s*(?:실험|보기|보여\s*줘|열어\s*줘))?[.?! ]*$/iu.test(
        line,
      );
    if (
      collectionStudy ||
      updateStudy ||
      scaleStudy ||
      /^(?:(?:포도당|혈당)\s*(?:유입|추적자)\s*(?:학습법|학습|모델)\s*(?:비교|실험)|(?:compare glucose (?:appearance|tracer) fits|glucose transit study))(?:\s*(?:보기|보여\s*줘|열어\s*줘))?[.?! ]*$/iu.test(
        line,
      )
    )
      return {
        ok: true,
        start: options.start ?? 480,
        events: [],
        assumptions: [],
        view: 'pathway-lab',
        focus: 'glucose',
        panel: collectionStudy
          ? { tab: 1, collection: true, key: 'bladder' }
          : updateStudy
            ? { tab: 3, transit: 'update', readings, transfer: !!transfer }
            : { tab: 3, transit: scaleStudy ? 'scale' : 'fit' },
        keep: true,
      };
    const changes = rolloutRequest(line);
    if (changes !== null)
      return {
        ok: true,
        start: options.start ?? 480,
        events: [],
        assumptions: [],
        view: 'rollout-lab',
        panel:
          revisionForecast.test(line) || personalForecast.test(line)
            ? { text: changes, memory: true, purpose: revisionForecast.test(line) ? 'recovery' : 'personal' }
            : memoryForecast.test(line)
              ? { text: changes, memory: true }
              : combine.test(line)
                ? { text: changes, composition: true }
                : { text: changes },
        focus: 'glucose',
        keep: true,
      };
    const sensor = sensorRequest(line, options);
    if (sensor) return sensor;
    // A beating heart is not a running event. Normalize only explicit
    // descriptions of this motion. Symptom language was checked above.
    text = text.replace(/심장(?:이|은)?\s*(?:어떻게\s*)?뛰는\s*(?:모습|지|걸|것|거|장면|과정)?/g, '심장 박동');
    if (
      /^(?:수면(?:\s*부족)?(?:과|이|에 따른|과 관련된)?\s*(?:혈당|인슐린)(?:\s*(?:반응|변화|연구|실험|자료))?(?:을|를)?(?:\s*보여\s*줘)?|(?:show (?:me )?)?sleep (?:and |restriction and )?(?:blood sugar|glucose|insulin|ogtt)(?: study| experiment)?)[?.! ]*$/.test(
        text,
      )
    )
      return {
        ok: true,
        start: options.start ?? 480,
        events: [],
        assumptions: [],
        focus: 'glucose',
        view: 'sleep-lab',
        panel: 'study',
        keep: true,
      };
    if (
      /^(?:(?:손목|손|팔)\s*(?:움직임|모션|동작|경로|위치)\s*(?:학습|예측|실험실)|(?:wrist|hand) (?:movement |motion |path )?(?:prediction|forecast|lab)|(?:forecast|predict) (?:my |the )?(?:wrist|hand) (?:movement|motion|path|position))(?:\s*(?:보여\s*줘|열어\s*줘))?[?.! ]*$/.test(
        text,
      )
    )
      return {
        ok: true,
        start: options.start ?? 480,
        events: [],
        assumptions: [],
        view: 'reach-lab',
        focus: 'glucose',
        keep: true,
      };
    const pathway = pathwayView(text);
    if (pathway) text = pathway.cleaned;
    // Motion is an optional view of an intake. Quantities and times
    // still go through the same parser used by the physiology engine.
    const reach =
      !pathway &&
      /동작|모션|제스처|(?:먹|마시|집어들|드)는\s*(?:모습|장면)|\b(?:animat(?:e|ed|ion)|gesture|motion|show (?:me )?(?:eating|drinking))\b/.test(
        text,
      ) &&
      /먹|마시|한\s*(?:입|모금)|식사|음료|간식|커피|물(?:\s|을|한|잔|\d)|\b(?:eat(?:s|ing)?|drink(?:s|ing)?|bite|sip|meal|coffee|water)\b/.test(
        text,
      );
    const pedal = pedalingView(text);
    if (pedal === false) return fail('pedalChannels');
    if (pedal) text = text.replace(/3d/g, ' ');
    const runningView =
      !pedal &&
      runAction.test(text) &&
      (gaitView.test(text) ||
        /관절|무릎|고관절|발목|착지|달리기?\s*(?:동작|모션|자세|움직임|실험실|모습|주기)|뛰는\s*(?:모습|자세|동작)|\b(?:knee|ankle|hip|run(?:ning)? (?:motion|pose|animation|lab|mechanics|cycle|forces?)|jogging (?:motion|animation))\b/.test(
          text,
        ) ||
        (/3d/.test(text) &&
          !pathway &&
          !beatView.test(text) &&
          !lungView.test(text) &&
          !renalView.test(text) &&
          !gastricView.test(text) &&
          !sleepView.test(text)));
    if (reach && !runningView && !gaitView.test(text)) text = text.replace(/3d/g, ' ');
    const ventricle = beatView.test(text);
    const pulmonary = lungView.test(text);
    text = text.replace(/연동\s*운동/g, '위 수축');
    const gastric = gastricView.test(text);
    const sleep = sleepView.test(text);
    const renal = renalView.test(text) || renalStudy.test(text);
    const gait =
      !pedal &&
      (runningView ||
        gaitView.test(text) ||
        (/3d/.test(text) &&
          !ventricle &&
          !gastric &&
          !pulmonary &&
          !sleep &&
          !renal &&
          /\bwalk(?:s|ing)?\b|걷|보행|걸어/.test(text)));
    if (
      (gait || pedal) &&
      /절뚝|파행|비정상|이상\s*보행|보행\s*(?:장애|이상)|마비|염좌|부상|재활|골절|관절염|인대|발목.*삐|limp(?:ing)?\b|abnormal|injur|rehab|fracture|arthritis|sprain|parkinson/i.test(
        text,
      )
    )
      return fail('unsupported');
    if (gait) {
      if (runningView) {
        // Running data include only sagittal angles and two force axes.
        if (
          /근전도|보행로|좌우|내외측|가쪽|외전|내전|회전|\b(?:emg|frontal|lateral|abduction|adduction|rotation|overground|walkway)\b/.test(
            text,
          )
        )
          return fail('runChannels');
        text = text.replace(/\brunning cycle\b/g, 'running');
      } else if (!gaitOptions(text)) return fail('gaitChannels');
      if (
        /앉|누워|누운|서\s*있|기립|상체|팔꿈치|어깨|허리|보행기|계단|허들|스쿼트|\b(?:sitting|seated|supine|standing|stairs?|squats?|elbow|shoulder|back|arms?|walker)\b/.test(
          text,
        )
      )
        return fail('movement');
      text = text
        .replace(/3d/g, ' ')
        .replace(/\bgait cycle\b/g, 'gait')
        .replace(/\bwalking cycle\b/g, 'walking');
    }
    if ([ventricle, pulmonary, gastric, sleep, gait, pedal, renal, pathway].filter(Boolean).length > 1)
      return fail('alternative');
    if (renal) text = text.replace(/3d/g, ' ');
    if (sleep) text = text.replace(/수면\s*(?:단계|실험실)|\bsleep (?:stages?|lab)\b|3d/g, ' ');
    if (ventricle || pulmonary || gastric)
      text = text.replace(/3d/g, gastric ? ' gastric emptying ' : pulmonary ? ' lung motion ' : ' ');
    if (negative.test(text)) return fail('negative');
    if (alternatives.test(text)) return fail('alternative');
    if (/[-−]\s*\d|[<>]|[\d.]+\s*(?:kcal|lbs?|kg|키로그램|칼로리|마일|mph|°\s*f)/.test(text))
      return fail('quantity');
    try {
      if (
        !stairText &&
        /(?:분당\s*\d+(?:\.\d+)?\s*(?:걸음|보)|\d+(?:\.\d+)?\s*(?:걸음|보|steps?)\s*(?:\/\s*(?:분|min)|per min|a min))/.test(
          text,
        )
      )
        return fail('stepGoal');
      const sequence = nightsClause(text);
      text = sequence.text;
      const values = quantities(text);
      if (
        /내리막|downhill/.test(text) ||
        (/(?:경사|오르막|incline|grade|slope|uphill)/.test(text) && !values.some((q) => q.type === 'grade'))
      )
        return fail('grade');
      if (values.some((q) => q.type === 'humidity' || q.type === 'air') && !values.some((q) => q.type === 'temp'))
        return fail(values.some((q) => q.type === 'humidity') ? 'humidity' : 'air');
      const tokens = mentions(text, values);
      const anchors = [
        ...text.matchAll(
          /첫\s*입(?:을\s*먹고|부터|에서)?|(?:먹기|식사)\s*시작(?:한\s*(?:지|후)|부터|에서)?|\b(?:from (?:the )?first bite|from (?:the )?start of (?:the )?meal|after (?:the )?first bite)\b/g,
        ),
      ];
      for (const a of anchors) {
        const meal = tokens.findLast((m) => m.kind === 'meal' && m.i < a.index);
        if (!meal) return fail('time');
        const q =
          values.find((v) => v.i >= a.index && ['minutes', 'delay'].includes(v.type)) ??
          values.findLast((v) => v.j <= a.index && v.type === 'delay' && v.i >= meal.j);
        if (!q || q.origin) return fail('time');
        q.type = 'delay';
        q.origin = meal;
      }
      let start = options.start ?? 480;
      const after = options.after ?? 0;
      if (
        pedal &&
        tokens.every((m) => m.kind === 'cycle') &&
        values.every((q) => q.type === 'watts' || q.type === 'rpm')
      ) {
        if (tokens.length > 1 || new Set(values.map((q) => q.type)).size !== values.length)
          return fail('alternative');
        const rest = text.split('');
        for (const q of values) {
          for (let i = q.i; i < q.j; i++) rest[i] = ' ';
          if (q.type === 'watts' && (q.value < 50 || q.value > 261)) return fail('pedalChannels');
          if (q.type === 'rpm' && (q.value < 50 || q.value > 110)) return fail('rpm');
          pedal[q.type] = q.value;
        }
        if (/\d/.test(rest.join(''))) return fail('quantity');
        return {
          ok: true,
          start,
          events: [],
          assumptions: [],
          view: 'pedal-lab',
          keep: true,
          panel: pedal,
          focus: 'oxygen',
        };
      }
      if (renal && !/운동|workout|exercise/.test(text)) {
        const study = renalStudy.test(text);
        if (
          study &&
          (!tokens.every((a) => a.kind === 'water') || values.length || /\d/.test(text) || /마시|drink/.test(text))
        )
          return fail('alternative');
        if (
          study ||
          (!tokens.length && !/\d/.test(text)) ||
          (!tokens.length && /방광|bladder/.test(text) && values.length === 1 && values[0].type === 'ml')
        ) {
          const panel = renalOptions(text, true);
          if (values.length) {
            const q = values[0];
            const rest = text.slice(0, q.i) + text.slice(q.j);
            if (
              /\d|마시|drink|섭취/.test(rest) ||
              !Number.isInteger(q.value) ||
              q.value < 40 ||
              q.value > 550 ||
              panel.mode < 2
            )
              return fail('quantity');
            panel.ml = q.value;
          }
          return {
            ok: true,
            start,
            events: [],
            assumptions: [],
            focus: 'retained',
            view: 'water-lab',
            panel,
            keep: true,
          };
        }
      }
      if (
        gait &&
        tokens.length <= 1 &&
        tokens.every((a) => a.kind === (runningView ? 'run' : 'walk')) &&
        values.length <= 1 &&
        values.every((q) => q.type === 'speed')
      ) {
        const speed = values[0]?.value;
        if (runningView) {
          if (speed != null && (speed < 9 || speed > 16.2)) return fail('runChannels');
        } else if (speed != null && (speed < 1.6 || speed > 6.5)) return fail('levelWalk');
        const rest = values.length ? text.slice(0, values[0].i) + text.slice(values[0].j) : text;
        if (/\d/.test(rest)) return fail('quantity');
        return {
          ok: true,
          start,
          events: [],
          assumptions: [],
          focus: runningView ? 'stepRate' : 'steps',
          view: runningView ? 'run-lab' : 'gait-lab',
          keep: true,
          panel: runningView ? runningOptions(text, speed) : gaitOptions(text, speed),
        };
      }
      if (
        sleep &&
        !values.length &&
        !/\d/.test(text) &&
        tokens.every((a) => a.kind === 'sleep') &&
        !/운동|workout|exercise/.test(text)
      )
        return { ok: true, start, events: [], assumptions: [], focus: 'pressure', view: 'sleep-lab', keep: true };
      if (!tokens.length) {
        if (
          reach &&
          !text.replace(
            /보여\s*줘|재생|다시|장면|모션|동작|모습|먹는|마시는|손|한\s*(?:모금|입)|섭취|show|the|gesture|eating|drinking|play|motion|animate|me|[을를?.!\s]/gu,
            '',
          ) &&
          !values.length
        )
          return { ok: true, start, events: [], assumptions: [], focus: 'glucose', view: 'reach', keep: true };
        if (pathway && !values.length && !/\d|운동|workout|exercise/.test(text))
          return {
            ok: true,
            start,
            events: [],
            assumptions: [],
            focus: 'glucose',
            view: 'pathway-lab',
            panel: pathway.panel,
            keep: true,
          };
        if (/운동|workout|exercise/.test(text)) return fail('movement');
        if (gastric && !values.length && !/\d/.test(text))
          return { ok: true, start, events: [], assumptions: [], focus: 'gut', view: 'gastric-lab', keep: true };
        if (pulmonary && !ventricle && !values.length && !/\d/.test(text))
          return { ok: true, start, events: [], assumptions: [], focus: 'tidal', view: 'lung-lab', keep: true };
        if (ventricle && !values.length && !/\d/.test(text))
          return { ok: true, start, events: [], assumptions: [], focus: 'stroke', view: 'lv-lab', keep: true };
        if (/^(?:가만히\s*)?(?:휴식|쉬기|쉬면|쉬었어|공복|rest|resting)[?.! ]*$/.test(text))
          return { ok: true, start, events: [], assumptions: [], focus: 'hr' };
        return fail('unknown');
      }
      if (!tokens.some((a) => D.events[a.kind].exercise) && /운동|workout|exercise/.test(text))
        return fail('movement');
      if (tokens.length > D.maxEvents) return fail('count');
      const uncovered = text.split('');
      for (const q of values) for (let i = q.i; i < q.j; i++) uncovered[i] = ' ';
      if (/\d/.test(uncovered.join('').replace(/vo2/g, ''))) return fail('quantity');
      const target = readout(text, tokens, values, options.inspectBody);
      bind(text, tokens, values);
      const first = tokens.find((a) => a.kind !== 'sleep');
      if (after === 0 && first?.fields.clock != null && first.fields.clock < start) start = first.fields.clock;
      const result = [];
      let cursor = after;
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i],
          f = token.fields,
          prev = tokens[i - 1],
          next = tokens[i + 1];
        const bridge = text.slice(prev?.j ?? 0, token.i);
        let at = cursor;
        if (f.clock != null && f.delay != null) return fail('time');
        if (f.clock != null) at = (f.clock - start + 1440) % 1440;
        else if (f.delay != null) {
          if (token.origin) {
            const prior = result[tokens.indexOf(token.origin)];
            if (!prior) return fail('time');
            at = prior.event.at + f.delay;
          } else at += f.delay;
        } else if (
          prev &&
          (concurrent.test(bridge) ||
            (exposure(token.kind) &&
              D.events[prev.kind].exercise &&
              !(
                token.kind === 'wind' &&
                (/^\s*(?:고|다가|한\s*뒤)/.test(bridge) || /(?:고|다가)$/.test(prev.word))
              ) &&
              (!cut.test(bridge) || (token.kind === 'wind' && !cut.test(bridge.replace(/[,;+]|\band\b/g, ''))))))
        )
          at = result[i - 1].event.at;
        if (token.kind === 'sleep') {
          if (i > 0 && !/어제|지난밤|전날|last night/.test(text)) return fail('sleepCount');
          at = 0;
        }
        if (token.kind === 'wind' && prev?.kind === 'wind' && f.clock == null && f.delay == null) {
          if (!cut.test(bridge)) return fail('quantity');
          const last = result[i - 1].event;
          at = last.at + last.duration;
        }
        const local =
          (bridge.split(/[,;+!?]|고 |뒤 |후 |and |then /).at(-1) || '') +
          text.slice(token.i, token.j) +
          (text.slice(token.j, next?.i).split(/[,;+!?]|고 |뒤 |후 |and |then /)[0] || '');
        const description =
          token.kind === 'stairs'
            ? (local.split('다가').find((part) => part.includes('계단')) ?? local)
            : local;
        const item = build(token, at, description, options.height ?? D.profile.height.value);
        if (token.kind === 'sleep' && sequence.last !== undefined) {
          if (Math.abs(item.event.amount - sequence.last) > 1e-6) return fail('sleepLog');
          if (sequence.earlier) item.event.earlier = sequence.earlier;
        }
        result.push(item);
        if (token.kind !== 'sleep')
          cursor =
            exposure(token.kind) && result.some((r) => r.event.at === at && D.events[r.event.kind].exercise)
              ? cursor
              : at + (exposure(token.kind) ? 0 : item.event.duration || 0);
      }
      // When exposure describes an activity, inherit its elapsed time unless the
      // sentence supplied a separate exposure duration. Keep the default flag.
      for (const { event, assumptions } of result) {
        if (!exposure(event.kind) || !assumptions.includes('duration')) continue;
        const bout = result.find((r) => r.event.at === event.at && D.events[r.event.kind].exercise);
        if (bout) event.duration = bout.event.duration;
      }
      const events = D.check(result.map((x) => x.event));
      const focusText = stairText
        ? values
            .filter((v) => v.type === 'spm')
            .reduce((s, v) => s.slice(0, v.i) + ' '.repeat(v.j - v.i) + s.slice(v.j), text)
        : text;
      const focus =
        focusWords.find(([, re]) => re.test(focusText))?.[0] ??
        (values.some((q) => q.type === 'steps')
          ? 'steps'
          : events.some((e) => e.kind === 'wind')
            ? events.some((e) => e.kind === 'run' || e.kind === 'walk')
              ? 'oxygen'
              : 'ceiling'
            : events.some((e) => e.kind === 'heat' && (e.humidity != null || e.air != null))
              ? 'ceiling'
              : events.some((e) => e.kind === 'meal')
                ? 'glucose'
                : events.some((e) => e.kind === 'ergometer' || e.kind === 'stairs')
                  ? 'oxygen'
                  : events.some((e) => D.events[e.kind].exercise || e.kind === 'stress')
                    ? 'hr'
                    : events.some((e) => e.kind === 'coffee')
                      ? 'caffeine'
                      : events.some((e) => e.kind === 'water' || e.kind === 'heat')
                        ? 'water'
                        : 'pressure');
      if (
        /(?:이완기|최저\s*혈압|diastolic|\bdbp\b)/.test(text) ||
        (focus === 'sbp' && !events.some((e) => e.kind === 'walk'))
      )
        return fail('walkingBP');
      if (
        ['steps', 'stepRate'].includes(focus) &&
        !events.some((e) => ['walk', 'run', 'stairs'].includes(e.kind) && !e.grade)
      )
        return fail('stepGoal');
      const plan = { ok: true, events, start, focus, assumptions: result.map((x) => x.assumptions) };
      if (tokens.some((a) => a.kind !== 'stairs' && a.fields.steps != null)) plan.roundedSteps = true;
      if (pathway) {
        plan.view = 'pathway-lab';
        plan.panel = pathway.panel;
        plan.focus =
          events.at(-1).kind === 'void' ? 'voided' : pathway.panel.key === 'bladder' ? 'bladder' : 'glucose';
      } else if (pedal) {
        const bout = events.findLast((e) => e.kind === 'ergometer');
        if (!bout || bout.rpm == null) return fail('pedalChannels');
        plan.focus = 'oxygen';
        plan.view = 'pedal-lab';
        plan.inspect = bout.at + 1;
        plan.panel = { ...pedal, watts: bout.amount, rpm: bout.rpm };
      } else if (runningView) {
        const bout = events.findLast((e) => e.kind === 'run');
        if (!bout || bout.grade) return fail('runChannels');
        const wind = D.windAt({ n: 1440, events }, bout.at)?.u ?? 0;
        plan.focus = 'stepRate';
        plan.inspect = bout.at + 1;
        plan.view = 'run-lab';
        plan.panel = runningOptions(text, bout.amount, wind);
      } else if (gait) {
        const walk = events
          .slice()
          .reverse()
          .find((e) => e.kind === 'walk' && !e.grade);
        if (!walk) return fail('levelWalk');
        plan.focus = 'steps';
        plan.view = 'gait-lab';
        plan.panel = gaitOptions(text, walk.amount);
      } else if (renal) {
        plan.view = 'water-lab';
        plan.panel = renalOptions(text, false);
        plan.focus = 'retained';
      } else if (sleep) {
        plan.view = 'sleep-lab';
        plan.focus = 'pressure';
      } else if (gastric) {
        plan.view = 'gastric-lab';
        plan.focus = 'gut';
      } else if (ventricle) plan.view = 'lv-lab';
      else if (pulmonary) {
        if (!['tidal', 'ventilation', 'breaths'].includes(focus)) plan.focus = 'tidal';
        plan.view = 'lung-lab';
      } else if (reach && events.some((e) => ['meal', 'water', 'coffee'].includes(e.kind))) plan.view = 'reach';
      if (events.at(-1).kind === 'void') {
        plan.inspect = events.at(-1).at;
        if (!focusWords.some(([, pattern]) => pattern.test(text)) || plan.focus === 'diuresis')
          plan.focus = 'voided';
      }
      if (target) {
        const last = events.at(-1);
        if (target.clock != null) {
          plan.inspect = (target.clock - start + 1440) % 1440;
          if (plan.inspect < last.at) return fail('time');
        } else
          plan.inspect =
            (target.origin ? events[tokens.indexOf(target.origin)].at : last.at + (last.duration || 0)) +
            target.extra;
        if (plan.inspect > 1440) return fail('time');
      }
      if (options.inspectBody && plan.inspect == null && !plan.view) {
        const last = events.at(-1);
        plan.inspect = last.at + (last.duration || 0);
      }
      return plan;
    } catch (error) {
      if (error instanceof RangeError) return fail(error.message);
      throw error;
    }
  }
  H.ScenarioPrompt = Object.freeze({
    parse,
    normalize,
    MAX_LENGTH,
    rolloutRequest,
    leadingTime,
    durations,
    joinDurations,
    foodId,
    foodPrefix,
    numberWords: Object.freeze(numberWords),
  });
})(globalThis);
