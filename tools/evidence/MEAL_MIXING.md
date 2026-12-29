# How much does one assumption about mixing buy?

[Exploratory plan in 925f0306](https://github.com/yj-yu/human-worldmodel/blob/925f030696b66a6535813084430bbdd56696d07d/tools/evidence/MEAL_MIXING_PLAN.md) · [Ordered bounds](MEAL_DWELL.md) · [Three records](MEAL_RECONSTRUCTION.md) · [Full results](meal_mixing_results.json) · [Browser](https://yj-yu.github.io/human-worldmodel/#world/jets/dwell)

Consider a virtual unit of meal label reaching a **fixed synthetic specimen**. Its delay D counts bin steps between entry into the effective circulating pool and renal loss. Can the two event histograms tell us whether at least half of that mass spent 15 steps or more in this pool? The margin-only calculation with time ordering left 92 of 96 settings unresolved. A conservative bound under the additional mixing conditions below leaves 12 unresolved. The experiment reuses the [original design](MEAL_DWELL_PROTOCOL.md). It tests a mathematical consequence of a simulator assumption. It cannot establish that people follow the assumption.

## A class of histories with the same two histograms

Use a for entry, b for renal loss and M > 0 for the mass counted on each side. Use the common unit mg. At the start of bin j the stock of older entries is Rⱼ. These quantities are known even without the joint table.

```text
Rⱼ = ∑ᵢ<ⱼ (aᵢ − bᵢ)        ℓⱼ = max(0, bⱼ − Rⱼ)
mⱼ = aⱼ bⱼ / (Rⱼ + aⱼ)   with 0 / 0 interpreted as 0
```

For each j choose a same-bin mass sⱼ in [ℓⱼ, mⱼ]. Allocate bⱼ − sⱼ among all older cohorts **in proportion to their outstanding masses**, skipping any empty stock. Add aⱼ − sⱼ to the remaining stock. Equal totals and nonnegative prefix balances suffice for every such choice. The entry to exit table determined in this way is P. Let Q be the table obtained by using m throughout. Q maximizes joint entropy subject to the two histograms and time ordering. This application assumes that new entries have at most the current loss probability of earlier stock, and that subsequent losses treat all the surviving cohorts alike. [The reconstruction note](MEAL_RECONSTRUCTION.md) derives these restrictions for the simulation. Many other histories consistent with the histograms are excluded. The relaxation also permits some choices unavailable to the detailed model.

## An exact difference and a conservative interval

Write T_P(d) for the share with D ≥ d under P. Write TV for half the absolute cell differences summed over a probability table or a probability vector. All probabilities below divide mg by M. Use the same normalization for expectations.

```text
E = ∑ⱼ (mⱼ − sⱼ) / M                 B = ∑ⱼ (mⱼ − ℓⱼ) / M
0 ≤ E ≤ B
sup_d |T_P(d) − T_Q(d)| = T_P(1) − T_Q(1) = E
E ≤ TV(delay laws) ≤ TV(joint laws) ≤ 2E
𝔼_P[f(D)] ≤ 𝔼_Q[f(D)] for every convex f
```

The delay laws have equal means fixed by the marginals. The last inequality is convex order. It allows individual threshold differences to change sign. Let L and U be the [sharp extremes over all chronological assignments](MEAL_DWELL.md). With only a and b, a conservative interval for T_P(d) under the extra restrictions is

```text
[max(L(d), T_Q(d) − B), min(U(d), T_Q(d) + B)].
```

The radius B is attained at d = 1 by s = ℓ, simultaneously for every bin. The interval need not be tight for a given d. It describes structural uncertainty with exact inputs. There is no sampling confidence level.

### Proof by exchanging two exit bins

Increase a single diagonal entry sⱼ by e > 0 toward mⱼ. No earlier assignment changes. All subsequent R values, common older-cohort loss fractions and other diagonal entries stay fixed. At j, e less mass from older cohorts leaves and e less mass from the new cohort is carried forward. Both are feasible since e ≤ bⱼ − sⱼ and e ≤ aⱼ − sⱼ. Positive e requires earlier stock, positive carry at j and some later exit.

Let wᵢ be the shares of the opening stock by entry i < j. Let vₖ be the common later exit fractions for a unit that survives j, over k > j. They each sum to one because the last balance is zero. All of the change can be written as exchanges of weight e wᵢ vₖ.

| Removed mass from | Added mass to | Old delays | New delays |
| --- | --- | --- | --- |
| (i, j) and (j, k) | (j, j) and (i, k) | x = j − i, y = k − j | 0, x + y |

For any threshold d, the change in the sum of its two indicators is −1, 0 or 1. At d = 1 it is always −1. Each exchange therefore changes every tail by at most its weight divided by M, with equality and a common sign at d = 1. The joint TV cost is at most twice that amount. Summing over all exchanges and then over j proves the upper bounds and the exact tail difference. Aggregation by delay contracts TV. The event D ≥ 1 gives its lower bound.

For a convex function, the chords between 0 and x+y give f(x) + f(y) ≤ f(0) + f(x+y). Summation proves the convex-order comparison. The argument does not require nonempty intermediate bins except at a changed diagonal.

**The factor of two is attained.** Put one unit in each of (0, 1) and (1, 2). Q puts half a unit in each of (0, 1), (0, 2), (1, 1) and (1, 2). Now E = B = ¼, both TV distances are ½, and the tail differences P minus Q are +¼ at d = 1 and −¼ at d = 2.

**Failure if loss depends on age.** Put one unit in each of (0, 3) and (1, 2). All feasible diagonals are zero and B = 0. Q gives T_Q(3) = ¼. The observed share is ½. Even the half-share decision changes although both histograms and all same-bin masses agree. The older entries in the example do not share the same loss probability at step 2.

## Results on the reused design

The following counts use one-minute bins. Each setting is a simulation condition. The 72 lower-dose settings omit all 300 g extrapolations. The 5 and 30 step results are secondary. Widths are across-setting medians in percentage points. Use the [JSON file](meal_mixing_results.json) for the full ranges and the 5, 15 and 30 minute aggregation checks.

| Settings | Steps | Ambiguous with order alone | At least half with interval | Below half with interval | Still ambiguous | Median width, order → interval |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All 96 | 5 | 96 | 96 | 0 | 0 | 70.57 → 11.81 |
| All 96 | 15 | 92 | 14 | 70 | 12 | 71.09 → 11.81 |
| All 96 | 30 | 26 | 0 | 92 | 4 | 37.24 → 9.36 |
| 72 at 30–120 g | 5 | 72 | 72 | 0 | 0 | 71.71 → 10.68 |
| 72 at 30–120 g | 15 | 72 | 14 | 46 | 12 | 79.03 → 10.68 |
| 72 at 30–120 g | 30 | 26 | 0 | 68 | 4 | 43.28 → 8.90 |

| Example | Ordered range at 15 steps | Q | Additional mixing conditions | Original simulation |
| --- | ---: | ---: | ---: | ---: |
| 75 g, 120 min wait | 17.05–97.51% | 60.42% | 57.29–63.55% | 60.70% |
| 300 g, 60 min wait | 7.57–73.66% | 33.55% | 27.03–40.08% | 33.21% |

For the full one-minute grid, B ranged from 1.90 to 8.25 percentage points with median 5.90. E ranged from 0.92 to 3.71 with median 2.68. Median joint and delay TV were 0.03224 and 0.03094. No interval excluded the model and no decisive interval changed its classification. A difference of 15 indices can include a physical delay shorter or longer than 15 minutes. The simulated, recovery-conditioned histograms would not ordinarily be observed, even if concentrations and collection times were measured.

The [threshold-specific follow-up](MEAL_WINDOWS.md) constructs both extremes under these assumptions. It separates the role of proportional loss among older cohorts from the restriction on new arrivals.

## Reproduction

```sh
PYTHONPATH=src:. python -m pytest tests/test_meal_mixing.py -q
python -m tools.evidence.meal_mixing --csv mixing.csv
```

The checker uses Node and NumPy. It includes 96 whole meals and two partial meals as controls. It evaluates every integer tail and every positive-part function (D − k)₊ on each of four grids. The largest residual in the exact tail equality was 5.35 × 10⁻¹⁶ or less. The largest excess in the convex comparison and the mean discrepancy were below 2 × 10⁻¹⁴ steps. The tests also enumerate small constructed examples with ties and empty stocks, and include the failure above. This is an exploratory result from an openly versioned protocol without external registration or independent physiological validation.
