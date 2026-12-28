# Can one minute identify post-walk recovery?

[Run the conditional comparison](https://yj-yu.github.io/human-worldmodel/#world/recovery) · [Korean guide](../../docs/94-recovery.md)

[Analysis plan committed before fitting](https://github.com/yj-yu/human-worldmodel/blob/ee8c2ed7b5fc303b0b00ac0525b204b1f43b2ccd/tools/evidence/WALK_RETURN_PROTOCOL.md) · [Reader](walk_return_data.py) · [Estimator](walk_return.py) · [All results](walk_return_results.json) · [Geometry](walk_return_bound.py) · [Independent check](verify_walk_return.py) · [Tests](../../tests/test_walk_return.py)

**A large improvement within lateral walking shrank on transfer.** The fitted oxygen return reduced one-minute mean absolute error from 0.773 to 0.454 mL/kg/min in the second release. The corresponding heart-rate error fell from 4.897 to 4.500 bpm, but simply averaging the two anchors gave 4.282 bpm. Uncertainty included zero improvement for both signals. The predeclared screen failed. The simulator keeps its existing defaults.

**The choice of reference matters.** For five of twelve transfer bouts, even the best nonnegative mixture of exponential returns with fixed anchors required a correction over 5 bpm to fit both follow-up windows. Allowing the anchors to move under the same tolerance reduced that count to one. This is a property of four noisy summaries under strong assumptions. It cannot tell us which measurement, assumption or physiological process produced the mismatch.

## What was known at the stop

For each marked bout, B is the average in the minute immediately before the start and E the average during its last 30 seconds. Predict the mean during seconds 45–75 after the stop from B and E alone. Evaluate 75–105 and 105–135 seconds with the same fit, without observing an intervening response. The first and last windows of exercise are not interchangeable with an individual's usual resting or peak values. The reference may still reflect prior exertion.

The test isolates a conditional transition. It gives both methods measured anchors. It does not test the metabolism, movement cost, baseline or environmental drives of a simulated person, and it does not validate estimates made from a text description alone.

## Data and selection

Both CC BY 4.0 releases come from the Repositorio de datos abiertos de investigación de Uruguay. We grouped records, parsed explicit exercise markers, calculated interval-weighted summaries, fitted responses, scored predictions and derived compatibility bounds. Only aggregates are redistributed.

- Development uses Biancardi, Bona and Parada (2025), [Breath-by-breath cardiometabolic data during lateral walking](https://doi.org/10.60895/redata/gxgohs). Every recording for the test code is excluded together. For transfer, fit once using all eligible development codes.
- Transfer uses Torres, Biancardi and Fábrica (2025), [Breath-by-breath cardiometabolic data during walking and tango walk at self-selected speed](https://doi.org/10.60895/redata/mzjkha). The eligible first windows followed seven “comun” and five “vas” labels. None followed a labelled tango bout. Authors overlap and people may overlap between releases. We use no cross-study linkage.
- The [earlier gas analysis](ANCHOR_GAS.md) used the releases for a different purpose. This local protocol is exploratory. We inspected coverage and labels before fixing it.

| Sequential filter | Lateral release | Transfer release |
|---|---:|---:|
| Files / participant codes | 51 / 24 | 17 / 17 |
| Rows | 44,711 | 8,170 |
| Clock reversals / ties / intervals above 15 s | 0 / 4 / 61 | 2 / 1 / 50 |
| Explicitly paired bouts | 173 | 33 |
| Durations 180–420 s | 169 | 33 |
| Reference available | 161 | 31 |
| End available | 160 | 31 |
| First target lost for time / coverage | 31 / 4 | 17 / 2 |
| 60 s eligible bouts / codes | 125 / 23 | 12 / 12 |
| 90 s eligible bouts / codes | 90 / 23 | 12 / 12 |
| 120 s eligible bouts / codes | 65 / 22 | 9 / 9 |

The first development window includes 115 side and 10 free trials. Coverage requires a minimum number of breaths, two thirds of the time and both signals in range. A valid interval uses the breath's end value, truncates the interval at the left edge, and never uses a later breath to complete the right edge. An earlier time in the same file starts a new segment. A specific unrecognized marker breaks a pairing or ends observation. Elapsed time to the next marker cannot establish that a participant stayed still.

## Training

Model the signal at t seconds as B + (E − B) exp(−t/τ). The [day model](../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js) uses returns of 126 s for HR and 72 s for VO₂. The comparison applies those rates continuously and integrates the exact window. Use the existing rising constants of 39 and 45 s when E < B. The two channels have different units, bpm and mL/kg/min.

For z = exp(−30/τ), the first-window mean fraction is

```
A(z) = integral from 1.5 to 2.5 of z^u du
     = z^1.5 (z − 1) / log z,     A(0) = 0, A(1) = 1.
```

Each participant code has one vote, split evenly among its eligible bouts. The weighted absolute-error fit for positive excursions takes the lower median of (observed − B)/(E − B), with weights multiplied by E − B, then clips to [0, 1]. This follows by factoring the positive excursion out of each absolute error. The shared fit pools the two channels after dividing their errors by 10 bpm and 2 mL/kg/min. Invert the fitted fraction with bisection. The next windows retain zA(z) and z²A(z).

| Rule | First HR fraction | First VO₂ fraction | HR τ, s | VO₂ τ, s |
|---|---:|---:|---:|---:|
| Existing | 0.623 | 0.438 | 126.00 | 72.00 |
| One fit for both | 0.213 | 0.213 | 38.15 | 38.15 |
| Separate fits | 0.269 | 0.199 | 45.01 | 36.51 |

These are effective conditional parameters for these windows. Each observation is a breath-derived estimate of a uniform interval mean. No distribution of biological time constants can be inferred from the fitted averages.

## Forecasts

Entries are code-balanced mean absolute error as **HR / VO₂**. The one-minute forecasts shown in development use held-out codes. The same participants can contribute more than one bout. Code weights are recalculated at each horizon. The changing eligible populations complicate comparisons across time.

| Rule | Development 60 s | Transfer 60 s | Transfer 90 s | Transfer 120 s |
|---|---:|---:|---:|---:|
| Keep end | 20.36 / 7.179 | 7.65 / 2.576 | 8.40 / 3.337 | 7.10 / 3.068 |
| Immediate reference | 7.80 / 1.879 | 5.87 / 1.000 | 4.38 / 0.898 | 3.77 / 0.889 |
| Half residual | 8.72 / 2.910 | 4.28 / 0.940 | 4.30 / 1.583 | 3.48 / 1.425 |
| Existing | 10.89 / 2.404 | 4.90 / 0.773 | 4.10 / 1.127 | 2.84 / 0.745 |
| Shared fit | 5.57 / 1.115 | 4.80 / 0.444 | 4.04 / 0.835 | 3.44 / 0.836 |
| Separate fits | 5.62 / 1.099 | 4.50 / 0.454 | 3.90 / 0.835 | 3.26 / 0.843 |

For separate fits minus the existing rule at 60 s, the differences were −0.40 bpm (95% percentile interval −1.82 to +1.09) and −0.319 mL/kg/min (−0.580 to +0.035). We independently resampled whole codes in development and transfer and refit in each of 2,000 draws using NumPy seed 260120. The intervals are descriptive. Transfer included only twelve codes. The existing rule had lower point errors in both channels at 120 s.

The reference and end means in development were 97.4 and 119.7 bpm, versus 81.6 and 89.5 on transfer. For VO₂ the values were 5.83 and 14.44, versus 3.44 and 6.95. Smaller changes make anchors and timing particularly consequential. Equal weighting of individual breaths left first-window errors at 4.48 / 0.514 for separate fits and 4.78 / 0.734 for the existing rule. The cadence restriction retained 11 transfer codes, with errors of 4.33 / 0.460 and 4.76 / 0.808, respectively. The shared fit did slightly better on transferred oxygen. There is no evidence here that two fitted returns are needed.

## What any passive mixture can do

Here both follow-up means are known. We ask how small the maximum absolute correction of a measured pair can be. This asks whether a family can represent a pair retrospectively. Neither rate nor mixing weight is predicted.

For E ≠ B, normalize both means by subtracting B and dividing by E − B. A single rate gives (A(z), zA(z)). Write g(A(z)) = zA(z). All nonnegative mixtures with weights summing to one lie in the convex hull. The full region for a mixture is

```
0 ≤ r ≤ 1,   g(r) ≤ later fraction ≤ r.
```

**Proof.** A increases strictly from zero to one. For 0 < z < 1,

```
g''(A(z)) = (2 A'(z)^2 − A(z) A''(z)) / A'(z)^3 .
```

Weight u on [1.5, 2.5] proportionally to z^u. Then A A'' / A'² equals E[u(u − 1)] / E[u]². This is at most 1.5 / E[u] ≤ 1. Hence g is convex, with continuous endpoints. A convex combination cannot go below the graph or above its endpoint chord. The lower graph is attainable with a single rate. The chord uses the limiting immediate and persistent components. Mixing those constructions at a common first fraction fills the entire interval. For strictly positive finite rates this describes the closure.

**Distance.** Reflect downward anchor changes so E ≥ B. Rotate each pair to its midpoint and half-difference. The maximum absolute error in the original coordinates equals the sum of the two absolute errors in these coordinates. Both window predictions increase with z, so the half-difference of a single-rate pair changes no faster than the midpoint. The attainable half-differences for a mixture range from zero to this 1-Lipschitz curve. Moving the midpoint away from the nearest attainable midpoint cannot save more half-difference error than it costs. Clip the measured midpoint to [B,E], solve for z and measure the remaining gap. If the anchors coincide only a constant prediction is possible.

**Movable anchors.** Let all four summaries move by at most ε in the same physical units. For each orientation it suffices to use the most extreme permitted endpoints. Every mixture with closer endpoints can be reproduced by scaling its amplitudes and adding appropriate immediate and persistent weights to give the same two window predictions. Check both orientations since the two anchor intervals may overlap. Bisect in ε from zero to the fixed-anchor mixture distance. This relaxes constraints on the two measured anchors without assigning either a probability of error.

| Release | Allowed model | Median correction HR / VO₂ | 90th percentile | Fraction above scales |
|---|---|---:|---:|---:|
| Development · 90 bouts | One rate | 2.33 / 0.531 | 7.58 / 1.599 | 24.1% / 11.2% |
| | Any mixture | 1.57 / 0.336 | 7.58 / 1.532 | 21.2% / 10.1% |
| | Mixture with movable anchors | 1.48 / 0.265 | 4.86 / 0.915 | 4.6% / 3.6% |
| Transfer · 12 bouts | One rate | 1.10 / 0.173 | 6.35 / 1.213 | 41.7% / 8.3% |
| | Any mixture | 1.10 / 0.173 | 6.35 / 1.213 | 41.7% / 8.3% |
| | Mixture with movable anchors | 0.92 / 0.145 | 3.88 / 0.606 | 8.3% / 0.0% |

The display scales were 5 bpm and 1.5 mL/kg/min. They have no diagnostic meaning. Matching summaries do not imply identical per-bout corrections. An independent implementation integrated 513 rates by 32-point quadrature and optimized nonnegative amplitudes by linear programming. Across all 102 pairs in each channel, the largest absolute discrepancies for either mixture calculation were below 0.0001 in the respective units. A discrete single-rate search differed by at most 0.078 bpm or 0.019 mL/kg/min, within its finite grid tolerance.

## Read and reproduce the report

[Read the bilingual research draft](../../docs/research/recovery.html) or [compare the same rules in 3D](https://yj-yu.github.io/human-worldmodel/#world/recovery). The article uses only frozen aggregate results. Select either dataset and any of the three windows to compare both error and signed bias. Its print view fixes the primary transfer window at 60 s. Run `python tools/evidence/recovery_paper.py --write` to rebuild, or use `--check` to verify it.

## Reproduce

Obtain the matching files `lateral.json` and `walk.json` in a folder outside the repository following [the original download instructions](GAS_EXCHANGE.md). The reader verifies the release digests and units. The main analysis needs the development dependencies. The separate finite-grid check additionally uses SciPy from the optional biomechanics dependencies.

```sh
python tools/evidence/walk_return.py "$GAS_DIR" --check
python tools/evidence/verify_walk_return.py "$GAS_DIR"
python -m pytest -q tests/test_walk_return.py
```

No HR or VO₂ measurement in the recovery windows is an input to the transfer forecast. The compatibility calculation deliberately uses all four measurements. It does not account for uncertainty in when walking stopped or for the difference between sparse breath samples and an exact rectangular mean. New evaluation would need independently timed stops, posture annotations, repeat references, multiple exercise intensities and longer follow-up in an unrelated group.
