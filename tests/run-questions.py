"""
Run tests/questions.yml through the ask surface the way the Drive app asks (kg_ask, scope 'files')
and check each answer against its expectation. Needs the sample folder granted as 'samples' and
indexed (the app's Index page, or the harness).

    BASE=http://127.0.0.1:8042 TOKEN=<bearer> python3 tests/run-questions.py
"""
import json, os, pathlib, sys, urllib.request
import yaml

BASE = os.environ.get("BASE", "http://127.0.0.1:8042")
TOKEN = os.environ["TOKEN"]
SCOPE = os.environ.get("SCOPE", "files")


def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read())


def ask(q):
    body = {"question": q, **({"scope": SCOPE} if SCOPE else {})}
    return post("/api/v1/tools/kg_ask", body).get("result") or {}


def view(name):
    return post(f"/api/v1/views/{name}/invoke", {"args": {}}).get("data") or []


failed = 0
for case in yaml.safe_load(pathlib.Path(__file__).with_name("questions.yml").read_text()):
    q, exp = case["question"], case["expect"]
    r = ask(q)
    rows = r.get("rows", [])
    text = json.dumps(rows)
    problems = []
    for want in exp.get("rowsMention", []):
        if want.lower() not in text.lower():
            problems.append(f"no row mentions {want!r}")
    for bad in exp.get("rowsDoNotMention", []):
        if bad.lower() in text.lower():
            problems.append(f"a row mentions {bad!r}")
    if "firstRowMentions" in exp:
        first = json.dumps(rows[0]) if rows else ""
        for want in exp["firstRowMentions"]:
            if want.lower() not in first.lower():
                problems.append(f"the first row does not mention {want!r}")
    if "matchesView" in exp:
        mv = exp["matchesView"]
        expected = sorted(str(x.get(mv["column"])) for x in view(mv["name"]))
        got = sorted(str(v) for row in rows for k, v in row.items() if k.split(".")[-1] == mv["column"])
        if expected != got:
            problems.append(f"{mv['column']} {got} differs from view {mv['name']} {expected}")
    ok = not problems and rows
    failed += 0 if ok else 1
    print(("PASS" if ok else "FAIL"), q)
    print("     ", (r.get("cypher") or "(a saved view)").replace("\n", " ")[:220])
    for p in problems + ([] if rows else ["no rows"]):
        print("      -", p)
print(f"\n{sum(1 for _ in yaml.safe_load(pathlib.Path(__file__).with_name('questions.yml').read_text())) - failed} passed, {failed} failed")
sys.exit(1 if failed else 0)
