# Held-out calendar check with final Seoul observations

Written after [the first Seoul and Beijing analysis](OUTDOOR_INTERVAL.md) and before scoring an additional source. The earlier fitted coefficients, multipliers and test results are frozen at [db2a8d1](https://github.com/yj-yu/human-worldmodel/blob/db2a8d1/tools/evidence/outdoor_interval_results.json). The 2024 file list, sheet headers, site-network categories and first two sample time labels were checked while planning ingestion. No 2024 scores or calibration values were inspected. This repository plan is not an externally registered trial.

## Question and time boundary

Will the 80% range fitted on a sparse release cover the next measured hour across a later calendar year in the same city? Can a month of local readings correct the width? The primary contrast is the paired change in mean interval score for **January-scaled spread minus original spread**, on February–December 2024 in Seoul. A negative difference favours updating the multiplier.

Use [AirKorea's final 2024 archive](https://www.airkorea.or.kr/web/last_amb_hour_data?pMENU_NO=123), National Institute of Environmental Research and Korea Environment Corporation. The download is named `2024.zip`. Its SHA-256 is `4520ac843ee80097fe0a9f6c1bcf1022f5fef86fb9a1651ecdc055c38b667f16`. Select 2024 because it is the first year after the earlier release ends and the most recent fully final year on the download page at planning time. Do not use the starred provisional later years.

Use rows with region `서울 …` and network `도시대기`, excluding roadside stations. Each of the 25 districts contributes at most one value per hour. Reject repeated site-hours. If a district has concurrent urban monitors average the valid readings in that district first and report their number. Apply the previous rule. Omit blanks, negative or nonfinite values, including −999, and pairs in which PM25 exceeds PM10. Use PM25, require at least 20 valid districts, and keep the mean and population standard deviation rounded to two places.

Treat Korean labels 01 to 24 as successive hourly slots of the printed local date. For calendar grouping map them to their slot starts, 00 to 23. Require consecutive hourly triples fully inside January for recalibration or fully inside February–December for evaluation. No interpolation across missing observations or across the January boundary. Source-file order is irrelevant. All intervals use the previous and current **completed** slots only. Their target is the next slot. There is no claim that finalized hourly data were operationally available at those times.

## Locked comparisons

Repeat the [previous method](OUTDOOR_INTERVAL_PROTOCOL.md). Take every coefficient and original multiplier from the frozen results JSON (SHA-256 `a6f7c71f0646a1c0faf160ef9857b5a2d0849f9e8ca5f078f5391eeb7633a281`). Recompute one multiplier per method from the January calibration hours alone, with the original scale and one-based ceiling rank. The point forecast remains the current mean. Use all six bands on identical evaluation hours.

- Primary score as defined above. Report 95% descriptive percentiles over 10,000 paired draws from occupied seven-day target blocks aligned to Monday 1970-01-05 (NumPy PCG64 seed 76316). Repeat with 28 days and seed 76416. Give the fraction of target days improved and the point contrast in triples with all 25 districts present.
- Report width, coverage, both tail misses, mean score and common point MAE, overall and by evaluation month. Report the original frozen bands over all eligible 2024 triples, including January, separately. This is a descriptive calendar check.
- Two secondary score contrasts on February–December. Compare locally scaled spread against locally scaled history and locally scaled fixed width. Use the same blocks and paired draws. These diagnose whether any benefit remains after giving every baseline January labels.
- Count improvement as supported if the upper end of the primary weekly interval is below zero. Assess coverage separately against the earlier 75–85% check. Keep all other analyses exploratory. No result changes the default controller. Measurements of outdoor air alone cannot validate indoor forecasts or physiological exposure.

This check changes the reporting source and year together. It does not isolate the causes of any difference. In particular, a better fit after contemporary calibration cannot establish a causal effect of reporting density, pollution controls, geography or ventilation.
