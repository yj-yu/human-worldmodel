# Learning a later concentration from other visits

[Initial comparison](EXPOSURE_COHORT_LEVELS_PLAN.md) · [Scores before adaptation](cohort_levels.json) ·
[Published visits](https://doi.org/10.5061/dryad.brv15dv8j)

**Post hoc analysis plan.** We saw all first scores and the Table 3
checks before this design. In particular the two-observation predictor
gave a 2.06-fold geometric overprediction at 24 h and covered just 8/32
measurements with its nominal central 80% range. One visit had very low
effective Monte Carlo size. The [healthy subject model](https://doi.org/10.3390/ph17040522)
scaled at 6 h had the lowest pooled root mean square log error among the
previous candidates. The primary prediction check failed, unchanged.
This follow-up was designed after seeing that. It cannot be a new
external validation, demonstrate a clinical benefit or justify a dose.

## Protocol

Preserve the [source checks and visit isolation](cohort_levels.py).
Hash of the first aggregate score file
`7e34204663e19ece4e7d186aa58966883fcb723f95550becb76e0ad199ce3a06`.
We know the results from the other group-mean studies below, too.
Use only within-period data for the learning experiment. Never mix
people across sheets, correlate the periods, or train on one period to
predict the same volunteers in the other. The two analyses contain
16 people each, repeated in fixed sequence. Keep every measurement,
including the low-support case. Release only aggregate results and
tests on artificial data. Do not publish individual coefficients,
forecasts, residuals, weights or trained models from the 16 volunteers.

### A. Timing and model mismatch

At 8, 10, 12 and 24 h compare the published plasma arithmetic mean
divided by the 6 h mean for each period against independent *historical*
healthy-adult single-event means. Also compute the ratio of geometric
means for each scored period to show the effect of averaging. Use
published arms described in the [curation](EXPOSURE_CURATED.md) and
[urinary recovery](EXPOSURE_RECOVERY.md) with 10 or 25 mg and exact
6 and 24 h anchors. Include Chen fasted and fed, Li both nominal food
conditions, Macha verapamil reference, Macha shared rifampicin and
probenecid reference averaged once and Seman 10 and 25 mg. Exclude the
23 h breakfast series, studies with ambiguous scale, concomitant drug,
repeated exposure or disease populations. Do not rescale 23 h to 24.
Use existing digest and concentration-unit checks. Report available
schedules and cite their sources. No interpolation. Baseline differences,
dose, digitization and sampling mean these curves cannot set a clinical
threshold.

Within each publication, average log concentration ratios of available
arms. Then average across publications. Anchor this historical shape at
each visit's 6 h observation and score it on the four targets. Hold out
each publication in turn to assess portability on study means separately.
Compare the same shape information with the pre-existing 6 h-scaled
Baron and Jiang models. Separate mean log error from variability and
report how much of the two-observation error comes from 24 h. Check
Monte Carlo stability by recomputing the two-observation error with
65,536 draws at seeds 1245, 4937 and 2103. Do not optimize the seed.

### B. How much would an earlier calibration cohort help?

For each person in each period **leave their full visit out**. Fit a
separate additive offset on log plasma at each target using k *other*
visits in the same period. At evaluation give the held visit only the
allowed early measurements. This simulates a past calibration cohort.
It does not simulate learning from late values as they arrive on a
simultaneously enrolled group. The most important control uses only
the time-specific mean of other people's log concentrations.

For each k = 1,…,15 compute the exact expected squared log error over
all subsets of k visits, without enumerating patients or reporting any
assignments. Given base log predictions p and outcomes y, let d = y−p.
For each held-out visit i, assume uniform sampling without replacement
from the 15 other residuals. The new prediction is pᵢ plus that sample
mean. Its expected loss is

```text
(dᵢ − mean(d excluding i))² + (1/k − 1/15) × sample_variance(d excluding i).
```

Use the unbiased sample variance (divisor 14). Average before taking
the square root. Compare these bases.

* One fixed level for everyone, which becomes the geometric mean of
  the training observations. Same as removing the unchanged prior's
  log bias.
* The 6 h reading with an offset. All fixed curves scaled at 6 h give
  this same corrected prediction, as any fixed time offset cancels.
* The log average of the 2 and 6 h concentrations.
* The original Baron likelihood update with 6 h alone and with both.
* A learned slope in each period at full k only. Ridge regression of
  centered log target on centered log 6 h and, separately, on log 6 h
  plus log(2 h / 6 h). Minimize mean square log error plus 0.01 times
  the squared Euclidean norm of the slopes. Center only on training
  data. No standardization, interaction terms or tuning.

For k = 15 report all four time errors, each period, the mean absolute
error and geometric prediction/observation ratio. Quantify early
information by comparing with assigning each held-out visit another
early reading from the same period while **keeping all held-out late
observations out of training**. For the simple 6 h offset this comparison
uses the mean loss over the other 15 permitted input values, with the
same fitted intercept. Compare calibrated errors to uncalibrated errors.
Report the first k that beats the original 6 h shape estimates in both
periods, if any. It is descriptive and cannot specify a study sample size.

### C. Interval check and interpretation

For a small-sample distribution-free diagnostic use the predicted
interval from the second smallest to second largest of **15** training
log residuals, shifted by the held-out log forecast. Under continuous
exchangeability within period, the held rank is uniform among 16
positions and coverage is 12/16 (75%). This is a rank identity when
computed leave-one-out with a fixed base. Compare width factors and
log interval scores at 75% for fixed level, 6 h offset and the two
likelihood alternatives. Do not sell observed coverage here as a
validation result. Do not apply this interval to a newly fitted slope.
All subsequent reports are conditional and exploratory. A new independent
population with a matching assay and protocol is required for confirmation.
