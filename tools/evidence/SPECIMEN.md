# When was the material in a simulated sample formed?

[Interactive 3D viewer](../../docs/45-specimen-trace.md) · [Renal ledger](RENAL_GLUCOSE.md) · [Measurement limits](COLLECTION.md) · [Independent transit test](RENAL_TIME.md) · [Browser model](../../src/human_worldmodel/studio3d/assets/hwm_specimen.js)

Choose a time M and one of the scheduled voids at that time. The calculation splits the specimen into the amount attributable to the opening bladder, fluid already in transit before time zero, and each subsequent formation minute. The sources are times. Glucose has already entered a common systemic pool. We cannot infer that a particular molecule came from the most recent meal.

## Forward accounting

Index one-minute intervals by their closing minute. For each minute j use the [whole-body](../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js) amounts of newly formed urine in mL and escaped glucose in mg. The sample contains a specified fraction of the well-mixed bladder immediately after arrivals at M. An earlier void removes the specified fraction after arrivals in its own minute. At zero we allow an immediate void from the opening bladder. In the absence of a selected void, examine the entire bladder at M without scheduling any removal.

In the default run, material formed at j arrives at `j + delay`. The trace also supports a sensitivity experiment with two equal mixed pools in series. Use the same mean delay for urine and glucose. Start each pool in steady state for fasting glucose escape and background urine flow, independently of the opening bladder. Changing the delay thus changes the opening amount in transit. At zero delay both alternatives reduce to immediate passage.

For mean delay D > 0 minutes set `τ = D/2`, `x = 1/τ` and `a = exp(−x)`. With a constant input amount u distributed over the closing minute and two initial stores m, the update is

```text
m' = A m + b u
A  = [[a, 0], [x a, a]]
b  = [τ (1 − a), τ (1 − a − x a)]
delivered = cᵀ m + f u
c  = [1 − (1 + x) a, 1 − a]
f  = 1 − b₁ − b₂
```

These equations integrate each interval exactly for its constant inlet. Store plus bladder plus cumulative removal equals the initial inventory plus cumulative input. The pools illustrate uncertainty about downstream travel and mixing. They are not anatomically resolved or individually calibrated.

## Trace the selected sample backward

Let W[j] be the fraction of arrivals in minute j appearing in the selected sample. Start at `W[M]` equal to the selected removal fraction (use one for the whole bladder query). Moving backward, `W[j] = W[j+1] × (1 − removed fraction at j)`. Apply W[0] to the opening bladder. Under a fixed delay, the contribution from formation minute j is its amount times `W[j + delay]`, with zero beyond M.

For two pools initialize `λ = (0,0)` and walk backward from M through 1. The inlet coefficient for the current step is `bᵀ λ + f W[j]`. Then update `λ ← Aᵀ λ + c W[j]`. At the end, the dot product of λ and the initial stores gives the contribution from material already in transit. Compute these coefficients once and apply to both water and glucose. This requires only linear time and storage in M.

At any earlier time t, split the final specimen again by location. The portion already in the bladder equals the post-void inventory at t times W[t+1]. The portion yet to be formed sums contributions from j > t. The rest is in transit. At M use the pre-void bladder. This query looks back from a known simulated future and is unsuitable as an input to live forecasting.

## Following a mark forward

The apartment [trace](https://yj-yu.github.io/human-worldmodel/#world/urine-trace) uses the actual fixed-delay ledger. One mark identifies all urine formed by both kidneys during the minute ending at `k`. In each path, the source is the pair of amounts `(formed[k], excreted[k])` in mL and mg. The simulator stores these amounts separately. A mark never changes them. It carries no information about the meal of origin.

* Before `k`, the future amount is blank. Until `a = k + D` the mark is in transit. At `a` it mixes before that minute's withdrawal, including when `D = 0`.
* The retained fraction starts at one on arrival. At each later withdrawal including the arrival boundary, multiply by `1 − p`, where `p` is the fraction withdrawn. The share removed from the mark is its fraction immediately before that event times `p`. During the motion use `p × (mL collected / mL in the completed sample)` at the current event only. While approaching the seat within that same clock minute use zero.
* Transit, retained and cumulatively released amounts sum to the marked amount separately for water and glucose. The percentage at a void divides the marked glucose captured in **that void** by its total glucose. An empty denominator is blank. A positive denominator with no contribution displays 0%.
* [The forward test](../../tests/world_specimen.cjs) checks the result against the independent backward coefficients at every pair of marker and observation minutes over 88 minutes for delays of 0, 1, 5 and 15 minutes. It covers partial removals, withdrawals at arrival, and five phases of the live withdrawal. [The preview test](../../tests/home_overnight.cjs) checks the two insulin clocks. [The browser test](../../tests/test_pages_demo.py) exports both paths offline and checks the unmodified day on exit.

The graph samples the bladder before withdrawal. The overlay follows the live motion. In `home-urine-trace.csv`, `pre_void_*` precede withdrawal, `bladder_*` include the completed withdrawal, `void_tag_*` concern that minute, and `cumulative_void_tag_*` include earlier collections. Offsets are relative to the start of the preview, with the local minute of day and date offset given separately.

## Independent check

[The Node test](../../tests/world_specimen.cjs) integrates the survival function from each input time to each later arrival bin separately and applies all intervening removal fractions. For two pools the integral of survival from age y through infinity is `(y+D) exp(−2y/D)`. That independent calculation checks the backward coefficients, both opening quantities, and the complete specimen. It also compares the default clock minute by minute with the original simulator.

```sh
node tests/world_specimen.cjs --example
python -m pytest -q tests/test_specimen.py
```

`--example` uses the model constructor's default adult (72 kg, initial plasma glucose 90 mg/dL). The browser initializes the profile from its payload, so its mass and glucose can differ. The model does not predict individual concentrations reliably. A zero-volume sample has undefined concentration. A positive volume with zero glucose has zero concentration.
