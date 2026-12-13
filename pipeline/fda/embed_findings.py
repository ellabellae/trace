"""Give every finding an embedding, for search by meaning.

Each finding's failure type, what failed and FDA's criticism are sent to the
project's embed function (supabase/functions/embed), which runs Supabase's
built-in gte-small model (384 numbers per text, English, first 512 tokens).
The app calls the same function for a new deviation, so stored and live
vectors are comparable.

Only findings without an embedding are processed, so this can be re-run.
Run it after load_supabase.py, which recreates the table without embeddings.

Usage:
  python pipeline/fda/embed_findings.py
"""

from __future__ import annotations

import os
import sys

import psycopg
import requests

from load_supabase import load_env

# The function's address on the project. It was created as "bright-task" in the
# dashboard and shows there under the display name "embed".
FUNCTION = "bright-task"
BATCH = 16


def text_for(failure_type: str | None, what_failed: str, fda_criticism: str | None) -> str:
    return " ".join(part for part in (failure_type, what_failed, fda_criticism) if part)


def main() -> None:
    load_env()
    try:
        url = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/") + f"/functions/v1/{FUNCTION}"
        key = os.environ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]
        database = os.environ["DATABASE_URL"]
    except KeyError as e:
        sys.exit(f"{e.args[0]} is not set. Put it in .env at the repo root.")
    headers = {"Authorization": f"Bearer {key}", "apikey": key}

    with psycopg.connect(database, connect_timeout=20) as conn:
        rows = conn.execute(
            "select id, failure_type, what_failed, fda_criticism from findings where embedding is null order by id"
        ).fetchall()
        print(f"{len(rows)} findings to embed")
        for start in range(0, len(rows), BATCH):
            batch = rows[start : start + BATCH]
            response = requests.post(url, headers=headers, json={"input": [text_for(*r[1:]) for r in batch]}, timeout=120)
            if not response.ok:
                sys.exit(f"embed function returned {response.status_code}: {response.text[:200]}")
            vectors = response.json()["embeddings"]
            with conn.cursor() as cur:
                cur.executemany(
                    "update findings set embedding = %s::vector where id = %s",
                    [(str(v), r[0]) for v, r in zip(vectors, batch)],
                )
            conn.commit()
            print(f"  {min(start + BATCH, len(rows))}/{len(rows)}")
        done = conn.execute("select count(*) from findings where embedding is not null").fetchone()[0]
        print(f"findings with an embedding: {done}")


if __name__ == "__main__":
    main()
