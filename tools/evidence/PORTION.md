# What happens if a person stops eating?

[Plan](https://github.com/yj-yu/human-worldmodel/blob/8abc965805945311a77b7cb1d9ca50f1f125f38e/tools/evidence/PORTION_PROTOCOL.md) · [Frozen coefficients](https://github.com/yj-yu/human-worldmodel/blob/b5003c499928f70518a4b5b03dc135758a51e018/tools/evidence/portion_fit.json) · [Results](portion_results.json) · [Korean demo guide](../../docs/59-portion.md)

**A person changing their mind at minute ten should not change the simulated body at minute nine.** This condition can be tested without a clinical measurement. Whether a sensor forecast improves is a separate question. The average error difference between a model that knows the eventual portion and one driven by what has entered so far was small and uncertain. A model using three generic time delays had lower mean absolute error than either.

## A reproducible failure and repair

For a synthetic adult at 72 kg, fasting glucose 90 mg/dL and default renal coupling, let 300 g carbohydrate, 84 g fat and 24 g protein be offered uniformly over 20 minutes. Compare an independent input with half of each quantity over ten minutes. At minute ten the inputs so far are identical. This is an arithmetic stress test outside the training range.

| At minute 10 | 20 min planned | 10 min planned |
|---|---:|---:|
| Previous model, glucose in mg/dL | 93.964 | 95.458 |
| Updated model, glucose in mg/dL | 96.741 | 96.741 |

**Correction to the illustrative input in the protocol.** The earlier pair 94.260 and 95.732 in the [original text](https://github.com/yj-yu/human-worldmodel/blob/8abc965805945311a77b7cb1d9ca50f1f125f38e/tools/evidence/PORTION_PROTOCOL.md) came from 72 g of fat in the full portion. The demonstration food label specifies 84 g. The table above uses 84 g throughout. With 72 g the updated solver gives 96.936 in both branches. Both examples are covered by tests. Neither synthetic portion was used in model training or scoring.

The earlier rule used the eventual quantity of protein, fat and fibre to slow stomach emptying from the first bite. The updated rule uses the [integrated rate](PORTION_PROTOCOL.md) across all timed mixed meals. The memory decays over pauses. The timescale is a modeling choice. We did not estimate a gastric retention time from CGM. Giving a user a different portion with a different rate can still change glucose from the first minute.

When a stop is requested, the schedule stores the consumed quantity and retains a checked denominator for the original rate. A recipe is reattached to the smaller amount only if its label rounding agrees exactly. The revised world is replayed with an independent clock. Its soluble contents, stomach solids, intestinal contents, water and caffeine continue moving. The model never substitutes its sensor predictions into organ equations.

The [session tests](../../tests/world_session.cjs) require exact agreement of the displayed signals and detailed ledgers through the stop boundary in the absence of simultaneous changes. They also check a second stop, earlier CGM, water, caffeine, glucose drinks, fractions below the smallest usual serving, invalid nested information, save and reload, splitting, and simultaneous activity. The [browser test](../../tests/test_pages_demo.py) checks that a large food input still receives a simulated urine calculation while the statistical sensor display is withheld. The [previous solver](frozen/README.md) remains available for historical comparisons.

## Study design

We reused the [start selection](INTAKE_PROTOCOL.md) in two public food diaries with CGM. These data were previously examined in this project. Each forecast is conditional on a retrospectively known schedule. Amounts may be known only after a meal. We did not observe whether someone stopped eating.

All trained estimators share two hours of premeal context, a fixed ridge penalty of 0.005, the same target and participant weighting. They forecast the change from the last CGM before the first food bin. Compare five regression models and persistence.

- **Running** uses the shared delay state driven by delivered rates. **Planned** fixes each portion's initial modifier using the whole amount. **Plain** omits this slowing effect. These three use nine features from the same three-stage transfer applied separately to each of three nutrients. Only the carbohydrate path corresponds to the matching whole-body compartments. The other six features are timing filters.
- **Delay bank** uses the existing [continuous filters](INTAKE.md) peaking at 20, 50 and 105 minutes. We refit at the same one-minute input resolution. **Context** is fitted with the twelve non-food features only. **Persistence** carries forward the last observed value.
- At the exact same logged start, pool the rows before computing nutrient rates. Floor offsets to whole minutes. Assume a uniform 15-minute input per portion in the main study. Keep repeated starts separate even when they overlap. The research feature calculation permits overlap. The whole-body editor accepts consecutive portions and mixtures.
- Estimate coefficients on 831 isolated single starts, 19,812 observed five-minute targets and 56 people in Brno. Omit every session of the recipient for Brno scoring. For Duke use a single all-Brno fit frozen before scoring. The protocol was posted before model fitting after previous studies of both sources. There was no independent registration.

## Multiple starts in the following two hours

MAE in mg/dL averages available five-minute bins within each episode, then episodes within each person, then people. Brno had 594 episodes from 56 people and 14,143 targets. Duke had 61 episodes from 11 people and 1,464 targets. Single-start errors on the right use 831 episodes from 56 people at Brno and 172 from 14 people at Duke.

| Readout | Brno multiple | Duke multiple | Brno single | Duke single |
|---|---:|---:|---:|---:|
| Running | 15.864 | 17.417 | 15.072 | 19.186 |
| Planned | 15.865 | 17.394 | 15.052 | 19.169 |
| Plain | 15.838 | 17.414 | 15.058 | 19.178 |
| Delay bank | 15.595 | 17.021 | 14.894 | 18.763 |
| Context | 16.472 | 18.128 | 15.610 | 19.544 |
| Persistence | 19.775 | 20.391 | 18.128 | 22.519 |

| Multiple starts, running minus comparator | Brno MAE difference [95% interval] | Duke MAE difference [95% interval] |
|---|---:|---:|
| Planned, primary | −0.001 [−0.025, +0.023] | +0.023 [−0.034, +0.085] |
| Plain | +0.026 [+0.012, +0.038] | +0.002 [−0.021, +0.027] |
| Delay bank | +0.270 [+0.147, +0.364] | +0.396 [+0.084, +0.742] |

We resampled people 2,000 times with paired refits. All copies of a Brno recipient were omitted from their own fit. Training and evaluation people were resampled independently for transfer. The intervals condition on the design choices and recorded timestamps. Both primary intervals contain zero. No equivalence margin was tested. Absolute forecast displacement for running versus planned averaged 0.278 and 0.206 mg/dL. Running lowered error for 28/56 and 4/11 people, respectively.

| Bin end, min | Brno running − planned | Duke running − planned | Brno running − delay bank | Duke running − delay bank |
|---|---:|---:|---:|---:|
| 5–30 | +0.029 | +0.054 | +0.739 | +1.220 |
| 35–60 | +0.029 | +0.025 | +0.127 | +0.471 |
| 65–90 | −0.029 | −0.007 | −0.022 | +0.196 |
| 95–120 | −0.036 | +0.020 | +0.236 | −0.303 |

Averaging over two hours conceals changes of direction. The strongest advantage for the delay bank appears in the first half hour. Representation scale interacts with regularization. CGM timing, different foods, omitted prior intakes and the assumption of constant rates are other possible explanations. Lower sensor error here does not tell us how gastric emptying actually changed.

### Check using reported end times

Only 65 isolated Duke starts in seven people had a common end in the allowed interval. With the reported duration, running MAE was 22.193 versus 22.047 with 15 minutes. Planned errors were 22.173 and 22.026, plain 22.153 and 22.007, and delay bank 21.545 and 21.366. The context-only and persistence errors were 23.115 and 26.396. The 1,560 target bins are repeated measurements within seven people. This comparison cannot determine the value of objectively timed intake measurements.

## Reproduction

Use the checked [BUT and Duke directories](INTAKE.md) and the same NumPy and SciPy environment. Run from the checkout. `--historical` in [postmeal.py](postmeal.py) and [walk_transfer.py](walk_transfer.py) checks the published curves against their original hashes. Ordinary `--check` in those scripts checks the active demo curves.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/portion_state.py "$brno" --check
python tools/evidence/portion_score.py "$brno" "$duke" --check
python tools/evidence/portion_assets.py --check
python tools/evidence/portion_check.py "$brno" "$duke"
node tests/world_session.cjs
pytest -q tests/test_portion.py
```

An independent augmented least-squares solution of all five fits and 56 exclusion folds agreed within 7.5 × 10⁻¹⁵ per coefficient. The [cross-check](portion_check.py) compared 85,824 Python and JavaScript predictions across the two displayed models (maximum difference 4.55 × 10⁻¹³ mg/dL). In matching single-start inputs, 1,223,640 solid, liquid and intestinal carbohydrate states agreed with the corresponding active or archived solver to 1.07 × 10⁻¹³ g. A synthetic stop at mid-intake preserved all earlier compartment values in 1,133 runs. Counts include both repeated duration checks. Agreement checks share episode selection and timings and cannot detect errors common to both implementations.

## Credit

- Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Cho et al., [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).

We transformed timestamps, derived features, fitted models and computed aggregates. Public outputs contain no source rows, participant keys or personal records. Neither dataset includes the urine or intended-stop outcomes needed to validate the clinical example.
