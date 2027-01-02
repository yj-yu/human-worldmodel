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

## Compose the three figures

In the same shell, continue from the quick build above. Install the pinned Python requirements and Liberation Sans (the font used for the measurements) before running the plotting script. The JSON files and PNGs in `plates` belong together. Use a separate directory for the composed figures.

```sh
node context.cjs "$work/context"
blender -b --factory-startup -t 4 --python-exit-code 1 -P room.py -- \
    "$work/context" "$work/plates" --pixels 722 --samples 14
python verify.py "$work/plates"
python panels.py "$work/plates" "$work/figures" --dpi 240 \
    --trajectory "$work/context/trajectory.json"
```

The three PDF, SVG and PNG sets have transparent backgrounds. Text and statistical marks are vector elements in the PDF and SVG. The PNG and the raster layer of a PDF use the requested resolution. Bounding boxes of text are checked for overlap before saving. To build just the first two figures, render `body brain heart` and omit the trajectory argument. The figure scripts run without the room, glucose or study data in that mode.

| Figure | Input | Reading |
| --- | --- | --- |
| `hwm-examination` | [Fictional bank](../example.py) and [synthetic stroke record](../report/trace.json) | Composite for print. The first row shows case selection with the forecast fixed. The second is a separate example in which new information changes the forecast. Only the second example has a body rendering. |
| `hwm-observe` | [Five fictional examinations](../example.py) | Read the risk with the displayed weights and count the positive positions equally. Two pairs give the same 40% risk with opposite findings. |
| `hwm-replay` | [One synthetic stroke record](../report/trace.json) | Each bar partitions the entire probability. The indicated outcome sums the first three branches. Changes refer to the preceding row. |
| `hwm-clock` | [Two virtual event schedules](context.cjs) | Compare rest with cycling, then compare blood with an ideal tissue compartment within the cycling branch. |

For the publication settings, reuse the full-body print render above and run

```sh
blender -b --factory-startup -t 4 --python-exit-code 1 -P render.py -- \
    "$work/mesh" "$work/print" brain heart --pixels 1350 --samples 120
blender -b --factory-startup -t 4 --python-exit-code 1 -P room.py -- \
    "$work/context" "$work/print" --pixels 1620 --samples 112
python verify.py "$work/print" body brain heart room
python panels.py "$work/print" "$work/publication" --dpi 480 \
    --trajectory "$work/context/trajectory.json"
```

## Interpret the time series

These are simulations with the default profile in the host engine. A meal at 8 a.m. supplies 60 g carbohydrate with a glycemic index of 0.65 on a unit scale. The two scenarios receive identical inputs until minute 30. One then adds 30 minutes on an ergometer at 100 W. The other remains at rest. The hosts of the events are the table and exercise bike in the original procedural apartment. The diagram uses a new cutaway, shortened walls and a separate orthographic camera. Its layout has no role in the model equations.

The host computes a one-minute blood glucose series and passes it to a first-order filter. Tissue glucose starts at the blood value. The filter uses a 9.7-minute time constant and linear interpolation within each minute. In the cycling example the maxima occur at minutes 36 and 47. This separation depends on the input curve. It is neither a fitted device delay nor an estimate of a real person's response. The timing example is independent of both clinical studies.

For a check, `context.cjs` verifies the paired histories before the activity begins and records hashes of the loaded host files. `panels.py` checks the observation times, probability totals and change set. The replay starts after field assignment and never invokes a clinical database. A display or narration of an example cannot establish an individual prognosis or treatment effect.

## Geometry and credit

`geometry.cjs` calls the host's reference decoder, checks every index and writes per-part vertex and triangle arrays in a temporary binary file. No part is inferred from a screenshot. `render.py` selects groups, omits overlapping alternative structures, and preserves the source coordinates. It assembles a separate Blender scene per view. Pulmonary arteries appear blue and pulmonary veins red. Colors and optical opacity are illustrative. The airway view includes branching structures, without a lung surface.

Attribute all anatomical plates when using or adapting them.

> BodyParts3D, © The Database Center for Life Science (DBCLS). [Release 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted from the project reference representation with selected structures, new materials, lighting and orthographic projection.

The new illustration scripts are covered by the [experiment software license](../LICENSE). The license does not cover the host decoder, meshes, rendered artwork, data or paper. See [atlas provenance](../../../tools/atlas/README.md). Keep the geometry cache and output files outside the repository.
