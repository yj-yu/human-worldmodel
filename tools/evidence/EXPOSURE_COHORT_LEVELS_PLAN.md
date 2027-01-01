# Do two earlier plasma measurements improve a later forecast in the same visit?

[Virtual adults](EXPOSURE_COHORT.md) · [Prior check on group means](EXPOSURE_FORWARD.md) ·
[Latest-sample baseline](EXPOSURE_RECOVERY.md) · [Glucose ordering problem](EXPOSURE_COHORT_PATHS.md)

**Retrospective method check, locked before scoring visits.** This is
a prediction problem for concentrations of one existing compound. No
treatment effects, future clinical outcomes, dosing guidance, safety
decisions or recommendations about sampling times can follow from it.

## Known information

[ElDash et al.](https://doi.org/10.12688/f1000research.51114.1), 2021,
published an open-label nonrandomized crossover in 16 healthy Egyptian
adults, with a single 10 mg empagliflozin tablet followed by dinner,
then a seven-day washout and the same amount followed by breakfast.
The published means of age, weight and BMI are 30.5 y, 74.5 kg and
24.9 kg/m². No per-person demographics or kidney measurements enter
this check. Do not infer sex or ancestry from the study location.
The publication, aggregate PK and urine results and an approximate
4–24 h digitization were already known. We have never used the two
workbooks to fit the model. Before locking, we inspected their
structure, schedule, counts, positivity, consistency with their
mean and SD rows, and agreement with Table 3 of the article. This
exercise cannot be called a blinded external test.

Only the two plasma concentration sheets from ElDash R, Shaheen S
and Sabri N, [Dryad](https://doi.org/10.5061/dryad.brv15dv8j),
[CC0](https://creativecommons.org/publicdomain/zero/1.0/), are
inputs. Files were obtained from the [public archive](https://zenodo.org/records/4677573).
Check SHA-256 against the following.

| Period | Workbook | SHA-256 |
|---|---|---|
| Evening | `Plasma_Concentration_at_Evening_dose-2.xlsx` | `a33353ccc38815fbd75deefc07018cf0c55306498859b0cd2ddec53a403ce322` |
| Morning | `Plasma_concentration_10_mg_at_Morning_dose.xlsx` | `351752f1a5b2fc712cf1bde6f5acf26d96f8908f6a2465e01201fe2c095e778f` |

Require one sheet with 16 complete rows, one per volunteer, and
17 nominal times from 0 to 48 h. Skip the blank separator and omit
the volunteer code column from all numerical work. Verify all times,
a zero pre-event value and strictly positive later measurements in
ng/mL. Within each period reproduce the workbook means and sample SDs
to 0.001. Reproduce the article's peak means and SDs and 0–48 h
linear trapezoid area means and SDs within one unit of the published
value, and the exact median time of peak. Stop on mismatch.
The complete grid is used only for those source checks. No joining
visits or demographic tables. Use files outside the checkout. Never
write identifiers, row values, individual errors, forecasts, latent
parameters or reweighted paths to disk, logs, the browser or the
repository. Publish aggregate statistics only.

## Frozen predictor

1. Use the existing [Baron et al. (2016)](https://doi.org/10.1007/s13300-016-0174-y)
   approximation in [trials.response](../../src/human_worldmodel/trials/response.py).
   That model was developed in people with type 2 diabetes. Testing it
   here is a population transfer. Use the first-event two-compartment
   solution, half-hour lag, no carryover. Keep the published apparent
   clearance, central and peripheral volumes, absorption and exchange
   equations and correlated random effects already implemented.
   No visit-specific meal, availability, lag, enzyme, circadian or
   empirical calibration. The model predicts zero at 0.333 h despite
   measurable concentrations. Do not interpret a late success as a
   solution to absorption.
2. Generate 32,768 equally weighted trajectories with the existing
   counter-based draws, offset 2²¹, seed 1245. Use the same bank
   across visits. Mix the four combinations of age 30 and 31 with
   the two sex coefficients equally. This represents ignorance and
   approximates the group mean age. Keep BMI 24.9, eGFR 100 and no
   smoking effect for all draws. In the PK calculation, other
   covariates have no effect. No US population survey distribution
   is used to assign characteristics to the observed volunteers.
3. At 2 and 6 h only, reweight each path by independent observation
   likelihoods. Use log readings minus log predicted plasma, with
   zero mean independent Gaussian discrepancies and variance 0.0281
   per draw. This is a lognormal approximation motivated by the
   proportional-error variance in Table S1 for studies 1, 2 and 5.
   Treating it as log variance and transferring the value are
   assumptions. Compute stabilized normalized weights. The point
   forecast at each horizon is the exponential of the weighted mean
   log plasma. The central 80% range is for another **reading**, with
   the same log noise integrated over the reweighted mixture. Invert
   its CDF. This is a model range with no coverage guarantee.
4. Evaluate **8, 10, 12 and 24 h** individually and pooled. All
   forecasts see only their own allowed early columns. Hold the 48 h
   column outside the model's 24 h window. No predictions or free
   parameters are estimated from later concentrations or group peaks.

## Comparison and decision

Measure root mean squared natural-log error (RMSLE here uses the log
of the strictly positive concentration, **no added one**), multiplicative
error factor exp(mean absolute log error), MAE in ng/mL, signed bias
and geometric prediction/observation ratio. Give equal weight to each
of four times, each of 16 visits in a period and each period. Average
squared log errors before taking the root. Keep periods visible.
There are 128 targets in one study with **16 people**. Never use 128
independent observations or claim independent replication by period.

Compare two observations with each of these fixed simpler controls.

* Unconditioned log-mean curve from the same bank.
* Rescale that curve by observed divided by predicted at 6 h.
* Rescale by the geometric mean of those ratios at 2 and 6 h.
* Likelihood update with **6 h only**.

For the primary descriptive gate require strictly lower pooled RMSLE
than **all four**, plus lower RMSLE than the unchanged prior in each
period. Also report the update at 2 h only, carrying 6 h forward and a
reference **shape** from [Jiang et al. (2024)](https://doi.org/10.3390/ph17040522)
Table 2, plain and scaled at 6 h. For this last sensitivity take their
typical Ka 0.26/h, clearance 8.21 L/h, V1 0.6 L, V2 44.6 L and Q 4.92 L/h
without an additional weight multiplier. Convolve with a gamma transit
time of rate 9.19/h and shape 9.19 × 0.63. Do not impose an extra lag.
This tests a published healthy-adult shape, omitting random effects and
covariate adjustment. These sensitivities cannot rescue a failed gate.

## Diagnostics fixed in advance

* Individual information check. For each period, compare forecasts
  against the correct visit with the expected loss under independent
  reassignment of complete four-time target vectors within that period.
  Also compare with applying the mean log update to the whole period.
  Report paired visit win counts vs the four controls using mean squared
  log error within visit. No significance or optimal timing claims.
* Check the 80% reading range by method (prior, 6 h, both), horizon and
  period. Report coverage, geometric upper/lower width and the interval
  score in log units, width plus ten times the distance outside.
  Report the median and minimum effective trajectory count
  `1 / sum(weight²)` and the number below 200. No dropping failures.
* Separate the squared log error into the squared mean signed log
  error at each time and the remaining visit dispersion. Check timing
  by splitting the 16 visits in each period at the rank midpoint of
  the **early** 2 h / 6 h ratio. Report errors for both halves.
  These small groups are descriptive only.
* Recalculate the point comparisons at eGFR 75 or 120, with each sex
  term alone, with alternative log variance 0.128 from the other
  studies in Table S1, and independently at seed 4937. No best-setting
  selection. The two periods differ in meal, clock time and order.
  Sensitivity of a model need not be evidence of any subgroup effect.
* Publish failures. Any recalibration after these results must be
  labeled exploratory and evaluated on separate data before promotion.
