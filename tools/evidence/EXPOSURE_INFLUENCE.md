# How strongly does each blood draw affect the later plasma estimate?

[Compare the four combinations](https://yj-yu.github.io/human-worldmodel/#world/exposure/paired/rifampicin) · [Plasma replay](EXPOSURE_PAIRED.md) · [Numerical checks](EXPOSURE_INTEGRATION.md) · [Machine-readable results](exposure_influence.json)

## Case review

For single-dose rifampicin the arm on empagliflozin alone has a 48 h
estimate of 1.679 ng/mL given 1, 2, 6 and 24 h means. Including the 12 h
mean barely moves it, to 1.676. In the combined arm the same change in
schedule takes 1.712 down to 1.227. The predicted ratio falls from 1.02
to 0.73, farther from the observed 0.96. The extra 12 h mean in the
combined arm (35.13 ng/mL) is **higher** than the previously reconstructed
30.74. A higher intermediate reading can imply a steeper decline when the
24 h reading stays fixed. Reweighting changes the whole curve. This alone
cannot identify a mechanism of elimination.

Start with the full panel. Change only one *combined* arm input and
compute the percentage change in the 48 h ratio of means.

| Draw (h) | −5% | −1% | +1% | +5% |
| ---: | ---: | ---: | ---: | ---: |
| 1 | +2.94 | +0.57 | −0.56 | −2.67 |
| 2 | +4.05 | +0.73 | −0.70 | −3.14 |
| 6 | −14.38 | −3.17 | +3.27 | +16.57 |
| 12 | +16.37 | +3.06 | −2.93 | −13.35 |
| 24 | −9.11 | −1.93 | +1.97 | +10.11 |

These are conditional stress tests on a fitted estimator. A change to
one group mean while holding other draws fixed may be unlikely. In
particular the assumed log noise is only 0.02 at 6 h, versus 0.08 at
12 h. No sampling covariance or assay accuracy is inferred from this
exercise. No later value participates in reweighting.

## Calculation

[exposure_offsets.py](exposure_offsets.py) recomputes the conditional
expectation from the complete original prior for each changed reading.
There are 4 pairs × 2 arms × (3 + 3 + 4 + 4 + 5) readings × 4 shifts
= 608 computations, each evaluated at the two common late draws.
The browser uses the recomputed values. A shift to the control changes
the denominator. The unperturbed 3D replay and dose remain fixed.

[exposure_influence.py](exposure_influence.py) also calculates the
local slope for 27 arms with the full panel and for the other four
schedules in the eight paired series. Let C_t denote latent plasma
concentration, y_j a reported mean and σ_j its assumed log noise.
Differentiating the normalized weights gives

```text
∂ log E[C_t | y] / ∂ log y_j = Cov(C_t, log C_j | y) / (σ_j² E[C_t | y]).
```

Use the negative of the control slope for the ratio. Conditional on a
path, the log portal entry correction has normal location μ and width
s, truncated above at −log f to keep entry ≤ 1. Its ordinary expectation
is μ − s λ(u) with u = (−log f − μ)/s and λ = φ/Φ. Tilting by entry
shifts that mean to μ + s² − s λ(u − s). Thus the two terms in the
covariance integrate entry analytically, including truncation.

* At every positive clock time in the full-panel rifampicin combination
  and the fed 25 mg XR series, a central difference of step 0.0001 on
  the log scale differs from the analytic slope by at most 0.00000110.
  A wider symmetric log displacement of 0.01 is supplied separately.
  The table above uses ordinary percentages.
* Restrict the existing continuous nodes from ±3.5 to ±3 standard
  deviations, renormalize, and repeat. At most 1.91% of full-panel
  posterior mass is removed (three10T). The largest absolute change
  in any of the 74 late concentrations is 0.0115 ng/mL (moderate
  hepatic impairment, 48 h). This checks one tail restriction only.
  It does not establish robustness to the observation model or the
  choice of physiology.

Run in the [integration environment](EXPOSURE_INTEGRATION.md) with
NumPy and SciPy, from the repository root.

```sh
python -m tools.evidence.exposure_influence --out /tmp/influence.json
python -m tools.evidence.exposure_offsets --asset /tmp/offsets.js
python -m pytest -q tests/test_exposure_influence.py
```

Results use aggregate curves, including readings from
[Alejandro et al. 2026](https://doi.org/10.5281/zenodo.18480677)
adapted under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
See [the observation manifest](EXPOSURE_MONITOR.md) for sources.
A sensitivity to reading error supplies no estimate of individual drug
effects, treatment safety, or suitable dosing.
