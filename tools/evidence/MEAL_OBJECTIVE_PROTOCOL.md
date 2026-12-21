# How does the training objective change a personal memory?

[Repetition study](MEAL_REPEATS.md) · [Across two devices](DUAL_CGM.md) · [Separate updates](MEAL_COMMON.md)

## Analysis status

**Post hoc.** The earlier studies motivated this question. We have seen their outcomes, including the reversal in average errors for copying versus group means, the direction of several fitted coefficients, and the result on the CGMacros switched labels. The aims below were written before calculating the new absolute-loss fits, same-person reversal counts and reweighted results. We will retain the original primary questions in any manuscript. This protocol records a new analysis of the same data. It cannot turn the comparison into an independent replication.

### Objective

A planner has one past response to each of two actions. It can learn how much of a personal observation to keep toward a repeat. Does fitting the same update to single-meal absolute error instead of the absolute error of a **difference** alter that update and its usefulness on a separate study?

The main new comparison fixes two learned weights from the full [Wu plain-food panel](MEAL_REPEATS_PROTOCOL.md). Evaluate both without refitting weights in [CGMacros](DUAL_CGM_PROTOCOL.md) on later repeated breakfasts with a **different sensor** from the history. Compute contrast MAE with the weight optimized for levels minus contrast MAE with the weight optimized for differences. Report the analogous meal change. Positive favors training on the difference. Report comparison to zero update, complete copying and the previous squared-loss shrinkage. A winner between two trained models can still be inferior to a fixed baseline.

## Shared design

Use the same hashes, licenses, selection, means, baselines and time grid as the linked protocols. All models predict changes in mg/dL from a held-out meal's own baseline. For one pair, take errors `e_A, e_B` of predicted changes relative to observed changes. For each elapsed time, define

```text
L = (|e_A| + |e_B|) / 2
D = |e_B − e_A|
R = min(|e_A|, |e_B|) if e_A e_B > 0 and 0 otherwise
L = D / 2 + R.
```

Use equal weight per person, within person per pair, within pair per time, and where relevant per history sensor. Devices are averaged **in loss**. Two chronological assignments score the two sensors in CGMacros, with same-device results as a secondary analysis. Include the first to second repetition-label direction on Wu, Hall and the overlapping rice panel. We cannot recover full chronology from the Stanford labels. Do not pool datasets.

### Fit

For each recipe let `p(λ) = m + λ (x − m)` where `m` is a group reference and `x` is a completed earlier or source-label response. Use a **single** scalar across people, times and foods. The rule depends only on the source meal and its independently estimated recipe mean. Fit one λ minimizing L and another minimizing D, each in [0, 1], without penalty. For a term `w |α + λ β|` with β nonzero, the new weight is `w |β|` and its point is `−α/β`. The left weighted median clipped to [0, 1] minimizes the loss. Ignore zero slopes. Use zero if no nonzero slopes. Verify the minimum independently with a scalar optimizer, checking loss in case of nonunique minimizers.

Estimate both weights on all Wu training pairs with the means for each contributing person estimated from the remaining IDs. For Wu evaluation exclude each test person everywhere before estimating the two weights by this procedure. Recompute means using all people except this test person. For the rice comparison use that same outer person's Wu fits with the appropriate means from other people's rice conditions. For Hall use weights from all Wu. Retain Hall's own means with the test person excluded. For CGMacros use all-Wu estimates and both-device averages of the **first exposures of other people** as recipe means, as before. No test data enter the transferred weights.

### What to report

- The two full-data values and the range of Wu outer-fold fits. All errors for L, D and R. Report L and D changes with new training objectives, their descriptive percentile limits from 10,000 participant draws with replacement (predictions fixed, seed 20261224, reset for each source), and counts of improvements. Score changes before rounding. Use 10⁻¹⁰ for ties. For the main new comparison remove each Wu training ID in turn to show the sensitivity to fitting the weights, and remove each CGMacros file in turn to show sensitivity to the test set and reference means.
- For Copy versus the group mean report changes in all three components, the number of people where L drops and D rises **in the same person**, and each marginal count. This distinguishes an aggregate reversal from individual reversals. Count occurrences only, with no individual trajectories. Determine how much the change in the common error R offsets the change in D/2.
- For that descriptive Copy comparison add a sensitivity analysis which **rebuilds the references**. For 10,000 draws per source give every source ID an independent positive exponential(1) weight, including reference-only people. Exclude the test ID completely from its own reference. Normalize per recipe among available contributors and in scoring among eligible people. Preserve pairs and sensors within person. Use NumPy `default_rng(20261225)` reset by source. Report 2.5th to 97.5th percentiles of the reweighted paired changes in L and D. This continuous reweighting avoids duplicates on opposite sides of a split and empty recipe references. It is a sensitivity analysis conditional on these panels. Do not use the fraction of signs as a p-value or causal evidence.
- Verify reweighted reference construction against slow explicit per-person code, invariance to positive rescaling, exact equivalence with the previous numbers under uniform weights, no changes in an individual's predictions after changing their own targets, and both absolute-loss identities. Use synthetic tests and browser parity for both fitted weights on CGMacros. Store only aggregates. The source-specific terms in the linked plans still apply, including CC BY-NC-SA 4.0 for CGMacros and adaptations. No CGMacros reference curves enter the interactive product.
