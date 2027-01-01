# Do individual responses improve prediction of the fraction below 7%?

[Plan, 139274d8](EXPOSURE_COHORT_THRESHOLD_PLAN.md) ·
[Predictions, ab63423e](EXPOSURE_COHORT_THRESHOLD_LOCK.md) ·
[Public outcome reader](cohort_threshold_score.py) · [Full score](cohort_threshold_score.json)

**The linked model lowered the overall error from 4.54 to 4.17 percentage
points (pp). The result failed the consistency requirement.** Removing
the one 26-week study reversed the ordering against both controls.
The comparison is retrospective. All four study populations and their
continuous HbA1c results had already been examined.

## Posted rates and their denominators

Compare the percentage of an arm with HbA1c strictly below 7.0% at the
endpoint. Each registered secondary outcome has its own denominator.
The selected arms sum to 1,770 observations at that endpoint, across
**four** studies and seven active comparisons. The empirical evidence
is at arm level. It cannot validate personal probabilities or identify
who benefits.

| Study | Week | Control | 10 mg | 25 mg | Analysis set |
|---|---:|---:|---:|---:|---|
| [NCT01193218](https://clinicaltrials.gov/study/NCT01193218?tab=results) | 12 | 2.8% (106) | 19.0% (105) | 32.1% (106) | Full analysis set |
| [NCT01370005](https://clinicaltrials.gov/study/NCT01370005?tab=results) | 12 | 18/252 | 79/256 | 79/264 | Full analysis with baseline ≥7%, non-completers counted as failures |
| [NCT03351478](https://clinicaltrials.gov/study/NCT03351478?tab=results) | 26 | 15.6% (154) | — | 35.6% (309) | Intention to treat, missing counted as non-response |
| [NCT04233801](https://clinicaltrials.gov/study/NCT04233801?tab=results) | 24 | 8.2% (73) | 16.7% (72) | 30.1% (73) | Modified intention to treat, baseline and an on-treatment assessment |

Parentheses give denominators for reported percentages. In the second
row the registry gives counts. The two counts of 79 give different
rates of 30.86% and 29.92%. Using the continuous analysis denominators
or interpreting counts as percentages would change the conclusion.

## Where errors compound or cancel

Subtract the control rate from the active rate within each study.
Errors below are predicted minus observed, in pp of participants.
The contrast error is the active rate error minus the control rate
error. Positive errors mean that the simulator expected more people to
be below the threshold, or a larger increase between arms.

| Study | mg | Observed gap | Linked gap | Gap error | Control error | Active error |
|---|---:|---:|---:|---:|---:|---:|
| NCT01193218 | 10 | 16.20 | 22.45 | +6.25 | +11.00 | +17.25 |
| NCT01193218 | 25 | 29.30 | 25.89 | −3.41 | +11.00 | +7.58 |
| NCT01370005 | 10 | 23.72 | 21.35 | −2.36 | +7.28 | +4.92 |
| NCT01370005 | 25 | 22.78 | 24.53 | +1.75 | +7.28 | +9.03 |
| NCT03351478 | 25 | 20.00 | 24.57 | +4.57 | −2.65 | +1.92 |
| NCT04233801 | 10 | 8.50 | 15.53 | +7.03 | −4.25 | +2.78 |
| NCT04233801 | 25 | 21.90 | 18.48 | −3.42 | −4.25 | −7.67 |

In the first study the simulated 10 mg rate was **36.25%** against
19.0%. Control was also too high, reducing the miss on the contrast.
In the last study the 10 mg arm alone missed by 2.78 pp, but control
missed in the opposite direction and the gap error reached 7.03 pp.
In NCT01370005 the change in mean HbA1c at 10 mg was within 0.001 pp
of the reported contrast. The two absolute rates still missed by
several percentage points. A close mean does not guarantee an accurate
threshold probability.

## Identical means, different individual response assumptions

For the first three models, simulated adults, weights, background and
average treatment change are identical in each comparison. Linked
retains each association. Mean replaces the change by the study
average. Independent breaks the association while preserving the
entire response distribution. Figure uses a fixed −0.71 pp HbA1c
difference. Null gives both arms the same distribution.

| Method | Gap MAE | Gap bias | Gap RMSE | Arm MAE | Active MAE |
|---|---:|---:|---:|---:|---:|
| Linked | 4.169 | +1.871 | 4.502 | 6.550 | 6.632 |
| Mean | 4.542 | +2.707 | 4.996 | 7.053 | 7.485 |
| Independent | 4.401 | +2.709 | 4.954 | 6.868 | 7.168 |
| Figure | 4.828 | +2.094 | 5.289 | 7.282 | 7.662 |
| Null | 20.300 | −20.300 | 21.078 | 12.902 | 17.455 |

The control MAE is 6.295 pp throughout. Each study receives equal
weight. Within study each active comparison receives equal weight for
gap metrics. Arm metrics count the control once and weight all arms
equally within study.

| Study excluded | Linked gap MAE | Mean | Independent |
|---|---:|---:|---:|
| NCT01193218 | 3.949 | 4.487 | 4.245 |
| NCT01370005 | 4.873 | 5.330 | 5.192 |
| NCT03351478 | 4.037 | 4.006 | 4.026 |
| NCT04233801 | 3.818 | 4.344 | 4.141 |

The third omission reverses the comparison by 0.031 and 0.011 pp.
The margin is small relative to the reporting precision and the
maximum change between simulation seeds of 0.135 pp.
It is enough to fail the predeclared rule. The second omission
excludes the source of the assumed 0.60 pp placebo SD.

## Dependence on the background

The model assumes no natural drift and a common, independent normal
background with SD 0.60 pp of HbA1c. The score changes more under this
assumption than under the choice of population generator. Gap MAE and
arm MAE below are again in pp of participants. Each row changes one
setting. These checks are not a fitting procedure.

| Assumption | Linked gap MAE | Mean | Independent | Linked arm MAE |
|---|---:|---:|---:|---:|
| As planned | 4.169 | 4.542 | 4.401 | 6.550 |
| SD 0 | 13.205 | 16.100 | 13.888 | 8.528 |
| SD 0.30 | 7.066 | 9.098 | 7.780 | 6.549 |
| SD 1.00 | 3.999 | 3.948 | 3.942 | 8.339 |
| Drift −0.20 | 4.569 | 5.142 | 4.972 | 10.838 |
| Drift +0.20 | 3.792 | 3.927 | 3.896 | 5.229 |
| New seed | 4.199 | 4.592 | 4.443 | 6.580 |
| Pooled recruitment | 4.164 | 4.534 | 4.395 | 6.518 |
| Measured fasting glucose | 4.346 | 5.074 | 5.131 | 6.638 |

With SD zero, screened synthetic baselines are at least 7.0%. A
constant untreated trajectory then gives exactly zero below 7%.
At SD 1.00, gap MAE falls slightly while absolute arm rates get worse.
The default remains unchanged. There is no support here for treating
a self-reported group label as a drug coefficient. No individual,
safety, prescribing or clinical target decisions follow from these data.

## Reproduce

```bash
python -m tools.evidence.cohort_threshold
python -m tools.evidence.cohort_threshold_score
python -m tools.evidence.cohort_threshold_score --folder /path/to/pinned/trials
python -m pytest -q tests/test_cohort_threshold*.py
```

The first two commands need only the checked-in aggregates. The third
checks the raw registry fields against the [original pinned files](cohort_sources.json).
Keep downloaded files outside the checkout.
