# What does a wrist sensor remember when pulse is missing?

## Question and prior information

Fit a single recurrent model of four quantities, one transition every five minutes. If we hide the most recent 30 minutes of **pulse** and let the model see the two other wrist signals, does its 15-minute pulse forecast improve when tested on recordings made in a different setting?

This project plan precedes training and comparing forecast errors. It has no registry entry. We have examined the channel formats and summaries of glucose, pulse and food logs in earlier work. [Bent et al.](https://doi.org/10.1038/s41746-021-00465-w) studied contemporaneous glucose using smartwatch features. [Donmez & Mansour](https://doi.org/10.1088/1873-4030/aec5fa) report participant-level performance for 30-minute glycemic categories. Here the forecast consists of a future sequence and the primary endpoint is wrist pulse in a second population. We will report negative findings. A clock-matched result cannot validate the causal effect of changing a meal or the physiology of a whole body.

## Two settings

- Develop on [Cho, Kim, Bent & Dunn, BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44). Use the same 15 IDs with named meal columns as [our earlier analysis](ROLLOUT_PROTOCOL.md). Reuse the glucose span, meal start bins, dose limits, glucose rules and wrist pulse extraction there. Do not supply activity labels. Use only EDA and TEMP as new streams.
- Test the frozen fit on [Amin, Wickramasuriya & Faghih, Wearable Exam Stress 1.0.0](https://doi.org/10.13026/kvkb-aj90). Use only HR, TEMP and EDA in each of 30 recordings. No grades, accelerometry, task labels or demographics. Convert E4 file offsets on their shifted Unix clock by the per-channel sampling frequency. Never join different exam sessions as one time series. Use all eligible recorded time, including time outside a nominal exam. Do not infer stress, performance or local dates.
- Both PhysioNet releases use [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Verify release checksums. Keep all individual inputs, model states and predictions outside Git. Release only aggregate summaries, procedures and group weights.

## Inputs, targets and time

Use half-open 300-second bins aligned to each recorded clock. Assign tied timestamps to the same bin, preserving every exported row. Summarize by the median of finite measurements within the following processing bounds.

| Signal | Unit | Accepted | Minimum count / bin | Center | Scale |
| --- | --- | --- | ---: | ---: | ---: |
| Interstitial glucose | mg/dL | 40–400 | 1 | 110 | 25 |
| Pulse from wrist PPG | bpm | 35–220 | 90 | 75 | 18 |
| Wrist temperature | °C | 15–45 | 360 | 32 | 3 |
| Conductance | µS | 0–100 | 360 | 0.6 | 0.8 |

Transform the conductance median by log(1+x) before centering and scaling. Preserve zeros. Bounds are data checks, not clinical ranges. There is no retrospective smoothing or interpolation across bins. Gaps in the history remain gaps. Contact, device wear, movement, room conditions, clock errors and device-specific processing may affect all wrist signals. Optical pulse is a device output, not an ECG reference. Wrist temperature is local. Conductance does not measure sweat volume.

At issue time `t` take the preceding 60 minutes (12 bins). A forecast at `+h` targets the median in `[t+h−5, t+h)`. For **every 15-minute boundary** require all three wrist signals in each history bin. For each endpoint (+15, +30 and +60), require the observed target wrist signals in that bin. Use eligibility before masking. Primary eligibility needs only +15, with no selection on availability of subsequent endpoints. The two-hour window need not fit within a recording for +15. For the primary comparison:

1. Both forecasts see pulse only during the first half of the history. The newest available pulse summarizes `[t−35,t−30)`. Hide all glucose and diary inputs.
2. **Skin** also sees all twelve past bins of temperature and conductance. **Masked** sees neither skin channel. Keep trained weights, clock omissions, warm-up length and target bins identical.
3. Neither branch gets any future observations. No time of day or identity is available. The recurrence still produces 12 forecast steps even if only the first three can be scored.
4. Compare each with repeating the latest disclosed pulse until the target. Report, without model selection, temperature only, conductance only, skin restricted to the first half, skin restricted to the second half, and the same comparison with pulse available throughout. All use the same eligible windows. Check a separately fitted control where temperature and conductance inputs are always hidden while retaining all four loss terms.

## Training decisions

Train at every 15-minute boundary within the Duke recording with all four signals in the last history bin, at least six valid per channel in each of the preceding hour and the following hour, and valid pulse in the bin ending at −30 minutes. Loss uses available targets only. For these supervised windows the full next hour must fit. Balance training participants by sampling each equally within a batch. Use the same splits for main and control fits. Split the sorted eligible IDs round-robin into five groups. Hold out each group in turn. Also fit on all Duke IDs for transfer.

- A single 24-unit gated recurrent unit (GRU) reads the four latest disclosed, standardized levels, their fresh flags and ages capped at 12 bins. A never-seen channel starts at its center with maximum age. Read available meals as a start flag, three truncated, scaled doses and two availability flags. Each step consumes that bin's diary entries. While encoding, it may also read that bin's sensors. During prediction, carry forward only the most recent **disclosed** levels with growing ages. The hidden state advances. No predicted value is fed back as an actual measurement.
- A linear readout of hidden state plus the latest disclosed levels produces four standardized predictions in each future bin. Clip to the input bounds only for reported values. Average two fits (seeds 1221 and 1222) in standardized space before clipping and converting. Record pre-clip excursions in aggregate. Check a second fit with both skin inputs hidden in every training window, with the same initialization, labels and masks.
- For each example, independently show or hide all glucose history and all meal logs with probability 1/2 each. Hide either zero or six latest pulse bins equiprobably. Give both skin histories in 40%, neither in 40%, temperature alone in 10% and conductance alone in 10%. When shown, source gaps still apply. The separately trained control always sees neither skin signal. Sampling does not depend on target values.
- Minimize the equally weighted mean of four per-example, per-signal smooth L1 losses (unit transition in scaled space). Use AdamW, learning rate 0.003, weight decay 0.001, global gradient norm cap 1, 800 updates with batches of 100 (equal per-participant selection in expectation). No tuning using held people, intermediate checkpoints, exam data or future bin availability.

## Primary estimate and diagnostic comparisons

Freeze the full Duke weights before evaluating the exam test. **Primary** is the mean paired change in absolute error for +15 minute pulse, Skin minus Masked, in the second study. Negative favors Skin. Within person, average the errors within each exam, then across available exams equally. Average people equally. Report numbers of people, sessions and origins, participants improving, range on omitting one person, and a paired 95% percentile interval from resampling people 10,000 times with replacement (NumPy default_rng seed 122112). The interval is conditional on the trained models. No independent-window standard errors. It omits training variation. If fewer than five people contribute, describe feasibility only. With ten participants and shared equipment a result can be fragile.

Other comparisons are exploratory. Report the corresponding held-person Duke result with its weights refitted within training groups, per-horizon errors for all three wrist signals, and hold-last baselines where applicable. On Duke also require complete glucose history and the target glucose to test +15, +30, +60 minute glucose forecasts with full recent glucose and pulse, with or without the skin channels. Compare giving the recorded meal log versus making all meal logs unavailable, separately in windows with a meal start in the first 15 future minutes. A later meal log is a retrospective stand-in for an advance plan. No part of these analyses estimates a randomized intervention. Report any deviation and the reason.
