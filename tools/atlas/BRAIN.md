# Co-registered T1 and tissue layers in the brain viewer

The source is the [ICBM 152 Nonlinear Asymmetrical template, version 2009c](https://nist.mni.mcgill.ca/icbm-152-nonlinear-atlases-2009/) by V. Fonov, A. C. Evans, K. Botteron, C. R. Almli, R. C. McKinstry and D. L. Collins. [TemplateFlow metadata](https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009cAsym/template_description.json) name the template MNI152NLin2009cAsym. The group atlas and priors are illustrative references. No individual scan is distributed.

The accompanying [licence](https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009cAsym/LICENSE) is included in the generated module and accompanies every export of that module. Retain it with derivatives.

## Geometry

The five source files share the same 193 × 229 × 193 grid and sform. Each voxel is 1 mm along each axis. Right, anterior and superior are positive. Zero-based voxel (0, 0, 0) has centre (−96, −132, −78) mm in template coordinates.

Only voxels in the supplied brain mask are used. After cropping with a one-voxel empty border the grid is 147 × 184 × 157 with centre of the first voxel at (−73, −109, −73) mm. There are 1,886,574 nonzero samples. Storage order is x fastest, then y, then z. The complete reconstructed T1 display field has SHA-256 `629b0a35e87172c74c1cceca0c8ea2dfc4d765b207f7c3151f320bcf51221031`.

- A T1 code of zero marks masked space. Inside the mask divide the stored integer by 128 and round half up, clamping to [1,255]. These arbitrary display codes omit the NIfTI intensity scale. The normal view uses an interpolated level of 150.5 to show folds. Neither the brightness nor this particular surface is a tissue label.
- Grey matter, white matter and CSF use the **three supplied probability volumes**, each stored separately in four bits over the mask, with no renormalization. Their sum is not necessarily one. A code of 8 or above identifies an original value of at least 0.5. The generator verifies that inequality for every voxel. Over this mask the respective counts are 1,007,894, 707,205 and 94,524. This measures atlas support at a display threshold, not a person's tissue volumes. The interpolation between voxel centres uses quantized probabilities. Display codes can differ from source probabilities by up to 1/30.
- Surface nets place a vertex at the average of edge crossings in each intersected cell. Quads connect the cells around each crossing. The finer surface is reconstructed on the 1 mm grid. A 3 mm preview uses the same reference during movement. The full 1 mm T1 field remains available in the slice views. Surface lighting, gloss, colours and the translucent orientation shell are illustrative.
- The surface, three section views and picking use the same coordinates. A detached background outline for white matter and CSF cannot be picked. The sagittal panel shows anterior to the left. Axial and coronal panels show anatomical left to the left. Orientation marks remain visible when switching planes.
- The MRS scale guide spans 30 × 20 × 30 mm (18 mL), centred on the midline at an **illustrative** (0, −82, 13) mm. The two [clamp studies](../evidence/OCCIPITAL.md) report physical dimensions and the 2022 paper describes a midline occipital placement. They do not report a registration to this template. Bounds, axis order and centre in this display do not localize an individual acquisition. Moving the cursor does not move a measured signal to another region.

## Build and verify

Download these public files into a folder outside the repository. The script verifies every source hash, datatype, size, physical spacing and transform before generating the viewer asset. The generated code contains the cropped reference in a compact form. Unpacking and surface extraction take place inside the browser.

```sh
folder=$(mktemp -d)
base=https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009cAsym
for name in LICENSE template_description.json \
    tpl-MNI152NLin2009cAsym_res-01_T1w.nii.gz \
    tpl-MNI152NLin2009cAsym_res-01_desc-brain_mask.nii.gz \
    tpl-MNI152NLin2009cAsym_res-01_label-GM_probseg.nii.gz \
    tpl-MNI152NLin2009cAsym_res-01_label-WM_probseg.nii.gz \
    tpl-MNI152NLin2009cAsym_res-01_label-CSF_probseg.nii.gz
do
    curl -fSL "$base/$name" -o "$folder/$name"
done
python tools/atlas/build_brain.py "$folder" --check
node tests/world_neuro.cjs
```

The build uses NumPy from the development dependencies. Removing the check flag writes the asset. Compressed bytes can differ across zlib versions. The Node checks use decoded bytes and need no source download.

## Rights

```text
SPDX-License-Identifier: LicenseRef-HPND-MNI

Copyright (C) 1993-2004 Louis Collins, McConnell Brain
Imaging Centre, Montreal Neurological Institute, McGill University.
Permission to use, copy, modify, and distribute this software and
its documentation for any purpose and without fee is hereby granted,
provided that the above copyright notice appear in all copies.  The
authors and McGill University make no representations about the
suitability of this software for any purpose.  It is provided "as
is" without express or implied warranty.  The authors are not
responsible for any data loss, equipment damage, property loss, or
injury to subjects or patients resulting from the use or misuse of
this software package.
```
