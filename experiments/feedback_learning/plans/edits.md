# Feedback log

This is a development log, written by the coding agent. The study plan was pushed at [7cd4ed01](https://github.com/yj-yu/human-worldmodel/tree/7cd4ed01/experiments/feedback_learning) before downloading the archives. Model settings and inputs were pushed at [18fab036](https://github.com/yj-yu/human-worldmodel/tree/18fab036/experiments/feedback_learning) before reading B measurements. B feedback has 2,000 stays, of which 1,936 have at least one eligible endpoint and 1,749 have all eight. The edit sequence below is adaptive. The coding agent chose how to encode published observations and how to group measurements. These are design choices, not clinical guidelines.

## Population clarification

PhysioNet describes the sample as adults. The [original study, section 2](https://www.cinc.org/archives/2012/pdf/0245.pdf) reports a first ICU stay of at least 48 hours and age at least 16 at admission. Some recorded ages in A are below 18, including values below the stated inclusion threshold. Retain the published records for the main analysis and report a sensitivity on C restricted to recorded age at least 18. This check was added after reading the source paper, A and the feedback part of B. No new age filter enters training.

## 1. Levels

With the last reading the median signed error in B ranged from -32.75 to +80 mg/dL between the bottom and top glucose groups, using A deciles as the outer cuts. The corresponding potassium errors were -0.4 and +0.7 mEq/L. A single additive correction would move the groups in the same direction. Taking the first-day median for all tests gave a loss of 1.08548 against 0.98793 for the last reading.

[The NICE-SUGAR trial](https://pubmed.ncbi.nlm.nih.gov/19318384/) documents active glucose management under different ICU protocols. A last observation can be transient because of care or noisy sampling. The trial supplies no parameters here. Fit a separate piecewise linear map of last level to typical next-day measurement in A for glucose, electrolytes, bicarbonate, hematocrit and platelets. Use the medians of the input and target in each occupied twentieth of last values. Pool tied values and extend the two endpoints as constants. Renal markers are left for a separate assessment of change. The rule can flatten extremes and reflects the local case mix, testing and historical interventions.

Tests check interpolation, clipping at both ends, missing input, unchanged renal fields and the acceptance boundary.

Feedback loss 0.894816, kept. All six targeted assays improved. Glucose contributed the largest reduction.

## 2. Renal change

Among the repeated BUN measurements, a first-day fall of more than 2 mg/dL left a +2.0 mg/dL median error, a rise of more than 2 left -2.5. For low recorded urine output the mean creatinine error was -0.06 mg/dL, with a median near zero. This is weak evidence for an additional correction under absolute loss.

[Waikar and Bonventre](https://pubmed.ncbi.nlm.nih.gov/19244578/) describe how serum creatinine evolves over time. [KDIGO section 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC4089595/) discusses serum creatinine and urine output and the difficulty of interpreting low urine volume. The BUN extension is an empirical hypothesis based on the residuals. Use five bands of first-to-last change and a sixth group for a single test. Add the A median residual in each group, then the remaining median residual by coarse recorded output. Require at least twelve urine timestamps spanning at least eighteen hours and a last weight of 30 to 300 kg. Divide summed volume by 24 hours and this weight. Use splits at 0.5 and 1 mL/kg/h. This crude record summary does not measure sustained oliguria. Missing chart entries, mixed units or fluid treatment can confound it. For all grouped residual updates, omit cells with fewer than 50 eligible A measurements and shrink other updates by n / (n + 50).

Tests cover invalid weights, sparse and short urine coverage, bin boundaries, single observations and small cells.

Feedback loss 0.888683, kept. Scaled BUN and creatinine losses fell by 0.0357 and 0.0134.

## 3. Unit

After these edits the median platelet error was +15.26 cells/nL in the cardiac surgery recovery unit and -7.18 in the medical ICU. In cardiac recovery, the median errors for hematocrit, BUN, sodium and glucose were +0.62 percentage points, -2.05 mg/dL, +1 mEq/L and -3.03 mg/dL.

[An overview of postoperative platelet counts](https://pubmed.ncbi.nlm.nih.gov/41464670/) discusses early declines after cardiac surgery. [A fluid infusion review](https://pubmed.ncbi.nlm.nih.gov/36274172/) found changes in hemoglobin. That evidence motivates looking at blood concentrations. It does not estimate a change in hematocrit or define a treatment effect. The archive contains no complete description of fluids, operations or transfusions. Fit residual medians for these five assays by the four ICU types. Unit is a proxy for the patient mix and care practices and may transfer poorly. No correction is applied if the unit is missing.

A synthetic test checks separate corrections, missing unit and an unaffected field.

Feedback loss 0.877945, kept. Median platelet error in the cardiac surgery recovery unit moved from +15.26 to +2.43 cells/nL.

## 4. Movement between the two most recent tests

A rapid fall in creatinine with a large positive error suggests that the fall can continue. For glucose a rapid fall left a negative error. Use the same representation for each lab but estimate separate signed adjustments. In the lowest and highest standardized change groups the median errors were +0.11 and -0.21 mg/dL for creatinine, -5.78 and +8.47 mg/dL for glucose, and -3.73 and +14.21 cells/nL for platelets.

Use the last minus penultimate reading divided by the A scale for that endpoint. Add the shrunk A median residual for one of five groups split at -1.5, -0.5, 0.5 and 1.5. Keep a single reading unchanged. The creatinine kinetics paper and ICU glucose trial above support distinct hypotheses for change. They supply neither the signs nor the thresholds. Elapsed time varies between tests. A jump may be a timing or charting artifact.

Tests check scaling, direction and missing second tests.

Feedback loss 0.875384, kept. The observed gain of 0.00256 barely met the predeclared 0.0025 threshold. The next proposal is the last permitted one.

## 5. Time since testing

For a last glucose measurement more than 16 hours before the cutoff, the median error was +4.09 mg/dL, compared with -1.43 for measurements within three hours. Recent testing also left more negative platelet and hematocrit errors. [Che and colleagues](https://pubmed.ncbi.nlm.nih.gov/29666385/) show how missingness and time gaps can carry predictive information in ICU data. This motivates studying lag but does not determine a valid offset.

Estimate residual medians in A for each lab by time since its last reading, with splits at 3, 9 and 16 hours. Shrink as above. These timings reflect charting and the intensity of care, which could differ between hospitals. If the signal is weak this will add estimation noise. The test includes cutoff-adjacent and exact boundary times.

Feedback loss 0.875061, rejected. The gain of about 0.00032 did not meet 0.0025. The fourth edit is the final rule. All five edits will be scored in C. No decision is made on the basis of C.

## Summary on feedback only

| Forecast | Loss | Gain over parent | Kept |
| --- | ---: | ---: | --- |
| Last | 0.987928 | | Starting point |
| Levels | 0.894816 | 0.093112 | Yes |
| Renal change | 0.888683 | 0.006133 | Yes |
| ICU type | 0.877945 | 0.010738 | Yes |
| Previous test | 0.875384 | 0.002561 | Yes |
| Time since testing | 0.875061 | 0.000323 | No |

Differences here use displayed losses. The decisions in [rules.py](../rules.py) use unrounded values. The learner has access to first-day test times even though the explicit timing edit was rejected.
