/* Independent distance control on the same breathing frame. A different
 * destination shares the current prefix or returns to the common junction. */
(function (S) {
  'use strict';
  const T = S.AirwayTravel,
    clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const origin = () => ({ yaw: 0, pitch: 0, zoom: 1 });
  // Bound optical rotation as well as mm/s. Turning can be fastest at a
  // wide fork. Limit each end of an edge by its strongest heading change,
  // then propagate a braking and acceleration envelope along the polyline.
  function pace(path) {
    const a = path.stops,
      basis = T.frames(path),
      last = a.length - 1;
    const v = a.map((u) => clamp(3.2 * u.r, 6, 19));
    const lengths = a.slice(1).map((u, i) => u.distance - a[i].distance);
    for (const [i, d] of lengths.entries()) {
      const b = basis[i].front,
        c = basis[i + 1].front;
      const cosine = clamp(b[0] * c[0] + b[1] * c[1] + b[2] * c[2], -0.999999, 1);
      // Peak angular derivative of the normalized interpolation between b,c.
      const rate = (2 * Math.sqrt((1 - cosine) / (1 + cosine))) / d;
      const limit = 0.58 / Math.max(0.001, rate);
      v[i] = Math.min(v[i], limit);
      v[i + 1] = Math.min(v[i + 1], limit);
    }
    const acceleration = 26;
    const reach = (s, d) => Math.sqrt(s * s + 2 * acceleration * d);
    for (let i = last - 1; i >= 0; i--) v[i] = Math.min(v[i], reach(v[i + 1], lengths[i]));
    for (let i = 1; i <= last; i++) v[i] = Math.min(v[i], reach(v[i - 1], lengths[i - 1]));
    const times = [0],
      slope = [];
    for (const [i, d] of lengths.entries()) {
      const dt = (2 * d) / (v[i] + v[i + 1]);
      times.push(times[i] + dt);
      slope.push((v[i + 1] - v[i]) / dt);
    }
    // Piecewise constant acceleration. Invert with the numerically stable
    // quadratic root, including the case of zero acceleration.
    function at(d) {
      const i = T.station(path, d).i;
      const x = clamp(d - a[i].distance, 0, lengths[i]);
      return times[i] + (2 * x) / (v[i] + Math.sqrt(v[i] * v[i] + 2 * slope[i] * x));
    }
    function distance(time) {
      if (time <= 0) return 0;
      if (time >= times[last]) return path.end;
      let i = 0,
        j = last;
      while (j > i + 1) {
        const k = (i + j) >> 1;
        if (times[k] <= time) i = k;
        else j = k;
      }
      const t = time - times[i];
      return a[i].distance + t * (v[i] + 0.5 * slope[i] * t);
    }
    return { at, distance, duration: times[last] };
  }
  const speeds = new WeakMap();
  function profile(path) {
    if (!speeds.has(path)) speeds.set(path, pace(path));
    return speeds.get(path);
  }
  function stops(path) {
    const checkpoints = [0];
    let last = 0;
    for (const a of path.forks) {
      checkpoints.push(a.distance - Math.min(17, 2.8 * a.r, 0.62 * (a.distance - last)));
      last = a.distance;
    }
    checkpoints.push(path.end);
    return checkpoints;
  }
  function create(graph) {
    const start = graph.choose();
    const nav = {
      ...origin(),
      path: start,
      d: stops(start)[1],
      goal: null,
      mode: 0,
      air: true,
      measure: false,
      pins: [],
      baseline: null,
    };
    const reset = () => Object.assign(nav, origin());
    const stop = () => {
      nav.goal = null;
    };
    const seek = (d) => {
      stop();
      nav.d = clamp(d, 0, nav.path.end);
    };
    const home = () => {
      stop();
      reset();
    };
    function aim(a, b) {
      nav.yaw = (nav.yaw + a) % (2 * Math.PI);
      nav.pitch = clamp(nav.pitch + b, -1.52, 1.52);
    }
    function zoom(k) {
      nav.zoom = clamp(nav.zoom * k, 0.72, 2.7);
    }
    function approach(path, node) {
      const j = path.forks.indexOf(node);
      return j >= 0 ? stops(path)[j + 1] : node.distance;
    }
    function head(path, d) {
      const common = graph.shared(nav.path, path);
      const back = nav.d > common.distance + 0.001;
      nav.path = path;
      seek(d ?? (back ? approach(path, common) : nav.d));
      if (back || d != null) reset();
      return back;
    }
    function open(id = 0, lobe = -1) {
      const node = graph.nodes[id];
      const path = graph.choose(id, lobe, nav.path);
      if (!id) head(path, stops(path)[1]);
      else head(path, node.distance);
    }
    function step(sign, animate) {
      const list = stops(nav.path);
      const goal =
        sign > 0 ? list.find((x) => x > nav.d + 0.05) : list.reverse().find((x) => x < nav.d - 0.05);
      home();
      if (goal == null) return;
      if (animate) nav.goal = goal;
      else seek(goal);
    }
    function branch(index, animate) {
      const fork = graph.junction(nav.path, nav.d);
      const next = fork?.branches[index];
      if (!next) return;
      head(next.route);
      home();
      const k = nav.path.forks.indexOf(fork.at);
      const goal = stops(nav.path)[k + 2];
      if (animate) nav.goal = goal;
      else seek(goal);
    }
    function sweep() {
      if (nav.goal != null) return stop();
      const forward = Math.cos(nav.yaw) >= 0;
      if (forward && nav.d >= nav.path.end - 0.025) seek(0);
      if (!forward && nav.d <= 0.025) seek(nav.path.end);
      nav.goal = forward ? nav.path.end : 0;
    }
    function tick(dt) {
      if (nav.goal == null) return;
      const q = profile(nav.path),
        remaining = q.at(nav.goal) - q.at(nav.d);
      const elapsed = clamp(dt, 0, 0.115);
      if (Math.abs(remaining) <= elapsed) seek(nav.goal);
      else nav.d = q.distance(q.at(nav.d) + Math.sign(remaining) * elapsed);
    }
    function measure(value) {
      nav.measure = value;
      nav.pins.length = 0;
      nav.baseline = null;
    }
    function pin(hit, tr) {
      if (!hit) return;
      if (nav.pins.length === 2) measure(true);
      nav.pins.push(hit);
      if (nav.pins.length === 2) nav.baseline = S.AirwayProbe.span(...nav.pins, tr);
    }
    function turn() {
      home();
      nav.yaw = Math.PI;
    }
    function lookBack() {
      if (Math.cos(nav.yaw) > 0) turn();
      else home();
    }
    return {
      nav,
      graph,
      reset,
      home,
      stop,
      aim,
      zoom,
      seek,
      open,
      head,
      step,
      branch,
      sweep,
      tick,
      measure,
      pin,
      lookBack,
    };
  }
  S.AirwayNavigation = Object.freeze({ create, stops, profile });
})(globalThis.HWMStudio);
