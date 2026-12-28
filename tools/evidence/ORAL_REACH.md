# Can changing turnover rescue the shape of an oral glucose tracer curve?

A constant multiplier cannot account for the full discrepancy in [the first replay](ORAL_LABEL.md). We then let the multiplier vary freely **between** visits and let hidden replacement vary every minute. The median unavoidable maximum error across 36 visits was still 13.54% of each visit's highest observed enrichment. This is the distance to a particular family of curves. It is not a calibrated diagnostic, an error bar on the assay, a conclusion about an individual or a forecast.

This exploratory analysis uses the same [Edinburgh et al. public archive](https://doi.org/10.15125/bath-00608) (University of Bath, 2019, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), [paper](https://doi.org/10.1152/ajpendo.00163.2018), visits and transforms as the [plasma comparison](ORAL_LABEL.md). Its [extension plan](https://github.com/yj-yu/human-worldmodel/blob/d358582c85facdaa7e54cc7750860c0b9a0b9527/tools/evidence/ORAL_REACH_PLAN.md) followed the initial scores and preceded these optimizations. Only the aggregate derivatives below and [summary file](oral_reach_summary.json) are retained.

## What can vary

Hold the simulated body, dose, onset, absorption, effective space and glucose fixed. Mark only the drink given at the oral test. Exchange unmarked input for perfectly mixed loss in equal amounts. Each minute can have **any** rate between 0 and 5 mg/kg/min, independently of every other minute. Give each visit its own arbitrary positive measurement gain `C`, fixed over time. This even allows gains above the nominal drink enrichment. Recovering the trajectory under this concession cannot validate an assay conversion.

Within each minute the fraction evolves as `f' = h f + b`. Both coefficients are positive in this experiment and decrease with exchange. Indeed, with `I` input, `k` the integral of inverse mass and `L` the marked supply, `h = exp(−I k)` and `b = L ∫₀ᵏ exp(−I u) du`. Adding positive input decreases both without changing `k` or `L`. All intermediate outputs between endpoints are attained by continuity. Over a block of minutes, the minimum and maximum occur at the two constant endpoints. Intermediate results are again attained, even by a constant within-block rate.

## Earliest and latest center

For times `t = 10, 20, …, 120` min compare `Σ t f(t) / Σ f(t)` with the same quantity from the recorded series. A positive constant gain cancels. This measures the center of mass of the *sampled values*. There is no interpolation, peak selection or integral correction.

At the smallest achievable center `c` the minimum of `Σ (t − c) f(t)` is zero. Work backward one minute at a time. Start with a zero future coefficient and add the current weight `t − c` at observation times. For a positive coefficient, minimize the affine contribution with maximum exchange, independently of the incoming nonnegative fraction. For a negative coefficient, choose zero exchange. The resulting optimal future value is still affine, and the coefficient passed backward is multiplied by a positive retention. Once it becomes negative while stepping backward it cannot become positive again because all remaining weights are nonpositive. Hence in chronological order a minimum has zero exchange followed by maximum exchange, with at most one switch. For the maximum use the opposite order. Trying the 121 possible switch boundaries in each direction gives both extrema without discretizing rate.

| Visit | Earliest center (min) | Latest (min) | Earlier visits / 12 | Later visits / 12 | Center of observed mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| Breakfast, rest | 73.204 | 81.375 | 7 | 0 | 72.438 |
| Fasted, exercise | 72.645 | 81.220 | 5 | 0 | 72.744 |
| Breakfast, exercise | 73.140 | 81.333 | 9 | 0 | 71.433 |

The extrema switch at minute 60 here. This timing is an optimization result, not an inferred change in physiology. The earlier count falls from 34 of 36 on the original constant grid to 21 with arbitrary minute rates. The center of the average curve need not equal the average of individual centers.

## Sharp distance to a feasible curve

Let `yⱼ` be the recorded points and `xⱼ = C fⱼ` a latent feasible response. Seek the smallest `e` such that `|xⱼ − yⱼ| ≤ e` at all 12 times. Time zero stays exactly zero. Across any earlier and later pair `i < j`, compose the largest and smallest responses to obtain

`cᵢⱼ xᵢ + dᵢⱼ C ≤ xⱼ ≤ aᵢⱼ xᵢ + bᵢⱼ C`.

Here `a, b` use zero exchange, `c, d` use maximum exchange. Set `δᵢ` to zero at time zero and one elsewhere. These pairs require a common gain in all intervals

`[ (yⱼ − aᵢⱼ yᵢ − (1 + aᵢⱼ δᵢ)e) / bᵢⱼ , (yⱼ − cᵢⱼ yᵢ + (1 + cᵢⱼ δᵢ)e) / dᵢⱼ ]`.

They also suffice. Given a gain, propagate the reachable interval from the preceding sample and intersect with the current observation band. Its lower endpoint is the maximum of all previous lower bands propagated with minimum response, including the origin. The upper endpoint is the corresponding minimum using maximum response. At each step, nonempty intersection requires only that the current upper band reach the propagated lower endpoint and conversely. Expanding those two inequalities gives the displayed constraints for every previous sample. All minute maps are continuous, so backtracking yields an attainable witness.

Write each lower bound as `Lᵢ − pᵢ e`, including zero, and each upper bound as `Uⱼ + qⱼ e`. The minimum discrepancy is `max(0, maxᵢⱼ (Lᵢ − Uⱼ)/(pᵢ + qⱼ))`. The gain is positive for the strictly positive post-dose series here. The code checks a feasible path and reports the binding pairs for the mean curves. This construction assumes positive block gains. It would require explicit handling of zero-input blocks to apply to a different time window.

## Results

Reported quantities are percentages of each visit's observed maximum. Entries are median [min, max] and strict counts above three illustrative percentages. There is no assumed clinical or instrument tolerance. The 36 visits came from 12 men.

| Histories | Minute-specific rate | Above 5 / 10 / 20% | Best of 101 constants | Above 5 / 10 / 20% |
| --- | ---: | ---: | ---: | ---: |
| Breakfast, rest | 13.54 [5.30, 21.60] | 12 / 10 / 1 | 14.68 [8.43, 22.66] | 12 / 10 / 1 |
| Fasted, exercise | 11.14 [5.32, 19.67] | 12 / 7 / 0 | 13.27 [6.46, 21.00] | 12 / 10 / 2 |
| Breakfast, exercise | 16.90 [5.69, 24.08] | 12 / 9 / 4 | 18.16 [9.74, 25.38] | 12 / 11 / 5 |
| All | 13.54 [5.30, 24.08] | 36 / 26 / 5 | 14.68 [6.46, 25.38] | 36 / 31 / 8 |

| Observed group mean | Minute-specific | Constant grid | Binding pairs, minutes |
| --- | ---: | ---: | --- |
| Breakfast, rest | 13.92% | 15.08% | 0→10 and 10→110 |
| Fasted, exercise | 12.98% | 14.40% | 0→10 and 10→90 |
| Breakfast, exercise | 16.45% | 17.71% | 0→10 and 10→110 |

The common tension is the early rise versus the subsequent trajectory. Increasing gain to reach the ten-minute group mean conflicts with the later readings even at maximal dilution. Granting additional turnover flexibility cannot remove this within the assumed class. Candidate explanations include timing, transfer between spaces, fixed group inputs, absorption, measurement transformations and noise. They are not distinguishable from this check. Fitting one gain to each visit's complete future curve would be leakage for prospective use. No model parameters change.

A [later conditional analysis](ORAL_FRONTIER.md) asks how closely the later group means can be matched if the ten-minute mean has a tighter tolerance.

## Independent check

[Small synthetic problems](../../tests/test_oral_reach.py) enumerate up to three rate choices at each of eight steps, exercise arbitrary gains and compare constrained and unconstrained cases. A separate [minute-level linear program](oral_reach_lp.py) uses 120 state variables, a free nonnegative gain and a discrepancy variable. It has two endpoint inequalities at each minute. For the center problems normalize the sum of the 12 latent samples to one. For the distance problems put symmetric bands around the observations. All six center extrema and all 39 discrepancies agreed within `10⁻⁷` in their own units (largest absolute numerical difference `4.3 × 10⁻¹⁴`).

Use the two public files and environment in [the first replay](ORAL_LABEL.md#reproduction). SciPy 1.18.1 is needed only for the independent LP.

```sh
python tools/evidence/oral_reach.py /path/to/files --check
python tools/evidence/oral_reach_lp.py /path/to/files
pytest -q tests/test_oral_reach.py
```
