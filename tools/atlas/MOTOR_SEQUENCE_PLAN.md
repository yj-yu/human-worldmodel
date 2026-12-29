# Motor prediction on new cue orders

## Scope and timing

We have seen the IBC spatial results, the ds000114 static and temporal results, and the [Midnight Scan Club (MSC) protocol and event files](https://openneuro.org/datasets/ds000224/versions/1.0.3). We have not extracted or scored MSC image signals. This is a prospective analysis decision within an exploratory project, without independent preregistration. The older experiment repeats just one order. Its task identity is predictable from time alone.

Use the [existing trained filters](https://github.com/yj-yu/human-worldmodel/blob/8111b8f95e4efe2e627de7e2e46b1060ddc02bcb/src/human_worldmodel/studio3d/assets/hwm_motor_time_data.js) and [four IBC regions](MOTOR_TIME.md). Freeze the learned, fixed-response and current-cue weights. Ask how well they predict the within-person, within-run hand minus foot BOLD signal under a different order, scanner and task protocol. A separate comparison will train only on MSC while holding out both people and orders.

## Sample and evidence

1. Use the complete OpenNeuro ds000224 version 1.0.3 motor event inventory. The [release tree](https://github.com/OpenNeuroDatasets/ds000224/tree/a140f16c25027d4c041806d45f214e92233be49f) contains 200 runs, 20 per participant. Each has ten blocks. The 31 distinct schedules are defined by the ordered list of onset, duration and cue. The tenth participant has a motor session numbered 11 in place of 6. Use actual session identifiers. Use the recorded labels even for the two runs containing three tongue blocks. Report a sensitivity omitting those two runs from the transfer analysis.
2. Use the OpenNeuro Preprocessing Team's [fMRIPrep 22.0.2 images](https://openneuro-derivatives.s3.amazonaws.com/fmriprep/ds000224-fmriprep/dataset_description.json), MNI152NLin2009cAsym res-2, preprocessed BOLD, brain masks and motion tables. Source descriptions and image layout can be checked before fitting. Verify bytes. Report missing or unusable scans with reasons. Do not replace a missing scan with another task or impute a signal. Keep the source files outside this checkout.
3. Match the previous analysis for trilinear sampling at IBC mask centres, exclusion of any positive weight outside the scan mask, raw regional averaging, percentage relative to the retained run mean and within-run nuisance adjustment. Exclude non-steady-state indicators and frames with finite framewise displacement above 0.5 mm. For adjustment use an intercept, cosine terms and six rigid motion terms. Require nonempty coverage for each region, finite positive means and residual degrees of freedom. Retain original clock positions across gaps.
4. The target is `(left hand + right hand − left foot − right foot)/2` in percentage points of adjusted signal. Each region always refers to the IBC task used for its definition. Full-scan centring and nuisance adjustment are retrospective. There is no prediction of personal motor ability, intent or actual motion.

## Primary transfer comparison

- Use nominal frame starts at 2.2 s intervals. Use half-open BIDS blocks of 15.4 s including the initial instruction. For each input lag j, look up the actual command at time `t − j × 2.5 s` so the existing kernels keep their original timescale. Use integer tenths of a second for boundaries. Both hands map to finger, both feet to foot. Set unfamiliar cues, fixation and pre-scan inputs to zero.
- Exclude tongue blocks and the 35 s following each from scoring so no tongue cue remains in any original filter's history. Use the same eligible frames for all transfer scores. Keep all valid frames for within-run adjustment. The old experiment cued lips and the new one cues the tongue. Neither the side mapping nor physiology is assumed interchangeable.
- Pool eligible frames across runs within a person. For each method compute one RMSE per person and report the median and quartiles across people. **Primary difference** is fixed-response RMSE minus learned RMSE within each person, then the median of those differences. Positive favours the learned filter. Report the number of positive, negative and tied differences. No calibration on MSC, global sign reversal or target-informed rescaling.
- Also report zero, current cue, and the learned filter with only the hand and foot labels exchanged. The last control preserves all timing. As a clock-only comparison, feed the learned filter its original repeating schedule with its original ten seconds of initial rest, starting from zero at the start of each MSC run. These controls change only the source of the inputs. Report correlations where defined.
- In a separate sensitivity, use the scheduled movement onset 2.2 s after each instruction, keeping its original offset and the same eligible rows. The task description in Gordon and colleagues specifies 12 movements at 1.1 s intervals. Also check the primary contrast with the two unusual schedules removed and without the six motion regressors. Do not select an analysis by the observed score.
- For descriptive support, count exact ordered, zero-padded ten-cue inputs among retained ds000114 first visits. Summarise error separately inside and outside that support. Repeated histories need not imply accuracy. Report the fraction outside support and the participant denominator for each comparison.

## Separate refitting experiment

Use every adjusted MSC frame, including tongue. For each test participant and each test schedule, train on *other people* and exclude all runs using that schedule, regardless of participant. Group schedules by the exact BIDS cue and time sequence. Fit each split once. Use no target statistics across participants for preprocessing.

Use the same regional outputs as above and the original cue onsets. Use a 2.2 s grid with five channels for left hand, right hand, left foot, right foot and tongue. Compare the following.

- Current cue with least-squares weights.
- Fixed response using `Gamma(6, 1) − Gamma(16, 1)/6` at 16 samples starting at zero, normalised to unit sum, followed by least-squares weights.
- Learned finite impulse response with 12 taps from zero through 24.2 s and ridge penalty 10 on all slopes. Include an unpenalised intercept in each model. Never concatenate histories across scans.
- The same learned design with the hand and foot channels pooled across sides. Additionally score a simple clock model using the average training outcome at each frame index.

Score the hand minus foot difference on all eligible frames of the withheld runs. As secondary outputs, score the left minus right regional difference separately for hands and feet. Pool residual squares within person and summarise across people. Compare the side-specific learned and fixed-response fits first, then examine the effect of collapsing laterality. The refit experiment and zero-shot transfer have different target support and cannot be ranked by subtracting their RMSE values.

## Reporting and reuse

Release only aggregate summaries and population coefficients. For a time-resolved display, require at least five distinct people per displayed observation and respect unequal participation. Any edited sequence has simulation only. The 200 runs share ten participants. Do not treat runs, blocks, overlapping windows or voxels as independent replications. Show scientific limitations, missing or unscorable cases and mixed or negative results.
