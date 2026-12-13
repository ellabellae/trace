"""Choose the held-out test letters.

Held-out letters are kept out of the precedent library the app searches, so
Challenge can be tested on them: FDA's actual criticism is the answer to
compare against. The choice is random with a fixed seed, from letters that
cite the investigations rule (21 CFR 211.192), and always includes the letter
shown in the live demo.

Reads   data/fda/letters/<slug>.json
Writes  data/fda/held_out.json    {"seed", "rule", "slugs"}

Usage:
  python pipeline/fda/hold_out.py
"""

from __future__ import annotations

import json
import random
from pathlib import Path

DATA = Path(__file__).resolve().parents[2] / "data" / "fda"
SEED = 211192
COUNT = 20
RULE = "211.192"
ALWAYS = ["abraxis-bioscience-llc-633713-10312022"]


def main() -> None:
    citing = sorted(
        p.stem for p in (DATA / "letters").glob("*.json")
        if RULE in json.loads(p.read_text(encoding="utf-8"))["text"]
    )
    missing = [s for s in ALWAYS if s not in citing]
    if missing:
        raise SystemExit(f"Always-held-out letters not found among letters citing {RULE}: {missing}")
    pool = [s for s in citing if s not in ALWAYS]
    chosen = sorted(ALWAYS + random.Random(SEED).sample(pool, COUNT - len(ALWAYS)))
    out = {"seed": SEED, "rule": f"21 CFR {RULE}", "slugs": chosen}
    (DATA / "held_out.json").write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"{len(citing)} letters cite {RULE}; held out {len(chosen)}, leaving {len(citing) - len(chosen)} in the library")


if __name__ == "__main__":
    main()
