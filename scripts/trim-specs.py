"""
Trim the vendored Google OpenAPI specs to what apis/apis.yml lists, in the shape an approved
realm's API reader accepts: only the listed operations, every schema inlined, nesting capped at
MAX_DEPTH (the reader refuses deeper than 8, counting each reference hop) with anything deeper
loosened to a plain object, and no components left to walk.

Run after changing the operation lists or refreshing a spec from upstream:
    python3 scripts/trim-specs.py
It reads specs/upstream/<name>.json (Google's conversion as vendored) and writes apis/<name>.json.
"""
import copy, json, pathlib, sys, yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
MAX_DEPTH = 6
LOOSE = {"type": "object", "description": "Deeper structure is not described here; see Google's API reference."}
# Google's transport parameters: the gateway authenticates and formats the call itself, and
# `$.xgafv` is not a name the reader accepts. `fields` and `alt` stay: the realm uses both.
DROP_PARAMS = {"$.xgafv", "access_token", "callback", "key", "oauth_token", "prettyPrint", "quotaUser",
               "upload_protocol", "uploadType", "userIp"}
PARAM_KEYS = ("name", "in", "description", "required", "schema")
ONE_RANGE = {"description": "One range, in A1 notation. A list is refused, so ask once per range."}
# What the listed operations need that the conversion leaves out or gets wrong, by operation and parameter.
# Google repeats `ranges` once per range; the reader refuses a file with an array parameter, whole realm included.
CORRECTIONS = {
    "files.get": {"alt": {
        "description": "Data format for the response. `media` downloads the file's own bytes (files.get supports media download).",
        "schema": {"enum": ["json", "media"], "type": "string"},
    }},
    "spreadsheets.get": {"ranges": ONE_RANGE},
    "spreadsheets.values.batchGet": {"ranges": ONE_RANGE},
}


def listed(apis):
    out = {}
    for entry in apis:
        out[entry["url"]] = set(entry.get("operation-ids", [])) | set(entry.get("write-operation-ids", []))
    return out


def inline(node, components, depth):
    if depth > MAX_DEPTH:
        return copy.deepcopy(LOOSE)
    if isinstance(node, dict):
        if "$ref" in node:
            name = node["$ref"].split("/")[-1]
            target = components.get(name)
            if target is None:
                return copy.deepcopy(LOOSE)
            return inline(target, components, depth + 1)
        out = {}
        for k, v in node.items():
            if k in ("properties",):
                out[k] = {pk: inline(pv, components, depth + 1) for pk, pv in v.items()}
            elif k in ("items", "additionalProperties") and isinstance(v, dict):
                out[k] = inline(v, components, depth + 1)
            else:
                out[k] = v
        return out
    return node


WRITE_KEYS = ("type", "properties", "required", "items", "enum")


def write_profile(node):
    """A write body in the reader's profile: type, properties, required, items and enum only."""
    if not isinstance(node, dict):
        return {"type": "object"}
    out = {k: node[k] for k in WRITE_KEYS if k in node}
    out.setdefault("type", "object")
    if "properties" in out:
        out["properties"] = {k: write_profile(v) for k, v in out["properties"].items()}
    if "items" in out:
        out["items"] = write_profile(out["items"])
    if "enum" in out and len(out["enum"]) > 128:
        del out["enum"]
    # every object names its properties, even when the description stops here
    if out["type"] == "object":
        out.setdefault("properties", {})
    return out


def params_of(raw, spec):
    """Inline each parameter, keep only query and path scalars with a plain name."""
    shared = spec.get("components", {}).get("parameters", {})
    out = []
    for p in raw or []:
        if "$ref" in p:
            p = shared.get(p["$ref"].split("/")[-1], {})
        if p.get("in") not in ("query", "path") or p.get("name") in DROP_PARAMS:
            continue
        schema = dict(p.get("schema") or {"type": "string"})
        if schema.get("type") not in ("string", "integer", "number", "boolean"):
            schema = {"type": "string"}
        schema = {k: v for k, v in schema.items() if k in ("type", "enum", "minLength", "maxLength")}
        if "enum" in schema and len(schema["enum"]) > 128:
            del schema["enum"]
        q = {k: v for k, v in p.items() if k in PARAM_KEYS}
        q["schema"] = schema
        if q.get("description"):
            q["description"] = q["description"][:500]
        out.append(q)
    return out


def trim(spec, ops):
    components = spec.get("components", {}).get("schemas", {})
    paths = {}
    for path, item in spec["paths"].items():
        kept = {}
        shared_params = params_of(item.get("parameters"), spec)
        for method, op in item.items():
            if not isinstance(op, dict) or op.get("operationId") not in ops:
                continue
            op = copy.deepcopy(op)
            own = params_of(op.get("parameters"), spec)
            names = {p["name"] for p in own}
            op["parameters"] = own + [p for p in shared_params if p["name"] not in names]
            corrections = CORRECTIONS.get(op["operationId"], {})
            op["parameters"] = [{**p, **corrections.get(p["name"], {})} for p in op["parameters"]]
            content = op.get("requestBody", {}).get("content")
            if content is not None:
                body = content.get("application/json") or {"schema": {"type": "object"}}
                op["requestBody"] = {"content": {"application/json": {"schema": write_profile(inline(body.get("schema", {}), components, 0))}}}
            for resp in op.get("responses", {}).values():
                for media in resp.get("content", {}).values():
                    if "schema" in media:
                        media["schema"] = inline(media["schema"], components, 0)
            kept[method] = op
        if kept:
            paths[path] = kept
    found = {op.get("operationId") for item in paths.values() for op in item.values() if isinstance(op, dict)}
    missing = ops - found
    if missing:
        sys.exit(f"listed but not in the spec: {sorted(missing)}")
    out = {k: v for k, v in spec.items() if k not in ("paths", "components")}
    out["paths"] = paths
    security = spec.get("components", {}).get("securitySchemes")
    if security:
        out["components"] = {"securitySchemes": security}
    return out


def main():
    apis = yaml.safe_load((ROOT / "apis" / "apis.yml").read_text())
    for url, ops in listed(apis).items():
        src = ROOT / "specs" / "upstream" / url
        spec = json.loads(src.read_text())
        trimmed = trim(spec, ops)
        text = json.dumps(trimmed, indent=1)
        (ROOT / "apis" / url).write_text(text + "\n")
        print(f"{url}: {len(ops)} operations, {len(text) // 1024} KiB (from {src.stat().st_size // 1024} KiB)")


if __name__ == "__main__":
    main()
