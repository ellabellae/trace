"""Group the site's deviations into recurring problems by unsupervised clustering.

A recurring problem is the same kind of event, in the same place, at least
three times. Each part maps to one choice here:

  same kind of event   distance between two deviations is the cosine distance
                       between their description embeddings
  in the same place    two deviations that share neither a process step nor a
                       piece of equipment are set as far apart as possible
  at least three times HDBSCAN's one setting, the smallest cluster, is 3

HDBSCAN clusters by density. It needs no number of clusters and no distance
cut-off, and it leaves a deviation that sits alone unclustered, which is what a
one-off is. Nothing here reads the answer key to choose a setting.

The cluster of each deviation is written to deviations.problem_group (null for
a one-off); recurring_problems() in db/retrieval.sql reads it. With --score the
clusters are then compared with the answer key, as a test only.

Usage:
  python pipeline/site/cluster_deviations.py [--score]
"""

from __future__ import annotations

import json
import os
import sys
from collections import defaultdict

import numpy as np
import psycopg
from sklearn.cluster import HDBSCAN

from load_site import SITE, load_env

MIN_CLUSTER = 3


def main() -> None:
    load_env()
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        rows = cur.execute("select id, embedding::text, step, equipment_id from deviations where embedding is not null order by id").fetchall()
        ids = [r[0] for r in rows]
        vectors = np.array([json.loads(r[1]) for r in rows])
        vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
        distance = np.clip(1 - vectors @ vectors.T, 0, 2)
        same_place = np.array([[(a[2] is not None and a[2] == b[2]) or (a[3] is not None and a[3] == b[3]) for b in rows] for a in rows])
        distance = np.where(same_place, distance, 1.0)
        np.fill_diagonal(distance, 0)
        labels = HDBSCAN(min_cluster_size=MIN_CLUSTER, metric="precomputed").fit_predict(distance)
        groups: dict[int, list[str]] = defaultdict(list)
        for i, label in zip(ids, labels):
            if label != -1:
                groups[int(label)].append(i)
        cur.execute("alter table deviations add column if not exists problem_group text")
        cur.execute("update deviations set problem_group = null")
        cur.executemany("update deviations set problem_group = %s where id = %s",
                        [(min(members), i) for members in groups.values() for i in members])   # named after its earliest deviation
        conn.commit()
    clustered = sum(len(m) for m in groups.values())
    print(f"{len(ids)} deviations: {len(groups)} groups holding {clustered}, {len(ids) - clustered} left as one-offs")

    if "--score" in sys.argv:
        key = json.loads((SITE / "answer_key.json").read_text(encoding="utf-8"))
        found = 0
        for problem in key["problems"]:
            planted = set(problem["deviations"])
            best = max(groups.values(), key=lambda m: len(planted & set(m)))
            hit = len(planted & set(best))
            ok = hit >= 0.6 * len(planted) and hit >= 0.6 * len(best)
            found += ok
            print(f"  {problem['id']} {problem['name'][:45]:45} {hit} of {len(planted)} in a group of {len(best)}  {'found' if ok else 'not found'}")
        planted_all = {d for p in key["problems"] for d in p["deviations"]}
        print(f"planted problems found: {found} of {len(key['problems'])} (found = a group holds at least 60% of the problem and is at least 60% that problem)")
        print(f"groups made only of deviations the answer key calls one-offs: {sum(not (set(m) & planted_all) for m in groups.values())}")


if __name__ == "__main__":
    main()
