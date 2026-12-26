"""Independent all-pairs and interior probe checks against the SPARC XML."""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import islet_graph as build
else:
    import islet_graph as build

SCRIPT = """
for(const key of ['islet_data','islet','islet_sections','islet_trace','islet_graph_data','islet_graph'])require('./hwm_'+key)
const {IsletGraph:G, IsletTrace:T,Islet:I}=HWMStudio,g=G.graph();
const nodes=Array.from(g.nodes.keys()).sort();
const all=nodes.map(k=>{
 const link=g.nodes.get(k)[0];
 const distances=G.search(G.pin(link.edge.path,link.begin?100:0));
 return nodes.map(q=>distances.get(q)?.cost??null);
});
const pairs=JSON.parse(require('node:fs').readFileSync(0,'utf-8'));
const probes=pairs.map(([u,i,v,j])=>{
 const a=G.pin(u,i),b=G.pin(v,j),r=G.route(a,b);
 if(!r)return null;
 const reverse=G.route(b,a);
 if (Math.abs(reverse.length-r.length)>1e-9)throw Error('asymmetric');
 return [r.length,r.gap,r.chord,r.legs.map(l=>[l.edge.path,l.begin,l.finish])];
});
process.stdout.write(JSON.stringify({nodes,all,probes}))
"""


def networks(folder):
    edges = {}
    vertices = set()
    path = 0
    for group, g in enumerate(build.source(folder).findall("vessel"), 1):
        links = {
            int(link.get("edge")): (
                int(link.get("sourcenode")),
                int(link.get("targetnode")),
            )
            for link in g.findall("edgelists/edgelist")
        }
        for e in g.findall("edges/edge"):
            path += 1
            pts = np.asarray(
                [[float(p.get(k)) for k in "xyz"] for p in e.findall("point")]
            )
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
            if not s[-1]:
                continue
            # Collapse repeated geometric points, retaining the last one.
            keep = np.r_[np.diff(s) > 0, True]
            endpoints = tuple(
                f"end:{path}:{k}" if n == -1 else f"{group}:{n}"
                for k, n in enumerate(links[int(e.get("id"))])
            )
            edges[path] = (endpoints, s[keep], pts[keep])
            vertices.update(endpoints)
    order = sorted(vertices)
    number = {k: i for i, k in enumerate(order)}
    d = np.full((len(order), len(order)), np.inf)
    np.fill_diagonal(d, 0)
    for (a, b), s, _ in edges.values():
        i, j = number[a], number[b]
        d[i, j] = d[j, i] = min(d[i, j], s[-1])
    for row in range(len(d)):
        d = np.minimum(d, d[:, row, None] + d[None, row, :])
    return edges, order, number, d


def verify(folder: Path):
    edges, order, number, d = networks(folder)
    cases = []
    for k in edges:
        cases.append([k, 0, k, 100])
        cases.append([k, 21.75, 232, 78.375])
        cases.append([k, 86.125, 1, 57.25])
    cases.append([50, 100, 248, 0])
    actual = json.loads(
        subprocess.run(
            ["node", "-e", SCRIPT],
            cwd=build.DEST.parent,
            input=json.dumps(cases),
            text=True,
            capture_output=True,
            check=True,
        ).stdout
    )
    if actual["nodes"] != order:
        raise ValueError("Unexpected endpoint IDs")
    got = np.array(actual["all"], dtype=float)
    got[np.isnan(got)] = np.inf
    np.testing.assert_allclose(got, d, rtol=0, atol=1e-9)
    error = np.abs(got[np.isfinite(d)] - d[np.isfinite(d)]).max()

    def at(k, z):
        _, s, p = edges[k]
        return np.array([np.interp(z, s, v) for v in p.T])

    missed = 0
    for case, obs in zip(cases, actual["probes"], strict=True):
        a, f, b, h = case
        u, s, _ = edges[a]
        v, t, _ = edges[b]
        m = s[-1] * f / 100
        n = t[-1] * h / 100
        expected = abs(m - n) if a == b else np.inf
        for i, x in zip(u, (m, s[-1] - m), strict=True):
            for j, y in zip(v, (n, t[-1] - n), strict=True):
                expected = min(expected, x + d[number[i], number[j]] + y)
        if np.isinf(expected) and obs is None:
            missed += 1
            continue
        if obs is None or not np.isfinite(expected):
            raise ValueError("Incorrect connectivity")
        start = last = at(a, m)
        gap = length = 0.0
        for edge, x, y in obs[3]:
            if not -1e-9 <= min(x, y) <= max(x, y) <= edges[edge][1][-1] + 1e-9:
                raise ValueError("Leg outside XML edge")
            gap += math.dist(last, at(edge, x))
            length += abs(x - y)
            last = at(edge, y)
        end = at(b, n)
        gap += math.dist(last, end)
        for x, y in (
            (expected, obs[0]),
            (length, expected),
            (gap, obs[1]),
            (obs[2], math.dist(start, end)),
        ):
            error = max(error, abs(y - x))
    if error > 1e-9:
        raise ValueError("Mismatch in route, gap or endpoint distance")
    return {
        "nodes": len(order),
        "node_pairs": len(order) ** 2,
        "reachable": int(np.isfinite(d).sum()),
        "probes": len(cases),
        "disconnected_probes": missed,
        "max_abs_um": error,
        "diameter_um": d[np.isfinite(d)].max(),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    print(json.dumps(verify(parser.parse_args().folder), indent=2))
