# How much of the apparent error is numerical?

[Earlier reconstruction](EXPOSURE_MONITOR.md) · [FDA comparison](EXPOSURE_MONITOR_FDA.md) · [Recalculation](exposure_integration.py) · [Estimates, scores and replicate checks](exposure_integration.json)

The original Gaussian quadrature was too coarse to rank the two triple-therapy
comparisons. After denser integration all **ten** predictions at the two
common late times in the five fed FDA comparisons remain above their plotted
group means. Checking the numerics explains a reversal in method rankings.
It leaves an important systematic error.

This is a post hoc sensitivity analysis on already inspected figures. The
locked comparisons and their reading checks remain unchanged. Study groups
can share participants, investigators, analytical methods and controls.
Ten errors with the same sign cannot be treated as ten independent trials.
Nothing here identifies a dose, interaction mechanism or individual response.

## Scope

Reuse the locked observations and early schedules in the links above.
Restrict this audit to the reference filtration setting of 100 in the model.
It is an assumption for the included cohorts. No impaired filtration
forecasts are replaced. There are 27 plotted series with 74 later readings.

* Sixteen reference groups in seven publications supply 47 readings after
  24 h. This includes hepatic impairment and the shared single-agent curve
  in Macha 2014. A zero at 72 h in Chen fed enters absolute errors only.
  Weight times within groups, groups within papers and papers equally.
* Six more series complete the paired comparisons. In a separate analysis
  use the two common times beyond day one per pair. The 10 mg control
  was read twice. Those readings do not represent separate control groups.
* Five fed FDA curves have 13 visible later markers. Use 34 and 48 h for
  comparisons as in the [registration review](EXPOSURE_MONITOR_FDA.md).
  Average over both times, then over trials. Preserve 72 h where visible.

Report MAE in ng/mL and exp(mean absolute natural log error), with 1 best.
The bias is forecast minus observed. Keep time-specific mean concentration
ratios separate from reported geometric mean exposure ratios.

## Change to integration

Work from the same two fed and three fasted templates and the four
independent Gaussian log coordinates of the [earlier prior](exposure_reweight.py).
The standard deviations for absorption, transit, overall tempo and exposure
are 0.18, 0.29, 0.12 and 0.21. Use a scrambled Sobol net and invert
the normal CDF within ±3.5 standard deviations on every coordinate. This
omits 0.186% of the unbounded joint prior. This is a bounded sensitivity
run. Comparing it with Gauss–Hermite changes both integration and support.
A small omitted prior probability need not be small after conditioning.

1. Within each of eight scrambles (seeds 19000 through 19007), reuse
   2,048 points across templates and disposition cells. Weight each template
   equally. Use all 27 clearance, storage and exchange combinations with
   the original product probabilities for the wide prior. The narrow prior
   takes just the central cell.
2. Propagate every path under the [same regional equations](EXPOSURE_REGIONAL.md).
   Across 884,736 fed and 1,327,104 fasted paths the largest unit mass
   discrepancy or negativity was below 3 × 10⁻¹⁰. These are integration
   points. The number of clinical subjects has not changed.
3. Pool prior weights **before** conditioning on the observed plasma means.
   The [bounded log-entry integral](EXPOSURE_LATE.md) and observation widths
   are unchanged. Compute the normal log CDF with SciPy's `log_ndtr`.
   Simulate each arm separately using only its early observations.
4. Repeat with each scramble separately and with the initial 512 points
   per scramble. For integration differences only, weight every one of
   the 74 later predictions equally and compare to the pooled estimate.
   These differences are numerical, distinct from clinical discrepancies.

## What changed

Base uses 1, 2 and 6 h. The last first-day reading L is 23 h in the
breakfast comparison and 24 h elsewhere. Rescaling multiplies the base
curve by observed/predicted at L. Holding uses that observation unchanged.

| Method | Primary FDA, MAE / factor | Other FDA | Reference papers | Paired ratio factor |
|---|---:|---:|---:|---:|
| Base | 2.578 / 1.664 | 2.124 / 1.434 | 2.244 / 1.483 | 1.734 |
| Narrow + 12 + L | 1.134 / 1.261 | 1.210 / 1.272 | 1.196 / 1.283 | 1.234 |
| Wide through 6 | 2.950 / 1.729 | 2.456 / 1.475 | 2.217 / 1.462 | 1.748 |
| Wide + 12 | 0.532 / 1.123 | 0.490 / 1.096 | 1.462 / 1.335 | 1.428 |
| Wide + L | 0.521 / 1.134 | 0.666 / 1.146 | 1.214 / 1.276 | 1.121 |
| **Wide + 12 + L** | **0.515 / 1.135** | **0.645 / 1.143** | **1.279 / 1.291** | **1.180** |
| Rescaled | 1.025 / 1.276 | 1.228 / 1.272 | 1.356 / 1.316 | 1.190 |
| Held | 9.285 / 3.547 | 11.714 / 3.582 | 19.279 / 4.941 | 1.146 |

The reference bias goes from −0.723 to +0.235 ng/mL. The 12 h sample
hurts some objectives. Changing to the averaged 10 mg control for both
applicable partners gives ratio factors of 1.787 (base), 1.174 (wide + L),
1.178 (wide + both) and 1.198 (held). This flips the ordering of the last
two approaches. Recompute via `exposure_monitor.contrasts` with `shared=True`
after converting JSON time keys to numbers. The [interactive comparison](EXPOSURE_PAIRED.md)
uses the separate figure readings and shows the two concentrations.

| Trial | Base MAE | Rescaled MAE | Wide + 12 + L MAE | Predicted vs plotted, 34 h | At 48 h |
|---|---:|---:|---:|---:|---:|
| 1276.15 | 3.707 | 1.490 | 0.782 | 8.93 vs 8.16 | 4.29 vs 3.50 |
| 1276.28 | 1.448 | 0.560 | 0.248 | 3.56 vs 3.26 | 1.65 vs 1.46 |
| 1275.3 | 3.116 | 1.479 | 0.785 | 9.80 vs 9.04 | 4.69 vs 3.88 |
| 1361.3 | 2.444 | 1.645 | 0.865 | 9.75 vs 8.82 | 4.44 vs 3.64 |
| 1361.11 | 0.812 | 0.559 | 0.284 | 4.03 vs 3.72 | 1.87 vs 1.61 |

Each of eight separate integrations passes the original two-trial
improvement rule. Primary MAE ranges from 0.506 to 0.533. The nested
quarter gives 0.514, with maximum difference across *all* 74 model
predictions 0.0231 ng/mL in Zhao 25 mg. Mean differences from the full
estimate are 0.0058, 0.1585 and 0.1116 ng/mL for the nested quarter and
the original three- and five-node grids per dimension. Corresponding base
differences are 0.0100, 0.3001 and 0.0998. For 1361.3 the three-node
base differs by 2.41 ng/mL at one time. It was fortuitously closer to
the data. Do not select the solver using clinical fit.

The number of publications, matrix, clock uncertainty, graphical
resolution, arithmetic vs geometric means, meal assignments and assumed
PK variability all constrain interpretation. The scramble range measures
integration sensitivity. It supplies no patient uncertainty interval.
[Sources and adapted observations, CC BY-SA 4.0](EXPOSURE_CURATED.md#attribution-and-files).

## Reproduction

Use the project environment with NumPy and SciPy. For the archived run
the versions were 2.5.5 and 1.18.1. Start at the repository root. Allow
several GB of memory and CPU time for the full integration.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -m tools.evidence.exposure_integration --out /tmp/recheck.json
python -m pytest -q tests/test_exposure_integration.py
```

The test re-scores the archived predictions, checks the prefix rule and
compares the bounded integral with its independent scalar implementation.
The [source checks](EXPOSURE_MONITOR_FDA.md#reproduction) are separate.
