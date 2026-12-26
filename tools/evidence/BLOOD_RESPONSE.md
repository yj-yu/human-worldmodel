# Early blood markers and the common glucose challenge response

[Analysis plan fixed before scoring](https://github.com/yj-yu/human-worldmodel/blob/270adc0c32280c193672668ad788e0ab6884a036/tools/evidence/BLOOD_RESPONSE_PLAN.md) · [All estimates](blood_response_results.json) · [Forecast](../../src/human_worldmodel/learning/blood_response.py) · [Reanalysis](blood_response.py)

**Knowing the 30 min response helped in 60 of 93 held-out people compared with the average response. Most of the aggregate improvement was also available using just each marker's own change.** At two hours, glucose error fell and insulin error rose relative to the common response. In a second cohort with only two comparable markers, carrying the 30 min reading forward had lower average error than the contextual model. These exploratory results do not justify replacing the meal simulator or steering a person's care.

## What transferred from CellGemma

Wang et al. describe learning variation around a population-level response in [Predicting Transcriptional Responses to Diverse Perturbations with CellGemma](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf), dated 1 December 2026. The [model card at revision 6212145](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/README.md) describes its transcriptional targets, assay calibration and research-only scope. [Google DeepMind overview](https://deepmind.google/models/gemma/cellgemma/).

We transferred one modeling idea and one control. First learn the response shared by the training people. Then ask whether predicting deviations benefits a **new person** compared with simply returning that shared response. Our four-variable model is a local ridge regression. It uses no CellGemma weights, gene predictions or molecular interventions.

The tissue viewer contains an independent [human islet microscopy field](../../docs/47-glucose-curve.md). Its glucagon fluorescence is a structural observation in one fixed specimen. It has no known pairing with these plasma observations. No marker intensity, section depth or vessel distance enters training. Plasma insulin and C-peptide can diverge even though both arise from proinsulin. Processing, clearance and sampling matter. Blood data alone do not identify the secretion rate or the state of an individual cell.

## Design

- [A. Ahmadi, SUGAR v1](https://doi.org/10.6084/m9.figshare.24978102.v1) has 99 unique rows. Six lacked at least one of 12 required oral measurements, leaving 93 people with four markers at 0, 30 and 120 min. See [study methods](https://pmc.ncbi.nlm.nih.gov/articles/PMC11737449/) and [cohort description](https://doi.org/10.1681/ASN.2015070756). The publication describes 98 participants. We use the records in the release and report the discrepancy. The published analysis averages fasting draws for some analytes. Here minute zero is the sole reference for all four.
- For each person, remove their **entire row**, refit on the other 92, and expose only the first two measurements to the forecast. Define x = ln(C30/C0) and y = ln(C120/C0) within each marker. Unit ratios avoid guessing missing workbook units, assuming constant units at all times for a given marker. Score predictions of y. The displayed response is exp(prediction), a multiple of fasting.
- The common prediction is the training mean of y. Carry predicts x. Own uses only the matching x. Context uses all four. Fit the corrections to centered y with training-standardized inputs and mean square loss plus 0.10 times squared coefficient norm. In log units the correction decomposes into four additive terms. On the ratio scale the factors multiply. Correlated inputs can trade weight. These terms describe a calculation, without establishing that changing a marker causes a physiological change.
- Every scored person has the same weight. Within-person loss averages four absolute log errors. Negative paired differences favor the contextual fit. Intervals are percentiles over 10,000 paired resamples of person-level errors with the fits held fixed. The overlapping training sets, model uncertainty and selection of complete records limit interpretation. Secondary results have no multiplicity correction.

## What changed

| SUGAR, 93 people | Common | Carry 30 min | Own | Context | Context minus common, paired 95% interval |
|---|---:|---:|---:|---:|---:|
| Four-marker mean | 0.3957 | 0.6117 | 0.3779 | 0.3759 | −0.0197 [−0.0376, −0.0016] |
| Glucose | 0.1864 | 0.2124 | 0.1822 | 0.1635 | −0.0229 [−0.042, −0.004] |
| Insulin | 0.5018 | 0.6269 | 0.5029 | 0.5105 | +0.0087 [−0.010, +0.028] |
| C-peptide | 0.3081 | 0.5769 | 0.2974 | 0.2904 | −0.0177 [−0.042, +0.007] |
| Glucagon | 0.5864 | 1.0306 | 0.5292 | 0.5394 | −0.0469 [−0.106, +0.015] |

The joint change relative to own was **−0.0020 [−0.0100, +0.0058]**. The glucose change versus own was −0.0187, but adding C-peptide and glucagon to a fit that already had glucose and insulin changed glucose error by just −0.0034 [−0.009, +0.003]. The mean of the first two errors changed by −0.0014 [−0.008, +0.005]. These data give little evidence that adding the two other assays improves the forecasts. The empirical 10th to 90th percentiles of observed divided by predicted glucose were 0.77 to 1.28. For insulin they were 0.44 to 2.14. They summarize errors in this sample, without a personal coverage guarantee.

## Stress tests

| Train → test | People scored | Markers | Common | Carry | Own | Context |
|---|---:|---:|---:|---:|---:|---:|
| Fit increments after 30 min, leave one out | 93 | 4 | 0.4232 | 0.6117 | 0.3760 | 0.3745 |
| Filtration below 60 → at least 60 | 38 | 4 | 0.4543 | 0.6670 | 0.4218 | 0.4261 |
| Filtration at least 60 → below 60 | 55 | 4 | 0.4037 | 0.5735 | 0.3735 | 0.3690 |
| SUGAR → Norway | 57 | 2 | 0.4550 | **0.3898** | 0.4254 | 0.4249 |

The first row learns ln(C120/C30) and adds x to recover y. This probes sensitivity to a shared denominator. It cannot remove all measurement error. The numerical split uses `gfr_comb` only for grouping. All 93 had this value. It never becomes a feature.

For [Isaksen et al., DataverseNO v1.3](https://doi.org/10.18710/KRYLXN), use the previous [57-person first-visit panel](CHALLENGE.md). Refit using just glucose and insulin in SUGAR, without access to Norwegian statistics. The contextual fit improved on the common response in 39 of 57 people, but only 24 of 57 compared with carrying the last reading. Relative to carry, error changed by +0.0350 [−0.0295, +0.1026]. The point estimates favor different controls across cohorts. This is transfer across two previously studied datasets. A useful next test needs an independent four-marker cohort with documented assay scales and repeated fasting samples.

## What a local reference changes

[A follow-up with disjoint reference people](BLOOD_TRANSFER.md) tests whether a local intercept can explain some of the two-marker transfer error. With eight completed local tests the joint rule beat the local mean on squared log error in Norway. The advantage was absent in reverse and at both sampling sites in Bath. No additional outcome enters the original frozen result above.

## What if a reading is missing?

[Masking each target's own 30 minute measurement](BLOOD_MISSING.md) gave nearly the same four-marker error as predicting the training median. The results include all 16 input combinations and grouped resampling with the fits recomputed inside each split.

## Do the forecasts capture the shape after minute 30?

[A separate three-marker comparison](BLOOD_CURVE.md) uses repeated fasting draws and predicts future concentrations of glucose, insulin and total GLP-1 after 30, 60 and 90 minutes. The joint fit improved glucose levels on internal splits, with no clear aggregate advantage across markers. An external two-time glucose check found higher error after adding the early insulin ratio.

## Using a saved fit on new rows

[Train or open a model](https://yj-yu.github.io/human-worldmodel/#world/blood-training). The new `hwm-blood-response-v2` JSON has a four-value input center and scale, four shared log changes, four same-marker coefficients (`own`) and a 4×4 matrix (`weights`, inputs by outputs). The variable order is glucose, insulin, C-peptide and glucagon. Source rows, identifiers, input percentiles, held-out outcomes and error summaries are absent. Small-sample parameters can still disclose information. Keep private files local.

Start with [one glucose observation](https://yj-yu.github.io/human-worldmodel/#world/blood-partial). The 14 matrices in `reduced` hold separate fits for every nonempty strict subset. Add the input bits (glucose 1, insulin 2, C-peptide 4, glucagon 8) to get the mask m. Select `reduced[m-1]` for masks 1 through 14, `weights` for mask 15, or just the common response for mask 0. Skip missing rows. Never fill in a missing predictor before evaluating the full fit. Older local v1 exports have no reduced fits. Use them with all four inputs or refit the source CSV for partial use.

For each observed 30 min to fasting log ratio x, set z = (x − center) / scale, using zero for a scale at most 1e−12. The joint ratio estimate is exp(common + z @ weights). The separate comparator uses exp(common + z × own) with elementwise multiplication. The same four inputs yield the same calculations after reopening. Without training percentiles the sliders cover up to two training standard deviations on each side of the center, bounded by the accepted input domain. The example positions can therefore change. Select a numeric button to enter an exact in-range ratio, or compare both fits at the input center.

[The reader](../../src/human_worldmodel/studio3d/assets/hwm_blood_portable.js) checks the schema, 32 KiB limit, coefficient dimensions, log-domain moment bounds, constant-input rows and ridge coefficient bounds. The bound uses the maximum of σ/(σ²+λ) across singular values σ for the standardized design divided by √n. These checks cannot authenticate a file or verify how it was trained. Published scores require an exact match with all built-in SUGAR coefficients and metadata used for inference. A local file displays no historical error band.

**Response → Error by input set** shows the selected marker's mean absolute log error for each of 16 fits. The empty fit uses the training mean in log space. The four-marker mean appears below the grid. Each error band in the plot and forecast CSV uses residuals from the same subset, computed from training folds with the scored person left out. Error summaries in the grid can be switched to a separate test file. This never changes the plotted bands. The grid CSV has five rows per subset per evaluation, including the unweighted mean across markers. The forecast CSV leaves missing readings and unavailable comparators blank.

Under **Validation**, score a second file in the training CSV format or use 36 synthetic examples from a different random seed. The app evaluates all four rules with the fit fixed. It counts people with any early log change beyond three training standard deviations, as a descriptive flag only. The aggregate report contains no input rows. A person must not appear in both files to claim out-of-sample performance. The app cannot check this across files. Changing the model discards this comparison. No result from the second file enters a forecast or the public calibration experiment.

## Reproduction

Use Python 3.12, NumPy and openpyxl in an editable installation. The JavaScript comparison also needs Node.js. Keep the source workbooks and any individual predictions outside this repository. [SUGAR data license](https://api.datacite.org/dois/10.6084/m9.figshare.24978102.v1) is CC BY 4.0. The release here contains fitted coefficients, moments, summary quantiles, counts and aggregate error summaries.

```sh
lab=$(mktemp -d)
export OPENBLAS_NUM_THREADS=1
python tools/evidence/challenge_data.py "$lab" --download
python tools/evidence/blood_response.py "$lab" --check
python tools/evidence/blood_assets.py --check
python tools/evidence/blood_browser.py "$lab"
python -m pytest -q tests/test_blood_response.py tests/test_blood_response_client.py
```

The last script before pytest pipes anonymous measurements to the same local JavaScript code that reads the CSV in the browser. It verifies the model reconstructed from the published summary and the model fitted from the full panel. It also checks input percentiles, held-out error bands, joint and individual errors and the paired win counts against the Python report to absolute tolerance 1e-8.

The fixed dose is a protocol boundary. These results do not support inference for mixed foods, walking, changes in treatment, urinary glucose or an arbitrary drink. Use the separate physiology model when changing a meal or activity schedule.
