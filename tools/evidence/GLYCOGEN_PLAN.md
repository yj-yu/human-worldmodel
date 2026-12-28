# Can the shape of a liver glycogen curve transfer across mixed meals?

This is an exploratory plan dated 2026-12-28, recorded after looking at the **training** curve, source papers, protocol text, validation sheet labels, times and general literature on net storage. The comparison below precedes extracting the validation concentrations or computing errors. The publications and their conclusions were already public. This is neither a blinded trial nor a registry preregistration. Keep the repository revision of this plan with the results.

## Question and scope

Does allowing a delayed peak followed by loss of the excess improve on simply scaling cumulative intestinal uptake? Can a meal clock alone do as well? Use changes in the group mean concentration of hepatic glycogen, in mmol of glucosyl units per litre of liver relative to premeal. A gram in the simulator is an input to a regression. No quantity will be removed from the systemic branch or assigned from its unexplained 20%. Net change cannot identify the direct pathway, tracer flux, endocrine drive, dry glycogen mass or an individual's glucose concentration.

## Two separate experiments

1. **Fit.** Taylor et al. 1996, [JCI 97, 126–132](https://doi.org/10.1172/JCI118379), study A, 8 healthy adults, morning liquid test meal after fasting. Hepatic ¹³C MR group means from the top of figure 3. Set zero at the start of the 10 min meal. Use all nine plotted points, including the late decline. Exclude the previous evening and all individual statistics. The group maximum and the average of individual peak values answer different questions.
2. **Transfer once.** Krssak et al. 2004, [Diabetes 53, 3048–3056](https://doi.org/10.2337/diabetes.53.12.3048), protocol A, 7 glucose-tolerant controls, 17:00 liquid dinner after breakfast and lunch. Use the normal mixed-meal table in [König, Bulik & Holzhütter 2012, Dataset S1](https://doi.org/10.1371/journal.pcbi.1002577.s001). Only time and group mean liver glycogen from Excel M7:N28 of `Koenig2012_Krssak2004.xls`. The two negative times define a single arithmetic premeal mean, never a fit target. Keep the first four postmeal acquisition windows, 60–120, 180–240, 300–360 and 420–480 min. The next morning at 840–900 min is beyond the training horizon. Exclude it, clamps, diabetic arms and other outcomes from scoring. Check timing and group assignment in the original article. Allow digitization error. Document discrepancies before interpreting results.
3. Use no participants or acquisitions from one protocol as statistical replicates of another. Only the validation premeal mean can be used for the absolute starting level. No fitting to the seven controls, no post-hoc choice of a lag or meal input and no clinical extrapolation.

## Training points and inputs

Read the centres of the group markers on the native raster of figure 3. The top and bottom y ticks are at y=12 and 384 for 350 and 150 mmol/L. The x ticks at approximately 258 and 781 are 0 and 600 min. Round times to the nearest ten minutes and values to the nearest mmol/L. Use the following fixed table. The last four measurements are absent from the Taylor1996 block of the PLOS workbook. Check the five common points against that block, never combine them as separate observations.

| Minute | 0 | 120 | 150 | 180 | 260 | 290 | 360 | 470 | 560 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Marker y (pixel) | 278 | 200.5 | 179 | 143 | 113 | 124 | 115.5 | 181.5 | 210 |
| mmol/L | 207 | 249 | 260 | 280 | 296 | 290 | 294 | 259 | 244 |

The [JCI PDF](https://www.jci.org/articles/view/118379/files/pdf) has SHA-256 `32447f75292164a24a05e86bce6535a6f3e09c992c27ff6b0895803433721ba4`. The [dinner protocol mirror](https://zenodo.org/records/14311746) has PDF hash `8aa357b75fd3ecbf2d16eb7a6dee3269fdd9954537ea8f34855a2e4d4e480eda`. The PLOS zip has hash `33d6780d9b0e735d1abc2218b091cc9f890c57fcf2b75726d0bb0980b64dd340`.

Drive the existing mixed-meal simulation at revision `576184c1626ff7a5c8568a8fe56ed19b3d7c580d` with one meal at minute 0, standard adult, no optional changes. Encode both as mixed meals because both contain fat and protein. The capped liquid glucose challenge is a different protocol. This encoding approximates the reported physical form.

* Morning, 824 kcal with 67.3% carbohydrate as glucose, 18.5% fat and 14.2% protein. Estimate grams by 4/9/4 kcal per gram, use the glucose timing parameter GI=1. Duration 10 min.
* Dinner, 83.6 g carbohydrate, 24 g fat and 23.2 g protein. Set GI=0.65 and duration 10 min as assumptions. No additional lunch or breakfast in this test. A premeal mean accounts for level, not for residual flux.
* Sensitivities, one change at a time. Use 150 g for morning carbohydrate as suggested by the ratio of net stored glucose to the approximate stored share. Try 5 and 20 min for dinner, GI=1 at dinner and GI=0.65 at breakfast. Test the five early Taylor points from S1 in place of their digitized duplicates, retaining the four late points. Include all variants.

## Models to freeze before transfer

Use deviations from premeal and a zero intercept. Let A be cumulative intestinal absorption in grams and I cumulative available intake from the existing engine. Each difference during minute j is a pulse at j+0.5. Evaluate predictions at integer minutes and linearly interpolate to fractional measurement times. Minimize unweighted squared error on the eight postmeal morning means. Fit a nonnegative multiplier by projection for each nonzero shape. In delayed models use a single shared time constant τ chosen from integer minutes 15–480 by least training error, resolving ties toward the smaller τ.

1. **Flat.** Zero change.
2. **Accumulation.** A(t) times a fitted multiplier.
3. **Delayed uptake, primary candidate.** Sum the pulses of A weighted by h(s) = (s/τ) exp(1−s/τ) for age s ≥ 0. Multiply this sum by a fitted multiplier. This is the impulse response of two first-order stages with the same time constant. It represents temporary excess above baseline and cannot predict fasting depletion below baseline.
4. **Delayed intake.** Same rule fitted separately using I instead of A. This tests the additional value of the gut stage.
5. **Transport without dose scaling.** Carry the entire morning delayed uptake prediction over to dinner, changing only the starting value. This tests the dose assumption.

Report training errors and the entire predicted and digitized validation trajectory. Primary loss is mean absolute error on **four window means**. Average the four measurements and the predictions at those same times before taking an absolute error. Contrast delayed uptake with accumulation. Also report signed prediction bias, RMSE, absolute error of the largest observed window mean and which window has the highest mean. Report a secondary score over the 16 individual acquisition times to check aggregation. Include the effect of shifting the dinner baseline by ±5 mmol/L as a numerical sensitivity, without interpreting it as a confidence bound. No hypothesis tests or intervals from serial samples. All transfers are descriptive and a lower training error is insufficient evidence to prefer an estimator.

## Use in the body model

If performance deteriorates, show the failure. Always display the observed group series separately from an experimental trace. Limit direct reference comparisons to the measured horizon. Distinguish unobserved early times, mixed foods and repeated meals. A single box of snacks and a 60 min estimate have no direct match in either study. Preserve the existing gut, blood, urine and time ledger. Future validation requires distinct meal doses within people, measured baseline stores and independent data spanning feeding, activity and fasting.
