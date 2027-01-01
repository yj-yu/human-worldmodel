# Forecasts with one urinary measurement, before the repeat outcome reader

[Design 23857c7f](EXPOSURE_INTERVAL_PLAN.md) · [Code](exposure_interval.py) ·
[Complete forecasts](exposure_interval_fit.json) · [Tests](../../tests/test_exposure_interval.py)

The prior six outcomes are public and known. The five additional
repeated 24 h percentages and the eight 12 h fields from 1245.2
have not been read for this extension. The full registry documents
and publications have been available. The new test is limited to
the same historical trials. All three transferred physical splits
(fixed, fitted shape and repeated AUC conditional) are feasible.
S, H, original and history do not use repeated plasma or urine.

| Trial | Study mg | S | H | Original | Other-study increment |
|---|---:|---:|---:|---:|---:|
| 1245.4 | 100 | 16.491 | 16.491 | 15.397 | 19.580 |
| 1245.15 | 1 | 18.297 | 17.523 | 22.240 | 20.805 |
| | 5 | 17.815 | 16.883 | 19.316 | 20.405 |
| 1245.2 | 2.5 | 13.361 | 13.086 | 16.350 | 16.525 |
| | 100 | 9.004 | 8.847 | 20.283 | 12.905 |

Percent of one historical event. No use in treatment. Reproduce with
`python -m tools.evidence.exposure_interval --verify`. The optional
`--sources` sets the directory with the three original registration
files, identified by NCT number and SHA-256 in the forecast file.
