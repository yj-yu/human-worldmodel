# Can one previous Achilles load measurement predict a later stance curve?

## What we know at this point

This is an exploratory, internal specification. We have read [Waugh & Scott (2021)](https://pmc.ncbi.nlm.nih.gov/articles/PMC8320898/), including the published group comparisons and the conclusion on training. We have inspected the S1 spreadsheet layout, missing cell counts, baseline group curves and baseline peak summaries. We have not evaluated individual follow-up force curves, compared prediction errors or trained on the follow-up columns. This is a same-study transfer check with no external registration or independent cohort.

Both legs received training. The exercise conditions differed by leg, with allocation counterbalanced across people. Neither leg is an untreated control. This is a prediction question. It cannot establish the effect of training. The endpoint is the study's **inverse-dynamics estimate**, which includes measurement and modelling errors.

## Frozen inputs

- Use the published S1 workbook, CC BY 4.0, SHA-256 `adaa43840014218332700dd3bc7bdc85c230584e71df20bee4e28f9c9ebb211e`. Process it locally outside the source tree. Keep only summary statistics and group coefficients in the repository.
- Read the AT Force sheet only for prediction. Use all 100 rows in workbook order, with index 0 at initial contact and 99 at toe-off. Preserve signed values even when the inferred moment is negative. Negative estimates do not imply a tendon pushing in compression.
- Require the same ID and both leg assignments, with complete finite samples on both visits. Exclude a whole person if any required force curve is missing. Report exclusions. Take the arithmetic mean of the two leg curves **before** computing a peak. This represents a typical leg, in N. Never sum the legs or score them as independent observations.
- The only individual input allowed to the primary method is the maximum of the baseline bilateral-mean curve in N. The target is the bilateral-mean curve 12 weeks later at the same preferred treadmill speed. We use normalized stance time, with no temporal alignment to a target, no per-visit normalization and no tuning.

## Prediction rules

Leave one person out at a time. A held-out person's legs and both visits must stay out of all population estimates, including peak denominators. Let `b(t)` be the mean of the other people's baseline curves and `m` their mean of individual baseline peaks. For a held-out baseline peak `x`, compare these rules.

1. **Baseline comparator** predicts `b(t)` everywhere.
2. **Primary candidate** predicts `b(t) × [1 + 0.5 (x/m − 1)]`. It splits the difference between a population template and a full amplitude adjustment, with no fitted slope.
3. Full amplitude adjustment uses `b(t) × x/m`.
4. Reuse the same person's entire baseline curve. This has access to more measurements than the primary candidate.
5. Follow-up mean uses the other people's second visits alone.
6. A learned adjustment uses the other people's two visits. At each sample separately, regress follow-up force on baseline peak with an intercept. Use the training mean and population standard deviation of the predictor, a ridge penalty of 3 on the standardized slope, a sum-of-squares loss and no intercept penalty. Use zero slope if the predictor has zero variance. No other features.

## Scoring and display decision

Compute mean absolute error in N over all 100 samples for each person, then average people equally. Report peak magnitude MAE (maximum of the predicted curve versus maximum of the target) and the absolute error of the time of that peak in percentage points of stance, using the first sample in a tie. Show all six methods and the number of people with strictly lower curve error than the baseline. Secondary methods are descriptive and cannot replace the specified candidate.

For the primary contrast use candidate minus baseline, negative favouring the candidate. Report the mean and percentile limits (2.5% and 97.5%) of 10,000 paired whole-person resamples of this difference. Use NumPy `default_rng(251221)` with one draw of shape `(10000, n)` of integers in `[0, n)`, IDs sorted numerically. Keep the original fold predictions fixed. This interval cannot capture shared training folds, recruitment bias, retesting a model or uncertainty from retraining.

Only expose an **optional** amplitude adjustment for this measurement protocol if all three conditions hold.

- A reduction of at least 10% in mean curve MAE versus baseline.
- The upper percentile limit of the mean paired difference is below zero.
- Peak magnitude MAE does not increase.

Otherwise retain the group reference and publish the negative or mixed result. In either case, keep the group trace as the default. Any optional input must be labelled in N, confined to the observed baseline peak range, used only for the force curve and kept out of the day model, gait kinematics, EMG and tendon-length observations. The study does not establish responses to other speeds, disease, rehabilitation, injury risk or a wearable signal.
