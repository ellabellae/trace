"""Check every extracted finding against its letter.

A finding is kept only if its quotes appear word for word in the letter text.
This is the guard against invented citations: nothing reaches the app unless
the source passage can be found.

Reads   data/fda/letters/<slug>.json and data/fda/findings/<slug>.json
Writes  data/fda/findings_verified.jsonl   findings that passed
        data/fda/findings_rejected.jsonl   findings that failed, with the reason

Usage:
  python pipeline/fda/verify_findings.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "fda"

REQUIRED = ["what_failed", "failure_quote"]  # violation_number and rules_cited may be empty for unnumbered sections
MIN_QUOTE, MAX_QUOTE = 40, 600


def squash(text: str) -> str:
    """Collapse whitespace and unify quote marks so layout differences don't fail a match.

    Wording, punctuation and redaction marks must still match exactly.
    """
    text = text.replace("’", "'").replace("‘", "'")
    text = text.replace("“", '"').replace("”", '"').replace(" ", " ")
    return re.sub(r"\s+", " ", text).strip()


def check(finding: dict, letter_text: str) -> str | None:
    """Return None if the finding passes, else the reason it fails."""
    for key in REQUIRED:
        if not finding.get(key):
            return f"missing {key}"
    for key in ("failure_quote", "criticism_quote"):
        quote = finding.get(key)
        if quote is None:
            continue
        q = squash(quote)
        if not MIN_QUOTE <= len(q) <= MAX_QUOTE:
            return f"{key} length {len(q)} outside {MIN_QUOTE}-{MAX_QUOTE}"
        if q not in letter_text:
            return f"{key} not found in letter"
    if finding.get("fda_criticism") and not finding.get("criticism_quote"):
        return "fda_criticism given without criticism_quote"
    return None


def main() -> None:
    findings_dir = DATA / "findings"
    files = sorted(findings_dir.glob("*.json")) if findings_dir.exists() else []
    if not files:
        sys.exit("No findings yet in data/fda/findings/")

    kept, rejected, letters_bad = [], [], []
    for f in files:
        letter_path = DATA / "letters" / f.name
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
            letter = json.loads(letter_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as e:
            letters_bad.append((f.stem, str(e)))
            continue
        text = squash(letter["text"])
        for i, finding in enumerate(doc.get("findings", []), 1):
            record = {"id": f"{f.stem}#{i}", "slug": f.stem, **finding}
            reason = check(finding, text)
            if reason is None:
                kept.append(record)
            else:
                rejected.append({**record, "rejected_because": reason})

    for name, rows in (("findings_verified.jsonl", kept), ("findings_rejected.jsonl", rejected)):
        with (DATA / name).open("w", encoding="utf-8") as out:
            for row in rows:
                out.write(json.dumps(row, ensure_ascii=False) + "\n")

    total = len(kept) + len(rejected)
    rate = 100 * len(kept) / total if total else 0
    print(f"letters with findings files: {len(files)}")
    print(f"findings: {total}  kept: {len(kept)}  rejected: {len(rejected)}  pass rate: {rate:.1f}%")
    reasons: dict[str, int] = {}
    for r in rejected:
        reasons[r["rejected_because"]] = reasons.get(r["rejected_because"], 0) + 1
    for reason, n in sorted(reasons.items(), key=lambda x: -x[1]):
        print(f"  {n:4d}  {reason}")
    for slug, err in letters_bad:
        print(f"  unreadable: {slug}: {err}")


if __name__ == "__main__":
    main()
