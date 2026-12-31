# How much does one extra plasma sample tell us about a two-hour collection?

[Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/12bf81f8d23ffa2a5d838c9e520c40f217870657/tools/evidence/SPARSE_COLLECTION_PLAN.md) · [Fits frozen before transfer](https://github.com/yj-yu/human-worldmodel/blob/2ff29ef18f851a4776b5130a15044fadbb99e2f9/tools/evidence/sparse_collection_fit.json) · [Aggregate results](sparse_collection_results.json) · [Verification](sparse_collection_verify.py) · [Earlier mass comparison](COLLECTION.md) · [A paired glucose and urine ratio comparison](GLUCOSE_RATIO.md)

**With a measured value at one hour, 93 of 95 reconstructions came closer to the mass calculated using all five draws.** A regression trained on 57 different people also helped estimate the missing blood levels from the endpoints. Neither result tells us the error in an actual urine test.

There are two outcomes. In the first, hide blood glucose measurements and compare reconstructions to the hidden laboratory readings. In the second, push sparse and complete blood histories through the **same** [kidney equation](RENAL_GLUCOSE.md). The latter isolates sensitivity to the input. We do not have two-hour urine mass paired with these histories. All reconstructions use the 120-minute draw. They could be made after the experiment.

## How close were the hidden blood draws?

The [Norwegian release](https://doi.org/10.18710/KRYLXN) supplied the training visits. We evaluated on all 95 complete oral profiles from [A. Ahmadi, SUGAR v1](https://doi.org/10.6084/m9.figshare.24978102.v1). The [original study protocol](CHALLENGE_PROTOCOL.md) describes the conditions, exclusions, release and unit assumptions. Complete cases may differ from other participants. No urine samples or filtration estimates entered the fit. Other questions have been studied on these same releases.

| Visible minutes | Hidden minutes | Straight segments | Add average shape | Ridge |
|---|---|---:|---:|---:|
| 0,120 | 30,60,90 | 51.82 | 22.84 | 21.40 |
| 0,30,120 | 60,90 | 28.35 | 22.28 | 20.43 |
| 0,60,120 | 30,90 | 19.23 | 13.69 | 13.94 |
| 0,90,120 | 30,60 | 41.17 | 17.96 | 17.35 |

These are mean absolute errors (MAE) in **mg/dL of plasma** averaged across the hidden times within each person. Rows have different targets. Within each row interpolation joins the visible points. The template adds mean training deviations from those lines. Ridge adds an adjustment based on the visible values. We fixed the standardized slope penalty at 0.10 times the number of training participants. The average shape accounts for much of the gain and even has a small advantage over ridge at +60.

## What reached an initially empty bladder in the model?

Join the five readings by straight segments in glucose concentration. Hold absolute filtration at 120 mL/min, threshold at 190 mg/dL, trace fraction at 0.03% and transport delay at 5 min. Count the first five minutes of fasting inflow and integrate minutes 0–115 of each path. This gives our reference M5 in mg. No water volume enters this calculation. For the 95 SUGAR histories, M5 has a median of **6.88 mg** (quartiles 6.19–154.59), and a mean of **223.73 mg**. Of the 95 profiles, 45 had a measured concentration above 190 mg/dL and 35 reached a modeled 20 mg in urine. The sharp increase in model loss at high plasma levels makes the mean very sensitive to a few trajectories. The kidney equation has [known large errors under high-glucose conditions](RENAL_GLUCOSE.md#a-failed-stress-test).

For the primary contrast use absolute differences in `ln(1 + M / 1 mg)` relative to M5. Mean change in this error with +60 versus both endpoints alone was **−1.0626** (95% paired bootstrap limits −1.3522 to −0.7893). Two histories got worse, none tied. Omitting one person at a time gave changes from −1.0747 to −1.0177. The interval satisfied our primary criterion. Even against ridge with both endpoints, simple interpolation including +60 improved the error by 0.6901 on average (68/95 better). All comparisons beyond the primary are descriptive.

| Extra draw | Line | Template | Ridge | Median over paths | Mean over paths |
|---|---:|---:|---:|---:|---:|
| None | 1.3025 | 1.0190 | 0.9300 | 0.8939 | 0.8367 |
| +30 | 0.9106 | 0.7802 | 0.6609 | 0.6609 | 0.6215 |
| +60 | 0.2399 | 0.1823 | 0.1674 | 0.1643 | 0.2366 |
| +90 | 0.6777 | 0.4851 | 0.4374 | 0.4374 | 0.5083 |

All entries above use the log scale. At +60, ridge improved on interpolation for 73/95 (difference −0.0725, −0.1036 to −0.0424) and on the template for 46/95 (−0.0149, −0.0302 to −0.0007). The latter average favors ridge despite more people doing worse. Paired resampling uses 10,000 sets of people with fixed fits. It excludes training uncertainty, assay uncertainty and any error in the kidney law. The two numerical strata of `gfr_comb` below 60 and at least 60 gave interpolation errors of 1.4030 → 0.2627 and 1.1583 → 0.2071 respectively. We made no inference about kidney function from this split.

### How the scale changes the answer

| Extra draw and method | MAE in mg | Mean signed error in mg | Median absolute error in mg | Missed / extra at 20 mg |
|---|---:|---:|---:|---:|
| None, line | 198.42 | −198.41 | 2.09 | 28 / 0 |
| None, ridge | 154.34 | −97.61 | 1.10 | 20 / 1 |
| None, mean over paths | 147.43 | −54.69 | 11.14 | 5 / 15 |
| +60, line | 63.42 | −51.06 | 0.64 | 2 / 0 |
| +60, template | 56.40 | −26.61 | 0.42 | 1 / 0 |
| +60, ridge | 56.22 | −7.82 | 0.42 | 1 / 0 |
| +60, mean over paths | 57.70 | +12.37 | 1.60 | 1 / 5 |

The 20 mg cut is an outside population median used to illustrate discrepancies. There is no clinical classification. We propagated correlated training errors from leaving out one person at a time using a Gaussian approximation and a nine-node Gauss–Hermite rule at each hidden time. Averaging excretion over these paths raises it relative to using mean plasma because excretion is convex. With endpoints only, this reduced MAE and made median absolute error ten times larger than ridge. At +60 the average was worse on both measures.

Working 90% intervals based on the same integration covered 77/95 M5 values with endpoints alone, 85/95 at +60. Mean widths were 361.90 and 223.51 mg. At 15 nodes the corresponding counts were 76 and 83. The +60 upper endpoint changed by **28.25 mg** on average in absolute terms while the propagated mean changed by 0.024 mg. Coarse quadrature approximates a smooth average much better than a tail quantile here. Avoid reporting these intervals as personal confidence limits.

## Did five draws miss a still larger peak?

[HuMet](HUMET_PROTOCOL.md) adds +15 and +45 in the first hour. [Bath](https://doi.org/10.15125/BATH-00352) adds +15, +45, +75 and +105. The next table compares modeled masses to the calculation using those **finer** histories. No fitting on these groups. Errors are MAE in mg. V is antecubital venous. A is heated hand venous (arterialised). The [paired protocol](CHALLENGE_SITES_PLAN.md) explains the filled exercise visit we excluded.

| Series | n | Endpoints | Add +60 | +60 template | +60 ridge | All five |
|---|---:|---:|---:|---:|---:|---:|
| HuMet | 15 | 0.909 | 0.613 | 0.440 | 0.501 | 0.118 |
| Bath rest V | 10 | 0.955 | 0.293 | 0.194 | 0.205 | 0.051 |
| Bath rest A | 10 | 1.277 | 0.479 | 0.305 | 0.315 | 0.061 |
| Bath exercise V | 9 | 1.236 | 0.547 | 0.290 | 0.315 | 0.089 |
| Bath exercise A | 9 | 1.563 | 0.651 | 0.383 | 0.391 | 0.058 |

One HuMet history crossed 190 only on the finer grid. None in Bath crossed it. In all four Bath series and in HuMet, the +60 template beat +60 ridge at this task. Bath's two simultaneous sites yielded different inputs to a single equation. The A calculation was larger in every paired case. With the finer grid, mean A−V was **0.757 mg** at rest and **0.424 mg** after exercise, larger than the within-site change in moving from five draws to nine. Each person contributes to multiple rows. These rows cannot be counted as independent studies. They give little information about very high concentrations.

## How much could a hidden peak explain?

[Chen et al.](https://doi.org/10.3389/fendo.2021.691849) reported **20 mg** as a median two-hour mass in a separate survey group, with quartiles of 6.3 and 48 mg. To check scale in profiles with relatively low endpoints, restrict to fasting <100 and two-hour <140 mg/dL. This rule does not recreate that population. The SUGAR subset has 23 participants and a median M5 of 5.75 mg.

In a gap of length d and with speed cap v, a continuous path from A to B cannot exceed `min(A + vt, B + v(d − t))`. It cannot fall below `max(0, A − vt, B − v(d − t))`. Both are attainable when `|B − A| ≤ vd`. The excretion function is nondecreasing, so integrating these paths gives exact conditional bounds. The code clips the last interval at minute 115 and permits fractional corners. We assume no extra constraints on curvature or individual physiology.

| Restricted group | n | M5 median | Possible medians in mg | Could reach 20 mg | Uniform trace needed for median 20 mg on linear paths |
|---|---:|---:|---:|---:|---:|
| Norway | 33 | 4.99 | 4.09–5.81 | 3 | 0.1203% |
| SUGAR | 23 | 5.75 | 4.90–7.75 | 6 | 0.1043% |
| HuMet | 11 | 4.79 | 4.20–5.55 | 0 | 0.1252% |
| Bath rest V | 10 | 5.16 | 4.31–6.01 | 0 | 0.1163% |
| Bath rest A | 5 | 6.16 | 5.37–17.11 | 2 | 0.0974% |
| Bath exercise V | 8 | 5.47 | 4.68–6.25 | 0 | 0.1096% |
| Bath exercise A | 8 | 5.67 | 4.95–7.56 | 1 | 0.1057% |

The table permits 3 mg/dL/min, increased per person if required by the five observations. It covers every restricted SUGAR record without an increase. A cap of 2 already excludes 11 of those 23. These are hypothetical constraints. Even the flexible cap is too slow for 5 of the 11 restricted HuMet records when their finer observations are revealed. For all 95 SUGAR profiles without restriction on endpoints the flexible median bounds instead span **6.09–106.73 mg**. The conclusion depends on which profiles and assumptions we consider.

In the restricted SUGAR set the median remained 5.75 mg on lowering the threshold to 171. Raising absolute filtration to 180 yielded 8.62 mg. Changing delay to 0 or 15 minutes yielded 5.78 or 5.67 mg. Raising trace to 0.12% yielded 23.00 mg. The trace in the last column was found by solving for a median, allowing the ordering of people to change. The linear paths in that same subset would require 417 mL/min at the original trace to reach 20 mg, outside the model controls. This **does not** justify resetting the trace to match an unrelated sample. Initial contents, residual volume, actual transport, measurement method, cohort differences and missed peaks are unresolved. No change to the whole-body model follows from this comparison.

## Reproduction

Use the pinned [original workbooks](CHALLENGE_PROTOCOL.md), [two Bath files](CHALLENGE_SITES_PLAN.md) and [three HuMet files](HUMET_PROTOCOL.md) in local directories outside the repository. Dependencies are NumPy, openpyxl, pyreadr with pandas and Node. No source rows are included in the release.

```sh
python -m tools.evidence.sparse_collection_fit "$BOOKS" --check
python -m tools.evidence.sparse_collection_study "$BOOKS" "$HUMET" --check
python -m tools.evidence.sparse_collection_verify "$BOOKS" "$HUMET"
python -m pytest -q tests/test_sparse_collection*.py tests/test_glucose_collection.py
```

The verification reads the SUGAR worksheet XML independently and recomputes the primary comparison including resampling, giving only the actual two, three and five observations to the JavaScript collection engine. Across 3,856 replays including the finer, masked and sensitivity paths, the largest absolute disagreement with the Python calculation was below 10⁻¹⁰ mg. The Python calculation integrates truncated squares in closed form. The browser splits linear segments at each bend and uses Simpson integration. Synthetic tests also compare continuous bounds to a dense time grid. These checks verify implementation.
