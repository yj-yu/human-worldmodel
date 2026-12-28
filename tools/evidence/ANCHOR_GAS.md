# How long should a model remember a measured respiratory exchange ratio?

[Bilingual research draft](../../docs/research/gas.html) · [Analysis plan before new estimation](https://github.com/yj-yu/human-worldmodel/blob/250aa139d430daed82f0bd385cda4c734db65392/tools/evidence/ANCHOR_GAS_PROTOCOL.md) · [First experiment](GAS_EXCHANGE.md) · [Reader](treadmill_gas.py) · [Estimator](anchor_gas.py) · [All aggregate results](anchor_gas_results.json) · [Tests](../../tests/test_anchor_gas.py)

**A single measured starting ratio helped against the fitted global ratio.
Learning to forget it did not consistently help against keeping it.**
With current O₂ uptake given, the fitted discount reduced mean absolute CO₂
error against the unchanging starting ratio in lateral walking and a second
walking release. It increased error on a third release by 15.89 mL/min. Only
three of six codes improved there. The second result reversed when we moved
the minute boundaries by 30 seconds. The criterion specified before the third
test failed. No change to the app's default or prediction of an individual's
gas exchange follows from this result.

## What the estimator can know

U is oxygen uptake and C is CO₂ output at the mouth in mL/min, averaged
within each eligible minute. A is the ratio C/U in the first eligible minute
of **each contiguous run**, measured again after a gap, restart or new file.
The first minute supplies no target. h counts subsequent adjacent minutes.
This is one reading per run. It is not one reading per person, and it need
not reflect a rested state. The ratio is not the respiratory quotient of
a tissue or a blood gas concentration.

- **Global** uses rU. We estimate r by weighted least squares through zero.
- **Initial** uses AU throughout the run.
- **Discount** uses U × [r + (A − r) × λʰ]. For a given r we choose
  λ from 0 to 1 by 0.01 for the lowest training MAE, breaking ties down.
  The all-development fit gives r = 1.00424 and λ = 0.95. After five
  minutes the initial deviation still has 77% of its starting weight.
- **Previous** uses U × C₋₁/U₋₁ and **Previous + shrinkage** replaces
  A with C₋₁/U₋₁ and h with 1. They use an additional C reading every
  minute. These controls do not enter model selection.
- **Fixed** (0.85U) is the app illustration. **O₂ history** is the earlier
  fit on U and U₋₁. These use no measured C during evaluation.
- **Carry**, **Scaled carry** and **Forecast** are separate true one-minute
  forecasts with the preceding C or preceding U and C only. All other
  rules above observe U in the target minute. They cannot support a
  claim about accurate forwards simulation.

The model is refit leaving out each **entire code**, including its files
and the choice of λ, in the development data. The range of those fitted
λ values was 0.92–0.97, median 0.95. Both transfers use exactly the same coefficients, estimated once
on all development codes. The same procedure applies separately to each sensitivity
analysis. The earlier study had already examined the second dataset.
The treadmill outcomes were withheld until this plan was committed.

## Data and denominators

[Biancardi, Bona and Parada](https://doi.org/10.60895/redata/gxgohs)
and [Torres, Biancardi and Fábrica](https://doi.org/10.60895/redata/mzjkha)
provided the REDATA lateral and walking/tango releases respectively.
[Biancardi (2020), Mendeley Data, v1](https://doi.org/10.17632/vmwrtj29kr.1),
*Cardiopulmonary excercise breath-by-breath data during locomotion in 6
healthy young subjects*, with Germán Pequera, Renata Bona, Artur Bonezi,
Patricia Polero and Carlo Massimo Biancardi, provided the treadmill data.
The three datasets are licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We filtered and aggregated the data, fitted the equations and computed
grouped errors. We did not match any codes across releases. Shared investigators,
measurement equipment and possible participant overlap limit generalization.

| Main analysis | Lateral | Walk/tango | Treadmill |
|---|---:|---:|---:|
| Codes | 24 | 17 | 6 |
| Eligible files | 51 | 17 | 41 |
| Clocked source rows | 44,711 | 8,170 | 6,917 |
| Eligible minutes | 1,892 | 397 | 215 |
| Singletons with no target | 4 | 6 | 8 |
| Runs with a calibration and at least one target | 84 | 42 | 52 |
| Later target minutes | 1,804 | 349 | 155 |

The [original reduction](GAS_EXCHANGE_PROTOCOL.md) and [new
protocol](ANCHOR_GAS_PROTOCOL.md) define the filters. The treadmill release
had one additional workbook with a different schema, clock and units.
Of the 6,917 retained rows, 41 started files, one repeated a clock time,
42 followed a gap over 15 s and 16 lacked usable fluxes. The remaining
6,817 intervals gave 290 bins, of which nine had fewer than eight breaths
and 66 more had under 45 seconds of coverage. Original and augmented
reduction give identical target rows in every setting. Recomputing the
two earlier releases reproduces all overlapping estimates to nine decimal
places.

Each code has equal weight, split equally over its files and then their
eligible targets, recalculated for every subset. No outcome is reported
for a subgroup of fewer than five codes. We cannot infer from these
analyses why the releases differ. Short recordings, activity mix, alignment
and measurement differences could all contribute.

## Errors in mL/min

Each cell gives MAE / signed bias (estimate − observation) / RMSE.

| Rule | Lateral | Walk/tango | Treadmill |
|---|---:|---:|---:|
| Fixed | 117.07 / −111.81 / 168.33 | 43.24 / −32.19 / 69.96 | 194.17 / 54.41 / 234.17 |
| Global | 71.74 / 6.14 / 104.35 | 51.06 / 36.58 / 71.81 | 457.36 / 403.62 / 538.46 |
| O₂ history | 67.44 / 9.56 / 99.15 | 51.18 / 37.48 / 70.41 | 419.75 / 367.05 / 498.93 |
| Initial | 67.07 / −35.96 / 127.62 | 32.83 / −4.88 / 49.38 | 169.17 / 85.46 / 219.31 |
| **Discount** | 61.04 / −19.58 / 111.56 | 30.96 / 7.54 / 48.97 | 185.06 / 103.22 / 234.08 |
| Previous | 36.59 / −4.42 / 56.38 | 17.13 / −2.66 / 29.53 | 106.36 / 20.25 / 157.50 |
| Previous + shrinkage | 35.82 / −3.45 / 55.07 | 16.74 / −0.70 / 28.78 | 106.33 / 39.42 / 157.47 |
| Carry | 148.83 / −29.24 / 225.64 | 64.30 / −23.54 / 103.32 | 338.28 / −321.41 / 524.75 |
| Scaled carry | 148.88 / −29.26 / 225.66 | 64.30 / −23.56 / 103.33 | 338.34 / −321.49 / 524.81 |
| Forecast | 147.69 / −21.09 / 221.69 | 66.87 / −3.79 / 101.51 | 333.48 / −157.41 / 473.06 |

## Paired contrasts

Values below are changes in MAE, discounted minus comparison, with
counts of codes improved. Ranges report the smallest and largest mean
after dropping one code effect, and percentiles 2.5 and 97.5 of 10,000
resamples of whole code effects with seed 20873. These are descriptive.
They condition on the fits, and the within-release folds share training
data. No significance test treats the minutes as independent people.

| Sample | Comparison | Δ MAE | Improved | Delete one | Resampled 95% |
|---|---:|---:|---:|---:|---:|
| Lateral | Global | −10.70 | 16/24 | −16.90 to −7.15 | −26.14 to 6.66 |
| Lateral | Initial | −6.03 | 19/24 | −7.89 to −4.48 | −11.95 to −0.04 |
| Walk/tango | Global | −20.09 | 15/17 | −22.77 to −15.25 | −33.21 to −8.52 |
| Walk/tango | Initial | −1.87 | 10/17 | −3.40 to −0.90 | −6.80 to 3.37 |
| Treadmill | Global | −272.30 | 6/6 | −312.46 to −247.31 | −362.39 to −171.55 |
| Treadmill | Initial | +15.89 | 3/6 | 7.70 to 20.45 | −1.67 to 36.37 |

## Time since the first reading

Each cell gives codes, targets and MAE for global / initial / discount.
The subsets have different membership and weights. They do not trace the
same set of people through time.

| h | Lateral | Walk/tango | Treadmill |
|---|---:|---:|---:|
| 1 | 24, 84 · 56.23 / 22.58 / 22.92 | 17, 42 · 34.07 / 11.12 / 10.87 | 6, 52 · 446.29 / 154.63 / 162.47 |
| 2–4 | 24, 237 · 70.59 / 49.04 / 48.01 | 17, 98 · 37.80 / 19.43 / 18.89 | 6, 81 · 442.25 / 185.47 / 188.07 |
| ≥5 | 24, 1483 · 72.48 / 76.91 / 68.30 | 17, 209 · 57.15 / 41.48 / 38.67 | 1, 22 · suppressed |

Only one treadmill code contributed at h ≥ 5. The same code-count floor
also suppresses treadmill results when U falls at least 20%. Neither
subgroup supports a conclusion about long runs or recovery.

## Sensitivity to the clock and averaging

The alternative offset moves minute boundaries forward by 30 s. The other
analysis gives equal weight to each breath within a bin. Both refit on
the corresponding development reduction. The three MAEs are for
global / initial / discount, followed by discount minus initial and the
number of codes improved.

| Sample | Analysis | λ | Three MAEs | Δ | Improved |
|---|---:|---:|---:|---:|---:|
| Lateral | +30 s | 0.94 | 72.18 / 69.56 / 63.24 | −6.33 | 17/24 |
| Walk/tango | +30 s | 0.94 | 51.50 / 29.05 / 30.50 | +1.44 | 8/17 |
| Treadmill | +30 s | 0.94 | 459.34 / 141.63 / 151.58 | +9.95 | 4/6 |
| Lateral | Equal | 0.95 | 72.78 / 67.35 / 60.05 | −7.31 | 19/24 |
| Walk/tango | Equal | 0.95 | 51.64 / 31.58 / 30.22 | −1.36 | 10/17 |
| Treadmill | Equal | 0.95 | 463.71 / 170.44 / 185.81 | +15.37 | 3/6 |

## Replicating the earlier models

The first three columns are MAE differences for O₂ history minus global
in all minutes and when U changes by at least 20% from the preceding
minute. The last column compares the separate one-minute forecast against
carrying C forward. Parentheses give the count of improving codes.

| Sample | All | Rising | Falling | Forecast |
|---|---:|---:|---:|---:|
| Lateral | −4.29 (17/24) | −9.32 (16/24) | −12.74 (15/24) | −1.15 (15/24) |
| Walk/tango | +0.13 (6/17) | −11.16 (14/17) | +6.96 (3/16) | +2.58 (6/17) |
| Treadmill | −37.61 (6/6) | −117.10 (5/6) | suppressed | −4.80 (2/6) |

The direction of the oxygen-history effect in rising minutes repeats
in all three analyses. This secondary comparison requires the target
minute's oxygen uptake even to identify a rise. The treadmill forecast
decreased the mean error by 4.80 mL/min while helping only two of six
codes. The two walking releases disagree on the mean forecast advantage.
These results support retaining the distinction between sensor-assisted
estimation and a free-running world model. The demo substitutes simulated
U. Its end-to-end error was not tested here.

## Reproduce

Keep all downloads in a private scratch directory outside the repository.
The archive pin covers all 42 workbook payloads irrespective of ZIP
timestamps or order. Only aggregate statistics go into source control.
The Python standard library and NumPy suffice for the analysis.

```bash
work=$(mktemp -d)
curl -fsSL https://redata.anii.org.uy/api/access/datafile/2307 -o "$work/lateral.json"
curl -fsSL https://redata.anii.org.uy/api/access/datafile/2273 -o "$work/walk.json"
curl -fsSL https://data.mendeley.com/public-api/zip/vmwrtj29kr/download/1 -o "$work/locomotion.zip"
python tools/evidence/mouth_gas.py "$work" --check
python tools/evidence/anchor_gas.py "$work" --check
python -m pytest -q tests/test_mouth_gas.py tests/test_anchor_gas.py
```
