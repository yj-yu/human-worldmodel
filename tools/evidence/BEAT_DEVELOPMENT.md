# Next beat interval | development choices

[Initial plan](https://github.com/yj-yu/human-worldmodel/blob/5768095c/tools/evidence/BEAT_TIMING_PLAN.md) · [Clock clarification](https://github.com/yj-yu/human-worldmodel/blob/d0dc6741/tools/evidence/BEAT_TIMING_PLAN.md) · [Aggregate selection grid](beat_development.json)

This step freezes a procedure for a later transfer test. The data used here selected the penalties and lag counts. Their errors cannot establish performance in a new cohort.

## What is frozen

Use the last eight intervals for history alone, and four intervals plus four respiratory contrasts for augmented history. The ridge penalty is 0.1 times the squared slope norm in both fits, with mean squared residual as the loss. Compare augmented history to the eight-interval model. Preserve the four-interval matched and 10-second delayed controls. Re-estimate the slopes and intercept from the first two minutes of each new basal recording as specified in the plan. No tuning at transfer.

The development set is [Fantasia 1.0.0](https://doi.org/10.13026/C2RG61) by Iyengar, Peng, Morin, Goldberger and Lipsitz, available via [PhysioNet](https://physionet.org/content/fantasia/1.0.0/) under [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Its description gives 250 Hz. The first import stopped at the exceptional 333 Hz header. Before producing any scores we documented that exception and used the recording's own time axis. All 40 people were retained.

| Method | Mean of participant MAEs in ms |
| --- | ---: |
| Repeat the last interval | 33.818 |
| Selected history | 30.097 |
| Selected history plus respiration | 27.797 |
| Same settings with respiration dropped | 30.287 |
| Same settings with respiration delayed by 10 s | 31.112 |

The calibration block contained 4,215 triggers, 4,175 available labels and 4,154 complete rows. All 5,838 later triggers had an observed next beat, 5,771 were complete and 5,743 met the additional retrospective scoring rule. The paired mean difference was −2.299 ms with 33 improvements and 7 losses. Resampling people with settings held fixed does not account for tuning. We reserve the pass criteria for the independent basal recordings.

In a **separate** descriptive calculation, 37 calibration segments supported estimating the size of a first harmonic. Three did not meet its stricter continuous-signal requirements. The middle half of estimated amplitude fractions was 1.08% to 3.88%, with median 2.03%. This ratio is relative to mean instantaneous rate. Its value is sensitive to filtering, beat sampling and waveform quality. It is neither a normal range nor a personalized prediction. No two-sided filter or phase estimate enters the forecasting model.

## Reproduce

Use a separate environment with Python 3.12. Pandas 3.1.2 failed while importing WFDB 4.3.0, so the tested setup pins pandas 2.3.3. The public recordings stay outside the working tree. Only derived summaries are distributed here.

```sh
python -m venv /tmp/hwm-beat
/tmp/hwm-beat/bin/python -m pip install wfdb==4.3.0 pandas==2.3.3 numpy==2.5.5 scipy==1.18.1
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
/tmp/hwm-beat/bin/python tools/evidence/beat_study.py develop /tmp/hwm-signals --fetch --check
```

`--fetch` requests only the named files and a pinned checksum manifest. Omit it on subsequent runs. The output is rounded to eight decimal places for comparison. `--check` recomputes the complete aggregate without writing it. The transfer command verifies the saved development file before looking at the new records. The primary comparison uses participant-level differences. Individual fits, errors and signals are never written into either report.
