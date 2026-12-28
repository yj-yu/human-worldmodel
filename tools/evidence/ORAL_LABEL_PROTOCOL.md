# Can the same glucose curve conceal very different meal fractions?

## Scope recorded before scoring the oral label

This is an exploratory model check. The [earlier replay](GLUCOSE_FLUX.md) already used this release's glucose and tracer-derived appearance. We know the study design, group profile and those outcomes. We checked the sheet layout, numeric completeness and zero reading at time zero in the enrichment block. We have not scored or inspected the post-dose enrichment values for this check. No claim of independent cohort validation.

Use the 2019 [Bath release 608](https://doi.org/10.15125/bath-00608) from [Edinburgh et al.](https://doi.org/10.1152/ajpendo.00163.2018) under CC BY 4.0. Reuse the input digests and three paired visit IDs in [glucose_flux.py](glucose_flux.py). Score the archived oral [U13C] glucose plasma enrichment (mole percent excess, Sheet1 HH:HT) in percentage points as reported. The 13 columns are at 0, 10, …, 120 minutes of the oral test. Use all 12 men and all three histories. Retain all 432 values after time zero without trimming or clipping observations. Do not load IV tracer enrichment, net appearance, disposal, later glucose or insulin into the fit. Publish only aggregate results.

**This experiment evaluates the circulating label only.** It contains no timed urine label measurements. It cannot validate a fraction assigned to a food in urine or a prediction for a person eating a snack. It does not establish that the numerical turnover parameter estimates glucose production in a liver.

## Frozen model

Run the current coupled two-kidney simulator with its public defaults. Use the fixed group profile from the prior Bath work for every split, rounded to age 23, mass 76.3 kg, height 180 cm, fitness 53 mL/kg/min, power 159 W and fasting glucose 91 mg/dL. Keep the default starting clock. In BR and BE, schedule 65 g carbohydrate, 19 g protein and 11 g fat with index 0.69 over ten minutes at minute 0. In FE and BE, use the ergometer from minute 120 for 60 minutes. In all three, add one 75 g glucose drink at minute 180 over five minutes with delivery limit 2.5 kcal/min. Only that last drink carries the passive mark.

With glucose mass B in the simulator's effective space, reconstruct each minute's nonnegative supply I and disappearance O. Split the signed non-meal terms at zero after integration. Recover the balanced resting renal source and count the full excretion exactly once. Add the same free parameter r × body mass to I and O in mg/min. Then B₁ − B₀ = I − O at every r. Each dose supplies 80% of the model's intestinal uptake. For tagged input L, approximate fluxes as constant within the minute, keep B linear and solve the well-mixed label fraction f exactly. A minute maps f to

`f' = h f + (1−h) L/I`, with `h = exp(−I log(B₁/B₀)/(B₁−B₀))`.

Use continuous limits at equal mass and zero intake. Initial circulating label is zero. Keep the physical day, observed labels and predictions separate. Treat dilution by hidden exchange as a scenario, with no proposal to change total circulating glucose, the renal loss or insulin.

Use a nominal oral enrichment of `100 × (2 / 186.11) / (73 / 180.156 + 2 / 186.11)` percentage points (2 g labelled and 73 g ordinary glucose, nominal molar masses in g/mol). Multiply by f. This is a comparison scale, not a correction for natural abundance, derivatization or the assay. The guide gives 99% enrichment without the full isotopologue distribution. Repeat with multipliers 0.94 and 0.99 and with the simpler mass fraction `100 × 2/75`. No choice by best fit.

## Participant holdout

Leave one participant out at a time with all three visits. Fit only on the other 11. Weights are equal per subject, visit and post-dose sampling time. Use mean absolute error (MAE) in percentage points and signed bias (prediction minus observation). Never feed a scored result back into a prediction.

1. With **no personal enrichment**, compare r = 0 and r = 2 mg/kg/min, and choose one r on the training data from 0 through 5 in steps of 0.05 by pooled MAE. Break ties toward smaller r. Also fit one per history as a diagnostic. Compare to zero, the training cohort's mean curve across visits and its mean curve for that history. Predict at all twelve post-dose times. Use no post-dose outcome of the held-out person.
2. With **one earlier enrichment** from minute 30 of that test only, predict at 40 through 120 minutes. Retain the training mean for the same history as the background. Take the signed difference between the held-out reading and that background at minute 30. Multiply the difference by the product of h from minute 31 to each target from the pooled fitted model. Add to the background. Compare to the unchanged background, the constant offset, carrying the reading, and a training-only regression of deviations from each history/time mean on the minute-30 deviation, with one slope per target pooled across histories (zero at zero predictor variance). Bound predicted enrichments between zero and nominal oral enrichment for corrected curves. The sole personal observation is specific to each visit, never another visit. This is a conditional forecast requiring an enriched sample.
3. For each primary comparison, average paired absolute-error differences within each person over the relevant times. Give the equal-participant mean overall and separately for BR, FE and BE, count participants with lower error, and show percentile limits from 10,000 whole-person resamples (NumPy default_rng(23), same index matrix for all methods). Keep cross-fitted predictions fixed. These describe uncertainty across this small set of people. Shared training folds make them unsuitable for a significance claim.

## Decision

To treat a pooled fitted turnover as a promising advance for this task, it must lower MAE versus both fixed r choices and the history-specific mean in all three histories, with negative upper 97.5th percentiles overall. To call the minute-30 transport of the residual promising it must likewise beat the same-history mean, constant offset and carry in each history, have negative upper percentiles overall, and be no worse overall than the deviation regression. Report reversals under the preset scale choices. Do not change any default based on this release alone. Test time-alignment, label closure and the use of held-out values with synthetic mutations separately. Any follow-up idea is exploratory.
