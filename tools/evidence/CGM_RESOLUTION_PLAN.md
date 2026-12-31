# Does a five-minute record help predict a sensor 15 minutes ahead?

## Question and commitments

The [one-step study](MEAL_NEXT.md) trained three slopes on quarter-hour
observations, then adapted them with quarter-hour **medians** from
an earlier day. A five-minute timing perturbation at issue affected
the errors. Does fitting on the sensor's finer clock, with new slope
terms for each five-minute change, help forecast the next 15 minutes?

This is a retrospective protocol. We know earlier results on Brno and
Duke and on Hall's standardized meal excerpts and laboratory tables.
The **Stanford all-day test** uses [Hall S1 Data](https://doi.org/10.1371/journal.pbio.2005143.s010)
on a new clock. We have downloaded S1, checked its hash, column names,
timestamp formats, row count and number of participant keys. We have
not calculated any glucose scores for this new experiment. The S1
study overlaps the people in Hall's other supplements. No claim of
a new cohort, clinical validation or prospective registration.

1. Commit this plan before collecting the new examples or training.
2. Freeze the Brno parameters, scales, cross-validation and test code
   before running the Stanford and Duke evaluations. No external
   outcome may select the fits or change the defaults of previous
   studies. Keep failures. Record digests of the inputs and outputs.
3. **Primary** contrast is participant-balanced 15-minute mean absolute
   error (MAE) in mg/dL, new five-minute local fit minus the previous
   three-slope local fit on **identical Stanford all-day issues**. Also
   compare with holding the latest value. Report as a replicated
   improvement only if both contrasts have upper 95% limits below zero
   in Stanford and in the matched Duke meal analysis. Otherwise label
   the finer fit experimental, and keep the last reading as the initial
   comparator. Report its results even if it loses.
4. The target is a processed **sensor reading**. We cannot assess
   personal blood glucose, urine, tissue concentrations, a clinical
   decision or an intervention from this test. Keep the whole-body
   simulator unchanged. Do not relabel sensor gains as organ accuracy.

## Observations and eligibility

Follow the [published meal clock](MEAL_NEXT_PLAN.md) using the
[original code](https://github.com/yj-yu/human-worldmodel/tree/8f25de14b0ddea8d880088f82e04be8200cd1401/tools/evidence).
Preserve its retained base samples of 578 Brno meals in 58 people and
131 Duke meals in 14 people. Use the same units, pre-meal baseline,
95 quarter-hour medians, missingness rules, selection and ordering.
All methods must use the same matched set in this analysis. No
inserting synthetic observations or crossing gaps in training.

- For a nominal onset 0, the earlier day is [−1440,−15) minutes.
  The median of the available 95 quarter-hour medians is m. It
  enters **all** learned predictors. Retain at least 76 quarter hours
  and at least 32 complete four-bin sequences, as before. For the
  fine grid use the latest reading in each of the 285 five-minute
  intervals [−1440 + 5k, −1440 + 5(k+1)). Require at least 228 valid
  bins and at least 96 contiguous ten-bin sequences. A value outside
  [20,600] mg/dL is unusable.
- In the meal sets, issue at +60, +65, …, +105 and predict 15 minutes
  ahead. Time t uses the latest reading in (t−5,t]. Require valid values
  at all seven grid times t−30 through t and at t+15. No target
  interpolation. Keep all valid issues, including those in incomplete
  meals, and tabulate counts. Subset the four original issue times
  +60, +75, +90 and +105 as a secondary analysis.
- For Stanford, use DisplayTime as in [Hall et al. 2018](https://doi.org/10.1371/journal.pbio.2005143),
  mg/dL and the supplied participant grouping only. Combine duplicate
  clock readings by their median among valid observations. Do not use
  file order or InternalTime to repair gaps. Consider quarter-hour
  boundaries t on the supplied local wall clock from 1,500 minutes
  after the first valid reading through 15 minutes before the last.
  Use the same sensor windows as for meals, with earlier history
  relative to t−60. Thus history ends before t−75, leaving a gap
  before the seven recent observations. **No meal is inferred**.
  Report loss by issue, then average issues per person. Do not
  reconstruct dates, link files to clinical records or export
  individual recordings.
- As a timing diagnostic, repeat the comparison on the subset with
  **one and only one** raw valid timestamp per recent five-minute
  window and per target window, with measured elapsed time between
  the last input and target in [14,16] minutes. Keep forecasts fixed.
  This cannot establish real-time availability or device latency.

## Fixed learning rule

Let a,…,g be the seven recent levels, spaced at nominal five-minute
intervals. The target h is the reading 15 minutes after g. Define the
following inputs and target. Clip each transformed coordinate to [−3,3].

```text
coarse = [(g−d)/20, (d−a)/20, (g−m)/40]
fine   = [(g−f)/10, (f−e)/10, (e−d)/10, (d−c)/10, (c−b)/10, (b−a)/10, (g−m)/40]
y      = (h−g)/20
estimate = g + 20 × clip(dot(x,w))
```

Fit the seven slopes without an intercept on eligible Brno issues with
participant-balanced mean squared loss on y plus 0.05 times the sum
of squared slopes. Weight people equally, then meals equally in each
person, then times equally in each meal. Do not clip h for scoring.
The short lag differences can encode filtering, noise or interpolation
by the hardware. The regression is predictive, with no biological
interpretation of the slopes.

For each eligible day separately fit the seven slopes on **only**
the 285 earlier bins. In each valid contiguous ten-bin window use the
first seven bins and the tenth. Minimize mean squared loss over the
windows plus 0.10 times squared distance to the Brno population
coefficients. Freeze these slopes for all issues in that meal.
The same numerical procedure must work offline using the browser and
local observations. Keep the centered level m constant for that day.

Compare these six methods.

| Label | Prediction |
|---|---|
| hold | Latest reading g |
| trend | g plus half of g−d, limiting the amount added to ±60 mg/dL |
| previous | Three-slope adaptation using 95 quarter-hour medians and the earlier Brno fit |
| aligned | Same three-slope prior and penalty, fit on exactly the fine model's earlier ten-bin windows using the coarse features |
| shared | New seven-slope population model without adaptation |
| local | New seven-slope model with earlier-day adaptation |

The aligned comparison separates a change in the earlier training
examples from an increase in the number of slopes. Do not infer that
differences between devices are differences between bodies.

## Splits, uncertainty and checks

Use the [six rotating groups](meal_path_fit.py) of the **base** Brno
people before filtering. In each rotation use four groups for training,
one for interval calibration and one for testing, with every test
person held out of both other sets. Recompute the original population
model from the original training meals and verify the all-person
coefficients against [the existing fit](meal_next_fit.json). Use the full
Brno refits for transfer.

For each method calibrate a nominal 90% pointwise symmetric interval
by dividing absolute residuals by the same day scale as before,
`hypot(5, median absolute change between adjacent quarter-hour medians)`,
skipping missing pairs. Take the first value attaining 90% of
participant-balanced mass. Refit the multiplier using cross-validated
Brno predictions for external use. Report MAE, signed bias, hit rate,
mean full width and the interval score (width plus 20 times the
distance outside the interval). The intervals apply to one prediction.
No simultaneous claim about an entire replay.

For paired comparisons with the new local fit compute differences in
participant scores before averaging. Give two-sided percentile intervals
from 10,000 participant bootstrap draws with NumPy default_rng seed 41813
at fixed fits, counts favoring each method and leave-one-person-out
ranges. Secondary scores and arms are descriptive. Independently
check the clocks and solve the regressions by another numerical route.
Test that future observations cannot change earlier estimates, that
devices with sparse histories cannot use the new fit, and that results
and earlier-only coefficients agree in Python and JavaScript.

[Brno](https://doi.org/10.13026/hv8f-3w60) and
[Hall](https://doi.org/10.1371/journal.pbio.2005143.s010) are CC BY 4.0.
S1 gzip SHA-256 is `47e837a8622dd5763106de943a7849e265ce9f9ab3d0ac1970b5d4166a85f484`.
[Duke](https://doi.org/10.13026/aw6y-fc44) is under the Open Data
Commons Attribution License 1.0. Follow the [original credits](MEAL_NEXT.md#source-attribution-and-terms).
Keep raw data outside git. Share only frozen population parameters
and aggregate scores. No typed or uploaded personal series in storage,
outbound requests or shared model downloads.
