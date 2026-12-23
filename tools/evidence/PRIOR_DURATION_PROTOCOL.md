# Does time spent on the previous activity predict a return?

## Why test another input?

Imagine someone who has left their desk for a drink. Does a long spell at the desk carry different information from a short one, given that the current activity, time of day, elapsed time and previous category are already known?

In our [previous analysis](DESTINATION.md) we predicted the activity 15 minutes ahead. An exploratory decomposition attributed 86.3% of the reduction in conditional log loss on known histories to predicting **whether the next category matched the previous one**. We had already examined 2018, 2019 and 2025. That observation motivates a separate test of the *length* of the previous spell. It could mark an interruption, a routine sequence, or the way a respondent reports time. A category match cannot establish that someone resumed the same task.

This plan is a repository record written before reading the new test outcomes. We have checked the public release pages, archive digests, filenames and column headers. No externally registered analysis or independent replication is claimed.

## Fixed data and question

Use the public US Bureau of Labor Statistics American Time Use Survey. Retain the [reader, population, weights, seven classes and 15-minute horizon](TIME_USE_PROTOCOL.md). Fit on the 2022–24 releases. Use [2016](https://www.bls.gov/tus/data/datafiles_2016.htm) and [2017](https://www.bls.gov/tus/data/datafiles_2017.htm) together for the primary retrospective test. Hold out both entire years until the fit, evaluation code and release criteria are committed. Report those years separately too.

Use one primary grid of 95 origins per adult diary from 04:00 through 03:30 at 15-minute spacing. Merge consecutive minutes with the same mapped category. Require two observed category boundaries by the origin. That identifies the start and end of the previous spell, even if the first activity in the diary was already in progress at 04:00. A boundary at the prediction minute counts. Do not impute a start for the first spell, consult the end of the current spell, look across diaries, or use an earlier record for the same person. The previous spell can be shorter than 15 minutes.

The outcome is membership in the previous class at the horizon, conditional on being in a different class from the present one. A change may include multiple unobserved switches between the two endpoints. Analyse all eligible changes, including Other. Retain every origin when reporting the seven-class average.

## Fixed predictors

1. **History** uses the [frozen specification](DESTINATION_PROTOCOL.md) trained on 2022–24. Let `q` be its switch probability. Conditional on change, let `r` be its predicted probability of the previous class. Every new model holds `q` fixed and preserves the relative probabilities of the five remaining alternatives. When two boundaries are unavailable, every model uses History.
2. **Calibration** uses offset `logit(r)` plus a fitted logistic adjustment with three terms. Use a slope on `logit(r)`, an intercept for each combination of current class, previous class and current elapsed bucket, and an intercept for each combination of previous class, weekday or weekend and four-hour period measured from 04:00.
3. **Duration** fits the same adjustments and adds three sets of terms. Interact the previous length bucket with previous class, current class and elapsed bucket in separate additive tables. Use the previous duration ranges 1–4, 5–14, 15–29, 30–59, 60–119 and 120 or more minutes. Use the same current elapsed ranges as in History.

Estimate each correction by minimizing weighted binary log loss summed over eligible training changes plus `25 / 2` times the sum of squares of all adjustment coefficients including the slope. Rescale final weights to mean one within each release before any filtering of time points. Fit the corrections on the same training diaries used by History. Use full precision for analysis. Freeze the fit before scoring. The calibration comparator separates extra model fitting from the contribution of the length variable.

## Primary analysis

Estimate **Duration minus Calibration** in weighted natural log loss per eligible changed origin. Use 10,000 paired bootstrap samples of whole diaries within each test year with NumPy seed 20261227. Use the empirical 2.5th and 97.5th percentiles. Keep trained parameters and the original weights fixed. This estimates variation across reselected diaries. It omits parameter uncertainty and the survey's full sample design.

Report binary return probability, observed frequency, Brier score, log loss, six-way conditional loss and accuracy, seven-way loss and accuracy over all origins, eligible share and the fraction of all changes with eligible history. Check that changes in unnormalised log loss agree for all three factorizations. Report results by length and previous class even when a subgroup deteriorates. Provide separate losses on returns and on changes to third categories as diagnostics. These outcome strata are unavailable at prediction time.

## Specificity and release

- Repeat at seven minutes past each quarter hour using the existing clock bin. Repeat on the primary grid restricted to changes where current and previous are outside Other. Report the same comparisons on 2025, already used by earlier studies, as a descriptive forward check with its known fieldwork gap.
- Run one negative control on the pooled primary evaluation. Permute the length buckets among eligible changes within year, day type, four-hour period, previous class, current class and elapsed bucket. Keep singletons. Use 100 independent permutations in a continuous NumPy stream starting at seed 20261228, processing years in ascending order. Report the average loss and the fraction of assignments changed. This is a sensitivity check on the input, without a causal or randomisation-test interpretation.
- Enable an **optional** use of length in the apartment only if the upper primary interval endpoint is below zero, Duration beats Calibration and History in both years separately, on the shifted grid and on the non-Other check, and the unshuffled Duration loss beats its shuffled mean. For these checks use conditional binary log loss. Otherwise keep use of length in the research report only. Preserve the existing default and the History option. A game using completed visits as episodes approximates survey time and does not model intention or an individual's likely actions.

The study remains observational. If results are positive the next question is whether improvements persist across time-use surveys with different reporting and location rules.
