"""Rebuild a small, attributed table of numerical nutrient facts.

Use a local directory of unmodified public detail pages named <code>.html.
The optional --download fetches the named codes, never a full database.
No food photography, product art or HTML goes in the viewer. See FOODS.md.
"""

from __future__ import annotations

import argparse
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src/human_worldmodel/studio3d/assets/hwm_food_data.js"
SITE = "various.foodsafetykorea.go.kr/nutrient/general/food/detail.do"
# Local ids identify a fixed nutrient snapshot. Do not silently repoint an id
# in saved plans to a different food. We explicitly check stored macros.
FOODS = [
    (
        "pie",
        "P103-103020500-0053",
        "초코파이정",
        "초코파이 정",
        "Orion Choco Pie",
        39,
        "개",
        "piece",
        12,
    ),
    (
        "rice",
        "D301-022000000-0001",
        "쌀밥",
        "쌀밥",
        "Cooked white rice",
        200,
        "공기",
        "bowl",
        0,
    ),
    ("gimbap", "D101-007000000-0001", "김밥", "김밥", "Gimbap", 230, "줄", "roll", 0),
    (
        "bibimbap",
        "D101-018000000-0001",
        "비빔밥",
        "비빔밥",
        "Bibimbap",
        450,
        "그릇",
        "bowl",
        0,
    ),
    (
        "ramyeon",
        "D103-148000000-0001",
        "라면",
        "라면 · 국물 포함",
        "Ramyeon with broth",
        550,
        "그릇",
        "bowl",
        0,
    ),
    (
        "potato",
        "R102-006000049-0000",
        "고구마, 찐것",
        "찐 고구마",
        "Steamed sweet potato",
        120,
        "개",
        "piece",
        0,
    ),
    (
        "bread",
        "R121-016160500-0000",
        "빵, 식빵, 우유",
        "우유 식빵",
        "Milk bread",
        35,
        "장",
        "slice",
        0,
    ),
    (
        "banana",
        "R108-037000001-0000",
        "바나나, 생것",
        "바나나",
        "Banana",
        100,
        "개",
        "fruit",
        0,
    ),
    (
        "apple",
        "R108-050000001-0000",
        "사과, 생것",
        "사과",
        "Apple",
        180,
        "개",
        "fruit",
        0,
    ),
    (
        "orange",
        "R108-069000001-0000",
        "오렌지, 생것",
        "오렌지",
        "Orange",
        140,
        "개",
        "fruit",
        0,
    ),
    (
        "egg",
        "R110-003000046-0000",
        "달걀, 삶은것",
        "삶은 달걀",
        "Boiled egg",
        50,
        "개",
        "egg",
        0,
    ),
    ("milk", "R113-009000000-0000", "우유", "우유", "Milk", 200, "잔", "glass", 0),
    (
        "juice",
        "R121-034060000-0000",
        "오렌지 주스",
        "오렌지 주스",
        "Orange juice",
        200,
        "잔",
        "glass",
        0,
    ),
    (
        "cola",
        "R121-045110000-0000",
        "탄산 음료, 콜라",
        "콜라",
        "Cola",
        250,
        "잔",
        "glass",
        0,
    ),
]
FIELDS = {
    "kcal": ("에너지", "㎉"),
    "amount": ("탄수화물", "g"),
    "sugars": ("당류", "g"),
    "protein": ("단백질", "g"),
    "fat": ("지방", "g"),
    "fiber": ("식이섬유", "g"),
    "moisture": ("수분", "g"),
    "sodium": ("나트륨", "㎎"),
}


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def values(raw, name, code):
    parser = Text()
    parser.feed(raw)
    text = " ".join(" ".join(parser.parts).split())
    if name not in text or "영양성분 함량 기준량 100g" not in text:
        raise ValueError(f"unexpected identity or basis for {code}")
    if code.startswith("P") and (
        "총 내용량 468g" not in text or "(주)오리온" not in text
    ):
        raise ValueError("check the manufacturer and pack")
    data = {}
    for key, (label, unit) in FIELDS.items():
        matches = re.findall(
            rf"영양성분 {label} 100g당 함량 (\d+(?:\.\d+)?){unit}(?=\s|$)", text
        )
        if not matches and code.startswith("P") and key in {"moisture", "fiber"}:
            data[key] = None
            continue
        if len(matches) != 1:
            raise ValueError(f"missing, duplicate or wrong unit for {code} {key}")
        x = float(matches[0])
        data[key] = int(x) if x.is_integer() else x
    if data["sugars"] + (data["fiber"] or 0) > data["amount"] or data["amount"] > 100:
        raise ValueError("check overlapping carbohydrate components")
    return data


def page(code):
    return f"https://{SITE}?searchFoodCd={code}&searchRegionCd=ZZ&searchMonthCd=AVG"


def build(folder, download=False):
    items = {}
    for key, code, original, ko, en, grams, unit, singular, box in FOODS:
        path = folder / (code + ".html")
        if download:
            with urlopen(page(code), timeout=40) as r:
                raw = r.read()
            data = values(raw.decode(), original, code)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
        else:
            data = values(path.read_text(encoding="utf-8"), original, code)
        items[key] = {
            "code": code,
            "name": [ko, en],
            "unit": [unit, singular],
            "grams": grams,
            "per100": data,
        }
        if box:
            items[key]["box"] = box
    return (
        "// Generated by tools/evidence/food_facts.py · MFDS & NICS · 100 g edible portion.\n"
        "(globalThis.HWMStudio ||= {}).FoodData = "
        + json.dumps(items, ensure_ascii=False, indent=2)
        + ";\n"
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    content = build(args.folder, args.download)
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != content:
            raise SystemExit(
                "Food facts changed. Check source identity and version the affected entries."
            )
    else:
        OUTPUT.write_text(content, encoding="utf-8")
    print(f"Verified {len(FOODS)} foods and {len(FIELDS)} fields per food.")


if __name__ == "__main__":
    main()
