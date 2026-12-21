"""Match log availability in the training pass. See LOG_PAIRING_PROTOCOL.md.

The exposure unit is a pair of origin rows from the same participant.
Every matched pair sees one joint-view pair and one split-view pair.
No change to sensor readings, outcomes, sleep features or model size.
"""

from __future__ import annotations

import argparse
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

if __package__:
    from . import composition_train as source
else:
    import composition_train as source

d, m, base = source.d, source.m, source.base
HERE = source.HERE
PLAN = "12a907074e6e0393c02dc31c8f8a25b0488d011a"
SEED = 21901
MANIFEST = HERE / "log_pairing_fits.json"
TOGETHER, SPLIT, PLAIN = ARMS = ("together", "split", "plain")
MEALS = [2, 3, 4, 5, 12, 13]
MOTION = [6, 7, 8, 9, 10, 14]
POLICIES = tuple((k, b) for b in (False, True) for k in m.MODES)


def allocation(w):
    kind = source.categories(w.logs)
    role = np.zeros(len(kind), dtype=np.int8)
    partner = np.full(len(kind), -1, dtype=int)
    for person in np.unique(w.people):
        eligible = w.people == person
        rng = np.random.default_rng(SEED + int(person))
        joint, neither, single = (
            rng.permutation(np.flatnonzero(eligible & mask))
            for mask in [kind == 3, kind == 0, (kind == 1) | (kind == 2)]
        )
        options = np.concatenate([neither, single])
        if len(joint) > len(options):
            raise ValueError("Cannot match without replacement")
        controls, other = options[: len(joint)], options[len(joint) :]
        role[joint], role[controls] = 1, -1
        partner[joint], partner[controls] = controls, joint
        partner[other] = np.roll(other, 1)
    if not np.array_equal(np.sort(partner), np.arange(len(kind))) or not np.array_equal(
        w.people, w.people[partner]
    ):
        raise ValueError("Partner mapping is not a within-person permutation")
    if not np.array_equal(role, -role[partner]) or not np.array_equal(
        role == 1, kind == 3
    ):
        raise ValueError("Wrong partner roles")
    return partner, role


def support(w):
    _, role = allocation(w)
    cats = source.categories(w.logs)
    return {
        "people": len(np.unique(w.people)),
        "windows": len(w.people),
        "joint": int((role == 1).sum()),
        "controls_empty": int(((role == -1) & (cats == 0)).sum()),
        "controls_single": int(((role == -1) & (cats > 0)).sum()),
        "unmatched": int((role == 0).sum()),
    }


def bank(arm):
    """Rows indexed by role + 1, original policy, copy, bin and feature."""
    if arm not in ARMS:
        raise ValueError("Unknown arm")
    table = np.stack([m.policy(*item) for item in POLICIES])
    masks = np.broadcast_to(
        table[None, :, None, :, :], (3, len(POLICIES), 2, *table.shape[1:])
    ).copy()
    if arm != PLAIN:
        together, split = (2, 0) if arm == TOGETHER else (0, 2)
        masks[together, :, 1, :, MEALS + MOTION] = 0
        masks[split, :, 0, :, MOTION] = 0
        masks[split, :, 1, :, MEALS] = 0
    return masks


def verify_masks():
    a, b, c = (bank(arm) for arm in ARMS)
    if not np.array_equal(a.sum(2), b.sum(2)):
        raise ValueError("Unequal exposure within a matched row")
    if not np.array_equal(a[0], b[2]) or not np.array_equal(a[2], b[0]):
        raise ValueError("Mismatched visibility patterns across a matched pair")
    if (b[2, :, :, :, 12] * b[2, :, :, :, 14]).any():
        raise ValueError("Both diaries visible in a joint row of Split")
    if not np.array_equal(c[1], a[1]) or not np.array_equal(c[1], b[1]):
        raise ValueError("Unmatched examples changed")
    cols = np.ones(len(d.INPUTS), int) * 2
    cols[MEALS + MOTION] = 1
    for k in (0, 2):
        if not np.array_equal(a[k].sum(1), c[k, :, 0] * cols):
            raise ValueError("Incorrect exposure")


def draws(rng, weights, partner):
    """A single policy per selected pair. Copies are expanded downstream."""
    n = (len(partner) + 1) // 2
    selected = rng.choice(len(partner), n, p=weights)
    policy = rng.choice(len(m.MODES), n, p=list(m.CONFIG["mode_weights"].values()))
    policy += len(m.MODES) * (rng.random(n) < m.CONFIG["whole_window_no_motion"])
    return np.column_stack([selected, partner[selected]]).ravel(), np.repeat(policy, 2)


def fit(w, seed, arm):
    import torch
    from torch.nn.functional import smooth_l1_loss

    verify_masks()
    partner, role = allocation(w)
    weights = w.weights()
    cfg = m.CONFIG
    torch.set_num_threads(1)
    torch.manual_seed(seed)
    torch.use_deterministic_algorithms(True)
    rng = np.random.default_rng(seed)
    model = m.torch_model()
    optimizer = torch.optim.AdamW(
        model.parameters(), lr=cfg["lr"], weight_decay=cfg["decay"]
    )
    table = torch.from_numpy(bank(arm))
    x = torch.from_numpy(m.assemble(w))
    y = torch.as_tensor((w.future - d.CENTER) / d.SCALE, dtype=torch.float32)
    measured = torch.isfinite(y)
    y = torch.nan_to_num(y)
    valid = measured / measured.sum(1, keepdim=True).clamp_min(1)
    losses = []
    batch = cfg["batch"]
    if batch % 2:
        raise ValueError("Split matched pair")
    for _ in range(cfg["epochs"]):
        sampled, policy = draws(rng, weights, partner)
        total = 0.0
        for j in range(0, len(sampled), batch):
            index = sampled[j : j + batch]
            visible = table[(role[index] + 1).astype(np.int64), policy[j : j + batch]]
            inputs = x[index, None] * visible
            optimizer.zero_grad(set_to_none=True)
            estimate = model(inputs.flatten(0, 1)).unflatten(0, (len(index), 2))
            target = y[index, None].expand_as(estimate)
            diff = smooth_l1_loss(estimate, target, reduction="none")
            loss = (diff * valid[index, None]).sum(2).mean()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(
                model.parameters(), cfg["clip"], error_if_nonfinite=True
            )
            optimizer.step()
            total += loss.item() * len(index)
        losses.append(total / len(sampled))
    return {
        key: v.detach().numpy().copy() for key, v in model.state_dict().items()
    }, losses


def file(root, arm, k):
    if arm not in ARMS or k not in range(7):
        raise ValueError("Unknown grouped fit")
    return root / f"{arm}-{k}.json"


def task(args):
    root, arm, k = args
    start = time.monotonic()
    with np.load(root / "pair-windows.npz", allow_pickle=False) as arrays:
        w = d.Windows(**dict(arrays))
    group = w.subset(m.split(w.people, k)[0])
    record = {
        "plan": PLAN,
        "arm": arm,
        "fold": k,
        "cohort_sha256": base.signature(w),
        "config": m.CONFIG,
        "support": support(group),
        "net": [],
        "loss": [],
    }
    for seed in m.SEEDS:
        net, loss = fit(group, seed, arm)
        record["net"].append(net)
        record["loss"].append(loss)
        print(
            f"{arm} fold {k} seed {seed} {loss[0]:.5f} to {loss[-1]:.5f} after {time.monotonic() - start:.1f}s",
            flush=True,
        )
    path = file(root, arm, k)
    path.with_suffix(".tmp").write_text(base.dump(record))
    path.with_suffix(".tmp").replace(path)


def restore(w, root, arm, k):
    record = json.loads(file(root, arm, k).read_bytes())
    train, cal, test = m.split(w.people, k)
    if set(w.people[train]) & set(w.people[cal | test]):
        raise ValueError("Leaked participant")
    if (
        record["plan"] != PLAN
        or record["arm"] != arm
        or record["fold"] != k
        or record["cohort_sha256"] != base.signature(w)
        or record["config"] != m.CONFIG
        or record["support"] != support(w.subset(train))
        or len(record["net"]) != 2
    ):
        raise ValueError("Wrong fold")
    return [
        {key: np.asarray(v, dtype=np.float32) for key, v in net.items()}
        for net in record["net"]
    ]


def describe(w, root):
    source.validate(w)
    matched = support(w)
    if (matched["controls_empty"], matched["controls_single"]) != (3306, 113):
        raise ValueError("Wrong matching counts")
    out = {
        "plan": PLAN,
        "match_seed": SEED,
        "seeds": list(m.SEEDS),
        "support": matched,
        "folds": list(range(7)),
        "fits": {},
    }
    for arm in ARMS:
        hashes = []
        for k in range(7):
            restore(w, root, arm, k)
            hashes.append(source.digest(file(root, arm, k)))
        out["fits"][arm] = hashes
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("scratch", type=Path)
    parser.add_argument("--jobs", type=int, default=1, choices=range(1, 9))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    root = base.private(args.scratch)
    if any(root.iterdir()):
        parser.error("Use a fresh scratch folder")
    w, _ = d.brno(args.brno)
    source.validate(w)
    print(PLAN, support(w), flush=True)
    verify_masks()
    cache = root / "pair-windows.npz"
    try:
        np.savez(cache, people=w.people, logs=w.logs, readings=w.readings)
        with ProcessPoolExecutor(max_workers=args.jobs) as pool:
            list(pool.map(task, [(root, arm, k) for k in range(7) for arm in ARMS]))
    finally:
        cache.unlink(missing_ok=True)
    raw = json.dumps(describe(w, root), indent=2, allow_nan=False) + "\n"
    if args.check:
        if raw != MANIFEST.read_text():
            raise ValueError("Fitted weights changed")
    else:
        MANIFEST.write_text(raw)
    print("Verified", source.digest(MANIFEST))


if __name__ == "__main__":
    main()
