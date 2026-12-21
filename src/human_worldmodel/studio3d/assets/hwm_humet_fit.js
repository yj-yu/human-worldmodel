/* Free-running training on aggregate moments, local to this tab. The held-out
 * results are never used to fit. See tools/evidence/humet_trajectory.py. */
(function (S) {
  'use strict';
  const { settings, trajectory } = S.HumetData;
  const { xx, xy, yy } = trajectory.moments;
  const { decay, history_decay: half } = settings;
  const dot = (x, y) => {
    let sum = 0;
    for (let i = 0; i < x.length; i++) sum += x[i] * y[i];
    return sum;
  };
  const vec = (n) => new Float64Array(n);
  const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i));

  // Convert the lower Cholesky factor of the hourly normal equations into
  // a preconditioner with one 3 by 3 diagonal block per feature pair.
  function precondition(l) {
    const k = l.length,
      n = k * 3;
    const inverse = rows(k, (j) => {
      const a = vec(k);
      for (let i = j; i < k; i++) {
        let v = i === j ? 1 : 0;
        for (let u = j; u < i; u++) v -= l[i][u] * a[u];
        a[i] = v / l[i][i];
      }
      return a;
    });
    const pre = rows(n, () => vec(n));
    for (let i = 0; i < k; i++)
      for (let j = 0; j < k; j++) {
        const a = dot(inverse[i], inverse[j]);
        for (let d = 0; d < 3; d++) pre[i * 3 + d][j * 3 + d] = a;
      }
    return pre;
  }

  function objective(k, penalty) {
    const n = k * 3;
    const factors = [1, 0, 0, 0, ...decay, half, half, half].slice(0, k);
    const gains = rows(4, (h) => factors.map((v) => v ** h));
    // The same onset design Z supplies all future inputs. maps[h] is the
    // coefficient matrix of the raw prediction at hour h+1 in that basis.
    return (w) => {
      const gradient = vec(n),
        maps = rows(4, () => vec(n)),
        residual = rows(4, () => vec(n));
      let loss = 0;
      for (let i = 3; i < n; i++) {
        gradient[i] = penalty * w[i];
        loss += gradient[i] * w[i];
      }
      for (let h = 0; h < 4; h++) {
        const here = maps[h],
          prev = maps[h - 1],
          e = residual[h],
          gram = xx[h >> 1];
        for (let j = 0; j < k; j++)
          for (let d = 0; d < 3; d++) {
            const off = j * 3 + d;
            let v = gains[h][j] * w[off];
            if (h) for (let u = 0; u < 3; u++) v += prev[j * 3 + u] * w[3 + 3 * u + d];
            here[off] = v;
          }
        loss += yy[h];
        for (let i = 0; i < k; i++)
          for (let d = 0; d < 3; d++) {
            let v = 0;
            for (let j = 0; j < k; j++) v += gram[i][j] * here[j * 3 + d];
            const target = xy[h][i][d];
            e[i * 3 + d] = v - target;
            loss += (v - 2 * target) * here[i * 3 + d];
          }
      }
      for (let h = 3; h >= 0; h--) {
        const e = residual[h];
        for (let j = 0; j < k; j++)
          for (let d = 0; d < 3; d++) {
            const off = j * 3 + d,
              v = e[off];
            gradient[off] += gains[h][j] * v;
            if (h)
              for (let u = 0; u < 3; u++) {
                const slot = 3 + 3 * u + d;
                gradient[slot] += maps[h - 1][j * 3 + u] * v;
                residual[h - 1][j * 3 + u] += w[slot] * v;
              }
          }
      }
      return { loss: loss / 2, gradient };
    };
  }

  // Inverse BFGS on the untruncated trajectories with a sufficient-decrease
  // line search. Only the inputs and approved penalties from the local fit UI
  // enter this path. A failed fit must not be labeled as a successful one.
  function train(hourly, l) {
    const k = l.length,
      n = 3 * k;
    const objectiveAt = objective(k, hourly.penalty),
      init = precondition(l);
    let hessian = init.map((row) => row.slice());
    let w = Float64Array.from(hourly.weights.slice(0, k).flat());
    let current = objectiveAt(w);
    const losses = [2 * current.loss];
    const slope = () => Math.max(...current.gradient.map(Math.abs));
    const step = () => Float64Array.from(hessian, (r) => -dot(r, current.gradient));
    for (let iter = 0; iter < 400 && slope() > 1e-5; iter++) {
      let dx = step();
      if (dot(dx, current.gradient) >= 0) {
        hessian = init.map((row) => row.slice());
        dx = step();
      }
      let nextW,
        next,
        accepted = false;
      for (let tries = 0; tries < 42; tries++) {
        nextW = w.map((v, i) => v + dx[i]);
        next = objectiveAt(nextW);
        if (Number.isFinite(next.loss) && next.loss <= current.loss + 1e-4 * dot(dx, current.gradient)) {
          accepted = true;
          break;
        }
        for (let i = 0; i < n; i++) dx[i] *= 0.5;
      }
      if (!accepted) break;
      const diff = next.gradient.map((v, i) => v - current.gradient[i]);
      const scale = dot(dx, diff);
      if (scale > 1e-12) {
        const v = Float64Array.from(hessian, (r) => dot(r, diff));
        const factor = (1 + dot(diff, v) / scale) / scale;
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            hessian[i][j] += factor * dx[i] * dx[j] - (v[i] * dx[j] + dx[i] * v[j]) / scale;
          }
      }
      w = nextW;
      current = next;
      losses.push(current.loss * 2);
    }
    if (!(slope() <= 1e-5) || !w.every(Number.isFinite)) throw new RangeError('HuMet training did not converge');
    const weights = hourly.weights.map((row, i) =>
      i < k ? Array.from(w.subarray(i * 3, 3 * i + 3)) : row.slice(),
    );
    return {
      ...hourly,
      objective: 'trajectory',
      weights,
      trajectory_report_sha256: trajectory.report_sha256,
      training: {
        iterations: losses.length - 1,
        losses,
        gradient_max: slope(),
        method: 'BFGS, Armijo, initialized at the hourly fit',
        objective:
          'Penalized sum of squared errors in raw standardized rollouts, two or four hours per episode. No clipping during training.',
      },
    };
  }
  S.HumetFit = Object.freeze({ train });
})(globalThis.HWMStudio);
