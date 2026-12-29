# Entry times when only grouped masses survive

[Secondary analysis plan at 90971d3f](https://github.com/yj-yu/human-worldmodel/blob/90971d3f/tools/evidence/MEAL_RESOLUTION_PROTOCOL.md) · [Minute design](MEAL_TIME.md) · [Executable analysis](meal_resolution.py) · [Machine-readable results](meal_resolution_results.json) · [Browser](https://yj-yu.github.io/human-worldmodel/#world/jets/map)

A model can approximate its own continuous-time answer accurately and still leave the direction unresolved in a table of hourly or even minute totals. We check these two issues separately. The example uses a synthetic meal and virtual glucose mark. No human isotope result was used to set or score these equations. The [discrepancy in a plasma comparison](ORAL_LABEL.md) remains.

## Selection and entry times

Let T be the entry time of a unit drawn from all marked systemic input through the pin and κ its conditional probability of recovery in the target cup given T. For positive recovery, the difference in mean entry times is

```text
Δ = E[T κ] / E[κ] − E[T] = Cov(T, κ) / E[κ].
```

For independent copies T and T′, twice the covariance is the expectation of (T−T′)(κ(T)−κ(T′)). Thus a decreasing recovery function suffices for an earlier mean among recovered units. Neither a delayed ureter pulse nor conservation alone implies this ordering. A withdrawal can preferentially remove early entrants.

With fixed upstream flows let A denote the systemic input mass, C the marked mass in the cup, S the total glucose there. Removing a fraction f at an earlier instant changes the last two quantities to C−fR and S−fQ. R and Q denote earlier marked and total stocks that would otherwise survive to collection. With μ the mean of all entry times and M the first moment in the cup, let N be the corresponding moment for R. Then

```text
Δ(f) = [M − μ C − f (N − μ R)] / (C − fR).
```

On the positive-mass interval the derivative has constant sign, since its numerator is MR−CN. There is at most one isolated crossing. If both linear coefficients vanish the means coincide throughout. Absolute recovered marked mass cannot increase. Its share of glucose rises exactly if CQ > RS, provided the cup still contains glucose. These identities assume passive proportional withdrawal, unchanged production and subsequent proportional mixing.

## What binning alone leaves unknown

In each bin [lᵢ, rᵢ] retain Aᵢ and Cᵢ, with 0 ≤ Cᵢ ≤ Aᵢ and totals A, C positive. The recovered units enter **both** means. Their coefficient in Δ is (1/C−1/A) and the other units' coefficient is −1/A. Hence the sharp lower limit using only those masses and boundaries is

```text
Σᵢ [(1/C − 1/A) Cᵢ lᵢ − (Aᵢ − Cᵢ) rᵢ / A].
```

Swap left and right for the upper limit. Place the recovered mass at one end of each bin and its complement at the opposite end to approach either limit. For equal width h the result is the midpoint estimate ± h(1−C/A). If a short final bin is present, keep its actual edges. These are information bounds after deliberately discarding within-bin dynamics. Their endpoints need not be possible under the full simulator. When C=0 the conditional mean is undefined. The bounds require marked masses and cannot be inferred from unlabelled glucose or urine volumes.

## Computation

The browser's per-minute definition is unchanged. To obtain the continuous comparison within that model, integrate the stored first moment z of entry times alongside the given linearly changing pool B. The marked supply L, total exit O and urinary exit U are constant over each minute. The collection coefficient w changes at packet production boundaries.

```text
forward      z′ = t L − (O/B) z         M = ∫ w U z/B dt
backwards    p′ = (O p − w U)/B         M = ∫ t L p dt
```

Start z at zero and set p to zero at the pin. Integration by parts on pz gives the equality. The mean of all input uses minute midpoints exactly under uniform input. Reconstruction splits both ducts, target cutoffs and withdrawals. Classical RK4 uses at most 2.5 seconds per step with a reverse check at 1.25 seconds. All comparisons use the original fixed upstream profile.

The numerical guard caught a development error in the first forward implementation, which used the end time to form the last stage instead of the midpoint derivative. The first discrepancy was 9.65 × 10⁻⁶ min. The corrected code also has a closed-form constant-pool test. A separate strict equality check initially compared two differently summed copies of the same minute inputs. The maximum discrepancy in the reference pair was 5.69 × 10⁻¹⁴ mg. The script now uses the original identical minute values and independently checks each sum.

## Results

All 96 whole-meal contrasts were negative with a continuous-time median of −8.8615 min and range −18.1019 to −3.6887 min. Absolute differences from the midpoint version had median 0.002252 min (0.135 s) and maximum 0.005628 min (0.338 s). Across 256 additional pairs, both calculations gave 168 negative-to-positive changes, including the same 149 below −1 and above +1 min. No mean was undefined.

| Width in min | Strictly negative from grouped data, of 96 | Negative then positive, of 256 | Among the 149 stronger changes |
| ---: | ---: | ---: | ---: |
| 1 | 96 | 149 | 149 |
| 5 | 92 | 106 | 106 |
| 15 | 6 | 11 | 11 |
| 30 | 0 | 0 | 0 |
| 60 | 0 | 0 | 0 |

The 75 g example with an optional withdrawal at 80 min and collection at 140 min gives a continuous crossing at 82.4765% and midpoint crossing at 82.4758%. With only the one-minute totals, the interval touches or spans zero between 77.3954% and 87.2626%. A crossing computed to many digits therefore need not be identifiable from an exported table of marked masses.

All 98 initial cases including the two portion checks agreed between integration directions to within 4.7 × 10⁻¹² min. Halving the maximum step changed means by less than 2.8 × 10⁻¹² min. All 394 rows respected every interval. Maximum mass discrepancies were below 5 × 10⁻¹³ mg. Limits near zero used the planned 10⁻⁹ min tolerance. A pair of endpoint means is classified separately for each withdrawal. No consistency across possible unobserved times in different days is assumed.

## Reproduce

```sh
python -m tools.evidence.meal_resolution --csv /tmp/resolution.csv
python -m pytest tests/test_meal_resolution.py tests/test_jet_origins.py
```

Use `--write` to regenerate the aggregate JSON. The CSV starts with 98 original rows. It then contains 40 reference days (gap 0) and 256 modified days. Match each modified day to the reference by meal, exchange and target minute. Intervals use minutes after the start. The 300 g example exceeds the 160 g project comparison range. These counts describe a constructed grid, with shared control simulations, and provide no evidence about prevalence or an individual's collection schedule.
