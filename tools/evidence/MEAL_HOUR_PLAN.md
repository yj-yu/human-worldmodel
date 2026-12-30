# What does another half hour of sensing buy?

## Status and motivation

This is a retrospective follow-up to [the first 30 minutes](MEAL_SENSOR_UPDATE.md)
and [the earlier food sensor experiment](SENSOR_LEARNING.md). We have seen
all four sources and the limitations of the Bath fit, including poor two-hour
coverage in daily life. We checked file access and counted eligible prefixes.
At this commit we have not trained or scored the new estimator. We will commit
the Brno fit and its cross-validation before scoring outside Brno.

Two changes could matter. A model trained on ordinary mixed meals could transfer
better than the narrow crossover. Observing the response at one hour could also
improve the forecast at two hours. Estimate these effects separately. Evaluate
all methods on the **same meals**. No change to the underlying body's equations.

## Cases

- **Fit only in Brno.** Use [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60)
  and `sensor_sources.release/brno`, with the original clock and no shift.
  Start from the 652 eligible meals in 58 people. A 5-minute input window
  is open on the left, closed on the right. Take the final available CGM
  value in each of (10,15], (25,30] and (55,60] minutes. Our preliminary
  counts give 642 complete cases in 58 people. Use the same pre-meal median,
  unit factor 18.0182, zero fibre placeholder and nutrient totals as in
  [the original eligibility rules](SENSOR_PROTOCOL.md). The target is the
  change at +120, nearest within 2.5 minutes, ties to the earlier value.
- **Primary external check in Duke.** Start with the same 150 meals in 14
  people from [BIG IDEAs v1.1.3](https://doi.org/10.13026/aw6y-fc44).
  Use `sensor_train.duke`, which also checks the prior complete grid including
  a nearby measurement at 60. For the actual input insist on the last value
  in (55,60]. Never substitute the potentially later 60-minute outcome.
  All three windows, baseline and 120-minute target follow the Brno rule.
- **Second external check at Stanford.** Use the same 120 complete
  [Hall breakfasts](https://doi.org/10.1371/journal.pbio.2005143.s015)
  in 29 people with `sensor_train.stanford`. Baseline is the median at
  −15, −10 and −5. Use the same windows and exact +120 observation.
- **Stress test back in Bath.** Score the same 105 visits in 15 people from
  the [seven conditions](https://doi.org/10.17632/3m82byt9s3.1). Use the
  visit-specific CGM at onset as the baseline and the exact grid.
- Inputs are changes from each visit's sensor baseline in mg/dL. The
  logged-intake isolation and completeness rules select on future records.
  Both forecasts therefore describe the same retrospectively selected
  opportunities. Five minutes of reporting delay is a sensitivity analysis
  in Brno, Duke and Stanford. Move all three windows five minutes earlier
  and compare against on-time inputs for the identical complete cases.
  No retraining for this check. Nominal time remains 15, 30 or 60. We
  cannot establish reporting latency from a measurement clock.

## Fixed learner

Use the [same standard body](meal_sensor_model.py), synthetic tissue time
constant 9.7 minutes, nutrient-only simulation at 08:00 and unchanged
reference-file digests. Let `b` denote its changes from onset and `y` the
recorded changes. For the body-aware fit use the vector
`x = [(y[p] − b[p])/20 for p in P] + [b[120]/20]`. The 30-minute fit uses
`P = [15,30]`. A separately fitted 60-minute model uses `P = [15,30,60]`.
The body forecast after cutoff `c` is conditional on the meal description
and the absence of additional actions. The training inputs contain neither
future sensor readings nor information from a participant's other meals.

Start from the existing decay forecast
`a = b[120] + (y[c] − b[c]) exp(−(120−c)/45)`. Regress `(y[120] − a)/20`
on the above features plus an intercept. Minimize a person-balanced Huber
loss (threshold 1) plus `0.10 ||w||² / 2` with an unpenalized intercept.
Assign weight `1 / (people × meals of that person)` to each training visit.
Iteratively solve the reweighted linear system from zeros to a maximum
coefficient change of 1e−10 within 300 steps. Return
`a + 20 × (intercept + x w)`. No feature or penalty search. Also fit
sensor-only counterparts by setting `b` to zero throughout. Include zero,
last change, body alone and decay with the latest available observation.
Compare against the previously frozen Bath body-aware two-reading
prediction wherever the case is external to Bath. Use its original band.

## Separating calibration from the test person

Leave out all records of one person at a time in Brno. Estimate the half
width of a symmetric 90% prediction interval as the left weighted 90th
percentile of absolute errors on held-out **people**, using the same
person weighting. For internal coverage use nested leave-one-person-out
predictions among the outer training people to compute this quantile.
A test person's records must influence neither their center nor width.
Estimate separate radii for each rule including simple decay. For the
external fit, use all Brno visits for centers and the single-holdout errors
for the radii. Keep all parameters and widths fixed on transfer. These
are empirical intervals. Coverage is neither guaranteed conditionally
nor under a change in population.

## Outcomes

The primary test is the change in participant-balanced **two-hour MAE**
for the 60-minute body-aware fit versus its 30-minute counterpart in Duke.
This comparison buys time as well as information. It cannot by itself show
that learning is valuable. Also report fit versus decay and sensor-only
at the same cutoff, and the 30-minute fit versus the frozen Bath forecast.
Record signed bias, fraction covered, full width and mean 90% interval
score `width + 20 × max(0, abs(error) − half width)`, all with equal weight
per participant. Lower MAE and interval score are better. Include 95%
paired percentile intervals over 10,000 resamples of people at seed 39712,
with fixed forecasts, and counts of people improved. All remaining
comparisons are descriptive. Avoid selecting subgroups by test error.

Keep the existing 30-minute default. Show the one-hour experiment as
optional. Claim evidence of external improvement over same-time decay
only if mean error is lower in **both Duke and Stanford**. Report failures
and interval costs. No linked diet, activity or health advice. This is
a CGM forecasting experiment. It cannot verify internal organ states, a
personal effect of an action or counterfactual outcomes. Publish only
aggregate scores and parameters, no event, identity or sensor records.
