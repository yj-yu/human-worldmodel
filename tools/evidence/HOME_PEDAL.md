# How a change of bicycle affected knee motion

[Plan at cd6710a](https://github.com/yj-yu/human-worldmodel/blob/cd6710a06c30001701626fee260cb2d2ddf00c1c/tools/evidence/HOME_PEDAL_PROTOCOL.md) · [Analysis](home_pedal.py) · [Results](home_pedal_results.json) · [Try the apartment](https://yj-yu.github.io/human-worldmodel/#world/home)

The same foot motion produces different joint angles on a different bicycle. We kept the apartment avatar, saddle, pedal stroke and contact point fixed and learned the shoe pitch again. The mean knee error fell by **1.17°**. Hip and ankle excursion errors increased by **0.10°** and **0.43°**. The paired interval for the knee includes zero.

## What was held out

We used 13 participants on the standard Monark ergometer in the [Rico-Bini et al. dataset](https://doi.org/10.26181/32978849.v1). The source contains left hip, knee and ankle curves over one turn. We averaged the three records per participant, sampled at minutes 4, 9 and 14. Each fit used the arithmetic mean of the other 12 people. This includes the [previous 170 mm linkage](PEDAL.md) used as a source of pitch coefficients. No held-out participant supplied a phase correction or a saddle adjustment.

This cohort informed earlier modeling decisions. We committed the apartment comparison before computing its errors, after seeing the earlier results and inspecting animations. This is an exploratory reuse of public data with overlapping training sets. There is no independent test cohort here.

## Errors on the omitted participants

Values are mean absolute angular errors in degrees. We averaged the 360 phase samples per person, then the 13 people. Hip and ankle refer to excursions about each curve’s own mean. Only the knee preserves the absolute angle. The last column weights the three channels equally.

| Prediction in the apartment | Hip | Knee | Ankle | Mean |
| --- | ---: | ---: | ---: | ---: |
| Transfer the lab pitch and offset | 1.68 | 10.65 | 2.66 | 5.00 |
| Transfer pitch and fit the offset | 1.59 | 10.57 | 2.70 | 4.95 |
| Fit pitch and offset in the room | 1.78 | 9.48 | 3.10 | 4.79 |
| Horizontal shoe and fitted offset | 3.17 | 8.19 | 14.80 | 8.72 |
| Smooth the training mean without contact constraints | 1.53 | 6.95 | 2.25 | 3.58 |

A horizontal shoe gave a lower knee error than the refit, but badly missed ankle motion. The free reference performed best numerically. Its angles need not put the rider's feet on the pedals or maintain the rendered leg lengths. These comparisons illustrate the cost of satisfying contact and tracking three joints together.

| Difference in knee MAE | Mean | 95% paired interval | Smaller error |
| --- | ---: | ---: | ---: |
| Apartment fit minus transfer | −1.169° | [−2.506°, +0.265°] | 9 of 13 |
| Apartment fit minus offset only | −1.084° | [−2.425°, +0.354°] | 9 of 13 |
| Offset only minus transfer | −0.085° | [−0.147°, −0.038°] | 11 of 13 |

We used 20,000 paired percentile bootstrap samples of the participant differences with seed 20261223. This describes variation across the held-out scores with the folds kept fixed. No refitting occurs inside this bootstrap. Repeated phase samples do not increase the number of independent people.

## What changed on screen

The apartment fit met all the [predefined display criteria](HOME_PEDAL_PROTOCOL.md#deployment-check). It reduced knee and three-channel mean error, increased neither excursion error by more than 1°, and met the geometry bounds. With 13 people in the final fit, crank angle equals source phase minus 15.69°. In 36,000 positions the knee ranged from 34.97° to 114.69°, pitch from −23.19° to 16.20°, and the ankle stayed at least 40.38 mm inside reach. Reach is a property of the animation. It does not determine a safe saddle height.

Only the [apartment solver](../../src/human_worldmodel/studio3d/assets/hwm_home_pedal.js) changed. The on-screen knee angles come from the actual 3D joints. The right leg is the left leg half a turn later. The motion assumes one common shape for all power and cadence settings. The recording does not identify either side's forces or the viewer’s movements. The fit does not change the physiological clock, the work per turn, the separate knee moment experiment or any medical calculation.

## Reproduce

Use Python 3.12 with the `biomechanics` extra, NumPy 2.5.5 and SciPy 1.18.1. Keep the archived measurements outside the repository. The loader validates the release digest before opening the MAT file.

```sh
work="$(mktemp -d)"
curl -fL https://api.figshare.com/v2/file/download/66597764 -o "$work/monark.zip"
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/home_pedal.py "$work/monark.zip" --check
python -m pytest -q tests/test_home_pedal.py
node tests/home_section.cjs
```

Omit `--check` to rebuild the rounded report. Numerical libraries can affect the last digits. The browser receives only seven pitch coefficients and one phase offset from the selected fit. The tests compare those values with the report and independently reconstruct both legs from JavaScript joint centres at every integer degree.

Rodrigo Rico-Bini, Jayden Hunter, Blake Collins, Sam Tucker, Monica Mally and Michael Kingsley (2026), [A biomechanical and physiological comparison of standard and mini-bike cycle ergometry – dataset](https://doi.org/10.26181/32978849.v1), La Trobe University, version 1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See their [methods](https://doi.org/10.1186/s13102-026-01881-9). We selected and averaged trials, transformed coordinates, fitted functions and computed aggregate scores. This comparison was conducted separately from the original study.
