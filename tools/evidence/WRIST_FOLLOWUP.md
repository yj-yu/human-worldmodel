# Does the extra reading still help in a third setting?

[Compare the recordings](https://yj-yu.github.io/human-worldmodel/#world/wrist-replication) · [Try the diary comparison](https://yj-yu.github.io/human-worldmodel/#world/future-log) · [Initial study](WRIST.md) · [Follow-up plan](WRIST_FOLLOWUP_PLAN.md) · [All estimates](wrist_followup.json)

## A second transfer of the same weights

The first transfer found a temperature-only improvement in all 10 students, despite no clear benefit from both skin channels together. We asked one replication question about **temperature alone** on a previously unscored collection of wrist recordings. With the last 30 minutes of pulse hidden, does showing temperature reduce error in the pulse forecast for the five-minute bin ending 15 minutes from now?

In [PhysioCGM v1](https://doi.org/10.6084/m9.figshare.28136294.v1), the estimated gain was small and uncertain. The two forecasts differed by **1.265 bpm** on average in absolute value. The corresponding difference in mean absolute error was **−0.082 bpm**, with a 95% interval of **−0.192 to +0.049**. Eight out of ten participants had lower error. The estimate stayed negative when leaving out any one person, from −0.136 to −0.048. The interval includes an increase in error. These data do not establish a transferable benefit, or equality.

| Pulse MAE in bpm | Recordings | Origins | Temperature | Both masked | Both supplied | Conductance | Last pulse | Temperature minus masked, 95% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **+15 min** | **190** | **11,773** | **8.489** | **8.571** | 8.616 | 8.666 | 10.198 | **−0.082 [−0.192, +0.049]** |
| +30 min | 189 | 11,582 | 8.833 | 8.910 | 8.972 | 8.991 | 10.497 | −0.077 [−0.208, +0.065] |
| +60 min | 186 | 11,207 | 9.420 | 9.475 | 9.511 | 9.526 | 11.113 | −0.055 [−0.174, +0.110] |

The same ten people contribute at every horizon. We average absolute errors over origins in each recording, then equally across recordings within a person, then across people. Paired 95% percentile intervals resample people 10,000 times with the network fixed. Origins overlap. The grouping matters because recording lengths vary. Averaging all +15 origins directly within each person gives −0.096 [−0.210, +0.035]. The separate control trained without skin channels gave 8.599 bpm. With recent pulse available the +15 MAE was 7.475 hiding both channels and 7.641 showing both.

[Quamer et al.](https://doi.org/10.1038/s41597-025-06090-6) describe ten people with type 1 diabetes. We used three wrist channels only. No individual identity, dates, glucose readings, treatment data or diary went into inference. We used the [original E4 time and quality rules](WRIST_PROTOCOL.md) at the exported offsets within each recording. One implementation adjustment allowed long recordings. The exam parser's one-day guard became 18 days for these files. Seventeen recordings spanned more than one day. Seven of 201 had an unusable channel, including one empty pulse export. Four more were too short. The reader excluded 26,577 conductance samples outside processing bounds.

## A sensitivity to the level of the signal

A median temperature outside 30–40 °C in any of the last six five-minute bins marked a subgroup for a sensitivity check. This rule uses information available at issue. Each cell below is a paired change in +15 pulse MAE, temperature minus masked, followed by people and origins. Negative favors temperature.

| Setting | All | All six medians within limits | At least one outside |
| --- | ---: | ---: | ---: |
| Duke held out by person | +0.116 · 15 / 8,789 | −0.062 · 15 / 7,721 | +0.391 · 14 / 1,068 |
| Exam recordings | −1.000 · 10 / 358 | +0.294 · 9 / 126 | −2.215 · 10 / 232 |
| PhysioCGM | −0.082 · 10 / 11,773 | −0.057 · 10 / 11,182 | −0.958 · 10 / 591 |

Reweighting within each column changes the contributing people and recordings. An overall effect cannot be reconstructed by multiplying the subgroup means by their origin counts. For the exam data, the two subgroup intervals were [−0.133, +0.746] and [−2.950, −1.513]. For PhysioCGM they were [−0.163, +0.065] and [−1.568, −0.351]. The pattern differs at Duke.

We borrowed amplitude limits from [Kleckner et al., Table I](https://doi.org/10.1109/TBME.2017.2758643). Their sensor, subjects and quality algorithm differed. This check omits slopes, transition rules and high-frequency data. Neither a passing nor a failing median classifies contact. Additional analyses in [the results](wrist_followup.json) require conductance medians of 0.05–60 µS as well. The check that also uses the target bin is retrospective and unavailable when forecasting.

Replacing the temperature history with its final value gave MAE of 8.483 bpm in PhysioCGM and 15.497 in exam recordings. Reversing the history gave 8.568 and 16.639. Holding it at 32 °C gave 8.852 and 16.415. These perturbations test dependence on the input. The actual person's temperature is unchanged. None of the replacements required clipping. These analyses are exploratory, without adjustment for multiple comparisons.

### Sensor context and studies screened out

[Sinichi et al.](https://doi.org/10.1111/psyp.70004) compared optical devices to ECG during several movement conditions. Their research wristband was a successor to the E4. [Liu et al.](https://doi.org/10.3390/bioengineering13111388) examined motion artifacts in electrodermal signals using a wrist acceleration proxy in a transfer study. Neither provides a contact reference for our participants. The shorter [stress and exercise protocols](https://doi.org/10.1038/s41597-025-04845-9) were unsuitable for the two-hour clock. We screened the [MEFAR](https://doi.org/10.1016/j.dib.2023.109896) and [BIOSTRESS](https://doi.org/10.1016/j.dib.2023.109297) descriptions. We could not obtain the source bundles during review. We report no estimates from those studies.

## A separate question about food

The earlier meal analysis changed both past and future diary access and used different samples by horizon. We kept **exactly 449 origins from 14 people** across all three horizons at Duke. All have full prior sensor histories and all four measured signals at each target. At least one meal started in the first 15 minutes. Another start followed the first 15 minutes in 69 origins. Quantity information was incomplete in 51. No observations from the evaluated person entered the corresponding fold's training.

| Information supplied | +15 | +30 | +60 |
| --- | ---: | ---: | ---: |
| All entries | 7.435 | 13.359 | 19.313 |
| Same past, unknown future | 6.748 | 13.384 | 23.120 |
| Same past, explicitly empty future | 6.821 | 13.382 | 23.428 |
| Same past, future starts only | 6.885 | 12.858 | 21.366 |
| Same past, first 15 min then empty | 7.435 | 13.336 | 19.451 |
| Entire diary hidden | 6.856 | 13.436 | 23.145 |
| Repeat latest glucose | 6.611 | 13.458 | 24.350 |

Values are participant-balanced glucose MAE in mg/dL. Compared with hiding the future alone, revealing the recorded plan increased error at +15 by **0.687 [0.364, 1.034]** and reduced it at +60 by **3.807 [2.010, 5.413]**. The +30 difference was −0.025 [−1.029, +0.952]. The within-person change in this contrast between +15 and +60 was −4.494 [−6.047, −2.763]. The direction switched while the people, issue times, prior food and sensors stayed fixed. At +60, making quantities available as well as starts changed error by −2.053 [−3.278, −0.690].

This was a post hoc test. During training we hid or showed an entire two-hour diary, so partial disclosure can be unfamiliar to the model. Diaries are retrospective. A future entry may depend on a later measurement. This is an information experiment and does not justify changing a meal. We then [learned how much of the forecast difference to retain at each time](MEAL_CLOCK.md) and transferred those weights to another cohort.

## Audit and reproduction

The [plan](https://github.com/yj-yu/human-worldmodel/commit/f22083d751cf025e6c8e6a49abeaa5d33581f117) followed the original result. The [scoring code](https://github.com/yj-yu/human-worldmodel/commit/494d720) preceded the [reported comparison](https://github.com/yj-yu/human-worldmodel/commit/a179f093e301ae19859cc336451f459a4be56593). This was a public project plan without independent registration. All inference used [Duke weights fixed earlier](https://github.com/yj-yu/human-worldmodel/commit/89551db37ee1381b1786cb14463e3d0e8139f74e). Intervals omit training and device uncertainty.

Follow [the initial reproduction steps](WRIST.md#reproduce), keeping the same private directory and one-thread settings. Review the [PhysioCGM v1](https://doi.org/10.6084/m9.figshare.28136294.v1) release under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The Duke and exam sources and ODC-By 1.0 attribution are listed in [the original report](WRIST.md#data-and-credits). This project aligned and aggregated data from the three releases and computed new forecasts.

```bash
python tools/evidence/physio_wrist.py "$work/physiocgm" --download --jobs 3 --check
python tools/evidence/physio_wrist_data.py "$work/physiocgm" "$work/windows"
python tools/evidence/wrist_followup.py "$work/windows" --check
python tools/evidence/wrist_followup_check.py "$work/windows"
python -m pytest tests/test_physio_wrist.py tests/test_wrist*.py
```

The local cache contains selected HR, TEMP and EDA streams and the ends of ten ZIP files for directory validation. The reader uses HTTP byte ranges. The reader checks archive lengths, central directories, member sizes, CRCs and [a combined digest of the selected streams](physio_wrist.json). This cannot verify the unseen parts of the archives. Omit `--download` to recheck the local cache. Keep all records and participant predictions outside Git.

The [independent check](wrist_followup_check.py) reruns the six meal policies in PyTorch, including the within-person difference. For PhysioCGM, Node replayed four disclosure options on 11,776 histories eligible for at least one horizon. All 2,260,992 scalar predictions agreed with NumPy to within 2.85 × 10⁻¹⁴. Agreement verifies implementation, without validating a medical use.
