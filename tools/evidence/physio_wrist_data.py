"""Prepare the second transfer study without reading its glucose targets."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import physio_wrist as source
    from . import wrist_data as d
else:
    import physio_wrist as source
    import wrist_data as d

HERE = Path(__file__).resolve().parent


def recording(person, session, streams, counters):
    channels = {}
    counters["recordings"] += 1
    for j, name in enumerate(source.STREAMS, 1):
        raw = streams[name]
        if len(raw.split(b"\n", 2)) < 3 or not raw.split(b"\n", 2)[2].strip():
            counters[name + "_no_values"] += 1
            channels[j] = {}
        else:
            channels[j] = d.exam_signal(raw, name, counters)
    if any(not x for x in channels.values()):
        counters["recordings_with_unusable_channel"] += 1
        return None
    start = min(min(x) for x in channels.values())
    stop = max(max(x) for x in channels.values()) + 1
    if stop - start > 288:
        counters["span_over_day"] += 1
    # Some ambulatory sessions may last longer than an exam. Never join
    # different recordings. The duration guard covers the entire study.
    if stop - start > 18 * 288:
        raise ValueError("Unexpected channel offsets")
    x = np.full((stop - start, 4), np.nan, dtype=np.float32)
    d.pack_series(x, start, channels)
    batch = d.windows(person, session, start, x)
    if not len(batch):
        counters["recordings_too_short"] += 1
        return None
    if not batch.score_mask(3).any():
        counters["recordings_no_primary"] += 1
    return batch


def prepare(folder):
    expected = json.loads((HERE / "physio_wrist.json").read_text())
    if json.loads(json.dumps(source.manifest(folder))) != expected:
        raise ValueError("Changed PhysioCGM wrist release")
    counters = Counter()
    parts = []
    for person, archive in enumerate(source.ARCHIVES):
        for group in source.read_file(folder, archive):
            part = recording(person, counters["recordings"], group, counters)
            if part is not None:
                parts.append(part)
    data = d.join(parts)
    if not (np.isnan(data.state[..., 0]).all() and (data.logs == 0).all()):
        raise ValueError("Only wrist records allowed")
    result = {
        "source": expected,
        "quality": dict(counters),
        "wrist_coverage": d.coverage(data),
    }
    return data, result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("root", type=Path)
    args = p.parse_args()
    dest = source.outside(args.root)
    dest.mkdir(exist_ok=True, parents=True)
    data, info = prepare(args.folder)
    d.save(dest, "physio", data)
    (dest / "physio_quality.json").write_text(json.dumps(info, indent=2) + "\n")
    print(json.dumps(info["wrist_coverage"]))
    print(json.dumps(info["quality"]))


if __name__ == "__main__":
    main()
