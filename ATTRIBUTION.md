# Attribution & Third-Party Reference Anatomy Licenses

This document provides formal attribution, dataset provenance, adaptation notices, and clinical/safety disclaimers for third-party reference anatomy data and open-source formats integrated with `human-worldmodel`.

## Dual-License Separation

- **`human-worldmodel` Software**: Python backend, multiscale physiological/biomechanical solvers, WebGL2 rendering engine, and CLI tools in this repository.
- **Optional CLI atlas cache**: Packed binary meshes (`atlas.json` and `body-0.bin.gz` through `body-14.bin.gz`, ~33 MB compressed) are downloaded on demand by `hwm atlas fetch` into the gitignored local cache directory `data/atlas/bodyparts3d/` and remain subject to the upstream **CC BY 4.0** license below.
- **Bundled Studio atlas**. The repository includes a separate offline adaptation in `hwm_atlas_data.js`. The whole body, concept index and chapter thumbnails use BodyParts3D 4.0. The separate lung study uses [BodyParts3D 3.0](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/README_e.html#Sec3). BodyParts3D, Copyright© The Database Center for Life Science, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [The Studio build notes](tools/atlas/README.md) describe the source tables, mesh reduction, quantization, lighting, labeling and other adaptations.
- **Whole-body state viewer**. `hwm_world_data.js` adapts BodyParts3D 4.0 and the five lobes from 3.0 under the same CC BY 4.0 license. The overview reduces geometry, fits a separate illustrative respiratory envelope to the 4.0 chest and uses baked lighting. Cardiac motion and breathing are procedural. The dedicated lung study retains its own coordinates.
- **Binary Packing & GPU-Batched Rendering Format**: Adapted from `ashemag/human-atlas` under the **MIT License**.

---

## Meal and device transfer

Javier Gonzalez, [Mendeley Data v1](https://doi.org/10.17632/3m82byt9s3.1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The original crossover is described by [Hutchins et al., American Journal of Clinical Nutrition (2025)](https://doi.org/10.1016/j.ajcnut.2025.02.024). We selected measurement times and converted units, derived baseline changes, evaluated device agreement, fitted response models and published [aggregate scores and curves](tools/evidence/FRUIT_TRANSFER.md). The Shanghai model tested on these data is attributed below. No individual records are distributed.

The [early sensor update](tools/evidence/MEAL_SENSOR_UPDATE.md) uses the same Bath CGM visits to estimate means, covariances and regression coefficients. The Stanford breakfast results adapt [Hall et al., PLOS Biology (2018)](https://doi.org/10.1371/journal.pbio.2005143), [S6 Data](https://doi.org/10.1371/journal.pbio.2005143.s015) and [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Duke evaluation contains information from Cho, Kim, Bent and Dunn, [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, under [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/). We selected time windows, formed changes from baseline and evaluated frozen models. Only aggregate comparisons are included.

The [one-hour meal study](tools/evidence/MEAL_HOUR.md) uses Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek, [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We converted units, selected complete meal windows, fitted robust regression coefficients and calibrated interval widths on held-out people. We evaluated the model on the Duke, Hall and Bath data credited above. The app and report contain derived parameters and aggregate results only.

## Sensor agreement and tissue response

Jinhao Zhu (2022), [Diabetes Datasets-ShanghaiT1DM and ShanghaiT2DM, version 3](https://doi.org/10.6084/m9.figshare.20444397.v3), Figshare, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [Zhao et al., Scientific Data (2023)](https://doi.org/10.1038/s41597-023-01940-7). We selected paired rows, derived 15-minute sensor changes, estimated a robust regression and computed participant-balanced aggregate scores. The [study](tools/evidence/SENSOR_GAP.md), derived coefficients, comparison assets and [report](docs/research/sensor-gap.html) contain no individual records.

The illustrative tissue equilibration range follows [Cobelli et al. (2016)](https://doi.org/10.1089/dia.2016.0112) and [Schiavon et al. (2015)](https://doi.org/10.1089/dia.2015.0119). [Basu et al. (2013)](https://doi.org/10.2337/db13-1132) address first tracer detection. The cutaway, sensing element and moving markers are procedural illustrations. The molecular view reuses the [wwPDB Chemical Component Dictionary GLC and BGC structures](tools/atlas/GLUCOPYRANOSE.md).

## Branched glucose reference

[Sim, Windahl, Moeller and Henriksen, PDB 4J3W](https://doi.org/10.2210/pdb4j3w/pdb), [Møller et al., Journal of Molecular Biology (2015)](https://doi.org/10.1016/j.jmb.2014.12.019). The [structural extract](tools/atlas/GLUCAN.md) contains only carbohydrate chain B coordinates and bonds, local samples from the [PDBe map](https://www.ebi.ac.uk/pdbe/entry-files/download/4j3w.ccp4), and residue metrics from the wwPDB validation report. PDB archive data are available under [CC0](https://www.rcsb.org/pages/policies). [EMBL-EBI terms](https://www.ebi.ac.uk/about/terms-of-use) apply to PDBe services. Colours, contours and measurements are generated locally. The ligand was bound to a barley enzyme. It serves as a chemical reference, separate from human physiology.

## Gas exchange

- Carlo Biancardi, Renata Bona and Alberto Parada (2025), [Breath-by-breath cardiometabolic data during lateral walking](https://doi.org/10.60895/redata/gxgohs). Carol Torres, Carlo Biancardi and Gabriel Fábrica (2025), [Breath-by-breath cardiometabolic data during walking and tango walk at self-selected speed](https://doi.org/10.60895/redata/mzjkha). REDATA, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We formed minute bins, estimated parameters on the first release and tested transfer to the second. The browser includes aggregate errors, coefficients and summary percentiles. [Analysis and modifications](tools/evidence/GAS_EXCHANGE.md).
- Carlo Massimo Biancardi (2020) with Germán Pequera, Renata Bona, Artur Bonezi and Patricia Polero, [locomotion data, Mendeley Data v1](https://doi.org/10.17632/vmwrtj29kr.1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We reduced three columns to contiguous eligible minutes and evaluated [aggregate errors](tools/evidence/ANCHOR_GAS.md). Only summary statistics and source metadata are included.
- Pulmonary transit uses five stage means derived from [Bouwsema, Tedjasaputra and Stickland (2017)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5401957/). [Reading procedure and equations](tools/evidence/PULMONARY_TRANSIT.md).
- The chest uses the existing BodyParts3D adaptation. The [micro views](docs/88-gas.md) use procedurally constructed surfaces with dimensions and shape constraints from the cited anatomical literature. No publication images or participant scans are included.

## Uphill motion

[Inclined walking](tools/evidence/INCLINE.md) uses [Gregg, Reznick, Embry, Neuman, Bolivar and Fey (2021), Normalized Dataset](https://doi.org/10.6084/m9.figshare.14558184.v1), [CC0](https://creativecommons.org/publicdomain/zero/1.0/). We pooled and retimed lower-limb profiles for the atlas and computed held-out group errors. The chair transfer reuses the [COMFI attribution and transformations](tools/evidence/CHAIR.md).

## Interrupted sitting

[Paired responses to short walking breaks](tools/evidence/MEAL_BREAKS.md) adapt S1 Data from [Peddie et al., PLOS ONE 2021](https://doi.org/10.1371/journal.pone.0244841), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We calculated paired contrasts, model errors and aggregate bootstrap intervals. No participant records are shipped.

## Voiding replay

- `hwm_void_mesh.js` adapts the BodyParts3D bladder and urinary tract credited below. It clips and deforms the mesh, adds an inner wall and a cut rim, adjusts the distal ureter display and supplies illustrative materials.
- Almas F, Dasdelen MF, Seyhan Z, et al. [Reassessing Normal Voiding Standards](https://doi.org/10.3390/jcm13102857), *J Clin Med* 2024, 13, 2857. Figure 5 and Supplementary Figure S2 © the authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We digitized and analyzed the plots. `hwm_void_curve_data.js` contains pooled, normalized values and fitted timing constants from Figure 5. [Curve study](tools/evidence/VOID_CURVE.md) and [repeat study](tools/evidence/VOID_REPEAT.md) document transformations, units and limitations.

## Sensor glucose and pulse

- Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek, [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We converted QRS timing to pulse, binned paired signals, encoded diaries, trained recurrent networks and calibrated sensor ranges. See [the model and study](tools/evidence/SENSOR_CALIBRATION.md).
- Contains information from Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, made available under the [ODC Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/).
- Sean Pikulin, [Glucdict – Wearable Sensors and CGM v1](https://doi.org/10.6084/m9.figshare.25939312.v1), Figshare, 2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). For both transfer releases we aligned glucose and pulse, replayed delivery and summarized held-out errors. See [personal feedback](tools/evidence/PERSONAL_FEEDBACK.md). No individual traces are included.

## 1. BodyParts3D 4.0 — 3D Reference Human Anatomy (CC BY 4.0)

> **BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.**

- **Dataset**: BodyParts3D 4.0 (`isa_BP3D_4.0_obj_99.zip`, including IS-A and PART-OF anatomical ontology tables)
- **Rights Holder**: The Database Center for Life Science (DBCLS), Joint Support-Center for Data Science Research, Research Organization of Information and Systems (ROIS)
- **Official License Statement**: <https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html>  
  *(License updated 2025-02-27 to CC BY 4.0 International; this official DBCLS re-licensing supersedes legacy CC BY-SA 2.1 Japan header comments retained inside historical source OBJ files.)*
- **License Text**: Creative Commons Attribution 4.0 International (CC BY 4.0) — <https://creativecommons.org/licenses/by/4.0/>
- **Official Download Archive**: <https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html>
- **Primary Citation**:  
  Mitsuhashi, N., Fujieda, K., Tamura, T., Kawamoto, S., Takagi, T., & Okubo, K. (2009). *BodyParts3D: 3D structure database for anatomical concepts*. **Nucleic Acids Research**, 37(Database issue), D782–D785.  
  DOI: <https://doi.org/10.1093/nar/gkn613>

### Summary of Adaptations

The optional CLI cache for `human-worldmodel` applies the following documented transformations to the original BodyParts3D 4.0 OBJ release:

1. **Coordinate Frame Standardization**: Converted from millimeters (Z-up) to meters (Y-up, `+X` Left, `+Z` Anterior) with plantar soles aligned to `Y = 0` (reference standing height `1.730 m`).
2. **Geometry Optimization & Quantization**: Simplified via `meshoptimizer` (0.2% maximum relative geometric error), quantized vertex normals to signed 16-bit integers (`Int16 × 3`, scaled by `32767`), and packed into 15 strictly 4-byte-aligned gzipped binary chunks (`body-0.bin.gz` .. `body-14.bin.gz`) with an accompanying `atlas.json` manifest covering 2,234 individually selectable meshes, 3,432 FMA concepts, and 15 anatomical systems.
3. **Multiscale Digital Twin Integration (`human-worldmodel`)**: Coupled with `human-worldmodel`'s 9 mechanistic Bio-Plugins via per-structure GPU telemetry textures, 3-axis anatomical cross-section clipping planes, bilingual Korean/English FMA search, seamless zoom into L5 cellular metabolism, and optional local-only SNUH MRI TotalSegmentator mesh overrides (`.stl`/`.obj`/`.glb`) by FMA ID or slot.

---

## 2. Foundational Model of Anatomy (FMA) Ontology

Anatomical concept identifiers (`FMA*`) and transitive partonomy relationships (`concepts[].elements[]`) in `atlas.json`, the Studio `FMA_INDEX` and `TOTALSEGMENTATOR_AND_SLOT_TO_FMA` reference the **Foundational Model of Anatomy (FMA)** ontology developed by the Structural Informatics Group at the University of Washington.

- **Primary Citation**:  
  Rosse, C., & Mejino, J. L. V., Jr. (2003). *A reference ontology for biomedical informatics: the Foundational Model of Anatomy*. **Journal of Biomedical Informatics**, 36(6), 478–500.  
  DOI: <https://doi.org/10.1016/j.jbi.2003.11.007>

---

## 3. `ashemag/human-atlas` (MIT License)

The packed binary chunk format (`atlas.json` + `body-0..14.bin.gz`), 15-system curation, and GPU-batched DataTexture rendering architecture are adapted from **`ashemag/human-atlas`**:

- **Repository**: <https://github.com/ashemag/human-atlas>
- **Pinned Reference Commit**: `1c38bf35c254a891200d3cedecfd57abebe83d8d`
- **Copyright**: Copyright (c) 2026 ashemag
- **License**: MIT License (<https://opensource.org/licenses/MIT>)
- **Upstream Attribution Reference**: <https://github.com/ashemag/human-atlas/blob/1c38bf35c254a891200d3cedecfd57abebe83d8d/public/ATTRIBUTION.md>

---

## 4. HuBMAP Human Reference Atlas (CCF-HRA) — Companion / Historical Reference

The HuBMAP Human Reference Atlas (CCF-HRA) 3D Reference Organ Set is cited here strictly as a **companion and historical reference** for future multi-sex and organ-scale anatomical harmonization. **No HuBMAP CCF-HRA meshes are included in the current BodyParts3D 4.0 male atlas pack.**

- **Reference Dataset**: Kristen Browne and Heidi Schlehlein, Human Reference Atlas / HuBMAP, *3D Reference Organ Set for Female v1.5* (2023)
- **License**: Creative Commons Attribution 4.0 International (CC BY 4.0) — <https://creativecommons.org/licenses/by/4.0/>
- **DOI**: <https://doi.org/10.48539/HBM352.BTSQ.586>
- **Dataset URI**: <https://lod.humanatlas.io/ref-organ/united-female/v1.5>

---

## 5. Anatomical Scope, Non-Diagnostic, ALARA & Zero-PHI Notices

1. **Reference Anatomy Scope & Honest Fidelity (`L0` → `L2–L4`)**: BodyParts3D 4.0 represents an adult male reference body (derived from the TARO whole-body MRI dataset with anatomical illustration refinements). All reference atlas structures are explicitly labeled as **`L0 Reference Atlas (BodyParts3D 4.0)`** until overridden locally by subject-specific non-ionizing MRI meshes (e.g., SNUH 3T Dixon MRI + TotalSegmentator `.stl`/`.obj`/`.glb`), which elevate individual structures to **`L2–L4 Subject-Calibrated`**.
2. **Non-Diagnostic Disclaimer**: `human-worldmodel` and its 3D reference anatomy viewer are **educational and research tools only — not a clinical, diagnostic, prognostic, or surgical tool**. Never use simulated states or reference anatomy overlays as a substitute for licensed medical evaluation.
3. **ALARA Principle**: Subject anatomical personalization strictly prioritizes non-ionizing imaging modalities (MRI, ultrasound, 3D optical surface scans) and never recommends ionizing radiation (CT/PET/X-ray) solely for digital twin calibration.
4. **Zero-PHI & Local-First Policy**: The downloaded reference atlas pack resides exclusively in gitignored `data/atlas/bodyparts3d/` and contains zero personal health information (PHI). Any subject-specific MRI meshes loaded into `hwm studio` remain strictly local in browser memory or the subject's local-only `TwinStore` and are never committed to Git.

See also [README.md](README.md) and [08. 5-Scale Photorealistic 3D Multiscale Studio Specification](docs/08-3d-multiscale-studio-spec.md).

## Seoul river walks

The [two Seoul map extracts](src/human_worldmodel/studio3d/assets/hwm_han_data.js) and [bridge and islet outlines](src/human_worldmodel/studio3d/assets/hwm_han_spans.js) are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived database is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Build notes](tools/atlas/HAN_PARKS.md) identify the original objects, coordinate conventions, transformations, credits and modelled details.

[Distant building envelopes](src/human_worldmodel/studio3d/assets/hwm_han_blocks.js) are a derivative database shared under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Overture Maps Foundation](https://docs.overturemaps.org/attribution/), release 2026-12-16.0, accessed 2026-12-26. Filtered, projected and simplified from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and Qian Shi et al. (2023), [A first high-quality vector data of buildings in East Asian countries based on a comprehensive large-scale mapping framework](https://doi.org/10.5281/zenodo.8174931), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

[Tree and built-up land fractions](src/human_worldmodel/studio3d/assets/hwm_han_cover.js) aggregate [ESA WorldCover 2021 v200](https://doi.org/10.5281/zenodo.7254221), Zanaga et al. (2022), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.

[Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) supplies the distant ridgeline. Distant terrain produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
