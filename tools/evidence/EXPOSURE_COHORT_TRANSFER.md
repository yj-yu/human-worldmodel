# Learning response spread changed two target rates in the same direction and their errors in opposite directions

[Plan](EXPOSURE_COHORT_TRANSFER_PLAN.md) · [Forecast commit](https://github.com/yj-yu/human-worldmodel/commit/ddeeac5cb9320ecc4b73682a1f1c7f4d99233de0) · [Reported summaries](cohort_transfer_outcomes.json) · [Scores](cohort_transfer_score.json) · [Post hoc analysis](cohort_transfer_cases.json)

## What happened on the two preselected comparisons

C applies a transferred mean correction from SAFE-PAK. W keeps its center
and uses the learned residual SD. In both, every out-of-range synthetic
profile reverts to M, the uncorrected turnover model with a 0.60 pp SD.
W increased both target rates. It reduced absolute error in the fixed
combination study by **2.08 percentage points** and increased it by
**6.42 points** in the Italian study. The signs held under both rounding
and the specified common-population perturbation. Neither model predicted
both rates closely.

| Empagliflozin cohort | Reported | M | C | W | R | E |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fixed combination, China, 6 months, HbA1c <7% | 58.9% | 37.95% | 41.31% | 43.40% | 40.08% | 43.27% |
| Italy, policy, 9 months, HbA1c <6.5% in caption | 16.5% | 27.09% | 20.00% | 26.41% | 34.43% | 26.43% |
| Mean absolute error over two endpoints (pp) | — | 15.77 | 10.54 | 12.71 | 18.37 | 12.78 |

R changes only the M scale and E averages W and M distributions. Both were
fixed before scoring. Adding 0.60 pp noise to the unchanged baseline
gives 19.45% and 12.26%. That simple benchmark even beats W in Italy.
The two studies used different thresholds, regimens, populations and
observation rules. Their descriptive average is not a population estimate.
These public papers cannot establish prospective accuracy, accuracy for
any one person, a causal mechanism, or differences attributable to ancestry.

### Can another patient mix change the result?

We preserved every matched margin and allowed candidate weights to
vary within D(q‖w) ≤0.05 nats. Negative values mean lower absolute
error for the first model. A rank reversal uses the **same** weights
for both forecasts.

| Setting | First vs second | Difference in absolute error (pp) | Within 0.05 | Post hoc minimum D for equal errors |
| --- | --- | ---: | --- | ---: |
| Fixed combination | W vs C | −2.08 | W closer | 0.19720 |
| Fixed combination | W vs M | −5.45 | W closer | 0.07601 |
| Fixed combination | C vs M | −3.37 | Either can win | 0.02845 |
| Italy | W vs C | +6.42 | C closer | 0.14798 |
| Italy | W vs M | −0.68 | Either can win | 0.00229 |
| Italy | C vs M | −7.10 | C closer | 0.28454 |

The last column uses the printed observation y. For forecast vectors u
and v on the synthetic support, equal errors require either E(u − v) = 0
or E((u + v)/2 − y) = 0. Add one constraint at a time, minimize relative
entropy, and keep the smaller value. For moment matrix A centered at
the new targets, feasible p satisfies pA = 0. The log-partition lower
bound −log E_w exp(Aθ) agrees with the attained divergence to within
5 × 10⁻⁸. In Italy, W ≥ C for every generated profile. Putting all
mass where they coincide would cost at least −log(0.35235) ≈ 1.043 nats.
The midpoint tie costs less. The radius is an assumption. These bounds
have no statistical confidence level and depend on the candidate pool.

## Error analysis after scoring

**Why broadening helped in only one setting.** For a normal distribution
centered above a cutoff, increasing SD increases the chance of falling
below it. Below the cutoff it does the reverse. After integrating treatment
histories and then summing by profile, W gained 2.69 and lost 0.61 pp
in China. In Italy the lowest in-range corrected center over all
profile and treatment combinations was 6.622%, above 6.5%. W increased
every in-range rate. The 35.23% of synthetic profiles outside the training
box already contributed **17.11 pp** to both forecasts, exceeding
the reported 16.5% before any in-range contribution. Under these weights,
changing only the in-range model cannot resolve the error.

**One global shift fails.** Translating every W outcome to reproduce
58.9% would require −0.657 pp and give a median change of −1.631 pp,
against a reported −1.10. Matching that median instead gives 46.56%.
In Italy a +0.335 pp shift to fit 16.5% leaves a mean change of only
−0.032 pp against −0.4. These use the answers for diagnosis only.
The underlying visits and denominators need not be identical.

**The visit matters.** In [Ke et al.](https://doi.org/10.1111/1753-0407.70273)
section 3.2 the authors report 58.07% among 1,438 at three months (W 37.36%).
At six months they report 58.9% in the 1,719-person FAS after carrying
observations forward, 704/1,164 = 60.48% among observed cases and
494/810 = 60.99% per protocol. The non-imputed line in Figure 2A is
near 41%, consistent with 704/1,719. The caption and methods specify
<7% while the vertical axis and Figure 4 mention >7%. We follow the
text and retain both subgroup orientations in the score. If the axis
is literal, its complement includes ties at 7%.

* The rounded 20.2% at baseline and 58.9% at six months, 717 gains and
  53 losses jointly imply 348 and 1,012 successes under a common FAS.
  Counts reconstructed from the two regimen groups and from BMI groups
  including 17 with missing BMI independently sum to 1,012. These are
  deductions conditional on denominators. The main score uses 58.9%.
* Under that reconstruction 308 of 555 missing six-month outcomes
  contributed successes via carry-forward. Vary the missing count
  freely and the overall observed proportion could be 40.95–73.24%.
  With 24 or fewer missing successes C would be closer than W. With
  25 or more W would be closer. This does not determine the unobserved
  measurements.
* Table S3 reports 1,529 of 1,719 starting two tablets daily. At six
  months Table 2 records continued use in 1,413, concurrent insulin
  in 268/1,411 and other medication in 1,004/1,410. The model omits
  these changes. Even the locked all-new scenario gives W = 50.57%.
  Switching the glucose baseline gives 44.84%, a new seed gives 43.47%.
* Median FPG changes in Table S2 were −30.63 and −32.79 mg/dL in
  1,473 and 1,276 pairs. The corresponding model medians were −24.51
  and −27.14 mg/dL. HbA1c median changes at those visits were −1.20
  and −1.10 pp compared with W predictions −0.764 and −0.975.

**Subgroup failure.** Under the paper's textual definition, age <60
minus ≥60 gave +10.50 pp, versus M −8.97, C +1.86 and W −1.31.
BMI <24 minus ≥28 gave −13.23 pp versus W +0.07. The study did not
supply comparable sex-specific rates. For starting HbA1c <8.5% versus
≥8.5%, the reported rates are 61.64% and 49.49%. W gives 63.54% and
20.31%. Do not learn a threshold coefficient from this discrepancy.
Under a common denominator these displayed rates and the overall
percentage would require at least 77.0% in the lower band (76.996%
before rounding). Even allowing two ranks of slack, Table 1's upper
quartile of 9.90% would put at most 75.16% below 8.5%. The inconsistency
could reflect different analysis subsets, a cutoff or a reporting issue.
We cannot tell which. We preserved the original summaries.

**Italy.** [Fadini et al.](https://doi.org/10.1111/dom.70151) Figure 1C
gives 16.5% for the treatment policy estimand and 1F gives 14.2% for
the trial product estimand. These are estimates. Neither the matched
207 nor the 71 shown for month 9 in 1A supplies an established raw
binomial denominator for 1C. The caption uses < and text uses ≤.
Moving the cutoff by ±0.05 pp gives W = 24.84–28.02%. Table 1 gives
7.7% at baseline for empagliflozin. The figure uses a common 7.6%.
Panel 1B gives a mean change of −0.4 pp, close to C and W (−0.366).
Using reported initial and final 25 mg shares (23.4%, 31.4%) as two
separate, independent fixed-amount mixtures yields 26.91% and 27.08%.
Neither reconstructs actual switches. No comparable FPG change was identified.

## Descriptive and secondary studies

* [Guo et al., EARLY](https://doi.org/10.1001/jamanetworkopen.2024.16786).
  The rounded headline change was visible during study selection.
  In Supplement 2 eTable 4 the adjusted 16-week HbA1c change was
  −1.45 pp (SE 0.21), compared with W −0.621. The unadjusted change
  in eTable 5 was −1.32, and eTable 6 reports −1.44 in 107 completers.
  The paper gives <7% for 96/136 and <6.5% for 75/136. W gives
  39.80% and 23.54%. The FPG error was much smaller in relation
  to the reported fall (−22.36 vs −23.60 mg/dL). Figure 3 gives
  between-treatment differences, not absolute subgroup changes.
* [Terauchi et al., Japan](https://doi.org/10.1007/s13300-019-0604-8).
  The adjusted 52-week mean HbA1c changes were −0.55 and −0.77 pp.
  The 25 minus 10 mg contrast was −0.22. C on the separate arms gave
  +0.148. Applying both protocols to the **same profiles** gave −0.095
  across all five methods. The common additive corrections cancel.
  The FPG contrast was −3.50 vs −3.69 mg/dL predicted. The
  [registry](https://clinicaltrials.gov/study/NCT02589626) agrees on
  HbA1c means but labels 0.15 and 0.14 as SD. The article calls them
  SE. Neither is used to estimate individual variation here. The small
  arms, co-therapy, adjusted estimates and secondary endpoint preclude
  a dosing inference.

These checks motivate paired baseline and visit data with known
measurement precision, prior use, co-treatments, follow-up and attrition.
Future training should hold out whole studies, learn response distributions
only where support is sufficient and evaluate all prespecified subgroups
as well as overall rates. No observed destination endpoint was used
to update the demo's prediction weights.

## Reproduction and attribution

```sh
export OPENBLAS_NUM_THREADS=1
python -m tools.evidence.cohort_transfer
python -m tools.evidence.cohort_transfer_score
python -m tools.evidence.cohort_transfer_cases
python -m pytest -q tests/test_cohort_transfer*.py
```

These commands use archived aggregate summaries. To independently
check the [reader](cohort_transfer_outcomes.py), obtain the four Europe
PMC XML files as in the [plan](EXPOSURE_COHORT_TRANSFER_PLAN.md),
the listed [supplement and figure files](cohort_transfer_outcomes.json)
from the corresponding PMC article directories and the ClinicalTrials.gov
v2 study JSON for NCT02589626. Keep the original names and save the
registry file as `NCT02589626.json`. Then run
`python -m tools.evidence.cohort_transfer_outcomes DIRECTORY --pdf`.
The optional PDF text check uses PyMuPDF. Visual transcriptions require
manual review of the pinned figures. The reader checks digests, captions
and article text. No upstream artwork is redistributed.

Aggregate numbers were extracted, rearranged, combined and converted
from the cited publications. Ke et al. (2026), Fadini et al. (2025)
and Guo et al. (2024) are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Terauchi et al. (2019) is [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
The articles respectively report no funding to declare, support from the
Italian Diabetes Society, Beijing MetabolicControl Technology and Nippon
Boehringer Ingelheim. See the source articles for full disclosures. The
frozen comparison uses public study statistics and fabricated profiles.
It is intended for methods research only.
