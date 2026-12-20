# Train on a standardized meal study, test on previously unscored meal logs

[한국어 연구 계획](../../docs/17-action-world-model.md) · [Existing meal calculations](README.md#separate-meal-comparison-protocol)

## Question and status

If two coefficients in the circulating model are estimated from early
and late glucose, will that improve forecasts under different meals,
people, recording protocols and sensor conditions? Compare learning
inside the solver to a statistical correction applied only to its output.

This file specifies a **first external test** before reading any external
glucose values or computing errors. It is a versioned project protocol.
It has no registry entry. Work already done before freezing it includes
the Hall comparison in this repository, the CGMacros exploratory analysis,
the Bath tracer comparison and inspection of the Duke study description,
license, checksums, schema, header and field counts, time formats and
counts of EGV rows. One food file has no standard header. No Duke
outcomes, correlations or performance tables were reviewed to select
inputs, windows, models or thresholds. The public study page lists
[Yıldız, Akdağlı and Yanık's related software](https://doi.org/10.5281/zenodo.24588241).
Review the overlap after this evaluation. This project does not claim
priority for postprandial forecasting or mechanistic parameter learning.

## Source separation

* **Train** on the [Stanford breakfasts](https://doi.org/10.1371/journal.pbio.2005143)
  of Hall et al. (2018), CC BY 4.0. Keep `transfer.windows` unchanged.
  It uses [S6 Data](https://doi.org/10.1371/journal.pbio.2005143.s015)
  with the full 180-minute span, a median at −15, −10 and −5 min and
  complete readings every 15 min through +120. Use the three fixed
  [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009)
  compositions, neither meal names nor participant identifiers as predictors.
  The already examined 120 breakfasts in 29 people are development data.
  Estimate internal error by leaving out each person with all their repeats.
  Fit once more on all 29 people for external testing.
* **Test** on [Cho, Kim, Bent and Dunn (2026), BIG IDEAs Lab Glycemic
  Variability and Wearable Device Data, version 1.1.3](https://doi.org/10.13026/aw6y-fc44).
  This is the [PhysioNet release](https://physionet.org/content/big-ideas-glycemic-wearable/1.1.3/)
  with corrected food dates and 16 participants. See the
  [wearable study](https://doi.org/10.1038/s41746-021-00465-w) for background.
  The database is made available under the
  [Open Data Commons Attribution License v1.0](https://opendatacommons.org/licenses/by/1-0/).
  Use only the time-shifted food log and Dexcom files. The SHA-256 of the
  published `SHA256SUMS.txt` is
  `d2cd60ae6dd68e2848b06e9e50dc1f17699881121de5a7d6bd35f69210cfc3eb`.
  Check each incoming CSV against that list. The training code must not
  read this directory. The external evaluator reads frozen weights and
  cannot replace them. No row or individual estimate is published.

## External alignment and exclusions

1. Require a header with `time_begin`, `total_carb`, `protein`, `total_fat`,
   `dietary_fiber`. Exclude a nonconforming participant file without
   inferring the missing columns. Discard rows with no parseable start.
   Sort by beginning time. Starting at the first row, group each row up to
   five minutes inclusive after the first row of that group. The first
   timestamp is the meal time. Repeat at the first ungrouped row.
   Sum reported grams once. No re-multiplication by serving size and
   no correction based on glucose. Ingredient names are unused.
2. Require more than 180 minutes since the previous recorded group onset
   and more than 120 minutes to the next, considering **all** recorded
   groups before filtering them by nutrients. Require the Dexcom series
   to span from −180 to +120 minutes. This retrospective selection
   targets isolated logged intakes. It cannot establish fasting or the
   absence of unlogged meals. Future intake is an exclusion criterion
   only and is never a forecasting input.
3. Require finite nonnegative grams for every item and group totals in
   the established development range. Total carbohydrate 1–160, protein
   at most 120, fat at most 90, fibre at most 50 and strictly below
   carbohydrate. Do not substitute missing values, use the sugar column
   to impute carbohydrate, remove extremes based on response, or
   select particular breakfasts for the primary analysis.
4. Use numeric EGV readings only. Take a median over exact duplicates
   at a timestamp. Reference the change to the median of at least two
   distinct readings in [−15,0) minutes. Require a reading within
   ±2.5 min of each of +15, +30, +60 and +120 min. Take the nearest,
   earlier in a tie. No interpolation, alignment by peak or tuned lag.
   Report exclusions in the order above.
5. All predictions are changes from pre-meal glucose in mg/dL. No
   individual measurement, date or feature enters the primary predictor.
   Use the same 08:00 start, 72 kg, fasting 90 mg/dL, GI 65 and default
   46-bin eating pulse in both datasets. No added actions or optional
   profile settings. Use browser dynamics at `0f98258` as the reference,
   including the historical sink used by the earlier Hall comparison.
   Sample its glucose at nominal times. A CGM reflects interstitial fluid
   and is an imperfect proxy for the solver's circulating glucose.

## Estimators, fixed in advance

Give each training participant equal weight and then each of their
meals equal weight. Average errors equally across the four horizons.

| Name | Model |
|---|---|
| Hold | Zero change at all four times |
| Mean | Person-weighted training mean change at each horizon |
| A | The fixed solver, including the macro-dependent emptying factor |
| B | Ridge regression of measured change minus A, fitted separately at each horizon. Predictors are an intercept, (available carbohydrate − 50)/50, log of A's emptying delay factor, and A/40. Minimize weighted mean squared error plus 0.1 times the sum of squared non-intercept coefficients. Bound corrections to ±20 mg/dL. |
| C | Multiply the mixed-meal emptying rate and remote insulin sensitivity, each by a single shared coefficient chosen on 0.6, 0.7, …, 1.4. Minimize weighted mean squared error across all four horizons. Break ties by distance to (1,1) and then lexicographically. Reintegrate the tract, feedback and distribution. Do not change oral dose or the fraction reaching circulation. |

The 81 candidate settings test numerical fit. They cannot identify
individual physiology. Report near-ties within 1% of the best objective
and whether a coefficient hits a boundary. No neural sequence model
is justified by three training recipes.

### Scoring

* The **primary contrast** is C minus A in participant-averaged mean
  absolute error, in mg/dL. Within each person average absolute errors
  across meals and the four horizons. Resample participants with
  replacement 10,000 times, paired across models, NumPy default RNG
  seed 1729. Report the ordinary 2.5th and 97.5th percentiles.
* Report mean signed error (prediction minus observation), MAE at each
  horizon and the same MAE contrasts against A for other methods.
  Report sample sizes, pre-specified exclusions and sensitivity to
  equal meal weights. Do not infer statistical superiority from
  secondary comparisons. Display the primary result even if performance
  deteriorates. Uncertainty intervals condition on the fitted weights.
* Split external meals by whether available carbohydrate is inside
  the training range inclusive (39 to 50.7 g). Report subgroup
  aggregates only with at least five people contributing. Report the
  number of meals inside **all** training macro ranges. These are
  transport diagnostics. No refitting or retesting after looking at
  the external scores.
* Secondary updating experiment. At minute 30 compare the unmodified
  future from C, holding the latest sensor change constant, and C plus
  the latest sensor residual decaying with time constant 45 min.
  Use the last measurement in (25,30] and evaluate at +60 and +120
  only. Reference the residual to C at the actual observation minute
  by linear interpolation between adjacent one-minute values. This
  modifies the forecast of a sensor only. The inferred organ state
  does not change. No observation later than 30 enters the update.
* An exploratory mechanistic check will compare the estimated timing
  and mass of systemic appearance for the previously examined
  [Bath study](GLUCOSE_FLUX.md). Its pure glucose drink has a different
  delivery limit. If the fitted parameters are inoperative for this
  mode, say so. CGM goodness of fit alone cannot validate a tracer flux
  or urinary glucose.

A later fit, a changed observation model or any correction to this
protocol must get a new version and report the original results.
Do not promote a fitted setting to the default simulation on this test.
