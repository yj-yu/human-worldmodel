# What can a wrist sensor remember when pulse disappears?

[Try the forecast](https://yj-yu.github.io/human-worldmodel/#world/wrist-forecast) · [Read the aggregate results](https://yj-yu.github.io/human-worldmodel/#world/wrist-evidence) · [한국어 사용법](../../docs/50-wrist-forecast.md)

The [follow-up](WRIST_FOLLOWUP.md) tests temperature in another population and future meal information at matched times. The [meal clock study](MEAL_CLOCK.md) learns the weight to apply to planned food and scores that choice in Brno.

## A comparison across two studies

In a second study we hid the latest 30 minutes of wrist pulse and forecast pulse 15 minutes ahead. **Giving the same network both temperature and conductance failed to improve mean absolute error.** It changed the forecast by an average absolute 3.09 bpm. Only 3 of 10 participants had smaller errors. The last pulse available to the model summarized a bin ending 45 minutes before the target bin ended.

| External test, 10 students, 30 recordings | Issue times | Both signals | Neither | Paired change in bpm | Fixed-fit 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| **+15 min, primary** | **358** | **16.59** | **16.37** | **+0.22** | **−0.41 to +0.85** |
| +30 min | 328 | 18.47 | 18.19 | +0.28 | −0.35 to +0.90 |
| +60 min | 268 | 22.38 | 22.76 | −0.39 | −1.36 to +0.52 |

We averaged absolute errors within each recording, then equally across recordings per student, then equally across students. The 95% percentile intervals resample people 10,000 times with models fixed. Dropping any single student gave a primary change of +0.002 to +0.448 bpm. Windows overlap and share sensors. The interval omits training variability and device uncertainty. These are errors of *device pulse* forecasts. There is no ECG, clinical or stress endpoint here.

At +15, simply holding the last pulse gave 17.22 bpm MAE. The joint model with both signals improved on that by 0.63 [0.12, 1.13] bpm. A control fit trained with skin inputs always hidden had error 16.81. The change from this control to both signals was −0.22 [−0.85, +0.39] bpm. Thus beating a stale measurement alone does not establish the value of an additional channel.

## Which information changed the result?

The following are **exploratory comparisons** from the same test. No multiplicity adjustment. For the first five rows the same pulse gap applies. The model, people, recordings and +15 targets stay fixed. Each change is relative to hiding both skin channels under the same pulse policy.

| Skin history disclosed | Pulse MAE | Change, bpm | Fixed-fit 95% interval | Lower error |
| --- | ---: | ---: | ---: | ---: |
| Temperature only | 15.37 | −1.00 | −1.36 to −0.66 | 10/10 |
| Conductance only | 17.32 | +0.95 | +0.54 to +1.41 | 1/10 |
| First half only, both | 17.17 | +0.81 | +0.19 to +1.41 | 2/10 |
| Last half only, both | 15.94 | −0.43 | −0.80 to −0.02 | 8/10 |
| No skin | 16.37 | Reference | — | — |
| Both when recent pulse available | 14.23 | +1.05 | +0.52 to +1.55 | 1/10 |
| No skin when recent pulse available | 13.18 | Reference | — | — |

The temperature-only result needs an independent explanation and replication. In participant-held-out Duke forecasts, the corresponding change was **+0.12** [−0.10, +0.47] bpm, despite a lower error in 11 of 15 people. Both channels together gave 8.42 versus 8.32 bpm at 8,789 Duke origins, a change of +0.11 [−0.10, +0.39]. The +15 target means for pulse, temperature and conductance were 101.48 bpm, 28.11 °C and 0.27 µS in the external recordings, compared with 77.08 bpm, 33.16 °C and 1.19 µS at Duke. These are substantial context differences. They do not identify wear, skin contact or autonomic physiology.

The future skin signals themselves can be persistent. External +15 temperature MAE was 1.54 °C using both channels versus 1.22 °C holding the last temperature. Conductance MAE was 0.222 µS versus 0.148 µS. Sensor readouts can be influenced by motion, environment, contact and firmware. Wrist temperature is local. Conductance does not quantify sweat loss. No stress or exam performance was inferred.

## Giving advance information on food

Only Duke had glucose and food logs. Here each evaluated person's entire record was held out of training, both forecasts had past glucose, full pulse and both skin channels. One also received the recorded meal log, including the next hour as if announced. This changes *access to information* about both earlier and planned meals. It cannot estimate the effect of eating, and unlogged intake can be present.

| Meal starts within 15 min, 14 people | Issue times | With log | Without log | Change in glucose MAE, mg/dL | Fixed-fit 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| +15 min | 467 | 7.43 | 6.75 | +0.68 | +0.30 to +1.10 |
| +30 min | 466 | 13.35 | 13.29 | +0.06 | −0.88 to +1.06 |
| +60 min | 456 | 19.47 | 23.14 | −3.67 | −5.33 to −1.82 |

At +60, 13 of 14 participants improved, and the average absolute shift in forecasts was 10.72 mg/dL. Repeating the latest glucose gave 24.45 mg/dL MAE. Over **all** eligible +60 origins (15 people, 8,150 forecasts) the change from adding the log was −0.57 [−0.88, −0.26] mg/dL. Adding skin while keeping the log changed the all-origin error by +0.08 [−0.11, +0.27]. Eligibility varies by horizon. A follow-up needs to hold origins and targets fixed and isolate the information from future entries alone.

## What is frozen

- Project [analysis plan](WRIST_PROTOCOL.md) at [f4535be](https://github.com/yj-yu/human-worldmodel/commit/f4535be1160d05c745ac31c89ac0507e031358a3), training code at [4bdd2c8](https://github.com/yj-yu/human-worldmodel/commit/4bdd2c863fc50e2f1e5e66ae30c2607a8fb9e700), scoring at [3e11cf4](https://github.com/yj-yu/human-worldmodel/commit/3e11cf4). This was a public project plan without independent registration. The studies are public. We knew the signal formats and inspected coverage before evaluation. Duke had been used for separate experiments.
- Full Duke [weights](wrist_fit.json) and [digests for all 12 two-seed fits](wrist_fits.json) frozen at [89551db](https://github.com/yj-yu/human-worldmodel/commit/89551db37ee1381b1786cb14463e3d0e8139f74e) before running the external score. [Full group results](wrist_results.json) at [d436945](https://github.com/yj-yu/human-worldmodel/commit/d436945029ac4b4c2087e705cda1a0d8697dee3b) include all horizons, contrasts, clipping counts, and errors on the other channels.
- 8,628 training examples from 15 people. Five development splits hold out entire people, with two fixed seeds per model. Each GRU receives 18 features, evolves 24 state coordinates at five-minute steps and produces 12 future vectors of four quantities. The linear outputs add to the latest disclosed standardized levels. Future sensor arrays are absent from prediction. A meal can affect the same five-minute bin as its start. Quantities are summed per start bin, capped at 150 g carbohydrate, 60 g fat and 75 g protein. No movement, water, void, glucose-in-urine or environmental input is fitted here.
- One temperature and one conductance file required sorting by time bin. Repeated time stamps were retained. The external clock uses separate offsets for each signal. In the 30 recordings, 1,320 out-of-range temperature samples were excluded. There were 1,486 accepted bins per wrist channel and 23 short bins per channel. No exclusions were added after examining the errors.
- [Independent JS replay](wrist_browser_check.py) passes **358 past histories** through the actual CSV reader, 8 disclosure rules and all 12 forecast steps in Node. It matches NumPy on **137,472 values** within 2.85 × 10⁻¹⁴ absolute difference, and all clipping flags. It recomputes group errors at 15, 30 and 60 minutes and subject-resampled primary intervals. The separate no-skin refit is used in Python only.

## Data and credits

1. Cho, Kim, Bent & Dunn. [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet. Only named food columns, Dexcom EGV, HR, TEMP and EDA. One of 16 participants lacks standard diary headers. We used the remaining 15 for this analysis.
2. Amin, Wickramasuriya & Faghih. [A Wearable Exam Stress Dataset for Predicting Cognitive Performance in Real-World Settings v1.0.0](https://doi.org/10.13026/kvkb-aj90), PhysioNet. HR, TEMP and EDA only, no grades or participant characteristics. Recordings can extend beyond the exam.
3. Both databases use [Open Data Commons Attribution License v1.0](https://opendatacommons.org/licenses/by/1-0/). The project converted records to aligned bins, trained models, derived group statistics and implemented an offline browser forecast. The source researchers do not endorse the model. Do not upload the source or local predictions to this repository.

## Reproduce

Use an isolated Python 3.12 environment and Node.js. Keep source files, folds, participant-level histories and predictions in a private directory outside the checkout. Review the source terms first. Duke streams are large. Completed files are reused after checking their SHA-256.

```bash
python -m pip install numpy==2.5.5 pandas==3.1.2 pytest
python -m pip install --index-url https://download.pytorch.org/whl/cpu torch==2.12.1+cpu
umask 077
work="$(mktemp -d)"
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python -c 'import sys
from tools.evidence.rollout_data import external
external(sys.argv[1], download=True)' "$work/duke"
python tools/evidence/wrist_download.py "$work/raw"
python tools/evidence/wrist_download.py "$work/raw" --exam
python tools/evidence/wrist_data.py "$work/raw" "$work/windows" --duke "$work/duke"
python tools/evidence/wrist_data.py "$work/raw" "$work/windows"
python tools/evidence/wrist_fit.py "$work/windows" --jobs 3 --check
python tools/evidence/wrist_score.py "$work/windows" --check
python tools/evidence/wrist_assets.py --check
python tools/evidence/wrist_browser_check.py "$work/windows"
python -m pytest tests/test_wrist*.py
```

The reference run used Python 3.12.14 on CPU. Exact fitting digests can depend on CPU kernels and versions. The fit command writes scratch fold files even in check mode. The browser verification needs just the pinned assets and derived exam file, without retraining. Never report interactive A and B as experimental treatment arms.
