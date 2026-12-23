# How much does a sleep stage tell us about pulse?

[Question](NIGHT_PULSE_PLAN.md) · [Evaluation lock](NIGHT_PULSE_LOCK.md) · [External plan](NIGHT_PULSE_EXTERNAL_PLAN.md) · [Training](night_pulse_fit.json) · [Wrist results](night_pulse_results.json) · [ECG results](night_pulse_external.json) · [Baseline sensitivity](night_pulse_bias.json)

A person's mean sleeping pulse was lower than their mean waking pulse on the same night for 19 of 21 training participants, 7 of 10 other wrist recordings and 14 of 16 people recorded by ECG. Predicting **when** a pulse rises or falls is a different problem. Using simulated stages instead of just the clock did not reduce absolute forecast error on average in either test cohort. We use the sleep difference as an optional illustration. It does not identify what an awakening does to a specific person.

## Data and rights

Contains information from [Walch, Motion and heart rate from a wrist-worn wearable and labeled sleep from polysomnography v1.0.0](https://doi.org/10.13026/hmhs-py35), [Moody, MIT-BIH Polysomnographic Database v1.0.0](https://doi.org/10.13026/C23K5S) and [Kemp et al., Sleep-EDF Database Expanded v1.0.0](https://doi.org/10.13026/C2X676), made available under the [ODC Attribution License v1.0](https://opendatacommons.org/licenses/by/1-0/). All three are hosted by [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). Adaptations here include normalization, time alignment, trained predictors and aggregate checks. Raw files and person-specific estimates stay outside this distribution.

- **Michigan.** [Walch et al.](https://doi.org/10.1093/sleep/zsz180) reported 31 people (21 women, mean age 29.4) with wrist photoplethysmography and one laboratory night. Their task was sleep classification. We forecast pulse. The PhysioNet description omits code 4. The [researchers' code](https://github.com/ojwalch/sleep_classifiers/blob/c357a9a26bdb26c3ca0c25fe3df374fdefe92564/source/preprocessing/psg/psg_converter.py) maps it to N4, combined with N3 here. We found 356 N4 intervals on development nights. The 21-person fit included 13,640 paired intervals after the five-minute anchor. Three recordings accounted for 24,512 repeated timestamp–pulse pairs removed before aggregation. There were no conflicting same-time rates. The 10 held-out nights supplied 6,447 intervals, 407–709 per person.
- **Boston.** A separate 16 men aged 32–56 from sleep apnea evaluations, with possible positive airway pressure during recording. Group 18 records by numeric key and take the first per person. Duration ranges from 77 to 390 minutes. We kept at most 360 minutes per person, 4,742 minutes before masking. The supplied 250 Hz timing marks 340,603 cardiac beats in these windows. WFDB excludes two non-conducted P wave markers across all segments. Use the reciprocal of each interbeat interval at its second beat, in bpm. Of 10,197 stage labels in all segments, 13 start at sample one, with the others on exact 30 s boundaries. M and MT alone count as missing. The evaluation includes 9,250 paired intervals, 144–710 per person.
- **Simulated nights.** Generate independent paths with the frozen [Sleep-EDF Memory model](NIGHT.md). The lab time origin, wearable collection, ECG start, staging rules and lights out are imperfectly aligned. The cohorts also differ in age, sex, protocol, case mix and measurement. A single lab night can differ from a subsequent one, as [Shirota et al.](https://doi.org/10.3389/fphys.2021.623401) report for sleep and heart rate variability.

## First five minutes known

Training split recorded at `e401568`. The five-minute anchor is the median of the ten first half-minute median rates. The models were frozen at `8f4681d` before retrieving the 10 held-out wrist nights. We locked the ECG evaluation in `d2a4494` after seeing the wrist results, before reading the ECG and stage annotations. These are project records. There is no trial registration or independent lab replication.

For each future half minute with both a rate and a label, take absolute error in bpm. Average within person, then across people. Centered error first removes the mean residual of the entire observed part of each night. Centering requires hindsight. The clock uses the first five minutes and elapsed time. Sleep and Stage add filtered indicators of sleep or individual stages. **Observed** uses the true label through the target interval, information unavailable in a new simulation.

| Inputs | Wrist | ECG | Wrist centered | ECG centered |
|---|---:|---:|---:|---:|
| Anchor held fixed | 5.866 | 6.704 | 4.243 | 4.670 |
| Clock | 6.504 | 5.775 | 4.298 | 4.499 |
| Continuous assumed sleep | 6.532 | 5.789 | 4.327 | 4.500 |
| Observed Sleep | 6.423 | 5.737 | 4.171 | 4.469 |
| Observed Stage | 6.419 | 5.862 | 4.150 | 4.476 |
| Mean of 2,048 simulated paths | 6.514 | 5.822 | 4.270 | 4.510 |
| Average loss of individual simulated paths | 6.723 | 6.032 | 4.558 | 4.759 |

Observed Stage minus clock was −0.084 [−0.319, 0.134] in Michigan and +0.087 [−0.170, 0.367] in Boston. Simulated mean minus clock was +0.010 [−0.120, 0.146] and +0.047 [−0.017, 0.116]. Intervals throughout are paired, descriptive 95% percentile intervals with people resampled 10,000 times, PCG64 seed 74194. They exclude training and model selection uncertainty. No multiplicity correction. Shifting true stage timestamps ±30 seconds or using the first minute for the anchor did not yield an advantage for the simulated mean over clock. The alternate Boston segments and pulse by count gave the same direction.

The expected absolute error of a single simulated path cannot be lower than that of the pointwise mean of those same paths, by convexity. This gap, 0.209 and 0.210 bpm, concerns absolute point prediction. It cannot assess whether generated trajectories have realistic variation or correctly calibrated probabilities.

## A different quantity for the game

Compute each participant's mean over sleeping intervals minus their mean over awake intervals within the same scored night. Average these differences over people with both states. This comparison does not observe the same person awake and asleep at once. Use the same procedure separately for each stage. The sampled game trajectories and the apartment's unbroken sleep option use different targets.

| State vs wake | Training mean, bpm | Michigan test | Boston test |
|---|---:|---:|---:|
| Sleep | −3.475 | −2.611 | −3.051 |
| N1 | −2.984 | −0.688 | −3.009 |
| N2 | −4.894 | −3.564 | −3.268 |
| N3+4 | −2.766 | −2.189 | −1.185 |
| REM | −0.788 | −0.427 | −0.800 |

One training person had no paired REM comparison. In the tests there were nine for N3+4 in Michigan, 14 for N3+4 and 13 for REM in Boston. All other rows use all people. The training difference estimates the test person's sleep–wake difference with mean absolute error 3.415 versus 4.092 for zero in Michigan and 2.300 versus 3.652 in Boston. Paired changes were −0.677 [−2.517, 1.233] and −1.352 [−2.568, −0.017]. Requiring at least ten paired bins in both states leaves 15 Boston participants, change −1.210 [−2.472, +0.158]. Comparing the last segment of split records also gives −1.352. Counting beats per bin gives −1.460.

For a display check only, give each method the person's actual nighttime waking mean. Apply the game's response at half-minute steps, falling with time constant 2.1 min and rising with 0.65 min. Error in Michigan was 6.228 without a response, 5.741 for binary sleep, 5.694 for full stages. Boston gave 5.558, 4.920, 4.926. Both used actual labels and a future reference level. The two-state display is enough for the apartment. Richer labels did not reliably improve on it. These checks do not validate game inputs, the first five minutes, daytime naps, sleep beyond six hours, cardiac output or clinical decisions.

## When does the waking reference reverse the ranking?

Post hoc calculation. For sleeping minus waking mean d, an estimated wake level above the true level by b, and negative offset c, the change in absolute error is |b + c − d| − |b − d|. It is constant, then decreases linearly from b = d through b = d − c, then is constant again. Its mean is piecewise linear and nonincreasing. Test all knots and interpolate across the sign change. For arbitrary individual errors within ±a, the worst mean change is attained at a **common error −a**. There is no assumption that the errors are independent.

In these samples, a common underestimated wake level by **0.896 bpm** in Michigan or **1.702 bpm** in Boston erases the observed advantage. Leaving out one person gives tipping points 0.462–1.424 and 1.445–1.926 bpm below the true mean. The first five minutes can already contain sleep or unscored time. Substituting that early level for the unknown true wake mean changes mean sleeping pulse error by **+1.069** [−1.002, +2.779] in Michigan and **−1.283** [−2.689, +0.249] in Boston. These are sensitivity bounds on two finite samples. They do not set an accuracy target for a device.

## Reproduce

Python 3.12 with NumPy 2.5.5 and WFDB 4.3.1. Use a directory outside the repository. The scripts verify pinned PhysioNet manifests and file hashes. The first two commands fetch only label and pulse files. The third fetches headers and annotations. Omit `--fetch` to repeat offline or `--check` to regenerate the aggregate files.

```sh
export OPENBLAS_NUM_THREADS=1
python tools/evidence/night_pulse_train.py /tmp/sleep-accel --fetch --check
python tools/evidence/night_pulse_study.py /tmp/sleep-accel --fetch --check
python tools/evidence/night_pulse_ecg.py /tmp/slpdb --fetch --check
python tools/evidence/night_pulse_bias.py /tmp/sleep-accel /tmp/slpdb --check
python -m pytest -q tests/test_night_pulse.py
```
