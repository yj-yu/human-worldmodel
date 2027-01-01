# Calibrating a rate in two study omissions

[Plan `b1bb205a`](EXPOSURE_RATE_PLAN.md) · [Inputs and failure](EXPOSURE_ROUTE.md)
· [Fitting](exposure_rate.py) · [Results](exposure_rate.json)

**The free exponent passed the pooled criteria. The linear alternative
had smaller average errors. Both lost to the linked urine estimate in
one of the two studies.** This is a post hoc investigation motivated
by the very trials used for the study omissions. Neither trial is an
unseen replication. No clinical advice, patient fit or default change.

## Design

For each direction, fit log R = a + b log g by ordinary least squares
on the four regulator-reported group averages of renal clearance R
in one trial. g = eGFR / 100 using indexed group values. Apply the
result to the other study's three impaired groups only. Convert mL/min
to L/h once. Hold total elimination at the prior g^(1/3) law, update
the entry fraction and first pass, and condition the same circulation
model on the test group's 1, 2 and 6 h plasma levels. Integrate to
96 h. Neither held-out renal rates nor held-out recovery, reference
AUC, protein binding or normal controls are inputs to this fit.

| Fit study | Held study | exp(a), mL/min | b | exp(a), b fixed at 1 | Normal anchor / g |
|---|---|---:|---:|---:|---:|
| Macha | Sarashina | 27.219 | 1.2620 | 23.172 | 26.389 |
| Sarashina | Macha | 23.154 | 0.9960 | 23.212 | 22.090 |

The fixed-exponent center is the geometric mean of R/g in the training
trial. The reference index is a convention for these small groups.
No transporter parameters, distribution volumes or tissue observations
were fitted.

## Impaired-group results

Equal weights within equal-weight trials. Renal clearance in mL/min.
Unchanged recovery in percentage points of the historical event.
Bias = estimate minus observation. Factor = exp(mean absolute log ratio).
Plasma MAE / peak uses 30 late readings after 6 h through 24 h.

| Model | R MAE | Bias | Factor | Recovery MAE | Bias | Factor | Plasma MAE / peak |
|---|---:|---:|---:|---:|---:|---:|---:|
| Linked | 4.660 | +4.660 | 1.477 | 3.136 | +3.092 | 1.425 | 1.813% |
| Renal only | 4.191 | +4.191 | 1.421 | 2.697 | +2.134 | 1.337 | 2.752% |
| Fixed 34.5 | 5.097 | +5.097 | 1.508 | 3.909 | +3.909 | 1.455 | 1.813% |
| Varied around 34.5 | 5.629 | +5.629 | 1.556 | 4.359 | +4.359 | 1.502 | 1.813% |
| Free exponent | 1.637 | −0.293 | 1.186 | 1.509 | −0.671 | 1.202 | 1.817% |
| Proportional | 1.246 | −0.310 | 1.144 | 1.193 | −0.641 | 1.157 | 1.816% |
| Normal anchor | 1.694 | +0.187 | 1.178 | 1.452 | −0.061 | 1.185 | 1.815% |
| Extra binding assay | 1.485 | −0.360 | 1.203 | 1.928 | −0.771 | 1.249 | 1.816% |

The predeclared free exponent improves on both linked and renal only
on both endpoints. Plasma changes by +0.004 percentage points vs
linked, below the 0.10 limit, and 8.22 → 8.23 ng/mL. No clipping.
For the extra assay check, divide training R by g times unbound
fraction at 90 min, take the geometric mean and multiply by the
held-out product. The simple filtration proxy of 0.138 × indexed
eGFR at 1.73 m² had rate MAE 4.80 mL/min.

| Held group | Study R | Free | Proportional | Study recovery % | Linked | Free | Proportional |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sarashina mild | 16.40 | 19.03 | 17.45 | 16.80 | 18.28 | 17.96 | 16.47 |
| Moderate | 13.20 | 10.44 | 10.84 | 14.60 | 14.47 | 10.43 | 10.83 |
| Severe | 4.45 | 3.75 | 4.82 | 5.41 | 7.53 | 4.46 | 5.73 |
| Macha mild | 18.60 | 17.39 | 17.41 | 11.70 | 16.93 | 11.47 | 11.48 |
| Moderate | 11.80 | 10.68 | 10.68 | 7.70 | 13.19 | 6.51 | 6.51 |
| Severe | 3.95 | 5.36 | 5.34 | 3.60 | 7.96 | 4.95 | 4.93 |

* In **Sarashina**, linked / renal only / free / proportional MAE was
  2.100 / 1.631 / 2.028 / 1.258 for clearance, **1.243 / 1.193 /
  2.094 / 1.471** for recovery. The moderate group's modeled plasma
  area is already low. The free exponent compounds this by lowering
  renal clearance. The linked rule can benefit from offsetting errors.
* In **Macha**, the same comparisons give 7.219 / 6.752 / 1.246 /
  1.234 and **5.029 / 4.201 / 0.923 / 0.914**. All of the pooled
  improvement over linked comes from this trial. In severe impairment
  the proportional model still estimates 4.93% vs 3.60% observed.

## Stress tests

* Omitting one training stratum at a time gives pooled free-exponent
  R MAE 1.53–1.85, recovery MAE 1.42–1.64. Omitting the severe group
  turns recovery bias positive at +0.48.
* Perturbing test eGFR by −10% or +10% gives 1.91 or 1.54 for R,
  1.90 or 1.65 for recovery. These alter the total rate as well.
* Replaying 4,096 independent positive training-mean perturbations
  (seed 124553) gives 5/50/95 percentiles **1.29 / 1.69 / 2.12**
  for free-exponent R MAE. All were below linked and renal only.
  The lognormal CV of each mean is the reported CV divided by √n.
  Only training summaries vary. No replicate participants, cross-marker
  covariance or implied generalization probability.
* Refining the four circulation quadratures from order three to five
  changes linked / varied recovery MAE from 3.136 / 4.359 to 3.339 /
  4.502. Free / proportional become 1.429 / 1.209, plasma MAE / peak
  1.507% for both. The pooled conclusion and the Sarashina failure
  remain. Free-exponent recovery MAE is 1.958 vs 1.478 for linked in
  that study. The trial summaries are in [the numerical check](exposure_rate_refined.json).

## Reproduce

Use the [route protocol inputs](EXPOSURE_ROUTE.md#reproduction).
The order-five comparison is slower and optional.

```sh
python -W error -m tools.evidence.exposure_rate /tmp/route --out /tmp/rate.json
python -W error -m tools.evidence.exposure_route_trial /tmp/route --order 5 --out /tmp/grid.json
python -W error -m tools.evidence.exposure_rate /tmp/route --refined /tmp/grid.json --out /tmp/refined.json
python -m pytest -q tests/test_exposure_rate.py tests/test_exposure_route_trial.py
```
