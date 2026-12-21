# When a measured state breaks a learned plasma forecast

[Plan fixed before transfer](https://github.com/yj-yu/human-worldmodel/blob/67d185525f56ef70836193ca851b3c577ad949ad/tools/evidence/HUMET_TRANSFER_PROTOCOL.md) · [Within-study calibration](HUMET_UPDATE.md) · [Reader and models](humet_transfer.py) · [Evaluation](humet_transfer_study.py) · [All scores](humet_transfer_results.json) · [Independent check](humet_transfer_check.py)

**An accurate-looking simulated trajectory can be a poor starting point for an update from a real blood draw.** After replacing the one-hour forecast with measured assay values, a model trained to continue from its own predictions produced negative two-hour insulin estimates in 28 of 36 exercise-study visits and 16 of 32 water-study visits. The same model had none before replacement. Two training controls with the same features produced none before or after. These counts are a secondary diagnostic. The primary paired glucose comparison was inconclusive.

## Transfer design

We learned the three-state plasma transition on **all 15 HuMet participants**, holding the original features, objective and regularization fixed. The two Bath workbooks do not enter training or calibration. We had analyzed the Bath data for other purposes and knew the earlier HuMet results when planning the comparison. These are external samples for the trained predictor, with no blinded replication.

At the start of an oral glucose challenge, predict glucose, insulin and lactate at +60 and +120 minutes from time-zero assays and a single glucose-drink event. At +60 either preserve the initial prediction or insert the available measured assays and recompute +120. No future measurement or other visit can enter an individual forecast. We supply no earlier action trace, no private history, no personal adjustment and no study label. We test whether a measured state can stand in for differences in prior events. The model does not receive a description of those events.

- In the exercise study, 12 men had three visits each. **BE** was breakfast then exercise, **BR** breakfast then rest and **FE** fasting then exercise. Each visit included a 75 g glucose challenge, with plasma glucose, insulin and lactate. We compared BE minus BR first. The other two comparisons overlap.
- In the water study, 16 adults had both lower water (**H**) and rehydration (**R**) conditions. There are serum glucose and insulin measurements, with no lactate measurement. We initialized lactate to the HuMet mean at the start of the glucose challenge, 9.46 mg/dL. It remained predicted at +60 and is excluded from scoring. The R minus H contrast is exploratory.
- We used 18.0156 and 9.008 mg/dL per mmol/L for glucose and lactate respectively, and [6.0 pmol/L per µIU/mL](https://doi.org/10.1177/1932296818805074) for insulin. Conversion cannot harmonize laboratory methods, draw sites, serum and plasma, exercise exposures or the distribution of participants.

## Primary contrast and checks

For each person take the absolute error in the predicted **difference** between two glucose values at +120. Average these errors over people. The model trained on predicted states gave **+1.668 mg/dL** for complete replacement minus preservation on BE − BR. Five people improved and seven worsened. The 2.5 and 97.5 percentiles in 10,000 resamples of the 12 test people were −2.187 and +5.807. Omitting one at a time gave +0.490 to +2.703. These are fixed-model sensitivity intervals. They exclude training uncertainty.

| Glucose MAE, mg/dL | BE − BR | BE − FE | FE − BR | R − H |
|---|---:|---:|---:|---:|
| Predict zero difference | 29.254 | 29.670 | 24.325 | 17.092 |
| Keep starting measurements | 30.965 | 30.511 | 28.791 | 14.784 |
| Keep +60 measurements | 36.310 | 31.982 | 34.384 | 25.560 |
| Trajectory, preserve | 29.843 | 30.056 | 24.369 | 17.692 |
| Trajectory, replace | 31.511 | 30.677 | 28.885 | 26.818 |
| Hourly, preserve | 28.864 | 29.861 | 24.488 | 16.995 |
| Hourly, replace | 30.197 | 29.513 | 24.895 | 16.957 |
| Restarts, preserve | 28.906 | 29.824 | 24.447 | 17.042 |
| Restarts, replace | 30.228 | 29.412 | 24.794 | 17.745 |

For R − H, one of 16 improved after replacement in the trajectory model. The increase was +9.126 mg/dL [5.343, 13.009], with the same resampling method. This comparison was one of several secondary tests.

With the legacy insulin divisor 6.945 the changes were +1.644 and +7.894 for BE − BR and R − H. We use that divisor only to check sensitivity to a unit error. Omitting lactate in the exercise study as in the water study gave +0.782 on BE − BR. Removing the earlier-lab features in **training**, even though their inputs in the new data were already zero, gave +1.077 and +8.958.

### What a change of state does to the contrast

With fully measured visits and a complete update, every shared action trace and intercept cancels from the predicted difference before flooring. If the column vector w contains the three coefficients for next glucose expressed in laboratory units, the predicted difference is the dot product of the three differences at +60 with w. For the trajectory model the coefficients were approximately **−0.317, +0.716 and −0.776** for glucose, insulin and lactate. The hourly fit gave **+0.162, −0.015 and −0.242**. Signs here describe fitted equations only.

For BE − BR the actual mean glucose difference was −10.71 mg/dL. The initial forecast gave +2.67. Inserting glucose moved it +1.21, insulin −10.83 and lactate +4.82, giving −2.13 in combination. **The mean moved toward the observation while the individual MAE increased.** The aggregate direction obscures the errors in individual differences. For R − H the measured mean was +0.32. Mean predicted differences of +0.33 before and +2.10 after updating give little indication of a 9.13 mg/dL increase in individual MAE.

| Channels inserted at +60 | BE − BR glucose MAE | R − H glucose MAE |
|---|---:|---:|
| None | 29.843 | 17.692 |
| Glucose | 30.625 | 19.599 |
| Insulin | 31.203 | 26.203 |
| Lactate | 32.730 | — |
| Glucose and insulin | 29.055 | 26.818 |
| Glucose and lactate | 34.044 | — |
| Insulin and lactate | 33.212 | — |
| All three | 31.511 | — |

Fitting the fraction to incorporate using HuMet lunch differences alone gave 0.01770 for the trajectory model. Transferring this single fraction gave 29.873 on BE − BR and 17.833 on R − H. Fitting it to glucose levels after the HuMet glucose challenge gave zero. Both other learners selected zero on the lunch task and one on the morning challenge task, recovering the preserve and replace endpoints. We did not choose a channel subset or select a gain on these tests.

## The model can leave the physical range

We recorded raw negatives before clipping. All reported errors use the actual nonnegative output. Per-visit glucose MAE gives every visit the same weight and ignores the paired contrasts.

| Training | Exercise, glucose MAE before → after | Negative insulin after | Water, glucose MAE before → after | Negative insulin after |
|---|---:|---:|---:|---:|
| Trajectory | 25.33 → 33.65 | 28/36 | 25.98 → 33.10 | 16/32 |
| Hourly | 25.59 → 23.20 | 0/36 | 26.22 → 19.28 | 0/32 |
| All measured restarts | 25.58 → 23.49 | 0/36 | 26.24 → 19.93 | 0/32 |

The mean +60 glucose was 113.85 mg/dL after the training glucose challenge, 161.26 in the exercise trial and 165.11 in the water trial. The trajectory model had predicted about 110.50 and 111.45 in the two new studies. Replacing those predictions exposed it to different states. Its insulin predictions could turn negative even though its unforced state matrix had spectral radius below one in the [held-person study](HUMET_TRAJECTORY.md). Stability of a repeated linear update does not ensure nonnegative concentrations. Clipping makes the displayed result finite and nonnegative while concealing the severity of model failure.

A model can learn dependencies useful for continuing a forecast yet behave poorly when those variables are set to real measurements. Laboratory differences, population changes, missing history and protocol timing remain possible explanations. The two study designs do not show whether the same issue would persist under repeated measurements in a matched population. No dose, treatment, oral meal response or urine value follows from these results.

## Interactive reproduction

In the [world view](https://yj-yu.github.io/human-worldmodel/#world), enter `metabolic transfer` or `대사 외부 시험`. Select a pair, a training method and any available combination of assays measured at 60 minutes. The downloadable table records the state at the draw, the forecast at 120 minutes and the corresponding person-level mean absolute errors. Only the last row for each assay carries a score. The 3D view uses elapsed minutes on the third axis in both studies. For this browser comparison we also computed every assay subset for both control fits after inspecting the planned results. These control subsets are exploratory. We did not select an update policy using these results.

## Sources and reproduction

The [HuMet input instructions](HUMET.md#reproduce) cite Krug et al. and Weinisch et al. The University of Bath data are [Edinburgh et al.](https://doi.org/10.15125/bath-00608) ([study](https://pubmed.ncbi.nlm.nih.gov/30106621/)) and [Carroll](https://doi.org/10.15125/bath-00547) ([study](https://doi.org/10.1152/japplphysiol.00771.2018)), both data sets [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected visit pairs and time points, converted units and computed secondary aggregate results. The original authors did not supply these analyses. Use outside folders for the [exercise workbook and guide](GLUCOSE_FLUX.md) and [water workbook](OVERNIGHT.md#reproduction).

Use the same HuMet environment with openpyxl 3.1.5. Set `folder`, `exercise` and `water` to their local directories.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/humet_transfer_study.py "$folder" "$exercise" "$water/visits.xlsx" --check
python tools/evidence/humet_transfer_check.py "$exercise/bath.xlsx" "$water/visits.xlsx"
python -m pytest -q tests/test_humet_transfer.py
```

The [independent checker](humet_transfer_check.py) needs only the standard library and Node. It reads the two original workbook XML files using explicit cell addresses, fits the browser model from the public aggregate moments and independently reconstructs BE − BR and R − H errors and negative counts. The primary model has no new parameter fitted on either workbook. Raw data and identifiers are absent from the result file.
