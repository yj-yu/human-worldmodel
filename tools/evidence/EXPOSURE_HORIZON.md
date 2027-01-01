# Longer projection misses the plasma criterion. A urinary partition travels better.

[Design 32bcc356](EXPOSURE_HORIZON_PLAN.md) · [Fits and profiles](exposure_horizon_fit.json)
· [All times, arms and study splits](exposure_horizon_score.json) · [Further time point](EXPOSURE_ANCHOR_PLAN.md)
· [Registry comparison](EXPOSURE_URINARY_TRIAL_PLAN.md)

Retrospective analysis of group means of parent empagliflozin. We saw
the measurements before specifying this analysis. Related studies also
informed the underlying kinetics and priors. No prospective validation,
medical recommendation or identification of an individual phenotype.

## Why the projection failed

A and B are the two numerical starts in the [early model](EXPOSURE_REFERENCE.md).
C uses the same two early plasma means, adding the empirical bank's
36, 48 and 72 h **predictions** to the objective for the physical
projection. No later reading or urine observation is a target of this
optimization. The 50/50 mixture averages two entire mass trajectories.
The empirical bank predicts plasma directly. Each of the 31-state
paths conserves parent equivalents, including exits and conjugates.

There are 66 plasma points in (2,24] and 22 in (24,72]. Average times
within each group, groups within publication and five publications
equally. The percentage is MAE divided by maximum mean through 24 h.
MAE in ng/mL. Factor = exp(mean absolute log ratio). Best factor is 1.

| Method | Day % | Day MAE | Day factor | Late MAE | Late factor |
|---|---:|---:|---:|---:|---:|
| A | 10.679 | 41.59 | 1.278 | 3.370 | 2.563 |
| B | 10.768 | 41.98 | 1.280 | 6.587 | 2.695 |
| C | 9.686 | 37.71 | 1.251 | 3.782 | 1.548 |
| 50/50 A+B | 10.724 | 41.79 | 1.280 | 4.152 | 2.264 |
| Empirical | 11.066 | 43.28 | 1.289 | 2.723 | 1.397 |

The late absolute criterion failed. The large relative gains occur
even when an error on the high side costs more ng/mL. The single 96 h
plasma observation, outside this score, was 2.300 ng/mL in the Macha
hepatic control. A and B estimated 0.051, C 0.544.

| Publication | Day % A → C | Late MAE A → C | Late factor A → C |
|---|---:|---:|---:|
| Seman | 18.00 → 16.42 | 1.018 → 2.994 | 1.776 → 1.617 |
| Zhao | 5.33 → 4.92 | 7.226 → 4.776 | 2.550 → 1.571 |
| Macha, hepatic control | 20.37 → 18.49 | 2.517 → 6.124 | 2.270 → 1.603 |
| Sarashina, normal renal function | 6.71 → 6.37 | 2.409 → 1.478 | 3.129 → 1.360 |
| Macha, renal control | 2.99 → 2.24 | 3.681 → 3.539 | 3.440 → 1.607 |

* The largest *day* misses begin early. In Seman 25, 119.7 → 211.2
  at 1 → 2 h suggests a rising profile. C predicts 120.1 → 216.5,
  then 251.3 at 3 h vs 187.2 and 204.1 at 6 h vs 98.4. The empirical
  target itself has 207.9 at 6 h. Matching it more closely cannot
  repair the mismatch. In the hepatic control at 6 h C gives 460.1
  vs 287.8 and the empirical bank gives 479.6.
* The same slower return helps Zhao 25 at 36 h (7.70 → 14.50 vs
  27.69) but hurts the hepatic control (16.64 → 27.41 vs 14.74).
  Restricting to ≤25 mg leaves five groups and 13 late points. Late
  MAE now improves 3.517 → 2.854 and factor 2.410 → 1.533. Keep the
  original negative decision.
* In the **separate two test formulations**, C reduces late MAE
  1.801 → 1.407 and factor 2.609 → 1.364 but day error rises from
  1.575% to 2.897%. The empirical prediction wins on all three
  (0.503, 1.210, 1.229%). Both formulations together with their
  references yield 1.949 → 1.355 late and 1.626% → 3.069% by day.
* Both C starts converged very closely across all 12 fits (maximum
  absolute difference of log factors <0.000012). The 41-point profiles
  in the two test arms have their short-grid cost minimum at slow
  capacity factor 0.472 and long-grid minimum at 0.829. The unconstrained
  C fits put 0.487 and 1.229 mg in the slow pool at 24 h. These profiles
  describe an optimization against a prior. They cannot identify
  anatomical volumes or supply a confidence interval.

## A plasma-invisible renal parameter

Keep the total first-order removal k from renal parent fixed. Send
p k to unchanged urinary parent and (1−p) k to conjugate. There is
no path from either product to parent. The entire parent block is
identical for every p. If K(t) is the amount in the kidney parent
pool, urinary parent at T is p times the integral of k K(t) through T.
This holds for the complete time course, even with exact, dense plasma.
The partition cannot be learned from parent plasma alone.

For example, with the neutral 25 mg reference template the standard
p of 0.736797 gives 4.059 mg at 24 h. Setting p to 0.25 gives
1.377 mg. All parent concentrations agree to numerical precision.
Cumulative conjugate plus unchanged and circulating conjugate balance
the same removed parent equivalents. There is no proof here that a
particular renal enzyme accounts for this difference.

For a held-out publication fit p on the remaining publications by
least squares in recovery percentage points. If x is the total renal
loss as % of one event and y the reported recovery, fit
`clip(mean(x y) / mean(x²), 0, 1)` using equal publication weights.
The constant uses the training mean of y. Each publication's arms are
all excluded together. The original kinetics were developed separately
and may already reflect some of these publications. This exclusion
applies to the **partition fit only**.

| Group, historical mg | Plasma / urine n | h | Observed % | C % | Other studies p | Adjusted % | Constant % |
|---|---:|---:|---:|---:|---:|---:|---:|
| [Seman](https://pubmed.ncbi.nlm.nih.gov/27121669/) 10 | 6 / 6 | 24 | 16.24 | 15.55 | .555 | 11.71 | 16.99 |
| Seman 25 | 6 / 6 | 24 | 13.11 | 19.41 | .555 | 14.62 | 16.99 |
| Seman 50 | 5 / 5 | 24 | 13.58 | 15.52 | .555 | 11.68 | 16.99 |
| [Zhao](https://pubmed.ncbi.nlm.nih.gov/26101175/) 10 | 9 / 9 | 24 | 18.50 | 22.21 | .568 | 17.13 | 15.96 |
| Zhao 25 | 9 / 9 | 24 | 18.40 | 27.13 | .568 | 20.93 | 15.96 |
| [Macha, hepatic control](https://pubmed.ncbi.nlm.nih.gov/23859534/) 50 | 12 / 12 | 24 | 14.33 | 21.87 | .583 | 17.30 | 16.99 |
| [Sarashina](https://pubmed.ncbi.nlm.nih.gov/25199997/) 25 | 8 / 7 | 96 | 19.10 | 24.49 | .558 | 18.55 | 15.80 |
| [Macha, renal control](https://pubmed.ncbi.nlm.nih.gov/23859488/) 50 | 8 / 8 | 96 | 16.10 | 18.64 | .549 | 13.90 | 16.55 |

**Population clarification.** The plan called these normal controls
or healthy adults. That description was too broad. Zhao includes
people with type 2 diabetes, as does the Japanese renal study.
Retain the exact eight named groups. Normal kidney function or a
reference condition does not imply healthy status. Counts are the
reported fields for each endpoint and can differ.

Recovery MAE is 5.033 points in A, 5.870 in B, 5.451 in the mixture,
4.932 in C, **2.064 after calibration** and 2.317 for the constant.
Bias in C drops from +4.840 to −0.169. At matched duration only, the
calibrated and constant errors are 2.160 and 2.852. Excluding the
50 mg groups from both training and testing gives 1.785 and 2.733.
Here no duration-matched training study remains for Sarashina.
Calibration **fails** against the constant when omitting Sarashina
from the test average (2.442 vs 2.071, retaining the original fits).
It badly undershoots Seman 10. The gain is fragile. Do not change
the default. There is no measured urine in the two formulation pairs.

## Verification

[Projection](exposure_horizon.py) · [Scoring](exposure_horizon_score.py)
· [Tests](../../tests/test_exposure_horizon.py). Run with NumPy and SciPy.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.exposure_horizon
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.exposure_horizon_score --verify
python -m pytest -q tests/test_exposure_horizon.py
```

We rechecked the 134 plasma means and eight recovery percentages
against the digest-checked [route and recovery inputs](EXPOSURE_ROUTES.md#reproduce).
The stored models, converted group means and derived tables adapt
Alejandro, Elias, Babaeva and König (2026),
[Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677) under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
