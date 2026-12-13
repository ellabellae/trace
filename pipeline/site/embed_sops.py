"""Make the site's SOP sections searchable by meaning.

Copies every SOP section into its own row with an embedding, so Trace can show
the section that governs what a deviation is about (a missing signature points
to the second-person verification section, wherever in the process it
happened) instead of the SOP for the process step. Does not reload the site.

Usage:
  python pipeline/site/embed_sops.py
"""

from __future__ import annotations

import os
import time

import psycopg
import requests

from load_site import EMBED_FUNCTION, load_env, read


def main() -> None:
    load_env()
    url = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/") + f"/functions/v1/{EMBED_FUNCTION}"
    key = os.environ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]
    rows = [(s["id"], s["title"], x["number"], x["heading"], x["text"]) for s in read("sops") for x in s["sections"]]
    texts = [f"{title}. {heading}. {text}" for _, title, _, heading, text in rows]
    vectors: list[list[float]] = []
    for start in range(0, len(texts), 4):      # small groups: the function runs out of resources on larger ones
        for attempt in range(4):
            r = requests.post(url, json={"input": texts[start:start + 4]}, headers={"Authorization": f"Bearer {key}", "apikey": key}, timeout=120)
            if r.ok:
                break
            time.sleep(3 * (attempt + 1))
        r.raise_for_status()
        vectors += r.json()["embeddings"]
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            create table if not exists sop_sections (
              sop_id text not null, sop_title text not null, number text not null, heading text not null, body text not null,
              embedding vector(384),
              search tsvector generated always as (to_tsvector('english', sop_title || ' ' || heading || ' ' || body)) stored,
              primary key (sop_id, number))""")
        cur.execute("alter table sop_sections enable row level security")
        cur.execute('drop policy if exists "read sop sections" on sop_sections')
        cur.execute('create policy "read sop sections" on sop_sections for select using (true)')
        cur.execute("delete from sop_sections")
        cur.executemany("insert into sop_sections (sop_id, sop_title, number, heading, body, embedding) values (%s,%s,%s,%s,%s,%s::vector)",
                        [(*row, str(v)) for row, v in zip(rows, vectors)])
        conn.commit()
        print("SOP sections with an embedding:", cur.execute("select count(*) from sop_sections where embedding is not null").fetchone()[0])


if __name__ == "__main__":
    main()
