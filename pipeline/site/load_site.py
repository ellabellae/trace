"""Load the simulated site into Supabase and derive batch_usage.

Recreates the site tables from db/schema_site.sql, fills them from data/site/,
derives batch_usage from each batch record document, and gives every deviation
an embedding of its description through the project's embed function.

The answer key is never loaded.

Usage:
  python pipeline/site/load_site.py
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import psycopg
import requests
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / "data" / "site"
EMBED_FUNCTION = "bright-task"      # see pipeline/fda/embed_findings.py


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip("'\""))


def read(name: str) -> list[dict]:
    return json.loads((SITE / f"{name}.json").read_text(encoding="utf-8"))


def usage_rows(batch: dict) -> list[tuple]:
    """One row per step and material lot used at that step; one row with no lot if the step used none."""
    rows = []
    materials = batch["document"]["materials"]
    for step in batch["document"]["steps"]:
        used = [m for m in materials if m["step"] == step["step"]] or [None]
        for m in used:
            rows.append((batch["id"], step["step"], step["equipment"], step["operator"],
                         m["lot"] if m else None, m["material"] if m else None, m["supplier"] if m else None,
                         step["start"], step["end"]))
    return rows


def main() -> None:
    load_env()
    try:
        database = os.environ["DATABASE_URL"]
        embed_url = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/") + f"/functions/v1/{EMBED_FUNCTION}"
        key = os.environ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]
    except KeyError as e:
        sys.exit(f"{e.args[0]} is not set. Put it in .env at the repo root.")

    people, equipment, work_orders, sops = read("people"), read("equipment"), read("work_orders"), read("sops")
    batches, lab_results, deviations = read("batch_records"), read("lab_results"), read("deviations")

    with psycopg.connect(database, connect_timeout=20) as conn, conn.cursor() as cur:
        cur.execute((ROOT / "db" / "schema_site.sql").read_text(encoding="utf-8"))
        cur.executemany("insert into people values (%s,%s,%s,%s,%s,%s)",
                        [(p["id"], p["name"], p["role"], p["department"], p["shift"], Jsonb(p["training"])) for p in people])
        cur.executemany("insert into equipment values (%s,%s,%s,%s)", [(e["id"], e["name"], e["type"], e["area"]) for e in equipment])
        cur.executemany("insert into work_orders values (%s,%s,%s,%s,%s,%s,%s,%s)",
                        [(w["id"], w["equipment_id"], w["date"], w["type"], w["technician"], w["description"], w["status"], w["completed_on"]) for w in work_orders])
        cur.executemany("insert into sops values (%s,%s,%s)", [(s["id"], s["title"], Jsonb(s["sections"])) for s in sops])
        cur.executemany("insert into batch_records values (%s,%s,%s,%s,%s,%s,%s,%s)",
                        [(b["id"], b["product"], b["process_order"], b["start"], b["end"], b["status"], b["released_on"], Jsonb(b["document"])) for b in batches])
        cur.executemany("insert into lab_results values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                        [(r["id"], r["batch_id"], r["test"], r["value"], r["unit"] or None, r["limit"], r["passed"], r["analyst"], r["tested_on"], r.get("note")) for r in lab_results])
        cur.executemany(
            "insert into deviations (id, raised_at, raised_by, batch_id, step, equipment_id, description, classification, state,"
            " stated_root_cause_category, sections, capa, owner, approver, closed_at) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            [(d["id"], d["raised_at"], d["raised_by"], d["batch_id"], d["step"], d["equipment_id"], d["description"], d["classification"], d["state"],
              d["stated_root_cause_category"], Jsonb(d["sections"]), Jsonb(d["capa"]) if d["capa"] else None, d["owner"], d["approver"], d["closed_at"]) for d in deviations])
        cur.executemany("insert into batch_usage values (%s,%s,%s,%s,%s,%s,%s,%s,%s)", [row for b in batches for row in usage_rows(b)])
        titles = SITE / "deviation_titles.json"
        if titles.exists():
            cur.executemany("update deviations set title = %s where id = %s",
                            [(t, i) for i, t in json.loads(titles.read_text(encoding="utf-8")).items()])
        conn.commit()

        headers = {"Authorization": f"Bearer {key}", "apikey": key}
        for start in range(0, len(deviations), 16):
            group = deviations[start:start + 16]
            response = requests.post(embed_url, headers=headers, json={"input": [d["description"] for d in group]}, timeout=120)
            if not response.ok:
                sys.exit(f"embed function returned {response.status_code}: {response.text[:200]}")
            cur.executemany("update deviations set embedding = %s::vector where id = %s",
                            [(str(v), d["id"]) for v, d in zip(response.json()["embeddings"], group)])
            conn.commit()

        # The search functions and the view they use were dropped with the tables.
        cur.execute((ROOT / "db" / "retrieval.sql").read_text(encoding="utf-8"))
        conn.commit()

        for table in ("people", "equipment", "work_orders", "sops", "batch_records", "lab_results", "deviations", "batch_usage"):
            print(f"{table}: {cur.execute(f'select count(*) from {table}').fetchone()[0]} rows")
        print("deviations with an embedding:", cur.execute("select count(*) from deviations where embedding is not null").fetchone()[0])


if __name__ == "__main__":
    main()
