# Training across meals, motion and missing observations

[Subsequent sensor updates](FEEDBACK.md) · [Training code](../../src/human_worldmodel/learning/dynamics_training.py) · [Reproduction](dynamics_cli_check.py) · [All aggregate results](dynamics_training.json) · [Movement timing](MOTION_ORDER.md) · [Original transition](ARRIVAL.md)

**What generalizes?** A model trained on 44 Brno participants reduced one-hour glucose error relative to holding the last measurement in the 12 held-out participants at that site. In 15 Duke participants, the last measurement had smaller one-hour glucose error. One-hour pulse MAE favored the recurrent model at both sites. These checks exercise the local training path on previously examined data. There was no new registration, prospective recruitment or clinical evaluation.

## Reproduction on measured streams

The benchmark sends both releases through the same CSV parser as the local trainer, entirely in memory. It checks every clock, model input, paired measurement and eligible index against the [original reader](stream_data.py). The Brno input spans 173,604 five-minute bins. Training uses 48 recordings from 44 participants and 17,471 starts. Evaluation uses 4,535 starts from the other 12 people at the same site. No participant contributes to both partitions. Transfer uses a further 3,795 starts in Duke, without fitting any parameter there. We never report the bundled weights on the held-out Brno people because **all 56 were used to fit the bundled model**.

The two newly trained networks share the original [recipe](ARRIVAL_PROTOCOL.md). The data split differs from the seven-fold study. Both begin with independently initialized parameters. Epoch count, seeds and every hyperparameter are fixed. A reproducibility test compares the entire aggregate report and the exact portable file fingerprint. The wider [reproduction of all 16 original fits](MOTION_ORDER.md#reproduce) is separate.

### Mean absolute error at +30 / +60 / +120 minutes

| Site | Predictor | Glucose, mg/dL | Pulse, bpm |
|---|---|---:|---:|
| Brno | Last pair | 13.13 / 15.18 / 17.02 | 8.48 / 10.55 / 13.09 |
| Brno | Trained · plan | 10.90 / 11.90 / 12.74 | 7.30 / 8.45 / 9.54 |
| Brno | Trained · future hidden | 11.14 / 12.46 / 13.39 | 7.65 / 9.02 / 10.42 |
| Duke | Last pair | 10.22 / 14.08 / 17.43 | 9.05 / 10.00 / 11.14 |
| Duke | Trained · plan | 11.74 / 14.50 / 15.86 | 7.82 / 8.60 / 9.55 |
| Duke | Trained · future hidden | 11.82 / 14.96 / 16.57 | 7.80 / 8.58 / 9.63 |
| Duke | Bundled · plan | 11.43 / 14.36 / 15.75 | 7.80 / 8.55 / 9.48 |

At every half-hour we require two hours of history with at least 18 bins of each signal, the most recent pair and both outcomes at the three endpoints. Each evaluation starts with blank memory and replays those two hours. We advance without observations for the next 24 bins. **Plan** uses retrospectively known diary entries, including food and any activity logs. **Future hidden** withholds both, retaining the remainder of meals already started. These are different information conditions. Neither model gets a future sensor value. During training the history can span earlier bins in the recording. Errors are averaged within person before taking the mean across people. Many windows overlap.

### Separating the shape and the level

For complete curves, subtract each curve’s own mean within the 12 forecast bins. We do this only for scoring. The table uses the 44-person fit with available plans. The future mean is never an input. Coverage refers to the +60 endpoint on all eligible starts. Full widths refer to the nominal 90% interval in each sensor's units.

| Site and signal | Complete first hours | Centered RMSE | Coverage at +60 | Mean width |
|---|---:|---:|---:|---:|
| Brno CGM | 4,271 | 9.43 | 88.2% | 48.77 |
| Brno pulse | 4,440 | 7.48 | 94.3% | 41.10 |
| Duke CGM | 3,785 | 8.12 | 82.3% | 50.88 |
| Duke pulse | 3,777 | 8.72 | 93.4% | 45.72 |

The [full report](dynamics_training.json) also evaluates movement-only withholding, a schedule shifted by ten minutes and centered first-hour errors when a future activity is logged. Duke has no movement log in this reader. Its planned, motion-withheld and motion-delayed forecasts are identical. A missing diary stays missing. The report omits curve scores when no curves qualify.

The data filter relies on future measurement availability. Different sensors, populations, clocks and diaries complicate transfer. We do not assume errors are independent or that outcomes would be similar under altered plans. Nominal coverage, particularly for Duke glucose, precludes treating these bands as calibrated personal intervals. The model has no direct supervision for blood glucose, insulin, urine, tissue concentrations, exercise safety or any intervention effect.

## Reproduce the aggregate report

Follow the [data retrieval instructions](ROLLOUT.md#reproduce-the-calculations) for Brno and Duke outside the checkout. Use Python 3.12, CPU PyTorch 2.12.1, NumPy 2.5.5 and pandas 3.1.2. The byte comparison is specific to that numerical environment. No network call occurs during training.

```bash
python -m pip install -e .
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/dynamics_cli_check.py "$work/brno" "$work/duke" --check
python -m pytest -q tests/test_dynamics_training.py tests/test_arrival_transition.py
```

Derived from Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and Cho et al., [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). We converted readings into five-minute bins, filtered records and trained and tested models. The original sources do not endorse this analysis.
