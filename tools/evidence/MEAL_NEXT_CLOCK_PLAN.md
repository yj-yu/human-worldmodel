# Sensitivity to the measurement clock

## Status and motivation

This is a follow-up to the [one-step analysis plan](MEAL_NEXT_PLAN.md).
We have already seen the new Duke and Shanghai comparisons. The Shanghai
sensor benefit over holding the last value diminished or reversed when
scoring exactly the same predictions against capillary entries in the
same row. The transfer result SHA-256 is
`d1d4aff391b9e881379657fa4c6a275c1f37b39b5ff2f2503abecdb954b500aa`.
The source [paper](https://doi.org/10.1038/s41597-023-01940-7) reports
a FreeStyle Libre H reading every 15 minutes. The Date field records the
CGM time. We cannot establish the exact time of the meter check.

We are specifying the following secondary checks after those findings
and before running them. They cannot change the primary test, its
conclusion or the UI decision. We have studied the Bath cohort on
[previous questions](FRUIT_TRANSFER.md), including the device discrepancy.

## Clock and stability checks

- Repeat the Shanghai comparison using a second extraction of the
  forecast windows from the verified workbook columns and an alternative
  numerical solution for the local ridge regression. Align by original
  timestamps, without linking visits. Check the released counts and MAE.
- Keep a common subset of meter times s for which the consecutive forecasts
  targeting s−15, s and s+15 minutes are available in the same recording.
  Score each against the same meter at s and against its own CGM target.
  Report the difference between local and carry-forward MAE for each.
  Positive and negative offsets are retrospective alignment diagnostics.
  The last forecast can see the CGM at s. This cannot establish the true
  clock, adjust the original result or justify forecasting blood glucose.
- For each original same-row comparison show the range of contrasts after
  deleting one participant. Use the same analysis for local versus hold
  and local versus population in the primary Duke set. Estimate the two
  device effects and their difference within person before averaging.
- The two sources differ in sampling, population and clinical context.
  For Duke, the Shanghai groups and Brno check the lower and upper bounds
  of the per-person average error contrast across all observations after
  deleting one person. Use the already held-out predictions where relevant.
  The Brno check keeps the original fold predictions unchanged.

## Another set of simultaneous measurements

Use Javier Gonzalez, [Mendeley Data v1](https://doi.org/10.17632/3m82byt9s3.1),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), as described by
[Hutchins et al.](https://doi.org/10.1016/j.ajcnut.2025.02.024).
Use the existing reader, unit conversion and seven conditions. Score
at +30, +45, +60, +90, +120 minutes. These are the post-dose capillary
times from the earlier paper with two previous quarter-hour CGM values.
The sensor at the target and its corresponding capillary mean are outcomes.

This workbook lacks the complete prior day needed for adaptation.
Use the earlier plan's fixed half-trend and carry-forward rules, which
also had different MAE gains for the two Shanghai measures. Do not
retune, manufacture a prior day or train in Bath. Compare half-trend
minus hold for CGM, for capillary readings and the latter minus the former,
aggregating all five times and seven meals per person. This tests the
dependence on the target instrument for a simple comparator, separate
from the question about the learned method. Use the same 10,000 paired
draws of participants with seed 80719 throughout, and no pooled
cross-study test. No causal or clinical interpretation is intended.
