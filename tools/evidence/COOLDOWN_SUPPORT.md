# Unusual combinations of pulse and cuff readings

[Diagnostic plan](https://github.com/yj-yu/human-worldmodel/commit/5bb69d69fe95272a0fc41f04697587e76b06bd42) · [Calculation](cooldown_support.py) · [All counts and coefficients](cooldown_support.json) · [Point study](COOLDOWN.md)

**Finding.** The 110 s pulse predictions from stage history had the lowest overall mean absolute error (MAE). For 50 people whose inputs were far from the training center, their fixed range contained only 29 outcomes. Among 1,127 nearer the center it contained 991. Entering more information can still lead to a poor forecast.

We planned this analysis after examining errors and range coverage on these same data. We used each fit's own 1999–2000 training design, the empirical 95th percentile of squared Mahalanobis distance with 5% identity shrinkage and the exact frozen model inputs available at issue time. Nothing from the target enters the distance. A vector can be unusual even if its components separately look ordinary. Results below describe 2003–04. They use the original fixed ranges targeting 90% marginal coverage from 2001–02. They carry no survey weights.

| Output and inputs | Other n | MAE | Bias | Covered | Flagged n | MAE | Bias | Covered |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Pulse +50 s, R E | 1,077 | 5.01 | +1.14 | 91.2% | 100 | 6.74 | −0.62 | 88.0% |
| Pulse +110 s, R E | 1,077 | 6.67 | +0.98 | 90.3% | 100 | 7.39 | −1.59 | 87.0% |
| Pulse +110 s, R E neural | 1,077 | 6.58 | +0.98 | 90.3% | 100 | 7.13 | +0.53 | 86.0% |
| Pulse +110 s, R E F | 1,100 | 5.43 | +0.35 | 90.6% | 77 | 9.82 | −2.92 | 74.0% |
| Pulse +110 s, R E F neural | 1,100 | 5.36 | +0.43 | 90.9% | 77 | 8.12 | −0.18 | 74.0% |
| Pulse +110 s, with history | 1,127 | 4.90 | −0.20 | 87.9% | 50 | 10.15 | −3.33 | 58.0% |
| Systolic +50 s, P | 1,077 | 10.09 | +0.96 | 91.0% | 43 | 15.19 | +1.68 | 67.4% |
| Systolic +110 s, P | 1,077 | 10.97 | +1.37 | 88.7% | 43 | 14.13 | −2.33 | 79.1% |
| Systolic +110 s, P Q | 1,081 | 8.98 | +0.74 | 88.7% | 39 | 14.32 | −1.09 | 79.5% |
| Systolic +110 s, P R E F | 1,066 | 10.63 | +1.42 | 89.8% | 54 | 14.22 | −3.24 | 81.5% |
| Systolic +110 s, P Q R E F | 1,069 | 8.53 | +0.99 | 89.5% | 51 | 13.38 | −3.20 | 76.5% |

R, E and F are seated, late graded and +50 s pulse. P and Q are late graded and +50 s systolic pressure. History adds earlier stage pulses, speed, grade, age and pretest fitness. Bias averages forecast minus observation. Pulse errors are in bpm and pressure errors in mmHg. Rows without a neural label use ridge regression.

## Interpretation

* The 77 flagged three-pulse cases are identical for the ridge and neural comparisons. Both covered 57 outcomes despite different MAEs. Individual hits need not coincide.
* Flagged members change with the inputs. Do not use differences between unrelated rows to choose a method for the same person.
* The cutoff summarizes a distance from the center of one training sample. It can miss unsupported cases, particularly for discrete treadmill protocols. An input near that center provides no guarantee of accuracy. An unusual vector carries no medical interpretation.
* The diagnostic never alters a point, an interval or the samples retained for analysis. Clinical use would require new data and a new protocol.

## Reproduce

Use the [locked environment and survey files](COOLDOWN_LOCK.md). Reference matrices and empirical cutoffs can be checked independently of the browser. The verification code compares a linear solve on a Cholesky factor with quadratic forms computed from the stored precision matrices. The Node replay compares all point predictions, input distances, flags and radii on the two full evaluation sets. No participant rows enter the bundle or the exports.

```sh
python tools/evidence/cooldown_support.py "$work"
python tools/evidence/cooldown_assets.py --check
python tools/evidence/cooldown_browser.py "$work"
python -m pytest -q tests/test_cooldown.py
```
