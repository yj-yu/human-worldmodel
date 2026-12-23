# Does a bedroom sensor help predict living room CO₂ in another home?

**침실 CO₂를 추가해도 다른 집의 30분 뒤 거실 농도를 더 잘 맞히지는 못했다.** 7개 주택에서 한 곳씩 빼고 학습했다. 총 84,795개 시점에서 집마다 같은 가중치를 줬을 때 평균 절대오차가 38.76에서 38.96 ppm으로 늘었다. 큰 오차에 민감한 RMSE는 71.37에서 71.06 ppm으로 줄었다. 이 비교는 창문을 열면 어떤 일이 일어나는지 직접 측정한 실험과 다르다. 가상 아파트의 위치별 예측 정확도를 입증하지 않는다.

[Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/6b0da21679b1697907ba3adaec5eead8a2100887/tools/evidence/ROOM_TRANSFER_PROTOCOL.md) · [All folds and counts](room_transfer_results.json) · [Analysis](room_transfer.py) · [Sensor reader](room_transfer_data.py)

## Seven held-out homes

Adding the current bedroom–living room difference increased mean absolute error by 0.201 ppm. Only 3 of 7 held-out homes improved. Keeping the current living room reading unchanged for 30 minutes had the lowest mean absolute error. The ordering reversed under root mean squared error (RMSE), which gives larger errors more influence. The regression objective penalized squared errors. The prespecified primary endpoint was absolute error.

| Model | Mean absolute error | RMSE | Bias |
| --- | ---: | ---: | ---: |
| Current living room reading | 37.729 | 71.842 | −0.002 |
| Living room history and time of day | 38.759 | 71.374 | −0.285 |
| Same inputs plus the current bedroom difference | 38.960 | 71.059 | −0.134 |

All metrics use ppm and are averaged over homes, including RMSE. Bias is prediction minus observation. In the table below, a positive gain means lower absolute error with the bedroom channel. Gains use the unrounded values.

| Held-out home | Days | Origins | Current value | Living only | Both | Gain |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| P1 | 242 | 11,421 | 29.956 | 34.157 | 35.709 | −1.553 |
| P2 | 445 | 21,321 | 31.000 | 31.649 | 31.951 | −0.301 |
| P3 | 211 | 10,126 | 61.938 | 61.244 | 60.415 | +0.828 |
| P4 | 295 | 14,129 | 27.805 | 31.937 | 33.338 | −1.400 |
| P5 | 86 | 4,126 | 26.170 | 25.839 | 25.944 | −0.105 |
| P6 | 268 | 12,826 | 37.556 | 37.253 | 36.586 | +0.667 |
| P7 | 226 | 10,846 | 49.678 | 49.235 | 48.779 | +0.456 |

Omitting one scored home at a time changed the mean gain from −0.373 to +0.024 ppm. The sign depended on retaining P1. None of the three conditions for a consistent descriptive gain were met. Overlapping histories and shared training homes make these observations dependent. Thousands of timestamps still describe only seven dwellings.

## Is the timing informative?

For a matched comparison, all fits and evaluations also required a valid bedroom reading exactly 24 hours earlier. Among 84,425 origins, the mean absolute errors were 38.728 ppm for living room history, 38.838 with the previous day's bedroom reading and 38.930 with the concurrent reading. Replacing the previous day with the current reading increased error by 0.092 ppm on average, even though 4 homes improved. Similar averages cannot tell us whether daily patterns, ventilation or occupancy produced the association.

## Methods and limits

[Van Rooyen, Fenech, Dimitroulopoulou, Davies and Elwell (2026), Mendeley Data v2](https://doi.org/10.17632/47gjkbm29h.2), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We adapted the released processed CO₂ channels for forecasts, training only on the other six homes. In 516,077 five-minute rows there were 86,017 origins on the hour or half hour. Excluding 21 incomplete time windows and 1,201 missing or out-of-range pairs left 84,795. The previous-day requirement excluded another 370. All seven homes qualified in both analyses.

A standardized ridge model predicted the 30-minute change using readings from 0, 5, 10, 15, 30 and 60 minutes ago plus sine and cosine of the release clock phase. One additional feature measures bedroom minus current living room CO₂. The timing control replaces only the bedroom term. The [plan](ROOM_TRANSFER_PROTOCOL.md) gives the weights, penalty and data checks. Dates can overlap across the six training homes and the test home. The project did not fill gaps. Upstream processing, clock handling, possible smoothing and sensor calibration remain sources of uncertainty. This retrospective comparison does not establish real-time performance.

The two sensors in this comparison measure CO₂. These records do not identify a causal effect of a window, establish particle exposure, or validate the spatial gradients drawn in a synthetic apartment. The 3D room experiment keeps its own mass balance.

## Reproduce

Use Python with NumPy and curl. The [manifest](room_transfer_sources.json) records byte ranges in the versioned public ZIP, lengths and SHA-256 digests. The reader requests only the seven compressed sensor tables, verifies each decompressed member and reads literal byte blocks with `pickletools`. It never imports, executes or unpickles the files. If the archive is repacked, place the original seven `p1_outputs.pkl` through `p7_outputs.pkl` in the temporary directory under their original names. Keep them outside this repository.

```sh
work=$(mktemp -d)
python tools/evidence/room_transfer.py "$work" --download --check
python tools/evidence/room_transfer.py "$work" --check
python -m pytest -q tests/test_room_transfer.py
```

The aggregate JSON contains signed errors, fold coefficients in original units and the attrition audit. The first coefficient is the intercept. The remaining entries follow the lag order, sine, cosine, and, when present, the room difference.
