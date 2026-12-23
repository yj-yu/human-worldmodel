# Does January give Seoul a better PM2.5 range for the rest of the year?

**The planned test did not establish a score improvement.** On 8,000 eligible next hours in February through December 2024, updating the spread model with January readings raised coverage from 75.80% to 84.89% for an 80% target. It reduced misses by 727 hours and increased average width by 29%. The mean score fell by 0.108, but the paired weekly interval crossed zero. Losses fell in February through July and rose in every month from August onward. These measurements do not change the household controller.

[Protocol at 19a1bcb](https://github.com/yj-yu/human-worldmodel/blob/19a1bcb/tools/evidence/OUTDOOR_CALENDAR_PROTOCOL.md) · [Original study](OUTDOOR_INTERVAL.md) · [Frozen fit](https://github.com/yj-yu/human-worldmodel/blob/db2a8d1/tools/evidence/outdoor_interval_results.json) · [Calendar results](outdoor_calendar_results.json) · [Code](outdoor_calendar.py)

## A new calendar, the same forecast

We evaluated the three published models without fitting new coefficients. All place the point prediction at the most recent completed hourly mean. Fixed uses a constant radius. History uses level, change, direction and reporting fraction. Spread adds the population standard deviation across reporting districts. We use the original values as distributed to ten decimal places. For the second set of ranges we changed only each model’s multiplier, using the 595th smallest of 742 absolute errors divided by predicted scale in January. The three new multipliers were 2.590, 1.121 and 1.224. Lower endpoints cannot fall below zero.

The [80% interval score](https://doi.org/10.1198/016214506000001437) adds ten times the distance outside the interval to its width. Smaller is better. Widths, errors and scores are in µg/m³. Coverage alone rewards overly wide intervals. A range from zero to an implausibly large number could cover every observation while collecting a terrible score.

### February–December 2024

All methods use the same 8,000 targets over 335 days and have a point MAE of 1.378. Below and above count measured means outside the interval. The January and original spread intervals both met the prespecified 75–85% check in this pooled sample.

| Width calibration | Inputs | Score | Width | Inside | Below | Above |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Original | Fixed | 7.561 | 3.887 | 78.45% | 865 | 859 |
| Original | History | 7.027 | 3.683 | 76.90% | 870 | 978 |
| Original | History + spread | 7.001 | 3.570 | 75.80% | 902 | 1,034 |
| January | Fixed | 7.737 | 5.148 | 86.63% | 564 | 506 |
| January | History | 6.953 | 4.393 | 83.30% | 660 | 676 |
| January | History + spread | 6.893 | 4.597 | 84.89% | 590 | 619 |

Each row below subtracts the stated comparator's score from the January-scaled spread score. We resampled the same 49 occupied weekly blocks 10,000 times for each contrast, weighting by represented hours. The sensitivity check used 13 four-week blocks. Intervals are descriptive paired 95% percentiles, conditional on this fit and year. The last column restricts to 3,269 triples with all 25 districts present in all three hours.

| Comparator | Difference | 7-day interval | 28-day interval | Days improved | All districts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original spread, primary | −0.1083 | [−0.2312, +0.0124] | [−0.3097, +0.0775] | 154/335 (46.0%) | −0.1151 |
| January history | −0.0601 | [−0.1094, −0.0171] | [−0.1325, +0.000004] | 157/335 (46.9%) | −0.0854 |
| January fixed | −0.8438 | [−0.9372, −0.7566] | [−0.9736, −0.7328] | 321/335 (95.8%) | −0.8982 |

The primary weekly upper endpoint was positive. The comparison with January history changes interpretation at four weeks. The small positive endpoint is printed with extra precision so rounding does not conceal this. The secondary fixed-width comparison was more stable. No adjustment for multiple secondary comparisons was made.

### Month by target time

This table compares the two spread ranges. The [JSON](outdoor_calendar_results.json) also gives both tail counts and all six models month by month. Differences use unrounded scores.

| 2024 | Hours | MAE | Original inside | January inside | Original width | January width | Original score | January score | Change |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 02 | 685 | 1.859 | 71.39% | 78.98% | 3.928 | 5.054 | 10.445 | 9.874 | −0.572 |
| 03 | 744 | 1.934 | 65.19% | 76.08% | 3.888 | 5.007 | 10.436 | 9.737 | −0.699 |
| 04 | 717 | 1.682 | 66.81% | 78.38% | 3.911 | 5.038 | 8.358 | 7.851 | −0.507 |
| 05 | 741 | 1.366 | 75.17% | 84.21% | 3.528 | 4.544 | 6.810 | 6.684 | −0.126 |
| 06 | 720 | 1.477 | 72.08% | 80.97% | 3.636 | 4.684 | 7.178 | 6.914 | −0.264 |
| 07 | 738 | 1.231 | 73.71% | 85.37% | 3.345 | 4.308 | 5.956 | 5.910 | −0.046 |
| 08 | 740 | 1.161 | 80.54% | 89.59% | 3.577 | 4.609 | 5.771 | 5.978 | +0.207 |
| 09 | 717 | 0.946 | 84.80% | 91.21% | 3.123 | 4.017 | 4.651 | 4.939 | +0.288 |
| 10 | 737 | 0.983 | 84.53% | 91.99% | 3.275 | 4.219 | 4.532 | 4.871 | +0.339 |
| 11 | 717 | 1.154 | 80.33% | 88.28% | 3.478 | 4.481 | 5.713 | 5.866 | +0.153 |
| 12 | 744 | 1.385 | 79.03% | 88.31% | 3.595 | 4.631 | 7.324 | 7.331 | +0.007 |

The descriptive sign change after July is visible after looking at the results. It does not identify a switch date to deploy next year. In March an extra 1.12 µg/m³ of average width bought substantial protection from large misses. In October coverage already exceeded 84% and the additional width was costly. Season, local conditions, observation availability and calendar selection may all contribute. Testing a rolling correction would require a separately defined evaluation.

### Whole calendar with original models only

This includes January and two triples across the end of January, so it cannot be used as an independent test of the updated models. There were 8,744 eligible predictions on 366 dates. Point MAE was 1.408.

| Inputs | Score | Width | Inside | Below | Above |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fixed | 7.772 | 3.887 | 77.98% | 958 | 967 |
| History | 7.206 | 3.712 | 76.48% | 964 | 1,093 |
| History + spread | 7.186 | 3.594 | 75.27% | 1,002 | 1,160 |

## Data provenance and limits

[AirKorea, 최종확정자료 다운로드, 2024](https://www.airkorea.or.kr/web/last_amb_hour_data), National Institute of Environmental Research and Korea Environment Corporation. The twelve workbooks contain 5,819,357 rows in total, 351,360 in Seoul. Filtering for 도시대기 left 219,600 station-hours, one per district per hour, with no repeated district-hours. Of those, 6,025 lacked one or both measurements and 460 had PM25 greater than PM10. No additional nonfinite or negative pairs were detected. We retained 8,770 of 8,784 local slots with at least 20 valid districts. We mapped labels 01–24 onto slot starts 00–23 on the stated date, including 29 February. Eligibility requires three consecutive slots and uses no interpolation. February's first two slots cannot serve as targets in the primary analysis. Only the two preceding slot summaries enter each prediction.

A separate calculation used python-calamine 0.11.0, a wide pandas table and independent lag, score and resampling code. All 8,770 means, counts and spatial standard deviations matched by timestamp. The primary contrast, weekly and four-week percentiles and count of improved days agreed.

The archive is final, so release delays and later corrections are untested. A city mean does not identify the air near a home. We have no indoor measurements, inhaled dose, filtration response or clinical outcome from this source. The project distributes derived summary results only. This analysis has not undergone peer review.

## Reproduce

Python 3.11+ and NumPy are sufficient. Use curl for the optional download or supply the original `2024.zip` in an external directory. Both data and model file hashes are checked.

```sh
python tools/evidence/outdoor_calendar.py /tmp/hwm-outdoor --download --check
python -m pytest -q tests/test_outdoor_interval.py tests/test_outdoor_calendar.py
```
