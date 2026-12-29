# Does adding respiration help predict the next heartbeat?

**The transfer criterion failed.** The selected respiratory model reduced interval error on the development recordings. Its advantage did not repeat in the independent resting cohort. Keep the default beat clock unchanged. These results concern a specific forecast with personal calibration and annotated beat times.

[Plan and both import clarifications](https://github.com/yj-yu/human-worldmodel/blob/e5c4be51/tools/evidence/BEAT_TIMING_PLAN.md) · [Frozen model choices](https://github.com/yj-yu/human-worldmodel/blob/f953c1a0/tools/evidence/BEAT_DEVELOPMENT.md) · [Independent results](beat_transfer.json)

## Results

Each person's mean absolute error (MAE) receives equal weight. All errors and differences are in milliseconds. A negative difference favors adding respiration. Each interval estimate uses actual preceding beats. Repeated predictions do not form an autonomous simulation.

| Recording | People | Rows | Repeat last | 8 intervals | 4 intervals | 4 + RESP | 4 + delayed RESP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Fantasia, tuning | 40 | 5,771 | 33.818 | 30.097 | 30.287 | 27.797 | 31.112 |
| CEBS I, basal | 20 | 3,305 | 30.885 | 23.909 | 24.239 | 24.639 | 24.674 |
| CEBS I, later | 20 | 3,230 | 35.165 | 29.973 | 29.561 | 31.098 | 30.453 |
| CEBS II, basal | 20 | 3,305 | 30.886 | 23.905 | 24.234 | 24.625 | 24.676 |
| CEBS II, later | 20 | 3,230 | 35.057 | 29.778 | 29.396 | 30.941 | 30.283 |

| Paired 4 + RESP minus 8 intervals | Mean | 95% paired bootstrap | Median | Improved / tied / worse |
| --- | ---: | --- | ---: | ---: |
| Fantasia, tuning | −2.299 | [−3.442, −1.239] | −1.437 | 33 / 0 / 7 |
| CEBS I, basal | +0.729 | [−0.164, +1.594] | +0.572 | 4 / 0 / 16 |
| CEBS I, later | +1.125 | [−0.261, +2.924] | +0.744 | 8 / 0 / 12 |
| CEBS II, basal | +0.720 | [−0.175, +1.586] | +0.610 | 5 / 0 / 15 |
| CEBS II, later | +1.162 | [−0.236, +2.948] | +0.986 | 8 / 0 / 12 |

The **primary** comparison was CEBS lead I at baseline. All 20 participants met coverage requirements. The augmented model beat persistence and the delayed control on average. Three criteria failed. The mean reduction fell short of 1 ms, the upper endpoint exceeded zero and fewer than 12 people improved. The interval includes zero. The data do not establish harm or the absence of physiological coupling. The development interval treats the selected models as fixed and cannot account for tuning. The age strata in [the development report](beat_development.json) are descriptive.

Both leads had 2,348 calibration triggers, 2,328 available labels and 2,328 complete examples. All test triggers were complete. The additional 300–2,000 ms scoring restriction retained every CEBS row. In the later block we used each participant's basal fit unchanged. The two leads and the later recordings repeat measurements on the same 20 people. The CEBS loader initially stopped before fitting because combined lead annotations included ties. The [single-lead rule](https://github.com/yj-yu/human-worldmodel/commit/e5c4be51860b41b9bcca345d5a43e00d6c25e98a) was recorded before the first transfer score. No lead selection by performance, participant exclusion or penalty changes followed.

## Reproduce

Use the Python environment and [development command](BEAT_DEVELOPMENT.md#reproduce), then run the following commands. Remove `--fetch` for a fully local repeat. The script checks the development file and verifies every input against the pinned release manifests. Neither the intervening music-session measurements nor audio are used.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
/tmp/hwm-beat/bin/python tools/evidence/beat_study.py transfer /tmp/hwm-signals --fetch --check
```

With the original downloads in place, the following command compares the JavaScript calculations against Python. The [comparison code](https://github.com/yj-yu/human-worldmodel/blob/47794e29/tools/evidence/beat_browser.py) verified the sample and target, 94,205 predictions (18,841 test rows across five methods) and block MAEs, including both repeated leads. Maximum absolute discrepancy was below 6 × 10⁻¹³ ms. This is a numerical check using the same recordings.

```sh
/tmp/hwm-beat/bin/python tools/evidence/beat_browser.py /tmp/hwm-signals
python tools/evidence/beat_report.py
python -m tools.evidence.beat_paper --check
```

[Read the study in Korean or English](https://yj-yu.github.io/human-worldmodel/research/beat.html) · [Inspect a simulated fit or a local file](https://yj-yu.github.io/human-worldmodel/#world/beats/train)

The public data come from Iyengar et al., [Fantasia 1.0.0](https://physionet.org/content/fantasia/1.0.0/) and García-González and Argelagós-Palau, [CEBS 1.0.0](https://physionet.org/content/cebsdb/1.0.0/) on [PhysioNet](https://physionet.org/), under [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). See the release pages for original publications. Raw traces, fitted coefficients and individual errors remain outside this repository. Neither online beat detection nor a feedback controller has been tested.
