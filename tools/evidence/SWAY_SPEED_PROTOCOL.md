# Can a minute of steady standing help forecast a change of task?

Analysis plan after the [four-task animation check](sway_surface_score.json) at [6cf336d](https://github.com/yj-yu/human-worldmodel/commit/6cf336d). The PDS test groups and aggregate task speeds are already known. The Delft positions have previously been analysed for short-horizon prediction. No model relating one person's open-eye speed to their closed-eye speed has been fitted or scored in this project. This is an exploratory, versioned follow-up with familiar data and a separate laboratory. There is no external registration.

## The prediction

A person stands on firm ground, eyes open. The only numerical input about that person is mean horizontal head speed during their first such minute. What mean speed would we expect in a *different* task? A recording's number gives the replicate order within its condition. We do not assume that one experimental task preceded the other in wall time. The question is cross-task prediction, with no claim about causality or the response immediately after a transition.

Use the [PDS training and test split](SWAY_PROTOCOL.md), the [additional conditions](SWAY_TRANSFER_PROTOCOL.md), the four marker exclusions in [the training archive](sway_surface_data.py), and [the Delft processing rules](SWAY_EXTERNAL_PROTOCOL.md). Follow the existing 20 Hz block protocol. A speed is total two-dimensional centroid distance divided by the duration of the contributing steps in seconds. Never bridge a trial boundary or gap. No other sensors, demographics, clinical variables or participant identifiers enter a prediction.

### Development and PDS transfer

Fit on the 38 PDS training participants with at least one complete record per task. For each, take the first 60 s eyes-open, rigid recording (OR1) as the input. The three targets are that person's mean trial speeds for CR (eyes closed on rigid ground), OF (open on foam) and CF (closed on foam). Pool all eligible repetitions of each task. Apply the frozen predictions to the ten original test participants. The designated PDS comparison is CF, the largest task change. CR and OF are secondary.

### Transfer to TU Delft

Use the preferred-standing recordings only. For each participant, take the first 1,200 blocks of the first eligible V trial in ascending trial number. Require at least 1,100 valid adjacent pairs, otherwise try the next eligible V trial. The target is the mean speed over all available preferred-standing NV trials, pooling by valid step. Require at least 1,100 steps overall. No target-task sample may enter the inputs or the prediction. Keep all qualifying people. The designated external comparison uses the frozen PDS OR1 → CR regression. If fewer than five participants qualify in any evaluation, report only descriptive results for it.

## Models and endpoints

Convert the input and each target speed to natural logs with reference unit 1 mm/s. Fit ordinary least squares with intercept separately for each target, one vote per training participant. Do not rescale, refit or truncate any prediction at evaluation. Compare these four methods.

- **Population** predicts the training mean log target speed.
- **Regression** uses the log input, with both coefficients estimated in development.
- **Ratio** adds the training mean log change to the log input, fixing the slope at one.
- **Persistence** predicts the observed input unchanged.

The primary contrast in each dataset is **regression minus population in mean squared log error**. Compute the difference in squared errors for each person, then average. A negative value favours regression. Report the two-sided 95% percentile interval from 20,000 resamples of participants, NumPy default RNG seed 3626. Count people with smaller absolute log errors. Give median change and leave-one-out means of the paired difference as influence checks. Provide RMS log error and mean absolute error in mm/s (exponentiate each forecast without a bias adjustment). Report every control, including comparisons of the regression with the ratio and persistence. Do not conflate success against a constant with success against either stronger control.

The two designated tests target distinct task changes. Intervals are descriptive without multiplicity adjustment or training uncertainty. Neither laboratory can establish a personal response for the apartment user. The strength and direction may depend on the capture equipment, protocol, preprocessing or transient motion. We will retain the original uncalibrated virtual person regardless of outcome. Synthetic population draws and any post-hoc modifications will be evaluated separately from the cross-task forecasts.
