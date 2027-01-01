# Evidence and correction index

The [Korean index](../../docs/15-source-index.md) and the bilingual
viewer share a manually annotated [TSV snapshot](sources.tsv). No
abstracts, personal measurements, affiliation details or licensed article
figures are included. A bibliographic match establishes identity. It
does not establish scientific validity or a treatment effect.

## Repeated exposure methods added on 2027-01-01

We checked the Europe PMC metadata and linked notices of three papers
and one correction. The other two methodological records concern
[occasions](https://pubmed.ncbi.nlm.nih.gov/30767254/) and
[steady state](https://pubmed.ncbi.nlm.nih.gov/18446514/).
We reviewed their abstracts.

The full [superposition correction](https://pubmed.ncbi.nlm.nih.gov/40868295/)
removes the duplicate row and fixes the sum of an illustrative third event
in [Yousef et al.](https://pubmed.ncbi.nlm.nih.gov/39200307/).
The worked value is 20 + 5 + 1.25 = 26.25 mg/L. That hypothetical example
supplies no clinical data or coefficients to this repository.

## Glucose and forecast scoring references added on 2026-12-30

We checked five paper records and one correction against Europe PMC and
both versioned datasets against DataCite. These cover the
[scoring rule](PERSONAL_FEEDBACK.md), the [sensor comparison](SENSOR_GAP.md)
and the [Bath crossover](FRUIT_TRANSFER.md). Only bibliographic records,
short project notes and links enter the viewer.

The [full correction](https://doi.org/10.1371/journal.pcbi.1010592) to
Bracher et al. changes the two scores for an example with 11 intervals
in section 3.2 to 105.3 and 88.9. It revises lines in Figures 2 and 3
and supplies code and source information. We calculate the one-interval
score directly. Neither the example values nor the figures enter the model.

## Walking pressure literature added on 2026-12-28

The [two-pace pressure study](../../docs/research/pressure.html) uses five
papers for background on speed, repeatability, measurement systems and
the timing of insole inputs. Their reported results do not train this
model. We matched the publication IDs and titles against the archived
Europe PMC search records, PubMed records and Crossref titles. The five
PubMed records showed no linked correction or retraction in that check.

## Seoul park maps added on 2026-12-26

The two [Han River scenes](../atlas/HAN_PARKS.md) use ESA WorldCover and
building outlines from Overture Maps, whose upstream sources include
Shi et al. We checked each Zenodo release against DataCite. The records
describe the land and buildings visible from both islands. They provide
no evidence about physiology or the accuracy of an individual walk.

## Scope on 2026-12-23

This is a repository audit, not a systematic review of every paper on
human physiology. We searched the tracked source, tests and documentation
for literal DOI, PMID, PMCID and arXiv identifiers. We normalized case,
punctuation, PubMed links and arXiv preprint aliases. A versioned dataset
and the general deposit can have different IDs. They are not independent
cohorts. Names in prose, URLs with no persistent ID, text embedded in
images and programmatically assembled identifiers can require manual review.

The [generated index](../../docs/15-source-index.md) reports the current
total and the count for every source type directly from the snapshot.
Survey files use the first collection year
in the year field. The title identifies the covered period. DataCite
years refer to the cited release, which can be much later than its article.

- [Europe PMC](https://europepmc.org/RestfulWebService) supplied the
  MED records including ten notices. We checked the titles, years,
  PubMed IDs, PMC IDs and DOI associations. The MED feed included at least 296 abstracts. We retrieved full text for at least 202 records and
  inspected relevant protocols, sections, tables, figures and supplements
  for the calculations. Availability of a text is not a claim that every
  line was reviewed. Some entries are contextual or were excluded from
  a comparison. Authors and journals are taken from the publication
  record. A notice can have no named author. The index uses the issue
  year for Faggionato et al. (2027), first published online on 2026-10-30.
  For the article by Roberts-Thomson et al. we merged a duplicated
  final author in the MED feed after checking the seven-name author
  lists in the full text and Crossref. For the [SUGAR comparisons](PRIOR.md)
  the same source supplied prior oral tests for external scoring and both
  visits for new leave-one-participant-out fits. Only the former is
  external to its original training data.
  For the [walking forecast](../../docs/research/rhythm.html) we consulted five additional
  full texts and three abstracts on locomotion, breathing and belt calibration.
  We checked the eight MED records for publication notices. The walking
  kinematics and breath-level files share one [AGH deposit](https://doi.org/10.58032/AGH/D5WLM0).
  For [intake timing](INTAKE.md) we reviewed six additional reports,
  including four full texts. Their meal protocols differ in order,
  form and participant selection. None supplied the continuous intake
  weights or verified an individual response to meal splitting.
  Four further reports on meal announcements, forecasting and evaluation
  informed the interpretation. We retrieved three of those full texts.
  For [the comparison of earlier sensor readings](PASSAGE_PREFIX.md)
  we consulted three additional full texts and two abstracts. The slope
  study by Chou and colleagues uses the same BIG IDEAs source cohort.
  Its predictions concern different targets.
  For the [activity destination comparison](DESTINATION.md) we checked
  abstracts on sequence generation, appliance timing and intensity coding.
  A conference paper on residential profiles was identified through Crossref.
  The differences in prediction targets prevent a direct performance comparison.
- Europe PMC also provided the PPR records. We read the walking-break
  preprint's methods and Fig. 1 alongside its deposited workbook.
  The Isaksen preprint shares its cohort with the 2023 publication and the DataverseNO deposit.
  Three preprints on nutrition and the
  Zenodo audit of CGMacros were assessed at the abstract level. They
  identify open questions about meal text, repeated responses, device
  transfer and interpolation. No performance claim from these reports
  is treated as validation of this project. The age-corrected pupil
  predictor is listed as a preprint in [the pupil study](PUPIL.md).
- For the [particle study](ROOM_AIR.md) we checked five MED records and
  two versioned DataCite datasets. The Texas files are the same two homes
  as the Shah paper. The Seoul files supply a separate outdoor time series.
  We standardized Minji Kim's capitalization and removed the duplicated
  surname in Mkhitar Hobosyan's dataset byline using the companion paper.
- For the [residence study](MEAL_RECONSTRUCTION.md), Crossref supplied
  metadata for Strassen, Nutz and Wang, and Butucea et al. DataCite
  supplied the title and year for Kim's preprint. These are mathematical
  references for constrained pairings and entropy. They provide no human
  glucose measurements.
- We used [Crossref](https://api.crossref.org/) for additional
  articles and conference papers as well as six supplemental objects. The latter use the parent
  publication's year, title and authors with the original supplement
  label. [DataCite](https://api.datacite.org/) identified dataset,
  software, model and preprint records.
- For the remaining 20 items we checked CDC/NCHS codebooks and the
  public-use mortality guide, two DBCLS releases, ASME V&V 40-2018 and
  the Stanford CGM download page, together with eight US Bureau of Labor
  Statistics file listings for the American Time Use Survey. We reserved
  2016 and 2017 for the [duration study](PRIOR_DURATION_PROTOCOL.md). The 2018 and
  2019 files supplied the retrospective test, 2022–24 supplied training
  and the available 2025 diaries supplied the earlier switch test.
  The public linkage guide supplies the identifier for Continuous NHANES.
  Its DOI did not resolve on the audit date. We link directly to the
  NCHS guide and check its bytes. It must not be replaced with the
  separate NHANES III identifier.

The viewer groups articles, preprints and their deposits through explicit curator links. A group may cover some of the same participants or a subset of visits. The bibliography contains more records than independent cohorts. Search for `10.18710/KRYLXN` and choose **Related records** to inspect the Isaksen deposit, article and preprint. Use **Back** to restore the search and page. The RIS export uses the related group if nothing is selected.

## Corrections and limitations

Europe PMC listed ten **Erratum in** links on nine publications.
Each notice was checked against its reciprocal **Erratum for** link.
There were no retraction or expression-of-concern indicators in the MED
publication types or correction fields checked on that date. This scoped
check cannot detect every withdrawal, recent update or unindexed notice.

| Article | Notice | What was checked |
| --- | --- | --- |
| Albers | [2021](https://doi.org/10.1371/journal.pcbi.1009325) | Appendices S1–S3 were supplied as PDFs after publication as TeX files. |
| Liu | [2019](https://doi.org/10.1371/journal.pmed.1002760) | Probability expression, glucose and RDW. [Coefficient comparison](PHENOAGE.md) covers the separate ALP and scale differences. |
| Severinsen and Pedersen | [2021](https://doi.org/10.1210/endrev/bnaa024) | Arrows indicate inhibition of appetite by IL-6. This pathway is not simulated. |
| McAvoy | [2022](https://doi.org/10.1186/s12966-022-01295-z) | Revised intensity cut points in the abstract. [Walking comparisons](WALKING.md) use cadence and measured pulse. |
| Park | [2025](https://doi.org/10.4093/dmj.2024.0818.c1) | Table 1 age groups for Korean diabetes prevalence. |
| Östenson | [2025](https://doi.org/10.1371/journal.pone.0321568) | Pressure formulas and reference 18. [Exercise CMR](README.md#exercise-cmr-comparison-protocol) uses heart rate and ejection fraction from Table 2. |
| Collins | [2024](https://doi.org/10.1136/bmj.q902) | Author affiliations. The article and PDF of the reporting guidance were updated. |
| Ndumele | [2024](https://doi.org/10.1161/CIR.0000000000001241) | Link and bibliographic details only. Correction content unavailable. |
| Khan | [2024](https://doi.org/10.1161/CIR.0000000000001230) and [2026](https://doi.org/10.1161/CIR.0000000000001491) | Links and bibliographic details only. Both notice texts unavailable. |

Crossref's update metadata also matched the three Circulation notices.
No conclusion about their exact changes was inferred. The PREVENT
equations are not implemented here. The project uses its own simplified
staging logic. A new correction defaults to a metadata-only notice.
Only explicitly reviewed notice IDs enter `TEXT_CHECKED`.

## Reproduce

Run from a Git checkout using Python 3.11 or later, without extra packages.

```sh
python tools/evidence/source_index.py --check
python tools/evidence/verify_sources.py
```

The first command is offline. It checks identifiers in tracked files
against the annotated snapshot, validates links and aliases, and compares
both generated artifacts byte for byte. The second is optional and makes
live metadata requests to Europe PMC, Crossref, DataCite and the official
providers. It checks titles and identifiers or page titles, relationships
of supplements and corrections, and the NCHS linkage guide hash.
A failure requires examination. A service outage can also cause one.
The online check does not re-read the individual articles. It cannot
decide whether new text changes any computation.

To extend the index, add an annotated row to `sources.tsv`. Use the
PubMed key for MED records, a lowercase DOI for other registered objects
or an explicit code for a public provider. Separate authors with a pipe
and put the family name before the comma when known. Supplements and
notices require the parent record ID. Use the topic and role keys in
`source_index.py`. Verify the associated IDs, access, methods and
limitations before updating the notes. Keep summaries factual and
separate an external test from fitting. Stage newly added source files
before the coverage check. Rebuild with `python tools/evidence/source_index.py`
and review the diff. Only the small public citation records enter the
app. Neither build nor search fetches papers or uses the language model.
