# Learning from sensor forecasts already checked

[Analysis plan](https://github.com/yj-yu/human-worldmodel/blob/bfed198e3c2e14343e40be531052e020710bba73/tools/evidence/PERSONAL_FEEDBACK_PLAN.md) · [Frozen model](SENSOR_CALIBRATION.md) · [Development](personal_feedback_develop.json) · [Transfer](personal_feedback_external.json) · [Interactive report](../../docs/research/calibration.html) · [Try the replay](https://yj-yu.github.io/human-worldmodel/?lang=en#world/calibration)

## Question and decision

Can a sensor forecaster learn from its own earlier mistakes, even when it already uses the person's recent level and variability? We fixed this secondary comparison after seeing Brno results for the frozen model and before scoring the new networks on either transfer source. These releases were already familiar to the project. This is retrospective replay, without independent registration, peer review or a clinical trial.

At Duke, adding both updates to the day model **reduced** the primary 60-minute scaled weighted interval score (WIS) from 0.33192 to 0.32267. Twelve of 15 people improved. The paired change was −0.00925 with a descriptive 95% interval of [−0.01535, −0.00382]. In Brno it **increased** from 0.32326 to 0.32583. Only 13 of 56 improved. The change was +0.00256 [+0.00090, +0.00406]. Point errors moved in the same directions. **The combined promotion criterion failed.** Leave the original GRU in place. Both learning and the day model are deliberate experiments in the viewer.

## Paired results

The table uses issues after the first day, no diaries, natural bin-end availability and both readings observed 60 minutes later. Each entry averages over people, or folders for Glucdict. Lower scores are better. “Local” updates the center and range without changing the shared weights.

| Source | Pairs | Original → local MAE¹ | Day → local MAE¹ | Original → local WIS¹ | Day → local WIS¹ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Brno | 20,851 | 0.60746 → 0.60227 | 0.58782 → 0.59518 | 0.35212 → 0.34520 | 0.32326 → 0.32583 |
| Duke | 3,562 | 0.60159 → 0.57193 | 0.60672 → 0.58140 | 0.34353 → 0.32411 | 0.33192 → 0.32267 |
| Glucdict | 1,796 | 0.79304 → 0.75012 | 0.79577 → 0.75508 | 0.45512 → 0.42432 | 0.42979 → 0.41504 |
| Same folders, UTC | 1,800 | 0.79861 → 0.75997 | 0.81504 → 0.77095 | 0.45385 → 0.42596 | 0.43894 → 0.42342 |

¹ Joint scaled scores. For either metric, divide the glucose term by 20 mg/dL and the pulse term by 15 bpm and average the two. MAE is mean absolute error. For each observation let `d` be its distance to the interval (zero inside). A single nominal 90% interval gives `WIS = (0.5 × absolute error + 0.05 × (width + 20 × d)) / 1.5`. This [proper scoring rule](https://doi.org/10.1371/journal.pcbi.1008618) penalizes excess width and misses together. The scores have no medical thresholds. The [2022 correction](https://doi.org/10.1371/journal.pcbi.1010592) revises two values in an 11-interval example and curves in Figures 2 and 3, and adds code and data links. Our one-interval calculation uses the definition directly.

There is a strong comparator. With local updates on **both** networks, the day model had higher Duke joint MAE by +0.00947 [+0.00347, +0.01669] and similar WIS, difference −0.00144 [−0.00807, +0.00573]. Comparing the original network to itself before and after feedback is descriptive. At Duke, CGM MAE fell from 13.15 to 12.16 mg/dL and pulse MAE from 8.19 to 8.04 bpm. In Brno, pulse MAE rose slightly from 9.58 to 9.62 bpm, even with the joint improvement. Cross-source point gains do not imply that every outcome improved for every person.

**Ablation.** For the day network at Duke, updating just the center scored 0.32189 WIS, updating just the width scored 0.33240 and using both scored 0.32267. Adding the width update to the shifted center cost +0.00078 [+0.00006, +0.00154]. Coverage changed differently between channels. Comparing frozen and fully updated day models, Duke glucose coverage rose from 89.6% to 91.0% while pulse coverage fell from 91.3% to 88.7%. The paired data do not justify an automatic switch based on estimated width.

**Timing.** With a 30-minute delay on every fifth bin, Duke retained 2,838 pairs and the day model WIS change was −0.01025 [−0.01802, −0.00350]. Brno retained 16,600 pairs and the change was +0.00215 [+0.00047, +0.00361]. This is a sensitivity check. It changes eligibility as well as the values available. It cannot measure real device latency.

## Replay procedure

1. Reuse the seven Brno person splits and the two frozen external checkpoints from [the first comparison](SENSOR_CALIBRATION.md). Recompute both unadjusted arms and verify the pair counts, means, biases and intervals against that report. Test at each local hour and half hour, requiring an available latest pair and at least 18 out of 24 most recent bins per channel.
2. Before issuing, process only earlier results delivered by this time. A delayed observation is also absent from the day summary and two-hour input until it arrives. Each outcome belongs to a single recording, forecast lead and signal. An observation of just one signal can update that signal. Scoring requires both. The first forecast for a lead equals its unadjusted forecast.
3. Learn a bounded linear correction from the original center's signed errors using [six features](rollout_replay.py) and a ridge penalty of 32. Clip standardized predictors and targets at two units in either direction and adjustments at one unit. Translate the two endpoints by the same correction.
4. Keep the ratio of the absolute error to the original distance to the corresponding endpoint, relative to the center as issued. Maintain separate pools for shifted and unchanged predictions. Apply the empirical 90th percentile to both distances with 48 fixed half-normal reference ratios and constrain the multiplier to 0.5–2. See [the plan](PERSONAL_FEEDBACK_PLAN.md) for the exact prior. Never recompute historical errors with later weights. Reset everything at the next recording.
5. For each contrast subtract the comparator within each person and resample whole people 10,000 times with fitted models held fixed. The intervals describe variability across these observed units. Repeated issues overlap. Training uncertainty, reuse of releases, multiple comparisons and possible dependence between Glucdict folders remain. The 13 folders cannot be equated with independent participants. The [associated paper](https://doi.org/10.1371/journal.pone.0307136) describes 12 people. UTC reuses those folders.

## Reproduce

Follow [both data preparation steps](SENSOR_CALIBRATION.md) first. Keep the same private shell session and use fresh output directories. To verify the browser tables and article from the repository, only the last three commands are needed.

```sh
python tools/evidence/personal_feedback_study.py develop "$work/brno" "$work/original" "$work/fit" "$work/update1"
python tools/evidence/personal_feedback_study.py external "$work/duke" "$work/glucdict" "$work/transfer" "$work/update2"
cmp "$work/update1/personal_feedback_develop.json" tools/evidence/personal_feedback_develop.json
cmp "$work/update2/personal_feedback_external.json" tools/evidence/personal_feedback_external.json
python tools/evidence/calibration_assets.py --check
python tools/evidence/calibration_paper.py --check
python -m pytest tests/test_sensor_calibration.py tests/test_personal_feedback.py tests/test_calibration_paper.py
```

All four aggregate files for the two studies reproduced byte for byte on a second run on the same machine. The JavaScript learner uses the same constants and has a numerical comparison to Python at each eligible issue on synthetic traces. This does not establish individual accuracy. A real prospective test would need new independent participants, real arrival timestamps, prespecified device strata and separate evaluation of both channels. Neither simulated outcomes nor the displayed heart anatomy provide independent evidence. No treatment or organ function can be inferred.

## Attribution

[Source credits and modifications](SENSOR_CALIBRATION.md#attribution) and [transfer credits](SENSOR_CALIBRATION.md#transfer-credits) apply to these derived summaries. BUT CGM v1.0.0 and Glucdict v1 use CC BY 4.0. Contains information from BIG IDEAs Lab v1.1.3 made available under the [ODC Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). We replayed ordered arrivals, estimated corrections and reported aggregate forecast errors. No individual trace or local coefficient is distributed.
