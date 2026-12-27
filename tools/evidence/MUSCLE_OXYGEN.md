# Blood lactate and four muscle oxygen signals during cycling

[Analysis plan before scoring](https://github.com/yj-yu/human-worldmodel/blob/2499427/tools/evidence/MUSCLE_OXYGEN_PROTOCOL.md) · [Training and aggregation](muscle_oxygen.py) · [Independent calculation](muscle_oxygen_verify.py) · [Results](muscle_oxygen.json)

## What changes together?

At 2.5 W/kg, relative to the 1 W/kg warm-up, median within-person SmO₂ changes were −16.12 percentage points over the vastus lateralis, +3.30 over the long head of biceps femoris, +6.38 over the medial gastrocnemius and −3.58 over tibialis anterior. In 16 of 26 cyclists the vastus signal fell **and** the gastrocnemius signal rose. The median of the paired calf minus thigh changes was +21.2 points (middle half +10.775 to +30.075). We looked at this contrast after seeing the profiles. It is descriptive. It illustrates why one whole-body oxygen signal cannot stand in for measurements at several sites.

Each site is on the preferred leg. The right side is an illustration. These optical measurements depend on delivery, utilization, sampling depth, overlying tissue, probe placement and equipment. They cannot identify arterial oxygen saturation, a muscle's force or the source of lactate. Blood lactate is a separate measurement. Muscle signals were logged every two seconds. At 90 rpm that interval spans three crank turns. The data do not resolve an activation cycle.

## Can the readings anticipate the next blood sample?

The dataset provides 69,321 instantaneous optical observations and 185 exercise blood samples after excluding the pre-exercise row for each of 26 people. There are 117 eligible transitions for each time window. We held each person out in turn across all loads, refitting stage means, scaling and model coefficients in each fold. The prediction target is the **next recorded** blood lactate sample. Participants without a next sample at a given intensity are outside that comparison. A model cannot use the held-out person's final workload. No individualized forecast ships with the app.

| Available at the end of a stage | Participant-mean MAE (mmol/L) |
| --- | ---: |
| Mean at the next power in training | 1.719 |
| Median at the next power in training | 1.669 |
| Power and vastus lateralis | 1.716 |
| Power and the average of four sites | 1.805 |
| Power and four separate sites | 1.641 |
| Most recent blood sample | 1.604 |
| Most recent sample plus average change at this load | 1.025 |
| Power, most recent blood result and its change | 0.727 |
| Same blood inputs plus four sites | 0.772 |

The primary change in absolute error was −0.079 mmol/L (95% participant bootstrap interval **−0.340 to +0.371**, 10,000 refits, none omitted). Thirteen participants improved and thirteen worsened. Gains at 3 and 3.5 W/kg coincided with larger errors at 2 and 2.5 W/kg. Earlier optical windows yielded −0.135 mmol/L relative to the power mean. When recent blood measurements were available, adding the four optical sites increased error by 0.045 mmol/L and helped nine people. These results give limited support for individual prediction in new athletes. They cannot establish an effect of a specific intervention, generalize to sedentary people or separate elapsed time from increasing workload.

## Reuse

The [public workbook](https://doi.org/10.17632/dhyns2xhpy.1) is by Carlos Sendra-Perez, Jose Ignacio Priego-Quesada and Alberto Encarnación-Martínez (2023), Mendeley Data v1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [original threshold study](https://doi.org/10.1088/1361-6579/ad1457), [companion methods](https://doi.org/10.1007/s00421-024-05593-1) and [bilateral study](https://doi.org/10.1002/ejsc.12230). A check of the [bilateral deposit](https://doi.org/10.17632/xp5s77y7zj.2) found at least 100 shared time-of-day and raw value pairs per muscle over three sites in 25 records of the first release. We treated the releases as overlapping. We used only the first workbook for this analysis.

Recomputed within-person means of raw SmO₂ in [108, 168) seconds after each stage transition, with at least 24 samples. Probe clocks are aligned separately to the first sample labeled stage two. Eight vastus recordings have late rows again labeled stage one. Restricting both label and timestamp keeps those rows out of the warm-up. In each 30-second detail window, require at least 12 samples and subtract the same late warm-up reference. Keep device zeros. Do not use future samples for smoothing.

The per-stage group requires a blood sample at that stage. The fixed group requires all seven blood samples and all 28 late muscle windows (15 people). Shorter windows can have fewer valid signals. Every exported cell has at least ten people and contains Q1, median, Q3 and contributor count. All differences are paired before aggregation. A median of paired differences can differ from a difference of medians. No participant rows enter the app.

## Repeat from the repository root

Install NumPy and openpyxl. Download `DATA_PMEA.xlsx` from the public workbook link to a directory outside the repository. Pass its actual filename. Both scripts verify SHA-256.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/muscle_oxygen.py /path/to/DATA_PMEA.xlsx
OPENBLAS_NUM_THREADS=1 python tools/evidence/muscle_oxygen_verify.py /path/to/DATA_PMEA.xlsx
python -m pytest -q tests/test_muscle_oxygen.py
```

The first command reproduces and checks both tracked aggregate files. Add `--write` to regenerate them. The second reads raw worksheet XML independently, uses explicit power indicators and solves a penalty-augmented least squares system for the power mean and four ridge models. It checks five intensities and both analysis windows. Synthetic tests compare the resampling code with literal duplicate rows and check that all copies of each held-out participant are excluded.
