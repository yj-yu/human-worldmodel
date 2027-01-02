# Transparent anatomy for paper figures

This optional path decodes the reference meshes from a **full checkout**. It needs no game window, web server, clinical tables, participant images or graphics card. The anatomy is fixed across all records. It supplies a spatial reference and does not localize a lesion, predict organ shape or indicate severity.

## Make a plate

Tested with Node.js 24.22.3, Blender 4.3.2 in CPU mode, and the Python environment from [the study](../README.md). The geometry step needs about 161 MiB in a fresh scratch directory. Invoke Blender with factory settings so that local start-up scenes do not enter a render.

```sh
# From the repository root
cd experiments/scenario_selection/illustrations
work=$(mktemp -d)
node geometry.cjs "$work/mesh"
blender -b --factory-startup -t 4 --python-exit-code 1 -P render.py -- \
    "$work/mesh" "$work/plates" body brain heart renal airways \
    skeleton muscles motor vessels --pixels 512 --samples 12
python verify.py "$work/plates"
```

Start with one or several view names. Increase `--pixels` (long edge) and `--samples` for print. Reuse the same mesh directory. To change the horizontal angle, pass e.g. `--yaw 28` in degrees. Use a separate output directory to keep multiple variants. Repeated runs replace identically named views. One example of a higher quality render follows.

```sh
blender -b --factory-startup -t 4 --python-exit-code 1 -P render.py -- \
    "$work/mesh" "$work/print" body --pixels 2400 --samples 144
python verify.py "$work/print" body
```

Each PNG has a transparent background, soft edges and a small framing margin. A JSON file records the source digest, included atlas IDs, shader assignments, projection, pixel scale and Blender version. Fractional anchor coordinates start at the bottom left and follow the camera. The head, chest, arm, leg and kidney points are illustrative pointers in atlas space. Side of body is arbitrary. The validator checks the metadata, size, alpha range, framing and the projected whole-body pointers. It makes no assessment of anatomical validity. Exact shading and sampling noise can vary with Blender version and hardware.

## Geometry and credit

`geometry.cjs` calls the host's reference decoder, checks every index and writes per-part vertex and triangle arrays in a temporary binary file. No part is inferred from a screenshot. `render.py` selects groups, omits overlapping alternative structures, and preserves the source coordinates. It assembles a separate Blender scene per view. Pulmonary arteries appear blue and pulmonary veins red. Colors and optical opacity are illustrative. The airway view includes branching structures, without a lung surface.

Attribute all anatomical plates when using or adapting them.

> BodyParts3D, © The Database Center for Life Science (DBCLS). [Release 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted from the project reference representation with selected structures, new materials, lighting and orthographic projection.

The new illustration scripts are covered by the [experiment software license](../LICENSE). The license does not cover the host decoder, meshes, rendered artwork, data or paper. See [atlas provenance](../../../tools/atlas/README.md). Keep the geometry cache and output files outside the repository.
