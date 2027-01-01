# When do additional patient features help at week 12?

[Plan sealed at 51749793](https://github.com/yj-yu/human-worldmodel/blob/51749793d675cfa5e4c0aa6f1d3fe0f34be55b99/tools/evidence/EXPOSURE_COHORT_ADDENDA_PLAN.md)
· [Predictions](cohort_addenda_lock.json) · [Scoring code](cohort_addenda_score.py)
· [Full results](cohort_addenda_score.json) · [Exploratory checks](cohort_addenda_cases.py)
· [Diagnostic tables](cohort_addenda_cases.json)

## The primary comparison

The typical dapagliflozin model had week-12 HbA1c mean absolute error
(MAE) **0.608 pp** in 46 people, compared with **0.620 pp** using each
person's own baseline plus a common modeled change. The paired difference
was −0.0116 pp (95% bootstrap interval −0.0449 to +0.0193). The interval
includes both improvement and deterioration. Individualizing the
pharmacology did **not** show a clear gain on the predeclared primary loss.
Removing weight variation gave MAE 0.607. The narrow comparison does
not establish whether weight affects pharmacokinetics. No plasma assay
was scored in this study.

These are retrospective predictions of measured outcomes within observed
arms. No participant received both treatments. A small error on a change
or on the between-arm contrast cannot validate an individual's benefit.
HbA1c is in percentage points (pp) for changes and errors. Lower errors
are better. Positive bias means the forecast was higher than observed.

## From 96 profiles to 95 endpoint pairs

[ADDENDA-BHS2](https://doi.org/10.25824/REDU/7IB3LY) supplies 96 baseline
profiles. One follow-up HbA1c and one baseline fasting glucose are absent,
in different participants. Thus 94 have both pairs. There were no
out-of-range endpoints by the declared rule. Where both levels existed,
both corresponding change columns agreed with post minus pre in all
95 pairs, independently for both outcomes. The primary code uses paired
levels throughout. A second check using openpyxl and an independent
DOP853 ODE solution gave 0.608130435 and 0.619773634 pp for the two MAEs.

### Reconciling published numbers after scoring

The [earlier trial report](https://doi.org/10.1186/s12933-021-01264-z)
describes 97 completers after one withdrawal and medians of −0.8 and
−0.7 pp for dapagliflozin and glibenclamide. In the released pairs we
obtain −0.7 and −0.8 pp. The different samples and possible rounding
or reporting conventions do not establish why the medians differ.
The [2026 substudy](https://doi.org/10.1186/s12933-026-03142-y)
reports 98 randomized, one early withdrawal and one exclusion for
baseline left ventricular ejection fraction below 40%, leaving 96.

The key to reconciling the later report is the distinction between
a stored **change** and two observed **levels**. Fit ordinary least
squares to change with separate arm intercepts and a common slope for
the baseline centered at the pooled analyzed mean. The standard errors
are from the residual mean square with n − 3 degrees of freedom.

| Baseline-adjusted changes (SE) | n | Dapagliflozin | Glibenclamide |
|---|---:|---:|---:|
| HbA1c, paired levels | 95 | −0.789 (0.108) | −0.800 (0.105) |
| HbA1c, `Dif_HbA1c` | 96 | −0.778 (0.107) | −0.799 (0.104) |
| Fasting mg/dL, paired levels or `Dif_Glicose` with baseline | 95 | −41.901 (4.049) | −30.603 (3.923) |

The last two rows reproduce all four adjusted means and four SEs in
[Supplementary Table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC13141266/#MOESM1)
to 3 decimals. Both `Dif` fields have 96 values, even in the absence of
a complete pair. Their provenance is uncertain. No level was back-filled
and the additional change never entered the primary score.

## Every fixed forecast

C applies the same change within an arm. B learns only from the starting
value of the scored endpoint. L uses both lab measurements. P adds age,
BMI, disease duration and recorded sex. All three gradients were fit
on the same 151 people in [SAFE-PAK](https://doi.org/10.17632/9g3bvkyjzw.1).
The mean changes are held fixed over the full target baseline arms.
Only K and its variants use dapagliflozin kinetics.

| MAE | HbA1c D (46) | HbA1c G (49) | Fasting D (46) | Fasting G (49) |
|---|---:|---:|---:|---:|
| Unchanged | 0.898 | 0.910 | 44.65 | 41.65 |
| C, common change | 0.620 | 0.657 | 29.29 | 33.18 |
| B, start only | 0.669 | 0.863 | 18.28 | 29.17 |
| L, two labs | 0.652 | 0.780 | 18.39 | 28.40 |
| P, extended profile | 0.726 | 0.747 | 20.09 | 27.17 |
| K, typical parameters | 0.608 | — | — | — |
| Common weight | 0.607 | — | — | — |
| Integrated random effects | 0.573 | — | — | — |
| Alternative log SD | 0.563 | — | — | — |

D refers to dapagliflozin. G refers to glibenclamide. Both arms used
metformin. Added medication, dose titration and population mix differed
among the source studies. Fasting glucose is in mg/dL. These are
different metrics on different scales.

### What the primary MAE hides

- Both arms' mean HbA1c changes were more negative than predicted.
  The measured means were −0.780 and −0.808 pp compared with C at
  −0.400 in each. In the complete pairs K's bias was +0.380 pp.
  K's improvement in RMSE (0.874 to 0.832) exceeded its improvement
  in MAE. Under the entry restriction 7–9% the MAEs reversed order
  (K 0.560, C 0.551, n = 39). The model's change gradient was too
  small overall, with observed-on-predicted slope 3.46.
- The measured D minus G mean change was +0.028 pp (−0.278 to +0.333),
  close to the near-zero forecast despite both arms being far off.
  Fasting changes were −41.78 and −30.71 mg/dL, a difference of
  −11.07 (−28.29 to +5.57), versus C at −9.41. These intervals use raw
  complete pairs and differ from the publication's adjusted analysis.
- In D, fasting MAE for B minus C was −11.01 mg/dL (−16.26 to −5.92).
  This is mostly shrinkage toward the middle. Their endpoint rank
  correlation with observation is identical at 0.518. B's high change
  correlation of 0.778 can partly reflect mathematical coupling to
  baseline. P minus L worsened MAE by 1.71 mg/dL (+0.47 to +2.98).
  In G, P minus C was −6.01 mg/dL (−12.80 to +0.57). Restricting G to
  complete inputs in the training ranges reversed the apparent gain
  (25.34 versus 23.16 mg/dL, n = 32).
- Integrating the random effects reduced HbA1c MAE by 0.0346 pp
  relative to K. A post-hoc check shifted every K forecast by the
  same −0.0543 pp using the difference in pre-outcome model means.
  The remaining advantage was only −0.0016 pp (−0.0061 to +0.0026).
  Improving an arm mean can easily look like predictive personalization.
- Integrated forecasts put 32.1% below 7% versus 50.0% measured.
  The individual Brier score was 0.224 versus 0.282 at a common probability
  (difference −0.058, −0.137 to +0.023). The nominal central 90% interval
  covered 35/46 (76.1%). Most misses were below the lower bound. Avoid
  treating the model's spread as validated personal uncertainty.

### Stratification can hide individual errors

| Dapagliflozin, change gap in pp | n in each group | Measured | K | P |
|---|---|---:|---:|---:|
| Recorded female minus male | 18 / 28 | −0.269 | −0.019 | −0.253 |
| Age ≥60 minus younger | 22 / 24 | +0.328 | +0.005 | +0.203 |
| Starting HbA1c ≥8 minus lower | 21 / 25 | −0.378 | −0.180 | −0.833 |
| BMI ≥30 minus lower | 23 / 23 | +0.039 | +0.018 | −0.220 |

P approximated the recorded-sex contrast closely in D while worsening
individual MAE and reducing endpoint rank correlation to 0.289. In G
the recorded-sex contrast had the opposite sign (+0.228 observed and
+0.123 predicted by P). These small strata are descriptive. There is
no basis for turning a sex or recruitment label into a drug multiplier.

## Exploratory decomposition and local learning

These questions were asked **after** the locked scores were known.
The bootstrap intervals here and for all secondary endpoints are
descriptive, conditional on fixed fits, and unadjusted for multiplicity.

Fit all 16 subsets of the four additional variables on top of both
labs in the independent training data. Average each predictor's change
in absolute loss across the 24 possible addition orders (Shapley values).
These contributions sum to MAE(P) − MAE(L). They measure model reliance
under refitting, including correlations with other predictors.

| Extra loss | Age | BMI | Duration | Recorded sex |
|---|---:|---:|---:|---:|
| D HbA1c pp | −0.004 | +0.003 | +0.078 | −0.003 |
| G HbA1c pp | −0.005 | +0.002 | −0.029 | −0.002 |
| D fasting mg/dL | +0.24 | +0.93 | +0.46 | +0.07 |
| G fasting mg/dL | −0.08 | −0.05 | −0.96 | −0.13 |

Duration drove much of the deterioration in D for HbA1c, but its
interval spans −0.007 to +0.165 pp. The data are too limited for a
stable feature selection claim.

### Can earlier local cases help?

For each test participant subtract the mean prediction error of everyone
else with paired outcomes in the same arm. This is a leave-one-out
diagnostic of local calibration. It requires outcomes unavailable to
a forecaster opening a new trial and does not give external accuracy.

| MAE | Frozen | Local correction, leave one out |
|---|---:|---:|
| D HbA1c, common | 0.620 | 0.535 |
| D HbA1c, K | 0.608 | 0.480 |
| D HbA1c, integrated | 0.573 | 0.473 |
| G HbA1c, common | 0.657 | 0.572 |
| D fasting, common | 29.29 | 30.85 |
| D fasting, B | 18.28 | 17.86 |
| G fasting, common | 33.18 | 33.71 |
| G fasting, P | 27.17 | 26.23 |

For a uniformly chosen test person and a disjoint random pilot of
m others, expected squared error after correcting by the pilot mean is
(1 + 1/m) times the sample variance of the fixed errors. Center the
errors at their full mean. For two distinct draws the covariance is
−s²/n and for one draw the second moment is (n−1)s²/n, which gives
the identity by expansion. This allows exact evaluation at every m
inside this finite release without choosing favorable splits.

For D with K, the square root of expected MSE at m = 8 is 0.793 pp,
versus frozen RMSE 0.832. For D fasting with B, it is 24.94 mg/dL,
worse than 24.40. Both differ from the leave-one-out **absolute** losses.
These curves condition on a particular sample and are unsuitable as
trial sample-size calculations. A future site should test a prespecified
calibration window followed by an untouched, later cohort.

## Reproduction and rights

Use the [plan's two source files](EXPOSURE_COHORT_ADDENDA_PLAN.md#reproduce)
outside the repository. The second command verifies the original
score file before producing any secondary diagnostics.

```bash
python -m tools.evidence.cohort_addenda_score /data/addenda.zip /data/safe-pak.zip
python -m tools.evidence.cohort_addenda_cases /data/addenda.zip /data/safe-pak.zip
python -m pytest -q tests/test_cohort_addenda*.py tests/test_cohort_dapagliflozin.py
```

Aggregate calculations for noncommercial research on
[ADDENDA-BHS2](https://doi.org/10.25824/REDU/7IB3LY), Sheila Tatsumi
Kimura-Medorima and Andrei Carvalho Sposito, REDU v1, 2026,
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
Model gradients from [SAFE-PAK](https://doi.org/10.17632/9g3bvkyjzw.1),
Aziz Ul Hasan Aamir, Mendeley Data v1, 2022,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The source protocols, transformations, measurement limits and other
credits are in the [plan](EXPOSURE_COHORT_ADDENDA_PLAN.md). No clinical
decisions or drug selections are supported by this analysis.
