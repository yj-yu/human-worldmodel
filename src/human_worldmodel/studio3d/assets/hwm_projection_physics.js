/* Seltzer, NIST SRD 126, doi:10.18434/T4D01F (July 2004 data).
 * Mass attenuation, not energy absorption. Monoenergetic primary
 * transmission through the synthetic atlas, with no scatter or dose. */
(function (S) {
  'use strict';
  const energies = Object.freeze([40, 50, 60, 80, 100]);
  // First number is the reference density in g/cm³ (Table 2), then the
  // tabulated µ/ρ in cm²/g at the five energies (Table 4).
  const reference = Object.freeze({
    tissue: Object.freeze([1.06, 0.2688, 0.2264, 0.2048, 0.1823, 0.1693]),
    lung: Object.freeze([1.05, 0.2699, 0.227, 0.2053, 0.1826, 0.1695]),
    water: Object.freeze([1, 0.2683, 0.2269, 0.2059, 0.1837, 0.1707]),
    air: Object.freeze([0.001205, 0.2485, 0.208, 0.1875, 0.1662, 0.1541]),
    bone: Object.freeze([1.92, 0.6655, 0.4242, 0.3148, 0.2229, 0.1855]),
  });
  const classes = Object.freeze(['soft', 'lung', 'heart', 'kidney', 'water', 'air', 'bone']);
  function coefficients(kev = 60, cortical = 0.45, gas = 0.7) {
    const i = energies.indexOf(kev) + 1;
    if (!i || !(cortical >= 0 && cortical <= 1 && gas >= 0 && gas <= 1))
      throw RangeError('Projection materials');
    // Return µ per mm. Bone and lung are path mixtures. Changing either
    // fraction leaves every geometrical chord length unchanged.
    const linear = (row) => (row[0] * row[i]) / 10;
    const soft = linear(reference.tissue),
      air = linear(reference.air),
      water = linear(reference.water);
    const lung = (1 - gas) * linear(reference.lung) + gas * air;
    const bone = (1 - cortical) * soft + cortical * linear(reference.bone);
    return [soft, lung, soft, soft, water, air, bone];
  }
  function sample(image, col, row, mu) {
    const pixel = image.width * row + col;
    if (
      !Number.isInteger(col) ||
      !Number.isInteger(row) ||
      col < 0 ||
      row < 0 ||
      col >= image.width ||
      row >= image.height ||
      image.invalid[pixel]
    )
      return null;
    const lengths = Array.from(image.mm.subarray(pixel * 7, pixel * 7 + 7));
    const terms = lengths.map((d, i) => d * mu[i]);
    const total = lengths.reduce((a, b) => a + b, 0),
      tau = terms.reduce((a, b) => a + b, 0);
    return { lengths, terms, total, tau, primary: Math.exp(-tau), water: tau / mu[4] };
  }
  function intervals(slice, x) {
    if (!slice.sections || slice.invalid[x]) return [];
    const list = [],
      segments = slice.sections;
    for (let i = 0; i < segments.length; i += 4) {
      if (segments[i] !== x) continue;
      const m = segments[i + 1],
        near = segments[i + 2],
        far = segments[i + 3],
        last = list.at(-1);
      if (last && last.material === m && last.far === near) last.far = far;
      else list.push({ material: m, near, far });
    }
    return list;
  }
  S.ProjectionPhysics = Object.freeze({ energies, reference, classes, coefficients, sample, intervals });
})(globalThis.HWMStudio);
