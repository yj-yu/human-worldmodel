# Transfer to a different oral challenge trial

Before viewing the curves in the supplementary information of
[PMID 36918550](https://doi.org/10.1038/s41467-023-36946-7),
[registration NCT03790839](https://clinicaltrials.gov/study/NCT03790839).
The design, timing, sample counts from its caption, and some iAUC
summaries have been seen. This retrospective external test uses its
time-resolved glucose **means**. The previous
[three-period analysis](EXPOSURE_DELAY_PLAN.md) used **medians**.

## Development and scoring

* Use the precise archived early fits in `4a15aa40` for development.
  The delay with a sustained input failed in the third period.
  Combine both delayed responses as a convex average of forecasts.
  Estimate the one weight w on sustained (1−w on gamma) minimizing
  summed squared error on the nine late comparisons of that source
  study. Restrict to [0,1]. The resulting w = 0.6022417895.
  It is shared across all groups, times and treatments. No additional
  endpoint from the target paper may change it.
* Apply the four previous two-parameter fits, mixture, a fixed
  50:50 blend and the 120-min hold. No empagliflozin in any arm of
  this separate trial. Keep the no-drug renal term. Sitagliptin
  and dorzagliatin are present according to the trial schedule.
  This is a conditional response forecast with an early observed
  window. It cannot infer a treatment effect before seeing glucose.
* For all three periods of Supplementary Figure S3a, read baseline,
  30, 60, 90 and 120 min, then evaluate against 150, 180 and 240 min.
  Use all unambiguously identified means, preserve coordinates and
  axis calibration. For any group missing early markers do not fit.
  Read units independently from the old study. Do not reconstruct
  values from AUCs. The iAUC analysis population can differ from
  the figure. Compare the incremental area of digitized means to
  published summaries as a diagnostic.
* Keep forecasts separate from scoring. Record MAE in mg/dL,
  signed errors and pooled bias, weighting groups and times equally.
  To claim an advantage, the learned mixture must beat gamma without
  delay and the hold within every group and beat each of its two
  components on pooled MAE. Also report the comparison with 50:50.
  For an improvement due specifically to learning the weight, require
  lower pooled MAE than 50:50. Do not promote an alternative in case
  of failure.
* Perturb one early reading at a time ±3 vertical pixels and refit
  the affected group. Check the directions of all comparisons. Vary
  each late reading independently by ±3 pixels and give bounds on the
  paired MAE difference using the same shifted outcome for both
  predictions. No figure redistribution or participant-level records.
  This is one external study with repeated periods and overlapping
  investigators, not nine independent trials.
