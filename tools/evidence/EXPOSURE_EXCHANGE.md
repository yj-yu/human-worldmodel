# Changing both exchange rates helps later plasma but narrowly misses the day criterion

[Plan e9de8647](EXPOSURE_EXCHANGE_PLAN.md) · [Estimator](exposure_exchange.py)
· [All paths and checks](exposure_exchange.json) · [Three-draw analysis](EXPOSURE_ANCHOR.md)

The known eight-group series contains 38 plasma means after 6 h through
24 h and 22 later means through 72 h. E and F project the same 1, 2,
6 h empirical forecast to 31 states. F introduces a single conductance
factor g. With rates a into the slow store and b back, and capacity
factor c, the modified rates are g a and g b/c. The equilibrium ratio
is a c/b. The two donor diagonals change to preserve total drug.
No new sink is introduced. At fixed entry and removal the exchange
alone changes the timing, without changing total exposure to infinity.

## Registered comparisons

Study-balanced MAE in ng/mL and factor (exponential of mean absolute
log error). Day percentage is normalized to the observed peak
through 24 h. Recovery is MAE in percentage points of unchanged
parent at the recorded time, using the **nominal** renal split.

| Model | Day MAE | Day % | Factor | Late MAE | Late factor | Recovery |
|---|---:|---:|---:|---:|---:|---:|
| C, 1 and 2 h | 23.818 | 6.035 | 1.278 | 3.782 | 1.548 | 4.932 |
| D, direct three-point fit | 6.215 | 1.404 | 1.106 | 4.060 | 1.526 | 3.466 |
| Scale to 6 h | 6.472 | 1.471 | 1.107 | 4.261 | 1.549 | 4.899 |
| Empirical forecast | 7.326 | 1.739 | 1.104 | 1.590 | 1.241 | — |
| E, four factors | 8.481 | 1.901 | 1.108 | 2.482 | 1.374 | 2.578 |
| F, five factors | 6.359 | 1.506 | 1.090 | 1.889 | 1.282 | 2.878 |

* Both E and F beat C and D on both late errors. Both failed the
  first-day criterion. F exceeded D by **0.10127 percentage points**,
  above the margin of 0.10. We kept the decision despite how close
  this was. F beat scaling on raw day MAE but lost on normalized
  MAE. E lost to scaling on all day measures. Both lost to the
  empirical bank on both late errors. E also lost to it on the day.
* Against the **unobserved target curve itself**, E and F have
  7.596 and 6.269 ng/mL MAE across the 16 fit times. The factors
  are 1.0882 and 1.0424. These are approximation errors, distinct
  from the comparisons to measurements above.
* Neither recovery error beat the held-publication constant 2.317.
  As a diagnostic, refitting the renal split on the other studies
  brings E to 2.119 and F to 2.052. We retain the nominal split given
  the [negative transfer result](EXPOSURE_URINARY_TRIAL.md). Zhao 25
  is still a large miss in F. Recovery is 27.06% vs 18.40%, while
  late plasma MAE is 8.66 ng/mL.
* Restricting to ≤25 mg leaves both day and urine decisions negative.
  E and F late MAE are 2.017 and 1.864 vs C 2.854 and D 2.657.
  The empirical bank gives 1.799. The two nominal recovery errors
  are 3.559 and 3.792 vs the constant 2.733. In the one 96 h plasma
  observation, outside the primary series, E and F give 0.553 and
  0.706 vs 2.300.
* In the separate two test arms E and F have 8.394 and 3.122 day
  MAE, 1.210 and 0.563 after 24 h. Including the references gives
  8.375 and 3.219 by day and 1.270 and 0.696 later. The empirical
  predictor again has smaller MAE in both periods. None of the
  formulations supplies measured tissue mass or urinary recovery.

The conductance factors of F span about 0.45–0.55. Similar fitted values
can reflect assumptions of the shared prior. There is no identification
of a particular tissue or true exchange coefficient. This is retrospective
development with group means. Keep the default unchanged.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.exposure_exchange --refit --verify
python -m pytest -q tests/test_exposure_exchange.py
```

Based on the [public group data and kinetics](EXPOSURE_CURATED.md#attribution-and-files)
of Alejandro, Elias, Babaeva and König (2026),
[Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677). Derived
tables under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
