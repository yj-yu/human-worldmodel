# Can local references rescue a transferred two-hour response?

## Motivation and status

In the [early blood panel study](BLOOD_RESPONSE.md), on 57 people in Norway, carrying a reading forward beat the SUGAR model's two-marker forecast on **absolute log error**. Was a displaced group mean hiding information about differences between people? We will test a fixed recalibration on other people and compare it with calibrating simpler rules equally. This adapts the distinction between shared and residual signal in [Wang et al.](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf) to **observed human blood assays**.

This plan precedes scoring these recalibrations. All cohorts have been used in previous analyses in this repository. The direction of one unadjusted result was known. This is exploratory, with no claim of a prospectively registered trial or an untouched replication.

## Participants and cutoffs

Use only the 75 g oral test. Each person contributes paired glucose and insulin at 0, 30 and 120 minutes. Preserve the exact source files, checks and participant sets of [blood_response.py](blood_response.py) and [challenge_sites.py](challenge_sites.py).

- **Primary** train on the 93 complete SUGAR participants from [Ahmadi v1](https://doi.org/10.6084/m9.figshare.24978102.v1), restricting the four-marker panel to its first two markers. Transfer to the 57 baseline participants from [Isaksen et al.](https://doi.org/10.18710/KRYLXN). No Norwegian participants enter the source model. Keep the previous complete-case selections even though they require additional measurements.
- Reverse source and target as a separate check.
- Send each source fit separately to the same ten men in [Edinburgh et al.](https://doi.org/10.15125/BATH-00352), rest visit only. Score the ordinary venous site V, then repeat at the heated-hand site A. Use corresponding sites for all observations including references. Keep the sites separate. Never count twenty people or use one person's other site to calibrate their forecast. Exclude exercise visits, including filled endpoints.
- No clinical or demographic variables as inputs. No cross-study pooling. Report results by route. Do not release visit records, identifiers or participant scores.

## Predictions

Write x = ln(C30/C0) and y = ln(C120/C0) marker by marker. A forecast sees the scored person's two early draws only. Fit the source standardization and ridge penalty 0.10 exactly as in the [previous plan](BLOOD_RESPONSE_PLAN.md). Compare four frozen rules f(x).

1. The source mean of y.
2. Persistence, x itself.
3. The source mean plus a same-marker correction.
4. The source mean plus the two-marker correction (**joint**).

For a uniformly selected target person i and a uniformly selected set R of k **different other target participants**, forecast

    f(x_i) + a × mean over j in R of [y_j − f(x_j)].

References must have completed the same test, including the two-hour measurement. This changes the intercept alone. No target-based scale, slope, tuning or selection. Use a = 1 as primary, a = 0 as the frozen baseline and a = 0.5 as a sensitivity check. At a = 1 the first rule becomes the local reference mean and the second adds the local mean 30-to-120 change to the person's 30 min reading. Unadjusted carry remains a separate comparator. The adjusted rules use additional information.

## Scoring and checks

**Primary contrast** at k = 8 on SUGAR → Norway, mean squared log error of the adjusted joint forecast minus that of the adjusted constant rule. Average the two marker losses equally within each person and all disjoint reference choices equally. Negative favors the early measurements. Report both markers separately, including worse results. This squared loss is new and more sensitive to large misses. It allows exact evaluation without sampling the possible reference subsets.

Report the same difference versus unadjusted joint, unadjusted carry, adjusted carry and adjusted own, and repeat for all routes. Publish the curve for 1 through n−1 via its sufficient statistics. Do not select or claim an optimal reference count or shrinkage. The costs of intercept estimation and the residual dispersion must stay visible.

Let d = f(x) − y with sample mean m and unbiased variance s² on n target people. The exact marginal squared error for disjoint evaluation is

    (1 − a)² m² + [1 + a²/k − (1 − a)²/n] s².

At a = 1 the expected error is (1 + 1/k) s². Rankings among equally fully adjusted rules therefore cannot change with k. This identity also gives a useful check for accidental overlap. Use direct forecasts excluding one person at a time at k = n−1 to report mean **absolute** log error, paired wins and ties against the same rules and against fitting a fresh joint model on those n−1 people. Report absolute log errors for frozen rules too. This connects back to the earlier metric without treating the two losses as interchangeable.

Check the primary and secondary squared contrasts by dropping one target participant at a time at k = 8. Give the range as a sensitivity summary, with source fits fixed, not a confidence interval. Verify the formula against explicit disjoint subsets on synthetic data and the small Bath panels. Verify that changing the scored endpoint cannot affect a prediction, constant assay multipliers cancel, and the unadjusted transfer reproduces the earlier absolute-error result. Use aggregate numbers in the browser and cross-check calculations independently.

These tests describe transfer within finite panels. Population, study design, assay and case selection differ together. A mean difference cannot identify which caused it. None of these forecasts measure a cell state, provide a personal interval, prescribe treatment or extend a fixed-dose oral test to a mixed meal.
