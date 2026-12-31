# A pressure correction can change sign between two age groups

[Plan before reading the external bars](https://github.com/yj-yu/human-worldmodel/blob/3317e9e4f0c97c657c7f29d6ef9c77a770ddbf7d/tools/evidence/KIDNEY_STRESS_PLAN.md) · [Measurements and scores](kidney_stress_results.json) · [Calculation](kidney_stress.py) · [Steady model](KIDNEY_FLOW.md)

**The prespecified correction failed.** Adding a fitted resistance response increased average error against the external velocity changes by 2.42 percentage points (pp). It improved both older-group comparisons but increased error for the younger group. Four group means cannot settle whether a person's vessels would respond in this way.

## MRI development measurements

[Van der Bel et al.](https://doi.org/10.1007/s10286-018-0570-7) applied graded lower body negative pressure (LBNP) in eight healthy adults aged 19–31. They used phase-contrast MRI at the right renal artery and assumed symmetry. Use their Table 2 means. The abstract and table differ slightly at −15 mmHg. The following values use 1039 mL/min from the table throughout.

| Chamber | MAP (mmHg) | Flow (mL/min) | Observed | Pressure | Pressure + fit | Buffered fit |
|---|---:|---:|---:|---:|---:|---:|
| Baseline | 85 | 1152 | 0 | 0 | 0 | 0 |
| −15 mmHg | 83 | 1039 | −9.81% | −5.71% | −14.45% | −9.31% |
| −30 mmHg | 86 | 950 | −17.53% | +2.86% | −15.33% | −17.76% |
| Recovery | 85 | 1012 | −12.15% | 0 | 0 | 0 |

The steady network predicts a ratio `D = (P−50)/(P0−50)` when the mean arterial pressure (MAP) proxies inlet pressure and all resistances stay fixed. This ratio is independent of the spatial distribution of resistances. A shared effective resistance multiplier `exp(b x)` would instead give `D exp(−b x)` where x is suction magnitude divided by 30 mmHg. We estimated b by regressing `log(D) − log(Q/Q0)` on x through zero using only the two stages under suction.

The fitted slope was 0.194531. A fully buffered comparison uses D = 1 during training and prediction (slope 0.195531). A zero outlet pressure comparison uses D = P/P0 (slope 0.195363). With current pressure back at baseline the persistent deficit in recovery is missed by all three. A stage-only curve cannot capture the time course.

## External Doppler comparison

[Clark, Monahan and Drew](https://doi.org/10.14814/phy2.13674) measured **speed** by Doppler in ten younger and ten older adults. Their first-visit observations were also in an earlier paper. We used one set and kept the same people's repeat visit separate. Each of two stages lasted ten minutes and measurements cover the last three. The MRI stages lasted fifteen minutes. The challenge sequence was fixed.

Divide a change in mean speed (cm/s) by its group baseline (cm/s) to compare percent changes. This proxy would agree with a volumetric ratio only under stable effective cross-sectional area and comparable velocity profiles. For a group, a ratio of means can also differ from an average of personal ratios. All figures below are approximate.

| First visit | LBNP | Δ MAP | Δ speed | Observed | Pressure | Pressure + fit | Buffered fit |
|---|---:|---:|---:|---:|---:|---:|---:|
| Younger | −15 | −2.61 | −2.69 | −5.12% | −7.05% | −15.67% | −9.31% |
| Younger | −30 | −5.02 | −5.73 | −10.90% | −13.56% | −28.84% | −17.76% |
| Older | −15 | +0.70 | −4.53 | −8.88% | +1.71% | −7.72% | −9.31% |
| Older | −30 | −4.08 | −10.36 | −20.31% | −9.95% | −25.87% | −17.76% |

Chamber and MAP in mmHg. Speed in cm/s. Each age-by-stage summary gets the same weight. The primary difference in mean absolute error was +11.95 pp in younger and −7.11 pp in older adults. A pressure fall can already predict a steep decline under a fixed 50 mmHg outlet. Multiplying that decline by a second response overshot the younger group's observed change. When pressure rose slightly in the older group the correction reversed a wrong sign.

| Mean absolute error (pp) | First | Repeat |
|---|---:|---:|
| No change | 11.30 | 12.20 |
| Pressure only | 6.38 | 6.35 |
| **Pressure + fitted resistance** | **8.80** | **7.03** |
| Buffered fit | 3.51 | 1.34 |
| Pressure with zero outlet | 8.18 | 9.36 |
| Zero outlet + fit | 4.97 | 3.77 |

The buffered fit is a useful comparator. Selecting it based on these results would spend this external test. The repeat visit followed supplementation. It is neither an independent cohort nor an estimate of a supplement effect. No model here changes daily predictions.

## Digitization and reproduction

Table 1 gives MAP and speed baselines. We read the edges of the bars in Figures 3 and 4A of the [open paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC5907940/) (CC BY 4.0). Despite the caption's wording, changes on both axes are in physical units. Use the top left pixel as (0, 0). For the 709 × 510 speed panel y = 54 and 496 mean 0 and −14 cm/s. For the 709 × 1098 pressure figure, panel A, y = 68 and 510 mean +2 and −12 mmHg. Linear conversion uses the outermost labeled ticks. The [script](kidney_stress.py) and [results](kidney_stress_results.json) preserve each bar's coordinates and the baselines.

We shifted each velocity and pressure marker independently by −2, −1, 0, +1 or +2 pixels. All 390,625 first-visit combinations gave an error increase, from +2.27 to +2.57 pp. The repeat difference was +0.69 pp (pixel range +0.27 to +1.10). These ranges capture a reading choice and exclude study uncertainty. There are no participant-level intervals. Measurement methods, timing, order, cohort differences and chance could account for the pattern.

```sh
python -m tools.evidence.kidney_stress --check
python -m pytest -q tests/test_kidney_stress.py
```
