# Bound drug in a human glucose transporter

One pose, one source. [Niu et al., Nature 601, 280–284 (2022)](https://doi.org/10.1038/s41586-021-04212-9) interpret the human SGLT2–MAP17 complex bound to empagliflozin. The scene uses the coordinate model deposited by Chen, Niu and Liu in [wwPDB entry 7VSI](https://doi.org/10.2210/pdb7vsi/pdb), released 2021. Coordinates and topology are from the [CC0 archive](https://www.rcsb.org/pages/policies). The 2.95 Å value is the reported cryo-EM reconstruction resolution. It does not describe the precision of each individual atom.

The display includes 586 resolved chain A alpha carbons and 30 from B. The ribbon stops at 574 and restarts at 641. It follows the deposited helix intervals. No residues are built in that gap. The drug view uses component 7R3 of chain E, its 23 carbon, seven oxygen and one chlorine positions and the 34 connections between these atoms from the record. Hydrogens, additional support chains and lipids are omitted. Radii, lighting, ribbon widths and the section through the protein are display choices. The close-up uses the same coordinates. We rotate the archive frame using the approximate membrane spans described in [the tubular view](TUBULE_GEOMETRY.md), translate and store 0.001 nm units. We do not interpolate with the other structures or fit this pose to a predicted trajectory.

This view gives a structural explanation for inhibition of proximal tubular glucose reabsorption. A population plasma curve cannot identify luminal concentration at the target, transport flux or time-varying occupancy. A static pose is no basis for extrapolating affinity, tissue efficacy or a clinical dose. Tracer settings do not modify the deposited model.

## Rebuild the small display asset

Save [the archive file](https://files.rcsb.org/download/7VSI.cif.gz) as `7VSI.cif.gz` in an external directory. The extractor checks the decompressed digest before reading coordinates. From the repository root run

```sh
python -m tools.evidence.exposure_pose /path/to/directory --check
python -m pytest tests/test_exposure_pose.py tests/test_sglt2_mesh.py
```

Omit `--check` to regenerate. The generated JS has no dependency on remote services.
