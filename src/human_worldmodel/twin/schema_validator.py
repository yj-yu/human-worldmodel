"""Pure-Python Draft 2020-12 JSON Schema subset validator for canonical human-worldmodel schemas.

Validates instances against `schemas/*.schema.json` using zero external dependencies,
with optional structural cross-checking via `jsonschema` when installed.
"""

from __future__ import annotations

from datetime import date, datetime
import importlib.util
import json
import math
from pathlib import Path
import re
from typing import Any
from urllib.parse import urlparse

_RFC3339_DATETIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})\Z"
)
_RFC3339_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}\Z")


def _ecma_pattern_to_python(pattern: str) -> str:
    """Translate ECMA-262 regex end-of-string `$` anchors outside `[...]` to Python `\\Z`.

    Python's `$` matches immediately before a trailing newline (`\\n`), whereas
    ECMA-262 / JSON Schema Draft 2020-12 `$` matches strictly at end-of-string.
    Escaped `\\$` and literal `$` inside character classes `[...]` are preserved.
    """
    out: list[str] = []
    in_char_class = False
    i = 0
    n = len(pattern)
    while i < n:
        ch = pattern[i]
        if ch == "\\":
            if i + 1 < n:
                out.append(pattern[i : i + 2])
                i += 2
            else:
                out.append(ch)
                i += 1
            continue
        if in_char_class:
            out.append(ch)
            if ch == "]":
                in_char_class = False
            i += 1
            continue
        if ch == "[":
            in_char_class = True
            out.append(ch)
        elif ch == "$":
            out.append(r"\Z")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


def default_schemas_dir() -> Path:
    """Locate the repository `schemas/` directory."""
    pkg_root = Path(__file__).resolve().parents[3] / "schemas"
    if pkg_root.is_dir():
        return pkg_root
    cwd_schemas = Path.cwd() / "schemas"
    if cwd_schemas.is_dir():
        return cwd_schemas
    return pkg_root


def load_schema(schema_name: str, *, schemas_dir: Path | None = None) -> dict[str, Any]:
    """Load a canonical JSON schema by short name (e.g. 'world_state') or filename."""
    base_dir = Path(schemas_dir) if schemas_dir is not None else default_schemas_dir()
    filename = schema_name if schema_name.endswith(".schema.json") else f"{schema_name}.schema.json"
    schema_path = base_dir / filename
    if not schema_path.exists():
        raise FileNotFoundError(f"Schema '{filename}' not found in {base_dir}")
    data = json.loads(schema_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"Schema '{filename}' root must be a JSON object")
    return data


def _json_equal(a: Any, b: Any) -> bool:
    """JSON-compatible equality preventing Python's True == 1 / False == 0 conflation."""
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if isinstance(a, dict) and isinstance(b, dict):
        if a.keys() != b.keys():
            return False
        return all(_json_equal(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return False
        return all(_json_equal(x, y) for x, y in zip(a, b))
    return bool(a == b)


def _matches_type(instance: Any, expected_type: str) -> bool:
    if expected_type == "null":
        return instance is None
    if expected_type == "boolean":
        return isinstance(instance, bool)
    if expected_type == "integer":
        return isinstance(instance, int) and not isinstance(instance, bool)
    if expected_type == "number":
        return (
            isinstance(instance, (int, float))
            and not isinstance(instance, bool)
            and math.isfinite(instance)
        )
    if expected_type == "string":
        return isinstance(instance, str)
    if expected_type == "array":
        return isinstance(instance, list)
    if expected_type == "object":
        return isinstance(instance, dict)
    return True


def _validate_format(value: str, fmt: str) -> str | None:
    if fmt == "date-time":
        if not _RFC3339_DATETIME_RE.match(value):
            return f"invalid date-time format {value!r} (expected RFC 3339 with timezone)"
        iso = value[:-1] + "+00:00" if value.endswith(("Z", "z")) else value
        try:
            dt = datetime.fromisoformat(iso)
        except ValueError:
            return f"invalid calendar date-time {value!r}"
        if dt.tzinfo is None:
            return f"date-time {value!r} missing timezone offset"
        return None
    if fmt == "date":
        if not _RFC3339_DATE_RE.match(value):
            return f"invalid date format {value!r} (expected YYYY-MM-DD)"
        try:
            date.fromisoformat(value)
        except ValueError:
            return f"invalid calendar date {value!r}"
        return None
    if fmt == "uri":
        parsed = urlparse(value)
        if not parsed.scheme or (not parsed.netloc and not parsed.path):
            return f"invalid uri format {value!r}"
        return None
    return None


def validate_instance(instance: Any, schema: dict[str, Any], *, path: str = "$") -> list[str]:
    """Recursively validate a Python object against a Draft 2020-12 JSON Schema subset."""
    errors: list[str] = []

    if not isinstance(schema, dict):
        return errors

    # 1. type check
    if "type" in schema:
        expected = schema["type"]
        allowed_types = [expected] if isinstance(expected, str) else list(expected)
        if not any(_matches_type(instance, t) for t in allowed_types):
            type_desc = " or ".join(allowed_types)
            errors.append(
                f"{path}: expected type {type_desc}, got {type(instance).__name__} ({instance!r})"
            )
            # If the fundamental type is wrong, skip type-specific keyword checks
            return errors

    # 2. const check
    if "const" in schema:
        expected_const = schema["const"]
        if not _json_equal(instance, expected_const):
            errors.append(f"{path}: expected const {expected_const!r}, got {instance!r}")

    # 3. enum check
    if "enum" in schema:
        enum_values = schema["enum"]
        if not any(_json_equal(instance, allowed) for allowed in enum_values):
            errors.append(f"{path}: value {instance!r} is not one of {enum_values!r}")

    # 4. String keywords
    if isinstance(instance, str):
        if "minLength" in schema and len(instance) < int(schema["minLength"]):
            errors.append(
                f"{path}: string length {len(instance)} is less than minLength {schema['minLength']}"
            )
        if "maxLength" in schema and len(instance) > int(schema["maxLength"]):
            errors.append(
                f"{path}: string length {len(instance)} exceeds maxLength {schema['maxLength']}"
            )
        if "pattern" in schema:
            pattern = str(schema["pattern"])
            py_pattern = _ecma_pattern_to_python(pattern)
            if re.search(py_pattern, instance) is None:
                errors.append(f"{path}: value {instance!r} does not match pattern {pattern!r}")
        if "format" in schema:
            fmt_err = _validate_format(instance, str(schema["format"]))
            if fmt_err:
                errors.append(f"{path}: {fmt_err}")

    # 5. Numeric keywords (strictly excluding booleans)
    if isinstance(instance, (int, float)) and not isinstance(instance, bool):
        if not math.isfinite(instance):
            errors.append(f"{path}: numeric value must be finite, got {instance!r}")
        else:
            if "minimum" in schema and instance < schema["minimum"]:
                errors.append(f"{path}: value {instance} is less than minimum {schema['minimum']}")
            if "maximum" in schema and instance > schema["maximum"]:
                errors.append(f"{path}: value {instance} exceeds maximum {schema['maximum']}")
            if "exclusiveMinimum" in schema and instance <= schema["exclusiveMinimum"]:
                errors.append(
                    f"{path}: value {instance} must be > exclusiveMinimum {schema['exclusiveMinimum']}"
                )
            if "exclusiveMaximum" in schema and instance >= schema["exclusiveMaximum"]:
                errors.append(
                    f"{path}: value {instance} must be < exclusiveMaximum {schema['exclusiveMaximum']}"
                )

    # 6. Array keywords
    if isinstance(instance, list):
        if "minItems" in schema and len(instance) < int(schema["minItems"]):
            errors.append(f"{path}: array length {len(instance)} is less than minItems {schema['minItems']}")
        if "maxItems" in schema and len(instance) > int(schema["maxItems"]):
            errors.append(f"{path}: array length {len(instance)} exceeds maxItems {schema['maxItems']}")
        if schema.get("uniqueItems"):
            seen: list[Any] = []
            for idx, item in enumerate(instance):
                if any(_json_equal(item, prev) for prev in seen):
                    errors.append(f"{path}[{idx}]: duplicate item violates uniqueItems")
                else:
                    seen.append(item)
        if "items" in schema and isinstance(schema["items"], dict):
            item_schema = schema["items"]
            for idx, item in enumerate(instance):
                errors.extend(validate_instance(item, item_schema, path=f"{path}[{idx}]"))

    # 7. Object keywords
    if isinstance(instance, dict):
        for req_key in schema.get("required", []):
            if req_key not in instance:
                errors.append(f"{path}: missing required property {req_key!r}")

        properties = schema.get("properties", {})
        if isinstance(properties, dict):
            for prop_key, prop_schema in properties.items():
                if prop_key in instance and isinstance(prop_schema, dict):
                    errors.extend(
                        validate_instance(instance[prop_key], prop_schema, path=f"{path}.{prop_key}")
                    )

        if "additionalProperties" in schema:
            add_props = schema["additionalProperties"]
            known_keys = set(properties.keys()) if isinstance(properties, dict) else set()
            for obj_key, obj_val in instance.items():
                if obj_key in known_keys:
                    continue
                if add_props is False:
                    errors.append(f"{path}: additional property {obj_key!r} is not allowed")
                elif isinstance(add_props, dict):
                    errors.extend(
                        validate_instance(obj_val, add_props, path=f"{path}.{obj_key}")
                    )

    return errors


def validate_against_schema(
    instance: dict[str, Any],
    schema_name: str,
    *,
    schemas_dir: Path | None = None,
) -> list[str]:
    """Validate an instance dict against one of the canonical schemas in `schemas/`.

    Returns a list of error strings (empty list means valid).
    """
    schema = load_schema(schema_name, schemas_dir=schemas_dir)
    errors = validate_instance(instance, schema, path="$")

    # Optional cross-check with jsonschema if installed in the environment
    if not errors and importlib.util.find_spec("jsonschema") is not None:
        import jsonschema  # type: ignore[import-not-found]

        validator = jsonschema.Draft202012Validator(schema)
        for err in sorted(validator.iter_errors(instance), key=lambda e: list(e.path)):
            loc = "$" + "".join(
                f"[{p}]" if isinstance(p, int) else f".{p}" for p in err.path
            )
            errors.append(f"{loc}: {err.message}")

    return errors
