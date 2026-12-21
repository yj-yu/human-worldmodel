# Learning a rider's response from completed measurements

[Specification recorded before fitting this comparison](https://github.com/yj-yu/human-worldmodel/blob/74c01112469fe7c62853b620fe38c62613bbe6fa/tools/evidence/PEDAL_TRANSFER_PROTOCOL.md) · [All tables](pedal_transfer_results.json) · [NumPy](pedal_transfer.py) · [Sequential browser implementation](../../src/human_worldmodel/studio3d/assets/hwm_pedal_transfer.js)

**One completed measurement helped substantially.** With one average revolution from another setting, simply carrying the rider's deviations from the group reduced mean absolute error from 7.097 to 4.426 N·m. Learning how those deviations co-vary across settings reduced it further to 4.137. A second measurement reduced error to 3.560 N·m. The additional gain over simple transfer was smaller than the gain from observing the rider. A measurement here is an inverse-dynamics curve averaged over several revolutions.

We previously used this sample to [test a center reference](PEDAL.md). This is a follow-up on the **same** 56 riders, with no independent test cohort. The OSF release contains 492 participant–setting means across nine settings. It lacks the information needed to validate a live sequence of measurements. The comparison asks how well the model can recover a different withheld setting within the study.

## What changes when an observation arrives?

The input to the population model is a constant, nominal torque and squared cadence. Its output consists of 13 coefficients of the signed external sagittal knee moment. The rider state contains **three additional rows of 13 coefficients**. One can shift the curve at every setting. The other two alter the response to changes in torque or cadence. We used the other riders' deviations to estimate how these coefficients vary together. The population fit and both covariance matrices exclude the target setting across riders and the test rider's entire record.

The initial rider state has zero mean. A complete reference at a known setting updates this state by Gaussian conditioning. The forecast at a new setting adds the resulting person-specific shift. An update can affect another setting even if the two settings have similar crank torque. The procedure uses neither a diagnostic category nor a measured moment at the target. It assumes common phase and sign conventions. The learning algorithm has no term for fatigue between measurements or for a change of laboratory. See the [equations](PEDAL_TRANSFER_PROTOCOL.md#model-to-fit) for covariance regularization and assumptions.

## Predicting each setting in turn

For each target we tried every available reference in turn, then every pair of distinct references excluding the target. We measured absolute error at all 360 phases against the unsmoothed target, averaging first over phase and reference choices for that target, then targets for each rider, then riders. Repeated choices reuse the same 492 outcomes. The center-only comparison excludes the center target and one rider who has no center observation.

| Information | People | Targets | Choices | Population | Copy | Carry | Fixed shape | Adaptive |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| One reference | 56 | 492 | 3,872 | 7.097 | 6.899 | 4.426 | 4.242 | **4.137** |
| Two references | 56 | 492 | 13,404 | 7.097 | 5.973 | 3.852 | 3.794 | **3.560** |
| Only 80 rpm, 210 W | 55 | 433 | 433 | 7.132 | 5.627 | 3.989 | 3.871 | **3.855** |

All errors are in N·m. Copy averages the smoothed references. Carry adds their mean residual to the group forecast. Fixed shape learns just one 13-coefficient correction shared across settings. Adaptive learns all 39. The population, copy and carry errors in the center row reproduce the earlier results to all seven reported decimals.

**Primary contrast**. With one reference, adaptive minus carry was −0.2892 N·m (paired 95% percentile limits −0.3833 to −0.1885). The adaptive estimate reduced error for 48 of 56 people. We resampled whole riders 10,000 times with fixed forecasts. The limits omit uncertainty from fitting and dependence due to overlapping training sets. The secondary two-reference difference was −0.2912, also with 48 improved. The center-only difference was −0.1337, with 40 of 55 improved.

| Target rpm and W | People | One, carry | One, adaptive | Two, carry | Two, adaptive |
|---|---:|---:|---:|---:|---:|
| 60, 157 | 55 | 4.335 | 3.874 | 3.674 | 3.423 |
| 60, 210 | 55 | 4.676 | 4.593 | 4.116 | 3.898 |
| 60, 261 | 54 | 5.401 | 5.436 | 5.018 | 4.731 |
| 80, 157 | 54 | 3.951 | 3.431 | 3.267 | 2.913 |
| 80, 210 | 55 | 3.952 | 3.733 | 3.196 | 3.098 |
| 80, 261 | 54 | 4.229 | 4.207 | 3.554 | 3.505 |
| 100, 157 | 55 | 4.935 | 4.239 | 4.557 | 3.775 |
| 100, 210 | 55 | 4.233 | 3.817 | 3.689 | 3.284 |
| 100, 261 | 55 | 4.329 | 4.075 | 3.766 | 3.571 |

At 60 rpm and 261 W **carry was better with one reference**, and only 26 of 54 people improved with adaptation. The two-reference errors favored adaptation at all nine target settings. With the center reference, the mean gain of the full update over fixed shape was only 0.016 N·m. The full tables include all five methods at each target and these negative or small comparisons.

## What could explain transfer?

This design cannot isolate rider physiology from persistent instrumentation, processing and anatomy effects such as calibration, scaling, posture and alignment. The data support comparisons of assigned settings with held-out observations. They cannot establish how well a learned response persists across visits, how accurate the moment itself is, or how it relates to injury. No treatment or training recommendation follows. Before a stronger paper claim, freeze the model on this source and test a separate laboratory or day with predeclared common phase, side and units. Include fixed-shape and carry baselines. Score real reference availability, failure rates and acquisition burden.

## Replication

Obtain `knee.csv` using the [earlier instructions](PEDAL.md#reproduction-and-credit). The checks require NumPy and Node. With the named source and no network after download, run

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/pedal_transfer.py "$work" --check
python tools/evidence/pedal_transfer_verify.py "$work"
python -m pytest -q tests/test_pedal_transfer.py tests/test_pedal.py
```

The Python solver conditions on a block of references in one solve. The JavaScript solver applies each reference in sequence, using a Cholesky factorization. We compared **6,219,360 point forecasts per method** (17,276 choices × 360 phases) between the implementations. Maximum absolute disagreement across the five methods was below 2.3 × 10⁻¹³ N·m. The rounded browser population model differed from its own unrounded full-data fit by at most 0.000017 N·m. That last check measures export fidelity only. Numerical equivalence says nothing about the validity of the model. Inputs pass between local processes through pipes. Only aggregate metrics and the full-sample population fit are distributed.

Derived from Jonas Ebbecke (2026), [Instantaneous and Cumulative Knee Joint Loading in Cycling With and Without Medial Knee Osteoarthritis](https://doi.org/10.17605/osf.io/dkp4j), OSF Registries, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [Ebbecke et al.](https://doi.org/10.1111/sms.70259) for original methods. We selected the sagittal component, omitted the repeated endpoint, fitted periodic coefficients and estimated covariance and prediction errors. The source authors have not evaluated this extension.
