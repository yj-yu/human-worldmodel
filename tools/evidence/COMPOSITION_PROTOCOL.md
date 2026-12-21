# Can a transition trained on separate actions combine a meal and movement?

This is a time-stamped project plan for an exploratory analysis of a **previously analyzed cohort**. No registry entry. We have seen [marginal performance and activity coverage](ROLLOUT.md), [meal delay](DELAY.md) and [history comparisons](HISTORY.md). We counted diary combinations before locking this plan. We have not fitted the exclusion arms or scored these contrasts. Publish all comparisons, including reversals.

## Target

A text instruction may put two familiar actions into a new sequence. Test an explicit restriction on the **records visible to the transition**, independent of wording. The question is whether a network that never sees both log types in one four-hour training example is more accurate when it runs the combined plan once than when we add its two separately predicted changes to a common reference. Study held-out people with both entries in their next two hours. Score only what the same people actually did.

A joint response could help, hurt or do neither. If a coherent shift away from additivity fails to reduce error, a striking interactive response in the viewer does not establish that it is more faithful. No record gives the outcomes of the other three schedules. These comparisons cannot identify causal effects, determine a safe activity, predict urine glucose or establish equivalence.

## Data and folds

Reuse Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Follow [the frozen origin construction](ROLLOUT_PROTOCOL.md), official checksums, QRS-derived pulse, glucose conversion, clock, five-minute diary encoding, masks and caps. Retain the same 60 sessions, 56 people, 22,006 origins and availability requirements. Every 30 minutes, use two hours of paired sensor and diary history followed by two hours of sequential prediction without new sensor values. Targets summarize the bin that just ended. Eligibility conditions on coverage, including endpoints in the future. Preserve every session of a person in one fold. Never train on a calibration or test person in the corresponding grouped comparison.

A meal is a recorded onset even with unknown nutrients. Movement is **any positive fraction** of walking, running, cycling, strength or other activity. Include ongoing activity, brief fractions and entries without a complete dose. Sleep is a distinct covariate. An empty log does not guarantee absence of activity. Consecutive bins may belong to one bout. The first active bin in the future is the first visible movement for this analysis, not necessarily the start of a bout. The two entries can be in either order or in the same bin.

Before fitting we counted 3,419 of 22,006 examples with both types anywhere in four hours. The next two hours contain both in 1,494 origins from 55 people. The first meal precedes the first active bin in 593, follows it in 849 and shares the same bin in 52. The other 20,512 future windows include 7,407 with meals alone, 1,032 with movement alone and 12,073 with neither. These counts concern overlapping windows, not independent exposures.

## Four fits

Use the [original estimator](rollout_model.py), unchanged 32-unit GRU, seeds 1701 and 2903 averaged, data masks, 16 epochs, participant weights, scaling and optimizer. Perform the exclusions **before** random training masks. The recurrent state starts at zero for every history. Use the original seven test folds with a separate excluded calibration fold. Fit a separate two-seed model on all eligible people in each arm for software checks and later use. Never score the all-person fits against Brno outcomes.

1. **Apart** removes every example with both log types anywhere in its 48 input bins. Retain 18,587 examples. A training history or target can still contain the physiological aftermath of earlier unrecorded or out-of-window actions.
2. **Random** keeps the same count per person as Apart. Within each person sample that many origins without replacement in source order using NumPy `default_rng(21871 + person_index)`. Sort selected positions back to source order. The two fits have identical per-person counts and optimizer step counts. This control does not match time of day or marginal movement exposure.
3. **Separate futures** excludes only examples that contain both types in the 24 future bins. Histories with both types and cross-boundary pairs remain eligible.
4. **All** uses the existing original grouped weights with no exclusion. Verify the previous full-fit and fold signatures.

People are disjoint between training and scoring. Overlapping windows within training may share measurements. Exclusion concerns the recorded inputs to any one GRU reset and does not remove every biological co-exposure in the cohort. Report retained exposures by arm. For each new arm train twice from scratch and verify fitted file digests. Do not tune or select seeds, arms or cutoffs using the comparisons.

## Four trajectories from one state

Hold the entire history, clock and future sleep fixed. Reveal logged events as the model advances through the 24 bins. Retain known diary flags. Removing a meal sets the meal flag and all three nutrient values to zero with the empty-bin dose status set to known. Removing movement sets all five fractions to zero. Use the following readings in physical units at every step.

| Symbol | Meal log | Movement log |
|---|---|---|
| Z | empty | empty |
| M | recorded | empty |
| A | empty | recorded |
| J | recorded | recorded |

The additive prediction is `D = M + A − Z`. Compare it to `J`. The difference `J − D` must be zero up to numerical precision before the first bin containing or following **both** inputs. Check this on every prefix. Also run **Unknown**, the original history-only policy with all future diary values and availability flags hidden, including sleep, **Hold**, the last observed pair, and the direct ridge on the recorded schedule at the three standard endpoints. An empty known log and an unavailable log have different meanings.

Only the observed joint trajectory supplies labels. Emptying a channel is a model-input operation. Knowledge of the realized entries, including the one in the target bin, is **retrospective**. Unrealized intentions, reporting delays, confounding and shared device errors all limit interpretation.

## Estimand and checks

* **Primary** is the signed change in normalized absolute error, **Apart J minus Apart D**. For each origin select all future bins from the later of the first meal and first movement bins through bin 24 inclusive. Require both observed signals in each scored bin. Each joint origin has both at 120 minutes by design. Compute the two means of absolute error over selected bins, then average origins within each person, then people equally. Normalize the glucose and pulse means by 20 mg/dL and 15 bpm respectively and average. Negative favors one joint rollout. No additional clinical margin or formal significance test.
* Report the same per-signal MAEs, normalized score, change and mean absolute model interaction `|J−D|` for all arms. Report J against each single-log trajectory, Z, Hold and Unknown. Compare Apart J with Random J, Separate futures J and All J, and compare the J-minus-D change in Apart versus All on the same people. Include the pooled counts, per-seed primary contrasts and the direction of individual mean differences. Subtraction of two fitting regimes does not isolate a biological interaction.
* Repeat the joint-versus-additive comparison by first log order, any recorded walking, absence of an active bin immediately before issue, and at least three bins **after** the later first entry (exclude the later bin and the next two). Use only origins with a scored pair. Separately score the 30-, 60- and 120-minute endpoints requiring both entries by that endpoint, including the direct ridge. Use all arms. Report the three endpoints for all other origins by available log combination as a context check, with J, Unknown, Hold and ridge. For each arm, the ridge is trained on the same retained examples as the GRU.
* For each paired contrast with at least five people report 95% percentile limits from 10,000 whole-person resamples, resetting NumPy `default_rng(21872)` at each contrast, and leave-one-person-out extrema. Hold the seven prediction fits fixed. These limits omit training variability and dependence induced by shared training sets. Suppress estimates for smaller groups. Secondary comparisons are descriptive and unadjusted. Agreement across two fixed seeds does not exhaust optimization uncertainty.
* Verify known-empty versus missing flags, numeric additivity of the linear comparator, common-prefix equality, no future sensor leakage, fold isolation, origin and person denominators. Cross-check the primary computation with an independent implementation of the action edits, recurrent forward pass and aggregation. Publish group statistics, code and digests. Retain individual records and person-level outcomes outside the repository.

This plan cannot be externally replicated using only the meal logs from the existing Duke comparison. A future external test needs concurrent meal, movement, pulse and glucose recordings with compatible timing, plus an account of any interventions and device processing. Do not substitute wearable intensity proxies into this primary analysis.
