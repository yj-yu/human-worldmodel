# Learning a feasible transit history after a failed scale update

In the [readout controls](flow_controls.md) we saw that the projected learner did worse than direct regression and that 34 of 36 minute-60 corrections hit an endpoint. The glucose-only fit puts much of the dose into circulation too early. We designed this last exploratory analysis with knowledge of those results. Use only Bath 608, with the same twelve outer folds, fixed 60 minute readout and 70 to 120 minute target. The readout comes from a fitted series in a tracer experiment. This is retrospective reconstruction of two signals from one visit. There are no new participants or clinical forecasts.

## What can change?

1. Hold the full glucose trajectory fixed and allow the original bounded change of scale.
2. Keep the glucose response coefficients and the fitted **volume** fixed. Allow different shares of the 75 g test dose to travel along any of the original three routes. This can change the glucose trajectory. Each route has four pools with mean transit time 25, 72 or 130 minutes.
3. Add seven routes with 16 pools each and mean transit times 20, 40, 60, 90, 120, 160 and 240 minutes. The larger pool count narrows arrival time at the same mean. These are numerical choices to test a shape restriction, without any identification of anatomical compartments.

Use the same minute clock, 5 minute input, causal pool updates, effective volume, removal and feedback as before. Let different routes carry arbitrary nonnegative shares summing to one. On each route allow either endpoint of the original fraction bounds (the logistic function at log(4) plus or minus 4) and mixtures thereof. A pure route at one endpoint constitutes a vertex. Any convex combination preserves the dose accounting at every minute. Even the enlarged class fixes much of the physiology and may miss the reference curves. Never reassign an arbitrary plasma discrepancy to another source.

## How to learn and what to check

For each of the 12 times, extend the direct linear control on the other eleven participants to both outputs, using one intercept per history and a common slope on the tracer estimate at minute 60. Use the known readout itself for that point and floor the predicted rate at zero. Apply no floor to the change in plasma glucose. Include the training mean and the original glucose fit as references.

Project the full 12-point predictions onto the convex hull in each of the three classes. Use squared Euclidean distance, first for rates alone and then for both signals in the units of the original fit (0.20 g/min and 25 mg/dL). Use the same active set projection used for supported profiles in the held hospital experiment. Project predictions without seeing the held targets. The algorithm chooses a representative mixture when weights are not unique. Recompute the state and check mass and the projection inequality against every vertex. A guarantee for supported targets does not imply a guarantee for the observed targets.

Report mean absolute error on each signal separately for minutes 70 to 120, keeping visits together. Describe the full-series errors separately since the input estimate comes from within that series. Give participant-resampled intervals conditional on the fitted predictions as in the [original plan](flow.md). Compare the extended joint projection with the fixed-curve joint projection, the original-routes joint projection and direct regression. Also check if projecting the observed pairs themselves leaves a nonzero squared residual for each hull. This last calculation uses held targets as an oracle for representational error only. Report any cost in concentration accuracy even when rates improve. No search over route sets, loss weights or horizons after scoring.
