# Does a simple shift explain the local liver position result?

[Primary plan](LIVER_POSITION_PLAN.md) · [Known results](LIVER_POSITION.md)

This follow-up was specified after the primary estimates were known. We saw smaller MAE for the local eight-protein model, a different ranking in the four disrupted tissues, predictive detection indicators and shrinkage at both ends. We have not run the comparisons below. They examine a possible simpler explanation, uneven sampling and requirements at prediction time.

## Main follow-up

Keep the control folds, positive-intensity normalization, eight proteins, group weighting and fixed ridge penalty. The **output shift** uses the original shared model. Predict each cell without clipping, subtract the mean of the other unlabelled predictions from that person, add the person-weighted training mean S, then clip to [0, 1]. This translates the score while preserving its ordering apart from clipping and ties. The primary comparison is local minus shifted MAE using all other cells. A negative value supports a contribution beyond this output correction. Repeat the paired fixed-person summary of the first plan with seed 5311. Also report the shift compared to the original shared fit and score all three on the four disrupted tissues using the full control fit.

## Prespecified checks

- **Context budget.** Keep training unchanged. For each test cell choose up to k other cells of the same person without replacement, with k = 2, 4, 8, 16 and 32. Generate 256 orders per query with one NumPy generator (seed 5312), in increasing held group number and input column order. Use common ordered samples and take prefixes for all budgets. Both local subtraction and output shift see exactly these reference cells. Retain the two-observation minimum per protein and training mean imputation. Average absolute errors over draws, queries and then people with equal weight at each level. Report effective reference sizes. This describes inference with sparse references for a model trained with the larger context.
- **Sampling bias.** For k = 8, replace random selection with the eight lowest-S or highest-S other cells in the same person. Sort stably, breaking ties by source column order. This uses ground truth to create two stress tests only. Position labels remain unavailable to the predictors. Evaluate all test queries, using their other cells as candidates. Report MAE and signed error to reveal direction. This is deliberately extreme selection and does not mimic representative tissue sampling.
- **Panel-only normalization.** Repeat the original shared and local fits using only the observed log₂ values of the eight panel proteins to compute each cell's median. An empty panel yields missing inputs. Compare MAE to the whole-assay normalization. This calculation tests dependence on the broader assay and cannot establish performance of a targeted assay.
- **Input spelling.** As a sensitivity analysis, drop the 41 columns with the extra underscore before the person number. Refit using the unchanged primary pipeline for the remaining controls. Report sample counts and the original shared vs local comparison for the reduced set. Retain all 649 matched samples in the primary results.

These checks address different questions and do not select a replacement for the frozen panel. We will report failures and performance at the extreme vessel bins regardless of direction. Only pooled results leave the analysis.
