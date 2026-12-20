# Follow-up to the two-sensor rollout

This analysis is **exploratory**. We specified it after seeing the [planned BUT CGM comparisons](rollout_scores.json) and before calculating the quantities below. It cannot serve as a second independent test. The recurrent and linear models stay frozen.

## What led to the check

The F minus H joint error was −0.056878 for the GRU and −0.057995 for ridge. Pulse errors for schedules with only activity remained high even with logs. The participant-weighted marginal coverage for F was close to 90% at all three times, averaged across a mixture of activity, quiet periods, meals and sleep.

## Questions

1. How different is the incremental benefit of the schedule between these particular predictors? Estimate the paired participant contrast `(F−H)GRU − (F−H)ridge` for the joint score and each channel. The estimators also differ in summary features, optimization and use of shared parameters across conditions. This cannot isolate architecture alone. A confidence interval spanning zero will not establish equivalence.
2. Can we recover the errors and 90% coverage in particular contexts from the existing weights, without using target information to select a context? Study each horizon separately. For pulse, label the endpoint by whether there is an activity in the target bin, activity earlier in the forecast, sleep in the target bin, or none of the above, in that order. For glucose, label it by any logged meal from the origin through that bin, otherwise sleep in that bin, otherwise the remaining windows. Treat each group defined at that horizon separately. Do not inspect actions beyond the endpoint. Report people, windows, conditional MAE, mean width and coverage.
3. For the full-schedule GRU only, try computing the 90% radius in each of those strata on the **calibration fold**. Use the same weighted empirical quantile, recalculating equal-person weights within each stratum. Fall back to the pooled radius if fewer than four people or 30 eligible windows are available. Compare conditional coverage, average total width and mean interval score (`width + 20 × distance outside`). Also show pooled changes. Report missing or small strata, and suppress outcome estimates for fewer than five test people. These are heuristic conditional intervals with no guarantee for new users, shifted devices or changed plans.

Use the [original](ROLLOUT_PROTOCOL.md) participant resampling and frozen fold definitions. Report at least one negative or inconclusive contrast if present. Do not change predicted trajectories, refit on a test fold or use Duke to select a method.
