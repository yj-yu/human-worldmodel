# Can past observations improve a 15-second activity forecast?

## Scope and prior information

This is an exploratory follow-up to the [three-second recognition study](DAILY_POSTURE.md). Commit this plan before training the new combination rules or computing their results. We already know the published HARTH and HAR70+ scores, including HAR70+ performance by reference stratum and the group replays. The transition table was the strongest overall forecast there. The direct neural estimate did better among changed activities. In advance we cannot know that stratum. A weighted combination needs to work without it.

HAR70+ is a reused evaluation cohort. It is disjoint from all parameter estimation. A new prospective cohort would still be necessary to confirm any apparent improvement. We will describe results for every specified comparator, including unsuccessful calibration or adaptation.

Keep the [same sources, extraction and activity definitions](DAILY_MOTION_REPRODUCE.md). HARTH is UCI 779 by Logacjov et al., HAR70+ is UCI 780 by Logacjov and Ustad. Both are available under CC BY 4.0. Use the original uninterrupted runs, nonoverlapping three-second inputs and nine labels. Only require a fifth subsequent interval for **scoring**, including the very first window when eligible. Score the most frequent label of that fifth interval. Never use a protocol identifier, absolute time, future recording length, the video labels of the current person or subsequent measurements to issue a prediction. Clear history at every discontinuity, even for the same file.

## Training

Use the original participant folds (index modulo five) in HARTH. For each fold, retrieve or reconstruct the held-person outputs of the [earlier models](daily_posture_model.py). The three components, in order, are

1. Carry · current two-sensor activity probabilities.
2. Table · multiply Carry by the smoothed transition table fitted on the remaining participants only.
3. Direct · the three-network probability forecast fitted on the remaining participants only.

Use the two inverse temperatures from the earlier calibration on pooled out-of-fold development predictions. Those two values use development labels across the five folds. The combination stage is also trained on that development sample. These predictions therefore supply training data, without providing an independent estimate of performance. Reconstruct the original temperatures from the folds and verify numerical agreement. For evaluation use the already locked population models. Freeze the new weights and digests before scoring the evaluation sample.

All mixtures are convex. Use equal total weight per training person. At each eligible time take the following inputs from completed measurements.

- **Fixed mix.** Find the constant weights on the three-component simplex minimizing mean multiclass Brier score. Try all vertices, edges and the interior least-squares solution. Retain an exactly uniform mixture as another check.
- **Current gate.** Fit a linear map to three scores with softmax output weights. Use the nine Carry probabilities, largest probability of each component, their three pairwise total variation distances, and two log movement magnitudes. Total variation is half the sum of absolute differences. Magnitude is log(1 + 10 × dynamic RMS in g) for each site.
- **Context gate.** Extend those 17 values with summaries of up to nine prior windows in the same run. Include fraction of history present, consecutive equal leading Carry labels immediately before the current one divided by nine, and distance of Carry to its immediate predecessor. For the last three and last nine preceding windows separately, include the mean of the nine Carry probabilities, its total variation distance to Carry, mean distance of prior probabilities to that mean, and current minus mean log magnitude at each sensor. Use available windows only. With no history substitute the current window in the summaries and report fraction and consecutive count as zero. The maximum time span including now is 30 seconds.
- **Online update, secondary.** Keep all learned parameters fixed. Before issuing a forecast at step j, compare the component forecasts issued at j−5 with the newly observed **Carry vector**, a noisy proxy for actual activity. Add an offset to the three context scores. At each step decay the previous offset by 0.97 and subtract 0.20 times each squared distance to the proxy minus the mean of the three squared distances. Clip each resulting offset to ±1.5. Start at zero and do nothing until the sixth completed window. This adaptation uses no video labels. It may reinforce recognition mistakes.

Center each gate feature and divide by its weighted population standard deviation floored at 0.1. Clip inputs to ±5. Fit both gates separately by 400 full-batch Adam steps from zero, learning rate 0.02, β₁ 0.9, β₂ 0.999, ε 10⁻⁸, with bias correction. Loss is participant-balanced mean multiclass Brier plus 0.002 times the sum of squared non-bias weights. No stopping decision or sweep on HAR70+.

## Evaluation

Primary contrast is the context gate minus Table on participant-balanced Brier score, using all 13,776 eligible HAR70+ windows in 18 participants. Compute each participant’s mean of the sum of nine squared probability errors and resample paired participants 10,000 times with PCG64 seed 70101, without refitting. Require the upper endpoint of the two-sided 95% percentile interval below zero to describe evidence of improvement in this cohort. Only this contrast determines that conclusion.

Also report the fixed, uniform, current and online methods and the original three forecasts. Compare context against current and fixed, and online against context. Report top-label accuracy, log loss, mean top probability and the fraction of weight on each component. Evaluate the previously defined unchanged and changed strata separately, always after issuing predictions. Report conditional accuracy and coverage for top probabilities of at least 0.6 and 0.8, including changed-window coverage. A method that defers difficult cases may still miss the transition. Do not reinterpret the secondary results as successful primary tests.

Verify normalization, analytic gradients and past-only behavior independently. Corrupt subsequent readings and all labels to test invariance of earlier predictions. Recompute all release probabilities with an independent implementation. Check the browser numerically before exposing the models. Distribute weights and statistics only, with no single-person rows or sample sequences. A group replay is a retrospective selection. Its forecast must be a mean of per-window probabilities, since the gate is nonlinear.
