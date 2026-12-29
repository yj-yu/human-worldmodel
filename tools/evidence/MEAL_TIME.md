# Timing of systemic entry conditional on a modelled urine sample

[Analysis plan at 8d7feb4c](https://github.com/yj-yu/human-worldmodel/blob/8d7feb4c/tools/evidence/MEAL_TIME_PROTOCOL.md) · [Mass bounds](JET_ORIGINS.md) · [Forward and backward operators](../../src/human_worldmodel/studio3d/assets/hwm_jet_sources.js) · [Independent integration](meal_time.py) · [Exploratory reruns](meal_turn.cjs)

**The collection history can reverse the direction of the timing difference.** In the planned design, the marked glucose present in the final cup entered the model’s systemic pool earlier on average than all marked glucose that had entered by collection. An extra earlier void changed the sign in further simulations. All comparisons use one fictional profile. Clinical validity remains untested.

## Two clocks, one nonnegative matrix

For one meal or timed portion let `K[i,j]` be mg of glucose equivalents that entered the effective systemic pool in minute `i` and reached the target via jet `j`. A jet may partly miss the collection or lose a fraction to earlier voids. Let `A[i]` be the new systemic mark in minute `i`, truncated at the pin. Then `C[i] = Σ_j K[i,j]` is the subset collected in the target and `J[j] = Σ_i K[i,j]` is the collected mark from jet `j`. All entries are nonnegative, `C[i] ≤ A[i]` and the two marginals sum to the same marked mg.

Divide time at minutes, both ducts’ packet production boundaries and the exact cutoff. For each piece `k`, integrate the original [linear-pool mixing equation](ORAL_LABEL.md) with two initial conditions. A tagged fraction of one in the opening pool and no new mark gives the carried mass and renal exit per opening mg, `a_k` and `b_k`. Zero opening fraction and the chosen mark in the inflow gives the surviving new mass `c_k` and the directly excreted mass `d_k`. For an opening marked stock `x`, closing stock is `a_k x + c_k` and renal mass is `b_k x + d_k`. To follow a single entry interval, include the two new-mass terms only inside that interval. Attribute renal mass to the active production packets with the appropriate side share and retained arrival fraction.

In reverse order let `w_k` sum the two retained weights, or include only the chosen jet. Start with `p = 0` at the pin. Credit `w_k d_k + p c_k` to the entry minute before setting `p ← w_k b_k + a_k p`. By backward induction `p` is the mass recovered per mg present at that boundary. This evaluates the same linear functional for every entry minute in one pass. After constructing the partition, each marginal or one selected row or column costs linear time. The display sums cells into at most 96 × 96 bins without storing an entry for every minute–packet pair. Selecting a bin recovers an individual packet and minute. A peak just after the target can contribute through its leading edge.

## Why hidden turnover reduces recovered mark

Let `X` be the circulating marked mass, `B > 0` the known total circulating mass, `L` the marked input, `O` the original total outflow, `U` the renal outflow and `r(t)` an additional unmarked input with matching mixed outflow, all fluxes in mg/min. With zero opening mark the stock satisfies

```text
dX/dt = L − (O + r) X / B
X(t) = ∫₀ᵗ L(u) exp(−∫ᵤᵗ (O(s) + r(s)) / B(s) ds) du
Y    = ∫₀ᵀ w(t) U(t) X(t) / B(t) dt.
```

The weights, appearance and fixed flows are nonnegative. Increasing `r` pointwise decreases or leaves unchanged every cell of `K`. Thus constant 0 and 5 mg/kg/min multiplied by body mass bound the result under any time-varying exchange between these endpoints. This sensitivity interval depends on the mixing rule and the assumed exchange limits. The [conservation-only interval](JET_ORIGINS.md) relaxes mixing at fixed throughput. Neither interval gives statistical coverage.

For a constant rate `ρ` per kg, each term of `Y(ρ)` is weighted by `exp(−ρ D)` with `D = kg × ∫ᵤᵗ ds/B(s)`. For positive totals, the negative derivative of log mass with respect to `ρ` is mean `D` under the normalized recovered weights. The second derivative is the variance of `D`. Both follow by differentiating a bounded time integral. This describes exposure to dilution. It does not order the normalized mean entry time.

## Planned contrasts

Each mean uses minute midpoints. Define `Δ = center(C) − center(A)` in minutes. A negative value means earlier systemic entry for the portion represented in the specimen. The midpoint approximation contributes at most 1 min to a contrast between two continuous means. Midpoint indexing is exact for the discrete summaries reported here.

| Contrast | n | Minimum | Median | Maximum | Below −1 | Within ±1 | Above 1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Δ, whole-meal cases | 96 | −18.100 | −8.856 | −3.685 | 96 | 0 | 0 |
| Δ, excluding the 300 g box | 72 | −14.590 | −8.662 | −4.994 | 72 | 0 | 0 |
| Center of C with water and a partial void minus alone | 48 | 1.108 | 2.143 | 3.347 | 0 | 0 | 48 |
| Center of C at exchange 5 minus 0 | 48 | 0.871 | 1.471 | 6.017 | 0 | 6 | 42 |

No mean was undefined. The first two rows are strictly negative throughout. The last two are strictly positive throughout. Every entry cohort satisfied the exchange ordering. The history intervention combines 500 mL at minute 24 and a 60% void at minute 42. It does not isolate the effects. These rows count specified combinations. They cannot estimate population frequencies.

For the motivating 300 g example collected at minute 80, `center(A) = 50.148` min and `center(C) = 36.214` min. The peak bins start at 66 and 40 min. Peak timing and the weighted center answer different questions. This intake exceeds the project's 160 g comparison range.

Across all 98 cases, including both end-portion illustrations, the independent Python check recomputed the pulse coefficients from arrivals and withdrawals. It integrated `dp/dt = (O p − w U) / B` with the specified exchange already included in `O`, backward from zero, and accumulated `L p` separately in each minute. Maximum absolute disagreement was below 1.1 × 10⁻¹³ mg over 8,800 entry bins. Summed errors stayed below 2 × 10⁻¹³ mg. All 33,330 pulse totals agreed with the forwards clock to within 10⁻¹⁵ mg. The Node test also marks a single minute at a time and compares every cell for the motivating example.

## Exploratory counterexample after scoring

To test generality, insert a single extra withdrawal at time `u`. Let `H_i` be marked mass from minute `i` in the bladder just after any existing event at `u`. Let `g` be the product of later retention fractions through the pin, using the sampled fraction for a target cup. Removing a fraction `f` of the residual at `u` gives `C_i(f) = C_i(0) − f g H_i`. Voids are passive withdrawals in this model, so production, entry and subsequent transport stay fixed. The same subtraction applies to water and total glucose. Given `a = center(A)`, the sign changes when

```text
f = Σ_i (i + 0.5 − a) C_i(0) / [g Σ_i (i + 0.5 − a) H_i]
```

provided the denominator is nonzero, the ratio lies inside (0, 1) and the final recovered mass remains positive. This algebraic crossing concerns the chosen minute-bin means only.

Use the four meal specifications and two exchanges, the default delivery clock and target times 50, 80, 140, 200 and 260 min after starting. At gaps of 90, 60, 45, 30, 15, 5 and 1 min before the target, insert a complete void if its time is positive. Across 256 eligible pairs, 149 changed from below −1 min to above +1 min, including 103 of 192 with 30–120 g. The short gaps are mathematical stress cases. This extension was selected after exploring the model. It is separate from the planned results.

An illustrative case uses 75 g over 20 min, GI 0.65, no additional exchange, an optional void at minute 80 and a complete collection at 140. The systemic mean is 69.069 min. The discrete crossing occurs near 82.48% withdrawn.

| Earlier fraction | Final mL | Marked mg | Marked share of glucose | Center of C | Δ in min |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0% | 212.0 | 3.2830 | 34.60% | 57.900 | −11.169 |
| 60% | 113.6 | 2.4891 | 48.42% | 65.054 | −4.015 |
| 82% | 77.52 | 2.1980 | 61.98% | 68.973 | −0.096 |
| 83% | 75.88 | 2.1847 | 62.90% | 69.176 | +0.107 |
| 100% | 48.0 | 1.9598 | 87.43% | 73.044 | +3.976 |

Here a greater marked fraction coincides with fewer marked mg. The denominator changes too. Full resimulation of the day with each earlier event agreed with the subtraction identity to below 10⁻¹⁰ in the reported units. Neither the crossing nor the predicted concentrations are recommendations or personal estimates.

## Reproduction and limitations

```sh
python -m tools.evidence.meal_time --csv /tmp/meal-time.csv
node tools/evidence/meal_turn.cjs --all
node tests/world_jet_sources.cjs
python -m pytest -q tests/test_jet_origins.py
```

These calculations share one upstream simulation. They check numerical consistency only. The [blood-side tracer comparison](ORAL_LABEL.md) already documented large disagreements. Validating the new joint attribution would require independent time-resolved measurements of labelled glucose together with matched collection volumes and isotope enrichment. Total urinary glucose alone does not supply that information.
