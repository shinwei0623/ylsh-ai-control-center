import json
import re
from pathlib import Path

d = json.loads(Path(__file__).with_name("office").joinpath("office-public.json").read_text())
assert set(d) == {"schema_version", "mode", "updated_at", "source_note", "counts", "employees"}
assert d["schema_version"] == 1 and d["mode"] == "public"
assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z", d["updated_at"])
assert isinstance(d["source_note"], str) and d["source_note"]
ids = ["stark", "natasha", "pepper", "vision", "cleant", "daredevil", "strange", "thor", "rogers", "wanda", "ultron", "caesar", "claude", "gemini"]
assert [e["id"] for e in d["employees"]] == ids
assert all(set(e) == {"id", "status"} and e["status"] in {"working", "standby", "stuck"} for e in d["employees"])
keys = ["tasks_stuck", "tasks_working", "tasks_done", "tasks_waiting_for_lead", "people_stuck", "people_working", "people_standby"]
assert set(d["counts"]) == set(keys)
assert all(type(d["counts"][k]) is int and d["counts"][k] >= 0 for k in keys)
assert d["counts"]["people_stuck"] == sum(e["status"] == "stuck" for e in d["employees"])
assert d["counts"]["people_working"] == sum(e["status"] == "working" for e in d["employees"])
assert d["counts"]["people_standby"] == sum(e["status"] == "standby" for e in d["employees"])
raw = json.dumps(d, ensure_ascii=False)
assert not re.search(r"https?://|@|ghp_|github_pat_|sha256|成績|個資|密碼|token|secret|api_key|AIza", raw, re.I)
print("PASS: public office snapshot has counts and seat status only.")
