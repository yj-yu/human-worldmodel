/* Park trials are detached from the saved day. A turn along the path
 * may span several minutes at playback speed. Always project from the
 * same origin to keep a seek, replay and export exactly equivalent. */
(function (S) {
  'use strict';
  const H = S.HomeDay,
    P = S.HanParks,
    R = S.HanRoute;
  const metrics = [
    ['hr', '심박수', 'Pulse', 0],
    ['glucose', '혈당', 'Glucose', 1],
    ['bladder', '방광에 남은 양', 'Bladder', 1],
    ['oxygen', '산소 섭취량', 'Oxygen uptake', 2],
    ['ventilation', '분당 환기량', 'Ventilation', 1],
    ['energy', '누적 활동 에너지', 'Active energy', 1],
    ['steps', '누적 걸음 수', 'Steps', 0],
    ['inspiredPM', '누적 들숨 PM₂.₅', 'Inhaled PM₂.₅', 2],
  ];
  function make(g, day, minutes) {
    const history = [];
    let path,
      at = 0,
      future,
      rest,
      issue = '',
      mode = 'tour',
      goal = '',
      short = false,
      arrivals = [];
    const cap = 180 * H.strideMinute;
    const max = Math.max(0, Math.min(cap, (1440 - day.at) * H.strideMinute - day.pending));
    function use(wanted, position = 0, newMode = 'tour', name = '', stash = true, visits = []) {
      if (!wanted.length) return false;
      // An itinerary can still be inspected if there is no time to record.
      const q = R.clip(wanted, max || cap);
      let projected = null,
        baseline = null,
        warning = '';
      if (max)
        try {
          projected = R.advance(day, q.length);
          const dt = projected.at - day.at;
          baseline = dt ? H.wait(day, dt) : day;
        } catch (e) {
          if (!(e instanceof RangeError)) throw e;
          projected = null;
          warning = e.message;
        }
      else warning = 'time';
      if (stash && path) {
        history.push({ path, at, mode, goal, short, arrivals });
        if (history.length > 32) history.shift();
      }
      path = q;
      at = P.clamp(position, 0, q.length);
      mode = newMode;
      goal = name;
      arrivals = visits;
      future = projected;
      rest = baseline;
      issue = warning;
      short = wanted.length > q.length + 0.01;
      return true;
    }
    function tour(n = null, remember = true, shore = false) {
      if (n != null && (!Number.isInteger(n) || n < 1 || n > 180)) throw new RangeError('duration');
      const length = n == null ? null : n * H.strideMinute;
      if (shore && g.shoreTrip)
        return use(R.circuit(g, length, g.shoreTrip.tour), 0, n ? 'shore-time' : 'shore', '', remember);
      return use(R.circuit(g, length), 0, n ? 'time' : 'tour', '', remember);
    }
    function undo() {
      if (!history.length) return false;
      const old = history.pop();
      use(old.path, old.at, old.mode, old.goal, false, old.arrivals);
      short = old.short;
      return true;
    }
    function seek(metres) {
      if (Number.isFinite(metres)) at = P.clamp(metres, 0, path.length);
      return at;
    }
    // Assemble every leg before changing the trial. A multi-stop edit
    // has a single undo entry. No jumps are allowed in a walked prefix.
    function draft(plan, append = false) {
      if (!Array.isArray(plan?.stops) || !plan.stops.length || plan.stops.length > 10) return null;
      const n = append ? path.length : at;
      if (n + 0.01 >= (max || cap)) return { issue: 'time' };
      if (plan.start && typeof plan.start !== 'string') return null;
      if (plan.start && n > 0.001) return { issue: 'origin' };
      const first = plan.start ? R.mark(g, plan.start) : null;
      if (plan.start && !first) return null;
      const prefix = first ? R.measure([], first) : R.clip(path, n);
      const from = prefix.last;
      const points = plan.stops.map((code) => (typeof code === 'string' ? R.mark(g, code) : null));
      if (points.some((q) => !q)) return null;
      const known = g.names.find((q) => P.gap(q.p, from.p) < 0.042);
      const origin = first?.code || known?.code || '';
      const visits = arrivals.filter((v) => n > 0.001 && v.at <= n + 0.00001);
      if (!visits.length && n > 0.001) {
        const start = g.names.find((q) => P.gap(q.p, prefix.first.p) < 0.042);
        visits.push({ at: 0, code: start?.code || '' });
      }
      if (!visits.length || Math.abs(visits.at(-1).at - n) > 0.001) visits.push({ at: n, code: origin });
      if (plan.round) points.push({ ...from, code: origin });
      const parts = prefix.spans.slice();
      let cursor = from,
        d = n;
      for (const point of points) {
        const leg = R.route(g, cursor, point);
        for (const span of leg) {
          parts.push(span);
          d += span.length;
        }
        if (leg.length || visits.at(-1).code !== (point.code || ''))
          visits.push({ at: d, code: point.code || '' });
        cursor = point;
      }
      if (d < n + 0.01) return { issue: 'same' };
      return { path: R.measure(parts, prefix.first), visits, cut: d > (max || cap) + 0.01 };
    }
    function itinerary(plan, append = false) {
      const result = draft(plan, append);
      if (!result || result.issue) return false;
      return use(
        result.path,
        at,
        'itinerary',
        result.cut ? '' : result.visits.at(-1).code,
        true,
        result.visits,
      );
    }
    function go(point, append = false) {
      if (point.code) {
        if (!R.mark(g, point.code) || g.edges[point.edge?.index] !== point.edge) return false;
        return itinerary({ stops: [point.code] }, append);
      }
      const n = append ? path.length : at;
      if (n + 0.01 >= (max || cap)) return false;
      const prefix = R.clip(path, n);
      const spans = R.route(g, prefix.last, point);
      if (!spans.length) return false;
      const line = R.measure([...prefix.spans, ...spans], prefix.first);
      const kept = arrivals.filter((v) => v.at <= n + 0.00001);
      if (kept.length) kept.push({ at: line.length, code: '' });
      return use(line, at, 'custom', '', true, kept);
    }
    function minute(m = at) {
      return future ? Math.min(R.minute(day, m), future.at) : day.at;
    }
    function reading(key, m = at) {
      const t = minute(m);
      return {
        base: H.value(day, key),
        walk: H.value(future || day, key, t),
        home: H.value(rest || day, key, t),
      };
    }
    function adopt() {
      if (!future || !max || at < 0.01) throw new RangeError('distance');
      return at >= path.length ? future : R.advance(day, at);
    }
    function report() {
      if (!future) throw new RangeError('time');
      const headings = [
        'model_minute',
        'park',
        'distance_m',
        'latitude_deg',
        'longitude_deg',
        'scene_elevation_m',
      ];
      for (const [name] of metrics) headings.push('walk_' + name, 'indoor_rest_' + name);
      const rows = [headings.join(',')];
      const add = (m) => {
        const loc = R.sample(path, m);
        const [lat, lon] = P.coordinate(g, loc.p);
        const line = [minute(m), g.key, m.toFixed(3), lat.toFixed(7), lon.toFixed(7), loc.p[1].toFixed(2)];
        for (const [key] of metrics) {
          const { walk, home } = reading(key, m);
          line.push(walk?.toFixed(5) ?? '', home?.toFixed(5) ?? '');
        }
        rows.push(line.join(','));
      };
      add(0);
      for (let t = 1; t <= future.at - day.at; t++) {
        const m = t * H.strideMinute - day.pending;
        if (m < path.length - 1e-8) add(m);
      }
      add(path.length);
      return rows.join('\r\n') + '\r\n';
    }
    tour(minutes, false);
    return {
      get path() {
        return path;
      },
      get at() {
        return at;
      },
      get future() {
        return future;
      },
      get goal() {
        return goal;
      },
      get mode() {
        return mode;
      },
      get issue() {
        return issue;
      },
      get short() {
        return short;
      },
      get edits() {
        return history.length;
      },
      get arrivals() {
        return arrivals;
      },
      max,
      draft,
      itinerary,
      go,
      tour,
      undo,
      adopt,
      reading,
      minute,
      seek,
      report,
      pose: () => R.pose(path, at),
    };
  }
  S.HanWalk = Object.freeze({ metrics, make });
})(globalThis.HWMStudio);
