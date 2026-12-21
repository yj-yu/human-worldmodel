"""Check browser memory, revisions and refitting against the research code.

Use the three licensed releases locally. This is numerical agreement with
the distributed all-Brno weights, NOT held-out performance. Data travels
only through pipes to a child Node process. Print aggregate checks only.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import personal_study as p
    from . import revision_assets as assets
else:
    import personal_study as p
    import revision_assets as assets

s, r, st = p.s, p.r, p.st
GAP = ("archive", "prior_stream", "restart", "continue", "stream")

JS = """
globalThis.HWMStudio = {};
for(const k of ['rollout_data','rollout','replay','sensor_gru','stream_data',
  'revision_data','stream','stream_record','revision'])require('./hwm_'+k+'.js');
const {Revision:U,SensorReplay:P,StreamRecord:T}=HWMStudio;
const sessions=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const out=[];
(async()=>{
 for(const {start,rows,clock,issues,groups} of sessions) {
  const source=P.sensorRows(rows.map((pair,j)=>[start+(j+1)*5,start+(j+1)*5,...pair]));
  const tape=T.open(source,clock);
  require('node:assert/strict').deepEqual(tape.slots,issues);
  const gap={},adapt={};
  const runner=U.recovery();
  for(const {time,cases} of groups){
   for(const k of cases) {
    const {paths}=await runner.run(tape,time,k);
    (gap[k]??=[]).push(Object.fromEntries(Object.entries(paths).map(([method,a])=>[method,[a[5],a[11]]])));
   }
  }
  for (const key of U.bases){
   const log=U.personal(source,clock,key);
   require('node:assert/strict').deepEqual(log.frames.map(f=>f.at),issues);
   adapt[key]=log.frames.map(f=>[f.fixed,f.offset,f.linear,f.prior]);
  }
  out.push({gap,adapt});
 }
 process.stdout.write(JSON.stringify(out));
})().catch(err=>{console.error(err);process.exitCode=1;});
"""


def sample(visits, session):
    # All natural gaps and every twelfth complete hour for each segment.
    keep = visits.current.session == session
    good = np.flatnonzero(keep & visits.groups()["complete"])[::12]
    incomplete = np.flatnonzero(keep & visits.groups()["natural"])
    return np.sort(np.r_[good, incomplete])


def package(z, i, visits):
    mark = z.end + (-z.end) % 6
    start = (z.start - mark) * 5
    a = z.series.astype(object)
    a[~np.isfinite(z.series)] = None
    good = visits.groups()["complete"]
    return {
        "start": int(start),
        "clock": int(mark % 288) * 5,
        "rows": a.tolist(),
        "issues": (start + 5 * s.eligible(z, False)).tolist(),
        "groups": [
            {
                "time": int(start + visits.current.step[j] * 5),
                "cases": r.CONDITIONS if good[j] else ["all"],
            }
            for j in sample(visits, i)
        ],
    }


def actual(sessions, visits):
    payload = [package(z, i, visits) for i, z in enumerate(sessions)]
    command = subprocess.run(
        ["node", "-e", JS],
        text=True,
        check=False,
        capture_output=True,
        input=json.dumps(payload, allow_nan=False),
        cwd=assets.ASSET.parent,
        timeout=360,
    )
    if command.returncode:
        # Deliberately omit subprocess output which can include readings.
        raise RuntimeError("Local browser checks failed")
    return json.loads(command.stdout)


def fit_weights():
    fits = {
        "fixed": assets.old.base.model(),
        **assets.old.stored()["models"],
        "summary": assets.stored()["model"],
    }
    return {
        k: [
            {j: np.asarray(a, dtype=np.float32) for j, a in row.items()}
            for row in fits[k]["net"]
        ]
        for k in p.update.BASES
    }


def visit_check(z, i, weights):
    index = s.locations([z], False)
    times, recent, _ = s.replay.issue(z, z.arrival(False))
    paths = {"fixed": s.replay.fixed(weights["fixed"], times, recent)}
    window = st.h.window([z], index)
    for k in ("window", "summary", "stream"):
        encoder = st.q.encoder([z], index, k, weights[k])
        paths[k] = encoder.branch([z], index, window).mean(0)
    n = 0
    worst = 0.0
    for k, path in paths.items():
        values, counts = p.update.update(z, times, path)
        check = np.asarray(i["adapt"][k])
        np.testing.assert_array_equal(check[:, 3], counts)
        for col, method in enumerate(p.update.RULES):
            worst = max(worst, r.check(check[:, col], values[method]))
            n += check[:, col].size
    return n, worst


def check(sessions, weights):
    worst = 0.0
    count = 0
    n = 0
    for left in range(0, len(sessions), 3):
        batch = sessions[left : left + 3]
        visits, _, _ = r.visits(batch)
        group = actual(batch, visits)
        refs, _ = r.branches(batch, visits, weights)
        complete = visits.groups()["complete"]
        for i, (z, row) in enumerate(zip(batch, group, strict=True)):
            size, delta = visit_check(z, row, weights)
            count += size
            worst = max(worst, delta)
            chosen = sample(visits, i)
            for k in r.CONDITIONS:
                mask = chosen if k == "all" else chosen[complete[chosen]]
                if not len(mask):
                    continue
                for method in GAP:
                    a = np.asarray([out[method] for out in row["gap"][k]])
                    worst = max(worst, r.check(a, refs[k][method][mask]))
                    n += a.size
    if count != len(s.locations(sessions, False)) * 4 * 3 * 24 * 2 or not n:
        raise ValueError("Missing comparisons")
    return {"personal": count, "recovery": n, "max_error": worst}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "glucdict"):
        ap.add_argument(name, type=Path)
    ap.add_argument("--site", choices=("brno", "duke", "glucdict"))
    args = ap.parse_args()
    for asset in (assets, assets.old):
        if asset.ASSET.read_text() != asset.render():
            raise ValueError("Unexpected assets")
    weights = fit_weights()
    for site in ("brno", "duke", "glucdict"):
        if args.site and args.site != site:
            continue
        group = (
            p.gd.data.release(args.glucdict)[0]["local"]
            if site == "glucdict"
            else s.load(getattr(args, site), site == "duke")[0]
        )
        print(site, check(group, weights), flush=True)


if __name__ == "__main__":
    main()
