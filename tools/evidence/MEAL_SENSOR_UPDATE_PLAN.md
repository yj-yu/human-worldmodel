# Learning from the first half hour after a meal

## Status and question

This is a follow-up to the [seven-condition crossover](FRUIT_TRANSFER.md)
and [earlier one-reading replay](MEAL_LEARNING.md). We have already
examined these releases, including target summaries. At this commit we
have not fitted or evaluated the estimator described below. This is a
public analysis plan for a retrospective study. The studies are too small
to establish medical safety, organ-level accuracy or an individual effect.

Can an update learned from the first 30 minutes of continuous glucose
monitor (CGM) changes improve a body's predictions up to two hours?
Does the simulator help once the same early observations are known?
We will estimate the joint distribution of eight CGM changes, and in a
second fit the distribution of their errors relative to simulated tissue
fluid. The update alters a readout only. It never injects glucose into the
body or rewrites an earlier prediction.

## Data, frozen endpoints and timing

- **Development.** Use the same private [Bath workbook](https://doi.org/10.17632/3m82byt9s3.1)
  as the [meal comparison](FRUIT_TRANSFER_PLAN.md). Use all CGM values
  at 15-minute intervals through 120 minutes, subtracting that visit's
  CGM at zero. Do not use fingersticks. Check the same digest and
  completeness. For internal estimates hold out all visits of one person
  and all examples of one food, fitting on the remaining 14 × 6 cells.
  Repeat for each of the 105 visits. Refit only on the 105 Bath visits
  to freeze the transportable parameters. Record their digest in version
  control before executing either transfer.
- **Primary external test.** Apply that frozen model to the standardized
  breakfasts of [Hall et al.](https://doi.org/10.1371/journal.pbio.2005143)
  using [S6 Data](https://doi.org/10.1371/journal.pbio.2005143.s015) and
  [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009). Use the
  unchanged `transfer.windows` rule and hash. Retain all qualifying meals
  including those without a repeat. Use the median before breakfast
  at −15, −10 and −5 minutes for the baseline. In a sensitivity analysis
  require a time-zero sample as well and compare both baselines in that
  common subset.
- **Second external test.** [Cho et al., BIG IDEAs v1.1.3](https://doi.org/10.13026/aw6y-fc44).
  Keep the existing `meal_external.release` Duke eligibility and endpoint
  definitions. Verify the same meals, baselines and targets before further
  exclusion. For model input take the last value in (10,15] and (25,30]
  minutes, each relative to the same pre-meal median. Require both, report
  exclusions and use each as its nominal time. Never use the nearest
  outcome if it arrived after the cutoff. As a sensitivity analysis replace
  the input windows with (5,10] and (20,25] to represent a five-minute
  reporting delay. Compare with on-time estimates for the identical cases.
- Assess **changes from baseline** in mg/dL at 60 and 120 minutes after
  meal start, thus 30 and 90 minutes ahead. Require finite inputs. Never
  estimate missing observations. All target or later data are held back
  from inference, including any fitted mean or scale of the test group.
  Episode selection depends on future monitoring and, for Duke, absence
  of subsequent recorded intake. These are conditional retrospective
  comparisons and timestamps are not verified delivery times. Device
  preprocessing and differences in baseline definitions may influence
  results. Do not merge people across sources.
- Freeze the standard person and simulator at [3fc3d43](https://github.com/yj-yu/human-worldmodel/tree/3fc3d430ba4eff190041d7a3a3c4e09c7cbd475c/src/human_worldmodel/studio3d/assets).
  Use `Dynamics.plan` at 08:00 and `TissueSignal.trace` with 9.7 minutes.
  Bath follows the seven menu specifications in `fruit_sim.cjs`.
  Elsewhere use one standard model meal at zero with the supplied totals
  of carbohydrate, fat, protein and fibre, no duration override and no
  other actions. The local solver receives only nutrient tuples.
  No participant key, date, sensor trace or clinical variable goes to Node.
  Subtract simulated tissue fluid at zero to give the reference path `b`.

## Two fits and fixed comparisons

All paths use the grid 15, 30, …, 120 minutes. Let `y` be the measured
CGM change, `r = y − b` for the body-aware estimate, and `r = y` with
`b = 0` for a sensor-only estimate. For each training set separately
estimate the mean `m` of `r` and its population covariance `C`, with
equal weight per training cell. Use the same fixed diagonal regularizer
`K = C + 25 I` in (mg/dL)² throughout. The regularizer corresponds to a
5 mg/dL scale for shrinkage. Device precision remains unknown.

At issue time the received columns are `P = (15,30)`. The center for
unseen columns `F` is

```text
b[F] + m[F] + K[F,P] inv(K[P,P]) (y[P] − b[P] − m[P]).
```

Use a linear solve. The nominal Gaussian covariance is the Schur
complement `K[F,F] − K[F,P] inv(K[P,P]) K[P,F]`. Give univariate
90% intervals using ±1.644853627 standard deviations, without clipping.
Report empirical coverage and mean width. No recalibration on an external
set. Test the contribution of the earlier reading by using only minute 30
in the same fit. At minute zero the two learned estimates are the
corresponding unconditioned means. Also check the update using only
minute 15 as the available observation.

Score these additional point references at the same horizons.

- **Zero** predicts zero change at all times. **Latest** keeps the
  observed change at 30 minutes. **Trend** adds one more 15-minute
  increment, bounded to ±30 mg/dL, then holds it.
- **Body** uses `b`. **Decay** adds
  `(y[30] − b[30]) exp(−(t−30)/45)`, the previous heuristic on the
  same tissue baseline. **Profile decay** applies the same correction
  to the unconditioned sensor-only training profile.

## Scoring and interpretation

Average absolute error over the two horizons, then meals within each
person and then people. The **primary contrast** is body-aware two-sample
update minus decay for Hall. Report a paired 95% percentile interval
over 10,000 draws resampling whole people with replacement at seed 14429,
holding predictions fixed. Also report errors, signed bias, counts of
people improved, forecast coverage and results for each horizon. The
same calculation in Duke is the transfer check. Report all comparisons
including the sensor-only ablation regardless of ranking. Keep the body
solver unchanged. Do not recommend a body-aware forecast by default
unless it improves the overall MAE over decay, latest and the two-sample
sensor-only estimator in **both** external releases. Assess interval
coverage descriptively even if mean error improves.

For a secondary check in Bath exclude one person and both conditions
in each of the same six paired contrasts, refit, and subtract the two
predictions **after each arm has supplied its own first two readings**.
This tests paired forecasting with both beginnings known. It cannot
estimate an unperformed intervention. Do not subtract single-meal fits.

Do not tune on any of these scores, interpret secondary intervals as
confirmatory or estimate missing physiology from CGM. Publish aggregate
diagnostics, coefficients, source hashes, synthetic examples and
offline reproducibility tests only. Never publish a person's observations,
device timestamps, log entries or row-level predictions.
