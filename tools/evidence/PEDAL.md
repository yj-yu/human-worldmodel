# Predicting a revolution on an indoor cycle

[Specification committed before scoring](https://github.com/yj-yu/human-worldmodel/blob/01bd50e0f4d0b9eefcfe1d31bfb6b5ad61da55ad/tools/evidence/PEDAL_PROTOCOL.md) · [Aggregate results](pedal_results.json) · [Learning from one or two other settings](PEDAL_TRANSFER.md) · [Training and evaluation](pedal.py) · [Fitting the apartment bicycle](HOME_PEDAL.md)

**A small primary improvement, a larger lead for follow-up.** In 56 cyclists, cadence squared slightly improved prediction of the external sagittal knee moment beyond nominal torque. In a secondary analysis, carrying over a person's deviations from the group at one reference setting reduced the error substantially. This result is within one laboratory protocol. Each observation is a processed **average** of crank revolutions. A single unprocessed revolution, a later visit or a different machine could give different results.

## Omitted rider and setting

We retained 492 available rows, including incomplete sets of conditions. For each row we excluded the entire person and the entire setting from training. The models saw only assigned power and cadence and never used body mass, diagnostic group, achieved cadence or pedal forces. Each person had equal total weight after each exclusion. For each of 13 coefficients of a six-harmonic periodic curve we fit a weighted linear regression. We scored the signed waveform against 360 samples, **without smoothing the test outcome**, in its original phase and sign convention. Each score below is mean absolute error (MAE) in N·m. We averaged over phase, then settings, then participants.

| Omitted condition | People | Mean curve | Torque | Torque + cadence² | Power + cadence |
|---|---:|---:|---:|---:|---:|
| All, equal people | 56 | 8.349 | 7.171 | 7.097 | 7.247 |
| 60 rpm, 157 W | 55 | 6.537 | 6.613 | 6.429 | 6.576 |
| 60 rpm, 210 W | 55 | 9.310 | 8.037 | 7.964 | 7.943 |
| 60 rpm, 261 W | 54 | 12.431 | 8.807 | 8.794 | 8.886 |
| 80 rpm, 157 W | 54 | 7.526 | 6.033 | 5.968 | 6.104 |
| 80 rpm, 210 W | 55 | 7.165 | 7.075 | 7.074 | 7.183 |
| 80 rpm, 261 W | 54 | 7.760 | 7.763 | 7.729 | 7.915 |
| 100 rpm, 157 W | 55 | 8.796 | 6.159 | 6.213 | 6.772 |
| 100 rpm, 210 W | 55 | 7.902 | 6.527 | 6.430 | 6.455 |
| 100 rpm, 261 W | 55 | 7.439 | 7.256 | 6.963 | 7.080 |

**Primary result**. Adding squared cadence reduced error by 0.07387 N·m on average (proposed minus torque −0.07387, paired 95% limits −0.10320 to −0.04459). The difference is about 1% of the torque error. It favored 43 people. At 100 rpm and 157 W, it favored torque alone. The limits resample people 10,000 times keeping the fitted models fixed. They omit model fitting uncertainty and dependence from overlapping training sets. Three power levels and three cadence levels limit generalization. The output represents a moment estimated by inverse dynamics. It does not identify cartilage stress, safety, cause of pain or injury risk.

## Secondary questions

* **Changing cadence at nearly constant torque.** We omitted both 60 rpm / 157 W and 100 rpm / 261 W together, as well as the person being scored. For the high minus low waveform in the 54 people with both conditions, predicting zero change gave 5.816 N·m MAE. Torque alone gave 5.803, adding squared cadence gave 5.042, and power plus cadence gave **4.992**. This last alternative won this comparison.
* **Carrying a reference forward.** For 55 people with an 80 rpm / 210 W observation, we predicted their 433 other available rows, each time omitting their entire record and the target setting from the population fit. For a person with reference curve `r` and group prediction `f`, we predicted `smooth(r) + f(target) − f(reference)`. Smoothing retains the constant and six harmonics. Copying the smoothed reference alone yielded 5.627 N·m. The group model with torque and squared cadence gave 7.132. Adding the personal residual gave **3.989** and lowered error relative to the group prediction for 51 of 55 people. This transfer assumes an available reference. The experiment has no prospective ordering constraint. Subject-specific measurement offsets or scaling could also persist. We have no evidence yet of transfer between visits.
* **Maximum absolute moment.** In the original 492 rows, peak magnitude MAE was 10.705 for the mean, 7.272 for torque, 7.109 with squared cadence and 7.350 with power plus cadence.

## Separate motion study

The [standard ergometer study](https://doi.org/10.1186/s13102-026-01881-9) supplied 39 **left** kinematic records in 13 adults at minutes 4, 9 and 14. The authors excluded right-side data after a cable problem. We averaged the three records per person and held out each person in turn. We used absolute knee flexion and centered the hip and ankle curves separately around their own means. Their excursion errors cannot be interpreted as errors of absolute anatomical angle. These people cycled at low workload. No measurements connect their movements to the moment study.

| Training method | Hip excursion MAE | Knee MAE | Ankle excursion MAE |
|---|---:|---:|---:|
| No movement | 13.96° | 20.86° | 4.10° |
| Free six-harmonic profile | 1.53° | 6.95° | 2.25° |
| Fixed foot pitch, closed chain | 3.57° | 9.33° | 17.71° |
| Variable pitch, closed chain, planned | 2.28° | 11.07° | 5.04° |
| Display variant, **post hoc** | 2.11° | 10.51° | 4.02° |

The free profile gives the smallest errors but does not keep the scan's feet attached to a circular crank. With a 170 mm crank and the scan's fixed bone lengths the planned fit reached a setback of just 64 mm and a minimum foot pitch of −42°. The resulting knee and ankle errors motivated an additional **rendering** fit. We explored offset, pitch and setback penalties using the full sample. We kept the planned objective with three changes. The crank origin can differ from the source phase by up to 30°, the lower soft pitch threshold is −35° and the setback residual coefficient is 80. This favors a setback close to 195 mm. The table repeats that fit leaving out one person at a time **after** those choices. It may be optimistic. The original results remain above.

In the final all-person fit, crank angle equals source phase minus 18.36°. The center is 710 mm below and 211 mm ahead of the hip. In 36,000 phase checks, the ankle stays at least 25.9 mm short of full extension. This verifies reachability for a geometric model. The anchors, contralateral symmetry and upper-body pose are assumptions. No measured alignment between the two studies is available. Any shared cursor is illustrative. Increasing power at a fixed cadence changes the modeled moment but does not change the learned angle profile. The browser coefficients are full-data fits. The scores above are computed by refitting.

## Reproduction and credit

Use Python 3.12 with the repository's `biomechanics` extra. We used NumPy 2.5.5 and SciPy 1.18.1. Check the original terms, then place these two downloads outside the checkout. The script verifies both hashes before fitting. Use only trusted releases for MATLAB import.

```sh
work="$(mktemp -d)"
curl -fL https://osf.io/download/aejv4/ -o "$work/knee.csv"
curl -fL https://api.figshare.com/v2/file/download/66597764 -o "$work/monark.zip"
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/pedal.py "$work" --check
python -m pytest -q tests/test_pedal.py
```

The check compares rounded aggregate outputs and browser parameters, which can vary at the last digits with numerical libraries. Omit `--check` to rebuild. The tests use only synthetic curves and the population export. No participant series are distributed.

* Jonas Ebbecke (2026), [Instantaneous and Cumulative Knee Joint Loading in Cycling With and Without Medial Knee Osteoarthritis](https://doi.org/10.17605/osf.io/dkp4j), OSF Registries. See [Ebbecke et al.](https://doi.org/10.1111/sms.70259) for the original study of peaks, torque and cumulative loading.
* Rodrigo Rico-Bini, Jayden Hunter, Blake Collins, Sam Tucker, Monica Mally and Michael Kingsley (2026), [A biomechanical and physiological comparison of standard and mini-bike cycle ergometry – dataset](https://doi.org/10.26181/32978849.v1), La Trobe University, version 1.

Both releases are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected variables, averaged trials, fit periodic models and derived aggregate errors. The authors of the source data have not evaluated these models.
