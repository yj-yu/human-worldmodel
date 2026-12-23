# Can the first 20 seconds guide a combination of two forecasters?

Exploratory follow-up after [the preferred-stance replication](sway_external.json) at [4fa5286](https://github.com/yj-yu/human-worldmodel/commit/4fa5286). We observed a reversal of the eyes-open mean comparison at TU Delft with substantial differences among participants. The joint predictor improved seven of 13 people and made some larger errors. This motivates the question below. The following is a versioned repository plan with no external registration. We have inspected names, archive metadata, one five-line TRC header and the source paper, but have not inspected numerical observations or model scores from prescribed targets.

## Held-back task

Use the same [TU Delft deposit](https://doi.org/10.34894/rawehm) and [experiment](https://doi.org/10.1371/journal.pcbi.1013522). The 13 participants are already known from the preferred-stance test. The new question concerns two-minute trials in which a screen displayed the location of a target for the centre of pressure. These are new tasks from the same study and people. No new claim of external replication follows from this analysis.

Select the 152 files matching `^S[0-9]{2}_T[0-9]{2}_(?:target)?_(-2|0|2|4|6|10)_mkr[.]trc$`. These six labels are the prescribed target levels in the archive. Omit nonstandard variants (−3, repetition, no EMG). Apply the same source checks, first-second orientation, missing marker, unit, frame, and window rules as the [external plan](SWAY_EXTERNAL_PROTOCOL.md), including the common complete windows. State all exclusions. Scores will not affect eligibility.

## Forecasters at each time

Use the PDS estimates frozen before any Delft scoring. Let H be both head axes with 32 lags. Let J be all three points using six lags. At t, predict both head coordinates at t+5 (250 ms, no extra delay). Define D = J − H and y as the observed future head position. The combined estimate is H + aD. Fit one coefficient per trial from all eligible forecast origins t ≥ 34 with t+5 < 400 in that recording. Use mm for both axes and all weights.

```text
a = clip(sum D · (y − H) / sum D · D, 0, 1)
```

If the denominator is below 10⁻¹² mm² set a = 0.5. Fix a after this prefix. Do not update it as the trial continues. Require at least 180 prefix origins. Score all valid t ≥ 434 with t+5 < N. Require at least 1,000 scoring origins per trial. Even the earliest scored history starts after the latest calibration target. No future data or annotations of how the trial ends enter either prediction. As before, upstream motion capture and gap filling may use later raw frames.

## Primary and secondary comparisons

The primary difference is **20 s combination minus a fixed equal-weight combination** in mm of 2D head RMSE. This is a stronger test of new information than a comparison against whichever uncombined method seems weaker. A negative difference favours calibration. Pool squared distances over the scoring frames and repetitions of each person and target, take a square root, average the six target RMSEs equally within a person, then weight people equally. Require a valid trial at all six targets for the primary analysis. Report coverage for all targets and all eligible recordings, including people missing a target. No imputation or switching endpoint. If fewer than five people have every target, report coverage and descriptive results only.

Report the mean paired difference, 95% percentile interval from 20,000 paired resamples of people (NumPy default RNG seed 3626), median, how many improved and a two-sided exact sign test excluding ties. Also report the direction of each target-specific mean contrast. Give the median, quartiles, and frequency of boundary choices across the primary trial coefficients.

Secondary controls on the same suffixes include H, J, and choosing H or J by the smaller prefix sum of squares (0.5 for ties). Another baseline uses the same scalar fit pooled over both **preferred** eyes-open and eyes-closed recordings from the other twelve people, without this person's preferred or target data. The final baseline fits the scalar on the same person's two preferred conditions, without target data. These longer calibrations use all eligible origins, pooled by origin. The methods have different information requirements. Report every result, including an inconclusive or adverse primary comparison, and retain the frozen apartment estimator. No multiple-comparison claim will be made from secondary comparisons.
