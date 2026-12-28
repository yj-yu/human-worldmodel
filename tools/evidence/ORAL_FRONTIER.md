# What if the ten-minute mean matched exactly?

After seeing the [limits on oral enrichment shape](ORAL_REACH.md), we asked how much later error would be unavoidable if the first post-dose mean were fixed more tightly. The question, construction and numerical checks are retrospective. Only three previously released [group means](oral_reach_summary.json) rounded to nine decimals were used. No new subjects or individual rows entered this analysis. The data come from Edinburgh et al., University of Bath, [release 608](https://doi.org/10.15125/bath-00608), 2019, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We reuse those means to compute error bounds and feasible trajectories.

## A conditional bound

Keep the same inputs, timing, positive constant gain and independent unmarked replacement between 0 and 5 mg/kg/min each minute. Let `xⱼ` denote a model signal in plasma mole percent excess (MPE), in percentage points. Let `yⱼ` be the mean reading at the same time. Subscript 1 is the first reading at 10 min. Permit an absolute error of at most `s` there. The objective is to minimize the largest absolute error at the **eleven later** samples. This does not represent an experiment in which the first reading is known and later values are held out.

At zero replacement, the largest possible fraction at ten minutes is `b`. To reach `x₁` requires gain `C ≥ x₁ / b`. The minimum response after that reading is given by the maximum replacement maps `xⱼ ≥ cⱼ x₁ + dⱼ C`. Consequently

`xⱼ ≥ kⱼ (y₁ − s)` where `kⱼ = cⱼ + dⱼ / b`.

Both bounds are attained simultaneously by using zero replacement through minute 10, gain `(y₁ − s)/b` and maximum replacement thereafter. For any one history, this lower inequality also holds after averaging over different positive gains and exchange paths, **if the simulated input and transfer maps are identical across subjects**. It need not hold for different physical days, absorption curves or observation maps.

Set `Dⱼ(s) = kⱼ (y₁ − s) − yⱼ`. Each later excess forces a maximum absolute error of at least `Dⱼ(s)`. When one tolerance is used at every time, it must be at least `s* = maxⱼ Dⱼ(0)/(1 + kⱼ)`. In these three mean series `0 < s* < y₁` and the endpoint check `minⱼ Dⱼ(s*) ≥ −s*` passes. Therefore the joint lower path is optimal for every `0 ≤ s ≤ s*`. As s decreases, all its residuals increase. Thus the worst undershoot stays at most `s*`, and the worst overshoot stays at least `s*`. The sharp later maximum is exactly `maxⱼ Dⱼ(s)`. It is piecewise linear. The [implementation](oral_frontier.py) refuses curves that fail the endpoint check. It makes no assertion about larger tolerances.

## Group means

Entries show the smallest possible maximum error at 20–120 min, in MPE percentage points, with the time at which it occurs. The middle column permits half the balanced tolerance at ten minutes.

| History | Exact 10 min | Halfway | Balanced |
| --- | ---: | ---: | ---: |
| Breakfast and rest | 4.401 at 110 | 2.473 at 110 | 0.545 at 110 |
| Fasting and exercise | 3.818 at 110 | 2.167 at 90 | 0.526 at 90 |
| Breakfast and exercise | 5.444 at 110 | 3.071 at 110 | 0.698 at 110 |

[Aggregate results](oral_frontier_summary.json) include the scale needed under each condition, the attainable path and the lower ratios. The very large scales allowed here are algebraic options. None are recommended as dose conversions. The maximum error over a group mean and the median of visit-specific maxima answer different questions. Sampling noise, transformation of the reported enrichment, absorption and interindividual variation remain unresolved. No inference about meal-specific urinary glucose follows from these plasma data.

## Reproduction

With the [original replay environment](ORAL_LABEL.md#reproduction), Node and NumPy, run the first and third commands. Add SciPy 1.18.1 for the second. The second uses a separate minute-by-minute linear program with the first reading given its own hard constraint. Across 21 tolerances per history, the 63 discrepancies were below 10⁻⁷ percentage points. The endpoint argument covers the intervening tolerances.

```sh
python tools/evidence/oral_frontier.py --check
python tools/evidence/oral_frontier.py --check --lp
pytest -q tests/test_oral_frontier.py
```
