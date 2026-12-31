# Frozen exercise recovery forecasts

The [analysis plan](COOLDOWN_PLAN.md) was committed as [f2861850](https://github.com/yj-yu/human-worldmodel/commit/f2861850748942fd8e4a2e48c556899eee9a7d7e). This lock precedes scoring the new forecasts on the 2003–04 cycle. Existing pulse and pressure analyses used those records. The timing of this lock does not make that cycle a new independent dataset.

## Fit

[The coefficients and ranges](cooldown_fit.json) have SHA-256 `4c612fba72b63078ead93fd4bfcc269a45980f5fc233e6c07bcbcd6b5d3c4624`. Each network weight matrix is output by input. Inference requires only the model's named inputs. No examination or person keys are exported. Forecasts do not update the weights on the device.

| NHANES cycle | Role | Complete pulse | Also three systolic readings |
| --- | --- | ---: | ---: |
| 1999–2000 | Fit | 1,031 | 975 |
| 2001–02 | Calibrate ranges | 1,193 | 1,130 |

Fifteen fits include two three-member neural ensembles. For the main pulse comparison the half-width of the nominal 90% range is 14.42 bpm before and 11.60 bpm after the first recovery reading. Those values come from the calibration sample. A narrower range alone does not establish better forecasts or adequate coverage.

## Reproduction

Use [the nine CDC downloads](README.md#treadmill-pulse) from the treadmill analysis. Keep files in a separate `$work` directory. The reader checks the full `.xpt` digests in [treadmill.py](treadmill.py). The [NHANES manual](https://wwwn.cdc.gov/nchs/data/nhanes/public/2003/manuals/cv_99-04.pdf) used to verify the timing and settings has SHA-256 `a170da540750fc69b71b9ebad57650b1d49e233306ae3ade783d69a0daa3a3a6`.

Use Python 3.12.14, NumPy 2.5.5, pandas 3.1.2 and PyTorch 2.12.1 CPU. Run from the repository root. The fit command trains from scratch and checks the complete file by default. Floating-point library differences can affect byte identity.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/cooldown_fit.py "$work"
python -m pytest -q tests/test_cooldown.py
```

The importer attaches extra measurements by exam key **after** selecting the pulse cohort. It compares all three pulse columns on those same keys before discarding keys. All 2,224 records across the two cycles entered the pulse analysis. The two cuff subsets are nested in those samples. The training command has no test-set path and does not infer missing pressures.
