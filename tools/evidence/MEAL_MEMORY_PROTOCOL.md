# Does the model need the right person's earlier meals?

[Population filter and estimates frozen at 9440181](https://github.com/yj-yu/human-worldmodel/tree/944018134dece779c355c5698c839a8f5a21efa3/tools/evidence/FOOD_TRANSFER.md) · [Learning plan](../../docs/17-action-world-model.md)

## Question and scope

Learning from a person's history can correct a systematic error that is common across a whole study. Does their own history help **more** than another person's history of the same length when predicting how two meals differ? We need a way to falsify the claim of personalization.

This protocol precedes fitting and scoring the new adaptation rule. The public data, including many glucose outcomes, have already been analyzed in this repository. This is an exploratory engineering test. Do not change the default organ model or recommend a dose on the basis of these results.

## Data and clock

1. Start with the frozen **Macros** coefficients and minute recurrence in [FOOD_TRANSFER_PROTOCOL.md](FOOD_TRANSFER_PROTOCOL.md). Verify `food_transfer_results.json` SHA-256 `d3c798ed0696bd13b35aac618cf43c0e04e7c270358f73b9ca5b4bce5b04b41d`. The training population is Wu, seven standardized foods with almost equal carbohydrate. Use the vector of total carbohydrate, fat, protein and fiber, in grams. Do not use sugar, food ID, actual time of day, any baseline measurement or physical-model output as an input. Meals start from zero filter state with the default 46-bin intake pulse. The readout weights can accumulate across meals.
2. Primary source is [Šaclová et al., BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use exactly the recording files, units, composition and selection from [the earlier sensor protocol](SENSOR_PROTOCOL.md), `sensor_sources.release`, `brno_record` and `sensor_study.isolated`. Use the original meal timing. As before, fiber is unavailable and set to zero. Retain the earlier selection based on early sensor coverage for comparability. No early reading enters these forecasts. Expect the same 652 isolated meals in 58 people. Keep files with the same person key separate during learning. Group them for scoring. Sort eligible meals within recording by their logged time.
3. Repeat on [Cho et al., BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Use the same 150 eligible meals in 14 people as `meal_external.release`, in order within person. Take the 60 and 120 min target values only. These logs include fiber. Never transfer local updates across participants, sites or recordings.
4. Outcomes are **changes** from pre-meal CGM at 60 and 120 minutes in mg/dL. Baseline median in [−15, 0), nearest measurement within 2.5 min of each endpoint. Eligible meals start more than 180 min after a preceding logged meal, and have no following recorded intake within 120 min. By the next eligible start both labels of all earlier eligible meals are available under prompt delivery. Conditioning on future meal separation and observed outcomes is retrospective sample selection. Treat each food vector as supplied before prediction. Do not claim that advance plans were available to the original participants.

## Personal readout

For each meal `X` has two rows of 12 delayed nutrient signals at 60 and 120 minutes. With frozen coefficients `w` form the population forecast `m = Xw`. Every additional model predicts `m + Zb` with the following columns.

- **Scale** uses one column `0.35 m`.
- **Adaptive** uses that column, then each column of `X` multiplied by 5 for the first three, 2.5 for the remaining nine. This permits changes to timing and composition sensitivity as well as gain.
- The two multipliers and the nominal noise scale below are fixed numerical assumptions. The penalties give a low-dimensional adjustment priority. We have no evidence that the coordinates or scales correspond to physiology.

Fit `b` with no intercept using the completed meals available at prediction time. Minimize

```text
sum over meals [mean over 60,120 of (y − m − Zb)²] / 20² + sum of b²
```

The coefficients initially vanish, so the untrained adaptive forecast equals the population forecast. No clipping or tuning. Use the same learned parameters to evaluate both test meals, retaining predictions from the instant of issuance. Both models can be mapped back to weights for the original minute recurrence. Check the browser's sequential update against a fresh augmented least-squares calculation. Additional controls are a frozen population forecast, zero change (hence zero difference), and a per-time mean over training meals in the local recording (also zero difference).

## Primary comparison

Take every Brno recording with **at least five** eligible meals. Train on the first **three**, evaluate the difference between meal 5 and meal 4 at 60 and 120 min, giving equal weight to both times. For each test recording separately, compare the **Adaptive** absolute error using the correct prefix against the expected absolute error using the first three meals of a **different person** in the same cohort. Enumerate all such donors from eligible recordings. Give each donor person equal weight, then each eligible recording within donor equal weight. Average losses after prediction, never the donor parameters. The donor exercise is a retrospective negative control, with no shared calendar axis across people.

The single primary estimate is **own minus other** in mean absolute error (MAE, mg/dL) for that two-meal difference. Average eligible recording scores within each recipient, then recipients. Report counts, number of people improving and descriptive limits from 10,000 paired recipient resamples, NumPy default RNG seed 20261221. Treat fitted prefixes and the donor pool as fixed. A negative estimate favors matching history. Compare to the frozen prediction as well. Even evidence favoring matched history need not indicate accurate absolute forecasts or causal effects. The donor contrast can reflect similarity in diets, procedures or sensor calibration.

## Secondary and diagnostic comparisons

- In the same test also report separate meal MAE, MAE of the time-averaged difference and sign agreement on that average (half credit within 10⁻¹⁰ of zero). Use the same weights. Include Scale and the controls. Compare own and other histories to the population baseline. A zero-difference prediction can beat fitted contrasts.
- Repeat with six prefix meals and the next pair in recordings with at least eight. Repeat both prefix lengths on Duke. Omit donor comparisons with fewer than five distinct recipients. Report differing sample counts. Do not interpret improvement across these groups as a learning curve.
- Within each recording with ≥3 eligible events, form **all** consecutive test pairs with at least one prior meal. Predict each pair using the entire prefix strictly before the earlier member. After issuance, allow that earlier meal to train the next pair. Report the same metrics without donor controls. Also score separate one-step predictions for each meal with at least one prior in recordings of length ≥2. Average observations within person and people equally. Evaluate the two sources separately. Distinguish the use of overlapping pairs from independent replications.
- Verify coverage, prefix isolation by replacement of every current and later label, exact equality for zero support, invariance to permutations of completed episodes, and agreement of desktop and browser coefficients and forecasts. Include synthetic tests with known time order. Keep participant records, individual weights, residuals and forecasts out of version control. The browser may learn in memory from an explicitly provided local file. No upload or default persistence.

This design tests transfer across days and meals within a sensor log. It cannot distinguish what would have happened under an unobserved intervention. It does not validate the physiology of glucose appearance, insulin or urine. Report adverse results and limitations regardless of direction.
