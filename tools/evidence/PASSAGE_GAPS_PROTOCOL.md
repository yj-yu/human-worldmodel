# What does a missing sensor value mean in an evolving meal model?

Exploratory follow-up fixed before computing these additional contrasts. We have already seen the [original cohorts and forecasts](PASSAGE.md), [experiments among starts known to remain below the level](PASSAGE_PREFIX.md), and other analyses of these data. This repository plan is neither an independent registration nor an independent validation.

## Issue and outcome

Use the same complete, isolated first-hour starts as the [original test](PASSAGE_PROTOCOL.md). Retain all 783 Brno and 171 Duke starts, including early visits to the threshold. At minute 15, the model receives a specified subset of the +5, +10 and +15 bins. In particular it **does not know whether a hidden reading reached the threshold**. A later reading can help reconstruct an earlier gap. Predictions concern the first visit to the last premeal median plus 20 mg/dL at any of the twelve 5-minute endpoints through +60. The original event stays counted after a fall. We score its cumulative probability at +20, +25, …, +60. Do not restart the event clock at +15 or select on the hidden outcomes.

Use the same start time, premeal history, known 15-minute intake, mean function and joint error second moment. Fit on the other Brno participants for each Brno test person. For Duke freeze the all-Brno parameters. Use the full-memory model throughout. Change only the handling of the observations.

## Comparisons

| Reveal at minute 15 | Fill rule used by the shortcut |
|---|---|
| +5 and +15 (primary) | Arithmetic mean for the missing +10 |
| +15 only | Linear interpolation from premeal to +15 for +5 and +10 |
| +5 and +10 | Repeat +10 at the missing +15 |

For each mask compare the following methods on the identical records.

1. **Integrate.** Condition jointly on just the revealed values, retaining correlations of hidden bins and future errors. For every sample count a first visit at any elapsed or future endpoint, including at a sampled gap. Do not use a sampled value as data.
2. **Fill.** Condition on all three numbers as though the rule in the table produced exact measurements. Count any visits in this filled sequence.
3. **Recover.** Supply all three true measurements at the same issue time, simulating recovery of delayed packets. This is a reference with additional information.
4. **No update.** Retain the baseline path distribution issued at the start, evaluated at the same nine endpoints.

**Primary contrast** at each site is integrated minus filled mean squared cumulative probability error for the middle gap. Negative favors integration. Average over the nine endpoints, starts within each person, then people. Report number of participants with lower error, leave-one-test-person-out range and 95% participant percentile bootstrap intervals (10,000 draws, NumPy default_rng seeds 38291 Brno and 38292 Duke, paired within each site). Keep held-out forecasts fixed. The intervals omit refit uncertainty and dependence through training folds.

Secondary analyses are descriptive. Report these contrasts for the other masks and compare recovery to integration. Report the probability score and mean probability versus frequency at +15, +30 and +60, the error on the hidden sensor values (in mg/dL) and the error on future values using each conditional mean. Use the same equal-person averaging before taking square roots for RMSE. Compare with a second set of integration points from a scrambled Sobol net with 32,768 paths, normal quantile transform and seed 38293 for the primary contrast. Use the deployed 4,096 paired paths for main estimates. Check conditional moments with a direct covariance calculation. Include a leakage test changing hidden and future values while holding inputs fixed.

The masks are artificial outages imposed on complete records. They do not simulate why data were lost, actual device delays, or whether interpolation had already been applied upstream. A gain here would not establish the merits of a treatment, improve the organ solver, or establish that collecting more readings is beneficial in practice. Preserve the original study's data terms. Keep source records, participant-level results and fitted personal data outside the repository.
