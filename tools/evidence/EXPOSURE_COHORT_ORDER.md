# Can early samples order two later plasma measurements?

[Plan at 8448eadb](EXPOSURE_COHORT_ORDER_PLAN.md) · [Scoring](cohort_order.py) ·
[Probability calculation](../../src/human_worldmodel/trials/order.py) ·
[Aggregate results](cohort_order.json) · [Absolute errors](EXPOSURE_COHORT_LEVELS.md) · [Leave-pair-out calibration](EXPOSURE_COHORT_LOCAL_ORDER.md)

**The two-sample update failed the comparison.** A simple forecast based
on the 6 h measurement had lower mean probability error in both periods.
At 24 h the pooled scores reversed. That same 24 h time point accounted
for [83% of squared log error in absolute concentrations](EXPOSURE_COHORT_RECALIBRATION.md).
Shared error can cancel from a relative prediction. An accurate ordering
does not imply accurate concentrations.

## What the model knew

A single study, [ElDash et al. (2021)](https://doi.org/10.12688/f1000research.51114.1),
16 healthy volunteers, first the evening event and then morning. Each
visit followed 10 mg of empagliflozin. Plasma data by ElDash R, Shaheen S
and Sabri N, [Dryad](https://doi.org/10.5061/dryad.brv15dv8j),
[CC0](https://creativecommons.org/publicdomain/zero/1.0/).
This retrospective task was fixed after studying the absolute errors on
these volunteers. No other trial, clinical efficacy outcome or safety
endpoint was evaluated.

Within each period we compared all 120 unordered pairs at 8, 10, 12
and 24 h. No ties in the measurements. That gives 960 pair-time
comparisons, all derived from **16 people**. We did not link visits
across periods or use any individual demographics. Period and sequence
are confounded. There is no claim of a clock effect or population
accuracy. Weights, probabilities and true outcomes for individual
visits remain outside the published analysis.

The predictors reused the [first-event bank](cohort_levels.py) with
32,768 whole PK paths and a common age and sex mixture. Bayesian-style
reweighting used only the selected early measurements of each visit.
For a pair of visits we integrated the chance of one later observation
exceeding the other over the **product** of their two weighted path
distributions. The calculation includes independent log residuals with
variance 0.0281 per new reading. Matching path indices would artificially
remove variability. The common-shape comparator instead assumes the log
ratio observed at 6 h persists. Its uncertainty accounts for two early
and two later observation errors without estimating a slope.

## Probability, rank and magnitude

Brier score is mean squared probability error. Chance prediction gives
0.25. Concordance counts which visit has the higher measurement, with
half credit for a forecast tie. The last metric is root mean squared
error of the log concentration **ratio**. We weight times and periods
equally.

| Method | Brier | Correct order | Log ratio RMSE |
|---|---:|---:|---:|
| No measurement | .2500 | 50.0% | .4304 |
| Common shape scaled to 6 h | **.1456** | **78.75%** | **.3013** |
| Reweight at 2 h | .2869 | 59.38% | .6901 |
| Reweight at 6 h | .1487 | 78.75% | .3068 |
| Reweight at both | .1648 | 78.13% | .3496 |

The two-input update was worse than the common-shape rule in evening
(.1592 vs .1303) and morning (.1703 vs .1609). It had lower squared error
than constant 50% forecasts in both periods. At 8–12 h both early values led to **more** probability
error. At 24 h their conditional model gave lower Brier error.

| Time | Common-shape Brier | Two-input Brier | Correct, common shape | Correct, both |
|---|---:|---:|---:|---:|
| 8 h | .1069 | .1627 | 85.83% | 80.42% |
| 10 h | .1147 | .1501 | 83.75% | 82.08% |
| 12 h | .1401 | .1578 | 77.92% | 78.75% |
| 24 h | .2207 | **.1885** | 67.50% | **71.25%** |

At 24 h the two-reading Brier improvement was .0105 for evening and
.0539 for morning. Correct order fell by 3.33 percentage points for
evening and rose by 10.83 points for morning. These are small dependent
comparisons and a diagnostic subgroup within the original time window.

The two-reading model changed the 6 h ordering in 65 evening comparisons.
22 changes corrected an error and 43 introduced one. Morning had 81
changes with 48 corrections and 33 new errors. The two models therefore
agreed in 814/960 cases and were right in 680 of those. On the 146
disagreements the two-sample strategy was correct in 70, the
common-shape rule in 76. The 6 h reference was correct in 756/960,
the two-input update in 750/960.

## Confidence and stability

With 2 h alone, in 219 comparisons where the model assigned at least
90% probability to a winner, mean forecast confidence was **96.5%** but
the correct fraction was **54.3%**. With both readings the same band
had 147 comparisons at 94.2% forecast and 86.4% correct, with the
6 h common shape 176 at 94.5% and 95.5%. Other bands are in the
aggregate file. These are in-sample diagnostics of an exploratory
analysis. They cannot calibrate new patients.

Deleting one visit and all its pairs at a time gave an evening Brier
difference (both minus common shape) of +.0104 to +.0332, and a morning
difference of −.0092 to +.0211. No independent-pair standard errors
were used. The large-noise sensitivity (variance .128) gave errors
.2018 vs .1729 and even reversed the 24 h advantage in evening. With
65,536 paths at another seed the overall scores were .1647 vs .1456.
Neither sensitivity met the planned improvement criterion.

## Checks and reproduction

For each horizon the mean squared pairwise log-ratio error over every
unordered pair equals twice the sample variance of visit-level log
errors. A common additive offset on logs disappears. This identity is
checked during scoring. We also test orientation invariance, future
measurement uncertainty, low-dimensional brute force and the unchanged
order after a common rescaling.

For posterior support points x and y in log space we integrate
Φ((x − y)/√(2v)). Both measures are deposited linearly on a common grid
of spacing √v/128. Zero-padded linear convolution gives all pairwise
probabilities. The normal CDF has second derivative bounded by 0.242.
Adding both one-dimensional linear interpolation bounds gives a
probability error below 0.242/(8 × 128²), in addition to normal CDF and
floating point error. The grid check compares to a direct weighted
sum using the error function. This small numerical error bound says
nothing about uncertainty in the model, data or Monte Carlo paths.

Use NumPy, openpyxl and the two hash-checked plasma workbooks from
[the primary analysis](EXPOSURE_COHORT_LEVELS.md) outside the repository.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_order --folder "$VISITS"
python -m pytest -q tests/test_trial_order.py tests/test_cohort_order.py
```

Omit `--folder` for stored results only. No input workbooks, visit
records, demographics, codes, individual comparisons or personal assay
values are needed by the demo.
