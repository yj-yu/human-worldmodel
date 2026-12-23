# A limit on what the meal clock can match

[Interactive switch](https://yj-yu.github.io/human-worldmodel/#world/meal-time) · [Original comparison](DAYTIME.md) · [Transfer check](DAYTIME_EXTERNAL.md) · [Outputs](daytime_shape_results.json)

This exploratory follow-up asks whether the paired glucose and insulin responses in **one selected meal** could both be fitted by changing the two clock amplitudes. On a closer reconstruction of the timing, no member of the 63-point grid gives the ratio of the two published night/day ratios. An exact accounting identity for the simulation explains why. With the observed glucose ratio as a target, even a hypothetical equal insulin response would strain this particular model. Sampling variation and proxy error remain plausible explanations.

## Check the original publication first

[Gibbs et al.](https://doi.org/10.1016/j.clnu.2013.09.018) describe ten healthy participants, an eight-hour fast, a randomized crossover, 08:00 and 20:00 meals of glycaemic index (GI) 37 and 73, and blood sampling for **two hours**. The authors did not find a difference in insulin responses. We obtained these details from the indexed abstract. We did not extract profiles from the primary paper.

The references for the [Leung review](https://doi.org/10.1080/07420528.2019.1683856) link to DOI 10.1016/j.clnu.2013.09.018 and PMID 24135087 in Crossref and Europe PMC. It appeared online in 2013 and in print in 2014. The review's quality table (Appendix 2a) says 2014. Appendices 3, 4 and 7 say 2015. We keep “Gibbs 2015” as the original data key. The low-GI glucose mean areas were 142 and 309. The insulin means were 1,356 and 1,077. Adjusted SDs for the latter were 1,080.4 and 1,623.3. The review's tables give iAUC in mmol/L.h and pmol/L.h, respectively. We take ratios within each measure so a common scale factor cancels.

The values are adapted from [Leung et al., supplemental material](https://doi.org/10.6084/m9.figshare.11298530), Taylor & Francis, 2019, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with transcribed labels and calculated ratios. They are group summaries. No paired covariance or raw profiles enter this test. **A ratio of two means need not equal the average of individual ratios.**

## Revisit the two meal conditions together

We saw the results before selecting this reference. The [original plan](DAYTIME_PLAN.md) specified 180 minutes when the two area tables did not state a duration. Retain that result and vary only the window and GI for both meals in this family. Keep the proxy at 75 g carbohydrate, 15 g fat and 15 g protein consumed over 15 minutes. Repeat every leave-one-family-out fit on the original grid. The values below are mean absolute errors in percentage points for the symmetric contrasts, with equal weight per reference family.

| Duration | GI pair | Default joint | Fitted joint | Fitted glucose | Fitted insulin |
|---|---|---:|---:|---:|---:|
| 180 min | 45, 85 | 27.101 | 22.843 | 23.682 | 21.047 |
| 120 min | 45, 85 | 27.106 | 22.841 | 23.489 | 21.260 |
| 180 min | 37, 73 | 27.101 | 22.842 | 23.684 | 21.043 |
| 120 min | 37, 73 | 27.106 | 22.839 | 23.484 | 21.260 |

The held-out coefficients for Gibbs stay at (0.33, 0.11) because Gibbs never enters its own fit. On the low-GI meal the fitted glucose contrast moves from +36.69% to +38.32% and insulin from +15.50% to +17.06%. The observed contrasts are +74.06% and −22.93%. Changing the protocol does little to explain the insulin mismatch. Altering this one family does not test the fidelity of the other eight protocols.

## Why the window matters

For the **120 minute, GI 37** meal, define `G` and `I` as incremental areas above fasting and take ratios in the order evening over morning. We will use the dimensionless ratio

`Q = (I_n/I_d) / (G_n/G_d)`.

The target is `(1077/1356)/(309/142) = 0.3650`. Setting the insulin ratio to one while retaining the glucose ratio gives `0.4595`. The simulated range is **0.6426 to 1.5568**. This test probes a necessary condition for matching both areas. Matching Q alone would still leave the two levels undetermined.

Write `g(t)` for excess glucose and `x(t)` for excess insulin. These simulations begin at fasting levels, with `x(0) = 0`. In the continuous equations,

`x′(t) = 0.14 m(t) max(g(t),0) − k x(t)`,

where `k = 0.12/min` and `1 − |b| ≤ m(t) ≤ 1 + |b|`. Integrating the exponential response over the observation window gives

`I = (0.14/k) ∫₀ᵀ (1 − exp(−k(T−t))) m(t) max(g(t),0) dt`.

An early glucose rise has time to elicit nearly its full integrated insulin response. A late rise leaves some response beyond the window. Can timing alone reduce Q sufficiently?

Suppose `g ≥ 0` throughout, `G > 0` on each occasion and `|b| ≤ B < 1`. Let `f` be the fraction of evening glucose area in the final L minutes. Before those minutes the kernel is at least `1 − exp(−kL)`. For the morning use its upper bound of 1 throughout. Positivity gives

`Q ≥ (1−B)/(1+B) × (1−f) × (1−exp(−kL))`.

For L = 30 the target requires **at least 62.48%** of the evening area in that last half hour at B = 0, or **41.31%** at B = 0.22. The equal-insulin target still requires **26.10%** at B = 0.22. For context, in the actual one-minute simulations the largest evening glucose fraction is **23.71%**. The continuous formula evaluated by trapezoids on simulated output has maximum relative discrepancy 0.000067 across 126 trajectories. A separate finite-step proof below avoids using this approximation as a bound on the browser equations.

## An exact bound on the minute grid

For each one-minute fourth-order Runge–Kutta (RK4) step starting at m, write

`x[m+1] = R x[m] + u[m]`,

where `R = 1 − k + k²/2 − k³/6 + k⁴/24 ≈ 0.8869206` with k expressed per step. Treat each realized stage release as an input to the linear clearance term. In the order of the four stages the coefficients on these releases are

`(1 − k + k²/2 − k³/4, 2 − k + k²/2, 2 − k, 1) / 6`.

Each coefficient is positive here. The releases may depend on the other states. Linearity of their dependence on glucose is unnecessary for this step. The code recovers `u[m]` by subtraction and checks nonnegativity. It is an effective within-step contribution after clearance. The internal RK4 ledger also balances release minus clearance against the change in insulin to within 10⁻⁸.

With T = 120 steps the trapezoidal area is exactly

`I = Σ u[m] W(T−1−m)`, with `W(j) = (1−Rʲ)/(1−R) + 0.5 Rʲ`.

To see this, expand the recurrence from zero. Each input reaches the output with coefficient one, then R, then R² and so on. Only the last output has half weight. The implementation reproduces the directly summed insulin areas to within 10⁻⁸ on each run.

Let `U = Σ u[m]`, `H = (U_n/G_n)/(U_d/G_d)` and `F` denote the share of evening U in the final L steps. Because `W(j+1)−W(j) = 0.5 (1+R) Rʲ` is positive,

`Q ≥ H (1−F) W(L)/W(T−1)`.

The largest morning weight is W(T−1). The earliest excluded minute is m = T−L. Thus W(L) is the smallest weight in the preceding block. Dropping the final block of nonnegative contributions gives the bound.

Use the minimum H of 0.64273 and the maximum F at each duration across all 63 grid points. These may occur at different settings, which makes the resulting lower bounds conservative. The inequality is general under the stated assumptions. The numerical extrema refer only to this grid and scenario.

| Last L minutes | Max. evening glucose fraction | Max. evening F | F required for Q = 0.3650 | Lower bound on Q |
|---:|---:|---:|---:|---:|
| 15 | 10.20% | 10.22% | 32.72% | 0.4871 |
| 30 | 23.71% | 23.65% | 41.71% | 0.4781 |
| 45 | 41.31% | 41.20% | 42.97% | 0.3763 |

All three bounds exceed 0.3650, and the first two also exceed 0.4595. These windows are correlated descriptions of the same profiles, chosen after inspection. In particular the looser 45-minute bound cannot distinguish the equal-insulin target. The direct minimum across the grid is stronger than any of these bounds. The point of the calculation is to separate the influence of **how much effective input is generated per unit glucose** from **when that input arrives**.

## What could change this conclusion?

The model uses a fixed clearance constant, linear release above a fixed fasting glucose and no secretion when glucose is below it. Signed and positive incremental glucose areas may differ substantially in real participants. Fasting insulin, early secretion, absorption, clearance and residual effects of earlier meals can differ between tests. The publications provide no shape or uncertainty information sufficient to reject this model statistically. In particular, the adjusted insulin SDs are large. No bound here is a confidence limit. Nothing here diagnoses insulin resistance, identifies a physiological mechanism or estimates a urine result.

A useful follow-up would measure both analytes on identical schedules, include several pre-meal samples and retain observations after two hours. A C-peptide series could help separate secretion and clearance. Compare predicted curves, their late fractions and the terminal insulin increment on participants held out from all choices. Retain uncertainty about the fasting subtraction and report signed and positive areas. Do this before learning a mechanism from the two ratios.

## Reproduce offline

```sh
python tools/evidence/daytime_study.py --check
python tools/evidence/daytime_shape.py --check
python -m pytest -q tests/test_daytime_shape.py
```

The [probe](daytime_shape.cjs) reuses the archived browser equations and no extra participant data. The [analysis](daytime_shape.py) leaves the original forecasts, all later-study scores and the public model parameters intact. The JSON includes all 63 input fractions and ratios, two default one-minute profiles and all four sensitivity fits.
