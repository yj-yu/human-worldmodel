/* A player and the fitted spread model predict the same next outdoor reading.
 * Archive times are local labels. UTC arithmetic here avoids DST and time-zone
 * shifts on the player's computer. See tools/evidence/OUTDOOR_INTERVAL.md.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    data = S.HomeRangesData;
  const rounds = 5;
  // Each block holds a continuous sequence. The timestamp precedes triples of
  // mean x 100, district count, population SD x 100. Keep outcomes out of the
  // question object, including the reporting mask for the next hour.
  function catalog(runs) {
    const bank = [];
    for (const row of runs) {
      const start = Date.parse(row[0] + ':00:00Z');
      for (let i = 7; i < row.length; i += 3) {
        const time = start + ((i - 1) / 3) * 3600000;
        const stamp = new Date(time).toISOString().slice(0, 13);
        bank.push({
          time,
          stamp,
          read() {
            return row[i] / 100;
          },
          question: {
            stamp,
            previous: row[i - 6] / 100,
            mean: row[i - 3] / 100,
            stations: row[i - 2],
            spread: row[i - 1] / 100,
          },
        });
      }
    }
    return bank;
  }
  let holdout;
  function request(text) {
    const m =
      /^(?:(?:서울|seoul)\s*)?(?:(?:다음\s*(?:한|1)\s*시간|다음\s*시간|next[ -]hour)\s*)?(?:실외\s*)?(?:초?미세먼지|pm\s*2\.5|air)\s*(?:를|을)?\s*(?:예측(?:하기|해(?:\s*줘)?)?|맞히기|맞추기|게임|도전|game|quiz|challenge|forecast)(?:\s+(\d{4}-\d{2}-\d{2})[ t]+(\d{1,2})(?:시|:00)?)?[.!? ]*$/iu.exec(
        text,
      );
    if (!m) return null;
    return m[1] ? m[1] + 'T' + m[2].padStart(2, '0') : 'any';
  }
  function create(first = 'any', random = Math.random) {
    holdout ??= catalog(data.runs);
    let available = holdout;
    const deck = [];
    for (let i = 0; i < rounds; i++) {
      const entry =
        i === 0 && first !== 'any'
          ? available.find((x) => x.stamp === first)
          : available[Math.floor(random() * available.length)];
      if (!entry) throw new RangeError('rangeDate');
      deck.push(entry);
      // Never present an earlier outcome as a clue for another turn.
      available = available.filter(
        (x) => x.stamp.slice(0, 10) !== entry.stamp.slice(0, 10) && Math.abs(x.time - entry.time) > 7200000,
      );
    }
    let at = 0;
    const log = [];
    return {
      get current() {
        return deck[at].question;
      },
      get index() {
        return at;
      },
      get result() {
        return log[at];
      },
      log,
      reveal(band) {
        if (log[at]) return;
        const { question: q, read } = deck[at],
          actual = read(),
          model = predict(q);
        const score = (x) => ({ ...x, score: loss(x, actual) });
        log.push({ q, actual, model: score(model), user: score(band) });
      },
      next() {
        if (!log[at] || at === rounds - 1) return false;
        at++;
        return true;
      },
    };
  }
  function range(center, radius) {
    if (!Number.isFinite(center + radius) || center < 0 || radius < 0) throw new RangeError('range');
    return { low: Math.max(0, center - radius), high: center + radius };
  }
  function predict({ previous, mean, stations, spread }) {
    const d = mean - previous,
      a = Math.abs(d);
    const x = [1, Math.log1p(mean), Math.log1p(a), d / (1 + a), stations / 25, Math.log1p(spread)];
    const { beta, multiplier } = data.model;
    return range(mean, multiplier * Math.exp(x.reduce((r, v, i) => r + v * beta[i], 0)));
  }
  function loss({ low, high }, y) {
    return high - low + 10 * Math.max(0, low - y, y - high);
  }
  // Replay a constant boundary for an hour from the current room and hold
  // current minute ventilation fixed. Nothing is committed to the day.
  function replay({ indoor, ventilation, maxAch, opening, cadr }, outdoor) {
    const p = S.HomeParticles,
      rates = p.rates({ opening, maxAch, cadr });
    let inspired = 0;
    for (let i = 0; i < 60; i++) {
      const step = p.step(rates, indoor, outdoor, ventilation, ventilation);
      indoor = step.indoor;
      inspired += step.inspired;
    }
    return { indoor, inspired };
  }
  function csv(log) {
    const columns = [
      'seoul_label',
      'previous_ug_m3',
      'current_ug_m3',
      'current_districts',
      'current_sd_ug_m3',
      'observed_next_ug_m3',
      'user_low',
      'user_high',
      'user_score',
      'spread_low',
      'spread_high',
      'spread_score',
      'initial_room_ug_m3',
      'fixed_ventilation_l_min',
      'full_open_ach',
      'window_pct',
      'cadr_m3_h',
      'final_room_ug_m3',
      'inspired_ug',
      'reference_cadr_m3_h',
      'reference_inspired_ug',
    ];
    const rows = log.map(({ q, actual, user, model, room }) => {
      const current = replay(room, actual),
        other = room.cadr ? 0 : 300;
      return [
        q.stamp + ':00',
        q.previous,
        q.mean,
        q.stations,
        q.spread,
        actual,
        user.low,
        user.high,
        user.score,
        model.low,
        model.high,
        model.score,
        room.indoor,
        room.ventilation,
        room.maxAch,
        room.opening,
        room.cadr,
        current.indoor,
        current.inspired,
        other,
        replay({ ...room, cadr: other }, actual).inspired,
      ].map((v) => (typeof v === 'number' ? Number(v.toFixed(8)) : v));
    });
    return [columns, ...rows].map((v) => v.join(',')).join('\n') + '\n';
  }
  S.HomeRanges = Object.freeze({ request, create, catalog, rounds, range, predict, loss, replay, csv });
})(globalThis);
