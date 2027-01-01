# Do synthetic study populations improve a trial forecast?

[Plan](EXPOSURE_COHORT_PLAN.md) · [Training](EXPOSURE_COHORT_FIT.md) ·
[Predictions frozen in 1d7167a7](EXPOSURE_COHORT_LOCK.md) ·
[Outcome reader](cohort_score.py) · [Scores and all study omissions](cohort_score.json) ·
[Paired glucose checks and case investigations](EXPOSURE_COHORT_GLUCOSE.md) ·
[Withheld fasting measurements](EXPOSURE_COHORT_FASTING.md) ·
[Joint baseline cells](EXPOSURE_COHORT_CELLS.md) ·
[Eligibility rates](EXPOSURE_COHORT_SCREENING.md)

**Matching the trial design reduced average error on these ten historical
studies. The differences are uncertain.** A single calibration offset
made the five later registrations worse. The results concern mean
differences in HbA1c, without identifying a person's treatment effect.

## Primary comparison

Use the difference in published arm changes in HbA1c, in percentage
points (pp). A negative number indicates more lowering in the
empagliflozin arm than in the comparator. A positive residual indicates
the model predicted less lowering than was observed. Use one vote per
study and equal votes for its 10 and 25 mg contrasts when both exist.
The model uses only covariates and baseline targets from the plan.

| Registration | Week | Observed | Predicted | Predicted − observed |
|---|---:|---:|---:|---:|
| [NCT01193218](https://clinicaltrials.gov/study/NCT01193218?tab=results) | 12 | −0.70 / −0.95 | −0.666 / −0.760 | +0.034 / +0.190 |
| [NCT01306214](https://clinicaltrials.gov/study/NCT01306214?tab=results) | 18 | −0.44 / −0.52 | −0.692 / −0.787 | −0.252 / −0.267 |
| [NCT01370005](https://clinicaltrials.gov/study/NCT01370005?tab=results) | 12 | −0.62 / −0.66 | −0.620 / −0.705 | +0.000 / −0.045 |
| [NCT01649297](https://clinicaltrials.gov/study/NCT01649297?tab=results) | 16 | −0.42 / −0.50 | −0.630 / −0.719 | −0.210 / −0.219 |
| [NCT01734785](https://clinicaltrials.gov/study/NCT01734785?tab=results) | 24 | −0.79 / −0.70 | −0.735 / −0.839 | +0.055 / −0.139 |
| [NCT02453555](https://clinicaltrials.gov/study/NCT02453555?tab=results) | 24 | −1.14 / — | −0.731 / — | +0.409 / — |
| [NCT02589639](https://clinicaltrials.gov/study/NCT02589639?tab=results) | 16 | −0.92 / −1.00 | −0.728 / −0.827 | +0.192 / +0.173 |
| [NCT03351478](https://clinicaltrials.gov/study/NCT03351478?tab=results) | 26 | — / −0.50 | — / −0.782 | — / −0.282 |
| [NCT04233801](https://clinicaltrials.gov/study/NCT04233801?tab=results) | 24 | −0.99 / −0.99 | −0.711 / −0.807 | +0.279 / +0.183 |
| [NCT04531462](https://clinicaltrials.gov/study/NCT04531462?tab=results) | 52 | −0.57 / — | −0.571 / — | −0.001 / — |

Cells show 10 / 25 mg historical comparisons. The trials report
means or least squares means under different analyses. The archive
retains arm denominators, units of dispersion, and separate registered
contrast estimates and confidence levels when available. The 16 direct
comparisons and one stepped comparison differ from arm subtraction
by at most 0.01 pp. NCT03351478 has no direct pairwise test between
the selected arms in this field. These counts do not imply independent
arms or identically defined estimands.

| Method | MAE, pp | Bias, pp | RMSE, pp |
|---|---:|---:|---:|
| Matched simulation, primary | 0.181 | +0.011 | 0.219 |
| Fixed −0.71 | 0.203 | +0.021 | 0.234 |
| Reference vector at protocol | 0.208 | +0.076 | 0.250 |
| Unselected survey simulation | 0.209 | +0.077 | 0.251 |
| Screen only | 0.187 | +0.011 | 0.221 |
| Screen plus age and sex | 0.185 | +0.012 | 0.221 |
| Measured FPG directly | 0.174 | −0.049 | 0.212 |
| No random effects | 0.195 | +0.076 | 0.232 |
| Pooled generator | 0.182 | +0.012 | 0.220 |

Against the three planned controls both error metrics improve, and
MAE is lower after every single study omission. In a post hoc bootstrap
resampling whole studies together (20,000 draws), the 2.5–97.5%
difference ranges are −0.059 to +0.014, −0.065 to +0.013 and −0.068
to +0.013 pp. All include zero. These descriptive ranges condition on
the selected registrations. Neither randomization errors nor model
parameter uncertainty are propagated. The measured-FPG sensitivity
has a smaller MAE but more signed bias. Keep the primary specification
until it can be tested separately.

The pooled comparison differs in MAE by only **0.00035 pp**. Modeling
the joint characteristics of US survey strata improved the survey
comparison, but this check cannot establish added predictive value
for race and origin, or validate differences in subgroup treatment
effects. Group labels never enter the response equations.

## Cases and calibration

* In NCT02453555, HbA1c changed by −0.93 pp on combination and
  +0.21 on background. The difference −1.14 is far from −0.731.
  The concurrent background, selection during run-in and unreported
  baseline physiology matter. The summary does not attribute the
  residual to a particular mechanism.
* NCT01306214 and NCT02589639 both involve insulin. In the first, the
  comparator itself declined by 0.50 pp. In the second it changed by
  0.00. The residuals point in opposite directions. Combined therapies,
  titration, population selection and observation methods remain
  unresolved. A universal insulin correction would be hard to defend.
* Seven studies have two fixed amounts. For the difference between
  those amounts, matched MAE is 0.076 pp versus 0.089 for zero
  difference. In NCT01734785 the larger amount had a 0.09 pp smaller
  observed reduction. The mechanistic response is monotone and
  cannot reproduce this ordering for the same simulated people.
* The first five fixed-dose studies give an additive offset of +0.0853
  pp. In the last five, MAE increases from 0.221 to 0.272 and RMSE
  from 0.259 to 0.305. This correction is disabled.
* In the separate stepped study
  [NCT02182830](https://clinicaltrials.gov/study/NCT02182830?tab=results)
  the registered contrast was −0.780 and the model predicted −0.833.
  A change of recruitment weights gives −0.801. The registry does not
  contain a counterfactual population comparison.

## Reproduction and limits

Run `python -m tools.evidence.cohort_score` to replay from archived
aggregate fields, or add `--sources DIRECTORY` to verify all eleven
pinned registries. The [tests](../../tests/test_cohort_score.py)
check changed labels, units, arm subtraction, equal trial weighting and
independence of the calibration offset from later outcomes.

The primary endpoint and development boundary were fixed in public
git before this outcome reader. Registries and related literature were
publicly available. This retrospective selection cannot validate new
molecules, treatment choice, individual responses, long-term disease
outcomes or safety.
