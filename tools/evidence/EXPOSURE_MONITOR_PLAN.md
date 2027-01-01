# Can later first-day samples distinguish different courses?

This exploratory analysis follows the [failure on four further
papers](EXPOSURE_TAIL_TEST.md). The observations and earlier errors
are known. Freeze the following comparison before computing the new
predictions. This is method development on small aggregate datasets.

1. Use the same five clinical/development publications and four
   additional publications. Preserve all reference groups, meals,
   filtration, times and doses. Report the two sets separately. Use
   all 24 reference groups and 76 post-day-one observations (75 positive).
   Treat each of the four partner contrasts separately, on common
   draws only, with no duplicated control in the reference scores.
2. Supply the 1, 2 and 6 h plasma means as before. Compare adding
   12 h, the final first-day draw L (23 h at breakfast with/without
   gemfibrozil, otherwise 24 h), and both. Use all later markers only
   for evaluation. Keeping a common outcome clock lets the amount of
   information and time remaining both vary. Make no prediction of
   the cost or benefit of clinical sampling.
3. Condition the previous reference, then a wider mechanistic prior.
   For the latter scale effective clearance by 0.8, 1 or 1.25, slow
   capacity and exchange conductance independently by 0.5, 1 or 2.
   Give each multiplier probabilities 1/4, 1/2, 1/4. Preserve systemic
   availability and eventual recovery in each prior variant. Use the
   same bounded entry integral for **all** samples, with the existing
   widths for 1, 2 and 6 h. Log-scale widths for 12 h and L are 0.08
   and 0.10. Test half and twice these widths. No post-hoc study,
   partner or dose corrections. Use order three and confirm the main
   comparison at higher order.
4. Compare with the original reference conditional on 1, 2 and 6 h,
   that same profile rescaled to the final input, simple persistence
   of the last value and exponential extrapolation from the last two
   inputs. The latter three are plasma-only diagnostics. Report
   effects on unchanged urinary parent for the paired studies, with
   separate results for the 96 h window. A 24 h collection is partly
   or entirely concurrent with the data used, so label it reconstruction.
5. Main method is the wider prior with both extra samples. Compare
   MAE and factor after 24 h against the original for each dataset.
   Require both metrics lower in **each**, a lower log score in at least
   six publications, and both metrics lower than last-draw rescaling
   across all nine. Require no more than a 0.20-point increase in overall
   urinary recovery error vs reference. Show omissions, factors by time,
   measurements near zero, biases and failures. For interactions score
   ratios of coexposed/control predictions at 36 h and 47/48 h against
   a constant ratio equal to that at the last available draw. Compare
   with the matching-panel and shared 10 mg denominators. No inference
   of an unknown partner effect, tissue location, personal dose, clinical
   safety, efficacy or causal mechanism.
