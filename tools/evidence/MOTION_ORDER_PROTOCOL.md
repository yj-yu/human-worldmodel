# When does a learned state respond to movement?

[Learning plan](../../docs/54-learning.md) · [Original fit](ARRIVAL_PROTOCOL.md) · [Earlier pulse comparison](ROLLOUT.md) · [Earlier high-step analysis](HUPA_PROTOCOL.md)

## Status before scoring

We have worked on both datasets, including models of activity and pulse and the seven held-person fits used here. We know pulse errors often increase during activity. This exploratory analysis asks a different question. **If two plans contain the same activities for the same total duration, does giving the model their recorded order improve its prediction of when pulse rises and falls?** This plan precedes the new eligibility counts, evaluation code and scores. There is no independent registration.

Moving an activity to another time in a simulator changes an input. The observed outcome is always the pulse on the recorded day. We cannot identify what a person would have experienced under the changed plan. In particular, this experiment uses retrospectively observed movement as information about the future. It does not show how reliably people carry out a plan.

## Fixed sources and split

- Primary source is [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60) in Brno. Reuse `stream_data.load`, its clock, five-minute medians and the [activity encoding](rollout_data.py) of the [previous analysis](ARRIVAL.md). Keep 60 sessions from 56 people grouped by person. Use the existing two-member sensor transition in each of the seven held-person groups. Group is participant number modulo seven. Neither that group nor the next group was in its training subset. Use the [frozen receipts](arrival_fits.json). Reproduce the trained tensors with a local package trainer and compare them before making any claim of reproducibility.
- Separate stress test on Hidalgo et al., [HUPA-UCM v1](https://doi.org/10.17632/3hbcscwz44.1), [data paper](https://doi.org/10.1016/j.dib.2024.110559), CC BY 4.0. Reuse the windows returned by [the original watch reader](rollout_hupa.py), including its endpoint availability filters, step aggregation, file digest and exclusions. Apply the frozen all-Brno model. Treat a five-minute count of at least 300 steps as a binary walking **proxy**. Other bins get zero. The original activity type, intensity, glucose, meal, sleep and treatment context will be unavailable to this predictor. These participant and device differences limit transfer. Never pool sites.
- Use existing source permissions. Keep the data, subject-level assignments, forecasts, per-window scores and non-public weights out of the repository. Suppress comparisons for fewer than five people. Report eligibility counts even if a site is too small.

## Inputs and test hours

Issue on local **whole hours**. Initialize from exactly 24 preceding bins, starting with blank state. Require at least 18 pulse bins including the last, and every pulse value in the 12 following bins. Keep hours regardless of glucose availability. Use recorded values when present in Brno. Supply only pulse in Spain. In Brno include known nutrient totals, sensor masks, activity and sleep from the prefix. Maintain the original three-bin intake assumption and any unfinished portions. At both sites supply a real past movement log or its step proxy. Require complete past and future step counts for the 36 bins in Spain. Use the site's original local clock. Do not use the next 12 pulse values to choose an activity type, offset or baseline.

Let `A` be the 12 × 5 matrix of walk, run, cycle, strength and other fractions in the next hour. Require zero logged sleep in that hour in Brno. Exclude any bin whose combined activities exceed 1 by more than 1e−6. Keep hours with 2 to 10 active bin equivalents inclusive (10–50 min, tolerance 1e−6) and `sum(abs(A − reverse(A))) ≥ 4` (same tolerance). The latter requires at least ten minutes of displaced activity or type. Score all eligible hours once. Do not select a minimum number per person.

Run the same state on four input paths. Supply no new sensor readings within the forecast. Include any future Brno meals and meal flags unchanged across paths. Spanish meals and their flags remain absent. Supply the motion channel in every path with sleep zero.

1. **Clock** uses the 12 recorded movement rows.
2. **Reverse** flips their time order, preserving totals by activity, bin values and number of within-hour transitions.
3. **Spread** repeats the vector of activity averages at each bin. This controls for minutes by type and removes within-hour changes.
4. **Still** supplies zero motion. It is a simple input ablation.

## Outcome and comparison

For each hour subtract the 12-bin mean from each predicted pulse curve and separately from its observed target. This step is for scoring alone. A forecast must never access its observed mean. Compute mean squared error (MSE) of those centered values in bpm². Average over hours for each participant, then over participants equally. This compares the shape and amplitude after removing a constant offset. An aligned schedule that moves pulse at the wrong times can still perform badly.

**One primary contrast.** Brno clock minus reverse centered MSE. Negative favors the recorded order. Report the mean difference, a conditional 95% percentile interval from 10,000 paired participant bootstrap draws with NumPy default RNG seed 316, and the number better / tied / worse (tolerance 1e−9). Keep every person's predictions fixed. These intervals do not account for overlapping training groups, retraining or the reuse of previously examined data.

**Secondary, descriptive.** Repeat in Spain with seed 317. Show centered RMSE, uncentered MAE and RMSE for each path. Compare clock to spread, still, a constant forecast equal to last pulse and a linear response to activity. Decompose clock minus reverse raw MSE into centered MSE difference and the difference in squared mean errors. Show how much the model actually moves when order changes, as RMS difference of the two forecast curves. For a test of timing without a new model, repeat the centered contrasts on the subset with no recorded activity or sleep during the last 15 minutes before issue. Do not select the better subset.

**Linear comparator.** Fit only on eligible Brno hours from the corresponding training people, with the all-Brno fit for Spain. Regress centered pulse on the five current activity fractions plus one and two lags of each, using the last two history rows at the left edge. Center every feature within the same forecast hour. Use equal-person mean squared loss, weighted equally among each person's hours and bins, plus 0.001 times the sum of squared coefficients. Add the last observed pulse level for the raw forecast. The centered error does not depend on this choice. This simple comparator has access to the planned schedule. It is a check on the added value of recurrence.

## Engineering checks

Verify that every path receives the same prefix. No held person's readings may enter fitting. The clock and reverse plans must agree exactly on total exposure up to floating-point error. Predicted values must coincide through the last bin before the first differing input. Verify the raw MSE decomposition to 1e−6 bpm². Compare the package and browser step on the actual feature sequences, including missing measurements, to within 1e−6 bpm. Make all discrepancies visible. Publish aggregates and commands even for an unfavorable result.
