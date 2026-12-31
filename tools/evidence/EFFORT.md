# Announced activity, observed response and the next two minutes

[Comparison plan, fd1f551c](https://github.com/yj-yu/human-worldmodel/blob/fd1f551cd56376abf8849752e6851e5b2ead8c81/tools/evidence/EFFORT_PLAN.md) · [Source](https://doi.org/10.6084/m9.figshare.7473191.v4) · [Data boundaries](effort_data.py) · [Fit](effort_model.py) · [Scoring](effort_score.py) · [Results](effort_results.json) · [Weights](effort_fit.json) · [Public switches](effort_replay.json)

**The next action mattered. A larger model did not consistently help.** On 122 changes of workload, the 45 s response had an oxygen mean absolute error of 84.70 mL/min. Adding a joint ridge correction increased error to 88.70. The planned difference was **+4.00 mL/min**, with a descriptive 95% interval of **+1.15 to +7.29**. Two of ten people improved. The neural ensemble reached 87.17, a difference of +2.47 [−1.84, +7.34]. Neither result supports automatic replacement of the physical model. Forecasts in this experiment are conditional on a known action and a recent history of measurements.

## What the forecast saw

[Ingraham, Ferris & Remy](https://doi.org/10.1152/japplphysiol.00714.2018) recorded breath-by-breath oxygen, CO₂, ventilation, frequency and pulse at different workloads. Their study compared sensors for estimating energy cost. We predicted the **transient response** over the next four half-minutes. All records came from a single source, with six activity types, ten participants and 61 recording blocks. In total, 39,574 breath records span 198 active stages plus rest periods. Numbers of people and candidate workloads were known before the comparison.

1. Use the synchronized motion time and activity code to locate a scheduled change. Index the five measurements by the breath clock. Require four complete 30 s bins on each side. Take simultaneous positive readings and require three or more breaths spanning at least 12 s per bin. Exclude all switches involving code 10, which occurred in three people. Of 126 adjacent active switches, three involved this code and one more lacked a complete window. At a separate 150 s origin, 194 windows continuing the same condition were eligible.
2. Hold out each person across all activities. For each code, estimate the late level in the remaining people from 210 to 330 s of the corresponding action. Each training example also excludes its own person from these references. The 195 reference blocks support 20 codes with 9 or 10 participants per code before splitting. The two codes for walking at 1.2 m/s belong to different protocols. [Stairmill workloads are ambiguous](STAIRS.md). Actions are distinct codes. The estimator requires no numerical watts or assumed participant mass.
3. Begin at the mean of the previous two minutes. Predict a change equal to the training reference difference multiplied by the average response in each 30 s bin. The basic comparison uses a 45 s exponential response. A second version learns one gain per signal and bin. Joint regression and an average of three small tanh networks instead correct all 20 outputs using the recent levels, changes, offset from the previous reference and the planned change.
4. Score on the held person. Average absolute error across 30 s bins and switches, then equally over people. Resample people 10,000 times, with all their cases and fixed fits. Folds share training participants, and the intervals do not incorporate fitting uncertainty. Each row and method uses the same eligible windows. No estimate required the lower limit of 1. The extra comparisons are descriptive.

## Changing workload

Both gases are in mL/min, ventilation in L/min, breathing frequency in breaths/min and pulse in bpm. All five columns show mean absolute error.

| Method | O₂ | CO₂ | Ventilation | Frequency | Pulse |
| --- | ---: | ---: | ---: | ---: | ---: |
| Latest bin | 285.96 | 256.27 | 6.31 | 2.55 | 10.55 |
| Previous two minutes | 286.51 | 260.02 | 6.35 | 2.51 | 10.41 |
| New reference alone | 241.41 | 256.41 | 7.10 | 4.61 | 18.05 |
| Immediate change | 171.81 | 207.95 | 5.57 | 2.69 | 8.02 |
| 45 s response | **84.70** | 93.61 | 3.05 | 2.36 | 4.09 |
| Learned gains | 84.88 | 83.64 | **2.76** | **2.24** | 4.06 |
| Joint ridge | 88.70 | **83.36** | 2.81 | 2.31 | **3.79** |
| Same ridge told the action continued | 288.84 | 259.04 | 6.25 | 2.53 | 10.30 |
| Three networks | 87.17 | 87.36 | 2.91 | 2.35 | 3.82 |

Ridge lowered oxygen error by 200.14 compared with the same fitted model when told that the old action continued. This is a test of information available to the predictor. The data do not show the response the same person would have had if they actually continued. For pulse, the ridge minus 45 s difference was about −0.30 bpm [−0.72, +0.05]. The lower mean does not establish an individual advantage.

| Activity | People | Changes | Previous mean | 45 s | Gains | Ridge | Neural |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Walking | 10 | 19 | 132.6 | 49.8 | 50.4 | 60.2 | 60.2 |
| Incline | 10 | 20 | 478.8 | 82.2 | 83.8 | 90.8 | 87.7 |
| Backward | 9 | 9 | 147.8 | 57.7 | 60.0 | 64.3 | 62.4 |
| Walk and run | 10 | 27 | 486.8 | 136.7 | 135.0 | 141.3 | 138.6 |
| Cycling | 10 | 29 | 192.0 | 94.9 | 95.3 | 95.3 | 95.0 |
| Stairmill | 9 | 18 | 153.6 | 53.3 | 52.5 | 50.4 | 51.0 |

These oxygen errors come from the same participants. Removing **every switch of the test activity** from fitting while retaining that activity's reference levels from other participants raised overall ridge error to 91.15 and neural error to 89.33. The 45 s comparison remained at 84.70. This partially transferred procedure needs local estimates of the activity levels.

## After one more minute

This comparison scores the second minute only, so its first row differs from the two-minute average above. Initial forecasts remain fixed. Updates use two completed bins.

| Information and method | O₂ | CO₂ | Ventilation | Frequency | Pulse |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original ridge, no update | 95.79 | 86.13 | 2.85 | 2.28 | 4.33 |
| Ridge with pulse only | 93.86 | 82.97 | 2.67 | 2.21 | 3.44 |
| Ridge with all five measurements | 74.75 | 62.05 | 1.91 | 1.69 | 3.33 |
| Repeat the recent minute | 192.07 | 185.53 | 4.12 | 1.89 | 6.93 |
| Shift the 45 s curve by its mean observed error | 65.28 | 66.42 | 2.12 | 1.89 | 3.04 |

Adding all measurements reduced second-minute ridge oxygen error by 21.05 [11.91, 31.51], with improvements for nine of ten people. A simple correction was stronger for oxygen. It added the mean of observed minus forecast during the first minute to the second minute of the 45 s curve. Relative to this shift, joint ridge increased oxygen error by 9.46 [4.24, 15.59] but reduced ventilation error by about 0.21 [0.06, 0.39] L/min.

## Same action, different result

The models trained on workload changes also forecast 194 intervals beginning 150 seconds after the start of a sustained action. With a requested change of zero, both response curves hold the previous mean. Oxygen error was 72.61 for that mean, 60.15 for ridge and 60.02 for the networks. All ten people improved with both corrections. The difference between neural and ridge was only −0.13 and four people favored the networks. The holdout used a different time within the stage. Neither comparison isolates a causal effect of changing action.

## Reproduction and limits

Use [the archive preparation commands](STAIRS.md#reproduce) in a private directory outside the checkout. Training used CPU PyTorch 2.12.1 and float64. The reference model SHA-256 is `f619196d0a38e3bd4444378a2ee3c835e782e32f7d17a4748d936747509a3dd9`. The public fit uses all participants. Held-out forecasts supply the comparison table. [The browser pack](effort_assets.py) includes only pairs with at least five people for the replay. These ten pairs cover 54 of the 122 switches. The replay shows group means of individual forecasts and separate individual absolute errors.

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/effort_score.py "$work/effort" --check
python tools/evidence/effort_verify.py "$work/effort"
python tools/evidence/effort_assets.py --replay "$work/effort" --check
python tools/evidence/effort_browser.py "$work/effort"
python -m pytest -q tests/test_effort.py tests/test_stairs.py
```

The [independent calculation](effort_verify.py) walks the clocks and rebuilds all non-neural fits with augmented least squares. The [JavaScript check](effort_browser.py) compares deployment, held-out and transfer fits, including the neural ensemble. The latter shares trained weights with Python. Replaying the same weights checks implementation, not independent generalization.

No individual measurements ship with the model. Sample size, known schedules, indirect observations, overlap of evaluation windows, device lag and conditioning on complete future samples limit what the results can establish. The estimates do not predict free-choice behavior, a treatment effect, muscle force, an untested exercise regimen or individual safety.
