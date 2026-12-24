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

## How much does the air already in the room matter?

**A sensitivity calculation for the [balcony](https://yj-yu.github.io/human-worldmodel/#world/balcony).** At 792 start times, the balcony had the lower simulated inhaled mass 202 times when every room started at the same concentration. Giving the same model a preceding day with background exchange reduced that count to 2. The room contains a memory of the outdoor series. Resetting it at every start can reverse the ordering.

This exploratory calculation came **after** seeing the 08:00 examples from 19 May 2018 and 7 December 2021. The historical inputs are Seoul outdoor means. The apartment, window settings, breathing, indoor concentrations and differences are simulated. The 33 windows have sparse, overlapping dates, and adjacent hours share most of the preceding day. The counts cannot estimate a population frequency, an individual's dose or the benefit of leaving a building.

### A matched 20 minutes

For each of the 33 two-day sequences above, start on every whole hour of day two. Hold that hour's outdoor concentration fixed for the next 20 minutes. A simulated resting person breathes 7 L/min in both positions, 140 L total. During the comparison use the same aperture and filter in the two rooms. One occupant stands on the balcony, the other stays inside. Exhaled CO₂ and evaporated water enter the occupied room only. There is no feedback from the particles into breathing or health.

| Window during comparison | CADR (m³/h) | How the room starts | Outside lower (of 792) | Order changed vs fresh | Median outside minus inside (µg) |
|---:|---:|---|---:|---:|---:|
| 100% | 0 | Fresh | 202 | 0 | +0.593 |
| 100% | 0 | Background | 2 | 200 | +0.590 |
| 100% | 0 | Open | 52 | 200 | +0.189 |
| 65% | 0 | Fresh | 202 | 0 | +0.667 |
| 65% | 0 | Background | 2 | 200 | +0.664 |
| 65% | 0 | Open | 53 | 199 | +0.210 |
| 100% | 300 | Fresh | 153 | 0 | +0.821 |
| 100% | 300 | Background | 1 | 152 | +0.817 |
| 100% | 300 | Open | 4 | 151 | +0.483 |

Fresh starts at 8.873239 µg/m³, the default stationary point with 15 µg/m³ outside, 0.5 air changes per hour, penetration 0.84, surface loss 0.21/h and no cleaner. Background and Open begin at that concentration **24 hours before** each comparison. Propagate the preceding 24 hourly observations with the window closed (0.5/h) or fully open (3/h). No cleaner runs during that prior day. There were no exact ties. The median can barely move while 200 orderings change.

### Reproduce an entry condition in the apartment

Open [the balcony](https://yj-yu.github.io/human-worldmodel/#world/balcony), choose **Compare air** and select **Initial indoor PM₂.₅** before the first elapsed minute. Pick a manual value or let the unoccupied room exchange air with the selected boundary. The default remains 8.873239 µg/m³. The prior interval is capped at 24 h. A measured series uses only the hours already available, including part of the hour before entry. It borrows from the preceding calendar day only when that series is present. For a constant it uses 24 h. With no prior hours the default applies. Changing the future boundary after entry leaves the starting condition intact. Mass inhaled and collected in the filter starts from zero.

At 08:00 on 2021-12-07, eight preceding hours yield 17.9293 µg/m³ closed and 28.5392 open. The corresponding 20-minute indoor masses after opening fully are 3.1457 and 4.0577 µg. Entering a hypothetical 40.0 µg/m³ gives 5.0429 µg. All three balcony trajectories give 4.5696 µg with 140 L of inhaled air. The independent variable here is the pre-entry condition. The observed series describes outdoor stations only. A manual level does not identify the source of indoor particles.

With explicit entry settings the comparison CSV appends `entry_indoor_ug_m3`, `prior_window_or_manual`, `prior_minutes` and `prior_date_or_ug_m3`. The final field records the selected series start date or constant level for the earlier interval and is empty for manual indoor entry. Version 9 of the home checkpoint stores these inputs and recomputes the trajectory on load. Previous checkpoints retain their original encoding. `node tests/home_balcony.cjs` compares the batched calculation to a minute recurrence across all packaged dates, including partial hours and an entry on day two.

### Independent numerical check

For outdoor concentration `O`, window fraction `f`, volume `V = 199.92 m³`, and clean air delivery rate `Q` in m³/h, set `a = 0.5 + 2.5f`, `k = a + 0.21 + Q/V` and `U = O (a − 0.08)/k`. For initial indoor concentration `I` and duration `T` hours the indoor mean is `U + (I − U)(1 − exp(−kT))/(kT)`. Multiply by 0.140 m³ for the resting 20-minute mass. All 7,128 results from the minute integrator agree with this expression within 10⁻⁹ µg, and its final concentration within 10⁻⁹ µg/m³. This checks arithmetic under the shared assumptions. It cannot validate the building parameters.

In a live visit the simulation uses each minute's two endpoint ventilation rates, integrates the linearly interpolated flow with the exponential indoor solution, and uses the hourly outdoor value across each minute on the balcony. The route map continues to evolve its indoor fields while an outdoor breathing point samples the external boundary. The actual return walk can advance the clock if accumulated distance reaches 75 m. Temperature, humidity and air speed are held equal at the two locations for this contrast. No personal sensor reading or medical interpretation is supplied.

Run `node tools/evidence/balcony_replay.cjs` from the repository root. The script reads the same bundled station series as the browser. [Full results](balcony_replay.json) include the range across starts.

## When a walk crosses the doorway

**A numerical check with synthetic inputs.** Start at 08:00 in the default home, with 8.873239 µg/m³ indoors. Fix the outdoor boundary at 60 µg/m³, window fully open at 3 ACH and clean air delivery at 207 m³/h. Move 30 m of a 75 m walk from the beginning to the end. Both walkers spend 24 seconds outside. Flow rises linearly from 7 to 16.9414 L/min. This exercise isolates the timing of a door crossing within the minute. It does not require a straight 30 m balcony.

| Outside portion | Outside air (L) | Indoor air (L) | Outside PM₂.₅ (µg) | Indoor PM₂.₅ (µg) | Total (µg) | Final room CO₂ (ppm) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First 30 m | 3.5953 | 8.3754 | 0.21572 | 0.08780 | 0.30352 | 459.491 |
| Last 30 m | 5.9813 | 5.9895 | 0.35888 | 0.05761 | 0.41648 | 459.039 |

The respiratory flow increases during this walk. Moving the outdoor period later raises the mass inhaled from outside and reduces exhaled CO₂ retained inside. Indoor concentration of particles is unchanged between arms. In this model the inhaled amount is a passive measurement. It has no effect on room particle mass or physiology.

For each interval from `a` to `b` in minute fractions use the time integral of `Q(t) C(t) / 1000`, with flow in L/min and concentration in µg/m³. Outdoors the hourly concentration is constant. Indoors use the exponential solution above evaluated at the actual offset from the start. Ventilation, deposition and filtration run continuously. Only indoor segments add exhaled CO₂ or water from breath, forehead and shirt to the room. Wet fabric and the forehead keep drying on both sides. The spatial model starts a fresh stable Heun step sequence at a crossing. It keeps a single representative room position per walking minute, so it cannot resolve motion between indoor cells within that minute.

Run `node tests/home_balcony.cjs` to compare with 75,000 midpoint samples per minute in the well-mixed calculation, including repeated crossings. Tests bound discrepancies below 10⁻⁹ µg for the integrated mass and 10⁻⁸ ppm for CO₂. These tolerances concern the numerical calculation. Human exposure and lung deposition were not measured. The [diary](../atlas/HOME.md#crossing-the-sill-on-foot) describes how several short walks can share one minute's settings.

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
