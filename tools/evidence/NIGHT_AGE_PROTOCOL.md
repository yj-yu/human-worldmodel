# Can an age cue help beyond shifting the average night?

## Post hoc question

The [frozen comparison](https://github.com/yj-yu/human-worldmodel/blob/5cdc220d53f7addf6c883183fe2ea40388ff152b/tools/evidence/NIGHT.md) showed a substantial gap for minutes in R&K stages 3+4 in hospital. We inspected age distributions afterwards. In Sleep Cassette the 40 training participants span 25–95 years (mean 58.5), the 38 internal evaluation participants 25–101 (mean 59.1). In Sleep Telemetry the 22 placebo participants span 18–79 (mean 40.2), seven younger than anyone in the training set. These differences motivated the analysis. The [documented relationship of sleep statistics to age](https://doi.org/10.1093/sleep/27.7.1255) is a further reason to investigate. We have not fitted or tested a night generator with age.

Freeze the following before fitting. Use identical labels, training targets, missingness masks, split, 30-second conditional score, six-hour autonomous paths, disjoint-pair energy estimator, weighting and common uniforms as specified in [the original plan](NIGHT_PROTOCOL.md). No other demographic features or treatments. Keep all rows local. This analysis is exploratory. Both evaluation samples have been studied already.

## Fitting and assignment

Use the original Memory design plus one extra column in each current stage's design. Round each recorded integer age to the nearest multiple of five, clamp to [25,95], then subtract 60 and divide by 20. Refit jointly on the even IDs with exactly the original logit offsets and penalty. Freeze weights before applying this extension to either evaluation cohort. No post hoc recalibration of intercepts.

Within each evaluation setting form a square score matrix S. Each row i uses person i's outcomes and masks, averaging that person's nights. Column j assigns the generator the rounded age of person j for **all** of i's nights. Only age is reassigned. Keep identical donor values as often as they occur. In particular, every generated trajectory begins from synthetic W and uses no labels from anyone.

The primary contrast for autonomous occupancy is

    mean_i S[i,i] − mean_{i,j} S[i,j].

The second term is the exact mean score under uniform random permutation of participant cues, including fixed points. It averages scores from definite age assignments. Scoring a mixture forecast would answer a different question. This contrast cancels any fixed recipient-row or donor-column advantage. It can capture associations with setting-specific age correlates, measurement quality and missingness, without identifying an effect of changing a person's age.

## Checks

* Report the same age-assignment contrast for conditional log loss and switch-count CRPS. Compare matched and permuted means against the earlier age-free Memory model. Report stages 3+4 and wake minutes, including mean observed and generated times, and mean absolute difference between each person's recorded minutes and the simulation mean. These errors describe point estimates in addition to the distributional scores.
* Give 5,000 participant bootstrap intervals (seed 4943), drawing the same indices on both axes and recomputing both means. Use a one-sided permutation check against lower matched scores with 19,999 shuffles (seed 41678), including ties and a plus-one correction. Report simulation SE from the same 16 path blocks. Permutation assumes age cues are exchangeable under a null of no association, including with missingness. Bootstrap does not capture training uncertainty. No pooled settings or multiplicity adjustment.
* Repeat on nights with complete six-hour annotation and separately on participants with original ages inside training support, reconstructing the donor set within each subset. Report the number of people in each analysis. If the assignment result does not carry over, keep that limitation visible alongside the primary estimates.
* For the game expose any age link as an opt-in comparison with the age-free generator. Do not change clinical state, sleep scheduling, pressure or a person's existing saved record based on age cues. The experiment cannot establish a personal trajectory or a causal effect.
