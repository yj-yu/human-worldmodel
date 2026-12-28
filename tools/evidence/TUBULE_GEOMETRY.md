# A tubule, an epithelial cell and a transporter

[Renal glucose accounting](TUBULE.md) · [Source registry](../../docs/15-source-index.md) · [Coordinate exporter](sglt2_mesh.py)

The 3D layers have separate scales. A tissue diameter describes a histological section, the epithelial scene illustrates polarity, and four coordinate records describe different experimental preparations. A simulated minute cannot determine which preparation applies to a molecule. Changing a view or a structural state does not set a transport rate or consume glucose.

## Tissue anchors

[Denic et al., Table 1 and Figure 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC10482069/) measured the minor axis between opposing basement membranes of oval or circular tubular profiles on kidney sections. The study followed 1,367 patients after radical nephrectomy for a tumor. In superficial, middle and deep cortex, respectively, the reported proximal tubule mean (SD) outer diameters were 54.2 (6.4), 58.1 (6.6) and 56.6 (6.5) µm. These are group descriptors from selected, fixed tissue. They cannot identify a live patient's lumen, regional glucose capacity, flow speed, or progression along one convoluted tubule.

[Vallon, Glucose transporters in the kidney](https://pmc.ncbi.nlm.nih.gov/articles/PMC7483786/) describes apical sodium-dependent uptake, predominantly via SGLT2 early and SGLT1 later along the proximal tubule, with GLUT2 on the basolateral side. The membrane gradient depends on the Na⁺/K⁺ pump. The overall renal model does not partition flux among these transporters, measure transporter counts or predict ATP consumption.

## Human SGLT2 with MAP17

Coordinate data from the [wwPDB archive, CC0](https://www.rcsb.org/pages/policies) are credited to [Cui et al., 2025](https://doi.org/10.1038/s41467-025-62421-6). The offline asset contains only the resolved alpha-carbon traces of chains A (SGLT2) and B (MAP17), helix intervals and selected non-hydrogen substrate and sodium positions. Supporting antibody chains and water are omitted. **4FDG is a fluorinated glucose analogue**, not the glucose in the simulated blood. A condition label describes the preparation. A sodium ion is displayed only if its position is present in the record.

| Record | Preparation | Resolution (Å) | A / B positions | 4FDG / Na⁺ atoms | Fitted A RMSD (Å) |
| --- | --- | ---: | ---: | ---: | ---: |
| [9KKQ](https://www.rcsb.org/structure/9KKQ) | Occluded, bound | 2.60 | 579 / 30 | 12 / 1 | reference |
| [9KMN](https://www.rcsb.org/structure/9KMN) | Inward-facing, bound | 2.47 | 572 / 30 | 12 / 0 | 1.6641 |
| [9KKW](https://www.rcsb.org/structure/9KKW) | Inward-facing, substrate-free, Na condition | 2.92 | 565 / 25 | 0 / 0 | 1.7074 |
| [9KL0](https://www.rcsb.org/structure/9KL0) | Inward-facing, substrate-free, K condition | 3.16 | 503 / 30 | 0 / 0 | 1.9805 |

Each comparison uses the same 502 resolved chain-A positions shared across the four conformations. Apply a least-squares rigid rotation with positive determinant and translation onto 9KKQ, without rescaling. Apply that same fit to chain B and the bound atoms. Root mean square displacement is computed before display quantization and refers only to those 502 points. It is not a calibrated change in affinity or a measure of coordinate confidence.

The reference view follows the annotated transmembrane spans of [UniProtKB P31639](https://www.uniprot.org/uniprotkb/P31639/entry) (topology annotations © UniProt Consortium, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), accessed December 2026). We oriented the 14 spans toward the apical exterior, averaged the unit vectors and placed MAP17 on the right. This is an approximate camera frame, not a measured bilayer. Chain indices are retained to split unresolved sections. No gap is joined. The asset stores 0.001 nm units as signed little-endian 16-bit triples with base64 transport. Sampling precision of the numeric encoding is finer than physical resolution.

## Reproduce

Download the four public records from `https://files.rcsb.org/download/{ID}.cif.gz` to a local scratch directory, preserving uppercase names. Source digests in the exporter identify the **decompressed** mmCIF bytes. The parser accepts these particular versions only. It fails closed when records change. Nothing is fetched at app startup. The tests check the packed asset without needing a download.

```sh
python tools/evidence/sglt2_mesh.py /path/to/records --check
pytest -q tests/test_sglt2_mesh.py
```
