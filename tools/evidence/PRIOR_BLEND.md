# Does a learned memory weight improve the forecast?

[Plan before fitting interpolation](PRIOR_BLEND_PROTOCOL.md) · [Methods and earlier results](PRIOR.md) · [All estimates](prior_blend_results.json) · [Independent check](prior_blend_check.py)

In the earlier study the value of a prior IV response was concentrated at the beginning of a later oral challenge. We asked if we could learn a different weight on history as new measurements arrived. **Weights changed, but the error difference between separate and shared weights was negligible in this sample.** Linking an unmatched history could be worse than omitting it.

These are exploratory, internally evaluated methods. The [plan](https://github.com/yj-yu/human-worldmodel/blob/3ad7de89eb2c367082e98eea400b95b291b38988/tools/evidence/PRIOR_BLEND_PROTOCOL.md) was written with knowledge of both previous comparisons. This reuse of data is important. The test subjects were isolated from fitting, but previous results influenced the choice of experiment. The cohort, inferred units, assay times and study limitations are unchanged. Source [A. Ahmadi, SUGAR v1](https://doi.org/10.6084/m9.figshare.24978102.v1), CC BY 4.0. We used aggregate transformations of complete visit pairs.

## Nested learning

Each participant has two glucose forecasts at oral time 0 and two at 30. Each forecast has three targets at minutes 60, 90 and 120. Let b omit the IV response and a include it. Both see both visits’ fasting levels and any available oral observations. Fit the interpolation b + w(a − b), 0 ≤ w ≤ 1. Learn one weight per issue time or pool them. For each of the 95 outer participants i:

1. Fit 94 training folds, each leaving out i and a different person j. Predict j using the other 93. No outer participant's contribution is used in these fits.
2. Concatenate j’s held-out errors. Optimize absolute error by taking the weighted median of (target − b)/(a − b) with weights |a − b|. Zero movements do not contribute. Use the lower median in ties and clip at the endpoints. A separate squared-error solution is a diagnostic.
3. Train b and a on all 94 remaining people, then use the estimated weight to forecast i. Report absolute glucose errors in mg/dL. Average targets and issue times equally within a person.

| Rule | From fasting | From 30 min | Average |
|---|---:|---:|---:|
| Never use response | 29.864 | 23.892 | 26.878 |
| Always use response | 25.762 | 23.710 | 24.736 |
| Equal blend | 26.784 | 23.488 | 25.136 |
| Drop response after 30 min | 25.762 | 23.892 | 24.827 |
| One learned weight | 25.784 | 23.602 | 24.693 |
| Two learned weights | 25.841 | 23.531 | 24.686 |
| Two weights minimizing squared error | 25.762 | 23.616 | 24.689 |

The paired difference comparing two learned absolute-error weights to one was **−0.008 mg/dL [−0.636, +0.381]**. Errors fell in 58 and rose in 37. The difference was +0.056 at fasting and −0.071 at 30. We refit both levels of training in each of 2,000 bootstrap draws (seed 122125). All copies of i and j were excluded as appropriate. Counts entered both the inner objective and the participant-level score. Intervals are percentile estimates for this procedure. The result does not establish equivalence.

The outer training folds gave median weights of 0.966 at baseline and 0.556 at minute 30, with ranges of 0.910–1.000 and 0.498–0.654. The common weight had median 0.896 and range 0.853–0.930. The two-weight forecast moved from b by 13.43 and 3.76 mg/dL respectively, compared with 12.39 and 5.96 for the common weight. These are mean absolute movements. They can change despite little gain in accuracy. Using all 95 cross-fitted sets to make an illustration yields 0.96899 and 0.55141 versus 0.89588 shared. The scoring uses only fold-specific estimates. This is not a rule for patient care or for different doses or sampling schedules.

## Substituting someone else's history

Keep the two fasting profiles of the recipient, preserve the timing of oral data and substitute the four IV response summaries of a donor. Fit on the remaining 93 people. Each recipient contributes the average over their donors, regardless of the donor set. All rows below use the two original models without interpolation. Fasting-only refers to the retained fasting information from the IV visit. Both versions receive the same observations at the oral visit.

| Donors per person | Issue time | Fasting-only | Own response | Other response | Own minus other | People better with own |
|---|---|---:|---:|---:|---:|---:|
| All 94 | Fasting | 29.87 | 25.77 | 34.51 | −8.74 | 77 |
| All 94 | 30 min | 23.90 | 23.72 | 27.17 | −3.45 | 65 |
| Five similar | Fasting | 29.90 | 25.81 | 32.24 | −6.42 | 74 |
| Five similar | 30 min | 23.93 | 23.76 | 26.32 | −2.55 | 64 |

The five closest donors minimized the squared distance across both visits’ fasting features in glucose and log(1 + insulin), scaling each feature by its variance among the 93 training people. The 8,930 ordered pairs, or 475 selected pairs, share recipients, donors and training data. They are not independent replications. Differences are computed before rounding.

**Two questions give different answers.** At 30 minutes, swapping a true history for another could hurt by several mg/dL while adding true history to fasting information alone helped very little. The swap can create a medically implausible combination of levels and responses. Its harm may identify a sensitive input or a linkage error without supporting the cost of collecting that input. No clinical actions, diagnoses or causal conclusions follow.

## Reproduction

Use the external workbook in [the original setup](PRIOR.md#reproduce). Repeating the analysis does not require network access once the pinned input is present.

```sh
export OPENBLAS_NUM_THREADS=1
python tools/evidence/prior_blend.py "$lab" --check
python tools/evidence/prior_blend_check.py "$lab"
python -m pytest -q tests/test_prior_blend.py
```

A second implementation integrates and assembles the workbook independently, fits augmented least-squares systems with literal exclusion and checks the absolute-loss optimum by enumerating breakpoints. Both implementations agreed on the central comparison to within 10⁻⁷ mg/dL, outer weight quantiles, all donor conditions and the direction counts. The independent check does not recompute the 2,000 resamples. Synthetic tests exercise the nested bootstrap including unequal weights, duplicates and absent subjects. The released file contains only group summaries and weights for demonstration.
