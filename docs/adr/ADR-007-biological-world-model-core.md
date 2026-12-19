# ADR-007: Decoupled Biological World Model Core & Zero-PHI Telemetry Contract

- **Status:** Accepted
- **Date:** 2026-12-19
- **Context:** As `human-worldmodel` scales in parallel across two tracks — (1) photorealistic 3D anatomy & interactive explorer graphics (Astra track: `studio3d/assets/*`, `tools/atlas/*`) and (2) deep mechanistic biological modeling — tight coupling between UI rendering and biological solvers slows iteration and causes merge conflicts.

## Decision

1. Establish `src/human_worldmodel/biology/` as the dedicated **Biological World Model Core** containing 5 decoupled, pure-Python mechanistic subsystems:
   - `OrganCrosstalkGraph` (16 directed FMA-anchored inter-organ signaling axes)
   - `CircadianClockEngine` (24-hour SCN & peripheral organ chronobiology)
   - `EndocrineSystemEngine` (HPA, HPT, Anabolic/Catabolic, RAAS homeostatic axes)
   - `PharmacokineticsEngine` (PGx CYP450/eGFR-modulated PK/PD research engine)
   - `HallmarksAgingEngine` (6 cellular Hallmarks of Aging, immune resolution, 10-year bio-age projection)
2. Unite them under `BiologicalWorldModel` and expose a stable, versioned, strictly Zero-PHI **`biological_telemetry`** dictionary inside `StudioStatePayload` (`/api/state` and `/api/simulate`).
3. Provide first-class CLI access via `hwm bio inspect|crosstalk|circadian|pkpd|aging`.

## Consequences

- **Zero Frontend Conflict:** Graphics/3D contributors can evolve WebGL2 shaders, BodyParts3D assets, and Explorer UX freely without touching biological solvers, and biological modelers can deepen ODEs/PK-PD/aging models without breaking 3D rendering tests.
- **Scientific Honesty:** Emerging cellular and aging pathways carry explicit `Abstract / Surrogate` labels, 90% uncertainty intervals, and non-diagnostic safety notices.
- **10-Year Extensibility:** Future AI Virtual Cell models, SNUH omics datasets, and clinical PK/PD calibrations can plug directly into `BiologicalWorldModel` while preserving the exact `biological_telemetry` contract.
