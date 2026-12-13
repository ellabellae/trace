"""Count what FDA criticised in investigations, for the results page.

Looks at every verified finding that cites 21 CFR 211.192 (the investigations
rule) across all 198 letters, and counts how many mention each theme. The
held-out letters are included: this describes what FDA writes, and nothing
here is shown to the evaluator. A finding can fall under more than one theme. The counts are keyword
matches over the extracted text and FDA's quoted words, so they are
approximate. Each theme also carries one real FDA quote as an example.

Also stores the totals of the evaluator context test (pipeline/site/
evaluator_test.py) if its results file is present. Only totals are stored.

Writes  tables letter_analysis and evaluator_context_test (both read-only to the app)

Usage:
  python pipeline/fda/letter_analysis.py
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

import psycopg

from load_supabase import load_env

ROOT = Path(__file__).resolve().parents[2]
RULE = "211.192"
RECURRENCE = r"recurr|repeat|reoccur|trend|multiple (lots|batches)|similar (deviation|complaint|failure|event)"
SCOPE = r"other (batch|lot)|additional (batch|lot)|extend|scope"
THEMES = [   # (key, label shown on the page, pattern)
    ("recurrence", "Repeated events, trends or similar earlier failures not connected", RECURRENCE),
    ("other_batches", "Investigation not extended to other batches", SCOPE),
    ("connect_the_dots", "Either of the two above", RECURRENCE + "|" + SCOPE),
    ("root_cause", "Root cause not determined or not supported", r"root cause"),
]


def main() -> None:
    load_env()
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        rows = cur.execute(
            """select f.id, f.letter_id, l.firm, coalesce(f.criticism_quote, f.failure_quote),
                      lower(concat_ws(' ', f.what_failed, f.fda_criticism, f.failure_quote, f.criticism_quote))
                 from findings f join letters l on l.id = f.letter_id
                where exists (select 1 from unnest(f.rules_cited) r where r like %s)""", (f"%{RULE}%",)).fetchall()
        total_letters = cur.execute("select count(*) from letters").fetchone()[0]
        cur.execute("""create table if not exists letter_analysis (
            theme text primary key, label text not null, findings int not null, letters int not null,
            total_findings int not null, total_letters int not null, library_letters int not null,
            example_finding text, example_firm text, example_quote text, position int not null)""")
        cur.execute("delete from letter_analysis")
        for position, (key, label, pattern) in enumerate(THEMES):
            hits = [r for r in rows if re.search(pattern, r[4])]
            example = min((r for r in hits if r[3] and re.search(pattern, r[3].lower())), key=lambda r: len(r[3]), default=None)
            cur.execute("insert into letter_analysis values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                        (key, label, len(hits), len({r[1] for r in hits}), len(rows), len({r[1] for r in rows}), total_letters,
                         example[0] if example else None, example[2] if example else None, example[3] if example else None, position))
            print(f"{label:68} {len(hits):3} of {len(rows)} findings, {len({r[1] for r in hits})} of {len({r[1] for r in rows})} letters")

        cur.execute("""create table if not exists evaluator_context_test (
            arm text not null, expected text not null, spoke int not null, total int not null, primary key (arm, expected))""")
        results = ROOT / "data" / "site" / "evaluator_test.json"
        if results.exists():
            cases = json.loads(results.read_text(encoding="utf-8"))
            cur.execute("delete from evaluator_context_test")
            for arm in ("with_context", "without_context"):
                for expected in ("should speak", "should stay silent"):
                    group = [c for c in cases if c["expected"] == expected]
                    cur.execute("insert into evaluator_context_test values (%s,%s,%s,%s)", (arm, expected, sum(bool(c[arm]) for c in group), len(group)))
        for table in ("letter_analysis", "evaluator_context_test"):
            cur.execute(f"alter table {table} enable row level security")
            cur.execute(f'drop policy if exists "read {table}" on {table}')
            cur.execute(f'create policy "read {table}" on {table} for select using (true)')
        conn.commit()
        print(cur.execute("select * from evaluator_context_test order by 1, 2").fetchall())
        for r in cur.execute("select theme, example_firm, example_quote from letter_analysis order by position").fetchall():
            print(r[0], '|', r[1], '|', (r[2] or '')[:200])


if __name__ == "__main__":
    main()
