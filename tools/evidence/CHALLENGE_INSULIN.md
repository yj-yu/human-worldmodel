# Which insulin measurements matter for a forecast?

[Exploratory plan](https://github.com/yj-yu/human-worldmodel/blob/ba3ba884bd5cd72232f04fc62146eb3210ac8cf0/tools/evidence/CHALLENGE_INSULIN_PLAN.md) · [Six frozen fits](https://github.com/yj-yu/human-worldmodel/blob/bd77a1996fdb7ea1601c138c08d8f450fb6b51c7/tools/evidence/challenge_insulin_fit.json) · [Numerical results](challenge_insulin_results.json) · [Primary study, participants and sources](CHALLENGE.md) · [Test in ten additional people](CHALLENGE_SITES.md)

**The feature most heavily used by one model can add little when another is retrained.** With a frozen two-step model, pairing each person's insulin history with their glucose instead of using someone else's history lowered mean absolute error (MAE) by 3.31 mg/dL. Of this, 2.83 mg/dL was attributed to the 30-to-60 minute change in log insulin. In a direct model refitted on glucose, adding just this change lowered error by 0.40 mg/dL. The comparisons ask different questions.

The analysis followed inspection of the original SUGAR test errors and slopes. Its 95 records had already been evaluated. We fixed the decomposition and then the six reduced fits before calculating these new outcomes. These remain exploratory results on the original external sample. The intervals below condition on development and omit uncertainty from hypothesis selection, study matching and testing multiple hypotheses.

## Reduce the two-step equation

Use row vectors. For the four-step model define A = I + B − D and J = D + V. With normalization as in the [plan](CHALLENGE_PROTOCOL.md), the forecast at two hours from measurements through one hour is

```text
x₄ = p₃ + p₂ J + x₀ (A + A J) − x₁ V J + x₂ (J J − V)
```

Here p is a clock-specific offset. This identity holds when the floor is inactive, which was true for all 95 full-input forecasts. Maximum discrepancy from running both steps was 1.4 × 10⁻¹⁵ in normalized units. This reduction exposes a plain affine map with one coefficient per assay. The effect on the **predicted** endpoint per unit change in log((1 + insulin)/11) at 0, 30 and 60 minutes is respectively +2.00, +11.75 and −15.77 mg/dL holding the other five readings fixed.

Let z₀, z₁ and z₂ be those log measurements. Their invertible coordinates and corresponding slopes are

| Component | Definition | Slope in mg/dL per unit |
|---|---|---:|
| L · level | average of all three | −2.01 |
| R · rise | (z₁ + z₂)/2 − z₀ | −2.67 |
| T · late change | z₂ − z₁ | −13.76 |

Adding the same constant to all three log inputs affects L alone. Changing T with L and R fixed raises one log observation and lowers the other equally. The slopes describe the predictor. They cannot identify an insulin effect, peak time, sensitivity or benefit of additional testing.

## Exchange within the external study

For each of 95 recipients and each of the 94 possible other donors, keep the recipient's glucose values. Take all missing coordinates from **one** donor. Reconstruct the three insulin inputs, clamp any negative values to zero and run the actual two-step model. Each row below averages over 8,930 ordered pairs. Some exchanges combine signals that would not occur in the same person.

| Coordinates from recipient | MAE | Pairs with clamped inputs |
|---|---:|---:|
| None | 24.719 | 0 |
| L | 24.539 | 3 |
| R | 24.486 | 3 |
| L, R | 24.313 | 0 |
| T | 21.961 | 0 |
| L, T | 21.757 | 3 |
| R, T | 21.601 | 3 |
| All | 21.404 | 0 |

There was one clamped input in each affected pair and no negative forecast. Average the incremental loss reduction along the six orders of restoring L, R and T, giving an additive Shapley decomposition of this particular exchange. Each delete-one jackknife sample removes every pair involving the omitted person. The approximate 95% intervals use a t multiplier with 94 degrees of freedom. There are **95** sampling units.

| Component | Reduction in MAE | Approx. 95% interval |
|---|---:|---:|
| L | 0.189 | −0.038 to +0.415 |
| R | 0.293 | +0.075 to +0.512 |
| T | 2.833 | +1.378 to +4.288 |
| All | 3.315 | +1.893 to +4.737 |

The total ranged from 3.029 to 3.486 on deleting one person. Sending someone else's insulin history through a joint predictor can disrupt its learned covariance with glucose. This exchange is neither a missing-data policy nor a test of causality.

## Train the smaller models directly

Each regresses the two-hour glucose excursion on fasting glucose, the earlier two excursions, an intercept and the specified insulin summary. Penalty selection by leaving out each of the 57 Norwegian participants, then refitting on all 57. The 10,000 paired resamples of external people reuse seed 122123. Negative changes favor the extra information. All post-load insulin values were positive, so the unshifted log ratio includes everyone.

| Additional variable(s) | Ridge | Development MAE | SUGAR MAE | Difference vs none [95% interval] | Improved out of 95 |
|---|---:|---:|---:|---:|---:|
| None | 10 | 20.78 | 23.44 | — | — |
| L | 1 | 19.92 | 24.74 | +1.30 [−1.01, +3.56] | 43 |
| R | 10 | 20.93 | 22.61 | −0.82 [−1.38, −0.29] | 55 |
| T | 10 | 20.77 | 23.03 | −0.40 [−0.74, −0.07] | 56 |
| L, R, T | 10 | 20.19 | 21.91 | −1.52 [−2.65, −0.40] | 64 |
| log(insulin₆₀ / insulin₃₀) | 10 | 20.77 | 23.03 | −0.41 [−0.75, −0.07] | 57 |

The development winner, L alone, had the highest test error. T by itself had less estimated incremental value than R despite the larger exchange allocation. Changing a basis changes the ridge penalty's geometry, so the three-component regression can differ from the earlier direct fit spanning the same columns. Clinical value, cost and assay reproducibility remain untested. The next test should fix the direct T versus glucose-only contrast on a further independent 75 g archive, retain strong simple controls and disclose any prior use.

## Reproduce

After the [two downloads](CHALLENGE.md#reproduce), run

```sh
python tools/evidence/challenge_insulin_fit.py "$lab" --check
python tools/evidence/challenge_insulin_study.py "$lab" --check
python tools/evidence/challenge_insulin_check.py "$lab"
python -m pytest -q tests/test_challenge_insulin.py
```

The standard-library check reads the archived sheet as XML and recomputes 71,440 pair forecasts as scalar operations. It also checks the six direct errors and the component allocation by subset size. The synthetic tests cover the inverse transform, physical participant deletion, the endpoint cutoff, analytical slopes, all eight input combinations and row-plus-column deletion.
