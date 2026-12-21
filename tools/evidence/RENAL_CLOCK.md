# Can different sampling times explain the failure of a shared renal rule?

[Question and analysis plan](https://github.com/yj-yu/human-worldmodel/blob/a0e8e36eb7abf5449a34b972818c62097d454a78/tools/evidence/RENAL_CLOCK_PROTOCOL.md) · [Definition of the shared rule](RENAL_HISTORY.md) · [Five IV profiles](RENAL_TIME.md) · [Predictions for all 50 rates](renal_clock_results.json) · [Exact certificate](renal_clock_pairs.json)

**Clock alignment can absorb part of the discrepancy in these curves.** We allowed one constant extra lag per person, between 0 and 1 min. The best in-sample mean absolute error (MAE) fell from 1.755 to 1.223 mg/min, a reduction of 30.3%. Allowing 5 min gave 1.209. All urinary outcomes were used to find these minima. The reduction cannot be interpreted as an improvement on an unseen participant.

The inputs are digitized graph readings from [De Gaetano et al. (2014)](https://doi.org/10.1371/journal.pone.0086963), Figures 2–4 and filtration estimates from Table 1. We converted and reanalyzed these under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Glucose was injected, and urine sampled near the catheter at five-minute intervals. The offsets below are a sensitivity analysis. No participant is known to have an incorrect recording time.

## Results

Let H be the largest permitted extra delay. For a urinary loss rate at minute t, use the panel's linearly interpolated plasma history ending at t − δ with the same δ ∈ [0,H] for all its readings. Where needed we hold pre-injection plasma fixed at its minute-zero level. Retain a 60-minute history, unit gain, monotonicity, scaling by estimated filtration and weighting each person equally.

| H, min | Minimum MAE, mg/min | MAE if every panel is shifted by H | Lower bound with extra uncertainty |
| ---: | ---: | ---: | ---: |
| 0 | 1.75485 | 1.75485 | 0.91468 |
| 0.25 | 1.51010 | 1.75485 | 0.74497 |
| 0.5 | 1.24051 | 1.75485 | 0.73047 |
| 1 | 1.22346 | 1.75485 | 0.73047 |
| 2 | 1.22346 | 1.96540 | 0.71443 |
| 5 | 1.20861 | 2.83686 | 0.65995 |

The second column contains solutions to the **continuous** timing problem. The last column is an optimistic relaxation with an additional ±2 vertical pixels and ±30% on estimated filtration. This allows mutually inconsistent endpoints in different inequalities. These ranges have no statistical coverage interpretation. We used continuous linear interpolation in every row. Nothing in this test bounds unknown plasma peaks between measurements or changes in urine production.

Two examples attain the same minimum at H = 1. In panel order, use delays of (15, 0, 0, 45, 45) seconds or (15, 37.5, 0, 45, 45) seconds. We found these simple examples after solving the optimization. For H = 5 one solution uses (1, 0, 3, 0, 1) minutes. The lower bound at H = 2 and the realizable fit at H = 0.75 coincide. By nesting, the optimum is constant throughout that interval. Likewise the optimum for H between 3 and 5 equals the one at 5.

At H = 1 a solution fits panels 1, 4 and 5 exactly. Its errors average 0.905 mg/min in panel 2 and 5.212 in panel 3. An unconstrained separate function per panel with no offset obtains 0.00132 mg/min on these same curves. Individual rules have enough flexibility to interpolate almost all readings. Testing persistence requires a second visit.

## Why 13 pairs suffice at one minute

Use the [previous construction](RENAL_HISTORY.md). Let c denote estimated filtration in L/min times 180.156 mg/mmol, y the digitized loss rate in mg/min and w the reading's weight. Let q be a response in mmol/L per unit filtrate. Define D as the largest positive gap between two plasma histories at a matched age, maximized over the allowed relative clock shifts. Necessarily qᵢ − qⱼ ≤ D. By the triangle inequality, the contribution of the two readings to MAE is at least

```text
min(wᵢ cᵢ, wⱼ cⱼ) × max(0, yᵢ / cᵢ − yⱼ / cⱼ − D).
```

At H = 1, D can be evaluated using three alignments, (0,0), (1,0) and (0,1). A common delay removes recent information from both inputs while adding only constant prehistory. For a relative shift within one minute, the maximum gap over the common-age grid is a convex function of the shift, as proved below.

For example, compare panel 3 at +10 and panel 4 at +20. Here y/c is 6.5422 versus 0.1048 mmol/L and D is at most 0.7209 mmol/L. Even the best alignment leaves at least 0.2403 mg/min of **weighted contribution to the full MAE** from these two readings. The following sets use 26 distinct readings.

| First panel | Times in first, min | Second panel | Second time | Pairs | Sum of required contributions, mg/min |
| ---: | --- | ---: | --- | ---: | ---: |
| 2 | 5, 10 | 5 | first + 5 | 2 | 0.181002 |
| 3 | 5, 10, 15 | 4 | first + 10 | 3 | 0.522693 |
| 3 | 20 to 55 in steps of 5 | 1 | first + 5 | 8 | 0.519762 |
| | | | **Total** | **13** | **1.223457** |

Summing is valid because no observation appears twice. The feasible fit above attains the sum to better than 10⁻⁸ mg/min. We located the pairs by examining nonzero dual coefficients. Their verification needs no linear programming. The earlier two-point comparison between panels 3 and 5 used aligned minutes. These new bounds allow mismatched minutes because the assumed shared response does not use absolute time from the injection.

## Computing and checking continuous bounds

1. A common additional delay cannot improve any feasible response. Removing the smallest delay from all profiles only increases the allowable directed distances and peak bounds. Each curve is constant from time zero into the past. Therefore one coordinate can be set to zero.
2. For H ≤ 1 min, sort the remaining offsets. Each ordering describes a simplex with vertices whose coordinates are either zero or H. The order of all translated knots and the set inside the window stay fixed in its interior. At a window endpoint, or a knot of either curve, the value of a difference is affine on the simplex. The extrema occur at these points. Values extend to the closed faces by continuity. The maximum of these affine functions is convex. Its value anywhere on the simplex is at most the same barycentric mixture of the vertex bounds.
3. [The LP](renal_clock_lp.py) allows these upper mixtures in the peak and pair inequalities, with common barycentric weights. This yields a lower bound. We compute a feasible upper bound with the actual shifted histories at a trial offset vector. [The search](renal_clock_search.py) covers 120 initial simplices and bisects a longest edge when the best two bounds differ. We tightened the stopping tolerance from 0.005 in the plan to 10⁻⁶ after inspecting the first gap. The primary conclusion also follows from the 13 pairs alone.
4. At all H, order each person's delay relative to the rest. For each pair remove the common part of the two delays and let the remaining one vary independently in [0,H]. The direction follows that ordering. Within each unit interval the same convexity argument applies. Check the two endpoints and all intervening integers. For H = 2 and 5 this coarser relaxation suffices. The corresponding upper bounds are attained by the examples above. A separate set of directed pairs can be used for each of 120 orderings.
5. [The exact checker](renal_clock_exact.py) reads the graph coordinates as rational numbers. For uncertain values replace the two ratios by yᵢˡᵒʷ/cᵢʰⁱᵍʰ and yⱼʰⁱᵍʰ/cⱼˡᵒʷ. Use cᵢʰⁱᵍʰ and cⱼˡᵒʷ in the prefactor and upper and lower plasma envelopes in D. For overlapping pairs the summed coefficients on every absolute error must remain within its original weight. The checker tests that budget before adding terms. Its rational pair bounds match the aligned optima for H = 1, 2 and 5. At H = 0.25 and 0.5 it confirms looser pair bounds and the feasible fits. The sharper minima for those two rows rely on numerical subdivision.
6. For the upper bounds the checker independently computes all translated histories on a common rational grid. It projects rounded q onto feasible values with the directed extension, checks every inequality and computes the exact MAE. These checks concern the digitized data and model family. They do not certify the physiological assumptions.

```sh
python tools/evidence/renal_clock_exact.py
# Optional refit uses NumPy 2.5.5 and SciPy 1.18.1.
python tools/evidence/renal_clock_study.py --check
python -m pytest -q tests/test_renal_clock.py tests/test_renal_history.py tests/test_renal_time.py
```

## Takeaway for training

A model that learns subject embeddings may silently learn clock alignment. Compare a shared response, a visit-specific timing adjustment obtained from independently logged clocks, a persistent person state, and both together. Estimate the person state only on earlier visits. Retain the pre-update predictions, actual sample start and end, volume and glucose mass. A new person's time adjustment cannot be chosen using their held-out urine measurements. This dataset cannot support that experiment.
