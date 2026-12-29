# When the next effort need not be good

This [additional analysis](EXPIRATION_AUDIT.md) followed the [first assessment](EXPIRATION.md) and uses the same records and frozen predictors. All claims below are descriptive. We saw the main results before asking these questions. There are no participant identifiers, individual predictions or raw curves in the [aggregate report](expiration_cutoff_results.json).

## What is observable at the first second?

Of 4,123 adults with at least one completed qualifying A record in NHANES 2011–12, 4,020 had another standing baseline attempt. Of these, 4,008 supplied a usable first second. We processed only the prefix when choosing who could receive a forecast. A problem with an input did not authorize searching for another record. We assumed order, position, sampling frequency and the supplied BTPS correction were known. [Selection](expiration_cutoff.py) does not read the new effort's quality criteria or declared duration. [Estimation](expiration_audit.py) finishes before any outcome is matched.

| Seconds after cutoff | Scoreable people | Weighted share of 4,008 | Replay | Blend | Joint |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0.1 | 4,008 | 100.00% | 10.41 | 8.21 | 5.16 |
| 1 | 3,945 | 98.96% | 49.08 | 43.05 | 39.88 |
| 2 | 3,841 | 96.59% | 62.49 | 59.16 | 54.75 |
| 5 | 3,697 | 93.54% | 77.30 | 80.05 | 72.00 |

Cells on the right are weighted mean absolute errors of additional volume at each horizon, in mL. The denominator changes. Missing outcomes are never padded with plateau estimates. Of 3,697 complete outcomes, 2,992 are the exact pairs used in the original analysis. The earlier sample size was 3,850 because later qualifying attempts could substitute for a poor next attempt.

## Distribution across people

Each person contributes the mean of 50 absolute errors. The table gives weighted means, weighted medians and weighted 90th percentiles in mL. The percentiles are from an inverse weighted empirical CDF, conditional on observing a full five seconds after the cutoff. They provide no personal coverage guarantee.

| Estimator | Original mean | Median | P90 | Next mean | Median | P90 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Current history | 105.10 | 70.96 | 239.89 | 108.04 | 72.42 | 239.89 |
| Residual update | 72.12 | 45.58 | 153.22 | 75.75 | 47.20 | 155.99 |
| Replay | 55.60 | 35.74 | 119.03 | 59.43 | 35.42 | 125.14 |
| Blend | 55.34 | 36.49 | 119.61 | 57.71 | 36.87 | 124.87 |
| Two changes | 52.76 | 34.48 | 115.95 | 54.83 | 34.21 | 121.29 |
| Joint | 50.84 | 34.11 | 108.88 | 52.83 | 33.71 | 112.35 |

For the 3,697 complete next records, joint improved on replay by 6.60 mL (95% interval 5.23 to 7.98) and on blend by 4.88 mL (3.63 to 6.13). Joint did better than blend for 2,020 people, 56.58% by survey weight, with one tie. The mean difference does not describe the outcome for each individual. These paired jackknife intervals use the entire examination design with 17 degrees of freedom and condition on the selected predictors.

### Where the warning appears

The [display limits](expiration_browser.py) were fixed from the development cycle. If any of the ten previous inputs, final previous additional volume, ten current inputs, their sum or ten paired differences falls outside its marginal weighted first to 99th percentile range, the viewer displays a warning. Many marginal checks can trip even on ordinary records. These are neither joint support probabilities nor clinical flags.

Among complete next outcomes, joint had 75.94 mL mean error with a warning (1,181 people) and 43.63 mL without one (2,516). In the original pairs these means were 72.52 and 44.24 mL. A further **post hoc** check of missingness also differed. Of 1,400 flagged inputs, 219 lacked a complete outcome (15.64%). Of 2,608 unflagged inputs, 92 lacked a complete outcome (3.53%). Both percentages here are unweighted. Comparisons restricted to complete records may therefore miss difficult cases.

## Where the ordering changes

These results describe the original 3,850 pairs. Each estimate compares the two methods at a single time. The fifth and sixth columns count how many two-sided intervals exclude zero with each sign across a family of 5 × 50 comparisons. These are not counts of independent replications. Use a Bonferroni t critical value of 4.7144 with 17 degrees of freedom. This does not undo post hoc selection.

| Reference | Alternative | Positive estimates | Negative estimates | Adjusted positive | Adjusted negative |
| --- | --- | ---: | ---: | ---: | ---: |
| History | Residual | 47 | 3 | 43 | 1 |
| Replay | Residual | 6 | 44 | 4 | 40 |
| Replay | Blend | 26 | 24 | 15 | 0 |
| Replay | Joint | 50 | 0 | 46 | 0 |
| Blend | Joint | 50 | 0 | 49 | 0 |

Positive means lower error for the alternative. The residual correction had lower error than replay through 0.6 s. Replay did better from 0.7 s onward. Blend improved on replay through 2.6 s, but every adjusted interval favoring replay later included zero. Do not select a switching threshold on this assessment sample.

## Reproduce

Follow the [survey data instructions](EXPIRATION.md#context-and-reproduction) first. The audit refuses to proceed if any original result or warning limit changes.

```sh
python -m tools.evidence.expiration_audit "$HWM_SPX" --check
python -m tools.evidence.expiration_audit_view --check
python -m tools.evidence.expiration_paper --check
python -m pytest -q tests/test_expiration_audit.py tests/test_expiration_audit_view.py tests/test_expiration_paper.py
```
