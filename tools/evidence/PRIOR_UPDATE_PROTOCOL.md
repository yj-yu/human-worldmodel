# How much does cross-visit memory add after a new measurement?

## Exploratory follow-up, decided after the first scores

The [first analysis](PRIOR_PROTOCOL.md) tested whether an earlier response to intravenous (IV) glucose added predictive information beyond both visits' fasting values. We have inspected [that report at 76cac36](https://github.com/yj-yu/human-worldmodel/blob/76cac366fea11feadfdff8237cb9731778e989db/tools/evidence/prior_results.json). The estimated reduction in mean absolute glucose error was 3.17 mg/dL for the four post-load times at oral baseline and only 0.18 mg/dL for the final three times after observing the 30-minute glucose and insulin pair. The difference partly reflects which times were scored. An IV insulin-only response summary also looked competitive. This document fixes a **post hoc** analysis before further computation. The direction, order of magnitude and several components are already visible in the first report. An independent test would need new people. Avoid claims of statistical discovery from these analyses.

## Question and estimand

Use exactly the same people, visits, data processing, Gaussian updates and 0.2 penalty. Score only oral glucose at **60, 90 and 120 minutes**, equally weighting the three targets within each person. Compare the value of remembering both IV response phases at baseline with that after the first oral observation. All four views see fasting levels for both visits. The only change on the current visit is disclosure of glucose and insulin at minute 30. Define

- `D0` as the mean absolute error with IV response minus the mean absolute error without, forecasting from baseline.
- `D30` as the same difference forecasting from minute 30.
- `T = D30 − D0`. A positive T means the incremental benefit of remembering IV response declined. It does not measure how much uncertainty disappeared in the person.

Refit while leaving out both visits for each participant. Quantify each term and T using the **same** 5,000 participant resamples (NumPy default_rng 122124, exclusion of all copies from training for a held-out person, evaluation weighted by counts). Report percentile intervals. Show within-person direction counts and temporal decomposition. Also report the absolute change in forecasts when IV response is added, which can be large even when accuracy barely changes.

## Diagnostic questions

1. Which current signal carries overlapping predictive information? Repeat with only glucose or only insulin at minute 30. Retain both fasting levels from each visit. Repeat with IV insulin response alone as the history beyond the fasting pair. Include an oral-only comparator, dropping **all** IV information. In each view compare on the same three targets. Show shared-bootstrap intervals for these diagnostics. Multiple descriptive estimates, no selection for deployment on the basis of scores.
2. Before the oral update, compare the signs of (a) the change in predicted minute-30 glucose or log(1 + insulin) from adding IV response and (b) the corresponding measured minus predicted value under both visits' fasting information alone. Report direction agreement among non-ties and Pearson correlation. Also show the same calculation for the three future glucose levels, separately. This diagnostic shares a subtracted prediction and is vulnerable to regression to the mean. It cannot establish biological mediation.
3. Compare a strategy that uses IV response only before minute 30 to a strategy that always uses it and one that always omits it. Give each issuance time (0, 30) equal weight on the three shared targets. The adaptive rule was suggested by the first results. It carries no claim of out-of-sample model selection or of clinical utility.

Audit all four principal means and T against separate centered ridge regressions. Compare with the first report on every shared estimate. Verify that a withheld oral channel, future tests or a hidden IV response cannot change the corresponding held-out estimate. Release aggregated data only, retaining provenance and limitations of [the first analysis](PRIOR_PROTOCOL.md).
