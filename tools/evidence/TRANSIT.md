# Can a good glucose prediction hide an inaccurate appearance rate?

[Protocol before fitting](https://github.com/yj-yu/human-worldmodel/blob/7e305a23cec6adc6e3e33f40e150578cbbf2d6ae/tools/evidence/TRANSIT_PROTOCOL.md) · [Full tables and fits](glucose_transit_results.json) · [Original simulator evaluation](GLUCOSE_FLUX.md) · [World model plan](../../docs/17-action-world-model.md) · [Two further tracer studies and timed urine](COLLECTION.md) · [Updating a forecast with glucose](GLUCOSE_UPDATE.md)

**Yes, even with a perfectly conserved 75 g dose.** In one model two different amounts, 49.18 g and 36.89 g, give the same complete two-hour plasma glucose curve. In data from 12 men the joint fit to tracer-derived appearance and glucose improves appearance error in 11 participants relative to fitting glucose alone. The glucose error increases in nine. A simple training-only average for each visit type beats all the fitted state models on both outcomes here.

![Mean held-person curves and forecast errors at 30 and 120 minutes in a separate sample](glucose_transit.svg)

This is a small exploratory study. We published a project protocol before computing these fits. We had already inspected the Bath results and fixed simulator, the Stanford cohort structure and related studies. There is no external preregistration. The results offer a candidate evaluation for a world model that displays hidden flows. They do not establish personal predictive accuracy or identify the physiology of a particular organ.

## Why measuring another variable matters

Each minute the drink moves through a mixture of three pathways with different delays. Four sequential pools per pathway approximate a distribution of transit times. Every gram must remain in transit, appear in systemic circulation or leave as an unassigned remainder. These are accounting categories. The last term has no anatomical label. Input after the current minute cannot change any earlier state.

In the [state equations](TRANSIT_PROTOCOL.md#candidate-state-model), the concentration response is driven by `1000 × a × outflow / (76 × V)`, where `a` is the fraction appearing in plasma and `V` the effective volume per kg. Immediate and delayed response terms depend on the history of concentration change. Scale **both** `a` and `V` by a positive constant while keeping `a ≤ 1`. Their ratio stays fixed. Starting from identical response states, every later response state remains identical by induction. The systemic rate and its integral change in proportion to the constant. The unassigned mass changes too.

For the glucose-only population fit after fasting and rest, take `a` from 0.80 to 0.60 and `V` from 0.999 to 0.749 dL/kg. The resulting 25% reduction in appearance holds for every minute and every history. This illustration goes below the fitting bound on `V`. It demonstrates a property of the equations. It is neither a second calibration nor evidence for either volume in humans. A continuous range of scales just above 1 also preserves the curve within the bounds. Even a perfect glucose sensor could not distinguish these trajectories under this observation model.

Meal appearance estimation has a substantial literature. For example, [Eichenlaub et al.](https://doi.org/10.1016/j.cmpb.2020.105911) used a Bayesian approach with glucose and insulin in an oral minimal model (abstract reviewed). We have not reproduced that estimator. Our comparison asks which errors remain hidden when a simulator trained on one output also displays the second.

## Development and testing

[Edinburgh et al. 2018](https://doi.org/10.1152/ajpendo.00163.2018) and [Bath release 608](https://doi.org/10.15125/bath-00608) describe three crossover visits per participant, 12 active young men. At each visit a 75 g glucose drink followed one of these histories.

| History | At −180 minutes | Last 60 minutes before the drink |
|---|---|---|
| BR | Porridge, 65 g carbohydrate | Rest |
| FE | Fasting | Cycling |
| BE | Same porridge | Cycling |
| FR, external only | Fasting | Rest assumed |

We use common inputs including 76 kg, ten minutes for breakfast, 160 W for prescribed half-peak cycling and five minutes for the drink. Only two decaying summaries of prior carbohydrate intake and cycling power modulate the learned fit. They are computed from one-minute input arrays and frozen at drink onset. The test dose and start time are known. Neither test glucose nor test appearance enters a prediction. There is one forecast per history per fit. The design cannot estimate a breakfast-by-exercise interaction or test responses to arbitrary doses.

Fit 12 times, each time withholding all three visits of one person. Evaluate at +10 through +120 minutes every ten minutes. Targets are the drink-derived systemic appearance rate in g/min and the change from onset in arterialized plasma glucose in mg/dL. The first is an estimate based on tracer enrichment and glucose measurements. Errors in the two targets may be correlated. Total glucose appearance, which also includes endogenous sources, is a different quantity.

- **Glucose only** fixes the appearing fraction at 0.8. All other free coefficients minimize penalized normalized glucose error.
- **Rate first** fits pathway weights and the fraction to appearance, freezes them and fits the remaining concentration model.
- **Joint** fits both targets together. Loss scales are 0.20 g/min and 25 mg/dL. Pooled variants remove the two history inputs.
- **Reference forecasts** include the original solver at revision `aa80cf4`, a global mean across training visits, a mean per training history at each sample and zero glucose change. The simulator comparison isolates the contribution of the test dose to the rate and includes the whole simulated glucose response.

## Held-person results

Entries show mean absolute error (MAE) and signed mean error, prediction minus observation. Each participant has equal weight after averaging across times and visits.

| Fit | Rate MAE, g/min | Rate bias | Glucose MAE, mg/dL | Glucose bias |
|---|---:|---:|---:|---:|
| Zero change | — | — | 55.94 | −54.13 |
| Original simulator | 0.1636 | +0.0422 | 37.08 | −30.60 |
| Global training mean | 0.1407 | 0.0000 | 23.51 | 0.00 |
| Training mean per history | **0.1396** | 0.0000 | **22.73** | 0.00 |
| Pooled glucose only | 0.1878 | +0.0328 | 24.59 | −1.92 |
| Pooled rate first | 0.1409 | +0.0005 | 29.60 | −6.99 |
| Pooled joint | 0.1553 | +0.0153 | 25.92 | −3.36 |
| Glucose only | 0.1843 | +0.0271 | 23.91 | −1.88 |
| Rate first | 0.1405 | +0.0010 | 28.60 | −6.64 |
| Joint | 0.1528 | +0.0135 | 25.20 | −3.43 |

The primary comparison was joint minus glucose only. Rate MAE changes by **−0.0316 g/min** (95% interval −0.0445 to −0.0189, 11/12 improve) and glucose MAE by **+1.29 mg/dL** (+0.22 to +2.22, 3/12 improve). Both point estimates meet the descriptive thresholds in the protocol. The upper glucose limit exceeds +2 mg/dL. We have no clinical margin or noninferiority result. Intervals use 10,000 paired bootstrap draws of intact people with predictions fixed. They omit refitting, shared training-set dependence and model selection uncertainty.

Rate first has a larger tradeoff of −0.0439 g/min and +4.69 mg/dL. On the 10-minute grid the group appearance curve peaks at 60 minutes for all three histories. Glucose only predicts rate peaks at 20, 30 and 30 minutes in BR, FE and BE. Rate first gives 60 for all three, joint gives 30, 60 and 60, and the fixed solver gives 100 for each. Glucose peaks are observed at 30, 50 and 40 minutes. Joint predicts 40, 60 and 50.

### A better rate need not give a better integral

Two-hour mean observed appearance is 43.98 g in column HV and 46.31 g by trapezoidal integration of the sampled rates. See [discrepancies in the source](GLUCOSE_FLUX.md). The predictions integrate consecutive one-minute flows through the interval ending at 120 minutes. Values below are in grams.

| Fit | HV MAE | HV bias | Trapezoid MAE | Trapezoid bias |
|---|---:|---:|---:|---:|
| Original simulator | 13.94 | +7.07 | 14.47 | +4.74 |
| Glucose only | 14.25 | +5.82 | 14.93 | +3.48 |
| Rate first | 14.72 | +2.37 | 15.70 | +0.04 |
| Joint | 14.65 | +3.91 | 15.54 | +1.58 |

### Does it recover a change of action for the same person?

Subtract BR from BE for cycling or FE from BE for breakfast **within each person and time**. The first column is the mean observed difference. The remaining columns are MAEs of predicted differences.

| Contrast | Observed | Predict zero | Training means per history | Glucose only | Rate first | Joint |
|---|---:|---:|---:|---:|---:|---:|
| Cycling, g/min | +0.0604 | 0.0780 | 0.0753 | 0.0907 | 0.0728 | 0.0789 |
| Breakfast, g/min | +0.0672 | 0.0812 | 0.0758 | 0.0755 | 0.0715 | 0.0722 |
| Cycling, mg/dL | +12.44 | 25.66 | 22.34 | 22.63 | 24.54 | 23.38 |
| Breakfast, mg/dL | +9.32 | 22.99 | 22.52 | 22.48 | 22.11 | 22.22 |

Joint predicts only +0.0058 g/min for cycling on average. It misses most of the measured effect. The small errors of the population curves in the figure can obscure large individual errors and weak action differences.

## A fourth history at another site

Fit once to all 12 Bath participants. [Hall et al. 2018](https://doi.org/10.1371/journal.pbio.2005143), [S5](https://doi.org/10.1371/journal.pbio.2005143.s014) and [S8](https://doi.org/10.1371/journal.pbio.2005143.s017) permit an external check after an overnight fast. Assume no prior cycling. Of 57 people in the clinical table and 64 IDs with OGTT rows, 55 match. We use the 51 complete visits with 0, 30 and 120 minutes. The mean changes from **the same visit's 0-minute value** are +51.45 and +23.47 mg/dL. A separate fasting field need not be the baseline for this drink. The 54 matched records with 0 and 120 minutes agree at 120 with the clinical endpoint to within 0.5 mg/dL. The measurements, population and collection methods differ from Bath. The site and fourth history change together.

| Forecast | 30 min MAE | 120 min MAE | Two-time MAE | Two-time bias |
|---|---:|---:|---:|---:|
| Zero change | 51.77 | 32.02 | 41.90 | −37.46 |
| Global Bath mean | 29.13 | 25.96 | 27.55 | +11.38 |
| Original simulator | 23.71 | 26.02 | 24.87 | −9.23 |
| Pooled glucose only | 33.01 | 26.42 | 29.71 | +16.74 |
| Pooled rate first | 22.04 | 27.22 | 24.63 | −3.44 |
| Pooled joint | 20.00 | 26.76 | 23.38 | +3.72 |
| Glucose only | 29.20 | 25.98 | 27.59 | +11.81 |
| Rate first | 24.23 | 27.50 | 25.87 | −5.03 |
| Joint | 18.46 | 27.22 | 22.84 | +5.95 |

All values in mg/dL. Joint minus glucose-only MAE averaged across both times is **−4.75** (−6.78 to −2.55, 40/51 improve). The benefit comes from minute 30. At minute 120 the error increases, including in the expanded set of 54 (27.29 to 28.14, difference +0.85, −1.48 to +3.09, 23/54 improve). This secondary test has two follow-ups and no tracer. It provides no evidence for the external accuracy of the recovered flow.

A separate check uses only the published group means in [Edinburgh et al. 2017, Table 1](https://doi.org/10.1017/S0007114517001362). Ten men completed a fasted rest and a cycling visit. The prescribed power was half maximal, with one reduction. We use the published endpoints, including the authors’ handling of missingness, without redistributing the workbook. Participant overlap with the other Bath study is unknown.

| Sampling | Quantity at 120 min, mg/dL | Observed mean | Glucose-only error | Joint error |
|---|---|---:|---:|---:|
| Arterialized | Change after rest | +19.28 | +0.49 | +9.57 |
| Arterialized | Change after cycling | +24.32 | +4.35 | +8.20 |
| Arterialized | Difference | +5.05 | +3.87 | −1.37 |
| Venous | Change after rest | +10.81 | +8.96 | +18.03 |
| Venous | Change after cycling | +16.22 | +12.46 | +16.31 |
| Venous | Difference | +5.41 | +3.51 | −1.73 |

Signed errors use unrounded reported arithmetic with 18.0182 mg/dL per mmol/L. A smaller difference error can coexist with two much larger endpoint errors. The model has no observation operator for venous versus arterialized blood.

## What can go into the viewer?

Only the six population fits and aggregate statistics. Interactive predictions use all 12 training participants. The held-person scores above come from separate fits. The three sampled histories can be compared with group means. The fourth history has just two external concentration means. Intermediate inputs have no matched measurements. The original world simulation, solid-food response, renal filtration and bladder accounting retain their original equations.

The joint and rate-first solutions hit the lower volume bound of 0.94 dL/kg. The full joint fit also hits the delayed-feedback intercept bound and two breakfast slopes. These effective terms can compensate for unobserved production, insulin, clearance, the baseline state or misspecified delays. Larger data and a known-volume or independently measured clearance experiment would be needed to separate mechanisms. Relying on these estimates for a snack, predicting urinary sugar or adjusting treatment would be unjustified.

A useful replication would withhold entire people **and** a new dose or action history, include a second tracer dataset and evaluate action differences alongside concentration, timing and cumulative mass. A claim about a new model should require improvement over visit-specific training means wherever available. The present fits do not meet that standard.

## Reproduction and credits

Edinburgh et al., University of Bath release 608, and Hall et al., PLOS Biology S5 and S8, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected visits, checked alignment, converted units, took within-visit differences, fitted models and drew original aggregate graphics. The authors of the source studies did not review this work. The [pinned protocol](TRANSIT_PROTOCOL.md) gives input hashes and all hyperparameters. Keep source downloads private. Only aggregates and population parameters belong in version control.

From the repository root with Node 24 and an isolated Python 3.12 environment, the exact reference run used NumPy 2.5.5, SciPy 1.18.1 and openpyxl 3.1.5.

```sh
python -m pip install numpy==2.5.5 scipy==1.18.1 openpyxl==3.1.5 pytest
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
work=$(mktemp -d)
base=https://researchdata.bath.ac.uk/608
curl -fsSL "$base/1/AJP_Final%20Data.xlsx" -o "$work/bath.xlsx"
curl -fsSL "$base/2/README_FILE_FOR_ARCHIVE.docx" -o "$work/readme.docx"
plos="https://journals.plos.org/plosbiology/article/file?type=supplementary&id"
curl -fsSL "$plos=10.1371/journal.pbio.2005143.s014" -o "$work/s014.tsv"
curl -fsSL "$plos=10.1371/journal.pbio.2005143.s017" -o "$work/s017.tsv"
python tools/evidence/glucose_transit_study.py "$work" "$work" --check
python tools/evidence/glucose_transit_verify.py "$work"
python -m pytest -q tests/test_glucose_transit.py
```

S5 contains SQLite despite the local suffix. The reader checks the file hash before opening in immutable read-only mode. Remove `--check` when intentionally regenerating the [JSON](glucose_transit_results.json), [SVG](glucose_transit.svg) and [browser weights](../../src/human_worldmodel/studio3d/assets/hwm_transit_data.js). Byte comparison is strict. Optimizer roundoff may differ across platforms. All fits converged, with at most 36 function evaluations for any stage.

The [Python implementation](glucose_transit_model.py) uses a second-order digital filter and analytic gradients. The [browser solver](../../src/human_worldmodel/studio3d/assets/hwm_transit.js) advances the pools and both response states directly. Across 216 held-person curves at 26,136 minute indices the maximum absolute deviations were below 8 × 10⁻¹⁶ g/min, 5 × 10⁻¹² mg/dL and 6 × 10⁻¹⁴ g. Another 35 curves used exported weights with ten decimal places, a non-study input and the scale transformation. Maximum deviations were below 2 × 10⁻¹¹ g/min, 8 × 10⁻⁹ mg/dL and 7 × 10⁻¹⁰ g. The largest one-minute mass balance discrepancy in either comparison was below 7 × 10⁻¹⁴ g. Numerical agreement does not measure biological accuracy.
