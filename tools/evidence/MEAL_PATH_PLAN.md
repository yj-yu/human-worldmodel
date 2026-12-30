# Predicting the second hour after a meal

## Scope and prior knowledge

The [prior-day study](MEAL_DAY.md) used CGM through 60 minutes to predict
the change at 120 minutes. A correct endpoint can still miss a peak or
a reversal. This experiment asks if a small recurrent correction predicts
the intervening changes better than fitting each time separately, using
the same measurements and simulated meal. The target is the sensor trace,
in mg/dL relative to the premeal sensor baseline. No new estimate of plasma
glucose, organ function, exercise effects or personal treatment follows.

This is a retrospective plan written before forming the new four-time
samples, training the new learners or scoring their predictions. We have
seen both cohorts, including the prior gains, negative bias and undercoverage
in Duke. We have also worked with the paired sensors in [CGMacros](DUAL_CGM.md)
on other questions, read the description and know about the interpolation.
This checkpoint is for traceability. There is no prospective registration.

**Primary contrast.** In Duke, estimate recurrent minus separate linear
mean absolute error (MAE) at +75, +90, +105 and +120 minutes. Average the
four errors inside a meal, then meals within a person, then people equally.
Negative favors recurrence. For this and secondary contrasts use 10,000
paired bootstrap draws of people, seed 50613, and percentile 95% limits
conditional on the fitted parameters. Keep all meals and devices belonging
to a person together. Count people who improve.

## Samples

- Use [the earlier files and clocks](MEAL_DAY_PLAN.md) for Brno and
  Duke. Reproduce the original 597 and 131 meals with a usable history,
  including the isolation and follow-up rules. Require the nearest
  available reading to each additional target within 2.5 minutes, taking
  the earlier one in a tie. Keep the earlier definition for +120.
  Report losses and evaluate every method on the same complete cases.
  Outcomes and then-known meal isolation select the scoring sample.
- Start with the median in [−15,0). Use the last available measurement
  in each of (10,15], (25,30] and (55,60], converted to change. Summarize
  the earlier 95 quarter-hours from −1440 to −15 by their bin medians.
  Require at least 76 as before. Let z be prior median minus start
  clipped at ±60. Let v be prior IQR clipped at 60, minus 20.
- For the five-minute delay check, move all three observation windows back
  by five minutes and change nothing else. Compare on the paired subset.
  Fit no new weights. For another diagnostic replace the prior median
  with 100 and IQR with 20 at inference. This omits individual context
  in a trained predictor. It cannot separate measurement bias from biology.
- Develop and calibrate only in Brno. Sort unique person keys and take
  zero-based index modulo six as the outer fold. Use the next fold cyclically
  for uncertainty calibration, fit on the other four folds, and predict the
  held-out fold. Refit on all six for transfer. Use the pooled held-out
  errors, with person weighting, for the final transferable radii. Save
  parameters, internal scores and code in Git before evaluating Duke or
  CGMacros. Keep identifiers, dates, individual readings, curves, errors
  and intermediate models outside the repository.

## Forecasts

Let b be the nutrient-only simulated tissue change every 15 minutes through
+120, recomputed with the same locked [simulator](meal_sensor_sim.cjs).
Let e be the three observed changes minus b at the corresponding nominal
times. At future minute t use the anchor a = b(t) + e60 × exp((60 − t)/45).
Divide all glucose-valued features and errors by 20 for fitting.

1. Report the latest measurement carried forward, b, and the anchor.
2. Fit a separate Huber regression for each of the four scaled errors
   relative to a. Use the previous [solver](meal_hour_model.py), equal
   weight per person, threshold 1 and ridge penalty 0.1 on slopes. Inputs
   are an intercept, the three e values, z, v, and the b values up to
   and including t. No target value is used as a predictor.
3. Use one GRU layer with eight hidden units, zero initial state, and
   a linear head on each of the last four states to correct the anchor.
   Advance eight times, from +15 to +120. At each step give it the current
   b, change in b since the previous step, observed e or zero, an indicator
   for the three measurement steps, z, v and step number divided by eight.
   The observed residual and its indicator are zero at +45 and throughout
   the second hour. No teacher forcing. Train with PyTorch CPU in float64,
   default layer initializations, full-batch AdamW (0.01 learning rate,
   0.01 weight decay), 120 steps, Huber loss with threshold 1 averaged
   over horizons and meals within person, then people. Average predictions
   for three fixed seeds 911, 912 and 913. No search or early stopping.
4. As a secondary body ablation train the same GRU with b set to zero in
   both features and anchor, keeping the sensor inputs. Do not interpret
   this as an intervention on the participants.

For each method calibrate **one band for the four target times**. Divide
each absolute error by sqrt((t − 60) / 60) and take the maximum within
a meal. Take the person-balanced empirical 90th percentile on held-out
calibration errors. Multiply this radius by the same square-root factor
at each target. Report joint coverage, marginal coverage, mean width, MAE
and bias per horizon and overall. Also report MAE of the highest of the
four changes and the error in slope direction for +60 to +120, counting
exact ties as a separate category. No claim about coverage between
checkpoints or a guarantee on other cohorts.

## External stress test

Use the published [paired shake selection](dual_cgm_data.py) for CGMacros
v1.0.0, including only reported 100% consumption with both simultaneous
sensors, separately from the primary test. Reproduce the 262 eligible
episodes before history checks. For each require a usable earlier day on
both devices. Combine duplicate earlier timestamps by median. Use finite
values in [20,600] mg/dL. Require valid readings from −15 through +120
on the one-minute sequence for both devices. Use each device's own
baseline, summaries, measurements and outcomes. Average over paired
devices inside each meal and also report devices separately.

These released values were interpolated onto a one-minute grid. A value
at +60 may depend on a later instrument reading. Treat them as available
only at +75 for this stress test and evaluate just +90, +105 and +120.
Compare the same transferable bands over those three points, without
recalibration. The 15-minute gap is a sensitivity measure and does not
establish real availability. Do not pool this test with Duke.

CGMacros is by Gutierrez-Osuna R, Kerr D, Mortazavi B and Das A,
[PhysioNet v1.0.0](https://doi.org/10.13026/3z8q-x658), for this
noncommercial research under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
Use only the tabular fields required for these comparisons. Do not
extract photos. Do not train or calibrate on these data. Credit changes
and retain the license on any adapted material. For Brno and Duke use
the [source credits and terms](MEAL_DAY.md#design-and-provenance).

## Decision and checks

Keep the existing endpoint screen and models intact. The new trajectory
is optional. Start it on the separate regressions unless the recurrent
MAE is lower internally, the Duke upper confidence limit is below zero
and joint Duke coverage loses no more than 2 percentage points. Show
both results even on failure. Require agreement between the browser
and a separate Python prediction path on synthetic tests. Check the
first hour for use of future observations, verify fold separation,
round-trip the model, repeat the fit and confirm aggregate scores.
