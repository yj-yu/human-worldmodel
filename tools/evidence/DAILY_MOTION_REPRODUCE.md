# Reproducing the daily activity models

Read the two prospective plans first. [EVERYDAY_PLAN](EVERYDAY_PLAN.md) covers changes in a 15-second window. [DAILY_POSTURE_PLAN](DAILY_POSTURE_PLAN.md) covers the latest three seconds and the three seconds ending 15 seconds from now. The plans share the same people and archives. The two endpoints do not independently replicate one another.

## Sources and transformations

Use the original UCI Machine Learning Repository files, both under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

- **[HARTH](https://doi.org/10.24432/C5NC90)** by A. Logacjov, A. Kongsvold, K. Bach, H. Bårdstu and P. Mork. [Training ZIP](https://archive.ics.uci.edu/static/public/779/harth.zip).
- **[HAR70+](https://doi.org/10.24432/C5CW3D)** by A. Logacjov and A. Ustad. [Evaluation ZIP](https://archive.ics.uci.edu/static/public/780/har70.zip).

Keep both ZIPs outside the repository. `daily_source.py` checks archive hashes and streams the named columns. File order is lexical, sample order is preserved, and absolute time is removed. The derived models replace the raw axes and labels with population parameters. Keep fold-specific parameters, calibrated individual offsets and participant-level estimates private. The older waist comparator uses the [exercise population fit](EFFORT_ONSET.md).

## Training

Run at the repository root with Python 3.12, NumPy, pandas and the project in the import path. The independent checks additionally use PyTorch on CPU. Record the versions and both hashes before opening the external archive. Floating point libraries can produce slightly different fits. Only reuse the published hashes for the exact files they identify.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
export PYTHONPATH="$PWD:$PWD/src"
train=/private/path/harth.zip
python -m tools.evidence.everyday_score "$train" --write
python -m tools.evidence.daily_posture_score --train "$train" --write
```

The first program fits both deadlines (including the sensitivity fit). The second program fits three models, each containing three neural networks. Each reported inverse temperature comes from five participant-disjoint development folds. Neither command requires an external path.

## Frozen population artifacts


The published training run used Python 3.12.14, NumPy 2.5.5 and pandas 3.1.2. The verifier uses PyTorch 2.12.1+cpu.

| File in this directory | SHA-256 |
| --- | --- |
| `everyday_fit.json` | `6fb1a5f3bf16417ff1abad918d1430e1f609052815c720bfe87fd75d563cda6e` |
| `daily_posture_fit.json` | `abe8ae3e19360704c0f1c337530a82ba145821d48f5e7b851bc882c91035b195` |

## Evaluation and audits

To reproduce the published external comparison, use the checked-in population files directly and skip training. To evaluate a new run, substitute the recorded digests of that run. Keep those scores separate.

```sh
test_zip=/private/path/har70.zip
python -m tools.evidence.everyday_score "$train" --external "$test_zip" \
    --digest 6fb1a5f3bf16417ff1abad918d1430e1f609052815c720bfe87fd75d563cda6e --write
python -m tools.evidence.daily_posture_score --external "$test_zip" \
    --digest abe8ae3e19360704c0f1c337530a82ba145821d48f5e7b851bc882c91035b195 --write
python -m tools.evidence.everyday_verify "$train" "$test_zip"
python -m tools.evidence.daily_posture_verify "$train" "$test_zip"
```

The `--write` option saves aggregate results alongside the models. The change evaluation also estimates 22 internal folds. Its supervised offset adjustment uses a separate subset of external data and is scored only on later blocks. The posture evaluation takes no training file. Its second verifier uses development files to reconstruct temperature fits, optimization and the comparison matrix. Checks use the same archive reader and a second computation of the signals, labels and scores.

## Implementation checks

Recomputed 18,251 change windows and 56,338 posture intervals from the archive reader with separate code for timing, targets and features. An explicit Fourier sum differed from the FFT features by at most 3.11 × 10⁻¹⁵. The change networks were checked with 138 independent PyTorch fits (22 folds and the full fit, two deadlines, three seeds). The largest parameter difference was below 4.17 × 10⁻¹³. The posture networks used 54 independent fits (five folds and full fit for three tasks with three seeds). The largest difference was below 1.59 × 10⁻¹². All three temperature fits met the first-order condition. Additional checks reconstructed the confusion counts, reported scores, calibration bands, bootstrap intervals and the adjustment from earlier labels.

The repeated checks reused private fold parameters and arrays as inputs to the verifiers to avoid duplicate fits and archive reads. The public commands generate these inputs in memory. No subject-level arrays are needed for the synthetic unit tests.

## Browser and group replay

`daily_motion_assets.py` joins the 3 s and 15 s clocks by complete samples within each run. For the seven published activity views, group by the reference in the first completed interval and require a complete subsequent 15 seconds. For the three one-minute views, align the window of interest to seconds [30,45), then select using the modal labels of [27,30) and [42,45). The return group additionally requires a change in [30,45). The change endpoints are descriptive examples selected **after** prediction and use knowledge of the later reference. These groups do not estimate unconditional generalization.

Average measurements and probabilities separately within participant and then across contributors. Take the RMS of centered acceleration at each sensor before averaging. Each group has at least five participants, and each timeline has the same contributors throughout. In contrast, a local six-axis file goes directly through the population networks. No reference activity or user identifier is an input. The browser exports the fitted probabilities and supporting population weights separately from measurements.

```sh
python -m tools.evidence.daily_motion_assets --external "$test_zip" --check
python -m tools.evidence.daily_motion_browser "$train" "$test_zip"
node tests/world_daily.cjs
```

Use `--write` in place of `--check` to regenerate the group file and JavaScript. When raw data are unavailable omit `--external` to check the generated model bundle against committed aggregates. The full browser check streamed all 56,338 intervals and 18,251 change windows through Node. It compared 3,731,804 probabilities with NumPy. Maximum absolute differences were 1.02 × 10⁻¹⁰ for the activity models and 2.21 × 10⁻¹⁴ for change detection, rounded up. The check uses the population fits in both cohorts to test implementation parity. The development scores in the [change paper](EVERYDAY.md) use participant-disjoint fits.
