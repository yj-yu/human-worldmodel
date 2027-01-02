# Position and wording controls

This exploratory extension follows inspection of the original forward and
reversed templates, including both E5 exports and the centering results.
Keep all prior reporting, including negative and null results. This plan
is for additional templates, not a preregistration of the original study.

## Fixed design

* Use the eight original binary labels and every one of the 256 profiles.
  Keep the two languages, input prefixes, inference settings and the
  quantized E5, floating-point E5 and MiniLM artifacts fixed. No clinical
  text, ages, outcomes or patient identifiers enter the encoders.
* Use eight orders. Add 0 through 7 modulo 8 to (0,1,7,2,6,3,5,4).
  Each label occupies each position once. Each ordered adjacent pair
  occurs once. This is a balanced subset, not all 40,320 permutations.
* In each order, write (a) the original complete statements and (b)
  a short status-first record, with the status of each field immediately
  preceding its name. Use "Recorded" and "Not recorded" in English,
  "기록 있음" and "기록 없음" in Korean. This gives 32 forms, or
  8,192 texts per encoder. Check exact decoding. Do not alter the forms
  in response to outcomes.
* Use both fixed sets of IST candidates. Treat the second set as a
  Monte Carlo repeat on the same participants. Keep ties proportional
  to candidate multiplicities. Do not use list-only or centered scores
  for these primary comparisons.

## Contrasts

For each model and wording, measure mean English/Korean total variation
between selected profile laws over the eight matched orders. Compare with
the mean within-language change over all distinct order pairs, averaging
the two languages. Measure the paired contrast within each bank. Also
switch wording holding language and position fixed. Report the range by
order and the share of eight clinical bits that change in expectation.

Average the eight **similarity kernels** before selecting, giving each
order equal weight. Contrast the resulting cross-language disagreement
with that of an individual order drawn uniformly and shared between
languages. Compare against averaging the eight **winner distributions**,
which uses the same outputs but a different operation. Include all results
regardless of direction. The summary unit is a bank. For intervals,
resample hospital identifiers jointly using the existing design. Do not
treat orders as eight more observations per bank. Generalization is to
neither other templates nor a population of languages.
