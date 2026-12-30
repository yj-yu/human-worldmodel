# Does a day of earlier CGM improve the two-hour meal forecast?

This is a retrospective extension of [the one-hour study](MEAL_HOUR.md).
We have seen the two cohorts, including bias and poor coverage in Duke.
This is a new analysis of known data. At this commit we have not counted
the new history windows, fitted the new coefficients or scored them.
Lock the fit and the Brno scores in Git before evaluating it in Duke.

## Question

Two meals with identical nutrients and identical early rises may start at
different points relative to the person's usual sensor level. The existing
model only receives changes. Does the distance from the earlier median help
predict the change two hours after eating, given readings through one hour?
The starting value also enters the target with a minus sign. Regression
toward a typical reading and noise in that starting value can both induce a
useful association. A predictive gain alone would not identify a mechanism.

**Primary comparison.** In Duke, estimate the difference in mean absolute
error (MAE, mg/dL) between the new history model and the frozen one-hour
Brno residual predictor. Give each person equal weight, and their eligible
meals equal weight within each person. Negative favors history. Pair the
two predictions on exactly the same records. Resample whole participants
with replacement 10,000 times (NumPy default_rng, seed 48105), and report
a 95% percentile interval conditional on the fitted coefficients.

## Selection and timing

- Develop only in [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60).
  For transfer use [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44).
  Both include continuous histories. The other meal studies do not supply
  comparable day windows in their analysis tables.
- Preserve original logs, clock, deduplication, food checks, isolation,
  minimum follow-up and [prefix definition](MEAL_HOUR_PLAN.md). Reproduce
  the original samples of 642 and 150 meals before the new restriction.
  Evaluate only the +60 issue for +120. The outcome is the sensor reading
  closest to +120 within 2.5 minutes minus the median of at least two
  readings in [−15, 0). No per-meal or per-person records leave local storage.
- Relative to recorded onset, divide [−1440, −15) minutes into 95 fixed
  consecutive 15-minute bins, left closed, right open. Take the median of
  the unique-timestamp values in each populated bin. Require at least 76
  populated bins (80%). Use no interpolation. Take the median and IQR of
  bin medians using linear sample quantiles (rank fraction times n − 1).
  This gives equal weight to bins across changes of sensor cadence.
  Nothing from the reference window or the meal enters this history.
- For the primary prediction use the final sensor reading in each of
  (10,15], (25,30], (55,60], expressed relative to the reference. Repeat
  with the same weights and the three windows moved back five minutes on
  the paired eligible subset. Assess sensitivity to missing the latest
  five minutes while keeping the preceding day and baseline fixed.
  Retrospective isolation and endpoint checks still select on later data.

## Models and uncertainty

Refit [the robust regression](meal_hour_model.py) for +60 on Brno meals
with a usable history. Keep the body simulation, 45-minute error decay,
participant weighting, Huber threshold, scaling by 20 mg/dL and penalty
0.1. Leave the intercept unpenalized. No hyperparameter search.

1. **Matched.** Same regression on the smaller training set.
2. **Fixed reference.** Add one feature, (100 minus the starting median)
   clipped to ±60 mg/dL before scaling. This checks how far the absolute
   starting level alone can take us.
3. **History.** Instead use (earlier day median minus starting median)
   with identical clipping and scaling. This is the primary new model.
4. Compare against the original residual predictor trained on all eligible
   Brno meals, decay alone, zero change and a return to the earlier median
   (unclipped difference). Report paired MAE against each comparator.

For each new regression and for the return rule, use the participant-weighted
empirical 90th percentile of held-out absolute errors as a symmetric radius.
Also evaluate a second interval around the **same** history prediction.
Divide calibration errors by
`sqrt(10² + (IQR / 1.349)²)`, then multiply their 90th percentile by the
corresponding scale of the current history. This is an exploratory test of
variable width. The scale includes a floor of 10 mg/dL and a conventional
normal-distribution conversion of the IQR. Neither normality nor nominal
coverage is assumed. No outcomes from the held-out participant calibrate
their interval. Preserve the original radii for the full-data comparators.

In Brno leave out one whole participant for point evaluation and a second
within each training set for calibration. Use the original full-data folds
for the original comparators and compare only on history-eligible rows.
For Duke, freeze a single held-out Brno radius or multiplier and one all-fit
vector for each new model. Do not adjust these values in Duke.

Report bias (estimate minus observed), width, coverage, MAE and 90% interval
score (width plus 20 times distance beyond the nearer end when outside).
Report paired interval-score differences for scaled versus constant width.
For context report original MAE with and without the new eligibility
restriction. Only the stated primary contrast is confirmatory within this
analysis. All other contrasts are descriptive. Require at least five people
to report a subgroup. Include failed comparisons. No changes to the body's
equations or default prediction from this analysis. Any interactive use
will be an optional research comparison, with no claim of clinical accuracy.
