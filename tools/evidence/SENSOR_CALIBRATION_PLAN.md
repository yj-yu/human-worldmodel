# Can a day of prior sensor readings improve the next hour?

This is an internal analysis plan for an update to the body simulator. It precedes fitting the new predictor and scoring its predictions. The project has already analyzed these releases, including [short-window forecasts](ROLLOUT.md), [replay](LOCAL.md) and [cross-device failures](FEEDBACK.md). This is secondary, retrospective research. It has no independent preregistration or prospective clinical cohort.

## One primary comparison

Use no diary at any time for this comparison. Predict the 5-minute median CGM value (mg/dL) and pulse (bpm) in the bin ending **60 minutes** after issue. Evaluate once a day of history has elapsed in that recording. Compare a new history-conditioned model against the simulator's 2 × 32-unit GRU in [rollout_model.py](rollout_model.py). Also report carrying the last pair forward.

**Primary external set** is Duke. The primary statistic is the paired change in mean absolute error, averaged over issues within each person and then people, with equal weights on CGM divided by 20 and pulse divided by 15. Use only issues with both outcomes for this comparison. Negative favors the new model. Report channel scores in original units, denominator, number improved and descriptive paired 95% percentile intervals from 10,000 whole-person resamples with fixed fits. Report failures with the same prominence as gains. Do not select an epoch, weight, channel or input on these external scores.

## Data and separation

- **Develop in Brno.** Reuse the fixed manifest, five-minute clock and exclusions of [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60) through [the existing loader](rollout_data.py). Keep all recordings of a person together in the seven existing folds. Each round uses 40 people to learn weights, 8 separate people to calibrate ranges and the remaining 8 for testing. Compare against refits of the original GRU on exactly the same 40 people. The public model has seen all 56, so never use it as the internal test baseline. This is internal development with cross-validation. Report any tuning there.
- **Freeze before transfer.** Fit the deployment weights on the full Brno set. Calibrate widths from predictions on out-of-fold Brno users. Compare on external sources to the actual shipped all-Brno GRU. Keep the settings and weights fixed after the first transfer. Never train on pooled external rows or tune the clock against held-out readings.
- **Transfer to Duke.** Use Cho et al., [BIG IDEAs v1.1.3](https://doi.org/10.13026/aw6y-fc44), following the same reader (15 participants, one nonstandard export excluded). No activity or sleep diary. Pulse comes from the watch. Brno uses ECG timing.
- **Test a second device setting.** If the checksummed members are retrievable, apply the same frozen models to [Glucdict v1](https://doi.org/10.6084/m9.figshare.25939312.v1) via [the published reader](glucdict_data.py). No diary. Use local alignment first and repeat under UTC. Retain the 13 recording folders as clusters, since the paper reports 12 participants and the mapping is unknown. These are different clock assumptions on the same data.
- Read public source rows only outside the repository. Use no IDs as model inputs, no text or photos. Distribute global parameters, provenance, code, synthetic fixtures and aggregate results. Do not publish individual inputs, personal estimates or outcomes.

## Predictors

Issue on each local hour and half hour. Require measurements from at least 18 of the last 24 five-minute bins per channel including the final pair. Treat observations in these public sources as available at bin end. For training, require the existing complete 30, 60 and 120 minute pairs. For scoring, select issues from history alone, then check outcomes separately at each horizon. Reset at recording boundaries. No carry between people, clock discontinuities or records.

Learn a causal two-channel trajectory with a recent two-hour history, time of day, signal changes, missingness and personal level and variability summaries derived from at most the preceding day. Include cold starts during fitting. Allow optional, explicitly masked meal, activity and sleep channels. Train a small recurrent ensemble in PyTorch on CPU, with a robust error objective and a prediction of spread. Fit no subject embeddings. No observation after issue is available at prediction. Use only plans through each forecast time. Freeze the final architecture, training recipe, learned weights and evaluation code in Git before the first external scores.

Estimate nominal 90% ranges by scaling the predicted spreads with earlier calibration scores. Weight people equally. Report coverage, width and a proper interval score, also against constant-width calibration of the baseline. These are descriptive ranges for sensor observations. Serial dependence and between-site shift preclude individual coverage guarantees.

## Checks and promotion

- Report 30, 60 and 120 minutes, the first day and later origins, signed bias and the separate channel errors. Recompute with just the last two hours available. Include an ablation against a constant prediction from the person's earlier level.
- Also evaluate past logs with the future hidden and the recorded schedule revealed up to each target. Disclose that the latter uses the realized schedule. Check recent meals and activity separately where logs exist. These are conditional forecasts. They cannot establish an effect of an edited meal or exercise.
- Verify prefix invariance under future edits, missing values, late messages, clock wrap, isolation across sessions, participant weighting, width calibration, and numerical agreement between Python and browser inference. An input marked unavailable must have no effect.
- Offer the new paired forecast as an improvement only if its primary score beats both the short GRU and the last pair in Brno and Duke. Check the second transfer and mark weaker domains explicitly. Report each mode separately. Leave the original model available. Do not replace mechanistic blood, bladder or urinary glucose states with forecasts of interstitial readings. Do not make a medical recommendation or use the model to choose a treatment.
