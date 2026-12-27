# Can a multi-region heat model track changes in skin temperature?

This repository plan predates calculation of errors and fitted weights. No external registration. We have read the protocols, checked the reference simulator on its default settings, and inspected file structure, coverage, environmental ranges, duplicate clocks and repeated anthropometric combinations. We know the locations of fan pulses from the air-speed record. We have not evaluated the models on these outcomes.

## Replay conditions

* [Vellei et al., La Rochelle](https://doi.org/10.6084/m9.figshare.21543279.v3), version 3, [protocol](https://doi.org/10.1016/j.buildenv.2022.109677). Four cyclic warming and cooling conditions. There are 72 exposure IDs, with 32 in the warm and 40 in the cool season. The README allows one visit per season. Only 60 distinct age, sex, height and weight combinations occur. Do not assume 72 independent people or link records by demographics.
* [Vellei et al., Perugia](https://doi.org/10.6084/m9.figshare.21878520.v1), version 1, [protocol](https://doi.org/10.1038/s41598-023-29615-8). Four intermittent neck-directed fan exposures per person, 14 participants. Use as an external change of forcing. It is a different intervention. Neither set can establish heat safety, sweating accuracy, core temperature or transport to exercise.
* Both are public CC BY 4.0 datasets (DataCite records). Use the four workbooks SCHEDULE, ANTHROPOMETRIC, ENVIRONMENTAL and SKIN TEMP in each version. Check SHA-256. Never put individual data into the app. Do not use subjective responses.

## Alignment

Use one clock per exposure ID relative to its first skin sample. Average duplicate readings at a site and minute before aggregation. There are four such duplicate minutes in La Rochelle, all in the first 23 minutes. Never join rows just by row order. Use minute 0 through 180 for La Rochelle and 0 through 130 for Perugia, as specified by the protocols. The latter sheets extend to 140. Require complete minute-level air temperature, mean radiant temperature, relative humidity and air speed for the input intervals. For a measurement at minute m, use forcing at minutes 0 through m − 1. No target skin temperature enters the heat equations.

For each sensor and simulation separately, reference the five-minute mean at minutes 26 through 30 inclusive. Evaluate changes from this baseline in disjoint five-minute blocks ending at 35, 40, and so on. Use complete five-minute blocks only. Primary channels are chest, arm and forearm, available in all 72 records in La Rochelle. Map these to JOS-3 chest, the average of left and right shoulder segments, and the average of left and right arm segments respectively. The sensors sample points, while the model represents whole segments. Do not infer instrument type from a missing channel.

## Locked models

1. Persistence predicts zero change throughout.
2. Replay [JOS-3](https://doi.org/10.1016/j.enbuild.2020.110575) in [pythermalcomfort](https://doi.org/10.1016/j.softx.2020.100578) 4.9.1. Use recorded age, sex, height in metres (convert from cm for La Rochelle) and mass in kg, with default 15% fat, cardiac index, neutral initialization and thermoregulatory options. Use sitting posture, uniform 0.6 clo and physical activity ratio 58.15 W/m² times recorded met divided by resting W/m². Step by 60 s. Use unrounded node temperatures. For La Rochelle use the recorded air speed uniformly. Also report the unanchored absolute temperature error.
3. Learn one nonnegative slope per site, through zero, by least squares on changes. Use either the simulated change or a simple filtered environmental temperature change as the sole predictor. For the latter, start at the average of air and mean radiant temperature at minute 0, then move a fraction 1 − exp(−1/10) toward the current average per step. Use the same five-minute blocks and baseline. Fit using the training exposures only, once per fold. No hyperparameter search. Set a slope to zero if the input is identically zero.

For the learned models, hold out **all four** concurrent exposure IDs sharing the same start and train only within the same season. There are 18 session folds. Restricting the training set to one season avoids matching two visits described by the README. The experiment compares conditional responses under known room conditions. It is not a forecast of the room itself.

## Reporting

Primary contrast in La Rochelle is JOS-3 minus persistence for mean absolute error of changes in °C. Average over time per site, the three sites per exposure and exposures overall. Also report site, season, condition and session results, counts improved, and signed bias. Give separate 95% descriptive percentile intervals by season for the primary contrast. Resample session means 10,000 times within each season using NumPy default_rng(108301), cool then warm, sessions sorted by start. No pooled confidence interval across potentially repeated people. Report learned models as secondary comparisons. Do not claim the best of several estimators as a confirmatory result.

For Perugia, compare the same fixed simulator with the observed speed applied to (i) all sites or (ii) neck only, keeping the other regions at 0.1 m/s. The anemometer was 90 cm behind the neck. Neither is a measurement of the local air-speed field. Report the three primary sites and neck separately, plus a mean over the three primary sites. Test the three gains learned from all of La Rochelle on these three sites without any refitting. This is a stress test. Do not turn an environmental response fit into a personal predictor. The independent web implementation must match the reference on synthetic trajectories before any use in the body view.
