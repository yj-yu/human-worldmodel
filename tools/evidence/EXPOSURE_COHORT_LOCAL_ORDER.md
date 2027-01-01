# Confidence in a relative forecast can change without changing the rank

[Post hoc plan, aea783c7](EXPOSURE_COHORT_LOCAL_ORDER_PLAN.md) ·
[Earlier order comparison](EXPOSURE_COHORT_ORDER.md) ·
[Paired training and scoring](cohort_local_order.py) · [Full aggregate results](cohort_local_order.json)

**Retrospective finding.** The fixed-slope forecast gave a Brier score
of **0.1373** after local calibration, versus **0.1456** for the same
ranking with fixed uncertainty. Both predicted the same winner in every
comparison. The improvement is entirely in assigned probabilities.
No fitted coefficients or study-specific uncertainties are used to
forecast concentrations in the public simulator.

## Preventing the two held outcomes from leaking into either forecast

We reused the two hash-checked plasma workbooks by ElDash R, Shaheen S
and Sabri N, [Dryad](https://doi.org/10.5061/dryad.brv15dv8j),
[CC0](https://creativecommons.org/publicdomain/zero/1.0/).
[ElDash et al. (2021)](https://doi.org/10.12688/f1000research.51114.1)
studied 16 healthy volunteers. As before, we had seen the errors from
this study. Both periods used these same people. We processed each
period separately, never linking their codes across workbooks.

For every pair within a period **remove both visits first**. If we
were to subtract two separately calibrated leave-one-out estimates,
each fit could use the other person's future outcome. Instead fit
each model at each time with 14 training visits only. Forecast the
difference of the two new log concentrations. All 120 pairs in the
period reuse observations. No independence-based significance claim
is warranted.

For the fixed-slope model regress log Y − log C₆ on a constant at
each horizon. The intercept cancels and the center of the predicted
log ratio is simply log(C₆,A / C₆,B). Its predictive scale is √2
times the training residual SD. Compute P(A > B) using Student t
with 13 degrees of freedom. The [plan](EXPOSURE_COHORT_LOCAL_ORDER_PLAN.md)
gives the full formula for regression slope uncertainty. Conditional
on the forecasts, normality of log errors, shared variance and
independent visits within period are working assumptions.

## Results

The two fixed-slope probabilities differ in their assumed residual
variation. The frozen common-shape rule uses two early and two late
measurement errors. The local calculation uses variability of the
change from 6 h to the target hour in the other 14 visits from
that same period. Those rows have already reached the target hour in
this **offline** experiment. Nothing guarantees their availability at
prediction time in a prospective trial.

| Forecast | Evening Brier | Morning Brier | Overall Brier | Concordance | Log-ratio RMSE | P10–90 coverage |
|---|---:|---:|---:|---:|---:|---:|
| Frozen 6 h scaling | .1303 | .1609 | .1456 | 78.75% | .3013 | — |
| Frozen two-sample update | .1592 | .1703 | .1648 | 78.13% | .3496 | — |
| Fixed 6 h slope, local uncertainty | **.1190** | .1555 | **.1373** | 78.75% | .3013 | 80.00% |
| Fit the 6 h slope | .1225 | .1633 | .1429 | 78.75% | .3261 | 79.90% |
| Fixed 6 h slope plus early shape | .1310 | **.1494** | .1402 | 79.58% | .3297 | 78.02% |
| Fit both slopes | .1391 | .1531 | .1461 | 78.75% | .3550 | 78.33% |
| Two-sample update, local uncertainty | .1553 | .1778 | .1665 | 78.13% | .3496 | 82.08% |

The fixed-slope method met the exploratory criterion of lower Brier
error than both frozen baselines within each period. Repeating the
entire process after deleting one additional visit at a time (13 train,
two held) gave differences vs frozen 6 h scaling from −.0195 to −.0071
in evening and −.0102 to −.0010 in morning. These are perturbation
ranges, not confidence intervals.

| Hour | Frozen 6 h scaling | Frozen two-sample | Local fixed slope |
|---|---:|---:|---:|
| 8 | .1069 | .1627 | .0899 |
| 10 | .1147 | .1501 | .1023 |
| 12 | .1401 | .1578 | .1398 |
| 24 | .2207 | **.1885** | .2170 |

Most of the apparent gain occurs in the nearer forecasts. At 24 h
the original two-sample probabilities scored better on average despite
their poor absolute plasma performance. Estimating both slopes or
optimizing for correctly ordered pairs would give a different
analysis. An 80% pooled hit rate does not validate the prediction
interval for an individual. A separate study with a prospective
calibration sample is needed. There are no treatment, efficacy or
safety predictions in this comparison.

## Independent checks

The tests replace held outcomes with missing values, verify identical
forecasts, reverse the two held visits, compare leverage to a separate
pseudoinverse implementation and check the t distribution. Both frozen
comparators reproduce the earlier aggregate scores.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_local_order --folder "$VISITS"
python -m pytest -q tests/test_cohort_local_order.py tests/test_cohort_order.py tests/test_trial_order.py
```

This optional replay uses NumPy and openpyxl with the original plasma
files outside the checkout. Omit `--folder` to read aggregate scores.
