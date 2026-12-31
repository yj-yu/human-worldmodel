# The same mean delay can give a different arrival curve

[Plan before solving for time](https://github.com/yj-yu/human-worldmodel/blob/4f4b08551ece335fef4e8d55e6fb5dd83b3264e1/tools/evidence/KIDNEY_ARRIVAL_PLAN.md) · [All results](kidney_time_results.json) · [Steady reduction](KIDNEY_FLOW.md) · [Browser code](../../src/human_worldmodel/studio3d/assets/hwm_kidney_time.js)

A hypothetical mark enters the reconstructed kidney at time zero. When does it reach the end of the arterial tree? One can preserve the exact mean by storing volumes and still miss the cumulative fraction there by **11.88 percentage points**. With 64 conditional time samples per group that maximum dropped to **0.161 pp**. This is a controlled numerical experiment, with a substantial limitation for very late arrivals.

## Mechanism

For each cylindrical segment use the radius r and hydraulic length L in millimeters and flow q in mL/min. Volume V is `πr²L / 1000` mL and delay is `60 V / q` seconds. Flow-weighted branching assumes plug flow. For example, the inlet vessel's mean-speed travel time at reference pressure is 20.8 ms. Travel ends at the distal tip before the lumped glomerular resistance. There is no volume attached to that resistor. No pulsation, dispersion, wall motion, filtration or downstream transport is modeled.

The source geometry is an image-informed synthetic reconstruction from **Yousef Javanmardi, [KidneyFlowModel v1.0.0](https://doi.org/10.5281/zenodo.23279552)**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We calculated and quantized transit times, aggregated hidden branches and sampled terminal positions. Derived parameters carry the same license. See [the geometry and operating conventions](KIDNEY_FLOW.md).

## Two different summaries

1. Weight terminal i by its flow fraction `qᵢ/Q`. The arrival distribution describes the marked volume under those assumptions.
2. Give every terminal weight `1/N` to ask when half the endpoints have received any mark. Poorly supplied terminals have much more influence in this calculation.

At 115 mmHg, using the supplied lengths, total modeled arterial volume is 2.512 mL. The median by flow is **0.1925 s**. The median by endpoint count is **0.7512 s**. The numbers are specific to this graph and idealized dynamics. They must not be interpreted as circulation times measured in people.

| Baseline length choice | Mean by flow | p10 | p50 | p90 | p99 | Median by count |
|---|---:|---:|---:|---:|---:|---:|
| Supplied | 0.2338 | 0.1110 | 0.1925 | 0.3121 | 0.6168 | 0.7512 |
| Straight-line | 0.3896 | 0.1741 | 0.3058 | 0.5050 | 1.0274 | 13.9445 |

Times in seconds. Replacing every length affects resistance and volume together. Many modeled hydraulic lengths are much shorter than the segments on screen. The drawing follows the junctions and timing uses the supplied lengths.

## Reduction

A leaf receives a fraction of input proportional to its steady flow. Swapping the sum over paths with the sum over edges gives mean time `60 Σ V / Q`. Every edge's volume contributes because the flows to its descendants sum to its own flow. We used the volume identity, independently recomputing arrival time along every path for comparison.

At a retained node the omitted daughter networks see a common pressure difference h. Each hidden flow scales with h. Each hidden delay scales with 1/h. We store 64 midpoint quantiles of the conditional flow-weighted distribution of additional delay multiplied by h. One sample suffices for a single terminal. At each update divide by the current h, add the arrival time at the junction and weight groups by their fraction of the new inflow.

For a conditional CDF value p the approximation counts how many of the 64 midpoints fall at or below p. Dividing that count by 64 gives error at most 1/128 including ties. This is independent of time and pressure rescaling. The global CDF is a convex combination of the group CDFs, preserving the bound in exact arithmetic. There is no corresponding universal bound on the error in seconds. A mean computed from the quantiles would also lack the volume guarantee.

## Numerical comparison

We replayed the JavaScript using the actual binary coefficients on the 66 fixed [pressure and resistance settings](KIDNEY_FLOW_PLAN.md). Each CDF was checked at 2001 log-spaced times from 10⁻⁵ to 10⁵ seconds. All three numerical criteria passed.

| Metric | Worst result | Criterion |
|---|---:|---:|
| Absolute CDF error | 0.001605 | below 0.008 |
| Relative error in mean | 3.21 × 10⁻⁸ | below 0.001 |
| Full path vs volume identity, relative | 2.89 × 10⁻¹⁵ | below 10⁻⁸ |
| Median time error, relative | 0.000257 | descriptive |
| Absolute CDF error using one mean per group | 0.118794 | descriptive |

The one-mean alternative had at least 0.1004 maximum error in every setting. The quantile calculation improved all 66. The model adds 796,680 bytes for 16,384 binary64 volumes and 166,402 binary32 log₂ times. The drawing adds 289,754 bytes for time codes on the additional paths and one in eight terminal positions. The displayed sample is never used to estimate the aggregate.

## Small late fractions

| Time | Full flow still traveling | 64 midpoints |
|---|---:|---:|
| 1 s | 0.42391% | 0.28829% |
| 10 s | 0.01907% | 0.00278% |
| 60 s | 0.00231% | 0.00009% |

The absolute CDF guarantee coexists with large relative errors in tiny remaining fractions. The full network itself has extremely small modeled flows that imply untenably long delays. The exercise does not establish a human late-time distribution. An adaptive follow-up should preserve rare contributions separately and be reported as exploratory.

## Reproduction

Use the same two verified inputs, local folder and software versions as [the steady experiment](KIDNEY_FLOW.md). Both programs compare the generated data with the distribution in this repository.

```sh
python -m tools.evidence.kidney_time "$folder" --check
python -m tools.evidence.kidney_time_bench "$folder" --check
python -m pytest -q tests/test_kidney_time.py
```


## Proposed late-time refinement

**Exploratory.** We saw the above errors and compared the byte cost of four or eight subdivisions of each successive half of the late distribution. We have not evaluated a refined curve yet. Try eight, keeping the first 56 of 64 midpoint samples. Subdivide the remaining mass from 1/8 down to 2⁻²⁸ in intervals that halve the survival probability. Split each such interval into eight equal-probability cells. Include one final cell for the remainder. Use a midpoint per cell, combining identical times and storing the ending cell index of each run.

For a true fraction s still traveling, the conditional absolute error is at most both 1/128 and `s / 16 + 2⁻²⁹`. Above 1/8 the original absolute bound suffices. For a remaining fraction in [a, 2a], half a cell is a/16. On the final interval half the residual is 2⁻²⁹. Both bounds carry through the mixture by nonnegativity. Check both on the same time grid with rounded coefficients and evaluate errors at 1, 10 and 60 seconds separately. The extra precision targets the calculation only.

### Exploratory results on the same network

[Design recorded before the refinement](https://github.com/yj-yu/human-worldmodel/blob/d40c4b3b06104b5d9ba59b551d978f57463148c8/tools/evidence/KIDNEY_ARRIVAL.md#proposed-late-time-refinement) · [Comparison by condition](kidney_late_results.json)

The maximum absolute discrepancy over the grid fell from 0.1604 to **0.02731 pp**. The largest discrepancy divided by the smaller theoretical limit at that time was 0.096. This is a numerical check over the finite grid. The derivation itself assumes exact arithmetic. Maximum relative error in the median fell from 0.0257% to 0.0215%. The mean calculation stayed the same.

| Elapsed | Full remaining at 115 mmHg | Refined remaining | Largest relative error across all 66 conditions |
|---|---:|---:|---:|
| 1 s | 0.423909% | 0.423190% | 0.321% |
| 10 s | 0.019072% | 0.019078% | 0.261% |
| 60 s | 0.002314% | 0.002313% | 0.323% |

The refined code uses an additional 839,201 bytes for 167,363 distinct runs across 2,386 groups. Each group starts with a run count, followed by a one-byte ending index and a binary32 log₂ time per run. Repeated arrivals share a weight step. Conditional mass is exact in binary before reweighting by the current flow. No extra participant or physiological data were used. The limits of the parent model remain.

```sh
python -m tools.evidence.kidney_late "$folder" --check
python -m tools.evidence.kidney_late_bench "$folder" --check
```
