# Do yesterday's actions help predict the next hour?

This is a dated, within-project specification for a new comparison on previously analyzed recordings. It has no registry entry. Prior [GRU](ROLLOUT.md), [watch](CUE.md) and [sensor replay](REPLAY.md) results motivated the design. We have seen those results. The new comparison concerns forecasting from sparse information about future activity. There is no prospective declaration of intent in either release.

## Question

When a two-hour sensor model receives a proposed schedule of uncertain value, does learning **how much of the predicted change to retain** improve subsequent point forecasts relative to taking that schedule literally? Which approach beats a history-only baseline? Use the previous day's logged events as the primary proposal generator. It may encode regular habits or mislead the model. Keep all failed comparisons.

The proposal is observable in principle if yesterday's log is available. Neither its delivery time nor anyone's intention to repeat the day was measured. The primary test assumes the portion of the previous day's log used here was available by issue time. That portion ends at least 22 hours before issue. A secondary analysis with future diaries is explicitly retrospective. The study does not measure compliance, treatment effects, the value of actual advance notices or the performance of prediction intervals.

## Design held fixed

* Use [sensor replay](REPLAY_PROTOCOL.md) with immediate five-minute delivery. Carry over the data selections, digests, time alignment, independent person folds at Brno, full Brno model at Duke, two-seed networks, zero state before each 24-bin history, inclusion without reference to future readings and the local 48 ridge regressions. All past action flags remain hidden. Use every eligible issue for this history-only calibration.
* Evaluate a new stream of proposals from the first eligible half-hour at least **24 hours** into each recording. Start the proposal learner empty there. Reset it at every new recording and for each policy. Include origins close to recording end. Score each sensor and lead only if its own endpoint is observed. An endpoint from a later part of the recording cannot influence a decision at an earlier time.
* Use the local clock exactly as released. At issue time `t`, copy only positive logged cells into a fresh sequence of 24 future five-minute bins. Unmentioned activity, sleep and meal channels retain values **and availability flags** of zero. If there is a meal onset, expose meal timing and the already encoded macro dose when available, retaining the dose flag. If there is activity, expose the vector of five fractions and its flag. Expose sleep independently where positive. A missing cell does not assert that a person intended to rest. Use the original model encoding and caps. At Duke only meals are available.
* **Repeat** (primary) copies [`t−1440`, `t−1320`) minutes in the same recording into [`t`, `t+120`). The mapping is by local clock, with no optimization of the time shift or matching on outcomes.
* **Hindsight** (diagnostic) populates those 24 bins from the corresponding future log itself. Mask bins outside the recording. This is a comparison with retrospective information, unavailable for forecasting.
* **Alternating** (stress test) uses hindsight during odd-numbered 24-hour blocks and repeat during even ones. The first block after 24 hours is block 1. Use a single continuing learner for the alternating stream. This simulates changes in information quality without selecting times using sensor values. It is also unavailable prospectively.

## Online fitting

At a given issue, horizon and sensor let `b` be the history-only forecast with the learned local correction. Let `d` be the proposed-schedule GRU output minus the masked GRU output, starting both rollouts at exactly the same sensor state. The personal correction is added to both branches identically. An unmentioned interval before the first event has zero difference. Compare these three predictions.

1. **History** is `b`.
2. **Literal** is `b + d`.
3. **Weighted** is `b + w d`. Before any relevant outcome arrives `w = 0`.

Use a separate bounded ridge slope `w` for each sensor and each of the 24 horizons. There are no action-specific parameters. Let `s` be 20 mg/dL or 15 bpm. Store `x = d/s` and `b` at issue. When a reading `y` arrives, use `z = clip((y−b)/s, −2, 2)` and update the sufficient statistics for that exact lead and channel. At each new issue, after incorporating available labels, use

```text
w = clip(sum(x z) / (4 + sum(x²)), 0, 1)
```

The penalty corresponds to four unit-size shifts with zero residual. It favors retaining the history estimate when evidence is limited. No intercept is fitted here because the history-only learner already adjusts the baseline. Missing outcomes contribute nothing. A weight of 0.4 retains 40% of the proposed shift. It is neither an execution probability nor a physiological sensitivity. We will not tune this rule on the comparison results.

## Outcomes and uncertainty

* Primary contrast is **weighted minus literal** on the repeat stream, at **60 minutes in Brno**. For each participant average available absolute errors separately by signal across eligible origins in all sessions. Divide each mean by its scale `s` and average the two. Keep participants with both means and report counts. Give every participant equal weight. A negative value favors weighting. Report weighted minus history and literal minus history on the exact same people and observations. An advantage over literal alone is insufficient reason to enable the proposal by default.
* Report separate glucose (mg/dL) and pulse (bpm) MAE, 30 and 120 minute results, and analogous comparisons at Duke and under the two retrospective policies. Include an additional descriptive stratum with any proposed event between issue and the target bin inclusive, through `[t,t+h)`. Include counts of eligible forecasts, affected forecasts, observed targets and people. At each lead on those affected and scored forecasts summarize the learned weight. This subset is policy dependent. Compare methods **within** each policy only.
* Form paired percentile limits (2.5th and 97.5th percentiles) with 10,000 whole-person resamples from each analyzed set, PRNG NumPy default_rng(7314) reset for each comparison. Hold the network fits and online replays fixed. Suppress estimates with fewer than five people. Comparisons beyond the primary one are descriptive. No claim of independent prospective validation or multiple-testing control.
* Cross-check the streaming implementation against an independent vectorized replay. Test that changing later sensor readings, later revisions, cancellation or arrival order cannot change earlier forecasts. Issue and arrival timestamps must be distinct. The synthetic demonstrations and revision tests do not count as participant evidence.

## Data and reuse

Use the existing [release and modification notes](ROLLOUT.md#source-changes-and-reuse). Keep recordings, participant-level outcomes and local coefficients outside the repository. Publish aggregate outcomes and code.

* Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
* Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
