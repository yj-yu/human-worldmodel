# A walking rhythm predicts breathing rate more easily than ventilation

[Plan committed before reading the guided data](https://github.com/yj-yu/human-worldmodel/blob/734fe043bd6e4ab86a72808a8abf1a66f50a4c78/tools/evidence/RHYTHM_PROTOCOL.md) · [All estimates](rhythm_results.json) · [Windowing](rhythm_data.py) · [Can we predict the next chest movement?](RHYTHM_PHASE.md) · [Fits](rhythm_fit.py) · [Evaluation](rhythm_study.py)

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

## Can an earlier guided walk predict another one?

[Follow-up plan written after the preceding comparisons](https://github.com/yj-yu/human-worldmodel/blob/63e6ae0d49e68524a690d17ed2f26dbc7dbf5438/tools/evidence/RHYTHM_TRANSFER_PROTOCOL.md) · [Full results](rhythm_transfer_results.json) · [Paired slope and assignment checks](rhythm_transfer.py)

The same-bout observation helped more than a command alone. Is there still an advantage if we measure the person on a different walk? The 2:1 trial preceded all four slower instructions. We fitted one log slope per signal, anchoring each forecast at that person's 2:1 measurement a. At r strides per breath, Transfer predicts a × (r/2)ᵏ with k learned on other people and other ratios. Previous keeps the earlier measurement unchanged. Command uses the person's free walk. No measurement of the test walk enters these predictions.

| Signal | Trials | Command MAE | Previous MAE | Transfer MAE | Transfer − Command | Transfer − Previous |
|---|---:|---:|---:|---:|---:|---:|
| Ventilation L/min | 56 | 5.399 | 5.055 | 5.241 | **−0.157 [−3.380, +2.376]** | +0.186 [−0.109, +0.506] |
| Breaths/min | 56 | 1.748 | 8.905 | 1.260 | −0.488 [−1.035, +0.002] | −7.645 [−8.505, −6.132] |
| Effective L/breath | 56 | 0.398 | 0.546 | 0.361 | −0.036 [−0.206, +0.113] | −0.185 [−0.325, −0.038] |
| O₂ mL/kg/min | 56 | 1.259 | 1.315 | 1.388 | +0.129 [−0.435, +0.683] | +0.073 [−0.081, +0.224] |
| Pulse bpm | 52 | 3.633 | 2.991 | 3.109 | −0.523 [−1.969, +0.764] | +0.119 [−0.276, +0.529] |

Six of 14 people had lower ventilation errors for Transfer than Command. The average difference ranged from −0.715 to +1.137 L/min on omitting one person. In the reference assignment test, we replaced the recipient's ratio of 2:1 to free values with another person's ratio. For ventilation, using the correct match instead changed MAE by −1.678 [−4.875, +0.821] L/min compared with averaging over these individual donor errors. Against using the geometric mean of other people's ratios the change was +0.226 [−3.011, +2.577]. Both comparisons were inconclusive. The paired bootstrap recalculated donor pools after excluding all copies of the recipient.

### One reference, two new actions

For each person we withheld **both** 2.5 and 4 strides per breath, alongside the person's data. The observed differences below are within-person changes from 2.5 to 4. A model can get close to the mean while making errors on the individuals.

| Signal | Observed mean change | Mean change predicted by Transfer | Transfer MAE on change | Zero-change MAE |
|---|---:|---:|---:|---:|
| Breaths/min | −7.054 | −7.059 | 1.123 | 7.082 |
| Effective L/breath | +0.438 | +0.594 | 0.342 | 0.586 |
| Ventilation L/min | −3.443 | −0.360 | 3.918 | 4.178 |
| O₂ mL/kg/min | −0.129 | −0.346 | 0.809 | 0.774 |
| Pulse bpm | −0.517 | −1.135 | 2.698 | 2.761 |

Transfer had a small advantage over zero change in ventilation MAE, −0.260 [−0.456, −0.059] L/min. Yet its mean change was only about a tenth of that observed. Against Command on that difference, the MAE change was −0.654 [−1.478, +0.166] L/min. These follow-up contrasts are exploratory.

### Transfer from the immediately preceding trial

All 70 chronological transitions between guided bouts were evaluated, including 65 with the required pulse history. For every test pair, training excluded pairs containing that target ratio at **either end**, as well as the entire person. Transfer reduced ventilation MAE from 5.432 (Command) to 3.602 L/min, a change of −1.830 [−4.342, +0.158]. The previous value alone had MAE 3.754. For oxygen uptake, the MAEs were 1.290 (Command), 0.803 (previous) and 0.832 (Transfer) mL/kg/min. These comparisons do not establish a benefit from learning the change beyond simply keeping the preceding value. Reverse transitions occurred in fewer than ten people and have no separate estimates.

Repeated bouts at the same visit can share conditions and carry fatigue. An independent study should balance the order, include repeat reference trials on different days and log exact measurement timing. The present results cannot validate a rapid switch of instructions during a single walk.

To reproduce after acquiring the files above, run `python tools/evidence/rhythm_transfer.py "$work/agh-walk" --check` and `python -m pytest -q tests/test_rhythm_transfer.py`.
