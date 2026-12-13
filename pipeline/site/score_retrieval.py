"""Score retrieval against the answer key.

For every deviation that belongs to a recurring problem, ask the database for
its related deviations and compare with the answer key: the other deviations
of the same problem. Each method is scored alone and in combination, using
the same database functions the app calls (db/retrieval.sql).

Two numbers per method:
  found      of the truly related deviations, the share that appear in the top 5 / top 10
  related    of the 5 shown, the share that are truly related

This is the only script that reads the answer key. Only totals are stored in
the database; which deviations belong together is never written there.

Scored with every other deviation as a candidate, earlier or later, so that
the first event of a problem is not scored as having nothing to find. In the
app only earlier deviations are shown.

Usage:
  python pipeline/site/score_retrieval.py
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import psycopg

from load_site import load_env

ROOT = Path(__file__).resolve().parents[2]
COMBINATIONS = [["records"], ["keyword"], ["meaning"], ["records", "keyword"], ["records", "meaning"],
                ["keyword", "meaning"], ["records", "keyword", "meaning"]]


def main() -> None:
    load_env()
    key_path = ROOT / "data" / "site" / "answer_key.json"
    if not key_path.exists():
        sys.exit("No answer key. Run pipeline/site/generate_site.py first.")
    key = json.loads(key_path.read_text(encoding="utf-8"))
    related = {d: set(p["deviations"]) - {d} for p in key["problems"] for d in p["deviations"]}
    problem_of = {d: p["id"] for p in key["problems"] for d in p["deviations"]}

    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=20) as conn:
        conn.execute((ROOT / "db" / "retrieval.sql").read_text(encoding="utf-8"))
        conn.commit()
        print(f"{len(related)} deviations in {len(key['problems'])} recurring problems, among {conn.execute('select count(*) from deviations').fetchone()[0]} deviations\n")
        print(f"{'methods':<28}{'found in top 5':>16}{'found in top 10':>17}{'related in top 5':>18}")
        per_problem: dict[str, list[float]] = {}
        for methods in COMBINATIONS:
            found5 = found10 = precise5 = 0.0
            for q, truth in related.items():
                top = [r[0] for r in conn.execute("select id from related_deviations(%s, 10, false, %s)", (q, methods)).fetchall()]
                hit5, hit10 = len(truth & set(top[:5])), len(truth & set(top))
                found5 += hit5 / min(len(truth), 5)
                found10 += hit10 / len(truth)
                precise5 += hit5 / 5
                if len(methods) == 3:
                    per_problem.setdefault(problem_of[q], []).append(hit10 / len(truth))
            n = len(related)
            name = "+".join(methods)
            row = (name, round(found5 / n, 3), round(found10 / n, 3), round(precise5 / n, 3), n)
            print(f"{name:<28}{row[1]:>16.0%}{row[2]:>17.0%}{row[3]:>18.0%}")
            conn.execute("insert into retrieval_scores (methods, found_in_top_5, found_in_top_10, related_in_top_5, queries) values (%s,%s,%s,%s,%s)"
                         " on conflict (methods) do update set found_in_top_5 = excluded.found_in_top_5, found_in_top_10 = excluded.found_in_top_10,"
                         " related_in_top_5 = excluded.related_in_top_5, queries = excluded.queries, scored_at = now()", row)
        conn.commit()
        print("\nAll three methods, found in top 10, by recurring problem:")
        for p in key["problems"]:
            scores = per_problem[p["id"]]
            print(f"  {p['id']}  {sum(scores) / len(scores):>4.0%}  {p['name']}")
        print("\nNote: the most that 'related in top 5' can reach is "
              f"{sum(min(len(t), 5) for t in related.values()) / (5 * len(related)):.0%}, because most problems have fewer than five other deviations.")


if __name__ == "__main__":
    main()
