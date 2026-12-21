"""Reproduce the cadence and paired-device analysis. No training on CGMacros."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from . import history_sensor_data as data
    from . import history_sensor_plot as plot
    from . import history_sensor_score as score
else:
    import history_sensor_data as data
    import history_sensor_plot as plot
    import history_sensor_score as score

audit = score.audit
fit = audit.fit
old = audit.old
OUTPUT = old.HERE / "history_sensor_results.json"


def run(brno, duke, archive, base, hist, root):
    report = {
        "protocol": fit.PLAN,
        "history_manifest": old.control.digest(old.MANIFEST),
        "cadence_manifest": old.control.digest(fit.MANIFEST),
        "seed": audit.SEED,
        "policy": "H",
        "unit": "mg/dL",
        "device_order": list(score.PAIRS),
        "devices": list(data.source.DEVICES),
        "processed_source": data.source.SHA,
        "terms": "CGMacros, Das et al., doi:10.13026/3z8q-x658. Retrospective noncommercial analysis. CC BY-NC-SA 4.0 for adaptations. See HISTORY_SENSOR.md.",
    }
    folders = (root, hist, base)
    refs = json.loads((old.HERE / "history_results.json").read_text())
    if report["history_manifest"] != refs["manifest"]:
        raise ValueError("History fit mismatch")
    for label, path, reader in [
        ("brno", brno, audit.d.brno),
        ("duke", duke, audit.d.external),
    ]:
        w, _ = reader(path)
        if label == "brno" and (
            json.loads(fit.MANIFEST.read_text()) != fit.describe(root, w)
            or json.loads(old.MANIFEST.read_text()) != old.describe(hist, base, w)
        ):
            raise ValueError("Different fit or split")
        ref = dict(refs[label]["H_all"], complete_cgm=refs[label]["complete_cgm"])
        s = audit.grouped(w, label == "duke", folders, ref)
        print(label, s["all"]["scores"][0]["spaced_minus"][fit.RECENT], flush=True)
        report[label] = s
    panel, counts = data.load(archive)
    report["flow"] = counts
    paired = score.run(panel, audit.load(*folders, 7))
    report["paired"] = paired
    primary = paired["all"]["increment"][0]["change"][old.FULL + "_minus_" + old.LAST][
        "switched_minus_same"
    ]
    print(counts, primary, flush=True)
    return audit.history.scores.clean(report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    fields = ("brno", "duke", "archive", "base", "hist", "root")
    for name in fields:
        parser.add_argument(name, type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    result = run(*(getattr(args, k) for k in fields))
    raw = json.dumps(result, indent=2, allow_nan=False) + "\n"
    fig = plot.render(result)
    if args.write:
        OUTPUT.write_text(raw)
        plot.PLOT.write_text(fig)
    elif args.check:
        if OUTPUT.read_text() != raw or plot.PLOT.read_text() != fig:
            raise ValueError("Regenerate the device analysis")
    else:
        print(raw)
    print(len(raw), "characters", flush=True)


if __name__ == "__main__":
    main()
