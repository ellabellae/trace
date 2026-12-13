"""Load the FDA library into Supabase (Postgres).

Recreates the three FDA tables from db/schema_fda.sql and fills them:
  letters          data/fda/letters/*.json, with kind and held_out
  findings         data/fda/findings_verified.jsonl (only findings whose quotes were checked)
  citation_counts  data/fda/citation_counts_fy2025.csv (FDA inspection observations, Drugs)

The connection string is DATABASE_URL in .env and is never printed.

Usage:
  python pipeline/fda/load_supabase.py
"""

from __future__ import annotations

import csv
import json
import os
import sys
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "fda"


def load_env() -> None:
    env = ROOT / ".env"
    if not env.exists():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.strip().startswith("#"):
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip("'\""))


def jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def main() -> None:
    load_env()
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set. Put it in .env at the repo root.")

    kinds = {r["slug"]: r["kind"] for r in jsonl(DATA / "letter_kinds.jsonl")}
    held_out = set(json.loads((DATA / "held_out.json").read_text(encoding="utf-8"))["slugs"])
    letters = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((DATA / "letters").glob("*.json"))]
    findings = jsonl(DATA / "findings_verified.jsonl")
    with (DATA / "citation_counts_fy2025.csv").open(encoding="utf-8") as f:
        citations = list(csv.DictReader(f))

    with psycopg.connect(url, connect_timeout=20) as conn, conn.cursor() as cur:
        cur.execute((ROOT / "db" / "schema_fda.sql").read_text(encoding="utf-8"))
        cur.executemany(
            "insert into letters values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            [(l["slug"], l["company"], l.get("issue_date") or None, l.get("posted_date") or None,
              l.get("subject"), l.get("issuing_office"), kinds.get(l["slug"]), l["url"], l["text"],
              l["slug"] in held_out) for l in letters],
        )
        cur.executemany(
            "insert into findings (id, letter_id, violation_number, section_heading, rules_cited, failure_type,"
            " what_failed, firm_response, fda_criticism, fda_requested, failure_quote, criticism_quote)"
            " values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            [(f["id"], f["slug"], f.get("violation_number"), f.get("section_heading"), f.get("rules_cited") or [],
              f.get("failure_type"), f["what_failed"], f.get("firm_response"), f.get("fda_criticism"),
              f.get("fda_requested"), f["failure_quote"], f.get("criticism_quote")) for f in findings],
        )
        cur.executemany(
            "insert into citation_counts values (2025,%s,%s,%s,%s,%s)",
            [(c["cite_id"], c["rule"], c["short_description"], c["long_description"], c["frequency"]) for c in citations],
        )
        conn.commit()
        for table in ("letters", "findings", "citation_counts"):
            print(f"{table}: {cur.execute(f'select count(*) from {table}').fetchone()[0]} rows")
        print("held-out letters:", cur.execute("select count(*) from letters where held_out").fetchone()[0])


if __name__ == "__main__":
    main()
