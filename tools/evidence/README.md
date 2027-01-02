# Public-data checks for the studio

[IST hospital validation](EXPOSURE_COHORT_STROKE.md) · [Original design](EXPOSURE_COHORT_STROKE_PLAN.md) · [Prediction lock](EXPOSURE_COHORT_STROKE_LOCK.md) · [Aggregate results](cohort_stroke_score.json)

[Dapagliflozin plasma draft](../../docs/research/trial-plasma.html) · [Generate the five aggregate tables](cohort_plasma_tables.py) · [Numerical comparison](cohort_draws_verify.py) · [Predictive intervals](EXPOSURE_COHORT_ASSAY.md)

[Six early plasma profiles](EXPOSURE_COHORT_KINETIC.md) · [Methods fixed before retrieval](EXPOSURE_COHORT_KINETIC_PLAN.md) · [Forecasts at hour two](EXPOSURE_COHORT_KINETIC_LOCK.md) · [All 32 combinations](cohort_kinetic_cases.py) · [Measurement intervals](EXPOSURE_COHORT_ASSAY.md)

[Dapagliflozin plasma profiles and metabolites](EXPOSURE_COHORT_DISPOSITION.md) · [Fixed comparisons](EXPOSURE_COHORT_DISPOSITION_PLAN.md) · [Anchor predictions](cohort_disposition_lock.json) · [Score curves](cohort_disposition_score.py) · [Check peak and subgroup assumptions](cohort_disposition_cases.py)

[Chicago follow-up and linkage study](../../docs/research/trial-records.html) · [Generate three aggregate CSVs](cohort_records_tables.py) · [Check the numerical analysis](cohort_chicago_linkage_verify.py) · [Render the bilingual paper](cohort_records_paper.py)

[Does an interim lab help at month 24?](EXPOSURE_COHORT_CHICAGO.md) · [Scores by group](cohort_chicago_score.json) · [Check missingness](cohort_chicago_cases.py) · [Reproduce the HbA1c trial contrasts](cohort_chicago_replication.py)

[Chicago, predicting the second year after care switches](EXPOSURE_COHORT_CHICAGO_PLAN.md) · [Enrollment and design](cohort_chicago_plan.json) · [Prediction engine](../../src/human_worldmodel/trials/landmark.py) · [Person-level resampling](cohort_chicago_metrics.py)

[When extra patient data help or hurt](EXPOSURE_COHORT_ADDENDA.md) · [Locked external scores](cohort_addenda_score.json) · [Check the study table, feature contributions and pilot calibration](cohort_addenda_cases.py)

[Week-12 individual forecasts in ADDENDA-BHS2](EXPOSURE_COHORT_ADDENDA_PLAN.md) · [Oral dapagliflozin and HbA1c turnover](../../src/human_worldmodel/trials/dapagliflozin.py) · [Derivation on SAFE-PAK](cohort_addenda_fit.py) · [Aggregate forecast lock](cohort_addenda_lock.json)

[Daily plasma exposure and glucose targets](../../docs/research/trial-transfer.html) · [Generate the bilingual paper](cohort_transfer_paper.py) · [Export aggregate CSVs](cohort_transfer_tables.py)

Run `python -m tools.evidence.cohort_transfer_paper --check` and `python -m tools.evidence.cohort_transfer_tables` for the two score archives. Use `--csv targets` for 73 comparisons or `--csv samples` for 22 scheduled plasma means, forecasts and source credit. The converted profiles and waveform derivatives are CC BY-SA 4.0.

[Replay historical conditions](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/replay) with local, editable synthetic profiles. [Compare generated groups](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/population) · [Published endpoints](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/transfer) · [Two plasma peaks](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/peaks) · [Rebuild the aggregate snapshot](cohort_transfer_browser.py)

[One or two daily peaks](EXPOSURE_COHORT_SPLIT.md) compares [two plasma histories](../../src/human_worldmodel/trials/split.py) with an [empirical transfer](cohort_split.py). [Plan](EXPOSURE_COHORT_SPLIT_PLAN.md) · [Score all 22 samples](cohort_split_score.py)

[External results and failure analysis](EXPOSURE_COHORT_TRANSFER.md) · [Read the reports](cohort_transfer_outcomes.py) · [Score the forecasts](cohort_transfer_score.py) · [Reproduce the error analysis](cohort_transfer_cases.py)

[Transferring response spread to other populations](EXPOSURE_COHORT_TRANSFER_PLAN.md) compares five fixed forecasts for two target rates. [Baseline reconstruction](cohort_transfer_people.py) · [Predictions fixed before reading primary results](cohort_transfer_lock.json) · [Replay](cohort_transfer.py)

[Bilingual EFFISAEM research draft with two offline CSVs](../../docs/research/trial-contrast.html) · [Build the paper](cohort_effisaem_paper.py) · [Reproduce both downloads](cohort_effisaem_tables.py)

[Sex and age contrasts in EFFISAEM](EXPOSURE_COHORT_EFFISAEM.md) compares [locked forecasts](EXPOSURE_COHORT_EFFISAEM_PLAN.md) with 12-week changes in Bangladesh. [Scores](cohort_effisaem_score.py) · [Dispersion and selection checks](cohort_effisaem_cases.py) · [Limits of the turnover equations](cohort_effisaem_bounds.py) · [Compare sex](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/effisaem) · [Compare age](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/age-gap) · [Browser inputs](cohort_effisaem_browser.py)

[Learning forecast spread in SAFE-PAK](EXPOSURE_COHORT_NOISE.md) checks [held-out distributions](cohort_noise.py), [refits by sex and age](cohort_noise_refit.py) and [four target rates in PIONEER 2](cohort_noise_replay.py). This is a post hoc analysis.

[Bilingual PIONEER 2 research draft](../../docs/research/trial-pioneer.html) · [Generate from archived checks](cohort_pioneer_paper.py) · [Offline comparisons in the 3D demo](cohort_pioneer_browser.py)

[Transferring a SAFE-PAK correction to PIONEER 2](EXPOSURE_COHORT_PIONEER.md) compares a [locked 26-week forecast](EXPOSURE_COHORT_PIONEER_PLAN.md), four target rates and 18 subgroup summaries. The corrected arm mean moved closer. Target rate errors grew. [Reproduce the score](cohort_pioneer_score.py) · [Explain the difference](cohort_pioneer_diagnostics.py) · [Review all seven tables](cohort_pioneer_tables.py)

[Bilingual SAFE-PAK research draft](../../docs/research/trial-followup.html) · [Rebuild the article](cohort_followup_paper.py) · [Check seven aggregate tables or export errors](cohort_followup_tables.py) · [Trace target denominators](cohort_safepak_rates.py)

[One forecast per trial participant in SAFE-PAK](EXPOSURE_COHORT_SAFEPAK.md) compares [baseline forecasts fixed before scoring](EXPOSURE_COHORT_SAFEPAK_PLAN.md), week 12 measurements and internal ridge fits against recorded week 24 HbA1c. A post hoc audit checks repeated laboratory panels.

[Generating synthetic adults and comparing trial means](EXPOSURE_COHORT.md) covers ten historical fixed-dose studies and one separate stepped study. [Study plan](EXPOSURE_COHORT_PLAN.md) · [Survey fit](EXPOSURE_COHORT_FIT.md) · [Locked predictions and later survey](EXPOSURE_COHORT_LOCK.md)

[How much can a second assay narrow kidney scenarios?](EXPOSURE_COHORT_RENAL.md) A [locked](EXPOSURE_COHORT_RENAL_PLAN.md) quantile model tested in 392 later and 619 earlier US survey participants. [Explore missing eGFR](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/renal) and inspect how errors propagate through the synthetic plasma and response calculations.

[Why can a group contrast reverse?](EXPOSURE_COHORT_MATCHING.md) Set age, recorded sex and survey stratum separately. Compare 1,024 pairs with shared random effects and fix any subset of six measurements in the [interactive comparison](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/matched).

[Bilingual manuscript on response rates](../../docs/research/trial-response.html) · [Rebuild from locked summaries](cohort_rates_paper.py) · [Check 13 numeric tables](cohort_rates_tables.py)

Run `python -m tools.evidence.cohort_rates_paper --check` and `python -m tools.evidence.cohort_rates_tables` offline from the repository root. Use `--write` with each module after reviewing the results. This keeps the manuscript, dashboard and numeric tables on the same precision without rounding intermediate values.

[Responder rates in four historical trial registers](EXPOSURE_COHORT_THRESHOLD.md) and [two Korean trials](EXPOSURE_COHORT_KOREA.md) compare absolute rates and differences from control. [Exploratory error analysis](EXPOSURE_COHORT_KOREA_DIAGNOSTICS.md) examines paired cutoffs and subgroup contrasts. The [offline viewer](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/korea) reads the locked predictions separately from synthetic profile edits.

[Repeating a urinary recovery measurement](EXPOSURE_INTERVAL.md) tests five additional groups and an earlier collection window. The gain depends on a high-amount study group.

[Updating the glucose curve with one draw](LOAD_UPDATE.md) compares eight observation sets across studies. A simple average is hard to beat at one hour. Earlier draws matter for the modeled two-hour urine collection even when the final blood forecast changes little.

[Forecasting a second glucose draw](LOAD_FORECAST.md) uses 4,262 people for training, 1,767 for interval calibration and 1,585 in a later survey cycle. Two more studies reveal substantial underprediction. [Analysis plan](LOAD_FORECAST_PLAN.md) · [Independent replay and retraining](load_forecast_verify.py)

[Bilingual draft 48](../../docs/research/visits.html) · [Can two tracer visits reconstruct a third?](ORAL_HISTORY.md) We held out each of 12 men in turn. His other two visits helped recover the observed level. Their raw average beat the fitted model. Predicting the difference between exercise or breakfast conditions from a third visit proved harder. [Plan saved before scoring](ORAL_HISTORY_PLAN.md) · [Recalculate the scores independently](oral_history_audit.py)

[Bilingual draft 47](../../docs/research/residence.html) brings together six calculations for a single specimen. [Time in circulation](MEAL_DWELL.md) compares two synthetic event histograms with their missing joint distribution. [Reconstruction](MEAL_RECONSTRUCTION.md) and [a mixing sensitivity bound](MEAL_MIXING.md) explain which assumptions drive the answer. [Sharp limits at one threshold](MEAL_WINDOWS.md) separate proportional loss from restrictions on newly arrived mass. [Elapsed times](MEAL_ELAPSED.md) show how much precision is lost within a minute. [Continuous integration](MEAL_CONTINUOUS.md) resolves the six ambiguous settings using the simulated flows. See [the oral tracer comparison](ORAL_LABEL.md) for an independent check against human observations.

[Can two slopes predict a 5° stride?](INCLINE.md) withholds both the middle inclination and one participant at a time across 4,291 gait cycles.

[How long should a model remember one gas measurement?](ANCHOR_GAS.md) compares 2,308 later minutes in three releases. With current oxygen uptake given, the fitted discount reduced error against a single fixed training ratio. It was less reliable against retaining the observed starting ratio. [The earlier analysis](GAS_EXCHANGE.md) separately tested oxygen history and forecasts.

[Do 30 min changes predict the departure from an average blood response?](BLOOD_RESPONSE.md) compares four circulating markers in 93 held-out-person forecasts after 75 g glucose. A reduced fit transfers to 57 people in a second cohort, where carrying forward the last measurement gives lower average error.

[What does a bathroom moisture spike tell us about the living room?](ROOM_MOISTURE.md) compares four forecasts after 1,596 events in seven homes. Holding the current vapour pressure had the lowest mean absolute error.

[Can a bedroom sensor help in a different home?](ROOM_TRANSFER.md) tests 84,795 half-hour forecasts across seven occupied homes. The added channel reduced RMSE slightly and increased mean absolute error.

[Train and test on two real cohorts](DYNAMICS_TRAINING.md) · [Does activity timing matter for pulse?](MOTION_ORDER.md) · [Repeat contrasts in Hall and CGMacros](REPEAT_CHANGE.md) · [Same person, another day](PASSAGE_DEVICES.md) · [Illustrated draft on sensors and repeat visits](https://yj-yu.github.io/human-worldmodel/research/passage.html) · [First visits on learned CGM paths](PASSAGE.md) · [Which early readings matter?](PASSAGE_PREFIX.md) · [Interrupting a timed meal](PORTION.md) · [Walking cues, breath volume and ventilation](RHYTHM.md) · [Earlier IV response and later oral glucose](PRIOR.md) · [Two-hour glucose from a 75 g challenge](CHALLENGE.md) · [Late food reports and sensor state](ARRIVAL.md) · [Calibration and timing](ARRIVAL_SHIFT.md) · [Dose information and personal response](ARRIVAL_PAIR.md) · [Learning from a person’s earlier errors with the diary](LOCAL.md) · [Insulin dependence and refitting](CHALLENGE_INSULIN.md) · [Does matching a person matter?](HUMET_ASSIGNMENT.md) · [Learning from a second blood draw](HUMET_OBSERVER.md) · [Direct updates across laboratories](HUMET_TRANSFER.md) · [New sensor readings after a meal](DOSE.md) · [Water prescriptions and next-day glucose](OVERNIGHT.md) · [Walking speed and measured leg temperature](BREAKS.md) · [Explore two schedules](../../docs/40-walking-response.md) · [Find a source](../../docs/15-source-index.md) or check the [bibliography audit](SOURCES.md) for record coverage and correction notices.

[Do sleep stages forecast pulse?](NIGHT_PULSE.md) compares wrist measurements and an external ECG cohort. [Timing a turn onto the bed](BED_RENDER.md) traces the displayed trunk against held-out waist sensor data.

[Trunk rotation in bed](../../docs/research/turn.html) and [Sleeping pulse](../../docs/research/nocturnal.html) link the bedroom to [timing checks](BED_ALIGNMENT.md) and [two pulse cohorts](NIGHT_PULSE.md). Run `python tools/evidence/bed_render_paper.py --check` and `python tools/evidence/night_pulse_paper.py --check` to compare the bilingual editions with the pinned aggregate results.

[Six hours from lights out](NIGHT.md) compares next-step forecasts with autonomous sleep stages. [Reassignment](NIGHT_AGE.md), [anonymous mixtures](NIGHT_MIX.md) and [missing labels](NIGHT_GAPS.md) check the choice of comparator and scoring grid. [Read the draft](../../docs/research/night.html) in English or Korean.

[How wide should the next hour’s PM₂.₅ range be?](OUTDOOR_INTERVAL.md) checks outdoor forecasts in Seoul and Beijing. Intervals targeting 80% coverage contained 79.3% of Seoul test values and 45.9% of Beijing values.

[Does a longer previous activity predict a return?](PRIOR_DURATION.md) uses two additional US survey years held out until fitting was complete. Duration adds a small signal over an equally calibrated baseline. Forecasts deteriorate in the shortest group.

[Choosing what to do in the apartment](HOME_FORECAST.md) tests a small model trained entirely on simulated alternatives. The app can compare all actions or use a short list with full checks before acting. No player records enter the fit.

These optional research checks use public source archives outside the checkout. They produce aggregate statistics. No row-level records, identifiers, raw participant images, biosignals or genotype data are distributed with these checks. The studies below document the fitted coefficients and aggregate profiles used in the studio. Neither the release nor CI needs access to the studies.

The study comparisons are **descriptive engineering checks**. There was no registered protocol, external clinical validation, individual parameter recovery or measured diagnostic performance. Do not interpret these errors as prediction intervals. Measured profiles, study populations and modeled states are different things.

[Two-hour pulse and glucose forecasts](ROLLOUT.md) cover participant-grouped training, the fixed-weight meal transfer, activity-dependent interval coverage and an independent high-step check. [The offline forecast](../../docs/22-sensor-rollout.md) shares one observed history between two plans. Rebuild its weights and tables with `python tools/evidence/rollout_assets.py`.

[Learning delayed meal features](DELAY.md) combines sensor history with unfinished meals, tests against the original and a matched-size control, then exchanges the future meals of two histories. The 422 Duke meal windows showed no clear gain over the original forecast.

[Does the earlier trajectory help?](HISTORY.md) refits the predictor for different lengths of history and replaces earlier glucose paths with other paths reaching the same current reading. The 60-minute Duke error gap was 2.53 mg/dL after masking only at evaluation and 0.25 with retraining.

[Same forecasts, different devices](HISTORY_SENSOR.md) compares eight glucose readings at two spacings and switches outcome devices on simultaneous recordings. The sensors in the retrospective audit were interpolated. Holding the last reading beat both GRUs for the 60-minute change.

[Chronological sensor learning](REPLAY.md) updates personal errors on arrival. [Testing proposed schedules](PROPOSALS.md) compares history with a repeated day and a learned weight. Automatic repetition raised mean error in both sources.

[Level walking](WALKING.md) covers observed cadence, indirect calorimetry, age transfer, independent force plate timings and data access.

[Within-stride walking](GAIT.md) covers contact timing, joint angles, surface EMG, force and the reference anatomy. [Overground walking](OVERGROUND.md) tests the same cadence and contact corrections on a separate level walkway and derives two measured pace profiles with right-sided EMG and three-axis ground reaction forces.

[Chair transfers](CHAIR.md) compares a rise with a reversed descent, then predicts the change in hip height 250 ms ahead using the last 200 ms of posture. A second lab tests the fixed models.

[Sitting and lying down](BED.md) compares waist rotation timing in both directions against pooled timing and reverse playback on unseen participants.

[Indoor cycling](PEDAL.md) evaluates the prediction of a knee moment waveform for a rider and setting both omitted from the fit. A separate cohort supplies left leg motion for a constrained 170 mm crank. The [transfer study](PEDAL_TRANSFER.md) asks how much a completed measurement from the same rider helps at a different power and cadence. The [apartment comparison](HOME_PEDAL.md) refits the shoe motion on the 166 mm crank and the avatar's walking legs, then scores the displayed knee angles against the second cohort.

[Running biomechanics](RUNNING.md) evaluates a speed-conditioned model at withheld speeds and compares partial-cycle reconstruction against simpler corrections. It includes an audit of repeated force exports in the extension.

[Wind tunnel transfer](WIND.md) compares signed workload effects from Milan with headwind and tailwind oxygen uptake in Loughborough. The [environment controls](../../docs/20-wind.md) preserve the person and the previous history.

[Sleep studies](SLEEP.md) covers Sleep Cassette EEG analysis, the frozen split, stage summaries, oral glucose tolerance trials after restricted sleep and separate reproduction steps.

## Reproduce in a temporary workspace

Use Python 3.11+, Node 20+ and an isolated environment with pandas and NumPy. The reported run used pandas 3.1.2 and NumPy 2.5.5. Review each study's use conditions first. The scripts check fixed SHA-256 digests and stop on changed inputs.

```sh
work=$(mktemp -d)
python -m venv "$work/env"
"$work/env/bin/python" -m pip install 'pandas>=2.2,<4' 'numpy>=1.26,<3'
for name in DEMO_L BPXO_L BMX_L GLU_L
do
    curl --fail --location --output "$work/$name.xpt" "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/$name.xpt"
done
"$work/env/bin/python" tools/evidence/population.py "$work" --check
```

To reproduce the research comparisons, obtain the original PAMAP2 ZIP (the outer UCI archive) and the CGMacros 1.0.0 archive using the links below and keep them outside the repository.

```sh
"$work/env/bin/python" tools/evidence/benchmark.py --pamap "$work/pamap.zip" --cgmacros "$work/CGMacros_dateshifted365.zip"
```

## Population reference

US CDC/NCHS, NHANES August 2021–August 2023 public-use files. [Demographics](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/DEMO_L.htm), [oscillometric blood pressure and pulse](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/BPXO_L.htm), [body measures](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/BMX_L.htm), [fasting plasma glucose](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/GLU_L.htm).

Adults aged 18–29, 30–39, 40–49, 50–59, 60–69 and ≥70 are grouped without selecting for health status. For each measure the reported sample size counts nonmissing observations with a positive analysis weight. Seated pulse and systolic pressure each use the mean of at least two available oscillometric readings out of three (BPXOPLS1–3 and BPXOSY1–3, respectively). Pulse, systolic pressure and mass use the MEC exam weight WTMEC2YR. Fasting plasma glucose uses WTSAF2YR, excluding zero weights including ineligible fasting durations. Quartiles are the inverse weighted empirical CDF, rounded to one decimal. No missing-value imputation, complex-survey confidence intervals or group significance tests. Nonresponse, instrument context and sample design limit generalizability. These summaries describe US adults and do not establish thresholds for another population. Do not compare a post-exercise or post-meal value directly with these resting or fasting distributions.

For Korean population context, Park et al., [Diabetes Fact Sheets in Korea 2024](https://doi.org/10.4093/dmj.2024.0818) and [corrected Table 1](https://doi.org/10.4093/dmj.2024.0818.c1) estimate 15.5% diabetes prevalence for adults ≥30 in KNHANES 2021–2022. This prevalence combines disease history and laboratory criteria. It is not used as any individual's risk or as a fasting glucose distribution.

### Examination markers

[Clinical Phenotypic Age](PHENOAGE.md) checks units, published corrections,
assay changes and linked 10-year outcomes. It is separate from the mock
scenarios and the minute-by-minute physiology.

### Plain-water response

[Water after a drink](WATER.md) describes the 2017–March 2020 spot collections, tracer time scale and a single-parameter test of extra urine production at rest.

## Post-meal glucose

[Does a walking break predict a personal change in insulin area?](MEAL_BREAKS.md) compares 18 randomized crossover pairs with a six-hour simulation and leave-one-participant-out baselines.

[Daytime meal audit](DAYTIME.md) compares glucose and insulin contrasts after the same meal at different times. It also follows the changes in an out-of-range simulation through to a urine sample. The [response shape check](DAYTIME_SHAPE.md) derives a bound for the continuous equations and another for the discrete browser solver.

[Learning and transfer](MEAL_LEARNING.md) compares fixed equations, ridge residuals and two fitted coefficients, with separate results for a later sensor update. It uses a four-horizon protocol and a held-out external study.

Gutierrez-Osuna R, Kerr D, Mortazavi B, Das A. [CGMacros 1.0.0](https://doi.org/10.13026/3z8q-x658), PhysioNet, 2025. [Files, references and CC BY-NC-SA 4.0 terms](https://physionet.org/content/cgmacros/1.0.0/). See also Das et al., [Scientific Data 2025](https://doi.org/10.1038/s41597-025-05851-7) and Goldberger et al., [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). The source data remain subject to their original licenses. Use this comparison for noncommercial research. No source data are bundled here.

Selection and calculation

- From the 45 participants, use the recorded A1c number below 5.7 according to the article's percentage convention, fasting lab glucose 70–99 mg/dL and mass within the model's 40–160 kg range. The data dictionary's A1c unit label conflicts with the article and scale of the numeric column. No diagnoses are assigned.
- Require an explicitly recorded 100% consumed meal with 1–160 g carbohydrate. Omit missing values and entries marked 1, which could reflect either proportions or percentages. Require at least three hours since the recording began and no other meal or snack annotation in [−180,+120] minutes. Require unique, complete one-minute Dexcom values from −15 through +120. The released data already use interpolation. Different minutes are not independent sensor samples.
- Use recorded mass, laboratory fasting glucose, meal time of day and carbohydrate grams. Assume GI 0.65 and no other events. Compare changes from model minute zero with changes from the median of the pre-meal −15 through −5 minute sensor observations. No future sensor samples are used for initial conditions. Compute errors every 15 minutes from +15 to +120. Within each participant average over times and meals, then weight participants equally. The flat comparator assumes no change. Signed bias is model minus observed change.
- Breakfast shakes informed the two-path absorption approximation. Restaurant lunches were examined only after choosing those parameters. The lunch comparison reuses participants, and therefore does not establish transfer to new individuals. Continuous interstitial glucose has sensor lag, processing and noise. The model represents plasma glucose. Meal fat, protein, fiber, prior food, exercise, baseline drift and sensor lag are potential sources of systematic error.

| Comparison | Participants | Meals | MAE, mg/dL | Flat MAE | Signed bias |
|---|---:|---:|---:|---:|---:|
| Early model, breakfast | 8 | 72 | 28.60 | 21.15 | +16.06 |
| Revised model, breakfast | 8 | 72 | 16.77 | 21.15 | +2.58 |
| Revised model, lunch | 8 | 58 | 22.26 | 23.62 | +3.79 |

At +45 min after lunch the model estimated a mean rise of 40.42 mg/dL compared with 21.79 observed. At +120 min it estimated 12.84 versus 19.00. These results show limited predictive value for mixed meals. The initial model is archived at commit `585e002`.

## Meal composition and transfer

The optional timing modifier in [the equations](../../docs/14-world-state.md) was selected after examining **both** CGMacros subsets above. Retain the original no-composition model as the comparator. Test the same inclusion criteria with reported grams of protein, fat and fiber, interpreting the latter as part of total carbohydrate. One unavailable fiber entry contributes zero. We considered available carbohydrate alone, a delay based on energy from fat and protein, changes in the rapid fraction, and bounded combined modifiers. We chose the single emptying-rate modifier at 600 kcal and 12 g for its simplicity, lower early bias and similar development errors to alternatives. This is empirical model development. We left sensor time stamps unchanged. A five-minute low-pass filter helped some lunch errors and worsened breakfast errors.

### Separate meal comparison protocol

We fixed this protocol and solver before scoring the separate meal responses. Design, published conclusions, file structure, meal composition and timestamp completeness were known. This is an exploratory comparison on another study, without prospective clinical validation.

- Use [Hall et al., PLOS Biology (2018)](https://doi.org/10.1371/journal.pbio.2005143), [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009) and [S6 Data](https://doi.org/10.1371/journal.pbio.2005143.s015), CC BY 4.0. Use all available standard breakfasts with a full 180-minute time span. Group by participant and meal label including repeat number. Infer minute zero as 30 minutes after the first timestamp, based on the published window. Take the median across repeated values at a timestamp. Require finite numerical CGM at −15, −10, −5 and every 15 minutes from +15 to +120. Do not interpolate. Subtract the pre-meal median.
- Simulate three study meals at 08:00 using the same assumed fasting glucose 90 mg/dL, mass 72 kg and GI 65. No participant features, sensor values or time shifts enter the solver. Compare carbohydrate alone with the fixed optional composition equation. Grams of (total carbohydrate, fat, protein, fiber) are (54, 2.5, 11, 3.3) for cereal with milk and raisins, (51, 20, 18, 12) for bread and peanut butter and (48, 18, 9, 6) for an energy bar.
- Primary comparison is the difference in mean absolute error between the two methods over all eligible meals. Average equally over time, then meals per participant, then participants. A negative difference favors the optional modifier. Describe sampling variability by resampling participants with paired errors 10,000 times using NumPy's default generator and seed 5143, then take the 2.5th and 97.5th percentiles. Also report signed mean error, absolute error by meal type and the zero-change baseline. No filtering by post-meal response, risk category or participant attributes.

### Observed results

On the same CGMacros breakfast and lunch records, entering composition gave MAE 16.50 and 19.99 mg/dL and bias +1.15 and −0.35 mg/dL. At +45 minutes after lunch the mean simulated change went from +40.42 to +25.77 versus +21.79 observed. The modifier was selected on these data.

We then applied the locked protocol in commit `e1b0698` to the independent study. These are paired, participant-weighted results in mg/dL. The last column is the empirical bootstrap interval for the difference in absolute errors. Differences are computed before rounding.

| Standard meal | People | Meals | Flat MAE | Carbs only MAE | Composition MAE | Carbs only bias | Composition bias | MAE change (95% interval) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| All | 29 | 120 | 23.42 | 18.97 | 18.71 | −2.08 | −4.78 | −0.26 (−0.86 to +0.35) |
| Cereal, milk and raisins | 27 | 42 | 31.16 | 23.35 | 23.45 | −8.83 | −10.20 | +0.11 (−0.29 to +0.50) |
| Bread and peanut butter | 26 | 41 | 18.28 | 15.62 | 14.65 | +1.67 | −2.70 | −0.97 (−2.18 to +0.32) |
| Energy bar | 25 | 37 | 19.61 | 15.69 | 16.05 | +2.21 | −0.16 | +0.36 (−0.29 to +1.01) |

The interval includes zero. The optional modifier increased overall underestimation. At +45 minutes the observed mean rise for cereal was 42.61 mg/dL, versus 33.51 with carbohydrate alone and 28.38 with composition. A different GI, sensor timing, nutrient matrix, actual body mass and baseline metabolic status can all affect agreement. These comparisons cannot identify a preferred personal model. No external participants informed subsequent refitting.

```sh
curl --fail --location --output "$work/hall-s6.tsv" https://ndownloader.figshare.com/files/12486680
"$work/env/bin/python" tools/evidence/transfer.py "$work/hall-s6.tsv"
```

The [author table](https://ndownloader.figshare.com/files/12486662) was checked directly. Only meal composition and resulting group aggregates are included. Credit to Hall H et al., *Glucotypes reveal new patterns of glucose dysregulation*, PLOS Biology, 2018, DOI 10.1371/journal.pbio.2005143. Computed summaries and diagrams are adaptations of S5 Table and S6 Data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The original authors have not reviewed the model.

## Exercise pulse

Reiss A, Stricker D. [PAMAP2 Physical Activity Monitoring](https://doi.org/10.24432/C5NW2H), UCI Machine Learning Repository. [Archive](https://archive.ics.uci.edu/static/public/231/pamap2+physical+activity+monitoring.zip). See [Introducing a New Benchmarked Dataset for Activity Monitoring](https://doi.org/10.1109/ISWC.2012.13) and *Creating and Benchmarking a New Dataset for Physical Activity Monitoring*, 5th Workshop on Affect and Behaviour Related Assistance (ABRA), 2012. Use the study's scientific-use and attribution terms.

The source cohort had nine participants, eight male and one female, mean age 27.22 years. For each protocol activity lasting at least 90 s, average the last 60 seconds of heart rate with equal weight per observed second and require ≥45 seconds. Use the same participant's seated activity as resting anchor if within the simulator range. Simulate each activity separately from that resting state at the cohort mean age, with default fitness 44 mL/kg/min. Compare change from seated baseline with the average of minutes two and three. Each eligible participant receives equal weight. The flat comparator predicts zero change. Walking 5 km/h, running 8 km/h and cycling 15 km/h approximate the protocol descriptions. Actual speeds, individual aerobic fitness and carry-over between tasks are unknown.

| Activity | Participants | Observed Δ, bpm | Model Δ, bpm | MAE, bpm | Flat MAE | Bias |
|---|---:|---:|---:|---:|---:|---:|
| Walk | 8 | 33.90 | 28.84 | 9.04 | 33.90 | −5.05 |
| Run | 5 | 88.81 | 72.61 | 18.93 | 88.81 | −16.20 |
| Cycle | 7 | 48.23 | 31.84 | 16.39 | 48.23 | −16.39 |

The treadmill adjustment below worsened this small walking comparison, from MAE 7.91 to 9.04 bpm. Running and cycling are unchanged. These observations informed the exercise onset and posture terms. This is an in-sample check with residual underestimation, especially for running and cycling. In the earlier model the corresponding MAEs were 14.65, 25.50 and 22.84 bpm. This dataset did not assess the simulated glucose, breathing, flow, energy or sweat.


## Treadmill pulse

The [frozen residual-learning protocol and results](../../docs/16-learning-roadmap.md#첫-공개-데이터-실험) reuse these nine files. Run `python tools/evidence/walk_learning.py "$work" --check` after the download below to reproduce the two stage-specific regressions, paired errors and simultaneous prediction band. These research coefficients do not modify the scenario equations.

Use CDC/NCHS NHANES public-use cardiovascular fitness, blood pressure and demographics records for [1999–2000](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/1999/DataFiles/CVX.htm), [2001–02](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2001/DataFiles/CVX_B.htm) and [2003–04](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2003/DataFiles/CVX_C.htm). See also the [BPX pulse codebook](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2003/DataFiles/BPX_C.htm), [age codebook](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2003/DataFiles/DEMO_C.htm) and [nonexercise fitness prediction](https://doi.org/10.1249/00005768-199012000-00021).

```sh
for year in 1999 2001 2003
do
    case "$year" in
        1999) suffix='' ;;
        2001) suffix='_B' ;;
        2003) suffix='_C' ;;
    esac
    for kind in CVX BPX DEMO
    do
        file="$kind$suffix.xpt"
        curl --fail --location --output "$work/$file" "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/$year/DataFiles/$file"
    done
done
"$work/env/bin/python" tools/evidence/treadmill.py "$work" --evaluate
```

1. Restrict to ages 18–49, seated examination pulse BPXPLS 40–105 bpm and CVDVOMAX 18–85 mL/kg/min. Require complete data for all assigned speeds, grades and three end-of-stage heart rates. Keep full-duration tests (2 min warm-up, two 3 min stages). No restriction based on the post-exercise VO₂max estimate. No imputing or removing outliers after selection.
2. Use exact protocol speeds converted from mph to km/h, percent grades, age, pulse, and the **pretest** prediction CVDVOMAX. This non-exercise fitness proxy uses age, activity, BMI and sex. It is not directly measured capacity. Never use CVDESVO2 or the fitness label derived from exercise heart rates. Stage assignment can depend on the warm-up response. These are retrospective checks conditional on the recorded workload, not forecasts before testing.
3. Develop using 1999–2002 only (2,423 complete adults). On this sample, introducing grade alone into the previous heart rate equations gave MAE 13.78 bpm. We explored different levels of shrinkage toward a reference fitness and motion offsets. The selected walking parameters give MAE 9.81 bpm. The 70% adjustment uses a rounded common slope informed by regression of the two later residuals on the warm-up residual. Capping its magnitude at 20 bpm is a design choice. There was no preregistration.
4. Hold 2003–04 out of model tuning. The primary measure is mean absolute error of the heart rate in bpm, weighting each complete participant and each included time equally. Compare the unadjusted trajectory with a fixed fitness of 44, ignoring all slopes, the examined pulse held constant and the development medians (105, 119, 142 bpm). For the optional adjustment use the recorded two-minute heart rate only. Compare **minute 5 and minute 8 only** with the corresponding unadjusted predictions and a simple reference adding the development median increases (+14 and +38 bpm) to each participant's warm-up pulse. Report the 90th percentile of absolute error to give a sense of larger misses.
5. This sample is selected for exercise eligibility and test completion. Errors are unweighted within these records, not US survey estimates. Numerical performance for older adults, independent walks, other protocols or clinical populations is unknown. Reusing the same test's warm-up may give a more favorable result than using a previous day's record.

The first evaluation used the solver locked at `933b86e`. There were 1,266 complete records in 2003–04. The mean observed pulse at 2, 5 and 8 minutes was 105.98, 121.65 and 146.38 bpm, respectively. The 90th percentile pools absolute errors across the included observations. All table values are in bpm.

| Minutes scored | Input or comparator | MAE | 90th percentile |
|---|---|---:|---:|
| 2, 5, 8 | Seated pulse held constant | 52.74 | 85.00 |
| 2, 5, 8 | Protocol simulated flat | 21.95 | 40.39 |
| 2, 5, 8 | Development stage medians | 11.18 | 24.00 |
| 2, 5, 8 | Grade with default fitness | 10.73 | 22.66 |
| 2, 5, 8 | Grade with pretest fitness proxy | 9.75 | 20.06 |
| 5, 8 | Warm-up pulse plus development median changes | 10.66 | 23.00 |
| 5, 8 | Grade with default fitness | 11.38 | 24.35 |
| 5, 8 | Grade with pretest fitness proxy | 10.14 | 20.92 |
| 5, 8 | Warm-up adjustment with default fitness | 8.65 | 19.37 |
| 5, 8 | Warm-up adjustment with pretest fitness proxy | 8.03 | 17.44 |

The adjusted model's MAE at minute 5 fell from 9.28 to 6.09 bpm and at minute 8 from 10.99 to 9.96 bpm. The respective biases shifted from +2.56 and −2.40 bpm to −0.01 and −4.98 bpm. In particular, the mean underestimation in the last stage **increased**. Using the first two minutes of the same test has no demonstrated advantage for another day.

### Active recovery

The [CDC/NCHS Cardiovascular Fitness Procedures Manual](https://wwwn.cdc.gov/nchs/data/nhanes/public/2003/manuals/cv_99-04.pdf), Appendix J, assigns **2.0 mph on the level** after the normal second stage. Section 3.9.10 schedules heart rate capture at 50 seconds in recovery minutes one and two. The exercise-stage captures precede the nominal endpoints by several seconds. The plotted last exercise reading uses the nominal endpoint. We do not analyze a third minute, which was conditional on the preceding pulse.

Require two full recovery minutes and recorded heart rates for both, in addition to all preceding criteria. Use 3.218688 km/h at zero grade for two minutes after the three walking stages. Interpolate modeled heart rates at +50 and +110 seconds between adjacent whole minutes. The stop comparison omits the fourth walk but is scored against these **same active recovery** measurements. It cannot determine accuracy for people who stopped, or any clinical benefit of a cooldown. Previous recovery kinetics are unchanged. This source does not establish a personalized recovery time or a diagnostic threshold.

| Cohort | n | No change from final recorded exercise pulse | Assume stop | Walk | Walk with warm-up pulse |
|---|---:|---:|---:|---:|---:|
| 1999–02 | 2,224 | 20.55 | 14.99 | 11.68 | 10.64 |
| 2003–04 | 1,177 | 21.17 | 15.82 | 11.89 | 11.17 |

All entries after n are pooled MAE in bpm. For 2003–04, the observed drops from the final stage averaged 11.62 and 30.27 bpm. Corresponding simulated declines were 14.72 and 26.81 bpm. With the walking schedule, absolute pulse MAE was 12.54 and 11.24 bpm respectively, with signed errors −5.52 and +1.05. Supplying the two-minute warm-up reading changed the MAEs to 12.58 and 9.76. As a timing sensitivity check, scoring unadjusted active predictions at +60 and +120 s against the same measurements gave pooled MAE 12.37 bpm. These are comparisons of completed tests, without survey weights. The pulse calibration and evaluation cycles were already used for exercise-stage analysis.

In the interactive view the age, aerobic fitness and resting pulse inputs come from the common workload group's full sample. The observed recovery panel uses that group's subset with complete recovery measurements. The group curves and their optional warm-up on/off switch do not change the all-group errors. Replay rounds the fourth walking speed to 3.22 km/h and uses the viewer's profile. Both trajectories continue through simulated minute 18.

## Walking gas exchange and breathing frequency

Ludwin Molina Arias, Patryk Ciężarek, Magdalena Smoleń, Anna Broniec-Wójcik and Joanna Zyznawska (2026). [Treadmill walking at prescribed strides per breath, kinematics, respiration, and gas exchange](https://doi.org/10.58032/AGH/D5WLM0), AGH University of Krakow, RODBUK v1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We derived the following aggregate change and error summaries. We checked the data description and the measurements. The data release itself does not establish peer review of an associated study.

Obtain the original `participants.csv` and the 28 `S??_resting_spirometry.csv` and `S??_free_breathing_spirometry.csv` files. Keep them together in a separate directory without changing line endings. The gas-exchange script needs only Python and Node.

```sh
python tools/evidence/gas_exchange.py "$work/agh"
```

- Select rest and unpaced walking by file protocol for 14 adults. Exclude all six guided breathing protocols. Integrate the final 120 seconds of each breath-by-breath MetaSoft record by trapezoids on the recorded time axis. Interpolate only the left edge of the window. Skip intervals with missing endpoints or gaps over 20 seconds. Require at least 90 seconds covered per signal in **both** files. Score the change from measured rest with equal weight for each valid pair.
- Use body mass and the listed preferred walking speed (2.8–4.4 km/h). Assume this was the trial speed, assume a level treadmill, age 35 years and fitness 44 mL/kg/min. The protocol metadata do not establish all these inputs. Use measured resting pulse within the software range for pulse, with no walking adjustment. Missing pulse is excluded independently. It does not affect modeled oxygen uptake or respiratory rate. Integrate model minutes 4–6 and subtract the modeled resting value. There is no fitted breathing or oxygen baseline.
- The first pass at `264fcf9` showed low respiratory estimates. We reviewed three additional papers with relevant aggregate data. The revisions below followed that review. This is a **development comparison**, not an unseen test. Changes in group means cannot establish individual agreement.

| Signal | n | Observed mean Δ | Simulated mean Δ | MAE | Flat MAE | Bias |
|---|---:|---:|---:|---:|---:|---:|
| Oxygen uptake (mL/kg/min) | 14 | 7.53 | 6.37 | 1.18 | 7.53 | −1.16 |
| Breaths/min, initial | 14 | 6.65 | 3.00 | 4.15 | 6.70 | −3.65 |
| Breaths/min, revised | 14 | 6.65 | 6.78 | 3.44 | 6.70 | +0.13 |
| Pulse (bpm) | 13 | 22.75 | 25.04 | 4.72 | 22.75 | +2.29 |

### Additional checks against published aggregate results

- [Philip et al. 2021, Table 2](https://doi.org/10.1136/bmjresp-2021-000959). In eight adults the median respiratory rate was 15 at the first rest and 23, 23 and 24 during 2, 4 and 6 km/h walks. These are differences of medians within a sequence that included singing. They are not medians of individual changes.
- [Chiba et al. 2025, Table 2](https://doi.org/10.7759/cureus.93367). For ten healthy young men in the neutral condition, standing and walking at 4 km/h gave means of 15.6 and 25.7 breaths/min. Each constant-speed stage lasted two minutes. The estimate for the last minute of an isolated two-minute level walk at 4 km/h is an increase of 6.27 breaths/min with default fitness.
- [Engeroff et al. 2024, Tables 2–3](https://doi.org/10.1186/s12995-024-00428-3). In 16 adults the no-mask means rose from 16 at rest to 29 breaths/min during a 612 m, six-minute hallway walk. The model's last-minute increase at 6.12 km/h on level ground is 9.10. Laboratory protocols, participant selection and averaging windows differ.

These studies suggest a larger early walking response than the oxygen-reserve term alone. The additional four breaths/min at 4 km/h is a conservative empirical choice, not a fitted pooled estimate. Underestimation remains plausible, particularly at higher walking speeds. No recalibration of running or cycling respiration was inferred from these data.

## Cycle ergometry

### Comparison plan for the Knoxville data

Freeze the power model at `8bc69c5`. The code implements equations 1 and 4 in [Formenti et al.](https://doi.org/10.14814/phy2.12500). The following plan precedes calculation of errors on the Knoxville workbook. It is an engineering check using a published study. The article and workbook structure were inspected during selection.

- Use [Crouter, LaMunion, Hibbing, Kaplan & Bassett 2019, Accuracy of the Cosmed K5 portable calorimeter](https://doi.org/10.1371/journal.pone.0226290), supporting workbook S1, CC BY 4.0. The study enrolled 15 trained cyclists in Knoxville, TN, 14 of them male. Each participant has a single resting row with age and mass. Join by participant within the file. Never expose the rows or identifiers in the app.
- Include all available stages at 50, 100, 150 and 200 W. Expect 14, 14, 13 and 13 stages respectively. Exclude 250 W because it exceeds the control range. These are repeated observations from the same participants. No cadence is available. Use the power-only model with measured body mass. Do not infer cadence from gas readings.
- The primary comparison is between uncapped steady demand from the production function and observed Douglas bag oxygen uptake in L/min. Multiply relative model values by kg/1000. Summarize absolute error and signed model minus observation for each power and pooled over the 54 observed stages. Include a paired participant bootstrap interval for the pooled mean absolute error, resampling people with their complete sets of observed stages, 10,000 draws, NumPy generator seed 4600374, percentile limits 2.5 and 97.5.
- Secondary checks use the production trajectory at minute six of an isolated stage, default fitness 44 mL/kg/min and the usual 95% reserve cap. Report counts hitting the cap. Compare the change in breaths/min from rest against the K5 breath-by-breath mode relative to the same person's resting measurement. Do not fit a participant's baseline or model parameters from those outcomes. The simulated timing approximates steady state. It omits order, device switching, rests and carryover. No saturation, disease or safety inference follows from these results.

### Cycling results and replication

The [comparison plan](https://github.com/yj-yu/human-worldmodel/commit/359ef59) was pushed before calculating the Knoxville errors. The application shows the results by mechanical workload in **Public data → Cycling**. To reproduce the two original sources from the NLM PubMed Central Open Access collection, keep the archives outside the repository.

```sh
"$work/env/bin/python" -m pip install 'openpyxl>=3.1,<4'
curl --fail --location --output "$work/cosmed.xlsx" 'https://pmc-oa-opendata.s3.amazonaws.com/PMC6913985.1/pone.0226290.s001.xlsx'
curl --fail --location --output "$work/stockholm.xml" 'https://pmc-oa-opendata.s3.amazonaws.com/PMC6655643.1/PMC6655643.1.xml'
"$work/env/bin/python" tools/evidence/ergometry.py "$work/cosmed.xlsx" "$work/stockholm.xml"
```

[The analysis](ergometry.py) verifies both source files by SHA-256, calls the same JavaScript solver as the viewer and reports derived aggregates. The published four Douglas bag means round to 1.16, 1.65, 2.19 and 2.77 L/min, matching Table 2. The stage-level absolute errors below compare paired observations. Differences between group means can be much smaller.

| Power | Stages | Measured O₂, L/min | Steady estimate | MAE, L/min | Minute 6 MAE, L/min | Measured Δ breaths/min | Modeled Δ breaths/min | Breathing MAE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 W | 14 | 1.158 | 1.115 | 0.108 | 0.108 | 5.14 | 5.19 | 2.39 |
| 100 W | 14 | 1.650 | 1.641 | 0.087 | 0.087 | 8.81 | 9.80 | 3.35 |
| 150 W | 13 | 2.193 | 2.162 | 0.091 | 0.091 | 12.53 | 15.52 | 4.63 |
| 200 W | 13 | 2.766 | 2.702 | 0.121 | 0.127 | 16.95 | 21.75 | 7.58 |

- The primary oxygen MAE was **0.102 L/min** across 54 stages with a participant bootstrap 95% interval of 0.069–0.138. Signed bias was −0.036 L/min. This interval concerns the pooled error in this study. It gives no personal prediction range.
- Minute six MAE was 0.103 L/min and bias −0.038 L/min. The model reached its reserve cap once. Respiratory change MAE was 4.43 breaths/min and bias +2.14. At 200 W the mean rise was overestimated by 4.80 breaths/min. Fitness and cadence were unavailable. Neither the subset able to reach each power nor this trained sample represents a general population.
- The Knoxville 3D replay uses six minutes of the selected power against rest. It retains the viewer's current settings and displays relative oxygen uptake in mL/kg/min. The study reports L/min. To convert a relative value to absolute uptake, multiply by mass in kg and divide by 1,000.

**Separate group comparison.** [Schantz, Salier Eriksson & Rosdahl 2019, Tables 1 and 3](https://doi.org/10.1371/journal.pone.0219741), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We extracted only the two fixed workloads per group from the open article. The 10 women (mean 66 kg) rode at 50 and 100 W, and the 9 men (mean 85 kg) at 100 and 150 W. All used 50 rpm. The third workload varied by participant and was excluded. We averaged test and retest means directly. The difference printed for the 50 W group does not agree with subtracting the published means. The calculation uses 0.82 and 0.84 L/min.

Across these four group-by-workload means with equal weight, the absolute difference averaged 0.177 L/min using power alone and 0.026 L/min with cadence. The estimate in L/min at fixed power and rpm is linear in mass before capping, so the reported group mass is sufficient up to reporting precision. This is a retrospective comparison of rounded group means. It cannot estimate individual error, prove improvement at higher cadence or establish fitness. The 3D replay recreates one fixed stage using the current profile, with and without the 50 rpm term.

[Li et al. 2026, Table 2](https://doi.org/10.1186/s13102-026-02046-4) offers a separate caution. In 19 untrained women, two portable gas systems gave different results at the same loads. At 40 W, the published ACSM and K5 means (15.06 and 20.00 mL/kg/min) imply −4.94 while the table lists −6.95. We did not use that row for calibration or scoring. This study uses a slightly different watts conversion.

## Aerobic capacity reference in Korea

[Jang et al. 2019, *Reference Values for Cardiorespiratory Fitness in Healthy Koreans*, Table 2](https://doi.org/10.3390/jcm8122191), © 2019 the authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The **Baseline → Korea** chart adapts the means, standard deviations and counts by age and sex. Reproduce from [PMC6947150](https://pmc.ncbi.nlm.nih.gov/articles/PMC6947150/) using the pinned XML hash in [fitness.py](fitness.py).

```sh
curl --fail --location --output "$work/korea.xml" 'https://pmc-oa-opendata.s3.amazonaws.com/PMC6947150.1/PMC6947150.1.xml'
```

- In 2014–15 KISS FitS, 2,646 healthy adults had VO₂max estimated indirectly using a Bruce treadmill protocol. Use the six explicit bins between 19 and 79 (1,108 men and 1,503 women). The published final row is labeled “>80” (11 men and 24 women). Omit that row and do not match ages 18 or 80 to a neighboring group. Exclude the separate cardiac cohort.
- The figure is cross-sectional. Lines link group means and do not follow individuals over time. SD describes sample spread. No national survey weighting, individual fitness classification, direct gas measurement or validation of a simulation result is implied.
- Both study strata are shown without guessing the user's sex. Only an explicit choice copies a group mean into the draft VO₂max field, in mL/kg/min. A new age changes the highlighted group without overwriting the field. Age, weight, pulse and all other scenario inputs stay independent.

## Water retained in clothing

[Shirt transfer and drying](GARMENT.md) compares three models using five held durations, 15 regions and two materials. The [plan](GARMENT_PROTOCOL.md), source-table reconstruction, full error table and offline refit accompany the apartment model.

## Exercise in a hot chamber

For a five-minute scapular patch and the effect of two ten-minute cycling breaks, see the [paired-trial reanalysis](SCAPULA.md). The original comparisons below join the four measured periods consecutively.

Protocol recorded before scoring. We inspected design, ranges, missingness and unit labels, including the aggregate range of the response. This is a published-data comparison, with no blinded endpoint. It involves no fitting to this cohort.

- Use [Peel et al. 2022](https://doi.org/10.1371/journal.pone.0278652), [S1 Data](https://doi.org/10.1371/journal.pone.0278652.s003), © 2022 Peel et al., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The heat targets 200, 250 and 300 W/m² refer to **metabolic heat production per body area**. Use recorded mechanical work Wk in watts for the cycle model. The two visits are repeats.
- Require both visits, height, mass, dry-bulb temperatures, RH, in-range 50–200 W work rates, and complete observations for all three 30-min exercise stages after 30 min of seated rest. Do not round up a low power to 50 W. Ten of 12 adults have supported power in both first stages, nine completed all stages at supported power. Use only complete participants for every comparison. Input 1 m/s air speed from the paper, 44 mL/kg/min default peak aerobic capacity and the power-only oxygen equation. The stated 80 rpm refers to the incremental preliminary test.
- Primary outcome is absolute error in **required evaporative cooling** (Ereq, W) over the three exercise stages, each day. Compare the production heat-balance routine at each stage to the study's partitional calorimetry calculation. This comparison shares equations. Participants' measured oxygen, skin temperature, respiratory exchange and derived heat requirement never drive the simulation. Also show the error if all predicted metabolic heat were assigned to evaporation. Use paired participant bootstrap intervals for the MAE difference, 10,000 resamples with seed 20261220. Average the six stage errors within person before resampling.
- Report oxygen consumption (L/min) and metabolic heat (W) separately. As a diagnostic, compare body mass loss (g) over each 30-min interval with the existing simulated extra sweating (mL), approximating 1 g/mL. Include two visits and all four intervals, report rest separately, and report total absolute error over the entire visit separately. Distinguish this from the steady evaporation requirement. Include the specified 200 mL drinks between intervals. Do not infer hydration, core temperature or heat tolerance.

### Results in the 9-person chamber subset

The [pre-scoring commit](https://github.com/yj-yu/human-worldmodel/commit/32c9b3218eb1a226d9c2ab990b653a5bda2f7ecc) records the comparison and the solver. Reproduce the results with [heat.py](heat.py).

```sh
curl --fail --location --output "$work/sweat.xlsx" 'https://pmc-oa-opendata.s3.amazonaws.com/PMC9714830.1/pone.0278652.s003.xlsx'
"$work/env/bin/python" tools/evidence/heat.py "$work/sweat.xlsx"
```

| Measure | Study mean | Model mean | Mean error | MAE |
|---|---:|---:|---:|---:|
| Oxygen consumption, 54 stages (L/min) | 1.600 | 1.403 | −0.198 | 0.200 |
| Metabolic heat, 54 stages (W) | 472.33 | 399.45 | −72.88 | 73.72 |
| Ereq using metabolic heat alone (W) | 462.89 | 399.45 | −63.44 | 63.90 |
| Ereq using heat balance (W) | 462.89 | 435.73 | −27.16 | 36.68 |
| Extra sweat vs mass loss, 18 rests (mL) | 111.11 | 81.44 | −29.67 | 52.32 |
| Extra sweat vs mass loss, 54 exercise intervals (mL) | 445.37 | 590.66 | +145.29 | 149.45 |
| Extra sweat vs mass loss, all 72 intervals (mL) | 361.81 | 463.36 | +101.55 | 125.17 |
| Two-hour total, 18 visits (mL) | 1,447.22 | 1,853.43 | +406.20 | 418.89 |

The paired change in Ereq MAE was −27.23 W (95% participant bootstrap interval −34.69 to −20.45 W). At the highest workload the mean error was −63.27 W. Some errors cancel. The model underestimates metabolic heat while using a fixed mean skin temperature at all stages. The 50 g scale resolution and short intervals limit individual comparisons. Body mass loss can include respiratory and metabolic effects. Model sweat is incremental and highly uncertain. The Ereq agreement demonstrates neither accurate fluid-loss prediction nor the ability to predict core temperature.

The interactive replay uses arithmetic mean temperature, RH and power for each stage, 1 m/s air speed and the current profile. The reference retains all activity and drinks at 22°C, 50% RH, 1 m/s. A trajectory computed for average inputs can differ from the published panel, which averages the individual simulations.

### Candidate sweat-loss models

This is exploratory. We read the existing chamber errors and the published group means before writing these equations. No participant sweat, oxygen uptake or skin temperature is a model input. [cooling.py](cooling.py) records two alternatives before computing their study errors. In the command above replace `heat.py` with `cooling.py`.

1. **Lagged secretion** uses Ereq and Emax from our existing heat balance. For positive Ereq and w = Ereq/Emax ≤ 1 use efficiency 1 − w²/2. For 1 < w < 1.7 use (2 − w)²/2. Bound Ereq/efficiency by 400 W/m² for a non-acclimated adult. Use that ceiling for w ≥ 1.7 or zero Emax with positive Ereq. This bounds secretion even when evaporative heat balance is impossible. Convert power to g/h with 2,426 J/g. The rate approaches the target with a 10 min time constant, starting at zero. Integrate the first-order response exactly across each stage including recovery. These assumptions use the secretion component described by [pythermalcomfort 4.9.1](https://pypi.org/project/pythermalcomfort/4.9.1/) ([MIT notice](pythermalcomfort-LICENSE.txt)). This partial calculation cannot implement ISO 7933 or estimate safe exposures.
2. **Linear proxy** uses the coefficients in the abstracts of [Gonzalez et al. 2009](https://pubmed.ncbi.nlm.nih.gov/19407259/) and [2012](https://pubmed.ncbi.nlm.nih.gov/22241058/). Use 147 + 1.527 × Ereq − 0.87 × Emax in g/m²/h with our own heat fluxes in W/m², lower bound zero. Set the rate to zero when no evaporative cooling is required. Apply a constant rate per stage without lag. This adapts a longer-exposure regression to shorter stages. The original work used different clothing and heat exchanges. The [2024 indoor calculator](https://pubmed.ncbi.nlm.nih.gov/39205641/) is proprietary and is not used.

For both methods compare each **two-hour visit total** against the activity-based rule. Pair absolute errors on the same visits. Average both differences per person then bootstrap by person with the same seed and count as above. Show each 30-minute stage separately. No pooled result over 72 independent samples is justified. The comparison above is unchanged.

As a separate check, [Bartman et al. 2024](https://doi.org/10.1080/23328940.2024.2384185) measured mass change in 12 adults (7 men, 5 women) during visits with equivalent wet bulb globe temperatures. Use their reported means, baseline mass by condition, common height 167.4 cm, age 22, default fitness 44, 30 min seated and 2 min standing (approximated as resting), followed by 90 minutes at 5.4 km/h and 4.8% grade. Choose equivalent air speed to reproduce their walking coefficient 6.5 × speed(m/s)^0.39 in our own convection formula. Use that same assumption throughout the visit. Compare totals with 1,360 ± 400 g at 39.6 °C / 18.7% RH and 900 ± 370 g at 30.3 °C / 77.4% RH. Weighing encompassed the visit, but the denominator in Eq. 11 was 90 min. Also report walking alone. No pooled individual error is available from these means. There is no adjustment to match these results.

### Sweat comparison results

The [comparison definition](https://github.com/yj-yu/human-worldmodel/commit/f735254a6bb730230e86b66436b9584e5721b739) precedes scoring the candidate methods. It follows inspection of the published endpoints and original rule errors. The study scripts cross-check the minute-by-minute JavaScript integrator against the independent stage integrals for all 72 cycling intervals and four walking visit segments, to within 10⁻⁷ mL.

| Two-hour total in mL | Mean estimate | Bias | MAE | ΔMAE vs original (95% participant bootstrap interval) | People with lower mean error |
|---|---:|---:|---:|---:|---:|
| Activity rule | 1,853.43 | +406.20 | 418.89 | — | — |
| Heat balance with lag | 1,610.68 | +163.46 | 213.83 | −205.06 (−351.27 to −72.85) | 9/9 |
| Linear proxy | 987.75 | −459.48 | 459.48 | +40.59 (−186.91 to +273.88) | 5/9 |

The measured mean was 1,447.22 mL. Stage MAEs for lagged secretion in order of exposure were 50.81, 65.73, 127.02 and 68.49 mL. All nine had lower mean error across the two visits. These data cannot establish the error distribution for new people. Repeated exposure, missing participants, use of mean skin temperature and saturation of the secretion response limit interpretation.

| Walking visit in mL | Published mean ± SD | Activity | Lagged | Linear proxy | Lagged, walking alone |
|---|---:|---:|---:|---:|---:|
| Hot-dry | 1,360 ± 400 | 2,044.16 | 1,497.27 | 992.51 | 1,400.75 |
| Warm-humid | 900 ± 370 | 1,609.78 | 1,367.13 | 894.54 | 1,359.57 |

The alternative overestimated the warm-humid mean by 467.13 mL. The difference between conditions was 460 mL observed and only 130 mL calculated. Although the linear approximation was closer for warm-humid walking, it had larger errors in hot-dry walking and cycling. It is excluded from the interactive solver. The displayed 0.866 m/s is rounded to three decimal places for replay. These estimates do not indicate core temperature, heat safety, actual whole-body hydration or water replacement needs.

## Oral coffee and time to peak

[Teekachunhatean et al. (2013)](https://doi.org/10.1155/2013/147238), [Figure 2 and Table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC3603218/) © 2013 Teekachunhatean et al., [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). We digitize only the oral coffee arm (CC, triangle markers). Eleven fasted young men drank 180 mL of coffee with milk and sugar within 1 min. The assay gave 96.34 mg caffeine on average. The mean body mass was 58.86 kg. This is an aggregate comparison. No participant-level concentration series are available.

```sh
"$work/env/bin/python" -m pip install 'pypdf==6.21.4'
curl --fail --location --output "$work/coffee.pdf" 'https://pmc-oa-opendata.s3.amazonaws.com/PMC3603218.1/PMC3603218.1.pdf'
"$work/env/bin/python" tools/evidence/coffee.py "$work/coffee.pdf"
```

[coffee.py](coffee.py) checks the PDF digest and axes, then uses the vector path endpoints for the ten post-dose samples at 10, 20, 30, 40, 60, 90, 120, 240, 480 and 720 min. The x coordinates must agree within half a minute. A linear trapezoid sum from baseline zero through 12 h is 13.034 mg·h/L, close to 13.05 in Table 1. The 1-minute drinking interval approximates the study's upper time bound. Caffeine half-life is set to 5 h in both runs. We tested several absorption rates on this **same curve** and chose 6/h as an illustrative faster setting. The default remains 2.2/h.

| Quantity | Study | Default | Faster |
|---|---:|---:|---:|
| Mean absolute difference at 10 times, mg/L | — | 0.348 | 0.134 |
| Signed difference, mg/L | — | −0.157 | +0.124 |
| 0–12 h exposure on the same sampling grid, mg·h/L | 13.05 | 14.51 | 14.67 |
| Peak concentration, mg/L | 2.47 | 2.07 | 2.28 |
| Peak time, min | 26.4 | 81 | 39 |

Observed peaks are means of individual maxima and their times. Predicted peaks use the maximum of the one-minute trace at the mean weight. These summaries need not coincide even for a correct group curve. The higher rate improves the early rise but worsens the already high estimate of total exposure. No individual MAE, confidence interval or clinical accuracy follows from this calculation.

As a cross-check, [White et al. (2016), Table 1](https://doi.org/10.3109/15563650.2016.1146740) studied 160 mg at mean mass 74 kg (24 adults). For cold coffee drunk over 2 minutes, peak time averaged 62 min. Our model gives 81 and 40 min, respectively. For cold coffee over 20 minutes the study mean was 64 min versus 91 and 50 min. Both settings underestimate peak concentration for these conditions. The study did not establish an effect of drinking speed on peak time. [Sadek et al.'s beverage comparison](https://doi.org/10.1089/jcr.2017.0025) reports median peak time 37.5 min for a separate 50.65 mg beverage. Protocols, sampling and participants differ. These checks are descriptive. The interactive 1 vs 20 minute replay uses the same dose and current profile for both, with 20 minutes as a hypothetical contrast to the Chiang Mai protocol.

## Regional sweat and infrared skin measurements

The [forehead comparison](FOREHEAD.md) tests a local-to-whole-body exercise ratio with an independent cycling cohort and describes the apartment's exposed-skin water budget.


[Coull et al. (2021)](https://doi.org/10.1007/s00421-020-04503-5), [full text and supplements](https://pmc.ncbi.nlm.nih.gov/articles/PMC7815578/), © the authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We transcribed aggregate tables and adapted the approximate measurement areas to the reference mesh. The original photographs, thermal images and participant records are not in the app.

```sh
source_url='https://pmc-oa-opendata.s3.amazonaws.com/PMC7815578.1'
curl --fail --location --output "$work/pads.docx" "$source_url/421_2020_4503_MOESM2_ESM.docx"
curl --fail --location --output "$work/infrared.docx" "$source_url/421_2020_4503_MOESM3_ESM.docx"
```

[regions.py](regions.py) verifies both SHA-256 digests before parsing the Word tables. The order of the anatomical names fixes the mapping. Young and older groups alternate at every time point.

- The study recruited 14 active, healthy White Western European men aged 18–30 and 14 aged 60–80. They rested seated for 30 min in a 32 °C chamber at 50% relative humidity, then walked for 30 min at 3.5 km/h with 1.5 m/s airflow. The incline varied individually to achieve **200 W/m² of metabolic heat production**.
- Supplement 2, Tables A and B give absolute sweat rates in g/m²/h. We map medians and show the observed minimum and maximum for 28 sites. Pads sampled the last 5 min of each period. Upper and lower body measurements were made on separate visits. We use the published rates without recombining them into body totals. Walking medians at the medial posterior upper torso are 613.5 and 515.6. Table A repeats both age groups' entire sets of five statistics for posterior thigh and posterior lower leg, and again for lateral thigh and lateral lower leg. We keep these as published and flag them when a rest cell is displayed.
- Supplement 3 describes skin temperature in °C. We plot means with SD for 16 sites at baseline, before and after the rest pads, then before and after the walking pads. For example, before the walking pads, upper back means were 33.7 and 33.6 °C. Regions of interest were drawn on the right side only. Figure 7 specifies ten per age group. Do not infer a core temperature.
- The two halves of each reference body share the same statistics. The anatomical boundaries are approximations, not per-pixel observations. The display uses neutral shading outside the mapped areas. A difference is a subtraction of summaries, not an individual paired change, a causal age effect or a significance test. Comparing pre- with post-pad temperature may also reflect covering and uncovering the skin.

## Submaximal cycling and circulatory response

These comparisons use the same production simulator as the studio. [circulation.py](circulation.py) and [upright.py](upright.py) check source digests. Install `openpyxl` in the temporary environment for the workbook.

```sh
curl --fail --location --output "$work/ljubljana.xml" 'https://pmc-oa-opendata.s3.amazonaws.com/PMC7023889.1/PMC7023889.1.xml'
curl --fail --location --output "$work/toronto.xlsx" 'https://pmc-oa-opendata.s3.amazonaws.com/PMC11868019.1/EPH-110-391-s001.xlsx'
"$work/env/bin/python" tools/evidence/circulation.py "$work/ljubljana.xml"
"$work/env/bin/python" tools/evidence/upright.py "$work/toronto.xlsx"
```

### Ljubljana

[Sotiridis et al. (2020)](https://doi.org/10.14814/phy2.14355), © the authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted Tables 1 and 3 for the two groups of ten healthy young men before training. Use normal inspired air only. Mean age, height, mass, VO₂peak as a proxy for aerobic capacity, and 40% of mean peak power determine the two simulated profiles. No measured resting HR or cardiac output was used. Defaults are 60 bpm and 4.8 L/min. The same participants returned on different days.

- After 2 min of rest and a 2 min warm-up at 90 W, the study maintained 145.6 or 123.6 W on average for 30 min. Cadence was self-selected within 60–90 rpm. Use the power-only equation in both environments. Laboratory elevation was 300 m. We assume 0.3 m/s within the reported range below 0.5 m/s.
- Use mean room settings (23.2 °C at 47.2% RH and 34.1 °C at 48.1% RH). Average the model at minutes 30 through 34. The paper explicitly uses the last 5 minutes for hemodynamic variables. VO₂ is a steady-stage comparison. Heart rate came from ECG and stroke volume and cardiac output from thoracic electrical impedance. Exclude the subsequent incremental exercise to exhaustion and any total sweat loss that includes it.
- Compare absolute differences from the four published means. Using mean covariates in a nonlinear model does not reconstruct an average of individual predictions.

| Group and ambient temperature | HR, bpm | Cardiac output, L/min | Stroke volume, mL | VO₂, L/min |
|---|---:|---:|---:|---:|
| 145.6 W, 23.2 °C | 141 / 124.9 | 15.4 / 14.01 | 110 / 112.2 | 2.299 / 2.091 |
| 145.6 W, 34.1 °C | 154 / 131.3 | 17.2 / 14.48 | 112 / 110.3 | 2.279 / 2.091 |
| 123.6 W, 23.2 °C | 136 / 129.8 | 14.8 / 13.01 | 107 / 100.2 | 1.875 / 1.930 |
| 123.6 W, 34.1 °C | 157 / 136.5 | 17.3 / 13.49 | 107 / 98.8 | 1.953 / 1.930 |
| Mean absolute deviation | 16.38 | 2.427 | 4.71 | 0.119 |

Entries above the final row give study / model. Model HR and cardiac output rise less with heat than reported in both groups. The smaller discrepancy in stroke volume can result from cancellation of errors in numerator and denominator.

### Toronto

[Bentley et al. (2025)](https://doi.org/10.1113/EP092256), [Supporting Information](https://pmc.ncbi.nlm.nih.gov/articles/PMC11868019/), © the authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Reanalysis of 20 recreationally active adults (10 women). Use the upright 50 and 100 W trials, 5 min each. Section 2.11 specifies **change from seated baseline**. The dataset alternates upright and 40° semi-upright exercise with brief transitions. We model each upright bout independently from rest. Cadence was 60–80 rpm. We use the power-only equation and actual age, height and weight. Fitness (44 mL/kg/min), resting HR and flow remain defaults. Compare the simulated minute 5 change with the study endpoint, generally averaged over 30 s in the last minute.

The HR column labelled Seated Baseline averages **43.2 bpm**, different from **78 bpm** in Table 2. Its adjacent cells also conflict with the upright condition averages. We exclude the complete HR block and make no attempt to assign new labels. Across both intensities the upright means in the other blocks agree with the reported marginal means within rounding of the source cells. The source VO₂ changes average 1.155 L/min versus 1.154 in the paper.

| Change from seated rest | 50 W study / model | MAE | 100 W study / model | MAE |
|---|---:|---:|---:|---:|
| Whole-body oxygen, L/min | 0.924 / 0.793 | 0.166 | 1.386 / 1.332 | 0.137 |
| Breathing frequency, breaths/min | 9.73 / 5.69 | 5.28 | 15.40 / 10.76 | 6.00 |
| Cardiac output, L/min | 4.84 / 3.96 | 1.92 | 7.97 / 6.66 | 2.62 |
| Stroke volume, mL/beat | 12.25 / 7.03 | 18.14 | 14.80 / 12.19 | 19.32 |
| Right vastus lateralis SmO₂, percentage points | −13.11 / — | — | −29.18 / — | — |

MAE compares changes within each of the 20 participants. ModelFlow finger photoplethysmography estimates changes in stroke volume and cardiac output. SmO₂ is continuous-wave near-infrared spectroscopy over the **right** vastus lateralis, about 14 cm above the patella. The studio has no local tissue saturation equation. The two exercise stages share participants, so their errors are not independent.

### Prior breathing reading protocol

[Protocol before paired scoring](https://github.com/yj-yu/human-worldmodel/blob/1f7d60f/tools/evidence/README.md#prior-breathing-reading-protocol). Before comparing paired residuals we saw the unadjusted stage summaries and the errors above. We tested a fixed adjustment for a separate 50 W reading. At higher power add half the difference between the recorded and modeled increase at minute 5 at 50 W, capped at ±6 breaths/min, lagged with a 0.75 min time constant. Do not transfer the adjustment to other activities. Do not use an outcome at the evaluated power. Use minutes 5 and 6 as endpoints for Toronto and Knoxville respectively, with Knoxville's measured response at its 6 min protocol serving as a near-steady proxy. Use the primary 100 W endpoint for participants with both workloads. Also report 150 and 200 W separately where available. Compare MAE, bias, fraction with lower absolute error and paired participant bootstrap differences. These are exploratory reuse checks, with no new independent cohort.

Run the paired check against the production code with the two downloaded workbooks.

```sh
"$work/env/bin/python" tools/evidence/ventilation.py "$work/toronto.xlsx" "$work/cosmed.xlsx"
```

| Target | Paired n | MAE, before → after | Bias, before → after | MAE difference, 95% interval | Improved |
|---|---:|---:|---:|---:|---:|
| Toronto 100 W | 20 | 6.00 → 3.94 | −4.64 → −2.62 | −2.06 [−3.11, −1.01] | 15/20 |
| Knoxville 100 W | 13 | 3.54 → 2.93 | +1.00 → +1.01 | −0.61 [−1.28, +0.08] | 9/13 |
| Knoxville 150 W | 12 | 4.53 → 4.27 | +2.75 → +2.68 | −0.26 [−1.01, +0.50] | 7/12 |
| Knoxville 200 W | 12 | 7.34 → 6.91 | +4.33 → +4.26 | −0.43 [−1.17, +0.34] | 8/12 |

Units are breaths/min. Use model minus study for bias and adjusted minus unadjusted for the paired change in absolute errors. Bootstrap 10,000 draws with replacement over *people*, retaining both errors, seed 90478. Participants missing a 50 W or target stage contribute to neither estimate in that row. The Knoxville intervals include zero. The benefit in Toronto might partly reflect errors shared through the seated baseline in the two recorded changes. Neither cohort establishes transfer across visits, outside these intensities or in a new user. The UI leaves this option off by default.

## Interactive aggregate views

The **Public data** panel reads [hwm_studies.js](../../src/human_worldmodel/studio3d/assets/hwm_studies.js). Recompute all comparisons and check the embedded values with the verified inputs described above.

```sh
"$work/env/bin/python" tools/evidence/studies.py --cvx "$work" --agh "$work/agh" \
    --pamap "$work/pamap.zip" --cgmacros "$work/CGMacros_dateshifted365.zip" --hall "$work/hall-s6.tsv" \
    --knoxville "$work/cosmed.xlsx" --stockholm "$work/stockholm.xml" --korea "$work/korea.xml" \
    --peel "$work/sweat.xlsx" --coffee "$work/coffee.pdf" \
    --pads "$work/pads.docx" --infrared "$work/infrared.docx" \
    --ljubljana "$work/ljubljana.xml" --toronto "$work/toronto.xlsx" --check
```

Omit `--check` only to regenerate the summaries after a reviewed model or dataset change. Calculations run locally and the resulting asset contains only group-level statistics. The UI loads no source archives.

- The paired NHANES comparison averages each participant's absolute errors at 5 and 8 minutes and compares this mean before and after warm-up adjustment. Among 1,266 people, 763 (60.3%) had lower error and 503 (39.7%) had higher error. This does not identify which method would be better for a new person.
- For replay, group held-out records by **all three** stage speeds and grades together, keeping groups with at least 60 participants. Of 1,266 people, 928 fall into six such groups. Plot the median and interquartile range of the measured pulse at rest and at the three stage endpoints. The curve uses a synthetic joint profile built from separate group medians for age, resting pulse and predicted fitness. Speeds are rounded to 0.01 km/h for interactive replay. These curves are illustrative. Individual errors above use the full-precision assigned speeds and each person's own inputs.
- Transferring a workload to 3D sets a three-event schedule and a matched flat comparison. It uses the viewer's current profile and preserves existing private entries. The public study medians do not become personal measurements. The initial view shows eight minutes of walking plus ten of recovery. Select the full time range to examine slower changes.
- Replaying an external recipe uses only total carbohydrate, fat, protein and fiber. The current profile and start time remain in effect. The comparator uses the same total carbohydrate and GI with the optional fields omitted. No individual records enter the viewer.
- Meal charts show means of within-participant changes, with sensor readings plotted only at the evaluated times. The error calculation uses the underlying paired observations. Computing the difference between the displayed group means would hide cancellation of individual errors.

### Aortic pulse transit and flow on phase-contrast MRI

[Bargiotas et al. 2015](https://doi.org/10.1186/s12968-015-0164-7) ([PMC4518708](https://pmc.ncbi.nlm.nih.gov/articles/PMC4518708/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The comparison adapts Tables 1–2 and Figure 4, keeping three distinct quantities separate.

* **Study statistics**. 71 volunteers without overt cardiovascular disease (29 female). The pooled aortic path length was 119 ± 22 mm. For those under 50 (n = 44) and 50 or older (n = 27), respectively, mean ± SD pulse wave velocities were 4.1 ± 1.5 and 7.8 ± 2.2 m/s for the wavelet method WU, 4.4 ± 1.2 and 8.1 ± 2.7 m/s for time method TU, and 5.5 ± 3.1 and 11.7 ± 6.2 m/s for Fourier method F. WU and TU use the systolic upslope. F uses the whole cycle.
* **Illustration**. For a chosen common length in mm, divide by the group mean speed in m/s to obtain a travel time in ms. This ratio is an illustrative calculation. The paper gives no paired individual lengths or mean individual transit time in those tables. The moving light marks propagation of a pulse disturbance, independent of bulk blood transport. See [the dedicated mesh](../atlas/README.md) for how the optional model distance was derived.
* **One published example**. The original traces in Figure 4a are from one 59-year-old. In Figure 4b the authors averaged blocks of three consecutive samples. Their printed WU, TU and F transit times were 22.5, 19.0, 10.1 ms and 20.2, 10.0, 9.1 ms respectively. These estimates cannot be recovered by subtracting flow peak times. The individual's arch length is unknown.

For each panel we locate the median colored stroke height per image column in the embedded JPEG and interpolate the common interior at 20 ms intervals (20–1180 ms, 59 points, rounded to the nearest mL/s). The displayed sampling grid does not describe the original acquisition rate. Retain signed flow. A trapezoidal integral of the approximated curve describes only the plotted window at that site. Flow to branches and local storage affect distal flow. This is insufficient for determining a clinical stroke volume, regurgitation, blood pressure or individual stiffness. Varying the color difference threshold from 27 to 21, 24, 30 or 33 moved the tabulated points by at most 3 mL/s. This sensitivity check leaves figure calibration, rasterization, the original measurement and interpolation uncertainties unquantified.

To reproduce, download [the PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC4518708.1/PMC4518708.1.pdf) and [the XML](https://pmc-oa-opendata.s3.amazonaws.com/PMC4518708.1/PMC4518708.1.xml) from PMC Open Access. The loader verifies both SHA-256 hashes. Use Python with NumPy, Pillow 12.3.0 and pypdf 6.21.4.

```sh
python tools/evidence/transit.py PMC4518708.1.pdf PMC4518708.1.xml --check
```

Omit `--check` to regenerate the small derived series. The PDF and images are excluded from the distribution.

### Systolic response to staged walking

This analysis uses the same checksummed BPX, DEMO and CVX files as the treadmill heart rate experiment. No exercise heart rate, VO₂max, final stage result or recovery data enters a forward prediction. The 1999–2002 cycles were used for exploration and fitting. The 2003–04 cycle was previously used for **other outcomes**, e.g. heart rate. Reserve its blood pressure outcomes for testing after committing this protocol and code. This is a retrospective temporal split within one survey, without independent site or device validation.

**Eligibility.** Participants aged 18–49 with a complete 2, 3, 3 minute walking protocol and recorded speeds and gradients. Use the arithmetic mean of physician examination readings 2 and 3 (both required) for each resting pressure. Screen resting systolic 90–155, diastolic 45–100, and a difference of at least 15 mmHg to define the engineering sample. These criteria have no diagnostic use. Keep all three positive exercise systolic measurements even if they look extreme. The matched recovery subset has two additional one-minute stages with positive systolic readings. Report diastolic values separately for participants with all three positive readings below the corresponding systolic reading. Use no demographic weighting. These are conditional engineering errors for a selected subset.

**Fit and prediction.** Use ACSM walking demand in MET above rest, based only on the recorded speed and grade. For fitting, impose exponential time constants of 1.25 min on exercise and 3.5 min on active recovery, chosen on development data. A small mechanistic study ([De Cort et al., 1991](https://doi.org/10.1113/jphysiol.1991.sp018764)) found systolic response time constants of 37–81 s in four people after a sudden increase in work. This motivates a slower pressure response than oxygen uptake without establishing these particular parameters.

Regress changes at minutes 2, 5, 8, 9 and 10 on the lagged walk indicator, lagged net MET, and resting deviation from 115 mmHg multiplied by the lagged indicator. Equal weight per observation, ordinary least squares on 1,641 complete development participants. The fitted coefficients are 5.259, 7.758, −0.118. Use 5.25, 7.75, −0.12 in the simulator. While walking, approach a change of `5.25 + 7.75 × netMET − 0.12 × (rest − 115)` with net MET capped at 10.24, the upper end of the development data. Approach zero at rest. Select 1.25 min when rising, 3.5 when falling. The post-exercise evidence covers the first two minutes at 2 mph and 0% grade. Passive rest and longer walks are extrapolations. No inference about diastolic response, central pressure or cuff readings during other activities.

**Scoring.** The primary comparison is mean absolute systolic error at minutes 2, 5 and 8 versus immediate resting pressure plus 10 mmHg per net MET. Also score grade set to zero and unchanged seated pressure. Compare active recovery at minutes 9 and 10 with assuming a stop. Separately, test adding 40% of the minute-2 residual (residual clipped to ±30 mmHg) only to minutes 5 and 8 of the same protocol. Never score minute 2 in the updated comparison. Bias is prediction minus observation. Report the 90th percentile of per-reading absolute error, count of participants with lower average error, subgroup residuals by sex and age, and percentile 95% intervals for paired absolute error differences (5,000 resamples of participants, fixed seed). The intervals ignore sample selection, the complex survey design and model selection.

```sh
"$work/env/bin/python" tools/evidence/pressure.py "$work"
"$work/env/bin/python" tools/evidence/pressure.py "$work" --holdout
```

In development, 1,727 of 2,309 otherwise eligible people had complete systolic outcomes. Mean absolute error was 13.82 mmHg versus 15.96 for the immediate rule, 20.40 when ignoring grade and 37.03 for the seated value. The 90th percentile was 29.03 mmHg. In the same-test comparison (minutes 5 and 8 only) the change was 14.62 to 13.36 mmHg. The update improved only 890 of 1,727 participant averages. The separate recovery comparison was 13.80 for a stop and 13.05 mmHg for active recovery. All development results are optimistic to an unknown degree.

#### Out-of-time pressure results

The production formula and paired evaluation were committed at [99bc278](https://github.com/yj-yu/human-worldmodel/commit/99bc2789d4a2205939e23a67c621687e61b3e99e) before scoring the 2003–04 **pressure** outcomes. Of 1,107 otherwise eligible participants, 840 had all three exercise systolic readings. 809 also had two matched recovery readings. Units are mmHg. Negative differences indicate lower MAE for the model in that row.

| Minutes | Reference → model | Reference MAE | Model MAE | Difference [95% interval] | People with lower MAE |
| --- | --- | ---: | ---: | ---: | ---: |
| 2, 5, 8 | Immediate 10 mmHg/net MET → walking response | 15.39 | 13.23 | −2.16 [−2.53, −1.80] | 557 / 840 |
| 2, 5, 8 | Level → recorded grade | 20.26 | 13.23 | −7.02 [−7.72, −6.32] | 638 / 840 |
| 2, 5, 8 | Carry seated value → walking response | 37.19 | 13.23 | −23.96 [−25.07, −22.81] | 754 / 840 |
| 9, 10 | Assume a stop → slow walking | 13.99 | 13.23 | −0.76 [−1.10, −0.41] | 465 / 809 |
| 5, 8 | Unadjusted → same-test warm-up update | 14.17 | 13.42 | −0.76 [−1.07, −0.46] | 390 / 840 |

Round entries independently after computing differences. Bias was +0.99 overall and +3.86, −1.14, +0.25 at 2, 5, 8 minutes respectively. The 90th percentile of absolute errors was 28.61. Male and female survey groups had different biases (−0.54 and +2.53) and MAEs (14.72 and 11.74). The exploratory warm-up adjustment worsens average bias to −1.95 over minutes 5 and 8, with fewer than half the subjects improving. It stays out of simulation. The data panel shows the six workloads with at least 40 matched recovery records, covering 582 people, separately from these overall evaluation statistics.

The walking response cannot model pressure changes caused by other activities. We saw little change in mean diastolic pressure (68.08 seated to 68.27 at minute 8), while holding individual diastolic pressure constant produced a minute-8 MAE of 11.10. The app reports measured diastolic summaries only.

**Other evidence.** In a secondary group-level check, [Spartano et al. 2016](https://doi.org/10.1161/JAHA.115.002821) report stage-2 means in the Framingham Offspring Study (1,231 participants, same cohort at both visits). We applied the locked model to published mean resting pressures. At the midpoint of the second 3-minute Bruce stage (1.7 mph / 10% followed by 2.5 mph / 12%), the simulated pressure exceeded the published means by 8.75 and 2.94 mmHg. We omitted the unspecified lead-in warm-up, using the exponential solution at 4.5 min of programmed stages. The second visit was about 20 years later at mean age 58, outside the age range used for development. This checks two means with protocol differences. It yields no estimate of individual accuracy.

The abstracts of [Gifford et al.](https://pubmed.ncbi.nlm.nih.gov/42841592/) and [Marôco](https://pubmed.ncbi.nlm.nih.gov/39988582/) address population and subgroup differences in submaximal exercise BP. The Gifford study also uses NHANES. We have no independent replication from those papers. [Petek et al.](https://pubmed.ncbi.nlm.nih.gov/34819243/) report different workload slopes in athletes. No universal physiological constant, treatment target or training recommendation follows from the 10 mmHg/net MET comparator or our fitted coefficient.

## Left ventricular geometry and cyclic volume

The reference geometry and the time course come from **different sources**. No participant is matched across them. Each derivative below uses [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

- [Cho Kim, Lamata, Puyol-Antón, King & Lewandowski (2021), v3](https://doi.org/10.6084/m9.figshare.14933463.v3) shared reconstructed left ventricle surfaces, label tables and sector correspondences derived from short-axis cardiac MRI. [The associated methods paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC9810537/) describes their truncation near the base. This analysis takes the coordinates in mm and uses one static shape per file. The shape alone cannot establish heart rate or systolic function.
- [Yan et al. (2021), Fig. 3 and Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC7993470/) supply a separate volume-time illustration and control summary statistics. The build reads 39 points at 20–780 ms on the upper black curve from the original PDF. These are **approximate graphical readings**, not raw frames. The paper does not identify this trace as a mean. The curve ranges from about 43 to 127 mL. The 52 controls had mean LVEF 70.8 ± 4.9% and heart rate 69.2 ± 11.3 bpm. Only the table's peak longitudinal shortening magnitude (15.13%) informs deformation.
- [Hofrichter et al. (2021), Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC8302535/) report 2D speckle tracking echo in young controls (n = 20) and athletes. The animation uses the magnitudes of the two control means, 6.32° at the base and 5.93° near the apex. Table 2 and the narrative use opposite signs. We use the directions in their acquisition criteria, clockwise at the base and counterclockwise at the apex as viewed from the apex. The publication did not measure these angles in either mesh cohort or the CMR example.

### Processing the two mesh sets

The build excludes the union of files flagged in each cohort's `anomaly.txt` and `apex_manual.txt`. This transparent file-based choice yields different counts from the paper's exclusions. The heart failure group is outside this synthetic adult view. The build verifies the VTK cell order in every used file and checks the two labelled surfaces and rims against the shared topology. The YHC epicardial label selection lacks cell 454 (zero-based). The original cell remains in the VTK file. Its vertices match the paired endocardial patch plus 25, as do all other epicardial triangles. The closed rim for calculating cavity volume is a fan to the inner rim centroid.

| Cohort, age in original dataset | Used / supplied | Mean ± SD of individual cavity volumes, mL | P10 / median / P90, mL | Cavity in registered mean mesh, mL |
|---|---:|---:|---:|---:|
| UKBB, 61.4 ± 7.5 y | 4,111 / 4,113 | 126.67 ± 29.61 | 91.86 / 123.27 / 165.66 | 125.22 |
| YHC, 26.4 ± 2.1 y | 221 / 225 | 126.25 ± 29.03 | 91.93 / 119.89 / 165.80 | 124.61 |

Cavity volume is a signed tetrahedron sum with the winding corrected per dataset. Rigid alignment uses the endocardial pole, rim centroid and first sector. Each included shape has equal weight, with no size normalization. Volumes of the registered mean and means of volumes differ because volume is nonlinear in the coordinates. The browser receives two mean surfaces quantized to 0.01 mm and summary statistics. Quantization changes each mean cavity volume by under 0.01 mL. These geometrical checks do not address segmentation error. The samples, acquisition and reconstruction differ, so differences between the two templates cannot be attributed to aging.

### Reproduce

Use Python 3.11+ with NumPy, Pillow and pypdf. The mesh archive is about 320 MB. Run in a temporary directory outside your checkout, with `repo` pointing to the checkout. The generator verifies all five SHA-256 digests and checks the table and diagram layout before extraction.

```sh
for id in 28852464 28852527
do
    curl --fail --location "https://ndownloader.figshare.com/files/$id" -o "$id.zip"
done
for filename in PMC7993470.1.xml PMC7993470.1.pdf PMC8302535.1.xml
do
    curl --fail --location "https://pmc-oa-opendata.s3.amazonaws.com/${filename%.*}/$filename" -o "$filename"
done
python "$repo/tools/evidence/ventricle.py" . --check
```

### Animation and numerical checks

`hwm_lv.js` closes the 20–780 ms samples at 0 and 800 ms with the sampled maximum, 127.1 mL. The minimum sample is 43.2 mL at 260 ms. A periodic piecewise cubic Hermite interpolant uses harmonic means of adjacent slopes and a zero slope at changes in sign. The animation takes its normalized contraction fraction from the difference between maximum and current volume divided by the sampled excursion. This is a timing template. In scenario and custom views it uses the current beat period, with no adjustment to the relative lengths of systole and diastole during exercise.

The target full volume is stroke volume divided by assumed EF as a fraction. Current volume is full volume minus contraction fraction times stroke volume. For each pose the basal region approaches the apex, and rings twist in opposite directions along the axis. A common transverse scale of the inner wall is obtained from the square root of target volume over deformed cavity volume. A second transverse scale is obtained by solving a quadratic for the outer wall, including the connecting annulus. This constrains total tissue volume without a claim of local incompressibility. The short-axis area uses signed, oriented triangle intersections. The graphical sector cut does not affect that sum.

The Python tests use an analytic cone with a 48-sided base and a translated and rotated copy. The Node tests check source points, interpolation bounds, signed cavity volume, closed shell tissue volume, and endpoint closure of three moving cuts at 41 phases in both templates. Agreement verifies the geometry calculation only. A fixed EF, synchronized twist and the selected strain profile are visualization assumptions. No observed individual or exercise cine was used to validate ventricular mechanics.

### Exercise CMR comparison protocol

This is an exploratory check using reported group summaries. The candidate articles were located and downloaded before the protocol commit. Only their titles, licences and table headings had been inspected for this comparison. The development study was read. This is not trial registration, blinded external validation or a clinical estimate.

[Ikeda et al. (2026), Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC13740968/) reported LV ejection fractions (EF) of 59%, 64% and 67% at mean heart rates of 66, 101 and 113 bpm in 18 adults during a supine MRI ergometer study. Stage 1 targeted 100 bpm, stage 2 used 40% of peak work from upright testing. A zero-intercept slope for change from rest is (35 × 5 + 47 × 8) / (35² + 47²) = 0.16045 percentage points per bpm. Freeze a rounded linear response at 0.16, saturating at 47 bpm above baseline. Compare with keeping **each group’s reported resting EF** fixed. Condition both calculations on the same published baseline. Use observed stage HR. This isolates an assumption of the visualization from exercise heart-rate prediction.

Consider PMC11687837, PMC10171617, PMC8979972, PMC5256575, PMC13503221, PMC13635468 and PMC6230906. Include tabulated rest and during-exercise HR and LVEF summary pairs (mean or median, record which) from the same healthy adult group doing recumbent cycle exercise under normoxic conditions in a cardiac MRI scanner. Use authors’ reported EF, without computing a ratio of mean volumes. Omit recovery-only acquisitions, clinical and hypoxic arms. Prefer pooled results when available. Otherwise include disjoint healthy groups. Include each reported load, using all paired measurements for a device comparison if clearly identified. Document all exclusions. Count only one paper for duplicate cohorts.

Primary summary is the mean absolute error in EF percentage points across stages with group HR increments from 0 through 47 bpm, averaged within paper first and equally across papers. Report larger increments separately, keeping the same cap. Report both signs of stage residuals, dates, participant counts and units where available. Report absence of primary data if none qualify. Censoring the response outside the development range does not validate extrapolation. No significance or individual prediction claim follows from the paper count. Do not silently replace the existing 66% assumption with this rule.

#### First screen and follow-up eligibility

The first seven papers left **no during-cycling comparison in range**. [Edlund 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11687837/), [Edlund 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8979972/) and [Le 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5256575/) do not tabulate the required paired EF. [Virsinskaite](https://pmc.ncbi.nlm.nih.gov/articles/PMC13635468/) reports device comparisons and peak values, without a matching tabulated healthy baseline. [Jaijee 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC6230906/) Table 3 (n = 34) provides a normoxic pair only above the development range. Its Table 4 uses an overlapping control group, so use Table 3 once. The reported sex counts do not sum to the stated enrolled n. Use the completer count from Table 3.

Two informative near misses are reported separately to avoid losing a negative result. [Östenson 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10171617/) measured volumes in breath holds immediately **after stopping** each cycling bout, and [Röwer 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC13503221/) used alternating leg lifts with a pulley. Keeping the latter’s group EF fixed is more accurate than the proposed HR rule. Neither goes in the cycling average.

The [2025 correction](https://doi.org/10.1371/journal.pone.0321568)
to Östenson 2023 changes pressure expressions and reference 18.
The heart rate and ejection fraction pairs from Table 2 used in this
sensitivity analysis are outside those changes.

Given the empty primary set, a second search was specified before inspecting outcome tables for PMC7861545, PMC12766608, PMC10544487, PMC10331991, PMC5735907, PMC7900338 and PMC13189338. Their titles and CC BY 4.0 licences were checked. Keep exactly the same rule and ranges. Require images acquired during ongoing cycle work, exclude deliberate stops for image acquisition, include a healthy control arm if the criteria apply and use only published main tables. Report the two screens separately.

#### Exercise MRI results

Signed error is assumed EF minus the published group EF, in percentage points. Positive errors mean the assumption was high. All eligible values below are means. The paired estimates use observed group heart rates. The protocol and second screen were recorded in commits `c08fc70` and `2166024`.

| Screen and source | n | Load | HR increase (bpm) | Reported EF (%) | Fixed error | HR rule error |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| First · Jaijee 2018 T3 | 34 | Normoxia | 61.4 | 72.2 | −8.40 | −0.88 |
| Follow-up · [Craven 2020 T4](https://doi.org/10.1007/s10554-020-02044-8) | 12 | Low | **44** | 66 | −9.00 | −1.96 |
| Same group | 12 | Moderate | 61 | 70 | −13.00 | −5.48 |
| [Östenson 2026 T2](https://doi.org/10.1371/journal.pone.0347745) | 13 | Untrained, moderate | 68 | 62 | −2.00 | +5.52 |
| Same group | 13 | Untrained, vigorous | 91 | 64 | −4.00 | +3.52 |
| Same paper | 20 | Trained, moderate | 73 | 64 | −5.00 | +2.52 |
| Same group | 20 | Trained, vigorous | 102 | 67 | −8.00 | −0.48 |
| [Schnell 2017 T2](https://doi.org/10.1186/s12968-017-0416-9) | 15 | Non-athletes, peak | 83.2 | 68.6 | −9.30 | −1.78 |
| Same paper | 15 | Athletes, peak | 95.9 | 69.3 | −9.70 | −2.18 |

Only the low workload from Craven fell inside the development range in the second screen. The remaining seven group means in that screen gave paper-weighted MAEs of 9.08 and 3.49 points respectively. The rule did worse at moderate exercise in the untrained Östenson group. A single in-range group mean, differences in training and workloads, and unavailable within-person covariance preclude claims of generalization or individual improvement. The two screens are separate and these group errors do not include model error in heart rate or resting EF.

The remaining follow-up articles did not qualify. [Kirkham 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC7861545/) used a stepper. [Ghanbari 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12766608/) recruited patients with unexplained exertional symptoms. [Morales 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10544487/) studied tagging without the required tabulated paired LVEF. [Canada 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10331991/) paused exercise for imaging.

Separate sensitivity checks from the first screen were +0.70 and +4.11 points for Röwer T2, n = 12, real-time imaging during leg lifts. For the medians in Östenson 2023 T2 after stopping, the errors were −7.00 and −1.40 points in the endurance group (n = 13), and −9.00 and −4.84 points in the sedentary group (n = 10).

The exercise tab includes twelve stages from Ikeda, Craven and Östenson 2026. It resizes the same mesh to the reported mean end-diastolic and end-systolic volumes. The table keeps published mean stroke volume and EF as separate quantities. A difference between rounded means need not equal the rounded mean difference. The ratio of two means generally differs from the mean of the ratios. For the two assumption comparisons we hold the right-hand 3D stroke volume and measured HR constant across both panels. Positions between these endpoints use the separate timing curve described above. No study acquired those intermediate positions on the displayed average anatomy.

To check the extraction, run from the repository root with Python 3.11+ and curl. The seven source tables are from [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) articles. The build script checks the XML file hashes and licences, extracts the published statistics, applies the frozen formulas and checks the generated browser file. It bundles no participant records.

```sh
work=$(mktemp -d)
for pmc in 13740968 7900338 13189338 6230906 5735907 13503221 10171617
do
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC$pmc.1/PMC$pmc.1.xml" -o "$work/oa$pmc.xml"
done
python tools/evidence/exercise_cmr.py "$work" --check
```

### Ventilation and tidal volume protocol

**Development.** In [Loe et al. 2014, HUNT 3 T2](https://doi.org/10.1371/journal.pone.0113884) the reported ratios of mean minute ventilation to mean oxygen uptake are about 24.7 (60.8/2.46) and 25.5 (45.1/1.77) at the first workload for men and women, then 33.1 (123.7/3.74) and 33.1 (81.8/2.47) at peak. The initial workloads averaged 67.5% and 72.4% of peak uptake. We avoid using the second workload to fit the rule, in part because the pooled female count printed in T2 looks inconsistent with the age rows.

Use an illustrative resting tidal volume of 500 mL and resting frequency of 14/min. For net O₂ consumption in L/min multiply by 25 L of ventilation per litre of O₂ through 65% of oxygen uptake **reserve**, then increase this multiplier linearly to 33 at 100%. This conversion of ratios into incremental slopes and choice of knot are project assumptions. Add resting ventilation and any stress or heat increment in respiratory frequency at resting depth. Divide by concurrent breathing rate and multiply by 1,000 for mL per breath. This enforces the flow-volume identity. The simulator itself caps oxygen reserve at 95%. There is no true ventilatory threshold, dead-space, arterial gas, disease or altitude model.

**Planned checks.** Compare with a constant 500 mL per breath at the same simulated rate. Check minute ventilation (L/min) and tidal volume (mL) separately. Use absolute error of changes from rest, mean across stages within each person and equal weights across people. Report signed bias, observed and model means, and paired participant-bootstrap intervals for the change in MAE. Do not pool the following samples. These datasets have already been used to check other signals and to refine breathing frequency. This is an exploratory evaluation of two additional outputs. We checked headers and previously read papers. The simulation had not been scored on the two volume outcomes when this protocol was recorded.

- Toronto upright cycling at 50 and 100 W, 5 min, use the same 20 people and upright change columns as above. Compare to T2 or text before trusting the workbook labels.
- Knoxville, same 6 min stages at 50–200 W as above. Use Douglas bag BTPS ventilation and the breath-by-breath K5 tidal volume, each paired to the same device at rest. Include people with at least one complete pair and report counts per stage.
- AGH, repeat the 6 min walking calculation and time weighting using `ve_l_min` and `vt_l`. Keep the walking breathing correction developed on these participants.
- Separately, [Lee et al. 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12111123/) T3 oronasal breathing, 10 women, age 24.1 years and mass 62.7 kg (means). Use endpoint **absolute levels**, since T3 has no rest column. Assume 0% incline, 5 km/h walking then 7, 9, 10 and 11 km/h running with two minutes per speed and no gaps. Show each point including respiratory rate. The timing table was read while selecting the study. Exact sampling window and transition from walking to running are uncertain. No participant-level errors or confidence limits from group means.

Retain existing workload, age, mass and cadence choices for the three data analyses. Use the default resting rate, tidal volume and fitness of 44 mL/kg/min throughout. Report any data exclusions and differences in devices or interpretation. No study-specific refitting.

#### Respiratory volume results

The volume rule and evaluation plan were committed at `89c3222`. No stages were removed. Compare two assumptions about depth with identical simulated breathing frequency. Fixed depth forces the **change** in volume per breath to zero. This weak reference only tests whether adding depth can explain variation beyond frequency. Both estimates lack individual lung mechanics.

| Study | Outcome change | n, stages | Observed | Model | Bias | Fixed MAE | Model MAE | Paired difference [95% interval] | Improved |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Toronto | L/min | 20, 40 | 29.80 | 26.56 | −3.23 | 25.68 | 4.90 | −20.78 [−22.41, −18.77] | 20 |
| | mL/breath | 20, 40 | 817.50 | 1003.38 | +185.88 | 817.50 | 204.16 | −613.34 [−773.44, −437.36] | 17 |
| Knoxville | L/min | 15, 54 | 36.65 | 40.99 | +4.34 | 30.52 | 6.12 | −24.40 [−28.33, −19.64] | 15 |
| | mL/breath | 15, 54 | 1074.84 | 1284.74 | +209.90 | 1074.84 | 290.88 | −783.96 [−945.84, −614.35] | 15 |
| AGH | L/min | 14, 14 | 12.32 | 11.00 | −1.32 | 8.93 | 2.31 | −6.63 [−8.31, −4.85] | 13 |
| | mL/breath | 14, 14 | 398.94 | 364.25 | −34.69 | 398.94 | 158.62 | −240.32 [−363.84, −95.57] | 11 |

Round each entry independently. For [Bentley et al.](https://doi.org/10.1113/EP092256), the seated 9.8225 L/min and 0.661 L/breath means matched Table 2, and mean changes across upright stages of 29.795 L/min and 0.8175 L/breath matched §3.2, at reported precision. Both columns are usable despite the HR issue documented earlier. For [Crouter et al.](https://doi.org/10.1371/journal.pone.0226290), 14, 14, 13 and 13 observations were available, respectively. One simulation reached its oxygen reserve cap. Each outcome is paired within device and participant. Respiratory signals of [Molina Arias et al.](https://doi.org/10.58032/AGH/D5WLM0) are time-weighted with the same exclusions as the AGH walking section. Intervals use 10,000 paired subject resamples with NumPy seed 90478. They do not quantify uncertainty in the model form.

For [Lee et al. 2025 T3](https://doi.org/10.3390/ijerph22050718), observed → simulated group levels in oronasal breathing were as follows. Source values are means. Standard deviations are available in the interface.

| km/h | Breaths/min | mL/breath | L/min |
| ---: | ---: | ---: | ---: |
| 5 | 29.0 → 21.66 | 900 → 884 | 25.6 → 19.15 |
| 7 | 33.6 → 28.01 | 1200 → 1495 | 39.6 → 41.88 |
| 9 | 39.9 → 33.39 | 1500 → 1691 | 55.2 → 56.45 |
| 10 | 45.2 → 36.57 | 1500 → 1824 | 65.5 → 66.71 |
| 11 | 49.6 → 39.80 | 1600 → 1937 | 74.8 → 77.09 |

Across five means, MAE was 7.58 breaths/min, 232.57 mL/breath and 2.69 L/min. Smaller errors in total ventilation can hide a large underprediction of frequency and overprediction of depth. Multiplying the reported means need not reproduce the authors’ observed total. Public data → Air volume replays the speed schedule with the active profile. This can yield different numbers from the study comparison.

To reproduce with the existing AGH CSV directory and the original two workbooks described above, add the three CC BY 4.0 open article XML files. The script also checks the [Barrau et al. 3D MR spirometry tables](https://doi.org/10.1007/s00330-025-11838-0).

```sh
for pmc in 12953252 4245230 12111123
do
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC$pmc.1/PMC$pmc.1.xml" -o "$work/oa$pmc.xml"
done
python tools/evidence/breath_volume.py --mri "$work/oa12953252.xml" \
  --hunt "$work/oa4245230.xml" --seoul "$work/oa12111123.xml" \
  --toronto "$work/EPH-110-391-s001.xlsx" --knoxville "$work/cosmed.xlsx" \
  --agh "$work/agh" --check
```

### Regional MR spirometry

[Barrau, Duwat, Fetita et al., *Functional patterns of healthy human respiratory dynamics by 3D MR spirometry*](https://doi.org/10.1007/s00330-025-11838-0), *European Radiology*, online 2025, 2026 issue. Adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [open text](https://pmc.ncbi.nlm.nih.gov/articles/PMC12953252/) describes 30 volunteers recruited and 25 analyzed, ages 20–75 years, two free-breathing acquisitions per posture. Repeated acquisitions do not increase the participant count. Use the XML command above and `node tests/world_body.cjs` to check the summaries and geometry.

| Quantity | Supine | Prone |
| --- | ---: | ---: |
| Functional residual capacity by MRI, L | 1.85 ± 0.61 | 2.02 ± 0.64 |
| Tidal volume, mL | 397 ± 106 | 455 ± 145 |
| Spontaneous peak expiratory flow, mL/s | 418 ± 148 | 414 ± 167 |
| Greater tidal signal in the dependent region | Posterior +37% | Anterior +15% |
| Interquartile range of that variation | 29% | 18% |

The first three rows are means ± SD from Table 2. The regional contrasts are medians from Table 3, measured across equal-volume regions. Table 5 gives **supine** mean tidal increments of 61, 25, 125, 88 and 95 mL for the right upper, middle, lower and left upper and lower lobes. Their sum is 394 mL. The display scales them proportionally to 397 mL. It gives no lobar measurement for prone.

**Model.** BodyParts3D 3.0 supplies the geometry. Spirometry measures air. We treat the increase in volume enclosed by these surfaces as a proxy for inspired volume and leave resting tissue geometry intact. Its 3.26 L envelope cannot be read as functional residual capacity. For each half-cycle the volume follows a half cosine between zero and the selected depth. The default inspiratory fraction is 0.41. The curve and the 14/min timing in the MRI example are illustrative. Published peak flow is shown separately. Values above 3 L retain their numerical readout with a warning and a capped surface.

The model uses one spatial deformation for all nine meshes, including the fissures. For a volume increment D and total resting envelope V, the transverse area factor is A = 1 + 0.42 D/V. Both transverse axes scale by √A. Axial displacement is −D F/(A V) mm. The field F blends left and right axial gradients across the midline with an additional smooth oblique term on the right. Signed volume is linear in vertex heights at a fixed transverse projection. This gives five linear equations for five coefficients in supine. Scenario and treadmill modes allocate the change proportionally to resting lobe volumes. They make no posture-specific regional prediction. Color is the local volume ratio from the spatial derivative minus one, relative to end expiration. Both panels share a scale fixed across the cycle.

**Regional check.** A coronal plane at z = −7.785 mm bisects the resting reference within 0.02 percentage points at both resolutions. Integrate over clipped triangle areas projected on x,z using the y component of the volume integral. The plane follows the material. Compare the fractional volume increases in the two regions.

- Supine gives a posterior excess of **40.1%** after fitting the five lobar totals. The reported median is 37%. This is a consistency check on aggregates from the same study.
- For prone, constrain only the total volume and the anterior/posterior ratio of 1.15. The displayed **15.0%** is a calibration target. Combining group means and a group median is an illustrative construction.
- The tests independently integrate signed volumes by scalar triple products at five inflation levels for five lobes, three modes and both mesh resolutions. A numerical tolerance below 0.000001 mL checks the geometry. It says nothing about uncertainty in a real individual's tidal volume, disease, gas transport or regional mechanics. Neither texture nor local expansion colors are voxel measurements.

### Walking after breakfast protocol

**Question.** How well does the existing model at `d8d12b9` capture the time course of the change associated with walking, relative to sitting after the same breakfast? Define this check before extracting or scoring the curves. Study titles, methods, meal compositions and some textual summaries including iAUC in the first paper were already known. This is a retrospective model check.

Use the four 30-minute walks in [Bellini et al., Nutrients 2022](https://doi.org/10.3390/nu14051080), Figs. 2a and 3a, and two in [Bellini et al., IJERPH](https://doi.org/10.3390/ijerph20010253), Figs. 2a and 4a. Selection requires an open, reusable time course, a matching seated condition, a common start 15 minutes after beginning breakfast at 09:00, and capillary samples at 15-minute intervals through minute 120. These two papers share investigators. There is no assumption that the cohorts or repeated meals are independent. Exclude other exercise conditions. Do not pool individually timed walks, interstitial glucose, diabetes interventions or studies with no usable time course into this endpoint.

1. Use means from Tables 1–2 for age, weight, height, carbohydrate, protein and fat. Enter all carbohydrate as available, with GI 1.0 for the glucose drink and the app default 0.65 for other breakfasts. Use 90 mg/dL at baseline and all other profile defaults. Use the existing ingestion pulse, flat grade, 30 min of walking and the reported speeds in the second paper (1.59 and 1.58 m/s). In the first paper only cadence is available. Use 5.7 km/h, rounded from the second paper at the same 120 steps/min. Evaluate 4.8 km/h as a sensitivity check on that assumption.
2. Read plotted arm means, independently of the model, from the licensed figures. Retain approximate precision. Convert mmol/L to mg/dL by multiplying by 18.0156. Check means against numerical values in the text where reported. Flag uncertain readings and show sensitivity to graphical precision. Do not impute missing points using simulation output.
3. **Primary** is the absolute error of walk minus sit in mg/dL at minutes 30, 45, 60, 75, 90, 105 and 120. Average over time first, then equally over meal contrasts. Compare to predicting zero walking effect everywhere. Report signed bias, individual contrasts and early (30, 45) vs later (60–120) effects. Show minutes 0 and 15 as negative controls. Repeat after subtracting each arm’s fasting value. Avoid subject-level inference or confidence intervals from figure means.
4. Report peak (maximum sampled change from fasting per mean curve) and 0–120 minute time-averaged signed incremental AUC (trapezoids of the mean curve relative to time zero). These differ from averages of individual peaks or positive iAUC in the papers. Show the difference in these summaries between walking and sitting. Any model revisions prompted by these checks must be labeled exploratory on these data.

#### Walking after breakfast results

The tables below use the archived whole-portion delay. Run `postmeal.py` and `walk_transfer.py` with `--historical` in place of `--check` to verify those results without changing the demo. Since the [paced-intake change](PORTION.md), the active ten-minute model has a walking contrast MAE of 8.58 mg/dL versus the previous 8.59. With the optional early term both round to 4.71. In the Solomon sensor comparison the timed estimates with and without the early term now have MAE 3.91 and 3.90 mg/dL respectively. The source readings and the untimed estimates are unchanged. The ordinary `--check` commands verify the current demo.

The [first paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC8912639/) includes 10 people tested at two doses and 11 at fixed carbohydrate. The [second](https://pmc.ncbi.nlm.nih.gov/articles/PMC9819328/) describes 23 completers. Table 1 gives 12 and 11, although its methods repeat “Twelve” in the second study. We use Table 1. Both papers by Bellini and colleagues are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The derivatives here convert, contrast and compare **group means**. Individual records require author contact and were not accessed.

[postmeal.py](postmeal.py) stores the manually read marker centers in the original PMC JPEGs. Verify the XML and image hashes, then map the y coordinates at 4 and 9 mmol/L linearly. Prefer the 24 printed values in the Results paragraphs over pixel estimates at the corresponding times. All of those readings are within 0.035 mmol/L. The eight nine-point means from Nutrients also match the text within 0.015 mmol/L. Markers sometimes overlap, especially near baseline. An independent ±4 pixel graphical sensitivity check (printed means held fixed) gives a range of −2.29 to −1.83 mg/dL for the change in primary error vs predicting zero. This is a digitization sensitivity range, with no interpretation as sampling uncertainty.

| Breakfast | Absolute error assuming zero effect | Default MAE | Bias | Observed 30, 45 mean | Model 30, 45 mean | Observed 60–120 mean | Model 60–120 mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50.57 g carbohydrate | 9.34 | 8.26 | +1.02 | −19.04 | −6.80 | +3.59 | +0.12 |
| 100.77 g carbohydrate | 11.12 | 8.68 | −0.98 | −17.96 | −7.80 | +6.05 | +0.61 |
| 75 g glucose | 11.57 | 9.48 | +9.48 | −28.37 | −7.98 | −4.85 | +0.26 |
| Mixed, 75 g | 11.69 | 9.37 | −1.74 | −20.72 | −7.35 | +8.08 | +0.30 |
| Mixed, 69.56 g | 11.30 | 9.15 | +1.89 | −23.10 | −7.29 | +3.93 | +0.25 |
| Mixed, 69.64 g | 8.97 | 6.84 | +4.30 | −24.73 | −7.21 | +1.24 | +0.24 |
| Equal contrast average | 10.67 | 8.63 | +2.33 | −22.32 | −7.40 | +3.01 | +0.30 |

Units are mg/dL. The unadjusted walk minus seated means already differ by −2.07 at fasting and −4.25 at minute 15, before the first walking interval. The model gives zero for both. After subtracting fasting values the primary MAE is 8.77 vs 10.54 for zero. At 4.8 km/h the first paper gives 9.09 instead of 8.95. The peak difference averages −17.38 observed vs −8.51 modeled. The signed incremental AUC difference divided by 120 min is −2.17 vs −1.67. A small net area can mask a large early reduction and a subsequent reversal.

**Exploratory alternative.** We examined 180 combinations on these same six contrasts. The tested energy fractions were 0.30, 0.45, 0.60, 0.75 and 0.90, decay starts 5, 10 and 15 minutes, time constants 5, 10, 15 and 20 minutes, and glucose ramps 4, 8 and 12 mg/dL. We retained the smallest contrast MAE and also examined a uniform 10-minute breakfast and absorption factors 1, 1.25 and 1.5. We kept 1 to avoid changing the digestive rates. The first paper allowed 10 minutes to finish. The second paper does not specify eating time. A uniform intake is an assumption in both.

For elapsed time t in minutes of continuous walking, let r = (1 − exp(−t/2)) exp(−max(0,t−15)/5). The candidate target is 0.45 r × min(net oxygen demand, 9.6) × 1.25 / 1.88 mg/dL/min. The 1.25 converts an energy equivalent at 5 kcal/L of oxygen and 4 kcal/g of carbohydrate. Subtract only the positive excess above the existing exercise disposal term, tapered linearly to zero over the first 4 mg/dL above fasting. Apply only during walking from meal start through 120 minutes after modeled intake. Contiguous walking stages share an onset. The coefficient is empirical. No muscle uptake, hepatic production or substrate oxidation was measured in these trials.

| Alternative | Contrast MAE | Seated glucose MAE | Walking glucose MAE |
| --- | ---: | ---: | ---: |
| Default | 8.63 | 12.90 | 10.78 |
| Early term alone | 4.74 | 12.90 | 11.37 |
| Uniform 10 min alone | 8.59 | 11.71 | 10.95 |
| Both | 4.71 | 11.71 | 9.97 |

The last two columns check arm concentrations at the same seven times. The early term alone makes absolute walking glucose worse. Combined, the peak and time-averaged area differences are −10.77 and −3.61 mg/dL. The latter is further from observation. These results use the fitting sample. The standard calculation stays available and is the default.

```sh
for k in 8912639 9819328
do
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC$k.1/PMC$k.1.xml" -o "$work/oa$k.xml"
done
for f in nutrients-14-01080-g002.jpg nutrients-14-01080-g003a.jpg
do
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC8912639.1/$f" -o "$work/$f"
done
for f in ijerph-20-00253-g002.jpg ijerph-20-00253-g004.jpg
do
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC9819328.1/$f" -o "$work/$f"
done
python tools/evidence/postmeal.py "$work" --check
```

#### Transfer check planned before numerical scoring

Freeze the exploratory term before testing these two independent publications. The directions suggested by the titles or abstracts and study methods are known. Keep measurement types separate.

- [Hashimoto et al. 2025](https://doi.org/10.1038/s41598-025-07312-y). 12 young adults, 75 g glucose consumed in one minute after seated rest. Use mean mass 59.6 kg, age 20, height 167.6 cm, GI 1, assume test start 08:20. Simulate 3.8 km/h at minute 1 for 10 minutes or minute 31 for 30 minutes vs sitting. Compare differences of 0–120 min mean fingertip glucose using samples every 10 minutes. Secondary outcomes are change in peak and in total trapezoidal AUC if reported numerically. The maximum of a group-mean trace may differ from the mean of individual peaks. Use only summary facts stated in the text.
- [Solomon et al. 2020](https://doi.org/10.1007/s00424-019-02300-4). Walking group, 16 adults, age 24 and mass 66 kg. Use 08:00, 71 g carbohydrate, GI 0.65, 13 g fat, 24 g protein over 10 minutes. Assume the 30-minute treadmill bouts at 3.5 mph begin at minutes 10 and 40. Compare with the control arm in Fig. 3. Use differences in 2-hour mean sensor glucose. Secondary check with a single causal exponential sensor filter of 10 min, initialized at fasting, as a sensitivity analysis. If exact start times are unclear also test starts at 0 and 30 minutes.
- For both use other profile defaults and level walking. Compare the early term on and off under identical specified meal timing. Also report original untimed intake. The primary comparison is mean absolute error of the two mean-glucose contrasts within each publication, vs prediction of zero, with individual residuals retained. No refitting.

#### Walking transfer results

The rule and the comparisons above were committed in `bc74f6b` before scoring. [walk_transfer.py](walk_transfer.py) runs the production solver once for each condition and method. It evaluates each visit first, then subtracts the seated outcome from each walking outcome. Each row of the following table is a difference in two-hour mean glucose in mg/dL.

| Study and start | Published contrast | Standard | Timed | Timed + early | Residual with early |
|---|---:|---:|---:|---:|---:|
| Hashimoto, 1 min | −7.90 | −0.48 | −0.58 | −1.18 | +6.72 |
| Hashimoto, 31 min | −6.90 | −1.18 | −0.91 | −1.94 | +4.96 |
| Solomon, immediately after meal | ≈ −8.52 | −1.40 | −1.51 | −2.96 | +5.56 |
| Solomon, 30 min after meal | ≈ −0.44 | −1.35 | −1.24 | −2.74 | −2.30 |

| Mean absolute error across two contrasts | Zero effect | Standard | Timed | Timed + early |
|---|---:|---:|---:|---:|
| Fingertip, mean (mg/dL) | 7.40 | 6.57 | 6.65 | 5.84 |
| Fingertip, peak (mg/dL) | 11.85 | 9.05 | 10.73 | 10.08 |
| Fingertip, total AUC (mg·min/dL) | 935.50 | 827.55 | 838.58 | 732.21 |
| Sensor, mean (mg/dL) | 4.48 | 4.01 | 3.90 | 3.93 |
| Sensor, 10 min filter | 4.48 | 4.02 | 3.90 | 3.97 |
| Sensor, starts at 0 and 30 min | 4.48 | 4.26 | 4.18 | 4.83 |

For Hashimoto we use the numerical findings in the Results section of [PMC12216464](https://pmc.ncbi.nlm.nih.gov/articles/PMC12216464/). The article is CC BY-NC-ND 4.0. Only arithmetic differences and model checks are included here. We do not redistribute the article, tables, images or participant data. The simulated endpoints include both 0 and 120 min. Endpoints receive half weight only for integration. Both changes in mean glucose are substantially underestimated.

For Solomon [Fig. 3b](https://pmc.ncbi.nlm.nih.gov/articles/PMC7035221/#Fig3) (CC BY 4.0), we estimate the difference between bar C or D and A from the top border centers in the embedded 1775 × 1359 image. B was a pre-meal walk and is excluded. The ticks at 7.5 and 4 mmol/L span 285 pixels. One pixel is about 0.22 mg/dL. The simulation uses 5-minute samples. The difference in MAE of 0.03 mg/dL between the two timed methods falls below the graph resolution. The early term reduces error for the immediate walk and increases it for the delayed walk. These four contrasts do not establish individual accuracy or an optimal time to exercise. The early term remains off by default.

Use the same temporary directory and `pypdf==6.21.4`, `Pillow==12.3.0` and Node as above. Only the reproducible differences, residuals and errors enter the interface.

```sh
curl -fsSL https://pmc-oa-opendata.s3.amazonaws.com/PMC12216464.1/PMC12216464.1.xml -o "$work/oa12216464.xml"
curl -fsSL https://pmc-oa-opendata.s3.amazonaws.com/PMC7035221.1/PMC7035221.1.pdf -o "$work/oa7035221.pdf"
python tools/evidence/walk_transfer.py "$work" --check
```

### Apartment walk timing

The [interactive comparison](https://yj-yu.github.io/human-worldmodel/#world/walk-timing) separates a simulated timing contrast from the study replay above. It has no new observations or parameter fits.

- **Apartment clock.** Start with the current day and solve the actual route to one meal. Copy its state after the last bite, including earlier exposures, stomach contents, body clock and leftover walking distance. Use a fixed 120-minute window beginning at that bite. A and B walk the same indoor path at 1.25 m/s for the same 1–30 minutes. Only the rest intervals on either side of the walk differ. A third path remains at rest at the table. All three include the same meal. No extra visit to the sofa or bathroom is inserted.
- **Readout.** Export 121 equally spaced samples per path. The chart can show the absolute trace or the difference from the rest trace at each time. The mean uses a one-minute trapezoid rule divided by 120 min. Missing minutes leave the mean undefined. The two rendered scenes also cover the meal and show B − A. Urinary measures describe the reservoir at that time. The mean of within-bladder concentrations does not estimate the concentration of a pooled sample.
- **Study replay.** The drawer uses `WalkTransfer.sensor.mean`, generated by the check above. The current solver with a 10-minute meal gives −1.52 and −1.24 mg/dL for immediate and delayed walking vs rest (observed ≈ −8.52 and −0.44, errors +7.00 and −0.80). The archived solver is tabulated above. When the early walking response is enabled the drawer reads the matching `quick` row. For the published comparison use the first bite as origin, a 71 g carbohydrate liquid breakfast at 08:00, walking at 3.5 mph for 30 min starting at 10 or 40 min, and the arithmetic mean of readings at 5 min intervals through minute 120. The observation is an approximate **group** CGM contrast from Figure 3b, with no individual pairing or estimated uncertainty in this extraction. Timing, measurement compartment, speed and averaging differ from the apartment. The replay cannot validate an individual benefit or establish a preferred delay.
- **Reproduce.** Run `node tests/home_composer.cjs` to check the arithmetic, identical delays, swapping arms, residual travel on entry, and exact agreement of six series with the animated pair. Run `python -m pytest tests/test_pages_demo.py -k meal_walks_align` for the offline interface and CSV. These tests establish implementation consistency.

### Liquid carbohydrate protocol

The [serial-order reanalysis](LIQUID_ORDER.md) tests whether a person's response at a second load helps tell the gastric and intestinal stages apart. [Prespecified comparisons](LIQUID_ORDER_PLAN.md) · [Reproduction](LIQUID_ORDER.md#reproduction)

We are adding an explicit, exploratory fasted carbohydrate drink to the main solver. Standard meals remain unchanged. [Arunachala Murthy et al. 2023](https://doi.org/10.4239/wjd.v14.i5.447) and [Jalleh et al. 2022](https://doi.org/10.1210/clinem/dgac330) describe considerable variation, about 1–4 kcal/min, in gastric emptying in health. This motivates a range for a user experiment. It does not imply that each person has a fixed cap, or that the midpoint is the population mean. Our simplified rate equation is a modeling choice. We did not use outcomes in diabetes to set it.

All carbohydrate in the drink enters the liquid compartment over the chosen duration with GI 1 and no other macronutrients. Per minute, deliver the smaller of 0.078 × stomach grams and R / 4 grams to the intestine. This reuses the fast pool coefficient at GI 1 and assumes 4 kcal/g. For several residual drinks, divide all unconstrained rates by max(1, sum of the unconstrained-to-limit ratios). Standard meals and drinks remain independent. Co-ingestion, concentration, water volume and feedback of glycemia on emptying are unmodeled. The existing intestinal uptake and post-absorption model remain fixed. Use R = 2.5 kcal/min for the primary comparison. Test 1 and 4 for sensitivity. Keep 0.8 systemic availability, one-minute integration and the full carbohydrate balance independent of the fraction that reaches circulation.

**Before scoring the participant records.** We know the paper, direction of some findings, labels, dose and sampling design. We inspected the format of the [Meyer-Gerspach et al. 2016](https://doi.org/10.1371/journal.pone.0150803) [data file](https://doi.org/10.6084/m9.figshare.2743669.v2), including page headings and a few initial characters, without aggregating or evaluating the curves. Use the following comparison without refitting.

- Normal-weight cohort, n = 12, plasma glucose and insulin at 0, 15, 30, 45, 60, 90, 120 and 180 minutes. Each participant received water and three intragastric glucose loads of 10, 25 and 75 g on separate visits. The route bypasses oral ingestion. The participants' initial fasting levels vary across days. Compare changes from each visit's baseline. Use the 21 follow-up points per person with equal weight across doses and times, then equal weight across people. Exclude an incomplete visit, show actual counts, and keep paired comparisons on exactly the same points. Include the water-subtracted changes as a sensitivity analysis.
- Primary endpoint is within-person mean absolute error of glucose change in mg/dL, converting mmol/L by 18.0182. Compare the standard meal and explicit liquid pathways at GI 1, two-minute intake, 08:00. Report bias, per-dose errors, number improved, and the participant bootstrap 95% interval for change in MAE. Secondary outcomes are plasma insulin change in µU/mL, zero change as a comparator, and the observed and modeled mean changes over time. Use the published group age and assume height 170 cm to approximate mass from mean BMI 22.0. Compare default 72 kg as a sensitivity check. Do not set simulation baselines from observed trajectories.
- Separately report the non-diabetic higher-BMI group, n = 12, BMI 38.8, as a stress test, rounding the malformed mean age in the report to 29. The model has no obesity or insulin resistance pathway. Any improvement or deterioration in this group needs separate interpretation. The study supports neither personal forecasts nor management decisions. Do not publish raw rows.
- **Already seen summary comparison.** [Hammond et al. 2022](https://doi.org/10.3390/nu14183676) Tables 1–3, two separate groups of five. We saw the small study's differences before implementing the rate equation. For both use 50 g over five minutes at 09:00. Compare gastric percent emptied by scintigraphy at 45, 90, 120 min and glucose changes through 180 min with no adjustment by solution type. Assume 170 cm and published group mean BMI. Use the same standard, midpoint and two extreme rates. We will omit insulin because Table 3 labels it in mmol/L and the magnitudes appear incompatible. This is a comparison of aggregate facts in the paper, without individual uncertainty or clinical interpretation.

#### Liquid carbohydrate results

The production solver, tests and protocol above were committed in `29b61f5` before scoring the participant series. [drinks.py](drinks.py) verifies the Figshare v2 PDF linked from the PLOS ONE paper and both article XML files by SHA-256. The source PDF has blanks inside numeric rows. Use the x positions of right-aligned cells and verify each numbered header, preventing a shift onto a different participant. We excluded incomplete visits separately by analyte. The first group had all 36 glucose visits and 35 insulin visits, the second had 35 and 33. Each analyte retained 12 participants in each group. Participant identifiers, single-person traces and article files are excluded from the app.

| Group and endpoint | Zero MAE | Meal MAE | Drink MAE | Δ MAE, 95% interval | Improved | Drink bias | 1 / 4 kcal/min MAE |
|---|---:|---:|---:|---:|---:|---:|---:|
| BMI 22, glucose | 19.84 | 16.64 | 15.55 | −1.09 [−2.44, +0.27] | 7/12 | +6.03 | 17.90 / 15.92 |
| BMI 22, insulin | 10.05 | 12.83 | 14.07 | +1.24 [+0.50, +1.96] | 2/12 | +10.48 | 11.93 / 16.47 |
| BMI 38.8, glucose | 23.93 | 18.19 | 17.16 | −1.03 [−1.55, −0.52] | 11/12 | −4.71 | 21.52 / 15.35 |
| BMI 38.8, insulin | 30.73 | 22.89 | 22.06 | −0.83 [−1.50, −0.22] | 9/12 | −14.72 | 27.15 / 20.38 |

Glucose changes use mg/dL, insulin changes µU/mL. We used 10,000 bootstrap resamples of whole people with NumPy seed 705. Δ and bias are drink minus meal error and simulated minus observed change, respectively. The primary interval includes zero. For insulin in the first group, both errors exceeded the error from assuming no change. In the second group, errors in insulin remain substantial. This simplified model omits the incretin pathway. Do not use it for insulin dosing.

| Endpoint | 10 g meal → drink | 25 g meal → drink | 75 g meal → drink | Water-adjusted | Fixed mass 72 kg |
|---|---:|---:|---:|---:|---:|
| First, glucose | 11.77 → 9.46 | 17.45 → 14.80 | 20.70 → 22.39 | 16.34 → 15.17 | 16.31 → 15.43 |
| First, insulin | 7.97 → 9.84 | 10.69 → 14.35 | 19.23 → 17.82 | 12.57 → 13.83 | 11.74 → 12.83 |
| Second, glucose | 10.85 → 9.34 | 17.81 → 14.72 | 25.56 → 26.90 | 16.94 → 15.97 | 16.77 → 15.28 |
| Second, insulin | 10.63 → 10.76 | 23.04 → 19.42 | 31.95 → 33.14 | 24.05 → 23.61 | 20.77 → 20.22 |

The two 75 g glucose comparisons worsen. A 50 g **oral** comparison from Hammond, unlike the previous intragastric experiment, includes direct tracer measurements. Two solutions with the same carbohydrate amount receive exactly the same simulated emptying pattern. The observed differences exceed what this model can represent. Table 2 reports cumulative tracer loss as percent emptied. This differs from the residual carbohydrate mass in the stomach **and** intestine. For this comparison take 100 × (1 − stomach mass / 50 g). Group-mean glucose errors use eight follow-up samples including 150 minutes. Each emptying error uses three.

| Oral group | Emptying MAE, percentage points | Glucose change MAE, mg/dL |
|---|---:|---:|
| Maltodextrin, n = 5 | 5.71 → 21.15 | 7.69 → 9.70 |
| Phytoglycogen, n = 5 | 20.45 → 8.74 | 14.02 → 13.12 |

The drink model is restricted to an explicitly selected liquid. The default mixed-meal simulation is unchanged. The results give no basis for choosing a drink or a fasting interval before a procedure.

[Glucose appearance and the Bath tracer trial](GLUCOSE_FLUX.md) separately compare the simulated delivery rate and plasma concentration changes.

[Can a good glucose prediction hide an inaccurate appearance rate?](TRANSIT.md) compares three ways to learn a mass-conserving delay model on the crossover. A separate cohort tests glucose at 30 and 120 minutes.

[When one glucose measurement changes two forecasts](GLUCOSE_UPDATE.md) evaluates updates to a distribution of transport states. It compares future glucose and tracer-derived appearance after one or two readings and checks deliberate mismatches between people.

[Glucose response and action differences](GLUCOSE_TRANSFER.md) restricts how readings update hidden transport. It uses a third visit from the same person to predict differences between two unseen visits.

[The English manuscript](https://yj-yu.github.io/human-worldmodel/research/meals.html) combines the following six linked studies. Its [generator](meal_paper.py) checks input digests and reproduces all figures, tables and citations with `python tools/evidence/meal_paper.py --check`.

[Training on levels or differences](MEAL_OBJECTIVE.md) changes the retained amount from 51% to 23%. We evaluate both targets, count how often the same person shows opposite changes and reweight the site averages.

[When does an adjustment transfer to another meal?](MEAL_COMMON.md) tests a common update learned across foods. It helped for repeated breakfasts compared with a recipe-specific update and increased error relative to site means on different lunches.

[Two sensors on the same breakfast pairs](DUAL_CGM.md) transfers the retention learned on Wu to repeated CGMacros shakes. Partial retention helped forecast each meal but supplied little average improvement for the difference when the scoring device changed.

[Matched and mismatched meal histories](MEAL_MEMORY.md) uses earlier meals to update a personal response. Matching the person helped in the first test against another person's history. Predicting no difference was competitive.

[Two unfamiliar foods](FOOD_TRANSFER.md) fits a minute-by-minute response to meal composition. Extra nutrient fields helped compare familiar meals. The advantage was absent after excluding the person and both foods. A secondary analysis fixes the number of training foods.

[What to retain from a previous meal](MEAL_REPEATS.md) learns a shared response scale and food-specific residuals on two public CGM releases. On repeat tests, copying the old responses improved separate meal errors and worsened their difference.

[What reaches a timed urine collection?](COLLECTION.md) checks the frozen model against four additional studies, including two tracer experiments. It separates total glucose mass, sample volume and concentration and derives a bound for glucose paths below threshold.

### Gastric volume and motion on MRI

[gastric.py](gastric.py) reads two unrelated studies. The gastric content includes water and secretions. Neither the grams in our digestion model nor the volume of the reference anatomy identifies that volume in a person.

[Farivar et al. 2026](https://doi.org/10.1007/s00414-026-03836-8), CC BY 4.0. Fifteen healthy adults, 9 men and 6 women, 26.1 ± 2.0 years. Participants ate within 20 minutes with 200 mL water. Additional water and walking between scans were permitted. The authors describe one dropout, one repeated day and 232 MRI scans. We take starting means and standard deviations from Table 3 and mean individual half-times from Table 5. The two high-fat condiment choices are separate recipes with a single pooled volume series.

| Meal | Immediate mL | 2 h ≈ | 4 h ≈ | 6 h ≈ | Mean individual half-time, min | Crossing of mean curve, min |
|---|---:|---:|---:|---:|---:|---:|
| Higher fat | 718.55 ± 48.1 | 480 | 262 | 125 | 187.84 ± 41.17 | 186.45 |
| Higher carbohydrate | 835.30 ± 95.9 | 429 | 186 | 83 | 132.35 ± 33.38 | 125.60 |
| Higher protein | 770.01 ± 99.0 | 460 | 220 | 59 | 157.57 ± 37.12 | 157.50 |

We locate diagonal mean crosses in the 1600 × 674 resolution of Fig. 2 by maximizing contrast along all four arms relative to a 3-pixel vertical offset. A pixel spans about 2.45 mL. The three immediate points must match Table 3 within 3 mL. Use linear interpolation for a visual time cursor. The authors stopped scanning after participants reached their emptying endpoint. Later points may overrepresent slow emptying. No effective sample size at each plotted time is assumed. We omit 8 h, where the plot lacks the third meal. Crossing the mean curve is different from averaging the individual crossing times.

[Neubauer et al. 2026](https://doi.org/10.1016/j.ijpx.2026.100557), CC BY 4.0. A separate crossover study of 12 healthy adults compared a light egg-white sandwich with a liquid meal. [The protocol and Fig. 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC13195351/#f0005) put the start of the meal at −30 min and the capsule with 240 mL water at zero. Dynamic supine imaging began at 4, 22, 42, 62 and 82 min and lasted 180 seconds per sequence. The 7 and 85 min labels in Figs. 5–7 are the ends of the first and last acquisitions. Equation 1 computes an apparent speed from frequency and a participant-specific propagation distance. Relative occlusion uses **slice 1**, each area's reduction from the median of the largest 10% of areas, clipped to zero, then averaged over time. The peaks of the displayed waves can exceed those time averages.

| Arm and end minute after capsule | Cycles/min | Apparent speed mm/s | Mean occlusion % |
|---|---:|---:|---:|
| Solid, 7 | 3.12 ± 0.27 | 2.01 ± 0.32 | 23.2 ± 12.9 |
| Solid, 85 | 3.05 ± 0.21 | 2.00 ± 0.26 | 51.0 ± 19.5 |
| Liquid, 7 | 3.14 ± 0.29 | 2.11 ± 0.28 | 19.8 ± 14.7 |
| Liquid, 85 | 2.92 ± 0.13 | 1.97 ± 0.25 | 57.8 ± 19.9 |

#### Three sections of the antrum

[The home replay](https://yj-yu.github.io/human-worldmodel/#world/motility) also uses the intervening scans and all three sections. [gastric_wave.py](gastric_wave.py) adapts Figs. 5–7 of [Neubauer et al., Int J Pharm X, 2026](https://doi.org/10.1016/j.ijpx.2026.100557) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Participants ate the egg-white sandwich or consumed 200 mL of isocaloric Fresubin Energy within 15 minutes. They were scanned supine. All ten rows come from the same crossover study. The authors found no significant effect of meal type on occlusion. The apparent speed is derived from frequency times a length (three slice thicknesses plus twice the individual inter-slice distance). Treat the means as constraints on the illustration.

The script verifies three JPEG hashes and the article XML. Figures 5 and 6 use a colour-weighted centroid of the red or blue lines on either side of the error bars. The scale is 146.5 vertical pixels per unit. For Fig. 7 the script estimates each bar’s colour near its base and interpolates half coverage at the upper edge. It uses the second lightest of five columns to suppress the whisker and reads the axis at 2.93 pixels per percentage point. Slice numbers follow the legend even when two bars are almost equal. The four text rows above must agree with the figures to within two vertical pixels on every axis. Their means and SDs supersede those estimates.

Of the 30 occlusion means, 4 are from the text and 26 are digitised. For frequency and apparent speed, 8 of 20 means are from the text. Approximate values are marked in the UI and tagged in the CSV. Only the text endpoints supply SDs. Pixel agreement does not bound between-person variability. The [mesh calculation](../atlas/HOME.md#antral-motion) applies the paper’s reference-area rule to a synthetic cycle. Agreement with those targets does not test predictive performance.

#### Reproduce the two gastric studies and drink comparisons

Use Poppler `pdftotext` (tested with 25.03.0), NumPy, Pillow with WebP support (tested with 12.3.0) and Node. Inputs are external. The scripts only emit aggregate summaries.

```sh
work=$(mktemp -d)
for k in 4778796 9502814 13499749 13195351
do
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC$k.1/PMC$k.1.xml" -o "$work/oa$k.xml"
done
curl -fsSL https://ndownloader.figshare.com/files/4421557 -o "$work/gas-f1.pdf"
f=414_2026_3836_Fig2_HTML.webp
curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC13499749.1/$f" -o "$work/$f"
python tools/evidence/drinks.py "$work" --check
python tools/evidence/gastric.py "$work" --check
mkdir -p "$work/motility"
for i in 5 6 7
do
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC13195351.1/gr$i.jpg" -o "$work/motility/gr$i.jpg"
done
python tools/evidence/gastric_wave.py "$work" --check
```

## Native cardiac sections

[Whole-body heart view](../../docs/77-beating-heart.md) and [numerical tests](../../tests/world_heart.cjs).

The 84 cardiac records are derived from [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/), The Database Center for Life Science, version 4.0, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The derivation applies a shared displacement field to the original tessellations. The Atlas, the example CMR cycle and the group estimates in the articles are separate sources.

The [left ventricular section](#left-ventricular-geometry-and-cyclic-volume) above documents extraction of the normalized volume curve and the shortening and rotation targets from Yan et al. and Hofrichter et al. Added here are four means from [Schnell et al. 2017, Table 2](https://doi.org/10.1186/s12968-017-0416-9), *Atrial volume and function during exercise in health and disease*, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [non-athletes, rest column](https://pmc.ncbi.nlm.nih.gov/articles/PMC5735907/#Tab2), n = 15. Ratios of the mean atrial and ventricular stroke volume indices give 21.8 / 51.9 on the left and 26.9 / 50.6 on the right. We use these dimensionless ratios for relative reservoir expansion. The study did not estimate these ratios for this anatomy, provide the phase of the atlas or validate this animation. No exercise response is fitted to the atrial data.

The rest-state cast of the left ventricle defines the reference volume. The target volume loss in both ventricles is its product with the example ejection fraction and the normalized contraction fraction `u`. Each atrium gains the corresponding fraction of that loss, with deliberately simplified timing. The 19 wall, papillary muscle and leaflet integrals have independent constant volume targets. The longitudinal target uses projected centroids of the extreme 8% of left ventricular cavity vertices at each end of the first principal direction. The two angle estimates use Gaussian weights centred at 0.24 and 0.76 of the same axis with width 0.10.

The [fitter](../atlas/build_cardiac.py) follows eight incremental steps in current coordinates, then fits a cubic trajectory and corrects residuals at Chebyshev nodes. The three material fields U, V, W share an 18 × 18 × 18 quadratic B-spline lattice at 9 mm spacing. The displacement is `u U + 4u(1 − u) V + 4u(1 − u)(2u − 1) W`. The three sets of coefficients are stored as signed 16-bit integers using scales of 1,800, 12,000 and 17,000 units per mm. The raw field occupies 104,976 bytes. Browser initialization evaluates the material weights once, on demand.

Two checks use Bernstein coefficients of the decoded field. A positive lower bound on the symmetric part of the spatial Jacobian is sufficient for strict monotonicity on the interior lattice domain. Separately the projection of every moving triangular area vector onto its initial direction has degree at most six in `u`. The minimum relative Bernstein coefficient across all 560,976 triangles is positive. These are numerical bounds evaluated in double precision. They do not exclude intersections between independently segmented tissues or demonstrate correct leaflet contact.

At 41 equally spaced contraction fractions, absolute target residuals stay below 0.001 mL for the chamber and tissue volumes, 0.001 mm for longitudinal distance and 0.001° for rotation. A second implementation checks sampled orientations and volumes in the runtime precision. The renderer rebuilds the plane caps by sweeping projected contours. Tests independently sum oriented edge intersections for the four casts at two plane orientations, five offsets and three contraction levels, with a 0.0002 cm² tolerance. These tolerances address numerical reproduction only.

The whole-body simulated stroke volume sets the scale of the **displayed** LV curve. The four cast volumes and areas remain in anatomical reference units. This avoids presenting the reference geometry or its tissue masses as individualized measurements. The model makes no inference about valve opening, local myocardial strain, flow, pressure or disease.

## Arterial pulse transmission

[Full-body pulse view](../../docs/78-arterial-pulse.md) · [parameter extractor](arterial_tree.py) · [solver](../../src/human_worldmodel/studio3d/assets/hwm_pulse_wave.js) · [checks](../../tests/world_pulse.cjs)

[Willemet, Chowienczyk and Alastruey (2015)](https://doi.org/10.1152/ajpheart.00175.2015), [Table A1, Figure 1 and Appendix](https://pmc.ncbi.nlm.nih.gov/articles/PMC4537944/), © American Physiological Society, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The extractor keeps the one-based vessel order, adds explicit parent indices, splits inlet and outlet values, and leaves out the stiffness column. All 55 baseline segments are **virtual**. The implementation below linearizes propagation and supplies a different inflow. Results here are not a reproduction of the paper's nonlinear virtual population.

### What propagates

For one fixed simulated minute, let `Q` denote signed volumetric flow and `P` pressure relative to a fixed outflow. Each segment has a linearly varying reference diameter and wave speed between the table endpoints. Split it into at least two intervals, limiting length to 15 mm and diameter change per interval to 2.5% of the smaller endpoint diameter. Using the midpoint reference area `A`, local speed `c`, density `ρ = 1050 kg/m³` and viscosity `μ = 0.002 Pa s`, the coefficients per metre are

```text
R = 22 π μ / A²           L = ρ / A            C = A / (ρ c²)
∂P/∂x = −R Q − L ∂Q/∂t                       ∂Q/∂x = −C ∂P/∂t
```

These follow from the appendix momentum and continuity equations with convection omitted and the pressure–area slope evaluated at the reference area. The speed control multiplies all local speeds, affecting compliance, impedance and arrival. For each temporal harmonic, integrate one uniform interval of length `h` backwards by the matrix exponential `exp(h [[0, R + iωL], [iωC, 0]])`. Compute impedances toward the root, then flows back toward the periphery. The 27 bifurcations use equal pressure and conserve flow. For exercise the [regional flow model](LEG_FLOW.md) adds two passive leg loads and, when needed, a compensating change in terminal resistance. Both views use the same solution. Select fixed loads to recover the reference network described below. The 28 terminals have impedance `R1 + R2 / (1 + iω R2 Cp)`. Set `R1 = min(ρc/A, Rt)` at the outlet and `R2 = Rt − R1` for tabulated total resistance `Rt` and terminal compliance `Cp`. A constant outflow offset cancels when showing pressure relative to each local cycle mean.

At the reference speed segment 17, the left external carotid, has a characteristic impedance above its tabulated total resistance. We preserve total resistance and let that termination become purely resistive. As a sensitivity check, replacing its split with two equal resistors while keeping the same total changes the left radial and left posterior tibial pressure deviations by at most 0.0146 and 0.0187 mmHg, respectively, for the reference calculation below. Both differences are under 0.02% of each local peak-to-peak range. This numerical comparison cannot validate the termination in a person.

### Pump and display

Integrate the shared [ventricular curve](../../docs/77-beating-heart.md) in 1,024 equal bins from maximum volume to the first minimum at phase 0.325. Weight bin centres by ejected volume and retain 32 harmonics with the taper `(sin(πn/33)/(πn/33))²`. The DC flow is `stroke_mL × bpm / 60`. The periodic reconstruction smooths rapid changes on both sides of the nominal start. At 63 beats/min and 83 mL per beat, sampling 4,096 phases gives 0.00082 mL of negative inlet flow per cycle from truncation. Do not interpret it as valve leakage.

The theoretical first-arrival clock integrates `dx/c(x)` from the root. Its white visual band spans ±13.3 ms. The trace marker indicates the pressure maximum, estimated from a periodic 192-point trace with local quadratic interpolation. Neither quantity is an ECG-to-PPG interval. The model solves a new periodic state each minute without baroreflex feedback, pressure-dependent stiffness or a transient from the preceding minute. No arterial pressure from this solver feeds into the day model or any clinical score.

[BodyParts3D v4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/), The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), supplies 33 native vessel records with 76,370 vertices and 152,608 triangles. The [surface mapping](../../src/human_worldmodel/studio3d/assets/hwm_pulse_mesh.js) assigns monotone local coordinates and landmarks to 38 of 55 segments. The remaining 17 contribute to loading. Muted background vessels carry no pulse signal. The visibility option offsets narrow vessels along their normals by at most 5 mm. Turning it off restores original vertex coordinates.

### Numerical checks

Use the rate and stroke from Fig. A1 (63 beats/min and 83 mL) with our ventricular waveform. The 773 spatial sample points include separate branch endpoints. With a 1.875 mm interval limit there are 4,511 points. Across 256 phases at the root and thirteen peripheral probes, the largest differences between the two solutions are below 0.010 mmHg for pressure deviation and 0.005 mL/s for flow (below 0.003 mL/s outside the celiac artery). These are discretization checks. They do not quantify error against human measurements.

```sh
curl -fsSL https://pmc-oa-opendata.s3.amazonaws.com/PMC4537944.1/PMC4537944.1.xml -o PMC4537944.1.xml
python tools/evidence/arterial_tree.py PMC4537944.1.xml --check
node tests/world_pulse.cjs
node tests/world_perfusion.cjs
python -m pytest -q tests/test_pages_demo.py -k 'whole_body_pulse or whole_body_perfusion'
```

## Right stance and Achilles load

[Protocol](ACHILLES_PROTOCOL.md) · [Study, sensitivity checks and reproduction](ACHILLES.md) · [Korean viewer guide](../../docs/80-achilles.md)

Walking poses share a normalized stance clock with a separate bilateral ultrasound, EMG and inverse-dynamics reference. The 12-week force comparison holds out one person at a time. See the study note for repeated traces and the unresolved discrepancy between workbook peak summaries and Table 1.

## Achilles force between speeds

[Protocol](ACHILLES_SPEED_PROTOCOL.md) · [Methods and results](ACHILLES_SPEED.md) · [Printable KO and EN draft](https://yj-yu.github.io/human-worldmodel/research/achilles.html)

Pairing another 14 walkers across 2.5 and 5 km/h gave lower mean forecast error with a source peak and lower error still with the entire source profile. The two speeds share each person's force–elongation calibration. The reverse adjustment and speed interpolation did not meet all criteria. Run `python tools/evidence/achilles_paper.py --check` to check the draft against both aggregate reports.

## Hand motion and signed calibration

[Finger forecast plan](FINGER_GOAL_PROTOCOL.md) · [Forecast results](FINGER_GOAL.md) · [Cross-action audit plan](WRIST_CHANNEL_PROTOCOL.md) · [Calibration check](WRIST_CHANNEL.md) · [Printable KO and EN draft](https://yj-yu.github.io/human-worldmodel/research/hand.html) · [Korean viewer guide](../../docs/81-hand.md)

For the primary 505 ms forecast, the cued model beat its otherwise matched comparator but missed both simple baselines. Only population curves are replayed. An exploratory check of paired releases then found that a scaled square of offset-only wrist pitch reproduced the recalibrated column on all 4,129,488 frames of 36 additional actions. The direction of movement cannot be inferred from that column alone. This result is specific to the released files.

## Empagliflozin, blood and organ distribution

[Development](EXPOSURE_DEVELOPMENT.md) · [External errors](EXPOSURE_TRANSFER.md) ·
[Revised timing](EXPOSURE_REPAIR.md) · [Combination products](EXPOSURE_COMPARISON.md) ·
[Updating short-term forecasts](EXPOSURE_FORWARD.md) · [Interaction limits](EXPOSURE_BALANCE.md) ·
[Regional circulation](EXPOSURE_REGIONAL.md)

The regional model conserves parent mass but underpredicts all 22 late group
means in the three-study replay. A separate forecast conditioned on two
early plasma means improved these cases. Even a complete plasma trajectory
cannot locate a slow store uniquely in the matched-branch example.
