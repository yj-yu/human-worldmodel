# Does a new study need outcomes to correct an early insulin signal?

## Status and question

In [the trajectory study](BLOOD_CURVE.md), adding the 30-to-0 insulin ratio to log glucose levels lowered an internal glucose error and raised the corresponding external error. The external mean signed errors were larger and positive at each of three times. We know that direction and those absolute log errors. A previous [intercept calibration](BLOOD_TRANSFER.md) used completed local tests and a different two-marker outcome. The present comparison asks whether we can improve on a glucose-only model using other people's **early readings alone**.

This is an exploratory follow-up on reused records. Freeze it before computing the new forecast corrections or scoring the new contrasts. There is no new prospective cohort.

## Data and contrasts

Use the same 75 g test, units, inclusion rules and hashes as [blood_curve.py](blood_curve.py) and [challenge_sites.py](challenge_sites.py). Supply only fasting at minute 0 and the 30 min draw. Score log glucose at minutes 60, 90 and 120. Restrict target reference inputs to the same early prefix. Target outcomes are for scoring only. Complete-case selection is inherited from the previous studies and could affect deployment.

- Main direction from [SUGAR v1](https://doi.org/10.6084/m9.figshare.24978102.v1), 91 complete panel participants, to 57 first visits in [Norway](https://doi.org/10.18710/KRYLXN).
- Reverse direction and both source models transferred to [Bath](https://doi.org/10.15125/BATH-00352) as descriptive replications. Use ten men at rest, separately for venous (V) and arterialised (A) sampling sites. Include the nine complete exercise visits only as an additional paired stress test. Drop the person with an imputed endpoint from **both** conditions for that comparison. Never treat two sites or two visits as independent people.

## Frozen rules

Fit two direct ridge regressions with intercepts, source-only standardization and a penalty 0.1 on mean squared error, as in the previous study. G uses log glucose at 0 and 30. I adds r, the log ratio of insulin at 30 to insulin at 0. Let d = I − G, a three-time vector. If s is the residual of r after predicting it from the same glucose inputs by the same ridge rule and b is the coefficient on r in I (per log unit), the nested ridge equations imply d = s b. The source mean of d is zero. Verify these identities numerically. A common multiplier on all insulin values within a study cancels in r.

Score two unlabelled corrections, each using k **other** target people sampled uniformly without replacement.

1. **Conditional**. Forecast I for the query person minus mean d for the k references. Equivalently, add the query person's insulin increment relative to the reference increment to G. Reference readings include both early glucose levels and the insulin ratio.
2. **Ratio only**. Subtract b times the difference between the local reference mean r and its source mean. This drops the adjustment for the two early glucose readings when estimating the shift.

No hyperparameter or sign selection. Displaced reference means can reflect physiological differences, study procedures or selection. Correction can remove real signal or amplify noise.

## Scoring and checks

The primary comparison is **conditional correction minus G at k = 8**, averaged over target people, the three times and every permissible reference set, in squared natural-log units. Negative favors the corrected fit. Use squared error because the mean and variance of the correction give the exact finite-sample loss, including noise from eight reference people. Also report uncorrected G, uncorrected I, ratio-only correction, carry the observed 30 min glucose, and the source median by time. Report the exact k curve from 1 to N − 1, without choosing k from those results.

- For a fixed query, let z be a single reference correction vector, either d or b times centered r. For each time compute mean m and population variance v (divisor N − 1) of z among the other N − 1 people. Conditional on that query, average squared error is (error of I − m)² + v (N − 1 − k)/(k (N − 2)). Check against literal enumeration on small examples, including both Bath sites.
- Decompose the uncorrected I minus G difference into the change in squared mean bias and the change in variance of the errors across people. Also give the three signed log biases and means of d. For the conditional correction, report the remaining centered error and the reference variance contribution separately.
- For the primary comparison report a two-sample delete-one jackknife standard error. Refit both rules when dropping a source person, and recompute eligible reference pools when dropping a target person. Sum the two jackknife variance contributions and give a normal approximation (±1.96 SE). Also report the range across the single-person deletions. No iid assumption for the many overlapping reference sets. Do not interpret the approximation as evidence of transport to an unseen study.
- In Bath report the change in the primary contrast between rest and exercise within the same nine people, by site. Do not infer an exercise effect from the prediction errors.
- Keep all secondary contrasts descriptive, with no multiplicity adjustment. No clinical interpretation, personalized dose prediction, imputation of missing outcomes or secretion estimates.
