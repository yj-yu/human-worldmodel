# Does conditioning the range help when recovery is irregular?

An exploratory follow-up on [the same three NHANES cycles](COOLDOWN.md), after seeing the point errors and poor inclusion in the small rising-pulse group (15/25 for the updated ridge forecast). We know those results, including the observed coverage of each 90% interval. This plan is written before computing the new ranges. There is no new holdout. Reuse, temporal shifts and selection limit every comparison.

## Fixed choices for the reanalysis

Keep all [locked point predictions](COOLDOWN_LOCK.md), timestamps and inclusion criteria. Change only the widths of the nominal 90% ranges for the +110 s pulse after receiving the +50 s reading. Inputs are seated pulse R, late exercise E, first recovery F. The outcome Y is unavailable at issue. For each of `update`, `netUpdate` and `context` compare three rules.

1. The original marginal split range. Its radius is order statistic `ceil((m + 1) × 0.90)` of absolute errors among the m = 1,193 calibration participants in 2001–02.
2. The same order statistic, separately for E − F below zero, from zero to less than 15, and 15 bpm or more. Use the marginal range for any calibration group below 20 and flag that fallback.
3. A shared scale based on estimated absolute errors of the simple pulse update. Use five held-out partitions of 1999–2000 for generating training targets. Randomly permute the 1,031 record positions in original cohort order with NumPy default_rng(631) and split with array_split. In each round re-estimate only the regression of Y on R, E, F in the remaining four partitions using the original penalty. For held rows compute the log of 1 plus absolute error in bpm. Regress those out-of-fold targets on R, E, F, |E − F − 12|, max(F − E, 0), |E − R − 70|. Center and scale each input on all training rows. Fit by squared errors plus n × 0.1 times the sum of squared standardized slopes, free intercept. Use exp(prediction), limited to [2, 20], as a relative scale. For each locked point predictor divide calibration absolute errors by this same scale, take the 90% order statistic as above, and multiply by the local scale at issue. No target-derived covariates at issue. No validation-year selection or additional rescaling.

Score empirical inclusion, mean full width and the mean interval score (width + 20 times distance beyond either end) in 2003–04, lower score preferred. Contrast scaled and grouped with fixed by paired percentile intervals on mean score differences as in the primary study. Show the three first-drop groups and final heart rate categories separately. Check if a narrower or better-scoring range makes any group's undercoverage worse. The main descriptive comparison is scaled versus fixed for `update`. We will only call it a clear gain in this sample if the upper interval-score difference is below zero and overall inclusion stays at or above 89%. Include negative outcomes. None of these procedures guarantees a conditional probability.

## Two vital signs at the same moment

A pair of marginal 90% ranges need not contain **both** a new pulse and a new systolic reading 90% of the time. Use the main `update` (trained on all pulse cases) together with `pressureBoth` in the complete cuff subset. Compare empirical simultaneous inclusion and rectangle area (bpm × mmHg) for the following fixed rules.

- The original two marginal 90% ranges using their original calibration samples.
- Marginal 95% ranges using the original respective samples and `ceil(0.95 × (m + 1))`, to target at least 90% by the union bound under the respective coverage assumptions. The pulse marginal evaluated in the nested subset may fail those assumptions.
- The 90% order statistic on paired 2001–02 records of max(|pulse error| / 7, |systolic error| / 12). Multiply it by 7 and 12 for the two radii. These scales are rounded from known performance and not separately optimized.
- The same construction with 7 replaced by the learned local scale in the pulse term and pulse radius.

All paired result rows must use the same 2003–04 subset of 1,120. Report which coordinate falls outside, including the count missing both. Neither simultaneous inclusion nor the area describes any intervening animation, repeated checks over time or clinical safety. Keep individual data outside the repository. Save only model parameters and aggregate checks. There is no additional point-prediction model selection.
