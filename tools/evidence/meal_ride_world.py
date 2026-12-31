"""Run the two body branches with the same meal, clock and virtual participant."""

from __future__ import annotations

import json
import subprocess
from dataclasses import asdict, dataclass, replace
from functools import lru_cache

import numpy as np

if __package__:
    from . import meal_ride_model as m
else:
    import meal_ride_model as m

DYNAMICS = m.HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
PROGRAM = """
require(process.argv[1]);
const D=globalThis.HWMStudio.Dynamics;
const input=JSON.parse(require("fs").readFileSync(0,"utf8"));
console.log(JSON.stringify(input.map(({person,meal,bouts,offset,watts})=>{
  const food=D.makeEvent("meal",0,meal), end=offset+120;
  function trace(events) {
    const run=D.plan(person,[food,...events],end,480);
    return Array.from(run.data.glucose.slice(offset));
  }
  const rest=trace([]);
  if (watts===0) return {rest};
  const ride=trace(bouts.map(([start,duration])=>
    D.makeEvent("ergometer",offset+start,{duration,amount:watts})));
  return {rest,effect:ride.map((g,i)=>g-rest[i])};
})));
"""


@dataclass(frozen=True)
class Condition:
    person: dict
    meal: dict
    bouts: tuple
    offset: int
    watts: float

    def drive(self, cost=None):
        output = np.zeros(121)
        increment = (
            3.5 + 10.8 * self.watts / self.person["mass"] if cost is None else cost
        )
        for start, length in self.bouts:
            if (
                start < 0
                or length <= 0
                or start + length > 120
                or np.any(output[start : start + length])
            ):
                raise ValueError("Bad exercise clock")
            output[start : start + length] = increment
        return output


def dublin(kg=70, minutes=10):
    return Condition(
        {"mass": kg, "age": 21.3, "fitness": 43.6},
        {"amount": 62, "protein": 3, "fat": 7, "duration": minutes},
        ((30, 30),),
        minutes,
        kg * (m.COST - 3.5) / 10.8,
    )


def conditions():
    instant = Condition(
        {"age": 27.1, "mass": 71.2, "height": 173},
        {"amount": 99, "protein": 12.9, "fat": 8.12, "duration": 15},
        ((0, 15),),
        15,
        93.8,
    )
    early = Condition(
        {"age": 21.4, "mass": 70},
        {"amount": 50, "duration": 10},
        ((15, 10),),
        0,
        0,
    )
    return {
        "dublin": dublin(),
        "light": dublin(55),
        "heavy": dublin(85),
        "short": dublin(minutes=5),
        "immediate": instant,
        "delayed": replace(instant, bouts=((20, 15),)),
        "breaks": replace(instant, bouts=((30, 5), (60, 5), (90, 5))),
        "breaks_25": replace(instant, bouts=((25, 5), (55, 5), (85, 5))),
        "early": early,
        "late": replace(early, person={"age": 22.3, "mass": 70}, bouts=((45, 10),)),
    }


@dataclass(frozen=True)
class Clock:
    condition: Condition
    rest: np.ndarray
    effect: np.ndarray | None

    def __post_init__(self):
        if (self.effect is None) != (self.condition.watts == 0):
            raise ValueError("No whole-body cycling estimate for the unloaded test")
        if (
            self.rest.shape != (121,)
            or not np.isfinite(self.rest).all()
            or np.any(self.rest <= 0)
        ):
            raise ValueError("Incomplete resting trajectory")
        if self.effect is not None and (
            self.effect.shape != (121,)
            or not np.isfinite(self.effect).all()
            or np.any(self.effect[: self.condition.bouts[0][0] + 1])
        ):
            raise ValueError("Incomplete or noncausal contrast")

    def design(self, constant=False, cost=None):
        return m.design(self.rest, self.condition.drive(cost), constant)


@lru_cache(maxsize=1)
def simulate():
    if m.digest(DYNAMICS) != m.SHA:
        raise ValueError(f"Reproduce with the clock at commit {m.WORLD}")
    items = conditions()
    response = subprocess.run(
        ["node", "-e", PROGRAM, str(DYNAMICS)],
        input=json.dumps([asdict(v) for v in items.values()], allow_nan=False),
        text=True,
        timeout=60,
        capture_output=True,
        check=True,
    )
    return {
        k: Clock(
            v,
            np.asarray(row["rest"], float),
            np.asarray(row["effect"], float) if "effect" in row else None,
        )
        for (k, v), row in zip(items.items(), json.loads(response.stdout), strict=True)
    }
