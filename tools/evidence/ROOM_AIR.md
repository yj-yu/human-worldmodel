# A second PM₂.₅ sensor helped in one home. Did it transfer?

**The held-out home showed no clear improvement.** Adding the outdoor reading reduced the next-hour indoor mean absolute error (MAE) by 0.152 µg/m³ in later data from the training house. In another house the error increased by 0.029 µg/m³ and the paired interval included zero. The household sample size is two. No deployment of a fitted home predictor follows from this study.

[Analysis plan at 2cb5cc1](https://github.com/yj-yu/human-worldmodel/blob/2cb5cc1/tools/evidence/ROOM_AIR_PROTOCOL.md) · [Recorded results](room_air_results.json) · [Coverage audit](room_air_coverage.json)

## Measured indoor air in South Texas

[Shah et al. (2025), Data in Brief](https://doi.org/10.1016/j.dib.2025.111492) describe PurpleAir sensors in kitchens and front yards. The [source tables](https://doi.org/10.17632/yk2pz4hcb5.2) contain two-minute optical readings, hourly raw and corrected means and daily summaries. We use the authors’ hourly [Barkjohn-corrected](https://doi.org/10.5194/amt-14-4617-2021) means as released. The correction includes humidity. Neither a gravimetric reference nor a record of window opening is available for this test.

We fit on June 16–30, 2024 in Weslaco, dropping six of 359 origins with blank outdoor readings. We held out July 1–15 in both houses. Each test had all 359 hourly pairs. Given the **completed** hour's measurements, estimate the following hour's indoor mean. No observation in the following bin is available as an input. The second home also differs in place, sensor, possible indoor sources and behaviour. Only one transfer is tested. The plan was committed in this repository before fitting. It has no external registration, peer review or journal submission.

| Method | Mission MAE | Mission RMSE | Weslaco MAE | Weslaco RMSE |
| --- | ---: | ---: | ---: | ---: |
| Repeat the last indoor mean | 0.132 | 0.362 | 0.950 | 3.353 |
| Add the training median change | 0.132 | 0.362 | 0.948 | 3.353 |
| Closed-room physical approximation | 0.661 | 1.417 | 1.102 | 3.083 |
| Indoor regression | 0.133 | 0.359 | 0.885 | 3.161 |
| Indoor and outdoor regression | 0.161 | 0.330 | 0.733 | 2.918 |

Units are µg/m³. RMSE denotes root mean squared error. Relative to indoor regression, the two-sensor model had **higher MAE but lower RMSE in Mission**. Different weighting of large errors changes the ranking. Absolute error was chosen in advance.

- **Mission, primary transfer**. MAE change +0.0286 [−0.0032, +0.0570]. The extra sensor improved MAE on 3 of 15 days. Indoor predictors ranged from 2.48 to 8.00 µg/m³.
- **Weslaco, later dates**. MAE change −0.1517 [−0.2440, −0.0643]. The extra sensor improved MAE on 12 of 15 days. Indoor predictors ranged from 2.65 to 37.49 µg/m³.
- Both descriptive 95% intervals resample pairs of consecutive target days, circularly, for 10,000 draws in each dwelling. The underlying indoor hours overlap across consecutive pairs. The intervals describe temporal variability with coefficients held fixed. They cannot describe uncertainty across homes.

The least-absolute-deviation fits for next-hour indoor mean, clipped below at zero, were `0.3582 + 0.8686 I` and `1.0012 + 0.5290 I + 0.07974 O` for current indoor and outdoor readings I and O. These are associations within the training series. The extra reading changes the intercept and indoor slope too. Their differences do not identify a penetration coefficient. Repeating the most recent mean was competitive in Mission. The fixed apartment equation also performed poorly against total indoor concentrations. It omits emissions inside a home and uses a common exchange and removal rate. An hourly mean is only a proxy for a boundary state.

A future experiment would record opening, outdoor supply, cooking and cleaner operation synchronously and randomise safe changes in a test room. It should split by building and evaluate both the next hour and the difference between paired interventions. A time series from one additional dwelling cannot establish the effect of an intervention.

## Outdoor examples in Seoul

The browser uses a separate [Seoul dataset](https://doi.org/10.17632/3nh4pb398r.2). The released CSV covers 128,707 station-hours in 25 districts on 256 distinct dates spanning 2018–23. It is sparse. No prevalence, city trend or current air report can be inferred from the available dates.

1. Read `PM25` and verify that the simple mean over all available districts reproduces `PM25_mean` at **all 5,878 timestamps**. In this version `Fine_PM` equals `PM10 − PM25` on every row, differing from `PM25` on 124,082 rows. We avoid the derived column.
2. Omit 522 inconsistent district-hours with PM₂.₅ above PM₁₀. Retain hours with 20 or more remaining districts. Recompute the unweighted mean and record contributing district counts. There are 4,994 such hours and 139 complete civil days.
3. Retain all **33** starts with two consecutive complete days. Overlap is intentional. A 24-hour visit starting late in a day can then cross midnight within the observed sequence. The browser includes the 48 hourly means rounded to 0.01 µg/m³ and counts. It holds each labelled value for that simulation hour. No interpolation, use of the current calendar date or inference of a local outdoor measurement occurs.

Only the outdoor boundary is drawn from this source. Playing a historical trace uses its known future hours. The simulation is a conditional replay. It did not predict those outdoor levels, nor were any indoor concentrations in Seoul measured for this feature.

For [the breathing view](../atlas/HOME.md#inspect-a-single-breath), the exposure unit is ng in inspired air per breath at the chosen minute. The archived data do not include any inhalation measurements. A separate numerical check integrates the displayed flow and verifies its agreement with concentration times tidal volume. It does not validate the respiratory or indoor assumptions.

## Data credits and modifications

- Minji Kim, Chang-Eui Park, Jihoon Seo, Seongwoo Jeon and Hyun Chan Sung (2026). [Hourly PM2.5 and PM2.5–10 concentration data from 25 air quality monitoring stations in Seoul, South Korea (2018–2023)](https://doi.org/10.17632/3nh4pb398r.2). Mendeley Data, v2, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Filtered, averaged, rounded and repackaged as described above.
- Kabir Bahadur Shah, Sai Pinakana, Mkhitar Hobosyan, Armando Montes and Amit Raysoni (2025). [Fine particulate matter (PM2.5) datasets for both Indoor and Outdoor environments at two South Texans residences](https://doi.org/10.17632/yk2pz4hcb5.2). Mendeley Data, v2, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Hourly means joined by timestamp, split by place and date, modelled and summarised. No household records are distributed here.

## Reproduce

Use Python 3.11+, curl, NumPy and SciPy. The optional `biomechanics` dependencies include both libraries. Reference run with Python 3.12, NumPy 2.5.5 and SciPy 1.18.1. The first command verifies the SHA-256 of each required CSV member after the two versioned archive downloads. Omit `--download` to work offline. Omitting `--check` writes the generated files.

```sh
python tools/evidence/room_air_data.py ../room-air --download --check
python tools/evidence/room_air_study.py ../room-air --check
python -m pytest -q tests/test_room_air.py
```
