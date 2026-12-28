# Do two easy walks help predict a pulse difference between two faster walks?

[Locked analysis plan](https://github.com/yj-yu/human-worldmodel/blob/f1533977c6139483d66ede5e57238bd7560e9c9c/tools/evidence/PACE_PAIR_PROTOCOL.md) · [Source screening and original level comparisons](WALKING.md) · [Aggregates and trained coefficients](pace_pair_results.json) · [Compare two moving bodies](../../docs/99-motion-compare.md)

## A negative result with a strong simple control

A ridge regression learned in younger adults did not gain accuracy on the primary test when given two earlier pulse readings. The feature addition changed mean absolute error (MAE) by **+0.079 bpm** with a paired 95% bootstrap interval **[−0.141, +0.307]**. This interval includes both modest improvement and harm. Performance was measured in two older age bands, weighted equally. All participants come from the same CADENCE-Adults research programme. These files have been used previously for other questions in this repository.

For 2 to 3 mph, the younger group's **single mean difference**, +11.81 bpm, transferred with MAE 3.05 bpm. The augmented model had 1.24 bpm higher MAE [0.58, 1.87]. Comparing only with the default simulated pulse would have favoured that same augmented model by 1.92 bpm. The choice of baseline changes the conclusion. There is no basis here to personalize the simulated heartbeat with these readings.

### Measurements and predictions

Each target is one person's faster minus slower measured heart rate. Use the Polar mean from 165 to 285 seconds of each five-minute walk. The input walks at 1.0 and 1.5 mph share no observations with either endpoint. The prediction is issued without the two target readings. A positive value indicates a higher pulse in the faster stage. The two speed pairs share people, the lower endpoint and the low-speed features.

From the pulse file covering ages 21–60, 155 of 156 codes were in range. In the older file, 97 codes cover 550 rows and five rows repeat an existing speed within a code. Only 60 codes satisfy both the identity check and the complete half-mph progression rule. Of these, 55 meet the profile limits. No attempt was made to infer identities. Requiring the four pulse measurements reduces counts further.

| Target and group | Complete pairs | Observed mean change | Observed P10, P50, P90 | Default mean change | Default MAE at the two speeds |
| --- | ---: | ---: | --- | ---: | ---: |
| 2 → 3 mph, 21–40 (train) | 74 | 11.81 | 7.58, 11.45, 16.64 | | |
| 2 → 3 mph, 41–60 | 76 | 11.61 | 6.70, 11.70, 16.70 | 6.29 | 6.59, 9.16 |
| 2 → 3 mph, 61–80 | 44 | 12.60 | 8.00, 11.90, 17.90 | 5.76 | 6.65, 11.71 |
| 2 → 3.5 mph, 21–40 (train) | 70 | 21.78 | 15.06, 21.25, 29.77 | | |
| 2 → 3.5 mph, 41–60 | 71 | 21.99 | 12.90, 21.30, 30.60 | 9.45 | 6.69, 14.46 |
| 2 → 3.5 mph, 61–80 | 36 | 23.02 | 15.80, 22.60, 32.40 | 8.76 | 6.43, 18.19 |

Speeds of 2, 3 and 3.5 mph equal 3.218688, 4.828032 and 5.632704 km/h. Percentiles describe the retained observations. They are unsuitable as a new person's prediction limits. The simulator uses measured resting pulse and age, a fixed fitness of 44 mL/kg/min, height 170 cm and mass 72 kg. Its two clocks start from rest. It averages model values every second on the same window by the trapezoid rule. The experiment increased speeds in sequence with two-minute breaks and stopping criteria. Residual elevation, sequence effects and the selection of faster walkers may affect these comparisons.

### MAE of the within-person difference, bpm

| Target and group | Zero | Train mean | Default | Mean bias correction | Flat cost | Base ridge | Augmented ridge |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 mph, 41–60 | 11.61 | 3.23 | 5.51 | 3.24 | 3.61 | 4.02 | 4.03 |
| 3 mph, 61–80 | 12.60 | 2.87 | 6.91 | 3.21 | 4.43 | 4.40 | 4.54 |
| Equal weights | 12.11 | 3.05 | 6.21 | 3.23 | 4.02 | 4.21 | 4.29 |
| 3.5 mph, 41–60 | 21.99 | 5.76 | 12.54 | 5.76 | 6.93 | 6.06 | 6.24 |
| 3.5 mph, 61–80 | 23.02 | 4.60 | 14.26 | 4.80 | 7.89 | 5.24 | 5.50 |
| Equal weights | 22.51 | 5.18 | 13.40 | 5.28 | 7.41 | 5.65 | 5.87 |

Both regressions learn the residual from default. Base uses age and resting pulse. The second adds the mean and difference of the errors on the two easier stages. The predictors are centred and scaled on training participants, with an unpenalized intercept and ridge penalty n/4. The alternative flat-cost model changes the oxygen demand equation. The fixed bias correction adds one mean training residual to the default. A constant mean ignores all profile features.

- **Primary** (2 → 3 mph). Adding the two low-stage features changed MAE by +0.013 bpm [−0.259, +0.301] and +0.145 [−0.201, +0.499] respectively in the two bands. The matched model did slightly better than shuffling the two features together within each age band, by 0.13 and 0.15 bpm. Such a comparison does not establish a gain over omitting those inputs.
- **Secondary** (2 → 3.5 mph). The equal-band change was +0.222 [−0.272, +0.730]. With matched features the MAE was 0.07 bpm lower than after shuffling at 41–60 and 0.09 higher at 61–80. The younger mean was again the best of the seven tested controls and models.

The paired bootstrap fixes the trained rules and resamples codes within each age band 10,000 times. The descriptive shuffle uses 2,000 permutations per band. Only the first comparison of the two nested models was the primary test. Interval estimates do not include uncertainty from choosing this research question after seeing other results on these files, refitting on new people or changing laboratories.

### Independent accounting for cadence and oxygen

We read different files for these outcomes and did not join them to the pulse records. The cadence and oxygen data require both target speeds. They do not require the two slower observations. Counts overlap across endpoints and papers. The original cadence equation was fitted to the young data.

| Pair, age | n | Cadence observed / predicted | Cadence MAE | Oxygen observed / predicted | Oxygen MAE |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 → 3, 21–40 | 74 | 17.50 / 18.55 | 2.82 | 3.95 / 2.66 | 1.38 |
| 2 → 3, 41–60 | 78 | 17.50 / 18.52 | 2.91 | 3.76 / 2.66 | 1.15 |
| 2 → 3, 61–80 | 62 | 16.32 / 18.73 | 3.37 | 3.51 / 2.66 | 0.94 |
| 2 → 3.5, 21–40 | 69 | 24.93 / 25.88 | 3.30 | 6.98 / 3.99 | 3.04 |
| 2 → 3.5, 41–60 | 73 | 24.39 / 25.75 | 3.83 | 6.97 / 3.99 | 2.98 |
| 2 → 3.5, 61–80 | 47 | 23.85 / 26.02 | 4.03 | 6.39 / 3.99 | 2.44 |

Cadence is in steps/min, oxygen in mL/kg/min. The underestimation of changes in oxygen as well as pulse is consistent with an issue upstream of the heart rate equation, although this analysis cannot identify its cause. A future test could compare oxygen demand models on an independent randomized-speed dataset. These results do not validate individual pulse, disease states, blood glucose, slopes or running.

## Reproduce

Use [the five source downloads](WALKING.md#reproduction), including both pulse files at the end of the walking audit. Store raw data outside this repository. The original inputs are pinned by digest in `cadence.py` and `walk_response.py`. Python 3.12 with NumPy 2.5.5, pandas 2.3.3, xlrd 2.0.2, openpyxl 3.1.5 and Node 24 were used. No network is required after downloading.

```sh
python tools/evidence/pace_pair.py /path/to/files --check
python -m pytest -q tests/test_pace_pair.py
```

The first run followed the [plan](PACE_PAIR_PROTOCOL.md). No tuning or endpoint changes followed scoring. In a separate check the raw pulse tables were read with CSV and openpyxl readers, each bout was simulated on its own, and each ridge fit used an augmented least-squares system. Counts, coefficients and all seven MAEs, means and biases agreed to 1e−8 before display rounding. The published report stores aggregate values and coefficients only.

### Public comparison

[Read the bilingual study](../../docs/research/pace.html) or [open the two walkers](https://yj-yu.github.io/human-worldmodel/#world/motion/compare/evidence). The interactive clock uses the selected profile for two separate level walks. The age selector changes the displayed research sample only. The exported signal CSV contains simulated values. The screen includes both clocks and marks the 165–285 second averaging window. Cadence is constant within each simulated walk, while its reference measurement spans the full bout.

To verify these two derivatives without the original data, run the following commands.

```sh
python tools/evidence/pace_pair_assets.py --check
python tools/evidence/pace_paper.py --check
python -m pytest -q tests/test_pace_pair_assets.py tests/test_pace_paper.py
```
