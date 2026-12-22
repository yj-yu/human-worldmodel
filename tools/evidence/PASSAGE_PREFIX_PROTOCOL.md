# Which parts of the first three measurements help after a meal?

**Exploratory follow-up specified after the [first visit study](PASSAGE.md) and before computing these additional contrasts.** We have already seen both sites, the performance of full conditioning and the results of revealing +15 while discarding even earlier survival. This follow-up is neither independently registered nor a new external validation. There are no changes to deployed weights, therapeutic rules or physiology.

## Why the earlier comparison is incomplete

At +15 minutes we know the original threshold has **not** been reached. The earlier last-reading comparator used the observed endpoint but threw away that selection information. A possible explanation of the gain from three readings is simply that hidden +5 and +10 readings must have stayed below the threshold. Test that explanation and then ask which numeric measurement matters given the last one.

Use the same two single-start cohorts, inclusion rules, clock, meal, CGM bin medians and threshold of 20 mg/dL above the last premeal bin as in [the fixed protocol](PASSAGE_PROTOCOL.md). We are revisiting the 670 Brno and 166 Duke complete starts below threshold at all first three endpoints. After +15, predict the cumulative probability of the original event through +20, +25, …, +60. People who never reach it still count. Score all nine probabilities by mean squared error against the binary cumulative indicators. Average within start, within participant, then over participants. No information after the issue is used to make the forecast. Complete-case and isolated-meal eligibility still depend on later recording.

## Keep the same world, reveal different information

Keep the original multivariate Gaussian error process and all training decisions fixed at [the parameter commit](https://github.com/yj-yu/human-worldmodel/commit/7db69279b44a345bbcbfae722691bdfa0d7a4e6c). Use participant-held-out Brno models and the all-Brno model at Duke. In each variant condition on the numerical readings shown, and on remaining below the level in **every other elapsed bin** unless explicitly dropping that information.

| Label | Values exposed | Other information |
|---|---|---|
| survival | none | No visit through +15 |
| endpoint | +15 | No earlier visit |
| early pair | +5 and +15 | No visit at +10 |
| recent pair | +10 and +15 | No visit at +5 |
| full | +5, +10 and +15 | All observed |
| naive | +15 | Discards the first two bins entirely, to reproduce the old comparator |

**Primary follow-up contrast** is full minus endpoint on each site. Negative is better for full. Report endpoint minus naive to quantify the contribution of knowing survival. Report recent pair minus endpoint and full minus recent pair, and the corresponding two contrasts for early pair. Also compare endpoint to survival and full to survival. Do not select a subset or threshold after seeing scores. Report the derivative of the all-Brno conditional mean at +20, +30, +45 and +60 with respect to each of the three observed values, keeping origin and other values fixed. This linear sensitivity is descriptive, with no causal interpretation.

Condition the joint normal analytically on the exact values. For the remaining earlier times use chronological sequential importance sampling. Transform each uniform coordinate to a normal truncated above at the conditional standardized threshold. Multiply the trajectory weight by the conditional probability below that limit. Continue with unrestricted future innovations and normalize by total weight. Use 16,384 scrambled Sobol vectors of twelve dimensions (seed 38121) with fixed time coordinates for each variant. Check with a second design of 32,768 vectors (seed 38122). Report the maximum absolute differences in cumulative probabilities and aggregate scores and the smallest effective sample fraction over truncated estimates. Verify the procedure against analytic and independent special cases. Restrict input to the visible coordinates and survival, even for scoring retrospective records.

## A second model family

Fit discrete time hazards directly on training participants who have not crossed through +15. At each of nine endpoints use a separate logistic regression among the remaining at-risk training starts. Weight people equally at that risk set, then starts equally within person. Use a free intercept and half of 0.01 times the sum of squared non-intercept coefficients added to mean negative log likelihood. Use no validation tuning. The cumulative event probability is one minus the product of conditional survival probabilities.

Include the original six history and clock terms (intercept included), recorded carbohydrate, fat and protein divided by 50, 20 and 25 g respectively, and the onset offset in the initial bin divided by 5. Compare four nested versions, always among survivors.

1. The ten origin terms alone.
2. Also the +15 change from baseline divided by 20.
3. Also the difference from +10 to +15 divided by 10.
4. Also the difference from +5 to +10 divided by 10.

Add participant-weighted empirical cumulative frequencies among training survivors as a reference. Use the same training people and no Duke labels for training. Freeze the all-Brno hazard parameters and reference before scoring new contrasts. This second family tests whether patterns depend on the imposed Gaussian dynamics. It does not replace the primary contrast or supply probabilities for a changed schedule.

## Reporting

Use 5,000 paired participant bootstrap resamples of fixed predictions, NumPy default_rng seeds 38123 for Brno and 38124 for Duke. Report 2.5 and 97.5 percentiles and counts of people with a lower score. For the primary contrast show the range of mean differences after omitting any one evaluation person. Give scores, cumulative event fractions at +30, +45 and +60, and aggregate differences for the nested hazard models, including all versus endpoint and all versus the Gaussian full model. Intervals omit training uncertainty, dependence between training folds and the many comparisons. All secondary contrasts are descriptive. No claim of equivalence from overlapping intervals. Code, population coefficients, assumptions, aggregate results and numerical checks are public. Never export participant coefficients, meal histories, sensor trajectories or identifier lists.

A favorable result would concern information for future sensor observations under recorded behavior. Neither the onset of a physiological response, the benefit of changing food intake, nor the amount of glucose passing through a kidney is observed here.
