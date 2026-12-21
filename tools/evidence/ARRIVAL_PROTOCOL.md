# What does a late meal message add after the sensors have responded?

[Implementation goals](../../docs/54-learning.md) · [Earlier time comparison](INTAKE_UPDATE.md) · [Continuous history](STREAM.md) · [Reader and previous folds](ROLLOUT_PROTOCOL.md)

**Versioned exploratory plan.** The two cohorts, labels, prior results, and counts below have been examined. No model specified below has yet been trained or scored. These are simulated reporting delays in previously studied data. We cannot recover true transmission times. This plan has no trial registration.

## Experiment

Suppose a food entry becomes available at 08:30 for the bin starting at 08:00. Sensor readings through 08:30 and other available past diary bins are the same across three paths. Score the prediction for 09:00. The event is the summed entry at the five-minute bin, with no identity or text.

1. **Replay.** Restore the state just before the original bin, add the entry at its original time, repeat all subsequent transitions **including** the intervening measurement updates, then issue at 08:30. With fixed weights this must match timely recording.
2. **Omit.** Do not use that entry. Treat its bin like a bin with a supplied log and zero recorded grams. Reset no other information.
3. **Now.** Start from Omit at 08:30. Deliver the same dose from then on. Keep future diary availability flags as in Omit. This tests a time shift, without a cue indicating that this is a late message.

After issue, use no further readings and no new diary entries for any of the three branches. Complete already started intakes. Other exercise and sleep are supplied only through the last completed bin. Future motion is unknown even if a logged bout continues across this boundary. Never select by the absence of future meals or sensor outcomes. These comparisons test the information supplied to one model, with only one observed outcome. They cannot recover glucose under a different behavior.

**Primary estimate** is Replay minus Omit mean absolute CGM error in mg/dL in held-out Brno participants, with a 30-minute delay from the original bin start and a further 30-minute forecast. Negative favors Replay. The preselected external check is the same estimate at Duke using the all-Brno fit. Replay minus Now can look favorable even if there is no benefit over omission. Keep it secondary.

## Sources and eligible starts

Use [Šaclová et al., BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60) (CC BY 4.0) and [Cho et al., BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44) (ODC-By 1.0). Reuse the pinned manifests, clocks, median CGM and QRS or wrist rates, nutrient scaling and activity fractions of [the paired rollout reader](rollout_data.py). Use [unclipped nutrient sums](dose_data.py) only for deciding eligibility. The hour and minute in this example are illustrative. Delays are from the left edge of the bin, which can precede a recorded time by up to five minutes. Arrival is at the right edge for sensors. A previous food bin being present does not identify meal boundaries.

| Sequential check at 30 minutes | Brno | Duke |
|---|---:|---:|
| Sessions and people | 60 / 56 | 15 / 15 |
| Five-minute bins and occupied food bins | 173,604 / 4,091 | 35,801 / 642 |
| Exclude incomplete or negative nutrients | 0 | 77 |
| Exclude carbohydrate below 10 g | 771 | 143 |
| Exclude any total above 150 g carbohydrate, 60 g fat or 75 g protein per start bin | 131 | 27 |
| Exclude less than 24 bins before start or issue after end | 47 | 9 |
| Exclude missing last pair at issue or fewer than 18 of 24 prior bins per channel at issue | 503 | 91 |
| Issued / people | 2,639 / 56 | 295 / 14 |
| Scored at +30 CGM / pulse | 2,590 / 2,601 | 293 / 286 |

The inputs include no participant identifier or label for whether an issue enters this selection. Score each lead and channel on its own available outcomes. Use masks for missing targets and exclude each person only from a given estimate if they contribute no observations to that estimate. Duke has no activity or sleep input in this reader.

## State and training

The same five-minute transition predicts each subsequent bin, whether it will receive an observation or run open loop. A second learned update uses the measurement innovation only when an observation is available. Each recording begins with an empty state and initial age of 24 for both sensors.

- During model fitting and evaluation, deliver the sum of recorded grams at an onset across **three** bins beginning with that bin, at constant rates. Normalize carbohydrate, fat and protein by 50, 20 and 25 g and cap each normalized onset at 3 as in the original paired study. A masked, absent or invalid amount adds no grams. Superpose ongoing rates, including across issue. Experimental interfaces may supply other durations, with explicit warnings for extrapolation.
- Keep three pairs of decaying stores per nutrient with time constants 15, 45 and 105 min. For `u = 5 / τ`, `q = exp(−u)`, old stores `a, b` and normalized delivery `g` in this bin, set `a′ = q a + (1−q) g/u` and `b′ = q (b + u a) + [1−q(1+u)] g/u`. These are exact updates for a constant rate, with parallel copies of the same input. They are model features, with no interpretation as anatomical masses. Keep separate exponential averages of the five activity fractions and sleep with 20-minute time constant. When the log is hidden, these averages decay toward zero.
- The transition is a PyTorch GRUCell with 24 hidden units. Feed it the sine and cosine of clock time at bin start, delivered grams in normalized units, the nine new second stores multiplied by exp(1), six activity and sleep fractions, their six new averages, two availability indicators for food amounts and motion including sleep, and three pairs of sensor features from the preceding state (last observed level, slow level, age/24). Use the original centers (100 mg/dL, 75 bpm) and scales (20, 15). Slow levels start at zero in these units. On receipt move 0.02 toward the reading clipped to ±3, replace the last level and reset age. Increment age by one for missing observations to a cap of 24.
- A four-output affine readout of the transition gives two location changes from the last observed levels and two raw scale values. Set scale to `0.05 + softplus(raw)`. A separate 24-unit GRUCell receives the two standardized reading-minus-location differences, their absolute values and two flags. Differences are zero on missing channels. It updates the transition state only on bins with at least one reading. The location and scale precede this update. Never write predictions to observation fields.
- Reuse the 22,006 eligible half-hourly training origins and seven grouped outer folds of [the original study](ROLLOUT_PROTOCOL.md). Exclude test and next fold in each fit, including all repeat recordings. No training on Duke. A separate eighth fit uses the whole development set. Use 16 elapsed-time passes, truncated gradients at blocks of **96** bins, state reset each pass. All training sessions advance together. Carry a detached state from the previous block across optimizer updates. Each eligible origin in the block advances a separate copy for 24 unmeasured steps.
- On each pass sample a past log visibility policy per recording with probabilities 0.20 hidden, 0.55 all, 0.25 meals only. Independently draw a future policy per origin with probabilities 0.50 hidden, 0.35 all, 0.15 meals only. Use NumPy default generators in session and origin order, with the same seed as training. Mask values and flags at onset. Previously delivered input and already scheduled portions persist.
- For each location `m`, scale `b` and available standardized observation `y` use Laplace loss `abs(y−m)/b + log(2b)`. Average the 24 future losses over observed bins within each signal, then equally across the two. Normalize equally by origin within participant and equally across participants, scaling the weighted block sum by the number of nonempty blocks. Add 0.20 times the average one-step loss on available measurements in that block before correction. One update per block with origins. Use CPU float32, one thread per fit, deterministic algorithms, seeds 1701 and 2903, AdamW at 0.003, decay 0.001, global gradient norm cap 1, default layer initializations. No selection by score.
- Use the mean of both locations and mean of both scales. Report the nominal central 90% interval `m ± log(10) b` for this single Laplace approximation. It has no coverage guarantee. Report observed coverage and mean full width. Do not recalibrate on the people evaluated. Fit weights and training receipts will be frozen before assessing the late messages.

## Reporting

Compute absolute errors per matched issue and their differences within participant. Average issues within participant across sessions and weight participants equally. Show average absolute differences in predictions, signed shifts, people improving and 95% percentile intervals with 10,000 paired participant resamples (NumPy default generator seed 93011 in Brno, 93012 in Duke, restarted per contrast, in sorted participant order). Overlapping windows stay together. The fits are fixed. The intervals omit training uncertainty, prior exploration, diary error and between-site uncertainty. Show the primary difference separately by seed and the range of leaving out one evaluation participant at a time. A small estimate or an interval spanning zero cannot establish equivalence.

All of the following are descriptive without multiplicity adjustment.

- Repeat at simulated delays of 5, 15, 45, 60 and 90 minutes, with the eligibility check repeated at each issue. Give both sensors at +15, +30, +60, +120 minutes. Compare all three paths, last observation and the [frozen original paired GRUs](ROLLOUT.md) using actual preceding 24-bin logs and future H. For those GRUs provide replay, omission and a shift to now with the dose, onset and both corresponding food flags in the first otherwise hidden future bin. They represent meals as onsets. Report the main estimate with no other food bin between the original start and issue, with no food bin in the prior two hours and on matched starts eligible and scored at +30 glucose at **all six** delays. Suppress subgroup estimates with fewer than 10 contributors.
- Check ordinary use on the [rolling issues](STREAM.md) at the half-hour, with a complete last pair and ≥18/24 per channel at issue. Evaluate the carried history on available +30, +60, +120 outcomes. Compare revealing available recorded future schedules (retrospective), hiding all new actions, the original paired GRUs with corresponding logs, and persistence. Report how much revealing the schedule moves the predictions. No past logs are artificially withheld in this comparison.
- Cross-check the programmed transitions, mask and restart behavior, prefix invariance, the late-entry paths and aggregate errors in independent code. Use synthetic events to verify that inserting, changing, retracting or receiving late information does not alter an archived forecast. Publish common parameters with source credits and group summaries only. Keep individual histories and states private.

If replay changes forecasts but does not improve on omission at both sites with intervals below zero, keep it an explicit research option. Do not enable it as an automatic replacement. An apparent advantage at both sites would still require independent measurements of delay, out-of-site confirmation and separate analysis of altered behaviors before real-world use.
