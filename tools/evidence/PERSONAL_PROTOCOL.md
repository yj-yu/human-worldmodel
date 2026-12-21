# Do older sensor summaries still help after personal correction?

[Brno and Duke forecasts](RECOVERY.md) · [History controls](STATE.md) · [Glucdict](GLUCDICT.md) · [Original update rule](REPLAY_PROTOCOL.md)

## Status

This exploratory analysis follows the results on all three sources, including the strong performance of the original model with online ridge correction at Duke and Glucdict. We have seen the unadjusted results and corrected Fixed predictions. Those findings motivated this comparison. We are fixing this follow-up in Git **before** applying individual error updates to Window, Summary or Stream. None of these sources is new for this question. There is no independent confirmatory cohort.

**Primary comparison.** At ordinary Brno issues after a day of recording, compare Summary plus Linear minus Window plus Linear in scaled mean absolute error. Each model uses only 24 bins of recurrent history, with identical network architecture. Summary also retains the ten earlier sensor statistics. Both learners are allowed the same history of available forecast errors. A negative difference favors Summary. We ask if sensor-state memory and error-based personalization convey complementary predictive information.

## Data and clock

Use the exact recordings, no-diary evaluation, signal limits, coverage, times, mean of two seeds, eligibility, folds and fit digests from [the state study](STATE_PROTOCOL.md), [time-aligned comparisons](RECOVERY_PROTOCOL.md) and [external check](GLUCDICT_PROTOCOL.md). We will use all Brno fits grouped by held-out person for Brno and the all-Brno fit at Duke and Glucdict. We also use the earlier, separately trained Fixed weights from [the chronological replay](REPLAY_PROTOCOL.md) including the existing fold assignments. No more fitting or model selection. No measurements are synthesized in this comparison.

Use people as the unit (56 Brno, 15 Duke), and recording folders for Glucdict (13, compared with 12 reported participants). Always run local and UTC sensitivity at Glucdict, with independent resets across clock segments. Unknown membership weakens interpretation of interval estimates. Use no linkage and no release of smaller units. Assume each sensor interval arrives at its end. Count a new measurement at the issue time as known.

1. For the ordinary task, issue each half hour with at least 18 observations per signal in the latest 24 and both in the last bin. Score the available 30, 60 and 120 minute targets for issues at least one day after session start. A label need not arrive for the forecast to have been issued. Describe the first day separately. Learning starts on the first eligible prediction, never at the analysis cutoff.
2. In the overlap task, use those eligible A in [the archive comparison](RECOVERY.md) with T = A + 60 minutes past the first day boundary (inclusive) and the 12 originally complete subsequent pairs. Use **only forecasts made at A**, including all corrections as of A. Score A + 90 and A + 120, exactly the targets T + 30 and T + 60 of the no-new-information challenge. No observation after A can enter any forecast for that issue. No need to artificially remove a reading or repeat an update for a stored forecast. This selection enriches for well-recorded periods. It has no implication for a naturally silent hour.

## Frozen predictors and personalized learners

Compute all 24 steps of Fixed, Window, Summary and Stream. Use no action or meal log in the history or future. The three main fits differ in the amount and type of older state they carry. Fixed is a different two-hour model with a different training schedule. Do not interpret a difference from Fixed as an isolated change to state length.

Each model receives the same two separate updates, an intercept-only correction (Offset) and the existing six-feature ridge correction (Linear). No hidden state or parameter is transferred between them. For each model, recording segment, lead time and signal separately, learn from that model's **original, unadjusted**, time-stamped errors. Use the same clipped level and time features, ridge penalty 32 including intercept, residual clipping ±2 and final correction cap ±1 in standardized units as in [the replay](REPLAY_PROTOCOL.md). The full-history correction may use only labels received by the current origin. No other person, other session, other lead, other channel or self-prediction as a label. No recursive feedback of adjusted forecasts into the predictors.

## Scores and checks

Average absolute error over observations within unit, signal and horizon. Require at least one observation in every cell. Average glucose scaled by 20 mg/dL and pulse by 15 bpm equally across signals and horizons, then give each unit equal weight. Report all issued and label counts, physical MAE by cell and scaled MAE, paired scaled and physical differences, counts favoring the first, and intervals from 10,000 paired resamples of units with training fixed (default_rng seed 26817 reset per contrast). Omit scores below five complete units. Report the range after omitting one unit. Glucdict intervals assume independent folders, an unresolved assumption. No pooled estimate across sites or clock alignments. Comparisons outside the primary are descriptive, without multiplicity adjustment.

- For all three versions (unadjusted, Offset, Linear), compare Summary minus Window, Stream minus Window, Stream minus Summary and each against Fixed under the same correction. For each fit compare Linear with its unadjusted and Offset versions, and Offset with unadjusted. Show the paired change in the Summary minus Window contrast after Linear. Do not interpret this arithmetic change as mediation.
- Reconcile the original forecasts, counts and the archived Fixed plus Linear with earlier reports. Check all online updates at selected prefixes independently by direct refitting, with no post-issue rows and without reusing the batch features. Test invariance to changes in later outcomes, missing labels, same-bin arrivals, segment resets and zero previous outcomes. Repeat on the second set of weight files and compare output bytes.
- The goal is to choose baselines for a future world model. Neither the personal parameters nor the recurrent vectors are known physiological processes. A transfer difference may reflect activity, population, clock, recording method, coverage, intervention or error distributions. No claims about real-time availability, causal effects, safety or clinical utility.

## Sources

[Šaclová et al., BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Cho, Kim, Bent and Dunn, BIG IDEAs v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). [Sean Pikulin, Glucdict v1](https://doi.org/10.6084/m9.figshare.25939312.v1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Prior transformations are linked above. This work estimates local error corrections and publishes only aggregate differences.
