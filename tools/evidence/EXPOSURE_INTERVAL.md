# First urine, repeated recovery and the limits of extrapolation

[Question and decision rules](EXPOSURE_INTERVAL_PLAN.md) ·
[Forecasts at 92af6d9a](https://github.com/yj-yu/human-worldmodel/commit/92af6d9ac0b00bc7abcac1da2cc4893b0b7c6d6f) ·
[Score and field checks](exposure_interval_score.json) ·
[Outcome reader](exposure_interval_score.py)

**The first-day correction passes the narrow five-group test. Its advantage disappears
on removing the high amounts.** Keep the existing simulation. This small extension
uses public aggregate geometric means from the same studies whose 10 and 25 mg
outcomes we already knew. It gives no clinical estimate for an individual.

## Primary endpoint

Percent of one oral amount recovered unchanged over a repeated 24 h interval.
S transfers the first observed fraction through the template's accumulation ratio.
H additionally matches the shape suggested by the two first plasma areas where available.
Both predict without the repeated AUC. All required paths are feasible.

| Registration | Study mg | Observed | S | H | S error |
|---|---:|---:|---:|---:|---:|
| [1245.4](https://clinicaltrials.gov/study/NCT00558571?tab=results) | 100 | 17.50 | 16.491 | 16.491 | −1.009 |
| [1245.15](https://clinicaltrials.gov/study/NCT00885118?tab=results) | 1 | 21.60 | 18.297 | 17.523 | −3.303 |
| | 5 | 20.30 | 17.815 | 16.883 | −2.485 |
| [1245.2](https://clinicaltrials.gov/study/NCT01924767?tab=results) | 2.5 | 14.80 | 13.361 | 13.086 | −1.439 |
| | 100 | 8.71 | 9.004 | 8.847 | +0.294 |

Groups receive equal weight within study, then each study receives 1/3.
Bias is prediction minus observation. Errors in percentage points.
The factor is exp(mean absolute log ratio), ideal 1.

| Information and approach | MAE | Bias | Factor |
|---|---:|---:|---:|
| Nominal | 3.746 | +2.809 | 1.272 |
| First plasma, original split | 3.159 | +1.429 | 1.238 |
| Copy first urine | 4.072 | −4.072 | 1.305 |
| Other-study increment | 1.830 | +1.565 | 1.137 |
| Other-study ratio | 2.088 | +2.088 | 1.128 |
| Other-study repeated mean | 4.298 | +1.282 | 1.314 |
| Same-study increment | 1.798 | +1.565 | 1.139 |
| Same-study repeated mean | 1.415 | +1.282 | 1.115 |
| S | 1.590 | −1.492 | 1.096 |
| H | 1.894 | −1.848 | 1.115 |
| Ratio of first areas, S fallback | 1.894 | −1.849 | 1.115 |
| Repeated AUC available, original | 2.944 | +1.941 | 1.217 |
| Repeated AUC available, S | 0.893 | −0.893 | 1.058 |

Only the last two use repeated plasma. They estimate remaining error
given later data. The matched plasma shape carries almost the same
information as the scalar area ratio. H fails its improvement rule.
Even S loses on absolute error to the same-study repeated mean.

| Absolute error | S | Original | Other-study increment |
|---|---:|---:|---:|
| Leave 1245.4 out | 1.880 | 3.687 | 1.705 |
| Leave 1245.15 out | 0.938 | 4.332 | 2.520 |
| Leave 1245.2 out | 1.952 | 1.458 | 1.265 |
| Additional groups ≤25 mg only | 2.166 | 1.181 | 1.088 |
| Six previously known groups | 3.115 | 2.493 | 1.023 |

The 100 mg group in 1245.2 has a very low first fraction. S follows it.
The original prediction there is 20.283%, more than twice the measured
8.71%. Omitting this study reverses the main comparison. These small
dependent sets cannot establish a transferable physiological subgroup.

## Half-interval in 1245.2

| Study mg | First observed | First S | First H | Repeated observed | Repeated S | Repeated H |
|---|---:|---:|---:|---:|---:|---:|
| 2.5 | 8.50 | 8.861 | 8.818 | 10.60 | 10.347 | 10.158 |
| 10 | 8.43 | 8.063 | 8.008 | 14.70 | 9.414 | 9.161 |
| 25 | 6.30 | 5.891 | 5.837 | 9.22 | 6.879 | 6.561 |
| 100 | 6.17 | 5.971 | 5.946 | 6.68 | 6.972 | 6.865 |

The first window is reconstructed given its full-day total. First / repeated
MAE is 0.334 / 2.043 for S, 0.357 / 2.206 for H, 4.357 / 4.262 for original,
5.611 / 4.834 nominal and 2.843 / 5.793 for half the first-day total.
The fraction collected by 12 h is better constrained. S predicts the same
time split as original with share MAE 0.038 / 0.033, compared with
0.320 / 0.275 for a 50% split and 0.041 / 0.032 for H. A time split
that generalizes can still accompany a large error in absolute amount.

## Unit, interval and denominator checks

Of 36 checks against available fields, all eight repeated-to-first AUC
ratios agree to within 5%. Four checks outside that tolerance concern
1245.2. At 25 mg the amount implies 8.603% first and 13.563% repeated,
compared with reported 7.38% and 11.40%. Repeated amount / interval AUC
gives 25.63 versus 21.70 mL/min at 25 mg and 14.56 versus 22.20 mL/min
at 100 mg. The first 48 h clearance has no matched 24 h denominator.
1245.4 lacks the paired 24 h areas and separate amounts for these
checks. Aggregate groups, exclusions and measurement windows can differ.
No value was silently repaired. In a post hoc check replacing repeated
targets by converted amounts wherever available, keeping predictions
frozen, S has MAE 1.588, original 3.161 and history 1.834.

Run `python -m tools.evidence.exposure_interval --verify` followed by
`python -m tools.evidence.exposure_interval_score`. Both also accept
`--sources DIRECTORY` for the three digest-pinned NCT JSON records.
The [unit and scoring tests](../../tests/test_exposure_interval_score.py)
reconstruct group weights and check the recorded discrepancies.
