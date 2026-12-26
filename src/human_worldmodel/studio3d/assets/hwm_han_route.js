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
  function request(raw) {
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
    )
      return null;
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
