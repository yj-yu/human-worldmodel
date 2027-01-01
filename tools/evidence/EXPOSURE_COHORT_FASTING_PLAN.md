# When a synthetic profile has no fasting glucose value

We will test how much knowing HbA1c and other measured characteristics
narrows the distribution of fasting plasma glucose (FPG) at the same
survey examination. The target is a withheld measurement, in mg/dL.
This is a secondary analysis of baseline measurements. It cannot validate
the response to a drug or replace a laboratory test.

## Timing and sources

This extension follows the [survey transfer check](EXPOSURE_COHORT_LOCK.md).
We saw the lower correlation of baseline HbA1c with FPG in the joint
generator (0.478 compared with 0.628 in the later survey) and the
[clinical failures](EXPOSURE_COHORT_GLUCOSE.md). The 2021–23 outcomes
have therefore informed the question. We have not tested individual
masked fasting predictions here. Other project work has used the
2007–10 files for spirometry, glucose challenge and demographic
summaries. We inspected the new codebooks and pinned the source hashes
before scoring this earlier diabetes subset. No claim of blind evaluation.

Train on 2011–12, 2013–14, 2015–16 and 2017–March 2020 only. Use
August 2021–August 2023 for the later check and pool 2007–08 and
2009–10 as a second, **backward** transfer check. Publish all fitted
coefficients and the evaluation code before calculating masked
prediction scores. Freeze model choices across time periods.

* Follow the [original survey screens](EXPOSURE_COHORT_PLAN.md).
  Require self-reported clinician diagnosis at age 20 or later,
  age 20–79, no known pregnancy, height 130–208 cm, BMI 18–48,
  eGFR 30–135, HbA1c 6.5–10.5%, and observed duration. This proxy
  does not guarantee diabetes type. Require positive fasting weight
  and a finite positive measurement. **Keep FPG outside 75–260 in
  training and both primary evaluations** to avoid discarding difficult
  cases by the test target. Report the fraction outside the response
  engine's support, and a separate in-support sensitivity.
* Keep the [assay bridges and weights](EXPOSURE_COHORT_FIT.md).
  In the earlier transfer check, apply the same forward equations
  used for 2011–14. This extrapolates instrument relationships.
  [BIOPRO_E](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2007/DataFiles/BIOPRO_E.htm)
  already includes the 2007 standardization. Use the re-released
  [HbA1c](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2009/DataFiles/GHB_F.htm)
  as reported. Evaluate sensitivity to using the original earlier
  FPG and creatinine without the additional bridges. Give each
  two-year release half weight in this earlier sample.
* Do not use race, origin, identifiers, survey design keys or weights
  as predictors. The earlier demographic categories are incompatible
  with RIDRETH3. Never assign an unreported category. Use design
  variables only for estimation and error assessment.
* Pinned [data hashes](cohort_sources.json) and [download code](cohort_sources.py)
  cover DEMO, DIQ, BMX, GHB, BIOPRO and GLU. Files stay outside the
  checkout. Store aggregate coefficients, scores and counts only.

## Fixed models

Predict the 10th, 50th and 90th percentiles. Compare (1) constant
weighted empirical quantiles from training, (2) age and recorded sex,
(3) HbA1c alone, (4) HbA1c with age, recorded sex, height, BMI, eGFR
and duration and (5) a conditional approximation from the frozen
pooled generator. For (2) through (4), train three separate quantile
regressions with an intercept. Use the mean weighted pinball loss
smoothed by a logistic transition of 0.5 mg/dL. Add the squared
Euclidean norm of standardized slopes divided by twice the Kish
effective size, excluding the intercept. Use the fixed centering
and scales in the fitted artifact. Sort the three outputs and
report any crossing before sorting. Use no clinical response data.

For (5), invert the existing non-demographic measurement maps by
linear interpolation of the 25 interior knots. Merge tied knot
values at their mean score and clip to the outer interior scores.
Condition the latent multivariate normal on known scores at this
age and recorded sex, omitting duration at age 20. Map predicted
fasting scores through the stored quantile curve. This comparator
was fitted only to FPG between 75 and 260. Duration rounding and
ties make the inverse approximate.

## Scores and decision

Use the same records for every method in each evaluation. Primary
scores are weighted mean absolute error of the median (MAE) and
mean quantile loss over the three percentiles (MQL), both in mg/dL.
For error u = observation − estimate, the loss at probability p is
max(pu, (p−1)u). Report signed median error (prediction minus
observation), RMSE, central interval width, empirical coverage,
each tail miss rate and 80% interval score. Report paired differences
with survey design standard errors and descriptive 95% ranges
conditional on the fitted models. Use masked strata and sampling
units for a linearization of the weighted mean with zero scores from
out-of-domain sampling units. Use survey design degrees of freedom.
Do not assume that subgroup errors are independent.

The primary question is whether including **more measurements beyond
HbA1c** improves both scores in both time periods. Evaluate both
HbA1c specifications against a constant and against age and sex.
Report the frozen copula comparison separately. Report unweighted
results, age (20–44, 45–64, 65–79), recorded sex and HbA1c strata
(split at 8.5%). Use the later survey's self-reported groups for
error auditing only. Suppress all subgroup scores with fewer than 30
observations. Record effective sizes and sensitivity to large weights.

Offer the HbA1c-only scenarios if their two primary scores beat
the constant in both periods. Prefer the fuller regression only
if it also strictly improves both metrics over HbA1c alone in both
periods. This engineering rule concerns the displayed scenario.
It cannot demonstrate clinical value. Do not promote a failed
comparison, cap predictions into the drug model, change locked trial
predictions, infer race-specific responses or treat the FPG range
as an interval for a person's treatment benefit. If the assay is
known it remains the default input. No imputed scenario is applied
to the simulated day or a patient's records.
