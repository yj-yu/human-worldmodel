# How long has the activity been going on?

**Fifteen minutes ahead, elapsed time improved the probability forecast without improving the most likely choice.** On the 2025 American Time Use Survey (ATUS), mean log loss fell from 0.39116 to 0.38407 nats per origin. Top-one accuracy moved from 89.912% to 89.908%. A person doing the same thing 15 minutes later accounts for most of that accuracy. The elapsed model got the next class right at only **1.33% of actual changes**.

[Evaluation plan](TIME_USE_PROTOCOL.md) · [Aggregate results](time_use_results.json) · [Data reader](time_use_data.py) · [Fit](time_use_model.py) · [Evaluation](time_use_study.py)

## How to read a probability

Consider two people eating at home at 12:15 on a weekday. Without elapsed time, the fitted probability of still being in the eating or drinking class at 12:30 is 43.7%. With less than 15 minutes elapsed it is 63.8%. With 15–29 minutes elapsed it is 32.9%. These are fitted examples. The model can put higher continuation probability on long-running episodes again, since people whose meals lasted that long are a selected group. An activity may also end and resume between observations.

## Evidence

We joined the respondent, roster and activity files of the U.S. Bureau of Labor Statistics using the respondent's line number for age. Every eligible diary covered the entire survey day from 04:00. We used the positive final weight, normalized to mean one in each release. No public microdata or participant keys are included here.

| Release | Respondents | Eligible complete adult diaries | Forecast origins | Use |
| --- | ---: | ---: | ---: | --- |
| [2022](https://www.bls.gov/tus/data/datafiles-2022.htm) | 8,136 | 7,970 | 757,150 | Fit |
| [2023](https://www.bls.gov/tus/data/datafiles-2023.htm) | 8,548 | 8,382 | 796,290 | Fit |
| [2024](https://www.bls.gov/tus/data/datafiles-2024.htm) | 7,669 | 7,509 | 713,355 | Fit |
| [2025](https://www.bls.gov/tus/data/datafiles-2025.htm) | 6,146 | 6,028 | 572,660 | Held out |

The [2025 fieldwork interruption](https://www.bls.gov/tus/notices/2026/october2025shutdown.htm) leaves September 30 through November 11 unobserved. Results describe the available diaries. The consecutive survey years are repeated cross sections. They provide neither follow-up days for the same subject nor paired biological measurements.

The [activity lexicon](https://www.bls.gov/tus/lexicons/lexiconnoex2025.pdf) defines the categories. Sleep has no location, per the [interview dictionary](https://www.bls.gov/tus/dictionaries/atusintcodebk25.pdf). The five waking classes require home or yard. Other includes time away, private care, caregiving and unclassified reports. Both origin and destination can be Other. Only primary activities count. All seven classes are broad and some represent only a loose match to an action available in the apartment.

## Test results

At the same 95 origins in every diary we compare a forecast using the weekday or weekend and clock, one using only current class, and one using both. The last model also fits the chance of changing class as a function of elapsed time. It keeps the relative probabilities of destinations conditional on a change fixed. It cannot learn a different destination preference from elapsed time alone.

| Information at the origin | Log loss ↓ | Brier score ↓ | Top-one accuracy | Mean predicted change | Accuracy on changes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Clock and day type | 1.12168 | 0.54074 | 59.676% | 53.95% | 28.43% |
| Current class | 0.43493 | 0.17846 | 89.912% | 9.77% | 0% |
| Clock, day type and class | 0.39116 | 0.17025 | 89.912% | 9.78% | 0% |
| Plus elapsed time | 0.38407 | 0.16751 | 89.908% | 9.85% | 1.33% |

A change occurred at 10.09% of weighted origins. Clock alone gets more top choices right on that minority of observations at the cost of an implausibly high overall change rate. Which observations change is unknown when making a forecast. The Brier score sums the seven squared probability errors. All comparisons below subtract the model with clock, day type and class.

- **Primary contrast** −0.00709 nats, a relative reduction of 1.81%. The paired 95% interval was [−0.00759, −0.00659] from 10,000 resamples of entire diaries, with their weights retained. This is a fixed-fit sensitivity interval. It omits survey-design variance and uncertainty in fitting.
- **Awake at home in the five covered classes** −0.00833 nats. **Origins and targets shifted seven minutes later** −0.00647 nats. We kept the same fitted table and used the preceding quarter-hour cell. These checks met the [predeclared decision rule](TIME_USE_PROTOCOL.md#measurements-and-decision).
- **Changes** −0.06269 nats. **Unchanged** −0.00086 nats. Because the relative destination mix is fixed, the entire log loss gain comes from forecasting the chance of a switch.

| Origin | Unweighted origins | Weighted change rate | Log loss difference |
| --- | ---: | ---: | ---: |
| Eating or drinking | 20,309 | 45.80% | −0.03549 |
| Exercise or recreation | 1,870 | 27.42% | −0.02020 |
| Other | 163,059 | 8.62% | −0.01312 |
| Household activities | 52,940 | 25.10% | −0.01283 |
| Work or education | 16,630 | 9.62% | −0.00233 |
| Leisure and socializing | 107,832 | 12.52% | −0.00182 |
| Sleep | 210,020 | 3.40% | −0.00082 |

These are descriptive strata. Only 488 held-out respondents had an exercise or recreation origin. Self-reported times can be rounded. The shifted check still uses the same retrospective diaries. Generalization to other countries, specific rooms, a particular person or a game policy remains untested.

## Reproduce

Use Python with NumPy in the repository's development environment. Supply a directory outside the checkout for the public archives.

```bash
python tools/evidence/time_use_study.py /tmp/hwm-atus --download > /tmp/time-use.json
python tools/evidence/time_use_browser.py /tmp/hwm-atus
python -m pytest -q tests/test_time_use.py
```

Omit `--download` for an offline rerun. The reader checks twelve archive digests before use. The estimator sees only weighted contingency tables from 2022–24. The held-out year is read after fitting. The [protocol](TIME_USE_PROTOCOL.md) gives all smoother strengths, the age buckets, the resampling seed and the limits on interpretation.

The [optional apartment setting](../atlas/HOME.md#optional-activity-forecast) uses a 75,367-byte script of aggregate tables. The browser check above refits the training years, compares the file byte for byte and tests the Node implementation against NumPy in every combination of origin class, clock slot, day type and elapsed bucket. The maximum absolute probability error for the original model was below 0.000023. The file also includes the optional [previous activity model](DESTINATION.md). The maximum error across 39,900 supported histories was 0.000061 or less for six-way probabilities and below 0.000034 for the full distribution. Another 23,940 censored, missing or equal-prior combinations must match the default exactly. Use `--write` on the browser command to regenerate the tables. No survey files, game histories or prompts are sent by this control.

## Follow-up on conditional destinations

[The follow-up](DESTINATION.md) holds the switch forecast fixed and compares the other six classes on changes. It uses two earlier release years as a separate retrospective test and reports when knowledge of the previous class hurts.

## Original proposal

A strong result on log loss can hide poor prediction of the actual next action. A follow-up should lock a new release before comparing destination models that include the previous **different** activity, a coarser clock and a control for rounded reports. Score the switch probability, the conditional destination likelihood and calibration separately. Compare with a clock-only choice among changes as well as persistence overall. To test a real home controller, collect consented longitudinal observations of available actions and reasons for interruptions. The survey cannot answer that question.
