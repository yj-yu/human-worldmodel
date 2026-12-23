# Can station disagreement tell us how wide to make the next-hour range?

**The extra input did not clearly improve interval scores in the Seoul holdout.** The score improved in Beijing but the interval only contained 45.9% of the observed outcomes against a target of 80%. A better score in the second city still left the range far too narrow. The household controller continues to hold the current outdoor concentration fixed during each decision.

[Protocol at a1d6e76](https://github.com/yj-yu/human-worldmodel/blob/a1d6e76/tools/evidence/OUTDOOR_INTERVAL_PROTOCOL.md) · [Machine-readable results](outdoor_interval_results.json) · [Implementation](outdoor_interval.py) · [Later Seoul calendar](OUTDOOR_CALENDAR.md) · [Indoor experiments](ROOM_AIR.md)

## What was measured

All three intervals have the same centre, the mean across reporting sites this hour. The fixed band extends 1.95 µg/m³ each way. The two learned methods predict the size of the next error from the level, recent change and reporting fraction. One adds a single feature, spatial spread within this hour. The fits used 2,311 Seoul hours in 2018. One multiplier per method set the width on 957 new hours in 2019. The complete fitting rule, scoring equation and calendar splits appear in the protocol. A range can miss because its centre fails, its width fails or both.

We used [Gneiting and Raftery's interval score](https://doi.org/10.1198/016214506000001437) for the nominal central 80% interval. It charges one unit per unit of width plus ten per unit by which the observation misses the closer end. Scores and widths below have units of µg/m³. Lower scores are better. The centres have the same mean absolute error within a city, 1.241 in Seoul and 6.239 in Beijing.

| Test | Method | Mean score | Mean width | Inside | Below | Above |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Seoul 2020–23 | Fixed | 6.080 | 3.900 | 79.79% | 82 | 168 |
| | History | 5.822 | 3.868 | 79.71% | 76 | 175 |
| | History + spread | 5.818 | 3.779 | 79.30% | 76 | 180 |
| Beijing 2013–17 | Fixed | 50.361 | 3.900 | 33.92% | 8,498 | 11,710 |
| | History | 44.315 | 5.922 | 41.01% | 7,480 | 10,559 |
| | History + spread | 41.338 | 7.153 | 45.89% | 6,724 | 9,822 |

- **Seoul, primary**. Spread minus history was −0.0043 [−0.0406, +0.0302] on 1,237 hours from 63 target dates in 47 calendar weeks. Spread had a lower daily score on 33 dates. The contrast was positive in 2020–22 and negative in 2023. The interval includes zero. With all 25 districts present across all three hours the contrast was −0.0078 (478 hours).
- **Beijing, transfer**. The same fitted coefficients and multipliers gave −2.978 [−3.289, −2.692] on 30,579 hours from 1,421 target dates in 209 calendar weeks. Spread won on 1,341 dates. With all 12 sites present throughout, the contrast was −2.929 (19,376 hours). Even with the wider interval, 16,546 values fell outside. It fails the predeclared 75–85% coverage check.
- Intervals in brackets are 2.5% and 97.5% percentiles over 10,000 paired resamples of occupied seven-day blocks, weighting hours equally. The 28-day sensitivity gave [−0.0425, +0.0306] and [−3.446, −2.558]. Overlapping triples make independent-hour error bars misleading. Calendar blocks cannot repair selection bias or capture variation in fitting new models.

## Data and checks

[Kim et al., Mendeley Data v2](https://doi.org/10.17632/3nh4pb398r.2), CC BY 4.0. We used the [same audited hourly means](ROOM_AIR.md#outdoor-examples-in-seoul) with at least 20 of 25 districts. All consecutive triples inside a calendar year were eligible, regardless of whether the corresponding days could be played as complete 48-hour scenarios. The archive contains only 256 distinct dates across six years. Calendar time, instrumentation, geographic scale, pollution dynamics, missingness and archive selection all differ from Beijing. The contrast cannot identify which difference matters.

[Song Chen (2017), Beijing Multi-Site Air Quality, UCI Machine Learning Repository](https://archive.ics.uci.edu/dataset/501), [DOI](https://doi.org/10.24432/c5rk5g), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Hourly measurements from the Beijing Municipal Environmental Monitoring Center. We screened 420,768 station-hours. We omitted 8,955 missing pairs and 21,312 with PM2.5 exceeding PM10. Of 35,064 timestamps, 31,806 retained at least ten stations. No future availability enters the predictors. Both sources are used here to compute new city aggregates and scores. Neither source measures exposure of an individual, penetration into this apartment or the effectiveness of a purifier.

An independent calculation using a wide hourly table, explicit lag checks, QR and resampling the summed scores and counts reproduced both contrasts and block intervals. A numerical detail matters for exact reproduction. At 11:00 on 16 August 2014 the Beijing mean lies at a decimal rounding boundary. Averaging the binary inputs with a rounded intermediate sum gave 56.32. The existing pipeline uses `statistics.mean`, matching an exact rational sum of the inputs before conversion to float and rounding to 56.33. The alternative changes the Beijing contrast by under 0.000004.

## Reproduce

Run in a Python environment with NumPy installed. The download command checks pinned digests. Leave out `--download` when reusing the same archives.

```sh
python tools/evidence/outdoor_interval.py /tmp/hwm-outdoor --download --check
python tools/evidence/room_air_data.py /tmp/hwm-outdoor --check
python -m pytest -q tests/test_room_air.py tests/test_outdoor_interval.py
```

The protocol was committed before these models were fitted. It follows earlier data inspection, as described in that document. The work is exploratory research and has not been peer-reviewed.
