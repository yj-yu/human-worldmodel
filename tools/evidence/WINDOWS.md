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
