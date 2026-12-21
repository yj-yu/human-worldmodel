# Does the apparent value of glucose history travel between devices?

[Earlier length plan](HISTORY_PROTOCOL.md) · [Original GRU](ROLLOUT_PROTOCOL.md) · [Earlier paired-device study](DUAL_CGM.md)

This is a follow-up exploratory analysis. The two-hour versus final-glucose comparison already looks stronger on held-out Brno people than on Duke. Simply hiding older observations at test time looks much worse than refitting on restricted inputs. The two sources have similar stated five-minute glucose cadence, with different sensors, people, logs and processing. We have used CGMacros for repeated-meal comparisons and seen the file headers and documentation. We have not scored this contrast, built the new paired windows or trained the two eight-sample controls. Commit this plan before doing so. No endpoint or model selection based on these new results.

## Primary comparison

Use the [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658) simultaneous Dexcom G6 Pro (D) and FreeStyle Libre Pro (L) processed series in a **retrospective test of label dependence**. Freeze both two-seed Brno-only fits from the history study. Both keep two hours of pulse and all available past meal logs. One uses 24 five-minute glucose bins (long), the other only the last glucose (short). Hide all future logs (H).

For each retained origin and input device predict the **change** from that device's own final reading to +60 minutes. Score it against each device's observed change from its own final reading. Average absolute errors for D→D and L→L (same) and D→L and L→D (switched). Subtract short error from long within each pairing. The primary outcome is

```text
(long − short) switched − (long − short) same
```

in mg/dL. Positive means switching the outcome device makes longer history look less valuable. Neither sensor is a reference assay. An input never receives the other sensor's endpoint, its current value or an indicator of the scoring arrangement. A single device's baseline noise can enter both its reported change and a forecast. Repeat the same analysis at **absolute levels**, without baseline subtraction, to study sensitivity to that choice.

Average over origins within a person, then equally over people. Report paired 95% percentile limits by resampling participants 10,000 times at fixed fits with `default_rng(20261228)` reset per contrast. Show the counts favoring each side (ties at 10⁻⁸) and the range of leave-one-person-out averages. Always report all four cells and hold-last as a reference. Also score +120 minutes, the slope-change subset below, each device direction separately and the paired discrepancy between long and short predictions. Use the [segment overlap identity](DUAL_CGM_PROTOCOL.md#secondary-and-diagnostic-comparisons) as an independent check of the absolute-error switch cost. Suppress summaries for fewer than five people. All checks after the primary are descriptive with no multiplicity adjustment.

## Retrospective clock and exclusions

The [release](https://doi.org/10.1038/s41597-025-05851-7) interpolates 5- and 15-minute readings to one minute. [Saha's audit abstract](https://doi.org/10.5281/zenodo.23526695) describes why values at intermediate minutes can encode a later reading. **No CGMacros score in this analysis is an estimate of online forecasting performance.** We never fit on CGMacros, choose a device as ground truth, or infer the cause of a difference between sites. We will not deploy these data or derivatives as model assets.

- Use the pinned archive and participant CSV name rule in `dual_cgm_data.py`. Include files irrespective of whether they supply consumption fraction. Read only time, glucose, HR, meal type, carbohydrate, fat and protein. Derive the time of day from the supplied shifted clock. Sort by timestamp.
- At each half-hour boundary within coverage require exactly one record in each minute of [−120, +120), spaced 60 seconds apart, and both glucose series finite and in [40,400] mg/dL throughout. Use nonoverlapping five-minute bin medians, with the last input in [−5,0), the targets in [55,60) and [115,120). Require at least three valid one-minute HR summaries within [35,220] bpm for a pulse median. Keep the final pulse and at least 18 of 24 historical pulse medians. Use no later HR. Count ordered exclusions.
- Keep timing of supplied meals with reported grams, scaling and invalid-dose masking as in Brno. Grams are recorded estimates with unknown actual intake. Set activity and sleep unavailable throughout. The historical readings and clock fixed, later signals and logs must leave all inputs unchanged.
- As a sensitivity check require evidence that both processed curves have changed slope between the input and either scored bin. In the first 30 minutes after zero, require at least one absolute second difference over 10⁻⁶ mg/dL **on each device**, computed from triples entirely within those 30 minutes. This check screens out long linear runs extending to the label. It conditions on later observations and does not undo source interpolation. No post-origin values are features. Include all otherwise eligible windows in the primary comparison.

## Cadence and time span with the same observation budget

As a separate control use the original grouped Brno folds and Duke test, then apply frozen Brno fits to CGMacros. Fit two new predictors with eight potential prior glucose bins including the last.

- **Spaced** keeps zero-based positions 2,5,…,23 of 24 (last of each 15-minute block).
- **Recent** keeps positions 16,…,23 (eight five-minute bins). Both keep pulse and all other channels unchanged.

Use the exact seeds, folds, training settings and missingness semantics of [the preceding history study](HISTORY_PROTOCOL.md). Train twice, verify hashes. In the original 22,006 and 3,795 origins score H at +60 and +120 minutes, and compare the full, last, spaced and recent fits. Repeat where every historical glucose bin is observed to fix the count at eight. Report spaced minus recent MAE, and the error of the unrestricted predictor given only the eight spaced bins at evaluation. On CGMacros report same and switched error with both baseline conventions. A wider spacing also changes the ages of retained measurements. This models an input restriction, not a change of physical device or native sampling rate.

Release code, hashes and aggregate tables only. Data and checkpoint paths stay outside version control. No participant values, assigned matches, calibrated personal forecasts, clinical decisions, urinary outcomes or causal estimates.

## Attribution and use

- Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Time restrictions and model training.
- Cho, Kim, Bent and Dunn, [BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). External score only.
- Das et al., [CGMacros](https://doi.org/10.13026/3z8q-x658), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). This noncommercial research analysis aggregates windows and compares predictions across devices. Any adapted CGMacros materials remain under that license. See [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215) and [source terms](https://physionet.org/content/cgmacros/1.0.0/).
