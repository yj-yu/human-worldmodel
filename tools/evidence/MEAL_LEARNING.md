# Learning a meal response and checking what transfers

[Plan in Korean](../../docs/17-action-world-model.md) · [Protocol frozen at 0c03fe4](MEAL_PROTOCOL.md) · [Training code](meal_learning.py) · [Population fit](meal_fit.json)

## Training results before external scoring

The learner sees the same four target times in all methods, +15, +30,
+60 and +120 minutes. It estimates changes in sensor glucose, in mg/dL.
The current score uses four horizons. The earlier [eight-horizon
analysis](README.md#separate-meal-comparison-protocol) is not numerically
comparable. All 120 complete breakfasts in the 29-person development
cohort are used. A person's repeat meals stay together. Internal results
below exclude that person from all coefficient and mean estimation.

| Method | MAE | Difference vs fixed | Paired 95% bootstrap interval |
|---|---:|---:|---:|
| Hold baseline | 20.45 | +4.11 | +2.15 to +5.86 |
| Average training response | 17.15 | +0.81 | +0.00 to +1.66 |
| A. Fixed equations | 16.34 | 0 | — |
| B. Ridge residual | 16.63 | +0.30 | −0.48 to +1.06 |
| C. Bounded coefficients | 16.43 | +0.09 | −0.51 to +0.68 |

On all development data the MSE-minimizing setting multiplied mixed-food
emptying by **1.4** and remote insulin sensitivity by **0.6**. Both hit
search limits and four pairs were within 1% of the lowest loss. These
are population-level tuning factors for a reduced model. They cannot
identify a person's physiological parameters. We did not expand the
search grid. Neither learned method reduced internal MAE. The paired
intervals resample held-out errors and omit refitting uncertainty.

The mixed-meal coefficient leaves the separately gated pure glucose
drink unchanged. The sensitivity multiplier acts downstream and does not
change absorption. Consequently none of the fitted changes can repair
the [Bath tracer timing error](GLUCOSE_FLUX.md) for the drink. The
fixed solver and all probes conserve the modeled carbohydrate. That
identity alone cannot verify any particular hidden flux.

## Reproduce the population fit

Use Node and Python with NumPy. Inputs must be outside the checkout.
The download is the [Hall et al. 2018, S6 Data](https://doi.org/10.1371/journal.pbio.2005143.s015)
file from PLOS Biology. The three ingredient vectors in `transfer.py` are
from [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009).
The fitted numbers, summary statistics and plots based on this source
are adaptations under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Credit to Hall et al., [Glucotypes reveal new patterns of glucose
dysregulation](https://doi.org/10.1371/journal.pbio.2005143). Neither
the investigators nor the journal endorsed this learner.

```sh
work=$(mktemp -d)
curl --fail --location --output "$work/hall-s6.tsv" https://ndownloader.figshare.com/files/12486680
python tools/evidence/meal_learning.py "$work/hall-s6.tsv" --check
```

Omitting `--check` rebuilds the fit. This file uses no Duke inputs.
The model checksum for the external experiment is
`da676855a4d766f4e4dbbb3d2373b927a43e7fcdbcd8cbeb8009d4f51335486f`.
Reproduction used CPython 3.12, NumPy 2.5.5 and Node 24 on CPU. The
full JSON includes the grid objective surface. Tests check an exactly
recoverable artificial setting, invariance of a person's held-out
predictions to replacements of all their outcomes and unit and mass
identities. The 9,801 nominal samples for three meals × 27 signals × 121
minutes matched revision `0f98258` exactly before fitting.
