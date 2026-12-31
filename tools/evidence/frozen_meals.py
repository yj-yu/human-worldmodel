"""Run the locked meal fixtures against their original JavaScript dependencies.

The checked-in CommonJS drivers resolve paths relative to their own files.
Stage a private, short-lived mirror with the same layout. Only verified code
is written to it. Synthetic meal inputs travel over stdin.
"""

from __future__ import annotations

import json
import subprocess
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
RELATIVE = Path("src/human_worldmodel/studio3d/assets")
ASSETS = HERE.parents[1] / RELATIVE
DYNAMICS = HERE / "frozen/hwm_dynamics_exercise.js"
DRIVERS = {
    "fruit_sim.cjs": "8742077fb338a57ba18a40e0eaa8405e37428534e6f578292334629a0d64d44e",
    "meal_pair_sim.cjs": "4554776e8ea011a3d770f0bc72e49032eac1686a7a16ec95c94ad6f6eda2bf4e",
    "meal_sensor_sim.cjs": "efdffda4485af186155689f4373523396ac6d9e3a247de3840a6edf97db76c3e",
}
NAMES = {"dynamics", "tissue_signal", "fruit_data", "fruit_model"}


def checked(path, expected, revision):
    data = path.read_bytes()
    if sha256(data).hexdigest() != expected:
        raise ValueError(f"Use {path.name} from {revision}")
    return data


def simulate(driver, files, revision, menu, timeout=50):
    if driver not in DRIVERS or not files.keys() <= NAMES or "dynamics" not in files:
        raise ValueError("Unknown frozen simulation")
    with TemporaryDirectory(prefix="hwm-study-") as tmp:
        target = Path(tmp) / "tools" / "evidence" / driver
        target.parent.mkdir(parents=True)
        target.write_bytes(checked(HERE / driver, DRIVERS[driver], revision))
        folder = Path(tmp) / RELATIVE
        folder.mkdir(parents=True)
        for name, digest in files.items():
            filename = f"hwm_{name}.js"
            source = DYNAMICS if name == "dynamics" else ASSETS / filename
            (folder / filename).write_bytes(checked(source, digest, revision))
        result = subprocess.run(
            ["node", target],
            input=json.dumps(menu, allow_nan=False),
            capture_output=True,
            text=True,
            check=True,
            timeout=timeout,
        )
        return json.loads(result.stdout)
