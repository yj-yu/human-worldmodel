# Pulse during a simulated night

Design note before retrieving the label or pulse files. Post results regardless of sign. This is an exploratory project log, not a clinical protocol or preregistration.

The game can schedule sleep without its individual stages, and the night lab can simulate 30-second stage histories. Can either improve a pulse forecast for an unseen night from just an initial level? An informative association given a real polysomnogram might not transfer to a simulated one.

## Cohort and split

Use [Olivia Walch, Motion and heart rate from a wrist-worn wearable and labeled sleep from polysomnography, 1.0.0](https://doi.org/10.13026/hmhs-py35) via PhysioNet, [ODC Attribution License](https://opendatacommons.org/licenses/by/1-0/). The site reports 31 people with one lab night each and release-specific exclusions. Use only the labels and wrist pulse files. Keep raw records, filenames, identifiers and per-person results outside this repository. Check the versioned hashes. Cite [Walch et al.](https://doi.org/10.1093/sleep/zsz180) and [Goldberger et al.](https://doi.org/10.1161/01.CIR.101.23.e215).

Sort the random file identifiers by the byte ordering of SHA-256 of the ASCII string `hwm-night-pulse-v1/` followed by the decimal identifier. Use the first 21 people for development. Freeze the analysis and coefficients before reading signals for the remaining 10. Never redistribute the signals. Use the first 6 hours of the PSG clock if available. Check timestamps and missingness on development nights before fixing preprocessing. Align clocks using timestamps alone.

## Forecasts and evaluation

Anchor on an initial five minutes of wrist data. Under the same information compare a constant anchor, elapsed time, elapsed time and asleep status, and elapsed time and stage history. Do not supply later wrist values. Distinguish an asleep flag or stages taken from PSG (conditional), an all-asleep schedule, and an independent simulated stage distribution from the already frozen Sleep-EDF memory generator. The generator never sees the Michigan signals. Check whether knowing the true stage history helps and whether benefits survive without it.

The primary endpoint is the average over people of the mean absolute difference in bpm from the median wrist rate in each future observed 30-second interval. Mask absent labels or absent pulses for the common comparison. No participant may dominate through more measurements. Also examine the trajectory after removing level error and stage contrasts, coverage, sensitivity to timestamp alignment and the use of the anchor. Provide participant-paired intervals. Fix the final feature list, smoothing, evaluation contrasts and training coefficients using development data only. In particular, never treat stage association as a causal awakening effect. The game's pulse baseline and scheduled sleep are assumptions.
