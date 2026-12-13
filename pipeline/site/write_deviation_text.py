"""Write the free text of each simulated deviation with the Claude API.

generate_site.py decides what happened in every deviation: the symptom, the
cause the site recorded, the correction, and whether a CAPA was opened. This
script only turns those facts into the wording an operator and an investigator
would have written, so that records of the same underlying problem do not
share tell-tale phrases. It is told to add no facts.

The live demo deviation keeps its original wording and is not sent.

Reads   data/site/deviations.json, batch_records.json, equipment.json, people.json
Writes  data/site/deviation_text.json   (then re-run generate_site.py to merge it in)

Usage:
  python pipeline/site/write_deviation_text.py
"""

from __future__ import annotations

import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import anthropic

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / "data" / "site"
MODEL = "claude-sonnet-5-5"
GROUP = 10

TEXT = {"type": ["string", "null"]}
SCHEMA = {
    "type": "object",
    "properties": {"deviations": {"type": "array", "items": {
        "type": "object",
        "properties": {"id": {"type": "string"}, "description": {"type": "string"}, "event_and_containment": TEXT,
                       "impact_and_classification": TEXT, "root_cause_and_correction": TEXT, "occurred_before": TEXT,
                       "capa_decision": TEXT},
        "required": ["id", "description", "event_and_containment", "impact_and_classification",
                     "root_cause_and_correction", "occurred_before", "capa_decision"],
        "additionalProperties": False}}},
    "required": ["deviations"],
    "additionalProperties": False,
}

INSTRUCTIONS = """You write the text of deviation records for a simulated sterile fill-finish plant. The records are test data for software that searches past deviations, so they must read like real plant records written by many different people over two years.

For each deviation you are given the facts. Write:

- description: what the person who raised it wrote at the time, 1 to 3 sentences. Operators and analysts write plainly and briefly, sometimes in shorthand. State what was seen, where and when in the process. No cause.
- event_and_containment: the investigator's account of the event and what was done immediately to contain it. 2 to 4 sentences.
- impact_and_classification: the effect on the batch and the classification with a one-line reason. If the facts do not mention other batches, say the assessment covered this batch only. 1 to 3 sentences.
- root_cause_and_correction: the cause the site recorded and the correction made. 2 to 4 sentences.
- occurred_before: what the investigator recorded about earlier similar events. 1 to 2 sentences.
- capa_decision: whether a CAPA was opened and why. If one was, describe its action and, when a result is given, the effectiveness check and its result. 1 to 3 sentences.

Which fields to fill depends on the state given:
- Open: description only; every other field null.
- Investigating: description and event_and_containment; the rest null.
- Closed or Awaiting QA approval: all fields.

Rules:
1. Add no facts. Do not invent causes, numbers, equipment, batches, lots, suppliers, people or dates that are not in the facts. Keep every number and limit exactly as given.
2. The recorded cause is what the site concluded at the time. Write it as the site's conclusion even where it seems shallow. Do not hint that it may be wrong and do not suggest another cause.
3. Vary the wording between records: different sentence openings, different lengths, and different everyday terms for the same thing (for example particles, specks, foreign matter, fibres, particulate). Do not reuse the phrasing of the facts where a natural alternative exists.
4. Use the equipment name or its ID as plant staff would. Do not name individual people.
5. Plain past-tense plant English. No headings, no bullet points, no first person."""


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip("'\""))


def read(name: str) -> list[dict]:
    return json.loads((SITE / f"{name}.json").read_text(encoding="utf-8"))


def write_group(client: anthropic.Anthropic, group: list[dict]) -> tuple[list[dict], float]:
    with client.beta.messages.stream(
        model=MODEL, max_tokens=32000, system=INSTRUCTIONS,
        messages=[{"role": "user", "content": "Write the text for these deviations.\n\n" + json.dumps(group, ensure_ascii=False, indent=1)}],
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        betas=["server-side-fallback-2026-07-01"], fallbacks="default",
    ) as stream:
        message = stream.get_final_message()
    if message.stop_reason != "end_turn":
        raise SystemExit(f"request stopped with {message.stop_reason}")
    text = next(b.text for b in message.content if b.type == "text")
    cost = (message.usage.input_tokens * 2 + message.usage.output_tokens * 10) / 1_000_000
    return json.loads(text)["deviations"], cost


def main() -> None:
    load_env()
    if not os.environ.get("ANTHROPIC_API_KEY"):
        sys.exit("ANTHROPIC_API_KEY is not set. Put it in .env at the repo root.")
    deviations, batches = read("deviations"), {b["id"]: b for b in read("batch_records")}
    equipment = {e["id"]: e["name"] for e in read("equipment")}
    roles = {p["id"]: p["role"] for p in read("people")}
    out_path = SITE / "deviation_text.json"
    done = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else {}

    todo = []
    for d in deviations:
        if d["id"] in done or d["description"].startswith("During visual inspection of a sterile injectable product"):
            continue
        batch = batches.get(d["batch_id"]) if d["batch_id"] else None
        step = next((s for s in batch["document"]["steps"] if s["step"] == d["step"]), None) if batch else None
        capa = d["capa"]
        todo.append({
            "id": d["id"], "state": d["state"], "classification": d["classification"], "raised_on": d["raised_at"][:10],
            "raised_by_role": roles[d["raised_by"]], "batch": d["batch_id"], "product": batch["product"] if batch else None,
            "batch_outcome": batch["status"] if batch else None, "process_step": step["name"] if step else None,
            "equipment": f"{equipment[d['equipment_id']]} ({d['equipment_id']})" if d["equipment_id"] else None,
            "what_was_observed": d["facts"]["symptom"], "recorded_cause": d["facts"]["stated_cause"],
            "correction": d["facts"]["correction"], "earlier_events_recorded": d["facts"]["occurred_before"],
            "capa": {"action": capa["action"], "effectiveness_check_plan": capa["effectiveness_check"]["plan"],
                     "effectiveness_check_result": capa["effectiveness_check"]["result"]} if capa else None,
        })
    if not todo:
        sys.exit("Nothing to do: every deviation has text.")
    groups = [todo[i:i + GROUP] for i in range(0, len(todo), GROUP)]
    print(f"{len(todo)} deviations in {len(groups)} requests to {MODEL}")
    client = anthropic.Anthropic(max_retries=4)
    spent = 0.0
    with ThreadPoolExecutor(max_workers=5) as pool:
        for i, (rows, cost) in enumerate(pool.map(lambda g: write_group(client, g), groups), 1):
            spent += cost
            for row in rows:
                done[row.pop("id")] = row
            out_path.write_text(json.dumps(done, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            print(f"  {i}/{len(groups)} requests, {len(done)} deviations written")
    missing = [d["id"] for d in todo if d["id"] not in done]
    print(f"done, ${spent:.2f}" + (f"; missing: {missing}" if missing else ""))


if __name__ == "__main__":
    main()
