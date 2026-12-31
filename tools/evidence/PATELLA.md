# Rotation of the kneecap on stairs

[Plan before opening the result columns](https://github.com/yj-yu/human-worldmodel/commit/8f2844258ea47b4b71608c582f1b8ec7c8cdc02d) · [Scoring code](patella.py) · [Results](patella.json) · [Stair motion](STAIRS.md)

**The 65% rule failed the transfer check.** Its mean absolute error exceeded that of the atlas blend by 12.11° across the three primary angles. All three differences favored the blend. We kept the original rotation rule. We did change the centers of rotation and translation for a separate problem with overlapping bone surfaces.

## How much does the kneecap turn?

We read the intact group (`ACLI`, sheet `FE`) in [Daozhang Cai's deposited table, version 1, CC BY 4.0](https://doi.org/10.6084/m9.figshare.5302204.v1). [Lin et al.](https://doi.org/10.1186/s12891-019-2456-9) describe patellar flexion relative to the femur during stair ascent. The control group comprised ten people aged 18–33. The table below gives the original signed means and our calculations in degrees. To compare an angle generated from a neutral atlas with measurements in local bone frames, we used the magnitude of the change from each curve's value at extension. The 9.75° offset is substantial.

| Knee flexion | Reported mean | Change | Atlas blend | 65% | Two thirds |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | +9.75 | 0 | 0 | 0 | 0 |
| 30 | +15.89 | 6.14 | 13.49 | 19.50 | 20 |
| 60 | +25.06 | 15.32 | 26.93 | 39.00 | 40 |
| 90 | +45.15 | 35.40 | 40.26 | 58.50 | 60 |
| 120 | +67.60 | 57.85 | 53.39 | 78.00 | 80 |

The atlas blend predicts `2 atan2(0.45 sin(θ/2), 0.55 + 0.45 cos(θ/2))` for knee flexion θ in radians. The [dynamic CT median](https://doi.org/10.1016/j.knee.2022.12.011) motivated the 65% candidate, and the [weight-bearing series](https://doi.org/10.1007/s00264-013-1958-6) motivated two thirds. We assigned equal weight to 30°, 60° and 90°. The errors were **7.94°, 20.05° and 21.05°** respectively. At 120°, beyond the displayed motion, errors were 4.46°, 20.15° and 22.15°. The blend still overestimates the change by 11.61° at 60°. No parameters were learned from this table.

This checks transport across measurement protocols. The tasks, coordinate systems and reference poses differ. One set of group means cannot establish individual accuracy or uncertainty of a change. The paper includes inconsistent descriptions of step dimensions and pacing. We use only the angle columns and take the stair dimensions from the independent motion study. The comparison does not cover descent, tracking outside the sagittal plane, injury or surgery.

## Can the rigid surfaces move past one another?

[Matrix export](stairs_bones.cjs) · [Collision checks](stairs_bones.py) · [Counts and sampled gaps](stairs_bones.json)

In the first reconstruction, a common pivot near the tibial plateau made the upper tibia pass through the femur. We inspected the native BodyParts3D meshes and tried different pivot positions and offsets. The following are **display parameters chosen on this atlas**. Distances are in millimetres in the rest frame of the femur with positive Y superior and positive Z anterior. Each pivot has the lateral coordinate of its own knee.

- Rotate the tibia and fibula about (Y, Z) = (472, −16) by θ. Shift them by the vector (0, −3, 0) rotated by θ/2. This preserves the relative angle. The foot solver includes the same shift.
- Rotate the patella about (480, −10) by the retained blend angle. Add 2.75 mm anteriorly in the femoral frame. We did not fit translation to the angle table.
- Refit the full stair motion with both feet, the new transforms, and an ascent ankle target 225 mm back from the next riser. On descent it is 100 mm from the previous riser. The solver still allows adjustments.

At all 2,248 animation knots per side, we used the browser's bone transforms and the original triangle surfaces. A positive count means at least one pair of triangles intersected for that pose. The count below is the number of poses, in right / left order.

| Pair | First rig at `c5c4660b` | Refit |
| --- | ---: | ---: |
| Femur and tibia | 2,248 / 2,248 | 0 / 0 |
| Femur and patella | 18 / 14 | 0 / 0 |
| Tibia and patella | 22 / 32 | 0 / 0 |
| Femur and fibula | 340 / 346 | 0 / 0 |

We also measured minimum distances at the shallowest and deepest bends and the poses nearest 15°, 30°, 45°, 60° and 75° per side. Over those 14 poses, femur–tibia gaps ranged from 1.72 to 3.13 mm and femur–patella gaps from 1.90 to 2.22 mm. These are mesh gaps for one atlas. They do not measure joint space in people. The checks exclude cartilage, ligaments, strains, loads, the low-detail overview and the intervals between knots. We chose the pivots after inspecting the meshes, so this is a geometry regression check.

## Reproduce

Use Python 3.12, openpyxl 3.1.5, defusedxml 0.7.1, NumPy 2.5.5, python-fcl 0.7.0.10 and Node 24. The workbook is checked against its SHA-256 before parsing. Use an empty private directory outside the checkout for `work`. The second check also runs without the workbook. It uses temporary local mesh arrays which are discarded at the end.

```sh
umask 077
curl -fLsS https://ndownloader.figshare.com/files/9079909 -o "$work/Results.xlsx"
python tools/evidence/patella.py "$work/Results.xlsx" --check
python tools/evidence/stairs_bones.py --check

# Reproduce the earlier rig using the same checker.
mkdir -p "$work/before/tools/evidence"
git archive c5c4660b -- src/human_worldmodel/studio3d/assets | tar xf - -C "$work/before"
cp tools/evidence/stairs_bones.py tools/evidence/stairs_bones.cjs "$work/before/tools/evidence/"
python "$work/before/tools/evidence/stairs_bones.py" --print
```
