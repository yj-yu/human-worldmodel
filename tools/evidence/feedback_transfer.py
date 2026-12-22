"""Shared sensor-only history for three sources, including Glucdict v1."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from . import feedback_study as base
    from . import glucdict_data as gd
else:
    import feedback_study as base
    import glucdict_data as gd

PLAN = "d76f15feac3e2f1f13379c07c7eaab1aecba1ae8"
OUTPUT = Path(__file__).with_name("feedback_transfer.json")


def run(brno, duke, folders):
    groups, _, _ = gd.release(folders)
    prior, model, held, external = base.recreate(brno, duke)
    result = {
        "format": "hwm.feedback-transfer/1",
        "plan": PLAN,
        "model": model.pin,
        "sources": [*prior["sources"], gd.src.READINGS],
    }
    for name, group, seed in [
        ("brno", held, 40107),
        ("duke", external, 40108),
        ("glucdict_local", groups["local"], 40109),
        ("glucdict_utc", groups["utc"], 40109),
    ]:
        row = base.one_site(group, model.observer, seed, sensors_only=True)
        if name in ("brno", "duke"):
            if (
                row["evaluation"]
                != (prior if name == "brno" else prior[name])["evaluation"]
            ):
                raise ValueError("Changed eligibility at original site")
        else:
            # One person could map to more than one folder.
            row["evaluation"]["folders"] = row["evaluation"].pop("people")
        row["no_past_pulse"] = base.one_site(
            group, model.observer, seed, sensors_only=True, remove_past_pulse=True
        )
        result[name] = row
        print(
            name,
            row["evaluation"],
            row["scores"]["glucose_mg_dl"]["60"]["both_minus"]["glucose"],
            flush=True,
        )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "glucdict"):
        parser.add_argument(name, type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = (
        json.dumps(run(args.brno, args.duke, args.glucdict), allow_nan=False, indent=2)
        + "\n"
    )
    if args.write:
        OUTPUT.write_text(text)
    elif OUTPUT.read_text() != text:
        raise ValueError("Feedback transfer differs from saved report")
    print(base.check.published.stream.digest(OUTPUT))


if __name__ == "__main__":
    main()
