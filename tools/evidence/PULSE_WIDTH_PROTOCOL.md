# Can early pulse changes predict when a meal forecast needs a wider range?

Follow-up to [the sensor update study](CONDITION.md). **Exploratory reuse** of the same data. We already know that pulse coverage drops when there was a recorded activity somewhere in the first hour. We have not estimated this adaptation or separated the activity times in this analysis. Freeze this plan before computing those results. The goal is to separate movement already in progress from activity that a model could not yet observe.

## Outcomes and clock

- Reuse the verified [meals](DOSE_PROTOCOL.md), [diary masks](CONDITION_PROTOCOL.md), seven GRU pairs and disjoint people. Require exactly the previous 3,074 and 392 meal bins. First reproduce the previous published errors and widths. No inclusion changes. No new preprocessing of raw sensors.
- The main endpoint is the **difference in average 90% interval score** in bpm for pulse at 60 minutes using information at minute 30. Compare a feature-dependent scale with a constant scale fitted by the same objective. Use the index-meal policy and **all** Brno meals, not an activity-enriched set. A negative number favors adaptation. The fixed GRU plus conditioned error model supplies the **same center** to both. No assessed person's examples may supply that forecast, scale or training features. Repeat at Duke with no local fit. Any apparent benefit must be considered alongside coverage and width in both cohorts.
- Additional predeclared endpoints use 120 minutes, both glucose targets, and the recorded policy. Later diary use describes matching plans. It does not show that plans are usually followed. In particular, activity data are absent at Duke and a missing log is not evidence of rest.
- The comparison score for a center `m` and half-width `w` is `2w + 20 max(|y − m| − w, 0)`. Retain the original Gaussian width, its unaltered center and absolute and signed prediction errors. Do not cap values to fit sensor limits.

## Training a scale model

Use exactly the same masks through +30 as in the full two-sensor update, with both latest values available. For each of the seven held groups the first forecast was trained on 40 Brno participants. The residual curve and scale use the other eight training people. Within this group of eight fit the curve on seven people at a time, generating out-of-person residual targets and conditional widths for the eighth. Use all eight to estimate the final curve for that test fold. These inner fits do **not** retrain the GRU. For application at Duke use each Brno calibration person once with their own inner result to train the scales. The original full Brno curve and GRUs remain unchanged. No Duke inputs inform training.

Let `a` be absolute error, `s` the Gaussian pointwise half-width, and `f` the features below. Estimate log width adjustment by minimizing the equally participant-weighted Gaussian negative log likelihood (constant terms removed)

```text
q = intercept + f @ weights
loss = weighted_mean(q + 0.5 * (1.644853627 * a / s)^2 * exp(-2q))
       + 0.10 * sum(weights^2)
prediction half-width = s * exp(q)
```

Fit a separate model at each of four targets and for each diary policy. The intercept has no penalty. Optimize the convex objective to gradient infinity norm below 10⁻⁷. The same intercept-only fit admits a closed-form solution. Verify that solution separately. Resolve convergence or precision errors without changing the objective. This is a Gaussian likelihood exercise, not quantile optimization. We score intervals with the previously defined proper interval score.

- Features are defined per sensor using the last value before eating, the +30 value, and the series through +30. Use the signed difference between +30 and the pre-meal value, its absolute value, the maximum absolute five-minute change in the prefix including the pre-meal endpoint (skip incomplete pairs), and the signed error of the first forecast at +30, defined as observed minus first forecast. Divide glucose changes by 20 mg/dL and pulse by 15 bpm. Bound each resulting feature at ±4 for the scale fit and application. The center is unchanged.
- **Main** uses the four pulse features only, for all endpoints. Secondary models use glucose only, both, and both with a planned activity fraction. Compute the fraction as the mean over bins of the sum of the five activity fractions in [+30,target), each bin capped at one. Only include it under the recorded policy when the future activity diary is available. Use zero if absent. Never reveal this fraction to the index policy.
- At Brno also train the pulse model after leaving out each of the four pulse features in turn and report all ablations. No model is selected from these tests.

## Scoring the timing of movement

For scoring only, mark activity if there is any nonzero logged exercise fraction including “other” and excluding sleep. Form four disjoint groups according to any recorded activity in [0,30) and [30,60) minutes from the index bin. Subdivide the both-halves group into bins touching the boundary (activity in both [25,30) and [30,35)) vs the remainder. Touching does not establish continuity of a single event. Also score the union of the three active groups to reproduce the earlier aggregate. This includes post-cutoff information and may condition on behavior influenced by earlier physiology. Report counts for all groups, scores for groups with at least ten people. Duke results are unstratified.

Use participant means of paired differences first, then average people equally. Use 10,000 person resamples with fixed fits as in the previous analysis. Report the mean and 2.5 and 97.5 percentiles for the main contrast, adaptive minus original, and recorded minus index, with people improving and ties. Report mean interval score, coverage, width, signed error, MAE, and lower vs upper misses. Check numerically that all scale-only methods preserve identical centers. Also report the empirical difference between the pulse and intercept widths by subgroup. Positive and negative effects are equally eligible for reporting.

## What a second sensor request could achieve

As a secondary comparison, retain the original Gaussian update and add only the latest pair ending at +45 if present, otherwise no additional information. Never include the intervening two bins. Use the same curve, unchanged diary and all cases. Compare the 60-minute pulse score, MAE and width to the original +30 update, and separately repeat using the +45 pulse alone. Show the availability of this extra information and apply the same subgroup and uncertainty rules. The shorter remaining horizon matters. This comparison cannot isolate the effect of changing sampling frequency.

Verify, in synthetic tests, invariance to a change in a test person's future readings before scoring, invariance to hidden later diaries, and disjointness of inner and outer identities. Reconstruct the main fit using an independent numerical route. Retain only aggregate statistics and pooled coefficients. This small exploratory study cannot establish general calibration or safety for an individual.
