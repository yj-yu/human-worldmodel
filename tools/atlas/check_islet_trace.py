"""Cross-check every trace segment and oblique probes against SPARC 43 v5.

Run with an external directory containing files 102, 103 and 124 from
build_islet.py. Reads the checked sources locally and writes no subject data.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import tifffile

if __package__:
    from . import build_islet as source
else:
    import build_islet as source

SCRIPT = r"""
const fs=require('node:fs');
if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
if(!globalThis.DecompressionStream)globalThis.DecompressionStream=require('node:stream/web').DecompressionStream;
for(const key of ['islet_data','islet','islet_native_meta','islet_native','islet_sections','islet_trace'])
  require('./hwm_'+key);
const {IsletNative:N,IsletTrace:T}=HWMStudio;
async function run(){
  const grid=await N.verify(fs.readFileSync(process.argv[1]));
  const full=T.sampler(grid),base=T.sampler();
  const reflect=p=>[p,base.at(p),full.at(p)];
  const all=T.paths().map(line=>[line.length,line.chord,line.parts.map(part=>{
    const index=part.segment;
    const f=T.frame(line,part.start+part.size/2,(37*line.path+index)%360);
    const a=line.path%23-11,b=index%19-9;
    return [index,f.d,f.diameter,reflect(f.center),reflect(T.point(f,a,b))];
  })]);
  console.log(JSON.stringify(all));
}
run().catch(e=>{console.error(e);process.exitCode=1});
"""


def geometry(xml, tables):
    """Check midpoint positions without rounding the published XML coordinates."""
    root = ET.parse(xml)
    origin = np.array([float(root.find("images/image/coord").get(k)) for k in "xyz"])
    rows = root.findall("vessel/edges/edge")
    errors = []
    probes = []
    count = 0
    for i, (edge, (length, chord, parts)) in enumerate(
        zip(rows, tables, strict=True), 1
    ):
        data = np.array(
            [[float(p.get(k)) for k in "xyzd"] for p in edge.findall("point")]
        )
        xyz = (data[:, :3] - origin) * [1, -1, -1] + [0.415133 / 2, 0.415133 / 2, 0.5]
        lengths = np.linalg.norm(np.diff(xyz, axis=0), axis=1)
        # Reconstruct the quantized directions independently for the
        # plane normal test. Preserve the original segment numbers.
        encoded = np.rint((xyz + 1) * 100) / 100 - 1
        turns = np.diff(encoded, axis=0)
        arc = np.linalg.norm(turns, axis=1)
        ids = np.flatnonzero(lengths > 0)
        np.testing.assert_array_equal([p[0] for p in parts], ids + 1)
        along = np.cumsum(arc) - arc / 2
        np.testing.assert_allclose(
            [p[1] for p in parts], along[ids], atol=1e-10, rtol=0
        )
        np.testing.assert_allclose(arc.sum(), length, atol=1e-10, rtol=0)
        center_error = 0.0
        for segment, _, diameter, mid, offset in parts:
            k = segment - 1
            pos = np.asarray(mid[0])
            delta = np.asarray(offset[0]) - pos
            center_error = max(
                center_error, np.linalg.norm(pos - xyz[k : k + 2].mean(axis=0))
            )
            if abs(diameter - data[k : k + 2, 3].mean()) > 0.00500001:
                raise ValueError("Displayed annotation diameter disagrees with XML")
            if abs(delta @ turns[k]) > 1e-10:
                raise ValueError("Probe not on normal plane")
            if (
                abs(np.linalg.norm(delta) - np.hypot(i % 23 - 11, segment % 19 - 9))
                > 1e-10
            ):
                raise ValueError("In-plane scale error")
            probes.extend([mid, offset])
            count += 1
        errors.append(
            [
                abs(lengths.sum() - length),
                abs(chord - np.linalg.norm(xyz[-1] - xyz[0])),
                center_error,
            ]
        )
    if count != 3450 or len(rows) != 285:
        raise ValueError("Unexpected number of trace segments")
    largest = np.max(errors, axis=0)
    if not np.all(largest < [1e-9, 1e-9, 0.005]):
        raise ValueError(f"Unexpected encoding error {largest} µm")
    print("Max abs length, chord and midpoint errors from XML (µm)", largest)
    return probes


def compare(field, probes, native):
    """Derive the three display levels directly from the original TIFF."""
    site = np.array([p[0] for p in probes])
    within = ((site >= 0) & (site < [1024 * 0.415133, 1024 * 0.415133, 68])).all(axis=1)
    observed = [p[1 + native] for p in probes]
    np.testing.assert_array_equal(within, [x is not None for x in observed])
    observed = np.array([x[:3] for x in observed if x is not None])
    widths = [1] * 1024 if native else [4] * 56 + [2] * 272 + [4] * 64
    edge = np.cumsum([0, *widths])
    axis = 0.415133 * (edge[:-1] + np.array(widths) / 2)
    centers = [axis, axis, np.arange(68) + 0.5]
    # np.interp maps each physical axis into the nonuniform array of
    # sample centres and extends the boundary sample to the field edge.
    coords = np.array(
        [
            np.interp(site[within, k], v, np.arange(len(v)))
            for k, v in enumerate(centers)
        ]
    )
    start = np.floor(coords).astype(int)
    frac = coords - start
    expected = np.zeros_like(observed, dtype=float)
    floor = np.array([4000, 5000, 3800])
    for corner in np.ndindex(2, 2, 2):
        mask = np.array(corner)[:, None]
        x, y, z = np.minimum(start + mask, [[len(axis) - 1], [len(axis) - 1], [67]])
        weight = np.where(mask, frac, 1 - frac).prod(axis=0)
        if native:
            blocks = field[z, :, y, x].astype(float)
        else:
            blocks = np.asarray(
                [
                    field[k, :, edge[j] : edge[j + 1], edge[i] : edge[i + 1]].mean(
                        axis=(1, 2)
                    )
                    for i, j, k in zip(x, y, z, strict=True)
                ]
            )
        level = np.rint(255 * np.sqrt(np.maximum(blocks - floor, 0) / (65535 - floor)))
        expected += level * weight[:, None]
    np.testing.assert_allclose(expected, observed, rtol=0, atol=1e-8)
    print(
        "Native" if native else "Binned",
        len(observed),
        "in field,",
        len(probes) - len(observed),
        "outside. Max display error",
        np.max(np.abs(expected - observed)),
    )


def verify(folder: Path):
    xml, image, _ = source.sources(folder)
    result = subprocess.run(
        [
            "node",
            "-e",
            SCRIPT,
            str(Path(__file__).with_name("islet_native.pack").resolve()),
        ],
        cwd=source.DEST.parent,
        check=True,
        stdout=subprocess.PIPE,
        text=True,
    )
    probes = geometry(xml, json.loads(result.stdout))
    field = tifffile.imread(image, maxworkers=1)
    for native in (False, True):
        compare(field, probes, native)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    verify(parser.parse_args().folder)
