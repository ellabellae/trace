"""Fetch FDA drug CGMP warning letters.

Stream A, step 1. Safe to re-run: the letter list is refreshed, and only letter
pages not already saved are downloaded.

Outputs (under data/fda/):
  index.jsonl          every warning letter FDA lists (all product areas)
  raw/<slug>.html      the letter page as served (not committed)
  letters/<slug>.json  metadata plus the letter body as plain text

There is no official API for warning letters. The list comes from the JSON feed
behind the table on fda.gov; the text comes from each letter's own page.

Usage:
  python pipeline/fda/fetch_letters.py index            # refresh the list only
  python pipeline/fda/fetch_letters.py letters          # download missing letter pages
  python pipeline/fda/fetch_letters.py letters --limit 5
  python pipeline/fda/fetch_letters.py parse            # rebuild letters/*.json from raw/
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time
from pathlib import Path

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "fda"
INDEX = DATA / "index.jsonl"
RAW = DATA / "raw"
LETTERS = DATA / "letters"
KINDS = DATA / "letter_kinds.jsonl"

# Kinds of manufacturer left out of the library. Trace is for prescription drug,
# biologics and ingredient manufacturing; consumer products and contract testing
# labs are not relevant precedent.
OUT_OF_SCOPE = {"otc_consumer", "testing_lab"}

BASE = "https://www.fda.gov"
FEED = BASE + "/datatables/views/ajax"
FEED_PARAMS = {
    "view_name": "warning_letter_solr_index",
    "view_display_id": "warning_letter_solr_block",
    "_drupal_ajax": "1",
    "draw": "1",
}
PAGE_SIZE = 100
LIST_PAUSE = 1.0  # seconds between list pages
LETTER_PAUSE = 2.0  # seconds between letter pages

SESSION = requests.Session()
SESSION.headers["User-Agent"] = "trace-prototype/0.1 (one-time research fetch of public warning letters)"


# ---------- the letter list ----------

def _cell_text(cell: str) -> str:
    return html.unescape(BeautifulSoup(cell, "html.parser").get_text(" ", strip=True))


def _cell_date(cell: str) -> str | None:
    m = re.search(r'datetime="(\d{4}-\d{2}-\d{2})', cell)
    return m.group(1) if m else None


def fetch_index() -> list[dict]:
    rows: dict[str, dict] = {}
    start, total = 0, None
    while total is None or start < total:
        r = SESSION.get(FEED, params={**FEED_PARAMS, "start": start, "length": PAGE_SIZE}, timeout=60)
        r.raise_for_status()
        payload = r.json()
        total = int(payload["recordsTotal"])
        for cells in payload["data"]:
            link = BeautifulSoup(cells[2], "html.parser").find("a")
            if not link or not link.get("href"):
                continue
            href = link["href"]
            rows[href] = {
                "slug": href.rstrip("/").rsplit("/", 1)[-1],
                "url": BASE + href,
                "company": html.unescape(link.get_text(" ", strip=True)),
                "posted_date": _cell_date(cells[0]),
                "issue_date": _cell_date(cells[1]),
                "issuing_office": _cell_text(cells[3]),
                "subject": _cell_text(cells[4]),
            }
        print(f"list: {min(start + PAGE_SIZE, total)}/{total}", file=sys.stderr)
        start += PAGE_SIZE
        time.sleep(LIST_PAUSE)

    out = sorted(rows.values(), key=lambda x: (x["issue_date"] or "", x["slug"]), reverse=True)
    for row in out:
        row["is_drug_cgmp"] = is_drug_cgmp(row)
    DATA.mkdir(parents=True, exist_ok=True)
    with INDEX.open("w", encoding="utf-8") as f:
        for row in out:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    return out


def is_drug_cgmp(row: dict) -> bool:
    """Human-drug manufacturing letters, judged from the subject line.

    Office names are inconsistent, so the subject is the reliable field.
    """
    subject = row["subject"]
    office = row["issuing_office"]
    if not re.search(r"CGMP|good manufacturing", subject, re.I):
        return False
    if not re.search(r"pharmaceutical|drug|\bAPI\b|active pharm", subject, re.I):
        return False
    if re.search(r"device|food|dietary|tissue|feed|veterinar|animal", subject, re.I):
        return False
    if re.search(r"veterinary", office, re.I):
        return False
    return True


def out_of_scope_slugs() -> set[str]:
    """Letters already labelled as out of scope. Unlabelled letters are kept."""
    if not KINDS.exists():
        return set()
    rows = (json.loads(line) for line in KINDS.read_text(encoding="utf-8").splitlines() if line.strip())
    return {r["slug"] for r in rows if r["kind"] in OUT_OF_SCOPE}


def load_index() -> list[dict]:
    if not INDEX.exists():
        sys.exit("No index yet. Run: python pipeline/fda/fetch_letters.py index")
    return [json.loads(line) for line in INDEX.read_text(encoding="utf-8").splitlines() if line.strip()]


# ---------- letter pages ----------

def fetch_letters(limit: int | None) -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    skip = out_of_scope_slugs()
    wanted = [r for r in load_index() if r["is_drug_cgmp"] and r["slug"] not in skip]
    missing = [r for r in wanted if not (RAW / f"{r['slug']}.html").exists()]
    if limit is not None:
        missing = missing[:limit]
    print(f"letters: {len(wanted)} in scope, {len(missing)} to download", file=sys.stderr)

    failures = []
    for i, row in enumerate(missing, 1):
        try:
            r = SESSION.get(row["url"], timeout=60)
            if r.status_code in (403, 429):
                # Refused: stop rather than push against a block.
                sys.exit(f"Stopped: fda.gov returned {r.status_code} for {row['url']}")
            r.raise_for_status()
            (RAW / f"{row['slug']}.html").write_text(r.text, encoding="utf-8")
        except requests.RequestException as e:
            failures.append((row["slug"], str(e)))
        if i % 25 == 0 or i == len(missing):
            print(f"letters: {i}/{len(missing)}", file=sys.stderr)
        time.sleep(LETTER_PAUSE)

    for slug, err in failures:
        print(f"failed: {slug}: {err}", file=sys.stderr)
    parse_letters()


def parse_letter(page: str) -> dict:
    soup = BeautifulSoup(page, "html.parser")
    main = soup.select_one('article div[role="main"]') or soup.select_one("article")
    if main is None:
        return {"text": "", "meta": {}}

    # The inset column holds delivery method, recipient and issuing office.
    # Keep the labelled fields but not the named recipient or their email.
    meta: dict[str, str] = {}
    inset = main.select_one("div.inset-column")
    if inset is not None:
        for dt in inset.select("dt"):
            dd = dt.find_next_sibling("dd")
            key = dt.get_text(" ", strip=True).rstrip(":").lower().replace(" ", "_")
            if dd is not None and key != "recipient":
                meta[key] = dd.get_text(" ", strip=True)
        inset.decompose()

    blocks = []
    for el in main.find_all(["p", "li", "h2", "h3", "h4", "td"]):
        if el.find_parent(["li", "td"]) is not None and el.name == "p":
            continue  # its text is already in the parent block
        text = re.sub(r"\s+", " ", el.get_text(" ", strip=True)).strip()
        if text:
            blocks.append(text)
    return {"text": "\n\n".join(blocks), "meta": meta}


def parse_letters() -> None:
    LETTERS.mkdir(parents=True, exist_ok=True)
    skip = out_of_scope_slugs()
    by_slug = {r["slug"]: r for r in load_index() if r["slug"] not in skip}
    done = short = 0
    for raw in sorted(RAW.glob("*.html")):
        row = by_slug.get(raw.stem)
        if row is None:
            continue
        parsed = parse_letter(raw.read_text(encoding="utf-8"))
        record = {**row, **parsed["meta"], "text": parsed["text"], "chars": len(parsed["text"])}
        (LETTERS / f"{raw.stem}.json").write_text(
            json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        done += 1
        if record["chars"] < 2000:
            short += 1
            print(f"short text ({record['chars']} chars): {raw.stem}", file=sys.stderr)
    print(f"parsed: {done} letters, {short} suspiciously short", file=sys.stderr)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", choices=["index", "letters", "parse"])
    ap.add_argument("--limit", type=int, default=None, help="download at most this many letters")
    args = ap.parse_args()

    if args.step == "index":
        rows = fetch_index()
        drug = [r for r in rows if r["is_drug_cgmp"]]
        print(f"index: {len(rows)} letters listed, {len(drug)} drug CGMP")
    elif args.step == "letters":
        fetch_letters(args.limit)
    else:
        parse_letters()


if __name__ == "__main__":
    main()
