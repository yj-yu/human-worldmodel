# Does the present window state help forecast indoor CO₂?

## Evaluation plan

This plan was written after inspecting the release descriptions, headers, published missingness and first and last rows, before fitting a model or computing test errors. It is an internal protocol, without formal preregistration.

### Question

Does an observation of the windows available at the forecast origin improve a 30-minute forecast of zone CO₂ beyond recent CO₂, calendar, zone identity and current outdoor weather? Can the same predictor anticipate changes during periods of elevated CO₂? HouseZero is one naturally ventilated research building in Cambridge, Massachusetts. Its automated windows respond to measured conditions. Predictive information need not indicate a causal effect of opening a particular window.

### Inputs and separation

Use only the CO₂, window and weather CSVs in two successive releases by Harvard CGBC at GSD. Train on [June 2024 through May 2025](https://doi.org/10.6084/m9.figshare.30260233.v1) and test once on [June 2025 through May 2026](https://doi.org/10.6084/m9.figshare.32790984.v1). Both are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use all 15 reported CO₂ zones. Map each combined zone to the mean of its constituent façade window position percentages. Exclude skylights and the basement damper from this measure. Use the released timestamps, offsets and units. Sort each stream by UTC before matching. In the second year, zone CSVs interleave repeated local times during the autumn clock change while the weather CSV runs in chronological order. Check uniqueness and a one-minute UTC step. Use local time for calendar features. Keep targets, history and inputs entirely inside their release.

At every half hour, take CO₂ at the origin, 5 and 15 minutes before, plus the current outdoor air temperature, wind speed, rain flag and window position. Match the available rows for all models, dropping missing or invalid observations. Accept positive CO₂, finite temperatures, non-negative wind speed, binary rain and window positions from 0 through 100%. Require every constituent in a combined zone. No interpolation across missing values. No readings after the origin enter features. Evaluate only at observed targets 30 minutes later. Record valid forecast counts, coverage by zone and month, and the overall and elevated subsets. Elevated means at least 700 ppm at the origin and serves only to characterise a less common regime.

### Models and scoring

- Compare holding the current CO₂ fixed, a straight-line extrapolation from the last 15 minutes, a ridge model without windows and the same ridge model with the window observation. The prediction target for the learned models is change in ppm. Standardise on training rows only, include an unpenalised intercept and use a fixed ridge penalty of 0.001 on mean squared loss. No hyperparameter search.
- Base features include excess over 420 ppm, positive parts above 550 and 700 ppm, two historical changes, local hour and season harmonics, weekend, weather and zone indicators. Allow excess to interact with the time, weather and zone indicators. Use one sine and cosine pair per period, local day of the year over 365.25 for the season, Celsius, m/s and binary rain. Add fractional window position and its products with excess, 15-minute change, wind and absolute indoor–outdoor temperature difference using a fixed 22 °C indoor reference.
- Primary contrast is the difference in mean absolute error between the window and no-window ridge models over all matched zone-times. Negative values favour adding the window. Report signed bias, RMSE, errors by month and zone, and the same comparison on elevated origins. Keep the second year out of feature design and fitting.
- Quantify variability using paired resampling of simultaneous time blocks across all zones. Draw 10,000 circular moving-block bootstrap samples of seven consecutive calendar days at a time with seed 9031. Trim each sample to the test year length and compute the two-sided 2.5th and 97.5th percentiles of the row-weighted MAE differences. Check sensitivity to 28-day blocks. The interval is conditional on one site, its controls and this period. It does not estimate variation across buildings.

The apartment's air volume, outdoor concentration and air exchange settings are separate modelling assumptions. Do not infer a window's physical exchange rate, a person's respiration or a safe exposure level from this benchmark. See the [data descriptor](https://doi.org/10.1038/s41597-026-07720-3) for instrumentation and control context.

## Result

The [plan at commit 3d5b8fe](https://github.com/yj-yu/human-worldmodel/blob/3d5b8fe/tools/evidence/WINDOWS.md) predates fitting. The table shows errors from the next year in the same building. Bias is predicted minus observed. The data releases contain 525,600 timestamps each. After reserving 15 minutes of history and 30 minutes for the outcome, 17,518 half hours × 15 zones gave 262,770 possible pairs per year. Training retained 248,295 (94.49%) and testing retained 252,363 (96.04%) on 357 days. The elevated subset contained 21,151 pairs on 257 days.

| 30-minute forecast | MAE, ppm | RMSE, ppm | Bias, ppm | MAE at ≥700 ppm |
| --- | ---: | ---: | ---: | ---: |
| Hold current value | 14.42 | 30.30 | −0.01 | 37.71 |
| Extend 15-minute slope | 24.16 | 49.92 | +0.06 | 58.20 |
| Ridge, 51 features | 13.96 | 29.26 | +0.76 | 35.90 |
| Ridge, 56 features including windows | 13.92 | 29.01 | +0.57 | 35.26 |

Window information reduced pooled MAE by only **0.0433 ppm** (0.31%). The 95% seven-day interval for the signed change was [−0.0820, −0.0039] ppm. With 28-day blocks it was [−0.0860, −0.0022]. At elevated origins the change was −0.6306 ppm, with intervals [−0.8507, −0.4459] and [−1.0198, −0.3710]. A narrow interval for the mean difference does not imply precision for a single future reading.

The direction varied. MAE decreased in 13 of 15 zones and 9 of 12 months. In zone 24 adding the window increased MAE from 22.73 to 24.24 ppm. Holding the measured value there gave 22.19 ppm. These are descriptive subgroup checks. Missing periods, changes in occupancy and adjustments to the control system could all affect transfer. The analysis provides little reason to rely on a more complex model at a different site. A useful replication would hold out an entire building with measured occupancy, outside CO₂ and tracer-based air change rates. Controlled changes to opening area would help separate ventilation response from the controller's response to CO₂.

## Relation to the apartment

In the [interactive apartment](https://yj-yu.github.io/human-worldmodel/#world/home), a person’s simulated oxygen uptake drives a [one-zone mass balance](../atlas/HOME.md#room-air-and-the-sliding-window). It uses a fixed respiratory quotient and a temperature correction as described by [Persily and de Jonge](https://doi.org/10.1111/ina.12383). In this study we observe real zone CO₂ but lack individual oxygen uptake. Neither the small forecast gain nor the published control logic identifies an apartment exchange rate.

## Reproduce

The [results file](window_results.json) includes counts, three metrics per model by zone and month, and both bootstrap intervals. The script trains anew with each invocation. Use Python 3.12 with NumPy 2.5.5, pandas 3.1.2 and an IANA time zone database. The six source files total about 355 MB. The downloader verifies byte length and SHA-256, and only runs with the explicit flag. Place the cache outside the repository.

```sh
work=$(mktemp -d)
python tools/evidence/window_forecast.py "$work" --download > "$work/forecast.json"
cmp "$work/forecast.json" tools/evidence/window_results.json
python -m pytest -q tests/test_window_forecast.py
```

Omit `--download` to repeat offline. The synthetic tests cover the autumn clock change, matched masks, aggregation across multiple sashes, exclusion of future readings, paired resampling and the published counts. The training data and coefficients stay outside the Studio. A user opening the apartment makes no request to the data providers.
