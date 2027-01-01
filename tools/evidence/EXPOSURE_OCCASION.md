# Both troughs moved, but fitting the last sample damaged the curve

[Plan 679b71af](EXPOSURE_OCCASION_PLAN.md) · [Computation](exposure_occasion.py) ·
[All six curves, diagnostics and sensitivity](exposure_occasion.json) ·
[Prior forecasts](EXPOSURE_CARRYOVER.md)

**Reject the common rate change.** It lowered the three-study mean
absolute error at 24 h from 4.82 to 0.97 ng/mL but increased the error
over all later draws from 6.98 to 11.78. After transfer, the predictions
were high at **all 23 points**. Every study got worse over its full
evaluation window.

This post hoc analysis began after seeing the six group curves. Each
study contributes two periods from a crossover. Two periods do not
supply two independent sets of people. We cannot infer an individual's
kinetics, a drug interaction, dosing, safety or clinical benefit.

## Where the signed error came from

Three healthy adult empagliflozin studies measured group plasma
just before the fifth administration and again 24 hours later.
For each publication take the same pre-event, 1 h and 2 h samples
in each period as in the previous projection. Leave every subsequent
combination measurement out of the transfer calculation. Read both
published endpoints on the original linear panel with the registered
reading margin m per endpoint. All differences in this section are
last concentration minus pre-event concentration in ng/mL.

| Study and period | Pre | Last | Difference | Range with ±m on each | Fixed model change |
|---|---:|---:|---:|---:|---:|
| [2021](https://pubmed.ncbi.nlm.nih.gov/33953542/) alone | 36.96 | 47.09 | 10.12 | 3.99 to 16.26 | 0.0064 |
| With lobeglitazone | 38.80 | 46.17 | 7.36 | 1.23 to 13.50 | 0.0070 |
| [2023](https://pubmed.ncbi.nlm.nih.gov/37034122/) with metformin | 28.76 | 33.02 | 4.26 | −4.26 to 12.78 | 0.0049 |
| Adding lobeglitazone | 26.63 | 30.89 | 4.26 | −4.26 to 12.78 | 0.0046 |
| [2023](https://pubmed.ncbi.nlm.nih.gov/37282359/) alone | 27.07 | 28.18 | 1.10 | −4.42 to 6.63 | 0.0046 |
| With evogliptin | 28.73 | 29.28 | 0.55 | −4.97 to 6.08 | 0.0050 |

The first control period has an even larger difference than its
combination period. In both periods, moving the two points toward each
other as far as allowed still leaves the frozen prediction outside
the interval. The log inset of the same combination series gives 7.15.
The other two trials admit zero change within the reading margins.
Intervals address marker location alone. The uncertainties of time,
assay, attendance and group averaging are unknown.

## A limit on what the same daily curve can do

For a nonnegative single-event response g starting at zero, the
pre-event amount in concentration units is
`B = g(24) + g(48) + g(72) + g(96)`. The end-of-interval concentration
L adds `g(120)`. Take q between 0 and 1. Suppose
`g(t+24) ≤ q g(t)` at 24, 48, 72 and 96 h. Starting with `D = L − B`
and working back by division requires

`B ≥ D (q⁻¹ + q⁻² + q⁻³ + q⁻⁴)`, so `D/B ≤ q⁴ / (1 + q + q² + q³)`.

Zero retention requires D = 0. At the other extreme even a flat tail
requires D ≤ B/4. An exponential decline attains equality. Invert by
bisection to obtain a lower bound on the largest daily retention. A
single common bound on each individual's retention also bounds the
mean, provided the same participants and weights contribute throughout.
An exactly daily periodic system with the same input phase also obeys
the superposition identity whenever it is linear.

* The first control's central readings violate D ≤ B/4. Under the
  closest allowed readings they require at least one 24 h segment
  with an effective half-life of at least **48.98 h**. In combination
  the analogous lower bound is 154.79 h centrally and 22.71 h at the
  closest readings. These are conditional requirements on a hypothetical
  response. They do not estimate terminal half-life.
* Under the **additional** assumption that every person's fitted
  terminal slope bounds that person's residual after day one, use
  the largest half-life compatible with a mean μ and sample SD s.
  One observation at distance a from μ forces the remaining deviations
  to sum to −a. By Cauchy–Schwarz, `(n−1)s² ≥ a² + a²/(n−1)`.
  Increase the printed mean and SD by 0.005 h each for rounding.
  The upper bound becomes `μ + 0.005 + (s + 0.005)(n−1)/√n`.
* In the first paper Table 1 reports 8.44 (1.17) and 8.03 (0.94)
  hours, n = 25. Even the corresponding upper bounds 14.085 and
  12.571 hours permit at most 0.248 and 0.155 ng/mL increases using
  the highest compatible B. We checked the reversed column order for
  empagliflozin in the third paper's Table 2, n = 18. The second
  article supplies no corresponding half-life bound.

The final slope extrapolation is unverified. For instance, a later
slower phase would break it. The first publication reports attainment
of steady state from its trough analysis. A residual in digitized
means is insufficient to dispute the investigators' conclusion.
See [methods for assessing steady state](https://pubmed.ncbi.nlm.nih.gov/18446514/).
We cannot separate sampling error from apparent nonstationarity
or establish the significance of a within-person difference.

## A controlled change in the simulator

We let the control period supply one extra mean at 24 h.
Choose a single common factor in [0.5, 2] to match that endpoint.
Use it throughout interval five in the control **and** combination
simulations. Multiply liver conversion, kidney conversion and parent
excretion rates by this factor. Subtract every added rate from its
donor diagonal and apply the new operator to all parent material
remaining from earlier events. No flow or entry change. The 31-state
sum including previous exits remains 125 mg. Compare with the unchanged
projection, an exponential observation tilt from the same control
endpoint, and using the entire observed control profile directly.

[Jiang et al.](https://pubmed.ncbi.nlm.nih.gov/38675482/) estimate a
0.043 log SD in apparent clearance across crossover occasions in a
separate analysis. As a sensitivity alone, clip the log factor to ±0.043.
Differences between individuals' crossover periods need not recur
across days in the same way or explain a group-wide shift.

| Combination | Factor | Fixed → transferred MAE | Signed error at 24 h | AUC reported / fixed / transferred | Parent urine fixed → transferred |
|---|---:|---:|---:|---:|---:|
| Lobeglitazone | 0.862 | 8.83 → 15.92 | −9.69 → +2.53 | 4098 / 3947 / 4445 | 7.49 → 7.30 |
| Lobeglitazone plus metformin | 0.935 | 4.58 → 9.41 | −3.74 → +0.15 | 3026 / 2989 / 3155 | 5.67 → 5.61 |
| Evogliptin | 0.979 | 7.54 → 10.02 | −1.05 → +0.21 | 3037 / 3090 / 3145 | 5.86 → 5.84 |

Concentrations in ng/mL. AUC in ng h/mL and urinary parent in mg are
for the final interval. No urinary observations are used here. The
urine amounts remain model outputs. The earlier projection gave a
closer area in all three. Published mean individual areas and
integration of a model are separate quantities.

| Method | MAE | MAE / peak | Error factor | Bias | MAE (2,6] | MAE (6,24] | MAE at 24 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Fixed | 6.98 | 1.69% | 1.0454 | −0.26 | 8.50 | 4.80 | 4.82 |
| Control rate | 11.78 | 2.84% | 1.0579 | +11.78 | 14.68 | 8.10 | 0.97 |
| Bounded rate | 7.60 | 1.90% | 1.0428 | +4.87 | 9.76 | 4.80 | 2.64 |
| Exponential tilt | 8.01 | 1.97% | 1.0417 | +7.75 | 9.80 | 5.66 | 0.98 |
| Copy control | 7.42 | 1.80% | 1.0365 | −3.79 | 10.61 | 3.33 | 1.39 |

MAE averages absolute errors within each study and weights the studies
equally. Normalize by that study's largest plotted combination mean.
The error factor is exp of the same weighted mean absolute log ratio.
Neither physical change met both criteria against both benchmarks in
the pooled and leave-one-study-out analyses. With the control last
draws lowered by one margin, the rate change gives 1.60% and 1.039.
With the draws raised it gives 4.49% and 1.103. Neither direction
passes all comparisons. No rate reached the fitted limits.

## Checks and provenance

The independent fit uses Python 3.12, NumPy 2.5 and SciPy 1.18.
Three coefficient sets are preserved for NumPy-only evaluation.
Check the control fits against those reconstructed from the three
early means. Compare all 31 states against independent matrix
exponentials for every event and draw. Check the integral from the
parent block against 0.005 h trapezoids. Mutating later combination
means must change scores while leaving the predictions fixed.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m tools.evidence.exposure_occasion
python -m tools.evidence.exposure_occasion --verify
python -m tools.evidence.exposure_occasion --verify-sources /tmp/sources
python -m pytest -q tests/test_exposure_occasion.py
```

The optional source check reads three checksum-pinned article XML files
locally. It verifies the four half-life summaries and occasion SD.
For the digitization and limitations see [the locked scores](EXPOSURE_CARRYOVER.md).
We also consulted the method abstracts and the full correction
identified in the [plan](EXPOSURE_OCCASION_PLAN.md).
Modified rate trajectories derive from Alejandro, Elias, Babaeva and
König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
