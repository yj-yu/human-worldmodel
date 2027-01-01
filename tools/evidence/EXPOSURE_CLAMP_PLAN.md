# A changing filtered glucose load after empagliflozin

Precommit the analysis before scoring the step-level observations. This
is retrospective. We have already seen the abstract's two total treatment
contrasts and the Japanese impairment study. Neither is an unseen test.
The earlier healthy fit uses several doses and endpoints in one setting.

## Questions

Does explicitly representing glucose recovery as a saturable process
help explain the within-day drug contrast as glucose availability rises?
How much of a good net effect estimate comes from two mistaken gross
predictions? What happens in a different study when filtration falls?

## Fixed methods

1. Use the existing `exposure_regional.json` fasted circulation, 25 mg
   event at −120 min and `exposure_fit.json` primary glucose response
   h(C) with venous plasma C. Retain the reference 103.33 mg/dL, 100
   mL/min and 0.0443 g/day background from [development](EXPOSURE_DEVELOPMENT.md).
   No refit on the clamp or impairment outcomes. Use one-minute midpoint
   integration and check at half the step. No feedback on the external
   clamp, no estimate of the patient's glucose or dose.
2. Base uses the previous fractional increment on recoverable glucose
   above the constant healthy urinary background. For the alternative
   let G be plasma glucose in mg/dL. Define a smooth loss concentration
   L(G,T,s) = s log[(1 + exp((G−T)/s))/(1 + exp(−T/s))].
   It is zero at zero glucose and has slope between zero and one. For
   high glucose recovery approaches a finite capacity. The primary
   threshold T0 is 12.5 mmol/L from modeling in type 2 diabetes
   ([PMID 26511213](https://pubmed.ncbi.nlm.nih.gov/26511213/)).
   Use 18.0156 mg/dL per mmol/L. Fit s **only** to the healthy
   reference background. Choose T(C) analytically so the total at
   reference G and filtration is identical to base for each C.
   Convert concentration to g/h with absolute GFR × 0.0006.
3. Also show the threshold at 181 mg/dL from type 1 diabetes modeling
   ([PMID 29251772](https://pubmed.ncbi.nlm.nih.gov/29251772/)) with
   the same reference constraint. Compare a fractional increment
   applied to the primary glucose-dependent placebo loss, to separate
   baseline and response. Both are sensitivity checks. These are
   structural hypotheses and borrowed starting assumptions, without
   literal molecular binding or nephron parameter interpretation.

## Hyperglycemic clamp

Use [NCT05417646](https://clinicaltrials.gov/study/NCT05417646),
[PMID 40608360](https://pubmed.ncbi.nlm.nih.gov/40608360/).
Keep HNF1A-MODY and type 2 diabetes separate. Use fasting plasma
glucose 6.4 / 7.1 mmol/L and measured absolute GFR 113 / 103 mL/min
(Table 1). Prescribe 10, 14 and 18 mmol/L for 60 min each from time
zero in both active and placebo arms. The imposed steps approximate
the achieved trajectories. Assume no transit lag for the primary
calculation and match collection periods −120 to −15, −15 to 52,
52 to 112 and 112 to 172 min. Check a five-minute delay and the
simpler nominal 0 to 60, 60 to 120 and 120 to 180 min periods.

Read **Figure 1A** as plotted and preserve marker locations and
uncertainty checks. Use six stage contrasts (active mean minus
placebo mean), giving the three stages and the two groups equal weight.
Report fasting separately. If the figure cannot be read reliably,
do not reconstruct unavailable markers. Assess gross active and
placebo errors separately. Report the two whole-clamp contrasts and
last-step reabsorption from Table 2 as secondary checks, retaining
the distinction between means, contrasts and normalized values.
Stepwise and complete-case populations may differ. Do not infer
paired standard errors from separate group intervals.

Require smaller stage contrast MAE in each group than base, smaller
pooled gross MAE and no more than 0.5 g increase in pooled whole-clamp
contrast MAE. The margin is an engineering tolerance. Report direction
sensitivity to marker uncertainty. Do not select an alternate rule on
the same data if the primary comparison fails.

## Renal impairment

Report a separate transfer diagnostic against the four 24 h adjusted
changes in [NCT01581658](https://clinicaltrials.gov/study/NCT01581658).
Check Japanese review Table 16 against the registry. Use predose and
postdose daily average glycemia separately, plus a sensitivity holding
both at the predose level. Use the original renal group indexed filtration
as an illustrative absolute rate at BSA 1.73 m², and vary ±15%.
Use the established power law for total drug clearance. This use of
post-event glycemia is conditional and descriptive. Earlier and later
mean glucose are themselves outcomes. Separate glycosuria in grams
from unchanged drug output as a fraction of the study event.
