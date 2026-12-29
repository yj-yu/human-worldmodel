# Two illustrative paths from formation to collection

[Water balance and anatomy](WATER.md) · [Renal glucose](RENAL_GLUCOSE.md) · [Timed collections](SECOND_COLLECTION.md) · [Glucose from one meal](JET_ORIGINS.md)

The experiment reads a copy of the current world’s renal fluxes. The active
world still admits each minute of urine and its glucose mass after the chosen
fixed delay. The alternative sends both quantities through two pulsed outlets.
These are sensitivity calculations for a fictional day. A concentration in
one specimen cannot identify how either ureter moved.

## Observations and assumptions

- [Matsuda et al., PMID 8564739](https://pubmed.ncbi.nlm.nih.gov/8564739/)
  observed jets in 23 of 25 adult men under ordinary conditions. The abstract
  reports **left** frequency 1.2 ± 0.5/min, duration 2.5 ± 1.3 s and mean
  velocity 20.0 ± 10.2 cm/s. We use 60 / 1.2 = 50 s as a nominal interval
  and 2.5 s as a display width. Extending those values to both sides and
  shifting the right peaks by half a period are design choices. The reciprocal
  of the mean frequency need not equal the mean interval.
- [Cox et al., PMID 1566665](https://pubmed.ncbi.nlm.nih.gov/1566665/)
  reported intervals of 2–150 s and mean duration 4.6 s after hydration in
  15 volunteers. A regular pulse train cannot reproduce this variability.
- [Wemyss-Holden et al., PMID 8461947](https://pubmed.ncbi.nlm.nih.gov/8461947/)
  found that frequency and bolus size could both vary with hydration in
  five men. Constant intervals and a fill trigger are illustrative extremes.
- [Baker et al., PMID 1529841](https://pubmed.ncbi.nlm.nih.gov/1529841/)
  describe ten volunteers whose jets were no longer visible by Doppler when
  bladder and ureteral urine had similar density despite continued diuresis.
  A missing image does not establish zero flow.
- [Liu et al., PMID 42614379](https://pubmed.ncbi.nlm.nih.gov/42614379/)
  measured 61 local peristaltic waves in 15 women. Their median distance
  of 3.9 mm and sequential wave velocity of 2.50 mm/s concern the pelvic
  segment. A wall wave speed, a local outlet velocity and the transit time
  of a packet of fluid are distinct quantities.

## Balance at an arbitrary second

Let F(t) be a pair of signed integrals, mL of urine and mg of glucose, with
F(0) = 0. Spread each world's interval total uniformly across its minute.
For negative time extend the configured background and fasting excretion.
There are no extra inputs beyond the simulated day. Let q be the left share.
The two sides use q and 1 − q for **both** quantities. The opening bladder
volume and its glucose mass are initialized separately.

Use nominal period P, pulse width D, visual travel time T (default 25 s)
and world delay L, all in seconds. Hold for H = max(0, L − T − (P + D)/2)
before entering the packet queue. The steady mean age at admission is
H + T + (P + D)/2. If L is too short to realize that mean, the display
reports the longer feasible delay. Initial contents of the two lines also
depend on the starting phases. Neither stock nor age is forced to match
the fixed-delay world.

For consecutive formation boundaries a, b, the left parcel carries
q [F(b) − F(a)]. Its leading edge launches at b + H and arrives at
e = b + H + T. The time clock advances b by P. The fill clock chooses
the first b at which the nominal background volume for P seconds has
accumulated since a. Enforce b ≥ a + D so pulses cannot overlap at the
same outlet. Any surplus travels in the same parcel. Both clocks can
carry multiple parcels along the tube simultaneously.

At fractional distance u along the centreline the crossed share is
G((t − b − H − u T) / D), where G(x) = 3x² − 2x³ after clipping x to [0,1].
Consequently the share still in the tube is the difference of G at u = 0
and u = 1. Admission from the start of the day subtracts the initial G
even for a pulse already in progress. Each scheduled void occurs immediately
**after** admissions at the same time, removing the chosen fraction of
both well-mixed contents. An empty compartment has no concentration.

At every readout the two balances close separately. Initial bladder plus
initial transit plus subsequent production equals current bladder plus
hold, queue, tube and cumulative withdrawal. Backward scrubbing uses the
same indexed withdrawals. The 8 × 8 phase grid varies the two starting
phases independently at equal fractions of a period, leaving all other
inputs fixed. It shows a set of possibilities, without probability weights.

## Where the anatomy comes from

The adapted [BodyParts3D 4.0](../atlas/README.md)
urinary geometry is credited to the Database Center for Life Science,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Intersect the FJ3144 and FJ3146 surfaces at 1 mm steps from the inferior tip,
offset by 0.279 mm to avoid a vertex plane. Join triangle edges by vertex pair
and retain the common trunk up to the first disconnected cross-section.
Smooth adjacent polygon centroids with weights 1, 2, 1. The local radius
uses the equivalent circle of the area corrected for the centreline angle.

The last trunk section hits the **outer** bladder wall. It does not
locate an opening in the lumen. Directly scaling that hit to the inner
wall puts the two simulated openings about 67 mm apart at 164 mL,
well above the model’s bladder floor. We retain the outer hit, including
its triangle and barycentric coordinates, and construct a separate
pair of openings. Three abstracts informed these choices.

- [Hwang et al., PMID 23657614](https://pubmed.ncbi.nlm.nih.gov/23657614/)
  located the bladder neck and ureteral orifices by fluoroscopy in 12 men
  and 12 women. The reported distances were 25 ± 4 mm in men and
  21 ± 3 mm in women when empty, and 29 ± 10 and 23 ± 6 mm, respectively,
  at 50 cm H₂O. We chose a constant **25 mm chord** on this male template.
  The lowest point on the inner shell represents the neck. A 3D chord,
  that proxy and a fluoroscopic measurement can differ. We infer neither
  pressure from volume nor population differences.
- [Morita et al., PMID 6484981](https://pubmed.ncbi.nlm.nih.gov/6484981/)
  estimated a functional intramural length of 10–15 mm by perfusion in
  four possibly normal ureters. We use the last 12 mm of **outer contour**
  for a schematic passage through the wall. The contour and functional
  length are different quantities.
- [Catalano, PMID 9717544](https://pubmed.ncbi.nlm.nih.gov/9717544/)
  describes an anteromedial jet direction in ten controls. Our stream
  direction, visible span, taper, swirl and dye are illustrative.

All 14,464 triangles of this particular smoothed reference shell face
outwards relative to its bounding-box centre. Walk adjacent radial
triangles to find intersections, recompute the two floor locations along
posterolateral arcs after stretching, and interpolate the inverse-transpose
normals there. These arcs use a lateral component of ±0.52 by design.
At 164 mL the simulated openings are 27.12 mm apart. The rust-coloured
continuation around the bladder, wall passage, openings and lining are
constructed. The paths span 262.47 and 248.25 mm, of which 60.24 and
60.19 mm respectively are these continuations. The lengths change with
the display geometry. They exclude the branching collecting system and
do not set transit time. Parallel transport keeps the longitudinal cut
stable as it passes bends.

Display volume remains within 40–550 mL, while all ledger entries use
the computed volume. The illustrative exit stream uses a 200 mm/s speed
to relate the near-nozzle radius to the instantaneous mL/s. The drawn
width is limited for readability. No separate fluid inventory is added
to the bladder for that streak.

## Checks

Run `node tests/world_jet_clock.cjs` and `node tests/world_jet_path.cjs`.
The clock tests integrate the minute totals independently, compare the
fixed branch at every world minute, check carry-in and partial voids, and
modify future production to check earlier frames. The geometry tests cover
wall attachments across 511 volumes, section orientation through bends,
uniform arc distance, finite attributes, dynamic
selection of outlets and the original geometry after deformation.

For the **public demo profile**, the 20-minute box of Choco Pies followed
by 60 minutes of waiting gives 164 mL and 9.79954 mg before the scheduled
void in the fixed branch. The illustrative default pulse branch gives
9.79949 mg. Across 64 phase pairs concentration spans 5.97143–5.97913 mg/dL.
This is a software fixture. The box represents **300 g carbohydrate**, beyond
the 160 g meal range used for comparison. No amount here estimates a
specific person’s glycosuria. Changing the initial contents, background,
carbohydrate, drinking or threshold can dominate these timing differences.
