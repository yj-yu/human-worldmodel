# When is a predicted plasma state safe to replace in a model?

[First study](HUMET.md) · [Prior trajectory result](HUMET_TRAJECTORY.md) · [Identical data and split rules](HUMET_TRAJECTORY_PROTOCOL.md)

This plan follows inspection of all the published HuMet curves, the one-hour fits, the trajectory fits and their responses to a complete replacement at hour one. We saw that correcting all three assays at hour one increased the glucose gap error for hours 2–4, particularly at hour two. We have not compared partial gains, source channels, or training with restarts on this data set. This is a retrospective methods check on the same 15 people. No confirmatory claims or medical interpretation.

## One change after the first forecast

Keep the same six episodes, assay units, two lunches, inputs, scaling and leave-one-person-out evaluation. Each lunch starts from its own measured levels and morning history. The full set of observations of the test person is excluded from model fitting, selection of gains and statistics used for those operations.

Let f1 be the original one-hour forecast after the usual nonnegative floor, and y1 the three measured assay values. Preserve both. Compute a new internal state f1 + k (y1 − f1), with scalar k in [0,1]. A missing channel would retain f1. Keep onset memory and the event schedule unchanged. Recompute hours 2, 3 and 4, preserving the floor in physical units both when feeding back and scoring. This changes a mathematical forecast. The measurement itself stays y1. Use separate observed states on the two visits, and never give one visit the measurements from the other.

## Calibration

Use the previously fixed trajectory learner with memory. In each outer fold, leave out each of its 14 training participants in turn, train on the remaining 13, and compute the two endpoint forecasts for that inner held-out person. A gain is shared across both lunches, all three measured channels and all three future horizons. For calibration, approximate future levels by linear interpolation between the forecasts at k=0 and k=1. This is exact for this transition if no floor intervenes on the segment. Compare the approximation to the actual recurrent update at selected gains. Fit the gain against **plasma glucose** only.

1. **Paired gain.** Minimize absolute error in the B − A gap across 14 × 3 targets.
2. **Level gain.** Minimize absolute error in the individual lunch values across 14 × 2 × 3 targets.
3. For both, use the smallest weighted median of (truth − forecast0) / (forecast1 − forecast0) with absolute forecast change as weight, projected onto [0,1]. Ignore zero weights. Use zero if there are no positive weights. No test outcome enters this calculation.
4. Use both k=0 (preserve) and k=1 (replace) as controls. Both use the same fitted model as the calibrated gains. This separation matters because we already know one result with each endpoint. Include k=0.5 as a fixed reference.

**Primary contrast.** Paired-gain MAE minus preserved MAE for the B − A glucose gap at hours 2–4, computed in the 15 outer folds. Average hours within a participant first. A negative change indicates better forecasts after learning how much to update. Report gains, count of wins, ties, losses and a descriptive percentile interval from 10,000 fixed-forecast person resamples, NumPy seed 221226. Also report the level gain, the reference gains and changes by hour, by visit, and for insulin and lactate. Compare each learner to the same fixed references. Do not promote a secondary analysis based on its score.

## Diagnostic controls

- Repeat the gain comparison with the original hourly learner. Fit an additional transition to **every possible measured restart** during each training episode, using predicted states after each restart until the original end. Each target at hour h is predicted from h earlier starts. Weight each such error by 1/h to keep its total weight equal to one. Keep traces and memory anchored to the original onset. Use the same optimizer, initialization, coefficient penalty and untruncated training convention as before. Report convergence and spectral radius. Compare the paired, unchanged and complete updates for this new model.
- For the original trajectory learner, decompose the change in the signed B − A forecast into changes from the glucose, insulin and lactate readings taken separately. Validate the identity against the raw transition in scaled units. Publish any remaining term from flooring and report actual error when updating each combination of channels. These are model sensitivities, not effects of administering or removing a substance.
- Check nested exclusions by perturbing a held-out person and modifying hidden post-update outcomes. Verify weighted medians against brute force at the breakpoints. Cross-check start and complete replacement scores with the [previous report](humet_trajectory_results.json). Report the results for every strategy. No deployment of fitted gains as a medical recommendation.

A follow-up on interactions between state and action would require separate controls for protocol phase. The present comparison holds the features fixed. It cannot establish a causal effect of morning intake.
