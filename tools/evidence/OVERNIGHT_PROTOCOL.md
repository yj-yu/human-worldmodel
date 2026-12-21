# Does a water prescription predict a new person's next morning?

Analysis plan for a secondary analysis of [Carroll's University of Bath workbook](https://doi.org/10.15125/BATH-00547), [paper](https://doi.org/10.1152/japplphysiol.00771.2018), [PMC record](https://pmc.ncbi.nlm.nih.gov/articles/PMC6397405/). The public study and its conclusions already exist. This is a dated plan in version control for a new forecast comparison. It is independent of the trial registration.

Before fixing this plan we inspected publication metadata and methods, workbook structure, group sizes, keys, missing counts, units, protocol deviations and the distribution of **inputs**. We did not score the models or inspect participant outcome magnitudes. The intervention and expected directions of hydration markers are known. Freeze this document before extracting the outcome arrays. Document any departure.

## Question and information times

Within one person, compare the rehydration visit (R) minus the low-water visit (H). There were 16 healthy adults, two randomized five-day periods with 5 to 35 days of washout, and a common heat exposure on day 4. Both visits were conducted under restrictions on activity and diet. Meals, the overnight fast, the salt-containing sandwich, the heat exposure and permission to drink extra water in R matter for interpretation. The two days need not have equal starting states.

1. After heat and **before using any day 5 result**, read the two post-heat water prescriptions and pre-heat masses. Can their difference predict the difference in day 5 morning urine osmolality in a new person more accurately than assigning everyone the average contrast of the other people? This is the primary question.
2. What happens if we carry that state through a common 75 g glucose challenge? Distinguish an overnight forecast, an update after the morning hydration measurements and a further update with fasting glucose available. Do not condition on any post-load measurement of the test person.
3. No target is urine glucose, volume, voiding time, a urinary glucose percentage, personal water requirements or continuous water balance. Total prescribed water is not confirmed intake. The trial did not randomize many volumes within a policy. There is no external validation cohort here.

## Data boundaries

Use [the original workbook](https://researchdata.bath.ac.uk/547/1/Dataset_glycemia%20-%20to%20publish.xlsx), SHA-256 `ccd8f2b768f8b2298621cdc8749c10db70638af940d594c242e765d4c9d67613`, [methods](https://researchdata.bath.ac.uk/547/2/approach%20to%20methods.txt), SHA-256 `59a452af362dbfe78da582602fc68bb81c25e8e43649edcccd355c0a2d126c8b`, Harriet Carroll, University of Bath, 2018, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Keep the files outside the checkout. Only publish derived aggregates, coefficients, synthetic fixtures and analysis code. No keys, raw time courses by person or files containing participant-level data.

Match the deidentified participant keys within HYPO and RE blocks in every sheet. Require 16 unique keys per arm, the same sets across sheets and correct sampling headings. Never infer pairing by neighboring rows. Use finite numeric cells only, ignore free text, and exclude headings and summaries. Treat blanks as missing. Do not substitute PRE-biopsy blood samples for fasting time 0. Numbers 0 to 120 are times on day 5. “Baseline” denotes day 4.

- **Inputs.** Water prescription day 4 in L and pre- and post-heat weights in kg. The worksheet caption says 0.3 mL/kg in H. The publication, workbook notes and data description say 3. The recorded H volumes divided by pre-heat mass are near 3 mL/kg. Use recorded volumes as supplied without reconstructing them. R is prescribed from lean mass plus compensation for heat loss, with more water allowed. Do not use daily reported consumption.
- **Morning.** Urine osmolality in mOsm/kg (day 4 B, day 5 C), urine specific gravity and body mass (days 4 and 5 in E and F), serum osmolality and glucose, insulin and plasma copeptin (B then D). Use body mass change as 100 × (day 5 / day 4 − 1), then take the R−H difference in percentage points. Report plain mass change in kg too. For other outcomes report day 5 differences and the sensitivity after subtracting the corresponding day 4 value in each arm. Do not subtract the baseline twice.
- **Challenge.** Analyze measured serum glucose in mmol/L at 15-minute intervals from 15 through 120. Summarize serum insulin in pmol/L and serum osmolality in mOsm/kg at 15, 30, 60, 90 and 120. Report counts per time and participant-weighted average errors over available paired samples. Use no interpolation.
- Do not analyze plasma volume, impedance body-water percentage, AVP or optional biopsy results. See workbook notes on posture and assay limitations. Any sign of a unit/header mismatch, failed key or invalid input must stop fitting until resolved. Document extra checks on the archived workbook before interpreting the calculations.

## Primary learner and score

For visit j compute w(j) = 1000 × prescribed L / pre-heat kg. Define x = (w(R) − w(H)) / 40. Hold out a **person with both visits**. In the remaining people regress paired day 5 urine osmolality differences on x by least squares through zero, with one slope. Predict slope × x for the excluded person. Identical prescribed mL/kg produces zero difference. A normalizing constant of 40 fixes the scale without changing predictions. Two references predict zero, or the **mean paired contrast of training people**.

The primary statistic is participant mean absolute error (MAE) of the slope model minus MAE of the training mean, in mOsm/kg. Negative favors the slope. Use people with both day 5 measurements and complete inputs. Also report MAE versus zero difference, RMSE, signed mean observed and predicted differences, wins/ties/losses versus mean, and the range of primary results after omitting one person and rerunning the evaluation. Show paired group means with their sample sizes. Assess the centered relationship with a slope, Pearson correlation and plots of aggregate summaries. Neither the mean nor the slope uses the test person's previous clinical outcomes.

For 95% descriptive limits, resample people with replacement 10,000 times with NumPy `default_rng(54731)`. Refit on multiplicities and remove **all** copies of the scored person from the fit. Weight their contribution by their multiplicity. Skip draws with fewer than two distinct eligible people and count them. Give the 2.5 and 97.5 percentiles. Also give limits holding the original held-out predictions fixed. These quantify different sources of variability. Do not claim a primary benefit if the refitted interval includes zero. Report this result regardless of direction.

## Secondary models specified before scoring

For each morning outcome and each challenge time report zero, training mean and dose slope on the corresponding complete pairs. Test two diagnostics on morning urine osmolality.

- Add the between-visit difference in heat-associated loss h = 1000 × (pre kg − post kg) / pre kg, scaled as (h(R) − h(H)) / 10. Regress on x and this second coordinate through zero, with ridge penalty 1 on the second coefficient only.
- Fit a free intercept and a centered volume slope using ordinary least squares, reverting to the mean if x is constant. Check omission of the lowest four and the highest four prescription gaps as two separate held-out groups. Use a stable sort by gap and then key. These checks explore extrapolation at the edges of the observed policies. They are not random dose tests.

For glucose let z contain the within-person R−H contrasts of day 5 urine osmolality / 400, fasting serum osmolality / 5 and percentage mass change / 2. The constants set units. Fit each coordinate on x through zero as above. For each future time fit a linear readout of the **observed** morning z to the paired raw glucose difference in the other people. Minimize summed squared errors plus the sum of squared coefficients (weight 1), without intercept. Test four ways to use this readout.

1. **Forecast.** Feed the predicted z from the prescribed gap. Regressing on a one-dimensional input and then applying a linear readout is equivalent to one effective slope. Check this identity. Any added value must come from how the slope is estimated.
2. **Morning update.** Feed measured z for the held-out person after all three measurements become available. Freeze the readout for this comparison.
3. **Fasting update.** Carry forward the day 5 fasting glucose contrast measured before the common load.
4. **Fasting plus hydration.** Fit the same regularized readout on increments relative to time 0 and add the observed fasting contrast back after applying it to measured z.

For the four-way comparison restrict each time to complete z, x, fasting glucose and both visits' glucose at that time, including training. Refit every stage excluding the test person's entire record. Recompute the three references on this same support. Provide the time course, the 60-minute comparison and per-person average errors across paired times. As a secondary sensitivity use only people with all eight measurements on both days. Summarize how updating changes error relative to the still-sealed forecast. No timestamp of laboratory result delivery was supplied. The updated comparisons assume those values have become available, so they do not establish real-time utility.

## Integrity and interpretation

Verify by direct paired formulas and a second implementation on the archive. Perturb both visits' outcomes of a held-out person. All their day 4 forecasts must remain unchanged, and changing post-load results must not affect any morning update for that person. Verify the effect of interchanging arms, row order, changing physical units, repeated bootstrap draws and missing labels on synthetic cases. Record input hashes, code versions, sample counts and all model variants. Use no fitted slope, assumed water response or synthetic label in the existing whole-body water or glucose equations on the basis of this study alone.

The paired contrast is a difference between two measured visits on separate days. The group effect of assignment, the association of prescribed volume with response, the cost of observing an extra state, and the ability to forecast an individual counterfactual are distinct questions. Variation in prescription partly encodes lean mass and heat loss. No claim of a causal per-liter response or a unique physiological mediator is supported. The interpretation of all secondary results is exploratory.
