# What a common response to plasma history cannot fit

[Plan fixed before this calculation](https://github.com/yj-yu/human-worldmodel/blob/e289f4d53db32c0aa3a3e538c90d2c8239acb694/tools/evidence/RENAL_HISTORY_PROTOCOL.md) · [Where these 50 rates came from](RENAL_TIME.md) · [All optimal errors](renal_history_results.json) · [Exact arithmetic check](renal_history_exact.py) · [Allowing different clock offsets](RENAL_CLOCK.md)

We asked whether giving an otherwise arbitrary shared renal response more plasma history could resolve the large errors in the [transfer experiment](RENAL_TIME.md). **Even an oracle choosing the best common rule after seeing every urinary observation must miss part of the pattern.** Its mean absolute error falls from 4.55 mg/min with contemporaneous plasma alone to 1.75 mg/min with a full hour. This is an in-sample limit under specific assumptions. It cannot predict how well a new participant will fare.

### A conflict visible in two points

Look at minute 10 of panels 3 and 5 in [De Gaetano et al. (2014), Figures 2–4 and Table 1](https://doi.org/10.1371/journal.pone.0086963). All readings here are digitized and converted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Plasma at 10 minutes is interpolated in panel 5. See [the pixel coordinates and attribution](renal_time_pixels.json).

| Quantity | Panel 3 | Panel 5 |
|---|---:|---:|
| Plasma at +10, mmol/L | 11.15 | 12.31 |
| Peak plasma so far, mmol/L | 14.40 | 14.42 |
| Filtration estimate, mL/min | 14.0 | 36.1 |
| Plotted urinary loss, mg/min | 16.50 | 1.44 |
| Loss divided by estimated filtration and 180.156 mg/mmol, mmol/L | 6.54 | 0.22 |

The last row is a rate per unit of **filtrate**. The concentration of urine in a void would require the volume of urine. Over the entire reconstructed history, plasma in panel 3 is lower than in panel 5. At their closest the gap is just 0.018 mmol/L, smaller than plotting uncertainty. Despite the ordering of the input histories, loss per unit filtration is higher in panel 3. The next sections make the role of uncertainty explicit.

## The rule and the limit

Each input `x_i` is a function of age before reading `i` from zero to `W` minutes. We linearly interpolate plasma as in the [earlier experiment](RENAL_TIME.md), assuming a constant prehistory at the time-zero level. This step can use an observation made later than the output being reconstructed. On these piecewise linear histories all extrema of differences occur on the integer grid. The early-jump sensitivity also includes both sides at discontinuities inside the window.

Let `q_i = f(x_i)`. Predicted loss in mg/min is `c_i q_i` where `c_i` is estimated filtration in L/min times 180.156 mg/mmol. Every time and person shares `f`. We assume

- `0 ≤ f(x) ≤ max x` for nonnegative histories,
- `f(x) ≤ f(y)` whenever `x(a) ≤ y(a)` for all ages `a`, and
- absolute changes in `f` cannot exceed `L` times the largest absolute difference between input histories. The primary gain `L` is 1.

This class includes averaging a shared static spill law with slope between zero and one over any common nonnegative distribution of delays in the window. A 60-minute window includes the whole measured record back to onset, with the assumed constant earlier history. With a more general state, subject-dependent timing or rates, errors in the assigned inputs, or variable filtration this set of assumptions can fail. The class also includes rules that do not conserve mass across time. Fitting it supplies a lower bound even for its mass-conserving subset.

**Necessity.** Define `d(i,j) = max(0, max_a [x_i(a) − x_j(a)])`. Take the pointwise maximum of both histories. Order and the gain bound imply `q_i − q_j ≤ L d(i,j)` by comparing this maximum with history j. Include both directions for every pair, across all times. The peak constraint is imposed separately.

**Sufficiency.** This directed distance obeys the triangle inequality. Apply the lower extension in [Mustăţa (2001), Theorem 2](https://doi.org/10.33993/jnaat301-682) with origin zero. An explicit admissible response is

```text
f(x) = max(0, max_i [q_i − L d(x_i,x)]).
```

At `x_j`, the term with `i=j` attains `q_j` and no term is larger. Increasing x cannot reduce any term. Each term is L-Lipschitz in the maximum norm and the finite maximum preserves this property. For `L ≥ 1` no term exceeds `max x` since `d(x_i,x) ≥ max x_i − max x`. With no finite gain limit, retain only inequalities for ordered pairs and extend by taking the largest assigned response among histories below x, or zero if none. This formula also respects the peak constraint.

These conditions give a finite linear program. Minimize the weighted sum of errors `z_i ≥ |c_i q_i − y_i|` for digitized losses `y_i`. Each person carries weight 1/5 divided equally among their points. We solve the problem **on all observations**, so these optima can describe contradictions in the assumptions. They are not test set scores.

### How much information can history supply?

| Memory, min | Shared, gain 1 | Shared, gain 2 | Shared, order and peak only | Separate per panel, gain 1 |
|---|---:|---:|---:|---:|
| 0 | 4.547 | 4.543 | 4.543 | 1.478 |
| 5 | 3.562 | 3.176 | 2.778 | 0.534 |
| 15 | 2.355 | 1.902 | 1.855 | 0.024 |
| 60 | 1.755 | 1.227 | 1.180 | 0.001 |

All entries are minimum training-set MAE in mg/min. Fitting a separate arbitrary function per person effectively memorizes these sparse curves. No separate visit checks whether such differences recur. The common optimum at 60 minutes was 1.771 using only markers read twice, and 1.789 with an early plasma jump. After omitting one panel at a time it varied from 0.719 to 1.978. This is an exploratory analysis on five selected traces with no population interval.

## A lower bound with uncertainty

Move every chart marker by up to two pixels vertically and take envelopes over the calibrated histories and loss readings. Allow filtration to vary within each stated range. We relax the program by using the most favorable endpoints **separately for each constraint**, even if those choices conflict elsewhere. We use `max(0,max_a [x_i^high(a) − x_j^low(a)])` as a ceiling on directed distance and `max x_i^high` as the peak. Each rate can satisfy `c_i^low q_i − y_i^high ≤ z_i` and `y_i^low − c_i^high q_i ≤ z_i`. Every fully consistent assignment satisfies these inequalities. A positive relaxed optimum therefore remains a lower bound.

| Filtration allowance, with 2 pixels | Lower bound on full-history MAE, mg/min | Largest forced sum of errors for a same-minute pair, mg/min |
|---|---:|---:|
| ±0% | 1.315 | 15.068 |
| ±10% | 1.070 | 14.868 |
| ±20% | 0.998 | 14.637 |
| ±30% | 0.915 | 14.360 |

All four strongest pairs are panels 3 and 5 at 10 minutes. With ±30%, the difference of normalized observed losses is at least 4.989 − 0.326 mmol/L. The greatest possible positive gap in input history is 0.2841 mmol/L. With gain one the remaining gap forces a joint error. In general, for ordered indices i and j, subtract the directed input ceiling from `y_i^low / c_i^high − y_j^high / c_j^low`. Multiply the positive part by `min(c_i^high,c_j^low)` to lower bound `z_i + z_j`. With no perturbation the result is 15.941 mg/min. The last table reports rounded values. [The JSON](renal_history_results.json) supplies greater precision.

These are assumed ranges. No probability attaches to them. They leave open the actual course of a rapid plasma peak between draws, uncertainty in the clocks, variation in collection, changes in glomerular filtration and calibration of the plotted loss rates. In particular these findings cannot separate biological differences from measurement or modeling choices. They provide no individual prediction after a meal.

## Independent verification

[The main program](renal_history_study.py) solves each problem with SciPy HiGHS. [The standard-library checker](renal_history_exact.py) reads the original decimal ticks and coordinates as rational numbers. It independently reconstructs both principal bounds and all four uncertainty bounds with [stored primal candidates and multipliers](renal_history_certificate.json).

For each problem write the constraints as `A u ≤ b` and objective as `cᵀu`. Limit the variables to `0 ≤ u ≤ U`, using the per-reading peak for `q` and the larger of the maximum possible predicted and observed rates for `z`. An optimum exists in this box. Every nonnegative `λ` gives the lower bound `−bᵀλ + Σ U_k min(0, c_k + (Aᵀλ)_k)`, even after rounding the multipliers. For an upper bound the checker adjusts the proposed q by its directed extension on the finite set and tests every inequality. The six exact upper and lower bounds differ by less than 10⁻⁹ mg/min. Numerical verification concerns the stated constraints only.

```sh
python tools/evidence/renal_history_exact.py
# To refit, use NumPy and SciPy. The original computation used 2.5.5 and 1.18.1.
python tools/evidence/renal_history_study.py --check
python -m pytest -q tests/test_renal_history.py tests/test_renal_time.py
```
