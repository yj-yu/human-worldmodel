# Post-meal cycling fit and external forecasts

[Analysis plan](MEAL_RIDE_PLAN.md) at `79e39cab1bc59836f2d4a331601a8f8a0d53a3bd`.
Only [the Dublin group curves](meal_ride_curves.py) enter estimation.
No external outcome table is loaded. The Frankfurt results were already
known when selecting the model. The full Dunedin paper was available,
and its design and measurement times were used when making the predictions.

| File | SHA-256 |
| --- | --- |
| [Dublin fit and checks](meal_ride_fit.json) | `6ec25e3e3ac2e137f3d81dd61cc5c7a3cb8c48098fbebc9bc8ad98f120c376f0` |
| [Frankfurt and Dunedin forecasts](meal_ride_predictions.json) | `bfd8fd9272de475f07581a02ffc504d5428fdec0c48edbaff7cb66298b049346` |

Reproduce from this commit, with Node and NumPy. Full precision is
used in memory and values are serialized to eight decimal places.
Seed 20261231 fixes the panel perturbations. Their pointwise quantiles
cover a digitization sensitivity calculation only.

```sh
python tools/evidence/meal_ride_fit.py --check
python -m pytest -q tests/test_meal_ride.py
```

Mean absolute error for the difference from continued sitting, mg/dL,
on the original Dublin instrument clocks strictly after minute 30.

| Fit → score | Fingerstick | Studio | Predict zero | Sensor | Filtered fingerstick fit | Filtered Studio | Predict zero |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pooled → pooled | 3.76 | 11.27 | 14.84 | 2.44 | 8.21 | 8.41 | 9.89 |
| First → second | 5.08 | 9.40 | 13.36 | 5.28 | 11.41 | 10.07 | 10.48 |
| Second → first | 5.07 | 12.91 | 17.06 | 5.42 | 6.79 | 8.21 | 9.84 |

The same 12 people contributed to both sets of visits. The first row
is apparent training fit. The repeat checks reuse participants and a
fixed exercise schedule. None estimates an error for individuals.

Source and adaptation credit · Merlo, Nolan, Branigan, Holton,
Fitzgibbon and Horner, *Experimental Physiology* (2026),
[Fig. 2 and Fig. A2, Tables 1 and A5](https://doi.org/10.1113/EP093894),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We digitized the group means and computed differences. Capillary
rest at 35 min differs by about 0.28 mmol/L between Fig. 2 and the
average of two Fig. A2 panels. The Fig. A2 second capillary contrast
at 60 min is roughly −1.26 mmol/L versus −1.8 printed in Table A5.
We keep the discrepancies. Measurement and processing details beyond
the public summaries cannot be recovered from them.
