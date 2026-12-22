# Predict the next chest movement from gait and the breathing cue

**Plan after the [long-window comparisons](RHYTHM.md) and before reading any guided chest-belt signal.** The mean guided rate was easier to predict than ventilation. Predicting the timing of the next breath is a separate question. We know the six commands, the earlier results, active coverage, nominal sample rates, and have inspected three guided cue traces and one unpaced belt file to check their formats. This exploratory secondary analysis concerns only movements of a chest belt on repeated treadmill trials. There is no independent registration or validation.

## Measurements and decisions

- Use the same unrestricted AGH v1 source, Molina Arias et al., doi:10.58032/AGH/D5WLM0, CC BY 4.0. Add the 84 guided RespiBAN files. Use only elapsed time and the chest signal `resp`, with rising signal representing inspiration per the dictionary. No acceleration, pulse, Borg ratings, gas measurements or outcomes from other bouts of a held-out person enter the predictions. EXL and belt share the same recorded LSL start in all guided trials. Verify this and the stated 100 and 400 Hz clocks. The belt sample times were reconstructed by the provider. Neither a measurement of phase nor perfect synchrony is guaranteed.
- Predict at each two-second mark from 120 through 236 s inclusive. The horizons are 0.5, 1, **2** and 4 s. Average the belt in trailing intervals (t−0.1,t] on a 10 Hz grid. This defines the actual target, in arbitrary units. Standardize by the mean and population SD of the 300 most recent such intervals through forecast time. Reject coverage with nonfinite history or target, flat history, or an incomplete time span. Missing targets affect evaluation, never the input. No post-cutoff sample, smoothed future cue or per-trial time correction is allowed.
- Take bilateral cadence as the median of the last three seconds of the guidance system's step frequency (every EXL sample, including the current sample, excluding the left boundary). Require at least 90% active, unmuted, non-coasting output with finite positive cadence and the last sample active. Use the prescribed ratio r strides per breath. Set frequency f in Hz to cadence in steps/s divided by 2r. Verify it lies between 0.1 and 1 Hz. Fit sine and cosine of the control phase from the last half second of the logged cue using least squares on cos(2πfu), sin(2πfu) with u≤0 relative to issue. Normalize the two coefficients to unit length. No intercept for the cue. Reject a norm below 0.1.
- Infer current chest position p and quadrature q from the last 60 standardized bins on the same cosine and sine, with an intercept to absorb local drift. Only p and q are carried forward. Here p and q describe oscillator coordinates. Neither denotes pressure, flow, ventilation or lung volume. Use the same estimates in both primary models. With the known current cadence, the no-cue model can predict the rhythm but does not know the guidance **phase**.

## Transition and learning

Let c=(s,d) denote the unit pair from the cue. Forecast both the cue and the chest by the rotation R(h) taking (p,q) to (p cos θ+q sin θ, q cos θ−p sin θ) at θ=2πfh. The **carry** model returns the first component of R(h)(p,q). The **damped** model multiplies this state by exp(−λh). The **driven** model lets the chest state relax toward a phase-shifted scaled version of the cue during the rotation.

```text
α = exp(−λh)
a = a0 + a1 (f−0.35)/0.20
b = b0 + b1 (f−0.35)/0.20
target = (a s + b d, a d − b s)
future chest = R(h) [α (p,q) + (1−α) target]
future cue   = R(h) c
```

The formula is a continuous-time update. Splitting a constant-frequency step must give the same state. The displayed prediction is the first coordinate. Decay is nonnegative and selected separately for each model from {0, 0.025, 0.05, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2} per second. Fit by minimum squared error on the four horizons equally, averaging within a bout, over bouts for each person and then over people. For Driven add 0.001 times the sum of the four squared coefficients to that mean objective. For each decay solve the four-parameter linear system including the penalty. Pick the smallest decay in an exact tie. There is no other tuning. Freeze the fit at issue and make a single open-loop forecast without seeing interim measurements. Report a separate all-participant fit for demonstration.

At each evaluation remove the entire test participant and the assigned ratio for all participants, including data used to select the decay. Report also the person-only exclusion. Include **zero** (the previous 30 s mean), **last** (the last bin), Carry, Damped and Driven. Compute a diagnostic with the cue rotated half a cycle in Driven while preserving gait, chest state and all trained parameters. It is a model sensitivity test.

As a separate test, personalize the phase target with the guided **60–115 s** history only. Use 10 Hz bin ends in that interval with the same cue reconstruction and activity rules. Require at least 45 s retained. Standardize those belt bins together, fit [s,d,1] to those readings by unpenalized least squares, keep only the first two coefficients as constant a,b for that trial, and select a decay on the training people and ratios only. Never use a belt sample after 115 s to calibrate this relation. Compare this forecast with Driven and Carry on common cases. This tests updating from earlier in the same bout.

## Analysis

Primary result is **Driven minus Damped** mean absolute prediction error at two seconds in units of the past 30 s belt SD. Negative favors Driven. Average first over common forecast errors per bout, then bouts per participant and finally participants equally. Report absolute errors and RMSE (square root after aggregating squared errors), the main contrasts at all horizons, counts, and contrasts on interior versus endpoint ratios. Require 45 of 59 potential origins per trial at each reported horizon and ≥10 contributing people. Pair predictions before averaging. Use the same participant resampling as [the first study](RHYTHM_PROTOCOL.md) with 10,000 draws and seed 72319, holding fitted models fixed. Report omission ranges of the estimated mean difference and counts of people improving. No multiplicity adjustment.

Verify selected fits by independent augmented least squares, invariance to later changes in raw measurements, split-step rotation and browser agreement. Report failures and departures. A change in commanded rate within a bout, instantaneous motion of lungs or individual lobes, the relationship of belt amplitude to tidal volume, and transfer to new speed, device or day have not been tested. Use the belt model for timing only. The separate ventilation analysis retains its own clock and limitations.
