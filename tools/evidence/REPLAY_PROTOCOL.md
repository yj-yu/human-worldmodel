# Can a new person's earlier errors improve the next paired forecast?

[Action model](ROLLOUT.md) · [Why evaluate by context](ACTIVITY.md) · [Proposed plan study](../../docs/23-pulse-study.md)

This specification precedes all fitting and scoring of the personal updates below. Both the Brno and Duke releases have been used in this project, and we have seen their aggregate outcomes for other tasks. This is a development experiment with chronological evaluation. It is not a prospective study or formal registration.

## Question

At each half hour, forecast glucose and pulse for the next two hours. Use no diary information. Do individual updates improve over the fixed recurrent predictor at the same origins? Can a context-dependent update outperform learning just an offset? A sensor forecast is distinct from a causal physiological simulator. We do not train on the simulator's own output in this experiment.

## Cohorts and clock

* Use the published releases, digests, units, source files and binning of [the joint forecast protocol](ROLLOUT_PROTOCOL.md). Compute eligible histories **before** selecting targets. Keep the same 60 sessions in 56 people from [Šaclová et al., BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use only the paired pulse and glucose values and local time, ignoring the meal and activity logs. Reset the learner on every new recording. The two-seed ensemble from each of the seven held-out folds excludes that person's entire record, including every other session. Check the folds against the original training metadata.
* Transfer the procedure unchanged to the 15 retained people in [Cho, Kim, Bent and Dunn, BIG IDEAs v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Keep the original standard-header source selection to compare with the earlier work. Use the frozen full Brno fit. Fit no shared weights or scaling parameters on this release.
* Each session spans its first to last valid glucose bin, inclusive. Issue at local minutes 00 and 30 with at least two hours elapsed, including near record end. Require at least 18 available five-minute bins of each signal out of the last 24 and a complete final bin. Mask all diary channels and their availability flags for all 48 bins. Rebuild hidden states at each origin from a zero initial state. Ignore any subsequent reading in the open-loop path. A reading for [t−5, t) is available at t in the main analysis. Upstream sensing and filtering delays are unknown.
* Each issued origin generates 24 estimates per channel. Score and learn from a target ending h minutes later **only when it has arrived**. Discard no other forecasts because that target or another signal is missing. Process arrivals at the current minute before issuing another forecast. Revisions of historical inputs never rewrite past forecasts. A measured bin can score predictions from several origins at different horizons.
* As a latency sensitivity, let both signals at every fifth bin arrive 30 minutes late (1-based bins 5, 10, … relative to the first bin of each session). Never use a delayed input before arrival, even in the priming history. Stop receiving at session end. Delays can reduce eligibility and change the set of scored times. Compare methods on the same available targets **within** each latency condition. This deterministic stress test is not an estimate of device lag.

## Frozen prediction and three comparators

Start from the [existing predictor](rollout_model.py) with both log masks off throughout. Compare it with persistence of the last reading, a learned intercept and a learned linear correction (primary). Fit each correction separately by session, horizon and channel. The procedure requires no batch of future labels.

At an origin let b be the fixed forecast, v the last reading, m the arithmetic mean of nonmissing history for that channel, c its center (100 mg/dL glucose or 75 bpm pulse) and d its analysis scale (20 mg/dL or 15 bpm). Use these six features.

```text
x = [1, (m − c) / d, (v − m) / d, (b − v) / d, sin(a), cos(a)]
a = 2π × local minute of day at origin / 1440
```

Clip every feature to [−2, 2]. For each previous forecast whose y has arrived, retain the original x and the clipped residual z = clip((y − b) / d, −2, 2). Before a new prediction, solve ridge regression using only these pairs. Start the sufficient statistics at 32 I and zero, including the intercept penalty. Each observation adds x xᵀ to the matrix and x z to the vector. Use b + d × clip(xᵀβ, −1, 1). The offset model uses only the first feature. The constants are design choices fixed here. There is no search over penalties, forgetting, clipping or context variables. With no prior outcomes, the output must be identical to b. Do not incorporate predictions as observations.

A future user interface may superimpose a learned offset on schedule alternatives. If offered, compute it once against the history-only anchor and apply it unchanged to both paths, preserving their original difference. A change in individual action response cannot be inferred by this procedure. No plan, action, counterfactual, urine or internal organ prediction is validated here.

## Evaluation

1. The primary estimate is the paired difference in mean normalized absolute error for **linear correction minus fixed** in Brno, from the first eligible issuance. Average absolute errors over available targets within each participant, separately for each of 30, 60 and 120 minutes and each channel. Normalize by d, average the six numbers and then average equally across people with all six. Report exclusions. A negative difference favors updating. Give all four scores, unscaled channel MAEs by horizon, counts and the paired comparison against offset alone. No model switching after seeing results.
2. Repeat unchanged on Duke. Report the same results with the simulated delays. Also describe early (fewer than 48 previously learned targets for that channel and horizon) and later forecasts for on-time data. For these strata report availability per channel and horizon, not an artificially complete paired sample. Suppress outcomes for fewer than five people.
3. Give paired 95% percentile limits from resampling the people in a cohort 10,000 times with seed 20261220, with training fits and all replay paths fixed. Count the direction of each participant's joint change. Do not treat windows, sessions or channels as independent people. These summaries ignore training variation, data reuse and multiplicity.
4. Verify with a separate sequential implementation, including delayed and out-of-order arrivals, missing values, prefix invariance and cold start. Publish the algorithms, aggregate evaluation, synthetic checks and limitations. Retain original and derived personal traces, prediction histories and fitted personal parameters outside the repository. Do not tune the shipped model or enable a personal adjustment by default on the basis of these results.
