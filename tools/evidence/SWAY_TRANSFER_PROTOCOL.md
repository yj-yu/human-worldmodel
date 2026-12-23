# How much head motion can the head's own history explain?

Follow-up decided after the [first OR comparison](sway_results.json). At 250 ms, mean head error in ten held-out people was 0.722443 mm for the six channels together versus 0.915260 mm for estimating each axis from itself. There were two reasons to challenge this contrast.

1. The joint estimator sees the orthogonal coordinate and has more predictors. We have not isolated which marker sets help or compared with densely sampled head positions.
2. The [source article](https://doi.org/10.7717/peerj.3626) reports a zero-lag fourth-order Butterworth filter at 10 Hz on all marker signals. The project derives its features only from rows up to the forecast origin. The deposited values themselves can depend on later sensor samples. No comparison with these files establishes online sensor accuracy.

This design was written after inspecting the 90 additional filenames, sizes and checksums, before evaluating their contents or fitting new controls. The original [plan](SWAY_PROTOCOL.md), fit and scores stay fixed.

## Transfer to three settings without refitting

Use the ten original test participants and the exact three repeats in each remaining condition from [PDS v1](https://doi.org/10.6084/m9.figshare.4525082.v1). CR has closed eyes on rigid ground, OF has open eyes on foam, CF has closed eyes on foam. All conditions use the same protocol and individuals. This is a within-study test across tasks. The 39 training individuals contribute only their original OR files throughout.

At the time origins specified below predict the head in two dimensions, 250 ms ahead. Compare the original joint estimator against four controls derived from the same training covariance and ridge strength.

- Both head axes with the original six lags.
- Both head axes at **every** lag from 1 through 32 samples within the same window. This stronger comparison is primary. It uses 64 inputs versus 36 in the joint predictor.
- Shoulder and head axes at the original lags.
- Pelvis and head axes at the original lags.

Report the original OR condition separately and do not include it in the follow-up primary average. For each participant average their three new condition-specific RMSEs equally before taking the difference of joint minus dense head. Report the mean paired difference in mm with a 95% participant bootstrap interval and number improving as in the initial analysis. Keep the ten people together when resampling. Report condition means even if the direction reverses. As an additional descriptive check, give the dense **all-channel** version the same 32 lags for each coordinate (192 inputs). Do not use any of these controls to replace the frozen simulation.

## Sensitivity to timing

In each condition, repeat all six estimators at the same target times but end their inputs 100 ms earlier. Shift the prediction horizon to seven samples for a displacement from that earlier position. Use common forecast origins from 34 through 1159 in both timing comparisons so dense inputs never precede the recording. This is a delayed-input sensitivity analysis. It cannot undo the source filter. No result is a measurement of a biological delay, disease or balance control.
