# Which part of the target-rate error came from the forecast spread?

[Prior locked check](EXPOSURE_COHORT_PIONEER.md) · [Source scores](cohort_noise.json) ·
[Refits and subgroups](cohort_noise_refit.json) · [Post hoc transfer](cohort_noise_replay.json)

The original ridge correction narrowed the distribution of HbA1c
predictions. Could estimating the remaining spread on the training
trial help? It recovered much of the lost accuracy in four published
target rates. **The original simulation still had smaller average
absolute error in PIONEER 2.** We retain the original defaults.

This analysis follows inspection of both studies. There was no new
holdout and no protocol change to the earlier comparisons. No drug,
dose or treatment decisions. Neither adherence nor adverse events
are predicted. The results below concern absolute HbA1c levels.

## What we learned in Pakistan

The [SAFE-PAK workbook](https://doi.org/10.17632/9g3bvkyjzw.1)
(Aziz Ul Hasan Aamir, 2022, v1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
supplies baseline features and week 24 outcomes. We applied the
[earlier restrictions](EXPOSURE_COHORT_SAFEPAK.md) and computed
aggregate model fits and scores. Of 244 randomized participants, 214
were in the initial simulation range. The 149 with observed endpoints
also had week 12 data. We used 72 of 112 eligible participants assigned
empagliflozin to evaluate accuracy, and included 77 usual-care participants
when fitting the regression. The model uses **baseline** predictors only.
Week 12 enters the separate check for exactly repeated panels.

For each active participant we removed their row first. Within the
remaining sample we refit the ridge regression, with fixed units,
treatment indicator, physiological offset and penalty 12. Inner
leave-one-out errors on the remaining active participants gave the
root mean square error (RMSE) for each center. This is the positive
scale minimizing normal log loss when the center is fixed. Drift,
omitted care, mean error, assay noise and heterogeneity can all
increase it. Interpreting it as biological variability would be unsafe.

| Method | Center of each person's distribution | Residual scale in HbA1c percentage points (pp) |
|---|---|---:|
| M, simulated | Baseline + equal average of the two historical increments | 0.6000 |
| C, adjusted | Ridge fit + individual increment | 0.6000 |
| W, wide | Same as C | 1.0466 |
| R, rescaled | Same as M | 1.3143 |
| E, ensemble | Probability mixture of M and W | 97.77% on W, 2.23% on M |

The table gives whole-source fits for export. Every held-out assessment
used its own scales and mixing weight. The [implementation](cohort_noise.py)
chooses E's weight to minimize mean continuous ranked probability score
(CRPS) on inner predictions, after estimating W's scale from their errors.
All tuning excludes the outer held-out participant. No PIONEER 2 values
entered these fits.

[CRPS](https://doi.org/10.1198/016214506000001437) integrates squared
CDF error over all thresholds. It equals E|X−y| − E|X−X′|/2 for
independent X and X′ from a forecast and observation y. For two normals
the difference has variance equal to the sum of variances. This gives a
quadratic in the mixture weight with a minimum on [0, 1].
[Tests](../../tests/test_cohort_noise.py) check
[the analytic calculation](../../src/human_worldmodel/trials/probability.py)
against numerical integration and verify deletion by direct refitting.

| Active arm, week 24 | MAE (pp) | CRPS (pp) | Central 80% covered | Width (pp) | Interval score | Brier <7% | Brier ≤6.5% |
|---|---:|---:|---:|---:|---:|---:|---:|
| M | 1.017 | 0.805 | 33/72 | 1.538 | 6.191 | 0.312 | 0.217 |
| C | 0.816 | 0.613 | 43/72 | 1.538 | 4.290 | 0.243 | 0.186 |
| W | 0.816 | 0.588 | 61/72 | 2.683 | 3.817 | 0.232 | 0.171 |
| R | 1.017 | 0.744 | 58/72 | 3.369 | 4.824 | 0.269 | 0.206 |
| E | 0.824 | 0.593 | 59/72 | 2.682 | 3.833 | 0.234 | 0.172 |

Smaller scores favor more accurate forecasts. The 80% interval score
is width plus ten times distance outside the interval. Brier score is
the mean squared error of a probability against a 0/1 label. Strict
and inclusive thresholds can differ for rounded observations. We keep
the registry definitions on recorded labels. Forecasts are continuous.
W placed two outcomes below its 10th percentile and nine above its 90th.
A single symmetric residual law can leave asymmetric errors even with
near-nominal coverage.

## Do the errors differ by group?

[Deletion audit](cohort_noise_refit.py). Negative W−C means that
changing the spread reduced CRPS. Each split partitions the same 72.
A contrast in **score changes** measures differential prediction error.
It cannot establish who benefits more from treatment.

| Recorded group | n | M | C | W | W−C and approximate 95% interval (pp) |
|---|---:|---:|---:|---:|---|
| All | 72 | 0.805 | 0.613 | 0.588 | −0.025 [−0.053, +0.003] |
| Female | 38 | 0.749 | 0.573 | 0.553 | −0.019 [−0.056, +0.017] |
| Male | 34 | 0.867 | 0.658 | 0.627 | −0.032 [−0.075, +0.012] |
| ≥55 years | 30 | 0.800 | 0.640 | 0.612 | −0.028 [−0.073, +0.016] |
| <55 years | 42 | 0.809 | 0.594 | 0.571 | −0.023 [−0.058, +0.013] |

The W−C difference between female and male groups was +0.012 pp
[−0.045, +0.069]. The older minus younger difference was −0.006 pp
[−0.062, +0.050]. Neither resolves a direction. W−M for the entire
active group was −0.217 pp [−0.363, −0.071], with changes in both
center and scale.

We deleted each participant in turn, including controls, and repeated
the nested evaluation. The linear ridge smoother permits exact pair
deletions through a 2×2 solve. For each arm with n observations we
multiplied the sum of squared deviations of replicate estimates from
their arm-specific average by (n−1)/n. The intervals use ±1.96 times
the square root of the summed variances. This stratified jackknife is
approximate for small samples. It assumes independent participants
within arms and ignores site effects and model selection. We made no
multiplicity adjustment. A second check resampling 10,000 paired
**fixed** loss differences gave W−C [−0.0509, +0.0004]. It omits shared
training uncertainty. Removing 33 exactly repeated laboratory panels
left 59 active participants among 116. W−C remained −0.021 pp
[−0.051, +0.009] with refitting. The reason for the repeats is unknown.

## Replay on PIONEER 2

We kept the [simulated participants, weights, schedules and registry
denominators](EXPOSURE_COHORT_PIONEER.md) fixed. We averaged individual
CDFs under five methods. The 24-week residual laws were carried to both
visits. The first two methods reproduce archived forecasts. Wider
distributions preserve each center and its subgroup means.

| Week, HbA1c | Observed | M | C | W | R | E |
|---|---:|---:|---:|---:|---:|---:|
| 26, <7% | 158/395 (40.00%) | 37.91 | 28.53 | 35.92 | 40.07 | 35.97 |
| 26, ≤6.5% | 68/395 (17.22%) | 19.43 | 9.78 | 20.81 | 28.26 | 20.78 |
| 52, <7% | 165/382 (43.19%) | 37.92 | 28.54 | 35.93 | 40.08 | 35.98 |
| 52, ≤6.5% | 83/382 (21.73%) | 19.44 | 9.79 | 20.82 | 28.27 | 20.78 |
| Rate MAE (pp) | | **2.97** | 11.37 | 3.96 | 5.19 | 3.94 |

At 26 weeks, W overshot the lower target rate by 3.59 pp and
undershot the higher one by 4.08 pp. W improved all four errors
relative to C, while M beat W in three. The MAE difference W−C
is bounded by [−8.93, −6.81] pp even if missing participants have
arbitrary target status. This conservative calculation allows the
observed rate for all 410 to vary independently in each cell between
the limits from all-missing-fail and all-missing-pass. It is no
sampling interval. Both targets share people and visits, leaving
one external trial. Aggregate rates cannot score individual calibration.

Excluding repeated panels at training gave MAE 8.07 pp for C and
3.54 pp for W. W also improved on C under four alternative assumptions
about covariates and dynamics, yet missed M in each. The most useful
next test is a comparison fixed before examining additional outcomes.

## Reproduction

[Obtain the external workbook](EXPOSURE_COHORT_SAFEPAK_PLAN.md#reproduce-the-baseline)
and set `SOURCE` to the unchanged file or archive outside the checkout.
Install `xlrd==2.0.2` for workbook access. Only aggregates and hash
digests are carried forward. Omit `--write` to compare with the archive.

```sh
python -m tools.evidence.cohort_noise "$SOURCE"
python -m tools.evidence.cohort_noise_refit "$SOURCE"
# No external workbook needed for these two steps.
python -m tools.evidence.cohort_noise_replay
python -m pytest -q tests/test_cohort_noise.py
```
