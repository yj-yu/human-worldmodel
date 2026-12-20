# Can a recorded schedule improve two-hour sensor trajectories?

[한국어 설계](../../docs/17-action-world-model.md) · [Previous single-meal experiment](SENSOR_LEARNING.md)

**Primary question.** At the same forecast origin, how much does revealing future meal, activity and sleep logs change error in a joint model of interstitial glucose and pulse? The history in the two forecasts is identical. The second rollout gets a record of what happened as though it were a plan. This is a retrospective estimate of the predictive information in a schedule. Participants chose what to eat and when to move, often for reasons we cannot measure. A lower error would not identify a treatment effect.

This commit freezes a project protocol before new outcome comparisons or any model fitting. It has no registry entry. The group has already analyzed isolated meals in both sources, including poor cross-cohort transfer of a different estimator. Before locking we read metadata, checked formats and availability, counted linked files and inspected automatic heart-rate timing. The underlying detection, cleaning and aggregation used by each data provider may use samples later in a recording. The present masking guarantee starts at the published tables.

## Datasets and timing

1. **Development and grouped evaluation** use Saclova et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), CC BY 4.0. Require a CGM file, meal log, sleep log, activity log and at least one daily HR file. The manifest has 60 such sessions for 56 participants. Keep every session of a participant (first three digits) together. No age, sex, record ID, test thresholds, diary text, exercise zone summaries or daily totals enter a feature.
2. **Transfer check** uses Cho, Kim, Bent and Dunn, [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), ODC-By 1.0. Use the available CGM, wrist heart-rate and meal files in 001–016 with standard named columns. Do not infer activities or sleep from the target signals. Mask these channels in past and future. This tests a **meal-only** schedule under device, population and missing-channel shifts. Analyze the release only after locking full-data weights. It cannot independently replicate the full-schedule contrast.
3. Check official SHA256 manifests and each selected file. Keep inputs and derived time series outside version control. Publish only code, synthetic examples, group weights and aggregates. No attempts to undo date shifts, link people across releases or identify them.

Work in the recorded local clock. A forecast at `t` sees 24 five-minute bins in `[t−120,t)`. Roll out 24 more sequentially. Target `h` summarizes the bin `[t+h−5,t+h)`. No interpolation or future target is supplied at any step. Origins are every 30 minutes aligned to the hour. Require both channels in the last bin and at least 18 of 24 bins **per channel** in the history. For matched scoring and development windows require both channels at 30, 60 and 120 minutes. Other missing targets have zero weight. Report attrition. This design conditions on subsequent sensor coverage and may underrepresent exercise or device loss. Overlapping windows do not increase the number of independent people.

* Use within-bin median interstitial glucose in mg/dL. Multiply BUT CGM by 18.0182 after verifying mmol/L as in [the previous protocol](SENSOR_PROTOCOL.md). Use only finite values in 40–400 mg/dL. BIG IDEAs numeric EGV entries are already in mg/dL.
* BUT CGM QRS counts start from local midnight at 1,000 samples/s. In a format check of 35 files, 3,123,661 nonterminal RR intervals equalled the **next** difference of QRS positions. Assign a rate `60000 / (qᵢ − qᵢ₋₁)` to the **later** beat, with q in ms. Ignore the first beat each day, out-of-day positions and nonpositive differences. Do not use the HR or RR column as an input. For BIG IDEAs use supplied HR at its recorded timestamp. In both require rates within 35–220 bpm, at least 90 valid values in a bin and a median summary. These summaries of detected beats or device rates can differ from reference ECG rate.
* Record meal onset in the bin containing the logged time and sum total carbohydrate, fat and protein separately. An invalid macro (nonfinite or negative) masks the dose vector for its bin but keeps timing. Multiple entries in one bin contribute one onset. Treat durations as unknown. The BUT release already merges items and can record a meal after eating. The action time is a log timestamp.
* Compute the fraction of each bin overlapping walking, running, cycling, resistance, other logged activity and sleep separately, capped at one per channel. Use activities' start and duration, never time in zones. Classify running and jogging, cycling and biking, walking and hiking, strength and resistance by the type field. Sleep ends on the wake date, with onset the previous day if the start clock is later. Use valid intervals up to 24 h. Masked channels are distinct from a known log with no entries. A blank time in a supplied log is treated as no **recorded** event, not proof of inactivity or fasting.

## Recurrent state and actions

A one-layer GRU with 32 hidden units consumes the 48 bins in order. Start each window with zero latent state. A linear readout gives two increments relative to the last available standardized levels. Center at 100 mg/dL and 75 bpm and divide by 20 mg/dL and 15 bpm. Keep the most recent observation until another arrives. A missing initial channel is centered at zero, explicitly flagged. Open-loop targets are never written as if observed. Hidden state, known actions and local time advance the forecast.

Each step has 22 features.

* Two local time-of-day terms, sine and cosine at bin start.
* Meal onset and grams divided by 50, 20 and 25 for carbohydrate, fat and protein respectively, with each scaled dose clipped to 3. Six activity and sleep fractions. Four log availability flags for meal timing, nutrients, activity and sleep. An unavailable field supplies zero with flag off.
* Two carried sensor levels, two flags for a new reading and two ages since a reading divided by 24 bins (cap at 1, start at 1). Future flags are always off, ages advance and levels stay at the last available reading.

Evaluate the same weights at identical origins in these conditions. No feature uses events later than the current rollout bin.

| Condition | Information released during the rollout |
|---|---|
| H | Clock only. All future log flags off |
| F | All available logs, including nutrients |
| T | As F, with dose flags off and no nutrient values |
| M | Meal logs with nutrients, activity and sleep hidden |
| A | Activity and sleep, meals hidden |

Every training epoch samples windows with replacement, first uniformly across people then uniformly across their origins, for the original total number of windows. Randomly assign each sampled window F/H/T/M/A with probabilities 0.35/0.25/0.15/0.10/0.15. Independently mask both activity and sleep in the whole window with probability 0.2 to support missing modalities. Train on all 24 future bins with per-window mean smooth L1 (transition 1 standardized unit), average over observed bins per channel and then over channels. One CPU thread per fit, PyTorch 2.12.1, two seeds 1701 and 2903. Use default PyTorch initialization, AdamW with learning rate 0.003, weight decay 0.001, batch size 128, global gradient norm clipped at 1 and 16 fixed epochs. Average the two predictions. No checkpoint or hyperparameter selection from scores.

## Comparators and splitting

* Hold the last observation. Also report a direct ridge comparator for H and F. Fit a separate two-output linear regression per horizon to increments relative to the last levels. Inputs are means of the last 1, 6 and 24 history bins and the last 1, 6 and all available future bins through that horizon, using the corresponding 22 features. Scale nonconstant columns on the training set, equally weight people, normalize weights to sum to the window count and add 10 to each slope's normal equation diagonal. Fit a separate version of each ridge model with activity and sleep absent throughout for transfer.
* Sort eligible BUT participants by the three-digit key and assign to seven folds by zero-based index modulo seven. Each outer fold is tested once. The next fold modulo seven supplies calibration errors only. The other five train every model. Use the same assignment even if a participant has no eligible windows. Hold all overlapping times, days and sessions together.
* Estimate marginal 90% absolute-error radii for F and H for each measured outcome and horizon from the calibration fold. Use the smallest radius reaching weighted mass 0.90 with equal participant mass and equal windows within participant. Report coverage and radius. Do not claim coverage guarantees in dependent, selected or shifted windows. Refit on all eligible development participants for external point predictions. Use no transfer labels for fitting or tuning.

## Decision and limits

For each origin take mean absolute error over 30, 60 and 120 min per channel, divide by 20 mg/dL and 15 bpm respectively, and average the two. The scales are fixed for analysis and have no clinical threshold meaning. Average across windows of a person and then people. The **single primary contrast** is F minus H for the GRU in grouped BUT evaluation. A negative result favors revealing the schedule. Report the mean paired difference, number of people improving and a percentile interval using 10,000 paired resamples of participants (NumPy seed 20261220). The fits and folds remain fixed during resampling. Neither overlapping origins nor repeated sessions count as independent participants.

Secondary results are descriptive. Report channel-specific MAEs by horizon, F versus T, M and A, comparisons with ridge F and persistence, calibration coverage, and results grouped by whether the future contains a meal, activity, sleep, multiple categories or none. Repeat the H versus available F and F versus T comparison on BIG IDEAs. Describe sensitivity to shifting the available future meal inputs 15 minutes later within the forecast (discard doses shifted past the last bin). Use no shifted targets. Changing only later actions must leave all earlier outputs identical. An announcement of the meal before it happens is out of scope.

The model forecasts sensor readings from selected histories. It cannot infer plasma glucose, urine composition, pressure, treatment response or safe exercise limits. Retain the existing physiology engine. Keep any learned trajectories visibly separate, including under adverse results. A rollout conditioned on a hypothetical action needs randomized or otherwise causally justified tests before supporting claims about intervention effects.
