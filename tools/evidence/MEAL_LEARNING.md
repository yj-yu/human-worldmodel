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

## First external test on Duke meal logs

[External evaluator at 275a1c5](meal_external.py) · [Aggregate results](meal_external.json) · [Figure source](meal_figure.py)

**The fitted coefficients did not improve the primary outcome.** Compared
to A, the mean absolute error (MAE) of C was 0.48 mg/dL higher, with a
paired participant bootstrap interval from −0.41 to +1.31. C reduced
average signed error but missed more in absolute terms. A remains the
default. These results concern a historical model of **change in glucose**
over two hours. They do not measure an individual's absolute blood
glucose or validate the optional kidney model.

![Horizon-specific MAE and differences in participant-weighted MAE with paired bootstrap intervals. The update helps at 60 minutes and changes little at 120.](meal_transfer.svg)

### Which records enter the comparison?

The [protocol](MEAL_PROTOCOL.md) and [fitted parameters](meal_fit.json)
were committed at `0c03fe4` and `9c92b73` before external scoring. The
test uses [Cho, Kim, Bent and Dunn, BIG IDEAs Lab Glycemic Variability
and Wearable Device Data, PhysioNet v1.1.3](https://doi.org/10.13026/aw6y-fc44),
under [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
Aggregates and plots are our analysis of those records. We use the
release with corrected food dates.

Of 16 food logs, one lacked the required header. The other files had
1,364 rows. We discarded one invalid start time and grouped the rest by
the first item in each five-minute window. Among 692 groups, we excluded
479 with another logged intake too close, 21 with insufficient monitoring
span, 38 with missing or unsupported nutrients, one with insufficient
baseline and three with missing outcome windows. **14 people and 150
meals** remained. Conditioning on subsequent meals makes this a
retrospective study of isolated recorded events. Actual fasting, timing,
portion accuracy and the absence of unlogged intakes are unknown.

### Primary comparison at +15, +30, +60 and +120 min

All glucose values are in mg/dL. The first three columns give participants
equal weight. Bias is prediction minus observed change. The last column
instead gives meals equal weight. The comparison intervals condition
on the trained coefficients and use 10,000 paired resamples of people.

| Model | MAE | Difference from A [95% interval] | Bias | Meal-weighted MAE |
|---|---:|---:|---:|---:|
| Hold baseline | 22.23 | +4.66 [+2.07, +7.17] | −16.90 | 20.43 |
| Training mean | 19.49 | +1.93 [+0.53, +3.52] | −0.45 | 17.80 |
| A. Fixed | 17.57 | 0 | −3.33 | 16.14 |
| B. Ridge residual | 18.55 | +0.99 [+0.11, +1.88] | +1.54 | 16.87 |
| C. Fitted coefficients | 18.05 | +0.48 [−0.41, +1.31] | +0.55 | 16.65 |

Only **one** meal was in range on all four nutrient axes. Inside the
training range of available carbohydrate (39–50.7 g), A and C had MAE
14.93 and 16.74 respectively (8 people, 13 meals). Outside that range,
they had MAE 17.89 and 18.30 (14 people, 137 meals). People can appear
in both groups. These small subgroups cannot isolate a causal effect of
food composition. Study population, devices and logging practices also
changed. The three training recipes cannot support claims about
extrapolation to a large confectionery meal.

### Secondary question about an observation available by minute 30

All 150 meals had a reading in (25,30] min. At that reading's actual
time `s`, compute the measured change from baseline minus C's predicted
change. For `t` in {60,120}, add that residual times
`exp(−(t−s)/45)` to C's future change. This is a fixed correction to
the **sensor forecast only**. Organ states, balances, parameters and
event histories stay untouched. A reading just after minute 30 is never
eligible, even when it was nearest to minute 30 for primary scoring.

| Method | +60 MAE | +120 MAE | Mean MAE | Bias |
|---|---:|---:|---:|---:|
| C without update | 21.49 | 25.53 | 23.51 | −3.28 |
| Hold latest reading | 23.40 | 25.95 | 24.68 | −14.13 |
| C with decaying update | 17.71 | 25.38 | 21.55 | −5.12 |

The update changed two-horizon MAE by **−1.97 mg/dL** [−2.97, −0.95]
versus C. Nearly all the decrease came at 60 min. Signed bias became
more negative. This secondary comparison has a later information cutoff
than the primary test. It does not establish the best correction rule,
a benefit of fitting C over A or a more accurate internal physiology.
The next evaluation needs a fresh cohort, a matched sensor update on
A, a trend baseline and separately timed transport or excretion data.

### Reproduce the external scores

Run after the population fit above. The first command checks the release
manifest and all required files. With the files already present, omit
`--download` for an offline run. Neither command updates the weights.

```sh
python tools/evidence/meal_external.py "$work/duke" --download --check
python tools/evidence/meal_figure.py --check
```

The external dataset is now a known benchmark. Any future tuning on it
must be labeled as development. The [record for related software by
Yıldız, Akdağlı and Yanık](https://doi.org/10.5281/zenodo.24588241)
describes comparisons of mechanistic and data-driven models that also
use BIG IDEAs Lab and CGMacros. We reviewed the metadata only. Scores
need common splits, endpoints and information cutoffs before comparison.
A more discriminating research question is whether an improvement in
sensor predictions carries over to independently measured internal
fluxes under a change in action.

## Reproduce the browser model

Run `python tools/evidence/meal_browser.py --check` to verify
[the bundle](../../src/human_worldmodel/studio3d/assets/hwm_meal_model.js)
against both artifacts. Omitting the flag rebuilds it. The export checks
the digest of the fitted file against the externally scored digest.
It contains public aggregate results, weights, study inputs, credit
and the coordinate-wise nutrient limits of the three training recipes.
No individual rows or participant identifiers enter the viewer.

The [pathway module](../../src/human_worldmodel/studio3d/assets/hwm_pathway.js)
separates two clocks.

* `ledger(run)` uses all actions and the actual simulated profile. At every
  minute it checks the tract inventory, integrated glucose and insulin
  terms, and water and glucose entering and leaving the urinary tract.
  `ledger(run, true)` is an optional sensitivity calculation with the
  two fitted multipliers on the same schedule. This use outside the
  frozen study conditions is exploratory.
* `study(meal)` uses **only** the selected carbohydrate, fat, protein
  and fibre values and restores the standardized training inputs.
  It returns the A and C curves plus the four B forecasts. A coordinate
  inside the bounds need not match any of the three recipes.
  `update` accepts an explicitly supplied change from pre-meal sensor
  glucose in (25,30] min. It produces no forecast before this observation.
  It never reads a comparison CSV or overwrites the simulated organs.

Run `python -m pytest tests/test_study_methods.py -k browser_meal` to
cross-check browser and Python forecasts on the three training vectors
and three further compositions with a fractional observation time.
