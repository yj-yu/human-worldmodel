# Are the four compatible examinations supported by development records?

In integrated.json, the fitted history model allows matched dysphasia
reversals for 5,710 of 6,051 recipients at the 45% weight floor. This is
an exploratory follow-up to that result. The conditional distribution
is smooth on a full ternary grid. Positive model probability need not
mean a combination was ever recorded.

## Main check

Keep the same 6,051 recipients and assignments, exact integrated risk,
fitted models, strict bracketing, seven identical assessed binary codes
and at least 45% weight per case. Restrict eligible **displays** to
examinations whose ten hidden entries occur jointly in at least one of
the 13,321 development records. This includes posterior and other
deficits, the original consciousness level, and any unassessed entries
on the two additional deficits. Do not require the history or treatment
to match the development example. Do not condition or renormalize the
generator. Do not change the risk target. All four examinations must
pass the screen. No withheld record contributes to the screen.

Report the number of recipients for whom both pairs exist. Also compute
the probability for exactly 256 fresh draws, including disallowed states
in the draw count, using the same calculation as counts.json. Check
containment for every record and the unrestricted results against
integrated.json and counts.json. Report paired hospital intervals.
The screen is a test of observed combinations, not sufficient evidence
of clinical plausibility for any particular recipient.

## Sensitivity and context

* Compare the eight assessed code rule, also requiring both remaining
  deficits assessed, and also requiring identical consciousness levels
  across the four cases. Apply the development screen at each resolution.
  Report a second screen requiring support in at least five distinct
  development hospital identifiers per examination. Keep the two other
  weight floors, positive and 25%, even when results look different.
* Compare model mass on the eligible states with the share of withheld
  examinations that pass the same screen. The latter is a check on
  coverage of held-out covariates, not on treatment or prognosis.
* For 45% weights, use the fitted conditional probabilities themselves.
  Ask for the largest possible minimum probability among the four
  examinations. Count records where each can have conditional probability
  at least 1/256, 1/4096 or 1/65536. These cutoffs imply one expected
  appearance of that state in the corresponding number of independent
  draws. A set of separately common cases does not guarantee all four
  will be seen.
* Use direct calculations on small examples to verify matching and the
  probability bottleneck. Include all endpoints in the report, with
  separate names for the different restrictions. Retain aggregate results
  only. No participant data, individual state frequency, indices, outcome
  labels, fitted coefficients or individual probabilities leave the run.
