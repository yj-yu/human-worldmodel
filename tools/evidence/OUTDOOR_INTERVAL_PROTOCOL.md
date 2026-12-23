# Does between-station variation improve a one-hour PM₂.₅ prediction interval?

Analysis plan for a retrospective experiment in the home simulator. The [earlier audit](ROOM_AIR.md#outdoor-examples-in-seoul) already inspected Seoul coverage, examples, quality and complete windows. Before this analysis we also counted eligible Seoul timestamps per year and checked the archive and column structure in Beijing. This plan precedes fitting these intervals or comparing their scores. It is a repository protocol, without external registration. The two-hour forecasting inputs differ from the older [Texas indoor point-prediction question](ROOM_AIR_PROTOCOL.md).

## Decision and estimand

At the end of labelled hour `t` the two latest citywide means are available. The point forecast for `t+1` is today's last reported mean. Can the spread across reporting sites at `t` tell us how wide to make a nominal 80% prediction interval? Keep the centre the same. Test a single additional input, the log of one plus the current population standard deviation of site PM₂.₅. A positive result could support showing a more informative range of outside conditions when exploring the apartment. The end point is the next outdoor observation in µg/m³. The measurements cannot validate any simulated body or room outcome.

## Inclusion before splitting

- [Kim et al., version 2](https://doi.org/10.17632/3nh4pb398r.2), 25 Seoul districts. Use the file digest in `room_air_data.py`. Apply exactly the existing per-hour rule to PM25, including the cross-check on the authors' mean before exclusions. Exclude a district if PM25 exceeds PM10. Keep at least 20 districts. These dates are sparse and selected by the release. No representativeness assumption.
- [Chen, UCI Beijing Multi-Site Air Quality](https://doi.org/10.24432/c5rk5g), 12 stations, March 2013 to February 2017. Use the original inner archive `PRSA2017_Data_20130301-20170228.zip` with SHA-256 `d1b9261c54132f04c374f762f1e5e512af19f95c95fd6bfa1e8ac7e927e3b0b8`. Omit missing, negative or non-finite PM2.5 or PM10 pairs and values with PM2.5 above PM10, then require at least 10 sites (at least 80%). Reject duplicate site-hours. Score all eligible dates once. This is a cross-city check going back in time. No fitting, scale changes or recalibration on this archive.
- Use the local wall-clock labels, mean of reporting sites and population standard deviation with denominator `n`. Round both to 0.01 µg/m³, the precision used for the city means in the simulator. Use all triples of available hours `t−1, t, t+1` in one calendar year, in order, with exactly one hour between each observation. Allow midnight if all three labelled hours exist. Do not fill gaps, reuse overlapping two-day exports or use any future reporting pattern as an input.
- Fit on origins in 2018 Seoul (2,311), calibrate on 2019 (957), test on 2020–23 (1,237). Counts come from missingness and timestamp checks, with a stricter all-site sensitivity below. Keep the year boundary exclusion in both cities.

## Models

Let `m` be the mean at `t`, `d` the change from the preceding hour, `a` the fraction of sites reporting at `t`, `s` the current between-site standard deviation and `y` the next mean. Every forecast uses `m` as its centre. Use no station IDs, weather, calendar, adjacent test labels, clocks, source forecasts or indoor data.

1. **Fixed width** uses scale 1.
2. **Recent history** uses `x = (1, log1p(m), log1p(abs(d)), d/(1+abs(d)), a)`.
3. **Recent history plus spread** adds `log1p(s)` to that vector.

For each learned scale fit ordinary least squares to `log1p(abs(y−m))` on all training triples. Use the minimum-norm solution with no extra tuning. The positive scale is `exp(xβ)`. Calibrate each method once with the `ceil(0.8(n+1))`-th smallest value of `abs(y−m)/scale` on the calibration triples, using one-based indexing. For that multiplier `q` predict `[max(0,m−q·scale), m+q·scale]`. Use full precision until display. Serial dependence and the calendar shift preclude a distribution-free coverage claim.

## Comparison and reporting

The primary contrast is **spread minus history** in mean interval score on the Seoul test years. Use the [interval score of Gneiting and Raftery](https://doi.org/10.1198/016214506000001437) for α = 0.20, i.e. `U−L + 10·max(0,L−y) + 10·max(0,y−U)`. Lower is better. Report mean width, empirical inclusive coverage, misses below and above, mean interval score, number of origins, target days and time blocks. Also report point MAE, the fixed-width reference, yearly estimates and the fraction of target days favouring spread. One score per hour, equal weight. Give the same summaries on Beijing as a secondary transfer check.

Use paired resampling of occupied, non-overlapping seven-day calendar blocks of **target time** aligned to Monday 1970-01-05, sampling the observed number of blocks with replacement. Use NumPy PCG64 with seeds 76314 for Seoul and 76315 for Beijing, 10,000 draws per city, recomputing the hour-weighted score difference. Report the 2.5 and 97.5 percentiles. Also report point contrasts for the subset where all sites report in all three hours and the same procedure with 28-day blocks aligned to the same Monday (seeds plus 100). Blocks describe variability in observed periods conditional on this single fitted model. They cannot remove selection bias, guarantee independence or estimate variability across new cities.

Treat improvement as supported only if the primary paired upper end is below zero. Require this separately for the Beijing comparison before claiming a repeat there. Also check whether observed coverage is between 75% and 85% in each city. Keep these methods in a labelled replay experiment. Do not use this evaluation to switch the household controller, change the default point forecast, infer current pollution or advise on an individual's behaviour. Label any further comparisons exploratory.
