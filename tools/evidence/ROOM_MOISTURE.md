# What can a bathroom moisture spike tell us about another room?

**영국 7가구에서 욕실 수증기압이 급증한 1,596개 시점을 찾았다.** 30분 뒤 거실 수증기압을 예측할 때 거실과 침실 기록에 욕실 수치를 더하면 가구별 평균 절대오차가 0.645에서 0.647 hPa로 늘었다. 현재 거실 수치를 그대로 유지하는 방법의 오차가 0.580 hPa로 가장 작았다. 급증 원인이나 실제 창문에 물방울이 맺혔는지는 이 분석으로 알 수 없다.

[Plan published before extracting moisture outcomes](https://github.com/yj-yu/human-worldmodel/blob/f8229aa53cbb63d266854f187a5edaab96beaf6d/tools/evidence/ROOM_MOISTURE_PROTOCOL.md) · [Fold results, counts and coefficients](room_moisture_results.json) · [Analysis](room_moisture.py) · [Independent calculation](room_moisture_check.py)

## The same trigger preceded different changes

When the temperature falls, relative humidity can rise without a new moisture source. We converted paired temperature and relative humidity readings to water vapour pressure. We selected rises of at least 2 hPa in the bathroom over 15 minutes that exceeded the change in the living room by at least 1.5 hPa, with no such mark in the previous hour. These are sensor events of unknown origin. All methods, including the current-value baseline, were evaluated at exactly those times.

The mean living room change over the next 30 minutes was +1.18 hPa in P1 and −0.12 hPa in P2. P1 contributed 35 observations. We gave it the same weight as each other dwelling. Shared weather, sensor response, room layout, ventilation or occupancy could each contribute to variation. No observations of personal activity entered the analysis.

| Held-out home | Events | Days | Mean change | Hold MAE | Local MAE | Pulse MAE | Fixed MAE | Local − Pulse |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| P1 | 35 | 30 | +1.1758 | 1.2314 | 1.1268 | 1.1269 | 1.3253 | −0.0001 |
| P2 | 327 | 293 | −0.1154 | 0.3478 | 0.5616 | 0.6104 | 0.5918 | −0.0488 |
| P3 | 343 | 194 | +0.5087 | 0.9300 | 0.9023 | 0.8709 | 0.9431 | +0.0314 |
| P4 | 187 | 149 | +0.0482 | 0.3954 | 0.5037 | 0.5006 | 0.4706 | +0.0031 |
| P5 | 71 | 67 | +0.2547 | 0.3307 | 0.5180 | 0.5893 | 0.6854 | −0.0712 |
| P6 | 327 | 225 | +0.2617 | 0.4610 | 0.4924 | 0.4903 | 0.5321 | +0.0022 |
| P7 | 306 | 167 | +0.1801 | 0.3617 | 0.4115 | 0.3404 | 0.3688 | +0.0711 |

All physical quantities and errors in the two tables are in hPa. Differences use unrounded scores. Hold carries the living room reading forward. Local uses living room history, the bedroom signal and time of day. Pulse adds bathroom pressure relative to the living room and its own 15-minute change. Fixed computes the two added features from bathroom humidity at a constant 22 °C. The event detector still uses measured temperature for every model. Each fit used only the other six homes.

| Mean over held-out homes | Mean absolute error | Root mean squared error | Bias |
| --- | ---: | ---: | ---: |
| Hold | 0.5797 | 0.7978 | −0.3305 |
| Local | 0.6452 | 0.8185 | +0.0236 |
| Pulse | 0.6470 | 0.8313 | −0.0092 |
| Fixed | 0.7025 | 0.8769 | −0.0243 |

The primary difference was −0.0018 hPa, with lower errors in four homes. Omitting one scored home at a time gave mean differences between −0.0139 and +0.0098 hPa. In the secondary comparison, using measured bathroom temperature instead of 22 °C helped in five homes by 0.0555 hPa on average. That comparison met the plan's consistency criteria. It does not establish that an additional sensor helps over Local or Hold.

On the 1,592 events with an exact prior-day match, mean absolute errors were 0.5761 (Hold), 0.6431 (Local), 0.6460 (Pulse) and 0.6427 (prior-day bathroom features). The aligned bathroom values did not improve on the time-shifted comparison. This timing check also conditions on a detected event.

## A hypothetical 12 °C pane

Would the 30-minute vapour pressure exceed **14.0263 hPa**, the saturation pressure at 12 °C? Actual future living room readings exceeded that threshold in 749 events. All 1,596 events receive equal weight in these counts. The [per-home counts](room_moisture_results.json) keep each dwelling separate.

| Method | Above, predicted above | Above, predicted below or equal | At or below, predicted above | At or below, predicted below or equal |
| --- | ---: | ---: | ---: | ---: |
| Hold | 670 | 79 | 19 | 828 |
| Local | 700 | 49 | 48 | 799 |
| Pulse | 696 | 53 | 43 | 804 |
| Fixed | 695 | 54 | 45 | 802 |

Pulse missed 26 fewer threshold exceedances than Hold and gave 24 additional false alarms. **The threshold describes the air under an assumed surface temperature.** No pane observations, condensate or transfer coefficients were measured here. The model in the apartment keeps its own assumptions for water transport.

## Reproduce

Derived aggregates from [Van Rooyen, Fenech, Dimitroulopoulou, Davies and Elwell, version 2](https://doi.org/10.17632/47gjkbm29h.2), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [release reader](room_transfer_data.py) extracts six numeric channels and the clock from the same 516,077 processed records used for the [separate CO₂ study](ROOM_TRANSFER.md). It hash-checks the seven requested members and reads literal bytes without executing the pickle files. Smoothing, imputation, clock alignment and measurement error upstream can affect both selection and forecasts. The models share training homes and the dates may overlap. These seven dwellings support a retrospective comparison, with no causal or deployment claim.

Use Python, NumPy and curl. See the [reader notes](ROOM_TRANSFER.md#reproduce) for offline use.

```sh
work=$(mktemp -d)
python tools/evidence/room_moisture.py "$work" --download --check
python tools/evidence/room_moisture_check.py "$work"
python -m pytest -q tests/test_room_moisture.py tests/test_room_transfer.py
```

The second program independently scans timestamps, recomputes vapour pressure and solves the weighted ridge problem by augmented least squares. It reproduced both sets of event counts, all threshold counts and 168 error metrics to within 0.00000005 hPa of the rounded JSON. It shares the file reader and channel assignment. Sensor quality remains a separate uncertainty.
