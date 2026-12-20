# Sleep Cassette comparison plan

This is a check of an existing illustrative state variable against an EEG
proxy. A fall in scalp slow-wave power does not validate sleep quality,
vigilance, readiness to drive, glucose response, regional brain activity or
a personal diagnosis.

## Lock before scoring

At this point we have read the study descriptions, inspected recording
headers and checked the public stage annotations and age counts. We have
not compared any EEG power to predictions. This is a repository analysis
plan, not a registered clinical study.

Use the Sleep Cassette subset of [Sleep-EDF Expanded v1.0.0](https://doi.org/10.13026/C2X676)
on PhysioNet. It contains home recordings from the Netherlands in 1987–1991.
Use both available nights for each person, with no Sleep Telemetry recordings.
Keep whole people together. Use even-numbered participants to develop a
one-parameter observation model and odd-numbered participants to assess it.
Freeze all thresholds and the fitted coefficient before scoring the odd IDs.

* Verify the published digests and clock alignment. Use the listed lights-off
  time and the first stage 2 (R&K) epoch at or after it. Ignore daytime naps.
  Analyze the first three non-overlapping 2-hour windows starting there.
* Use Fpz–Cz as the primary derivation and Pz–Oz as a separate check.
  Convert signed 16-bit samples to µV using each EDF header. Estimate
  consecutive 30-second epoch powers via Hann-windowed Welch spectra,
  4-second segments, 2-second overlap and a constant detrend per segment.
  Sum the spectral density from 0.75 through 4.5 Hz inclusive times 0.25 Hz.
  Omit flat epochs (< 5 µV peak-to-peak), excursions > 300 µV peak-to-peak,
  runs touching the digital rails and unscored epochs. Use stages 1–4 for
  non-REM means. Require a complete, scored six hours and at least 30 clean
  non-REM epochs per window in the relevant channel. Report exclusions.
* Define the observed ratio in windows two and three as mean non-REM
  power divided by the first window's mean. This normalization uses a
  measurement from the same night. No absolute EEG level is predicted.
* Start the existing model's Process S at 0.71 at the anchor. Advance it
  using scored sleep (1–4 or REM, exponential time constant 4.2 h toward
  0) or wake (18.2 h toward 1). Average midpoint S over the same qualifying
  epochs per window and divide by the first window mean. Hold the time
  constants fixed. Observed stages are inputs, not stage predictions.
* Compare a flat reference of 1, the unadjusted S ratio and
  `floor + (1 - floor) × ratio`. Fit a single floor in [0, 1] by least
  squares on even participants' Fpz–Cz observations only. Apply that floor
  unchanged to both channels of odd participants. The floor represents
  residual EEG power relative to the first window, with no change to S.
* Weight the two later windows equally, average each person's eligible
  nights equally, then average people equally. Primary error is mean absolute
  ratio error, also shown in percentage points of first-window power.
  Report signed bias and paired changes in absolute error against both
  comparators. Use 5,000 paired participant bootstrap draws with seed
  314159 for descriptive 95% percentile intervals. Do not pool channels or
  treat repeat nights as independent participants.

Secondary summaries of stages, spectra and age bands are descriptive,
with no population weights. These public records span ages 25–101 with
uneven sampling. Sensor derivations are potential differences, not localized
cortical sources. Data quality thresholds and this split are engineering
choices. Uncertainty intervals do not include acquisition or model uncertainty.

## Basis

* Kemp et al. (2000), [Analysis of a sleep-dependent neuronal feedback loop](https://ieeexplore.ieee.org/document/867928/).
  [PhysioNet](https://physionet.org/content/sleep-edfx/1.0.0/) distributes
  the database under [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
* [Borbély (2022)](https://doi.org/10.1111/jsr.13598) reviews the
  two-process framework. This comparison models only the homeostatic part.
* [Rusterholz and Achermann (2011)](https://doi.org/10.1186/1471-2202-12-84)
  describe slow-wave power at 0.75–4.5 Hz, exponential dynamics and regional
  variation. Their subjects, montage and fitting procedure differ.
* [Deantoni et al. (2023)](https://doi.org/10.1016/j.neuroimage.2023.120045)
  report non-REM power in successive two-hour windows from the first N2
  epoch and a decay model with an offset. Their band is 0.7–4 Hz.

## Frozen coefficient

On even IDs, the first channel yielded **0.30479484**. There were 36
eligible people and 57 nights of 40 people and 78 recordings in this
partition. Twenty recordings had a score outside stages 1–4, REM and wake
or insufficient time from first stage 2. One more did not meet the clean
non-REM minimum. Both channels gave these counts. An epoch marked Movement
time or ? makes the six-hour interval incomplete. A 60-second EDF record
contains two 30-second epochs per channel.

To reproduce the fit from the [published files](https://physionet.org/files/sleep-edfx/1.0.0/),
place `SHA256SUMS.txt`, `SC-subjects.xls` and the `sleep-cassette/` subdirectory
(306 EDF files) under an external directory. Allow about 8 GB of disk.
The script verifies the SHA-256 of the version manifest and each input.
Run in an isolated Python environment with Node.js on PATH. The reported
run used NumPy 2.5.5, SciPy 1.18.1 and xlrd 2.0.2.

```sh
python -m pip install numpy==2.5.5 scipy==1.18.1 xlrd==2.0.2
python tools/evidence/sleep.py /path/to/sleep-edfx --fit
```

The fit reads outcomes only for even IDs. No raw EEG, individual stage
labels or source workbook rows are redistributed.

## Held-out result

The protocol was committed in `8a74929` and the floor in `828ddd3`.
No evaluation observations were used to fit it. On the odd IDs, 32 of 38
participants and 50 of 75 nights remained for each lead. The other 25
recordings lacked six contiguous hours of eligible stage scores. All
remaining recordings met the non-REM and signal quality minima.

| Derivation | Comparison | Hours 2–4 | Hours 4–6 | MAE | Bias |
| --- | --- | ---: | ---: | ---: | ---: |
| Fpz–Cz | Non-REM EEG | 83.63 | 62.93 | | |
| | Flat | 100 | 100 | 31.64 | +26.72 |
| | Process S ratio | 64.89 | 44.07 | 22.76 | −18.80 |
| | Floor applied | 75.59 | 61.12 | 17.60 | −4.92 |
| Pz–Oz | Non-REM EEG | 87.75 | 70.76 | | |
| | Flat | 100 | 100 | 30.80 | +20.74 |
| | Process S ratio | 64.90 | 44.09 | 27.77 | −24.76 |
| | Floor applied | 75.60 | 61.13 | 21.03 | −10.89 |

Ratios give the percentage of the same night's first-window power. Errors
are percentage points. Bias is prediction minus measurement. Curves are
participant-level means, while absolute errors are computed within each
night and window before aggregation.

| Paired MAE change after adding the floor | vs flat, 95% interval | vs Process S, 95% interval | Improved vs Process S |
| --- | --- | --- | ---: |
| Fpz–Cz | −14.04 [−18.85, −8.85] | −5.17 [−8.06, −2.06] | 22/32 |
| Pz–Oz | −9.78 [−15.60, −3.56] | −6.75 [−9.60, −3.68] | 23/32 |

Rounding is independent for each column. The second derivation uses
the same people and the same coefficient. The remaining underestimation
is larger there. These are internal comparisons in one historical cohort
conditional on known stages. The user-facing homeostatic scale is unchanged.

## Descriptive stage and spectrum display

The exploratory display uses **both partitions** and only requests
complete stage scoring over six hours. It includes 68 people and 108 nights,
including one recording with insufficient non-REM epochs in one window
for the comparison above. Each ten-minute column starts relative to the first
stage 2 epoch at or after lights off. The five stage shares within each
column are wake, 1, 2, pooled 3 and 4, and REM. These use the original
R&K labels. A column is a group distribution, not an individual's hypnogram.

* For each channel, include at least 10 usable epochs of the 20 in each
  ten-minute bin for a night. Average usable epochs of **all** stages,
  including wake. Average eligible nights per person and then people.
  The display reports the number of contributors in each bin. No cell is
  released with fewer than 10 contributors.
* Show the 0.75–4.5 Hz band in µV² and integrate the same Welch spectrum
  into 19 adjacent 1 Hz bands [1, 2), …, [19, 20). Convert each band's
  group mean to dB relative to 1 µV² after averaging. Store tenths of dB.
  No time-domain signals or personal traces enter the application.
* The age groups were chosen after inspecting the ages. The available ages
  in the display are 25–33 (15 people, 23 nights), 50–69 (31, 47) and
  70–101 (22, 38). Sampling gaps include the entire 34–49 range. The
  recordings came from adults at home without sleep-related medication.
  Cohort selection and exclusion of movement or unscored intervals limit
  generalization. No age or sex correction is made.

```sh
python tools/evidence/sleep.py /path/to/sleep-edfx --evaluate
python tools/evidence/sleep.py /path/to/sleep-edfx --check
```

`--evaluate` reads the odd partition. `--check` reads both partitions,
checks the fit and verifies the generated `hwm_sleep_data.js` byte for byte.
Use `--write` to regenerate. Neither option downloads the source files.

## Illustrative head and contacts

The Studio intersects the BodyParts3D reference skin (FJ2810) with a
near-midline plane 1 mm to the right of the model origin. A radial fan
tracks the outer scalp from an estimated nasion to an estimated inion.
In the model's (x, y, z) coordinates in mm, the fan starts at (−1, 1598, −8).
The anterior and posterior directions in the yz plane are (13, 101) and
(8, −102), chosen from the skin, nasal bone, frontal bone and occipital
contours. The resulting 352 mm arc gives approximate guides at 10% (Fpz),
50% (Cz), 70% (Pz) and 90% (Oz). The contacts follow the head as it rotates.
A dashed outline indicates a site facing away. Lines connect channel pairs
and do not indicate a current path or the location of a brain source.

This approximation omits individual anatomy, tragus measurements and
coronal alignment. It cannot guide electrode application. For placement
procedures and variability see [Fabregat-Sanjuan et al. (2023)](https://doi.org/10.1002/brb3.3187),
[Scrivener and Reader (2022)](https://doi.org/10.1002/brb3.2476) and
[Yen et al. (2025)](https://doi.org/10.1117/1.NPh.12.4.045005).
