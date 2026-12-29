# How much time elapsed in the circulating pool?

[Analysis plan at 4211b28e](https://github.com/yj-yu/human-worldmodel/blob/4211b28eb85a1948dc7a0505dc5f6bc35a29eecb/tools/evidence/MEAL_CONTINUOUS_PLAN.md) · [Results](meal_continuous_results.json) · [Interactive comparison](https://yj-yu.github.io/human-worldmodel/#world/jets/dwell) · [3D view](https://yj-yu.github.io/human-worldmodel/#world/jets/body)

In the simulated 75 g meal, **59.61%** of the recovered meal label spent at least 15 minutes in the effective glucose pool. Counting 15 changes of the minute index gives **60.70%**. Both numbers use the same 3.2830 mg from the same specimen. The difference comes from within-minute timing.

The [previous analysis](MEAL_ELAPSED.md) reported six settings where even the complete minute table permitted both answers to the half-share question. All six have shares just above half under the simulator's actual flows. This is an exploratory calculation on previously analyzed, synthetic trajectories. The plan was committed before running the extension. The earlier outcomes, including the six cases, were known. There was no external registration.

## Question and scope

Follow a randomly chosen unit of meal label recovered in the pinned specimen. Time starts on entry into the circulating pool and ends at renal removal. Digestion, downstream travel and bladder storage are excluded from this duration. Urinary transport and earlier emptying still affect **which** units reach this specimen.

The [model pool](ORAL_LABEL.md) represents a glucose distribution space of 1.88 dL per kg, larger than blood volume. The label is a conserved accounting quantity. Its meaning depends on the pool assumptions. Clinical blood measurements and chemical assays of meal origin require separate validation. Balanced exchange is a sensitivity assumption. The public [human tracer data](ORAL_LABEL.md) lack the observations needed to validate these residence times. The 300 g meal exceeds the 160 g upper limit of the glucose comparison.

## Two independent integrals

Use minutes, mg and mg/min below. The browser takes times in seconds and changes units inside segments. Write B for pool mass, I for total input, L for marked input, O for total output, U for the urinary component of O and W for the fraction retained in this collection. Add the same unmarked exchange to I and O. The [two ureter schedules](jet_origins.py) and the retained share of each arrival after previous voids determine W. Rates are constant on each production segment. B is linear with derivative I − O. The meal fraction f starts at zero.

- In the [browser](../../src/human_worldmodel/studio3d/assets/hwm_jet_elapsed.js), `B f′ = L − I f` and `H′ = I / B`. The marked fraction at loss time t that was present at t−τ is `f(t−τ) exp(H(t−τ) − H(t))`. Multiply by W(t) U(t), integrate from τ to the collection time T and divide by the integral for τ = 0. The quotient is the desired tail share. A log1p expression integrates H within a segment. A flat pool uses the constant-rate limit. An eight-node Gauss–Legendre rule integrates the product. Two pointers split it at the union of all breakpoints and their shifts by τ. Each query is linear in the number of segments. Bisection returns the first downward crossing of 0.5.
- In [Python](meal_continuous.py) reconstruct both delivery schedules from the raw history. Work in mass with `K′ = O / B` and `C′ = L exp(K)`. The eligible mass at t is `C(t−τ) exp(−K(t))`. Integrate its product with W(t) U(t) / B(t) using composite Simpson rules. The program merges the input, output and shifted quadrature grids. The flux discontinuities have one-sided limits. No fitted parameter or human measurement enters this calculation.

For each integer d ≥ 1 the continuous share lies between the minute-table tails at d + 1 and d. Only pairs with exactly d steps can straddle d elapsed minutes. This explains the nonnegative difference between the step and elapsed percentages. The lower median of continuous times, by contrast, can move in either direction.

## Fixed design

Use the [original grid](MEAL_DWELL_PROTOCOL.md) of 96 whole meals plus two partial-meal controls. A meal lasts 20 min. Waits start at the end. All percentages refer to recovered marked mass. A table cell with three numbers gives the minimum, median and maximum over settings. The excess column summarizes **paired differences** in percentage points.

| Meals | Threshold | Index share (%) | Elapsed share (%) | Excess (pp) | Elapsed ≥ half | Decisions changed |
|---|---:|---|---|---|---:|---:|
| 96 | 5 | 63.80 / 73.46 / 91.31 | 60.50 / 70.87 / 90.37 | 0.95 / 2.54 / 3.30 | 96 | 0 |
| 96 | **15** | 18.98 / 34.71 / 73.22 | 17.68 / 33.38 / 72.36 | 0.86 / 1.34 / 1.63 | 20 | 0 |
| 96 | 30 | 1.03 / 9.18 / 49.81 | 0.89 / 8.73 / 49.12 | 0.13 / 0.45 / 0.83 | 0 | 0 |
| 72 excluding 300 g | 5 | 63.80 / 76.26 / 91.31 | 60.50 / 73.94 / 90.37 | 0.95 / 2.31 / 3.30 | 72 | 0 |
| 72 excluding 300 g | **15** | 18.98 / 40.05 / 73.22 | 17.68 / 38.68 / 72.36 | 0.86 / 1.35 / 1.63 | 20 | 0 |
| 72 excluding 300 g | 30 | 1.03 / 13.15 / 49.81 | 0.89 / 12.57 / 49.12 | 0.13 / 0.53 / 0.83 | 0 | 0 |

Compare classifications using a 10⁻⁹ share tolerance. None changed relative to the index classification. A result closer to half or a different threshold could change it. These counts describe this grid only. The three summaries for the lower median in minutes were 6.751 / 9.785 / 29.362 for all 96 and 6.751 / 11.183 / 29.362 for the 72. Subtracting the corresponding integer medians gave −0.499 / −0.024 / +0.498 and −0.499 / −0.008 / +0.498 minutes, respectively.

### The six ambiguous 15-minute settings

All had no prior withdrawal. Exchange is in mg/kg/min. The bounds keep every entry and loss pair fixed at minute precision. They vary only the times within the minutes. The middle column of percentages uses the flux equations.

| Carbs (g) | Wait (min) | Exchange | Clock | Low (%) | Flow (%) | High (%) |
|---:|---:|---:|---|---:|---:|---:|
| 30 | 60 | 0 | time | 49.724 | **51.025** | 52.341 |
| 30 | 60 | 0 | fill | 49.755 | **51.057** | 52.371 |
| 30 | 120 | 5 | time | 49.686 | **50.852** | 52.048 |
| 30 | 120 | 5 | fill | 49.673 | **50.840** | 52.036 |
| 120 | 120 | 0 | time | 49.697 | **50.882** | 52.094 |
| 120 | 120 | 0 | fill | 49.678 | **50.864** | 52.076 |

At the two secondary thresholds the whole minute table already determined the half-share answer in every setting.

### Two fixed examples and both controls

Both examples use the time clock, zero added exchange and no prior void. The controls select the first and last of twelve portions from the 300 g case. Each cell in the final three columns compares the step percentage with the elapsed percentage.

| Portion | Wait (min) | Recovered (mg) | Index median | Median (min) | Change (min) | 5 | 15 | 30 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 75 g, all | 120 | 3.2830 | 20 | 19.793 | -0.207 | 86.08 → 84.63 | 60.70 → 59.61 | 34.47 → 33.79 |
| 300 g, all | 60 | 3.9195 | 9 | 9.344 | 0.344 | 71.98 → 69.37 | 33.21 → 31.87 | 7.78 → 7.34 |
| 300 g, first | 60 | 0.4580 | 12 | 11.710 | -0.290 | 76.86 → 74.63 | 42.06 → 40.75 | 13.91 → 13.29 |
| 300 g, last | 60 | 0.2194 | 7 | 7.146 | 0.146 | 65.20 → 62.07 | 21.93 → 20.62 | 2.56 → 2.38 |

## Verification

All 98 settings passed the planned checks. No flat crossing was detected. The tails decreased weakly on every integer minute, ended at zero and stayed inside the fixed-table limits to 1.2 × 10⁻¹⁵. All per-minute recovered contributions were nonnegative and below their corresponding loss mass to working precision. No decision depended on the tolerance.

- Over 294 threshold queries the largest absolute disagreement in share was 1.39 × 10⁻¹². The maximum L1 difference across per-minute contributions normalized by recovered mass was also below 1.39 × 10⁻¹². The prespecified tolerance was 10⁻⁷.
- The maximum change on refining the reference grid was 6.85 × 10⁻¹³ in normalized L1. At the browser median the reference tail differed from 0.5 by at most 4.07 × 10⁻¹⁰. At zero lag the normalized loss profile agreed with the minute table within 1.35 × 10⁻¹³ in L1.
- For constant B, I = O, full retention and constant L and U, the recovered tail mass equals `(U L / I) exp(−kτ) [a + expm1(−ka) / k]` with `k = I / B` and `a = max(T−τ, 0)`. Both implementations match this expression. Additional tests cover irregular segment boundaries, pauses, a draining pool, dilution, fractional retention and a partially observed last minute.

## Additional interactive calculation

After the planned analysis we added a second question to [the circulation layer](../../docs/133-body-explorer.md). At time z, how old is the marked mass **still present**? Its total is `B(z) f(z)`. For age at least τ, divide `f(z−τ) exp(H(z−τ) − H(z))` by f(z) when τ ≤ z. At zero stock the share is undefined. A reverse sweep computes the future recovery multiplier `Q(z) = ∫[z,T] W(t) U(t) exp(H(z)−H(t)) dt`. The part of the current stock later recovered in this specimen has mass `f(z) Q(z)`. Because the future removal rule applies equally to every age, this subset has the same **current** age distribution. Its time at eventual loss is a different quantity.

The 300 g example at 08:47 contains 21.529 g of marked substrate in the effective model pool. About 1.046 mg of this stock will enter the fixed specimen. At that instant 35.6% of the current label has been in the pool for at least 15 minutes. Across everything recovered at 09:20, the share with at least 15 minutes at removal is 31.87%. The two denominators, observation clocks and units matter. Movement and spatial positions in the 3D view are illustrative.

## Reproduction

```sh
PYTHONPATH=src:. python -m tools.evidence.meal_continuous --csv /tmp/meal-continuous.csv
PYTHONPATH=src:. python -m pytest -q tests/test_meal_continuous.py
node tests/world_jet_dwell.cjs
```

The JSON report contains unrounded checks, aggregate results, six settings, examples and controls. The CSV retains one row per setting. The interface exports a different CSV for each question. The minute comparison includes `continuous_renal_ge_mg` per renal minute. The current inventory export uses age intervals closed on the left, with a blank upper endpoint for the final open interval. The only extension beyond the protocol is the interactive inventory and its checks. All calculations reuse the same trajectories.
