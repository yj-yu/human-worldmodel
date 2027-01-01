# A third draw improves the first day but leaves a later miss

[Retrospective design d4a63042](EXPOSURE_ANCHOR_PLAN.md) ·
[Direct fit](exposure_anchor.py) · [Fitted factors](exposure_anchor_fit.json)
· [Evaluation](exposure_anchor_score.py) · [Cases and study splits](exposure_anchor_score.json)

All studies were known. We reused the [same eight groups and four
formulation profiles](EXPOSURE_HORIZON.md) to diagnose large misses
when the early mean continued to rise at 2 h. These include healthy
adults, normal organ-function comparison groups and participants with
type 2 diabetes. There is no advice to schedule sampling or treatment.

**First-day criterion passed. Late plasma and urinary criteria failed.**
The direct fit D uses 1, 2 and 6 h. The improvement over scaling to 6 h
alone is small. The empirical bank was clearly better later. It does
not itself supply a complete physical distribution.

## What did the extra draw buy?

Evaluate every method at the same 38 points in (6,24] and 22 in
(24,72]. Equal weight first over times within a group, then groups in
a publication, then five publications. First-day percentage divides
MAE by maximum measured mean through 24 h. MAE in ng/mL. Factor is
exp(mean absolute log ratio), minimum one.

| Method | Uses hours | Day MAE | Day % | Day factor | Late MAE | Late factor |
|---|---|---:|---:|---:|---:|---:|
| Direct fit | 1, 2 | 15.730 | 3.969 | 1.234 | 4.283 | 1.569 |
| Direct fit | 1, 2, 4 | 9.466 | 2.249 | 1.155 | 4.414 | 1.559 |
| D, direct | 1, 2, 6 | **6.215** | **1.404** | 1.106 | 4.060 | 1.526 |
| C, previous projection | 1, 2 | 23.818 | 6.035 | 1.278 | 3.782 | 1.548 |
| Scale neutral model | 6 | 6.472 | 1.471 | 1.107 | 4.261 | 1.549 |
| Empirical | 1, 2, 6 | 7.326 | 1.739 | **1.104** | **1.590** | **1.241** |

* In the 25 mg Seman group the previous projection predicted 204.09 at
  6 h vs 98.43. The direct fit using two points still predicted 145.80.
  Adding 4 h reduces this to 113.09. Using 6 h itself gives 104.44,
  a fitted value **excluded** from the score. After 6 h through 24 h
  D improved MAE over C by 43.52 ng/mL. In the Macha hepatic control
  the improvement was 67.31. Conversely in both normal renal groups
  MAE rose by 2.44 and 1.73.
* For the historical ≤25 mg groups only, scaling has the lowest
  first-day error (1.322% vs D 1.344%). The empirical late MAE of 1.799
  still beats D at 2.657. All implied entry splits of the scaling
  benchmark are feasible in this template, ranging from .323 to .819.
* The 96 h hepatic reference was 2.300. D estimated 0.988, C 0.544,
  scaling 1.042. We did not extend the empirical bank past 72 h.
* In the separate **two test formulations**, D has 4.598 first-day MAE
  and 2.853 later vs 3.710 and 3.669 for scaling, 6.593 and 1.407 for C,
  1.783 and 0.359 for the empirical bank. Including both references
  gives D 4.236 and 2.796 vs empirical 1.965 and 0.522.
* The two starts agree closely (absolute log-factor differences
  <0.000003). The unrounded objective selects the start. Both
  costs may be identical after ten-decimal serialization. All
  simulated trajectories conserve the event amount in parent units.

## Recovery of unchanged parent

Use the same held-publication calculation as the horizon experiment
at the documented 24 or 96 h endpoint. Group recovery errors in
percentage points of an event.

| Comparison | Eight groups | ≤25 mg |
|---|---:|---:|
| C, nominal / fitted | 4.932 / **2.064** | 5.034 / **1.785** |
| D, nominal / fitted | 3.466 / 2.151 | 4.319 / 3.365 |
| Training mean | 2.317 | 2.733 |
| D with duration-matched partition | 2.484 | — |
| Duration-matched mean | 2.852 | — |
| Scale to 6 h, nominal | 4.900 | 6.060 |

No study matches the 96 h training requirement for the remaining
Japanese arm after excluding 50 mg. The overall D fit helped the
hepatic control, but it pulled Seman 10 down to 10.55% vs 16.24% and
Zhao 25 remained high at 23.36% vs 18.40%. A [separate trial check](EXPOSURE_URINARY_TRIAL.md)
rejects transferring C's fitted partition as a general replacement.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.exposure_anchor
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.exposure_anchor_score --verify
python -m pytest -q tests/test_exposure_anchor.py tests/test_exposure_horizon.py
```

Derived group summaries and rate network adapted under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) from
Alejandro, Elias, Babaeva and König (2026),
[Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677).
