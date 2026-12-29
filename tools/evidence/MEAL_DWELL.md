# When did the recovered label leave the systemic pool?

[Protocol fixed in fb75f2c9](https://github.com/yj-yu/human-worldmodel/blob/fb75f2c9815c2e2a7e57cd5e5f2ff4bfabfb20b1/tools/evidence/MEAL_DWELL_PROTOCOL.md) · [numerical results](meal_dwell_results.json) · [journey](../../docs/131-meal-journey.md) · [entry times](MEAL_RESOLUTION.md)

A 75 g simulated meal supplies 3.2830 mg of the glucose equivalent in the final specimen two hours after the end of eating. Among those same 3.2830 mg, the median minute of systemic entry and the median minute of renal loss are **31 bins apart**. Pairing entry and loss within the simulation gives a **median difference of 20 bins**. Keeping the two marginal curves exactly unchanged permits lower medians as far apart as 0 and 50 bins under chronological ordering alone.

Each index counts one-minute intervals. A difference of 15 indices can arise from elapsed times just over 14 or just under 16 minutes. The endpoints are systemic appearance and modeled urinary glucose loss before downstream transport. The effective pool is larger than blood volume. These quantities cannot be interpreted as measured blood, nephron or ureter transit times.

## Which mass is being compared?

For the selected retained mark define the nonnegative joint mass `P[i,j]` for entry in bin i and renal loss in bin j. Let a and b be its row and column sums. Compare only pairs with i ≤ j. The urine collection clock has already selected this mass. Normalize all three by the specimen mark. The mean delay equals the difference of the means because summing `(j − i)P[i,j]` by column and by row gives `Σ j b[j] − Σ i a[i]`.

In the [model clock](../../src/human_worldmodel/studio3d/assets/hwm_jet_sources.js), first split each minute at every production boundary on either side. Each piece uses the existing [analytic transfer](ORAL_LABEL.md) and the fraction of its loss retained at the final withdrawal. Propagate opening labels separately from those that enter the same minute. For i < j their product takes the form

```
P[i,j] = add[i] × keep[i+1] × … × keep[j−1] × exit[j]
P[i,i] = same[i]
```

The factors for intermediate minutes equal one when the product is empty. Here add is the input still circulating at the end of its entry bin. Exit is the retained renal loss per unit of opening stock. Same includes newly arrived material lost in any subsequent piece of its entry minute, including the entry piece itself. Its calculation includes within-piece arrival and removal. Dividing by the final specimen mark converts mg to shares.

## Sharp bounds using only two marginals

Drop the mixing rules and keep a and b. For a chosen integer d, call an assignment long if j − i ≥ d. Process the loss bins in ascending time. Two queues implement the following exchanges in linear time. Splitting a match into smaller pieces allows the argument for real-valued masses.

* **Maximum.** Whenever possible, serve current demand with an already long entry. It will also be long later. If a proposed optimum used a short entry here instead, swap equal quantities between the two bins. The count of long assignments cannot decrease. If no long entry is available, use the newest eligible entry. That leaves older entries for future bins in which they are at least as likely to meet the threshold.
* **Minimum.** Prefer a short entry. Among short ones use the oldest still short. Postponing a younger entry preserves any future short match possible for the older one. If the current allocation was long instead, swapping can lose at most one later short match and gains one now. If all entries are long the choice is immaterial.
* Both exchanges preserve order, nonnegativity and margins. Induction over matches produces optimizers for both objectives. Convex combinations interpolate their shares. The saved witnesses can have very different delay histograms. Optimizing again for another d generally changes the joint mass matrix.
* The lower median is the first index k for which the tail at k + 1 is at most one half. Search the lower and upper tail envelopes separately to get the two extreme medians. A tied half counts as reaching the median. Numerical comparisons use the protocol tolerance of 10⁻⁹.

## Results on the fixed design

There were 96 whole-meal cases and two piece checks. None had zero mass. The table reports how often at least half of the retained mark had a long delay under **every** ordered pairing, under **no** pairing or under **some** pairings. The last two columns are the medians of the feasible width in percentage points and the modeled tail share in percent.

| Cases | Threshold | Every | None | Some | Width, pp | Model, % |
|---|---:|---:|---:|---:|---:|---:|
| All 96 | 5 | 0 | 0 | 96 | 70.57 | 73.46 |
| All 96 | 15 | 0 | 4 | 92 | 71.09 | 34.71 |
| All 96 | 30 | 0 | 70 | 26 | 37.24 | 9.18 |
| Excluding 300 g | 5 | 0 | 0 | 72 | 71.71 | 76.26 |
| Excluding 300 g | 15 | 0 | 0 | 72 | 79.03 | 40.05 |
| Excluding 300 g | 30 | 0 | 46 | 26 | 43.28 | 13.15 |

In 92 of the 96 settings the difference of medians overestimated the modeled median delay, with four ties. Overestimation ranged from 0 to 13 bins, median 4. In all 72 lower-dose settings the error was positive, from 3 to 13 bins, median 5. The feasible median width ranged from 12 to 58 bins, median 23 across all settings. A separate product-of-marginals calculation assigned a median of 23.23% of the mass to **loss before entry**, ranging from 13.74% to 38.76%. This product is inadmissible. The overestimation pattern is a feature of this grid. It is not an algebraic inequality for arbitrary ordered pairs.

| Meal | Delay mean | Median gap | Model median | Feasible medians | ≥15 minimum | Model | Maximum |
|---|---:|---:|---:|---:|---:|---:|---:|
| 75 g, wait 120 min | 25.90 | 31 | 20 | 0–50 | 17.05% | 60.70% | 97.51% |
| 300 g, wait 60 min | 12.19 | 10 | 9 | 0–21 | 7.57% | 33.21% | 73.66% |

Both examples use the default time clock, zero extra replacement and no prior void. The 300 g example is an extrapolation. No participant probabilities or clinical cutoffs are implied. Timing can be inaccurate even in the smaller examples. See the [observed enrichment comparison](ORAL_LABEL.md).

## Independent reconstruction and reuse

Run the following from the repository root with Node, NumPy and SciPy available. The optional dependency group `biomechanics` includes the two Python packages. The reported comparison used NumPy 2.5.5 and SciPy 1.18.1.

```sh
node tests/world_jet_dwell.cjs
python -m tools.evidence.meal_dwell --csv /tmp/meal-dwell
```

The Python check derives retention weights from the raw bilateral timetable and withdrawals. It integrates all entered cohorts forward using fourth-order Runge–Kutta with at most 2.5 seconds per step. Across 98 cases, the largest summed absolute joint discrepancy was 1.68 × 10⁻¹¹ mg or less. The largest mean error was below 6.1 × 10⁻¹² bin. All 196 triangular linear programs at 15 steps matched the two-queue results within 3.6 × 10⁻¹³ in share. Exhaustive unit tests covered 1,901 small integer marginal pairs. All protocol checks passed.

In the CSV files, entry and renal indices start at zero. The two examples each include three sparse matrices and three delay histograms in mg. The omitted cells are zero for all three pairings. The minimum and maximum columns are witnesses at **15** steps only. All columns represent the same final mass. Subsequent experiments can use the arrays as retrospective audit targets. Do not input them to a model predicting a future specimen. They include the future withdrawal and its surviving labels.

In the [exploratory follow-up](MEAL_RECONSTRUCTION.md), saving the within-bin transfers as a third vector recovers the pairing under a common mixing law. Try the [interactive matrix](https://yj-yu.github.io/human-worldmodel/#world/jets/dwell) or [rebuild its download](../../docs/132-residence.md).

The [mixing sensitivity bound](MEAL_MIXING.md) uses only the two marginals and additional restrictions on proportional loss. It resolves the 15-step half-share question in 84 of the 96 settings without observing the diagonal. The counterexample in that note shows why the restriction matters.
