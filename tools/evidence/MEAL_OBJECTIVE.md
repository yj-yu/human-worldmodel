# How much should a world model retain from each earlier action?

[Post hoc analysis plan](https://github.com/yj-yu/human-worldmodel/blob/58567a13a3f8b277f71d2aa6e97455112f329b14/tools/evidence/MEAL_OBJECTIVE_PROTOCOL.md) · [Results](meal_objective_results.json) · [Estimator](meal_objective.py) · [Earlier objectives](MEAL_REPEATS.md) · [Reproduce](#reproduce)

We changed **only the training loss** of a one-parameter forecast. On the same seven foods, minimizing meal error retained 50.88% of an earlier deviation from the group mean. Minimizing the error of differences retained 23.16%. Transferring the two rules to a study with later breakfasts and a different sensor for scoring, the higher retention reduced single-meal error by 3.97 mg/dL and increased difference error by 1.14 mg/dL. The latter change had an interval from −0.22 to +2.64. Both changes occurred together in 11/32 people.

We chose this analysis **after** observing the earlier studies. The control means, Copy scores and signs of the original changes were known. Our follow-up has no new cohort. Its limits on generalization matter for the [world-model roadmap](../../docs/17-action-world-model.md).

## The two fits

An estimate is the other-person recipe mean plus λ times the person's earlier deviation for that recipe. A single λ applies across all individuals, recipes and times. For two eligible foods predicted in the same person and time after eating, write `e_A, e_B` for the forecast errors.

- **Meal loss L** is the mean of the two absolute errors.
- **Difference loss D** is the absolute error of the predicted difference, `|e_B − e_A|`.
- **R** is the smaller absolute error when both errors have the same sign, zero otherwise. It describes how far the interval between the errors misses zero.

Then `L = D/2 + R` exactly. If the errors have opposite signs, their magnitudes sum to D. If they have the same sign, their magnitudes sum to D plus twice the smaller magnitude. This identity also holds after averaging. It has no physiological assumptions.

Every term for fitting L or D has the form `w |α + λ β|`. Terms with zero slope are constant. The left weighted median of `−α/β` with weights `w |β|`, clipped to [0, 1], minimizes the combined loss. We checked against direct bounded minimization. Both fits use all of the same training pairs with the same person weights. They differ in what counts as error.

We used the [earlier repetition design](MEAL_REPEATS_PROTOCOL.md), including the −15, −10 and −5 min median baseline, eight quarter-hour changes and source-to-target repetition labels. Those labels do not establish chronology. In Wu each person's training reference excludes them, and each evaluation uses a second, outer exclusion from the full fit. At evaluation the meal fits ranged from 46.89 to 52.46% and the difference fits from 19.77 to 25.20%. The overlapping rice subset uses each person's outer Wu coefficient. The Hall panel uses full Wu coefficients and local means. In [CGMacros](DUAL_CGM_PROTOCOL.md) we use those same full coefficients, other people's first meal averages and the recorded order. Both history devices are equally weighted in loss.

## What happens to a repeated meal comparison?

| Evaluation | People / pairs | Meal MAE, L fit | Meal MAE, D fit | Difference MAE, L fit | Difference MAE, D fit | Mean¹ | Copy¹ |
|---|---:|---:|---:|---:|---:|---:|---:|
| Wu, nested | 36 / 278 | 15.57 | 16.46 | 20.72 | 20.04 | 20.52 | 24.76 |
| Rice subset | 16 / 39 | 17.61 | 19.10 | 21.63 | 19.94 | 19.61 | 27.30 |
| Hall | 16 / 24 | 15.03 | 15.87 | 19.37 | 20.12 | 21.66 | 23.27 |
| CGMacros, same sensor | 32 / 90 | 26.39 | 31.80 | 30.46 | 29.74 | 30.13 | 34.85 |
| **CGMacros, switched** | **32 / 90** | **28.59** | **32.56** | **31.27** | **30.13** | **30.13** | **35.99** |

¹ Difference MAE for fixed weights 0 and 1. Units are mg/dL. The same episode can enter several pairs. All tables give each person one vote, each pair within a person one vote, and each time within a pair one vote. See the [full JSON](meal_objective_results.json) for all errors, zero predictions, comparisons with the group mean, the earlier regularized fit and R.

| L fit minus D fit | Change in meal MAE [95%] | Change in difference MAE [95%] | Meal down and difference up |
|---|---:|---:|---:|
| Wu | −0.88 [−1.78, −0.12] | +0.68 [−0.15, +1.43] | 11/36 |
| Rice subset | −1.49 [−3.63, +0.42] | +1.69 [+0.12, +3.21] | 7/16 |
| Hall | −0.84 [−2.27, +0.50] | −0.75 [−2.60, +0.69] | 3/16 |
| Same sensor | −5.41 [−7.36, −3.57] | +0.72 [−0.63, +2.21] | 12/32 |
| **Switched** | **−3.97 [−5.99, −2.10]** | **+1.14 [−0.22, +2.64]** | **11/32** |

Limits above are 2.5th and 97.5th percentiles of 10,000 paired resamples of people with predictions fixed. The **main new comparison** is the switched difference. Thirteen people improved that difference using the L fit and 19 worsened. The meal got better for 24/32. Omitting each training ID in turn gave +0.91 to +1.22 for the switched difference change. Rebuilding the reference after dropping each CGMacros file gave +0.84 to +1.45. Deleting one person locally is a smaller perturbation than drawing a full new set of people.

For that same switched difference, the D fit exceeded the group mean's error by only 0.00095 mg/dL (−1.13 to +1.20). Hall's point estimates favored the L fit on both endpoints. There is no clear general improvement in choosing between meals.

## Copy versus group means

Here we compare two fixed rules. This is where the stronger reversal of average errors occurs. The last column counts people with **both** changes individually.

| Copy minus mean | ΔD/2 | ΔR | ΔL | L down | D up | Both |
|---|---:|---:|---:|---:|---:|---:|
| Wu | +2.12 | −2.66 | −0.53 | 15/36 | 30/36 | 10/36 |
| Rice subset | +3.85 | −6.00 | −2.16 | 9/16 | 14/16 | 8/16 |
| Hall | +0.80 | −1.26 | −0.46 | 8/16 | 11/16 | 4/16 |
| Same sensor | +2.36 | −15.92 | −13.56 | 26/32 | 21/32 | 15/32 |
| Switched | +2.93 | −11.57 | −8.64 | 21/32 | 20/32 | 9/32 |

Each row satisfies the exact identity before rounding. For the switched test the meal benefit is explained arithmetically by the reduction in R. Copying can align both estimates to a shared rise. R also responds to noise, context and sensor behavior. It cannot isolate a personal trait.

### Rebuild references in every draw

We assigned every ID a positive exponential weight 10,000 times per panel. The held-out ID remains excluded from its own references. Within a draw the weights of the other people rebuild the recipe means, including people with insufficient target pairs. The same weights apply to the eligible participants' paired losses. We keep all their foods, time points and devices together.

| 95% reweighting range | ΔL | ΔD |
|---|---:|---:|
| Wu | −4.37 to +1.69 | +0.78 to +6.26 |
| Rice subset | −9.35 to +2.94 | +1.34 to +12.67 |
| Hall | −4.99 to +2.61 | −2.77 to +4.48 |
| Same sensor | −21.75 to −7.87 | −0.03 to +8.74 |
| Switched | −16.55 to −3.18 | +1.20 to +9.84 |

The ranges describe perturbations of the observed panels. The smaller Stanford meal differences can reverse sign. CGMacros ordering is almost fixed, the released signals were processed, and observation errors may be correlated across devices. Wu and Hall are both associated with Stanford and overlap is unknown. The rows cannot be counted as five replications. No test captures uncertainty over new menus or identifies a treatment effect.

## Reproduce

With the same external files as [the repetition study](MEAL_REPEATS.md#reproduce) and [CGMacros](DUAL_CGM.md#reproduce), run the following using Python 3.12, NumPy 2.5.5, SciPy 1.18.1 and Node 24.

```sh
python tools/evidence/meal_objective_study.py "$WU" "$HALL" "$CGMACROS" --check
python -m pytest tests/test_meal_objective.py
```

`--write` rebuilds the aggregate JSON. The [checks](meal_objective_verify.py) use scalar optimization, independent loops for reweighted fits, direct comparison with prior reports and 360 in-memory browser predictions against Python. The [tests](../../tests/test_meal_objective.py) also change a participant's own held-out outcomes, test ties and bounds and check that weight normalization cannot change the result. The full rules and seeds are in the [protocol](MEAL_OBJECTIVE_PROTOCOL.md).

**Sources.** [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2), [Stanford downloads](https://cgmdb.stanford.edu/data/). [Hall et al., S6](https://doi.org/10.1371/journal.pbio.2005143.s015), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Gutierrez-Osuna, Kerr, Mortazavi and Das, [CGMacros v1.0.0](https://doi.org/10.13026/3z8q-x658), [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Noncommercial research. We selected windows, calculated glucose changes, fitted forecasting rules and computed aggregate losses. Original license terms apply to sources and adaptations. No participant data or site templates are released.
