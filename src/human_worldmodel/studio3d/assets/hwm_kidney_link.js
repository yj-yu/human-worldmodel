/* Couple a change in one renal resistance to the cycle mean of a fixed
 * cardiac output. Do not identify the pressure origins of the two models.
 * See tools/evidence/KIDNEY_LINK_PLAN.md. Flow units here are mL/min. */
(function (S) {
  'use strict';
  const P = S.PulseWave;
  const beds = [36, 38];
  const require = (value) => {
    if (!value) throw RangeError('Renal linkage');
  };
  function state(output, share = 0, rest = 0) {
    require(output > 0 && Number.isFinite(output));
    const model = P.recruit(P.tree(), share, rest);
    return { model, output, share, rest };
  }
  function at(day, minute, enabled = true) {
    const d = S.Perfusion.drive(day, minute, enabled);
    const inputs = state(d.output * 1000, d.legShare, d.restFraction);
    return { ...inputs, minute, drive: d };
  }
  function scaleLoad(model, id, ratio) {
    const rows = model.rows.slice();
    const v = rows[id],
      resistance = v.load.resistance * ratio;
    const r1 = Math.min(v.load.impedance, resistance);
    rows[id] = { ...v, load: { ...v.load, resistance, r1, r2: resistance - r1 } };
    return { ...model, rows };
  }
  function cuts(fractions, output) {
    const organs = S.Perfusion.regions.map(
      ({ ids }) => ids.reduce((sum, id) => sum + fractions[id], 0) * output,
    );
    return [...organs, fractions[beds[0]] * output, fractions[beds[1]] * output];
  }
  function prepare(input, side = 0) {
    require(side === 0 || side === 1);
    const { model, output } = input;
    const id = beds[side],
      here = 6 + side,
      other = 7 - side;
    const before = cuts(P.meanFractions(model), output);
    const twice = cuts(P.meanFractions(scaleLoad(model, id, 2)), output);
    // Seen from one load, the rest of the fixed-source linear system is
    // a Thevenin equivalent. A second solution identifies R/(R + R_th).
    // Every other cut is affine in the current into this load.
    const response = before[here] / twice[here] - 1;
    require(response > 0 && response < 1 && before[here] > 0);
    const factors = before.map((q, i) => (twice[i] - q) / (before[here] - twice[here]));
    const load = model.rows[id].load.resistance;
    return { before, response, factors, side, id, here, other, load, output };
  }
  function predict(net, ratio) {
    require(Number.isFinite(ratio) && ratio > 0);
    const { before, here, response, factors } = net;
    const shifted = before[here] / (1 + response * (ratio - 1));
    const moved = before[here] - shifted;
    return before.map((q, i) => q + factors[i] * moved);
  }
  function transfer(net, reference, at115) {
    require(reference > 0 && at115 > 0);
    const ratio = reference / at115;
    const after = predict(net, ratio);
    const inlet = 50 + (65 * after[net.here]) / at115;
    const initial = 50 + (65 * net.before[net.here]) / reference;
    const altRatio = 1 + (60 * 65 * (1 / at115 - 1 / reference)) / net.load;
    const alt = altRatio > 0 ? predict(net, altRatio) : null;
    const sum = after.slice(0, 6).reduce((x, y) => x + y, 0);
    return {
      before: net.before,
      after,
      side: net.side,
      inlet,
      initial,
      ratio,
      alt,
      error: sum - net.output,
      inRange: inlet >= 85 && inlet <= 135,
      baselineInRange: initial >= 85 && initial <= 135,
    };
  }
  function solve(tree, net, selected, scale) {
    const fixed = S.Kidney.solve(tree, { selected, scale });
    const result = transfer(net, tree.baseField.total, fixed.total);
    // Out-of-range pressures are reported but never silently clamped.
    const current = result.inRange ? S.Kidney.solve(tree, { selected, scale, inlet: result.inlet }) : null;
    return { ...result, current };
  }
  S.KidneyLink = Object.freeze({ state, at, prepare, transfer, solve, predict });
})(globalThis.HWMStudio);
