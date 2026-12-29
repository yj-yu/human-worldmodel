# Movement cues, regional BOLD and held-out visits

[Replay a recording](https://yj-yu.github.io/human-worldmodel/#world/brain/motor/time) · [Edit cues](https://yj-yu.github.io/human-worldmodel/#world/brain/motor/time/edit) · [Inspect the fixed evaluation](https://yj-yu.github.io/human-worldmodel/#world/brain/motor/time/study) · [Analysis plan](MOTOR_TIME_PLAN.md) · [Results](motor_time_results.json)

The [new cue-order study](MOTOR_SEQUENCE.md) tests the unchanged filters on 31 MSC schedules and refits on other participants and schedules. It introduces separate left and right inputs and a tongue instruction.

## In the viewer

- Drag the 3D brain or use the arrow keys, then choose a hand or foot. Select a point to see its template coordinates, adjusted signal and contributing count. The four region buttons go to independent [IBC](MOTOR.md) peaks. On wider screens the markers beside the body locate the next matching task instruction. No movement sensor was used.
- The clock begins at scan onset. Each tick is 2.5 seconds. The command ribbon shows *instructions* to move fingers, foot or lips. The measured BOLD signal is an indirect haemodynamic response, affected by delivery of oxygenated blood, processing and movement. A command can finish before a response peaks. The other study's tongue contrast has no role in these predictions.
- The chart shows the **median within-person hand minus foot difference** and the middle 50% of people, in percentage points (pp). This band describes people at that time. It gives no individual prediction interval. The gold line comes from a separate fit to the ten first visits. The first visit comparison uses in-sample observations. The validation tab always shows the original held-out comparison.
- Try `운동 신호 실험 손가락 15초, 휴식 10초, 발 15초, 입술 5초` in the whole-body prompt. In English use `edit motor cues fingers 15s, rest 10s, foot 15s, lips 5s`. Only one task at a time is defined. Intervals must be positive multiples of 2.5 s within 460 s. A parsing error leaves the previous sequence intact. Short edits zoom the chart to include the delayed tail. The slider keeps its full range.
- The dashed comparison is the **same fitted model** with every cue replaced by rest. Its level is the fitted intercept, which can be nonzero after scan centring. Each reported edit effect subtracts that value from the new prediction. Changed schedules have no empirical observations. These are model contrasts, with no causal interpretation. Press **Replay** to recover the original cursor and recorded series.
- Refit the lagged filter on the device. Select λ, then **Refit**. The model JSON includes the cue order, timeline, all weights, fixed kernel and first-visit cross-products. The CSV keeps regional percentages distinct from differences in pp. Blank observations are missing or inapplicable. The simulation neither changes the daily physiology clock nor uses personal records. No weights, text or signals are sent to a server by these controls.

## How much of an edited command sequence was seen?

The control below the predictions looks up the **ordered cue window**, including the current step. Use one step for current cues, 14 for the fixed response and 10 for the learned filter. Zero padding before time zero matches the prediction code. Count the retained first-visit rows sharing that window, repeated contributions from a person included. The training data have just 4, 44 and 40 distinct windows respectively. This measure describes the cue sequence before filtering. Neither a match nor a high count validates an edited response.

For the learned filter the all-rest comparison has 18 such rows, all in the initial fixation. In the 45 s example the input at 20 s has 47 matches. The windows at [25, 37.5) s and [40, 67.5) s were unseen, even though the last movement ended at 45 s. The orange spans and jump control identify these times. This support check is descriptive and was added after the planned [validation](MOTOR_TIME_PLAN.md).

Open the history panel to see each cue's signed contribution to the hand minus foot prediction. The line equals the all-rest prediction plus the sum of these terms. The CSV contains those terms at eight decimals in order of increasing lag. The weight file also includes the task codes and aggregate counts of retained frames used for the lookup. Shared cue histories can hide differences in context, person, clock time, movement execution and physiology.

## Provenance and scope

The motor task is part of the [test–retest dataset by Gorgolewski and colleagues](https://doi.org/10.1186/2047-217X-2-6). Ten participants completed two visits. We use the OpenNeuro Preprocessing Team's publicly hosted [fMRIPrep derivatives](https://openneuro-derivatives.s3.amazonaws.com/fmriprep/ds000114-fmriprep/dataset_description.json). The time-series source is [ds000114 1.0.1](https://doi.org/10.18112/openneuro.ds000114.v1.0.1). The run-level FitLins release for the [separate spatial comparison](MOTOR.md) cites [1.0.2](https://doi.org/10.18112/openneuro.ds000114.v1.0.2). The [change log](https://github.com/OpenNeuroDatasets/ds000114/blob/1.0.2/CHANGES) reports a funding metadata change. Both tags have the same event file, SHA-256 `32d8e344b7156fcb275d20a50f7662b42cfce8451a85a6d7c92b5b8e946ebd0c`.

The upstream pipeline used [fMRIPrep 21.0.2](https://doi.org/10.1038/s41592-018-0235-4), including Nipype 1.6.1. See the [methods supplement](FMRIPREP.md), copied from the [supplied CC0 text](https://openneuro-derivatives.s3.amazonaws.com/fmriprep/ds000114-fmriprep/logs/CITATION.md). It describes preprocessing of the full dataset. The present analysis selects only the finger, foot and lips task. The CC0 notice in the supplement covers its text. The derivative metadata leaves its own licence field empty. No source scans or individual curves are redistributed here.

We wrote the [temporal analysis plan](https://github.com/yj-yu/human-worldmodel/blob/c317212177b418e2f3c83c769ae7e032152372b1/tools/atlas/MOTOR_TIME_PLAN.md) after seeing the spatial results and before calculating temporal outcomes. This is an exploratory secondary analysis. Both static and time-series tests use the same ten people.

## Observation model

1. Read each scan and its mask in MNI152NLin2009cAsym, resolution 2, with 97 × 115 × 97 voxels, 184 nominal volume starts and run-specific intensity scaling. Use the published events on this time axis. The first task starts at 10 s, then a new one every 30 s. Each active block lasts 15 s. Finger, foot and lips repeat in that order five times.
2. Use four external masks of 310, 308, 414 and 214 locations from IBC, in left hand, right hand, left foot and right foot order. The original lattice spacing is 1.5 mm. Sample each retained position linearly in the functional grid and exclude it if any positive-weight neighbour is outside the run mask. The two templates share an approximate coordinate convention. No individual functional registration to the IBC masks was fitted.
3. Exclude frames flagged as non-steady state or with finite framewise displacement above 0.5 mm. The design retains their original clock positions and cue history. Retained totals are 1,771/1,840 for the first visit and 1,799/1,840 for the second. The 20 scans are repeated observations from ten people.
4. Average the raw signal across valid positions in each region. For each region and retained frame use `100 × (signal / retained scan mean − 1)`. Remove an intercept, the supplied cosine terms and the six rigid motion terms by within-scan least squares. The sensitivity analysis drops the six terms and keeps the same exclusion mask. This retrospective adjustment uses the full retained run, including future measurements. Real-time inference has yet to be tested.
5. The target is `(left hand + right hand)/2 − (left foot + right foot)/2` in pp. Compute within each person first. The displayed quartiles use at least five contributors. A gap means insufficient measurements. Subtracting group medians, or averaging the colours in the spatial display, can yield different values.

For display only, process individual **sites** with their own denominators, take across-person medians and round to 0.02% steps. Levels saturate at ±2.54%, affecting 342 of 226,583 displayed site-times on visit 1 and 254 of 226,734 on visit 2. The colour scale reaches its endpoints at ±1%. Overlapping points on a viewing ray show the largest absolute value. The simulated map paints one value per region. Its apparent spatial detail comes from the fixed mask. The anatomy backdrop is a [population reference](BRAIN.md), with no point snapped to a tissue boundary.

## What generalised

For each person, fit on first visits from the other nine, then estimate both visits of the omitted person using only task indicators. Each training frame has equal weight. The analyses in the table use the second visit. Each person contributes one RMSE. Smaller is better.

| Input | Median RMSE, pp | Median paired gain of learned filter, pp | People with smaller error using learned filter |
| --- | ---: | ---: | ---: |
| Zero | 0.664730 | +0.029649 | 8/10 |
| Current cue | 0.648326 | +0.003561 | 7/10 |
| Fixed response | 0.629307 | −0.003802 | 5/10 |
| Learned history | 0.628627 | — | — |

Current cue and fixed response use an unpenalised intercept and ordinary least squares. The fixed kernel samples `Gamma(6, 1) − Gamma(16, 1) / 6` at 14 frame starts, normalised to unit sum. The learned finite impulse response has three columns for each lag from 0 to 9 (0 to 22.5 s) and a separate intercept. Ridge λ = 10 applies only to the 30 slopes. Each run starts with zero history. For local refitting, solve `(XᵀX + λ diag(0, 1, …, 1)) B = XᵀY` by Cholesky using the pooled first visits.

The paired gain is comparator error minus learned error **for the same person**, followed by the median. The two columns can favour different methods because the median of paired differences need not equal the difference of medians. Against the fixed response, five people gained and five lost. Dropping rigid motion terms gave four improvements and a paired median of −0.008524 pp. The learned filter did not demonstrate a consistent advantage. The shared order also confounds command identity with sequence phase. A suitable next test uses independent people with jittered, counterbalanced orders and measured movement onset, separately scoring altered durations and switches.

## Reproduction

Use the repository environment with NumPy. Choose directories outside the checkout. The time-series download is about 5 GB. `--check` fails on a changed digest, scan layout or output. A later offline run can omit `--download`.

```sh
python tools/atlas/motor_time.py /tmp/motor-clock --download --check
python -m pytest -q tests/test_motor_time.py tests/test_motor_maps.py
node tests/world_motor_time.cjs
```

The [manifest](motor_time.tsv) covers masks and preprocessed time series. Motion files reuse the [spatial manifest](motor_transfer.tsv). The standard reader streams one volume at a time. It uses the pinned IBC archive. To check independently from the original IBC maps in a separate environment with NiBabel 5.3.2, SciPy 1.15.3 and NumPy 2.3.5, allow about 4 GB of memory.

```sh
python tools/atlas/ibc_motor.py /tmp/ibc-motor --download --check
python tools/atlas/motor_time_replication.py /tmp/ibc-motor /tmp/motor-clock
```

This second reader derives masks from original affine matrices, deposits interpolation weights onto the functional grid and computes a scalar outcome before a QR projection. It uses one-dimensional convolutions and augmented least squares for ridge. It checks RMSE quartiles, paired quartiles and win and tie counts in both visits and both adjustment sets. The tolerance is 0.00000051 pp for numbers released to six decimal places.
