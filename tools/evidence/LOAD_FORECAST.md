# What can a fasting visit tell us about the next glucose measurement?

[Plan before analysis](LOAD_FORECAST_PLAN.md) at `6c42e10b` · [Weights](load_forecast_fit.json) · [Results](load_forecast_results.json) · [Independent replay](load_forecast_verify.py)

A network given fasting plasma glucose, age and BMI reduced mean absolute
error by **0.66 mg/dL** relative to the same architecture with fasting
glucose alone. The 95% interval for the difference included zero. The
primary comparison missed both prespecified criteria. Adding measured
HbA1c in a secondary comparison lowered error by a further 0.79 mg/dL.
The largest limitation was much bigger than either gain. In two other
studies the portable network predicted **25 to 31 mg/dL too low** on average.

## What the model sees

The target is the second plasma glucose collected after a standard oral
glucose tolerance test (OGTT), generally a 75 g drink. All inputs are
available before the drink. The second draw never enters inference.
[Reconstructing a curve between two known assays](SPARSE_COLLECTION.md)
answers a separate question. Neither study validates a snack response,
a glucose sensor reading, a urinary concentration or a treatment decision.

Use the US National Center for Health Statistics [NHANES public files and
cycle-specific documentation linked in the plan](LOAD_FORECAST_PLAN.md#locked-data-split-and-preprocessing).
The loader pins 25 XPORT files. These are public-use data. We make no
attempt to identify or contact anyone. No endorsement by NCHS is implied.

| Cycle | Demographics | Age 20–79 | Positive OGTT weight | Complete drink and test | 105–135 min | Complete assays and BMI | Weighted median minutes |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2007–08 | 10,149 | 5,496 | 2,004 | 1,744 | 1,038 | 1,025 | 109 |
| 2009–10 | 10,537 | 5,793 | 2,236 | 1,977 | 1,513 | 1,502 | 111 |
| 2011–12 | 9,756 | 5,197 | 2,015 | 1,765 | 1,754 | 1,735 | 112 |
| 2013–14 | 10,175 | 5,417 | 2,007 | 1,778 | 1,774 | 1,767 | 111 |
| 2015–16 | 9,971 | 5,343 | 1,892 | 1,596 | 1,594 | 1,585 | 110 |

The first three cycles (4,262 people) trained all coefficients. The
fourth calibrated interval widths only. The fifth tested all endpoints,
with both glucose assays on the earlier instrument scale using the
documented backward equation. `GTDDR2MN` measures minutes from the
challenge to the draw. Just 349 test measurements were within five
minutes of 120. The predictions describe an approximate second draw.
Selection requires eligibility for the procedure and complete results,
including HbA1c even for models that do not consume it. Survey weights
cannot eliminate this selection. Estimates are for the selected domain.

## Results in the last cycle

All errors, widths and interval scores are in mg/dL. Bias is predicted
minus measured. For the three-quantile fits we use the middle forecast for
point scores. The nominal central interval contains 80%. Lower interval
scores are better.

| Inputs | Method | MAE | RMSE | Bias | Coverage | Width | Interval score |
|---|---|---:|---:|---:|---:|---:|---:|
| Training median 104 | Constant | 29.80 | 47.04 | −9.86 | | | |
| Fasting | Carry forward | 26.17 | 38.63 | −13.01 | | | |
| Fasting | Linear | 25.14 | 36.18 | −3.50 | 82.6% | 86.42 | 120.41 |
| Fasting | Neural | 24.32 | 33.65 | −2.25 | 83.3% | 84.52 | 117.05 |
| + age and BMI | Linear | 24.78 | 36.24 | −3.16 | 81.1% | 83.03 | 118.75 |
| + age and BMI | Neural | 23.66 | 32.91 | −1.26 | 82.9% | 83.82 | 115.28 |
| + age, BMI and HbA1c | Linear | 24.34 | 34.74 | −2.17 | 81.7% | 84.72 | 116.41 |
| + age, BMI and HbA1c | Neural | 22.87 | 31.68 | −1.33 | 82.7% | 79.24 | 110.50 |

The portable neural model improved on fasting-only neural predictions
for 53.1% by weight. Paired difference −0.657, design SE 0.367, 95%
interval [−1.44, +0.13] using 15 design degrees of freedom. The target
was at least 2 lower with upper bound below zero. The portable neural
versus portable linear difference was −1.12 [−2.00, −0.25]. Adding
HbA1c to the portable neural fit yielded −0.79 [−1.12, −0.47].
Secondary contrasts are descriptive with no multiplicity adjustment.
These intervals condition on training and the assay bridge.

**Calibration can hurt.** No quantiles crossed on the test set. All
six width multipliers exceeded one. Every interval score got worse in
the test cycle. The portable neural forecast moved from 80.0% coverage
and width 77.28 to 82.9% and 83.82, with score 114.39 → 115.28.
Adding HbA1c gave 81.2% → 82.7%, width 75.46 → 79.24 and score
110.09 → 110.50. We keep the original calibration rule for evaluation.

**Where it misses.** Among the 144 actual measurements ≥180 mg/dL,
48.8% by weight exceeded the portable upper bound and 51.1% exceeded
the HbA1c model's bound. This retrospective subset is selected on
outcome. These figures cannot be read as individual risk. Even a group
defined at baseline, fasting ≥126 mg/dL (65 people), had HbA1c-model
MAE 46.09 versus 19.39 below 100. Age, sex and BMI breakdowns are
included in the aggregate export. High values need particular caution.

| Sensitivity | Fasting MAE | Portable MAE | With HbA1c MAE |
|---|---:|---:|---:|
| No bridge | 25.04 | 24.32 | 23.44 |
| Equal test weights | 25.95 | 25.30 | 24.16 |
| Within five minutes of 120 | 22.07 | 21.39 | 20.88 |
| Omit 2007–08 from training | 24.36 | 23.76 | 23.04 |
| Omit 2009–10 | 24.28 | 24.03 | 23.25 |
| Omit 2011–12 | 24.28 | 23.94 | 23.21 |

## Testing transport without fitting to the destination

We used the [same complete panels and unit conventions](CHALLENGE.md)
as in earlier work, then required age and BMI. The cohorts and outcomes
were familiar from that work. Each participant contributes once.
Isaksen et al., DataverseNO v1.3 (CC0) supply the Norwegian data.
A. Ahmadi, SUGAR v1 (CC BY 4.0) supplies the US challenge data.
The links, study papers, checksums and the working assumption of mg/dL
for SUGAR, whose column labels lack units, are in the linked study and
[loader](challenge_data.py). The following figures are our computations.

| Source | n | Carry MAE | Fasting neural MAE | Portable neural MAE | Portable bias | Coverage |
|---|---:|---:|---:|---:|---:|---:|
| Norway | 53 of 57 | 39.91 | 34.13 | 33.01 | −24.84 | 75.5% |
| SUGAR | 94 of 95 | 52.41 | 46.18 | 35.22 | −31.20 | 73.4% |

Every portable interval miss was above its upper end. Protocols, clocks,
assays, selection and case mix differ. This comparison does not isolate
the cause. An exploratory restriction to training ages leaves 52 and 87
people, MAE 33.46 and 36.69, bias −25.12 and −32.34. All four applicable
models and the constant are in the results file.

## Numerical checks and limits

[Training](load_forecast_fit.py) follows the locked weighted smooth
quantile loss, a linear skip and 12 tanh units with three fixed seeds.
The order in each flattened member is the linear map, hidden inputs
and hidden readout, each row-major. The input begins with a one.
Average the three raw outputs across members, transform to mg/dL,
sort and floor at zero. Scale the two side widths separately about
the same middle output using the one frozen factor per model.

[Independent replay](load_forecast_verify.py) reads IBM numbers from
the survey files and XML from both workbooks. It recovers counts, all
six median errors and interval metrics, the high-outcome upper misses,
the primary paired difference and its SE, and the four external checks.
A second optimization in float64 with BFGS linear starts and PyTorch
autograd gave MAEs 24.3155, 23.6582 and 22.8766. The largest absolute
difference across individual quantiles was 2.27 mg/dL. The optimizer
diagnostics use post-fit tolerances for catching implementation drift.

[Exploratory grid](load_forecast_diagnostics.py) checks every combination
of fasting 65–179 by 1, age 20–75 by 5, BMI 18, 22, 26, 30, 35 and 40,
and HbA1c 4.5–7 by 0.5 where applicable. The portable middle output
decreased by over 0.01 on 3.47% of adjacent fasting increments. The
four-input output decreased on 19.26% of adjacent HbA1c increments.
Some combinations are unusual. The fitted surface is associative.
It cannot tell someone what changing a single input would do.

## Reproduction

Use a private directory outside the checkout. Tested with NumPy 2.5.5,
SciPy 1.18.1, pandas 3.1.2, openpyxl 3.1.5 and optionally CPU PyTorch 2.12.1.
Use the frozen replay to avoid optimizer and BLAS variation.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
work=$(mktemp -d)
python -m tools.evidence.challenge_data "$work" --download
python -m tools.evidence.load_forecast "$work" "$work" --download --check
python -m tools.evidence.load_forecast_verify "$work" --challenges "$work" --retrain
python -m tools.evidence.load_forecast_diagnostics "$work"
python -m pytest -q tests/test_load_forecast.py
```

Omit `--retrain` to skip PyTorch. Omitting `--check` in the training
command regenerates both tracked JSON files. Only coefficients and
aggregates belong in the repository.
