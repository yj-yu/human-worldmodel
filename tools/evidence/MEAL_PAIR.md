# Forecasting a blood measurement and a sensor reading after the same meal

[Interactive report](../../docs/research/meal-pair.html) ·
[3D replay](https://yj-yu.github.io/human-worldmodel/?lang=en#world/calibration/meals/pair) ·
[Protocol](MEAL_PAIR_PLAN.md) · [Walkthrough in Korean](../../docs/144-meal-pair.md)

We trained two regressions on identical inputs. Changing the training
label from CGM to capillary glucose reduced MAE against a separate
venous plasma target by 6.65 mg/dL. It increased MAE against the
external CGM by 3.45 mg/dL on the same meals and times. These are
**relative** effects. The model with both CGM and body inputs failed
the prespecified transfer criterion against the raw simulator, and
omitting body features helped externally. We keep the original body
model and all measurements separate.

## Chronology and scope

The [previous study](MEAL_NEXT.md) found differences when predictions
were scored against the recording device and a second measurement.
Here we ask whether training against different outcomes also changes
the error ranking. These secondary analyses revisit both sources.
They have already informed work on sensors and fruit. No claim of
prospective validation, clean-room replication or clinical performance
is justified.

- [Protocol](https://github.com/yj-yu/human-worldmodel/blob/87f26494707ea4683fb382786e29b426d1a96237/tools/evidence/MEAL_PAIR_PLAN.md) recorded before fitting this pair.
- [Bath fit and internal scores](https://github.com/yj-yu/human-worldmodel/tree/d9d24a194c6b4e9661a77b346abbe34e2081602c/tools/evidence) fixed before computing the new external scores. The [fit](meal_pair_fit.json) and [internal summary](meal_pair_internal.json) are fingerprinted below.
- [External results and independent calculation](https://github.com/yj-yu/human-worldmodel/tree/db438ab441d9fe249c2a109c629cd246c89e291e/tools/evidence). [Transfer JSON](meal_pair_transfer.json) contains all planned clocks, sample counts, bias, MAE by time, coverage, intervals and deletion ranges. No patient-level rows.
- The [3D replay means](meal_pair_replay.json) are later summaries of **Bath only**. The generator recomputes the folds and checks the original summary. The [browser export](meal_pair_assets.py) includes the locked fit, per-condition means and aggregate MAE. No person-specific records or Loughborough coefficients are distributed.

## What the clocks mean

All times are minutes. At +15, +30, +45, +75 and +105, forecast the
change from each instrument's own fasting reading respectively at
+30, +45, +60, +90 and +120. Every horizon is 15 minutes. At +15
the prior change at time zero is defined to be zero. At later issues
the two latest sensor changes are separated by exactly 15 minutes.
Do not pool these scores with the [fixed second-hour task](MEAL_PATH.md)
or the [four-step CGM task](MEAL_NEXT.md).

**Bath.** Javier Gonzalez, [Mendeley Data v1](https://doi.org/10.17632/3m82byt9s3.1),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
[Hutchins, Betts, Thompson, Hengist and Gonzalez (2025)](https://doi.org/10.1016/j.ajcnut.2025.02.024).
All 15 adults contributed all seven visits. The common clock begins at
meal start. We selected capillary means and CGM, converted mmol/L with
the [original reader's](fruit_source.py) 18.0156 factor, subtracted
visit baselines, fitted the models, and aggregated errors and changes.
The seven conditions have 30 or 50 g available carbohydrate. The
reference adult uses known condition properties and rounded group
durations. Individual eating speeds are unavailable. No interpolation
of readings and no fitted personal parameters.

**Loughborough.** Zhuoxiu Jin, Alice Thackray, James King, Kevin Deighton,
David Stensel and Melanie Davies, [v1](https://doi.org/10.17028/rd.lboro.23814873.v1),
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
[Jin et al. (2026)](https://doi.org/10.1038/s41430-026-01727-0).
Noncommercial research evaluation only. We compare absolute readings
and changes using the released time and glucose columns. The source
study concerns glucose dynamics and appetite. The present forecast
analysis and assumptions are ours.

The timer began at breakfast **completion**. The participants were
asked to finish within 15 minutes. The primary analysis assumes onset
15 minutes before completion. A common meal of 2,121 kJ, 76% carbohydrate,
14% protein and 10% fat implies roughly 96 g carbohydrate using
4.184 kJ/kcal and 4/4/9 kcal/g. Fibre was unavailable and set to zero.
We modelled a 15-minute meal. The [source reader](sensor_sources.py)
combines duplicate readings by median and retains its 18.0182 conversion.
Require values in [20,600] mg/dL, baseline venous glucose at source
−45 and at least two CGM values among −30, −25 and −20, taking their
median. CGM alone provides observed inputs. The blood baseline is only
for defining the scored outcome. Of 30 sheets, 2 lacked baselines,
11 more lacked complete timing on the primary clock and 17 had all
five pairs. Exact source targets are +15, +30, +45, +75 and +105.
The study population, glucose assay, food and devices need not be
exchangeable with Bath. This is a change in testing conditions and an
opportunity to look for failure.

## Fitting and validation

The two labels are capillary and CGM change. At each target time the
four inputs are latest CGM change, its last increment, and the blood
and tissue changes projected from the meal. The latter are available
because they use **only the known schedule** and the fixed simulator,
with a 9.7-minute first-order tissue response. No future measured datum
or measured blood appears in the predictors.

[Five pairs of fits](meal_pair_model.py) divide each input by 20, clip
to [−4,4] and regress changes divided by 20. Minimize mean squared
error plus 0.05 times the squared slope norm. Intercepts are unpenalized.
At each Bath cell withhold all visits from that participant **and** all
visits for that food, leaving 14 × 6 = 84 visits. Repeat for 105 cells.
Refit on the full 105 visits for transfer. The history-only model has
the same target clock and penalty, with just the two CGM terms.

For each participant, average absolute errors across their available
visits and target times. Average equally over participants. Bias is the
analogous signed mean of forecast minus measured change. Paired 95%
intervals use 10,000 NumPy participant resamples with replacement,
default_rng seed 33051, and the 2.5th and 97.5th percentiles. The same
people are drawn for both methods and both outcomes. Fitted parameters,
foods, chosen protocols and predictions are fixed. Shared training
folds, refitting uncertainty and new meals are outside these intervals.
Only the external plasma contrast is primary. Secondary analyses are
descriptive and not adjusted for multiple testing.

## Different training labels, same evaluation visits

The entries are MAE in mg/dL of change. The difference Δ subtracts
the CGM-trained fit from the capillary-trained fit. The last column
subtracts the sensor Δ from the blood Δ.

| Dataset | Training label | Blood | CGM | Interaction |
|---|---|---:|---:|---:|
| Bath, 15 people, 525 checks | Capillary | 12.84 | 14.57 | |
| | CGM | 15.52 | 11.52 | |
| | Δ | −2.68 [−4.74, −0.16] | +3.06 [+0.89, +5.49] | −5.74 [−6.89, −4.53] |
| Loughborough, 17 people, 85 checks | Capillary | 22.22 | 22.51 | |
| | CGM | 28.87 | 19.05 | |
| | Δ | **−6.65 [−8.33, −4.81]** | +3.45 [+1.35, +5.70] | −10.11 [−13.12, −7.21] |

External blood refers to venous plasma. The capillary-trained model
improved the primary score for 16 of 17 participants. Dropping one
participant at a time left Δ in [−7.07, −6.28] and the interaction
in [−10.74, −9.31] mg/dL. The different sampling sites prevent a
claim of agreement between capillary and venous measurements.

| Secondary analysis | People / pairs | Blood Δ | Sensor Δ | Interaction |
|---|---:|---:|---:|---:|
| Allow partial visits | 28 / 116 | −4.07 [−6.23, −1.68] | +3.68 [+1.99, +5.38] | −7.75 [−10.66, −5.00] |
| Completion clock | 18 / 90 | −9.78 [−11.74, −7.74] | +5.91 [+2.95, +8.74] | −15.69 [−19.96, −11.36] |
| Completion, same primary participants | 17 / 85 | −10.28 [−12.18, −8.35] | +6.30 [+3.30, +9.12] | −16.58 [−20.69, −12.36] |

Shifting the clock keeps the inputs defining the breakfast, baseline
rules and fits fixed but changes the measurement windows. The shift
cannot identify the true onset time or device lag.

## Did the simulated body contribute?

Use the blood-trained regression to score blood and the sensor-trained
regression to score CGM. Each cell below gives MAE and signed bias,
both in mg/dL. The hold method carries forward the latest CGM change
for both outcomes. Half-trend adds half of the last 15-minute increment,
limiting the increment added to ±60 mg/dL. The time mean uses only
the training target and the checkpoint.

| Estimator | Bath capillary | Bath CGM | External venous | External CGM |
|---|---:|---:|---:|---:|
| Body + CGM | 12.84 / −1.33 | 11.52 / −0.52 | 22.22 / +18.04 | 19.05 / −5.13 |
| CGM history only | 13.03 / −0.66 | 11.79 / −0.38 | 17.05 / +11.39 | 16.45 / −9.42 |
| Simulated body only | 18.37 / +3.21 | 23.63 / −3.76 | 22.91 / +20.76 | 19.40 / −13.22 |
| Time mean | 14.38 / 0.00 | 17.07 / 0.00 | 15.23 / +4.19 | 27.04 / −21.23 |
| Hold | 24.06 / +3.33 | 20.46 / −2.40 | 35.77 / +21.54 | 22.66 / −9.60 |
| Half-trend | 27.42 / +6.09 | 20.59 / +0.36 | 40.38 / +26.52 | 22.30 / −4.62 |

In Bath, matched minus raw body MAE was −5.53 [−6.68, −4.20]
for blood and −12.11 [−14.29, −9.80] for CGM. The external
corresponding differences of −0.69 [−2.92, +1.56] and −0.35
[−3.57, +2.89] did not meet the transfer rule. The difference
relative to using CGM history alone was **+5.17 [+4.36, +5.86]**
for external blood (worse in all 17 people) and +2.60 [+1.23,
+3.96] for external CGM. A mean by time alone had the lowest
external plasma MAE in this comparison. This is descriptive. We did
not reselect a model using these outcomes.

| Minutes from estimated onset | Plasma mean / forecast | Plasma MAE | CGM mean / forecast | CGM MAE | Both inside |
|---|---:|---:|---:|---:|---:|
| 30 | 30.58 / 47.29 | 17.78 | 33.49 / 47.90 | 16.12 | 14 / 17 |
| 45 | 20.08 / 32.27 | 18.31 | 69.11 / 39.88 | 30.03 | 16 / 17 |
| 60 | 6.58 / 53.28 | 46.70 | 57.98 / 70.02 | 20.14 | 6 / 17 |
| 90 | 1.64 / 13.88 | 16.01 | 27.13 / 16.28 | 14.70 | 4 / 17 |
| 120 | 4.06 / 6.40 | 12.28 | 30.95 / 18.94 | 14.27 | 10 / 17 |

At a given checkpoint, take each held-out Bath visit's larger absolute
error across the two matched fits. The first order statistic reaching
90% of 105 cells (95th of 105) gives the common half-width. In time
order the half-widths are 34.65, 50.03, 37.52, 17.14 and 17.45 mg/dL.
Mean full width is 62.71 mg/dL. This covers both readings simultaneously
at 475/525 (90.5%) calibration checkpoints and only **50/85 (58.8%)**
external checkpoints. The calibration observations themselves set these
widths. Coverage concerns one pair at a time, with no guarantee for an
individual, an entire curve, a different meal or an intervention.

**Absolute-reading check.** The [earlier Bath check](MEAL_NEXT_CLOCK_PLAN.md)
concerned absolute readings. Use the last two actual CGM levels,
including the one at estimated onset for the first prediction. Of the
primary 17 participants all 17 had this value. Half-trend minus holding
the latest level was +4.72 [+3.19, +6.40] against venous plasma and
−0.42 [−2.15, +1.34] against CGM. The contrast was +5.15 [+3.83,
+6.52]. This uses no baseline subtraction or fitted coefficients.

## Use and reproduce

The 3D study begins with a mean replay for one Bath condition. The
mean of individual absolute errors differs from the absolute error
between two means. The 3D body runs a **simulation** of that condition.
For a typed schedule or manual inputs, the app uses the frozen population
coefficients. Simulated CGM uses a separate 20.5-minute response. Typed
blood measurements provide optional scores only. Rewinding removes
later entries. The locally downloaded model contains no typed values.
A forecast file can reveal past readings through changes, especially
with the hold baseline. Keep exports private.

Check the terms of both releases before downloading. Use Python 3.12,
NumPy 2.5.5, openpyxl 3.1.5, defusedxml 0.7.1, pandas 3.1.2,
pytest and Node 24. Keep the original files outside the repository.
The independent verifier selects workbook columns using pandas,
reconstructs exact time pairs and solves the primary regressions by
augmented least squares. It checks the paired comparisons, including
the partial-visit, timing and absolute-reading checks. The shared
solver and the input workbooks are fingerprinted.

```sh
work="$(mktemp -d)"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python tools/evidence/meal_pair_fit.py "$work/bath" --download --check
python tools/evidence/meal_pair_transfer.py "$work/lg" --download --check
python tools/evidence/meal_pair_verify.py "$work/bath" "$work/lg"
python tools/evidence/meal_pair_replay.py "$work/bath" --check
python tools/evidence/meal_pair_assets.py --check
python tools/evidence/meal_pair_paper.py --check
python -m pytest -q tests/test_meal_pair.py
```

To work offline omit `--download` after placing the v1 Bath archive
at `$work/bath/fruit.zip` and the Loughborough workbook at
`$work/lg/breakfast.xlsx`. The last three checks need no study files.
The browser parity test compares 80 JavaScript issues against Python,
including clipped inputs and all five target clocks. To test the UI
on a machine with Chromium, the project's browser test dependencies
and the Studio assets, run the following from the project root.

```sh
python -m pytest -q tests/test_pages_demo.py::test_blood_and_cgm_use_earlier_sensor_values_without_changing_the_body
```

| Frozen result | SHA-256 |
|---|---|
| Fit | `31e9d1f16d0e81af82dbd1055d71be304d9d0b3f5d67c5ca6dac4390c412b042` |
| Bath scores | `c023cb12491681eed6e8e92c0f06df852e0e44ca06dc57c0ddd3a2eff5f9eff8` |
| External evaluation | `4541cfc3791bb47a9eabbfa91604e6b6c4b0cb66b7700c89b9a0ebb5c07a0632` |
| Bath replay | `54a663592a9d303efe4116a9782d2f2d02bdd052f37cc9af1828784df154030b` |

The data support an instrument-specific methodological observation.
These small cohorts and standardized breakfasts cannot identify an
individual glucose trajectory, organ condition, urinary glucose,
response to activity, a diet recommendation or a treatment effect.
A subsequent test would need previously unseen sites, more meal doses,
precise intake timestamps and contemporaneous capillary, venous and CGM
samples before claiming improved physiological fidelity.
