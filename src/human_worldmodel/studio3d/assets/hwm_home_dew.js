/* A reversible window experiment. A follows the diary or a new schedule.
 * B repeats its conditions and changes one outdoor opening from a chosen
 * instant. Both have independent evaporation and film histories. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    W = S.HomeMoisture,
    H = S.HomeDay;
  const defaults = Object.freeze({
    mode: 'trial',
    temperature: 22,
    humidity: 70,
    dish: 'ramyeon',
    cover: false,
    work: 12,
    watts: 100,
    rest: 20,
    glass: 13,
    supply: 40,
    mixing: 1,
    opening: 100,
    after: 8,
  });
  function check(b) {
    if (!b) throw new RangeError('dewSyntax');
  }
  const integer = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
  // Only an explicit, complete action goes into the reversible comparison.
  // Do not promote arbitrary text about windows or wiping to an action.
  function wiping(s) {
    return /^(?:(?:거실\s*)?(?:유리창?|창(?:문|유리)?)(?:을|를)?\s*(?:한\s*번\s*)?(?:닦고|닦기|닦아(?:\s*(?:줘|주세요))?|닦는다)|wipe\s+(?:the\s+)?(?:living(?:\s+room)?\s+)?(?:window|glass)(?:\s+once)?)[.!? ]*$/iu.test(
      s,
    );
  }
  // A suffix delegates the preceding free-form plan to the ordinary
  // household parser. No special-case interpretation of meals or motion.
  function request(raw) {
    const source = raw
      .normalize('NFKC')
      .trim()
      .replace(/[.!? ]+$/u, '');
    if (wiping(source)) return { mode: 'trial', wipe: true };
    const marker =
      /(?:^|[,;]\s*|\s+(?:그리고|and)\s+)(?:(?:거실\s*)?창(?:문|가|유리)?(?:의|에)?\s*)?(?:결로|(?:맺힌\s*)?물방울|맺힌\s*물|이슬점|(?:show\s+)?(?:window\s+)?(?:condensation|dew\s+point|moisture\s+on\s+(?:the\s+)?window))(?=$|\s|[을를이])(?:을|를|이)?(?:\s*(?:보기|보여\s*줘|확인|알려\s*줘))?(?:\s*(비교|실험|compare|study))?/iu.exec(
        source,
      );
    if (!marker) return null;
    const text = source.slice(0, marker.index).trim();
    const rest = source.slice(marker.index + marker[0].length).trim();
    const mode = text ? 'route' : marker[1] || rest ? 'trial' : 'history';
    const cfg = { mode };
    if (text) cfg.text = text;
    if (!rest) return cfg;
    const m =
      /^(?:(?:유리(?:\s*온도)?|glass)\s*)?(\d+(?:\.\d)?)\s*(?:도|°\s*c?|c)(?:[,\s]+(?:(?:유입(?:\s*습도)?|supply)\s*)?(\d+)\s*%)?(?:[,\s]+(?:after\s*)?(\d+)\s*(?:분(?:\s*뒤(?:에)?)?|minutes?|mins?))?(?:[,\s]+(?:(?:창(?:문)?|open)\s*)?(\d+)\s*%)?$/iu.exec(
        rest,
      );
    check(m);
    const [g, h, d, p] = m.slice(1).map((x) => (x == null ? null : Number(x)));
    check(
      g >= 0 &&
        g <= 40 &&
        (h == null || integer(h, 0, 100)) &&
        (d == null || integer(d, 0, 1440)) &&
        (p == null || integer(p, 0, 100)),
    );
    cfg.glass = g;
    if (h != null) cfg.supply = h;
    if (d != null) cfg.after = d;
    if (p != null) cfg.opening = p;
    return cfg;
  }
  // This controlled trial starts with clean air set to the chosen RH
  // and dry fabric. The person's previous events stay in the body solve.
  function trial(day, cfg) {
    const { temperature, humidity, dish, cover, work, watts, rest } = cfg;
    check(
      ['none', 'water', 'ramyeon'].includes(dish) &&
        typeof cover === 'boolean' &&
        integer(work, 0, 60) &&
        integer(watts, 50, 200) &&
        integer(rest, 1, 120),
    );
    let draft = H.vent(H.climate(day, temperature, humidity), 0);
    const put = (id, input) => {
      draft = H.stage(draft, { position: S.HomeMap.stations[id][0], legs: [] }, { id, input });
    };
    if (dish !== 'none') {
      const pot = { dish, cover, watts: 1400, ...(dish === 'water' ? { fill: 750, simmer: 6 } : {}) };
      put('hob', S.HomeHob.cook(draft, pot));
    }
    if (work) put('bike', { kind: 'ergometer', amount: watts, duration: work, rpm: 75 });
    put('sofa', { kind: 'rest', duration: rest });
    const end = H.evaluate(draft);
    return { ...end, entry: { at: day.at, events: day.events }, log: end.log.slice(day.log.length) };
  }
  function route(track) {
    const samples = S.HomeAirReplay.schedule(track);
    const zones = new Map();
    for (const { at, point } of samples) {
      zones.set(at, W.roomAt([point[0], point[2]]));
    }
    return { day: track.day, begin: track.start.at, zones };
  }
  function setup(day, spec, track) {
    if (spec.mode === 'route') {
      check(track && track.day.at > track.start.at);
      return route(track);
    }
    if (spec.mode === 'trial') return { day: trial(day, spec), begin: day.at };
    check(spec.mode === 'history');
    return { day, begin: day.entry.at };
  }
  function paired(base, spec) {
    const { day, begin, zones } = base;
    const { glass, supply, mixing, opening, after, fabric = 'cotton' } = spec;
    const end = day.at;
    check(integer(after, 0, 1440) && integer(opening, 0, 100));
    const config = { glass, supply, mixing, fabric, zones };
    const switchAt = begin + Math.min(after, end - begin);
    const a = W.create(day, config);
    const wipes = spec.wipes;
    const b = W.create(day, { ...config, switchAt, opening: spec.sameWindow ? null : opening, wipes });
    const values = [];
    let j = 0;
    for (let t = begin; t <= end; t++) {
      // Locations and activities describe the minute that just elapsed.
      while (j < day.log.length && day.log[j].end < t) j++;
      const id = t > begin ? day.log[j]?.id : null;
      values.push({ at: t, id: id ?? 'start', a: a.read(t), b: b.read(t) });
    }
    function read(at) {
      return Number.isInteger(at) && at >= begin && at <= end ? values[at - begin] : null;
    }
    return { day, begin, end, switchAt, values, read, config: { ...spec, fabric } };
  }
  const fromBody = (s) => s.breath + s.shirt + s.forehead;
  const massKeys = [
    'initial',
    'control',
    'inlet',
    'outlet',
    'cooking',
    'breath',
    'shirt',
    'forehead',
    'sweat',
    'unassigned',
    'cloth',
    'face',
    'runoff',
    'water',
    'film',
    'condensed',
    'returned',
    'drained',
    'wiped',
    'bulk',
    'error',
  ];
  const massNames = [
    'initial_air',
    'humidity_control',
    'outdoor_in',
    'outdoor_out',
    'pot',
    'respiratory',
    'shirt_evaporated',
    'forehead_evaporated',
    'extra_sweat',
    'sweat_unassigned',
    'shirt_retained',
    'forehead_retained',
    'sweat_runoff',
    'air',
    'glass',
    'condensed',
    're_evaporated',
    'glass_runoff',
    'towel',
    'bulk_excess',
    'residual',
  ];
  const format = (x) => (x == null ? '' : x.toFixed(8));
  function csv(pair) {
    const lines = [
      [
        'branch',
        'mode',
        'minute',
        'elapsed_min',
        'minute_of_day',
        'previous_visit',
        'source_zone',
        'switch_min',
        'opening_pct',
        'temperature_C',
        'glass_C',
        'supply_indoor_RH_pct',
        'mixing_factor',
        'fabric',
        'heart_rate_bpm',
        'ventilation_L_min',
        'glucose_mg_dL',
        'body_vapour_g',
        'same_opening',
        ...W.names.slice(0, 3).flatMap((room) => [room + '_wiped_area_m2', room + '_wiped_film_g']),
        ...massNames.map((name) => name + '_g'),
        ...W.names.flatMap((name) =>
          ['rh_pct', 'vapour_hPa', 'dew_C', 'air_g', 'glass_g', 'film_um'].map((k) => name + '_' + k),
        ),
      ].join(','),
    ];
    for (const point of pair.values)
      for (const k of ['a', 'b']) {
        const s = point[k];
        lines.push(
          [
            k.toUpperCase(),
            pair.config.mode,
            s.at,
            s.at - pair.begin,
            (s.at + pair.day.start) % 1440,
            point.id,
            point.at === pair.begin ? '' : W.names[s.where],
            pair.switchAt,
            s.opening,
            s.temperature,
            s.glass,
            s.supply,
            pair.config.mixing,
            pair.config.fabric,
            ...['hr', 'ventilation', 'glucose'].map((name) => format(pair.day.run.data[name][point.at])),
            format(fromBody(s)),
            pair.config.sameWindow ? 1 : 0,
            ...W.names.slice(0, 3).flatMap((_, i) => {
              const wiped = s.patches?.[i]?.filter((p) => p.id) ?? [];
              return [
                wiped.reduce((n, p) => n + p.area, 0),
                wiped.reduce((n, p) => n + p.area * p.depth, 0),
              ].map(format);
            }),
            ...massKeys.map((name) => format(s[name])),
            ...s.rooms.flatMap((r) =>
              [r.humidity, r.pressure * 10, r.dew, r.mass, r.film, r.depth].map(format),
            ),
          ].join(','),
        );
      }
    return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeDew = Object.freeze({ defaults, request, wiping, trial, setup, paired, fromBody, csv });
})(globalThis);
