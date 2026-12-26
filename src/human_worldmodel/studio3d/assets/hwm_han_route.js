/* Walks over the mapped footway graph. A location may lie anywhere along
 * an edge, including at the exact start or end of an elevated crossing. */
(function (S) {
  'use strict';
  const { clamp, mix, edgePoint, coordinate } = S.HanParks;
  const point = (e, u) => ({ edge: e, u, p: mix(e.a.p, e.b.p, u) });
  function mark(g, key) {
    if (typeof key === 'string') return g.names.find((n) => n.code === key);
    if (Array.isArray(key)) {
      const [way, k, u = 0] = key;
      return point(g.byId.get(way).edges[k], u);
    }
    return key;
  }
  function nearest(g, x, z) {
    let best = null;
    for (const edge of g.edges) {
      const { u, d } = edgePoint([x, z], [edge.a.p[0], edge.a.p[2]], [edge.b.p[0], edge.b.p[2]]);
      if (!best || d < best.d) best = { ...point(edge, u), d };
    }
    return best;
  }
  function append(list, edge, from, to) {
    const length = Math.abs(to - from) * edge.length;
    if (length < 1e-8) return;
    list.push({ edge, from, to, length });
  }
  function route(g, from, to) {
    from = mark(g, from);
    to = mark(g, to);
    if (!from || !to || g.edges[from.edge?.index] !== from.edge || g.edges[to.edge?.index] !== to.edge)
      throw new RangeError('park endpoint');
    const a = from.edge,
      b = to.edge;
    const cost = new Float64Array(g.knots.length).fill(Infinity),
      prev = new Array(g.knots.length);
    const seen = new Uint8Array(g.knots.length);
    cost[a.a.id] = from.u * a.length;
    cost[a.b.id] = (1 - from.u) * a.length;
    // Only ~175 junctions per site. Distances and ties are deterministic.
    for (;;) {
      let d = Infinity,
        k = -1;
      for (let i = 0; i < cost.length; i++)
        if (!seen[i] && cost[i] < d) {
          d = cost[i];
          k = i;
        }
      if (k === -1) break;
      seen[k] = 1;
      if (seen[b.a.id] && seen[b.b.id]) break;
      for (const e of g.knots[k].edges) {
        const n = e.a.id === k ? e.b : e.a;
        if (cost[n.id] > d + e.length) {
          cost[n.id] = d + e.length;
          prev[n.id] = e;
        }
      }
    }
    const left = cost[b.a.id] + to.u * b.length,
      right = cost[b.b.id] + (1 - to.u) * b.length;
    const list = [];
    if (a === b && Math.abs(from.u - to.u) * a.length <= Math.min(left, right) + 1e-7) {
      append(list, a, from.u, to.u);
      return list;
    }
    if (!Number.isFinite(Math.min(left, right))) throw new RangeError('park disconnected');
    let n = left <= right ? b.a : b.b;
    append(list, b, n === b.a ? 0 : 1, to.u);
    while (prev[n.id]) {
      const edge = prev[n.id],
        forward = edge.b === n;
      append(list, edge, forward ? 0 : 1, forward ? 1 : 0);
      n = forward ? edge.a : edge.b;
    }
    append(list, a, from.u, n === a.a ? 0 : 1);
    return list.reverse();
  }
  function measure(parts, origin) {
    let length = 0;
    const spans = parts.map((p) => {
      const span = { ...p, at: length, end: length + p.length };
      length += p.length;
      return span;
    });
    const first = spans.length ? point(spans[0].edge, spans[0].from) : origin;
    const last = spans.length ? point(spans.at(-1).edge, spans.at(-1).to) : origin;
    return { spans, length, first, last };
  }
  function join(g, stops) {
    const first = mark(g, stops[0]);
    if (!first) throw new RangeError('start');
    const parts = [];
    for (let i = 1; i < stops.length; i++) parts.push(...route(g, stops[i - 1], stops[i]));
    return measure(parts, first);
  }
  function indexAt(spans, at) {
    let l = 0,
      r = spans.length - 1;
    while (l < r) {
      const m = (l + r) >> 1;
      if (spans[m].end <= at) l = m + 1;
      else r = m;
    }
    return l;
  }
  function sample(path, at) {
    if (!path.spans.length) return { ...path.first, at: 0, yaw: 0 };
    at = clamp(at, 0, path.length);
    const q = path.spans[indexAt(path.spans, at)];
    const u = q.from + (q.to - q.from) * clamp((at - q.at) / q.length);
    const [x, , z] = q.edge.a.p,
      [a, , b] = q.edge.b.p;
    const s = q.to > q.from ? 1 : -1;
    return { ...point(q.edge, u), at, yaw: Math.atan2(s * (a - x), s * (z - b)) };
  }
  // Average unwrapped headings over the travelled distance. A chord
  // degenerates at a hairpin or a return along the same stair. Integrating
  // the signed turn instead keeps the camera continuous through 180°.
  function pose(path, at, offset = 2.13) {
    const q = sample(path, at),
      { spans } = path;
    q.incline = 0;
    if (!(offset > 0) || !spans.length) return q;
    const start = q.at - offset,
      end = q.at + offset;
    let weight = 0,
      angle = 0;
    q.yaw = 0;
    for (let i = indexAt(spans, start); i < spans.length; i++) {
      const part = spans[i],
        s = part.to > part.from ? 1 : -1;
      const { a, b } = part.edge;
      const x = b.p[0] - a.p[0],
        y = b.p[1] - a.p[1],
        z = b.p[2] - a.p[2];
      const heading = Math.atan2(x * s, -z * s);
      const turn = Math.atan2(Math.sin(heading - angle), Math.cos(heading - angle));
      angle = weight ? angle + (Math.abs(turn) > Math.PI - 1e-6 ? Math.PI : turn) : heading;
      const t = part.end >= end || i === spans.length - 1 ? 1 : (part.end - start) / (2 * offset);
      const next = t * t * (3 - 2 * t);
      q.yaw += (next - weight) * angle;
      q.incline += (next - weight) * Math.atan2(y * s, Math.hypot(x, z));
      if (t >= 1) break;
      weight = next;
    }
    return q;
  }
  function clip(path, distance) {
    if (distance >= path.length) return path;
    const parts = [];
    for (const q of path.spans) {
      if (q.at >= distance) break;
      append(
        parts,
        q.edge,
        q.from,
        q.end <= distance ? q.to : q.from + ((q.to - q.from) * (distance - q.at)) / q.length,
      );
    }
    return measure(parts, path.first);
  }
  function circuit(g, metres = null, stops = g.tour) {
    const base = join(g, stops);
    if (metres == null) return base;
    if (!(metres >= 0 && metres <= 86400)) throw new RangeError('distance');
    const parts = [];
    for (let m = 0; m < metres; m += base.length) parts.push(...base.spans);
    return clip(measure(parts, base.first), metres);
  }
  // Match the shared walking ledger including an outstanding partial minute
  // (inside the apartment or on the balcony). The solver runs once per route.
  function advance(day, metres) {
    if (!Number.isFinite(metres) || metres < 0) throw new RangeError('distance');
    if (!metres) return day;
    const H = S.HomeDay,
      n = H.strideMinute;
    const elapsed = Math.floor((day.pending + metres + 1e-8) / n);
    if (day.at + elapsed > 1440) throw new RangeError('time');
    const legs = [],
      outdoor = [];
    for (let i = 0; i < metres; i += n) {
      const step = Math.min(n, metres - i);
      legs.push(step);
      outdoor.push([0, step]);
    }
    return H.project(day, { legs, outdoor }, { id: 'walk', input: { duration: elapsed } }).day;
  }
  function minute(day, d) {
    return day.at + Math.floor((day.pending + d + 1e-8) / S.HomeDay.strideMinute);
  }
  function csv(g, path, from) {
    const out = [
      [
        'park',
        'sim_distance_m',
        'elapsed_s',
        'latitude_deg',
        'longitude_deg',
        'scene_elevation_m',
        'way_or_model_link',
        'surface',
        'model_minute',
      ],
    ];
    function row(q) {
      const [lat, lon] = coordinate(g, q.p);
      out.push([
        g.key,
        q.at.toFixed(3),
        (q.at / S.HomeDay.speed).toFixed(3),
        lat.toFixed(7),
        lon.toFixed(7),
        q.p[1].toFixed(3),
        q.edge.way,
        q.edge.kind,
        minute(from, q.at),
      ]);
    }
    row(sample(path, 0));
    for (const s of path.spans) row({ ...point(s.edge, s.to), at: s.end });
    return out.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  // Match either language regardless of the UI language. Korean
  // spacing and accents in cafe names shouldn't change the result.
  function term(s) {
    return String(s)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/gu, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  }
  const aliases = {
    nodeul: {
      yard: '노들섬 잔디광장',
      terrace: '스탠드 계단 관람석 공연장 concert',
      roof: '옥상 rooftop',
      hall: '숲홀',
      bus: '버스 버스정류장 남행 bus stop southbound',
      northbus: '버스 버스정류장 북행 bus stop northbound',
      skybus: '버스 버스정류장 남행 한강대교스카이스위트 bus stop southbound',
      plantbus: '버스 버스정류장 북행 한강대교스카이스위트 bus stop northbound',
      urban: '한강대교 카페 브런치 북단 이촌 cafe brunch indoor garden',
      atrium: '어반플랜트 카페 실내정원 식물 자리 indoor garden cafe',
      gardenview: '어반플랜트 한강대교 카페 창문 Urban Plant garden cafe view',
      station: '지하철 9호선 918 line9 subway',
      practice: '축구공 football soccer',
      pitch: '축구장 soccer',
      jeong: '정자 노량진',
      suite: '호텔 sky suite hotel',
      wood: '숲길',
      bridge: '한강 다리',
    },
    seonyudo: {
      white: '무지개다리 footbridge',
      pond: '수생 식물원 연못 수련 수조 aquatic pond',
      lily: '수생식물원 꽃 수련 연못 water lily flower',
      water: '정수장 정화 수조 water purification garden',
      filter: '수질정화원 정수장 수조 목재 데크 filter boardwalk',
      reed: '수질정화원 정화원 데크 갈대 부들 channel reeds',
      birch: '자작나무 길 둑길 수질정화원 birches promenade',
      shade: '초록기둥',
      gallery: '선유도 이야기관',
      ivy: '담쟁이길',
      brick: '시간의 정원 아래',
      stage: '공연장 concert',
      tea: '카페 차 찻집 café 동편 양화대교',
      window: '카페 창가 찻잔 café',
      coffee: '카페 커피숍 café 서편 양화대교',
      cafe: '티하우스 아래 east tea house',
      bus: '버스 버스정류장',
      parkbus: '버스 버스정류장 양화대교 입구',
      pier: '선착장 배 보트',
      gate: '정문',
      store: '편의점 kiosk',
    },
  };
  function search(g, query) {
    if (!query.trim()) return g.names;
    const pieces = query.trim().split(/\s+/u).map(term).filter(Boolean);
    if (!pieces.length) return [];
    return g.names.filter((p) => {
      const fields = [p.ko, p.en, p.code, aliases[g.key]?.[p.code] || ''].map(term);
      return pieces.every((q) => fields.some((name) => name.includes(q)));
    });
  }
  // Destination commands require an exact, unique match. A short
  // substring is useful for search but cannot authorize a route edit.
  const routeNames = {
    nodeul: {
      yard: ['잔디광장', '노들섬 잔디마당', 'lawn', 'yard'],
      terrace: ['스탠드', 'stand'],
      stage: ['노들섬 라이브하우스'],
      skyway: ['보행교', 'sky bridge', 'skyway'],
      roof: ['루프탑', '옥상', 'rooftop'],
      hall: ['숲홀', '다목적홀'],
      wood: ['맹꽁이숲'],
      river: ['둘레길'],
      sunset: ['노을길'],
      bridge: ['한강 다리', 'Han River Bridge'],
      bus: ['03340', '노들섬 03340', '03340 정류장', 'bus stop 03340'],
      northbus: ['03341', '노들섬 03341', '03341 정류장', 'bus stop 03341'],
      ichon: ['이촌', 'Ichon'],
      naru: ['노들나루', 'Nodeulnaru'],
      skybus: ['03338', '03338 정류장', 'bus stop 03338', '한강대교 스카이스위트 정류장 03338'],
      plantbus: ['03339', '03339 정류장', 'bus stop 03339', '한강대교 스카이스위트 정류장 03339'],
      urban: ['어반플랜트', '어반플랜트 한강대교', '한강대교 카페', 'Urban Plant', 'bridge cafe'],
      atrium: ['실내정원', '어반플랜트 실내', 'indoor garden', 'atrium'],
      gardenview: ['창가', '어반플랜트 창가', 'Urban Plant window', 'garden window'],
      station: ['노들역', '노들역 2번출구', 'Nodeul Station'],
      pitch: ['축구장', 'football pitch'],
      practice: ['패스 연습', 'passing drill'],
      suite: ['Sky Suite hotel'],
      water: ['음수대'],
      southbank: ['강변계단'],
      jeong: ['정자'],
    },
    seonyudo: {
      white: ['무지개다리', 'footbridge', 'Seonyu Bridge'],
      stage: ['소극장', 'amphitheater'],
      time: ['시간정원', 'time garden'],
      bamboo: ['대나무', 'bamboo path'],
      gallery: ['선유도 이야기관'],
      pond: ['연못', '수생 식물원', 'aquatic plant garden', 'pond'],
      lily: ['수련', '수련꽃', '수련 옆길', '수련 연못', 'water lily', 'lilies'],
      water: ['수질 정화원', '정화원', 'water purification garden'],
      filter: ['정화데크', '정화원 목재 데크', '수질정화원 데크', 'filter deck', 'boardwalk'],
      reed: ['갈대', '갈대길', '갈대밭', '갈대 옆', 'reeds'],
      birch: ['자작나무', '자작나무 길', 'birch path', 'birches'],
      shade: ['녹색기둥', '초록기둥'],
      ivy: ['담쟁이길'],
      gate: ['정문', '공원 입구'],
      park: ['양화공원', 'Yanghwa Hangang Park'],
      store: ['매점', '편의점', 'park store', 'kiosk'],
      pier: ['선착장', '양화선착장', 'Yanghwa pier', 'pier'],
      willow: ['선유교 아래'],
      meadow: ['잔디길', 'meadow'],
      bank: ['강변길', '수변길'],
      cafe: ['전망카페 아래쪽'],
      tea: ['티하우스', '동편 카페', '찻집', 'tea house', 'east café'],
      window: ['창가', '티하우스 창가', '강변 창가', 'tea window'],
      coffee: ['커피하우스', '서편 카페', '서편 커피숍', 'coffee house', 'west café'],
      parkbus: ['선유도 정류장', '선유도공원 정류장', 'park bus stop'],
      bus: ['전망카페 정류장', 'café bus stop'],
    },
  };
  function itinerary(g, raw) {
    let s = String(raw).trim().normalize('NFKC').toLowerCase();
    if (!s || s.length > 256 || /[^\p{L}\p{N}\s·,.!?→>\-]/u.test(s)) return null;
    s = s
      .replace(/[.!?]+$/u, '')
      .trim()
      .replace(/\s+/gu, ' ');
    const back = /(?:왕복|(?:출발지로\s*)?돌아(?:와|오기|가자|가|오자)|\band\s+back|\bround\s+trip)$/u;
    const verbs =
      /(?:걸어(?:가(?:자|기|줘)?|보자|봐|줘|갈래)?|산책(?:하자|하기|해(?:줘)?)?|걷(?:기|자)|가(?:자|기|줘)|둘러(?:봐|보기)|걷고\s*싶어)$/u;
    const before = s;
    s = s.replace(verbs, '').trim();
    const round = back.test(s);
    s = s.replace(back, '').trim().replace(verbs, '').trim();
    const towards = /(?:까지|쪽으로|으로|에|로)$/u;
    s = s.replace(/^(?:walk|stroll|go)\s+/u, '');
    const dest = before !== s || towards.test(s) || /^(?:to|via)\s+/u.test(s);
    const from = /^from\s+(.+?)\s+(?:to|via)\s+/u.exec(s) || /^(.+?)(?:에서|부터)\s*/u.exec(s);
    let origin = '';
    if (from) {
      origin = from[1];
      s = s.slice(from[0].length);
    }
    s = s.replace(/^(?:to|via)\s+/u, '');
    // English also permits "to C via A and B".
    const via = /^(.+?)\s+via\s+(.+)$/u.exec(s);
    if (via && !/\s+to\s+/u.test(via[2])) s = via[2] + ' → ' + via[1];
    const pieces = s.split(
      /\s*(?:(?:을|를|에)?\s*(?:거쳐서?|지나서?|들러서?|들렀다가|경유해?|다음에?|그리고)|(?:와|과)(?=\s)|->|→|>|,|\b(?:and\s+then|then|via|to|and)\b)\s*/u,
    );
    if (pieces.length > 10 || !pieces.length || (!from && !dest && pieces.length < 2)) return null;
    const catalog = new Map();
    for (const n of g.names) {
      for (const label of [n.ko, n.en, ...(routeNames[g.key][n.code] || [])]) {
        const key = term(label);
        if (catalog.has(key) && catalog.get(key) !== n.code) catalog.set(key, null);
        else catalog.set(key, n.code);
      }
    }
    // Some names (갈대 수로) end in what can also be a directional
    // particle. Prefer the complete name before peeling a suffix.
    const resolve = (label, last = false) => {
      const text = label.trim().replace(/^the\s+/u, '');
      const key = term(text);
      return catalog.get(last && !catalog.has(key) ? term(text.replace(towards, '')) : key);
    };
    const stops = pieces.map((piece, i) => resolve(piece, i === pieces.length - 1)),
      start = from ? resolve(origin) : null;
    if ((from && !start) || stops.some((q) => !q)) return null;
    return { start, stops, round };
  }
  function request(raw, active = null) {
    let s = String(raw)
      .trim()
      .toLowerCase()
      .replace(/[.!?]+$/, '')
      .trim();
    const park =
      /^(?:노들(?:\s*섬)?|nodeul(?:\s*(?:island|seom))?|선유도(?:\s*공원)?|seonyu\s*-?\s*do(?:\s*park)?)/u;
    s = s.replace(/^(?:walk|stroll|visit|explore)\s+(?:(?:around|in|on|at|to)\s+)?/, '');
    const site = park.exec(s);
    if (!site) return null;
    const key = /^(?:노들|nodeul)/u.test(site[0]) ? 'nodeul' : 'seonyudo';
    if (active && active.key !== key) return null;
    let minutes = null;
    s = s
      .slice(site[0].length)
      .replace(/^\s*(?:에서|으로|까지|한 바퀴|에|을|를|로)?/u, '')
      .trim();
    const length = /(?:for\s*)?(\d{1,3})\s*(?:분간|분|minutes?|mins?)\s*/u.exec(s);
    if (length) {
      minutes = Number(length[1]);
      if (!minutes || minutes > 180) return null;
      s = (s.slice(0, length.index) + s.slice(length.index + length[0].length)).trim();
    }
    if (
      !/^(?:(?:둘레길|한\s*바퀴|산책로|공원|산책|걷기|걷자|걸어|걸어봐|둘러보기|구경|투어|방문|산책해|산책하기|walk|stroll|explore|tour|loop)\s*)*$/u.test(
        s,
      )
    ) {
      if (minutes !== null || s.length > 256) return null;
      const plan = itinerary(active || S.HanParks.create(key), s);
      if (!plan) return null;
      return { park: key, minutes, plan };
    }
    return { park: key, minutes };
  }
  // URL parameters are limited to public place, light and scene presets. A walk
  // can include health measurements and custom waypoints. Never serialize it.
  const skies = ['morning', 'noon', 'sunset', 'night'];
  function readLink(hash) {
    const match =
      /^#world\/(nodeul|seonyudo)(?:\/([a-z0-9-]{1,32})(?:\/(morning|noon|sunset|night))?(?:\/(quiet|festival))?)?$/.exec(
        hash,
      );
    if (!match) return null;
    return {
      park: match[1],
      spot: match[2] || '',
      light: skies.indexOf(match[3]),
      setting: match[4] || 'park',
    };
  }
  function spotCode(g, v) {
    // A camera stop may have the same name as a walking destination.
    return g.names.some((n) => n.code === v.key) ? 'view-' + v.key : v.key;
  }
  function link(g, place, vista, light, setting = 'park') {
    const site = '#world/' + g.key;
    const slug = vista ? spotCode(g, vista) : place?.code;
    const sky = skies[light];
    const tail = setting === 'quiet' || setting === 'festival' ? '/' + setting : '';
    if (!slug && !sky && !tail) return site;
    return site + '/' + (slug || 'all') + (sky ? '/' + sky : '') + tail;
  }
  S.HanRoute = Object.freeze({
    readLink,
    spotCode,
    link,
    request,
    itinerary,
    search,
    nearest,
    point,
    mark,
    route,
    measure,
    join,
    sample,
    pose,
    clip,
    circuit,
    advance,
    minute,
    csv,
  });
})(globalThis.HWMStudio);
