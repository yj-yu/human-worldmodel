# Can early plasma readings order two later readings?

**Exploratory, retrospective extension.** We know the [absolute
concentration errors](EXPOSURE_COHORT_LEVELS.md), [shared late bias and
visit-specific calibration](EXPOSURE_COHORT_RECALIBRATION.md) on these
same volunteers. This document fixes a separate relative prediction task
before computing pairwise probabilities, ordering performance or Brier
scores. No parameters will be fitted to those comparisons.

## Setup

Use the same hash-checked CC0 workbook for each period of the
[ElDash et al. study](https://doi.org/10.12688/f1000research.51114.1)
and the same [frozen load, profile bank and time checks](cohort_levels.py).
We predict **which of two distinct visits in one period has a higher
future plasma measurement**, following a single 10 mg event. People are
healthy volunteers. This exercise is separate from diabetic clinical
outcomes. Compare all 120 unordered pairs among 16 visits in each period.
Use neither identifiers nor linking across periods. Only publish aggregate
checks. Never store pairs, visit rows, identifiers or probabilities for a
specific real pair.

* Forecasters have either no readings, the 2 h reading, the 6 h reading,
  or the two readings from each visit. No other individual covariates.
  Compare measurements at 8, 10, 12 and 24 h. For each comparison
  condition both forecasts separately on the same available times.
* Keep the [existing bank](../../src/human_worldmodel/trials/levels.py)
  (32,768 draws, seed 1245, residual variance 0.0281 on natural logs).
  Treat the **two new readings as independent** given the two paths,
  with independent residuals. The same bank defines a distribution for
  each visit. Integrate over independent draws from these distributions.
  Do not pair same-index paths. For weighted log concentrations x and y
  integrate Φ((x − y) / √(2v)) over the product of both probability
  measures. Compare probabilities against direct small exact sums.
  Require absolute numerical error below 0.00005 in these checks.
* Reference probabilities are 0.5 for everyone and a common-shape
  extrapolation from 6 h. The latter is Φ(log(C6A/C6B) / √(4v)).
  It treats the difference of the two early measurements as a difference
  of underlying scales under diffuse priors and adds the future errors.
  No empirical slope or variance fit. Compare 2 h only and 6 h only
  reweighting alongside the two-reading method.
* **Primary** score is the mean squared error of the probability
  forecast (Brier score) on pairs with unequal observed values. Score
  both orientations equivalently. Average first across pairs, then
  equally across four times and two periods. Report tie counts. Also
  compute concordance (a predicted tie gets half), calibration in fixed
  bands of confidence for the predicted winner (0.5–0.6, 0.6–0.7,
  0.7–0.8, 0.8–0.9, 0.9–1 with right endpoint included only for
  the final band) and errors in the log concentration ratio. The
  conditional log mean difference supplies the point forecast.
  Summarize pooled calibration bands only when at least 30 comparisons
  contribute. Do not interpret the number of pairs as sample size.
* Label the two-reading approach an improvement only if it has a
  strictly lower Brier score than 0.5 forecasts, the common-shape 6 h
  baseline, and 6 h reweighting, in **both** periods. Repeat this
  comparison with residual variance 0.128 throughout, and separately
  with 65,536 bank draws at seed 4937 and the primary variance. No
  parameter selection from sensitivity analyses.
* Explore failures by hour, period, and agreement of the two methods
  (2 h + 6 h reweighting vs common shape). Count wins and reversals
  among unequal actual pairs and non-tied predictions. A constant
  multiplicative error shared across a period and time should cancel
  from log ratios. Check this property, the exact link between mean
  squared pairwise log-ratio errors and twice the sample variance of
  individual log errors, and sensitivity to deleting each whole visit
  and its incident pairs. Report the range of Brier differences on
  deletion for each period. No confidence intervals from independent
  pair assumptions.

The same people contributed both periods. There is no independent
study replication. A ranking cannot establish accurate levels,
pharmacological efficacy, toxicity, treatment selection or safety.
This is a simulator evaluation with synthetic interactive examples only.
