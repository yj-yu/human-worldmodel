# Updating the next 15 minutes from local sensor history

## What we knew

The [previous study](MEAL_PATH.md) issued four predictions at +60 minutes.
Carrying the last observed value forward scored well on average in Duke,
especially at +75. A five-minute shift in all three earlier windows hurt
the separate regressions. Changing the neural architecture alone gave no
clear improvement. We have seen the existing Brno and Duke meal samples.
We have used the Shanghai sensor and meter columns for a separate
[device comparison](SENSOR_GAP.md).

This is a retrospective plan, written before selecting the new aligned
sample or fitting and evaluating the following predictors. Keep the
previous task, trained models and original +60 projections intact. Record
a separate commit with the development fit and held-out Brno scores before
scoring the new tests in Duke and Shanghai. These are versioned checkpoints.
There is no independent registration or clinical validation.

## Questions and decision

When the next reading arrives, can a simple model adapted on the preceding
day forecast the next 15 minutes better than reusing the latest reading?
How much does adaptation add to a population model given exactly the same
input observations? Both questions concern CGM readings.

The **primary comparison** is adaptive minus carry-forward mean absolute
error (MAE) in Duke, averaging the four one-step errors per meal then meals
per participant then participants with equal weights. Lower favors the
adaptive method. The **key secondary comparison** is adaptive minus
population MAE on the very same cases. We will report favorable, negative
and inconclusive results. Do not ascribe a gain against carry-forward to
personalization without the second comparison. A new measurement gives more
information than an old forecast. Score a version without any new readings
to show what that change of task buys.

Provide the one-step display as an option. With the required earlier data,
start the display on the adaptive fit only if its upper 95% limits for
both comparisons are below zero in Duke and neither internal difference
is positive. Otherwise start with the population fit if its own MAE is
lower than carry-forward both internally and in Duke and its upper limit
is below zero in Duke. Otherwise use the latest observed value first.
Allow inspecting the alternatives. Never revise an already issued value
when a later observation arrives. Do not write personal samples, adaptation
parameters or feedback to storage.

## Samples and cutoffs

Start with the [same isolated meals](MEAL_HOUR.md) and
[earlier-day rules](MEAL_DAY_PLAN.md) for BUT CGM in Brno and BIG IDEAs
Lab in Duke, respecting the [source credits and terms](MEAL_PATH.md#data-and-terms).
Require the previous day, baseline and +15, +30, +60 inputs as before.
Keep the ordered 95 bin medians from [−1440, −15) in memory. At least 76
must be populated. Require at least 32 groups of four consecutive nonempty
bins (overlapping groups allowed). Never interpolate across a gap.

At nominal +30, +45, +60, +75, +90, +105 and +120 take the latest
available sensor value in the five minutes ending at that time, open on
the left and closed on the right. Require all seven. Absolute inputs and
targets must be finite and between 20 and 600 mg/dL. These labels can
differ from the earlier nearest-time labels. Report exclusions, people
and meal counts. Meal isolation and availability are checked retrospectively.

Issue the first forecast using the three readings through +60 and the
earlier day. At +75, +90 and +105 score the preceding prediction before
using the latest three available observations to advance. +120 is a
target only. For the stale-input check use all three input windows five
minutes earlier at every issue, leaving targets on their original clock.
Use the paired subset with all six shifted measurements through +100.
Keep the same coefficients and do not use a regressor for lag.

## Learning rule

Fit the next increment as a regularized autoregression with three inputs
and no intercept. All calculations use mg/dL. For consecutive values
a, b, c and prior median m use features

```text
x = clip([(c − b) / 20, (b − a) / 20, (c − m) / 40], −3, 3)
y = clip((next − c) / 20, −3, 3)
forecast = c + 20 × clip(dot(x, coefficients), −3, 3)
```

- Fit population coefficients on Brno meal checkpoints using mean squared
  error on y plus 0.05 times squared coefficient norm. Equalize the total
  weight of each person. Keep the median of that meal's prior 95 bins as m.
- For each meal, take all complete four-bin windows on that preceding
  day. Re-estimate all three coefficients on these windows, minimizing
  their unweighted mean squared error plus 0.10 times squared distance to
  the population coefficients. Use m throughout. The adaptation fit only
  uses bins before the final premeal quarter hour. It stays fixed during
  the complete second hour. A closed-form three-variable solve is intended
  to run locally in the browser.
- Report two other rolling baselines, latest observation and half the
  last increment added to that observation (same ±60 increment cap).
  Also use the adaptive model recursively after +60 with its own earlier
  predictions in place of all subsequent readings. This last comparison
  illustrates the value of fresh observations. It has a different horizon.
- As a specificity diagnostic in external Duke alone, compute the mean
  local coefficients per person and substitute the equally weighted mean
  from all other Duke participants. Keep the recipient's actual m and
  the latest three readings. This retrospective diagnostic uses no Duke
  outcomes to fit, but other people's earlier days can be later on the
  calendar. It is never an offered predictor.

## Calibration, outcomes and checks

Use the same six person folds as the path model. Train on four, calibrate
on the next and score on the held-out group in rotation. Refit on all
Brno participants for transfer. For each rolling method, divide absolute
error by `hypot(5, median absolute change between adjacent prior bins)`.
Ignore adjacent pairs touching a gap. Take the participant-weighted
empirical 90th percentile for a symmetric interval with this multiplier.
Use pooled held-out predictions for transfer multipliers. These are
marginal bands on one step. Report mean width, coverage and interval
score (width plus 20 times distance beyond either edge). No claim of
simultaneous, individual or cross-population coverage.

Report MAE, signed prediction minus reading, and MAE by checkpoint.
Compare rolling directions to the observed next change. Classify changes
from −5 to +5 inclusive as flat, the rest as rising or falling. This is a
descriptive threshold. To compare methods use paired percentile intervals
with 10,000 draws of participants, seed 80719, keeping all of a person's
meals or visits together. Report how many improved and how many tied.
Intervals condition on fitted models. Secondary analyses are descriptive.

Verify temporal boundaries with changed future readings, separately test
the closed-form fit and browser implementation, and repeat the fit. Do
not embed any source rows or participant-specific outputs.

## Independent clock and comparison measure

Use Jinhao Zhu, [Shanghai T1DM and T2DM v3](https://doi.org/10.6084/m9.figshare.20444397.v3),
Figshare, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Use only date, CGM and capillary meter values in the individual measurement
worksheets. Reuse archive and unit checks in [the earlier reader](sensor_gap_source.py).
Exclude records missing units and values outside [20,600]. Process every
record separately. Do not join visits. Pool errors within participant
before averaging people, separately for each diabetes group.

This is an all-day stress test, with no meal alignment. Use exact 15-minute
spacing. For each issue t from 60 minutes after the beginning of a
hypothetical two-hour window, align the same 95 prior bins relative to
the hypothetical start, using only that recording and requiring the same
76 bins and 32 complete windows. Require exact t−30, t−15, t and t+15 CGM
readings. Forecast t+15 without consulting it. Use all eligible times,
including overlapping windows. Report rolling errors with person weighting
separately from the meal experiment.

On the subset with a meter entry in the same row as the t+15 CGM reading,
score the unchanged predictions against both devices. Report the paired
change in MAE relative to carrying the last CGM forward for each target,
and the difference between those changes (meter minus CGM). The recorded
row time has limited resolution. Availability of a meter check is
selective. An association with a processed sensor trace cannot validate
a forecast of blood concentration, latent organ states or treatment effects.
