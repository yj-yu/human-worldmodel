# Can an extra minute of oxygen history explain CO₂ output?

[Plan committed before estimation](https://github.com/yj-yu/human-worldmodel/blob/289e495b006aa425600cd4202635f090133b869d/tools/evidence/GAS_EXCHANGE_PROTOCOL.md) · [Source reduction](gas_source.py) · [Estimation and tests on unseen codes](mouth_gas.py) · [Numerical results](mouth_gas_results.json) · [Synthetic controls](../../tests/test_mouth_gas.py)

**The development gain did not transfer.** Given this minute's oxygen
uptake, adding the preceding minute reduced mean absolute CO₂ error in
lateral walking. In another walking protocol the overall advantage
disappeared. A prespecified subgroup showed benefit when uptake rose at
least 20%. This subgroup requires knowledge of the target minute. It
cannot be used to forecast a rise. Forecasting CO₂ one minute ahead
without any measurements in that minute also failed to beat persistence
on transfer. Therefore the new body view keeps a simple illustrative
ratio of 0.85 and offers the learned rules for comparison.

## Display bounds added after evaluation

For the [interactive breath](../../docs/88-gas.md), we report the weighted
1st and 99th percentiles of each measured field in the **development**
expired-gas sensitivity analysis. Each code has equal weight, split
equally over its files and then over eligible pairs. We use the current
minute of each such pair, the first ordered point reaching each cumulative
weight and two decimal places. This is post hoc display context. It leaves
the predeclared tests, errors, coefficients and decisions unchanged.
The transfer data supply no limits.

| Quantity | Lower | Upper |
|---|---:|---:|
| Oxygen uptake, mL/min | 157.98 | 2219.57 |
| Carbon dioxide output, mL/min | 131.63 | 2305.57 |
| Expired ventilation, L/min | 4.72 | 55.30 |
| Expired O₂, % | 15.20 | 17.93 |
| Expired CO₂, % | 2.93 | 5.69 |

These are marginal ranges. Even combinations within all five can be
implausible. Neither a flag nor its absence has a clinical interpretation.

## Data and scope

Both studies are released through the Repositorio de datos abiertos de
investigación de Uruguay under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We selected six fields, formed nonoverlapping minutes, fitted linear
coefficients, compared errors and derived volume balances.

- Development uses Carlo Biancardi, Renata Bona and Alberto Parada (2025),
  [Breath-by-breath cardiometabolic data during lateral walking](https://doi.org/10.60895/redata/gxgohs).
  Test an entire participant code at a time, including every file with
  that code. Then fit once across this development source for transfer.
- Transfer without tuning uses Carol Torres, Carlo Biancardi and Gabriel
  Fábrica (2025), [Breath-by-breath cardiometabolic data during walking
  and tango walk at self-selected speed](https://doi.org/10.60895/redata/mzjkha).
  Analyze the complete recordings, including rest and transitions. No
  pairing across studies. Overlap of authors and measurement equipment
  limits generalization. We do not know whether people overlap.

| Filter | Lateral | Walking and tango |
|---|---:|---:|
| Files / codes | 51 / 24 | 17 / 17 |
| Source rows | 44,711 | 8,170 |
| Clock reversals / ties | 0 / 4 | 2 / 1 |
| Initial rows / intervals over 15 s | 51 / 61 | 19 / 50 |
| Other exclusions for flux availability | 0 | 0 |
| Used breath intervals | 44,595 | 8,100 |
| Bins with at least one usable interval | 1,982 | 464 |
| Excluded for fewer than eight breaths | 37 | 40 |
| Further excluded below 45 s coverage | 53 | 27 |
| Eligible minutes | 1,892 | 397 |
| No eligible direct predecessor | 88 | 48 |
| Adjacent pairs | 1,804 | 349 |

An interval belongs to its end time, truncated at the minute's left
edge. No target measurement is used for an earlier minute. Each code has
one vote, split equally over its eligible files and then over eligible
pairs per file. The analysis uses neither participant traits nor movement
labels. Only aggregate parameters and errors are published.

## Conditional estimate and true forecast

U denotes pulmonary O₂ uptake, C denotes CO₂ output and subscript 0 is
the preceding minute. All fluxes and errors below use mL/min. MAE is mean
absolute error, bias is estimate minus observation and RMSE is root mean
squared error. The first three rules receive **observed U in the target
minute**. They do not predict what a person will do. Equations show the
fit on the complete development set, rounded here for presentation.
Internal results always use the fit excluding the target code.

| Rule | Lateral MAE | Bias | RMSE | Transfer MAE | Bias | RMSE |
|---|---:|---:|---:|---:|---:|---:|
| 0.85 U | 117.07 | −111.81 | 168.33 | 43.24 | −32.19 | 69.96 |
| 1.00424 U | 71.74 | +6.14 | 104.35 | 51.06 | +36.58 | 71.81 |
| 0.86864 U + 0.14528 U₀ | 67.44 | +9.56 | 99.15 | 51.18 | +37.48 | 70.41 |
| Carry C₀ forward | 148.83 | −29.24 | 225.64 | 64.30 | −23.54 | 103.32 |
| 0.99994 C₀ | 148.88 | −29.26 | 225.66 | 64.30 | −23.56 | 103.33 |
| 0.48918 U₀ + 0.51791 C₀ | 147.69 | −21.09 | 221.69 | 66.87 | −3.79 | 101.51 |

| Difference in MAE | Estimate | Codes improved | Omit one code | Paired resampling, 95% |
|---|---:|---:|---:|---:|
| Lag minus ratio, development | −4.29 | 17/24 | −4.70 to −3.59 | −6.78 to −2.00 |
| **Lag minus ratio, transfer** | **+0.13** | **6/17** | **−0.14 to +0.51** | **−1.14 to +1.33** |
| Forecast minus carry, development | −1.15 | 15/24 | −2.15 to −0.23 | −4.82 to +2.74 |
| Forecast minus carry, transfer | +2.58 | 6/17 | +1.40 to +3.29 | −0.46 to +6.04 |

Differences use unrounded estimates. Negative favors the more complex
rule. Resampling draws 10,000 paired sets of code averages with replacement,
without refitting. These are descriptive ranges for these recordings.
The transfer forecast's RMSE and bias improved while its MAE increased.
Neither result establishes clinical accuracy.

## Changes in uptake

| Change in U | Development pairs | Lag minus ratio | Transfer pairs | Lag minus ratio |
|---|---:|---:|---:|---:|
| Rise ≥20% | 450 | −9.32 | 77 | −11.16 |
| Fall ≥20% | 362 | −12.74 | 35 | +6.96 |
| Remaining pairs | 992 | −0.06 | 237 | +2.55 |

In transfer rises the lag rule improved 14/17 code means (paired
resampling range −17.43 to −3.90 mL/min). In falls only 3/16 improved.
Subsets renormalize weights. A device lag, speed, physiology and movement
of the window can all produce a history effect. The model cannot separate
them. Shifting all bins by 30 s produced overall lag contrasts of −3.53
and +0.14 mL/min. Giving every eligible breath the same weight produced
−4.40 and +0.05 mL/min.

## Gas balance audit

Convert minute ventilation from BTPS to standard dry volume E by
multiplying by 1,000 × 713/760 × 273.15/310.15. Assume 760 mmHg ambient,
47 mmHg saturated water vapor and constant dry inspired fractions
20.93% O₂ and 0.04% CO₂. Conservation of inert gas gives inspired volume
I = E + U − C. Mixed expired fractions equal (0.2093 I − U)/E and
(0.0004 I + C)/E. Compare to VE-weighted observed FeO2 and FeCO2.

| MAE, percentage points | Development O₂ | CO₂ | Transfer O₂ | CO₂ |
|---|---:|---:|---:|---:|
| Observed U, C, VE | 0.028 | 0.028 | 0.042 | 0.039 |
| Observed U, VE and lag estimate of C | 0.072 | 0.358 | 0.066 | 0.386 |

All 2,153 pairs passed the mixture feasibility check. These fields from
the same instruments are interdependent. Small errors show numerical
agreement with the conversion, with no independent gas validation.
Mixed expired fractions include air from the conducting airways. They
cannot supply arterial saturation, local gas tensions, gas exchange by
an individual alveolus, tissue respiratory quotient or dietary fuel use.
The app substitutes simulated U and VE. The errors above do **not**
describe its end-to-end uncertainty or a particular user.

## Reproduction

Use a private scratch directory outside the repository. Python and NumPy
are sufficient. The reader verifies SHA-256 for each file. Fitting and
export use no network. No measurements, subject keys or metadata are
needed by the browser.

```bash
work=$(mktemp -d)
curl -fsSL https://redata.anii.org.uy/api/access/datafile/2307 -o "$work/lateral.json"
curl -fsSL https://redata.anii.org.uy/api/access/datafile/2273 -o "$work/walk.json"
python tools/evidence/mouth_gas.py "$work" --check
python -m pytest -q tests/test_mouth_gas.py
```

The related [Molina Arias study](README.md) checks whole-body oxygen
and heart rate in free walking and has its own separate analysis script.
