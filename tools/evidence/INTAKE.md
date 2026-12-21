# Single starts, multiple intakes

[Plan abf1946](https://github.com/yj-yu/human-worldmodel/blob/abf19466c70b950d7cd2d82fd47464b73e74a0fa/tools/evidence/INTAKE_PROTOCOL.md) · [Frozen fit 40476f7](https://github.com/yj-yu/human-worldmodel/blob/40476f75b1e11c8fb28900c6636ab40f4c9465b1/tools/evidence/intake_fit.json) · [All comparisons](intake_results.json) · [Korean plan](../../docs/35-training-plan.md)

A model trained on single starts produced smaller glucose errors on sequences when it received the logged start times than when it received every gram at the beginning. The comparison matters. **Knowing the later entries added little over using only the first entry.** A distinct duration check did not establish an advantage for reported end times.

## What was learned?

We fitted a linear readout on top of continuous delay states driven by carbohydrate, fat and protein rates, with time of day and the strictly preceding two hours of sensor glucose as context. The readout has 21 coefficients shared across horizons and foods. The inputs do not encode meal identities. Exact transitions handle simultaneous inputs and arbitrarily short parts of a longer intake. Splitting a constant-rate interval does not alter the forecasts. A later intake cannot change earlier outputs.

Each nominal item lasts 15 minutes. This is a convention in the absence of measured rates. The delay states are parallel filters with fixed peak times. They cannot identify absorption rates, insulin release or urinary glucose. A logged intake can represent one of several parts of a meal. No intervention on someone's behavior is observed here.

The Brno fitting set has 831 isolated single-start records, 19,812 eligible target bins and 56 people, with 2–59 starts per person. The largest training totals were 149.1 g carbohydrate, 59.6 g fat and 74.5 g protein, possibly from different meals. Time is relative to the left edge of the first five-minute bin. We retain raw food timestamps within bins. Our first target is the glucose median for the bin ending at +5. There are 24 target bins per start, through +120, with ≥20 observed. Mean absolute error (MAE) weights available bins equally within start, starts equally within person and people equally. The [eligibility rules and equations](INTAKE_PROTOCOL.md) were fixed after counting the sample but before fitting or scoring. Both datasets have been used in prior studies here.

## Held-out sequences

For Brno we refit after excluding every session from each test person. For Duke the 56-person Brno coefficients were frozen. Both analyses require a two-hour prior interval without a food entry. Availability of future entries is retrospective, with no additional CGM after issue. Amounts may only be known after completing a meal.

| Input to the same readout | Brno, 594 starts, 56 people | Duke, 61 starts, 11 people |
|---|---:|---:|
| Logged starts | 15.595 | 17.021 |
| Merge all grams at first start | 16.121 | 17.895 |
| First start only | 15.732 | 17.012 |
| Uniform over full span | 15.914 | 16.944 |
| Point at each nominal midpoint | 15.583 | 17.009 |
| No food, keep history and clock | 16.590 | 17.783 |
| Persist last observation | 19.775 | 20.391 |

Values are MAE in mg/dL on the same 14,143 Brno and 1,464 Duke five-minute targets, respectively. On single starts the logged, no-food and persistence errors were 14.894, 15.517 and 18.128 at Brno and 18.763, 19.560 and 22.519 at Duke (172 starts, 14 people, 4,125 targets). The no-food setting zeroes the input in a model trained at meal starts. Its drift terms can capture typical postmeal changes.

| Logged minus merged | MAE change | 95% refit interval | Improved | Mean absolute forecast shift |
|---|---:|---:|---:|---:|
| Brno | −0.526 | −0.838 to −0.282 | 42/56 | 3.329 |
| Duke | −0.874 | −1.980 to +0.068 | 8/11 | 3.609 |

Intervals are percentiles of 5,000 paired participant resamples. All copies of each evaluated person were excluded from their training in Brno. For Duke we resampled training and evaluation participants independently. The transfer interval includes zero. The study design, prior data exploration and diary errors remain outside the interval.

### Which comparison drives the difference?

| Target bin end (min) | Brno vs merged | Brno vs first only | Duke vs merged | Duke vs first only |
|---|---:|---:|---:|---:|
| 5–30 | −1.001 | −0.036 | −2.330 | +0.020 |
| 35–60 | −0.583 | −0.404 | −1.535 | −0.063 |
| 65–90 | −0.284 | +0.142 | −0.089 | −0.335 |
| 95–120 | −0.223 | −0.242 | +0.456 | +0.412 |

Entries are differences in MAE for logged starts minus the named comparator in mg/dL. For the full two hours the differences vs first only were −0.137 at Brno and +0.008 at Duke. Correct timing can avoid artificially early delivery of later grams. This provides limited evidence that a continuously updated diary improves predictions once another intake actually begins.

- With a second start at or beyond 60 min, the logged-minus-merged change was −0.931 at Brno (259 starts, 55 people) and −0.815 at Duke (36 starts, 11 people). In the first hour these logged forecasts exactly equal the first-only forecasts.
- When a later five-minute bin before +60 supplied ≥10 g carbohydrate, the changes were −0.265 (243 starts, 52 people) and −1.951 (16 starts, **eight people**). The second estimate is particularly unstable.
- Replacing intervals by midpoint impulses shifted predicted paths by only 0.163 and 0.147 mg/dL on average. The order and scale of these effects matter when interpreting a duration parameter.

### Reported clock spans

The Duke logs have incomplete end times. We retained only single-start entries with a common same-day end 5–60 minutes after onset. The earlier [dose audit](DOSE.md) explains the bare clock fields. These records do not reveal when each bite was taken.

| Earlier two hours | People | Starts | Reported duration | Fixed 15 min | Reported midpoint |
|---|---:|---:|---:|---:|---:|
| No food logged | 7 | 65 | 21.545 | 21.366 | 21.527 |
| Prior entries allowed | 8 | 90 | 22.524 | 22.437 | 22.513 |

MAE in mg/dL. Both samples are small, selected and overlapping. These estimates give no basis for advice about eating speed. In particular the study does not compare eating a single box of snacks at different rates.

## Meal duration in human studies

These studies help separate a timestamp from a physiological intervention. We used their reports for context. The fitted coefficients and all scoring data come from the two public diaries.

| Setting | What varied and what was observed |
|---|---|
| [Liu et al.](https://doi.org/10.1007/s00394-026-04051-2), 33 adults | Natural eating rates for a mixed meal with fixed carbohydrate. The slower group had higher insulin and C-peptide responses. The overall glucose difference was inconclusive. |
| [Imai et al.](https://doi.org/10.3390/nu15051174), 18 women | With vegetables first, the 20 min condition had lower glucose at 30 min than the 10 min condition. The overall comparison was less clear. A third arm changed the order. |
| [Saito et al.](https://doi.org/10.3390/nu12092767), 19 women | Glucose excursions were larger on the 10 min day. Dishes were mixed in the fast arm. The 20 min arm served vegetables, main course and starch in sequence. |
| [Kamiko et al.](https://doi.org/10.14740/jocmr2686w), 10 people with type 2 diabetes | Liquid formula over 5 then 20 min on successive days. The order was fixed. Overall glucose area differences were inconclusive. |
| [Heine et al.](https://doi.org/10.2337/diacare.6.5.441), 6 participants, abstract | The rise after 75 g glucose came earlier for a 1 min drink. At 120 min blood glucose was higher after drinking over 10 min. |
| [Sobki et al.](https://doi.org/10.1016/j.clinbiochem.2009.11.017), 24 volunteers, abstract | Randomized occasions for normal and slow breakfast intake. The slow condition had higher glucose and ghrelin. |

Food order, liquid versus solid form, observation horizon, treatment group and choice of outcome can all change the comparison. A diary interval contains no direct record of bites or oral processing. Faster simulated delivery can move the forecast even if its absolute error increases. Our uptake features cannot establish an individual's eating-rate effect.

## Reproduction

Read the source terms below. Use Python 3.12 in an isolated environment. Keep raw files outside the checkout. Existing verified Brno and Duke directories from [the rollout experiment](ROLLOUT.md) can be reused. The optional download step reuses its checked readers and only needs to run once.

```sh
python -m pip install numpy==2.5.5 scipy==1.18.1 pandas==3.1.2 pytest
export OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OMP_NUM_THREADS=1
umask 077
work="$(mktemp -d)"
PYTHONPATH=tools/evidence python -c 'import rollout_data as d,sys; d.brno(sys.argv[1], True); d.external(sys.argv[2], True)' "$work/brno" "$work/duke"
python tools/evidence/intake_fit.py "$work/brno" --check
python tools/evidence/intake_score.py "$work/brno" "$work/duke" --check
python tools/evidence/intake_check.py "$work/brno" "$work/duke"
python -m pytest tests/test_intake.py
```

The fit and scoring scripts write JSON when run without `--check`. Scoring verifies the published fit digest. Byte-level reproduction can depend on the numerical library. The separate [verification](intake_check.py) used direct integrated impulse responses, augmented least squares and an independent Cholesky bootstrap on the same selected episodes. All 148,944 non-persistence outputs agreed within 2.2 × 10⁻¹³ mg/dL and both refit intervals agreed at displayed precision. There were no timing-prefix or per-filter accounting failures.

## Credit

- Šaclová, Nemcova, Goldschmidt, Kralik, Chlíbková, Smital, Smisek and Hubálek. [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Cho, Kim, Bent and Dunn. [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet. [Open Data Commons Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/).

We aligned glucose and food logs, selected windows, fitted the model and produced aggregates. No source rows, keys or dates are included in public outputs. No endorsement is implied.
