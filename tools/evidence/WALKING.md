# Level walking and the gait cycle

## Analysis fixed before evaluating other age groups

Development data are the [CADENCE-Adults study of 21–40-year-olds](https://doi.org/10.1186/s12966-019-0769-6),
Tudor-Locke et al. 2019, Additional file 2. Horizontal treadmill only.
Trained observers counted steps for five minutes with video backup.
A Jaeger Oxycon Mobile supplied oxygen uptake averaged from 2:45 to 4:45
of each bout. Bouts used a 2 min break and progressive speeds, with stopping
criteria. Faster speeds represent fewer and potentially fitter walkers.

We use complete bouts at 1 to 4 mph inclusive, multiplied by 1.609344
for km/h. The fit includes 507 bouts from 76 people. Each person's bouts
together have weight one, without adjustment by sex, mass or fitness.
Model choices were explored on this cohort only. `Dynamics.levelWalk`
is the implementation of record. The interface bounds of 1.6 to 6.5 km/h
include slight rounding at each end. Both models require walking and
are undefined at rest.

- **Cadence** in steps/min. Least squares on log cadence against a constant,
  x, x² and log(height in cm / 170), with x = log(speed in km/h / 4).
  Primary comparison against the same class without height.
  The speed-only fit is exp(4.657365212 + 0.433099863 x − 0.063650390 x²).
  A fixed step length of 0.362232568 × height (mean training ratio with
  equal participant weights) is a secondary reference.
- **Oxygen uptake** in mL/kg/min. Least squares on gross late-bout oxygen
  uptake against a constant, v² and v³, with v in km/h. Primary comparison
  against the existing ACSM level walking demand, 3.5 + 0.1 × speed in m/min.
  At low and high speeds this is an extrapolation of the ACSM rule.
  We do not fit an age effect. This curve does not model the transitions
  between bouts.

We will evaluate the unchanged rules separately in the [41–60](https://doi.org/10.1186/s12966-020-01045-z)
and [61–85](https://doi.org/10.1186/s12966-021-01199-4) cohorts with the
same inclusion criteria. Primary older sample restricted to age ≤80 to
match the Studio. Report the full older sample as sensitivity. The data
sets share a protocol, so this checks age transfer within one study.
The [21–60 analysis](https://doi.org/10.1186/s12966-021-01096-w)
overlaps the first two cohorts. Its [abstract correction](https://doi.org/10.1186/s12966-022-01295-z)
concerns intensity thresholds. Neither is a new test cohort.

Report observed mean, model bias (estimate minus observation), mean
absolute error (MAE), change in MAE against the primary comparison and
number improved. Average within person, then across people. Use 10,000
paired bootstrap resamples of people with seed 20261220 for the 95%
percentile interval on change. Speed-specific summaries include counts
and retain thin strata in the audit. This is a comparison of estimates
for healthy adults on a level treadmill, with substantial variation
between people.

## Independent motion and force measurements

The [Khalifa University treadmill dataset](https://physionet.org/content/multimodal-gait-dataset/1.0.0/)
(Katmah et al. 2026, DOI 10.13026/r0ea-7161) provides three lower speeds
and an additional check on cadence. Force plate channels, file lengths,
motion ranges and sample traces were inspected before fixing this
protocol. Cadence has not been used to fit or select the above equations.
The source contains no oxygen uptake outcome.

For the cadence error analysis, use three scheduled speeds of 0.5, 0.75
and 1.0 m/s. Count complete right strides using vertical force from the
right belt, identified by the header. Discard files without that header,
nonfinite measurements, implausible total vertical force (mean outside
80–120% of reported body weight or coefficient of variation above 30%)
and a left share outside 35–65%. Omit the first and last 3 s. Use a
zero-phase low pass at 20 Hz and a 5% body weight threshold, accepting
only strides between 0.75 and 2.8 s with stance 45–85%, and requiring
at least 12 strides. Estimate steps per minute as 120 divided by the
mean accepted right stride duration in seconds. Compare the locked rules
as above. This is an inferred reference, unlike the observed counts in
CADENCE-Adults. Report sensitivity to choice of belt. Do not synchronize
pressure traces to EMG samples by row number. The treadmill was started
manually while EMG and inertial measurements used a trigger.

Only cohort summaries and estimates are intended for Studio. All source
records remain outside the distributable files. The four source data sets
use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Locked results

The development choices and coefficients above were frozen at `74676b5`.
Rows are checks of the formulas, not simulated 5-minute transitions. The
cadence comparison is speed only vs speed plus height. Oxygen compares
unmodified ACSM demand vs the level empirical curve. All intervals below
are for **paired changes in absolute error**, not predictions.

| Sample | People / bouts | Reference MAE | Model MAE | Bias | Δ MAE [95%] | Improved |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Steps/min, 21–40 fit | 76 / 507 | 5.55 | 4.49 | −0.21 | −1.06 [−1.58, −0.56] | 50 |
| Steps/min, 41–60 | 79 / 512 | 6.37 | 5.50 | −0.94 | −0.88 [−1.39, −0.38] | 49 |
| Steps/min, 61–80 | 74 / 414 | 8.19 | 7.62 | −3.33 | −0.57 [−1.05, −0.09] | 47 |
| Steps/min, 61–85 | 89 / 463 | 9.61 | 8.89 | −5.29 | −0.72 [−1.20, −0.27] | 57 |
| Steps/min, separate right belt | 57 / 167 | 8.67 | 6.94 | −6.19 | −1.73 [−2.41, −1.03] | 39 |
| Oxygen, 21–40 fit | 76 / 507 | 2.93 | 1.18 | 0.00 | −1.75 [−2.05, −1.43] | 66 |
| Oxygen, 41–60 | 79 / 512 | 2.47 | 1.02 | +0.28 | −1.45 [−1.70, −1.18] | 67 |
| Oxygen, 61–80 | 74 / 414 | 2.07 | 1.25 | +0.40 | −0.81 [−1.12, −0.49] | 52 |
| Oxygen, 61–85 | 89 / 463 | 2.11 | 1.28 | +0.28 | −0.83 [−1.12, −0.55] | 63 |

Oxygen units are mL/kg/min. The last two age bands overlap. Among 80 and
98 participants in the older source files, 79 and 89 respectively had
eligible bouts. The subset aged 61–80 retained 74. We omit speed-specific
cells with fewer than 10 people. We observed increasing error with age and
underestimation of cadence when moving to the independent study.

Of 173 files, 3 had no headers and 3 failed the mean force screen.
The labels `1:Fz` and `2:Fz` indicate left and right respectively per
the online PhysioNet description. The local text file's column count
does not match the 22-field CSV header. `cadence.py` uses named columns.
Divide by body mass × 9.80665, use a fourth-order Butterworth filter in
both directions and detect upward threshold crossings at 1000 Hz.
There were 6,905 accepted right strides and 6,911 left strides. The left
belt gives 6.94 steps/min MAE and bias −6.20. Right-belt mean cadence vs
predictions at 1.8, 2.7 and 3.6 km/h was 81.06 vs 73.16, 95.77 vs 89.93
and 107.28 vs 102.73 steps/min. The belt comparison checks timing only.
It does not verify spatial accuracy, an EMG amplitude or a particular
individual's gait.

## Reproduction

Use Python with pandas, xlrd, NumPy and SciPy, plus Node. Obtain the
unaltered additional files from the NLM open access repository and
download only the listed PhysioNet files. Keep all individual records
out of the repository. Set `tools` to the absolute path of this folder
before changing into a local analysis directory.

```sh
tools="$(pwd)/tools/evidence"
work="$(mktemp -d)"
cd "$work" || exit
base=https://pmc-oa-opendata.s3.amazonaws.com
curl -fLO "$base/PMC6337834.1/12966_2019_769_MOESM2_ESM.xls"
curl -fLO "$base/PMC7654058.1/12966_2020_1045_MOESM1_ESM.csv"
curl -fLO "$base/PMC8461976.1/12966_2021_1199_MOESM1_ESM.csv"
python "$tools/walk_sources.py" gait --force-plates
python "$tools/cadence.py" . --check
```

The script checks source hashes, refits the young sample, calls the
production solver with speed and height only and checks the generated
summary byte for byte. Omit `--check` to regenerate it.

## Additional transfer checks

After the results above we specified two more checks. Neither will
update the coefficients. The AGH data have been used in the project
before. Use the 14 participants' free-breathing walks, absolute
mass-normalized oxygen uptake over the final 120 seconds, and compare
against both demands at each participant's preferred walking speed.
For Melbourne, [Baček et al. 2024](https://doi.org/10.1038/s41597-024-03444-4),
compare the step rate rules with Table 1 preferred walking and Table 3
preferred cadence without an orthosis at 0.8 and 1.1 m/s (0.4 m/s falls
outside this speed range). Use only unconstrained preferred-speed
calorimetry at session starts and ends if available in the
[raw CSV release](https://doi.org/10.26188/24296032.v1). Score mean
oxygen uptake in the last two minutes of a six-minute test. Keep separate
start and end results for sensitivity. As in the AGH analysis, use
time-weighted averages, omit gaps above 20 seconds and require at least
90 seconds of coverage. Average errors within person, then across people.

### Observations and limits

For [Molina Arias et al. v1](https://doi.org/10.58032/AGH/D5WLM0) we reused
the free-breathing trials from [the earlier walking analysis](README.md).
For [Baček et al.](https://doi.org/10.1038/s41597-024-03444-4) we parsed
Tables 1 and 3 and the PNOE indirect calorimeter CSVs. Only aggregate
comparisons are included, derived from these [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
sources. The inputs, primary comparisons and interpretation of units match
the analysis fixed at `ec4f7d9`.

| Outcome | People / trials | Reference MAE | Model MAE | Bias | Δ MAE [95%] | Improved |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| AGH absolute oxygen | 14 / 14 | 1.89 | 0.67 | −0.31 | −1.22 [−1.52, −0.87] | 13 |
| Melbourne preferred pace, steps/min | 21 / 21 | 6.28 | 4.68 | +0.58 | −1.59 [−2.79, −0.38] | 16 |
| Melbourne 0.8 & 1.1 m/s, steps/min | 21 / 42 | 7.14 | 5.33 | +0.74 | −1.81 [−2.91, −0.69] | 17 |
| Melbourne absolute oxygen | 21 / 73 | 4.66 | 3.29 | −2.81 | −1.37 [−1.65, −1.00] | 20 |
| Session start | 21 / 38 | 4.44 | 3.10 | −2.54 | −1.33 [−1.68, −0.83] | 20 |
| Session end | 19 / 35 | 4.79 | 3.40 | −2.96 | −1.38 [−1.66, −1.07] | 16 |
| Recording span 330–420 s | 19 / 51 | 4.81 | 3.51 | −2.82 | −1.30 [−1.70, −0.71] | 17 |

The PNOE files use the names PrefStart and PrefEnd in sessions 2 and 3.
Of 75 available files one had non-increasing times and one lacked
coverage. We use the recorded end, which may differ from the belt stop.
We divided gross measured oxygen in mL/min by Table 1 mass and assigned
the preferred speed in that table. The paper's main constrained-bout
calculation of net metabolic cost in W/kg is a different quantity. Some
records extend beyond six minutes. We added the 330–420 s sensitivity
check after inspecting spans. These results highlight a large residual
underestimate even when MAE is reduced. Conditions, participants, device
and protocols differ. Pooling them would conceal this variability.

Use the existing AGH input folder with `participants.csv` and spirometry
files. `--fetch` retrieves only the final 192 KiB of each Figshare v1 ZIP,
including its central directory and the preferred-speed CSVs. The script
verifies the combined SHA-256 of those byte ranges and each read entry's
CRC. It never extracts files from the ZIPs. Afterward omit `--fetch`.

```sh
curl -fL "$base/PMC11189391.1/PMC11189391.1.xml" -o oa11189391.xml
python "$tools/level_checks.py" . /path/to/agh --fetch --check
```

### Follow-up on downstream effects

Better oxygen estimates need not improve the pulse estimate. We will
compare the existing walking pulse calculation to the same calculation
with the new level demand substituted, without refitting. Use five-minute
bouts in [ages 21–60](https://doi.org/10.1186/s12966-021-01096-w) and
[ages 61–85](https://doi.org/10.1186/s12966-023-01543-w), restricted to
ages 21–80, 1–4 mph, measured resting pulse in the supported range of
40–105 bpm, and valid observations. These are overlapping CADENCE
cohorts with a different outcome. Both provide Polar chest-strap means
for 2:45–4:45. Use age and the source's minimum seated pulse, with a
fixed fitness of 44 mL/kg/min. Model each bout separately from rest,
interpolating linearly between minute samples and averaging the same
window. This omits residual effects of the two-minute standing breaks
and earlier bouts. Keep the established grade-based pressure calculation
independent. For AGH rerun the earlier end-window comparison with each
demand, checking changes in oxygen, pulse, breathing frequency, minute
ventilation and depth. No selection of sessions by error.

### Downstream results

The [2023 file](https://pmc.ncbi.nlm.nih.gov/articles/PMC10688086/)
requires particular care. Some repeated IDs span different ages, heights,
weights or resting pulse readings. We checked all stages before looking
at outcome errors. Only 60 of 97 codes are stable on those fields and
cover consecutive speeds from 0.5 mph. We do not reconstruct identities.
The main estimate for older adults uses the 49 qualifying groups in that
subset. For sensitivity we also show all 395 eligible rows with equal
weight per row. Those rows cannot support a participant bootstrap.
This issue concerns the pulse file. We check the separate cadence files
for within-ID age, height and weight consistency.

| Outcome | People or stable codes / bouts | ACSM MAE | Level MAE | Level bias | MAE change with 95% bootstrap interval |
| --- | ---: | ---: | ---: | ---: | --- |
| Pulse 21–40, bpm | 77 / 513 | 9.30 | 8.62 | +2.85 | −0.68 [−1.87, +0.51] |
| Pulse 41–60, bpm | 77 / 499 | 9.83 | 7.95 | −0.10 | −1.88 [−2.89, −0.86] |
| Pulse 61–80, bpm | 49 / 286 | 10.64 | 7.57 | −4.60 | −3.07 [−3.79, −2.33] |
| Pulse 61–80, all rows | – / 395 | 10.27 | 7.20 | −4.14 | – |
| AGH pulse change, bpm | 13 / 13 | 4.72 | 6.23 | +5.98 | +1.51 [−0.19, +3.09] |
| AGH oxygen change, mL/kg/min | 14 / 14 | 1.18 | 0.73 | +0.42 | −0.45 [−0.94, +0.09] |
| AGH breath rate change, /min | 14 / 14 | 3.44 | 3.67 | +0.97 | +0.23 [−0.21, +0.63] |
| AGH ventilation change, L/min | 14 / 14 | 2.31 | 1.77 | +1.39 | −0.54 [−1.7, +0.67] |
| AGH tidal volume change, mL | 14 / 14 | 158.62 | 126.57 | −32.05 | −32.05 [−71.57, +13.23] |

The AGH comparison uses reported speed and mass, a fixed age of 35 and
a baseline pulse from the resting segment where in range. The participant
outside that range contributes to other outcomes only. Mean changes
use the final two minutes of each six-minute walking trial. See
[gas exchange](gas_exchange.py) and [tidal volume](breath_volume.py)
for the actual acquisition windows. Absolute oxygen and change from rest
answer different questions. All intervals are descriptive, with multiple
endpoints. Reusing cohorts and small samples preclude broad conclusions.

ACSM stays the default. Users can compare both equations with one
schedule. The choice affects metabolic demand and dependent signals.
Walking blood pressure retains its previously tested equation. Each
equation uses the same cadence model, with zero steps recorded during
other activities or graded walking. Height and speed are held constant in
the sensitivity perturbations. The resulting zero-width band for step
counts does not express their real uncertainty. A step target rounds
to whole minutes once. The solver then counts the scheduled walk at
the current profile's height, without constraining the total.

```sh
curl -fLO "$base/PMC7877025.1/12966_2021_1096_MOESM1_ESM.csv"
curl -fLO "$base/PMC10688086.1/12966_2023_1543_MOESM2_ESM.xlsx"
python "$tools/walk_response.py" . /path/to/agh --check
```
