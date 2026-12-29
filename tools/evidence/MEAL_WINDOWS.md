# Sharp limits for one residence threshold

[Analysis plan](https://github.com/yj-yu/human-worldmodel/blob/6918b1ef04b83713d579e0219763efe577aa42a3/tools/evidence/MEAL_WINDOWS_PLAN.md) · [Earlier bound](MEAL_MIXING.md) · [Machine-readable results](meal_windows_results.json) · [Interactive example](https://yj-yu.github.io/human-worldmodel/#world/jets/dwell)

Can we tell if at least half the marked mass in a **fixed synthetic specimen** spent at least 15 bin steps in the effective systemic pool? With entry and renal-loss histograms and chronology alone, 92 of the 96 settings allowed both answers. Requiring proportional loss from older cohorts reduced this to 22. Also limiting first-bin loss resolved all 22 on this grid. The [earlier conservative bound](MEAL_MIXING.md) for the last class had left 12 unresolved.

Those answers depend on access to two complete recovery-conditioned mass histories and restrictions on mixing. Neither histogram is observed from a urine sample. Fifteen one-minute **index steps** can include elapsed times shorter or longer than 15 minutes. The results are conditional bounds in a computational model with one effective pool. They provide no measure of accuracy in people.

## Which choices are actually available?

Write aᵢ for retained entry mass, bⱼ for retained renal loss, M for either sum and Rⱼ for stock just before bin j. Thus R₀ = 0 and Rⱼ₊₁ = Rⱼ + aⱼ − bⱼ ≥ 0. This stock refers only to the selected mass ultimately recovered. For each j set

- ℓⱼ = max(0, bⱼ − Rⱼ)
- hⱼ = min(aⱼ, bⱼ)
- mⱼ = aⱼ bⱼ / (Rⱼ + aⱼ), or zero when the denominator vanishes.

Reserve sⱼ in the same bin. Serve bⱼ − sⱼ from all older cohorts in proportion to remaining mass. Every choice ℓⱼ ≤ sⱼ ≤ hⱼ is feasible by induction. The demand left after reserving the diagonal lies in [0,Rⱼ]. The closing stock is independent of sⱼ, so there are no further constraints on later choices. This is the **older** class. If a new entry can lose at most the older fraction, sⱼ / aⱼ ≤ (bⱼ − sⱼ) / Rⱼ, the upper endpoint becomes mⱼ. This is the **capped** class. When Rⱼ or aⱼ vanishes, feasibility fixes the diagonal. The simulator satisfies both assumptions on the retained grid, as checked from its full table.

## A window dynamic program

For Rⱼ > 0 let uⱼ = 1 − (bⱼ − sⱼ) / Rⱼ, the common survival fraction of older cohorts. Put uⱼ = 0 when Rⱼ = 0. No earlier mass can cross that cut. With n bins indexed from 0 and 1 ≤ d < n, the contribution of row i to the unnormalized tail is its mass still waiting at the **opening** of i+d. It is exactly

```text
w(i,d) = (aᵢ − sᵢ) × product of uⱼ for i < j < i+d
T(d)   = sum of w(i,d) over i = 0,...,n−d−1, divided by M.
```

T(0) = 1. T(d) = 0 for d ≥ n. For d = 1 take the empty product as one.

Each summand contains each coordinate at most once, in an affine factor. Fixing the other coordinates, an extremum occurs at a lower or upper endpoint. Moving a maximizer one coordinate at a time to an equally good endpoint gives a vertex maximizer. The same argument gives a vertex minimizer. This proves existence even if an entire face ties.

Choose a bit for each endpoint. Before adding term i, keep the best partial sums for each assignment on i,…,i+d−2. Initialize all of them at zero. For a new suffix z on i+1,…,i+d−1, the only possible predecessor states prepend either bit to z with its last bit removed. Add w(i,d) for the corresponding choice at i and retain the better value. Those discarded prefixes cannot affect later terms, since they agree on the shared suffix. Choose the lowest index on ties. At the end, trace back from a best suffix to recover an explicit diagonal. The final bin has no role in a positive tail and uses its lower endpoint. Check each diagonal by reconstructing the corresponding full ordered table.

The product array for a window can be doubled one coordinate at a time in reverse order. This avoids division by zero and uses fewer than twice as many expansion operations as final states. For d ≥ 2 the cost is O(n + (n−d) 2^(d−1)) time. Working storage is O(n + 2^(d−1)) numbers and backtracking takes two bits per state per row for both extrema together. At d = 15 there are 16,384 states and a 1,440-bin horizon needs 5,836,800 bytes of predecessor bits. The browser yields between chunks and invalidates pending results on a new threshold or sample. The exact option stops at 15. The conservative calculation remains available through the whole horizon.

**Different thresholds may require different histories.** With a = (1,1,0) and b = (0,1,1), the middle diagonal s is the only free choice. T(1) = 1 − s/2 and T(2) = s/2. Even in the capped class, where s ≤ 1/2, the two maxima are incompatible. A list of pointwise upper bounds cannot be read as the distribution of a single possible history.

## Results

The [same factorial design](MEAL_DWELL_PROTOCOL.md) crosses four carbohydrate levels, three waits, two transport clocks, two prior histories and two exchange rates. All 96 whole-meal settings had positive marked recovery. The 72-setting subset removes every 300 g extrapolation. Two partial meals are separate checks. The threshold at five steps is secondary. “Order” gives the sharp unrestricted chronological limits. “Envelope” is conservative under both restrictions. “Older” and “capped” are sharp in their respective classes. The envelope and the older range need not be nested.

| Steps | Meals | Method | Width in percentage points, min / median / max | ≥ half | < half | Either |
| ---: | ---: | --- | ---: | ---: | ---: | ---: |
| 15 | 96 | order | 40.61 / 71.09 / 93.55 | 0 | 4 | 92 |
| 15 | 96 | older | 5.26 / 12.01 / 31.70 | 0 | 74 | 22 |
| 15 | 96 | envelope | 3.79 / 11.81 / 16.50 | 14 | 70 | 12 |
| 15 | 96 | capped | 0.21 / 0.67 / 1.60 | 20 | 76 | 0 |
| 15 | 72 | order | 50.45 / 79.03 / 93.55 | 0 | 0 | 72 |
| 15 | 72 | older | 6.32 / 12.56 / 31.70 | 0 | 50 | 22 |
| 15 | 72 | envelope | 3.79 / 10.68 / 16.50 | 14 | 46 | 12 |
| 15 | 72 | capped | 0.21 / 0.61 / 1.60 | 20 | 52 | 0 |
| 5 | 96 | order | 49.23 / 70.57 / 86.73 | 0 | 0 | 96 |
| 5 | 96 | older | 15.99 / 40.03 / 60.96 | 10 | 0 | 86 |
| 5 | 96 | envelope | 3.79 / 11.81 / 16.50 | 96 | 0 | 0 |
| 5 | 96 | capped | 1.36 / 2.29 / 3.05 | 96 | 0 | 0 |
| 5 | 72 | order | 54.48 / 71.71 / 86.73 | 0 | 0 | 72 |
| 5 | 72 | older | 21.27 / 40.76 / 60.96 | 6 | 0 | 66 |
| 5 | 72 | envelope | 3.79 / 10.68 / 16.50 | 72 | 0 | 0 |
| 5 | 72 | capped | 1.42 / 2.10 / 3.05 | 72 | 0 | 0 |

At 15 steps, imposing proportional loss on older inventory alone made 70 previously unresolved cases necessarily below half. Applying the first-bin cap additionally resolved 20 above or at half and two below. Of the 12 changes relative to the earlier envelope, six were in each direction. The following settings changed under **both** transport clocks.

| Carbohydrate (g) | Wait (min) | Prior history | Exchange setting | Exact capped decision |
| ---: | ---: | --- | ---: | --- |
| 30 | 60 | No | 0 | ≥ half |
| 30 | 120 | No | 5 | ≥ half |
| 75 | 60 | No | 0 | < half |
| 75 | 60 | Yes | 0 | < half |
| 75 | 120 | Yes | 5 | < half |
| 120 | 120 | No | 0 | ≥ half |

At five steps the older rule decided ten settings, all with 30 min waits. The capped class and envelope decided all. The generated CSV lists both bounds and a change indicator for each specified comparison on every setting. Across these comparisons every previously decisive answer was preserved. In a post hoc check, the closest 15-step capped endpoint to one half lay only 0.469 percentage points away. A fine distinction on this fixed grid could disappear with a change in inputs or assumptions.

| Time clock, no history or exchange | Older, 15 steps | Capped, 15 steps | Original |
| --- | ---: | ---: | ---: |
| 75 g, wait 120 min | 30.26–61.33% | 60.38–61.02% | 60.70% |
| 300 g, wait 60 min | 32.80–38.58% | 32.80–33.55% | 33.21% |

For the first and last marked pieces of the 300 g example the capped limits were 41.85–42.24% and 21.19–22.54% respectively. The 300 g settings illustrate extrapolation. The model's detailed within-minute flux history imposes additional restrictions. An admissible extremizer need not be generated by any meal or human physiology.

The [elapsed-time analysis](MEAL_ELAPSED.md) shows how many index decisions survive when the target is 15 actual minutes and the within-bin phases are unknown.

## Reproduction and checks

```sh
PYTHONPATH=src:. python -m pytest -q tests/test_meal_windows.py
node tests/world_jet_dwell.cjs
PYTHONPATH=src:. python -m tools.evidence.meal_windows --csv windows.csv
```

[Python](meal_windows.py) passes only two marginal arrays and the thresholds to the [shared JavaScript solver](../../src/human_worldmodel/studio3d/assets/hwm_jet_windows.js) through [Node](meal_windows.cjs). In one shared Linux workspace run, the solver including Node startup and JSON took about 11 seconds for 98 settings, two classes and two thresholds. This timing depends on the host and concurrent load. Use `--write` to refresh the aggregate JSON. To export the four diagonal vectors for a single setting, choose **Compare → Find exact limits → Extremes CSV** in the browser. Each column ending in `_same_mg` is a separate witness. Use it with `entry_mg` and `renal_mg` in [rebuild](meal_dwell_reconstruction.py).

NumPy reconstructed all 784 complete tables. Across all witnesses the largest absolute objective discrepancy was below 10⁻¹⁵ of normalized mass. Endpoint, diagonal, total, both margin, order and proportional loss checks passed at 10⁻⁹, as did simulation containment and nesting. The independent small-box checks include every margin pair induced by up to three unit atoms in four bins, fractional weights, tied losses, a stock reset, long empty stretches, interior assignments and short horizons. Tests also use an example in which two threshold maxima cannot coexist. No change to the planned comparisons was required.

This is an exploratory extension on reused simulated settings. The plan was versioned before the computation, with no external registration or clinical validation.
