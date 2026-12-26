# When a 30 minute blood measurement is missing

## Question fixed before scoring the new comparisons

Can *other* early blood measurements predict the two-hour response of a marker whose own 30 min measurement is unavailable? What is lost if a simulator supplies a typical value for the unseen input?

This is an exploratory follow-up on previously studied cohorts. We already know the [full, same-marker and two-input results](BLOOD_RESPONSE.md) and the [transfer comparisons](BLOOD_TRANSFER.md). The current prompt fills omitted marker ratios at their medians. No claim of prospective registration or unseen-cohort confirmation. The shared response plus context-specific residual is motivated by the [CellGemma report](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf). This experiment fits ordinary regressions to circulating blood measurements. It uses no CellGemma weights, tissue images or molecular inputs.

## Records and scope

- Freeze the same complete panels, checksums, distinct people and inclusion rules as the earlier analyses. Primary cohort is the 93 people in the [SUGAR release](https://doi.org/10.6084/m9.figshare.24978102.v1) with positive values for all four markers at fasting, 30 and 120 min.
- Define each person's x = ln(C30/C0), y = ln(C120/C0), marker by marker, for glucose, insulin, C-peptide and glucagon, in this order. Keep all four outcomes fixed for every comparison. At forecast time the only features are the specified subset of x. The ratio of an unobserved analyte is predicted relative to fasting. Its measured baseline value is never a separate feature.
- Artificially hide observations at prediction time. This evaluation cannot identify natural missingness, selection into the study, assay effects, an optimal test order, or the consequences of changing a concentration. A reduced set of predictors need not reduce the costs of obtaining blood.
- Use the 75 g oral challenge only. Mixed meals, activity, urine, tissue morphology and personal treatment are outside this evaluation. No identifiers, individual scores or rows will be published.

## Forecasts

Evaluate every subset of the 30 min markers on the **same people**, including the empty set. Use integer masks with bits 1, 2, 4, 8 in the order above. In each leave-one-person-out fold, compute means and population standard deviations from the training people only. For each subset refit the centered ridge regression with penalty 0.10 per training observation from the [earlier plan](BLOOD_RESPONSE_PLAN.md), retaining all four outcomes. Use zero standardized values for constant columns. The empty set is the training log mean. No hyperparameter tuning, data-driven choice of subset or clipping. Compare with

1. The training median of y, a constant selected for absolute loss.
2. The training mean of y.
3. The previous full four-input fit with omitted x replaced by that training fold's median **log** input. This approximates the browser's historical median-fill policy. The browser may round or clip user-entered values before forecasting.
4. The full model, with all 30 min values observed, as a reference for lost information.

## Primary contrast

For each target j remove just the j-th 30 min value. Predict that outcome using the other three. Each person thus contributes four different three-input forecasts. Average the four absolute log errors within each person. Report the mean paired difference of this loss **minus the training-median rule**. Negative favours the cross-marker prediction. Report the fraction of people with lower, tied and higher error, counting differences within 1e-12 as ties. Keep all people equally weighted. Report per-marker results and comparisons with rules 2–4 as secondary descriptions.

For the primary contrast, use 5,000 participant-level multinomial bootstrap resamples, NumPy default_rng seed 261227. Refit the training moments, median and regression in each resample. When scoring a person, remove **all** copies of that person from training. Weight the person's four-marker loss by their multiplicity in that resample. If fewer than three distinct people are drawn, redraw. Report the empirical 2.5 and 97.5 percentiles with linear interpolation as a sensitivity interval. A resampled cohort has fewer distinct training people and this is not a personal prediction interval. Check the weighted implementation against literal duplicated training rows and the unweighted case against direct fold-by-fold fits.

## Secondary checks

For all 16 fixed input sets report mean absolute log errors by outcome and in aggregate. Describe losses for the exact reduced fit and the median-fill approximation on identical held-out people. Keep only aggregate residual percentiles (10 and 90) for the screen. The user may compare subsets, but choosing a best one after inspecting these summaries reuses the evaluation data.

Test portability with the first two markers only. Use frozen source fits, with the other input alone for the target whose 30 min value is hidden, and the same controls as above. Test SUGAR → [Norway](https://doi.org/10.18710/KRYLXN) (57 baseline participants), the reverse route, and each source → [Bath](https://doi.org/10.15125/BATH-00352) rest visit (10 men, ordinary and heated sampling sites separately). Keep both sites paired conceptually. No local recalibration, merging of participants or pooling of routes. These tests cannot validate the three-input models for the four-marker panel.

Check that the full and empty masks reproduce the earlier reference scores, that excluded inputs never affect results and that Python and the browser agree. Any change to these choices after scoring will be identified in the results.
