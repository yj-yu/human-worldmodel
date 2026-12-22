# A walking rhythm predicts breathing rate more easily than ventilation

[Plan committed before reading the guided data](https://github.com/yj-yu/human-worldmodel/blob/734fe043bd6e4ab86a72808a8abf1a66f50a4c78/tools/evidence/RHYTHM_PROTOCOL.md) · [All estimates](rhythm_results.json) · [Windowing](rhythm_data.py) · [Fits](rhythm_fit.py) · [Evaluation](rhythm_study.py)

How much can we learn about breathing from an instruction to walk at a certain number of strides per breath? In 14 adults, dividing unpaced cadence by the prescribed number of **steps** per breath predicted rate well. Reusing the person's unpaced breath depth at that new rate produced the **largest** ventilation error among our open-loop comparisons. A regression improved estimates of rate and effective depth relative to a regression without the command. We did not establish that adding the command improves minute ventilation, our primary outcome. The measurements suggest why.

## When breaths spread out, depth changes too

We paired each person's unpaced walk with six separate bouts guided by auditory cues. Measurements below are means from 120–240 s on the spirometer clock. The unit of the instruction is one stride, or two steps. The effective volume per breath is each person's time-averaged minute ventilation divided by time-averaged rate. It agreed within 10⁻¹² L with their frequency-weighted recorded tidal volume. Products of group averages need not agree.

| Strides / breath | Breaths / min | Effective L / breath | Ventilation L/min | O₂ mL/kg/min | Pulse bpm |
|---:|---:|---:|---:|---:|---:|
| 1.5 | 32.980 | 0.930 | 30.537 | 12.455 | 101.685 |
| 2 | 25.460 | 1.008 | 25.596 | 12.127 | 98.676 |
| 2.5 | 20.370 | 1.306 | 26.516 | 11.914 | 98.389 |
| 3 | 17.395 | 1.476 | 25.574 | 11.677 | 97.774 |
| 3.5 | 15.140 | 1.630 | 24.468 | 11.757 | 96.969 |
| 4 | 13.316 | 1.745 | 23.073 | 11.785 | 97.872 |

All 14 participants contributed to each row except pulse, which required the 13 with valid free-walking pulse. There were 98 locomotion and 98 spirometry files for the walks and four documentation or metadata files. We used no resting measurements, Borg scores or chest-belt waveforms. All breaths ending in (60, 240] s were tagged exercise. No timestamp intervals were nonpositive or longer than 20 s. At least 114.69 s were covered for every guided target, and at least 55.35 s in every initial 60–120 s window. Missing free-walk pulse did not exclude the other signals.

Mean free-walking cadence was 101.60 steps/min. Absolute changes from free to guided cadence averaged 2.23 steps/min, with a maximum of 6.02. The guidance log showed active, unmuted output for all target locomotion samples. This does not establish adherence. Residual clock offsets for guided trials reached 43.5 seconds. We never infer the precise phase of a breath relative to a step.

## A new person and a withheld command

For each test case we removed all guided outcomes of that person and that entire instruction across the other people. Only the unpaced baseline and the prescribed ratio were available to Command. Context controls for free-walking rate, ventilation and cadence. Both predict log changes with the same regularization. Target uses the ideal rate based on free cadence, unchanged breath volume, oxygen uptake and pulse. Constant instead changes depth enough to keep ventilation at its unpaced level. The table shows participant-balanced mean absolute errors (MAEs) on the same cases. Lower is better.

| Channel | Trials | Free | Target | Constant | Context | Command | Command − Context, 95% interval |
|---|---:|---:|---:|---:|---:|---:|---:|
| Ventilation L/min | 84 | 5.955 | 8.096 | 5.955 | 5.827 | 5.628 | **−0.199 [−0.749, +0.331]** |
| Breaths/min | 84 | 7.218 | 0.929 | 0.929 | 6.743 | 2.711 | −4.032 [−4.750, −3.111] |
| Effective L/breath | 84 | 0.450 | 0.450 | 0.340 | 0.451 | 0.337 | −0.114 [−0.169, −0.051] |
| O₂ mL/kg/min | 84 | 1.180 | 1.180 | 1.180 | 1.308 | 1.272 | −0.037 [−0.132, +0.057] |
| Pulse bpm | 78 | 3.691 | 3.691 | 3.691 | 3.502 | 3.515 | +0.013 [−0.235, +0.261] |

- Nine of 14 had a smaller ventilation MAE with Command than Context. Leaving out one person at a time changed the estimate to between −0.371 and +0.005 L/min. On the four interior ratios the change was +0.001 [−0.573, +0.541]. On the two extreme ratios it was −0.599 [−1.438, +0.323]. Holding out only the person across all ratios gave −0.250 [−0.789, +0.255].
- The simple Target beat Command on rate by 1.782 breaths/min. But Target increased ventilation error by 2.142 [0.045, 4.031] L/min relative to Free. Depth changed as well. Oxygen uptake cannot be read directly from a ventilation change.
- The mean observed change from 1.5 to 4 was −7.463 L/min. On these paired differences, predicting zero had MAE 8.213 L/min. Command had MAE 7.514 when the two endpoints used their separate test folds. When a single model withheld both extremes and the test person it had MAE 8.006. Neither estimate established improvement over zero change.
- **Order is a major confound.** Twelve of 14 people encountered the six ratios in strictly increasing order. There were no timestamp ties. Context with order gave ventilation MAE 5.643 L/min and breathing rate MAE 3.086 breaths/min. Command with order gave 5.534 and 2.921. The study does not separate cue effects from order, fatigue or practice.

## Reveal only the 60–120 s window

We then supplied the measurement from the preceding minute of the same guided bout. Hold uses that reading unchanged, and Update adds the log change in that signal to the regression. This experiment is easier because the instruction is already in effect. The first minute of the recording is excluded. Hold had a lower MAE on every channel. Intervals below compare Update minus Hold, so positive values favor Hold.

| Channel | Command | Hold | Update | Update − Hold |
|---|---:|---:|---:|---:|
| Ventilation L/min | 5.628 | 1.879 | 2.480 | +0.601 [0.064, 1.271] |
| Breaths/min | 2.711 | 0.604 | 1.502 | +0.898 [0.556, 1.281] |
| Effective L/breath | 0.337 | 0.117 | 0.152 | +0.035 [0.009, 0.065] |
| O₂ mL/kg/min | 1.272 | 0.714 | 0.914 | +0.200 [0.039, 0.383] |
| Pulse bpm | 3.515 | 1.624 | 3.310 | +1.686 [0.674, 2.880] |

All comparisons average within person first. We resampled people 10,000 times with estimates fixed, taking paired percentile intervals. Overlapping training folds, small samples, clock offsets, tests on these specific conditions and reuse of the already inspected unpaced records limit generalization. No independent registration or adjustment for multiple testing. Differences in the group table cannot tell us how a given person's ventilation would change under an intervention. A simulation of switching between ratios during one walk has no direct validation here.

## Reproduction

Use Python 3.12 with NumPy 2.5.5 and curl. Run from the project root. Keep inputs outside the checkout. The download script reads the CC BY 4.0 release metadata, retrieves only the unrestricted files required, verifies the provider checksums and reuses verified files. The reader checks the complete SHA-256 over names and bytes. Each study fit was also checked by augmented least squares with independently enumerated group weights.

```bash
python tools/evidence/rhythm_download.py "$work/agh-walk"
python tools/evidence/rhythm_study.py "$work/agh-walk" --check
python -m pytest -q tests/test_rhythm_study.py
```

**Source.** Ludwin Molina Arias, Patryk Ciężarek, Magdalena Smoleń, Anna Broniec-Wójcik and Joanna Zyznawska. [Treadmill walking at prescribed strides per breath, kinematics, respiration, and gas exchange](https://doi.org/10.58032/AGH/D5WLM0), AGH University of Krakow, RODBUK v1, 2026. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected walking files and calculated windows, forecasts, changes and errors. This is a separate analysis from the contributors’ work on spontaneous coupling and adherence. No endorsement implied.
