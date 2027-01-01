# Does another plasma measurement improve the forecast?

[Locked protocol](EXPOSURE_COHORT_LEVELS_PLAN.md) · [Frozen estimator](../../src/human_worldmodel/trials/levels.py) ·
[Analysis](cohort_levels.py) · [All aggregate errors](cohort_levels.json) ·
[Follow-up plan](EXPOSURE_COHORT_RECALIBRATION_PLAN.md) · [Local calibration results](EXPOSURE_COHORT_RECALIBRATION.md) ·
[Separate urine audit](EXPOSURE_COHORT_URINE_AUDIT.md) · [Relative order](EXPOSURE_COHORT_ORDER.md)

**The two-observation update failed the primary check.** Against
128 later measurements of empagliflozin in a fixed sequence of
16 volunteers, it cut mean absolute error from 6.72 to 4.27 ng/mL.
The simpler strategy of scaling the curve to the 6 h measurement
achieved 3.35 ng/mL. The primary metric, root mean squared log error,
got slightly worse than with no measurements at all. The problem
is concentrated at 24 h, when concentrations are small.

## Scope

ElDash, Raslan, Shaheen and Sabri, [F1000Research (2021)](https://doi.org/10.12688/f1000research.51114.1).
Plasma data by ElDash R, Shaheen S and Sabri N,
[Dryad](https://doi.org/10.5061/dryad.brv15dv8j),
[CC0](https://creativecommons.org/publicdomain/zero/1.0/).
Retrospective analysis, fixed at `d5ff09ec` after viewing the study
and group results and before scoring any visit. There were 16 healthy
adults, each studied in the evening and seven days later in the morning.
Food followed a single 10 mg event. Clock time, food and period vary
together. We do not compare the periods as a randomized intervention.
No cross-period identifiers or demographics were used. A PK model from
people with type 2 diabetes is being transported to a different population.
A same-visit concentration forecast cannot establish a drug's clinical
effect, a dosing strategy, or an optimal sampling schedule.

The archive contains explicit within-visit time columns, unlike the
[glucose figure exercise](EXPOSURE_COHORT_PATHS.md). All 16 rows in each
sheet have 17 draws. The largest discrepancy with mean and SD rows was
<0.001 ng/mL. Trapezoid integration through 48 h recovers mean areas
of 960.57 and 888.09 ng·h/mL against the published 960 and 888. Peak
means are 117.93 and 125.60 ng/mL, median peak times 2.50 and 1.625 h.
The source checks passed. We used no cumulative urine column in this
analysis. The 0.5 h lag predicts zero at 0.333 h, where every measured
level was positive. This early miss lies outside the scoring window.

## Same visit, strictly later targets

Draw 32,768 plausible profiles from the simplified two-compartment
[Baron model](https://doi.org/10.1007/s13300-016-0174-y). Use a common
age and sex mixture, BMI of 24.9 and assumed eGFR of 100. Keep only
PK random effects. Compare simulated and measured log concentrations at
the allowed early times, reweight **entire** curves and exponentiate
the weighted mean log concentration. The observation variance of 0.0281
is an approximation. Score at 8, 10, 12 and 24 h. Give times, visits
and periods equal weight. Calculate the root of pooled mean squared
log ratios, with no added constant. MAE and mean signed error use
ng/mL. The factor is exp(mean absolute log ratio), best at 1.

| Inputs and estimator | Evening log RMSE | Morning log RMSE | All log RMSE | MAE | Signed | Factor |
|---|---:|---:|---:|---:|---:|---:|
| No readings | .4582 | .4171 | .4381 | 6.72 | −2.49 | 1.399 |
| Scale to 6 h | .4607 | .3952 | .4292 | 3.35 | +1.98 | 1.294 |
| Scale to both | .4661 | .4516 | .4589 | 5.63 | −0.96 | 1.373 |
| Reweight at 6 h | .4931 | .4054 | .4514 | 3.55 | +1.80 | 1.311 |
| **Reweight at 2 and 6 h** | **.4780** | **.4017** | **.4415** | **4.27** | **+0.16** | **1.327** |
| Reweight at 2 h | .6018 | .5296 | .5668 | 7.92 | −2.23 | 1.507 |
| Hold 6 h value | 1.4716 | 1.3953 | 1.4339 | 31.81 | +31.81 | 2.952 |
| Healthy reference shape | .4987 | .5233 | .5112 | 6.79 | +3.61 | 1.440 |
| Healthy shape scaled to 6 h | .4090 | .3389 | .3756 | 3.61 | −0.78 | 1.278 |

The final two rows are a planned sensitivity using typical parameters
and gamma transit in [Jiang et al. (2024)](https://doi.org/10.3390/ph17040522).
This simplified healthy-adult shape omits weight effects and both sources
of random variation in their full model. It does better than the proposed
update when scaled, but has higher MAE than the simpler Baron scale.

## There is individual information, and a shared error

The two-reading update scores .4415. Giving the same mean log update
to all visits in a period scores .4738. Under random reassignment
of the complete target vectors within period, the root of expected
mean squared loss is .5313. Paired information helps. But against
no update it wins only 13/32 visit comparisons. Against scaling to
6 h, scaling to both or reweighting at 6 h it wins 11, 15 or 17.

Mean squared log error decomposes into squared bias at each time
and period plus between-visit variance around that bias. Reweighting
with two readings reduces the latter from .0868 to .0573 but increases
the former from .1051 to .1376. This explains why knowing the visit
can help and still produce a worse pooled score. The first half of
visits by increasing 2 h/6 h concentration ratio give log RMSE .509
and .453 across the two periods. The upper halves give .445 and .343.
These are small descriptive groups selected on early measurements.

| Hour | MAE before | MAE after | Geometric prediction / observation after | Central 80% covered after |
|---|---:|---:|---:|---:|
| 8 | 9.47 | 5.36 | 0.948 | 29/32 |
| 10 | 7.58 | 3.88 | 0.993 | 29/32 |
| 12 | 6.68 | 3.43 | 0.989 | 29/32 |
| 24 | 3.14 | 4.41 | 2.061 | 8/32 |

At 24 h, 24 observations fell **below** the predicted interval and
none above. The two-input model's nominal 80% range includes 95/128
readings, vs 100/128 with 6 h alone and 113/128 with no update.
Their typical upper/lower ratios are 2.03, 2.06 and 3.45. The log
interval scores are 1.675, 1.699 and 1.493. Narrower ranges can miss
more often. These descriptive fractions do not supply a patient
prediction interval with verified coverage.

## Stability

Of the planned changes only increasing the assumed residual log
variance to 0.128 passes the four comparisons and both period checks.
Its pooled log RMSE .42525 narrowly beats .42567 with 6 h alone.
eGFR 75 or 120, either sex term alone, and a different seed all fail.
Do not switch the default to favor this particular result. The effective
number of trajectories for the two-reading calculation has a median
of 9,716 in one period and 11,342 in the other, falling below 200 once
(minimum 6.81). The second seed moves log RMSE to .4464. We retain
every prediction. The [follow-up](EXPOSURE_COHORT_RECALIBRATION_PLAN.md)
separates numerical stability from a systematic late miss.

## Reproduce

Save the two open sheets listed in the plan outside this checkout.
Install NumPy, openpyxl and pytest. Only summary statistics are printed.

```bash
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_levels /outside/plasma
python -m pytest -q tests/test_cohort_levels.py
```
