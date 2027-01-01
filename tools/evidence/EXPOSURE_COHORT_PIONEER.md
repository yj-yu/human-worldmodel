# A closer mean and less accurate response rates in PIONEER 2

[Bilingual research draft](../../docs/research/trial-pioneer.html) ·
[Plan and forecasts fixed before scoring](https://github.com/yj-yu/human-worldmodel/commit/024334c65c8b61b70b018334d68a5bf4ac1d1ff8) ·
[Plan](EXPOSURE_COHORT_PIONEER_PLAN.md) · [Inputs](cohort_pioneer_baselines.json) ·
[Predictions](cohort_pioneer_lock.json) · [Observation audit](cohort_pioneer_outcomes.json) ·
[Errors](cohort_pioneer_score.json) · [Post hoc analyses](cohort_pioneer_diagnostics.json)

The correction trained on [SAFE-PAK](EXPOSURE_COHORT_SAFEPAK.md) in
Pakistan reduced the error of an external trial's 26-week mean HbA1c
change by **0.026 percentage points (pp)**. Its mean absolute error
(MAE) across four target rates rose from **2.97 to 11.37 pp**.
Subgroup errors at 52 weeks also increased. A different assumption
about the missing baseline characteristics reversed the modest
improvement on the mean.

This is one retrospective check using public aggregates. It cannot
measure prediction errors for individual participants or establish
benefit or harm from a drug. No personal or treatment decisions.
Keep the learned correction separate from the main simulation.

## Clinical question and design

[Rodbard et al.](https://doi.org/10.2337/dc19-0883) compared oral
semaglutide and empagliflozin in adults on metformin. We used the
empagliflozin arm only (410 people in the full analysis set).
The primary question here is the accuracy of an absolute change in
one arm. We cannot subtract usual care from it. Neither method predicts
semaglutide. Both omit medication adjustments and discontinuation.

The scheduled model applies daily 10 mg through eight weeks and 25 mg
thereafter. The [protocol](https://cdn.clinicaltrials.gov/large-docs/28/NCT02863328/Prot_000.pdf)
allowed changes conditional on tolerance and renal function. The
[simulation](../../src/human_worldmodel/trials/pioneer.py) carries
the state across periods. The correction adds a residual change learned
at week 24 of another trial. Its coefficients were fixed. It assumes
that trial's drift carries to weeks 26 and 52. We used no follow-up
visits in the predictors.

## Prespecified primary score

[NCT02863328](https://clinicaltrials.gov/study/NCT02863328?tab=results)
reports means among participants with data and standard deviations
(SD) of changes. The first row was primary. S means scheduled. C adds
the learned offset. Errors are predictions minus observations. The
unit for all changes and errors below is pp of HbA1c.

<!-- visit -->
| Week and period | n | Change | SD | S | C | Error S | Error C |
|---|---:|---:|---:|---:|---:|---:|---:|
| 26 in trial | 395 | −0.9 | 0.9 | −0.671 | −0.697 | +0.229 | +0.203 |
| 26 on treatment | 378 | −0.9 | 0.9 | −0.671 | −0.697 | +0.229 | +0.203 |
| 52 in trial | 382 | −0.9 | 1.0 | −0.672 | −0.698 | +0.228 | +0.202 |

We obtained the same −0.026 pp difference in absolute errors over the
full rounding range [−0.95, −0.85] and over the approximate interval
for the measured mean [−0.989, −0.811]. Both forecasts lie on the same
side of both intervals. As a consequence the error difference equals
the distance between forecasts with a minus sign. This says little
about other studies. These intervals hold the predictions fixed. They
omit model uncertainty, source selection, incomplete visits and choice
of balancing margins. The 26-week restricted period excludes rescue
and observations off treatment. The other rows use in-trial data.

The registry labels outcome 2 as percent. The endpoint is change in
HbA1c percentage units. We used pp and the reported SD field. We kept
a redundant lowerLimit field equal to the SD in the audit. It cannot
serve as a confidence limit. The full analysis set counts each person
once despite a duplicate randomization described by the source.

### Fasting glucose

The registry changes of −2.08 mmol/L (391 people at week 26) and
−2.14 mmol/L (378 at week 52) correspond to −37.47 and −38.55 mg/dL.
Our model predicted −25.97 mg/dL at both times. Its signed errors
were +11.50 and +12.58 mg/dL. The HbA1c correction has no effect
on the simulated fasting change. No comparison to measured plasma
drug concentration is available here.

## Prespecified secondary scores

### Response rates

Use the yes and no counts in outcomes 23 and 24. Weeks 26 and 52
include follow-up after rescue or stopping where observed. We compare
descriptive rates and use a fixed normal residual SD of 0.60 pp for
predictions. All four observations use the same trial. The range
counts every missing measurement as failure or success among 410.

<!-- rate -->
| Week | HbA1c | Reached / measured | Observed % | S % | C % | Missing-data range % |
|---|---|---:|---:|---:|---:|---:|
| 26 | &lt;7% | 158 / 395 | 40.00 | 37.91 | 28.53 | 38.54 to 42.20 |
| 26 | ≤6.5% | 68 / 395 | 17.22 | 19.43 | 9.78 | 16.59 to 20.24 |
| 52 | &lt;7% | 165 / 382 | 43.19 | 37.92 | 28.54 | 40.24 to 47.07 |
| 52 | ≤6.5% | 83 / 382 | 21.73 | 19.44 | 9.79 | 20.24 to 27.07 |

The corrected prediction lies below the missing-data range in all four
cells. The uncorrected prediction falls within it for the 6.5% endpoint
at week 26. The two cutoffs overlap. Four cells are not four independent
samples.

### End of treatment

[Aroda et al.](https://doi.org/10.1111/dom.14710) used a repeated-measures
analysis on treatment without rescue. Their week 52 estimates have a
different interpretation from the in-trial means above. To construct
each synthetic subgroup we used the reported clinical band where
defined and the mean age, duration, starting HbA1c and body weight
pooled across both treatments in Table 1. No race or ethnicity label
from the trial enters any prediction or selects a US survey stratum.
The US survey contributes an assumed joint distribution of unreported
covariates. Many different populations fit the same margins.

The first comparison averages absolute errors in each partition. To
compare shapes, subtract each method's unweighted mean over the
partition from that method's forecasts and do the same for observed
changes. The flat model predicts no differences after centering.

<!-- families -->
| Partition | MAE S | MAE C | Centered S | Centered C | Flat |
|---|---:|---:|---:|---:|---:|
| Age | 0.231 | 0.532 | 0.238 | 0.547 | 0.133 |
| Race | 0.238 | 0.304 | 0.209 | 0.322 | 0.200 |
| Ethnicity | 0.150 | 0.064 | 0.033 | 0.033 | 0.050 |
| BMI | 0.222 | 0.084 | 0.222 | 0.097 | 0.200 |
| Duration | 0.125 | 0.223 | 0.099 | 0.188 | 0.111 |
| HbA1c | 0.333 | 0.389 | 0.251 | 0.403 | 0.311 |

Giving each partition the same weight, MAE rose from 0.217 to 0.266 pp.
Centered MAE was 0.175 for S, 0.265 for C and 0.168 for a flat profile.
Both models failed to beat flat on this measure. There is no new
independent sample in splitting the same study six ways.

<!-- cells -->
| Fig. | Partition | Group | Baseline n | Observed | S | C | Error S | Error C |
|---|---|---|---:|---:|---:|---:|---:|---:|
| 1A | Age | &lt;45 years | 44 | −0.5 | −0.877 | −1.444 | −0.377 | −0.944 |
| 1A | Age | ≥45–&lt;65 years | 256 | −0.8 | −0.693 | −0.839 | +0.107 | −0.039 |
| 1A | Age | ≥65 years | 110 | −0.8 | −0.592 | −0.187 | +0.208 | +0.613 |
| S3A | Race | White | 353 | −0.8 | −0.683 | −0.691 | +0.117 | +0.109 |
| S3A | Race | Black/AA | 33 | −0.5 | −0.729 | −1.036 | −0.229 | −0.536 |
| S3A | Race | Asian | 21 | −1.1 | −0.731 | −0.831 | +0.369 | +0.269 |
| S4A | Ethnicity | Hispanic/Latino | 108 | −0.9 | −0.718 | −0.869 | +0.182 | +0.031 |
| S4A | Ethnicity | Non‐Hispanic/Latino | 302 | −0.8 | −0.683 | −0.702 | +0.117 | +0.098 |
| 2A | Duration | &lt;5 years | 168 | −0.8 | −0.698 | −0.980 | +0.102 | −0.180 |
| 2A | Duration | ≥5–&lt;10 years | 130 | −0.9 | −0.695 | −0.704 | +0.205 | +0.196 |
| 2A | Duration | ≥10 years | 112 | −0.6 | −0.669 | −0.308 | −0.069 | +0.292 |
| S11A | BMI | &lt;25 kg/m² | 23 | −0.4 | −0.756 | −0.620 | −0.356 | −0.220 |
| S11A | BMI | ≥25–&lt;30 kg/m² | 117 | −0.6 | −0.682 | −0.573 | −0.082 | +0.027 |
| S11A | BMI | ≥30–&lt;35 kg/m² | 139 | −0.8 | −0.681 | −0.788 | +0.119 | +0.012 |
| S11A | BMI | ≥35 kg/m² | 131 | −1.0 | −0.667 | −0.923 | +0.333 | +0.077 |
| 3A | HbA1c | ≤8% | 229 | −0.5 | −0.629 | −0.085 | −0.129 | +0.415 |
| 3A | HbA1c | >8–≤9% | 105 | −1.0 | −0.722 | −1.036 | +0.278 | −0.036 |
| 3A | HbA1c | >9% | 76 | −1.4 | −0.808 | −2.117 | +0.592 | −0.717 |

The trial's categories reflect the language of the source. Labels
and counts do not identify biological differences between groups.
The number in each plot is a baseline count. Subgroup-specific
numbers actually measured at week 52 are unavailable here. The small
cells, especially those with 21, 23 or 33 participants at baseline,
warrant particular caution. Differences in adjusted estimates in one
arm cannot establish treatment-effect modification.

### Reading the figures

The [reader](cohort_pioneer_outcomes.py) checks the printed changes
for figures 1A, 2A and 3A against embedded PDF text and checks the
file hashes and caption mapping for S3A, S4A and S11A. We manually
read the nine supplementary labels for the empagliflozin arm and
checked numeric magnitudes with OCR. Some OCR reads dropped the
minus sign or decimal point. Check the source before publication.
Bar heights were never used. S2, S7, S8, S10, S13 and S16 report odds
ratios and no arm-specific percentages for these cells.

Table 1 and the methods use ≤8%, above 8 through 9%, and above 9%.
Figure 3 labels the boundaries as below 8%, 8 to below 9%, and ≥9%.
The sums of baseline counts across arms match the Table 1 rows
(457, 211, 153). We retained the original Table 1 definitions and
paired the rows in printed order. Assignment of participants exactly
at 8% or 9% cannot be recovered. In the race partition three of
410 people in this arm fall outside the three displayed categories.
Table 1 omits one BMI value across both arms. Source figures are
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
This report independently tabulates numerical results.

### Other prespecified methods

The first error is for the registry's week 26 mean. Target MAE is
over two visits and two cutoffs. The last two columns are equal
averages over the six partitions. The two fits on 116 remove SAFE-PAK
participants with all 18 lab fields repeated. The common shift uses
the average change simulated for 214 eligible profiles in SAFE-PAK.

<!-- fits -->
| Method | 26-week forecast | Absolute error | Target MAE | 52-week MAE | Centered |
|---|---:|---:|---:|---:|---:|
| Scheduled | −0.671 | 0.229 | 2.97 | 0.217 | 0.175 |
| Corrected | −0.697 | 0.203 | 11.37 | 0.266 | 0.265 |
| Full ridge | −0.613 | 0.287 | 14.84 | 0.281 | 0.235 |
| HbA1c plus arm | −0.733 | 0.167 | 12.79 | 0.213 | 0.216 |
| Common shift | −0.610 | 0.290 | 3.47 | 0.243 | 0.168 |
| Stay at 10 | −0.586 | 0.314 | 4.73 | 0.252 | 0.174 |
| Corrected (116) | −0.720 | 0.180 | 8.07 | 0.303 | 0.294 |
| Ridge (116) | −0.645 | 0.255 | 11.48 | 0.309 | 0.272 |

### Sensitivity to the virtual cohort

The first two errors are signed, for week 26. D is the difference
in absolute errors (C minus S). The last two columns are MAEs of the
target rates. The primary comparison does not use these alternatives.

<!-- designs -->
| Setting | Error S | Error C | D | Target MAE S | Target MAE C |
|---|---:|---:|---:|---:|---:|
| Means only | +0.228 | +0.202 | −0.026 | 3.87 | 11.38 |
| Registry only | +0.221 | +0.350 | +0.129 | 2.80 | 14.90 |
| Direct FPG | +0.138 | +0.112 | −0.026 | 1.92 | 6.75 |
| Random effects | +0.154 | +0.128 | −0.026 | 2.46 | 6.47 |
| Second seed | +0.229 | +0.203 | −0.026 | 2.97 | 11.40 |
| Pooled generator | +0.229 | +0.203 | −0.027 | 2.98 | 11.39 |

Holding female share at 201/410 within each subgroup resulted in
MAEs of 0.219 (S) and 0.266 (C). Standardizing to a common baseline
HbA1c with a synthetic slope per partition gave 0.191 and 0.213
over the five partitions other than HbA1c. This does not reproduce
the repeated-measures analysis or regional composition. The separate
sex-specific simulation summaries have no matching measured endpoints
in these figures.

## Post hoc error analysis

These calculations followed inspection of the outcomes. They explain
the model's outputs and cannot identify clinical mechanisms.

### A small shift in the mean hid a large change in dispersion

The predicted 26-week HbA1c values were much closer to one another
after correction. For baseline B and modeled change T,

    Var(B + T) = Var(B) + Var(T) + 2 Cov(B, T).

The SD of T rose from 0.202 to 0.856 pp. Covariance with B moved from
−0.060 to −0.703 pp². This reduced the SD of B + T from 0.853 to 0.368 pp.
Adding the common residual gives SDs of 1.043 and 0.704 pp. No endpoint
SD can be recovered by simply equating the measured SD of changes with
the SD of final HbA1c. We observed two rates. They do not identify a
unique distribution.

To separate two components, exchange the mean and the centered shape
of the two model distributions. Keep the same people, weights and
assumed residual. Average each component's contribution over both
orders of exchange. The first four values are modeled percentages.
Contributions and net changes are in pp of the rate.

<!-- paths -->
| Cutoff | S | Mean alone | Shape alone | C | Mean | Shape | Net |
|---|---:|---:|---:|---:|---:|---:|---:|
| &lt;7% | 37.91 | 38.92 | 27.26 | 28.53 | +1.14 | −10.52 | −9.38 |
| ≤6.5% | 19.43 | 20.29 | 9.14 | 9.78 | +0.75 | −10.39 | −9.65 |

### Why the improvement changed sign

Relying only on the registry removed the duration and weight targets.
Mean synthetic duration then rose from 7.414 to 10.706 years. The
linear coefficient on duration contributed +0.155 pp to the +0.147
pp movement in the corrected forecast. Changes in the other terms
partially offset this. The resulting difference in absolute errors
favored S by 0.129 pp. The 0.026 pp primary gain was sensitive to the
available baseline summaries.

The first minus last age band contrast was +0.300 pp as reported,
−0.285 pp simulated and −1.257 pp after correction. The added terms
included −0.417 pp from initial HbA1c, −0.315 from duration and −0.191
from age itself. Each term multiplies the difference of feature means
by its coefficient, adjusting the baseline slope by −1 when converting
to change. This decomposition concerns the correction only. The
simulation itself depends on more than one covariate.

### Could rounding explain the higher subgroup errors?

Allow each printed change to vary independently by ±0.05 pp. The
range of the equal-partition MAE difference C minus S was +0.017
to +0.093 pp. The range for centered MAE was +0.048 to +0.128 pp.
These are rounding bounds, not confidence intervals. For centered
errors we enumerate vertices where interval faces and zero-residual
planes meet. Between them the difference is affine. This calculation
allows independent rounding within and between partitions. It omits
sampling variability, uncertain baseline margins, transcription
errors, endpoint definitions and error in the US cohort model.

## Reproduction

Run the [baseline audit](EXPOSURE_COHORT_PIONEER_PLAN.md#reproduction)
first. To verify all reported outcomes against the pinned public files,
install PyMuPDF in the isolated research environment and run

```sh
python -m tools.evidence.cohort_pioneer_outcomes "$FOLDER"
```

The remaining steps use frozen results and synthetic draws offline.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m tools.evidence.cohort_pioneer_score
python -m tools.evidence.cohort_pioneer_diagnostics
python -m tools.evidence.cohort_pioneer_tables
python -m tools.evidence.cohort_pioneer_tables --csv > pioneer-summary.csv
python -m tools.evidence.cohort_pioneer_browser
python -m tools.evidence.cohort_pioneer_paper --check
python -m pytest -q tests/test_cohort_pioneer*.py tests/test_cohort_browser.py
```
