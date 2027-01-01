# Oral arrival repair · development record

[Plan](EXPOSURE_REPAIR_PLAN.md) · [previous transfer](EXPOSURE_TRANSFER.md)
· [frozen forecast](exposure_repair.json)

This is a reanalysis of ten studies. None of their concentrations,
glucose endpoints or interaction pairs count as independent replication
of the second fit. The clinical reference is parent empagliflozin. This
software cannot estimate an appropriate dose or a patient's response.

## Two clocks before the plasma rise

Replace the fixed delay with two successive equal-rate transfers
followed by the existing first-order input. The two new residence
times sum to an Erlang law with mean 2/r and variance 2/r² in hours.
They can represent rate-limited delivery and dispersion across events.
No anatomical times or individual variation were measured here.

    S1' = −r S1
    S2' = r (S1 − S2)
    D'  = r S2 − ka D

The rest of the [mass balance](EXPOSURE_DEVELOPMENT.md) is unchanged.
S1 starts at the full mass. The aggregated depot is S1 + S2 + D. The
plasma curve is a convolution with r²t exp(−rt). The two-pole swap
still works for each formulation separately. Requiring a **shared**
disposition between food conditions constrains the alternatives since
a different ka gives a different swapped Vc/F. The software includes
both a conservative transition calculation by uniformization and a
vectorized integral representation with a coincident-rate limit.
They agree on the new food and fasting profiles.

We divide each original mean curve by its corresponding reported AUC∞.
Fit 40% mean squared log residuals and 60% mean squared deviations
divided by the squared maximum observed concentration on that normalized
scale. Equally weight Sarashina and Jin. Within Sarashina average the
five dose losses and within Jin the two meal losses. Use all legible
positive samples. Optimize in log coordinates over four initializations.
Three starts converged to loss root 0.08668. The other reached 0.09486.
This does not establish a global optimum.

## Scale and separate summary forecasts

Median AUC∞ per mg within and then between ten studies sets CL/F. A
separate peak statistic uses the median within- then between-study ratio
of Cmax to AUC∞. Nine trials have usable peak units. Apply the geometric
mean of two fed/fasted ratios to each endpoint separately. This empirical
peak estimator also absorbs differences in formulation, summary statistics
and study design. Its difference from the maximum of the simulated curve
cannot be attributed entirely to interindividual variation.

| Forecast per mg | Fasted | Fed |
|---|---:|---:|
| Transit rate / h | 8.036 | 5.342 |
| Input rate / h | 0.1865 | 0.1524 |
| Relative extent | 1.000 | 0.7855 |
| AUC∞, ng h/mL | 100.21 | 78.72 |
| Summary Cmax, ng/mL | 14.05 | 8.63 |
| Maximum of mean curve, ng/mL | 11.27 | 7.40 |
| Time of maximum, h | 1.54 | 1.81 |

Vc/F 5.89 L, Vp/F 48.46 L, CL/F 9.98 L/h and Q/F 3.25 L/h. The small
central volume limits interpretations that assume a fully mixed blood
space. For example, assuming whole blood/plasma 0.87 and blood volume
5 L would require at least 4.35 L of actual central volume. This gives
an approximate lower bound of 0.74 on F **under those assumptions**.

In the Jin **training** study, the new 10 mg concentrations at 15,
30 and 60 minutes are 18.1, 57.0 and 103.0 ng/mL (fasted) and 6.9,
26.7 and 60.6 (fed). The measured fasting series starts at 26.9, 102.6
and 165.7. Pooling studies still misses much of the rise. The new
terminal half-life of 13.8 h is longer than both first-fit estimates
for exchange or single space and longer than Jin's reported 8.2–8.3 h.
No attempt to change elimination using the next evaluation set.

## Reproduce

Prepare the previous fit inputs with `python -m tools.evidence.exposure_fetch`
as documented in [the transfer report](EXPOSURE_TRANSFER.md). Supply
that same external directory for both positional arguments below.
Training needs NumPy, SciPy and PyMuPDF. No new network calls.

```sh
python -m tools.evidence.exposure_repair /path/to/inputs /path/to/inputs --out /tmp/repair.json
python -m pytest -q tests/test_kinetic_flow.py tests/test_exposure*.py
```

An independent download with individual study records reproduced the
bulk-derived forecast to the last recorded digit in this environment.
Use tolerances across numerical libraries. No glucose training or new
interaction trial results are included.
