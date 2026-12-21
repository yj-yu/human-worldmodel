# Frozen forecasts on Glucdict

[Protocol before prediction](https://github.com/yj-yu/human-worldmodel/blob/4f63b6df429189ed97bbe489c6fbf3ffb4740739/tools/evidence/GLUCDICT_PROTOCOL.md) · [Scoring code before results](https://github.com/yj-yu/human-worldmodel/blob/38e0ad58fe224a0db7d1c46f14cd989420fde651/tools/evidence/glucdict_study.py) · [All aggregate results](glucdict_results.json) · [Brno and Duke](RECOVERY.md) · [Korean training plan](../../docs/35-training-plan.md)

**What happens when a two-hour model makes a second forecast without new readings?** In the primary analysis, keeping the earlier prediction reduced average error by 0.00932 scaled units. Only 7 of 13 recording folders favored it. The paired interval spans both benefit and harm. This new source gives weaker support for reuse than [our earlier findings](RECOVERY.md).

Two other results inform future training. A short model carrying ten numbers from before its recent window performed close to the continuous network. A different model with a personal error correction improved on its own frozen prediction in every folder under the main clock assumption. Both are secondary comparisons.

## Data and clock

[Sean Pikulin, Glucdict – Wearable Sensors and CGM, v1](https://doi.org/10.6084/m9.figshare.25939312.v1) (2024), Figshare file 46724347. [Pikulin, Yehezkel and Moskovitch](https://doi.org/10.1371/journal.pone.0307136) describe ten days of monitoring with Dexcom G6 and TicWatch Pro 2020 in 12 participants. The archive contains **13 folders** with both signals. Membership is unresolved. We use equal folder weights and never infer identities. These are the same recordings under two clock assumptions.

- We extracted only glucose measurements and channel 21 from the watch. Of 32,777 glucose rows, we discarded 17 invalid values, removed 4 excess entries at repeated timestamps and excluded 4 timestamps with disagreements. This left 32,752 unique samples. The corresponding watch counts were 9,250,373 rows, 319,301 invalid, 2,276,685 excess, 94 conflicting timestamps and 6,654,293 unique samples. A valid duplicate adds no evidence of watch coverage.
- Local uses the glucose clock as written and renders the watch epoch in `Asia/Jerusalem`. Across a change of offset, we discarded both occurrences of the ambiguous hour (16 glucose and 1,001 pulse samples) and started new histories. UTC treats both clocks as UTC. No alignment was learned. The watch records irregularly. We took medians in five-minute bins and required 90 distinct valid timestamps for pulse. We limited each segment to the glucose span. No interpolation, diary, identity, phone or other watch sensor entered the evaluation.
- We reused all-Brno fits unchanged. An anchor A requires the latest pair and at least 18 of 24 recent bins per signal on a half-hour boundary. T is one hour later and at least 24 hours after recording start. A preceding full day of measurements is not required. Measurements are assumed available at bin end. We used the originally complete final hour through T to simulate a gap. We scored any available outcomes at T + 30 and T + 60, also A + 90 and A + 120. There were no selection rules based on future outcomes at issuance.

| Clock | Segments | Glucose / pulse bins | All eligible issues | Anchors A | Complete hour | Labels at T + 30 (G, P) | T + 60 (G, P) |
|---|---:|---|---:|---:|---:|---|---|
| Local | 14 | 32,700 / 18,221 | 2,328 | 2,041 | 1,759 | 1,738 / 1,658 | 1,721 / 1,567 |
| UTC | 13 | 32,708 / 18,017 | 2,305 | 2,044 | 1,770 | 1,758 / 1,669 | 1,748 / 1,578 |

## Two overlapping targets

Restart recomputes Window at T with observations masked since A. Archive keeps its earlier predictions. Stream carries its learned state through the hour. [Fixed and Linear](REPLAY_PROTOCOL.md) were issued at A. Linear uses only errors already observable by A in this segment. The mean of two trained predictions precedes scoring. Each entry below gives mean absolute error at 30 / 60 minutes after T. For the scaled score, divide by 20 mg/dL and 15 bpm, average four cells within each folder, then average folders equally. All 13 had all cells. Lower is better.

| Clock | Model | Glucose (mg/dL) | Pulse (bpm) | Scaled |
|---|---|---:|---:|---:|
| Local | Reissued Window | 15.53 / 16.13 | 13.49 / 13.93 | 0.85269 |
| Local | Archived Window | 15.41 / 15.99 | 13.30 / 13.75 | 0.84336 |
| Local | Stream | 14.30 / 14.76 | 13.54 / 13.81 | 0.81911 |
| Local | Archived Fixed | 15.67 / 16.33 | 13.41 / 13.80 | 0.85346 |
| Local | Archived Linear | 14.21 / 14.87 | 12.85 / 13.14 | 0.79671 |
| Local | Last pair at A | 17.39 / 18.88 | 17.06 / 17.39 | 1.02763 |
| UTC | Reissued Window | 15.36 / 16.03 | 13.45 / 13.77 | 0.84596 |
| UTC | Archived Window | 15.41 / 15.97 | 13.31 / 13.62 | 0.84117 |
| UTC | Stream | 14.17 / 14.65 | 13.82 / 13.96 | 0.82314 |
| UTC | Archived Fixed | 15.56 / 16.24 | 13.33 / 13.57 | 0.84588 |
| UTC | Archived Linear | 14.41 / 15.08 | 12.95 / 13.15 | 0.80351 |
| UTC | Last pair at A | 17.29 / 18.88 | 17.20 / 17.48 | 1.03026 |

Negative favors the first method. Intervals are percentile limits from 10,000 paired **folder** resamples with fixed models and seed 26817. Validity depends on folder independence. The primary comparison is Archive minus Restart using local time. Other contrasts are descriptive and unadjusted. The final two columns are differences averaged across horizons in physical units.

| Clock | Comparison | Scaled change [95% limits] | Favors first / 13 | Glucose (mg/dL) | Pulse (bpm) |
|---|---|---:|---:|---:|---:|
| Local | Archive − Restart | −0.00932 [−0.02383, +0.00386] | 7 | −0.130 | −0.182 |
| Local | Stream − Restart | −0.03357 [−0.06226, −0.00740] | 9 | −1.300 | −0.032 |
| Local | Stream − Archive | −0.02425 [−0.04362, −0.00676] | 9 | −1.170 | +0.150 |
| Local | Linear − Fixed | −0.05675 [−0.07171, −0.04440] | 13 | −1.453 | −0.612 |
| Local | Stream − Linear | +0.02240 [+0.00265, +0.04393] | 4 | −0.012 | +0.681 |
| UTC | Archive − Restart | −0.00479 [−0.02014, +0.00914] | 7 | −0.004 | −0.141 |
| UTC | Stream − Restart | −0.02283 [−0.05277, +0.00426] | 8 | −1.286 | +0.280 |
| UTC | Stream − Archive | −0.01804 [−0.03690, +0.00024] | 9 | −1.283 | +0.421 |
| UTC | Linear − Fixed | −0.04237 [−0.06353, −0.02384] | 12 | −1.157 | −0.403 |
| UTC | Stream − Linear | +0.01963 [+0.00356, +0.03871] | 4 | −0.337 | +0.841 |

- Restart moved the two glucose predictions by 2.74 / 2.73 mg/dL on average, and pulse by 1.55 / 1.58 bpm, without any new values (UTC 2.81 / 2.79 and 1.58 / 1.62). This measures absolute **revision**, including when neither target was observed. Continuing each state without new observations reproduced the earlier forecasts exactly on this CPU.
- Under local time Stream improved on Archive for glucose, while its pulse error increased. Under UTC the average directions were similar but the combined interval included zero. Against Linear, Stream had higher average combined error under both clocks. The two models differ in training, representation and which earlier forecasts they use. Linear versus its own Fixed base directly measures the change with error correction.

### If two folders represented one participant

Omit each contributing folder once. Separately pool each possible pair of folders, adding absolute error sums and available label counts within each cell **before** averaging the 12 units. The table gives ranges of Archive minus Restart. Counts indicate how often the average was negative. All 78 merges retain a negative mean scaled change under each clock. Omitting one folder can reverse its sign under UTC. Neither calculation addresses arbitrary dependence.

| Clock | Outcome | Omit one | Negative / 13 | Merge two | Negative / 78 |
|---|---|---:|---:|---:|---:|
| Local | scaled | [−0.01168, −0.00447] | 13 | [−0.01162, −0.00572] | 78 |
| Local | glucose | [−0.19500, +0.10580] | 12 | [−0.19381, +0.02050] | 75 |
| Local | pulse | [−0.24059, −0.05652] | 13 | [−0.24037, −0.08044] | 78 |
| UTC | scaled | [−0.00791, +0.00035] | 12 | [−0.00746, −0.00080] | 78 |
| UTC | glucose | [−0.08085, +0.22911] | 9 | [−0.07196, +0.15686] | 51 |
| UTC | pulse | [−0.19868, −0.02652] | 13 | [−0.19187, −0.04799] | 78 |

### When measurements return

Keep the same originally complete periods and targets. Continued Window takes the state encoded at A and processes the next hour including any returned observations. Last holds the latest available sample of each channel. All columns are scaled MAE.

| Clock | Readings between A and T | Restart | Continued Window | Stream | Last |
|---|---|---:|---:|---:|---:|
| Local | None | 0.85269 | 0.84336 | 0.81911 | 1.02763 |
| Local | Final 5 min | 0.78292 | 0.77345 | 0.75851 | 0.84191 |
| Local | Final 15 min | 0.76099 | 0.75756 | 0.74638 | 0.84191 |
| Local | Final 30 min | 0.74830 | 0.74846 | 0.73896 | 0.84191 |
| Local | Full hour | 0.74355 | 0.74500 | 0.73700 | 0.84191 |
| Local | Glucose only | 0.80092 | 0.80124 | 0.79671 | 0.91714 |
| Local | Pulse only | 0.79805 | 0.79638 | 0.78311 | 0.95240 |
| UTC | None | 0.84596 | 0.84117 | 0.82314 | 1.03026 |
| UTC | Final 5 min | 0.77991 | 0.77421 | 0.76162 | 0.84494 |
| UTC | Final 15 min | 0.76197 | 0.76229 | 0.75045 | 0.84494 |
| UTC | Final 30 min | 0.75229 | 0.75486 | 0.74346 | 0.84494 |
| UTC | Full hour | 0.75087 | 0.75446 | 0.74241 | 0.84494 |
| UTC | Glucose only | 0.80190 | 0.80627 | 0.79850 | 0.92009 |
| UTC | Pulse only | 0.79593 | 0.79794 | 0.78614 | 0.95511 |

One fresh pair reduced Stream error from 0.81911 to 0.75851 locally. Seeing only pulse for the whole hour gave lower combined Stream error than seeing only glucose, under both clocks. This ordering depends on the chosen signal scales, collection conditions and selection. It does not estimate the effect of changing sensors in use.

### Incomplete periods as observed

Here eligibility held at A and failed at T. All available observations enter the methods up to their issue time. A recording can lack an eligible pulse signal while still having some recent pulse measurements. There were **no** cases with both signals absent for the full hour. The aggregate change in this small natural stratum differs in direction between clocks. Only 35 and 42 usable pulse labels remained at the local horizons, respectively.

Folders are listed as issued / contributing all four cells. Labels show glucose, pulse at 30 / 60 minutes across contributing folders. We withhold errors below five folders. The last row of each clock is contained in the preceding subgroup.

| Clock | At T | Issues | Folders | Used labels | Stream − Restart [95% limits] |
|---|---|---:|---|---|---:|
| Local | All incomplete at T | 228 | 13 / 10 | 149, 35 / 149, 42 | +0.0101 [−0.0202, +0.0398] |
| Local | Pulse ineligible only | 191 | 13 / 5 | 88, 15 / 87, 25 | −0.0003 [−0.0480, +0.0423] |
| Local | Glucose ineligible only | 20 | 8 / 3 | 4, 7 / 4, 6 | — |
| Local | Neither eligible | 17 | 5 / 0 | 0, 0 / 0, 0 | — |
| Local | Both absent for an hour | 0 | 0 / 0 | 0, 0 / 0, 0 | — |
| UTC | All incomplete at T | 232 | 13 / 9 | 161, 30 / 160, 36 | −0.0142 [−0.0552, +0.0185] |
| UTC | Pulse ineligible only | 213 | 13 / 5 | 101, 14 / 101, 24 | +0.0398 [+0.0097, +0.0793] |
| UTC | Glucose ineligible only | 16 | 6 / 3 | 4, 7 / 4, 6 | — |
| UTC | Neither eligible | 3 | 2 / 0 | 0, 0 / 0, 0 | — |
| UTC | Both absent for an hour | 0 | 0 / 0 | 0, 0 / 0, 0 | — |

## Does the learned state add information beyond ten statistics?

The [seven history controls](STATE.md) use **three** horizons (30 / 60 / 120 minutes) and require no eligible prior forecast at A. All ordinary issues here have a day of elapsed history. For the artificial test 13 complete recent pairs are required, and the final 12 are hidden. In each case all 13 folders contributed all six cells. Compare scores only within a task.

| Clock | Condition | Issues | Glucose labels | Pulse labels |
|---|---|---:|---|---|
| Local | Ordinary | 2,035 | 2,007 / 1,984 / 1,944 | 1,919 / 1,816 / 1,636 |
| Local | Artificial | 1,971 | 1,945 / 1,924 / 1,886 | 1,862 / 1,763 / 1,597 |
| UTC | Ordinary | 2,032 | 2,018 / 2,007 / 1,984 | 1,917 / 1,816 / 1,636 |
| UTC | Artificial | 1,975 | 1,962 / 1,951 / 1,927 | 1,866 / 1,767 / 1,596 |

Mean, Spread and Weighted progressively introduce earlier signal levels, their second moments and recency weighting. Summary additionally carries the most recent earlier readings and ages. Stream and Summary see identical input features during the last two hours. Only Stream retains the earlier hidden vector. Each network was trained for its own input convention. The first two error columns below show the **masked** condition in physical units.

| Clock | Fit | Glucose (mg/dL) | Pulse (bpm) | Masked | Ordinary |
|---|---|---|---|---:|---:|
| Local | Window | 15.35 / 16.04 / 16.54 | 13.59 / 13.83 / 14.43 | 0.86450 | 0.78456 |
| Local | Coverage | 15.41 / 16.17 / 16.84 | 13.33 / 13.52 / 14.18 | 0.85934 | 0.78573 |
| Local | Mean | 14.47 / 15.14 / 15.91 | 13.60 / 13.66 / 14.13 | 0.83925 | 0.77792 |
| Local | Spread | 14.26 / 14.86 / 15.63 | 13.68 / 13.71 / 14.23 | 0.83541 | 0.77911 |
| Local | Weighted | 13.97 / 14.59 / 15.27 | 13.79 / 13.92 / 14.45 | 0.83364 | 0.77241 |
| Local | Summary | 13.97 / 14.59 / 15.27 | 13.78 / 13.91 / 14.44 | 0.83342 | 0.77225 |
| Local | Stream | 14.05 / 14.64 / 15.32 | 13.67 / 13.85 / 14.45 | 0.83303 | 0.77092 |
| UTC | Window | 15.23 / 16.00 / 16.25 | 13.60 / 13.88 / 14.08 | 0.85750 | 0.78482 |
| UTC | Coverage | 15.27 / 16.10 / 16.65 | 13.45 / 13.71 / 13.91 | 0.85657 | 0.78531 |
| UTC | Mean | 14.41 / 15.09 / 15.69 | 13.97 / 14.08 / 14.21 | 0.84613 | 0.78256 |
| UTC | Spread | 14.25 / 14.86 / 15.42 | 14.12 / 14.18 / 14.36 | 0.84511 | 0.78602 |
| UTC | Weighted | 13.85 / 14.48 / 14.94 | 14.10 / 14.29 / 14.57 | 0.83795 | 0.77531 |
| UTC | Summary | 13.85 / 14.48 / 14.94 | 14.10 / 14.28 / 14.56 | 0.83769 | 0.77515 |
| UTC | Stream | 13.92 / 14.53 / 15.01 | 13.95 / 14.17 / 14.48 | 0.83545 | 0.77232 |

| Clock | Stream − Summary | Scaled change [95% limits] | Favors Stream / 13 | Glucose (mg/dL) | Pulse (bpm) |
|---|---|---:|---:|---:|---:|
| Local | Ordinary | −0.001321 [−0.00345, +0.00091] | 7 | +0.013 | −0.049 |
| Local | 0 min restored | −0.000395 [−0.00397, +0.00406] | 7 | +0.060 | −0.057 |
| Local | 5 min restored | +0.001845 [−0.00114, +0.00515] | 7 | +0.147 | −0.055 |
| Local | 15 min restored | +0.000677 [−0.00226, +0.00383] | 6 | +0.127 | −0.075 |
| Local | 30 min restored | −0.000381 [−0.00285, +0.00226] | 8 | +0.075 | −0.068 |
| Local | 60 min restored | −0.001313 [−0.00342, +0.00091] | 7 | +0.013 | −0.049 |
| Local | Masked, seed 1701 | +0.000322 [−0.00423, +0.00554] | 6 | +0.040 | −0.020 |
| Local | Masked, seed 2903 | −0.000219 [−0.00356, +0.00410] | 8 | +0.080 | −0.067 |
| UTC | Ordinary | −0.002838 [−0.00444, −0.00112] | 9 | +0.005 | −0.089 |
| UTC | 0 min restored | −0.002239 [−0.00562, +0.00186] | 9 | +0.065 | −0.116 |
| UTC | 5 min restored | +0.000516 [−0.00294, +0.00431] | 9 | +0.140 | −0.090 |
| UTC | 15 min restored | −0.001075 [−0.00441, +0.00242] | 9 | +0.115 | −0.119 |
| UTC | 30 min restored | −0.001714 [−0.00413, +0.00083] | 9 | +0.071 | −0.104 |
| UTC | 60 min restored | −0.002882 [−0.00450, −0.00116] | 10 | +0.004 | −0.089 |
| UTC | Masked, seed 1701 | −0.002102 [−0.00593, +0.00236] | 9 | +0.055 | −0.105 |
| UTC | Masked, seed 2903 | −0.001727 [−0.00511, +0.00236] | 10 | +0.072 | −0.106 |

With no new observations and local time, Stream minus Window was −0.03147. The corresponding difference from Summary was −0.000395 and changed sign between seeds. This is weak evidence of incremental advantage. Equivalence is untested. The contrasts specified in the [protocol](GLUCDICT_PROTOCOL.md), both initializations for Stream versus Summary and aggregate label counts by cell are in [the aggregate file](glucdict_results.json).

## Reproduction and credit

[Recreate the Brno weights](STATE.md#reproduction-and-integrity) in a private working directory. Use Python 3.12, the same CPU environment, `curl` and an Info-ZIP `unzip` with Deflate64 and ZIP64. The following command explicitly downloads selected entries by byte range. If the complete v1 file is already available, use `--archive /path/to/file.zip` instead. Review the dataset terms. Use an empty private output directory outside this checkout. Do not serve the raw files.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/glucdict_source.py "$work/glucdict" --download
python tools/evidence/glucdict_source.py "$work/glucdict" --check
for label in stream repeat
do
  python tools/evidence/glucdict_study.py "$work/glucdict" "$work/brno" "$work/${label}" "$work/${label}-controls" --check
done
python -m pytest -q tests/test_glucdict_data.py tests/test_glucdict_study.py
```

- [Selected files and checks](glucdict_source.py) · [Clock, ties and coverage](glucdict_data.py) · [Analysis and sensitivity](glucdict_study.py). We verified the selected compressed entries and extracted sensor digests on a repeat download. We did not fetch or verify unrelated members. Repeat fits and repeat extraction reproduced the aggregate file byte for byte. No analysis thresholds or weights changed after prediction.
- Across the two alignments an independent NumPy calculation checked 960 forecast values to within 0.000003 physical units. Direct sums agreed with recurrent summaries to within 9 × 10⁻¹². Tests also compare every pooled pair against relabeling synthetic data with unequal cell support.
- Glucdict v1, Sean Pikulin, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) per [versioned DOI metadata](https://api.datacite.org/dois/10.6084/m9.figshare.25939312.v1). We selected channels, resolved duplicate samples, aligned and binned clocks, simulated loss and summarized prediction errors. Training used [Šaclová et al., BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [training transformations](ROLLOUT.md#source-changes-and-reuse). No individual traces or folder-level results are released.

This retrospective analysis cannot support decisions about real outages, clinical use, diagnoses or physiological mechanisms.
