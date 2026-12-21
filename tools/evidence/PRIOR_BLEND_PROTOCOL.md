# Can a predictor learn when to use cross-visit information?

## This is a post hoc methods experiment

The same 95 paired records were used in the [initial comparison](PRIOR.md) and [matched-time follow-up](PRIOR_UPDATE_PROTOCOL.md). Before this plan we saw both results and their diagnostics. In particular, we know the size of the IV benefit at oral fasting and after a 30-minute draw, and know that dropping IV response completely after 30 minutes did not improve on always keeping it. This motivates weighting, with no new participants or independent validation. No weighting estimates, nested scores or donor substitutions on this dataset have been evaluated before this plan. The study is internal and unregistered. Even nested cross-validation cannot unlearn the prior results used to design it.

## Forecast and target

Keep the same complete pairs and 0.2 population covariance model. Use only oral baseline or baseline plus both 30-minute readings. Use both visits' fasting pairs in each view. The two forecasts **b** (no IV response) and **a** (both IV response periods) target the same three later plasma glucose values at 60, 90 and 120 minutes. Targets are absolute levels in assumed mg/dL. Consider the interpolation

```text
f(w) = b + w (a − b)   for 0 ≤ w ≤ 1.
```

Fit w to minimize total absolute error on held-out forecasts in training. Equivalently, use the lower weighted median of (y − b)/(a − b), with weights |a − b| times the training participant's multiplicity, then project onto [0, 1]. Ignore coordinates with zero weight. If all weights vanish, use zero. Weights are study-level averages over forecasts. They are not probabilities of being right or individual physiological parameters.

## Nested comparison

1. Leave out both visits of participant i for evaluation. Use neither their inputs nor their outcomes when learning the interpolation or fitting the moments.
2. For each remaining participant j, leave i and j out together. Fit the two models on the other 93 participants. Forecast j at both issue times. Use all 94 sets of these *inner* errors to fit two weights (one per issue time) or a single common weight pooling both times. All three target times receive equal weight.
3. Refit the two models on all remaining 94 participants, then forecast i. Compare the two learned rules by mean absolute error averaged equally across three draws and two issue times within i. Compare these per-person errors across the 95 participants. **Main contrast** is separate weights minus a common learned weight. Report the magnitude, direction counts and 2.5th to 97.5th percentiles from 2,000 fully refitted participant bootstrap draws using NumPy default_rng seed 122125. Sample 95 indices with replacement per draw. Exclude every copy of i or j in the relevant fitting step, and weight the inner optimization and outer score by their respective multiplicities. This describes estimator instability in this cohort.
4. Show the two single-origin errors, average movement and the weight distribution across outer folds. Include w = 0, 1, 0.5, and (1, 0) as fixed comparators. Include a separate least-squares optimum fit the same way in the inner loop and evaluated in absolute error. Do not change the primary fit based on these alternatives. For a demonstration fit, estimate the common and separate weights on the 95 leave-one-person-out predictions. Clearly distinguish these all-data estimates from validation.

## Who owns the prior response?

As a separate diagnostic, exclude two people i and j and score i with i's response or a donor j's four IV response changes substituted. Preserve both fasting pairs and the current visit for i. Use the two unweighted models and the same three targets and two issue times. Work through all 95 × 94 ordered pairs. Average first over donors per recipient, then over recipients. Also select the five nearest donors to each recipient using squared differences across the four fasting features, scaled by the corresponding variances computed without that pair. Use row order only as a deterministic tie break. Report mean errors and movement, the number of recipients with smaller donor-averaged error under their own measurements, and compare the fasting-only forecast on these identical pairs. These are dependent contrasts without a pair-based significance calculation. Swapping responses can create implausible combinations. Worse forecasts under a swap cannot show that ordering or retaining another measurement benefits patients.

## Reproducibility

Check nested fits against separately trained regressions with literal row exclusion. Check that modifications to the held-out participant's target and future observations cannot affect their weights or their predictions. Verify the convex optimizer against a search over observed breakpoints. Do not release per-participant observations, fitted predictions or weights. Only publish aggregate diagnostics and reference weights derived from all leave-one-out forecasts. Hold interpretation to the [original limitations](PRIOR_PROTOCOL.md).
