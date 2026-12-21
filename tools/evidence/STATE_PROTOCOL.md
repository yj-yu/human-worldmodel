# What has to survive across an observation gap?

[Earlier streaming study](STREAM.md) · [Training protocol](STREAM_PROTOCOL.md) · [Korean roadmap](../../docs/35-training-plan.md)

## Status and question

This is a time-stamped follow-up after seeing results for both sites in the streaming study. We know that the persistent model improved over a separately trained short model on artificial one-hour outages at both sites, but only at Brno during ordinary use. We have also seen earlier online personalization and meal experiments. None of the new summaries has been trained or scored. These are exploratory analyses of reused data. There is no independent confirmation cohort.

Does the benefit during the outage require keeping the recurrent hidden vector? A small causal state could preserve the useful information. In particular, an individual's typical levels might suffice even without knowing when older values occurred. We will distinguish the information available to each fit. No trained network is forced to work with a shorter input at evaluation in the main comparisons.

## Controlled fits

Keep the [original protocol](STREAM_PROTOCOL.md) for data sources and checksums, clocks, five-minute bins, eligibility, masks, 32-dimensional GRU, 28 inputs, optimizer, 16 epochs, batching, target weights and both seeds (1701, 2903). Use the same 22,006 eligible Brno training origins before group exclusions, seven evaluation folds with their neighboring folds excluded, and all Brno for transport to Duke. Reuse the verified Stream and Window fits. Fit **five** additional two-hour models with identical parameter count and matched initialization. Each origin starts with hidden state zero and reads exactly the latest 24 bins. As with Window, no parameter update occurs between processing the first and last of those bins. Changes below concern only the deterministic sensor state at the **left boundary** of the two hours, before reading any of the 24 bins. Apply these changes in training and evaluation.

For each channel in a recording, take all earlier bins from that recording only. Let N be the number of nonmissing readings. Standardize and clip each observed value to [−3, 3] as in the original slow statistics. Let m and q be their unweighted first and second raw moments, zero if N = 0. At the boundary, w is the sum of per-bin weights `2^(-age_in_bins/144)` over observed bins, with the most recent earlier bin having age zero. Let u and v be the similarly weighted sums of clipped values and squares. The coverage depends only on the time and presence of measurements. The table specifies the initial slow state (sum, square sum, effective count) for each channel.

| Fit | Slow state before last 24 bins | Initial held level and age | Initial GRU |
|---|---|---|---|
| Window | 0, 0, 0 | Population center and 24 bins | Zero |
| Coverage | 0, 0, w | Same as Window | Zero |
| Mean | w m, w m², w | Same as Window | Zero |
| Spread | w m, w q, w | Same as Window | Zero |
| Weighted | u, v, w | Same as Window | Zero |
| Summary | u, v, w | Last level and age as in Stream | Zero |
| Stream | u, v, w | Last level and age as in Stream | Carried from older observations |

At Coverage, older standardized levels behave as if zero. Mean replaces those levels by the channel's earlier average, preserving the weight and removing earlier dispersion. Spread restores the unweighted second moment. For these two fits, reordering older observed values within a channel without moving missingness must have no material effect. Weighted permits recency to change first and second moments. Summary additionally preserves the last earlier measurement (unclipped standardized level) and age capped at 24 bins. The initial value of a never-seen channel follows Window. The last two hours and future use the original recurrence and shrinkage with no extra inputs. Summary must match all 28 Stream features on identical visible histories, even across missing bins. It need not have the same hidden state or weights.

Each adjacent contrast is a comparison between independently optimized predictors. It is order dependent and can reflect optimization as well as information. Stream vs Summary includes differences in the training history, truncated gradients and carried state. It is not an intervention on a person's physiology. Earlier activity can affect older hidden state in training when a diary is visible. At evaluation **all diary entries and availability are masked** throughout.

## Evaluation and primary comparison

- Use the same half-hour issues with at least one day of prior session time, the same common set of 13 complete preceding pairs for artificial masking, and the same release of outcomes as in [the original analysis](STREAM_PROTOCOL.md#analysis). The outage removes the last 12 pairs including the issue bin. The earlier pair remains visible. No earlier summary, target availability, corrected input or future reading may restore the masked observations. We deliberately force these predictions outside ordinary issuance criteria.
- **Primary**. Stream minus Summary on the Brno artificial one-hour outage with zero restored pairs, using the two-seed average for each predictor. Lower is better. Evaluate 19,440 issues in 56 people. Report the same contrast at Duke (3,695 issues in 15 people), without pooling sites.
- For each of the seven fits report absolute errors in physical units at 30, 60 and 120 minutes and a dimensionless score. Average over each person's available outcomes within signal and horizon. Retain people with all six cells represented. Divide glucose errors by 20 mg/dL and pulse errors by 15 bpm, average the six cells equally, then average people equally. Provide issued and scored counts. For the primary comparison and its Duke counterpart also report each seed separately.
- On the same masked set, restore the last 1, 3, 6 or 12 pairs. Also evaluate ordinary issues after a day with no artificial masks, including those lacking 13 complete pairs. Report the later row minus the immediately previous row of the table, Stream minus each alternative and Mean minus Window. In particular compare Stream with Mean and Spread before attributing any gain to the time ordering of older values. Look at glucose and pulse separately. Report negative, zero and positive findings.
- For differences use paired person resampling with 10,000 draws and percentile limits at 2.5 and 97.5 percent, `numpy.random.default_rng(26817)` per contrast, conditional on trained weights. Include counts of improved people and the range of leave-one-person-out mean differences. Secondary comparisons are descriptive and unadjusted. An interval including zero is not an equivalence test.
- Verify exact or numerically matched Stream and Window endpoints against the earlier study. Independently reconstruct the boundary states, vary the older order, perturb masked observations and outcomes, and test transitions around recording boundaries. Repeat fitting in a separate directory and verify aggregate checksums. Release code and aggregate diagnostics only.

The follow-up concerns a deliberately hidden period on originally well-observed histories. It cannot establish usefulness during device failure, timing of a biological process or individual treatment response. Prior-error adaptation and natural missing periods require different controls and will be handled separately. No automatic default change.

## Credit

Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cho, Kim, Bent and Dunn, [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). [Alignment and reuse](ROLLOUT.md#source-changes-and-reuse). The changes here are causal summary construction, model training, artificial masking and aggregation of errors.
