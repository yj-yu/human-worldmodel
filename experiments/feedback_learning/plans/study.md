# Can feedback on prediction errors improve the next simulated examination?

Plan for a new study written after the IST and SUPPORT2 analyses. Those cohorts and their results motivated the question. This plan uses a different data source. At this point we have read the PhysioNet description and public file listing only. We have not downloaded any of the three ICU record archives.

## Data boundary

Use the [PhysioNet/CinC Challenge 2012 v1.0.0](https://physionet.org/content/challenge-2012/1.0.0/) in a new task. Predict later **measurements**, never treatments, mortality, diagnoses or treatment effects. No challenge outcomes file is needed. The source includes adult stays of at least 48 hours, including patients with limitations of care. Work outside the repository on local copies. Process the official archives as streams. Never extract or publish individual rows, identifiers, coefficients derived from individual examples, fitted predictors or candidate descriptions for participants. Publish the protocol, code, aggregate checks and file fingerprints. Use the source attribution and the Open Data Commons Attribution License v1.0.

* Fit predictors in A. Use disjoint B subsets for feedback and calibration. For B, sort by the SHA-256 digest of UTF-8 text `HWM-ICU-2027-B/` followed by the decimal record identifier. The first half, rounded down, supplies development feedback. Reserve the rest for calibration and reference residuals only. Do not inspect their errors until the code, parameters and choice of edits are fixed.
* C is the only final test. Do not download it until the decisions, models, observation rules, code and scoring specification are frozen. Reject repeated identifiers across splits. Identifier uniqueness cannot exclude repeat stays by the same person.
* Keep first-day and future values separate. The C prediction step must discard every row at or after minute 1,440 before parsing the value. Commit the prediction digests and record counts before running the scorer on the second day. Do not adapt to the results or choose another test split. If technical problems require a change, report the change and the information already available.

## Observation model

Forecast serum creatinine, blood urea nitrogen, glucose, sodium, potassium, bicarbonate, hematocrit and platelets. Work in the units specified by PhysioNet. A forecast uses admission descriptors and measurements in the half-open interval [0, 24 h). Use the median of values at a common timestamp within a field. Treat negative values as missing per the dictionary. Keep nonnegative observations in the primary analysis, including possible artifacts. Use robust transformations fit on A for model inputs. A record contributes to a lab endpoint only if it has that test on each day. Forecast the median of the distinct-minute readings in [24 h, 48 h]. First-day carry forward uses the last available reading. Preserve the time cutoff even when no test will be repeated. No future observation times or counts are predictors.

Repeat measurements describe both physiology and care. Missing values may depend on the team, clinical status and interventions. Restrict inference to the observed endpoints under historical care. This is neither prospective validation nor identification of the untreated course of illness.

## Iterative changes to code

Start with persistence. Record aggregate error by field and by first-day values. An AI coding agent will use these errors, medical references and the measurement process to propose at most five explicit changes to the transition code. Each must state a hypothesis, the relevant evidence, inputs, failure modes and executable checks. The coding agent is the collaborator writing the experiment. We are not training a language model, inferring causality or running an unattended medical service.

Fit rule parameters on A only. Each proposal modifies the last accepted rule. Keep an edit if on the feedback half of B it reduces the primary loss by at least 0.0025 and no single lab's scaled loss worsens by more than 0.02. Retain the scores of rejected edits. Do not change these thresholds or repeat a rejected proposal with new parameters. Feedback is adaptive. Success in this part is not independent evidence.

## Learning and controls

Compare with first-day median, regularized linear regression, boosted trees and a feedforward neural network. Include both direct and carry-residual prediction using learned models. Fit a second residual tree model against the final rule. Give all learned predictors the same first-day information. Fix the features, model settings and seeds before inspecting B feedback. Check explicitly for information after the cutoff.

Fit a convex combination separately for each lab using absolute error on the feedback half of B. The learned ensemble includes persistence, the first-day median and all direct and carry-residual models. The hybrid adds the rule and the tree model of residuals from the rule. Fit without access to the calibration half or C. Retain all arms, regardless of their relative performance. A fitted weight of zero is an informative outcome. Report selection on development and all held-out comparisons. The main comparison is fixed to the hybrid even if another arm looks better in B.

## Evaluation

Let s_j be the MAE of persistence in A for field j. Freeze these eight scales. For each method, average |prediction minus observation| over eligible records separately for each lab, divide by s_j and give the eight ratios equal weight. Smaller is better. The primary contrast is hybrid minus persistence in C. Test the extra value of rule changes by hybrid minus learned ensemble only if the first contrast favors the hybrid with a two-sided paired 95% interval excluding zero. Use 4,000 percentile bootstrap resamples of whole stays, including all lab masks, seed 7117241, with fitted models, scales and weights held fixed. Report both estimates and intervals even if the second test cannot be claimed. Report raw MAE and signed error for the eight labs separately, and the proportion of individual stays with lower mean scaled error, equal error and higher error.

Score at least one sensitivity restricted to stays with all eight endpoints. For each lab calibrate a symmetric interval for the hybrid from absolute errors on the calibration half of B, using the ceil(0.90 (n + 1)) order statistic. Report coverage and width in C. Report performance by ICU type, sex code and age group where sample size permits. No subgroup or exploratory comparisons establish confirmatory evidence. No external or temporal transfer is implied by the split.

## Does better prediction suffice for a representative display?

This is an exploratory link to the earlier selection experiments. For C recipients with a complete first-day panel, select 128 calibration stays with all eight endpoints nearest in first-day levels, using the same distance for both methods. Add each calibration stay's vector of forecast errors (observed minus forecast) to the recipient forecast. Compare persistence and the hybrid with exactly the same neighbors. Treat these as resampled errors, not mechanistic trajectories. Encode eight signs, one per lab, indicating that the second-day value exceeds the recipient's last first-day value. These are changes in measured values, not indicators of worsening disease.

On complete C panels compare the unselected frequencies with the frequencies after choosing a Hamming medoid. Score the mean squared error of the eight frequencies against the withheld signs and the expected single-case mismatch, allowing uniform ties. Also check English and Korean text selection using deterministic renderings and a fixed multilingual encoder where available. Average within stays before comparing methods. No selection results will influence the predictor.

## Attribution

The source is the 2012 challenge by Ikaro Silva, George Moody, Roger Mark and Leo Anthony Celi, hosted by PhysioNet. Cite the challenge and the standard PhysioNet citation listed by the source. The code and all decisions in this study will be published separately from the data.
