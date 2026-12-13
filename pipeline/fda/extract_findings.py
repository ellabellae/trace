"""Extract findings from each warning letter with the Claude API.

One request per letter. The instructions are pipeline/fda/extraction_instructions.md
and the reply is constrained to the findings format, so it always parses.
Nothing here is trusted until verify_findings.py has checked every quote
against the letter text.

Reads   data/fda/letters/<slug>.json
Writes  data/fda/findings/<slug>.json    {"slug", "model", "usage", "findings"}
        data/fda/extraction_log.jsonl    one line per request: tokens, cost, outcome

Letters that already have a findings file are skipped, so the script can be
stopped and re-run. The API key is read from .env and never printed.

Usage:
  python pipeline/fda/extract_findings.py --limit 10      # first 10 letters still to do
  python pipeline/fda/extract_findings.py                 # everything still to do
  python pipeline/fda/extract_findings.py --slug <slug>   # one letter, replacing its file
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import anthropic

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "fda"
LETTERS = DATA / "letters"
FINDINGS = DATA / "findings"
LOG = DATA / "extraction_log.jsonl"
INSTRUCTIONS = Path(__file__).with_name("extraction_instructions.md")

MODEL = "claude-opus-5-5"
EFFORT = "medium"
MAX_TOKENS = 32000
WORKERS = 4
# Dollars per million tokens (input, output), used only to report what a run cost.
PRICES = {"claude-opus-5-5": (4.00, 20.00), "claude-sonnet-5-5": (2.00, 10.00)}

NULLABLE_TEXT = {"type": ["string", "null"]}
SCHEMA = {
    "type": "object",
    "properties": {
        "findings": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "violation_number": {"type": ["integer", "null"]},
                    "section_heading": NULLABLE_TEXT,
                    "rules_cited": {"type": "array", "items": {"type": "string"}},
                    "failure_type": {"type": "string"},
                    "what_failed": {"type": "string"},
                    "firm_response": NULLABLE_TEXT,
                    "fda_criticism": NULLABLE_TEXT,
                    "fda_requested": NULLABLE_TEXT,
                    "failure_quote": {"type": "string"},
                    "criticism_quote": NULLABLE_TEXT,
                },
                "required": [
                    "violation_number", "section_heading", "rules_cited", "failure_type",
                    "what_failed", "firm_response", "fda_criticism", "fda_requested",
                    "failure_quote", "criticism_quote",
                ],
                "additionalProperties": False,
            },
        }
    },
    "required": ["findings"],
    "additionalProperties": False,
}


def load_env() -> None:
    """Put the values from .env into the environment without echoing them."""
    env = ROOT / ".env"
    if not env.exists():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("'\""))


def cost(usage: dict, model: str) -> float:
    price_in, price_out = PRICES[model]
    return (usage["input_tokens"] * price_in + usage["output_tokens"] * price_out) / 1_000_000


def extract(client: anthropic.Anthropic, instructions: str, slug: str, model: str = MODEL) -> dict:
    """Send one letter and return the log record. Writes the findings file on success."""
    letter = json.loads((LETTERS / f"{slug}.json").read_text(encoding="utf-8"))
    started = time.time()
    record: dict = {"slug": slug, "model": model}
    try:
        with client.beta.messages.stream(
            model=model,
            max_tokens=MAX_TOKENS,
            system=instructions,
            messages=[{"role": "user", "content": f"<letter>\n{letter['text']}\n</letter>"}],
            output_config={"effort": EFFORT, "format": {"type": "json_schema", "schema": SCHEMA}},
            # If a safety classifier declines a letter, retry it on the model
            # Anthropic recommends instead of losing the letter.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        ) as stream:
            message = stream.get_final_message()
    except anthropic.RateLimitError as e:
        return {**record, "outcome": "rate_limited", "error": e.message}
    except anthropic.APIStatusError as e:
        return {**record, "outcome": f"api_error_{e.status_code}", "error": e.message}
    except anthropic.APIConnectionError as e:
        return {**record, "outcome": "connection_error", "error": str(e)}

    usage = {"input_tokens": message.usage.input_tokens, "output_tokens": message.usage.output_tokens}
    record.update(usage=usage, cost_usd=round(cost(usage, model), 4), seconds=round(time.time() - started, 1),
                  served_by=message.model)
    if message.stop_reason != "end_turn":
        # refusal or max_tokens: the reply is missing or cut short, so keep nothing.
        return {**record, "outcome": message.stop_reason}

    text = next((b.text for b in message.content if b.type == "text"), "")
    try:
        findings = json.loads(text)["findings"]
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        return {**record, "outcome": "unparseable", "error": str(e)}

    FINDINGS.mkdir(parents=True, exist_ok=True)
    out = {"slug": slug, "model": message.model, "usage": usage, "findings": findings}
    (FINDINGS / f"{slug}.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {**record, "outcome": "ok", "findings": len(findings)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--limit", type=int, default=0, help="only this many of the letters still to do")
    parser.add_argument("--slug", help="one letter; replaces its findings file")
    parser.add_argument("--workers", type=int, default=WORKERS)
    parser.add_argument("--model", default=MODEL, choices=sorted(PRICES))
    args = parser.parse_args()

    load_env()
    if not os.environ.get("ANTHROPIC_API_KEY"):
        sys.exit("ANTHROPIC_API_KEY is not set. Put it in .env at the repo root.")

    if args.slug:
        todo = [args.slug]
    else:
        todo = sorted(p.stem for p in LETTERS.glob("*.json") if not (FINDINGS / p.name).exists())
        if args.limit:
            todo = todo[: args.limit]
    if not todo:
        sys.exit("Nothing to do: every letter has a findings file.")

    client = anthropic.Anthropic(max_retries=4)
    instructions = INSTRUCTIONS.read_text(encoding="utf-8")
    print(f"{len(todo)} letters to extract with {args.model} ({args.workers} at a time)")

    lock = threading.Lock()
    records = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(extract, client, instructions, slug, args.model) for slug in todo]
        for done, future in enumerate(as_completed(futures), 1):
            record = future.result()
            records.append(record)
            with lock, LOG.open("a", encoding="utf-8") as log:
                log.write(json.dumps(record, ensure_ascii=False) + "\n")
            detail = f"{record.get('findings', '-')} findings, ${record.get('cost_usd', 0):.3f}"
            print(f"[{done}/{len(todo)}] {record['outcome']:<12} {record['slug'][:60]}  {detail}")

    ok = [r for r in records if r["outcome"] == "ok"]
    spent = sum(r.get("cost_usd", 0) for r in records)
    print(f"\nextracted {len(ok)}/{len(records)} letters, {sum(r['findings'] for r in ok)} findings, ${spent:.2f}")
    for r in records:
        if r["outcome"] != "ok":
            print(f"  not extracted: {r['slug']}: {r['outcome']} {r.get('error', '')}")


if __name__ == "__main__":
    main()
