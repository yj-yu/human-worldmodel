# Does the gain from the +10 minute reading travel to a second sensor?

**Exploratory transfer protocol, written after the [matched survival analysis](PASSAGE_PREFIX.md) but before running these contrasts.** We have previously seen the [CGMacros repeated meals](DUAL_CGM.md), [processed readings](ARRIVAL_PAIR.md) and [interpolation audit abstract](https://doi.org/10.5281/zenodo.23526695). This is an outcome change and another analysis of familiar public data. There is no independent registration. No choice will be optimized against CGMacros.

## Question and estimand

On a breakfast recorded by two devices, use only one for input. Hold the latest reading (+15) fixed. Compare a forecast based on that reading with one also conditioned on the previous (+10) reading. Does that additional information help forecast subsequent **change on the other device**? The question matters because a world model might learn serial dependence specific to one sensor or its preprocessing. A difference between devices cannot by itself distinguish measurement error, filtering, physiological lag, noise or interpolation.

Predict change from each sensor's own +15 reading to each of six five-minute bins ending at +35, +40, …, +60. Use the frozen Brno 21-coefficient mean and full error covariance from [7db6927](https://github.com/yj-yu/human-worldmodel/commit/7db69279b44a345bbcbfae722691bdfa0d7a4e6c). No training, recalibration, recipe lookup for prediction beyond nutrients, or target data at issue. This analysis concerns **change** in a continuous sensor measure, not first visits. Use all eligible starts regardless of when a level is reached. Do not condition on survival.

## Windows and information

- Use the same externally stored [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658) archive, [integrity check](dual_cgm_data.py), 100% completion and four fixed drink labels from [ARRIVAL_PAIR](ARRIVAL_PAIR_PROTOCOL.md). Align to the recorded breakfast timestamp. Include all qualifying occasions including repeats. Do not require a particular order, a second breakfast or pulse coverage.
- Require an exact minute grid on [−120,+30), no other food in that prefix and an exact grid on [+30,+60). Retain later food if present as an unknown input. Count exclusions. Calculate medians of available sensor values in 40–400 mg/dL in each left-closed five-minute bin. Both channels must have at least 18 premeal bins including the most recent, complete +5,+10,+15 and all six target bins. Select matched windows before comparing predictions.
- Treat +30 as the issue. **Mask both sensor streams on [+15,+30)** before constructing any features. The most recent input median is [+10,+15). The guard interval spans one nominal Libre period and three nominal Dexcom periods. Linear interpolation onto minutes can depend on later measurements. This gap reduces the risk of overlap, but cannot guarantee an online information set in the presence of undocumented gaps. Repeat using only the last three targets (+50 to +60) to test sensitivity to short leads. Do not treat the two interpolated channels as independent truth.
- Set clock origin to the recorded time modulo the local day. Supply the logged grams as a uniform 15-minute intake with zero offset. Estimate the Gaussian conditional means given only +15 (endpoint), +10 and +15 (recent), or all three (+5,+10,+15) from the input device, in addition to its premeal history. Keep the same mean and covariance. Subtract the input device's +15 from each predicted level. The other device's +15 is used **only to define that device's outcome**. Also show zero change as an untrained reference.

## Primary comparison and checks

For paired devices D and L, let y be a subsequent change, e the endpoint forecast and r the recent forecast. The incremental squared error in direction A→B is d_AB = (r_A − y_B)² − (e_A − y_B)². A negative difference favors recent. The **primary result is the cross-device difference** (d_DL + d_LD) / 2. Average within occasion across six endpoints, then across starts within participant, then over participants. Report the same-device difference (d_DD + d_LL) / 2, all four directions, and the contrast cross minus same. Verify the following identity at each endpoint before averaging.

```text
cross − same = [(r_D − e_D) − (r_L − e_L)] × (y_D − y_L)
```

The right side distinguishes an association of revisions with inter-device disagreement. It need not have an individual biological interpretation. Report MSE, its square root, and mean absolute error for each method and for the averaged same and crossed errors. Show the paired change in absolute error and the secondary gain from also observing +5. Report the range of the primary estimate on leaving out one person and the paired change for each of the four recipe strata and last-three-bin sensitivity. Do not use these splits to choose a model.

Use paired resampling of participants, NumPy default_rng seed 38131 for 10,000 draws, and 2.5 and 97.5 percentiles. Count people improving. Treat all comparisons except the prespecified transfer contrast as descriptive. These intervals describe variability among the included people and omit model fitting, selection and interpolation uncertainty. A zero-crossing interval is not evidence of equivalence. Test withheld future values, hidden sensors, role reversal, repeated participants, dose and timing units, trigger independence and the quadratic identity using synthetic inputs.

Gutierrez-Osuna R, Kerr D, Mortazavi B, Das A. [CGMacros 1.0.0](https://physionet.org/content/cgmacros/1.0.0/) on PhysioNet, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). This is a noncommercial methodological comparison. Any adaptations of those data remain under those terms. Publish aggregate results and code only. Keep patient-level features, records, forecasts, images and identifiers out of the repository and the interactive application.
