# When are the entered measurements unusual together?

**Status.** Additional diagnostic planned after the [timed recovery analysis](COOLDOWN.md) and [coverage analysis](COOLDOWN_RANGES.md). All cycles have already been examined. This plan fixes a display warning before computing its descriptive errors. It changes neither a forecast nor a bound. Neither this diagnostic nor its threshold is a clinical measure.

## Input geometry

Use the 1999–2000 fit sample only. For each distinct input set in the browser, standardize each training column by the frozen means and population standard deviations. Pulse fits use the full training sample, systolic fits the complete cuff subset. Denote the resulting design matrix by Z (n rows). Use the squared distance

    d²(z) = zᵀ (0.95 ZᵀZ/n + 0.05 I)⁻¹ z

The 5% shrinkage keeps collinear speed and grade inputs usable. Compute the empirical 95th percentile of the training distances by nearest rank (ceil(0.95 n), one-based). Flag a vector if its distance strictly exceeds that value. Reuse the same reference for models that share input columns and people. Never include the target, the participant identifier or a later reading in a computation. In particular a flag at the start must be independent of +50 s and +110 s values.

Show the diagnostic for the selected local pulse or pressure forecast, using the latest available input set for that endpoint. Suppress it for group means. Explain that a flagged vector is unusual relative to the training sample, and that similarity does not establish accuracy. No deletion of difficult observations. No retuning thresholds after evaluation.

## Descriptive checks

Use the full, previously examined 2003–04 sample and the same nested complete-pressure subset. Report counts, MAE, signed mean error and inclusion in the original fixed marginal range separately above and below the threshold for all displayed models. Suppress cell estimates for fewer than 20 people. Report all ranks regardless of direction, without a test of significance. Use the unchanged matrices and cutoffs in the browser. Check all distances against an independent Cholesky factorization and replay the 2003–04 model inputs in Node. Do not store or expose any respondent data in the repository.

A flagged prediction may still work and a common vector may fail. This is a coarse distance from a center. It cannot detect every unsupported combination, capture the density of a non-Gaussian distribution, assign a probability of error or determine whether exercise is safe.
