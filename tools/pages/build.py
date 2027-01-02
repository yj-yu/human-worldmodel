"""Make a self-contained, read-only demonstration site from the packaged Studio."""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import quote

from human_worldmodel.studio3d import (
    STUDIO_JS_ASSETS,
    build_studio_html,
    build_studio_payload,
)
from human_worldmodel.studio3d.bundle import serialize_embedded_json

HERE = Path(__file__).resolve().parent
# (script, constant, stream name). The scene and search index use the
# packaged bounds immediately. Only the vertex streams are deferred.
GEOMETRY = (
    ("hwm_atlas_data.js", "REF_DATA", "body"),
    ("hwm_atlas_details.js", "LUNG_DATA", "lung"),
    ("hwm_atlas_details.js", "RENAL_DATA", "renal"),
    ("hwm_kidney_data.js", "KIDNEY_DATA", "kidney"),
    ("hwm_kidney_time_data.js", "KIDNEY_CLOCK", "kidneyTime"),
    ("hwm_kidney_late_data.js", "KIDNEY_LATE", "kidneyLate"),
)


def publish(assets: Path, name: str, data: bytes) -> tuple[str, str, int, bool]:
    stem = Path(name).stem + "-" + hashlib.sha256(data).hexdigest()[:16]
    (assets / (stem + Path(name).suffix)).write_bytes(data)
    packed = len(data) > 64 * 1024
    if packed:
        (assets / (stem + ".bin")).write_bytes(gzip.compress(data, compresslevel=6, mtime=0))
    return name, stem, len(data), packed


def publish_microscopy(assets: Path) -> str:
    """The verified, already compressed field is only fetched on request."""
    from human_worldmodel.studio3d.bundle import read_studio_asset

    meta = json.loads(
        read_studio_asset("hwm_islet_native_meta.js")
        .split(".IsletNativeMeta = ", 1)[1]
        .removesuffix(";\n")
    )
    payload = (HERE.parent / "atlas" / "islet_native.pack").read_bytes()
    digest = hashlib.sha256(payload).hexdigest()
    if digest != meta["sha256"] or len(payload) != meta["bytes"]:
        raise ValueError("Optional islet field and manifest disagree")
    name = f"islet-{digest[:16]}.pack"
    (assets / name).write_bytes(payload)
    return name


def generated_table(source: bytes) -> bool:
    """Recognize a whole generated JSON assignment, excluding any executable tail."""
    content = source.strip()
    while content.startswith((b"//", b"/*")):
        end = b"\n" if content.startswith(b"//") else b"*/"
        _, sep, content = content.partition(end)
        if not sep:
            return False
        content = content.lstrip()
    match = re.match(
        rb"(?:globalThis\.HWMStudio|\(globalThis\.HWMStudio \|\|= \{\}\))"
        rb"\.\w+\s*=\s*(Object\.freeze\()?([\[{])",
        content,
    )
    if not match:
        return False
    suffix = b");" if match[1] else b";"
    if not content.endswith(suffix):
        return False
    try:
        json.loads(content[match.start(2):-len(suffix)])
    except (ValueError, RecursionError):
        return False
    return True


def byte_groups(items: list[tuple[str, int]], limit: int) -> list[list[str]]:
    """First-fit packing of whole modules. Execution order comes from the manifest."""
    bins: list[list[str]] = []
    free: list[int] = []
    for name, size in items:
        slot = next((i for i, room in enumerate(free) if room >= size), len(free))
        if slot == len(free):
            free.append(limit)
            bins.append([])
        free[slot] -= size
        bins[slot].append(name)
    return bins


def table_groups(scripts: list[tuple[str, bytes]], limit: int) -> dict[str, str]:
    """Pack generated tables independently so UI changes don't invalidate them."""
    # Generated arrays that predate or omit the _data suffix participate
    # in the same stable packing as the other tables. For example the DEM
    # and reach weights can occupy spare space without depending on UI code.
    names = {
        "hwm_atlas_details.js",
        "hwm_atlas_artwork.js",
        "hwm_lab_art.js",
        "hwm_home_light.js",
        "hwm_home_floor.js",
        "hwm_han_relief.js",
        "hwm_reach_weights.js",
        "hwm_studies.js",
        "hwm_meal_sample.js",
        "hwm_dynamics_example.js",
        # Stable numerical models can share the cache lifetime of their data.
        # Leave frequently changed controls in the small code packs.
        "hwm_wrist_model.js", "hwm_daily_model.js",
        "hwm_cgm_resolution_model.js", "hwm_meal_update_model.js",
    }
    tables = [
        (name, len(data))
        for name, data in scripts
        if len(data) <= limit and (name in names or name.endswith("_data.js") or generated_table(data))
    ]
    bins = byte_groups(sorted(tables, key=lambda row: (-row[1], row[0])), limit)
    return {
        name: f"hwm_tables_{i}.js"
        for i, group in enumerate(bins, 1)
        if len(group) > 1
        for name in group
    }


def compact_spaces(source: bytes) -> bytes:
    """Lossless four-space abbreviation for LF-wrapped controller sources.

    The first byte of a Studio module is a newline. A leading tab in
    transit marks a compact module. Literal tabs take the untouched path.
    Expansion happens on the whole text before parsing, including string
    literals and templates. There is no JavaScript token rewriting.
    """
    if not source.startswith(b"\n"):
        raise ValueError("Expected a newline before the Studio module")
    if b"\t" in source or b"    " not in source:
        return source
    return b"\t" + source.replace(b"    ", b"\t")


def script_packs(
    assets: Path, scripts: list[tuple[str, bytes]], *, compact: bool = False
) -> tuple[list, list]:
    """Batch small scripts, preserving the bytes, names and order of all inline modules.

    Large data modules retain their own cache keys across UI edits. Modules
    never rely on implicit concatenation or JS character counts as byte offsets.
    """
    standalone = 1024 * 1024
    limit = 2 * standalone
    # The whole-body overview already occupies a dedicated asset. Keep
    # the regional surfaces, their measured stance curves and walking
    # poses together. A UI-only edit must not invalidate these tables.
    # Decode the details only when a user opens them.
    body = {
        "hwm_world_data.js", "hwm_digestive_data.js", "hwm_bile_mesh.js", "hwm_cardiac_data.js", "hwm_urinary_data.js",
        "hwm_pulse_mesh.js", "hwm_achilles_mesh.js", "hwm_hand_mesh.js", "hwm_arch_mesh.js",
        "hwm_muscle_oxygen_mesh.js", "hwm_muscle_oxygen_data.js", "hwm_effort_limb.js",
        "hwm_gait_data.js", "hwm_walkway_motion.js", "hwm_gait_rig.js", "hwm_live_motion.js",
        "hwm_math.js", "hwm_anatomy_geom.js", "hwm_gl_pbr.js", "hwm_mesh_loaders.js",
        # Keep the whole-body blood transfer matrix and physical kernels
        # with the atlas. Editing a study control still uses the small packs.
        "hwm_exposure_circulation_data.js", "hwm_exposure_circulation.js",
        "hwm_exposure_graph.js", "hwm_exposure_course.js",
        "hwm_exposure_validation_data.js", "hwm_exposure_validation.js",
        # Keep the virtual cohort's frozen survey weights and PK/PD
        # calculations with the other whole-body models, separate from UI.
        "hwm_trial_data.js", "hwm_trial_engine.js", "hwm_trial_parallel.js", "hwm_trial_cells.js",
        "hwm_trial_levels.js", "hwm_trial_targets.js", "hwm_trial_variation.js",
        "hwm_trial_matching.js", "hwm_trial_renal.js", "hwm_trial_followup.js", "hwm_trial_pioneer.js", "hwm_trial_joint.js",
        # Keep the parametric skin geometry with the body atlas and
        # leave the frequently changed trial controls in the code packs.
        "hwm_skin_model.js",
        # Cache the intraday physiology kernel with its body models.
        # Trial views can then change without overflowing the small packs.
        "hwm_dynamics.js", "hwm_thermal_network.js",
        # Fitted glucose curves and uncertainty bands are paired snapshots.
        "hwm_blood_curve_data.js", "hwm_blood_bands_data.js",
        # Cache the apartment avatar's parametric surfaces with the atlas.
        "hwm_home_avatar.js",
        # Share the digestive and tissue rendering paths with their meshes.
        "hwm_gastric_render.js", "hwm_meal_ride_mesh.js", "hwm_bile_raster.js",
        "hwm_tissue_mesh.js", "hwm_tissue_render.js", "hwm_depth_raster.js",
        "hwm_swallow_mesh.js", "hwm_bolus_mesh.js", "hwm_mouth_mesh.js", "hwm_body_response_mesh.js",
        "hwm_pathway_mesh.js", "hwm_wrist_mesh.js", "hwm_thermal_mesh.js",
        "hwm_achilles_data.js", "hwm_achilles_speeds.js", "hwm_hand_data.js",
        "hwm_body.js", "hwm_body_finish.js", "hwm_thorax.js", "hwm_body_digestive.js",
        # The motion kernels share the native heart, ventricle and arterial
        # surfaces. Keep labels, controls and editable fits in the UI packs.
        "hwm_cardiac_motion.js", "hwm_body_heart.js", "hwm_cardio_clock.js",
        "hwm_lv.js", "hwm_lv_data.js", "hwm_lv_render.js",
        "hwm_pulse_wave.js", "hwm_pulse_data.js", "hwm_pulse_width.js", "hwm_pulse_width_data.js",
        "hwm_body_response.js", "hwm_body_ray.js", "hwm_body_sparks.js", "hwm_body_playback.js",
        "hwm_urinary.js", "hwm_urinary_render.js", "hwm_body_tract.js",
        "hwm_void_clock.js", "hwm_void_curve_data.js",
        "hwm_jet_trigone.js", "hwm_jet_path.js", "hwm_jet_mesh.js", "hwm_jet_render.js",
        "hwm_jet_clock.js", "hwm_jet_draw.js", "hwm_jet_allocation.js", "hwm_jet_trace.js",
        "hwm_jet_sources.js", "hwm_jet_journey.js", "hwm_jet_dwell.js",
    }
    # Bundle stable microscopic geometry with the standalone islet array.
    # Keep these bytes out of the small code packs and the much larger
    # whole-body asset. A view edit should invalidate neither geometry pack.
    micro = {
        # Keep the anatomical index, reference plates and meshes in one
        # geometry cache. The index alone occupies nearly a full table
        # request, pushing the smallest studies into the UI fallback.
        "hwm_atlas_data.js", "hwm_atlas_details.js", "hwm_atlas_artwork.js",
        # Only small descriptors go into the shared geometry pack.
        "hwm_kidney_data.js", "hwm_kidney_time_data.js", "hwm_kidney_late_data.js",
        # The smaller geometry pack also holds the static atlas renderer
        # and the room's baked light, floor surfaces and mesh materials.
        # This leaves room for the fitted motion tables without growing
        # the largest geometry request or mixing data with controls.
        "hwm_atlas_renderer.js", "hwm_home_light.js", "hwm_home_floor.js",
        "hwm_home_mesh.js", "hwm_home_materials.js",
        "hwm_islet_network.js", "hwm_islet_data.js", "hwm_glomerulus_data.js", "hwm_sglt2_data.js",
        "hwm_gas_mesh.js", "hwm_tubule_mesh.js", "hwm_sglt2_mesh.js", "hwm_micro_mesh.js",
        "hwm_void_mesh.js", "hwm_liver_mesh.js", "hwm_liver_detail.js", "hwm_glycogen_mesh.js", "hwm_liver_lens.js",
        "hwm_epithelium.js", "hwm_villus_geometry.js", "hwm_renal_surfaces.js",
        # Keep the coordinate frames, section algorithms and projection kernels
        # together. Controls and annotations stay in the editable code packs.
        "hwm_glucan_data.js", "hwm_glucan.js", "hwm_glucan_render.js",
        "hwm_micro_spheres.js", "hwm_micro_render.js",
        # Keep stable tissue layers and molecular pathway scenes with the
        # microscopic geometry they illustrate. Trial controls remain separate.
        "hwm_tissue_scene.js", "hwm_pathway_scene.js",
        "hwm_glucopyranose_data.js", "hwm_plasma_render.js",
        "hwm_glut3_data.js", "hwm_glut3.js", "hwm_glut3_mesh.js",
        "hwm_glut3_camera.js", "hwm_glut3_cpu.js", "hwm_glut3_gpu.js",
        "hwm_neuro_volume.js", "hwm_neuro_mri.js", "hwm_neuro_mesh.js", "hwm_neuro_cast.js", "hwm_neuro_gpu.js",
        "hwm_motor_maps.js", "hwm_motor_render.js", "hwm_motor_time_pixels.js", "hwm_motor_time_render.js",
        "hwm_motor_history.js",
        "hwm_motor_foot.js", "hwm_motor_effector.js", "hwm_motor_sequence_scene.js",
        "hwm_motor_sequence.js", "hwm_motor_sequence_files.js",
        "hwm_motor_sequence_markup.js", "hwm_motor_sequence_lab.js",
        "hwm_projection_geometry.js", "hwm_projection_physics.js",
        "hwm_projection_scan.js", "hwm_projection_pixels.js",
        "hwm_projection_pipeline.js", "hwm_projection_model.js",
        "hwm_projection_markup.js", "hwm_projection_drawing.js",
        "hwm_projection_input.js", "hwm_projection_files.js",
        "hwm_projection_read.js", "hwm_projection_lab.js",
        # Share the paired surface calibration and the generated airway
        # arrays with the breathing, flow and deformation kernels.
        "hwm_lung_model.js", "hwm_lung_surface.js", "hwm_lung_render.js", "hwm_breath_data.js",
        "hwm_airway_data.js", "hwm_airway_distal_data.js", "hwm_expiration_data.js",
        "hwm_airway_routes.js", "hwm_expiration_python.js",
        "hwm_airway_tag.js", "hwm_tidal_cycle.js", "hwm_tidal_input.js",
        "hwm_tidal_markup.js", "hwm_tidal_plot.js", "hwm_tidal_read.js",
        "hwm_tidal_controls.js", "hwm_tidal_files.js",
        "hwm_expiration_model.js", "hwm_expiration_input.js",
        "hwm_expiration_tracers.js", "hwm_expiration_scene.js",
        "hwm_airway_joint.js", "hwm_airway_travel.js",
        "hwm_airway_shell.js", "hwm_airway_raster.js",
        "hwm_airway_probe.js", "hwm_airway_flow.js",
        "hwm_airway_material.js", "hwm_airway_shaders.js",
        "hwm_airway_gl.js", "hwm_airway_navigation.js",
        "hwm_airway_map.js", "hwm_airway_hud.js",
        "hwm_airway_viewport.js", "hwm_airway_markup.js",
        "hwm_airway_read.js", "hwm_airway_controls.js",
        "hwm_expiration_chart.js", "hwm_expiration_files.js",
        "hwm_expiration_scores.js", "hwm_expiration_review.js",
        "hwm_expiration_markup.js", "hwm_expiration_read.js",
        "hwm_expiration_gestures.js", "hwm_expiration_lab.js",
        # Stable renal transport paths and sampling kernels accompany
        # the urinary surfaces. Keep the interactive controls in code packs.
        "hwm_exposure_routes_data.js", "hwm_exposure_paired_data.js",
        "hwm_exposure_offsets_data.js", "hwm_exposure_response_data.js",
        "hwm_exposure_flow.js", "hwm_exposure_routes.js", "hwm_exposure.js",
        "hwm_exposure_paired.js", "hwm_exposure_offsets.js", "hwm_exposure_response.js", "hwm_exposure_audit.js",
        "hwm_exposure_scene.js", "hwm_exposure_pet_data.js", "hwm_exposure_pet.js",
        "hwm_kidney_raster.js", "hwm_kidney_gl.js", "hwm_kidney_shaders.js", "hwm_kidney_scene.js",
        "hwm_exposure_pose.js", "hwm_exposure_micro.js", "hwm_exposure_tract.js",
        "hwm_exposure_bank.js", "hwm_exposure_cases.js",
        "hwm_renal_renderer.js", "hwm_islet_trace_render.js",
        "hwm_liver_render.js", "hwm_gas_render.js", "hwm_tubule_render.js",
        "hwm_islet_render.js", "hwm_islet_graph_render.js", "hwm_islet_sections_render.js",
        "hwm_pancreas_slice.js", "hwm_pancreas_cut.js", "hwm_islet_sections.js", "hwm_islet_graph.js",
    }
    available = {name for name, _ in scripts}
    fixed = {}
    for group, target in ((body, "hwm_body_geometry.js"), (micro, "hwm_micro_geometry.js")):
        if group <= available:
            fixed.update(dict.fromkeys(group, target))
    tables = table_groups([(n, data) for n, data in scripts if n not in fixed], limit)
    tables.update(fixed)
    isolated = {name for name, data in scripts if name not in tables and len(data) >= standalone}
    if compact:
        # Keep geometry and generated tables byte-identical across UI changes.
        # The loader interprets the first byte only after digest verification.
        if any(not data.startswith(b"\n") for _, data in scripts):
            raise ValueError("Expected LF-wrapped Studio scripts")
        scripts = [
            (name, data if name in tables or name in isolated else compact_spaces(data))
            for name, data in scripts
        ]
    # Leave the compact packs alone for small builds. If a larger studio
    # spills out of its initial request budget, grow in 256 KiB increments.
    # Keep an upper bound on bytes to retry even when that budget is full.
    slots = 12 - len(isolated) - len(set(tables.values()))
    small = sum(len(data) for name, data in scripts if name not in tables and name not in isolated)
    # If a sparse last table pack would displace a full code pack, return
    # that tail to the small-module pool. Never evict a large stable asset
    # or raise the per-request limit to save a round trip.
    if small > slots * limit and tables:
        totals: dict[str, int] = {}
        for name, data in scripts:
            if name in tables:
                group_name = tables[name]
                totals[group_name] = totals.get(group_name, 0) + len(data)
        tail = min(totals, key=totals.__getitem__)
        if totals[tail] < standalone and small + totals[tail] <= (slots + 1) * limit:
            tables = {name: group for name, group in tables.items() if group != tail}
            slots += 1
            small += totals[tail]
    slots = max(1, slots)
    unit = 256 * 1024
    steps = (small + slots * unit - 1) // (slots * unit)
    pack_size = min(8, max(6, steps)) * unit
    # Preserve the usual groups when they fit. A large controller late in
    # the manifest can otherwise force another request despite enough room
    # overall. Reserve large items first only if that saves a request.
    code = [(name, len(data)) for name, data in scripts if name not in tables and name not in isolated]
    packs = byte_groups(code, pack_size)
    if len(packs) > slots:
        alternate = byte_groups(sorted(code, key=lambda row: (-row[1], row[0])), pack_size)
        if len(alternate) < len(packs):
            packs = alternate
    destinations = {name: f"hwm_pack_{i}.js" for i, group in enumerate(packs, 1) for name in group}
    destinations.update(tables)
    blobs: list[tuple[str, bytes | bytearray]] = []
    modules = []
    groups: dict[str, tuple[int, bytearray]] = {}
    for name, source in scripts:
        if name in isolated:
            modules.append([name, len(blobs), 0, len(source)])
            blobs.append((name, source))
            continue
        target = destinations[name]
        if target not in groups:
            buf = bytearray()
            groups[target] = len(blobs), buf
            blobs.append((target, buf))
        slot, buf = groups[target]
        modules.append([name, slot, len(buf), len(source)])
        buf.extend(source)
    files = [publish(assets, name, bytes(data)) for name, data in blobs]
    return files, modules


# Each 4.0 group occupies a contiguous run in the original byte stream.
# Group small, commonly co-visible batches to avoid a request per surface.
# Group membership only affects transfer size. The renderer decides which
# resources a view needs from its real mask, including faint guide surfaces.
REGIONS = {
    "heart": {"heart", "valves", "cardiac vein", "chamber", "coronary", "aortic", "caval",
              "pulmonary", "pulmonary vein"},
    "brain": {"brain", "brainstem", "deep brain", "cerebellum", "ventricles", "white matter",
              "meninges", "nerves", "sensory"},
    "cerebral": {"cerebral arteries"},
    "eye": {"eyeball", "ocular attachments", "aqueous", "cornea"},
    "abdomen": {"liver", "bile", "spleen", "hepatic arteries", "hepatic veins", "portal",
                "kidney", "renal arteries", "renal veins", "urinary", "reproductive", "endocrine"},
    "gut": {"digestive"},
    "airways": {"airway", "bronchi", "pulmonary arteries", "pulmonary veins"},
    "spine": {"spine", "discs"},
    "bones": {"pelvis", "thorax", "arm bones", "leg bones", "bone", "tendon"},
    "skull": {"skull"},
    "vessels": {"arteries", "veins"},
    "muscle": {"muscle", "erector spinae", "calf", "deltoids", "upper arm",
               "pectorals", "quadriceps", "gluteals", "hamstrings"},
}


def lung_pages(assets: Path, data: bytes, source: bytes) -> list[dict]:
    """Split the packed 3.0 study at its existing subdivision boundaries.

    Only the starting surfaces travel with the simulator. Offsets reassemble
    the original stream byte-for-byte for the atlas and standalone export.
    """
    index = json.loads(source.split(b"const LUNG_INDEX=", 1)[1].split(b";\n", 1)[0])
    base, extra = [], []
    start = 0
    for row in index:
        end = start + row[8]
        pos = start
        # Match the variable-width coordinate and triangle codes in
        # build_atlas.pack. Skip the light byte following each vertex.
        for _ in range(row[10]):
            for _ in range(3):
                while data[pos] & 128:
                    pos += 1
                pos += 1
            pos += 1
        for _ in range(row[11]):
            code = data[pos]
            pos += 1
            if code >= 240:
                pair = data[pos]
                pos += 1 + max(0, (pair & 15) - 13) + max(0, (pair >> 4) - 13)
            pos += max(0, (code & 15) - 13)
        if not start < pos < end:
            raise ValueError("Missing lung subdivision data")
        base.append((row[3], start, pos))
        extra.append((row[3], pos, end))
        start = end
    if start != len(data):
        raise ValueError("Incomplete lung index")

    def page(name, ranges):
        payload = b"".join(data[a:b] for _, a, b in ranges)
        return {"file": publish(assets, name, payload), "ranges": ranges}

    return [{**page("hwm_breath.lod", base), "primary": True}, page("hwm_lung.mesh", extra)]


def atlas_records(
    data: bytes, source: bytes, labels: list[str], *, parents: set[str] | None = None
) -> bytes:
    """Select whole records. Paired surfaces require an explicit decoded parent."""
    keys = set(labels)
    if not keys or len(keys) != len(labels):
        raise ValueError("Invalid atlas selection")
    index = json.loads(source.split(b"const REF_INDEX=", 1)[1].split(b";\n", 1)[0])
    offset = 0
    parts = []
    for row in index:
        end = offset + row[8]
        if row[0] in keys:
            if len(row) > 12 and (not parents or index[row[12]][0] not in parents):
                raise ValueError("Paired atlas part depends on a different surface")
            parts.append(data[offset:end])
            keys.remove(row[0])
        offset = end
    if keys or offset != len(data):
        raise ValueError("Incomplete atlas selection")
    return b"".join(parts)


def cardiac_records(data: bytes, source: bytes) -> bytes:
    """Copy the original walls, chambers, valves and coronary network for offline use."""
    index = json.loads(source.split(b"const REF_INDEX=", 1)[1].split(b";\n", 1)[0])
    groups = {"heart", "chamber", "valves", "coronary", "cardiac vein"}
    keys = [row[0] for row in index if row[3] in groups]
    if len(keys) != 84 or not {"FJ2422", "FJ2423", "FJ2424", "FJ2425"} <= set(keys):
        raise ValueError("Incomplete cardiac selection")
    return base64.b64encode(atlas_records(data, source, keys))


def pulse_records(data: bytes, source: bytes, html: str) -> bytes:
    """Keep the native mapped artery surfaces available in the first render."""
    match = re.search(r"const pulseIds\s*=\s*'([0-9 ]+)'", html)
    if not match:
        raise ValueError("Missing arterial records")
    labels = ["FJ" + v for v in match.group(1).split()]
    required = {"FJ1846", "FJ3413", "FJ3411", "FJ3427", "FJ2242", "FJ2087",
                "FJ3078", "FJ3081", "FJ3499", "FJ3640", "FJ3644", "FJ3442"}
    if len(labels) != 39 or not required <= set(labels):
        raise ValueError("Incomplete arterial selection")
    return base64.b64encode(atlas_records(data, source, labels))


def cycling_records(data: bytes, source: bytes, html: str) -> bytes:
    """Add proximal and vascular records. Reuse the calf module's 67 records."""
    match = re.search(r"const cyclingIds\s*=\s*'([0-9 ]+)'", html)
    lower = re.search(r"const achillesIds\s*=\s*'([0-9 ]+)'", html)
    if not match or not lower:
        raise ValueError("Missing right leg records")
    labels = ["FJ" + v for v in match[1].split()]
    if (
        len(labels) != 82 or not {"FJ1442", "FJ1395", "FJ2170", "FJ3152"} <= set(labels)
        or not {"1397", "1439"} <= set(lower[1].split())
        or set(match[1].split()) & set(lower[1].split())
    ):
        raise ValueError("Incomplete cycling selection")
    return base64.b64encode(atlas_records(data, source, labels))


def effort_records(data: bytes, source: bytes, html: str) -> bytes:
    """The left residuals depend on right records already in the body pack."""

    def selection(name: str) -> set[str]:
        match = re.search(rf"const {name}Ids\s*=\s*'([0-9M ]+)'", html)
        if not match:
            raise ValueError("Missing lower limb records")
        return {"FJ" + v for v in match[1].split()}

    labels = selection("effort")
    parents = selection("achilles") | selection("cycling")
    expected = {"FJ1397M", "FJ1418M", "FJ1433M", "FJ1442M", "FJ3259", "FJ3282", "FJ3393"}
    if len(labels) != 91 or not expected <= labels or parents & labels:
        raise ValueError("Incomplete paired leg selection")
    return base64.b64encode(atlas_records(data, source, sorted(labels), parents=parents))


def hand_records(data: bytes, source: bytes, html: str) -> bytes:
    """Copy the right hand and forearm for motion offline. Skin uses the body crop."""
    match = re.search(r"const handIds\s*=\s*'([0-9 ]+)'", html)
    if not match:
        raise ValueError("Missing hand records")
    labels = ["FJ" + v for v in match.group(1).split()]
    tips = {"FJ3193", "FJ3194", "FJ3196", "FJ3197", "FJ3198"}
    if len(labels) != 106 or len(set(labels)) != 106 or not tips <= set(labels):
        raise ValueError("Incomplete hand selection")
    return base64.b64encode(atlas_records(data, source, labels))


def achilles_records(data: bytes, source: bytes, html: str) -> bytes:
    """Make the right calf and foot available while the full atlas is offline."""
    match = re.search(r"const achillesIds\s*=\s*'([0-9 ]+)'", html)
    if not match:
        raise ValueError("Missing Achilles records")
    labels = ["FJ" + v for v in match.group(1).split()]
    if len(labels) != 67 or not {"FJ1394", "FJ1397", "FJ1405", "FJ1437", "FJ3360"} <= set(labels):
        raise ValueError("Incomplete calf selection")
    return base64.b64encode(atlas_records(data, source, labels))


def biliary_records(data: bytes, source: bytes, html: str) -> bytes:
    """Six native surfaces for the meal timeline, independent of lazy atlas downloads."""
    match = re.search(r"const biliaryIds\s*=\s*'([0-9 ]+)'", html)
    if not match:
        raise ValueError("Missing biliary records")
    ids = match.group(1).split()
    if ids != ["2817", "3080", "3079", "3096", "3123", "2573"]:
        raise ValueError("Unexpected order in the biliary study")
    return base64.b64encode(atlas_records(data, source, ["FJ" + key for key in ids]))


def digestive_records(data: bytes, source: bytes, html: str) -> bytes:
    """Include portal vessels, pancreatic duct and parenchyma in the initial body."""
    match = re.search(r"const digestiveIds\s*=\s*'([0-9 ]+)'", html)
    if not match:
        raise ValueError("Missing digestive records")
    labels = ["FJ" + v for v in match.group(1).split()]
    if not {"FJ2629", "FJ2630", "FJ1853", "FJ3647"} <= set(labels):
        raise ValueError("Incomplete digestive selection")
    return base64.b64encode(atlas_records(data, source, labels))


def publish_pancreas(assets: Path, data: bytes, source: bytes, html: str) -> tuple[str, str, int, bool]:
    """Pack just the independent atlas records selected by the pancreas viewer.

    The group definition lives in one place in the viewer. The standalone
    document reads the same byte ranges directly from its complete atlas.
    """
    match = re.search(r"const pancreaticIds\s*=\s*'([0-9 /]+)'", html)
    if not match:
        raise ValueError("Missing pancreas study")
    labels = ["FJ" + v for v in match.group(1).replace("/", " ").split()]
    keys = set(labels)
    if not {"FJ2629", "FJ2630"} <= keys:
        raise ValueError("Invalid pancreas parts")
    return publish(assets, "hwm_pancreas.parts", atlas_records(data, source, labels))


def geometry_pages(assets: Path, key: str, data: bytes, source: bytes) -> list[dict]:
    if key == "lung":
        return lung_pages(assets, data, source)
    if key != "body":
        return [{"file": publish(assets, f"hwm_{key}.mesh", data)}]
    index = json.loads(source.split(b"const REF_INDEX=", 1)[1].split(b";\n", 1)[0])
    offsets = {}
    offset = 0
    for row in index:
        group, size = row[3], row[8]
        start, end = offsets.get(group, (offset, offset))
        if end != offset or size < 0:
            raise ValueError("Expected contiguous atlas groups")
        offset += size
        offsets[group] = (start, offset)
    if offset != len(data):
        raise ValueError("Incomplete geometry index")
    assignment = {name: region for region, groups in REGIONS.items() for name in groups}
    if len(assignment) != sum(map(len, REGIONS.values())) or not assignment.keys() <= offsets.keys():
        raise ValueError("Invalid atlas region membership")
    regions = {}
    for group, (start, end) in offsets.items():
        region = assignment.get(group, "body")
        regions.setdefault(region, []).append((group, start, end))
    pages = []
    for region, ranges in regions.items():
        blocks = b"".join(data[start:end] for _, start, end in ranges)
        pages.append({"file": publish(assets, f"hwm_{region}.mesh", blocks), "ranges": ranges})
    return pages


# Social readers fetch the raw document without running Studio. Keep the
# canonical URL and the reviewed render out of the offline snapshot.
SITE = "https://yj-yu.github.io/human-worldmodel/"
TITLE = "Human Worldmodel · 3D 전신 시뮬레이터"
DESCRIPTION = "식사와 운동, 수면을 문장으로 입력하고 8개 해부 레이어와 27개 지표에서 시간에 따른 변화를 비교하세요. 가상 성인 기반 시뮬레이션입니다."
MARK = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
    '<rect width="32" height="32" rx="7" fill="#0a141c"/>'
    '<g fill="none" stroke="#81e6cf" stroke-width="2">'
    '<ellipse cx="16" cy="16" rx="6" ry="13" transform="rotate(37 16 16)"/>'
    '<ellipse cx="16" cy="16" rx="6" ry="13" transform="rotate(-37 16 16)"/>'
    '</g><circle cx="16" cy="16" r="2" fill="#81e6cf"/></svg>'
)


def link_preview(assets: Path) -> str:
    image = (HERE / "atlas.jpg").read_bytes()
    (assets / "atlas.jpg").write_bytes(image)
    version = hashlib.sha256(image).hexdigest()[:12]
    return (
        f'<meta property="og:title" content="{TITLE}" data-demo />\n'
        f'<meta property="og:image" content="{SITE}assets/atlas.jpg?v={version}" data-demo />\n'
        '<meta property="og:image:type" content="image/jpeg" data-demo />\n'
        '<meta property="og:image:width" content="1200" data-demo />\n'
        '<meta property="og:image:height" content="630" data-demo />\n'
        '<meta property="og:image:alt" content="3D 인체와 식후 산책 예시의 심박수 및 혈당 변화" data-demo />\n'
        f'<meta property="og:description" content="{DESCRIPTION}" data-demo />\n'
        f'<meta property="og:url" content="{SITE}" data-demo />\n'
        '<meta property="og:type" content="website" data-demo />\n'
        '<meta property="og:locale" content="ko_KR" data-demo />\n'
        '<meta name="twitter:card" content="summary_large_image" data-demo />\n'
    )


def validate_research_index(index: str, published: set[str]) -> None:
    """Check both editions against the explicit set of reviewed Pages files."""
    links = re.findall(r'<a class="study" href="([^"]+)"', index)
    count = len(published)
    if len(links) != count or set(links) != published:
        raise ValueError("Research list and reviewed articles differ")
    for label in ("편의 연구 초안", " research drafts"):
        if re.findall(r"(?<![0-9])([0-9]+)" + re.escape(label), index) != [str(count)]:
            raise ValueError(f"Review bilingual research count, expected {count}")


def build(output: Path, revision: str, with_language: bool = False, pack: Path | None = None) -> None:
    if not re.fullmatch(r"[a-f0-9]{7,40}|local", revision):
        raise ValueError("Expected a commit ID")
    # The destination is the entire Pages artifact. Never reuse a populated
    # directory or include an input store, local measurements or filenames.
    output.mkdir(exist_ok=False, parents=True)
    assets = output / "assets"
    assets.mkdir()
    if with_language or pack:
        import runpy

        runpy.run_path(str(HERE / "language.py"))["publish"](assets, pack)
    payload = build_studio_payload(None, mode="standalone_export", days=3)
    subject = payload["subject"]
    if subject["has_store"] or subject["observations_count"]:
        raise ValueError("Only the synthetic Studio may be published")
    subject.update(subject_pseudonym="demo", clinical_partner="")
    html = build_studio_html(payload, standalone=True, title=TITLE)
    html = html.replace('<html lang="en">', f'<html lang="ko" data-revision="{revision}">')
    html = html.replace(
        '<meta charset="utf-8" />',
        '<meta charset="utf-8" />\n'
        f'{link_preview(assets)}'
        f'<meta name="description" content="{DESCRIPTION}" />\n'
        '<meta name="theme-color" content="#0a141c" />\n'
        '<meta name="referrer" content="no-referrer" />\n'
        '<meta http-equiv="Content-Security-Policy" content="connect-src \'self\' blob:; '
        'base-uri \'none\'; object-src \'none\'; form-action \'none\'" />',
    )
    html = html.replace('href="data:,"', f'href="data:image/svg+xml,{quote(MARK)}"', 1)
    # Keep the dashboard's validated bootstrap and stylesheet. Deliver scripts
    # in cacheable groups and reinsert the original modules in order
    # so Export still produces a single HTML document with no network access.
    start = html.index('<script data-hwm-asset="')
    cursor = start
    scripts = []
    cover = None
    meshes = []
    pancreas = None
    regional: dict[str, tuple[bytes, bytes]] = {}
    for name in STUDIO_JS_ASSETS:
        tag = f'<script data-hwm-asset="{name}">'
        before = html.index(tag, cursor)
        if html[cursor:before].strip():
            raise ValueError("Unexpected content between scripts")
        before += len(tag)
        end = html.index("</script>", before)
        data = html[before:end].encode("utf-8")
        cursor = end + len("</script>")
        if b"const chapterImages=" in data:
            images = json.loads(data.split(b"const chapterImages=", 1)[1].split(b";\n", 1)[0])
            cover = images["skin"]
        for script, field, key in GEOMETRY:
            if script != name:
                continue
            lead = f"const {field}=".encode("ascii")
            prefix, encoded = data.split(lead + b'"')
            value, suffix = encoded.split(b'";', 1)
            decoded = base64.b64decode(value, validate=True)
            pages = geometry_pages(assets, key, decoded, prefix)
            if key == "body":
                pancreas = publish_pancreas(assets, decoded, prefix, html)
                regional = {
                    "hwm_digestive_data.js": (b"digestive", digestive_records(decoded, prefix, html)),
                    "hwm_bile_mesh.js": (b"biliary", biliary_records(decoded, prefix, html)),
                    "hwm_cardiac_data.js": (b"cardiac", cardiac_records(decoded, prefix)),
                    "hwm_pulse_mesh.js": (b"pulse", pulse_records(decoded, prefix, html)),
                    "hwm_achilles_mesh.js": (b"achilles", achilles_records(decoded, prefix, html)),
                    "hwm_hand_mesh.js": (b"hand", hand_records(decoded, prefix, html)),
                    "hwm_muscle_oxygen_mesh.js": (b"cycling", cycling_records(decoded, prefix, html)),
                    "hwm_effort_limb.js": (b"effort", effort_records(decoded, prefix, html)),
                }
            del decoded
            meshes.append({"script": script, "field": field, "key": key, "pages": pages})
            data = prefix + lead + f"studio.{key}Stream;".encode("ascii") + suffix
        if name in regional:
            region, records = regional.pop(name)
            field_start = b"const " + region + b"Records = '"
            marker = field_start + b"';"
            if not records or data.count(marker) != 1:
                raise ValueError(f"Expected one native record slot in {name}")
            data = data.replace(marker, field_start + records + b"';")
        scripts.append((name, data))
    if regional:
        raise ValueError("Missing regional anatomy script after atlas data")
    manifest, modules = script_packs(assets, scripts, compact=True)
    if len(meshes) != len(GEOMETRY):
        raise ValueError("Missing reference geometry")
    if not cover or not cover.startswith("data:image/webp;base64,"):
        raise ValueError("Missing atlas preview")
    # Reuse the packaged body preview but replace the local opening with
    # the hosted loader, which tracks per-file downloads and retries.
    opening = html[html.index('<section id="hwm-opening"'):html.index('<div id="hwm-studio-root">')]
    whole = re.search(r'src="(data:image/webp;base64,[A-Za-z0-9+/=]+)"', opening)
    if not whole:
        raise ValueError("Missing body preview")
    home = "data:image/webp;base64," + base64.b64encode((HERE / "home.webp").read_bytes()).decode("ascii")
    cover_html = (
        (HERE / "cover.html").read_text(encoding="utf-8")
        .replace("@PREVIEW@", whole.group(1))
        .replace("@SKIN@", cover)
        .replace("@HOME@", home)
    )
    loader = (HERE / "load.js").read_text(encoding="utf-8").replace("/*@SCRIPTS@*/ []", serialize_embedded_json(manifest))
    loader = loader.replace("/*@MODULES@*/ []", serialize_embedded_json(modules))
    loader = loader.replace("/*@MESHES@*/ []", serialize_embedded_json(meshes))
    loader = loader.replace("/*@PANCREAS@*/ null", serialize_embedded_json(pancreas))
    loader = loader.replace("/*@ISLET@*/ null", serialize_embedded_json(publish_microscopy(assets)))
    if with_language or pack:
        loader = loader.replace("/*@LANGUAGE@*/ false", "true")
    html = html[:start] + '<script data-demo>\n' + loader + '\n</script>' + html[cursor:]
    html = html.replace(opening, cover_html, 1)
    if "data-hwm-asset=" in html or "window.__HWM_INITIAL_STATE__" not in html:
        raise ValueError("Unexpected Studio template")
    (output / "index.html").write_text(html, encoding="utf-8")
    # Only these reviewed static articles may accompany the synthetic Studio.
    # No article is fetched as part of loading the 3D viewer.
    reports = output / "research"
    reports.mkdir()
    for name in ("pulse.html", "meals.html", "memory.html", "renal.html", "plasma.html",
                 "intake.html", "arrival.html", "rhythm.html", "passage.html",
                 "destination.html", "duration.html", "standing.html", "pupil.html",
                 "outdoor.html", "wrist.html", "flow.html", "night.html", "turn.html",
                 "nocturnal.html", "daytime.html", "achilles.html", "hand.html", "oxygen.html", "thermal.html",
                 "scapula.html", "void.html", "gas.html", "clamp.html", "tracer.html", "recovery.html", "pressure.html", "pace.html",
                 "sitting.html", "incline.html", "bite.html", "breakfast.html", "liver.html", "glycogen.html", "appearance.html", "brain.html", "motor.html", "sequence.html", "expiration.html", "beat.html", "collection.html",
                 "origins.html", "residence.html", "visits.html", "calibration.html",
                 "sensor-gap.html", "fruit.html", "meal-update.html",
                 "meal-hour.html", "meal-day.html", "meal-path.html", "meal-next.html", "meal-pair.html",
                 "cgm-resolution.html", "cycle-breath.html", "meal-ride.html", "sensor-trend.html", "exercise-step.html",
                 "cooldown.html", "stairs.html", "effort.html", "rolling-effort.html",
                 "activity-change.html", "motion-forecast.html", "joint-power.html", "glucose-update.html",
                 "tracer-pet.html", "plasma-recovery.html", "virtual-trials.html",
                 "trial-response.html", "trial-followup.html", "trial-pioneer.html", "trial-contrast.html",
                 "trial-transfer.html", "trial-records.html", "index.html"):
        paper = HERE.parents[1] / "docs" / "research" / name
        (reports / name).write_bytes(paper.read_bytes())
    validate_research_index(
        (reports / "index.html").read_text(encoding="utf-8"),
        {path.name for path in reports.glob("*.html") if path.name != "index.html"},
    )
    print(f"Built {revision} with {len(modules)} Studio modules in {len(manifest)} files")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New directory to publish")
    parser.add_argument("--revision", default="local")
    parser.add_argument("--with-language", action="store_true", help="Build the optional local model download")
    parser.add_argument("--pack", type=Path, help="Use a preverified local copy of the pinned language pack")
    args = parser.parse_args()
    build(args.output, args.revision, args.with_language, args.pack)
