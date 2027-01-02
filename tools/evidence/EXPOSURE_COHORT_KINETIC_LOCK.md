# Six forecasts at hour two

[Design](EXPOSURE_COHORT_KINETIC_PLAN.md) · [Prior commit](https://github.com/yj-yu/human-worldmodel/commit/c9d4143f04cef4dfb961b9aadd905523c6ae643c) · [Forecast summaries](cohort_kinetic_lock.json)

We verified the fixed sources and recovered the exact nominal grid of
nine visits each. Concentrations were converted for the first five
times per person only and matched back to the corresponding source
figure table. Held values never entered this step. The output contains
averages of the six forecasts at each time, in ng/mL.

| Method | 150 min | 180 min | 210 min | 240 min |
|---|---:|---:|---:|---:|
| Unconditioned virtual median | 81.52 | 67.77 | 56.66 | 47.99 |
| Latest sample held constant | 73.31 | 73.31 | 73.31 | 73.31 |
| Median curve scaled at hour two | 60.74 | 50.49 | 42.21 | 35.76 |
| Condition on five samples | 76.60 | 65.77 | 57.24 | 50.30 |

The five-sample estimate and the scaling rule differ, especially at
hour four. The median effective number of weighted draws is 535
(minimum 304) out of 65,536. The largest share is 3.69%. These are
numerical diagnostics, not numbers of patients. Mean width between
the latent 10th and 90th percentiles falls from 62.88 to 27.40 ng/mL.
An interval can narrow even when the forecast gets worse.

Use the [source reader](cohort_kinetic_source.py) with an external
working directory. It downloads published digitizations, which contain
individual series. Keep the files out of the repository. Derived
summary data use the attribution and [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
terms in the design.

```sh
umask 077
python -m tools.evidence.cohort_kinetic_source ../hwm-six --fetch
python -m tools.evidence.cohort_kinetic_lock ../hwm-six --cache ../synthetic-plasma.npy --check
```
