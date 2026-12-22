# Can a short movement response correct the pulse curve?

[Observed timing study](MOTION_ORDER.md) · [Sensor model](ARRIVAL.md) · [Inputs and caveats](MOTION_ORDER_PROTOCOL.md)

## Decision made before fitting the correction

The [first analysis](https://github.com/yj-yu/human-worldmodel/commit/36d9df92346a50adab81f36b1c9a5fe199a3aeca) found a recurrent model with smaller absolute errors than a three-lag linear model but worse centered squared errors. These are already examined cohorts. This is an exploratory development test specified after those results and before scoring this correction. Even the added hours come from the same people. We do not have independent clinical validation or a prospective trial.

Test a linear correction of **the recurrent model's residuals** in a broader set of hours. Use only the current and two preceding five-minute motion rows. No feature of the correction at a given time may use later activity. In particular, do not compute a schedule mean when making a prediction. If walking begins in twenty minutes, the correction due to that walk must be exactly zero up to then. A correction is applied to the issued pulse prediction alone. It never feeds back as a measurement, changes the glucose trajectory or changes the transition weights.

## Test and calibration data

1. Begin with the same clock and eligibility as [the timing experiment](MOTION_ORDER_PROTOCOL.md) through complete pulse history requirements, pulse outcomes, step availability, awake filter and non-overlapping actions. Extend beyond the duration and displacement restrictions. Require **any positive activity** in the previous two bins or the coming hour. A completely inactive input over that span gives exactly zero correction and contributes no information about the correction weights. Keep all remaining hours, including constant activity. Record whether the original timing experiment selected each hour.
2. Use the same frozen weights, two-hour input and no future readings. The primary site is Brno. For test group `k` use the recurrent fit trained without groups `k` and `(k+1)%7`. Fit the correction only on the latter, previously excluded calibration group, using **that same frozen fit** to get residuals. Verify disjoint training, correction and test participants. A missing calibration group gives a zero correction. Do not select settings using test errors.
3. For HUPA-UCM, keep the frozen all-Brno recurrent model. For its correction, pool the Brno **held-out** residuals, one forecast per hour from its person's test group. This mismatch between the models generating residuals and the all-Brno model is a transfer limitation. The step proxy remains unchanged. No HUPA label enters fitting. Never pool sites for scoring.

## Estimator

For each of 12 bins concatenate walk, run, cycle, strength, other for lags 0, 1 and 2 in that order. Let `r` be observed pulse minus forecast, `X` the 12 × 15 matrix and `C` the within-hour centering operator. Fit 15 coefficients without an intercept. Minimize

```text
E [ (mean((r − Xb)²) + mean((C(r − Xb))²)) / 2 ] + 0.001 ||b||²
```

Take the mean over bins, hours within person, then people. Solve in double precision. Predict `GRU + Xb` with no recentering or clipping. Keep the recurrent scale fixed for an interval diagnostic only. This is a local readout on a one-hour forecast. There is no claim of transport to faster clocks, long rollouts, physical exertion or the internal heart state. Keep fitted coefficients and individual curves private during the experiment.

## Evaluation

**One primary comparison** is corrected minus original mean absolute error in bpm on all eligible Brno hours. Use the original equal-person weighting and 10,000 paired whole-person percentile bootstrap draws (seed 318, conditional on fits). Give the signed mean, 95% interval and people better, tied, worse to tolerance 1e−9. A gain in shape without a gain in absolute accuracy fails the primary aim.

- Repeat separately in HUPA-UCM (seed 319). For both sites also show raw RMSE, centered RMSE and paired centered MSE difference, squared hour-mean error difference, observed coverage of the two nominal 90% intervals, RMS correction and fraction of point predictions outside the reader's 35 to 220 bpm filter.
- Show the original hours and added hours separately without dropping unfavorable rows. Report counts and suppress other output below five people. Use the same seeds for those subsets.
- Stress-test two schedule errors using the original, unchanged outcome. Delay the **future** activity rows by ten minutes, filling the first two rows with zeros and truncating the end. In a second run, withhold future activity, zero the six movement inputs and turn off their future log flag. In both cases retain the real past, nutrient agenda and clock. Use the original coefficients, with lagged past actions still visible for the first two bins. Compare both methods on these inputs. The exercise concerns sensitivity to schedule errors, without assigning any effects to a real change in behavior.

For any future demo, keep this readout optional and separate from the public model. A retrospective improvement cannot justify a new clinical recommendation. Publish losses and sensitivity checks irrespective of sign.
