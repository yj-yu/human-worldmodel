# Joint calibration improved the five development studies and failed to transfer

[Plan at b813e8f8](EXPOSURE_GUARD_PLAN.md) · [Estimator](exposure_guard.py) · [Predictions, folds and deletions](exposure_guard.json) · [Numerical check](exposure_guard_refined.json) · [Additional four publications](EXPOSURE_TAIL_TEST.md)

The fit passed all five development checks. **Do not promote these
weights.** They subsequently increased late plasma errors in three
of four other publications. These are empirical checks on digitized
adult empagliflozin group means. Prior work using these groups, including
[slow exchange](EXPOSURE_TAIL.md), informed this grid and loss.

## Conserving each trajectory

Use the same 17 groups, 58 plasma means after day one, sampling times,
unchanged urinary parent drug fractions of the oral event and scoring
rules as [before](EXPOSURE_TAIL.md). Fit on four studies, predict every
group in the omitted study, then rotate. Each group supplies observed
1, 2 and 6 h plasma, dose and the same filtration assumption. A group
cannot contribute its own later plasma or urine to its predictor.

Scale systemic clearances together by K, slow capacity by M and
bidirectional conductance by R. With local delivery Q and desired
clearance C, the intrinsic rate in volume/time is C/(1 − C/Q). Adjust
portal delivery for the changed first pass. This preserves systemic
availability F and eventual urinary fraction for each prior path.
Its infinite exposure scales by 1/K. Finite recovery can change.
There are 48 triples and 243 prior paths per triple. Each triple
gets its own [bounded entry update](EXPOSURE_LATE.md), so the
posterior mean of F can differ. The final convex combination applies
the same weights at every time to every compartment and outlet.

For each training residual e in late plasma, use |e|/(1+y) + 0.05|e|
with observed y and e in ng/mL. Average by time within group, group
within publication, then publication. Add 0.01 times the weighted
mean of the three squared log multipliers. Minimize using a linear
program with absolute error bounds. The normalized first-day plasma
MAE and recovery MAE in the training studies must each stay at or
below their reference average. Averages can conceal subgroup harms.

## Held publication results

First-day column covers times after 6 h through 24 h, as percent of
the highest first-day observed concentration. Recovery is absolute
error in percentage points through each original 24 or 96 h collection.
The factor is exp(mean absolute natural log ratio). The optimal factor
is 1. Bias is predicted minus observed, in ng/mL.

| Fit | Late MAE (ng/mL) | Factor | Bias | First day | Recovery |
|---|---:|---:|---:|---:|---:|
| Reference | 2.972 | 1.497 | −2.811 | 2.140% | 3.894 |
| Twice the capacity | 2.699 | 1.295 | −2.254 | 2.708% | 3.195 |
| Joint fit | 2.421 | 1.273 | −1.109 | 2.061% | 3.361 |
| Without both bounds | 2.417 | 1.272 | −1.113 | 2.064% | 3.376 |
| Fixed clearance | **2.248** | **1.266** | −0.935 | 2.137% | 3.327 |
| Fixed capacity and conductance | 2.709 | 1.404 | −1.089 | 2.253% | 3.588 |
| One admissible cell | 2.365 | 1.348 | +0.283 | 2.091% | 3.142 |
| Separate bounds per study | 2.433 | 1.279 | −1.048 | 2.066% | 3.321 |

| Omitted publication | Reference → joint MAE | Reference → joint factor |
|---|---:|---:|
| Seman 2013 | 0.483 → 0.812 | 1.176 → 1.422 |
| Zhao 2015 | 4.628 → 3.914 | 1.506 → 1.284 |
| Macha 2014b | 4.735 → 3.276 | 1.986 → 1.310 |
| Sarashina 2014 | 2.749 → 1.747 | 1.492 → 1.200 |
| Macha 2014f | 2.268 → 2.355 | 1.430 → 1.165 |

* The largest group error remains Zhao 25 mg. At 36 h predicted plasma
  is 14.15 vs observed 27.69 ng/mL. At 48 h the gap shrinks to 8.05 vs
  9.78. Across groups with a 36 h sample MAE barely changes (5.224
  to 5.228). At 96 h it falls from 2.451 to 0.776. Omitting the last
  point in each group gives 3.744 to 3.363.
* In the six impaired renal groups late MAE falls from 3.100 to 2.264
  but recovery error **rises** from 3.136 to 3.346 points. For the
  groups with 96 h collections, first-day error rises from 1.577%
  to 1.873%. Slower exchange can change which window looks best.
* Remove one paper entirely and retrain on three for each of the four
  remaining omissions. MAE improves in all five pooled comparisons.
  The joint fit passes the numerical checks in each, with three or
  four wins. Deletions overlap and cannot supply independent replications.
* With five quadrature nodes per dimension and order-three weights
  fixed, late MAE goes from 2.809 to 2.376, factor from 1.472 to
  1.267, first day from 1.9553% to 1.9557%, recovery from 4.076 to
  3.370. Fixed clearance scores 2.238 and 1.273. The close ranking
  of the factors reverses. The apparent first-day gain disappears.

The similarity of the controls gives little support for a unique
clearance change. We froze both joint and fixed-clearance fits on
all five papers [before the next comparison](EXPOSURE_TAIL_TEST_PLAN.md).
Their in-sample costs in [the weight file](exposure_tail_test_weights.json)
are separate from the held-publication results here.

## Reproduction

Follow the [route and recovery downloads](EXPOSURE_ROUTES.md#reproduce).
Use SciPy for the training run. Refinement reads the committed
order-three weights.

```sh
python -W error -m tools.evidence.exposure_guard /tmp/route /tmp/recovery --out /tmp/guard.json
python -W error -m tools.evidence.exposure_guard /tmp/route /tmp/recovery --refine --out /tmp/guard5.json
python -m pytest -q tests/test_exposure_guard.py
```

Numerical group summaries adapted from Alejandro, Elias, Babaeva and
König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677),
CC BY-SA 4.0. [Attribution and source files](EXPOSURE_CURATED.md#attribution-and-files).
These data cannot support treatment decisions, clinical outcomes,
individual tissue concentrations or forecasts for new compounds.
