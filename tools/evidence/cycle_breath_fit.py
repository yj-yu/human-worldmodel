"""Develop and check the exercise correction in Brno only."""

from __future__ import annotations

import argparse
from pathlib import Path

if __package__:
    from . import cycle_breath_data as data
    from . import cycle_breath_score as score
else:
    import cycle_breath_data as data
    import cycle_breath_score as score

m = score.m


def run(directory, download=False):
    records = data.brno(directory, download)
    people, flow = data.extract(records)
    params = m.fit(people).export(len(people))
    a = score.study(people, flow, 6)
    b = score.study(*data.extract(records, 30), 6)
    return params, score.rounded(
        {
            "plan": m.PLAN,
            "source": data.sources.MANIFEST,
            "seed": m.SEED,
            "bootstrap": m.BOOT,
            "primary": a,
            "sensitivity": b,
        }
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--download", action="store_true")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    params, internal = run(args.directory, args.download)
    m.publish(m.FIT, params, args.check)
    m.publish(m.INTERNAL, internal, args.check)
    print(
        "Brno only. Retained",
        params["people"],
        "people and",
        internal["primary"]["all"]["stages"],
        "higher stages.",
    )
