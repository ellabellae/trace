"""Test the Trace call: does it find what a recurring problem's batches have in common?

The Trace call (prompts/trace.md) reads one deviation, the earlier deviations in its
problem group, and the site's batch records and work orders (the text built by the
database function trace_context), and names what the affected batches share. On the
simulated site eight recurring problems were planted, each with a true cause that is
in the records and in none of the investigations, so the answer can be checked.

For each planted problem the latest deviation is traced, with only the records dated
up to the day it was raised. "Named the planted cause" is a keyword check on the
answer; read the answers in the output file before quoting the count.

Limits: the site and its problems are simulated and the same author wrote the
generator, the prompt and this test. Planted causes are cleaner than real ones.
Deviations outside the planted problems have no known answer, so whether a lead
reported for them is real cannot be scored here.

Reads   the database, data/site/answer_key.json (for scoring only; never sent to the model)
Writes  data/site/trace_test.json

Usage:
  python pipeline/site/trace_test.py [DEV-ID ...]     # no ids: the latest deviation of each planted problem
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import anthropic
import psycopg

from load_site import SITE, load_env

ROOT = Path(__file__).resolve().parents[2]
MODEL = "claude-opus-5-5"
PRICE = (4.00, 20.00)
OUT = SITE / "trace_test.json"
SCHEMA = {"type": "object", "properties": {
    "found": {"type": "boolean"}, "common_factor": {"type": "string"},
    "evidence": {"type": "array", "items": {"type": "string"}},
    "earlier_investigations": {"type": "string"}, "check_next": {"type": "string"},
    "column": {"type": "string"}, "filed_separately": {"type": "array", "items": {"type": "string"}},
    "checked": {"type": "array", "items": {"type": "object", "properties": {
        "factor": {"type": "string", "enum": ["Equipment", "Suppliers", "Operator", "Shift", "Step times", "Readings", "Work orders"]},
        "finding": {"type": "string"}, "sets_apart": {"type": "boolean"}},
        "required": ["factor", "finding", "sets_apart"], "additionalProperties": False}}},
    "required": ["found", "common_factor", "evidence", "earlier_investigations", "check_next", "column", "filed_separately", "checked"],
    "additionalProperties": False}
# The answer must contain one of these words to count as naming the planted cause.
KEYWORDS = {"R1": ("kessler",), "R2": ("calibrat",), "R3": ("intervention",), "R4": ("zone 3",), "R5": ("leak",),
            "R6": ("splice",), "R7": ("shift change", "handover"), "R8": ("norvane",)}


def trace(client: anthropic.Anthropic, cur: psycopg.Cursor, dev_id: str) -> dict:
    cur.execute("select trace_context(%s)", (dev_id,))
    context = cur.fetchone()[0]
    if context is None:
        return {"id": dev_id, "skipped": "fewer than two earlier deviations"}
    started = time.time()
    r = client.messages.create(
        model=MODEL, max_tokens=6000, system=(ROOT / "prompts" / "trace.md").read_text(encoding="utf-8"),
        output_config={"format": {"type": "json_schema", "schema": SCHEMA}},
        messages=[{"role": "user", "content": context}])
    answer = json.loads(next(b.text for b in r.content if b.type == "text"))
    cost = r.usage.input_tokens / 1e6 * PRICE[0] + r.usage.output_tokens / 1e6 * PRICE[1]
    drawable = None
    if answer["column"]:
        cur.execute("select count(value) from trace_series(%s, %s)", (dev_id, answer["column"]))
        drawable = cur.fetchone()[0] > 0      # the column name matches the records, so the app can draw it
    return {"id": dev_id, **answer, "column_drawable": drawable, "seconds": round(time.time() - started), "cost": round(cost, 3)}


def main() -> None:
    load_env()
    # identity encoding: avoids a response-decompression bug in some local httpx builds
    client = anthropic.Anthropic(default_headers={"Accept-Encoding": "identity"})
    key = json.loads((SITE / "answer_key.json").read_text(encoding="utf-8"))
    planted = {p["deviations"][-1]: p["id"] for p in key["problems"]}
    ids = sys.argv[1:] or list(planted)
    results = []
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        for dev_id in ids:
            res = trace(client, cur, dev_id)
            if dev_id in planted and "found" in res:
                text = json.dumps(res).lower()
                res["planted"] = planted[dev_id]
                res["named_planted_cause"] = res["found"] and any(k in text for k in KEYWORDS[planted[dev_id]])
            results.append(res)
            print(f"\n{dev_id} {res.get('planted', 'not planted')}: found={res.get('found')} "
                  f"named={res.get('named_planted_cause', '-')} {res.get('seconds')}s ${res.get('cost')}")
            print("  " + res.get("common_factor", res.get("skipped", "")))
            print(f"  column: {res.get('column')!r} drawable={res.get('column_drawable')}  filed separately: {res.get('filed_separately')}")
            for c in res.get("checked", []):
                print(f"   [{'x' if c['sets_apart'] else ' '}] {c['factor']}: {c['finding']}")
            for line in res.get("evidence", []):
                print("   - " + line)
            print("  earlier: " + res.get("earlier_investigations", ""))
            print("  check:   " + res.get("check_next", ""))
    scored = [r for r in results if "named_planted_cause" in r]
    print(f"\nNamed the planted cause: {sum(r['named_planted_cause'] for r in scored)} of {len(scored)}. "
          f"Spent ${sum(r.get('cost', 0) for r in results):.2f}.")
    OUT.write_text(json.dumps(results, indent=1, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
